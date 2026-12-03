-- 講者卡與名單都沒有照片，就用他帳號上的大頭照（2026-12-03）。
--
-- Paul 的原話（貼著對外活動頁 Overseas Unpacked 的講者那一塊，Vicky、Eva、Paul 三位只有第一個字）：
--   「Why is my avatar still not showing at the events page? Also, Vicky and Eva, I uploaded their picture and I saw I fixed this, but it's not fixed.」
--
-- 從外面（沒登入）叫正式站的 public_event_extras('overseas-unpacked')，那三位回的 photo_url 都是空的。
-- 對外頁只畫資料庫回的那一張，所以問題在資料庫回什麼，不在畫面。
--
-- 原因：
--   - Paul 的照片是帳號上的大頭照（設定頁放的，存在 profiles.avatar，是一段 data:image 網址）。
--     對外的活動頁只認兩個地方：講者卡自己的照片、名單（rc_profiles.photo_url）的照片。
--     2027-02-07 那一支讓紀錄那一頁畫得出帳號的大頭照，但刻意沒有接到對外頁，所以活動頁上沒有。
--     Paul 2026-12-02 定的規則是「放了大頭照就是願意公開」，所以這一支把它接上。
--   - Vicky 與 Eva 從外面看不出是哪一種，最後那張表會一位一位寫出來（見下面「跑完看哪裡」）。可能的原因：
--     2027-01-14 那一支沒有在正式站跑過（這一支會把那一格一起寫回去，所以跑完就好了）；
--     講者卡沒有連到名單裡的人（當初直接打字加的）；照片放在帳號上而不是名單（這一支會補上）。
--
-- 這一支做什麼：
--   1. public_event_extras() 重寫一次，只改照片那一格：講者卡自己的 → 名單的 → 帳號的大頭照，第一個有的贏。
--   2. event_speakers_list()（後台讀講者的那一支）的 people_photo 也照同樣的順序，後台畫得出對外頁會出現的那一張。
--
-- 誰看得到什麼，改了的只有一件，講清楚：
--   - **帳號上的大頭照，會跟著「放在對外頁」的講者出現在對外的活動頁上。** 只有同時符合這幾件的人：
--     是某一場上架活動的講者、那一位勾了「放在對外頁」、講者卡連到名單裡的他、名單那一列連到他的帳號、
--     卡上與名單都沒有照片、帳號是幹部、校友或 BT 的朋友。學員與實習生的大頭照照舊不對外（跟 rc_person_avatar 同一條）。
--   - 照片的網址只收 https 或 data:image 的 jpeg、png、webp，其他的一律不回。
--   - 職稱與故事照舊要本人同意，那兩道門一個字都沒改。沒勾「放在對外頁」的講者照舊整位不回；沒上架的活動照舊什麼都不回；被移除的人不帶照片。
--   - 對外那一支回的鍵沒有多：name、subject、school、photo_url，加上本人同意的 job、story。
--   - 後台那一支的門沒變（改得了那場活動），people_photo 照舊只在那一位已經對外、或看的人讀得到名單的時候回。
--   - 沒有新的表、沒有新的欄位、沒有動 RLS、沒有動 Storage、不改任何一列資料。
--
-- 可以重跑。跑完看最後那張表：前面每一列都要是 PASS；最後幾列是 INFO，
--   「還是沒有照片」的每一位會各印一列，寫他是哪一場、叫什麼、為什麼沒有照片、要去哪裡補。
-- ⚠ 之後如果重跑 2027-01-14、2027-01-07、2027-01-05 或 2027-01-02 那幾支，要再跑一次這一支，不然照片那一格會被換回舊的版本。

begin;

-- ---------- 1. 對外：一場活動的照片、講者、報名類型、地圖連結 ----------
-- 跟 2027-01-14-speaker-people-photo.sql 那一版只差 photo_url 那一格多一層帳號的大頭照。
create or replace function public.public_event_extras(p_slug text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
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
                                                          'story', case when pf.share_story then nullif(coalesce((select jsonb_object_agg(k.key, btrim(k.value)) from jsonb_each_text(pf.story) k
                                                                                                                    where k.key in ('highschool', 'turning', 'hardest', 'decision', 'wish17', 'first_step') and btrim(k.value) <> ''), '{}'::jsonb), '{}'::jsonb) end))
                                                          from rc_profiles pf join people pe on pe.id = pf.person_id
                                                         where pf.person_id = s.person_id and pe.forgotten_at is null), '{}'::jsonb)
                                           order by s.sort, s.created_at, s.id)
                            from event_speakers s where s.event_id = e.id and s.consent), '[]'::jsonb),
    'tickets', public.event_tickets_public(e.id),
    'map_url', e.map_url)
    from events e
   where e.slug = p_slug and e.status = 'published';
