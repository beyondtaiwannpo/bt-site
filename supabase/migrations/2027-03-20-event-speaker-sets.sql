-- 每一場活動自己選講者卡上顯示哪幾套題目　2027-03-20（寫於 2026-12-17）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，OVERALL 是 PASS 才算跑成功。
-- **接在 2027-03-19-ask-for-changes.sql 後面跑**（順序照日期）。
--
-- Paul 2026-12-17（看著活動頁上一位講者點開的那一格）：「different event I might have different set of things I wanna show right?」
-- 選了「一場活動選幾套」之後：「yeah build that under speaker ok we can choose what set of questions are being shown」。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
--   以前每一場活動的講者卡都一樣：給「講者」標籤的每一套題目他答過的，加上內建六題（你的故事）裡那幾套沒問過的。
--   現在每一場可以自己選。
--
--   1. events 多一欄 speaker_sets（text 陣列）。
--      - 空值（null）：跟以前一模一樣，每一套給講者的題目都顯示，加上內建六題。**每一場既有的活動都是空值，跑完什麼都沒變。**
--      - 有值：只顯示選了的那幾套。陣列裡每一格是一套題目的 id，或 'builtin'（內建六題）。空陣列就是一題都不顯示。
--   2. event_speaker_q_shown(選了哪幾套, 那一題當時是哪一套問的, 那一題的代號)：一題答案能不能出去的判斷，
--      對外的活動頁與編輯頁「答了幾題」共用同一支，所以兩邊永遠算一樣的東西。前端叫不到。
--      - 沒選（空值）：跟以前同一條，那一題當時是給講者的那一套問的才算。
--      - 有選：那一題的代號在選了的某一套裡，而且那一套**現在還是給講者的**才算。
--        給講者這一條每一次讀都重查：有人之後把某一套改成只給教授，那一套的答案就自己從活動頁收起來，不用回來改每一場。
--   3. public_event_extras()（對外的活動頁）：答案照上面那一支篩；內建六題只有沒選、或選了 'builtin' 才回。
--      照片、講者「放在對外頁」那一格（s.consent）、他願不願意被引用（share_story）、上架了才回，一個字都沒動。
--   4. event_speakers_list()（活動編輯頁的講者）：'answered'（答了幾題）照同一支算，所以數字跟活動頁上看得到的一樣。
--   5. event_speaker_sets(活動)：編輯頁那一塊要的東西：這一場選了什麼（picked，空值就是沒選），
--      加上每一套給講者的題目（id、名稱、語言、開放中沒、短答與長答幾題）。只有這場活動「改」以上的人叫得動。
--   6. set_event_speaker_sets(活動, 選了哪幾套)：存。給空值就是回到「全部顯示」。
--      每一格要是 'builtin' 或一套給講者的題目，不是就整個擋（bad_speaker_set）。重複的只留一次，最多 20 格。
--      門跟存地圖連結一樣是「這場活動改得動」（can_edit）。改了記一筆在紀錄的變更裡。
--
-- 誰看得到什麼，改了的與沒改的：
--   - **沒有新的表、沒有動任何一條 RLS 政策、不改任何一列既有的資料**（新的那一欄每一場都是空值）。
--   - 對外看得到的只會**變少或一樣**：選了之後，沒選的那幾套與內建六題不回。不會有任何以前不出去的東西因為這一支出去：
--     有選的時候照樣只認給講者的題目（教授、招生官、mentor 那幾套就算選得進來也會被擋，存的時候也擋）。
--   - 題目的名稱只有那場活動的編輯者讀得到（event_speaker_sets 的門），跟紀錄 → 表單裡看得到的一樣。
--
-- ⚠ 重跑順序：這一支重新定義了 public_event_extras（上一次是 2027-02-09-profile-tabs.sql）與 event_speakers_list
--   （上一次是 2027-02-10-speaker-answered.sql）。之後重跑那兩支其中一支，要再跑一次這一支，不然每一場都會回到「全部顯示」
--   （選了的還存在那一欄，只是沒人讀）。兩支都是從那兩個檔**一字不差抄過來**，只改了標 2027-03-20 的那幾處。
--   沒跑這一支之前：活動編輯頁講者那一塊不畫「顯示哪幾套題目」，其他照舊。

