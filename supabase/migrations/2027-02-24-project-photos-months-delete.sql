-- ============================================================================
-- 2027-02-24-project-photos-months-delete.sql
-- 專案頁整理（Paul 2026-12-09：「I need to add photo into the public introduction… usual month. There could be multiple
-- months. Right now, I can only select one」「I'll need to be able to delete projects if there's no event in it」
-- 「I need to delete bootcamps… you have college bootcamp, then it replaces bootcamp. So delete that」「I need multiple pictures」）。
--
-- 做四件事：
--   1. 專案的對外介紹多兩格：photos（照片，可以好幾張，最多 24 張，第一張當封面）、usual_months（通常在哪幾個月，可以好幾個）。
--      原本的 usual_month 那一欄留著，一律等於第一個月，給還沒更新的頁面用。
--   2. 專案可以刪：delete_project()。只有「沒有任何活動、沒有任何報名表」的專案刪得掉，要專案是「管」的人或 Co-President。
--      刪的只有專案自己（它的對外介紹、誰在這個專案裡）。不會刪任何活動、報名表、紀錄。
--   3. 對外：public_events() 從 26 欄變 27 欄，最後多一欄 usual_months。前面 26 欄一個都沒變，所以舊的頁面照常。
--      專案那一列的封面：專案自己有傳照片就用第一張，沒有才用底下活動的封面（原本的做法）。
--      專案介紹頁的照片（public_project_extras）：專案自己的排前面，接著才是底下活動的，合起來最多 24 張。
--   4. 把「留學探索營／Bootcamps」（project:winterbootcamp2026）刪掉。Paul 要刪的；2026-12-09 查過它已經收起來、
--      裡面 0 場活動、0 份報名表（Overseas Unpacked 已經在「探索營／College Bootcamp」裡）。
--      這一句只有在它底下真的沒有任何活動與報名表的時候才會刪，有的話不動。
--
-- 可見範圍：專案的照片，勾了對外的專案任何人都看得到（跟活動封面同一條規矩，2026-12-09 定的「傳了就公開」）。
-- 照片的檔案放在既有的 Storage「events」bucket，沒有新增或改動任何儲存空間的權限。
-- 沒有動：任何 RLS 政策、project_id、shown_in_project、ws_my_level、其他函式。public_project_extras() 的授權不變。
-- 可以重跑。依賴：2027-02-21-projects-are-programmes.sql、2027-02-23-shown-in-project-first.sql。
-- ============================================================================
begin;

-- ---------- 1. 兩個新欄位 ----------
alter table public.project_pages add column if not exists photos text[] not null default '{}';
alter table public.project_pages add column if not exists usual_months smallint[] not null default '{}';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'project_pages_months_ok') then
    alter table public.project_pages add constraint project_pages_months_ok
      check (usual_months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'project_pages_photos_ok') then
    alter table public.project_pages add constraint project_pages_photos_ok check (cardinality(photos) <= 24);
  end if;
end $$;
-- 原本只選一個月的，搬成「一個月的清單」。
update public.project_pages set usual_months = array[usual_month]::smallint[] where usual_month is not null and usual_months = '{}';
comment on column public.project_pages.usual_month is '舊的：一律等於 usual_months 的第一個。新的程式讀 usual_months。2027-02-24。';

-- ---------- 2. 後台：讀每個專案的對外介紹（多回兩格）----------
create or replace function public.project_pages_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_cadre() then raise exception 'not_cadre' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', w.id, 'slug', public.project_slug(w.id), 'is_public', coalesce(pp.is_public, false),
      'summary_zh', pp.summary_zh, 'summary_en', pp.summary_en, 'body_zh', pp.body_zh, 'body_en', pp.body_en,
      'usual_month', pp.usual_month, 'usual_months', coalesce(to_jsonb(pp.usual_months), '[]'::jsonb), 'photos', coalesce(to_jsonb(pp.photos), '[]'::jsonb)) order by w.id)
    from public.workspaces w left join public.project_pages pp on pp.project_id = w.id
   where w.kind = 'project'), '[]'::jsonb);
