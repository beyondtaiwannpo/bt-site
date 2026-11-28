-- 2027-01-28：職位就是職級，每個人在每個工作區都一樣能勾、能取消。Senior 不再是萬能鑰匙。
--
-- Paul 2026-11-28：「senior advisor is just the same as director, associate. It's just their default was different.
-- I don't have to go tick them again… I want everyone to be the same. I can tick them, I can untick them,
-- I can add them into a workspaces, I can unadd them」。「Just merge rank and position.」
-- 看、改、管（同一天）：看是外人，只能看；改是平常做事（記會議、開活動）；管是改加上「管這個工作區裡有誰」。
--
-- 上一支（2027-01-27-rank-is-title.sql）讓「在 Senior 裡」等於什麼都有，所以 Senior 裡的人在別的工作區勾不了、取消不了。
-- 這一支改成：
--   1. 現在在 Senior 裡的每一個人，先把每一個工作區都寫成「管」。跑完他們看到的跟以前一樣，之後可以一格一格取消。
--      這一步一定在第 3 步前面，不然跑到一半 Paul 自己就被鎖在外面。
--   2. Senior 要「改」以上才算數（in_internal()）。「看」是給外人的，不該有人事權。
--   3. 拿掉萬能鑰匙：can_view、can_edit、can_manage 與錢、行銷、紀錄、內部表單、專案、活動、排會那二十幾支，
--      只看「他在那個工作區是哪一級」。本來就只有 Senior 能做的事（人與權限、邀請、換屆、信的文字、網站核可、
--      回報、校友故事核可、合併帳號）不動，還是看 Senior。
--      派人與移出：Senior 裡的人照樣能派任何工作區（人與權限是 Senior 的工作）；把人放進或移出 Senior 要 Senior 的「管」。
--      自己不能把自己移出 Senior（上一支那一條留著）。
--   4. 職級改從這一屆的職位算（profiles.board_role 由資料庫自己寫）：職位寫 President 或 Co-President 是 president，
--      Senior Adviser、Director、Adviser 照字，其他是 member。好幾個職位取最高的；這一屆沒有職位就是 member。
--      後台的 Rank 下拉拿掉了，改職位就是改職級。
--   5. 職位帶的預設（加職位、改職位、帳號連上那個人、換屆那一刻自動勾一次，只往上加不往下降，之後隨你改）：
--        President：每一個工作區「管」，之後新開的工作區也自動「管」
--        Senior Adviser：Senior「管」
--        Director：自己 team 的每一個工作區「管」，之後那個 team 新開的也是
--        Adviser、Associate：自己 team 的 team 頁與申請（res:、apps:）「改」
--      往屆的職位不帶任何預設。這一支跑的時候**不**替現有的職位補預設，只管之後。
--   6. 上一支的觸發器 rank_joins_senior 拿掉（第 5 步取代它）。
--
-- 沒有動任何一張表的 RLS 政策（政策裡呼叫的 is_senior()、is_president() 還是「在 Senior 裡」，那些都是人與權限的東西）。
-- 重跑安全（指派 on conflict、函式 create or replace、觸發器先 drop 再建）。重跑第 1 步會把你取消掉的 Senior 的格子補回來，只跑一次就好。
-- 跑完看最下面那一張表，OVERALL 要是 PASS。

begin;

-- ---------- 1. Senior 裡的人每一個工作區先寫成「管」（只往上加）----------
insert into public.assignments (user_id, workspace_id, level, granted_by)
select s.user_id, w.id, 'manage', null
  from public.assignments s
  join public.profiles p on p.id = s.user_id and p.role = 'cadre'
  cross join public.workspaces w
 where s.workspace_id = 'custom:internal'
on conflict (user_id, workspace_id) do update set level = 'manage' where public.assignments.level <> 'manage';

-- ---------- 2. Senior 要「改」以上 ----------
create or replace function public.in_internal()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.assignments a join public.profiles p on p.id = a.user_id and p.role = 'cadre'
     where a.user_id = auth.uid() and a.workspace_id = 'custom:internal' and a.level in ('edit', 'manage')
  );
