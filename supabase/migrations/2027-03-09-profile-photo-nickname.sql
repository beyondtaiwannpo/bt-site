-- ============================================================================
-- 2027-03-09 名單多兩格（暱稱、怎麼認識 BT），個人連結上傳的照片可以變成名單上的照片
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張驗收表，第一列 OVERALL 是 PASS 才算跑成功
-- （本機 smoke 的 Postgres 有 storage 的替身，所以那幾格也驗得到；真的沒有 storage 的地方印 SKIP）。
-- **接在 2027-03-08-uploads-everywhere.sql 後面跑**（真正要先跑過的是 2027-01-03-people-network.sql、2027-02-13、
-- 2027-02-14-profile-everyone.sql、2027-03-02-profile-more-contacts.sql）。
--
-- Paul 2026-12-11：
--   「For the personal link about you form, the file that I choose needed to be saved to records as their avatar, if possible…
--    there are a couple of the questions that don't [have a record field]. For example… 昵称, which is like how we call them.
--    It's kind of different than their names. And how do you know BT? That can be in one of the questions as well… people records… do that.」
--
-- ── A. 名單多兩格 ──
--   rc_profiles.nickname    暱稱，BT 平常怎麼叫他（跟名字不一樣），最多 60 字。
--   rc_profiles.how_known   他怎麼認識 BT 的，最多 500 字。
--   誰改得到：他自己（個人連結上，題目「寫回名單」選了這兩格）、管紀錄的人（後台一個人的頁面）。讀得到的是看得到名單的人。
--   以前的資料：2027-02-14 那一套「更多關於你」有兩題剛好在問這兩件事（代號 nickname、met_bt），答案在 story 裡；
--   更早的 more 也可能還留著 nickname。這兩格是空的才抄過去，story 裡原本的答案不動。
--
-- ── B. 個人連結上傳的照片變成名單上的照片 ──
--   表單編輯器裡，上傳檔案的那一格「寫回名單」可以選「名單上的照片」。那一格傳的檔放進公開的 people bucket
--   （名單上的照片本來就放這裡，網址公開、誰都看得到），路徑是 <名單上這個人的 id>/self-<一次性的號碼>.<jpg|jpeg|png|webp>。
--   為什麼要一次性的號碼：個人連結不用登入，people bucket 又是公開讀的。如果「傳得進去」只看路徑長什麼樣子，
--   看得到照片網址的任何人都能照著那個樣子再傳一張。所以每一張都要先跟資料庫拿一個號碼，用過就不能再用。
--     1. rc_public_photo_slot(連結)：連結有效（沒撤銷、沒過期、人沒被刪）才發一個號碼（64 個十六進位字），一個人一天最多 10 個。
--     2. storage 傳檔的門 rc_photo_slot_ok(路徑)：剛好兩段、檔名是 self-<號碼>.<圖的副檔名>、號碼是發給這個資料夾那個人的、
--        30 分鐘內發的、那個人沒被刪、people 裡還沒有任何一個檔用過這個號碼。bucket 本來的上限照舊（只收圖、5 MB）。
--     3. rc_public_profile_photo(連結, { url, adult })：按儲存的時候，網址要長得像
--        https://<專案>.supabase.co/storage/v1/object/public/people/<這個人>/self-<號碼>.<副檔名>，號碼是發給這個人的、
--        一天之內、檔案真的在 people 裡，才換掉名單上的 photo_url。學員一樣要勾「我已滿 18 歲」。
--   誰看得到那張照片：照片在公開的 bucket，跟管紀錄的人在後台放的照片一樣。名單上的照片會出現在哪裡沒有變：
--   後台看得到名單的人，還有「放在對外頁」的講者卡沒有自己的照片時的活動頁（2027-01-14-speaker-people-photo.sql，不看 share_profile）。
--   刪：後台「忘記這個人」之後刪掉 people 裡 <人的 id>/ 整個資料夾（admin/records/src/data.js 的 removePersonFolder），這些檔也在裡面。
--   換照片時舊的那一張不會自動刪（SQL 刪不了 storage 裡的檔），留在同一個資料夾，忘記這個人的時候一起刪。
--
-- ── 新的東西 ──
--   欄位 rc_profiles.nickname、rc_profiles.how_known（各一條長度限制）
--   表 rc_photo_slots（開 RLS、沒有政策、不發權限：只有下面幾支函式碰得到）
--   函式 rc_public_profile_about、rc_public_profile_about_save（個人連結讀與存這兩格，照 2027-03-02 那一支的樣子）
--        rc_person_about、rc_save_person_about（後台讀與存這兩格，讀要看得到名單、存要管紀錄）
--        rc_public_photo_slot、rc_photo_slot_ok、rc_public_profile_photo（照片）
--   storage.objects 上一條新政策 people_self_insert（只有 insert）。
-- ── 沒有動的 ──
--   沒有重寫任何一支既有的函式（rc_public_profile_save、rc_person 都沒動）。people bucket 原本的四條政策（公開讀、管紀錄的人傳、改、刪）、
--   bucket 的上限、任何一張表的 RLS 政策都沒動。
-- ============================================================================
begin;

