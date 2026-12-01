-- 2027-01-30：寄信名單（Paul 2026-11-30）。要先跑過 2027-01-29-schools.sql。
--
-- Paul 的原話：
--   「we wanted to have a mail system where we can just pull out from, all the schools, all the records, all the people, and then from that system
--     that can go to BT [email] and then just email them straight away. So right now, what we have to do is we have to search up, for example,
--     400 different schools and then put them into emails.」
--
-- 照提案拍板的做法（Paul 2026-11-30「Yes, as recommended」）：
--   網站只負責**挑出名單**，然後把 email 複製走，或帶到 BT 的 Gmail 去寄。網站自己不寄、不群發（GOALS「不自己做電子報群發」不變）。
--   所以這一支沒有任何寄信的東西：沒有 mail_outbox、沒有 net.http_post。只有兩支「讀 email」的函式與一份「聯絡過哪些學校」的紀錄。
--
-- 這一支做什麼：
--   1. ml_school_emails()：學校那一邊的每一個 email（處室的信箱、聯絡人的信箱），帶學校、縣市、公私立、處室。讀得到紀錄的人（rc_can_view）叫得到，
--      跟學校那一頁看得到聯絡人的是同一批人。
--   2. ml_people_emails()：人那一邊，一個人一個 email。**只有管得了紀錄的人（rc_can_manage）叫得到**，跟現在「只有管的人查得到 email」同一道門。
--      **同意這一關在資料庫，不在畫面**（Paul 拍板：「Emailing students. I would only allow students who ticked the newsletter box.」）：
--        - 現在還在念高中的學員（people.kind = 'student'）：一定要他自己在帳號裡勾了電子報（profiles.newsletter_opt_in）才給 email。
--        - 跟 BT 一起做事的人不用勾：幹部、校友、實習生的帳號，任何一屆有職位的，當過 mentor、講者、主辦、志工的，
--          BT 給了教授、招生官、聯絡人這類標籤的。
--        - 其他人（以前的學員、mentee、來賓）：一樣要勾了才給。沒有帳號的人沒有地方勾，所以不給。
--      不給的那些人只回原因（no_consent 或 no_email），**不回 email**，畫面想印也印不出來。
--   3. sc_outreach、sc_outreach_schools：一次聯絡的紀錄（標題、日期、哪幾所學校、幾個 email）。按了「記下來」才寫，不會自動記。
--      之後挑名單的時候可以「這一次聯絡過的學校不要再列」，一所學校的頁面也看得到聯絡過幾次。只記學校，不記是哪幾個人。
--
-- 沒有動的：rc_can_view、rc_can_manage、任何既有的函式、表、RLS、角色。2027-01-29 那一支的函式一支都沒有重寫。
--
-- 可以重跑。跑完看最後那張表，每一列都要是 PASS。
begin;

create table if not exists public.sc_outreach (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (trim(title) <> ''),
  sent_on    date not null default current_date,
  note       text not null default '',
  n_emails   int not null default 0 check (n_emails >= 0),
  n_people   int not null default 0 check (n_people >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.sc_outreach_schools (
  outreach_id uuid not null references public.sc_outreach(id) on delete cascade,
  school_id   uuid not null references public.sc_schools(id) on delete cascade,
  primary key (outreach_id, school_id)
);
create index if not exists sc_outreach_schools_school on public.sc_outreach_schools (school_id);
comment on table public.sc_outreach is '聯絡過學校的紀錄（2027-01-30）。一次一列，哪幾所在 sc_outreach_schools。只記學校不記人。前端只走 sc_outreach_* 函式。';

alter table public.sc_outreach enable row level security;
alter table public.sc_outreach_schools enable row level security;
revoke all on public.sc_outreach, public.sc_outreach_schools from public, anon, authenticated;

-- 學校那一邊的每一個 email。一列一個 email：src 是 dept（處室的信箱）或 contact（一位聯絡人）。
create or replace function public.ml_school_emails()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'school_id', x.school_id, 'school', s.name, 'city', s.city, 'kind', s.kind, 'is_public', s.is_public,
      'src', x.src, 'dept', x.dept, 'who', x.who, 'role', x.role, 'email', x.email) order by s.name, x.dept, x.src desc, x.who)
    from (
      select d.school_id, 'dept' as src, d.name as dept, '' as who, '' as role, d.email from public.sc_departments d where d.email <> ''
      union all
      select c.school_id, 'contact', coalesce(d.name, ''), c.name, c.role, c.email
        from public.sc_contacts c left join public.sc_departments d on d.id = c.department_id where c.email <> ''
    ) x join public.sc_schools s on s.id = x.school_id), '[]'::jsonb);
