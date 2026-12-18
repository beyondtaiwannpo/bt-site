-- 內建六題從活動頁退場　2027-03-21（寫於 2026-12-17）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，OVERALL 是 PASS 才算跑成功。
-- **接在 2027-03-20-event-speaker-sets.sql 後面跑**。那一支沒跑的話，這一支第一行就停下來，什麼都不會改。
--
-- Paul 2026-12-17（看著活動編輯頁講者那一塊的「內建六題」那一格）：「I thought we took the built in 6 questions away」。
-- 他把那六題重開成一套給講者的題目（在「紀錄 → 表單」改得動），之後講者卡上只出現那幾套題目的答案。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
--   內建六題（高中的你、轉捩點、最難的一刻、會再做一次的決定、17 歲、第一步）個人檔案 2026-12-11 起就不畫了，
--   但對外的活動頁還會把以前寫的答案印在講者卡裡，活動編輯頁也還有那一格可以勾。這一支把活動頁這一半收掉。
--
--   1. public_event_extras()（對外的活動頁）：不再回 story（內建六題的答案）。其他一個字都沒動：
--      照片、講者「放在對外頁」那一格、他願不願意被引用（share_story）、上架了才回、答案照 event_speaker_q_shown 篩。
--   2. set_event_speaker_sets()：'builtin' 不再收，跟亂打的一樣擋（bad_speaker_set）。
--   3. 已經選過 'builtin' 的活動，陣列裡那一格拿掉，其他選的不動。
--
-- 沒有動的：
--   - 以前寫的答案留在 rc_profiles.story 裡，一個字都沒刪。後台一個人的頁面照舊看得到。
--   - 沒有新的表、欄位、RLS 政策。
--   ⚠ 重跑順序：這一支重新定義 public_event_extras 與 set_event_speaker_sets。之後重跑 2027-03-20（或更早的 2027-02-09），
--     內建六題會回到活動頁，要再跑一次這一支。
-- ============================================================================

begin;

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name = 'speaker_sets') then
    raise exception '先跑 2027-03-20-event-speaker-sets.sql，再跑這一支';
  end if;
end $$;

-- ---------- 1. 已經選了內建六題的活動：拿掉那一格 ----------
update public.events set speaker_sets = array_remove(speaker_sets, 'builtin'), updated_at = now()
 where 'builtin' = any (speaker_sets);

-- ---------- 2. 對外的活動頁 ----------
-- 從 2027-03-20-event-speaker-sets.sql 抄過來，只拿掉 story 那一條（標 2027-03-21）。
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
                                                          -- 2027-03-21：內建六題（story）整個不回了，Paul 把那六題重開成一套給講者的題目，答案走下面的 answers。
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

-- ---------- 3. 編輯頁存 ----------
-- 從 2027-03-20-event-speaker-sets.sql 抄過來，只改了 'builtin' 那一條（標 2027-03-21）。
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
      -- 2027-03-21：'builtin'（內建六題）不再收，跟亂打的一樣擋。
      if not exists (select 1 from public.rc_forms f where f.id::text = x and f.kind = 'profile' and 'speaker' = any (f.for_labels)) then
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
      (select body not like '%''story''%' and body not like '%highschool%' from fn where proname = 'public_event_extras') as no_story,
      (select body like '%event_speaker_q_shown(e.speaker_sets%' and body like '%pf.share_story%' and body like '%s.consent%' and body like '%p.consent%'
          and body like '%e.status = ''published''%' and body like '%''answers''%' from fn where proname = 'public_event_extras') as extras_ok,
      (select has_function_privilege('anon', oid, 'execute') from fn where proname = 'public_event_extras') as extras_open,
      (select body not like '%builtin%' and body like '%bad_speaker_set%' and body like '%not public.can_edit(e.workspace_id)%'
          and body like '%''speaker'' = any (f.for_labels)%' from fn where proname = 'set_event_speaker_sets') as set_ok,
      (select not has_function_privilege('anon', oid, 'execute') from fn where proname = 'set_event_speaker_sets') as set_closed,
      (select count(*) from public.events where 'builtin' = any (speaker_sets)) as left_builtin,
      (select count(*) from pg_policies where schemaname = 'public') as pol
    from (select 1) one
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when no_story and extras_ok and extras_open and set_ok and set_closed and left_builtin = 0 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 對外活動頁不再回內建六題', 'true', coalesce(no_story::text, '（函式不在）'), case when no_story then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 對外活動頁其他的門都還在（答案照選的篩、同意、放在對外頁、上架了才回）', 'true', coalesce(extras_ok::text, '（函式不在）'), case when extras_ok then 'PASS' else 'FAIL' end from t
  union all select 3, '對外活動頁沒登入照舊叫得到', 'true', coalesce(extras_open::text, '（函式不在）'), case when extras_open then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 存：不再收內建六題，其他的門照舊', 'true', coalesce(set_ok::text, '（函式不在）'), case when set_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 存：沒登入叫不到', 'true', coalesce(set_closed::text, '（函式不在）'), case when set_closed then 'PASS' else 'FAIL' end from t
  union all select 6, '還有選著內建六題的活動', '0', left_builtin::text, case when left_builtin = 0 then 'PASS' else 'FAIL' end from t
  union all select 7, '（參考）RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
) x order by ord;