begin;

-- ---------- 1. 一欄 ----------
alter table public.events add column if not exists speaker_sets text[];
comment on column public.events.speaker_sets is '這一場的講者卡顯示哪幾套題目（2027-03-20）。空值：每一套給講者的題目加內建六題（跟以前一樣）。有值：一套題目的 id，或 builtin（內建六題）。';

-- ---------- 2. 一題答案能不能出去 ----------
-- p_form 是那一題當時是哪一套問的（rc_profiles.story_q 裡的 form_id），p_key 是那一題的代號。
create or replace function public.event_speaker_q_shown(p_sets text[], p_form text, p_key text)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select case when p_sets is null
    then exists (select 1 from rc_forms f where f.id::text = p_form and f.kind = 'profile' and 'speaker' = any (f.for_labels))
    else exists (select 1 from rc_questions q join rc_forms f on f.id = q.form_id
                  where q.key = p_key and f.id::text = any (p_sets) and f.kind = 'profile' and 'speaker' = any (f.for_labels)) end;
$$;
revoke all on function public.event_speaker_q_shown(text[], text, text) from public, anon, authenticated;

-- ---------- 3. 對外的活動頁 ----------
-- 從 2027-02-09-profile-tabs.sql 抄過來，改了兩處（標 2027-03-20）。
create or replace function public.public_event_extras(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('url', p.url) order by p.sort, p.created_at, p.id)
                          from event_photos p where p.event_id = e.id and p.consent), '[]'::jsonb),
    'speakers', coalesce((select jsonb_agg(jsonb_build_object('name', s.display_name, 'subject', s.subject, 'school', s.school,
                                                              'photo_url', coalesce(s.photo_url,
                                                                 (select ph.photo_url from rc_profiles ph join people pp on pp.id = ph.person_id
                                                                   where ph.person_id = s.person_id and pp.forgotten_at is null and ph.photo_url ~ '^https://'),
                                                                 (select pr.avatar from people pa join profiles pr on pr.id = pa.profile_id
                                                                   where pa.id = s.person_id and pa.forgotten_at is null and pr.role in ('cadre', 'alumni', 'connection')
                                                                     and pr.avatar ~ '^(https://|data:image/(jpeg|png|webp);base64,)')))
                                           || coalesce((select jsonb_strip_nulls(jsonb_build_object(
                                                          'job', case when pf.share_profile then nullif(concat_ws(', ', nullif(btrim(pf.job_title), ''), nullif(btrim(pf.job_org), '')), '') end,
                                                          -- 2027-03-20：這一場選了題目、又沒選內建六題，就不回 story。
                                                          'story', case when pf.share_story and (e.speaker_sets is null or 'builtin' = any (e.speaker_sets)) then nullif(coalesce((select jsonb_object_agg(k.key, btrim(k.value)) from jsonb_each_text(pf.story) k
                                                                                                                    where k.key in ('highschool', 'turning', 'hardest', 'decision', 'wish17', 'first_step') and btrim(k.value) <> ''), '{}'::jsonb), '{}'::jsonb) end,
                                                          -- 2027-02-09：講者那一套題目的答案（個人檔案的「講者」分頁）。只收題目是給講者的那幾套（for_labels 有 speaker）、
                                                          -- 短答與長答、他有寫的那幾題；帶當時問的那一句（story_q）。別的標籤的題目（招生官、教授、mentor…）不在這裡，只在 BT 內部。
                                                          -- 2027-03-20：哪幾套算數改由 event_speaker_q_shown 判斷（這一場沒選就跟上面那一條一樣）。
                                                          'answers', case when pf.share_story then (select jsonb_agg(jsonb_build_object('k', k.key, 'q', pf.story_q->k.key->>'label', 'a', btrim(k.value))
                                                                                                                      order by case when pf.story_q->k.key->>'ord' ~ '^\d+$' then (pf.story_q->k.key->>'ord')::int end nulls last, k.key)
                                                                                                             from jsonb_each_text(pf.story) k
                                                                                                            where btrim(k.value) <> '' and pf.story_q->k.key->>'type' in ('short', 'long')
                                                                                                              and coalesce(pf.story_q->k.key->>'label', '') <> ''
                                                                                                              and public.event_speaker_q_shown(e.speaker_sets, pf.story_q->k.key->>'form_id', k.key)) end))
                                                          from rc_profiles pf join people pe on pe.id = pf.person_id
                                                         where pf.person_id = s.person_id and pe.forgotten_at is null), '{}'::jsonb)
                                           order by s.sort, s.created_at, s.id)
                            from event_speakers s where s.event_id = e.id and s.consent), '[]'::jsonb),
    'tickets', public.event_tickets_public(e.id),
    'map_url', e.map_url)
    from events e
   where e.slug = p_slug and e.status = 'published';
