-- ============================================================================
-- 2027-03-17 有登入帳號的 BT 朋友與學員，在「設定」一次刪掉（帳號與紀錄一起）
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 先跑這一支，再把網站推上去。反過來的話那顆鈕按了會說刪不了，其他照常。
--
-- Paul 2026-12-11：「why is this BT testing account, which I created using the public personal link, cannot be deleted?
--   It's not a member's account or cadre's account.」
-- 原因：forget_person 是 2026-12-01 寫的，那時候只有成員有帳號，所以看到有帳號就擋，叫人先去刪成員。
--   2026-11-27 之後填完個人連結的人也有帳號（BT 的朋友），這一道就擋錯人了。
--
-- 改的只有 forget_person 一支：
--   BT 的朋友（connection）與學員（student）：清紀錄，同時刪掉登入帳號。跟他自己按「刪除帳號」（delete_my_account）同一套清法。
--   幹部、校友、實習生：照舊擋（has_account）。他們有護照、故事、蓋章紀錄，要走「人與權限」的「從平台移除」。
--   還是只有 Co-President 按得了。記一筆在紀錄的變動裡，只記編號，不記名字。
--
-- 順手修一個漏的：刪掉一個人之後，他的頁面上還寫著「也叫過：原本的名字」。
--   原因：改名字的時候會自動把舊名字記進別名（rc_people_name_history），刪人是把名字改成空的，也被當成改名記了一筆。
--   現在刪掉的人不記；**以前刪過的人留下來的舊名字，這一支會一次清掉**（只清已經標成移除的人）。
-- ============================================================================
begin;

create or replace function public.forget_person(p_person uuid)
returns boolean language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare v_profile uuid; v_role text;
begin
  perform public.require_president();
  select profile_id into v_profile from public.people where id = p_person for update;
  if not found then raise exception 'no_such_person' using errcode = 'P0001'; end if;
  if v_profile is not null then
    select role into v_role from public.profiles where id = v_profile;
    if v_role is null or v_role not in ('connection', 'student') then raise exception 'has_account' using errcode = 'P0001'; end if;
  end if;
  perform public.rc_forget_rows(p_person);
  if v_profile is not null then
    update public.people set profile_id = null where id = p_person;
    delete from auth.users where id = v_profile;
  end if;
  perform public.rc_log_it('person_forget', p_person, null, case when v_profile is not null then to_jsonb('with_account'::text) end);
  return true;
end $$;
revoke all on function public.forget_person(uuid) from public, anon;
grant execute on function public.forget_person(uuid) to authenticated;

-- 改名字記舊名字：已經移除的人不記（2026-12-12）。其他行為一個字沒變。
create or replace function public.rc_people_name_history()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.forgotten_at is not null then return new; end if;
  if nullif(trim(coalesce(old.name_en, '')), '') is not null and lower(trim(old.name_en)) <> lower(trim(coalesce(new.name_en, ''))) then
    insert into public.rc_identities (person_id, kind, value, source) values (new.id, 'name_en', trim(old.name_en), 'renamed') on conflict do nothing;
  end if;
  if nullif(trim(coalesce(old.name_zh, '')), '') is not null and lower(trim(old.name_zh)) <> lower(trim(coalesce(new.name_zh, ''))) then
    insert into public.rc_identities (person_id, kind, value, source) values (new.id, 'name_zh', trim(old.name_zh), 'renamed') on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function public.rc_people_name_history() from public, anon, authenticated;

delete from public.rc_identities i using public.people p where p.id = i.person_id and p.forgotten_at is not null;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with f as (select regexp_replace(prosrc, '--[^\n]*', '', 'g') as src, has_function_privilege('anon', oid, 'execute') as anon_x, has_function_privilege('authenticated', oid, 'execute') as auth_x
               from pg_proc where oid = 'public.forget_person(uuid)'::regprocedure),
  t as (select src like '%require_president()%' as pres, src like '%not in (''connection'', ''student'')%has_account%' as members_out,
               src like '%rc_forget_rows(p_person)%delete from auth.users where id = v_profile%' as both_gone, not anon_x as anon_out, auth_x as auth_in,
               (select prosrc like '%new.forgotten_at is not null then return new%' from pg_proc where oid = 'public.rc_people_name_history()'::regprocedure)
                 and not exists (select 1 from public.rc_identities i join public.people p on p.id = i.person_id where p.forgotten_at is not null) as no_old_name from f)
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是, case when pres and members_out and both_gone and anon_out and auth_in and no_old_name then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 只有 Co-President 刪得了', 'true', pres::text, case when pres then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 幹部、校友、實習生的帳號照舊擋', 'true', members_out::text, case when members_out then 'PASS' else 'FAIL' end from t
  union all select 3, '紀錄與登入帳號一起刪', 'true', both_gone::text, case when both_gone then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒登入的人叫不動', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 5, '登入的人叫得動（門在裡面）', 'true', auth_in::text, case when auth_in then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 移除的人不留舊名字（以前刪過的也清掉了）', 'true', no_old_name::text, case when no_old_name then 'PASS' else 'FAIL' end from t
) x order by ord;
