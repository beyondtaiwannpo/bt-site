-- 2027-02-21 「計畫」併進「專案」：專案有對外介紹，活動與 Records 的舊活動可以列在專案底下
--
-- Paul 2026-12-09 深夜：「instead of naming a program, I wanted it to be just a project… project and program they're basically
-- the same thing… we can add wording into that project, and that project is gonna show in the apply page… project can now add events
-- into, or past events that live in records and events into this projects. So both front page and back page, we can see this.」
-- 問他「專案的名字與介紹會變成沒登入也看得到（只限勾了對外的專案）」，他回「do what you say」。
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，表的最下面幾列是「哪一場舊活動進了哪個專案」。
-- 依賴：2026-12-26-projects.sql（專案）、2027-02-18-programme-pages.sql（show_public、programme_id、public_events 的 26 欄）。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
-- 之前（2027-02-18）：後台「活動」裡勾了「多數年份都會辦」的那一筆就是計畫介紹頁，今年那一場用 events.programme_id 掛在它底下。
-- 現在：計畫就是專案（workspaces.kind = 'project'，後台本來就有的那個）。
--
--   1. project_pages：一個專案一列，放它對外的介紹（簡介、說明、通常在幾月）與一個勾「這個專案對外顯示」。
--      沒勾的專案對外完全看不到，跟以前一樣只是後台的東西。
--      這張表開了 RLS、沒有任何政策，只有下面幾支函式讀寫得到。
--   2. events.shown_in_project：這一場「列在哪個專案底下」，只管顯示，不給任何權限。
--      為什麼不直接用 events.project_id：權限是從專案往下傳到活動的。Records 的舊活動全部共用一個工作區（custom:records），
--      放進專案等於把所有人的出席與回饋交給那個專案的人（2026-12-26 就擋了）。網站上的活動放進專案也會改掉誰改得動它
--     （team 是「改」的人不再跟著進去，2026-12-27 定的），所以這一支搬資料的時候一律只寫 shown_in_project，不動 project_id。
--      對外算一場活動在哪個專案：project_id 有值就用它，沒有才看 shown_in_project。
--   3. public_events()：照舊 26 欄，形狀不變，所以對外三頁（現正開放、活動、團隊）的程式不用改。差別只有來源：
--      - 勾了對外的專案各回一列（recurring = true，名稱與介紹來自專案）。
--      - 跟某個專案同代號、勾了「多數年份都會辦」的那一筆舊活動不再回（它被專案取代了；資料還在，沒有刪）。
--      - programme 那一欄回的是專案的代號。
--   4. public_project_extras(代號)：專案介紹頁的照片，從它底下對外看得到的活動裡拿（放照片的那一刻就算確認過同意的那幾張）。
--   5. set_event_programme / event_programme_options / rc_event_public：名字不變（Records 的畫面照舊叫它們），裡面改成讀寫專案。
--   6. project_pages_list / set_project_page：後台專案頁「對外介紹」那一塊用的。
--      改介紹：專案是「改」以上。勾或取消「對外顯示」：專案是「管」，或 Co-President、Senior Adviser。
--
-- 沒有動的：任何一條 RLS 政策、ws_my_level、set_event_project、public_event_extras()、專案的成員與報名表。
-- 沒有刪任何資料：舊的那幾筆「計畫」活動還在 events 裡，只是對外不再回、後台清單不再列。
-- ============================================================================

begin;

