-- 2027-02-20 傳上後台的圖，傳了就公開（不用再勾「可以公開」）
--
-- Paul 2026-12-09：「take away this picture can go public… Every picture that I uploaded to our backside, they're gonna be ready to go…
-- Whenever I upload, it's gonna be out there.」問他要不要在上傳的地方留一行提醒，他選「Yes, no reminder」。
--
-- 原本有四個地方，圖要有人勾一格「同意」才會出現在外面，資料庫也照這一格擋：
--   1. 資源的封面與每一段的圖：resource_articles.cover_ok、resource_parts.image_ok
--   2. BT 歷史之路的照片：history_photos.consent（有一張沒勾，那一站上不了架）
--   3. BT 島的貼文：island_posts.consent（有圖沒勾，放不上去）
--   4. 活動封面：events.cover_consent（改版之前放的封面沒勾，對外不放、也按不了「準備好了」）
--   5. 活動照片：event_photos.consent（新傳的後台會自動勾；以前沒勾的要一張一張按「放上對外頁」）
--
-- 這一支不改任何函式，只在這五張表各掛一個觸發器（trigger，每次寫進一列之前自動跑的一小段），
-- 把那一格一律設成「同意」。所以原本那些擋人的檢查還在，只是永遠會過；之後哪一屆想把同意改回來，
-- 刪掉這幾個觸發器、把前端那一格加回來就好，函式不用動。
--
-- ⚠ 跑下去的那一刻，**之前傳了但沒勾的圖會一起公開**。最後那張表的「這一次放出去的」那一行是數字，
--   跑之前想先看是哪幾張，先單獨跑檔案最上面那一段 select（只讀，不改任何東西）。
--
-- 可以重跑：觸發器用 create or replace，補資料只改還是 false 的列。

-- 先看會放出去哪些圖（只讀）。想先看再決定，就只選這一段跑。
select '資源封面' as 哪裡, r.title as 哪一篇, a.cover_url as 圖 from public.resource_articles a join public.resources r on r.id = a.resource_id
  where a.cover_url is not null and not a.cover_ok
union all
select '資源某一段的圖', r.title, p.image_url from public.resource_parts p join public.resources r on r.id = p.resource_id
  where p.image_url is not null and not p.image_ok
union all
select '歷史之路的照片', m.title_zh, h.url from public.history_photos h join public.history_milestones m on m.id = h.milestone_id
  where not h.consent
union all
select 'BT 島的貼文', coalesce(nullif(i.caption_zh, ''), i.url), i.image_url from public.island_posts i
  where i.image_url is not null and not i.consent
union all
select '活動封面', e.title_zh, e.cover_url from public.events e
  where e.cover_url is not null and not e.cover_consent
union all
select '活動照片', e.title_zh, p.url from public.event_photos p join public.events e on e.id = p.event_id
  where not p.consent;

-- 記下這一次放出去幾張，最後那張表要用。
create temp table if not exists _photos_go_public (n int);
truncate _photos_go_public;
insert into _photos_go_public
select (select count(*) from public.resource_articles where cover_url is not null and not cover_ok)
     + (select count(*) from public.resource_parts where image_url is not null and not image_ok)
     + (select count(*) from public.history_photos where not consent)
     + (select count(*) from public.island_posts where image_url is not null and not consent)
     + (select count(*) from public.events where cover_url is not null and not cover_consent)
     + (select count(*) from public.event_photos where not consent);

-- 1. 資源：有封面就算同意；沒封面維持 false（「沒有圖」不需要同意，也不讓前端以為有一張已同意的圖）。
create or replace function public.photos_public_resource_article() returns trigger
language plpgsql set search_path = public as $$
begin new.cover_ok := new.cover_url is not null; return new; end $$;
drop trigger if exists photos_public on public.resource_articles;
create trigger photos_public before insert or update on public.resource_articles
  for each row execute function public.photos_public_resource_article();

create or replace function public.photos_public_resource_part() returns trigger
language plpgsql set search_path = public as $$
begin new.image_ok := new.image_url is not null; return new; end $$;
drop trigger if exists photos_public on public.resource_parts;
create trigger photos_public before insert or update on public.resource_parts
  for each row execute function public.photos_public_resource_part();

-- 2、3、5：一律同意。4 在下面。
create or replace function public.photos_public_consent() returns trigger
language plpgsql set search_path = public as $$
begin new.consent := true; return new; end $$;
drop trigger if exists photos_public on public.history_photos;
create trigger photos_public before insert or update on public.history_photos
  for each row execute function public.photos_public_consent();
drop trigger if exists photos_public on public.island_posts;
create trigger photos_public before insert or update on public.island_posts
  for each row execute function public.photos_public_consent();
drop trigger if exists photos_public on public.event_photos;
create trigger photos_public before insert or update on public.event_photos
  for each row execute function public.photos_public_consent();

create or replace function public.photos_public_event_cover() returns trigger
language plpgsql set search_path = public as $$
begin new.cover_consent := true; return new; end $$;
drop trigger if exists photos_public on public.events;
create trigger photos_public before insert or update on public.events
  for each row execute function public.photos_public_event_cover();

-- 觸發器函式不是給人叫的。
revoke all on function public.photos_public_resource_article() from public, anon, authenticated;
revoke all on function public.photos_public_resource_part() from public, anon, authenticated;
revoke all on function public.photos_public_consent() from public, anon, authenticated;
revoke all on function public.photos_public_event_cover() from public, anon, authenticated;

-- 之前沒勾的，現在補勾（觸發器會把值設好，這裡只是讓它對那幾列跑一次）。
update public.resource_articles set cover_ok = true where cover_url is not null and not cover_ok;
update public.resource_parts set image_ok = true where image_url is not null and not image_ok;
update public.history_photos set consent = true where not consent;
update public.island_posts set consent = true where not consent;
update public.events set cover_consent = true where not cover_consent;
update public.event_photos set consent = true where not consent;

-- ─── 驗收表：每一行都要 PASS ───
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      (select count(*) from pg_trigger where tgname = 'photos_public' and not tgisinternal
         and tgrelid in ('public.resource_articles'::regclass, 'public.resource_parts'::regclass, 'public.history_photos'::regclass,
                         'public.island_posts'::regclass, 'public.events'::regclass, 'public.event_photos'::regclass)) as trg,
      (select count(*) from public.resource_articles where cover_url is not null and not cover_ok)
        + (select count(*) from public.resource_parts where image_url is not null and not image_ok)
        + (select count(*) from public.history_photos where not consent)
        + (select count(*) from public.island_posts where image_url is not null and not consent)
        + (select count(*) from public.events where cover_url is not null and not cover_consent)
        + (select count(*) from public.event_photos where not consent) as still_hidden,
      (select n from _photos_go_public) as released
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when trg = 6 and still_hidden = 0 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 六張表都掛了觸發器', '6', trg::text, case when trg = 6 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 沒有任何一張有圖卻沒公開的', '0', still_hidden::text, case when still_hidden = 0 then 'PASS' else 'FAIL' end from t
  union all select 3, '（參考）這一次放出去的（之前傳了沒勾的）', '任何數字', released::text, 'PASS' from t
) x order by ord;
