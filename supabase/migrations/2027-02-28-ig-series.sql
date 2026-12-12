-- 團隊頁 Marketing「我們的系列／Our series」放真的貼文：在後台一則一則加　2026-12-11
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑，不動既有資料。最後印一張 PASS / FAIL 表。
-- 要先跑過 2026-11-27-college-posts.sql（mkt_can_view、mkt_can_edit）。**不需要** Instagram 連線。
--
-- 2026-12-11 幹部的三個條件：有圖、可以一張一張看、點了開那一則 Instagram；手動的事越少越好；只要圖，不要 Instagram 的框。
-- 原本做的是「從 Instagram 自動拉貼文、在後台選系列」，但那要一個接上 Meta 的 app，
-- 而 Meta 現在規定那種 app 一定要掛在 business portfolio 底下，BT 的 portfolio 這一屆的幹部進不去。
-- 所以改成（幹部：「let's do three」）：在後台貼上那一則的連結、傳那張圖、選系列。不用任何 Meta 或 Instagram 的權限。
-- 為什麼要傳圖、不直接用 Instagram 的圖：Instagram 給的圖片網址大約 4 天就失效，嵌入框又一定帶著 Instagram 的框。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
--   1. 一張表 series_posts：一則一列。那一則 Instagram 的連結、屬於哪個系列、圖的路徑、誰什麼時候加的。
--      表沒有任何讀寫政策，一律走下面的函式。
--   2. 公開 bucket ig-series：那幾張圖（後台縮成 720 寬的 webp，約 60 到 80 KB；Safari 存成 jpg）。
--      傳、換、刪：Marketing「改」以上或 Co-President、Senior Adviser（mkt_can_edit）。看：任何人。
--   3. 後台用的四支：series_list（清單）、series_add（加一則）、series_move（換系列）、series_remove（拿掉）。
--   4. 對外的一支：public_ig_series()，每個系列最新加的 9 則：系列、連結、圖的路徑、加的時間。沒登入叫得動。
--
-- 系列的代號（college、timeline、tips、recaps）寫在 team/src/extras.js 與 admin/marketing/src/ui.js 的 SERIES，
-- 這裡只檢查長相（小寫英文、數字、減號）。加一個系列不用改資料庫。
-- ============================================================================

begin;

-- ---------- 1. 表 ----------
create table if not exists public.series_posts (
  id uuid primary key,                  -- 後台先產生，圖的檔名就是它（<id>.webp 或 <id>.jpg）
  permalink text not null unique,       -- 那一則 Instagram 的連結，點了開它
  series text not null check (series ~ '^[a-z0-9-]{1,30}$'),
  image_path text not null,
  added_by uuid,
  added_at timestamptz not null default now()
);
create index if not exists series_posts_by_series on public.series_posts (series, added_at desc);
alter table public.series_posts enable row level security;
revoke all on public.series_posts from public, anon, authenticated;

-- 連結收乾淨：只收 instagram.com 的一則貼文、Reel（/p/、/reel/、/tv/，前面可以有帳號名），去掉 ? 後面的追蹤參數。
-- 回 https://www.instagram.com/p/<代碼>/ 這種樣子；不像一則貼文就回空的。
create or replace function public.series_clean_link(p_url text)
returns text language plpgsql immutable
set search_path = public, pg_temp
as $$
declare m text[];
begin
  m := regexp_match(btrim(coalesce(p_url, '')), '^https?://(?:www\.)?instagram\.com/(?:[A-Za-z0-9._]+/)?(p|reel|reels|tv)/([A-Za-z0-9_-]{5,40})/?(?:[?#].*)?$');
  if m is null then return ''; end if;
  return 'https://www.instagram.com/' || case when m[1] = 'reels' then 'reel' else m[1] end || '/' || m[2] || '/';
end $$;

-- ---------- 2. 後台用的四支 ----------
-- 清單：全部（新加的在前面）。看得到 Marketing 那幾頁的人都看得到。
create or replace function public.series_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.mkt_can_view() then raise exception 'not_marketing' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'can_edit', public.mkt_can_edit(),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'permalink', p.permalink, 'series', p.series,
        'image_path', p.image_path, 'added_at', p.added_at) order by p.added_at desc) from public.series_posts p), '[]'::jsonb));
end $$;
revoke all on function public.series_list() from public, anon;
grant execute on function public.series_list() to authenticated;

-- 加一則。後台先把圖傳進 ig-series（檔名 <id>.webp 或 <id>.jpg），再叫這一支。
create or replace function public.series_add(p_id uuid, p_link text, p_series text, p_path text)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_link text := public.series_clean_link(p_link);
begin
  if not public.mkt_can_edit() then raise exception 'not_marketing_editor' using errcode = 'P0001'; end if;
  if v_link = '' then raise exception 'bad_link' using errcode = 'P0001'; end if;
  if coalesce(p_series, '') !~ '^[a-z0-9-]{1,30}$' then raise exception 'bad_series' using errcode = 'P0001'; end if;
  if p_id is null or coalesce(p_path, '') not in (p_id::text || '.webp', p_id::text || '.jpg') then raise exception 'need_image' using errcode = 'P0001'; end if;
  if exists (select 1 from public.series_posts where permalink = v_link) then raise exception 'already_added' using errcode = 'P0001'; end if;
  insert into public.series_posts (id, permalink, series, image_path, added_by) values (p_id, v_link, p_series, p_path, auth.uid());
end $$;
revoke all on function public.series_add(uuid, text, text, text) from public, anon;
grant execute on function public.series_add(uuid, text, text, text) to authenticated;