-- ---------- 1. 專案的對外介紹 ----------
create table if not exists public.project_pages (
  project_id  text primary key references public.workspaces(id) on delete cascade,
  is_public   boolean not null default false,
  summary_zh  text, summary_en text,
  body_zh     text, body_en    text,
  usual_month smallint check (usual_month between 1 and 12),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
alter table public.project_pages enable row level security;
revoke all on table public.project_pages from public, anon, authenticated;
comment on table public.project_pages is '專案對外的介紹（2027-02-21）。沒有 RLS 政策：只有 security definer 的函式讀寫。is_public = false 的專案對外看不到。';

-- ---------- 2. 這一場列在哪個專案底下（只管顯示，不給權限）----------
alter table public.events add column if not exists shown_in_project text references public.workspaces(id) on delete set null;
create index if not exists events_shown_in_project on public.events (shown_in_project) where shown_in_project is not null;
comment on column public.events.shown_in_project is '列在哪個專案底下（只管顯示，不傳權限）。project_id 有值時以 project_id 為準。2027-02-21。';

-- 專案的對外代號：id 冒號後面那一段（project:bootcamp → bootcamp）。
create or replace function public.project_slug(p_id text)
returns text language sql immutable
as $$ select split_part(p_id, ':', 2) $$;

-- ---------- 3. 後台：讀每個專案的對外介紹 ----------
create or replace function public.project_pages_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_cadre() then raise exception 'not_cadre' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', w.id, 'slug', public.project_slug(w.id), 'is_public', coalesce(pp.is_public, false),
      'summary_zh', pp.summary_zh, 'summary_en', pp.summary_en, 'body_zh', pp.body_zh, 'body_en', pp.body_en,
      'usual_month', pp.usual_month) order by w.id)
    from public.workspaces w left join public.project_pages pp on pp.project_id = w.id
   where w.kind = 'project'), '[]'::jsonb);
end $$;
revoke all on function public.project_pages_list() from public, anon;
grant execute on function public.project_pages_list() to authenticated;

-- ---------- 4. 後台：存一個專案的對外介紹 ----------
create or replace function public.set_project_page(p_id text, p_public boolean, p_summary_zh text, p_summary_en text,
                                                   p_body_zh text, p_body_en text, p_usual_month int)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_was boolean; v_want boolean; v_slug text := public.project_slug(p_id);
begin
  if not exists (select 1 from public.workspaces where id = p_id and kind = 'project') then raise exception 'no_such_project' using errcode = 'P0001'; end if;
  if not (public.is_senior() or public.can_edit(p_id)) then raise exception 'not_ws_edit:%', p_id using errcode = 'P0001'; end if;
  if p_usual_month is not null and p_usual_month not between 1 and 12 then raise exception 'bad_month' using errcode = 'P0001'; end if;
  select is_public into v_was from public.project_pages where project_id = p_id;
  v_was := coalesce(v_was, false);
  v_want := coalesce(p_public, v_was);
  if v_want is distinct from v_was and not (public.is_senior() or public.can_manage(p_id)) then
    raise exception 'not_ws_manage:%', p_id using errcode = 'P0001';
  end if;
  if v_want and not v_was then
    -- 對外的網址是 /events/#<代號>，同一個代號不能有兩個東西：另一個對外的專案，或一場不是「計畫」的對外活動。
    if exists (select 1 from public.project_pages pp join public.workspaces w on w.id = pp.project_id
                where pp.is_public and w.id <> p_id and public.project_slug(w.id) = v_slug)
       or exists (select 1 from public.events e where e.slug = v_slug and not e.recurring
                    and (e.status = 'published' or (e.show_public and e.source = 'import'))) then
      raise exception 'slug_in_use' using errcode = 'P0001';
    end if;
  end if;
  insert into public.project_pages (project_id, is_public, summary_zh, summary_en, body_zh, body_en, usual_month, updated_at, updated_by)
  values (p_id, v_want, nullif(btrim(coalesce(p_summary_zh, '')), ''), nullif(btrim(coalesce(p_summary_en, '')), ''),
          nullif(btrim(coalesce(p_body_zh, '')), ''), nullif(btrim(coalesce(p_body_en, '')), ''), p_usual_month::smallint, now(), auth.uid())
  on conflict (project_id) do update set is_public = excluded.is_public, summary_zh = excluded.summary_zh, summary_en = excluded.summary_en,
          body_zh = excluded.body_zh, body_en = excluded.body_en, usual_month = excluded.usual_month, updated_at = now(), updated_by = auth.uid();
  return v_want;
end $$;
revoke all on function public.set_project_page(text, boolean, text, text, text, text, int) from public, anon;
grant execute on function public.set_project_page(text, boolean, text, text, text, text, int) to authenticated;