end $$;

-- ---------- 3. 後台：存一個專案的對外介紹（新的，多月份與照片）----------
-- p_public、p_usual_months、p_photos 傳 null = 不動那一格。傳空的清單 = 沒有固定的月份／沒有照片。照片照傳進來的順序存，第一張是封面。
-- 門跟原本一樣：改內容要專案「改」以上，勾或取消對外要「管」或 Co-President。
create or replace function public.set_project_page(p_id text, p_public boolean, p_summary_zh text, p_summary_en text,
                                                   p_body_zh text, p_body_en text, p_usual_months int[], p_photos text[])
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_was boolean; v_want boolean; v_slug text := public.project_slug(p_id); v_months smallint[]; v_photos text[]; v_old public.project_pages%rowtype;
begin
  if not exists (select 1 from public.workspaces where id = p_id and kind = 'project') then raise exception 'no_such_project' using errcode = 'P0001'; end if;
  if not (public.is_senior() or public.can_edit(p_id)) then raise exception 'not_ws_edit:%', p_id using errcode = 'P0001'; end if;
  select * into v_old from public.project_pages where project_id = p_id;
  if p_usual_months is null then v_months := coalesce(v_old.usual_months, '{}');
  else
    if exists (select 1 from unnest(p_usual_months) m where m is null or m not between 1 and 12) then raise exception 'bad_month' using errcode = 'P0001'; end if;
    v_months := coalesce((select array_agg(distinct m::smallint order by m::smallint) from unnest(p_usual_months) m), '{}');
  end if;
  if p_photos is null then v_photos := coalesce(v_old.photos, '{}');
  else
    -- 空白的拿掉、重複的只留第一次出現的那一個，順序照傳進來的。
    v_photos := coalesce((select array_agg(u order by n) from (
                  select btrim(u) as u, min(n) as n from unnest(p_photos) with ordinality as x(u, n) where btrim(coalesce(u, '')) <> '' group by btrim(u)) d), '{}');
    if exists (select 1 from unnest(v_photos) u where u !~ '^https://') then raise exception 'bad_photo' using errcode = 'P0001'; end if;
    if cardinality(v_photos) > 24 then raise exception 'too_many_photos' using errcode = 'P0001'; end if;
  end if;
  v_was := coalesce(v_old.is_public, false);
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
  insert into public.project_pages (project_id, is_public, summary_zh, summary_en, body_zh, body_en, usual_month, usual_months, photos, updated_at, updated_by)
  values (p_id, v_want, nullif(btrim(coalesce(p_summary_zh, '')), ''), nullif(btrim(coalesce(p_summary_en, '')), ''),
          nullif(btrim(coalesce(p_body_zh, '')), ''), nullif(btrim(coalesce(p_body_en, '')), ''), v_months[1], v_months, v_photos, now(), auth.uid())
  on conflict (project_id) do update set is_public = excluded.is_public, summary_zh = excluded.summary_zh, summary_en = excluded.summary_en,
          body_zh = excluded.body_zh, body_en = excluded.body_en, usual_month = excluded.usual_month, usual_months = excluded.usual_months,
          photos = excluded.photos, updated_at = now(), updated_by = auth.uid();
  return v_want;
end $$;
revoke all on function public.set_project_page(text, boolean, text, text, text, text, int[], text[]) from public, anon;
grant execute on function public.set_project_page(text, boolean, text, text, text, text, int[], text[]) to authenticated;

-- 舊的那一支（只收一個月）留著，改成轉給新的：還沒更新的後台頁面照樣存得進去，照片不會被它清掉。
create or replace function public.set_project_page(p_id text, p_public boolean, p_summary_zh text, p_summary_en text,
                                                   p_body_zh text, p_body_en text, p_usual_month int)