$function$;
revoke all on function public.public_event_extras(text) from public;
grant execute on function public.public_event_extras(text) to anon, authenticated;

-- ---------- 4. 活動編輯頁的講者 ----------
-- 從 2027-02-10-speaker-answered.sql 抄過來，只改了 answered 那一條（標 2027-03-20）。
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
                                                       -- 2027-03-20：哪幾套算數跟活動頁同一支（event_speaker_q_shown），這一場選了題目就只算選了的那幾套。
                                                       'answered', (select count(*) from rc_profiles pf join people pe on pe.id = pf.person_id, jsonb_each_text(pf.story) k
                                                                     where pf.person_id = s.person_id and pe.forgotten_at is null
                                                                       and btrim(k.value) <> '' and pf.story_q->k.key->>'type' in ('short', 'long')
                                                                       and coalesce(pf.story_q->k.key->>'label', '') <> ''
                                                                       and public.event_speaker_q_shown(e.speaker_sets, pf.story_q->k.key->>'form_id', k.key)),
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

-- ---------- 5. 編輯頁讀：選了什麼、有哪幾套 ----------
create or replace function public.event_speaker_sets(p_event uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare e public.events%rowtype;
begin
  select * into e from public.events where id = p_event;
  if not found then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  if not public.can_edit(e.workspace_id) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'picked', to_jsonb(e.speaker_sets),
    'sets', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'lang', f.lang, 'status', f.status,
                                                          'n', (select count(*) from public.rc_questions q where q.form_id = f.id and q.type in ('short', 'long')))
                                       order by f.created_at, f.id)
                        from public.rc_forms f where f.kind = 'profile' and 'speaker' = any (f.for_labels)), '[]'::jsonb));
end $$;
revoke all on function public.event_speaker_sets(uuid) from public, anon;
grant execute on function public.event_speaker_sets(uuid) to authenticated;

-- ---------- 6. 編輯頁存 ----------
-- p_sets 給空值就是回到「全部顯示」。回存進去的值（jsonb 陣列，或 null）。
create or replace function public.set_event_speaker_sets(p_event uuid, p_sets text[])
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare e public.events%rowtype; v text[]; x text;
begin
  select * into e from public.events where id = p_event;
  if not found then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  if not public.can_edit(e.workspace_id) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  if p_sets is not null then
    v := array(select distinct btrim(t) from unnest(p_sets) t where btrim(coalesce(t, '')) <> '' order by 1);
    if cardinality(v) > 20 then raise exception 'too_many_speaker_sets' using errcode = 'P0001'; end if;
    foreach x in array v loop
      if x <> 'builtin' and not exists (select 1 from public.rc_forms f where f.id::text = x and f.kind = 'profile' and 'speaker' = any (f.for_labels)) then
        raise exception 'bad_speaker_set' using errcode = 'P0001';
      end if;
    end loop;
  end if;
  update public.events set speaker_sets = v, updated_at = now() where id = p_event;
  perform public.rc_log_it('event_speaker_sets', p_event, jsonb_build_object('speaker_sets', e.speaker_sets), jsonb_build_object('speaker_sets', v));
  return to_jsonb(v);
