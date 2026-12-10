-- /apply/「開放時通知我」：不用登入，留名字（選填）、email、想知道哪幾個活動開放報名（2026-12-10）。
--
-- ⚠ 還在討論，還沒定案。要不要不用登入就收 email（填的人很多是高中生）、隱私政策怎麼寫，要跟 Paul 談過。
--   **定案之前不要在正式 Supabase 上跑這一支。** 沒跑之前，/apply/ 那個視窗看得到、填得了，按送出會請他改寄 email，寫的字留著。
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 要先跑過 2026-12-25-access-model.sql（用到 rc_can_manage）。
--
-- 幹部的原話：「when user click on notify me when it opens can a form component pop out with the field Name (optional), email,
--   and a list of all the event they can sign up for notifications」、「i don't want ppl to have to sign in」、
--   「use the same setup for notify me but show up in the mailing list tab」（同一個做法 = 合作頁的聯絡表單，2027-02-17-partner-inquiries.sql）。
--
-- 這一支做什麼：
--   1. 一張新的表 notify_signups：一個 email 一列（名字、想知道的活動、中文還英文那一版、什麼時候留的）。
--      開 RLS、不發任何權限、沒有任何政策：**前端直接讀寫都不行。** 只能透過下面三支。
--   2. notify_signup(內容)：**沒登入的人也叫得到。** 門都在這一支裡面：
--      email 要長得像 email；活動至少勾一個、最多 12 個，每個 60 字以內；名字 100 字。
--      同一個 email 再送一次：**只加不減**（舊的勾選留著，新的併進去）。理由：誰都可以打別人的 email，
--        只加不減的話，打別人的 email 最多讓他多收一種通知，拿不掉他原本要的。
--      擋濫填：所有人加起來一小時最多 60 次。還有一格人看不到的欄位（website），真人不會填，程式會填；有東西就假裝收下，其實不存。
--      不寄信（合作頁那一支會寄一封給 main@；這一種一天可能好幾十個，不寄，名單在後台看）。
--   3. ml_notify_emails()：寄信名單「開放時通知我」那個分頁讀的。**只有管得了紀錄的人（rc_can_manage）叫得到**，
--      跟「人」那個分頁拿 email 同一道門。
--   4. ml_notify_remove(id)：有人寫信說不要再通知了，管紀錄的人在那個分頁按「移除」。真的刪掉那一列。
--
-- 沒有動的：任何既有的表、函式、RLS、角色。沒有寄信的東西。
-- 沒有自動刪除。要清名單，在寄信名單那個分頁一列一列移除，或進 Table Editor。
begin;

create table if not exists public.notify_signups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default '',
  email      text not null,
  programmes text[] not null default '{}',
  lang       text not null default 'zh' check (lang in ('zh', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists notify_signups_email on public.notify_signups (lower(email));
create index if not exists notify_signups_updated on public.notify_signups (updated_at desc);
alter table public.notify_signups enable row level security;
revoke all on public.notify_signups from public, anon, authenticated;

-- ---------- 留一筆（沒登入也叫得到） ----------
create or replace function public.notify_signup(p jsonb)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_name  text := left(btrim(regexp_replace(coalesce(p->>'name', ''), '\s+', ' ', 'g')), 100);
  v_email text := lower(btrim(coalesce(p->>'email', '')));
  v_lang  text := case when p->>'lang' = 'en' then 'en' else 'zh' end;
  v_progs text[];
begin
  if btrim(coalesce(p->>'website', '')) <> '' then return true; end if;   -- 人看不到的那一格有東西：程式在亂填，假裝收下
  if length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = 'P0001'; end if;
  if jsonb_typeof(p->'programmes') is distinct from 'array' then raise exception 'no_programme' using errcode = 'P0001'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_progs
    from (select btrim(value) x from jsonb_array_elements_text(p->'programmes')) s where x <> '';
  if cardinality(v_progs) = 0 then raise exception 'no_programme' using errcode = 'P0001'; end if;
  if cardinality(v_progs) > 12 or exists (select 1 from unnest(v_progs) x where length(x) > 60) then raise exception 'bad_programme' using errcode = 'P0001'; end if;
  if (select count(*) from notify_signups s where s.updated_at > now() - interval '1 hour') >= 60 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;

  insert into notify_signups (name, email, programmes, lang) values (v_name, v_email, v_progs, v_lang)
  on conflict (lower(email)) do update set
    programmes = (select coalesce(array_agg(distinct x order by x), '{}') from unnest(notify_signups.programmes || excluded.programmes) x),
    name       = case when excluded.name <> '' and notify_signups.name = '' then excluded.name else notify_signups.name end,
    lang       = excluded.lang,
    updated_at = now();
  return true;
end $$;
revoke all on function public.notify_signup(jsonb) from public;
grant execute on function public.notify_signup(jsonb) to anon, authenticated;

-- ---------- 寄信名單讀的（只有管紀錄的人） ----------
create or replace function public.ml_notify_emails()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', s.email, 'programmes', to_jsonb(s.programmes),
                                                       'lang', s.lang, 'created_at', s.created_at, 'updated_at', s.updated_at) order by s.updated_at desc)
                     from notify_signups s), '[]'::jsonb);