returns boolean language sql security definer
set search_path = public, pg_temp
as $$
  select public.set_project_page(p_id, p_public, p_summary_zh, p_summary_en, p_body_zh, p_body_en,
           case when p_usual_month is null then '{}'::int[] else array[p_usual_month] end, null::text[]);
$$;

-- ---------- 4. 刪一個專案：只有空的刪得掉 ----------
-- 「空的」= 沒有任何一場活動放在裡面或列在底下，也沒有任何報名表。收起來的專案也可以刪。
-- 刪掉的是 workspaces 那一列，連帶它的對外介紹（project_pages）與誰在這個專案裡（都是 on delete cascade）。
create or replace function public.delete_project(p_id text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.workspaces where id = p_id and kind = 'project') then raise exception 'no_such_project' using errcode = 'P0001'; end if;
  if not (public.is_senior() or public.can_manage(p_id)) then raise exception 'not_ws_manage:%', p_id using errcode = 'P0001'; end if;
  if exists (select 1 from public.events where project_id = p_id or shown_in_project = p_id) then raise exception 'project_has_events' using errcode = 'P0001'; end if;
  if exists (select 1 from public.forms where project_id = p_id) then raise exception 'project_has_forms' using errcode = 'P0001'; end if;
  delete from public.workspaces where id = p_id and kind = 'project';
  return true;
end $$;
revoke all on function public.delete_project(text) from public, anon;
grant execute on function public.delete_project(text) to authenticated;

-- ---------- 5. 對外：27 欄，最後多一欄 usual_months ----------
drop function if exists public.public_event(text);
drop function if exists public.public_events();
create function public.public_events()
returns table (
  slug text, team text, title_zh text, title_en text, summary_zh text, summary_en text, body_zh text, body_en text,
  cover_url text, starts_at timestamptz, ends_at timestamptz, place text, capacity int,
  form_id uuid, signup_open boolean, signup_opens_at timestamptz, signup_closes_at timestamptz, signed_up int, is_full boolean, is_past boolean,
  usual_month smallint, recurring boolean, edition_zh text, edition_en text,
  programme text, records boolean, usual_months smallint[])
language sql stable security definer
set search_path = public, pg_temp
as $$
  with pub as (
    -- 勾了對外顯示、還開著的專案。
    select w.id, public.project_slug(w.id) as slug, w.team, w.title_zh, w.title_en,
           pp.summary_zh, pp.summary_en, pp.body_zh, pp.body_en, pp.usual_months, pp.photos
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
           -- 列在哪個專案底下：shown_in_project 有值用它，沒有才看 project_id。那個專案有勾對外才回（不然連過去是找不到的頁）。
           -- 後面那一段是舊的掛法（programme_id），給還沒搬成專案的舊計畫用。
           coalesce((select p.slug from pub p where p.id = coalesce(e.shown_in_project, e.project_id)),
                    (select o.slug from events o where o.id = e.programme_id and o.status = 'published' and o.recurring
                        and not exists (select 1 from workspaces w where w.kind = 'project' and public.project_slug(w.id) = o.slug))) as programme,
           (e.status <> 'published') as records,
           case when e.usual_month is null then '{}'::smallint[] else array[e.usual_month]::smallint[] end as usual_months
      from vis e left join forms f on f.id = e.form_id
     -- 被專案取代的舊「計畫」那一筆不再回（同代號、勾了「多數年份都會辦」）。那個專案有沒有勾對外都一樣：
     -- 專案取消對外的時候，舊的那一筆不會自己跑回對外頁。
     where not (e.recurring and exists (select 1 from workspaces w where w.kind = 'project' and public.project_slug(w.id) = e.slug))
    union all
    select p.slug, p.team, p.title_zh, p.title_en, p.summary_zh, p.summary_en, p.body_zh, p.body_en,
           -- 封面：專案自己傳的第一張；沒有的話，用它底下對外看得到的活動裡，最近一場有封面的。
           coalesce(p.photos[1], (select c.cover_url from vis c where coalesce(c.shown_in_project, c.project_id) = p.id and c.cover_consent and c.cover_url is not null
             order by c.starts_at desc nulls last, c.slug limit 1)),
           null::timestamptz, null::timestamptz, null::text, null::int,
           null::uuid, false, null::timestamptz, null::timestamptz, 0, false, false,
           -- usual_month 留給還沒更新的頁面用：第一個月。新的頁面讀 usual_months。
           p.usual_months[1], true, null::text, null::text,
           null::text, false, p.usual_months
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
  programme text, records boolean, usual_months smallint[])
