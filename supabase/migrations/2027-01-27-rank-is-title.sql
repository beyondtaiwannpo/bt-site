-- 2027-01-27：職級只是頭銜，不再給任何權限。誰看得到什麼，全部看他被派進哪些工作區。
--
-- Paul 2026-11-28：「I am taking all rank out so now I am just gonna assign people into workspaces
-- whereas senior advisers are just gonna get senior workspaces by default」。
-- 同一天他選了：Co-President 也一樣預設進 Senior；進了 Senior 就跟 Co-President 完全一樣，不分；
-- 職級留著當頭銜（/team/ 對外頁、名單上的 CP、SA、DR）；預設是「改職級的當下自動加」。
--
-- 以前：Co-President 與 Senior Adviser 光靠職級就看得到、改得到全部（is_president()、is_senior() 看 board_role）。
-- 以後：is_president() 與 is_senior() 只看「在不在 Senior 工作區（custom:internal）」。職級是什麼都一樣。
--
-- 這一支做八件事，**順序不能換**：
--   1. 現在的每一位 Co-President 與 Senior Adviser 先放進 Senior（等級「管」）。
--      這一步一定在第 3 步前面，不然跑到一半 Paul 自己就被鎖在外面。
--   2. 現在的 Sponsorship Director（職位表上的 Director）先開「錢」那一格（等級「改」），跑完他們看到的跟以前一樣。
--   3. is_president()、is_senior() 改成只看 Senior。資料庫裡一百多處用這兩道門的地方一起跟著改。
--   4. 錢不再認 Sponsorship Director 這個職位，只認「錢」那一格（is_sponsorship_director() 拿掉）。
--   5. 職級改成 Co-President 或 Senior Adviser 的當下，自動放進 Senior（觸發器 rank_joins_senior）。
--      之後可以手動移出；改成別的職級不會自動移出，要移出到 Senior 那一格移。
--   6. 派人：Senior 裡的人本來就有全部，不另外寫指派（以前是「職級的人」不寫）。自己不能把自己移出 Senior。
--   7. 看職級的其他三處改看 Senior：建工作區時負責人要不要寫指派、回報信寄給誰、my_access 的 senior 那一格。
--   8. 新函式 senior_ids()：後台名單問「誰在 Senior」，畫「全部（Senior）」那一列。只給登入的幹部。
--
-- 沒有動任何一張表的 RLS 政策（政策裡呼叫的 is_president()、is_senior() 跟著第 3 步變）。
-- 重跑安全（指派 on conflict do nothing、函式 create or replace、觸發器先 drop 再建）。
-- ⚠ 但重跑一次，第 1 步會把「職級是 Co-President 或 Senior Adviser、之前被手動移出 Senior」的人再放回去。只跑一次就好。
-- 跑完看最下面那一張表，OVERALL 要是 PASS。

begin;

-- ---------- 1. 現在的 Co-President 與 Senior Adviser 先進 Senior ----------
insert into public.assignments (user_id, workspace_id, level, granted_by)
select p.id, 'custom:internal', 'manage', null
  from public.profiles p
 where p.role = 'cadre' and p.board_role in ('president', 'senior_adviser')
on conflict (user_id, workspace_id) do nothing;

-- ---------- 2. 現在的 Sponsorship Director 先開錢（跟 is_sponsorship_director() 同一個條件） ----------
insert into public.assignments (user_id, workspace_id, level, granted_by)
select distinct pe.profile_id, 'custom:money', 'edit', null::uuid
  from public.positions po
  join public.people pe on pe.id = po.person_id
  join public.terms t on t.id = po.term_id
  join public.profiles p on p.id = pe.profile_id and p.role = 'cadre'
 where t.status = 'current'
   and coalesce(po.team, '') ~* '^sponsorship'
   and coalesce(po.title_en, '') ~* 'director'
   and not exists (select 1 from public.assignments a where a.user_id = pe.profile_id and a.workspace_id = 'custom:internal')
on conflict (user_id, workspace_id) do nothing;

-- ---------- 3. 兩道門只看 Senior ----------
create or replace function public.is_president()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$ select public.in_internal(); $$;

create or replace function public.is_senior()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$ select public.in_internal(); $$;

-- ---------- 4. 錢只認「錢」那一格 ----------
create or replace function public.can_view_finance()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$ select public.is_senior() or public.ws_my_level('custom:money') is not null $$;
create or replace function public.can_edit_finance()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$ select public.is_president() or coalesce(public.ws_my_level('custom:money') in ('edit', 'manage'), false) $$;
drop function if exists public.is_sponsorship_director();

