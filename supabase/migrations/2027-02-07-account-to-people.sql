-- ============================================================================
-- 2027-02-07 帳號上的東西跟「人」那一列接起來；填了就是願意公開，不再另外打勾
-- ============================================================================
-- Paul 2026-12-02（貼著自己的設定頁與紀錄裡自己那一頁）：
--   「Why does my avatar not show in people databases?… my detail, which is my setting, should be linked to my databases as well.
--     This is like the core fundamental of why we wanted to send personal link to people, so they can log in, they can go to their
--     settings and edit whatever stuff they wanted to edit, and they will show up in our people databases.」
--   同一天接著講：「Take away the consent thing. If they fill out their avatar, they're fine showing them. So take away all the consent.
--     People don't know what that's for. Once they fill out their avatar, their information, they're willing to be public with it.」
--   問了兩件事，他的回答：哪幾個勾要拿掉 →「All, including personal link」；已經上傳大頭照但沒勾的幹部 →「Show everyone now」。
--
-- 這一支做四件事：
--   1. rc_person_avatar(人)：紀錄裡一個人的頁面，沒有另外放照片的時候拿他帳號的大頭照來畫。
--      只給看得到紀錄的人（rc_can_view，跟 rc_person 同一道門），只回幹部、校友、BT 的朋友的；學員與實習生的不回。
--      只是拿來畫，不抄進 rc_profiles.photo_url，所以對外的活動頁不會因為這一支多出任何一張照片。
--   2. rc_my_profile()：幹部與校友在設定頁讀自己在紀錄裡那一列的八格（城市、國家、職稱、單位、領域、介紹、願意當講者、願意當 mentor）。
--   3. rc_save_my_profile(p)：存那八格。改的永遠是叫這一支的人自己那一列（people.profile_id = auth.uid()），沒有 target 參數。
--      照片、關係備註、聯絡窗口這些只有管的人改的欄位，這一支碰不到。自己填的就是願意公開：**第一次**存的時候 share_profile 記成 true。
--      之後照資料庫裡現在的值：以前在個人連結上沒勾的人不會因為這裡存一次變成同意，BT 替他關掉的也不會自己開回來。
--      還在念高中的人（名單上勾著「現在還在念高中」，跟開不了個人連結同一個判斷）不記成 true：未成年不對外，這一條沒有變。
--   4. ★ 改資料的只有這一句：已經上傳大頭照、但「放上公開的團隊頁」沒勾的幹部，把那個勾勾起來（public_profile = true）。
--      Co-President 的核可（public_approved）這一支沒有碰，所以這些人會出現在後台等核可的那一張，核可了才上團隊頁。
--
-- 沒有做的：
--   - 沒有新的表、沒有新的欄位、沒有動任何 RLS 政策。
--   - 四個勾（團隊頁、創辦人、校友故事、個人連結的三格）是畫面上拿掉的，資料庫的欄位都留著：
--     對外那幾支函式照舊看那幾個欄位，只是從今以後本人存的時候畫面送的是 true。要收回的人寫信給 BT，管的人在紀錄裡關掉。
--   - 個人連結、校友故事、創辦人：以前沒勾的人**不補勾**，他下一次自己存才算。Paul 回答「Show everyone now」的那一題問的只有幹部的團隊頁。
--   - 活動頁上講者的「放在對外頁」是辦活動的人勾的，不是本人的勾，沒有動。
--   - 個人連結「我已滿 18 歲」那一格是年齡，不是同意，沒有動（rc_public_profile_save 照舊沒勾就擋）。
--
-- 可以重跑。
-- ============================================================================

begin;

-- ---------- 1. 紀錄裡一個人的頁面：帳號的大頭照 ----------
create or replace function public.rc_person_avatar(p_person uuid)
returns text language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return (select pr.avatar
            from public.people pe
            join public.profiles pr on pr.id = pe.profile_id
           where pe.id = p_person and pe.forgotten_at is null
             and pr.role in ('cadre', 'alumni', 'connection')
             and pr.avatar is not null and pr.avatar <> '');
end $$;
revoke all on function public.rc_person_avatar(uuid) from public, anon;
grant execute on function public.rc_person_avatar(uuid) to authenticated;

