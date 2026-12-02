-- 2027-02-06：在一個人的頁面把他記成某一場的講者，記的是活動頁的那一筆講者，不再另外記一筆出席（Paul 2026-12-02）。
-- 要先跑過 2027-01-02-event-speakers-tickets.sql 與 2026-12-01-records.sql。
--
-- Paul 的原話（看著一個人的頁面，出席、當講者的活動、配對各一塊）：
--   「I want to make the participation, speaking pairs, and labels more synchronized… If we edit them as speaker, there's supposed to be
--     one participation event tied to that speaker label. But right now, they seem pretty separated to me. And I want them to be synchronized.」
--
-- 為什麼要：「他是哪一場的講者」以前有兩個地方記。
--   活動頁的講者（event_speakers）：有主題、有「放在對外頁」那一格，在他的頁面印在「當講者的活動」。
--   出席紀錄（rc_participation，role 是 speaker）：在他的頁面加「講者」標籤的時候寫的是這一種，沒有主題，印在「出席」。
--   兩邊互相不知道：從他的頁面加的，活動頁看不到這位講者；從活動頁加的，他的出席裡沒有這一場。標籤兩邊都算，所以標籤是對的，但底下的紀錄對不起來。
--
-- 這一支做什麼：兩支新的函式，從今以後「講者」只記活動頁那一筆。
--   1. rc_speaker_set(人, 活動, 主題)：那一場已經有他就不重複加（主題是空的才補上）；沒有就加一筆，名字與學校從名單帶，
--      **「放在對外頁」一律不勾**，所以對外的活動頁不會因為這一支多出任何人。要公開照舊是活動頁那一格，門也照舊（改得動那一場活動的人）。
--   2. rc_speaker_unset(人, 活動)：把上面那種「還沒放上對外頁、也沒有照片」的拿掉。已經放上對外頁或有照片的不讓拿，要到活動頁拿
--      （那裡會一起把照片的檔刪掉）。
--
-- 門：兩支都是 rc_event_editor（管得了紀錄的人，或改得動那一場活動的人），跟在他的頁面加一筆出席是同一道。
-- **不改任何一列既有的資料**：以前記成出席的講者照舊留著，標籤照舊算得到，畫面會把兩邊排成一張清單。沒有新的表。
-- 可以重跑。跑完看最後那張表，每一列都要是 PASS。
begin;

create or replace function public.rc_speaker_set(p_person uuid, p_event uuid, p_subject text)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_subject text := left(btrim(coalesce(p_subject, '')), 120); v_name text; v_school text;
begin
  if not public.rc_event_editor(p_event) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.events where id = p_event) then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  select left(btrim(coalesce(pe.school, '')), 120) into v_school from public.people pe where pe.id = p_person and pe.forgotten_at is null;
  if not found then raise exception 'no_such_person' using errcode = 'P0001'; end if;
  -- 那一場已經有他：不加第二筆。主題只在原本是空的時候補上（已經寫好的主題可能已經在對外頁上，不從這裡蓋掉）。
  select s.id into v_id from public.event_speakers s where s.event_id = p_event and s.person_id = p_person order by s.sort, s.created_at limit 1;
  if v_id is not null then
    if v_subject <> '' then update public.event_speakers set subject = v_subject where id = v_id and subject = ''; end if;
    return v_id;
  end if;
  v_name := left(btrim(coalesce(public.rc_person_name(p_person), '')), 60);
  if v_name = '' then raise exception 'speaker_no_name' using errcode = 'P0001'; end if;
  if (select count(*) from public.event_speakers where event_id = p_event) >= 40 then raise exception 'too_many_speakers' using errcode = 'P0001'; end if;
  insert into public.event_speakers (event_id, person_id, display_name, subject, school, photo_url, consent, sort, created_by)
  values (p_event, p_person, v_name, v_subject, v_school, null, false,
          coalesce((select max(sort) from public.event_speakers where event_id = p_event), 0) + 10, auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.rc_speaker_set(uuid, uuid, text) from public, anon;
grant execute on function public.rc_speaker_set(uuid, uuid, text) to authenticated;

create or replace function public.rc_speaker_unset(p_person uuid, p_event uuid)
returns integer language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_n integer;
begin
  if not public.rc_event_editor(p_event) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  -- 已經放上對外頁或有照片的那一筆，要到活動頁拿掉（那裡會把照片的檔一起刪）。
  if exists (select 1 from public.event_speakers s where s.event_id = p_event and s.person_id = p_person and (s.consent or s.photo_url is not null)) then
    raise exception 'speaker_on_event_page' using errcode = 'P0001';
  end if;
  delete from public.event_speakers s where s.event_id = p_event and s.person_id = p_person and not s.consent and s.photo_url is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.rc_speaker_unset(uuid, uuid) from public, anon;
grant execute on function public.rc_speaker_unset(uuid, uuid) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc
               where pronamespace = 'public'::regnamespace and proname in ('rc_speaker_set', 'rc_speaker_unset')),
  t as (
    select
      (select count(*) from fn) as n,
      (select bool_and(body like '%if not public.rc_event_editor(p_event) then raise exception ''not_event_editor''%') from fn) as gates,
      (select body like '%v_school, null, false,%' and body not like '%consent = %' and body not like '%true%' from fn where proname = 'rc_speaker_set') as never_public,
      (select body like '%pe.forgotten_at is null%' and body like '%no_such_person%' and body like '%speaker_no_name%' and body like '%too_many_speakers%' from fn where proname = 'rc_speaker_set') as checks,
      (select body like '%where id = v_id and subject = ''''%' and body not like '%display_name = %' and body not like '%photo_url = %' from fn where proname = 'rc_speaker_set') as no_overwrite,
      (select body like '%(s.consent or s.photo_url is not null)%' and body like '%speaker_on_event_page%' and body like '%and not s.consent and s.photo_url is null%' from fn where proname = 'rc_speaker_unset') as unset_safe,
      (select bool_and(body not like '%rc_participation%' and body not like '%public.people set%' and body not like '%rc_labels%') from fn) as nothing_else,
      (select bool_and(not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute')) from fn) as grants,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('event_speakers', 'rc_participation')) as pol
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when n = 2 and gates and never_public and checks and no_overwrite and unset_safe and nothing_else and grants then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '兩支新的函式都在', '2', n::text, case when n = 2 then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 兩支的門都是「管得了紀錄，或改得動那一場活動」', 'true', coalesce(gates, false)::text, case when gates then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 加的時候「放在對外頁」一律不勾，這一支沒有任何地方把它勾起來', 'true', coalesce(never_public, false)::text, case when never_public then 'PASS' else 'FAIL' end from t
  union all select 4, '被移除的人、沒有名字的人、滿 40 位都擋', 'true', coalesce(checks, false)::text, case when checks then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 那一場已經有他：只補空的主題，名字、照片、已經寫好的主題都不動', 'true', coalesce(no_overwrite, false)::text, case when no_overwrite then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 拿掉：已經放上對外頁或有照片的不讓拿，只刪還沒公開的那一筆', 'true', coalesce(unset_safe, false)::text, case when unset_safe then 'PASS' else 'FAIL' end from t
  union all select 7, '這兩支不碰出席紀錄、名單、標籤', 'true', coalesce(nothing_else, false)::text, case when nothing_else then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 沒登入叫不動，登入的人叫得動（門在函式裡）', 'true', coalesce(grants, false)::text, case when grants then 'PASS' else 'FAIL' end from t
  union all select 9, '（參考）講者與出席這兩張表的 RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
) x order by ord;