-- ---------- 5. 職級改成 Co-President 或 Senior Adviser 的當下自動進 Senior ----------
create or replace function public.rank_joins_senior()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.role = 'cadre' and new.board_role in ('president', 'senior_adviser')
     and (tg_op = 'INSERT' or old.board_role is distinct from new.board_role or old.role is distinct from new.role) then
    insert into assignments (user_id, workspace_id, level, granted_by)
    values (new.id, 'custom:internal', 'manage', auth.uid())
    on conflict (user_id, workspace_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.rank_joins_senior() from public, anon, authenticated;
drop trigger if exists profiles_rank_joins_senior on public.profiles;
create trigger profiles_rank_joins_senior
  after insert or update of board_role, role on public.profiles
  for each row execute function public.rank_joins_senior();

-- ---------- 6. 派人與移出 ----------
-- 照 2027-01-24-whole-bt-tools.sql 原樣，只換兩處：「職級的人不寫」改成「Senior 裡的人不寫」；自己不能移出 Senior。
create or replace function public.assign(p_target uuid, p_ws text, p_level text)
returns text language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_old text;
begin
  if not public.can_manage(p_ws) then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_ws = 'custom:money' and not (public.is_president() or coalesce(public.ws_my_level(p_ws) = 'manage', false)) then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_ws = 'custom:internal' and not public.is_president() then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_level not in ('view', 'edit', 'manage') then
    raise exception 'bad_level' using errcode = 'P0001';
  end if;
  if not exists (select 1 from workspaces where id = p_ws and active) then
    raise exception 'no_such_workspace' using errcode = 'P0001';
  end if;
  if not exists (select 1 from profiles where id = p_target and role = 'cadre') then
    raise exception 'not_a_cadre' using errcode = 'P0001';
  end if;
  -- 2027-01-27：Senior 裡的人本來就有一切，別的工作區不寫（寫了只會變成名單上一筆多餘的列）。Senior 那一格自己照常寫。
  if p_ws <> 'custom:internal' and exists (select 1 from assignments where user_id = p_target and workspace_id = 'custom:internal') then
    raise notice 'by_senior: % is in Senior and already has every workspace; nothing written', p_target;
    return 'by_senior';
  end if;
  select level into v_old from assignments where user_id = p_target and workspace_id = p_ws;
  if v_old = p_level then return p_level; end if;
  insert into assignments (user_id, workspace_id, level, granted_by)
  values (p_target, p_ws, p_level, auth.uid())
  on conflict (user_id, workspace_id) do update set level = excluded.level, granted_by = excluded.granted_by;
  perform public.log_role_change(p_target, 'assignment', coalesce(v_old, '') || '@' || p_ws, p_level || '@' || p_ws);
  return p_level;
end $$;

create or replace function public.unassign(p_target uuid, p_ws text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_old text;
begin
  if not public.can_manage(p_ws) then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_ws = 'custom:money' and not (public.is_president() or coalesce(public.ws_my_level(p_ws) = 'manage', false)) then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_ws = 'custom:internal' and not public.is_president() then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  -- 2027-01-27：職級不再給權限，Senior 是唯一的鑰匙。自己移出自己就再也進不來，所以不行（要別人移）。
  if p_ws = 'custom:internal' and p_target = auth.uid() then
    raise exception 'cannot_leave_internal' using errcode = 'P0001';
  end if;
  delete from assignments where user_id = p_target and workspace_id = p_ws returning level into v_old;
  if not found then return false; end if;
  perform public.log_role_change(p_target, 'assignment', v_old || '@' || p_ws, '@' || p_ws);
  return true;
end $$;

-- ---------- 7. 其他三處看 Senior，不看職級 ----------
-- 照原檔（2026-12-25-access-model.sql、2027-01-10-site-feedback.sql、2026-12-26-projects.sql）原樣，只換看職級的那一句。
create or replace function public.create_workspace(p_slug text, p_title_zh text, p_title_en text, p_owner uuid)
returns text language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id text;
begin
  perform public.require_senior();
  if coalesce(p_slug, '') !~ '^[a-z0-9-]{2,40}$' then
    raise exception 'bad_slug' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_title_zh), '') = '' and coalesce(btrim(p_title_en), '') = '' then
    raise exception 'empty_title' using errcode = 'P0001';
  end if;
  if p_owner is not null and not exists (select 1 from profiles where id = p_owner and role = 'cadre') then
    raise exception 'not_a_cadre' using errcode = 'P0001';
  end if;
  v_id := 'custom:' || p_slug;
  insert into workspaces (id, kind, title_zh, title_en, owner)
  values (v_id, 'custom', nullif(btrim(p_title_zh), ''), nullif(btrim(p_title_en), ''), p_owner)
  on conflict (id) do update set title_zh = excluded.title_zh, title_en = excluded.title_en, owner = excluded.owner, active = true;
  if p_owner is not null and not exists (select 1 from assignments where user_id = p_owner and workspace_id = 'custom:internal') then
    insert into assignments (user_id, workspace_id, level, granted_by) values (p_owner, v_id, 'manage', auth.uid())
    on conflict (user_id, workspace_id) do update set level = 'manage';
  end if;
  return v_id;