-- ---------- A1. 兩格 ----------
alter table public.rc_profiles add column if not exists nickname text not null default '';
alter table public.rc_profiles add column if not exists how_known text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.rc_profiles'::regclass and conname = 'rc_profiles_nickname_len') then
    alter table public.rc_profiles add constraint rc_profiles_nickname_len check (char_length(nickname) <= 60);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.rc_profiles'::regclass and conname = 'rc_profiles_how_known_len') then
    alter table public.rc_profiles add constraint rc_profiles_how_known_len check (char_length(how_known) <= 500);
  end if;
end $$;
comment on column public.rc_profiles.nickname is
  '暱稱：BT 平常怎麼叫他（跟名字不一樣），最多 60 字。他自己在個人連結上填（題目「寫回名單」選這一格），管紀錄的人也改得了。2027-03-09。';
comment on column public.rc_profiles.how_known is
  '他怎麼認識 BT 的，最多 500 字。他自己在個人連結上填，管紀錄的人也改得了。2027-03-09。';

-- ---------- A2. 以前的答案抄過來（這兩格是空的才抄） ----------
update public.rc_profiles
   set nickname = left(coalesce(nullif(btrim(more->>'nickname'), ''), btrim(story->>'nickname')), 60)
 where nickname = ''
   and coalesce(nullif(btrim(more->>'nickname'), ''), nullif(btrim(story->>'nickname'), '')) is not null;
update public.rc_profiles
   set how_known = left(coalesce(nullif(btrim(more->>'met_bt'), ''), btrim(story->>'met_bt')), 500)
 where how_known = ''
   and coalesce(nullif(btrim(more->>'met_bt'), ''), nullif(btrim(story->>'met_bt'), '')) is not null;