$$;
revoke all on function public.public_event_extras(text) from public;
grant execute on function public.public_event_extras(text) to anon, authenticated;

-- ---------- 2. 後台：讀這一場的講者（含還沒放在對外頁的）----------
-- 跟 2027-01-14 那一版只差 people_photo 多一層帳號的大頭照；回的時機（那一位已經對外，或看的人讀得到名單）沒變。
create or replace function public.event_speakers_list(p_event uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare e record; v_view boolean;
begin
  select * into e from events where id = p_event;
  if e.id is null then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  if not public.can_edit(e.workspace_id) then raise exception 'not_event_editor' using errcode = 'P0001'; end if;
  v_view := public.rc_can_view();
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'person_id', s.person_id, 'display_name', s.display_name, 'subject', s.subject,
                                                       'school', s.school, 'photo_url', s.photo_url, 'consent', s.consent, 'sort', s.sort,
                                                       'people_photo', case when s.consent or v_view then coalesce(
                                                          (select ph.photo_url from rc_profiles ph join people pp on pp.id = ph.person_id
                                                            where ph.person_id = s.person_id and pp.forgotten_at is null and ph.photo_url ~ '^https://'),
                                                          (select pr.avatar from people pa join profiles pr on pr.id = pa.profile_id
                                                            where pa.id = s.person_id and pa.forgotten_at is null and pr.role in ('cadre', 'alumni', 'connection')
                                                              and pr.avatar ~ '^(https://|data:image/(jpeg|png|webp);base64,)')) end)
                                    order by s.sort, s.created_at, s.id)
                     from event_speakers s where s.event_id = p_event), '[]'::jsonb);
end $$;
revoke all on function public.event_speakers_list(uuid) from public, anon;
grant execute on function public.event_speakers_list(uuid) to authenticated;

commit;