end $$;

create or replace function public.send_feedback(p jsonb)
returns uuid language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_uid uuid := auth.uid(); v_id uuid; v_name text; v_to text;
  v_kind text := coalesce(p->>'kind', '');
  v_body text := left(btrim(coalesce(p->>'body', '')), 4000);
  v_page text := left(btrim(coalesce(p->>'page', '')), 300);
  v_photos text[] := '{}'; v_one text;
  v_kzh text; v_ken text; v_short text; v_sub text; v_mail text;
begin
  if v_uid is null or not public.is_cadre() then raise exception 'not_cadre' using errcode = 'P0001'; end if;
  if v_kind not in ('bug', 'feature', 'other') then raise exception 'bad_kind' using errcode = 'P0001'; end if;
  if v_body = '' then raise exception 'empty_body' using errcode = 'P0001'; end if;
  if jsonb_typeof(p->'photos') = 'array' then
    if jsonb_array_length(p->'photos') > 4 then raise exception 'too_many_photos' using errcode = 'P0001'; end if;
    for v_one in select jsonb_array_elements_text(p->'photos') loop
      -- 只收自己資料夾裡、程式取的那種檔名；有 storage 的時候那個檔還要真的在。
      if v_one !~ ('^' || v_uid::text || '/[0-9]{13}-[a-z0-9]{6}\.(jpg|png|webp)$') then raise exception 'bad_photo' using errcode = 'P0001'; end if;
      if to_regclass('storage.objects') is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'feedback' and o.name = v_one) then
        raise exception 'bad_photo' using errcode = 'P0001';
      end if;
      v_photos := v_photos || v_one;
    end loop;
  end if;
  if (select count(*) from site_feedback f where f.author = v_uid and f.created_at > now() - interval '24 hours') >= 30 then
    raise exception 'too_many_today' using errcode = 'P0001';
  end if;

  insert into site_feedback (author, kind, body, page, photos) values (v_uid, v_kind, v_body, v_page, v_photos) returning id into v_id;

  -- 信：Senior 工作區（custom:internal）裡的每一個人一封（2027-01-27 起不看職級）（送的人自己不寄）。信寄不出去、排不進去都不擋這一則：它已經在收件匣裡了。
  begin
    select coalesce(nullif(btrim(coalesce(pr.name_en, '')), ''), nullif(btrim(coalesce(pr.name_zh, '')), ''), '(no name)') into v_name from profiles pr where pr.id = v_uid;
    v_kzh := case v_kind when 'bug' then '問題' when 'feature' then '想要的功能' else '其他' end;
    v_ken := case v_kind when 'bug' then 'a bug' when 'feature' then 'a feature request' else 'a note' end;
    v_short := left(regexp_replace(v_body, '\s+', ' ', 'g'), 40);
    v_sub := '後台回報（' || v_kzh || '）：' || v_short || '　Backstage report (' || v_ken || '): ' || v_short;
    v_mail := v_name || ' 從後台送了一則回報（' || v_kzh || '）。'
      || case when v_page <> '' then E'\n\n' || '他當時在：' || v_page else '' end
      || E'\n\n' || v_body
      || case when cardinality(v_photos) > 0 then E'\n\n' || '附了 ' || cardinality(v_photos) || ' 張圖，登入後台才看得到。' else '' end
      || E'\n\n' || '收件匣：https://beyondtaiwannpo.com/admin/people/#feedback'
      || E'\n\n[[en]]\n'
      || v_name || ' sent ' || v_ken || ' from Backstage.'
      || case when v_page <> '' then E'\n\n' || 'They were on: ' || v_page else '' end
      || E'\n\n' || v_body
      || case when cardinality(v_photos) > 0 then E'\n\n' || cardinality(v_photos) || ' picture(s) attached; sign in to Backstage to see them.' else '' end
      || E'\n\n' || 'Inbox: https://beyondtaiwannpo.com/admin/people/#feedback'
      || public.mail_tail('feedback_new');
    for v_to in
      select u.email from profiles pr join auth.users u on u.id = pr.id
       where pr.role = 'cadre' and exists (select 1 from assignments a where a.user_id = pr.id and a.workspace_id = 'custom:internal') and pr.id <> v_uid and coalesce(u.email, '') <> ''
    loop
      insert into mail_outbox (to_email, subject, body, kind) values (v_to, v_sub, v_mail, 'feedback_new');
    end loop;
    begin perform public.send_pending_mail(20); exception when others then null; end;
  exception when others then
    raise notice 'feedback mail not queued: %', sqlerrm;
  end;
  return v_id;
