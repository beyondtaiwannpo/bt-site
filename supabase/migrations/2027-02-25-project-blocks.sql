-- ============================================================================
-- 2027-02-25-project-blocks.sql
-- 專案的對外介紹可以排「區塊」（Paul 2026-12-09，給了合作提案簡報上探索營那兩頁：「這個是 College bootcamp 的介紹
-- 可以做的這麼好看嗎？」「每一個 project 它的形式都不一樣」）。
--
-- 現在專案的對外介紹只有：一句簡介、一段說明、照片。這一支多一格 blocks，裡面是一排區塊，每個專案自己決定要放哪幾種、排什麼順序。
-- 區塊有五種：
--   text      一段文字（標題加內文）
--   cards     並排的小卡（例如 Summer Bootcamp／Winter Bootcamp 各一張，或 Mentors／Mentees 各一張）
--   stats     幾個大數字（例如 150+ 學員申請）
--   features  特色（每一項一張照片、一個標題、一段字）
--   quotes    引言（學員說過的話）
-- 每一種的字都分中文、英文兩份。
--
-- 做三件事：
--   1. project_pages 多一個欄位 blocks（jsonb，預設是空的清單）。既有的專案都是空的，頁面跟現在一樣。
--   2. 後台：project_pages_list() 多回 blocks；set_project_page() 多一支九個參數的（最後多 p_blocks）。
--      原本八個、七個參數的兩支留著，改成轉給新的：還沒更新的後台頁面照樣存得進去，而且不會清掉區塊。
--   3. 對外：public_project_extras() 回的東西多一格 blocks。public_events() 沒有動，還是 27 欄。
--
-- 可見範圍：區塊的內容跟簡介、說明同一條規矩，專案勾了對外才看得到，沒勾的拿不到。
-- 誰改得了：跟簡介、說明一樣，專案「改」以上的人或 Co-President。
-- 沒有動：任何 RLS 政策、任何資料表的讀取權限、public_events()、public_event()、delete_project()、Storage。
-- 不會改任何既有的資料（只加一個欄位，預設空的）。可以重跑。依賴：2027-02-24-project-photos-months-delete.sql。
-- ============================================================================
begin;

-- ---------- 1. 新欄位 ----------
alter table public.project_pages add column if not exists blocks jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'project_pages_blocks_ok') then
    alter table public.project_pages add constraint project_pages_blocks_ok check (jsonb_typeof(blocks) = 'array');
  end if;
end $$;
comment on column public.project_pages.blocks is
  '對外介紹的區塊，一個清單。每一個是 {type, title_zh, title_en, …}，type 是 text、cards、stats、features、quotes 其中一種。2027-02-25。';

-- ---------- 2. 檢查一排區塊長得對不對 ----------
-- 回 null = 可以存；回一個字串 = 哪裡不對（set_project_page 會把它當錯誤丟出去）。
-- 只檢查形狀與大小：最多 12 個區塊、每個區塊最多 12 項、整包最多六萬個字、照片一定是 https 的網址。
-- 每一種區塊裡面有哪些字，是後台頁面與對外頁面在管的；對外頁面畫的時候每一個字都會先處理過（不會被當成程式執行）。
create or replace function public.project_blocks_problem(p_blocks jsonb)
returns text language plpgsql immutable
set search_path = public, pg_temp
as $$
declare b jsonb; it jsonb;
begin
  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array' then return 'bad_blocks'; end if;
  if jsonb_array_length(p_blocks) > 12 then return 'too_many_blocks'; end if;
  if length(p_blocks::text) > 60000 then return 'blocks_too_long'; end if;
  for b in select * from jsonb_array_elements(p_blocks) loop
    if jsonb_typeof(b) <> 'object' then return 'bad_blocks'; end if;
    if coalesce(b->>'type', '') not in ('text', 'cards', 'stats', 'features', 'quotes') then return 'bad_block_type'; end if;
    if b ? 'items' then
      if jsonb_typeof(b->'items') <> 'array' then return 'bad_blocks'; end if;
      if jsonb_array_length(b->'items') > 12 then return 'too_many_items'; end if;
      for it in select * from jsonb_array_elements(b->'items') loop
        if jsonb_typeof(it) <> 'object' then return 'bad_blocks'; end if;
        if coalesce(it->>'photo', '') <> '' and it->>'photo' !~ '^https://' then return 'bad_photo'; end if;
      end loop;
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.project_blocks_problem(jsonb) from public, anon;
grant execute on function public.project_blocks_problem(jsonb) to authenticated;

-- ---------- 3. 後台：讀每個專案的對外介紹（多回一格 blocks）----------
create or replace function public.project_pages_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_cadre() then raise exception 'not_cadre' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', w.id, 'slug', public.project_slug(w.id), 'is_public', coalesce(pp.is_public, false),
      'summary_zh', pp.summary_zh, 'summary_en', pp.summary_en, 'body_zh', pp.body_zh, 'body_en', pp.body_en,
      'usual_month', pp.usual_month, 'usual_months', coalesce(to_jsonb(pp.usual_months), '[]'::jsonb), 'photos', coalesce(to_jsonb(pp.photos), '[]'::jsonb),
      'blocks', coalesce(pp.blocks, '[]'::jsonb)) order by w.id)
    from public.workspaces w left join public.project_pages pp on pp.project_id = w.id
   where w.kind = 'project'), '[]'::jsonb);