$$;

-- ---------- 3. 拿掉萬能鑰匙（從資料庫現在的定義改出來，只換認 Senior 的那一段）----------
CREATE OR REPLACE FUNCTION public.can_view(p_ws text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select public.ws_my_level(p_ws) is not null $function$;

CREATE OR REPLACE FUNCTION public.can_edit(p_ws text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select coalesce(public.ws_my_level(p_ws) in ('edit', 'manage'), false) $function$;

CREATE OR REPLACE FUNCTION public.can_manage(p_ws text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select coalesce(public.ws_my_level(p_ws) = 'manage', false) $function$;

CREATE OR REPLACE FUNCTION public.can_view_finance()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select public.ws_my_level('custom:money') is not null $function$;

CREATE OR REPLACE FUNCTION public.can_edit_finance()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select coalesce(public.ws_my_level('custom:money') in ('edit', 'manage'), false) $function$;

CREATE OR REPLACE FUNCTION public.can_edit_history()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select public.can_edit('res:Marketing Team') or public.can_edit('custom:website') $function$;

CREATE OR REPLACE FUNCTION public.can_schedule(p_scope text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select case when coalesce(p_scope, 'board') = 'board' then public.is_senior() else public.can_edit('res:' || p_scope) end $function$;

CREATE OR REPLACE FUNCTION public.create_event(p_team text, p_slug text, p_title_zh text, p_title_en text, p_with_form boolean DEFAULT true)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_ws text; v_form uuid; v_id uuid; v_uid uuid := auth.uid();
begin
  if not public.is_cadre() then raise exception 'not_cadre' using errcode = 'P0001'; end if;
  -- 2026-12-25：team 是「改」就開得了（以前要「管」）。錯誤代號沿用 not_team_manager，畫面那句改了。
  if not (case when coalesce(btrim(p_team), '') = '' then public.is_senior() else public.can_edit('res:' || p_team) end) then
    raise exception 'not_team_manager' using errcode = 'P0001';
  end if;
  if coalesce(p_slug, '') !~ '^[a-z0-9-]{2,40}$' then raise exception 'bad_slug' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_title_zh), '') = '' and coalesce(btrim(p_title_en), '') = '' then raise exception 'empty_title' using errcode = 'P0001'; end if;
  if exists (select 1 from events where slug = p_slug) then raise exception 'slug_taken' using errcode = 'P0001'; end if;
  v_ws := 'custom:event-' || p_slug;
  insert into workspaces (id, kind, team, title_zh, title_en, owner)
  values (v_ws, 'custom', p_team, nullif(btrim(p_title_zh), ''), nullif(btrim(p_title_en), ''), v_uid)
  on conflict (id) do update set team = excluded.team, title_zh = excluded.title_zh, title_en = excluded.title_en, owner = excluded.owner, active = true;
  insert into assignments (user_id, workspace_id, level, granted_by) values (v_uid, v_ws, 'manage', v_uid)
  on conflict (user_id, workspace_id) do update set level = 'manage';
  if p_with_form then
    insert into forms (team, kind, title, status, created_by)
    values (p_team, 'program', coalesce(nullif(btrim(p_title_zh), ''), btrim(p_title_en)), 'draft', v_uid)
    returning id into v_form;
  end if;
  insert into events (slug, team, workspace_id, form_id, title_zh, title_en, created_by)
  values (p_slug, p_team, v_ws, v_form, coalesce(btrim(p_title_zh), ''), coalesce(btrim(p_title_en), ''), v_uid)
  returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.create_project(p_team text, p_slug text, p_title_zh text, p_title_en text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id text; v_uid uuid := auth.uid(); v_team text := nullif(btrim(coalesce(p_team, '')), '');
begin
  if not public.is_cadre() then raise exception 'not_cadre' using errcode = 'P0001'; end if;
  if v_team is null then
    if not public.is_senior() then raise exception 'not_senior' using errcode = 'P0001'; end if;
  else
    if not exists (select 1 from workspaces where id = 'res:' || v_team) then raise exception 'no_such_team' using errcode = 'P0001'; end if;
    if not (public.can_edit('res:' || v_team)) then raise exception 'not_team_editor' using errcode = 'P0001'; end if;
  end if;
  if coalesce(p_slug, '') !~ '^[a-z0-9-]{2,40}$' then raise exception 'bad_slug' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_title_zh), '') = '' and coalesce(btrim(p_title_en), '') = '' then raise exception 'empty_title' using errcode = 'P0001'; end if;
  v_id := 'project:' || p_slug;
  if exists (select 1 from workspaces where id = v_id) then raise exception 'slug_taken' using errcode = 'P0001'; end if;
  insert into workspaces (id, kind, team, title_zh, title_en, owner)
  values (v_id, 'project', v_team, nullif(btrim(p_title_zh), ''), nullif(btrim(p_title_en), ''), v_uid);
  insert into assignments (user_id, workspace_id, level, granted_by) values (v_uid, v_id, 'manage', v_uid)
  on conflict (user_id, workspace_id) do update set level = 'manage';
  perform public.log_role_change(v_uid, 'assignment', '', 'manage@' || v_id);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.ig_can_manage()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.can_manage('res:Marketing Team');
$function$;

CREATE OR REPLACE FUNCTION public.ig_can_view()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.can_view('res:Marketing Team') or public.can_view('custom:marketing-requests')
      or public.can_view('custom:marketing-approve');
$function$;

CREATE OR REPLACE FUNCTION public.mkt_can_approve()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select public.can_manage('res:Marketing Team') $function$;

CREATE OR REPLACE FUNCTION public.mkt_can_edit()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.can_edit('res:Marketing Team') or public.can_edit('custom:marketing-requests');
$function$;

CREATE OR REPLACE FUNCTION public.mkt_can_view()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.can_view('res:Marketing Team') or public.can_view('custom:marketing-requests')
      or public.can_view('custom:marketing-approve');
$function$;

CREATE OR REPLACE FUNCTION public.tf_can_create()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select public.tf_is_cadre() and (coalesce(public.ws_my_level('custom:team-forms') in ('edit', 'manage'), false)) $function$;

CREATE OR REPLACE FUNCTION public.rc_can_manage()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select coalesce(public.ws_my_level('custom:records') in ('edit', 'manage'), false) $function$;

CREATE OR REPLACE FUNCTION public.rc_can_view()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$ select public.rc_can_manage() or public.ws_my_level('custom:records') is not null $function$;

CREATE OR REPLACE FUNCTION public.rc_form_reader(p_form uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.rc_form_editor(p_form)
      or public.rc_in(p_form, 'reader', auth.uid())
      or exists (select 1 from public.rc_forms f where f.id = p_form and f.kind not like 'pair-%' and public.can_manage('custom:records'));
$function$;

CREATE OR REPLACE FUNCTION public.projects_list()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when not public.is_cadre() then '[]'::jsonb else coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id, 'team', w.team, 'title_zh', w.title_zh, 'title_en', w.title_en, 'active', w.active,
    'level', public.ws_my_level(w.id),
    'events', coalesce((select jsonb_agg(e.id order by e.starts_at nulls last, e.created_at) from events e where e.project_id = w.id), '[]'::jsonb),
    'forms', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'status', f.status,
                                'received', (select count(*) from applications a where a.form_id = f.id and a.status = 'received'),
                                'total', (select count(*) from applications a where a.form_id = f.id)) order by f.created_at)
                         from forms f where f.project_id = w.id and public.form_can_view(f.id)), '[]'::jsonb)
  ) order by w.team nulls first, w.created_at), '[]'::jsonb) end
  from workspaces w where w.kind = 'project';
