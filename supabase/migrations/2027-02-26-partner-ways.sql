
-- 合作頁聯絡表單的「合作方式」多三種：活動經費、飲食、技能服務（2026-12-09）。
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 要先跑過 2027-02-17-partner-inquiries.sql（那一支建了表與送出那一支函式）。
--
-- Paul 2026-12-09：「問卷的合作方式要加入上面這個合作形式包括但不限於下面的 6 種選項」。
-- /partner/ 上面那六個圈是：活動經費、場地、飲食、技能服務、講者、學校合作。表單原本只有：場地、講者、學校、贊助、其他。
-- 現在表單是那六種加「其他」。
--
-- 這一支做什麼：
--   1. partner_inquiries.way 那一欄收的值多三個：funding（活動經費）、food（飲食）、skills（技能服務）。
--      原本的五個都留著。sponsor（贊助）表單上已經沒有這一顆，但以前送進來的那幾則是這個值，所以不拿掉。
--   2. send_partner_inquiry 跟著認得新的三種，通知信的標題與內文印對應的中英文。其他一個字都沒動：
--      必填、email 格式、一天 3 則、一小時 30 則、看不到的那一格、寄信的記號，全部跟 2027-02-17 那一支一樣。
--
-- 沒有動的：
--   - 既有的每一則都沒有動，沒有刪、沒有改。
--   - 那張表照舊開著 RLS、沒有任何政策、不發任何權限：前端一列都讀不到。
--   - 寄信那幾支（send_pending_mail、mail_outbox 的種類）都沒有動。
--
-- 這一支還沒跑的時候表單也不會壞：網頁送新的三種被擋（bad_way）時，會自己改用「其他」再送一次，
-- 並把他選的那一種寫在內容最前面（partner/index.html 最下面那一段）。跑過這一支之後，新的三種才會照原樣存進去、信的標題才會印對。
--
-- ⚠ 收信的信箱寫死在 send_partner_inquiry 裡（main@beyondtaiwannpo.com）。要換就改那一行再跑一次這一支。
-- ⚠ 之後如果重跑 2027-02-17-partner-inquiries.sql，要再跑一次這一支，不然送出那一支會退回只認五種。

begin;

-- ---------- 1. way 那一欄收的值 ----------
do $$
declare v_name text;
begin
  if to_regclass('public.partner_inquiries') is null then raise exception 'partner_inquiries 不在，先跑 2027-02-17-partner-inquiries.sql'; end if;
  for v_name in select conname from pg_constraint
                 where conrelid = 'public.partner_inquiries'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%way%' loop
    execute format('alter table public.partner_inquiries drop constraint %I', v_name);
  end loop;
  alter table public.partner_inquiries add constraint partner_inquiries_way_check
    check (way in ('funding', 'venue', 'food', 'skills', 'speaker', 'school', 'sponsor', 'other'));
end $$;