end $$;

-- ---------- 4. 後台：存一個專案的對外介紹（新的，最後多 p_blocks）----------
-- p_public、p_usual_months、p_photos、p_blocks 傳 null = 不動那一格。p_blocks 傳空的清單 = 沒有區塊。
-- 門跟原本一樣：改內容要專案「改」以上，勾或取消對外要「管」或 Co-President。
-- 除了 blocks 那幾行，其他跟 2027-02-24 那一支一字不差。
create or replace function public.set_project_page(p_id text, p_public boolean, p_summary_zh text, p_summary_en text,
                                                   p_body_zh text, p_body_en text, p_usual_months int[], p_photos text[], p_blocks jsonb)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_was boolean; v_want boolean; v_slug text := public.project_slug(p_id); v_months smallint[]; v_photos text[]; v_blocks jsonb; v_bad text;
        v_old public.project_pages%rowtype;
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
  if p_blocks is null then v_blocks := coalesce(v_old.blocks, '[]'::jsonb);
  else
    v_bad := public.project_blocks_problem(p_blocks);
    if v_bad is not null then raise exception '%', v_bad using errcode = 'P0001'; end if;
    v_blocks := p_blocks;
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
  insert into public.project_pages (project_id, is_public, summary_zh, summary_en, body_zh, body_en, usual_month, usual_months, photos, blocks, updated_at, updated_by)
  values (p_id, v_want, nullif(btrim(coalesce(p_summary_zh, '')), ''), nullif(btrim(coalesce(p_summary_en, '')), ''),
          nullif(btrim(coalesce(p_body_zh, '')), ''), nullif(btrim(coalesce(p_body_en, '')), ''), v_months[1], v_months, v_photos, v_blocks, now(), auth.uid())
  on conflict (project_id) do update set is_public = excluded.is_public, summary_zh = excluded.summary_zh, summary_en = excluded.summary_en,
          body_zh = excluded.body_zh, body_en = excluded.body_en, usual_month = excluded.usual_month, usual_months = excluded.usual_months,
          photos = excluded.photos, blocks = excluded.blocks, updated_at = now(), updated_by = auth.uid();
  return v_want;
end $$;
revoke all on function public.set_project_page(text, boolean, text, text, text, text, int[], text[], jsonb) from public, anon;
grant execute on function public.set_project_page(text, boolean, text, text, text, text, int[], text[], jsonb) to authenticated;

-- 原本八個參數的那一支（月份與照片）留著，改成轉給新的：還沒更新的後台頁面照樣存得進去，區塊不會被它清掉。
-- 七個參數的那一支（只收一個月）本來就是轉給這一支，不用動。
create or replace function public.set_project_page(p_id text, p_public boolean, p_summary_zh text, p_summary_en text,
                                                   p_body_zh text, p_body_en text, p_usual_months int[], p_photos text[])
returns boolean language sql security definer
set search_path = public, pg_temp
as $$
  select public.set_project_page(p_id, p_public, p_summary_zh, p_summary_en, p_body_zh, p_body_en, p_usual_months, p_photos, null::jsonb);
$$;

-- ---------- 5. 對外：專案介紹頁多拿到 blocks ----------
-- 跟 2027-02-24 那一支一樣，只多 'blocks' 那一格。專案沒勾對外、或收起來了：整個回 null，區塊也拿不到。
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
    'speakers', '[]'::jsonb, 'tickets', '[]'::jsonb, 'map_url', null,
    'blocks', coalesce(pp.blocks, '[]'::jsonb))
    from workspaces w join project_pages pp on pp.project_id = w.id
   where w.kind = 'project' and w.active and pp.is_public and public.project_slug(w.id) = p_slug
   order by (w.id like 'project:%') desc, w.id limit 1;
$$;

commit;

