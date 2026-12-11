-- ============================================================================
-- 2027-03-03 「現在還在念高中」照學生帳號自己填的年級自動勾
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS（最後一列是這一次自動勾了幾位，只是給你看的數字）。
--
-- Paul 2026-12-11：「it's really complicated for me to click for me to find out who they are or like if they're students. Can we not… automatically
--   counted them? Like if they were registered their account as a student and they put their… high school status in… and they say they were a
--   sophomore, then they're high school students. Like, can we not make that?」
-- Claude 提的規則，Paul 回「照建議做」：
--   - 學生帳號（profiles.role = 'student'）的年級是高一、高二、高三 → 名單上那一格自動勾（people.kind 從 guest 變 student）。
--   - 年級改成「已畢業」→ **不自動取消**。剛畢業的人可能還沒滿 18 歲，而取消那一格會打開兩道門（開得了個人連結；去向可以連名字公開）。
--     後台那個人的頁面會提醒一句，由管紀錄的人確認之後自己取消。
--
-- 現況（這一支之前）：註冊學生帳號、送過申請的人，名單上那一列建出來的時候本來就是勾著的。沒接起來的是這幾種：
--   BT 手動加進來、後來才連到學生帳號的人；被取消過、後來年級又變了的人。這一支把這幾種補起來。
--
-- 這一支做的事：
--   1. rc_hs_from_grade(帳號)：照上面那一條規則勾。只會把「來賓」變成「學員」，別的方向一律不動：
--      成員（幹部、校友）不動；已經勾著的不動；永遠不會取消。有改就記一筆（rc_log 的 hs_auto），管的人查得到是系統勾的。
--   2. 兩個觸發器：帳號的年級或身分**真的變了**的時候；名單上那一列**剛連到**一個帳號的時候。
--      管紀錄的人手動取消之後，只要那個學生沒有再改年級，系統不會自己勾回去。
--   3. rc_person_grade(人)：後台一個人的頁面讀他帳號上的年級，拿來印那一句提醒。只給看得到紀錄的人（rc_can_view，跟 rc_person 同一道門），
--      只回學生帳號的；幹部、校友的帳號回 null。
--   4. ★ 改資料的只有這一句：現在名單上連著學生帳號、年級是高一到高三、而那一格沒勾的來賓，補勾起來。
--
-- 沒有做的：
--   - 沒有新的表、沒有新的欄位、沒有動任何 RLS 政策。沒有重寫 rc_person、rc_save_person。
--   - 沒有任何一條路會自動取消那一格。
--   - 「誰要勾我已滿 18 歲」（rc_needs_adult）沒有動：它本來就把學生帳號算進去。
-- ============================================================================

begin;

create or replace function public.rc_hs_from_grade(p_profile uuid)
returns int language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r record; n int := 0;
begin
  if p_profile is null then return 0; end if;
  for r in
    update public.people pe set kind = 'student'
      from public.profiles pr
     where pr.id = p_profile and pe.profile_id = pr.id and pe.forgotten_at is null
       and pe.kind = 'guest' and pr.role = 'student' and pr.grade in ('高一', '高二', '高三')
    returning pe.id, pr.grade
  loop
    n := n + 1;
    perform public.rc_log_it('hs_auto', r.id, jsonb_build_object('kind', 'guest'), jsonb_build_object('kind', 'student', 'grade', r.grade));
  end loop;
  return n;
end $$;
revoke all on function public.rc_hs_from_grade(uuid) from public, anon, authenticated;

-- 帳號的年級或身分真的變了
create or replace function public.rc_hs_on_profile()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.grade is not distinct from old.grade and new.role is not distinct from old.role then return new; end if;
  perform public.rc_hs_from_grade(new.id);
  return new;
end $$;
revoke all on function public.rc_hs_on_profile() from public, anon, authenticated;
drop trigger if exists rc_hs_on_profile on public.profiles;
create trigger rc_hs_on_profile after insert or update of grade, role on public.profiles for each row execute function public.rc_hs_on_profile();

