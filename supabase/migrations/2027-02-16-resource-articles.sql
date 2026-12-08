-- 2027-02-16-resource-articles.sql
-- 免費資源從「一條連結」變成「一篇文章」：封面、內文、一段一段的內容（每一段可以有小標、字、一張圖、一條連結）。
--
-- Paul 2026-12-07：「right now it feels like a link we can just click into, whereas I wanted it to be like… you click into it,
-- we jump into another pages, and there's an article… a few pictures of the Notion pages that we built. And there's like
-- introduction below… on top it's going to be forage. Down there it's going to be Spring Pod… later in the future we have
-- stories, we can post it up there」，看過計畫回「Yes, build it」。
--
-- ── 這一支做什麼 ──
-- 1. resources.url 可以是空的（一篇文章不一定有一條「主要的連結」，故事就沒有）。
-- 2. resource_articles：一筆資源的內文與封面（一對一）。封面有自己的同意勾選，預設沒勾。
-- 3. resource_parts：一篇文章底下的一段一段。每一段的圖有自己的同意勾選，預設沒勾；每一段可以有一條連結。
-- 4. 兩張表都不發權限、沒有政策，讀寫全部走函式（跟 event_photos 同一個做法）：
--      後台：resource_article（讀）、save_resource_article、save_resource_part、delete_resource_part、reorder_resource_parts
--      對外：public_resource（一篇）、public_resource_cards（清單上每一張卡的封面與段數）
-- 5. Storage 多一個 bucket「resources」：公開讀、5 MB、只收圖。幹部才傳得上去；傳上去不代表掛得上去，掛在哪一篇的門在上面的函式。
--
-- ── 三條規矩（Paul 2026-12-07 定的）──
-- ★ 連結照舊要登入才拿得到：對外那兩支函式，沒登入的人拿到的 url 一律是空的，只知道「這裡有一條連結」。
-- ★ 圖要勾了同意才對外：沒勾的封面與圖，對外那兩支函式不回。換了一張圖，同意會自己變回沒勾。
-- ★ 草稿不對外：沒發布的那一篇，只有看得到那個 team 的資源的人讀得到（後台按「看這一頁」預覽用）。
--
-- ── 沒有動的 ──
-- resources 的四條政策與欄位授權一個字都沒動（沒登入的人照舊讀不到 url 那一欄）。沒有新的 RLS 政策。
-- 既有的資源跑完之後跟跑之前一樣：沒有內文、沒有封面、沒有段落，對外頁點進去就是標題、介紹、那一條連結。
--
-- 可以重跑。要先跑過 2027-01-13-resource-sections.sql（對外那一支會回 section_id）。

begin;

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'resources' and column_name = 'section_id') then
    raise exception '要先跑 2027-01-13-resource-sections.sql';
  end if;
end $$;

-- ---------- 1. 連結可以是空的 ----------
alter table public.resources alter column url drop not null;
comment on column public.resources.url is
  '這一筆主要的那一條連結，可以是空的（文章、故事不一定有）。**只有登入的人讀得到**（欄位層級授權，見 2026-09-11-resources.sql）。';

-- ---------- 2. 兩張表 ----------
create table if not exists public.resource_articles (
  resource_id uuid primary key references public.resources(id) on delete cascade,
  body        text check (body is null or char_length(body) <= 20000),
  cover_url   text check (cover_url is null or cover_url ~ '^https://'),
  cover_ok    boolean not null default false,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles(id) on delete set null
);
comment on table public.resource_articles is
  '一筆資源的內文與封面（一對一，資源刪掉跟著刪）。沒有政策、不發權限，讀寫都走函式。2027-02-16。';
comment on column public.resource_articles.body is
  '內文。純文字加幾種記號（## 標題、**粗體**、==螢光==、- 清單、> 引言），跟活動的說明同一套。';
comment on column public.resource_articles.cover_ok is
  '封面裡沒有人，或裡面每一個人都同意。沒勾的封面不會出現在對外頁。換了一張封面會自己變回沒勾。';