end $$;
revoke all on function public.set_event_speaker_sets(uuid, text[]) from public, anon;
grant execute on function public.set_event_speaker_sets(uuid, text[]) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body, p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
  ), t as (
    select
      (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name = 'speaker_sets') as col,
      (select body like '%p_sets is null%' and body like '%f.id::text = p_form and f.kind = ''profile'' and ''speaker'' = any (f.for_labels)%'
          and body like '%any (p_sets) and f.kind = ''profile'' and ''speaker'' = any (f.for_labels)%' from fn where proname = 'event_speaker_q_shown') as shown_fn,
      (select not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'event_speaker_q_shown') as shown_internal,
      (select body like '%event_speaker_q_shown(e.speaker_sets%' and body like '%''builtin'' = any (e.speaker_sets)%' and body like '%pf.share_story%'
          and body like '%s.consent%' and body like '%p.consent%' and body like '%e.status = ''published''%' from fn where proname = 'public_event_extras') as extras_ok,
      (select has_function_privilege('anon', oid, 'execute') from fn where proname = 'public_event_extras') as extras_open,
      (select body like '%event_speaker_q_shown(e.speaker_sets%' and body like '%not public.can_edit(e.workspace_id)%' from fn where proname = 'event_speakers_list') as list_ok,
      (select body like '%not public.can_edit(e.workspace_id)%' and body like '%''speaker'' = any (f.for_labels)%' from fn where proname = 'event_speaker_sets') as get_ok,
      (select body like '%not public.can_edit(e.workspace_id)%' and body like '%bad_speaker_set%' and body like '%''speaker'' = any (f.for_labels)%' from fn where proname = 'set_event_speaker_sets') as set_ok,
      (select bool_and(not has_function_privilege('anon', oid, 'execute')) from fn where proname in ('event_speaker_sets', 'set_event_speaker_sets', 'event_speakers_list')) as closed,
      (select count(*) from public.events where speaker_sets is not null) as picked,
      (select count(*) from pg_policies where schemaname = 'public') as pol
    from (select 1) one
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when col and shown_fn and shown_internal and extras_ok and extras_open and list_ok and get_ok and set_ok and closed then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, 'events 多一欄 speaker_sets', 'true', col::text, case when col then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 一題能不能出去：沒選照舊只認給講者的那幾套，有選也只認給講者的', 'true', coalesce(shown_fn::text, '（函式不在）'), case when shown_fn then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 那一支前端叫不到', 'true', coalesce(shown_internal::text, '（函式不在）'), case when shown_internal then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 對外活動頁照選的篩；內建六題有選才回；同意、放在對外頁、上架了才回都還在', 'true', coalesce(extras_ok::text, '（函式不在）'), case when extras_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '對外活動頁沒登入照舊叫得到', 'true', coalesce(extras_open::text, '（函式不在）'), case when extras_open then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 編輯頁答了幾題跟活動頁同一支算，照舊只給那一場的編輯者', 'true', coalesce(list_ok::text, '（函式不在）'), case when list_ok then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 讀選了什麼：只給那一場的編輯者，只列給講者的那幾套', 'true', coalesce(get_ok::text, '（函式不在）'), case when get_ok then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 存：只給那一場的編輯者，不是給講者的那一套整個擋', 'true', coalesce(set_ok::text, '（函式不在）'), case when set_ok then 'PASS' else 'FAIL' end from t
  union all select 9, '★ 這三支沒登入叫不到', 'true', coalesce(closed::text, '（函式不在）'), case when closed then 'PASS' else 'FAIL' end from t
  union all select 10, '（參考）有選過題目的活動有幾場（第一次跑完是 0）', null, picked::text, 'PASS' from t
  union all select 11, '（參考）RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
) x order by ord;