-- ---------- 5. 把一場活動列在某個專案底下（名字照舊，Records 的畫面叫的就是這一支）----------
-- p_slug 可以是專案的代號（bootcamp）或完整的 id（project:bootcamp）；空的 = 拿掉。只寫 shown_in_project，不給任何權限。
create or replace function public.set_event_programme(p_event uuid, p_slug text)
returns text language plpgsql security definer
set search_path = public, pg_temp
as $$
declare e public.events%rowtype; v_key text := nullif(lower(btrim(coalesce(p_slug, ''))), ''); v_pid text;
begin
  select * into e from public.events where id = p_event;
  if not found then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  if not public.rc_event_editor(p_event) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  if v_key is not null then
    select w.id into v_pid from public.workspaces w
     where w.kind = 'project' and w.active and (w.id = v_key or public.project_slug(w.id) = v_key)
     order by (w.id = v_key) desc, (w.id like 'project:%') desc, w.id limit 1;
    if v_pid is null then raise exception 'no_such_programme' using errcode = 'P0001'; end if;
  end if;
  update public.events set shown_in_project = v_pid, updated_at = now() where id = p_event;
  perform public.rc_log_it('event_programme', p_event, jsonb_build_object('project', e.shown_in_project), jsonb_build_object('project', v_pid));
  return case when v_pid is null then null else public.project_slug(v_pid) end;
end $$;
revoke all on function public.set_event_programme(uuid, text) from public, anon;
grant execute on function public.set_event_programme(uuid, text) to authenticated;

-- Records 那一塊讀的：這一場現在列在哪個專案（programme 是專案的代號）。
create or replace function public.rc_event_public(p_event uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare e public.events%rowtype;
begin
  if not public.rc_event_viewer(p_event) then raise exception 'not_event_viewer' using errcode = 'P0001'; end if;
  select * into e from public.events where id = p_event;
  if not found then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  return jsonb_build_object('slug', e.slug, 'source', e.source, 'status', e.status, 'recurring', e.recurring, 'show_public', e.show_public,
                            'programme', public.project_slug(coalesce(e.project_id, e.shown_in_project)),
                            'can_edit', public.rc_event_editor(p_event));
end $$;
revoke all on function public.rc_event_public(uuid) from public, anon;
grant execute on function public.rc_event_public(uuid) to authenticated;

-- 下拉要列的：還開著的專案。published = 這個專案有沒有勾對外顯示。
create or replace function public.event_programme_options()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_cadre() then raise exception 'not_cadre' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('slug', public.project_slug(w.id), 'id', w.id, 'title_zh', w.title_zh, 'title_en', w.title_en,
                                                       'team', w.team, 'published', coalesce(pp.is_public, false))
                                    order by w.team nulls first, w.id)
                     from public.workspaces w left join public.project_pages pp on pp.project_id = w.id
                    where w.kind = 'project' and w.active), '[]'::jsonb);
end $$;
revoke all on function public.event_programme_options() from public, anon;
grant execute on function public.event_programme_options() to authenticated;

-- ---------- 6. 對外：照舊 26 欄，多回「對外的專案」那幾列 ----------
drop function if exists public.public_event(text);
drop function if exists public.public_events();
create function public.public_events()
returns table (
  slug text, team text, title_zh text, title_en text, summary_zh text, summary_en text, body_zh text, body_en text,
  cover_url text, starts_at timestamptz, ends_at timestamptz, place text, capacity int,
  form_id uuid, signup_open boolean, signup_opens_at timestamptz, signup_closes_at timestamptz, signed_up int, is_full boolean, is_past boolean,
  usual_month smallint, recurring boolean, edition_zh text, edition_en text,
  programme text, records boolean)
