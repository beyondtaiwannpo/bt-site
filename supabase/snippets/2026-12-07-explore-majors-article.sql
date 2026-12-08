-- 把「探索科系」底下那七筆草稿（七個外部網站）合成一篇文章：一筆資源，裡面七段，每一段是一個網站。
-- Paul 2026-12-07：「right now, it's just 4 or 5 different links, whereas I want it to be more of an article, and on top it's going
-- to be forage. Down there it's going to be Spring Pod, and then it's going to be College Go, and then IOH.」
--
-- 要先跑過 supabase/migrations/2027-02-16-resource-articles.sql（沒跑過這支會直接停下來，什麼都不動）。
--
-- 這支做三件事：
--   1. 加一筆新的資源「還不知道要念什麼？先試試看這幾個網站」，草稿，放在「探索科系」那個大標底下，掛 Curriculum Team。
--   2. 那七筆現在的名稱、介紹、連結，原樣抄成這一篇的七段（你在後台改過的字會跟著過來，不會用回原本的）。
--      順序：Forage、Springpod、ColleGo、IOH，再來是 TUN、LabXchange、BigFuture。要換順序在後台按「往上」「往下」。
--   3. 抄完之後把那七筆草稿刪掉。**只刪還是草稿的**；已經發布的那幾筆不刪，留在原地，驗收表最後一列會說還有幾筆。
--
-- 可以重跑：那一篇用固定的 id 認，每一段用連結認，已經有的不會再加一次。
-- 跑完那一篇還是草稿，對外頁看不到。到後台 → 對外 → 資源 → 改那一篇，加封面、改字，看過再上架。

begin;

do $$
declare
  v_sec uuid;
  v_art constant uuid := 'e7a10000-0000-4000-8000-000000000001';
  v_urls constant text[] := array[
    'https://www.theforage.com/', 'https://www.springpod.com/subject-spotlights', 'https://collego.edu.tw/', 'https://ioh.tw/',
    'https://tun.1111.com.tw/', 'https://careerxplorer.labxchange.org/', 'https://bigfuture.collegeboard.org/explore-careers'];
begin
  if to_regclass('public.resource_parts') is null or to_regclass('public.resource_articles') is null then
    raise exception '要先跑 2027-02-16-resource-articles.sql';
  end if;
  select id into v_sec from public.resource_sections where name_zh = '探索科系' limit 1;
  if v_sec is null then
    raise exception '找不到大標「探索科系」。要先跑 explore-majors-drafts.sql，或在後台加這個大標。';
  end if;

  -- 1. 那一篇（連結空著：連結在每一段裡）
  insert into public.resources (id, title, blurb, kind, url, team, status, ord, section_id)
  values (v_art, '還不知道要念什麼？先試試看這幾個網站',
          '選科系之前，可以先動手做一次、試上一堂課、聽學長姐怎麼說。我們挑了七個網站，一個一個講它在做什麼、適合誰。',
          'link', null, 'Curriculum Team', 'draft', 10, v_sec)
  on conflict (id) do nothing;

  insert into public.resource_articles (resource_id, body)
  values (v_art, E'還不知道大學要念什麼很正常。下面這幾個網站可以讓你先試試看一個科系在學什麼、一份工作在做什麼，再決定要不要往那個方向走。\n\n排在前面的可以動手做，後面的用看的、用查的。不用全部看完，挑一個有興趣的開始就好。')
  on conflict (resource_id) do nothing;

  -- 2. 七筆抄成七段。已經有同一條連結的那一段不再加。
  insert into public.resource_parts (resource_id, sort, heading, body, url)
  select v_art,
         coalesce((select max(sort) from public.resource_parts where resource_id = v_art), 0) + row_number() over (order by array_position(v_urls, r.url)),
         left(r.title, 120), nullif(left(coalesce(r.blurb, ''), 6000), ''), r.url
    from public.resources r
   where r.url = any (v_urls) and r.id <> v_art and r.section_id = v_sec
     and not exists (select 1 from public.resource_parts p where p.resource_id = v_art and p.url = r.url);

  -- 3. 抄過去了的草稿刪掉。已經發布的不動。
  delete from public.resources r
   where r.url = any (v_urls) and r.id <> v_art and r.section_id = v_sec and r.status = 'draft'
     and exists (select 1 from public.resource_parts p where p.resource_id = v_art and p.url = r.url);
end $$;

commit;

-- 驗收：1 到 5 每一列都要是 PASS，6 是數字。
with art as (select * from public.resources where id = 'e7a10000-0000-4000-8000-000000000001'),
     parts as (select * from public.resource_parts where resource_id = 'e7a10000-0000-4000-8000-000000000001'),
     urls as (select unnest(array[
       'https://www.theforage.com/', 'https://www.springpod.com/subject-spotlights', 'https://collego.edu.tw/', 'https://ioh.tw/',
       'https://tun.1111.com.tw/', 'https://careerxplorer.labxchange.org/', 'https://bigfuture.collegeboard.org/explore-careers']) as url)
select 1 as "#", '那一篇在，放在「探索科系」底下，有掛 team' as "檢查",
       case when exists (select 1 from art a join public.resource_sections s on s.id = a.section_id where s.name_zh = '探索科系' and coalesce(btrim(a.team), '') <> '') then 'PASS' else 'FAIL' end as "結果"
union all
select 2, '七個網站各有一段，沒有重複',
       case when (select count(*) from urls u where (select count(*) from parts p where p.url = u.url) = 1) = 7 then 'PASS' else 'FAIL' end
union all
select 3, '每一段都有小標',
       case when not exists (select 1 from parts where coalesce(btrim(heading), '') = '') then 'PASS' else 'FAIL' end
union all
select 4, '最上面是 Forage',
       case when (select url from parts order by sort, created_at, id limit 1) = 'https://www.theforage.com/' then 'PASS' else 'FAIL' end
union all
select 5, '原本那七筆草稿都收進來了（沒有還是草稿的）',
       case when not exists (select 1 from public.resources r join urls u on u.url = r.url where r.status = 'draft') then 'PASS' else 'FAIL' end
union all
select 6, '（數字）原本那七筆裡已經發布、所以留在原地的有幾筆，沒發布過就是 0',
       (select count(*) from public.resources r join urls u on u.url = r.url where r.status = 'published')::text
order by 1;
