-- ============================================================================
-- 2027-03-08 刪帳號的時候，自己傳過的檔一起刪掉
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 接在 2027-03-07-open-links.sql 後面跑。真正依賴的是 2026-12-22-form-uploads.sql（申請上傳的私人 bucket）、
-- 2027-01-03-people-network.sql（people bucket）與 2026-12-02-records-privacy.sql（刪帳號那一支），三支都已經在正式資料庫跑過了。
--
-- Paul 2026-12-11：隱私權保護政策重寫時照實寫了「您上傳的申請檔案與照片不會自動刪除，如需一併刪除，請來信」。
--   問他要不要修，他回「Yes, fix it」。
--
-- ============================================================================
-- 為什麼檔要從瀏覽器刪，不在這裡 delete
-- ============================================================================
-- Supabase 的檔案本體不在 storage.objects 這張表裡，那張表只是目錄。在 SQL 裡 delete 那一列，
-- 檔案本體還留在儲存空間（新版 Supabase 乾脆直接擋這種刪法）。真的把檔刪掉只能走 Storage API，
-- 也就是前端的 supabase.storage.from(...).remove(...)。所以這一支只做「讓本人在刪帳號的那幾分鐘刪得掉自己的檔」。
--
-- ============================================================================
-- 這一支做的事
-- ============================================================================
--   1. 新表 account_leaving（uid、started_at）：誰正在刪帳號。RLS 開、沒有政策、不發權限，只有下面兩支函式碰得到。
--      uid 接 auth.users，帳號刪掉那一列跟著消失，所以**刪帳號那一支（delete_my_account）一個字都沒改**。
--   2. start_leaving()：登入的人叫。幹部擋（cadre_must_ask，跟刪帳號同一道門，幹部的資料要先交接）。
--      記下「這個人正在刪帳號」，回兩串檔名：
--        uploads：form-uploads 裡第二層資料夾是自己的（路徑 <表單>/<本人>/<檔>，apply/src/main.js 傳的）；
--        photos： people 裡第一層資料夾是自己名單上那一列的 id（路徑 <人>/<檔>，後台傳的照片）。
--   3. leaving_now()：這個人 30 分鐘內叫過 start_leaving。
--   4. storage.objects 多三條政策，**只加，既有的一條都沒改**：
--        form_uploads_leaving_read、form_uploads_leaving_delete：form-uploads 裡自己的資料夾，而且 leaving_now()；
--        people_leaving_delete：people 裡自己那一列的資料夾，而且 leaving_now()。
--      讀那一條是因為 Storage API 刪檔的時候要讀得到那一列。**平常（沒有在刪帳號）跟以前一模一樣**：
--      自己傳的申請檔讀不回來、刪不掉，送出去的檔審核的人一定看得到。
--
-- 前端（/app/ 與 /settings/ 的刪帳號按鈕）：先叫 start_leaving，用 Storage API 刪那兩串檔，再叫一次確認刪光了，
--   才叫 delete_my_account。刪不光就停下來說，帳號先不刪。
-- 這一支沒跑的時候：start_leaving 不存在，前端照舊直接刪帳號，檔留著，跟以前一樣。
-- ============================================================================

begin;

create table if not exists public.account_leaving (
  uid        uuid primary key references auth.users(id) on delete cascade,
  started_at timestamptz not null default now()
);
alter table public.account_leaving enable row level security;
revoke all on public.account_leaving from public, anon, authenticated;

create or replace function public.leaving_now()
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.account_leaving where uid = auth.uid() and started_at > now() - interval '30 minutes')
$$;
revoke all on function public.leaving_now() from public, anon;
grant execute on function public.leaving_now() to authenticated;

-- people bucket 的資料夾是名單上那一列的 id，不是帳號的 id。people 表沒有開放給一般人讀，所以這一段要 security definer。
create or replace function public.leaving_person_folder(p_name text)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select public.leaving_now()
     and exists (select 1 from public.people where profile_id = auth.uid() and id::text = split_part(p_name, '/', 1))
$$;
revoke all on function public.leaving_person_folder(text) from public, anon;
grant execute on function public.leaving_person_folder(text) to authenticated;