-- 換系列。
create or replace function public.series_move(p_id uuid, p_series text)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not public.mkt_can_edit() then raise exception 'not_marketing_editor' using errcode = 'P0001'; end if;
  if coalesce(p_series, '') !~ '^[a-z0-9-]{1,30}$' then raise exception 'bad_series' using errcode = 'P0001'; end if;
  update public.series_posts set series = p_series where id = p_id;
  if not found then raise exception 'no_such_series_post' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.series_move(uuid, text) from public, anon;
grant execute on function public.series_move(uuid, text) to authenticated;

-- 拿掉。回圖的路徑，後台順便把那張圖刪掉。
create or replace function public.series_remove(p_id uuid)
returns text language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_path text;
begin
  if not public.mkt_can_edit() then raise exception 'not_marketing_editor' using errcode = 'P0001'; end if;
  delete from public.series_posts where id = p_id returning image_path into v_path;
  if v_path is null then raise exception 'no_such_series_post' using errcode = 'P0001'; end if;
  return v_path;
end $$;
revoke all on function public.series_remove(uuid) from public, anon;
grant execute on function public.series_remove(uuid) to authenticated;

-- ---------- 3. 對外：團隊頁讀的那一支 ----------
-- 每個系列最新加的 9 則（團隊頁一個系列放 9 格）。沒登入也叫得動。
create or replace function public.public_ig_series()
returns table (series text, permalink text, image_path text, added_at timestamptz)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select x.series, x.permalink, x.image_path, x.added_at from (
    select p.*, row_number() over (partition by p.series order by p.added_at desc) as n from public.series_posts p
  ) x where x.n <= 9 order by x.series, x.added_at desc;
$$;
revoke all on function public.public_ig_series() from public;
grant execute on function public.public_ig_series() to anon, authenticated;

-- ---------- 4. 放圖的公開 bucket ----------
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema 不在（本機 smoke），略過 bucket 與政策';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('ig-series', 'ig-series', true, 1048576, array['image/webp', 'image/jpeg'])
  on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = excluded.allowed_mime_types;
  execute 'drop policy if exists ig_series_read on storage.objects';
  execute 'create policy ig_series_read on storage.objects for select to public using (bucket_id = ''ig-series'')';
  execute 'drop policy if exists ig_series_insert on storage.objects';
  execute 'create policy ig_series_insert on storage.objects for insert to authenticated with check (bucket_id = ''ig-series'' and public.mkt_can_edit())';
  execute 'drop policy if exists ig_series_update on storage.objects';
  execute 'create policy ig_series_update on storage.objects for update to authenticated using (bucket_id = ''ig-series'' and public.mkt_can_edit())';
  execute 'drop policy if exists ig_series_delete on storage.objects';
  execute 'create policy ig_series_delete on storage.objects for delete to authenticated using (bucket_id = ''ig-series'' and public.mkt_can_edit())';
end $$;

commit;

-- ---------- 驗收 ----------
select * from (
  with s as (
    select
      (select relrowsecurity from pg_class where oid = 'public.series_posts'::regclass) as rls,
      (select count(*) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'series_posts'
        and grantee in ('anon', 'authenticated', 'PUBLIC')) as tbl_grants,
      (select count(*) from pg_proc p, aclexplode(p.proacl) x
        where p.pronamespace = 'public'::regnamespace and p.proname in ('series_list', 'series_add', 'series_move', 'series_remove')
          and x.grantee in (0::regrole, 'anon'::regrole) and x.privilege_type = 'EXECUTE') as anon_n,
      has_function_privilege('anon', 'public.public_ig_series()', 'EXECUTE') as anon_public,
      (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
        and proname in ('series_list', 'series_add', 'series_move', 'series_remove', 'public_ig_series')
        and array_to_string(proconfig, ',') like '%search_path=%public%') as defs,
      public.series_clean_link('https://www.instagram.com/beyondtaiwan/p/DgeZ4h0Fmxc/?igsh=abc') = 'https://www.instagram.com/p/DgeZ4h0Fmxc/'
        and public.series_clean_link('https://evil.example/p/DgeZ4h0Fmxc/') = '' as link_ok,
      to_regclass('storage.buckets') is null or exists (select 1 from storage.buckets where id = 'ig-series' and public) as bucket_ok,
      (select count(*) from public.series_posts) as n_posts
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when rls and tbl_grants = 0 and anon_n = 0 and anon_public and defs = 5 and link_ok and bucket_ok then 'PASS' else 'FAIL' end as 結果 from s
  union all select 1, '★ series_posts 開了 RLS，沒有任何角色直接讀寫', 'true|0', rls::text || '|' || tbl_grants, case when rls and tbl_grants = 0 then 'PASS' else 'FAIL' end from s
  union all select 2, '★ 沒登入叫不動後台那四支', '0 筆', anon_n::text || ' 筆', case when anon_n = 0 then 'PASS' else 'FAIL' end from s
  union all select 3, '沒登入叫得動 public_ig_series（團隊頁要用）', 'true', anon_public::text, case when anon_public then 'PASS' else 'FAIL' end from s
  union all select 4, '五支函式是 security definer、search_path 釘死', '5', defs::text, case when defs = 5 then 'PASS' else 'FAIL' end from s
  union all select 5, '★ 連結只收 instagram.com 的一則貼文，追蹤參數去掉', 'true', link_ok::text, case when link_ok then 'PASS' else 'FAIL' end from s
  union all select 6, 'ig-series bucket 在、是公開的', 'true', bucket_ok::text, case when bucket_ok then 'PASS' else 'FAIL' end from s
  union all select 7, '資訊：現在有幾則', '（看一眼）', n_posts::text, 'PASS' from s
) t order by ord;