language sql stable security definer
set search_path = public, pg_temp
as $$
  with pub as (
    -- 勾了對外顯示、還開著的專案。
    select w.id, public.project_slug(w.id) as slug, w.team, w.title_zh, w.title_en,
           pp.summary_zh, pp.summary_en, pp.body_zh, pp.body_en, pp.usual_month
      from workspaces w join project_pages pp on pp.project_id = w.id
     where w.kind = 'project' and w.active and pp.is_public
  ), vis as (
    -- 對外看得到的活動：在對外頁上的，加上勾了「對外顯示」的 records 舊活動。
    select e.* from events e
     where e.status = 'published' or (e.show_public and e.source = 'import' and e.status = 'archived')
  )
  select * from (
    select e.slug, e.team, e.title_zh, e.title_en, e.summary_zh, e.summary_en, e.body_zh, e.body_en,
           case when e.cover_consent then e.cover_url end as cover_url, e.starts_at, e.ends_at, e.place, e.capacity::int as capacity,
           e.form_id,
           (f.id is not null and f.status = 'open' and (f.opens_at is null or now() >= f.opens_at) and (f.closes_at is null or now() <= f.closes_at)) as signup_open,
           f.opens_at as signup_opens_at, f.closes_at as signup_closes_at,
           coalesce((select count(*)::int from applications a where a.form_id = f.id and a.status <> 'rejected'), 0) as signed_up,
           (e.capacity > 0 and coalesce((select count(*) from applications a where a.form_id = f.id and a.status <> 'rejected'), 0) >= e.capacity) as is_full,
           -- records 的舊活動一律算過去的。其他照舊：沒有時間的算還沒過去；只知道哪一天的，整個那一天都還不算過去。
           case when e.status <> 'published' then true else
           coalesce(coalesce(e.ends_at,
                             case when (e.starts_at at time zone 'Asia/Taipei')::time = time '00:00' then e.starts_at + interval '1 day' else e.starts_at end) < now(), false) end as is_past,
           e.usual_month, e.recurring, e.edition_zh, e.edition_en,
           -- 列在哪個專案底下：那個專案有勾對外才回（不然連過去是找不到的頁）。
           -- 後面那一段是舊的掛法（programme_id），給還沒搬成專案的舊計畫用。
           coalesce((select p.slug from pub p where p.id = coalesce(e.project_id, e.shown_in_project)),
                    (select o.slug from events o where o.id = e.programme_id and o.status = 'published' and o.recurring
                        and not exists (select 1 from workspaces w where w.kind = 'project' and public.project_slug(w.id) = o.slug))) as programme,
           (e.status <> 'published') as records
      from vis e left join forms f on f.id = e.form_id
     -- 被專案取代的舊「計畫」那一筆不再回（同代號、勾了「多數年份都會辦」）。那個專案有沒有勾對外都一樣：
     -- 專案取消對外的時候，舊的那一筆不會自己跑回對外頁。
     where not (e.recurring and exists (select 1 from workspaces w where w.kind = 'project' and public.project_slug(w.id) = e.slug))
    union all
    select p.slug, p.team, p.title_zh, p.title_en, p.summary_zh, p.summary_en, p.body_zh, p.body_en,
           -- 封面：它底下對外看得到的活動裡，最近一場有封面的。
           (select c.cover_url from vis c where coalesce(c.project_id, c.shown_in_project) = p.id and c.cover_consent and c.cover_url is not null
             order by c.starts_at desc nulls last, c.slug limit 1),
           null::timestamptz, null::timestamptz, null::text, null::int,
           null::uuid, false, null::timestamptz, null::timestamptz, 0, false, false,
           p.usual_month, true, null::text, null::text,
           null::text, false
      from pub p
  ) q
  -- 有日期的照日期，沒有日期的排最後；沒有日期的那幾筆彼此照「通常在幾月」再照代號，每次回來順序一樣。
  order by q.starts_at nulls last, q.usual_month nulls last, q.slug
$$;
create function public.public_event(p_slug text)
returns table (
  slug text, team text, title_zh text, title_en text, summary_zh text, summary_en text, body_zh text, body_en text,
  cover_url text, starts_at timestamptz, ends_at timestamptz, place text, capacity int,
  form_id uuid, signup_open boolean, signup_opens_at timestamptz, signup_closes_at timestamptz, signed_up int, is_full boolean, is_past boolean,
  usual_month smallint, recurring boolean, edition_zh text, edition_en text,
  programme text, records boolean)
language sql stable security definer
set search_path = public, pg_temp
as $$ select * from public.public_events() where slug = p_slug $$;
revoke all on function public.public_events(), public.public_event(text) from public;
grant execute on function public.public_events(), public.public_event(text) to anon, authenticated;