create or replace function public.start_leaving()
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_uid uuid := auth.uid(); v_person uuid; v_up jsonb := '[]'::jsonb; v_ph jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if public.is_cadre() then raise exception 'cadre_must_ask' using errcode = 'P0001'; end if;
  insert into public.account_leaving (uid, started_at) values (v_uid, now())
    on conflict (uid) do update set started_at = now();
  select id into v_person from public.people where profile_id = v_uid;
  if to_regclass('storage.objects') is not null then
    execute 'select coalesce(jsonb_agg(name order by name), ''[]''::jsonb) from storage.objects where bucket_id = ''form-uploads'' and split_part(name, ''/'', 2) = $1'
      into v_up using v_uid::text;
    if v_person is not null then
      execute 'select coalesce(jsonb_agg(name order by name), ''[]''::jsonb) from storage.objects where bucket_id = ''people'' and split_part(name, ''/'', 1) = $1'
        into v_ph using v_person::text;
    end if;
  end if;
  return jsonb_build_object('uploads', v_up, 'photos', v_ph);
end $$;
revoke all on function public.start_leaving() from public, anon;
grant execute on function public.start_leaving() to authenticated;

do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage schema 不在（本機 smoke 以外不會發生），略過政策';
    return;
  end if;
  execute 'drop policy if exists form_uploads_leaving_read on storage.objects';
  execute 'create policy form_uploads_leaving_read on storage.objects for select to authenticated using (bucket_id = ''form-uploads'' and split_part(name, ''/'', 2) = auth.uid()::text and public.leaving_now())';
  execute 'drop policy if exists form_uploads_leaving_delete on storage.objects';
  execute 'create policy form_uploads_leaving_delete on storage.objects for delete to authenticated using (bucket_id = ''form-uploads'' and split_part(name, ''/'', 2) = auth.uid()::text and public.leaving_now())';
  execute 'drop policy if exists people_leaving_delete on storage.objects';
  execute 'create policy people_leaving_delete on storage.objects for delete to authenticated using (bucket_id = ''people'' and public.leaving_person_folder(name))';
end $$;

commit;

-- ---------- 驗收 ----------
select * from (
  with t as (
    select (select relrowsecurity from pg_class where oid = 'public.account_leaving'::regclass) as rls_on,
           (select count(*) = 0 from pg_policies where schemaname = 'public' and tablename = 'account_leaving') as no_pol,
           (not has_table_privilege('anon', 'public.account_leaving', 'select') and not has_table_privilege('authenticated', 'public.account_leaving', 'select')) as no_grant,
           (select confdeltype = 'c' from pg_constraint where conrelid = 'public.account_leaving'::regclass and contype = 'f') as cascade_ok,
           (select not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p where p.proname = 'start_leaving' and p.pronamespace = 'public'::regnamespace) as start_grant,
           (select regexp_replace(prosrc, '--[^\n]*', '', 'g') like '%cadre_must_ask%' from pg_proc where proname = 'start_leaving' and pronamespace = 'public'::regnamespace) as start_cadre,
           (select regexp_replace(prosrc, '--[^\n]*', '', 'g') like '%rc_forget_rows%' and regexp_replace(prosrc, '--[^\n]*', '', 'g') like '%cadre_must_ask%' from pg_proc where proname = 'delete_my_account' and pronamespace = 'public'::regnamespace) as delete_same,
           case when to_regclass('storage.objects') is null then null else
             (select count(*) = 3 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('form_uploads_leaving_read', 'form_uploads_leaving_delete', 'people_leaving_delete') and qual like '%leaving_%')
             and (select count(*) = 2 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'form\_uploads\_%' and policyname not like '%leaving%') end as pols_ok
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when rls_on and no_pol and no_grant and cascade_ok and start_grant and start_cadre and delete_same and coalesce(pols_ok, true) then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ account_leaving 開了 RLS', 'true', rls_on::text, case when rls_on then 'PASS' else 'FAIL' end from t
  union all select 2, '★ account_leaving 沒有政策、沒有發權限（只有函式碰得到）', 'true', (no_pol and no_grant)::text, case when no_pol and no_grant then 'PASS' else 'FAIL' end from t
  union all select 3, '帳號刪掉那一列跟著消失（on delete cascade）', 'true', cascade_ok::text, case when cascade_ok then 'PASS' else 'FAIL' end from t
  union all select 4, '★ start_leaving 登入的人叫得到、沒登入的不行', 'true', start_grant::text, case when start_grant then 'PASS' else 'FAIL' end from t
  union all select 5, '★ start_leaving 擋幹部（跟刪帳號同一道門）', 'true', start_cadre::text, case when start_cadre then 'PASS' else 'FAIL' end from t
  union all select 6, '刪帳號那一支照舊（清紀錄、擋幹部）', 'true', delete_same::text, case when delete_same then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 儲存空間多三條刪帳號用的政策，原本 form-uploads 那兩條還在', 'true', coalesce(pols_ok::text, '沒有 storage schema'), case when pols_ok is null then 'SKIP' when pols_ok then 'PASS' else 'FAIL' end from t
) x order by ord;
