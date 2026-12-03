-- 帳號是哪一種，跟著這個人的職位走　2027-02-11（寫於 2026-12-04）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，每一列都要是 PASS。
-- **接在 2027-02-10-speaker-answered.sql 後面跑**（順序照日期）。
--
-- Paul 2026-12-04 的原話：
--   「there's a lot of people that has multiple role in our BT history. For example, he was a mentee and he graduated high school and became a
--    member. He was a speaker and he decided to join BT and he is now a member… right now it feels like pieces to pieces. They're not really
--    connected… there's account type, there's position, and there's labels, which is really complicated.」
--   看過做法（一個人只有一串身分，帳號是哪一種從身分算，不是另外設）回「Good. Build everything.」
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
-- 以前三件事各管各的：帳號是哪一種（profiles.role）、職位（positions）、標籤（從紀錄算）。給一個人職位不會改他的帳號，
-- 拿掉職位也不會，所以一位講者加入 BT 之後帳號還是「BT 的朋友」，一個沒有職位的測試帳號還是幹部、側欄還寫 Associate。
-- 這一支讓帳號跟著職位走：
--   1. account_type_for(人)（新的，前端叫不到）：照他的職位，帳號該是哪一種。
--        這一屆有職位 → cadre；以前的屆有職位 → alumni；名單上還是在學的高中生 → student；其他 → connection（BT 的朋友）。
--   2. account_join(人)（新的，前端叫不到）與 positions 上的 trigger positions_account：
--      **這一屆的職位一加上去，他的帳號就變成幹部**（原本是校友、BT 的朋友或學員的）。順便開護照那一列、記一筆變動紀錄。
--      名字排在 positions_rank 前面，所以接著跑的職級與預設工作區（2027-01-28）看到的已經是幹部。
--      實習生的帳號不動（實習生是另一個計畫）。沒有帳號的人不動（等他開了帳號再說）。
--      管不了「人與權限」的人，不管從哪一條路加進一筆 President 或 Senior Adviser 的職位，都不會把一個不是幹部的帳號變成那一級
--      （president_only_promotion）。加職位的門（set_position）本來就是同一批人，所以平常碰不到這一句；它擋的是別條會寫 positions 的路。
--   3. account_follow(人)（新的，Co-President 與 Senior Adviser 叫得到）：把一個人的帳號對回他的職位，兩個方向都做。
--        這一屆有職位、帳號不是幹部 → 變成幹部（同上）。
--        帳號是幹部、這一屆沒有職位 → 照 account_type_for 變成校友、學員或 BT 的朋友；職級回到 member、帳號上的 team 清掉、
--          每一個工作區拿掉、對外團隊頁那兩個勾關掉（跟換屆 end_term 對沒留下來的人做的事一樣），記一筆變動紀錄。
--        其他情況不動。**校友、BT 的朋友、學員三種之間不會互相改**（有的校友是用校友碼進來的，資料庫裡沒有他以前的職位）。
--        不能對自己做（cannot_end_self）。
--      **拿掉職位那一刻資料庫不會自己降**：改 team 在畫面上是「先刪再加」，自己降的話每改一次 team 就被收回一次存取。
--      所以是畫面在「拿掉這一屆最後一筆職位」之後叫這一支，按之前會先講清楚。
--   4. roster()（人與權限的名單）：有職位的人都列（以前只列名單上是成員的，還勾著在念高中的人給了職位也不出現）。
--
-- 誰看得到什麼，改了的與沒改的：
--   - **沒有新的表、沒有新的欄位、沒有動任何一條 RLS 政策。**
--   - 會改資料的只有上面第 2、3 點：profiles.role（與跟著它的那幾格）、passports 多一列、assignments 少幾列。**這一支跑的時候一列都不改**，
--     之後有人加職位、或按那一顆鈕才會。驗收表最後兩列只是數給你看現在有幾個人對不上，不會動他們。
--   - 加職位的門照舊（set_position：Co-President 與 Senior Adviser）。多出來的效果是那個人的帳號變成幹部，所以他登入看得到幹部的頁面。
--   - roster() 照舊只給 Co-President 與 Senior Adviser。對外的名單（這一屆的團隊頁、前幾屆的名單）沒有動，還在念高中的人照舊不出現。
--
-- ⚠ 重跑順序：這一支重新定義了 roster()（2027-01-17 之後最後一版）。之後重跑定義 roster() 的那一支，要再跑一次這一支。
--   roster() 是從資料庫裡現在那一份**一字不差抄過來**，只改 where 那一行（寫了 2027-02-11）。