-- ---------- 2. 送一則（跟 2027-02-17 那一支一樣，只有合作方式那三行不同） ----------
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
  if v_way not in ('funding', 'venue', 'food', 'skills', 'speaker', 'school', 'sponsor', 'other') then raise exception 'bad_way' using errcode = 'P0001'; end if;
  if v_msg = '' then raise exception 'empty_message' using errcode = 'P0001'; end if;
  if (select count(*) from partner_inquiries i where lower(i.email) = v_email and i.created_at > now() - interval '24 hours') >= 3
     or (select count(*) from partner_inquiries i where i.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;

  insert into partner_inquiries (name, org, email, way, message, lang) values (v_name, v_org, v_email, v_way, v_msg, v_lang);

  -- 信：一封給 main@。寄不出去、排不進去都不擋這一則。
  begin
    v_wzh := case v_way when 'funding' then '活動經費' when 'venue' then '場地' when 'food' then '飲食' when 'skills' then '技能服務'
                        when 'speaker' then '講者' when 'school' then '學校合作' when 'sponsor' then '贊助' else '其他' end;
    v_wen := case v_way when 'funding' then 'event funding' when 'venue' then 'a venue' when 'food' then 'food and drink' when 'skills' then 'skills and services'
                        when 'speaker' then 'speaking' when 'school' then 'a school partnership' when 'sponsor' then 'sponsorship' else 'other' end;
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
    select coalesce((select pg_get_constraintdef(oid) from pg_constraint
                      where conrelid = 'public.partner_inquiries'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%way%' limit 1), '') as way_def,
           (select count(*) from pg_constraint where conrelid = 'public.partner_inquiries'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%way%') as way_n,
           coalesce((select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'send_partner_inquiry'), '') as src,
           coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.partner_inquiries')), false) as rls_on,
           (select count(*) from pg_policies where schemaname = 'public' and tablename = 'partner_inquiries') as pols,
           (has_table_privilege('anon', 'public.partner_inquiries', 'select') or has_table_privilege('anon', 'public.partner_inquiries', 'insert')
             or has_table_privilege('authenticated', 'public.partner_inquiries', 'select') or has_table_privilege('authenticated', 'public.partner_inquiries', 'insert')) as table_open,
           coalesce((select has_function_privilege('anon', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'send_partner_inquiry'), false) as anon_x,
           (select count(*) from public.partner_inquiries where way not in ('funding', 'venue', 'food', 'skills', 'speaker', 'school', 'sponsor', 'other')) as odd_rows
  ), c as (
    select *,
      (way_n = 1 and way_def like '%''funding''%' and way_def like '%''food''%' and way_def like '%''skills''%') as new_ok,
      (way_def like '%''venue''%' and way_def like '%''speaker''%' and way_def like '%''school''%' and way_def like '%''sponsor''%' and way_def like '%''other''%') as old_ok,
      (src like '%''funding'', ''venue'', ''food'', ''skills'', ''speaker'', ''school'', ''sponsor'', ''other''%' and src like '%活動經費%' and src like '%飲食%' and src like '%技能服務%') as fn_ok,
      (src like '%too_many%' and src like '%interval ''24 hours''%' and src like '%interval ''1 hour''%' and src like '%bad_email%' and src like '%empty_message%'
        and src like '%website%' and src like '%set_config(''bt.mail_internal'', ''1'', true)%' and src like '%set_config(''bt.mail_internal'', '''', true)%') as gates
    from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when new_ok and old_ok and fn_ok and gates and rls_on and pols = 0 and not table_open and anon_x and odd_rows = 0 then 'PASS' else 'FAIL' end as 結果 from c
  union all select 1, '★ way 那一欄多收三種：funding、food、skills（限制只有一條）', 'true', new_ok::text, case when new_ok then 'PASS' else 'FAIL' end from c
  union all select 2, '★ 原本的五種都還收（sponsor 留給以前的那幾則）', 'true', old_ok::text, case when old_ok then 'PASS' else 'FAIL' end from c
  union all select 3, '送出那一支認得八種，信裡印得出活動經費、飲食、技能服務', 'true', fn_ok::text, case when fn_ok then 'PASS' else 'FAIL' end from c
  union all select 4, '★ 門都還在（必填、email 格式、一天 3 則、一小時 30 則、看不到的那一格、寄信的記號）', 'true', gates::text, case when gates then 'PASS' else 'FAIL' end from c
  union all select 5, '★ 那張表照舊開著 RLS、沒有任何政策', 'true|0', rls_on::text || '|' || pols::text, case when rls_on and pols = 0 then 'PASS' else 'FAIL' end from c
  union all select 6, '★ 沒登入與登入的人照舊不能直接讀寫那張表', 'false', table_open::text, case when not table_open then 'PASS' else 'FAIL' end from c
  union all select 7, '沒登入的人照舊叫得到 send_partner_inquiry', 'true', anon_x::text, case when anon_x then 'PASS' else 'FAIL' end from c
  union all select 8, '既有的每一則都還合規定（一則都沒有被擋在外面）', '0', odd_rows::text, case when odd_rows = 0 then 'PASS' else 'FAIL' end from c
) x order by ord;