create table if not exists public.resource_parts (
  id          uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources(id) on delete cascade,
  sort        int not null default 0,
  heading     text check (heading is null or char_length(heading) <= 120),
  body        text check (body is null or char_length(body) <= 6000),
  image_url   text check (image_url is null or image_url ~ '^https://'),
  image_ok    boolean not null default false,
  url         text check (url is null or url ~ '^https://'),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists resource_parts_resource_idx on public.resource_parts (resource_id, sort);
comment on table public.resource_parts is
  '一篇文章底下的一段一段（資源刪掉跟著刪）。沒有政策、不發權限，讀寫都走函式。2027-02-16。';
comment on column public.resource_parts.image_ok is
  '這張圖裡沒有人，或裡面每一個人都同意。沒勾的圖不會出現在對外頁。換了一張圖會自己變回沒勾。';
comment on column public.resource_parts.url is
  '這一段的連結。**只有登入的人拿得到**：public_resource() 對沒登入的人回空的。';

alter table public.resource_articles enable row level security;
alter table public.resource_parts    enable row level security;
revoke all on public.resource_articles from public, anon, authenticated;
revoke all on public.resource_parts    from public, anon, authenticated;

-- ---------- 3. 這個人對這一筆資源是什麼權限 ----------
-- 回 'edit'、'view' 或空的。跟 resources 那四條政策看的是同一件事：那一筆的 team 的資源工作區。
-- 前端叫不到，只給下面的函式用。
create or replace function public.res_level(p_resource uuid)
returns text language sql stable security definer
set search_path = public, pg_temp
as $$
  select case when public.can_edit('res:' || r.team) then 'edit'
              when public.can_view('res:' || r.team) then 'view' end
    from resources r where r.id = p_resource
$$;
revoke all on function public.res_level(uuid) from public, anon, authenticated;

create or replace function public.resource_part_json(p resource_parts)
returns jsonb language sql immutable
as $$
  select jsonb_build_object('id', p.id, 'sort', p.sort, 'heading', p.heading, 'body', p.body,
                            'image_url', p.image_url, 'image_ok', p.image_ok, 'url', p.url)
$$;
revoke all on function public.resource_part_json(resource_parts) from public, anon, authenticated;

-- ---------- 4. 後台讀一篇 ----------
create or replace function public.resource_article(p_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare v_lv text := public.res_level(p_id);
begin
  if v_lv is null then raise exception 'not_resource_editor' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'can_edit', v_lv = 'edit',
    'body', (select a.body from resource_articles a where a.resource_id = p_id),
    'cover_url', (select a.cover_url from resource_articles a where a.resource_id = p_id),
    'cover_ok', coalesce((select a.cover_ok from resource_articles a where a.resource_id = p_id), false),
    'parts', coalesce((select jsonb_agg(public.resource_part_json(p) order by p.sort, p.created_at, p.id)
                         from resource_parts p where p.resource_id = p_id), '[]'::jsonb));
end $$;
revoke all on function public.resource_article(uuid) from public, anon;
grant execute on function public.resource_article(uuid) to authenticated;

-- ---------- 5. 存內文與封面 ----------
-- p_patch 裡有哪一格就改哪一格：body、cover_url、cover_ok。
create or replace function public.save_resource_article(p_id uuid, p_patch jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  a resource_articles;
  v_cover text;
  v_ok boolean;
begin
  if coalesce(public.res_level(p_id), '') <> 'edit' then raise exception 'not_resource_editor' using errcode = 'P0001'; end if;
  if p_patch ? 'body' and char_length(coalesce(p_patch->>'body', '')) > 20000 then raise exception 'body_too_long' using errcode = 'P0001'; end if;
  insert into resource_articles (resource_id) values (p_id) on conflict (resource_id) do nothing;
  select * into a from resource_articles where resource_id = p_id for update;
  v_cover := case when p_patch ? 'cover_url' then nullif(btrim(coalesce(p_patch->>'cover_url', '')), '') else a.cover_url end;
  if v_cover is not null and v_cover !~ '^https://' then raise exception 'image_not_https' using errcode = 'P0001'; end if;
  -- 換了一張封面，同意變回沒勾；沒有封面就沒有同意可言。
  v_ok := case when v_cover is distinct from a.cover_url then false
               when p_patch ? 'cover_ok' then coalesce((p_patch->>'cover_ok')::boolean, false)
               else a.cover_ok end;
  update resource_articles
     set body = case when p_patch ? 'body' then nullif(p_patch->>'body', '') else body end,
         cover_url = v_cover, cover_ok = v_ok and v_cover is not null,
         updated_at = now(), updated_by = auth.uid()
   where resource_id = p_id;
  return public.resource_article(p_id);
end $$;
revoke all on function public.save_resource_article(uuid, jsonb) from public, anon;
grant execute on function public.save_resource_article(uuid, jsonb) to authenticated;

-- ---------- 6. 加一段、改一段 ----------
-- p_id 是空的就是在 p_resource 底下加一段（排最後）；有值就是改那一段（p_resource 不看）。
-- p_patch 裡有哪一格就改哪一格：heading、body、image_url、image_ok、url。回那一段。
create or replace function public.save_resource_part(p_resource uuid, p_id uuid, p_patch jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  p resource_parts;
  v_patch jsonb := coalesce(p_patch, '{}'::jsonb);
  v_img text;
  v_url text;
  v_ok boolean;
begin
  if p_id is null then
    if coalesce(public.res_level(p_resource), '') <> 'edit' then raise exception 'not_resource_editor' using errcode = 'P0001'; end if;
    if (select count(*) from resource_parts where resource_id = p_resource) >= 40 then raise exception 'too_many_parts' using errcode = 'P0001'; end if;
    insert into resource_parts (resource_id, sort, created_by)
    values (p_resource, coalesce((select max(sort) from resource_parts where resource_id = p_resource), 0) + 1, auth.uid())
    returning * into p;
  else
    select * into p from resource_parts where id = p_id for update;
    if not found then raise exception 'no_such_part' using errcode = 'P0001'; end if;
    if coalesce(public.res_level(p.resource_id), '') <> 'edit' then raise exception 'not_resource_editor' using errcode = 'P0001'; end if;
  end if;
  if char_length(coalesce(v_patch->>'heading', '')) > 120 then raise exception 'heading_too_long' using errcode = 'P0001'; end if;
  if char_length(coalesce(v_patch->>'body', '')) > 6000 then raise exception 'part_too_long' using errcode = 'P0001'; end if;
  v_img := case when v_patch ? 'image_url' then nullif(btrim(coalesce(v_patch->>'image_url', '')), '') else p.image_url end;
  v_url := case when v_patch ? 'url' then nullif(btrim(coalesce(v_patch->>'url', '')), '') else p.url end;
  if v_img is not null and v_img !~ '^https://' then raise exception 'image_not_https' using errcode = 'P0001'; end if;
  if v_url is not null and v_url !~ '^https://' then raise exception 'link_not_https' using errcode = 'P0001'; end if;
  -- 換了一張圖，同意變回沒勾；沒有圖就沒有同意可言。
  v_ok := case when v_img is distinct from p.image_url then false
               when v_patch ? 'image_ok' then coalesce((v_patch->>'image_ok')::boolean, false)
               else p.image_ok end;
  update resource_parts
     set heading = case when v_patch ? 'heading' then nullif(btrim(coalesce(v_patch->>'heading', '')), '') else heading end,
         body = case when v_patch ? 'body' then nullif(v_patch->>'body', '') else body end,
         image_url = v_img, image_ok = v_ok and v_img is not null, url = v_url, updated_at = now()
   where id = p.id
  returning * into p;
  return public.resource_part_json(p);
end $$;
revoke all on function public.save_resource_part(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_resource_part(uuid, uuid, jsonb) to authenticated;

create or replace function public.delete_resource_part(p_id uuid)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_res uuid;
begin
  select resource_id into v_res from resource_parts where id = p_id;
  if v_res is null then return false; end if;
  if coalesce(public.res_level(v_res), '') <> 'edit' then raise exception 'not_resource_editor' using errcode = 'P0001'; end if;
  delete from resource_parts where id = p_id;
  return true;
end $$;
revoke all on function public.delete_resource_part(uuid) from public, anon;
grant execute on function public.delete_resource_part(uuid) to authenticated;

-- 照傳進來的順序排。不是這一篇的 id 不理它。回排了幾段。
create or replace function public.reorder_resource_parts(p_resource uuid, p_ids uuid[])
returns int language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_n int;
begin
  if coalesce(public.res_level(p_resource), '') <> 'edit' then raise exception 'not_resource_editor' using errcode = 'P0001'; end if;
  update resource_parts p set sort = x.i, updated_at = now()
    from unnest(coalesce(p_ids, '{}'::uuid[])) with ordinality as x(id, i)
   where p.id = x.id and p.resource_id = p_resource;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.reorder_resource_parts(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_resource_parts(uuid, uuid[]) to authenticated;

-- ---------- 7. 對外讀一篇 ----------
-- 沒登入也叫得到。三道門都在這裡：草稿不回（看得到那個 team 的資源的人例外）、沒勾同意的圖不回、沒登入的人拿不到連結。
create or replace function public.public_resource(p_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  r resources;
  v_in boolean := auth.uid() is not null;
begin
  select * into r from resources where id = p_id;
  if not found then return null; end if;
  if r.status <> 'published' and public.res_level(p_id) is null then return null; end if;
  return jsonb_build_object(
    'id', r.id, 'title', r.title, 'blurb', r.blurb, 'kind', r.kind, 'status', r.status, 'section_id', r.section_id,
    'has_link', coalesce(btrim(r.url), '') <> '',
    'url', case when v_in then nullif(btrim(r.url), '') end,
    'body', (select a.body from resource_articles a where a.resource_id = r.id),
    'cover_url', (select case when a.cover_ok then a.cover_url end from resource_articles a where a.resource_id = r.id),
    'parts', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', p.id, 'heading', p.heading, 'body', p.body,
                         'image_url', case when p.image_ok then p.image_url end,
                         'has_link', p.url is not null,
                         'url', case when v_in then p.url end) order by p.sort, p.created_at, p.id)
                         from resource_parts p where p.resource_id = r.id), '[]'::jsonb));
end $$;
revoke all on function public.public_resource(uuid) from public;
grant execute on function public.public_resource(uuid) to anon, authenticated;

-- 清單頁每一張卡要的：封面（勾了同意才回）、底下有幾段。只回已發布的。
create or replace function public.public_resource_cards()
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id,
           'cover_url', (select case when a.cover_ok then a.cover_url end from resource_articles a where a.resource_id = r.id),
           'parts', (select count(*) from resource_parts p where p.resource_id = r.id))), '[]'::jsonb)
    from resources r where r.status = 'published'