begin;

-- ---------- 1. 照職位，帳號該是哪一種 ----------
create or replace function public.account_type_for(p_person uuid)
returns text language sql stable security definer
set search_path = public, pg_temp
as $$
  select case
    when exists (select 1 from positions po join terms t on t.id = po.term_id and t.status = 'current' where po.person_id = pe.id) then 'cadre'
    when exists (select 1 from positions po where po.person_id = pe.id) then 'alumni'
    when pe.kind = 'student' and (pe.grad_year is null or pe.grad_year >= extract(year from now())::int) then 'student'
    else 'connection' end
    from people pe where pe.id = p_person;
$$;
revoke all on function public.account_type_for(uuid) from public, anon, authenticated;

-- ---------- 2. 這一屆有職位 → 帳號變成幹部 ----------
-- 回新的身分（有改的時候）或 null（沒有帳號、這一屆沒有職位、本來就是幹部、是實習生）。
create or replace function public.account_join(p_person uuid)
returns text language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_profile uuid; v_role text;
begin
  select profile_id into v_profile from people where id = p_person and forgotten_at is null;
  if v_profile is null then return null; end if;
  if public.account_type_for(p_person) <> 'cadre' then return null; end if;
  select role into v_role from profiles where id = v_profile for update;
  if v_role is null or v_role not in ('alumni', 'connection', 'student') then return null; end if;
  -- 管不了「人與權限」的人不能把一個不是幹部的帳號直接變成 President 或 Senior Adviser（職級是從職位的頭銜算的）。
  -- is_president() 現在跟 is_senior() 是同一道門（「人與權限」那個工作區），所以從 set_position 進來的人都過得了。
  -- auth.uid() 是 null 的時候是 SQL Editor 或遷移檔在跑，不擋。
  if auth.uid() is not null and not public.is_president() and exists (
       select 1 from positions po join terms t on t.id = po.term_id and t.status = 'current'
        where po.person_id = p_person and public.rank_of_title(po.title_en) in ('president', 'senior_adviser')) then
    raise exception 'president_only_promotion' using errcode = 'P0001';
  end if;
  update profiles set role = 'cadre' where id = v_profile;
  insert into passports (id) values (v_profile) on conflict (id) do nothing;
  perform public.log_role_change(v_profile, 'role', v_role, 'cadre');
  return 'cadre';
end $$;
revoke all on function public.account_join(uuid) from public, anon, authenticated;

create or replace function public.positions_account_trg()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  perform public.account_join(new.person_id);
  return new;
end $$;
revoke all on function public.positions_account_trg() from public, anon, authenticated;
-- 名字排在 positions_guest_to_member、positions_rank 前面（同一個時機的 trigger 照名字順序跑）：先變成幹部，再算職級、勾預設工作區。
drop trigger if exists positions_account on public.positions;
create trigger positions_account after insert or update of term_id, person_id on public.positions
  for each row execute function public.positions_account_trg();

