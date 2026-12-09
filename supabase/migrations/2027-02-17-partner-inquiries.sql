-- 合作頁的聯絡表單：外面的人填完送出，存一份、寄一封通知到 main@（2026-12-08）。
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 要先跑過 2027-01-10-site-feedback.sql 與更早那幾支（用到 mail_outbox、mail_tail、send_pending_mail）。
--
-- Paul 2026-12-08 貼了 /partner/「怎麼開始」那一塊（原本只有一個 email）：「這邊改成一個 build in 一個 contact form」。
-- 送出之後內容要去哪裡，他選的是「存後台，並寄通知信」。
--
-- 這一支做什麼：
--   1. 一張新的表 partner_inquiries：名字、單位、email、想怎麼合作（場地／講者／學校／贊助／其他）、他寫的內容、他看的是中文還英文那一版、什麼時候送的。
--      開 RLS、不發任何權限、沒有任何政策：**前端一列都讀不到，登入的幹部也讀不到。** 要看只能進 Supabase 後台的 Table Editor，或是看那一封信。
--   2. send_partner_inquiry(內容)：**沒登入的人也叫得到**（這一頁本來就是給外面的人看的）。
--      門都在這一支裡面：名字、email、內容必填；email 要長得像 email；合作方式只收那五種；名字 100 字、單位 200 字、內容 4000 字。
--      擋濫填：同一個 email 一天最多 3 則；所有人加起來一小時最多 30 則。超過回 too_many，畫面會請他改寄 email。
--      還有一格人看不到的欄位（website）。真人不會填，亂填表單的程式會填；那一格有東西就假裝收下，其實什麼都不存、不寄。
--      存好之後排一封信給 main@beyondtaiwannpo.com 並馬上試著寄。信寄不出去、排不進去都不擋這一則：它已經存在表裡了。
--   4. 寄信那一支（send_pending_mail）的門多開一條縫（2026-12-09 補）。它原本第一行是「不是登入的幹部就不寄」，
--      而填這張表的人沒有登入，所以第一版信排進去了卻寄不出去，要等到有幹部打開後台才會被順便寄出（Paul 測試那一封就是這樣沒收到）。
--      現在：是幹部，**或是**資料庫裡面自己人叫的（先立一個只在這一筆交易裡有效的記號 bt.mail_internal），都寄。
--      做法是把線上現在那一支讀出來、只換那一行、再裝回去；其他一個字都不動，所以不會把別支遷移檔後來改過的東西蓋掉。
--      那個記號從網站上立不了（前端只叫得到 public 裡開放的函式，叫不到 set_config），而且就算立了，能做的也只是「把排好的信寄出去」。
--   3. mail_outbox 的種類多一種 partner_new。**原本有哪幾種就留哪幾種**：讀現在的清單再加一個，不是整份重寫。
--
-- 沒有動的：
--   - 沒有動任何既有的表、既有的 RLS 政策。寄信那幾支只動了 send_pending_mail 開頭那一行（見上面第 4 點）。
--   - 沒有後台的收件匣頁。這一版是「信進 main@ 的信箱，資料庫留一份底」。要在後台看得到是下一步。
--   - 沒有刪除、沒有自動清掉舊的。裡面是外面的人的名字與 email，要刪進 Table Editor 刪。
--
-- ⚠ 收信的信箱寫死在 send_partner_inquiry 裡（main@beyondtaiwannpo.com）。要換就改那一行再跑一次這一支。
-- ⚠ 之後如果重跑任何一支會重建 mail_outbox 種類清單的遷移檔（2026-12-21-form-received-mail.sql 與更早那幾支），
--   要再跑一次這一支，不然 partner_new 會從清單上不見，信排不進去（表單本身還是存得進去）。

begin;

-- ---------- 1. 表 ----------
create table if not exists public.partner_inquiries (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  org        text not null default '',
  email      text not null,
  way        text not null check (way in ('venue', 'speaker', 'school', 'sponsor', 'other')),
  message    text not null,
  lang       text not null default 'zh' check (lang in ('zh', 'en')),
  created_at timestamptz not null default now()
);
create index if not exists partner_inquiries_created on public.partner_inquiries (created_at desc);
create index if not exists partner_inquiries_email on public.partner_inquiries (lower(email), created_at desc);
alter table public.partner_inquiries enable row level security;
revoke all on public.partner_inquiries from public, anon, authenticated;

