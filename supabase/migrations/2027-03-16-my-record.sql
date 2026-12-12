-- ============================================================================
-- 2027-03-16 登入的人看自己那一份紀錄：標籤與參加過的活動
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 先跑後跑都不會壞：還沒跑的時候，/profile/ 只是少「你和 BT」那一塊，其他照常。
--
-- Paul 2026-12-11：「they're just going to show up like what our people databases is going to show up, but they're going to see their own records」
--
-- 這一支做的事：多一支 rc_my_record()。登入的人問，只回**他自己那一列**的：
--   labels：現在的標籤與年份。**BT 寫的補充說明（detail）不回**，那是寫給幹部看的。
--   events：他參加過、分享過的活動（草稿、還沒公開的不回；取消的、沒到的不回）。
--   kept：哪幾筆學校與工作是 BT 記的。那幾筆他補得了年份、拿不掉，畫面照這個決定畫不畫「拿掉」。
-- 只讀，不寫任何東西。沒有動任何一條 RLS 政策，沒有改任何一支原本的函式。
-- ============================================================================
begin;

create or replace function public.rc_my_record()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare v_uid uuid := auth.uid(); v_person uuid;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select id into v_person from public.people where profile_id = v_uid and forgotten_at is null limit 1;
  if v_person is null then return null; end if;
  return jsonb_build_object(
    'v', 1,
    'labels', coalesce((select jsonb_agg(jsonb_build_object('label', l->>'label', 'since', l->'since', 'until', l->'until', 'current', l->'current') order by n)
                          from jsonb_array_elements(public.rc_labels_of(v_person)) with ordinality x(l, n)), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('title_zh', e.title_zh, 'title_en', e.title_en, 'starts_at', e.starts_at, 'role', r.role) order by e.starts_at desc nulls last, e.id, r.role)
                          from (select x.event_id, x.role from public.rc_participation x where x.person_id = v_person and x.status in ('registered', 'attended')
                                union select s.event_id, 'speaker' from public.event_speakers s where s.person_id = v_person) r
                          join public.events e on e.id = r.event_id where e.status in ('published', 'archived')), '[]'::jsonb),
    'kept', jsonb_build_object(
      'schools', coalesce((select jsonb_agg(distinct k) from (
          select lower(btrim(s.school)) as k from public.rc_schools s where s.person_id = v_person and s.source not in ('self', 'outcome')
          union select lower(btrim(o.institution)) from public.rc_outcomes o   -- 從去向帶進來的：去向是 BT 記的才算
           where o.person_id = v_person and o.kind in ('enrolled', 'transferred', 'graduated') and o.visibility <> 'private' and btrim(coalesce(o.institution, '')) <> ''
             and (o.source is distinct from 'self' or o.kind = 'transferred')) x), '[]'::jsonb),
      'work', coalesce((select jsonb_agg(distinct lower(btrim(coalesce(o.institution, ''))) || '|' || lower(btrim(coalesce(o.title, ''))))
                          from public.rc_outcomes o where o.person_id = v_person and o.kind = 'working' and o.visibility <> 'private' and o.source is distinct from 'self'), '[]'::jsonb)));
end $$;
revoke all on function public.rc_my_record() from public, anon;
grant execute on function public.rc_my_record() to authenticated;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with f as (select prosrc as src, provolatile as vol, has_function_privilege('anon', oid, 'execute') as anon_x, has_function_privilege('authenticated', oid, 'execute') as auth_x
               from pg_proc where oid = 'public.rc_my_record()'::regprocedure),
  t as (select src like '%where profile_id = v_uid and forgotten_at is null%' as mine, src not like '%''detail''%' as quiet, vol = 's' as readonly, not anon_x as anon_out, auth_x as auth_in from f)
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是, case when mine and quiet and readonly and anon_out and auth_in then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 只回登入的人自己那一列', 'true', mine::text, case when mine then 'PASS' else 'FAIL' end from t
  union all select 2, '★ BT 寫的補充說明不回', 'true', quiet::text, case when quiet then 'PASS' else 'FAIL' end from t
  union all select 3, '只讀，不寫東西', 'true', readonly::text, case when readonly then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒登入的人叫不動', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 5, '登入的人叫得動', 'true', auth_in::text, case when auth_in then 'PASS' else 'FAIL' end from t
) x order by ord;