-- ---------- 驗收 ----------
select ord, 項目, 應該是, 實際是, 結果 from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  pub as (select e.id as event_id, sp.v, sp.i
            from public.events e, jsonb_array_elements(coalesce(public.public_event_extras(e.slug)->'speakers', '[]'::jsonb)) with ordinality sp(v, i)
           where e.status = 'published'),
  shown as (select s.event_id, e.title_zh, e.title_en, s.display_name, s.person_id, s.photo_url as card,
                   row_number() over (partition by s.event_id order by s.sort, s.created_at, s.id) as i,
                   pp.id as pid, pp.forgotten_at, pp.profile_id, ph.photo_url as ppl, pr.role, pr.avatar,
                   case when pp.forgotten_at is null and ph.photo_url ~ '^https://' then ph.photo_url end as ppl_ok,
                   case when pp.forgotten_at is null and pr.role in ('cadre', 'alumni', 'connection')
                         and pr.avatar ~ '^(https://|data:image/(jpeg|png|webp);base64,)' then pr.avatar end as acct_ok
              from public.event_speakers s join public.events e on e.id = s.event_id
              left join public.people pp on pp.id = s.person_id
              left join public.rc_profiles ph on ph.person_id = s.person_id
              left join public.profiles pr on pr.id = pp.profile_id
             where e.status = 'published' and s.consent),
  t as (
    select
      (select body like '%''photo_url'', coalesce(s.photo_url,%from rc_profiles ph join people pp on pp.id = ph.person_id%ph.photo_url ~ ''^https://''),%from people pa join profiles pr on pr.id = pa.profile_id%'
         from fn where proname = 'public_event_extras') as order_ok,
      (select body like '%where pa.id = s.person_id and pa.forgotten_at is null and pr.role in (''cadre'', ''alumni'', ''connection'')%'
              and body like '%and pr.avatar ~ ''^(https://|data:image/(jpeg|png|webp);base64,)'')))%' from fn where proname = 'public_event_extras') as acct_gate,
      (select body like '%from event_speakers s where s.event_id = e.id and s.consent)%' and body like '%where e.slug = p_slug and e.status = ''published''%'
         from fn where proname = 'public_event_extras') as old_gates,
      (select body like '%case when pf.share_profile then%' and body like '%case when pf.share_story then%'
              and body like '%where pf.person_id = s.person_id and pe.forgotten_at is null%' from fn where proname = 'public_event_extras') as consent_gates,
      (select count(*)::int from pub, jsonb_object_keys(pub.v) k where k not in ('name', 'subject', 'school', 'photo_url', 'job', 'story')) as extra_keys,
      (select body like '%if not public.can_edit(e.workspace_id) then raise exception ''not_event_editor''%'
              and body like '%''people_photo'', case when s.consent or v_view then coalesce(%' and body like '%v_view := public.rc_can_view();%'
              and body like '%where pa.id = s.person_id and pa.forgotten_at is null and pr.role in (''cadre'', ''alumni'', ''connection'')%'
         from fn where proname = 'event_speakers_list') as list_ok,
      (select has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'public_event_extras')
        and (select not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'event_speakers_list') as grants_ok,
      (select count(*)::int from shown sh left join pub on pub.event_id = sh.event_id and pub.i = sh.i
        where pub.v is null or (pub.v->>'photo_url') is distinct from coalesce(sh.card, sh.ppl_ok, sh.acct_ok)) as mismatches,
      (select count(*)::int from pub) = (select count(*)::int from shown) as same_count,
      (select count(*)::int from shown where card is null and ppl_ok is not null) as from_people,
      (select count(*)::int from shown where card is null and ppl_ok is null and acct_ok is not null) as from_account
  ),
  why as (
    select row_number() over (order by title_zh, i) as n, coalesce(nullif(title_zh, ''), title_en) || '：' || coalesce(display_name, '') as who,
      case
        when person_id is null then '講者卡沒有連到名單裡的人（當初直接打字加的）。到後台這一場的講者，打開這一位，連到名單裡的他；或在講者卡上傳一張'
        when pid is null or forgotten_at is not null then '連到的那個人已經從名單移除了。在講者卡上傳一張'
        when ppl is not null then '名單裡的照片網址不是 https，對外頁不收。到紀錄裡他那一頁重新放一張'
        when profile_id is null then '名單裡沒有照片，也沒有連到帳號。到紀錄裡他那一頁放一張，或在講者卡上傳一張'
        when role not in ('cadre', 'alumni', 'connection') then '帳號是學員或實習生，大頭照不對外。到紀錄裡他那一頁放一張，或在講者卡上傳一張'
        when avatar is null or avatar = '' then '名單與帳號都沒有照片。到紀錄裡他那一頁放一張，或請他在設定頁放大頭照'
        else '帳號上的照片格式不收（只收 https 或 jpeg、png、webp）。到紀錄裡他那一頁放一張'
      end as reason
      from shown where card is null and ppl_ok is null and acct_ok is null
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when order_ok and acct_gate and old_gates and consent_gates and extra_keys = 0 and list_ok and grants_ok and mismatches = 0 and same_count then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 對外：照片的順序是講者卡、名單、帳號的大頭照，第一個有的贏', 'true', coalesce(order_ok, false)::text, case when order_ok then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 帳號的大頭照只認連到的那個人、被移除的不帶、只收幹部校友朋友、只收 https 或 data:image', 'true', coalesce(acct_gate, false)::text, case when acct_gate then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 照舊只回放在對外頁的講者、只回上架的活動', 'true', coalesce(old_gates, false)::text, case when old_gates then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 職稱與故事照舊要本人同意（那兩道門沒有動）', 'true', coalesce(consent_gates, false)::text, case when consent_gates then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 對外回的鍵沒有多（沒有 id、person_id、email）', '0', extra_keys::text, case when extra_keys = 0 then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 後台那一支的門沒變，people_photo 照同樣的順序', 'true', coalesce(list_ok, false)::text, case when list_ok then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 沒登入的人只叫得到對外那一支', 'true', coalesce(grants_ok, false)::text, case when grants_ok then 'PASS' else 'FAIL' end from t
  union all select 8, '現在每一位對外的講者，回的照片都對得上「卡上、名單、帳號」那個順序（對不上的列數）', '0', mismatches::text, case when mismatches = 0 and same_count then 'PASS' else 'FAIL' end from t
  union all select 9, '（數字）照片從名單來的對外講者', '', from_people::text, 'INFO' from t
  union all select 10, '（數字）照片從帳號的大頭照來的對外講者', '', from_account::text, 'INFO' from t
  union all select 10 + n::int, '還是沒有照片：' || who, '', reason, 'INFO' from why
) x order by ord;