end $$;

-- 一個人可不可以不用勾電子報就收到信：跟 BT 一起做事的人。學員與 mentee 不算。
create or replace function public.ml_is_partner(p_person uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.people pe join public.profiles pr on pr.id = pe.profile_id where pe.id = p_person and pr.role in ('cadre', 'alumni', 'intern'))
      or exists (select 1 from public.positions po where po.person_id = p_person)
      or exists (select 1 from public.rc_participation pa where pa.person_id = p_person and pa.role in ('mentor', 'speaker', 'organizer', 'volunteer', 'alumni'))
      or exists (select 1 from public.rc_pairs pp where pp.mentor_id = p_person)
      or exists (select 1 from public.rc_labels l where l.person_id = p_person and l.label not in ('student', 'mentee'))
$$;

-- 人那一邊：一個人一列。可以寄的才有 email；不可以的只有原因。
create or replace function public.ml_people_emails()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', x.id,
      'email', case when x.email is not null and x.allowed then x.email end,
      'why', case when x.email is null then 'no_email' when not x.allowed then 'no_consent' end))
    from (
      select pe.id,
             coalesce((select nullif(lower(trim(u.email)), '') from auth.users u where u.id = pe.profile_id),
                      nullif(lower(trim(pe.email)), ''),
                      (select lower(trim(i.value)) from public.rc_identities i where i.person_id = pe.id and i.kind = 'email' order by i.verified desc, i.id limit 1)) as email,
             -- 還在念高中的學員一定要自己勾；其他人是「一起做事的人」或「自己勾了」
             case when pe.kind = 'student' then coalesce(pr.newsletter_opt_in, false)
                  else coalesce(pr.newsletter_opt_in, false) or public.ml_is_partner(pe.id) end as allowed
        from public.people pe left join public.profiles pr on pr.id = pe.profile_id
       where pe.forgotten_at is null
    ) x), '[]'::jsonb);
end $$;

-- 記一次聯絡。p：{ title, sent_on, note, school_ids: [...], n_emails, n_people }
create or replace function public.sc_outreach_save(p jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_ids uuid[];
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if trim(coalesce(p->>'title', '')) = '' then raise exception 'need_outreach_title' using errcode = 'P0001'; end if;
  if length(p->>'title') > 160 or length(coalesce(p->>'note', '')) > 2000 then raise exception 'too_long' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p->'school_ids', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p->'school_ids', '[]'::jsonb)) > 5000 then raise exception 'bad_school_list' using errcode = 'P0001'; end if;
  select coalesce(array_agg(distinct s.id), '{}') into v_ids
    from jsonb_array_elements_text(coalesce(p->'school_ids', '[]'::jsonb)) t(v) join public.sc_schools s on s.id::text = t.v;
  insert into public.sc_outreach (title, sent_on, note, n_emails, n_people, created_by)
  values (trim(p->>'title'), coalesce(nullif(p->>'sent_on', '')::date, current_date), coalesce(p->>'note', ''),
          greatest(coalesce(nullif(p->>'n_emails', '')::int, 0), 0), greatest(coalesce(nullif(p->>'n_people', '')::int, 0), 0), auth.uid())
  returning id into v_id;
  insert into public.sc_outreach_schools (outreach_id, school_id) select v_id, unnest(v_ids);
  perform public.rc_log_it('sc_outreach_save', v_id, null, jsonb_build_object('title', trim(p->>'title'), 'schools', coalesce(array_length(v_ids, 1), 0), 'emails', p->'n_emails', 'people', p->'n_people'));
  return v_id;
end $$;

-- 最近的聯絡紀錄（新的在前，最多 200 筆），每一筆帶哪幾所學校的 id（挑名單的時候用來排除）。
create or replace function public.sc_outreach_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return jsonb_build_object('can_manage', public.rc_can_manage(), 'entries', coalesce((select jsonb_agg(to_jsonb(x) order by x.sent_on desc, x.created_at desc)
    from (select o.id, o.title, o.sent_on, o.note, o.n_emails, o.n_people, o.created_at,
                 coalesce((select jsonb_agg(os.school_id) from public.sc_outreach_schools os where os.outreach_id = o.id), '[]'::jsonb) as schools
            from public.sc_outreach o order by o.sent_on desc, o.created_at desc limit 200) x), '[]'::jsonb));
end $$;