language sql stable security definer
set search_path = public, pg_temp
as $$ select * from public.public_events() where slug = p_slug $$;
revoke all on function public.public_events(), public.public_event(text) from public;
grant execute on function public.public_events(), public.public_event(text) to anon, authenticated;

-- ---------- 6. 專案介紹頁的照片：專案自己的排前面 ----------
create or replace function public.public_project_extras(p_slug text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('url', y.url) order by y.grp, y.n) from (
                 select z.url, z.grp, z.n from (
                   -- 專案自己的照片排前面（照後台排的順序），接著才是底下對外看得到的活動的。
                   select u as url, 0 as grp, n::bigint as n from unnest(pp.photos) with ordinality as o(u, n)
                   union all
                   select x.url, 1, x.n from (
                     select ph.url, row_number() over (order by e.starts_at desc nulls last, ph.sort, ph.created_at, ph.id) as n
                       from event_photos ph join events e on e.id = ph.event_id
                      where coalesce(e.shown_in_project, e.project_id) = w.id and ph.consent
                        and (e.status = 'published' or (e.show_public and e.source = 'import' and e.status = 'archived'))) x
                 ) z order by z.grp, z.n limit 24) y), '[]'::jsonb),
    'speakers', '[]'::jsonb, 'tickets', '[]'::jsonb, 'map_url', null)
    from workspaces w join project_pages pp on pp.project_id = w.id
   where w.kind = 'project' and w.active and pp.is_public and public.project_slug(w.id) = p_slug
   order by (w.id like 'project:%') desc, w.id limit 1;
$$;

-- ---------- 7. 刪掉「留學探索營／Bootcamps」----------
-- ▼▼▼ 不要刪的話，把下面這一句拿掉再跑。▼▼▼
delete from public.workspaces w
 where w.id = 'project:winterbootcamp2026' and w.kind = 'project'
   and not exists (select 1 from public.events e where e.project_id = w.id or e.shown_in_project = w.id)
   and not exists (select 1 from public.forms f where f.project_id = w.id);
-- ▲▲▲

commit;