-- ---------- 2. 信的種類多一種（讀現在的清單再加一個，原本的一種都不拿掉） ----------
do $$
declare v_name text; v_def text; v_kinds text[];
begin
  select conname, pg_get_constraintdef(oid) into v_name, v_def from pg_constraint
   where conrelid = 'public.mail_outbox'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%' limit 1;
  if v_def is null or v_def like '%''partner_new''%' then return; end if;
  select array_agg(distinct m[1]) into v_kinds from regexp_matches(v_def, '''([a-z_]+)''', 'g') m;
  execute format('alter table public.mail_outbox drop constraint %I', v_name);
  execute 'alter table public.mail_outbox add constraint mail_outbox_kind_check check (kind in ('
    || (select string_agg(quote_literal(k), ', ' order by k) from unnest(v_kinds || array['partner_new']) k) || '))';
end $$;

-- ---------- 2b. 寄信那一支的門：幹部，或是資料庫裡面自己人叫的 ----------
do $$
declare v_def text; v_old constant text := 'if not public.is_cadre() then raise exception ''not_cadre''';
begin
  select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'send_pending_mail' limit 1;
  if v_def is null then raise exception 'send_pending_mail 不在，先跑前面那幾支遷移檔'; end if;
  if v_def like '%bt.mail_internal%' then return; end if;
  if position(v_old in v_def) = 0 then raise exception 'send_pending_mail 開頭那一行跟預期的不一樣，沒有改。把這一段貼給寫程式的人看'; end if;
  execute replace(v_def, v_old, 'if not public.is_cadre() and coalesce(current_setting(''bt.mail_internal'', true), '''') <> ''1'' then raise exception ''not_cadre''');
end $$;

-- ---------- 3. 送一則 ----------
create or replace function public.send_partner_inquiry(p jsonb)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_to    constant text := 'main@beyondtaiwannpo.com';
  v_name  text := left(btrim(regexp_replace(coalesce(p->>'name', ''), '\s+', ' ', 'g')), 100);
  v_org   text := left(btrim(regexp_replace(coalesce(p->>'org', ''), '\s+', ' ', 'g')), 200);
  v_email text := lower(btrim(coalesce(p->>'email', '')));
  v_way   text := coalesce(p->>'way', '');
  v_msg   text := left(btrim(coalesce(p->>'message', '')), 4000);
  v_lang  text := case when p->>'lang' = 'en' then 'en' else 'zh' end;
  v_wzh text; v_wen text; v_who text; v_sub text; v_mail text;