$function$;

CREATE OR REPLACE FUNCTION public.tf_is_editor(p_form uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.tf_is_cadre() and (
    public.can_manage('custom:team-forms')
    or exists (select 1 from public.tf_forms f where f.id = p_form and f.owner = auth.uid())
    or public.tf_in(p_form, 'editor', auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION public.tf_is_reader(p_form uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- 2027-01-28：內部表單工作區「管」的人看得到每一份表單的答案（以前是 Co-President 與 Senior Adviser）。
  select public.tf_is_editor(p_form) or public.can_manage('custom:team-forms') or (public.tf_is_cadre() and public.tf_in(p_form, 'reader', auth.uid()));
$function$;

CREATE OR REPLACE FUNCTION public.tf_form_admin(p_form uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.tf_is_reader(p_form) then raise exception 'not_form_reader' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'form', public.tf_form_json(p_form),
    'questions', public.tf_questions_json(p_form),
    'audience', coalesce((select jsonb_agg(jsonb_build_object('role', a.role, 'kind', a.kind, 'value', a.value) order by a.role, a.kind, a.value)
                            from public.tf_audience a where a.form_id = p_form), '[]'::jsonb),
    'can_edit', public.tf_is_editor(p_form),
    'can_edit_editors', public.can_manage('custom:team-forms') or exists (select 1 from public.tf_forms f where f.id = p_form and f.owner = auth.uid()),
    'responses', (select count(*) from public.tf_responses r where r.form_id = p_form),
    'recipients', (select count(*) from public.tf_recipient_ids(p_form)),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'what', l.what, 'who', coalesce(public.tf_person(l.who)->>'name', ''),
                                                         'before', l.before, 'after', l.after) order by l.at desc)
                       from (select * from public.tf_log where form_id = p_form order by at desc limit 50) l), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION public.tf_delete_form(p_form uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not (public.tf_is_cadre() and (public.can_manage('custom:team-forms') or exists (select 1 from public.tf_forms f where f.id = p_form and f.owner = auth.uid()))) then
    raise exception 'not_form_owner' using errcode = 'P0001';
  end if;
  delete from public.tf_forms where id = p_form;
  return found;
end $function$;

CREATE OR REPLACE FUNCTION public.tf_set_audience(p_form uuid, p_role text, p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare it jsonb; v_kind text; v_val text; v_before jsonb; v_after jsonb; n int := 0;
begin
  if not public.tf_is_editor(p_form) then raise exception 'not_form_editor' using errcode = 'P0001'; end if;
  if p_role not in ('recipient', 'reader', 'editor') then raise exception 'bad_role' using errcode = 'P0001'; end if;
  if p_role = 'editor' and not (public.can_manage('custom:team-forms') or exists (select 1 from public.tf_forms f where f.id = p_form and f.owner = auth.uid())) then
    raise exception 'not_form_owner' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then raise exception 'bad_items' using errcode = 'P0001'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'value', value) order by kind, value), '[]'::jsonb) into v_before
    from public.tf_audience where form_id = p_form and role = p_role;
  delete from public.tf_audience where form_id = p_form and role = p_role;
  for it in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_kind := coalesce(it->>'kind', '');
    v_val := trim(coalesce(it->>'value', ''));
    if v_kind not in ('all', 'rank', 'team', 'person') then raise exception 'bad_kind' using errcode = 'P0001'; end if;
    if v_kind = 'all' then
      if p_role = 'editor' then raise exception 'editor_not_all' using errcode = 'P0001'; end if;
      v_val := '';
    elsif v_kind = 'rank' and v_val not in ('member', 'adviser', 'director', 'senior_adviser', 'president') then
      raise exception 'bad_rank' using errcode = 'P0001';
    elsif v_kind = 'team' and v_val = '' then
      raise exception 'bad_team' using errcode = 'P0001';
    elsif v_kind = 'person' and not exists (select 1 from public.profiles where id::text = v_val and role = 'cadre') then
      raise exception 'bad_person' using errcode = 'P0001';
    end if;
    insert into public.tf_audience (form_id, role, kind, value) values (p_form, p_role, v_kind, v_val) on conflict do nothing;
    n := n + 1;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'value', value) order by kind, value), '[]'::jsonb) into v_after
    from public.tf_audience where form_id = p_form and role = p_role;
  if v_after is distinct from v_before then perform public.tf_log_it(p_form, p_role, v_before, v_after); end if;
  update public.tf_forms set updated_at = now() where id = p_form;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.assign(p_target uuid, p_ws text, p_level text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_old text;
begin
  if not (public.is_senior() or public.can_manage(p_ws)) then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_ws = 'custom:money' and not (public.is_president() or coalesce(public.ws_my_level(p_ws) = 'manage', false)) then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_ws = 'custom:internal' and not coalesce(public.ws_my_level('custom:internal') = 'manage', false) then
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
  select level into v_old from assignments where user_id = p_target and workspace_id = p_ws;
  if v_old = p_level then return p_level; end if;
  insert into assignments (user_id, workspace_id, level, granted_by)
  values (p_target, p_ws, p_level, auth.uid())
  on conflict (user_id, workspace_id) do update set level = excluded.level, granted_by = excluded.granted_by;
  perform public.log_role_change(p_target, 'assignment', coalesce(v_old, '') || '@' || p_ws, p_level || '@' || p_ws);
  return p_level;
end $function$;

CREATE OR REPLACE FUNCTION public.unassign(p_target uuid, p_ws text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_old text;
begin
  if not (public.is_senior() or public.can_manage(p_ws)) then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_ws = 'custom:money' and not (public.is_president() or coalesce(public.ws_my_level(p_ws) = 'manage', false)) then
    raise exception 'not_ws_manage:%', p_ws using errcode = 'P0001';
  end if;
  if p_ws = 'custom:internal' and not coalesce(public.ws_my_level('custom:internal') = 'manage', false) then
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
end $function$;

-- ---------- 4. 職級從這一屆的職位算 ----------
-- 職位的字對到哪一級（跟後台 admin/people/src/ui.js 的 rankOfTitle 同一套：President 與 Co-President 都是 president）。
create or replace function public.rank_of_title(p_title text)
returns text language sql immutable
set search_path = public, pg_temp
as $$
  select case
    when coalesce(p_title, '') ~* 'senior\s+adviser' then 'senior_adviser'
    when coalesce(p_title, '') ~* '(^|[^a-z])president' then 'president'
    when coalesce(p_title, '') ~* '(^|[^a-z])director' then 'director'
    when coalesce(p_title, '') ~* '(^|[^a-z])adviser' then 'adviser'
    else 'member' end;
$$;
create or replace function public.rank_order(p_rank text)
returns int language sql immutable
set search_path = public, pg_temp
as $$ select case p_rank when 'president' then 1 when 'senior_adviser' then 2 when 'director' then 3 when 'adviser' then 4 else 5 end; $$;

-- 一個人（people.id）這一屆最高的那一級，寫回他帳號的 board_role。沒有帳號就不寫。
create or replace function public.sync_rank(p_person uuid)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_profile uuid; v_rank text;
begin
  select profile_id into v_profile from people where id = p_person;
  if v_profile is null then return; end if;
  select coalesce((select public.rank_of_title(po.title_en)
                     from positions po join terms t on t.id = po.term_id and t.status = 'current'
                    where po.person_id = p_person
                    order by public.rank_order(public.rank_of_title(po.title_en)) limit 1), 'member') into v_rank;
  update profiles set board_role = v_rank where id = v_profile and role = 'cadre' and board_role is distinct from v_rank;
end $$;

-- ---------- 5. 職位帶的預設 ----------
-- 一筆指派，只往上加：已經是同一級或更高就不動。寫進變動紀錄。
create or replace function public.grant_default(p_user uuid, p_ws text, p_level text)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_old text; r int := case p_level when 'manage' then 3 when 'edit' then 2 else 1 end;
begin
  select level into v_old from assignments where user_id = p_user and workspace_id = p_ws;
  if v_old is not null and (case v_old when 'manage' then 3 when 'edit' then 2 else 1 end) >= r then return; end if;
  insert into assignments (user_id, workspace_id, level, granted_by) values (p_user, p_ws, p_level, auth.uid())
  on conflict (user_id, workspace_id) do update set level = excluded.level, granted_by = excluded.granted_by;
  perform public.log_role_change(p_user, 'assignment', coalesce(v_old, '') || '@' || p_ws, p_level || '@' || p_ws);
end $$;

-- 一筆職位帶的預設。只看這一屆的職位，帳號要是幹部。
create or replace function public.position_defaults(p_position bigint)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_user uuid; v_rank text; v_team text; w record;
begin
  select pe.profile_id, public.rank_of_title(po.title_en), nullif(btrim(coalesce(po.team, '')), '')
    into v_user, v_rank, v_team
    from positions po
    join terms t on t.id = po.term_id and t.status = 'current'
    join people pe on pe.id = po.person_id
    join profiles p on p.id = pe.profile_id and p.role = 'cadre'
   where po.id = p_position;
  if v_user is null then return; end if;
  if v_rank = 'president' then
    for w in select id from workspaces where active loop perform public.grant_default(v_user, w.id, 'manage'); end loop;
  elsif v_rank = 'senior_adviser' then
    perform public.grant_default(v_user, 'custom:internal', 'manage');
  elsif v_team is not null and v_rank = 'director' then
    for w in select id from workspaces where active and team = v_team loop perform public.grant_default(v_user, w.id, 'manage'); end loop;
  elsif v_team is not null then
    for w in select id from workspaces where active and id in ('res:' || v_team, 'apps:' || v_team) loop
      perform public.grant_default(v_user, w.id, 'edit');
    end loop;
  end if;
end $$;

-- 觸發器：加、改、刪職位 → 重算職級；加或改的是這一屆的 → 帶預設。
create or replace function public.positions_rank_trg()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op <> 'INSERT' then perform public.sync_rank(old.person_id); end if;
  if tg_op <> 'DELETE' then
    if tg_op = 'INSERT' or old.person_id is distinct from new.person_id then perform public.sync_rank(new.person_id); end if;
    if tg_op = 'INSERT' or old.title_en is distinct from new.title_en or old.team is distinct from new.team or old.term_id is distinct from new.term_id then
      perform public.position_defaults(new.id);
    end if;
    return new;
  end if;
  return old;
end $$;
drop trigger if exists positions_rank on public.positions;
create trigger positions_rank
  after insert or update of title_en, team, term_id, person_id or delete on public.positions
  for each row execute function public.positions_rank_trg();

-- 觸發器：一筆人的紀錄連上帳號（邀請碼兌換、合併）→ 重算職級、這一屆的職位帶預設。
create or replace function public.people_link_rank_trg()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r record;
begin
  if new.profile_id is not null and new.profile_id is distinct from old.profile_id then
    perform public.sync_rank(new.id);
    for r in select po.id from positions po join terms t on t.id = po.term_id and t.status = 'current' where po.person_id = new.id loop
      perform public.position_defaults(r.id);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists people_link_rank on public.people;
create trigger people_link_rank
  after update of profile_id on public.people
  for each row execute function public.people_link_rank_trg();

-- 觸發器：換屆（某一屆變成 current）→ 每個人重算職級、新的這一屆每一筆職位帶預設。
create or replace function public.terms_current_rank_trg()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r record;
begin
  if new.status = 'current' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    for r in select id from people where profile_id is not null loop perform public.sync_rank(r.id); end loop;
    for r in select id from positions where term_id = new.id loop perform public.position_defaults(r.id); end loop;
  end if;
  return new;
end $$;
drop trigger if exists terms_current_rank on public.terms;
create trigger terms_current_rank
  after insert or update of status on public.terms
  for each row execute function public.terms_current_rank_trg();

-- 觸發器：新開一個工作區 → 這一屆的 President「管」；有 team 的，那個 team 這一屆的 Director 也「管」。
create or replace function public.workspaces_defaults_trg()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r record;
begin
  for r in
    select distinct pe.profile_id as uid
      from positions po
      join terms t on t.id = po.term_id and t.status = 'current'
      join people pe on pe.id = po.person_id
      join profiles p on p.id = pe.profile_id and p.role = 'cadre'
     where public.rank_of_title(po.title_en) = 'president'
        or (new.team is not null and public.rank_of_title(po.title_en) = 'director' and po.team = new.team)
  loop
    perform public.grant_default(r.uid, new.id, 'manage');
  end loop;
  return new;
end $$;
drop trigger if exists workspaces_defaults on public.workspaces;
create trigger workspaces_defaults
  after insert on public.workspaces
  for each row execute function public.workspaces_defaults_trg();

revoke all on function public.sync_rank(uuid) from public, anon, authenticated;
revoke all on function public.grant_default(uuid, text, text) from public, anon, authenticated;
revoke all on function public.position_defaults(bigint) from public, anon, authenticated;
revoke all on function public.positions_rank_trg() from public, anon, authenticated;
revoke all on function public.people_link_rank_trg() from public, anon, authenticated;
revoke all on function public.terms_current_rank_trg() from public, anon, authenticated;
revoke all on function public.workspaces_defaults_trg() from public, anon, authenticated;

-- ---------- 6. 上一支的觸發器拿掉 ----------
drop trigger if exists profiles_rank_joins_senior on public.profiles;
drop function if exists public.rank_joins_senior();

-- ---------- 7. 現在每個人的職級照這一屆的職位重寫一次（跑前跑後不一樣的人印在驗收表）----------
create temp table rank_before on commit drop as
  select id, board_role from public.profiles where role = 'cadre';
do $$ declare r record; begin
  for r in select id from public.people where profile_id is not null loop perform public.sync_rank(r.id); end loop;
end $$;
create temp table rank_changed as
  select coalesce(nullif(p.name_zh, ''), p.name_en, p.id::text) || '：' || coalesce(b.board_role, '') || ' → ' || p.board_role as line
    from public.profiles p join rank_before b on b.id = p.id
   where p.board_role is distinct from b.board_role;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  t as (
    select
      (select count(*) from public.assignments s join public.profiles p on p.id = s.user_id and p.role = 'cadre' cross join public.workspaces w
        where s.workspace_id = 'custom:internal'
          and not exists (select 1 from public.assignments a where a.user_id = s.user_id and a.workspace_id = w.id and a.level = 'manage')) as senior_missing,
      (select count(*) from fn where proname in ('can_view', 'can_edit', 'can_manage', 'can_view_finance', 'can_edit_finance', 'can_edit_history',
          'ig_can_manage', 'ig_can_view', 'mkt_can_approve', 'mkt_can_edit', 'mkt_can_view', 'tf_can_create', 'rc_can_manage', 'rc_can_view',
          'rc_form_reader', 'projects_list', 'tf_is_editor', 'tf_is_reader', 'tf_form_admin', 'tf_delete_form', 'tf_set_audience')
          and body ~ 'is_senior\(\)|is_president\(\)') as keys_left,
      (select body ~ 'is_senior\(\) else' from fn where proname = 'can_schedule') and
      (select body ~ 'then public\.is_senior\(\) else public\.can_edit' and body !~ 'is_senior\(\) or' from fn where proname = 'create_event') and
      (select body !~ 'is_senior\(\) or public\.can_edit' and body !~ 'if not public\.is_senior\(\) then\s+insert' from fn where proname = 'create_project') as team_ok,
      (select body like '%level in (''edit'', ''manage'')%' from fn where proname = 'in_internal') as internal_edit,
      (select body not like '%by_senior%' and body like '%public.is_senior() or public.can_manage(p_ws)%'
              and body like '%ws_my_level(''custom:internal'') = ''manage''%' from fn where proname = 'assign') and
      (select body like '%cannot_leave_internal%' and body like '%ws_my_level(''custom:internal'') = ''manage''%' from fn where proname = 'unassign') as assign_ok,
      (select count(*) from pg_trigger where not tgisinternal and tgname in ('positions_rank', 'people_link_rank', 'terms_current_rank', 'workspaces_defaults')) as triggers_n,
      (select bool_or(has_function_privilege(r, f, 'execute'))
         from unnest(array['anon', 'authenticated']) r,
              unnest(array['public.sync_rank(uuid)', 'public.grant_default(uuid,text,text)', 'public.position_defaults(bigint)',
                           'public.positions_rank_trg()', 'public.people_link_rank_trg()', 'public.terms_current_rank_trg()',
                           'public.workspaces_defaults_trg()']) f) as fn_open,
      (select count(*) = 0 from fn where proname = 'rank_joins_senior') and
      (select count(*) = 0 from pg_trigger where tgname = 'profiles_rank_joins_senior') as old_gone,
      (select count(*) from public.profiles p join public.people pe on pe.profile_id = p.id
        where p.role = 'cadre' and p.board_role is distinct from coalesce((select public.rank_of_title(po.title_en)
               from public.positions po join public.terms tm on tm.id = po.term_id and tm.status = 'current'
              where po.person_id = pe.id order by public.rank_order(public.rank_of_title(po.title_en)) limit 1), 'member')) as rank_mismatch,
      (select string_agg(line, '；' order by line) from rank_changed) as changed,
      (select count(*) from public.assignments where workspace_id = 'custom:internal' and level in ('edit', 'manage')) as senior_n,
      (select count(*) from public.assignments where workspace_id = 'custom:internal' and level = 'view') as senior_view_n,
      (select count(*) from pg_policies where schemaname = 'public') as policies
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when senior_missing = 0 and keys_left = 0 and team_ok and internal_edit and assign_ok and triggers_n = 4
              and not coalesce(fn_open, false) and old_gone and rank_mismatch = 0 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ Senior 裡的人每一個工作區都是「管」（沒有人少看到東西）', '0 格沒有', senior_missing::text || ' 格沒有', case when senior_missing = 0 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 二十一支工作區的門不再認 Senior', '0 支還認', keys_left::text || ' 支還認', case when keys_left = 0 then 'PASS' else 'FAIL' end from t
  union all select 3, '排會、開活動、開專案：有 team 的只看 team，整個 BT 的才看 Senior', 'true', team_ok::text, case when team_ok then 'PASS' else 'FAIL' end from t
  union all select 4, 'Senior 要「改」以上才算數', 'true', internal_edit::text, case when internal_edit then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 派人：Senior 照樣派得了；放進或移出 Senior 要 Senior 的「管」；自己移不出 Senior', 'true', assign_ok::text, case when assign_ok then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 四個觸發器在（職位、連帳號、換屆、新工作區）', '4', triggers_n::text, case when triggers_n = 4 then 'PASS' else 'FAIL' end from t
  union all select 7, '觸發器那幾支函式登入、沒登入的人都叫不動', 'false', coalesce(fn_open, false)::text, case when not coalesce(fn_open, false) then 'PASS' else 'FAIL' end from t
  union all select 8, '上一支的 rank_joins_senior 拿掉了', 'true', old_gone::text, case when old_gone then 'PASS' else 'FAIL' end from t
  union all select 9, '★ 每個人的職級跟這一屆的職位對得上', '0 個對不上', rank_mismatch::text || ' 個對不上', case when rank_mismatch = 0 then 'PASS' else 'FAIL' end from t
  union all select 10, '這一次職級跟著職位變了的人（看一眼對不對）', '', coalesce(changed, '（沒有）'), 'INFO' from t
  union all select 11, 'Senior 裡（改以上）現在有幾個人', '', senior_n::text, 'INFO' from t
  union all select 12, 'Senior 裡只有「看」的人（他們從這一刻起沒有人事權）', '0', senior_view_n::text, 'INFO' from t
  union all select 13, '整個資料庫的 RLS 政策有幾條（這一支沒動，跑前跑後一樣）', '', policies::text, 'INFO' from t
) x order by ord;