-- ---------- 7. 專案介紹頁的照片：從它底下對外看得到的活動裡拿 ----------
-- 形狀跟 public_event_extras() 一樣，對外頁同一套畫法接得住。不是對外的專案回 null。最多 24 張，新的活動在前面。
create or replace function public.public_project_extras(p_slug text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('url', x.url)) from (
                 select ph.url from event_photos ph join events e on e.id = ph.event_id
                  where coalesce(e.project_id, e.shown_in_project) = w.id and ph.consent
                    and (e.status = 'published' or (e.show_public and e.source = 'import' and e.status = 'archived'))
                  order by e.starts_at desc nulls last, ph.sort, ph.created_at, ph.id limit 24) x), '[]'::jsonb),
    'speakers', '[]'::jsonb, 'tickets', '[]'::jsonb, 'map_url', null)
    from workspaces w join project_pages pp on pp.project_id = w.id
   where w.kind = 'project' and w.active and pp.is_public and public.project_slug(w.id) = p_slug
   order by (w.id like 'project:%') desc, w.id limit 1;
$$;
revoke all on function public.public_project_extras(text) from public;
grant execute on function public.public_project_extras(text) to anon, authenticated;

commit;

-- ============================================================================
-- ▼▼▼ 搬資料從這裡開始。不要的話從這一行刪到「搬資料到這裡結束」那一行，前面與後面的驗收都不受影響。▼▼▼
-- ============================================================================
-- 1. 後台「活動」裡每一筆勾了「多數年份都會辦」的（探索營、Mentor 配對、Coffee chat、Essay ecosystem、高中生實習招募）：
--    開一個同代號的專案（project:<代號>，同一個 team、同一個名稱），把它的簡介、說明、通常在幾月抄進專案的對外介紹；
--    它原本在對外頁上，專案就勾對外顯示。原本用 programme_id 掛在它底下的活動（Overseas Unpacked），改成列在這個專案底下
--   （programme_id 搬到 shown_in_project，搬完清掉）。舊的那一筆「計畫」活動自己不刪也不改。同代號的專案已經有了就不重開，介紹已經有了就不蓋。
-- 2. 只有第一次跑的時候：Records 的舊活動照名字認一次，認得出來的列進對應的專案（只是列進去，要不要對外照舊看你一場一場勾）。
--    認法：名稱裡有 bootcamp、camp、探索營、營隊、unpacked → 探索營；coffee chat → Coffee chat；essay → Essay ecosystem；
--    intern、實習 → 高中生實習招募；mentor、導生、配對 → Mentor 配對。認不出來的不動。結果印在最後那張表的最下面。
do $$
declare r record; v_pid text; v_first boolean := not exists (select 1 from public.project_pages);
begin
  for r in select * from public.events where recurring and source = 'site' and status in ('draft', 'ready', 'published') order by slug loop
    v_pid := 'project:' || r.slug;
    insert into public.workspaces (id, kind, team, title_zh, title_en)
    values (v_pid, 'project', r.team, r.title_zh, r.title_en) on conflict (id) do nothing;
    if exists (select 1 from public.workspaces where id = v_pid and kind = 'project') then
      insert into public.project_pages (project_id, is_public, summary_zh, summary_en, body_zh, body_en, usual_month)
      values (v_pid, r.status = 'published', r.summary_zh, r.summary_en, r.body_zh, r.body_en, r.usual_month)
      on conflict (project_id) do nothing;
      -- 舊的掛法（programme_id）搬成新的，搬完清掉，所以重跑不會把後台拿出專案的活動又列回去。
      update public.events c set shown_in_project = coalesce(c.shown_in_project, case when c.project_id is null then v_pid end), programme_id = null
       where c.programme_id = r.id;
    end if;
  end loop;
  if v_first then
    update public.events e set shown_in_project = v.pid
      from (select s.id, case when s.t ~* '(bootcamp|\mcamp\M|探索營|營隊|unpacked)' then 'project:bootcamp'
                              when s.t ~* 'coffee\s*chat' then 'project:coffee-chat'
                              when s.t ~* 'essay' then 'project:essay-ecosystem'
                              when s.t ~* '(intern|實習)' then 'project:intern-intake'
                              when s.t ~* '(mentor|導生|配對)' then 'project:mentor-matching' end as pid
              from (select id, coalesce(title_zh, '') || ' ' || coalesce(title_en, '') as t from public.events
                     where source = 'import' and shown_in_project is null and project_id is null) s) v
     where e.id = v.id and v.pid is not null
       and exists (select 1 from public.workspaces w where w.id = v.pid and w.kind = 'project' and w.active);
  end if;