begin
  -- 人看不到的那一格有東西：是程式在亂填。假裝收下。
  if btrim(coalesce(p->>'website', '')) <> '' then return true; end if;
  if v_name = '' then raise exception 'empty_name' using errcode = 'P0001'; end if;
  if length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = 'P0001'; end if;
  if v_way not in ('venue', 'speaker', 'school', 'sponsor', 'other') then raise exception 'bad_way' using errcode = 'P0001'; end if;
  if v_msg = '' then raise exception 'empty_message' using errcode = 'P0001'; end if;
  if (select count(*) from partner_inquiries i where lower(i.email) = v_email and i.created_at > now() - interval '24 hours') >= 3
     or (select count(*) from partner_inquiries i where i.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;

  insert into partner_inquiries (name, org, email, way, message, lang) values (v_name, v_org, v_email, v_way, v_msg, v_lang);

  -- 信：一封給 main@。寄不出去、排不進去都不擋這一則。
  begin
    v_wzh := case v_way when 'venue' then '場地' when 'speaker' then '講者' when 'school' then '學校' when 'sponsor' then '贊助' else '其他' end;
    v_wen := case v_way when 'venue' then 'a venue' when 'speaker' then 'speaking' when 'school' then 'a school visit' when 'sponsor' then 'sponsorship' else 'other' end;
    v_who := v_name || case when v_org <> '' then '（' || v_org || '）' else '' end;
    v_sub := '合作聯絡（' || v_wzh || '）：' || v_who || '　Partnership enquiry (' || v_wen || '): ' || v_name;
    v_mail := v_who || ' 從官網的合作頁送了一則訊息，想談的是：' || v_wzh || '。'
      || E'\n\n' || '回信請直接寄到他的 email：' || v_email
      || E'\n\n' || v_msg
      || E'\n\n[[en]]\n'
      || v_name || case when v_org <> '' then ' (' || v_org || ')' else '' end || ' sent a message from the Partner page about: ' || v_wen || '.'
      || E'\n\n' || 'Reply to them directly at: ' || v_email
      || E'\n\n' || v_msg
      || public.mail_tail('partner_new');
    insert into mail_outbox (to_email, subject, body, kind) values (v_to, v_sub, v_mail, 'partner_new');
    -- 填表的人沒有登入，寄信那一支平常只認幹部：立一個只在這一筆交易裡有效的記號，寄完收掉。
    begin
      perform set_config('bt.mail_internal', '1', true);
      perform public.send_pending_mail(20);
    exception when others then null;
    end;
    perform set_config('bt.mail_internal', '', true);
  exception when others then
    raise notice 'partner mail not queued: %', sqlerrm;
  end;
  return true;
end $$;
revoke all on function public.send_partner_inquiry(jsonb) from public;
grant execute on function public.send_partner_inquiry(jsonb) to anon, authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with t as (
    select to_regclass('public.partner_inquiries') is not null as has_table,
           coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.partner_inquiries')), false) as rls_on,
           (select count(*) from pg_policies where schemaname = 'public' and tablename = 'partner_inquiries') as pols,
           (has_table_privilege('anon', 'public.partner_inquiries', 'select') or has_table_privilege('anon', 'public.partner_inquiries', 'insert')
             or has_table_privilege('authenticated', 'public.partner_inquiries', 'select') or has_table_privilege('authenticated', 'public.partner_inquiries', 'insert')) as table_open,
           coalesce((select has_function_privilege('anon', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'send_partner_inquiry'), false) as anon_x,
           coalesce((select prosrc like '%too_many%' and prosrc like '%interval ''24 hours''%' and prosrc like '%interval ''1 hour''%'
                        and prosrc like '%bad_email%' and prosrc like '%empty_message%' and prosrc like '%website%'
                       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'send_partner_inquiry'), false) as gates,
           coalesce((select pg_get_constraintdef(oid) like '%''partner_new''%' from pg_constraint
                      where conrelid = 'public.mail_outbox'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%' limit 1), false) as has_kind,
           coalesce((select pg_get_constraintdef(oid) like '%''feedback_new''%' and pg_get_constraintdef(oid) like '%''invite''%' from pg_constraint
                      where conrelid = 'public.mail_outbox'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%' limit 1), false) as old_kinds,
           coalesce((select prosrc like '%not public.is_cadre() and coalesce(current_setting(''bt.mail_internal'', true), '''') <> ''1''%'
                       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'send_pending_mail'), false) as gate_ok,
           coalesce((select not has_function_privilege('anon', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'send_pending_mail'), false) as send_closed,
           coalesce((select prosrc like '%set_config(''bt.mail_internal'', ''1'', true)%' and prosrc like '%set_config(''bt.mail_internal'', '''', true)%'
                       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'send_partner_inquiry'), false) as flag_ok
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when has_table and rls_on and pols = 0 and not table_open and anon_x and gates and has_kind and old_kinds and gate_ok and send_closed and flag_ok then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ partner_inquiries 表在', 'true', has_table::text, case when has_table then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 那張表開了 RLS、沒有任何政策（前端一列都讀不到）', 'true|0', rls_on::text || '|' || pols::text, case when rls_on and pols = 0 then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 沒登入與登入的人都不能直接讀寫那張表', 'false', table_open::text, case when not table_open then 'PASS' else 'FAIL' end from t
  union all select 4, '沒登入的人叫得到 send_partner_inquiry', 'true', anon_x::text, case when anon_x then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 門都在（必填、email 格式、一天 3 則、一小時 30 則、看不到的那一格）', 'true', gates::text, case when gates then 'PASS' else 'FAIL' end from t
  union all select 6, '信的種類多了 partner_new', 'true', has_kind::text, case when has_kind then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 原本的種類都還在（看 feedback_new 與 invite）', 'true', old_kinds::text, case when old_kinds then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 寄信那一支：幹部或資料庫裡面自己人叫的才寄（門還在，只多一條縫）', 'true', gate_ok::text, case when gate_ok then 'PASS' else 'FAIL' end from t
  union all select 9, '★ 沒登入的人照舊叫不到寄信那一支', 'true', send_closed::text, case when send_closed then 'PASS' else 'FAIL' end from t
  union all select 10, '送出那一支會立記號、寄完收掉', 'true', flag_ok::text, case when flag_ok then 'PASS' else 'FAIL' end from t
) x order by ord;
