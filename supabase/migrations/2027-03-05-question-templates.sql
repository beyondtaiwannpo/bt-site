-- ============================================================================
-- 2027-03-05 題目範本：表單編輯器裡存起來、之後每一份表單都能再加進來的題目
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
--
-- Paul 2026-12-11：
--   「I will have multiple events that's going to need a event registration… there's several questions that's gonna be the same
--     for every event. I mean, obviously we can make a form template, but also for these questions, can we make a question
--     template as well?」
--   Claude 問了「這要一張新的資料表，可以嗎」，他回「Yes, build it」。
--
-- 這一支做的事：一張新的表 form_question_templates。一列是一個範本：一個名字，加上一題或好幾題。
--   - 後台三個表單編輯器（活動報名表、回饋表與個人連結的題目、內部表單）共用這一張。
--   - 題目存成一包 JSON（題型、題目的字、說明、選項、設定）。不存 id、不存條件邏輯，因為那些指的是某一份表單裡的別題。
--   - 把範本加進表單的時候是「抄一份」。之後改範本或拿掉範本，已經加進表單的題目不會動；這張表跟任何一份表單都沒有關聯。
--
-- 誰碰得到：
--   - 讀：幹部（is_cadre()）。範本裡只有題目的字，沒有任何人的答案或個資。
--   - 存：幹部，而且那一列的 created_by 一定是他自己。
--   - 拿掉：存的那個人，或 Co-President 與 Senior Adviser（is_senior()）。
--   - 沒有「改」：要改就拿掉再存一個。少一條政策，少一個要守的地方。
--   - 沒登入的人、學員、校友：什麼都碰不到（沒有發權限，也沒有政策）。
--
-- 沒有做的：沒有動任何既有的表、函式或政策。
-- 沒跑這一支的時候：編輯器照常用，只是選單裡沒有範本、六個點裡沒有「存成範本」。
-- 想整個拿掉這個功能：drop table public.form_question_templates;
-- ============================================================================

begin;

create table if not exists public.form_question_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  items       jsonb not null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint form_question_templates_name_len check (char_length(btrim(name)) between 1 and 80),
  -- 一個範本最多 40 題、整包不超過 60000 個字：擋掉有人把一整個檔案塞進來。
  constraint form_question_templates_items_ok check (
    jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 40 and char_length(items::text) <= 60000)
);

alter table public.form_question_templates enable row level security;

revoke all on public.form_question_templates from public, anon, authenticated;
grant select, insert, delete on public.form_question_templates to authenticated;

drop policy if exists form_question_templates_read   on public.form_question_templates;
drop policy if exists form_question_templates_insert on public.form_question_templates;
drop policy if exists form_question_templates_delete on public.form_question_templates;

create policy form_question_templates_read on public.form_question_templates
  for select to authenticated using (public.is_cadre());

create policy form_question_templates_insert on public.form_question_templates
  for insert to authenticated with check (public.is_cadre() and created_by = auth.uid());

create policy form_question_templates_delete on public.form_question_templates
  for delete to authenticated using (public.is_cadre() and (created_by = auth.uid() or public.is_senior()));

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      coalesce((select relrowsecurity from pg_class where oid = 'public.form_question_templates'::regclass), false) as rls_on,
      (select count(*) from pg_policies where schemaname = 'public' and tablename = 'form_question_templates') as pols,
      (select count(*) from pg_policies where schemaname = 'public' and tablename = 'form_question_templates' and cmd = 'UPDATE') as upd_pols,
      (select count(*) from pg_policies where schemaname = 'public' and tablename = 'form_question_templates'
          and coalesce(qual, '') || coalesce(with_check, '') like '%is_cadre()%') as cadre_pols,
      (has_table_privilege('anon', 'public.form_question_templates', 'select') or has_table_privilege('anon', 'public.form_question_templates', 'insert')
        or has_table_privilege('anon', 'public.form_question_templates', 'delete')) as anon_open,
      has_table_privilege('authenticated', 'public.form_question_templates', 'update') as auth_update,
      (has_table_privilege('authenticated', 'public.form_question_templates', 'select') and has_table_privilege('authenticated', 'public.form_question_templates', 'insert')
        and has_table_privilege('authenticated', 'public.form_question_templates', 'delete')) as auth_ok,
      (select count(*) from pg_constraint where conrelid = 'public.form_question_templates'::regclass and contype = 'c') as checks
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when rls_on and pols = 3 and upd_pols = 0 and cadre_pols = 3 and not anon_open and not auth_update and auth_ok and checks = 2 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 範本那張表開著 RLS', 'true', rls_on::text, case when rls_on then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 三條政策（讀、存、拿掉），每一條都先看是不是幹部；沒有「改」的政策', '3|3|0', pols::text || '|' || cadre_pols::text || '|' || upd_pols::text,
    case when pols = 3 and cadre_pols = 3 and upd_pols = 0 then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 沒登入的人沒有任何權限；登入的人沒有「改」的權限', 'false|false', anon_open::text || '|' || auth_update::text, case when not anon_open and not auth_update then 'PASS' else 'FAIL' end from t
  union all select 4, '登入的人有讀、存、拿掉的權限（誰真的做得了由政策決定）', 'true', auth_ok::text, case when auth_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '名字的長度與題目那一包的大小各有一條限制', '2', checks::text, case when checks = 2 then 'PASS' else 'FAIL' end from t
) x order by ord;
