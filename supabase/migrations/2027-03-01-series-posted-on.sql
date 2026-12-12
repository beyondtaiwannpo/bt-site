-- 團隊頁「我們的系列」每一則加上「發文日期」，照發文日期排　2026-12-11
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑，不動既有資料。最後印一張 PASS / FAIL 表。
-- 要先跑過 2027-02-28-ig-series.sql。SQL Editor 會跳「Potential issue detected」，那是下面的 drop function
-- （換掉兩支函式的舊版本，不是刪資料），按 Run query。
--
-- 為什麼：原本照「在後台加進來的時間」排，一次補加好幾則舊貼文，順序就會反過來。
-- 幹部（2026-12-11）：「add the posted on date field」。現在照那一則在 Instagram 發出去的日期排，新的在前面。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
--   1. series_posts 多一欄 posted_on（日期）。已經加的那幾則是空的，沒填就當作「加進來那天」（台北時間）。
--   2. series_add 多一個參數 p_posted_on（必填）。舊的四個參數那一支拿掉，免得後台叫錯。
--   3. 新的一支 series_set_date：在後台改某一則的日期。
--   4. series_list 與 public_ig_series 都照發文日期排（同一天的，後加的在前面），都回 posted_on。
--      團隊頁每個系列放的 9 則，是發文日期最新的 9 則。
--   日期只收 2010-10-06（Instagram 上線那天）到明天之間，打錯年份會被擋（bad_date）。
--
-- ⚠ 跑過這一支之後**不要再跑 2027-02-28-ig-series.sql**：那一支會把 public_ig_series 換回舊的樣子而失敗，
--   series_add 也會多出舊的版本。要重跑就只重跑這一支。
-- ============================================================================

begin;

-- ---------- 1. 欄位 ----------
alter table public.series_posts add column if not exists posted_on date;

-- 沒填日期的，用加進來那天（台北時間）。後台與團隊頁看到的都是這個。
create or replace function public.series_day(p public.series_posts)
returns date language sql stable
set search_path = public, pg_temp
as $$ select coalesce(p.posted_on, (p.added_at at time zone 'Asia/Taipei')::date) $$;

create or replace function public.series_date_ok(p_date date)
returns boolean language sql stable
set search_path = public, pg_temp
as $$ select p_date is not null and p_date between date '2010-10-06' and (now() at time zone 'Asia/Taipei')::date + 1 $$;

-- ---------- 2. 加一則：多一個日期 ----------
drop function if exists public.series_add(uuid, text, text, text);
create or replace function public.series_add(p_id uuid, p_link text, p_series text, p_path text, p_posted_on date)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_link text := public.series_clean_link(p_link);
begin
  if not public.mkt_can_edit() then raise exception 'not_marketing_editor' using errcode = 'P0001'; end if;
  if v_link = '' then raise exception 'bad_link' using errcode = 'P0001'; end if;
  if coalesce(p_series, '') !~ '^[a-z0-9-]{1,30}$' then raise exception 'bad_series' using errcode = 'P0001'; end if;
  if not public.series_date_ok(p_posted_on) then raise exception 'bad_date' using errcode = 'P0001'; end if;
  if p_id is null or coalesce(p_path, '') not in (p_id::text || '.webp', p_id::text || '.jpg') then raise exception 'need_image' using errcode = 'P0001'; end if;
  if exists (select 1 from public.series_posts where permalink = v_link) then raise exception 'already_added' using errcode = 'P0001'; end if;
  insert into public.series_posts (id, permalink, series, image_path, added_by, posted_on)
  values (p_id, v_link, p_series, p_path, auth.uid(), p_posted_on);
end $$;
revoke all on function public.series_add(uuid, text, text, text, date) from public, anon;
grant execute on function public.series_add(uuid, text, text, text, date) to authenticated;

-- ---------- 3. 改日期 ----------
create or replace function public.series_set_date(p_id uuid, p_posted_on date)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not public.mkt_can_edit() then raise exception 'not_marketing_editor' using errcode = 'P0001'; end if;
  if not public.series_date_ok(p_posted_on) then raise exception 'bad_date' using errcode = 'P0001'; end if;
  update public.series_posts set posted_on = p_posted_on where id = p_id;
  if not found then raise exception 'no_such_series_post' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.series_set_date(uuid, date) from public, anon;
