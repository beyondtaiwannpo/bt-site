-- 計畫介紹頁、這一屆屬於哪個計畫、records 的舊活動可以勾出來對外顯示　2026-12-09
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表。
-- 要先跑過 2027-02-17-partner-inquiries.sql（順序照日期）。
-- ⚠ 跑過這一支之後不要再重跑 2026-12-31-programmes.sql 與 2027-01-02-event-speakers-tickets.sql：
--   那兩支裡的 public_events() 是舊的欄位，重跑會整支失敗（回傳欄位不一樣，Postgres 不讓它蓋）。真的要重跑，跑完再跑一次這一支。
--
-- ============================================================================
-- Paul 的原話（2026-12-09）
-- ============================================================================
--   「开放时程是一个 in general 这些类型活动的介绍。For example, Bootcamp 我们已经 host 了可能5届了……我们可以有一个 general 的介绍。
--     然后今年的活动叫做 Overseas Unpacked。Same for mentorship, internship, community relationship……它不是真正的 event pages，它是介绍的。
--     那这个介绍的 pages 我要在后台也可以更新。」
--   「curriculum 之前做的活动，其实在 records 里面……我要怎么让它可以在 curriculum team 里面 show up？」
--   問他怎麼公開：「要每場都可以勾 但如果我這場活動有照片可以呈現嗎？」；誰能改介紹頁：「跟網站上的活動一樣」；Mentorship：「三個各一頁」。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
-- 不開新表。「計畫介紹頁」就是 events 表裡勾了「多數年份都會辦」（recurring）的那一列：名稱、簡介、說明、封面、照片都是後台
-- 「網站上的活動」那個編輯頁本來就在改的欄位，誰能改也跟活動同一套（那個 team「改」以上的人，Co-President 全部）。這一支只加兩個欄位：
--   1. programme_id：這一場屬於哪個計畫（指到另一列勾了 recurring 的 events）。例如 Overseas Unpacked 屬於「探索營」。可以空。
--   2. show_public：records 倒進來的舊活動（source = import，狀態一直是 archived）要不要對外顯示。預設不顯示，一場一場勾。
--      勾了之後對外看得到的只有：名稱、簡介、說明、日期、地點、哪個 team、封面與照片（照舊要勾過拍攝同意）。**參加的人、出席、回饋一樣不對外。**
--   3. set_event_programme(活動, 計畫的代號)：改「屬於哪個計畫」。那一場「改」以上的人或 records 的管理者叫得動。
--   4. rc_set_event_public(活動, 要不要)：改 show_public。一樣是那一場「改」以上的人或 records 的管理者。只收 records 的舊活動
--      （網站上的活動要對外，走原本的「準備好了」「放上對外頁」）。
--   5. rc_event_public(活動)：後台讀這兩欄現在的值。那一場看得到的人叫得動。
--   6. event_programme_options()：後台下拉要列的計畫清單（代號、名稱、team）。幹部叫得動。
--   7. public_events()、public_event(代號)：原本 24 欄一欄不少、順序不變，最後面多兩欄：
--        programme：這一場屬於哪個計畫（那個計畫的代號；計畫本身沒有上對外頁就是空的）
--        records：這一列是 records 的舊活動（true）還是網站上的活動（false）
--      回的列多一種：show_public 勾了的 records 舊活動。它們 is_past 一律是 true（就算沒有填日期也不會被當成「還沒辦的計畫」）。
--      回傳欄位變了，所以要先 drop 再建，權限照原樣重發。
--   8. public_past_event_extras(代號)：records 舊活動那一頁要印的照片（只回勾了同意的）。沒登入的人叫得到。
--      原本的 public_event_extras() 一個字都沒動，它照舊只回 published 的。
--   9. 最後一段是 seed：開一筆「探索營」的計畫介紹頁，把 Overseas Unpacked 掛到它底下。用線框起來了，不要的話整段刪掉再跑。
-- 沒動的：events 表的 RLS、誰能開活動、誰能放上對外頁、save_event()、set_event_ready()、publish_event()、public_event_extras()。
-- 「只在紀錄裡的舊活動上不去對外頁」那條（2027-01-09-relist-events.sql）也沒動：它們的狀態照舊是 archived，對外顯示靠的是 show_public 這一個勾。
-- ============================================================================