end $$;
revoke all on function public.ml_notify_emails() from public, anon;
grant execute on function public.ml_notify_emails() to authenticated;

create or replace function public.ml_notify_remove(p_id uuid)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  delete from notify_signups where id = p_id;
  return found;
end $$;
revoke all on function public.ml_notify_remove(uuid) from public, anon;
grant execute on function public.ml_notify_remove(uuid) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select p.proname, p.prosrc, has_function_privilege('anon', p.oid, 'execute') anon_x, has_function_privilege('authenticated', p.oid, 'execute') auth_x
                from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname in ('notify_signup', 'ml_notify_emails', 'ml_notify_remove')),
  t as (
    select to_regclass('public.notify_signups') is not null as has_table,
           coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.notify_signups')), false) as rls_on,
           (select count(*) from pg_policies where schemaname = 'public' and tablename = 'notify_signups') as pols,
           (has_table_privilege('anon', 'public.notify_signups', 'select') or has_table_privilege('anon', 'public.notify_signups', 'insert')
             or has_table_privilege('authenticated', 'public.notify_signups', 'select') or has_table_privilege('authenticated', 'public.notify_signups', 'insert')) as table_open,
           coalesce((select anon_x from fn where proname = 'notify_signup'), false) as anon_x,
           coalesce((select prosrc like '%bad_email%' and prosrc like '%no_programme%' and prosrc like '%too_many%' and prosrc like '%interval ''1 hour''%'
                        and prosrc like '%website%' and prosrc like '%notify_signups.programmes || excluded.programmes%' from fn where proname = 'notify_signup'), false) as gates,
           coalesce((select not anon_x and auth_x and prosrc like '%rc_can_manage()%' from fn where proname = 'ml_notify_emails'), false) as read_gate,
           coalesce((select not anon_x and auth_x and prosrc like '%rc_can_manage()%' from fn where proname = 'ml_notify_remove'), false) as del_gate
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when has_table and rls_on and pols = 0 and not table_open and anon_x and gates and read_gate and del_gate then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ notify_signups 表在', 'true', has_table::text, case when has_table then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 那張表開了 RLS、沒有任何政策（前端一列都讀不到）', 'true|0', rls_on::text || '|' || pols::text, case when rls_on and pols = 0 then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 沒登入與登入的人都不能直接讀寫那張表', 'false', table_open::text, case when not table_open then 'PASS' else 'FAIL' end from t
  union all select 4, '沒登入的人叫得到 notify_signup', 'true', anon_x::text, case when anon_x then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 門都在（email 格式、至少一個活動、一小時 60 次、看不到的那一格、只加不減）', 'true', gates::text, case when gates then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 讀名單只有管紀錄的人（沒登入叫不到）', 'true', read_gate::text, case when read_gate then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 移除只有管紀錄的人', 'true', del_gate::text, case when del_gate then 'PASS' else 'FAIL' end from t
) x order by ord;
