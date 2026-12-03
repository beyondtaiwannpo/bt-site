-- 活動編輯頁看得到哪幾位講者答了題目；設定頁知道校友有沒有檔案頁　2027-02-10（寫於 2026-12-04）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，每一列都要是 PASS。
-- **接在 2027-02-09-profile-tabs.sql 後面跑**（順序照日期）。
--
-- Paul 2026-12-03 看過做法回「Yes, build it」的第 3、4 項：
--   「3. Alumni story becomes a tab; Settings loses its duplicate sections for outside people.
--     4. Event editor shows which speakers have answered.」
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
--   1. rc_my_profile()（設定頁讀自己在紀錄裡那一列，2027-02-07）多回一格 'page'：他有沒有 /profile/ 那一頁可以用。
--      是 true 的校友，設定頁不再問那八格（同一份資料在 /profile/ 的「關於我」），改成一條到那一頁的路。
--      跟 rc_my_profile_link() 同一道門，只是這裡只讀：**不開新的連結、不寫任何東西**。
--   2. event_speakers_list()（活動編輯頁的講者，2027-02-08）每一位多回兩格：
--      'answered' 他在「講者的題目」答了幾題（只有題數，沒有答案）、'shared' 他願不願意 BT 引用。
--      編輯的人不用一位一位打開紀錄，就知道誰還沒答、誰答了但活動頁上看不到。
--
-- 誰看得到什麼，改了的與沒改的：
--   - **沒有新的表、沒有新的欄位、沒有動任何一條 RLS 政策、不改任何一列資料。**
--   - rc_my_profile() 照舊只回登入的人自己那一列，照舊只給幹部與校友。多的那一格講的是他自己。
--   - event_speakers_list() 照舊只給那一場活動的編輯者（can_edit，不是的話 not_event_editor）。多出來的是每一位講者的
--     題數與願不願意被引用那一個勾；答案本身不在裡面。已經被移除的人算 0 題、不願意。
--
-- ⚠ 重跑順序：這一支重新定義了 rc_my_profile（2027-02-07）與 event_speakers_list（2027-02-08）。之後重跑那兩支其中一支，要再跑一次這一支。
--   兩支都是從資料庫裡現在那一份**一字不差抄過來**，只加這一支要的那幾處（每一處都寫了 2027-02-10）。
--   沒跑這一支之前畫面照樣能用：設定頁照舊有那八格，活動編輯頁不印答了幾題。

begin;

-- ---------- 1. 設定頁：讀自己在紀錄裡那一列，多一格 page ----------
create or replace function public.rc_my_profile()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
           'city', coalesce(pf.city, ''), 'country', coalesce(pf.country, ''),
           'job_title', coalesce(pf.job_title, ''), 'job_org', coalesce(pf.job_org, ''),
           'field', coalesce(pf.field, ''), 'bio', coalesce(pf.bio, ''),
           'offer_speak', coalesce(pf.offer_speak, false), 'offer_mentor', coalesce(pf.offer_mentor, false),
           -- 2027-02-10：他有沒有 /profile/ 那一頁可以用。跟 rc_my_profile_link() 同一道門，只是這裡只讀、不開新的連結：
           -- 校友、BT 給過他個人連結、不是還在念高中的學員。是 true 的時候設定頁不再問這八格（同一份資料在 /profile/ 的「關於我」），
           -- 改成一條到那一頁的路。幹部永遠是 false（rc_my_profile_link 對幹部是 not_for_cadre，幹部的設定頁不動）。
           'page', (pr.role = 'alumni'
                    and exists (select 1 from public.rc_profile_links l where l.person_id = pe.id)
                    and not (pe.kind = 'student' and (pe.grad_year is null or pe.grad_year >= extract(year from now())::int))))
    from public.people pe
    join public.profiles pr on pr.id = pe.profile_id
    left join public.rc_profiles pf on pf.person_id = pe.id
   where pe.profile_id = auth.uid() and pe.forgotten_at is null
     and pr.role in ('cadre', 'alumni')
   order by pe.created_at
   limit 1;
$function$;

revoke all on function public.rc_my_profile() from public, anon;
grant execute on function public.rc_my_profile() to authenticated;

