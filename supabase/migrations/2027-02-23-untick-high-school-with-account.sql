-- 2027-02-23 有帳號的人，「現在還在念高中」那一格也取消得了
--
-- Paul 2026-12-09 貼了一位的頁面：「why cant i untick this」。那一位 2020 到 2022 是學員、當時開了帳號，這一屆是幹部，
-- 名單上那一格還勾著，而且是灰的。
--
-- 怎麼來的：rc_save_person()（後台存一個人的基本資料）從 2026-12-01 第一版起，有帳號的人那一格一律不改，畫面也跟著鎖起來。
--   當時那一格是三選一（成員、學員、來賓），鎖起來是怕有人把有帳號的幹部改成學員。現在畫面上只剩一格勾選，送的只會是學員或來賓，
--   那個顧慮還在的只剩「成員不能被改掉」這一半。
--
-- 這一支只改 rc_save_person() 裡的一行，變成：
--   1. 有帳號的人：原本是成員的照舊不動（這一頁改不了成員）；也不能從這裡直接設成成員。其他的（學員、來賓）可以互換。
--   2. 不管有沒有帳號：那一格取消（送來的是來賓），而他有任何一屆的職位，就記成成員。
--      （加職位的時候來賓會自動變成員，見 2027-01-17 的 positions_guest_to_member；這一條補的是「先有職位、後取消勾選」的順序。）
--
-- 沒有做的一件事：**沒有**做成「一加職位就自動取消那一格」。BT 有還在念高中的幹部，那一格是他們不對外的那道門，
--   自動取消會把他們的門一起打開。所以取消永遠是管紀錄的人自己按的。
--
-- ⚠ 取消那一格會打開兩道門（跟沒有帳號的人取消的時候一樣）：開得了個人連結；他的去向可以連名字公開，前提照舊是本人自己勾了同意。
--
-- 誰做得了沒有變：管得了紀錄的人（rc_can_manage）。沒有新的表、沒有動 RLS。可以重跑。

begin;

do $$
declare v_def text;
  v_old constant text := 'case when p ? ''kind'' and profile_id is null then v_kind else kind end';
  v_new constant text := 'case when not (p ? ''kind'') then kind
                       when profile_id is not null and (kind = ''member'' or v_kind = ''member'') then kind
                       when v_kind = ''guest'' and exists (select 1 from public.positions po where po.person_id = people.id) then ''member''
                       else v_kind end';
begin
  select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rc_save_person' limit 1;
  if v_def is null then raise exception 'rc_save_person 不在，先跑前面那幾支遷移檔'; end if;
  if v_def like '%when profile_id is not null and (kind = ''member'' or v_kind = ''member'') then kind%' then return; end if;
  if position(v_old in v_def) = 0 then raise exception 'rc_save_person 裡那一行跟預期的不一樣，沒有改。把這一段貼給寫程式的人看'; end if;
  execute replace(v_def, v_old, v_new);
end $$;

commit;

-- ---------- 驗收 ----------
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      coalesce((select prosrc like '%when profile_id is not null and (kind = ''member'' or v_kind = ''member'') then kind%'
                   and prosrc like '%when v_kind = ''guest'' and exists (select 1 from public.positions po where po.person_id = people.id) then ''member''%'
                   and prosrc not like '%and profile_id is null then v_kind else kind end%'
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_save_person'), false) as rule_ok,
      coalesce((select prosrc like '%if not public.rc_can_manage() then raise exception ''not_records_manager''%'
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_save_person'), false) as gate_ok,
      coalesce((select not has_function_privilege('anon', p.oid, 'execute')
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_save_person'), false) as anon_closed,
      (select count(*) from public.people pe where pe.kind = 'student' and pe.forgotten_at is null
          and exists (select 1 from public.positions po join public.terms tm on tm.id = po.term_id and tm.status = 'current' where po.person_id = pe.id)) as ticked_now
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when rule_ok and gate_ok and anon_closed then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 有帳號的人那一格也改得了；成員照舊不動；取消而有職位的記成成員', 'true', rule_ok::text, case when rule_ok then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 照舊只有管得了紀錄的人存得了', 'true', gate_ok::text, case when gate_ok then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 沒登入的人叫不到', 'true', anon_closed::text, case when anon_closed then 'PASS' else 'FAIL' end from t
  union all select 4, '這一屆有職位、那一格還勾著的有幾位（看一下：還在念高中的幹部留著，不是的到他的頁面取消）', '看數字', ticked_now::text, 'PASS' from t
) x order by ord;