-- ---------- 2. 設定頁：讀自己在紀錄裡那一列 ----------
-- 回 null 的三種情況：不是幹部或校友、名單上沒有他、他已經被移除。畫面看到 null 就不畫那一塊。
create or replace function public.rc_my_profile()
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
           'city', coalesce(pf.city, ''), 'country', coalesce(pf.country, ''),
           'job_title', coalesce(pf.job_title, ''), 'job_org', coalesce(pf.job_org, ''),
           'field', coalesce(pf.field, ''), 'bio', coalesce(pf.bio, ''),
           'offer_speak', coalesce(pf.offer_speak, false), 'offer_mentor', coalesce(pf.offer_mentor, false))
    from public.people pe
    join public.profiles pr on pr.id = pe.profile_id
    left join public.rc_profiles pf on pf.person_id = pe.id
   where pe.profile_id = auth.uid() and pe.forgotten_at is null
     and pr.role in ('cadre', 'alumni')
   order by pe.created_at
   limit 1;
$$;
revoke all on function public.rc_my_profile() from public, anon;
grant execute on function public.rc_my_profile() to authenticated;

-- ---------- 3. 設定頁：存自己那一列 ----------
create or replace function public.rc_save_my_profile(p jsonb)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_person uuid; v_minor boolean; k text;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select pe.id, (pe.kind = 'student' and (pe.grad_year is null or pe.grad_year >= extract(year from now())::int)) into v_person, v_minor
    from public.people pe
    join public.profiles pr on pr.id = pe.profile_id
   where pe.profile_id = auth.uid() and pe.forgotten_at is null
     and pr.role in ('cadre', 'alumni')
   order by pe.created_at
   limit 1;
  if v_person is null then raise exception 'no_people_row' using errcode = 'P0001'; end if;
  foreach k in array array['city', 'country'] loop if char_length(btrim(coalesce(p->>k, ''))) > 80 then raise exception 'too_long:%', k using errcode = 'P0001'; end if; end loop;
  foreach k in array array['job_title', 'job_org', 'field'] loop if char_length(btrim(coalesce(p->>k, ''))) > 120 then raise exception 'too_long:%', k using errcode = 'P0001'; end if; end loop;
  if char_length(btrim(coalesce(p->>'bio', ''))) > 600 then raise exception 'too_long:bio' using errcode = 'P0001'; end if;
  insert into public.rc_profiles (person_id) values (v_person) on conflict (person_id) do nothing;
  -- 只有這八格。p 裡有哪一格才改哪一格；別的鍵（照片、關係備註、share_story…）送了也沒有用。
  update public.rc_profiles set
    city          = case when p ? 'city' then btrim(coalesce(p->>'city', '')) else city end,
    country       = case when p ? 'country' then btrim(coalesce(p->>'country', '')) else country end,
    job_title     = case when p ? 'job_title' then btrim(coalesce(p->>'job_title', '')) else job_title end,
    job_org       = case when p ? 'job_org' then btrim(coalesce(p->>'job_org', '')) else job_org end,
    field         = case when p ? 'field' then btrim(coalesce(p->>'field', '')) else field end,
    bio           = case when p ? 'bio' then btrim(coalesce(p->>'bio', '')) else bio end,
    offer_speak   = case when p ? 'offer_speak' then coalesce((p->>'offer_speak')::boolean, false) else offer_speak end,
    offer_mentor  = case when p ? 'offer_mentor' then coalesce((p->>'offer_mentor')::boolean, false) else offer_mentor end,
    -- 自己填的就是願意公開（Paul 2026-12-02）。這是本人存的，所以不違反「同意只有本人給得了」。
    -- 只有從來沒決定過的人（consent_at 是空的）第一次存才記成 true；決定過的照現在的值。還在念高中的不記。
    share_profile = case when consent_at is null and not coalesce(v_minor, false) then true else share_profile end,
    consent_at    = case when consent_at is null and not coalesce(v_minor, false) then now() else consent_at end,
    done_at       = coalesce(done_at, now()),
    updated_at    = now()
   where person_id = v_person;
  -- 紀錄只記改了哪幾格，不記內容。
  perform public.rc_log_it('profile_self', v_person, null,
    jsonb_build_object('from', 'settings', 'keys', (select jsonb_agg(x) from jsonb_object_keys(p) x
                                                     where x in ('city', 'country', 'job_title', 'job_org', 'field', 'bio', 'offer_speak', 'offer_mentor'))));
  return true;
end $$;
revoke all on function public.rc_save_my_profile(jsonb) from public, anon;
grant execute on function public.rc_save_my_profile(jsonb) to authenticated;