begin;

-- ---------- 1. 兩個欄位 ----------
alter table public.events add column if not exists programme_id uuid references public.events(id) on delete set null;
alter table public.events add column if not exists show_public boolean not null default false;
create index if not exists events_programme on public.events (programme_id) where programme_id is not null;
comment on column public.events.programme_id is '這一場屬於哪個計畫（另一列 recurring = true 的 events）。例如 Overseas Unpacked 屬於「探索營」。空的 = 不屬於任何計畫。2027-02-18。';
comment on column public.events.show_public is 'records 倒進來的舊活動（source = import）要不要對外顯示。只對那一種列有意義；網站上的活動對外與否看 status。2027-02-18。';

-- ---------- 2. 改「屬於哪個計畫」 ----------
-- p_slug 給空字串或 null 是清掉。那個代號要是一筆勾了「多數年份都會辦」的活動；計畫自己不能再屬於別的計畫。
create or replace function public.set_event_programme(p_event uuid, p_slug text)
returns text language plpgsql security definer
set search_path = public, pg_temp
as $$
declare e public.events%rowtype; v_slug text := nullif(lower(btrim(coalesce(p_slug, ''))), ''); v_prog uuid; v_old text;
begin
  select * into e from public.events where id = p_event;
  if not found then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  if not public.rc_event_editor(p_event) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  if v_slug is not null then
    if e.recurring then raise exception 'programme_cannot_join' using errcode = 'P0001'; end if;
    select id into v_prog from public.events where slug = v_slug and recurring and id <> p_event;
    if v_prog is null then raise exception 'no_such_programme' using errcode = 'P0001'; end if;
  end if;
  select slug into v_old from public.events where id = e.programme_id;
  update public.events set programme_id = v_prog, updated_at = now() where id = p_event;
  perform public.rc_log_it('event_programme', p_event, jsonb_build_object('programme', v_old), jsonb_build_object('programme', v_slug));
  return v_slug;
end $$;
revoke all on function public.set_event_programme(uuid, text) from public, anon;
grant execute on function public.set_event_programme(uuid, text) to authenticated;

-- ---------- 3. records 的舊活動：要不要對外顯示 ----------
create or replace function public.rc_set_event_public(p_event uuid, p_show boolean)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare e public.events%rowtype; v_show boolean := coalesce(p_show, false);
begin
  select * into e from public.events where id = p_event;
  if not found then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  if not public.rc_event_editor(p_event) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  -- 網站上的活動要對外，走「準備好了」與「放上對外頁」那兩道門，不走這個勾。
  if e.source <> 'import' then raise exception 'not_records_event' using errcode = 'P0001'; end if;
  update public.events set show_public = v_show, updated_at = now() where id = p_event;
  perform public.rc_log_it('event_show_public', p_event, jsonb_build_object('show_public', e.show_public), jsonb_build_object('show_public', v_show));
  return v_show;
end $$;
revoke all on function public.rc_set_event_public(uuid, boolean) from public, anon;
grant execute on function public.rc_set_event_public(uuid, boolean) to authenticated;

-- ---------- 4. 後台讀這兩欄 ----------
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
                            'programme', (select p.slug from public.events p where p.id = e.programme_id),
                            'can_edit', public.rc_event_editor(p_event));
end $$;
revoke all on function public.rc_event_public(uuid) from public, anon;
grant execute on function public.rc_event_public(uuid) to authenticated;

-- 下拉要列的計畫：勾了「多數年份都會辦」、沒有被撤下來的。只回代號、名稱、team、有沒有上對外頁。
create or replace function public.event_programme_options()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_cadre() then raise exception 'not_cadre' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('slug', e.slug, 'title_zh', e.title_zh, 'title_en', e.title_en, 'team', e.team, 'published', e.status = 'published')
                                    order by e.team, e.slug)
                     from public.events e where e.recurring and e.source = 'site' and e.status in ('draft', 'ready', 'published')), '[]'::jsonb);
end $$;
revoke all on function public.event_programme_options() from public, anon;
grant execute on function public.event_programme_options() to authenticated;

