-- 2027-03-12：三個安全上的洞（2026-12-11 全站速度與安全那一輪的稽核找到的）。**這一支會改「誰看得到什麼」，Paul 點頭才跑。**
--
-- 1. people 檔案區（名單上每一個人的照片）沒登入的人可以「列出」整個檔案區。
--    照片網址本來就是公開的（公開的檔案區，知道網址就打得開），這一條不是在擋網址，
--    是在擋「一次拿到所有人的資料夾與所有照片」：沒有同意公開的人、未滿 18 歲的人的照片也在裡面。
--    改法：列出只給管紀錄的人（後台「忘記這個人」要列出那個人的資料夾才刪得掉）與正在刪自己帳號的那個人。
--    打得開照片的人沒有變：公開檔案區的網址不看這一條。
--
-- 2. forms.interview_url（面試預約連結）沒有檢查開頭。填成 javascript:… 的話，學員在 /app/ 點「預約面試」就會在我們的網頁上跑那段程式。
--    改法：只收 https://。前端那一邊（app/src/main.js）2026-12-11 已經先擋了；這裡是資料庫那一道。
--    not valid：已經存在的列不檢查（本機查過沒有不合格的），之後新存、改的列都要合格。
--
-- 3. intern_groups 這張表，登入的人有寫入與 TRUNCATE 的權限（2026-11-14-intern-groups.sql 只收了 anon 的）。
--    RLS 擋得住一般的寫入，前端也只讀；但 TRUNCATE 不看 RLS。收回來，只留讀。改分類走後台的函式（security definer），不受影響。
--
-- 接在 2027-03-11-speed-policies-indexes.sql 後面跑。可以重跑。
begin;

-- ---------- 1. people 檔案區：列出只給管紀錄的人 ----------
drop policy if exists people_read on storage.objects;
drop policy if exists people_list on storage.objects;
create policy people_list on storage.objects for select to authenticated
  using (bucket_id = 'people' and (public.rc_can_manage() or public.leaving_person_folder(name)));

-- ---------- 2. 面試連結只收 https:// ----------
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'forms_interview_url_https' and conrelid = 'public.forms'::regclass) then
    alter table public.forms add constraint forms_interview_url_https check (interview_url is null or interview_url = '' or interview_url ~* '^https://') not valid;
  end if;
end $$;

-- ---------- 3. intern_groups 只留讀 ----------
revoke all on table public.intern_groups from authenticated;
grant select on table public.intern_groups to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with t as (
    select
      not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
                   and 'public' = any(roles) and qual like '%''people''%') as no_public_list,
      exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'people_list' and qual like '%rc_can_manage%') as mgr_list,
      exists (select 1 from storage.buckets where id = 'people' and public) as still_public_urls,
      exists (select 1 from pg_constraint where conname = 'forms_interview_url_https') as iv_check,
      not has_table_privilege('authenticated', 'public.intern_groups', 'truncate')
        and not has_table_privilege('authenticated', 'public.intern_groups', 'delete')
        and has_table_privilege('authenticated', 'public.intern_groups', 'select') as ig_ok
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when no_public_list and mgr_list and iv_check and ig_ok then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 沒登入的人列不出 people 檔案區', 'true', no_public_list::text, case when no_public_list then 'PASS' else 'FAIL' end from t
  union all select 2, '管紀錄的人照舊列得出來（刪人要用）', 'true', mgr_list::text, case when mgr_list then 'PASS' else 'FAIL' end from t
  union all select 3, '照片網址照舊打得開（檔案區還是公開的，資訊）', 'true', still_public_urls::text, 'INFO' from t
  union all select 4, '★ 面試連結只收 https://', 'true', iv_check::text, case when iv_check then 'PASS' else 'FAIL' end from t
  union all select 5, 'intern_groups 登入的人只能讀', 'true', ig_ok::text, case when ig_ok then 'PASS' else 'FAIL' end from t
) x order by ord;