-- ---------- A3. 個人連結讀與存這兩格（照 2027-03-02-profile-more-contacts.sql 的樣子） ----------
create or replace function public.rc_public_profile_about(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare v_person uuid := public.rc_link_person(p_token); pf public.rc_profiles%rowtype;
begin
  if v_person is null then return null; end if;
  select * into pf from public.rc_profiles where person_id = v_person;
  return jsonb_build_object('v', 1, 'nickname', coalesce(pf.nickname, ''), 'how_known', coalesce(pf.how_known, ''));
end $$;

create or replace function public.rc_public_profile_about_save(p_token text, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_person uuid := public.rc_link_person(p_token); lk public.rc_profile_links%rowtype;
  v_nick text := btrim(coalesce(p->>'nickname', '')); v_how text := btrim(coalesce(p->>'how_known', ''));
begin
  if v_person is null then raise exception 'bad_link' using errcode = 'P0001'; end if;
  select * into lk from public.rc_profile_links where token = p_token for update;
  -- 這一支跟在 rc_public_profile_save 後面叫，計數是那一支加的；超過了就一起擋。
  if lk.saves_from is not null and lk.saves_from >= now() - interval '1 hour' and lk.saves > 40 then raise exception 'too_many' using errcode = 'P0001'; end if;
  if public.rc_needs_adult(v_person) and not coalesce((p->>'adult')::boolean, false) then raise exception 'adult_only' using errcode = 'P0001'; end if;
  if char_length(v_nick) > 60 then raise exception 'too_long:nickname' using errcode = 'P0001'; end if;
  if char_length(v_how) > 500 then raise exception 'too_long:how_known' using errcode = 'P0001'; end if;
  insert into public.rc_profiles (person_id) values (v_person) on conflict (person_id) do nothing;
  -- 有送的那一格才動；送空字串就是他要拿掉。
  update public.rc_profiles set
    nickname = case when p ? 'nickname' then v_nick else nickname end,
    how_known = case when p ? 'how_known' then v_how else how_known end,
    updated_at = now()
   where person_id = v_person;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- A4. 後台讀與存這兩格 ----------
create or replace function public.rc_person_about(p_person uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return jsonb_build_object('v', 1,
    'nickname', coalesce((select nickname from public.rc_profiles where person_id = p_person), ''),
    'how_known', coalesce((select how_known from public.rc_profiles where person_id = p_person), ''));
end $$;

create or replace function public.rc_save_person_about(p_person uuid, p jsonb)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_nick text := btrim(coalesce(p->>'nickname', '')); v_how text := btrim(coalesce(p->>'how_known', ''));
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.people where id = p_person and forgotten_at is null) then raise exception 'no_such_person' using errcode = 'P0001'; end if;
  if char_length(v_nick) > 60 then raise exception 'too_long:nickname' using errcode = 'P0001'; end if;
  if char_length(v_how) > 500 then raise exception 'too_long:how_known' using errcode = 'P0001'; end if;
  insert into public.rc_profiles (person_id) values (p_person) on conflict (person_id) do nothing;
  update public.rc_profiles set
    nickname = case when p ? 'nickname' then v_nick else nickname end,
    how_known = case when p ? 'how_known' then v_how else how_known end,
    updated_at = now()
   where person_id = p_person;
  perform public.rc_log_it('profile_about', p_person, null, jsonb_build_object('keys', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(p) k where k in ('nickname', 'how_known'))));
  return true;
end $$;

-- ---------- B1. 一次性的號碼 ----------
create table if not exists public.rc_photo_slots (
  nonce      text primary key check (nonce ~ '^[0-9a-f]{32,64}$'),
  person_id  uuid not null references public.people(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists rc_photo_slots_person on public.rc_photo_slots (person_id, created_at);
alter table public.rc_photo_slots enable row level security;
revoke all on public.rc_photo_slots from public, anon, authenticated;
comment on table public.rc_photo_slots is
  '個人連結上傳照片用的一次性號碼（2027-03-09）。rc_public_photo_slot 發，rc_photo_slot_ok（傳檔）與 rc_public_profile_photo（存）驗。
   開 RLS、沒有政策、不發權限：只有那三支函式碰得到。一天以前的號碼在發新號碼的時候清掉。';

create or replace function public.rc_public_photo_slot(p_token text)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_person uuid := public.rc_link_person(p_token); v_nonce text;
begin
  -- 連結有效才發（rc_link_person：長度至少 32、沒撤銷、沒過期、人沒被刪，跟 rc_upload_ok 同一個規矩）。
  if v_person is null then raise exception 'bad_link' using errcode = 'P0001'; end if;
  delete from public.rc_photo_slots where created_at < now() - interval '1 day';
  if (select count(*) from public.rc_photo_slots where person_id = v_person) >= 10 then raise exception 'too_many' using errcode = 'P0001'; end if;
  -- 兩個 uuid 去掉減號接起來：64 個十六進位字，資料庫產的，瀏覽器猜不到。
  v_nonce := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.rc_photo_slots (nonce, person_id) values (v_nonce, v_person);
  return jsonb_build_object('person', v_person, 'nonce', v_nonce);
end $$;

-- 傳檔的門。政策用傳檔的人（多半沒登入）的身分叫它，所以要 security definer 才讀得到號碼與 storage.objects。
create or replace function public.rc_photo_slot_ok(p_name text)
returns boolean language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_dir text := split_part(coalesce(p_name, ''), '/', 1);
  v_nonce text := substring(coalesce(p_name, '') from '/self-([0-9a-f]+)\.[a-z]+$');
begin
  -- 形狀：<uuid>/self-<號碼>.<圖的副檔名>，剛好兩段（正規式從頭對到尾，多一段、有 .. 都對不上）。
  if coalesce(p_name, '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/self-[0-9a-f]{32,64}\.(jpg|jpeg|png|webp)$' then
    return false;
  end if;
  -- 號碼是發給這個資料夾那個人的、30 分鐘內、那個人沒被刪。
  if not exists (select 1 from public.rc_photo_slots s join public.people pe on pe.id = s.person_id
                  where s.nonce = v_nonce and s.person_id::text = v_dir and s.created_at > now() - interval '30 minutes' and pe.forgotten_at is null) then
    return false;
  end if;
  -- 用過就不能再用：people 裡已經有一個檔用這個號碼（不管副檔名）就擋。
  if to_regclass('storage.objects') is not null then
    if exists (select 1 from storage.objects o where o.bucket_id = 'people' and o.name like v_dir || '/self-' || v_nonce || '.%') then
      return false;
    end if;
  end if;
  return true;
end $$;

-- 按儲存的時候：剛傳的那一張換掉名單上的照片。
create or replace function public.rc_public_profile_photo(p_token text, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_person uuid := public.rc_link_person(p_token); lk public.rc_profile_links%rowtype;
  v_url text := btrim(coalesce(p->>'url', '')); v_file text; v_nonce text;
begin
  if v_person is null then raise exception 'bad_link' using errcode = 'P0001'; end if;
  select * into lk from public.rc_profile_links where token = p_token for update;
  if lk.saves_from is not null and lk.saves_from >= now() - interval '1 hour' and lk.saves > 40 then raise exception 'too_many' using errcode = 'P0001'; end if;
  if public.rc_needs_adult(v_person) and not coalesce((p->>'adult')::boolean, false) then raise exception 'adult_only' using errcode = 'P0001'; end if;
  -- 網址：Supabase 專案的公開網址、people bucket、這個人自己的資料夾、self-<號碼>。主機只收 <專案>.supabase.co（換成自己的網域要回來改這一句）。
  if v_url !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/people/' || v_person::text || '/self-[0-9a-f]{32,64}\.(jpg|jpeg|png|webp)$') then
    raise exception 'bad_photo' using errcode = 'P0001';
  end if;
  -- 跟名單上現在那一張一樣（同一張再存一次）就什麼都不做。
  if v_url is not distinct from (select photo_url from public.rc_profiles where person_id = v_person) then return jsonb_build_object('ok', true); end if;
  v_file := substring(v_url from '/(self-[0-9a-f]+\.[a-z]+)$');
  v_nonce := substring(v_file from '^self-([0-9a-f]+)\.');
  -- 號碼是發給這個人的（一天之內），檔案真的在 people 裡。
  if not exists (select 1 from public.rc_photo_slots where nonce = v_nonce and person_id = v_person and created_at > now() - interval '1 day') then
    raise exception 'bad_photo' using errcode = 'P0001';
  end if;
  if to_regclass('storage.objects') is not null then
    if not exists (select 1 from storage.objects o where o.bucket_id = 'people' and o.name = v_person::text || '/' || v_file) then
      raise exception 'bad_photo' using errcode = 'P0001';
    end if;
  end if;
  insert into public.rc_profiles (person_id) values (v_person) on conflict (person_id) do nothing;
  update public.rc_profiles set photo_url = v_url, updated_at = now() where person_id = v_person;
  perform public.rc_log_it('profile_photo_self', v_person, null, null);
  return jsonb_build_object('ok', true);
end $$;

-- 權限：個人連結那幾支與傳檔的門開給沒登入的人（認人靠連結）；後台那兩支只給登入的人（門在函式第一句）。
revoke all on function public.rc_public_profile_about(text), public.rc_public_profile_about_save(text, jsonb),
  public.rc_public_photo_slot(text), public.rc_photo_slot_ok(text), public.rc_public_profile_photo(text, jsonb) from public;
grant execute on function public.rc_public_profile_about(text), public.rc_public_profile_about_save(text, jsonb),
  public.rc_public_photo_slot(text), public.rc_photo_slot_ok(text), public.rc_public_profile_photo(text, jsonb) to anon, authenticated;
revoke all on function public.rc_person_about(uuid), public.rc_save_person_about(uuid, jsonb) from public, anon;
grant execute on function public.rc_person_about(uuid), public.rc_save_person_about(uuid, jsonb) to authenticated;

-- ---------- B2. storage：只多一條傳的政策 ----------
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage schema 不在，略過政策';
    return;
  end if;
  execute 'drop policy if exists people_self_insert on storage.objects';
  execute 'create policy people_self_insert on storage.objects for insert to anon, authenticated with check (bucket_id = ''people'' and public.rc_photo_slot_ok(name))';
end $$;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, prosecdef, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  t as (
    select
      (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rc_profiles' and column_name in ('nickname', 'how_known') and is_nullable = 'NO') as cols,
      (select count(*) from pg_constraint where conrelid = 'public.rc_profiles'::regclass and conname in ('rc_profiles_nickname_len', 'rc_profiles_how_known_len')) as lens,
      (select count(*) from fn where proname in ('rc_public_profile_about', 'rc_public_profile_about_save', 'rc_person_about', 'rc_save_person_about',
                                                  'rc_public_photo_slot', 'rc_photo_slot_ok', 'rc_public_profile_photo') and prosecdef) as fns,
      (select bool_and(body like '%rc_link_person(p_token)%') from fn where proname in ('rc_public_profile_about', 'rc_public_profile_about_save', 'rc_public_photo_slot', 'rc_public_profile_photo')) as by_link,
      (select body like '%adult_only%' and body like '%too_long:nickname%' and body like '%too_long:how_known%' from fn where proname = 'rc_public_profile_about_save')
        and (select body like '%rc_can_manage()%not_records_manager%' and body like '%too_long:nickname%' from fn where proname = 'rc_save_person_about')
        and (select body like '%rc_can_view()%not_records_viewer%' from fn where proname = 'rc_person_about') as about_gates,
      (select body like '%>= 10%' and body like '%gen_random_uuid()%' from fn where proname = 'rc_public_photo_slot') as slot_gate,
      (select body like '%/self-[0-9a-f]{32,64}%' and body like '%s.person_id::text = v_dir%' and body like '%30 minutes%' and body like '%forgotten_at is null%'
              and body like '%o.bucket_id = ''people''%' from fn where proname = 'rc_photo_slot_ok') as up_gate,
      (select body like '%.supabase%/storage/v1/object/public/people/'' || v_person::text%' and body like '%person_id = v_person and created_at > now() - interval ''1 day''%'
              and body like '%adult_only%' and body like '%bad_photo%' from fn where proname = 'rc_public_profile_photo') as save_gate,
      has_function_privilege('anon', 'public.rc_public_profile_about(text)', 'execute') and has_function_privilege('anon', 'public.rc_public_profile_about_save(text, jsonb)', 'execute')
        and has_function_privilege('anon', 'public.rc_public_photo_slot(text)', 'execute') and has_function_privilege('anon', 'public.rc_photo_slot_ok(text)', 'execute')
        and has_function_privilege('anon', 'public.rc_public_profile_photo(text, jsonb)', 'execute')
        and not has_function_privilege('anon', 'public.rc_person_about(uuid)', 'execute') and not has_function_privilege('anon', 'public.rc_save_person_about(uuid, jsonb)', 'execute')
        and has_function_privilege('authenticated', 'public.rc_person_about(uuid)', 'execute') as privs,
      coalesce((select relrowsecurity from pg_class where oid = 'public.rc_photo_slots'::regclass), false) as slots_rls,
      (has_table_privilege('anon', 'public.rc_photo_slots', 'select') or has_table_privilege('authenticated', 'public.rc_photo_slots', 'select')
        or has_table_privilege('anon', 'public.rc_photo_slots', 'insert') or has_table_privilege('authenticated', 'public.rc_photo_slots', 'insert')
        or has_table_privilege('anon', 'public.rc_photo_slots', 'delete') or has_table_privilege('authenticated', 'public.rc_photo_slots', 'delete')) as slots_open,
      (select count(*) from pg_policies where schemaname = 'public' and tablename = 'rc_photo_slots') as slots_pols,
      -- 行為：亂打的路徑、多一段、有 ..、沒發過的號碼，門都說不行（只讀，不會寫進任何東西）。
      not public.rc_photo_slot_ok('') and not public.rc_photo_slot_ok('../x/self-' || repeat('a', 64) || '.jpg')
        and not public.rc_photo_slot_ok('00000000-0000-4000-8000-000000000000/x/self-' || repeat('a', 64) || '.jpg')
        and not public.rc_photo_slot_ok('00000000-0000-4000-8000-000000000000/self-' || repeat('a', 64) || '.jpg')
        and not public.rc_photo_slot_ok('00000000-0000-4000-8000-000000000000/self-' || repeat('a', 64) || '.gif') as gate_says_no,
      (select count(*) from public.rc_profiles where nickname <> '') as n_nick,
      (select count(*) from public.rc_profiles where how_known <> '') as n_how,
      to_regclass('storage.objects') is not null as has_storage
  ),
  s as (
    select t.*,
      case when not has_storage then null
           else exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'people_self_insert' and cmd = 'INSERT'
                         and roles @> array['anon', 'authenticated']::name[] and with_check like '%rc_photo_slot_ok%' and with_check like '%''people''%')
                and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
                      and policyname in ('people_read', 'people_insert', 'people_update', 'people_delete')) = 4
                and not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'people_insert' and roles && array['anon']::name[]) end as pol_ok,
      case when not has_storage then null
           else coalesce((select public and file_size_limit = 5242880 and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] from storage.buckets where id = 'people'), false) end as bucket_ok
      from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when cols = 2 and lens = 2 and fns = 7 and by_link and about_gates and slot_gate and up_gate and save_gate and privs and slots_rls and not slots_open and slots_pols = 0
              and gate_says_no and coalesce(pol_ok, true) and coalesce(bucket_ok, true) then 'PASS' else 'FAIL' end as 結果 from s
  union all select 1, '名單多兩格：暱稱、怎麼認識 BT（不會是 null）', '2', cols::text, case when cols = 2 then 'PASS' else 'FAIL' end from s
  union all select 2, '兩格各有一條長度限制（60、500 字）', '2', lens::text, case when lens = 2 then 'PASS' else 'FAIL' end from s
  union all select 3, '七支新函式都在', '7', fns::text, case when fns = 7 then 'PASS' else 'FAIL' end from s
  union all select 4, '★ 個人連結那四支都先用連結認人（rc_link_person）', 'true', by_link::text, case when by_link then 'PASS' else 'FAIL' end from s
  union all select 5, '★ 存兩格：學員要勾滿 18 歲、擋太長；後台的存要管紀錄、讀要看得到名單', 'true', about_gates::text, case when about_gates then 'PASS' else 'FAIL' end from s
  union all select 6, '★ 發號碼：一個人一天最多 10 個，號碼是資料庫產的', 'true', slot_gate::text, case when slot_gate then 'PASS' else 'FAIL' end from s
  union all select 7, '★ 傳檔的門：形狀、號碼發給這個人、30 分鐘內、人沒被刪、沒用過', 'true', up_gate::text, case when up_gate then 'PASS' else 'FAIL' end from s
  union all select 8, '★ 存照片：網址在這個人的資料夾、號碼是發給他的、學員要勾滿 18 歲', 'true', save_gate::text, case when save_gate then 'PASS' else 'FAIL' end from s
  union all select 9, '★ 沒登入叫得到個人連結那五支，叫不到後台那兩支', 'true', privs::text, case when privs then 'PASS' else 'FAIL' end from s
  union all select 10, '★ 號碼那張表開著 RLS、沒有政策、沒發任何權限', 'true|false|0', slots_rls::text || '|' || slots_open::text || '|' || slots_pols::text,
                   case when slots_rls and not slots_open and slots_pols = 0 then 'PASS' else 'FAIL' end from s
  union all select 11, '★ 門對亂打的路徑、多一段、有 ..、沒發過的號碼、不是圖的副檔名都說不行', 'true', gate_says_no::text, case when gate_says_no then 'PASS' else 'FAIL' end from s
  union all select 12, '★ storage 多一條傳的政策（沒登入也可以，只靠號碼）；people 原本那四條都還在，管紀錄的人那一條照舊不給沒登入的人', 'true', coalesce(pol_ok::text, '沒有 storage schema'),
                   case when pol_ok is null then 'SKIP' when pol_ok then 'PASS' else 'FAIL' end from s
  union all select 13, '★ people bucket 照舊：公開、5 MB、只收 JPG、PNG、WebP', 'true', coalesce(bucket_ok::text, '沒有 storage schema'),
                   case when bucket_ok is null then 'SKIP' when bucket_ok then 'PASS' else 'FAIL' end from s
  union all select 14, '有暱稱、有「怎麼認識 BT」的人數（含以前的答案抄過來的）', null, n_nick::text || '|' || n_how::text, 'INFO' from s
) x order by ord;