-- ---------- 4. ★ 改資料的那一句：有大頭照的幹部，團隊頁那個勾勾起來 ----------
-- Paul 2026-12-02：「Show everyone now」。核可（public_approved）沒有碰，Co-President 照舊要在後台按核可。
update public.profiles
   set public_profile = true
 where role = 'cadre' and not public_profile and avatar is not null and avatar <> '';

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc
               where pronamespace = 'public'::regnamespace and proname in ('rc_person_avatar', 'rc_my_profile', 'rc_save_my_profile')),
  t as (
    select
      (select count(*) from fn) as n,
      (select body like '%if not public.rc_can_view() then raise exception ''not_records_viewer''%'
          and body like '%pr.role in (''cadre'', ''alumni'', ''connection'')%' and body like '%pe.forgotten_at is null%'
          and body not like '%rc_profiles%' and body not like '%update %' and body not like '%insert %' from fn where proname = 'rc_person_avatar') as avatar_gate,
      (select body like '%pe.profile_id = auth.uid()%' and body like '%pr.role in (''cadre'', ''alumni'')%' and body not like '%photo_url%'
          and body not like '%rel_%' and body not like '%share_%' and body not like '%contact_ok%' and body not like '%story%' from fn where proname = 'rc_my_profile') as read_own,
      (select body like '%pe.profile_id = auth.uid()%' and body like '%pr.role in (''cadre'', ''alumni'')%' and body like '%no_people_row%'
          and body like '%where person_id = v_person%' from fn where proname = 'rc_save_my_profile') as save_own,
      (select body like '%share_profile = case when consent_at is null and not coalesce(v_minor, false) then true else share_profile end%'
          and body like '%pe.kind = ''student'' and (pe.grad_year is null or pe.grad_year >= extract(year from now())::int)%' from fn where proname = 'rc_save_my_profile') as first_only,
      (select body not like '%photo_url%' and body not like '%rel_%' and body not like '%share_story%' and body not like '%contact_ok%'
          and body not like '%story %' and body not like '%public.people set%' and body not like '%public.profiles set%' from fn where proname = 'rc_save_my_profile') as save_narrow,
      (select bool_and(not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute')) from fn) as grants,
      (select count(*) from public.profiles where role = 'cadre' and not public_profile and avatar is not null and avatar <> '') as left_off,
      (select count(*) from public.profiles where role <> 'cadre' and public_profile) as non_cadre_on,
      (select count(*) from public.profiles where role = 'cadre' and public_profile and not public_approved) as waiting,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('profiles', 'rc_profiles', 'people')) as pol
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when n = 3 and avatar_gate and read_own and save_own and first_only and save_narrow and grants and left_off = 0 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '三支新的函式都在', '3', n::text, case when n = 3 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 帳號的大頭照：看得到紀錄的人才拿得到，只回幹部、校友、BT 的朋友的，這一支不寫任何東西', 'true', coalesce(avatar_gate, false)::text, case when avatar_gate then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 讀的是自己那一列，只回那八格（沒有照片、關係備註、同意、故事）', 'true', coalesce(read_own, false)::text, case when read_own then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 存的是自己那一列，名單上沒有他就擋（no_people_row）', 'true', coalesce(save_own, false)::text, case when save_own then 'PASS' else 'FAIL' end from t
  union all select 4.5, '★ 願意公開只在第一次存的時候記，決定過的不動；還在念高中的不記', 'true', coalesce(first_only, false)::text, case when first_only then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 存的那一支碰不到照片、關係備註、故事的同意、聯絡同意，也不改名單與帳號', 'true', coalesce(save_narrow, false)::text, case when save_narrow then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 沒登入叫不動，登入的人叫得動（門在函式裡）', 'true', coalesce(grants, false)::text, case when grants then 'PASS' else 'FAIL' end from t
  union all select 7, '有大頭照的幹部，團隊頁那個勾都勾起來了', '0', left_off::text, case when left_off = 0 then 'PASS' else 'FAIL' end from t
  union all select 8, '（參考）不是幹部但那個勾是勾著的帳號，這一支沒有動', '（跑之前一樣）', non_cadre_on::text, 'PASS' from t
  union all select 9, '（參考）勾了但還沒核可的幹部：要到後台按核可才會上團隊頁', '（看數字）', waiting::text, 'PASS' from t
  union all select 10, '（參考）這三張表的 RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
) x order by ord;