-- ---------- 驗收 ----------
-- 第一列 OVERALL 是總結。21 以後是參考，不算進 OVERALL。
select * from (
  with t as (
    select
      (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'project_pages' and column_name in ('photos', 'usual_months')) as cols,
      (select array_length(proargnames, 1) = 27 and proargnames[25:27] = array['programme', 'records', 'usual_months'] from pg_proc where proname = 'public_events' and pronamespace = 'public'::regnamespace) as sig,
      (has_function_privilege('anon', 'public.public_events()', 'execute') and has_function_privilege('anon', 'public.public_event(text)', 'execute')) as pub_exec,
      (not has_function_privilege('anon', 'public.delete_project(text)', 'execute')
        and not has_function_privilege('anon', 'public.set_project_page(text, boolean, text, text, text, text, int[], text[])', 'execute')
        and not has_function_privilege('anon', 'public.set_project_page(text, boolean, text, text, text, text, int)', 'execute')
        and not has_function_privilege('anon', 'public.project_pages_list()', 'execute')) as anon_no_back,
      (select bool_and(prosecdef and proconfig::text like '%search_path=public, pg_temp%') from pg_proc
        where pronamespace = 'public'::regnamespace and proname in ('delete_project', 'set_project_page', 'project_pages_list', 'public_events', 'public_event', 'public_project_extras')) as definer,
      (select prosrc like '%is_senior() or public.can_manage(p_id)%' and prosrc like '%project_has_events%' and prosrc like '%project_has_forms%'
         from pg_proc where proname = 'delete_project' and pronamespace = 'public'::regnamespace) as del_gates,
      (not has_table_privilege('anon', 'public.project_pages', 'select') and not has_table_privilege('authenticated', 'public.project_pages', 'select')
        and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'project_pages') = 0) as no_direct,
      (select count(*) from public.project_pages where usual_month is distinct from usual_months[1]) as month_drift,
      (select count(*) from public.public_events() v where v.recurring and not exists (
         select 1 from public.workspaces w join public.project_pages pp on pp.project_id = w.id
          where w.kind = 'project' and w.active and pp.is_public and public.project_slug(w.id) = v.slug)
          and exists (select 1 from public.workspaces w where w.kind = 'project' and public.project_slug(w.id) = v.slug)) as leaked,
      (select count(*) from public.public_events() v join public.events e on e.slug = v.slug where e.source = 'import' and not e.show_public) as records_leaked,
      (select count(*) from (select slug from public.public_events() group by slug having count(*) > 1) d) as dup,
      (select count(*) from public.events e where (e.project_id is not null and not exists (select 1 from public.workspaces w where w.id = e.project_id))
                                               or (e.shown_in_project is not null and not exists (select 1 from public.workspaces w where w.id = e.shown_in_project))) as orphans
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when cols = 2 and sig and pub_exec and anon_no_back and definer and del_gates and no_direct and month_drift = 0 and leaked = 0 and records_leaked = 0 and dup = 0 and orphans = 0
         then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, 'project_pages 多兩個欄位：photos、usual_months', '2', cols::text, case when cols = 2 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ public_events() 現在 27 欄，最後三欄是 programme、records、usual_months', 'true', sig::text, case when sig then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 沒登入叫得到對外兩支，叫不到後台那四支', 'true|true', pub_exec::text || '|' || anon_no_back::text, case when pub_exec and anon_no_back then 'PASS' else 'FAIL' end from t
  union all select 4, '函式都是 security definer、search_path 鎖著', 'true', definer::text, case when definer then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 刪專案：要「管」或 Co-President，有活動或報名表就不給刪', 'true', del_gates::text, case when del_gates then 'PASS' else 'FAIL' end from t
  union all select 6, '★ project_pages 照舊不能直接讀，沒有任何政策', 'true', no_direct::text, case when no_direct then 'PASS' else 'FAIL' end from t
  union all select 7, '舊的 usual_month 都等於新的第一個月', '0', month_drift::text, case when month_drift = 0 then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 沒勾對外的專案不在對外清單裡；records 的舊活動照舊要勾了才對外', '0|0', leaked::text || '|' || records_leaked::text, case when leaked = 0 and records_leaked = 0 then 'PASS' else 'FAIL' end from t
  union all select 9, '對外清單裡沒有重複的代號；沒有活動指到不存在的專案', '0|0', dup::text || '|' || orphans::text, case when dup = 0 and orphans = 0 then 'PASS' else 'FAIL' end from t
  union all select 21, '（參考）「留學探索營／Bootcamps」還在不在', '', case when exists (select 1 from public.workspaces where id = 'project:winterbootcamp2026') then '還在（它底下有活動或報名表，所以沒刪）' else '刪掉了' end, '參考'
  union all select 22, '（參考）現在的專案', '', coalesce((select string_agg(coalesce(w.title_zh, w.title_en) || case when w.active then '' else '（收起來了）' end, '、' order by w.id) from public.workspaces w where w.kind = 'project'), '沒有'), '參考'
  union all select 23, '（參考）活動的總數（這一支不會改變它）', '', (select count(*)::text from public.events), '參考'
) x order by ord;