-- ---------- 5. 對外：原本 24 欄照舊，最後面多兩欄；多回一種列 ----------
-- 跟 2027-01-02-event-speakers-tickets.sql 那一版比：where 多一個「或」、is_past 多一個 case、最後多 programme 與 records 兩欄。其他一字不改。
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
  select e.slug, e.team, e.title_zh, e.title_en, e.summary_zh, e.summary_en, e.body_zh, e.body_en,
         case when e.cover_consent then e.cover_url end, e.starts_at, e.ends_at, e.place, e.capacity,
         e.form_id,
         (f.id is not null and f.status = 'open' and (f.opens_at is null or now() >= f.opens_at) and (f.closes_at is null or now() <= f.closes_at)) as signup_open,
         f.opens_at, f.closes_at,
         coalesce((select count(*)::int from applications a where a.form_id = f.id and a.status <> 'rejected'), 0) as signed_up,
         (e.capacity > 0 and coalesce((select count(*) from applications a where a.form_id = f.id and a.status <> 'rejected'), 0) >= e.capacity) as is_full,
         -- records 的舊活動一律算過去的（就算沒有填日期，也不會被當成「還沒辦的計畫」排進年曆或近期活動）。
         -- 其他的照舊：沒有開始也沒有結束時間的（只有「通常在幾月」或固定計畫）算還沒過去，不回空的。
         -- 只知道哪一天、還不知道幾點的（後台時間填台灣的半夜十二點、沒有結束時間），整個那一天都還不算過去，隔天半夜才算。
         case when e.status <> 'published' then true else
         coalesce(coalesce(e.ends_at,
                           case when (e.starts_at at time zone 'Asia/Taipei')::time = time '00:00' then e.starts_at + interval '1 day' else e.starts_at end) < now(), false) end as is_past,
         e.usual_month, e.recurring, e.edition_zh, e.edition_en,
         -- 屬於哪個計畫：那個計畫自己有上對外頁才回它的代號（不然連過去是找不到的頁）。
         (select p.slug from events p where p.id = e.programme_id and p.status = 'published' and p.recurring) as programme,
         (e.status <> 'published') as records
    from events e left join forms f on f.id = e.form_id
   where e.status = 'published'
      or (e.show_public and e.source = 'import' and e.status = 'archived')
   -- 有日期的照日期，沒有日期的排最後；沒有日期的那幾筆彼此照「通常在幾月」再照代號，每次回來順序一樣。
   order by e.starts_at nulls last, e.usual_month nulls last, e.slug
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

-- ---------- 6. records 舊活動那一頁的照片 ----------
-- 形狀跟 public_event_extras() 一樣（photos、speakers、tickets、map_url），所以對外頁同一套畫法接得住；講者與報名類型一律是空的。
-- 只回勾了「對外顯示」的 records 舊活動，照片只回勾了同意的。
create or replace function public.public_past_event_extras(p_slug text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('url', p.url) order by p.sort, p.created_at, p.id)
                          from event_photos p where p.event_id = e.id and p.consent), '[]'::jsonb),
    'speakers', '[]'::jsonb, 'tickets', '[]'::jsonb, 'map_url', e.map_url)
    from events e
   where e.slug = p_slug and e.show_public and e.source = 'import' and e.status = 'archived';
$$;
revoke all on function public.public_past_event_extras(text) from public;
grant execute on function public.public_past_event_extras(text) to anon, authenticated;

commit;

-- ============================================================================
-- ▼▼▼ seed 從這裡開始：「探索營」的計畫介紹頁。不要的話從這一行刪到「seed 到這裡結束」那一行，前面與後面的驗收都不受影響。▼▼▼
-- ============================================================================
-- 現在資料庫裡，Mentorship 的三個（Mentor 配對、Coffee chat、Essay ecosystem）與 Internship 的「高中生實習招募」本來就各是一筆固定計畫，
-- 它們自己就是介紹頁，不用動。只有探索營不一樣：那一筆固定計畫同時也是今年這一場（Overseas Unpacked，2027-01-03，報名開著）。
-- 這一段把它拆成兩筆：
--   1. 新開一筆「探索營／College Bootcamp」（代號 bootcamp，Curriculum Team，勾「多數年份都會辦」，直接上對外頁）。
--      名稱照「現正開放」頁那張卡上的字。簡介與說明是空的，到後台「網站上的活動」那一筆補。
--   2. Overseas Unpacked 那一筆：拿掉「多數年份都會辦」的勾、掛到探索營底下。它的名稱、日期、報名表、照片都不動。
-- 代號 bootcamp 已經有人用就整段跳過。Overseas Unpacked 已經掛在某個計畫底下也不動（後台改過的不會被蓋掉）。
begin;