-- ---------- 2. 活動編輯頁的講者：多 answered 與 shared ----------
create or replace function public.event_speakers_list(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare e record; v_view boolean;
begin
  select * into e from events where id = p_event;
  if e.id is null then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  if not public.can_edit(e.workspace_id) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  v_view := public.rc_can_view();
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'person_id', s.person_id, 'display_name', s.display_name, 'subject', s.subject,
                                                       'school', s.school, 'photo_url', s.photo_url, 'consent', s.consent, 'sort', s.sort,
                                                       -- 2027-02-10：這一位講者在個人檔案的「講者的題目」答了幾題。算法跟 public_event_extras 的 'answers' 同一套：
                                                       -- 只算給講者的那幾套（for_labels 有 speaker）、短答與長答、有寫字的。只回題數，不回答案（答案在紀錄那一頁，門照舊是 rc_can_view）。
                                                       'answered', (select count(*) from rc_profiles pf join people pe on pe.id = pf.person_id, jsonb_each_text(pf.story) k
                                                                     where pf.person_id = s.person_id and pe.forgotten_at is null
                                                                       and btrim(k.value) <> '' and pf.story_q->k.key->>'type' in ('short', 'long')
                                                                       and coalesce(pf.story_q->k.key->>'label', '') <> ''
                                                                       and exists (select 1 from rc_forms f where f.id::text = pf.story_q->k.key->>'form_id'
                                                                                      and f.kind = 'profile' and 'speaker' = any (f.for_labels))),
                                                       -- 他願不願意 BT 引用（share_story）。不願意的話答了也不會出現在活動頁，編輯的人要知道為什麼看不到。
                                                       'shared', coalesce((select pf.share_story from rc_profiles pf join people pe on pe.id = pf.person_id
                                                                            where pf.person_id = s.person_id and pe.forgotten_at is null), false),
                                                       'people_photo', case when s.consent or v_view then coalesce(
                                                          (select ph.photo_url from rc_profiles ph join people pp on pp.id = ph.person_id
                                                            where ph.person_id = s.person_id and pp.forgotten_at is null and ph.photo_url ~ '^https://'),
                                                          (select pr.avatar from people pa join profiles pr on pr.id = pa.profile_id
                                                            where pa.id = s.person_id and pa.forgotten_at is null and pr.role in ('cadre', 'alumni', 'connection')
                                                              and pr.avatar ~ '^(https://|data:image/(jpeg|png|webp);base64,)')) end)
                                    order by s.sort, s.created_at, s.id)
                     from event_speakers s where s.event_id = p_event), '[]'::jsonb);
end $function$;

revoke all on function public.event_speakers_list(uuid) from public, anon;
grant execute on function public.event_speakers_list(uuid) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body, p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
  ), t as (
    select
      (select body like '%''page''%' and body like '%pr.role = ''alumni''%' and body like '%rc_profile_links%' and body like '%pe.profile_id = auth.uid()%'
          and body like '%pr.role in (''cadre'', ''alumni'')%' from fn where proname = 'rc_my_profile') as my_page,
      (select not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'rc_my_profile') as my_closed,
      (select provolatile = 's' from pg_proc where oid = 'public.rc_my_profile()'::regprocedure) as my_readonly,
      (select body like '%''answered''%' and body like '%''speaker'' = any (f.for_labels)%' and body like '%''shared''%' and body like '%pf.share_story%'
          and body not like '%''a'', btrim(k.value)%' from fn where proname = 'event_speakers_list') as ev_count,
      (select body like '%if not public.can_edit(e.workspace_id) then raise exception ''not_event_editor''%' from fn where proname = 'event_speakers_list') as ev_gate,
      (select not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'event_speakers_list') as ev_closed,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('rc_profiles', 'rc_profile_links', 'people', 'event_speakers')) as pol
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when my_page and my_closed and my_readonly and ev_count and ev_gate and ev_closed then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '設定頁讀得到自己有沒有檔案頁（只有校友、只有 BT 給過連結的人）', 'true', coalesce(my_page::text, '（函式不在）'), case when my_page then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 那一支照舊只回自己的、沒登入叫不到', 'true', coalesce(my_closed::text, '（函式不在）'), case when my_closed then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 那一支只讀，不開連結、不寫任何東西', 'true', coalesce(my_readonly::text, '（函式不在）'), case when my_readonly then 'PASS' else 'FAIL' end from t
  union all select 4, '活動編輯頁多回每一位講者答了幾題、願不願意被引用；答案本身不在裡面', 'true', coalesce(ev_count::text, '（函式不在）'), case when ev_count then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 照舊只給那一場的編輯者', 'true', coalesce(ev_gate::text, '（函式不在）'), case when ev_gate then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 沒登入叫不到', 'true', coalesce(ev_closed::text, '（函式不在）'), case when ev_closed then 'PASS' else 'FAIL' end from t
  union all select 7, '（參考）這四張表的 RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
) x order by ord;