end $$;
-- ============================================================================
-- ▲▲▲ 搬資料到這裡結束 ▲▲▲
-- ============================================================================

-- ---------- 驗收 ----------
-- 第一列 OVERALL 是總結。21 以後是參考，不算進 OVERALL；最下面是「哪一場活動列在哪個專案底下」，請對一下認得對不對。
select * from (
  with t as (
    select
      (select relrowsecurity from pg_class where oid = 'public.project_pages'::regclass) as rls_on,
      (select count(*) from pg_policies where schemaname = 'public' and tablename = 'project_pages') as pols,
      (not has_table_privilege('anon', 'public.project_pages', 'select') and not has_table_privilege('authenticated', 'public.project_pages', 'select')) as no_direct,
      exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name = 'shown_in_project') as col,
      (select array_length(proargnames, 1) = 26 and proargnames[25:26] = array['programme', 'records'] from pg_proc where proname = 'public_events' and pronamespace = 'public'::regnamespace) as sig,
      (has_function_privilege('anon', 'public.public_events()', 'execute') and has_function_privilege('anon', 'public.public_event(text)', 'execute')
        and has_function_privilege('anon', 'public.public_project_extras(text)', 'execute')) as pub_exec,
      (not has_function_privilege('anon', 'public.set_project_page(text, boolean, text, text, text, text, int)', 'execute')
        and not has_function_privilege('anon', 'public.set_event_programme(uuid, text)', 'execute')
        and not has_function_privilege('anon', 'public.project_pages_list()', 'execute')
        and not has_function_privilege('anon', 'public.event_programme_options()', 'execute')
        and not has_function_privilege('anon', 'public.rc_event_public(uuid)', 'execute')) as anon_no_back,
      (select count(*) from (select slug from public.public_events() group by slug having count(*) > 1) d) as dup,
      -- 勾了對外的專案沒有出現在對外清單裡的有幾個
      (select count(*) from public.workspaces w join public.project_pages pp on pp.project_id = w.id
        where w.kind = 'project' and w.active and pp.is_public
          and not exists (select 1 from public.public_events() q where q.slug = public.project_slug(w.id) and q.recurring and q.starts_at is null and not q.records)) as pub_missing,
      -- 對外清單裡「計畫」那種列，背後既不是對外的專案、也不是還沒搬的舊計畫活動的有幾列（沒勾對外的專案漏出去就會算到）
      (select count(*) from public.public_events() q where q.recurring
          and not exists (select 1 from public.workspaces w join public.project_pages pp on pp.project_id = w.id
                           where w.kind = 'project' and w.active and pp.is_public and public.project_slug(w.id) = q.slug)
          and not exists (select 1 from public.events e where e.slug = q.slug and e.recurring and e.status = 'published'
                            and not exists (select 1 from public.workspaces w where w.kind = 'project' and public.project_slug(w.id) = e.slug))) as leaked,
      (select count(*) from public.public_events() q where q.programme is not null
          and not exists (select 1 from public.public_events() p where p.slug = q.programme and p.recurring)) as dangling,
      (select count(*) from public.public_events() q where q.records
          and not exists (select 1 from public.events e where e.slug = q.slug and e.show_public and e.source = 'import')) as records_leaked,
      (select count(*) = 7 and bool_and(prosecdef) and bool_and(proconfig::text like '%search_path%') from pg_proc
        where pronamespace = 'public'::regnamespace
          and proname in ('project_pages_list', 'set_project_page', 'set_event_programme', 'rc_event_public', 'event_programme_options', 'public_events', 'public_project_extras')) as definer,
      (pg_get_functiondef('public.set_project_page(text, boolean, text, text, text, text, int)'::regprocedure) like '%can_edit(p_id)%'
        and pg_get_functiondef('public.set_project_page(text, boolean, text, text, text, text, int)'::regprocedure) like '%can_manage(p_id)%'
        and pg_get_functiondef('public.set_event_programme(uuid, text)'::regprocedure) like '%rc_event_editor(p_event)%'
        and pg_get_functiondef('public.project_pages_list()'::regprocedure) like '%is_cadre()%') as gates,
      (pg_get_functiondef('public.set_event_programme(uuid, text)'::regprocedure) not like '%project_id =%') as no_perm_write,
      (select count(*) from public.workspaces w join public.project_pages pp on pp.project_id = w.id where w.kind = 'project' and pp.is_public) as n_pub
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when rls_on and pols = 0 and no_direct and col and sig and pub_exec and anon_no_back and dup = 0 and pub_missing = 0 and leaked = 0
              and dangling = 0 and records_leaked = 0 and definer and gates and no_perm_write then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ project_pages 開了 RLS、沒有任何政策、沒登入與一般登入都不能直接讀', 'true|0|true', rls_on::text || '|' || pols::text || '|' || no_direct::text, case when rls_on and pols = 0 and no_direct then 'PASS' else 'FAIL' end from t
  union all select 2, 'events 多一個欄位 shown_in_project', 'true', col::text, case when col then 'PASS' else 'FAIL' end from t
  union all select 3, '★ public_events() 還是 26 欄，最後兩欄是 programme 與 records', 'true', sig::text, case when sig then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒勾對外的專案一個都不在對外清單裡；勾了的每一個都在', '0|0', leaked::text || '|' || pub_missing::text, case when leaked = 0 and pub_missing = 0 then 'PASS' else 'FAIL' end from t
  union all select 5, '對外清單裡沒有重複的代號；programme 指到的計畫都找得到', '0|0', dup::text || '|' || dangling::text, case when dup = 0 and dangling = 0 then 'PASS' else 'FAIL' end from t
  union all select 6, '★ records 的舊活動照舊要勾了才對外（列進專案不等於對外）', '0', records_leaked::text, case when records_leaked = 0 then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 改介紹要專案「改」以上，勾對外要「管」；列進專案要那一場改得動；後台讀取要是幹部', 'true', gates::text, case when gates then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 列進專案只寫 shown_in_project，不動 project_id（不給任何權限）', 'true', no_perm_write::text, case when no_perm_write then 'PASS' else 'FAIL' end from t
  union all select 9, '七支函式都是 security definer、search_path 鎖著', 'true', definer::text, case when definer then 'PASS' else 'FAIL' end from t
  union all select 10, '★ 沒登入叫得到對外三支，叫不到後台那五支', 'true|true', pub_exec::text || '|' || anon_no_back::text, case when pub_exec and anon_no_back then 'PASS' else 'FAIL' end from t
  union all select 21, '（參考）對外的專案有幾個', '', n_pub::text, '參考' from t
  union all select 22, '（參考）對外的專案', '', coalesce((select string_agg(coalesce(w.title_zh, w.title_en) || '（' || public.project_slug(w.id) || '）', '、' order by w.id)
                     from public.workspaces w join public.project_pages pp on pp.project_id = w.id where w.kind = 'project' and pp.is_public), '沒有'), '參考'
  union all select 23, '（參考）被專案取代、對外不再回的舊「計畫」活動（資料還在）', '', coalesce((select string_agg(e.slug || case when e.form_id is not null then '（有報名表）' else '' end, '、' order by e.slug)
                     from public.events e where e.recurring and exists (select 1 from public.workspaces w where w.kind = 'project' and w.id = 'project:' || e.slug)), '沒有'), '參考'
  union all select 30 + (row_number() over (order by w.id, e.starts_at nulls last, e.slug))::int, '（參考）列在「' || coalesce(w.title_zh, w.title_en) || '」底下', '',
         coalesce(e.title_zh, e.title_en, e.slug) || case when e.source = 'import' then case when e.show_public then '（舊活動，已對外）' else '（舊活動，還沒勾對外）' end else '' end, '參考'
    from public.events e join public.workspaces w on w.id = coalesce(e.project_id, e.shown_in_project) where w.kind = 'project'
) x order by ord;