end $$;

create or replace function public.my_access()
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'role',  p.role,
    'rank',  p.board_role,
    'senior', p.role = 'cadre' and public.in_internal(),
    'workspaces', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'level', x.level, 'kind', w.kind, 'team', w.team,
                                          'title_zh', w.title_zh, 'title_en', w.title_en) order by x.id)
        from (
          select w2.id, public.ws_my_level(w2.id) as level
            from workspaces w2
           where w2.id in (select a.workspace_id from assignments a where a.user_id = p.id)
              or ((w2.id like 'custom:event-%' or w2.kind = 'project') and ('res:' || w2.team) in (select a.workspace_id from assignments a where a.user_id = p.id and a.level in ('edit', 'manage')))
              or w2.id in (select e.workspace_id from events e
                            join workspaces pw on pw.id = e.project_id
                           where e.project_id in (select a.workspace_id from assignments a where a.user_id = p.id and a.level in ('edit', 'manage'))
                              or ('res:' || pw.team) in (select a.workspace_id from assignments a where a.user_id = p.id and a.level in ('edit', 'manage')))
        ) x join workspaces w on w.id = x.id
       where x.level is not null
    ), '[]'::jsonb)
    || case when public.can_view_finance()
            then jsonb_build_array(jsonb_build_object('id', 'finance', 'level', case when public.can_edit_finance() then 'edit' else 'view' end,
                                                      'kind', 'finance', 'team', null, 'title_zh', '財務', 'title_en', 'Finance'))
            else '[]'::jsonb end
    || case when public.tf_can_create() or exists (select 1 from public.tf_forms f where public.tf_is_reader(f.id))
            then jsonb_build_array(jsonb_build_object('id', 'team-forms', 'level', case when public.tf_can_create() then 'edit' else 'view' end,
                                                      'kind', 'team-forms', 'team', null, 'title_zh', '內部表單', 'title_en', 'Team forms'))
            else '[]'::jsonb end
    || case when public.rc_can_view() or exists (select 1 from public.events e where public.can_edit(e.workspace_id))
            then jsonb_build_array(jsonb_build_object('id', 'records', 'level', case when public.rc_can_manage() then 'edit' else 'view' end,
                                                      'kind', 'records', 'team', null, 'title_zh', '紀錄', 'title_en', 'Records'))
            else '[]'::jsonb end)
    from profiles p where p.id = auth.uid();
$$;

-- ---------- 8. 誰在 Senior：給後台名單畫「全部（Senior）」那一列 ----------
-- 以前名單看職級就知道誰有一切；以後要問 Senior 裡有誰。只回 id，不回別的；只給幹部（跟 profiles 的職級欄同一群人讀得到）。
create or replace function public.senior_ids()
returns uuid[] language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(a.user_id order by a.user_id), '{}'::uuid[])
    from public.assignments a join public.profiles p on p.id = a.user_id and p.role = 'cadre'
   where a.workspace_id = 'custom:internal' and public.is_cadre();