grant execute on function public.series_set_date(uuid, date) to authenticated;

-- ---------- 4. 清單照發文日期排 ----------
create or replace function public.series_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.mkt_can_view() then raise exception 'not_marketing' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'can_edit', public.mkt_can_edit(),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'permalink', p.permalink, 'series', p.series,
        'image_path', p.image_path, 'added_at', p.added_at, 'posted_on', public.series_day(p))
        order by public.series_day(p) desc, p.added_at desc) from public.series_posts p), '[]'::jsonb));
end $$;
revoke all on function public.series_list() from public, anon;
grant execute on function public.series_list() to authenticated;

drop function if exists public.public_ig_series();
create function public.public_ig_series()
returns table (series text, permalink text, image_path text, added_at timestamptz, posted_on date)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select x.series, x.permalink, x.image_path, x.added_at, x.d from (
    select p.series, p.permalink, p.image_path, p.added_at, public.series_day(p) as d,
      row_number() over (partition by p.series order by public.series_day(p) desc, p.added_at desc) as n
    from public.series_posts p
  ) x where x.n <= 9 order by x.series, x.d desc, x.added_at desc;
$$;
revoke all on function public.public_ig_series() from public;
grant execute on function public.public_ig_series() to anon, authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with s as (
    select
      exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'series_posts' and column_name = 'posted_on') as col_ok,
      to_regprocedure('public.series_add(uuid, text, text, text)') is null
        and to_regprocedure('public.series_add(uuid, text, text, text, date)') is not null as add_ok,
      (select count(*) from pg_proc p, aclexplode(p.proacl) x
        where p.pronamespace = 'public'::regnamespace and p.proname in ('series_list', 'series_add', 'series_move', 'series_remove', 'series_set_date')
          and x.grantee in (0::regrole, 'anon'::regrole) and x.privilege_type = 'EXECUTE') as anon_n,
      has_function_privilege('anon', 'public.public_ig_series()', 'EXECUTE') as anon_public,
      (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
        and proname in ('series_list', 'series_add', 'series_move', 'series_remove', 'series_set_date', 'public_ig_series')
        and array_to_string(proconfig, ',') like '%search_path=%public%') as defs,
      public.series_date_ok(date '2026-12-01') and not public.series_date_ok(date '2009-01-01')
        and not public.series_date_ok(current_date + 30) and not public.series_date_ok(null) as date_ok,
      (select count(*) from public.series_posts) as n_posts,
      (select count(*) from public.series_posts where posted_on is null) as n_nodate
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when col_ok and add_ok and anon_n = 0 and anon_public and defs = 6 and date_ok then 'PASS' else 'FAIL' end as 結果 from s
  union all select 1, 'series_posts 有 posted_on 這一欄', 'true', col_ok::text, case when col_ok then 'PASS' else 'FAIL' end from s
  union all select 2, 'series_add 只剩帶日期的那一支', 'true', add_ok::text, case when add_ok then 'PASS' else 'FAIL' end from s
  union all select 3, '★ 沒登入叫不動後台那五支（含改日期）', '0 筆', anon_n::text || ' 筆', case when anon_n = 0 then 'PASS' else 'FAIL' end from s
  union all select 4, '沒登入叫得動 public_ig_series（團隊頁要用）', 'true', anon_public::text, case when anon_public then 'PASS' else 'FAIL' end from s
  union all select 5, '六支函式是 security definer、search_path 釘死', '6', defs::text, case when defs = 6 then 'PASS' else 'FAIL' end from s
  union all select 6, '日期只收 2010-10-06 到明天', 'true', date_ok::text, case when date_ok then 'PASS' else 'FAIL' end from s
  union all select 7, '資訊：現在有幾則／還沒填日期的（用加進來那天）', '（看一眼）', n_posts::text || '／' || n_nodate::text, 'PASS' from s
) t order by ord;