-- 一所學校被聯絡過哪幾次
create or replace function public.sc_outreach_of(p_school uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'sent_on', o.sent_on, 'note', o.note) order by o.sent_on desc, o.created_at desc)
    from public.sc_outreach o join public.sc_outreach_schools os on os.outreach_id = o.id where os.school_id = p_school), '[]'::jsonb);
end $$;

create or replace function public.sc_outreach_delete(p_id uuid)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v jsonb;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  select to_jsonb(o) into v from public.sc_outreach o where id = p_id;
  if v is null then return false; end if;
  delete from public.sc_outreach where id = p_id;
  perform public.rc_log_it('sc_outreach_delete', p_id, v, null);
  return true;
end $$;

revoke all on function public.ml_school_emails(), public.ml_people_emails(), public.ml_is_partner(uuid), public.sc_outreach_save(jsonb), public.sc_outreach_list(),
  public.sc_outreach_of(uuid), public.sc_outreach_delete(uuid) from public, anon, authenticated;
grant execute on function public.ml_school_emails(), public.ml_people_emails(), public.sc_outreach_save(jsonb), public.sc_outreach_list(),
  public.sc_outreach_of(uuid), public.sc_outreach_delete(uuid) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  api as (select unnest(array['ml_school_emails', 'ml_people_emails', 'sc_outreach_save', 'sc_outreach_list', 'sc_outreach_of', 'sc_outreach_delete']) as proname),
  t as (
    select (select count(*) = 2 from pg_tables where schemaname = 'public' and tablename in ('sc_outreach', 'sc_outreach_schools') and rowsecurity) as tables_ok,
           (select bool_and(not has_table_privilege('authenticated', c.oid, 'select') and not has_table_privilege('anon', c.oid, 'select'))
              from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('sc_outreach', 'sc_outreach_schools')) as tables_closed,
           (select count(*) = 6 and bool_and(not has_function_privilege('anon', fn.oid, 'execute')) from fn join api using (proname)) as anon_out,
           (select body like '%if not public.rc_can_manage() then raise exception%' from fn where proname = 'ml_people_emails') as people_gate,
           (select body like '%when pe.kind = ''student'' then coalesce(pr.newsletter_opt_in, false)%'
               and body like '%case when x.email is not null and x.allowed then x.email end%' from fn where proname = 'ml_people_emails') as consent_ok,
           (select body like '%l.label not in (''student'', ''mentee'')%' and body not like '%''student'', ''mentee'', ''mentor''%' from fn where proname = 'ml_is_partner') as partner_ok,
           (select bool_and(body like '%rc_can_view()%') from fn where proname in ('ml_school_emails', 'sc_outreach_list', 'sc_outreach_of')) as read_gate,
           (select bool_and(body like '%if not public.rc_can_manage() then raise exception%') from fn where proname in ('sc_outreach_save', 'sc_outreach_delete')) as write_gate,
           (select not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'ml_is_partner') as inner_closed,
           (select bool_and(body not like '%net.http%' and body not like '%mail_outbox%' and body not like '%send_pending_mail%') from fn join api using (proname)) as no_send
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when tables_ok and tables_closed and anon_out and people_gate and consent_ok and partner_ok and read_gate and write_gate and inner_closed and no_send then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '兩張表在、RLS 開著', 'true', tables_ok::text, case when tables_ok then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 兩張表不開給前端', 'true', tables_closed::text, case when tables_closed then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 沒登入的人六支都叫不到', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 人的 email 只有管得了紀錄的人拿得到', 'true', people_gate::text, case when people_gate then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 還在念高中的學員要自己勾了電子報才給 email；不給的只回原因、不回 email', 'true', consent_ok::text, case when consent_ok then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 學員與 mentee 不算「一起做事的人」', 'true', partner_ok::text, case when partner_ok then 'PASS' else 'FAIL' end from t
  union all select 7, '學校的 email 與聯絡紀錄：讀得到紀錄的人看得到', 'true', read_gate::text, case when read_gate then 'PASS' else 'FAIL' end from t
  union all select 8, '記一次聯絡、刪掉：管得了紀錄的人', 'true', write_gate::text, case when write_gate then 'PASS' else 'FAIL' end from t
  union all select 9, '裡面用的 ml_is_partner 前端叫不到', 'true', inner_closed::text, case when inner_closed then 'PASS' else 'FAIL' end from t
  union all select 10, '★ 這一支沒有任何寄信的東西（網站不群發）', 'true', no_send::text, case when no_send then 'PASS' else 'FAIL' end from t
) x order by ord;