-- ---------- 3. 把一個人的帳號對回他的職位（兩個方向） ----------
create or replace function public.account_follow(p_person uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_profile uuid; v_role text; v_want text; v_n int;
begin
  perform public.require_senior();
  if not exists (select 1 from people where id = p_person) then raise exception 'no_such_person' using errcode = 'P0001'; end if;
  select profile_id into v_profile from people where id = p_person and forgotten_at is null;
  if v_profile is null then return jsonb_build_object('changed', false, 'why', 'no_account'); end if;
  select role into v_role from profiles where id = v_profile for update;
  v_want := public.account_type_for(p_person);
  if v_role = 'intern' then return jsonb_build_object('changed', false, 'why', 'intern', 'role', v_role); end if;
  if v_want = 'cadre' then
    if v_role = 'cadre' then return jsonb_build_object('changed', false, 'why', 'same', 'role', v_role); end if;
    perform public.account_join(p_person);
    perform public.sync_rank(p_person);
    -- 預設工作區：平常是加職位那一刻 positions_rank 勾的，那時候他還不是幹部所以沒勾到，這裡補。
    perform public.position_defaults(po.id) from positions po join terms t on t.id = po.term_id and t.status = 'current' where po.person_id = p_person;
    return jsonb_build_object('changed', true, 'was', v_role, 'role', 'cadre');
  end if;
  -- 校友、BT 的朋友、學員之間不互相改。
  if v_role <> 'cadre' then return jsonb_build_object('changed', false, 'why', 'not_cadre', 'role', v_role); end if;
  if v_profile = auth.uid() then raise exception 'cannot_end_self' using errcode = 'P0001'; end if;
  update profiles set role = v_want, board_role = 'member', team = null, public_profile = false, public_approved = false where id = v_profile;
  delete from assignments where user_id = v_profile;
  get diagnostics v_n = row_count;
  perform public.log_role_change(v_profile, 'role', 'cadre', v_want);
  return jsonb_build_object('changed', true, 'was', 'cadre', 'role', v_want, 'workspaces', v_n);
end $$;
revoke all on function public.account_follow(uuid) from public, anon;
grant execute on function public.account_follow(uuid) to authenticated;

-- ---------- 4. 人與權限的名單：有職位的人都列 ----------
create or replace function public.roster()
 RETURNS TABLE(person_id uuid, profile_id uuid, name_zh text, name_en text, role text, board_role text, team text, positions jsonb, workspaces jsonb, note text, pending_code text, maybe_dup uuid[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select pe.id, pe.profile_id,
         coalesce(pr.name_zh, pe.name_zh), coalesce(pr.name_en, pe.name_en),
         pr.role, pr.board_role, pr.team,
         coalesce((select jsonb_agg(jsonb_build_object('term', po.term_id, 'title_zh', po.title_zh, 'title_en', po.title_en, 'team', po.team)
                                    order by t.starts_on desc)
                     from positions po join terms t on t.id = po.term_id where po.person_id = pe.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('id', a.workspace_id, 'level', a.level) order by a.workspace_id)
                     from assignments a where a.user_id = pe.profile_id), '[]'::jsonb),
         pe.note,
         (select c.code from invite_codes c where c.person_id = pe.id and c.uses_left > 0 and c.email is null and c.revoked_at is null limit 1),
         (select array_agg(o.id) from people o
           where o.id <> pe.id and o.kind = 'member' and pe.name_en is not null and lower(o.name_en) = lower(pe.name_en)
             -- 2026-12-17：跟 Records 的「可能重複」同一套判斷。說過不是同一個人的、系統比過判成兩個人的，都不標。
             and not exists (select 1 from rc_not_same n where n.a = least(pe.id, o.id) and n.b = greatest(pe.id, o.id))
             and coalesce(public.rc_dup_verdict(pe.id, o.id)->>'verdict', 'unsure') <> 'different')
    from people pe left join profiles pr on pr.id = pe.profile_id
   -- 2027-02-11：有職位的人都列，不管名單上是哪一種（以前只列 kind = 'member'，還勾著「現在還在念高中」的人給了職位也不會出現）。
   where public.is_senior() and (pe.kind = 'member' or exists (select 1 from positions po where po.person_id = pe.id))
   order by (pr.role = 'cadre') desc nulls last, pr.board_role, coalesce(pr.name_en, pe.name_en);
$function$;

revoke all on function public.roster() from public, anon;
grant execute on function public.roster() to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body, p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
  ), t as (
    select
      (select not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'account_type_for') as type_internal,
      (select not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'account_join') as join_internal,
      (select body like '%not in (''alumni'', ''connection'', ''student'')%' and body like '%president_only_promotion%' and body like '%log_role_change%'
          and body like '%insert into passports%' from fn where proname = 'account_join') as join_ok,
      (select count(*) = 1 from pg_trigger where tgrelid = 'public.positions'::regclass and tgname = 'positions_account' and not tgisinternal) as trg,
      (select 'positions_account' < min(tgname) from pg_trigger where tgrelid = 'public.positions'::regclass and not tgisinternal and tgname <> 'positions_account') as trg_first,
      (select body like '%require_senior()%' and body like '%cannot_end_self%' and body like '%delete from assignments%' and body like '%log_role_change%' and body like '%position_defaults(po.id)%'
          and body like '%if v_role <> ''cadre'' then return%' from fn where proname = 'account_follow') as follow_ok,
      (select not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'account_follow') as follow_closed,
      (select body like '%public.is_senior() and (pe.kind = ''member'' or exists%' from fn where proname = 'roster') as roster_ok,
      (select not has_function_privilege('anon', oid, 'execute') from fn where proname = 'roster') as roster_closed,
      (select body not like '%account_follow%' and body not like '%account_type_for%' from fn where proname = 'delete_position') as del_plain,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('profiles', 'people', 'positions', 'assignments', 'passports')) as pol,
      (select count(*) from people pe join profiles pr on pr.id = pe.profile_id where pe.forgotten_at is null and pr.role = 'cadre' and public.account_type_for(pe.id) <> 'cadre') as loose,
      (select count(*) from people pe join profiles pr on pr.id = pe.profile_id where pe.forgotten_at is null and pr.role in ('alumni', 'connection', 'student') and public.account_type_for(pe.id) = 'cadre') as lag
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when type_internal and join_internal and join_ok and trg and trg_first and follow_ok and follow_closed and roster_ok and roster_closed and del_plain then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 算帳號該是哪一種、把帳號變成幹部那兩支，前端都叫不到', 'true', coalesce((type_internal and join_internal)::text, '（函式不在）'), case when type_internal and join_internal then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 變成幹部：只動校友、BT 的朋友、學員；管不了人與權限的人升不到最高兩級；記變動紀錄、開護照那一列', 'true', coalesce(join_ok::text, '（函式不在）'), case when join_ok then 'PASS' else 'FAIL' end from t
  union all select 3, '加職位的時候會跑，而且排在算職級之前', 'true', coalesce((trg and trg_first)::text, 'false'), case when trg and trg_first then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 對回職位那一支：門是 Co-President 與 Senior Adviser、不能對自己、校友與朋友與學員之間不互相改、記變動紀錄', 'true', coalesce(follow_ok::text, '（函式不在）'), case when follow_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 那一支沒登入叫不到', 'true', coalesce(follow_closed::text, '（函式不在）'), case when follow_closed then 'PASS' else 'FAIL' end from t
  union all select 6, '名單：有職位的人都列，照舊只給 Co-President 與 Senior Adviser、沒登入叫不到', 'true', coalesce((roster_ok and roster_closed)::text, '（函式不在）'), case when roster_ok and roster_closed then 'PASS' else 'FAIL' end from t
  union all select 7, '拿掉職位那一支沒有動（資料庫不會自己降）', 'true', coalesce(del_plain::text, '（函式不在）'), case when del_plain then 'PASS' else 'FAIL' end from t
  union all select 8, '（參考）這五張表的 RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
  union all select 9, '（參考）帳號是幹部、這一屆沒有職位的人數。這一支不會動他們，到名單最底下那一組一位一位看', '（看一眼就好）', loose::text, 'PASS' from t
  union all select 10, '（參考）這一屆有職位、帳號還不是幹部的人數。這一支不會動他們，打開那個人按「照職位更新帳號」', '（看一眼就好）', lag::text, 'PASS' from t
) x order by ord;
