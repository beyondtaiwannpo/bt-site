-- 2027-02-19 開會提醒的排程寄不出信，修掉。
--
-- 怎麼壞的：
--   每 15 分鐘跑一次的排程（bt-meeting-mail）會叫 meeting_try_send()，它再叫 send_pending_mail() 把信寄出去。
--   send_pending_mail() 開頭有一道門：不是幹部就丟 not_cadre。排程跑的時候沒有任何人登入，所以每一次都被這道門擋掉，
--   而 meeting_try_send() 把錯誤吞掉了，看起來像沒事。結果：提醒信排進 outbox 之後要等到有幹部打開後台才會寄出去。
--   聯絡表單 2027-02-17 那一支遇過同一件事，那時候給那道門加了一個記號（bt.mail_internal），資料庫裡面自己人叫的就放行。
--
-- 這一支做什麼：
--   meeting_try_send() 叫 send_pending_mail() 之前立那個記號，叫完收掉。只有這一件。
--   meeting_try_send() 本來就誰都叫不到（public、anon、authenticated 的執行權限都收掉了），只有資料庫裡面那幾支排信的函式與排程會叫它，
--   所以這個改動不會讓任何人多一條寄信的路。send_pending_mail() 的門沒有動。
--
-- 要先跑過 2027-02-17-partner-inquiries.sql（那道門認記號是它加的）。這一支可以重跑。

begin;

do $$
begin
  if not coalesce((select prosrc like '%bt.mail_internal%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'send_pending_mail' limit 1), false) then
    raise exception '先跑 2027-02-17-partner-inquiries.sql，再跑這一支';
  end if;
end $$;

create or replace function public.meeting_try_send()
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  begin
    perform set_config('bt.mail_internal', '1', true);
    perform public.send_pending_mail(20);
  exception when others then null;
  end;
  perform set_config('bt.mail_internal', '', true);
end $$;
revoke all on function public.meeting_try_send() from public, anon, authenticated;

commit;

-- ---------- 驗收 ----------
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      coalesce((select prosrc like '%set_config(''bt.mail_internal'', ''1'', true)%' and prosrc like '%set_config(''bt.mail_internal'', '''', true)%'
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'meeting_try_send'), false) as flag_ok,
      coalesce((select not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'meeting_try_send'), false) as closed,
      coalesce((select prosrc like '%not public.is_cadre() and coalesce(current_setting(''bt.mail_internal'', true), '''') <> ''1''%'
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'send_pending_mail'), false) as gate_ok,
      coalesce((select not has_function_privilege('anon', p.oid, 'execute')
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'send_pending_mail'), false) as send_closed
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when flag_ok and closed and gate_ok and send_closed then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ meeting_try_send 寄信前立記號、寄完收掉', 'true', flag_ok::text, case when flag_ok then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 沒登入與登入的人都叫不到 meeting_try_send', 'true', closed::text, case when closed then 'PASS' else 'FAIL' end from t
  union all select 3, '寄信那一支的門還在（幹部，或是有記號）', 'true', gate_ok::text, case when gate_ok then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒登入的人照舊叫不到寄信那一支', 'true', send_closed::text, case when send_closed then 'PASS' else 'FAIL' end from t
) x order by ord;
