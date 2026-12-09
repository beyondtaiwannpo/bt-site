-- ============================================================================
-- 2027-02-23-shown-in-project-first.sql
-- 修 2027-02-21-projects-are-programmes.sql 跑完之後的一個問題：Overseas Unpacked 從「探索營」的介紹頁上消失了。
--
-- 怎麼發生的（2026-12-09 在正式站查到的）：
--   Overseas Unpacked 本來就放在後台另一個專案「留學探索營」裡（project_id 有值），那個專案沒有對外。
--   02-21 定的規則是「project_id 有值就用它，沒有才看 shown_in_project」，所以對外算它在「留學探索營」底下，
--   而那個專案沒有對外，結果它哪個計畫都不算。探索營介紹頁的「這一屆」就空了。
--
-- 這一支做什麼：
--   1. 規則反過來：**shown_in_project 有值就用它，沒有才看 project_id。**
--      project_id 是「這一場在哪個專案裡做事、誰改得動」，shown_in_project 是「對外列在哪個專案底下」。
--      兩個可以不一樣：一場活動在自己那一屆的專案裡做事，對外列在每年都有的那個計畫底下。
--      重建三支函式：rc_event_public()、public_events()、public_project_extras()。內容跟 02-21 一樣，只有那一句的順序換了。
--      public_events() 照舊 26 欄，public_event() 不用動（它讀的就是 public_events()）。授權不變。
--   2. 把 Overseas Unpacked 列回「探索營」底下（只寫 shown_in_project）。它照舊放在「留學探索營」專案裡，誰改得動沒有變。
--
-- 沒有動：任何表的結構、RLS 政策、project_id、ws_my_level、set_event_project、set_event_programme。沒有刪任何資料。
-- 可以重跑。依賴：2027-02-21-projects-are-programmes.sql。
-- ============================================================================
begin;

comment on column public.events.shown_in_project is '對外列在哪個專案底下（只管顯示，不傳權限）。有值時以它為準，沒有才看 project_id。2027-02-23。';

-- ---------- 1. Records 那一塊讀的：這一場列在哪個專案底下 ----------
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
                            'programme', public.project_slug(coalesce(e.shown_in_project, e.project_id)),
                            'can_edit', public.rc_event_editor(p_event));
end $$;

-- ---------- 2. 對外：照舊 26 欄 ----------
create or replace function public.public_events()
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
           -- 列在哪個專案底下：shown_in_project 有值用它，沒有才看 project_id。那個專案有勾對外才回（不然連過去是找不到的頁）。
           -- 後面那一段是舊的掛法（programme_id），給還沒搬成專案的舊計畫用。
           coalesce((select p.slug from pub p where p.id = coalesce(e.shown_in_project, e.project_id)),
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
           (select c.cover_url from vis c where coalesce(c.shown_in_project, c.project_id) = p.id and c.cover_consent and c.cover_url is not null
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

-- ---------- 3. 專案介紹頁的照片 ----------
create or replace function public.public_project_extras(p_slug text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('url', x.url)) from (
                 select ph.url from event_photos ph join events e on e.id = ph.event_id
                  where coalesce(e.shown_in_project, e.project_id) = w.id and ph.consent
                    and (e.status = 'published' or (e.show_public and e.source = 'import' and e.status = 'archived'))
                  order by e.starts_at desc nulls last, ph.sort, ph.created_at, ph.id limit 24) x), '[]'::jsonb),
    'speakers', '[]'::jsonb, 'tickets', '[]'::jsonb, 'map_url', null)
    from workspaces w join project_pages pp on pp.project_id = w.id
   where w.kind = 'project' and w.active and pp.is_public and public.project_slug(w.id) = p_slug
   order by (w.id like 'project:%') desc, w.id limit 1;
$$;

-- ---------- 4. Overseas Unpacked 列回探索營底下 ----------
-- 02-21 搬資料的時候，已經在別的專案裡的活動沒有被列進去，原本的掛法（programme_id）又清掉了。正式站上只有這一場。
-- 只在它現在沒有列在任何專案底下、探索營那個專案也還在的時候才寫：後台之後把它改列到別的專案，重跑不會蓋回來。
-- （之後有人把它整個拿出去，再重跑這一支會再列回來。這一支是修一次用的，平常不用重跑。）
update public.events e set shown_in_project = 'project:bootcamp'
 where e.slug = 'overseas-unpacked' and e.source = 'site' and e.shown_in_project is null
   and exists (select 1 from public.workspaces w where w.id = 'project:bootcamp' and w.kind = 'project' and w.active);