-- ---------- 驗收 ----------
-- 第一列 OVERALL 是總結。21 以後是參考，不算進 OVERALL。
select * from (
  with t as (
    select
      (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'project_pages' and column_name = 'blocks' and data_type = 'jsonb' and is_nullable = 'NO') as col,
      (select count(*) from public.project_pages where jsonb_typeof(blocks) <> 'array') as not_array,
      (not has_function_privilege('anon', 'public.set_project_page(text, boolean, text, text, text, text, int[], text[], jsonb)', 'execute')
        and not has_function_privilege('anon', 'public.set_project_page(text, boolean, text, text, text, text, int[], text[])', 'execute')
        and not has_function_privilege('anon', 'public.set_project_page(text, boolean, text, text, text, text, int)', 'execute')
        and not has_function_privilege('anon', 'public.project_pages_list()', 'execute')
        and not has_function_privilege('anon', 'public.project_blocks_problem(jsonb)', 'execute')) as anon_no_back,
      (has_function_privilege('authenticated', 'public.set_project_page(text, boolean, text, text, text, text, int[], text[], jsonb)', 'execute')
        and has_function_privilege('anon', 'public.public_project_extras(text)', 'execute')) as right_exec,
      (select bool_and(prosecdef and proconfig::text like '%search_path=public, pg_temp%') from pg_proc
        where pronamespace = 'public'::regnamespace and proname in ('set_project_page', 'project_pages_list', 'public_project_extras')) as definer,
      (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'set_project_page') as overloads,
      (select prosrc like '%is_senior() or public.can_edit(p_id)%' and prosrc like '%is_senior() or public.can_manage(p_id)%' and prosrc like '%project_blocks_problem%'
         from pg_proc where pronamespace = 'public'::regnamespace and proname = 'set_project_page' and pronargs = 9) as gates,
      (not has_table_privilege('anon', 'public.project_pages', 'select') and not has_table_privilege('authenticated', 'public.project_pages', 'select')
        and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'project_pages') = 0) as no_direct,
      (public.project_blocks_problem('[]'::jsonb) is null
        and public.project_blocks_problem('[{"type":"stats","items":[{"num":"150+","label_zh":"學員申請"}]}]'::jsonb) is null
        and public.project_blocks_problem('{}'::jsonb) = 'bad_blocks'
        and public.project_blocks_problem('[{"type":"script"}]'::jsonb) = 'bad_block_type'
        and public.project_blocks_problem('[{"type":"features","items":[{"photo":"javascript:alert(1)"}]}]'::jsonb) = 'bad_photo') as checker,
      (select array_length(proargnames, 1) = 27 from pg_proc where proname = 'public_events' and pronamespace = 'public'::regnamespace) as events_same,
      -- 每一個勾了對外、還開著的專案，對外都拿得到 blocks 那一格；沒勾對外的拿不到任何東西。
      (select count(*) from public.workspaces w join public.project_pages pp on pp.project_id = w.id
        where w.kind = 'project' and w.active and pp.is_public and not (public.public_project_extras(public.project_slug(w.id)) ? 'blocks')) as pub_missing,
      (select count(*) from public.workspaces w join public.project_pages pp on pp.project_id = w.id
        where w.kind = 'project' and not pp.is_public and public.public_project_extras(public.project_slug(w.id)) is not null
          and not exists (select 1 from public.workspaces w2 join public.project_pages p2 on p2.project_id = w2.id
                           where w2.kind = 'project' and w2.active and p2.is_public and public.project_slug(w2.id) = public.project_slug(w.id))) as private_leak
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when col = 1 and not_array = 0 and anon_no_back and right_exec and definer and overloads = 3 and gates and no_direct and checker and events_same and pub_missing = 0 and private_leak = 0
         then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, 'project_pages 多一個欄位 blocks（jsonb，不能是空值），每一列都是清單', '1|0', col::text || '|' || not_array::text, case when col = 1 and not_array = 0 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 沒登入叫不到後台那五支', 'true', anon_no_back::text, case when anon_no_back then 'PASS' else 'FAIL' end from t
  union all select 3, '登入的人叫得到新的存檔；沒登入叫得到對外那一支', 'true', right_exec::text, case when right_exec then 'PASS' else 'FAIL' end from t
  union all select 4, '函式都是 security definer、search_path 鎖著', 'true', definer::text, case when definer then 'PASS' else 'FAIL' end from t
  union all select 5, '存檔有三支：九個、八個、七個參數（舊的兩支還在）', '3', overloads::text, case when overloads = 3 then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 新的存檔：門跟原本一樣（改內容要「改」，勾對外要「管」），而且會檢查區塊', 'true', gates::text, case when gates then 'PASS' else 'FAIL' end from t
  union all select 7, '★ project_pages 照舊不能直接讀，沒有任何政策', 'true', no_direct::text, case when no_direct then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 區塊的檢查：空的與正常的過；不是清單、不認得的種類、不是 https 的照片都擋', 'true', checker::text, case when checker then 'PASS' else 'FAIL' end from t
  union all select 9, 'public_events() 沒有動，還是 27 欄', 'true', events_same::text, case when events_same then 'PASS' else 'FAIL' end from t
  union all select 10, '★ 對外的專案拿得到 blocks；沒勾對外的專案什麼都拿不到', '0|0', pub_missing::text || '|' || private_leak::text, case when pub_missing = 0 and private_leak = 0 then 'PASS' else 'FAIL' end from t
  union all select 21, '（參考）現在有幾個專案已經排了區塊（第一次跑應該是 0）', '', (select count(*)::text from public.project_pages where blocks <> '[]'::jsonb), '參考'
  union all select 22, '（參考）對外的專案', '', coalesce((select string_agg(coalesce(w.title_zh, w.title_en), '、' order by w.id) from public.workspaces w join public.project_pages pp on pp.project_id = w.id where w.kind = 'project' and w.active and pp.is_public), '沒有'), '參考'
) x order by ord;
