-- 2027-02-05：後台找人（活動頁「加一位講者」那一格）在正式站找不到任何人，其實是逾時（Paul 2026-12-02）。
-- 要先跑過 2027-01-07-speaker-profiles.sql。
--
-- Paul 的原話：
--   「if I go to projects or events and I am looking to add a speaker… if I type Paul Wong into it, and I press search, there is no one there…
--     I can't find anyone in add a speaker right now. So it's either I can't find per member or the search box for speaker is completely off.」
--
-- 查到的（2026-12-02 在正式站讀的，沒有改任何東西）：
--   rc_find_people('Paul')、('Wang')、('eric') 都回 57014「canceling statement due to statement timeout」，資料庫跑超過時間被取消；
--   rc_find_people('a') 馬上回 50 個人。畫面把「出錯」也當成「找不到」，所以看起來像沒有這個人。
--
-- 為什麼慢：原本的寫法，名字沒對上的每一個人都要再問一次「我管不管得了紀錄」（rc_can_manage()）、再查一次他的聯絡方式。
--   打 a 的時候大多數人名字就對上了，問不到後面那兩句，所以快；打一個真的名字，一千多個人裡幾乎每一個都要問一輪。
--   本機塞 1300 個假的人量：打 a 是 0.1 秒，打 Paul 是 1.8 秒；正式站的機器慢得多，超過資料庫給的時間就被取消。
--
-- 這一支做什麼：把 rc_find_people() 重寫一次，回的東西一模一樣，只改問的方法：
--   1. 「我讀不讀得到紀錄」「我管不管得了紀錄」各只問一次，不是每一個人問一次。
--   2. 聯絡方式對得上的人先一次找出來，不是一個人查一次。
--   3. 多比一種名字：有帳號的人，名字寫在他的帳號上（profiles），名單那一列的名字可能是空的。畫面印的本來就是帳號上的名字
--      （rc_person_name），現在找的時候也比它。這不多給任何人任何資料：讀得到紀錄的人本來就看得到那個名字。
--
-- **門沒有變**：讀不到紀錄的人照舊拿到空的清單；用聯絡方式找照舊只有管得了紀錄的人；沒登入叫不動。
-- **不改任何一列資料**，沒有新的表。可以重跑。跑完看最後那張表，每一列都要是 PASS。
-- ⚠ 之後如果重跑 2027-01-03-people-network.sql 或 2027-01-07-speaker-profiles.sql，要再跑一次這一支，不然會被換回慢的那一版。
begin;

create or replace function public.rc_find_people(p_q text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select case when (select public.rc_can_view()) then coalesce((
    select jsonb_agg(jsonb_build_object('id', pe.id, 'name', public.rc_person_name(pe.id), 'kind', pe.kind, 'school', pe.school, 'grad_year', pe.grad_year, 'has_account', pe.profile_id is not null,
             'name_zh', coalesce((select nullif(btrim(pr.name_zh), '') from public.profiles pr where pr.id = pe.profile_id), nullif(btrim(pe.name_zh), '')),
             'name_en', coalesce((select nullif(btrim(pr.name_en), '') from public.profiles pr where pr.id = pe.profile_id), nullif(btrim(pe.name_en), '')),
             'labels', public.rc_label_codes(pe.id),
             'card', (select jsonb_build_object('field', pf.field, 'job_title', pf.job_title, 'job_org', pf.job_org, 'photo_url', pf.photo_url) from public.rc_profiles pf where pf.person_id = pe.id),
             'latest', (select o.institution from public.rc_outcomes o where o.person_id = pe.id and o.visibility <> 'private' order by o.year desc nulls last, o.recorded_at desc limit 1)) order by public.rc_person_name(pe.id))
      from (select * from public.people pe
             where pe.forgotten_at is null and (
               trim(coalesce(p_q, '')) = ''
               or pe.name_zh ilike '%' || trim(p_q) || '%' or pe.name_en ilike '%' || trim(p_q) || '%'
               -- 有帳號的人：名字在帳號上。先一次找出對得上的帳號，再看這個人是不是其中一個。
               or pe.profile_id in (select pr.id from public.profiles pr where pr.name_zh ilike '%' || trim(p_q) || '%' or pr.name_en ilike '%' || trim(p_q) || '%')
               -- 聯絡方式：只有管得了紀錄的人（只問一次），對得上的人一次找出來。
               or ((select public.rc_can_manage()) and pe.id in (select i.person_id from public.rc_identities i where i.value ilike '%' || trim(p_q) || '%')))
             order by pe.created_at desc limit 50) pe), '[]'::jsonb) else '[]'::jsonb end;
$$;
revoke all on function public.rc_find_people(text) from public, anon;
grant execute on function public.rc_find_people(text) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace and proname = 'rc_find_people'),
  t as (
    select
      (select count(*) from fn) as n,
      (select body like '%(select public.rc_can_view())%' and body like '%else ''[]''::jsonb end%' from fn) as view_gate,
      (select body like '%(select public.rc_can_manage()) and pe.id in (select i.person_id from public.rc_identities%' from fn) as manage_gate,
      (select body not like '%exists (select 1 from public.rc_identities%' from fn) as not_per_row,
      (select body like '%pe.profile_id in (select pr.id from public.profiles pr where%' from fn) as account_names,
      (select body like '%''name_zh''%' and body like '%''name_en''%' and body like '%''labels''%' and body like '%''card''%' and body like '%''latest''%'
              and body like '%pe.forgotten_at is null%' and body like '%limit 50%' and body like '%o.visibility <> ''private''%' from fn) as same_shape,
      (select not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute') from fn) as grants
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when n = 1 and view_gate and manage_gate and not_per_row and account_names and same_shape and grants then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '找人的函式只有一支', '1', n::text, case when n = 1 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 門還是「讀得到紀錄」，讀不到的人拿到空的清單', 'true', coalesce(view_gate, false)::text, case when view_gate then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 用聯絡方式找還是只有管得了紀錄的人，而且只問一次', 'true', coalesce(manage_gate, false)::text, case when manage_gate then 'PASS' else 'FAIL' end from t
  union all select 4, '不再一個人查一次聯絡方式（慢的那個寫法不在了）', 'true', coalesce(not_per_row, false)::text, case when not_per_row then 'PASS' else 'FAIL' end from t
  union all select 5, '有帳號的人，帳號上的名字也找得到', 'true', coalesce(account_names, false)::text, case when account_names then 'PASS' else 'FAIL' end from t
  union all select 6, '回的東西跟原本一樣：名字、標籤、講者卡、最新去向；移除的人不回、最多 50 個、私人的去向不回', 'true', coalesce(same_shape, false)::text, case when same_shape then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 沒登入叫不動，登入的人叫得動', 'true', coalesce(grants, false)::text, case when grants then 'PASS' else 'FAIL' end from t
) x order by ord;