insert into public.workspaces (id, kind, team, title_zh, title_en)
select 'custom:event-bootcamp', 'custom', 'Curriculum Team', '探索營', 'College Bootcamp'
 where not exists (select 1 from public.events where slug = 'bootcamp')
on conflict (id) do nothing;

insert into public.events (slug, team, workspace_id, title_zh, title_en, recurring, status, published_at)
values ('bootcamp', 'Curriculum Team', 'custom:event-bootcamp', '探索營', 'College Bootcamp', true, 'published', now())
on conflict (slug) do nothing;

update public.events e
   set recurring = false, programme_id = p.id, updated_at = now()
  from public.events p
 where e.slug = 'overseas-unpacked' and e.programme_id is null and e.recurring
   and p.slug = 'bootcamp' and p.recurring and p.source = 'site';

commit;
-- ============================================================================
-- ▲▲▲ seed 到這裡結束 ▲▲▲
-- ============================================================================

-- ---------- 驗收 ----------
select * from (
  with fn as (
    select p.proname, p.prosecdef, p.proargnames, p.proconfig, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body
      from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('public_events', 'public_event', 'public_past_event_extras', 'set_event_programme', 'rc_set_event_public', 'rc_event_public', 'event_programme_options', 'public_event_extras')
  ), t as (
    select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name in ('programme_id', 'show_public')) as cols,
           (select count(*) from public.events where show_public) as shown,
           (select proargnames = array['slug', 'team', 'title_zh', 'title_en', 'summary_zh', 'summary_en', 'body_zh', 'body_en',
                                       'cover_url', 'starts_at', 'ends_at', 'place', 'capacity',
                                       'form_id', 'signup_open', 'signup_opens_at', 'signup_closes_at', 'signed_up', 'is_full', 'is_past',
                                       'usual_month', 'recurring', 'edition_zh', 'edition_en', 'programme', 'records']::text[] from fn where proname = 'public_events') as sig_all,
           (select proargnames[2:27] = (select proargnames from fn where proname = 'public_events') from fn where proname = 'public_event') as sig_one,
           (select bool_and(prosecdef and proconfig::text like '%search_path=public, pg_temp%') from fn where proname <> 'public_event_extras') as definer,
           (select count(*) from fn where proname <> 'public_event_extras') as fns,
           (select body like '%e.status = ''published''%' and body like '%e.show_public and e.source = ''import'' and e.status = ''archived''%'
                   and body like '%case when e.cover_consent then e.cover_url end%' and body like '%p.status = ''published'' and p.recurring%' from fn where proname = 'public_events') as pub_body,
           (select count(*) from public.public_events() where is_past is null) as past_null,
           -- 對外清單裡每一列，要嘛是 published，要嘛是勾了對外顯示的 records 舊活動。其他的一列都不能有。
           (select count(*) from public.public_events() x join public.events e on e.slug = x.slug
             where not (e.status = 'published' or (e.show_public and e.source = 'import' and e.status = 'archived'))) as leaked,
           (select count(*) from public.public_events() x where x.records and not x.is_past) as records_not_past,
           (select body like '%e.show_public and e.source = ''import'' and e.status = ''archived''%' and body like '%p.consent%'
                   and body not like '%person%' and body not like '%rc_participation%' from fn where proname = 'public_past_event_extras') as extras_gate,
           (select body like '%e.status = ''published''%' and body not like '%show_public%' from fn where proname = 'public_event_extras') as old_extras_untouched,
           (select bool_and(body like '%rc_event_editor(p_event)%' and body like '%not_event_editor%') from fn where proname in ('set_event_programme', 'rc_set_event_public')) as write_gate,
           (select body like '%not_records_event%' from fn where proname = 'rc_set_event_public') as records_only,
           (select body like '%no_such_programme%' and body like '%programme_cannot_join%' from fn where proname = 'set_event_programme') as prog_checks,
           (select body like '%rc_event_viewer(p_event)%' from fn where proname = 'rc_event_public') as read_gate,
           (select body like '%is_cadre()%' from fn where proname = 'event_programme_options') as opts_gate,
           has_function_privilege('anon', 'public.public_events()', 'execute') and has_function_privilege('anon', 'public.public_event(text)', 'execute')
             and has_function_privilege('anon', 'public.public_past_event_extras(text)', 'execute') as pub_exec,
           not has_function_privilege('anon', 'public.set_event_programme(uuid, text)', 'execute') and not has_function_privilege('anon', 'public.rc_set_event_public(uuid, boolean)', 'execute')
             and not has_function_privilege('anon', 'public.rc_event_public(uuid)', 'execute') and not has_function_privilege('anon', 'public.event_programme_options()', 'execute') as anon_no_write,
           not has_table_privilege('anon', 'public.events', 'select') as anon_no_table,
           (select count(*) from pg_policies where schemaname = 'public' and tablename = 'events' and cmd <> 'SELECT') as write_pols,
           (select count(*) from public.events where slug = 'bootcamp' and recurring) as seeded
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when cols = 2 and sig_all and sig_one and definer and fns = 7 and pub_body and past_null = 0 and leaked = 0 and records_not_past = 0 and extras_gate and old_extras_untouched
              and write_gate and records_only and prog_checks and read_gate and opts_gate and pub_exec and anon_no_write and anon_no_table and write_pols = 0 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, 'events 多兩個欄位（programme_id、show_public）', '2', cols::text, case when cols = 2 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ public_events() 原本 24 欄照舊，最後多 programme 與 records；public_event() 同一份', 'true|true', sig_all::text || '|' || sig_one::text, case when sig_all and sig_one then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 對外清單只有 published 的，加上勾了對外顯示的 records 舊活動；其他一列都沒有', 'true|0', pub_body::text || '|' || leaked::text, case when pub_body and leaked = 0 then 'PASS' else 'FAIL' end from t
  union all select 4, 'is_past 不會是空的；records 的舊活動一律算過去的', '0|0', past_null::text || '|' || records_not_past::text, case when past_null = 0 and records_not_past = 0 then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 舊活動的照片只回勾了同意的，不帶任何人的資料；原本的 public_event_extras() 沒有動', 'true|true', extras_gate::text || '|' || old_extras_untouched::text, case when extras_gate and old_extras_untouched then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 兩支寫的函式都要那一場「改」以上或 records 管理者；對外顯示只收 records 的舊活動', 'true|true', write_gate::text || '|' || records_only::text, case when write_gate and records_only then 'PASS' else 'FAIL' end from t
  union all select 7, '屬於哪個計畫：要指到勾了「多數年份都會辦」的那一筆，計畫自己不能再屬於別的計畫', 'true', prog_checks::text, case when prog_checks then 'PASS' else 'FAIL' end from t
  union all select 8, '後台讀的兩支：一支要那一場看得到，一支要是幹部', 'true|true', read_gate::text || '|' || opts_gate::text, case when read_gate and opts_gate then 'PASS' else 'FAIL' end from t
  union all select 9, '七支函式都是 security definer、search_path 鎖著', '7|true', fns::text || '|' || definer::text, case when fns = 7 and definer then 'PASS' else 'FAIL' end from t
  union all select 10, '★ 沒登入叫得到對外三支；讀不到 events 表、叫不到後台那四支', 'true|true|true', pub_exec::text || '|' || anon_no_table::text || '|' || anon_no_write::text, case when pub_exec and anon_no_table and anon_no_write then 'PASS' else 'FAIL' end from t
  union all select 11, '★ events 還是沒有寫的政策（寫一律走函式）', '0', write_pols::text, case when write_pols = 0 then 'PASS' else 'FAIL' end from t
  -- 下面兩列是參考，不算進 OVERALL。
  union all select 12, '（參考）現在有幾場 records 的舊活動勾了對外顯示。剛跑完應該是 0，沒有任何一場會自己跑出來', '0', shown::text, case when shown = 0 then 'PASS' else '已經有人勾了' end from t
  union all select 13, '（參考）seed 的「探索營」計畫在不在', '1', seeded::text, case when seeded = 1 then 'PASS' else '沒有 seed' end from t
) x order by ord;