$$;
revoke all on function public.public_resource_cards() from public;
grant execute on function public.public_resource_cards() to anon, authenticated;

-- ---------- 8. Storage ----------
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema 不在（本機 smoke），略過 bucket 與政策';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('resources', 'resources', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
  on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;
  execute 'drop policy if exists resources_img_read on storage.objects';
  execute 'create policy resources_img_read on storage.objects for select to public using (bucket_id = ''resources'')';
  execute 'drop policy if exists resources_img_insert on storage.objects';
  execute 'create policy resources_img_insert on storage.objects for insert to authenticated with check (bucket_id = ''resources'' and public.is_cadre())';
  execute 'drop policy if exists resources_img_update on storage.objects';
  execute 'create policy resources_img_update on storage.objects for update to authenticated using (bucket_id = ''resources'' and public.is_cadre())';
  execute 'drop policy if exists resources_img_delete on storage.objects';
  execute 'create policy resources_img_delete on storage.objects for delete to authenticated using (bucket_id = ''resources'' and public.is_cadre())';
end $$;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body, p.provolatile,
           has_function_privilege('anon', p.oid, 'execute') as anon_x, has_function_privilege('authenticated', p.oid, 'execute') as auth_x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('res_level', 'resource_part_json', 'resource_article', 'save_resource_article', 'save_resource_part',
                                                  'delete_resource_part', 'reorder_resource_parts', 'public_resource', 'public_resource_cards')
  ), t as (
    select
      (select count(*) from fn) as fns,
      (select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'resources' and column_name = 'url') as url_null,
      (select count(*) from information_schema.table_privileges where table_schema = 'public' and table_name in ('resource_articles', 'resource_parts')
          and grantee in ('anon', 'authenticated', 'PUBLIC')) as tbl_grants,
      (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname in ('resource_articles', 'resource_parts') and c.relrowsecurity) as rls_on,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('resource_articles', 'resource_parts')) as tbl_pol,
      (select not has_column_privilege('anon', 'public.resources', 'url', 'select')) as url_private,
      (select anon_x and provolatile = 's' and body like '%r.status <> ''published'' and public.res_level(p_id) is null%' from fn where proname = 'public_resource') as draft_gate,
      (select body like '%case when a.cover_ok then a.cover_url end%' and body like '%case when p.image_ok then p.image_url end%' from fn where proname = 'public_resource') as img_gate,
      (select body like '%v_in boolean := auth.uid() is not null%' and body like '%case when v_in then nullif(btrim(r.url), '''') end%' and body like '%case when v_in then p.url end%'
         from fn where proname = 'public_resource') as link_gate,
      (select anon_x and provolatile = 's' and body like '%r.status = ''published''%' and body like '%case when a.cover_ok then a.cover_url end%' and body not like '%r.url%' and body not like '%p.url%'
         from fn where proname = 'public_resource_cards') as cards_gate,
      (select bool_and(not anon_x and auth_x and body like '%not_resource_editor%') from fn
        where proname in ('resource_article', 'save_resource_article', 'save_resource_part', 'delete_resource_part', 'reorder_resource_parts')) as write_gate,
      (select bool_and(not anon_x and not auth_x) from fn where proname in ('res_level', 'resource_part_json')) as inner_private,
      (select body like '%v_cover is distinct from a.cover_url then false%' from fn where proname = 'save_resource_article') as cover_reset,
      (select body like '%v_img is distinct from p.image_url then false%' and body like '%too_many_parts%' and body like '%link_not_https%' from fn where proname = 'save_resource_part') as part_rules,
      (select count(*) from public.resources r, lateral (select public.public_resource(r.id) as j) x
        where r.status = 'published' and (
              (x.j->>'cover_url') is not null and not coalesce((select a.cover_ok from public.resource_articles a where a.resource_id = r.id), false)
           or exists (select 1 from jsonb_array_elements(x.j->'parts') e join public.resource_parts p on p.id = (e->>'id')::uuid
                       where (e->>'image_url') is not null and not p.image_ok))) as leaked,
      to_regclass('storage.buckets') is not null as has_storage,
      (select count(*) from pg_policies where schemaname = 'public') as pol
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when fns = 9 and url_null = 'YES' and tbl_grants = 0 and rls_on = 2 and tbl_pol = 0 and url_private and draft_gate and img_gate and link_gate
              and cards_gate and write_gate and inner_private and cover_reset and part_rules and leaked = 0 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '九支函式都在', '9', fns::text, case when fns = 9 then 'PASS' else 'FAIL' end from t
  union all select 2, '資源的連結可以是空的', 'YES', coalesce(url_null, '（沒有這一欄）'), case when url_null = 'YES' then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 兩張新的表不發權限、沒有政策、RLS 開著：前端直接讀不到也寫不進', '0 / 0 / 2',
                      tbl_grants || ' / ' || tbl_pol || ' / ' || rls_on, case when tbl_grants = 0 and tbl_pol = 0 and rls_on = 2 then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒登入的人照舊讀不到 resources 的 url 那一欄', 'true', url_private::text, case when url_private then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 對外讀一篇：草稿不回（看得到那個 team 的資源的人例外）', 'true', coalesce(draft_gate::text, '（函式不在）'), case when draft_gate then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 對外讀一篇：封面與圖勾了同意才回', 'true', coalesce(img_gate::text, '（函式不在）'), case when img_gate then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 對外讀一篇：連結只有登入的人拿得到', 'true', coalesce(link_gate::text, '（函式不在）'), case when link_gate then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 清單的卡片：只回已發布的、封面勾了同意才回、不回任何連結', 'true', coalesce(cards_gate::text, '（函式不在）'), case when cards_gate then 'PASS' else 'FAIL' end from t
  union all select 9, '★ 後台那五支：沒登入叫不到，每一支都先看改不改得動那一筆資源', 'true', coalesce(write_gate::text, '（函式不在）'), case when write_gate then 'PASS' else 'FAIL' end from t
  union all select 10, '裡面用的那兩支前端叫不到', 'true', coalesce(inner_private::text, '（函式不在）'), case when inner_private then 'PASS' else 'FAIL' end from t
  union all select 11, '換了封面或圖，同意自己變回沒勾；一篇最多 40 段；連結只收 https', 'true', coalesce((cover_reset and part_rules)::text, '（函式不在）'),
                       case when cover_reset and part_rules then 'PASS' else 'FAIL' end from t
  union all select 12, '★ 現有的資料：沒勾同意的封面與圖，沒有一張漏到對外', '0', leaked::text, case when leaked = 0 then 'PASS' else 'FAIL' end from t
  union all select 13, '（參考）Storage 在不在。正式站應該是 true，bucket「resources」才建得起來', 'true', has_storage::text, 'PASS' from t
  union all select 14, '（參考）RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
) x order by ord;