commit;

-- ---------- 驗收 ----------
-- 第一列 OVERALL 是總結。21 以後是參考，不算進 OVERALL。
select * from (
  with t as (
    select
      (select array_length(proargnames, 1) = 26 and proargnames[25:26] = array['programme', 'records'] from pg_proc where proname = 'public_events' and pronamespace = 'public'::regnamespace) as sig,
      (has_function_privilege('anon', 'public.public_events()', 'execute') and has_function_privilege('anon', 'public.public_event(text)', 'execute')
        and has_function_privilege('anon', 'public.public_project_extras(text)', 'execute') and not has_function_privilege('anon', 'public.rc_event_public(uuid)', 'execute')) as grants,
      (select bool_and(prosecdef and proconfig::text like '%search_path=public, pg_temp%') from pg_proc
        where pronamespace = 'public'::regnamespace and proname in ('rc_event_public', 'public_events', 'public_project_extras')) as definer,
      (select bool_and(prosrc like '%coalesce(e.shown_in_project, e.project_id)%') from pg_proc
        where pronamespace = 'public'::regnamespace and proname in ('rc_event_public', 'public_events', 'public_project_extras')) as swapped,
      -- 對外的活動裡，列在一個對外專案底下的，programme 都回了那個專案的代號。
      (select count(*) from public.public_events() v join public.events e on e.slug = v.slug and not v.recurring
         join public.workspaces w on w.id = coalesce(e.shown_in_project, e.project_id) and w.kind = 'project' and w.active
         join public.project_pages pp on pp.project_id = w.id and pp.is_public
        where v.programme is distinct from public.project_slug(w.id)) as wrong,
      -- 沒勾對外的專案不在對外清單裡，也沒有哪一場的 programme 指到它。
      (select count(*) from public.public_events() v where v.recurring and not exists (
         select 1 from public.workspaces w join public.project_pages pp on pp.project_id = w.id
          where w.kind = 'project' and w.active and pp.is_public and public.project_slug(w.id) = v.slug)
          and exists (select 1 from public.workspaces w where w.kind = 'project' and public.project_slug(w.id) = v.slug)) as leaked,
      (select count(*) from public.public_events() v where v.programme is not null
          and not exists (select 1 from public.public_events() p where p.recurring and p.slug = v.programme)) as dangling,
      (select count(*) from public.public_events() v join public.events e on e.slug = v.slug where e.source = 'import' and not e.show_public) as records_leaked,
      (select count(*) from (select slug from public.public_events() group by slug having count(*) > 1) d) as dup
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when sig and grants and definer and swapped and wrong = 0 and leaked = 0 and dangling = 0 and records_leaked = 0 and dup = 0 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ public_events() 還是 26 欄，最後兩欄是 programme 與 records', 'true', sig::text, case when sig then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 授權沒變：沒登入叫得到對外三支，叫不到後台那一支', 'true', grants::text, case when grants then 'PASS' else 'FAIL' end from t
  union all select 3, '三支函式都是 security definer、search_path 鎖著', 'true', definer::text, case when definer then 'PASS' else 'FAIL' end from t
  union all select 4, '三支都改成先看 shown_in_project', 'true', swapped::text, case when swapped then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 對外的活動列在哪個對外專案底下，programme 就回那個專案', '0', wrong::text, case when wrong = 0 then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 沒勾對外的專案不在對外清單裡；programme 指到的都找得到', '0|0', leaked::text || '|' || dangling::text, case when leaked = 0 and dangling = 0 then 'PASS' else 'FAIL' end from t
  union all select 7, '★ records 的舊活動照舊要勾了才對外', '0', records_leaked::text, case when records_leaked = 0 then 'PASS' else 'FAIL' end from t
  union all select 8, '對外清單裡沒有重複的代號', '0', dup::text, case when dup = 0 then 'PASS' else 'FAIL' end from t
  union all select 21, '（參考）Overseas Unpacked 現在對外列在哪', '', coalesce((select v.programme from public.public_events() v where v.slug = 'overseas-unpacked'), '沒有列在任何計畫底下，或它不在對外頁上'), '參考'
  union all select 30 + (row_number() over (order by v.programme, v.starts_at nulls last, v.slug))::int, '（參考）對外列在「' || v.programme || '」底下', '', coalesce(v.title_zh, v.title_en, v.slug) || case when v.records then '（舊活動）' else '' end, '參考'
    from public.public_events() v where v.programme is not null
) x order by ord;