$$;
revoke all on function public.senior_ids() from public, anon;
grant execute on function public.senior_ids() to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  t as (
    select
      (select count(*) from public.profiles p where p.role = 'cadre' and p.board_role in ('president', 'senior_adviser')
          and not exists (select 1 from public.assignments a where a.user_id = p.id and a.workspace_id = 'custom:internal')) as rank_missing,
      (select count(*) from public.positions po join public.people pe on pe.id = po.person_id join public.terms tm on tm.id = po.term_id
          join public.profiles p on p.id = pe.profile_id and p.role = 'cadre'
        where tm.status = 'current' and coalesce(po.team, '') ~* '^sponsorship' and coalesce(po.title_en, '') ~* 'director'
          and not exists (select 1 from public.assignments a where a.user_id = p.id and a.workspace_id in ('custom:internal', 'custom:money'))) as money_missing,
      (select bool_and(body ~ '^\s*select public\.in_internal\(\);\s*$') from fn where proname in ('is_president', 'is_senior')) as gates_ok,
      (select count(*) = 0 from fn where proname = 'is_sponsorship_director') as dir_gone,
      (select bool_and(body not like '%director%' and body like '%custom:money%') from fn where proname in ('can_view_finance', 'can_edit_finance')) as money_ok,
      (select body not like '%board_role%' and body like '%by_senior%' and body like '%p_ws <> ''custom:internal''%' from fn where proname = 'assign') as assign_ok,
      (select body like '%cannot_leave_internal%' and body like '%p_target = auth.uid()%' from fn where proname = 'unassign') as unassign_ok,
      (select count(*) = 1 from pg_trigger where tgname = 'profiles_rank_joins_senior' and tgrelid = 'public.profiles'::regclass and not tgisinternal) as trigger_ok,
      (select bool_or(has_function_privilege(r, 'public.rank_joins_senior()', 'execute')) from unnest(array['anon', 'authenticated']) r) as trigger_fn_open,
      (select bool_and(body not like '%board_role in%' and body like '%custom:internal%' or proname = 'my_access' and body like '%public.in_internal()%')
         from fn where proname in ('create_workspace', 'send_feedback', 'my_access')) as others_ok,
      -- 還看 board_role 的函式只准剩這幾支：它們拿職級當頭銜、篩選或防呆，不拿來開門。
      (select coalesce(string_agg(proname::text, ',' order by proname), '') from fn where body ~ 'board_role'
          and proname not in ('claim_invite', 'end_term', 'rc_merge_accounts', 'roster', 'set_board_role', 'tf_match', 'tf_person',
                              'workspace_members', 'rank_joins_senior', 'my_access')) as rank_left,
      (select prosecdef from pg_proc where proname = 'senior_ids' and pronamespace = 'public'::regnamespace) as ids_fn,
      coalesce(has_function_privilege('anon', 'public.senior_ids()', 'execute'), true) as ids_anon,
      (select count(*) from public.assignments where workspace_id = 'custom:internal') as internal_n,
      (select count(*) from pg_policies where schemaname = 'public') as policies
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when rank_missing = 0 and money_missing = 0 and gates_ok and dir_gone and money_ok and assign_ok and unassign_ok
              and trigger_ok and not coalesce(trigger_fn_open, false) and others_ok and rank_left = ''
              and coalesce(ids_fn, false) and not ids_anon then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 現在的 Co-President、Senior Adviser 都在 Senior（沒有人被鎖在外面）', '0 個不在', rank_missing::text || ' 個不在', case when rank_missing = 0 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 現在的 Sponsorship Director 都有錢那一格（看到的跟以前一樣）', '0 個沒有', money_missing::text || ' 個沒有', case when money_missing = 0 then 'PASS' else 'FAIL' end from t
  union all select 3, '★ is_president、is_senior 只看 Senior，不看職級', 'true', gates_ok::text, case when gates_ok then 'PASS' else 'FAIL' end from t
  union all select 4, '錢不再認 Director 這個職位', 'true', (dir_gone and money_ok)::text, case when dir_gone and money_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 派人：Senior 裡的人不另外寫，Senior 那一格照常寫', 'true', assign_ok::text, case when assign_ok then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 自己不能把自己移出 Senior', 'true', unassign_ok::text, case when unassign_ok then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 改成 Co-President 或 Senior Adviser 自動進 Senior（觸發器在）', 'true', trigger_ok::text, case when trigger_ok then 'PASS' else 'FAIL' end from t
  union all select 8, '觸發器那支函式登入、沒登入的人都叫不動', 'false', coalesce(trigger_fn_open, false)::text, case when not coalesce(trigger_fn_open, false) then 'PASS' else 'FAIL' end from t
  union all select 9, '建工作區、回報信、my_access 改看 Senior', 'true', others_ok::text, case when others_ok then 'PASS' else 'FAIL' end from t
  union all select 10, '★ 還拿職級開門的函式', '（空的）', nullif(rank_left, ''), case when rank_left = '' then 'PASS' else 'FAIL' end from t
  union all select 11, '誰在 Senior 只給登入的幹部問（沒登入的人叫不動）', 'true', (coalesce(ids_fn, false) and not ids_anon)::text, case when coalesce(ids_fn, false) and not ids_anon then 'PASS' else 'FAIL' end from t
  union all select 12, 'Senior 裡現在有幾個人', '', internal_n::text, 'INFO' from t
  union all select 13, '整個資料庫的 RLS 政策有幾條（這一支沒動，跑前跑後一樣）', '', policies::text, 'INFO' from t
) x order by ord;