-- 名單上那一列剛連到一個帳號
create or replace function public.rc_hs_on_person()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.profile_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.profile_id is not distinct from old.profile_id then return new; end if;
  perform public.rc_hs_from_grade(new.profile_id);
  return new;
end $$;
revoke all on function public.rc_hs_on_person() from public, anon, authenticated;
drop trigger if exists rc_hs_on_person on public.people;
create trigger rc_hs_on_person after insert or update of profile_id on public.people for each row execute function public.rc_hs_on_person();

-- 後台一個人的頁面：他帳號上的年級（只回學生帳號的）
create or replace function public.rc_person_grade(p_person uuid)
returns text language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return (select pr.grade from public.people pe join public.profiles pr on pr.id = pe.profile_id
           where pe.id = p_person and pe.forgotten_at is null and pr.role = 'student' and coalesce(pr.grade, '') <> '');
end $$;
revoke all on function public.rc_person_grade(uuid) from public, anon;
grant execute on function public.rc_person_grade(uuid) to authenticated;

-- ★ 補勾：現在就符合規則、而那一格沒勾的人。勾了幾位記在一張暫時的表裡（跑完就丟），給下面那張驗收表印。
create temp table if not exists _hs_result (n int);
delete from _hs_result;
insert into _hs_result
  select coalesce(sum(public.rc_hs_from_grade(x.id)), 0)::int
    from (select distinct pr.id from public.profiles pr join public.people pe on pe.profile_id = pr.id
           where pr.role = 'student' and pr.grade in ('高一', '高二', '高三') and pe.kind = 'guest' and pe.forgotten_at is null) x;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_hs_from_grade', 'rc_hs_on_profile', 'rc_hs_on_person', 'rc_person_grade')) as fns,
      (select count(*) from pg_trigger tg where not tg.tgisinternal and ((tg.tgrelid = 'public.profiles'::regclass and tg.tgname = 'rc_hs_on_profile') or (tg.tgrelid = 'public.people'::regclass and tg.tgname = 'rc_hs_on_person'))) as trgs,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_hs_from_grade', 'rc_hs_on_profile', 'rc_hs_on_person')
          and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as helper_open,
      (select has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and p.prosrc like '%rc_can_view()%' and p.prosrc like '%pr.role = ''student''%'
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_person_grade') as grade_gate,
      coalesce((select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_hs_from_grade'), '') as src,
      (select count(*) from public.profiles pr join public.people pe on pe.profile_id = pr.id
        where pr.role = 'student' and pr.grade in ('高一', '高二', '高三') and pe.kind = 'guest' and pe.forgotten_at is null) as left_over,
      (select coalesce(max(n), 0) from _hs_result) as did
  ), c as (
    select *, (src like '%pe.kind = ''guest''%' and src like '%set kind = ''student''%' and src not like '%set kind = ''guest''%' and src not like '%''member''%') as one_way from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when fns = 4 and trgs = 2 and helper_open = 0 and coalesce(grade_gate, false) and one_way and left_over = 0 then 'PASS' else 'FAIL' end as 結果 from c
  union all select 1, '四支函式、兩個觸發器都在', '4|2', fns::text || '|' || trgs::text, case when fns = 4 and trgs = 2 then 'PASS' else 'FAIL' end from c
  union all select 2, '★ 自動勾的那三支前端叫不到', '0', helper_open::text, case when helper_open = 0 then 'PASS' else 'FAIL' end from c
  union all select 3, '★ 讀年級的那一支：要登入、要看得到紀錄，只回學生帳號的', 'true', coalesce(grade_gate, false)::text, case when coalesce(grade_gate, false) then 'PASS' else 'FAIL' end from c
  union all select 4, '★ 只會把來賓變成學員：不會取消、不碰成員', 'true', one_way::text, case when one_way then 'PASS' else 'FAIL' end from c
  union all select 5, '符合規則而還沒勾的人', '0', left_over::text, case when left_over = 0 then 'PASS' else 'FAIL' end from c
  union all select 6, '（給你看的）這一次自動勾了幾位', '', did::text, 'PASS' from c
) x order by ord;
drop table if exists _hs_result;
