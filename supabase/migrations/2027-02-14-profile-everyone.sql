-- 個人檔案：每個人都有的那一套題目搬進表單編輯器；國中、高中改成可以加、可以拿掉的一串　2027-02-14（寫於 2026-12-07）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，每一列都要是 PASS。
-- **接在 2027-02-13-profile-general.sql 後面跑**（順序照日期；上一支沒跑過的話先跑它）。
--
-- Paul 2026-12-07（上一支做完之後）：「can you make the general question also a personal link on databases, and it's just gonna take everybody…
--   I can get to edit it, and my teammate might be able to edit it in the future… for high school, middle school, university, I want them to be
--   like right now, you can add your school… they can add one, they can delete one… Same for their industry… take away topics」。
-- 問他三件事，他選的是：(1) 名字、聯絡方式、學校、工作留在寫死的那兩頁，其他搬成一套每個人都有、改得動的題目；
--   (2) 產業是可以勾好幾個；(3) 稱呼與家鄉、怎麼去念大學與獎學金、怎麼聯絡與怎麼認識 BT、語言與時間，四組都留在這一套。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
--   1. 一套題目可以「給每一個人」：rc_forms.for_labels 多一個值 everyone。有這個值的那一套，不看標籤，每一條個人連結都有。
--      rc_profile_sets_for（一個人該看到哪幾套）把這種排在最前面，所以它是「學經歷」後面的第一個分頁。
--   2. 新的一套「更多關於你」（固定 id b7a1c0de-0000-4000-8000-000000000006，中英都寫在同一題裡）：上一支加在那兩頁上的十格搬到這裡，
--      在「表單 → 個人連結」用原本的表單編輯器改。已經在了（不管改過沒有）就不動。「學生可以問你什麼」那一格拿掉了。
--   3. rc_profiles.more 換成第二版的形狀：middle（國中）與 high（高中）各一串，每一筆是學校的名字與畢業年。
--      rc_profile_more_norm 跟著改（只收這兩串，一串最多十筆）。大學照舊在 rc_outcomes（上一支加的國家留著）。
--      people.school（名單上那一格高中）照舊在：畫面每次存都把第一所高中送進那一格，名錄與篩選不用改。
--   4. 上一支那幾天有人填過的話，這一支把他填的搬過去：文字與選項搬進故事的答案（跟這一套題目同一個代號），
--      國中與高中畢業年搬進那兩串。「學生可以問你什麼」沒有地方搬，會拿掉（驗收表第 9 列印跑之前有幾個人填過）。
--   5. rc_profile_json 多回 more_v = 2：畫面看到 2 才畫那兩串，免得資料庫還是舊的、填了存不進去。
--   6. rc_public_profile_save：有題目的人照舊收那幾套；**另外**，畫面有送內建六題的鍵也收。
--      每個人都有「更多關於你」之後，沒有別套題目的人照舊有內建的六題（「你的故事」那一頁），以前的規矩是「有任何一套就不收內建的」。
--      其他一個字沒有改，滿 18 歲那一道門照抄。
--
-- 誰看得到什麼：
--   - **沒有新的表、沒有新的欄位、沒有動任何一條 RLS 政策。**
--   - 「更多關於你」的答案跟教授、mentor 那幾套一樣只有 BT 內部看得到：對外活動頁（public_event_extras）只讀給講者的那幾套（for_labels 有 speaker），這一支沒有動它。
--   - 誰改得動這一套題目跟其他幾套一樣（改得動紀錄的人）。
--
-- ⚠ 重跑順序：這一支重新定義了 rc_profile_sets_for（2027-02-09）、rc_profile_more_norm、rc_profile_json、rc_public_profile_save（2027-02-13）。
--   之後重跑那幾支的任何一支，要再跑一次這一支。後兩支是從 2027-02-13 那一支**一字不差抄過來**，只改上面講的那幾處。

begin;

-- 跑之前有幾個人填過上一支那幾格（給最後那張表印，搬完就是 0 了）。
-- 暫存表不跟著 commit 丟掉，因為最後那張驗收表是在 commit 之後才印的；這一次連線結束它就不見了。
drop table if exists _pg14;
create temp table _pg14 as
  select count(*) filter (where more ?| array['nickname','hometown','middle_school','hs_year','path','aid','aid_note','industry','languages','time','contact_pref','met_bt']) as had_old,
         count(*) filter (where more ? 'topics') as had_topics
    from public.rc_profiles;

-- ---------- 1. 一套題目可以給每一個人 ----------
alter table public.rc_forms drop constraint if exists rc_forms_for_labels_check;
alter table public.rc_forms add constraint rc_forms_for_labels_check check (for_labels <@ array['member', 'intern', 'student', 'mentee', 'mentor', 'speaker',
  'volunteer', 'organizer', 'professor', 'admission_officer', 'connection', 'everyone']);

create or replace function public.rc_profile_sets_for(p_person uuid, p_first uuid)
returns uuid[] language sql stable security definer
set search_path = public, pg_temp
as $$
  with codes as (
    select split_part(c, ':', 1) as label, c not like '%:past' as now_
      from jsonb_array_elements_text(public.rc_label_codes(p_person)) c
  ), pick as (
    -- 2027-02-14：給每一個人的那幾套（for_labels 有 everyone）排最前面，不看他有什麼標籤。
    select f.id, -1 as grp, 0 as old_, f.updated_at from public.rc_forms f
     where f.kind = 'profile' and f.status = 'open' and 'everyone' = any (f.for_labels)
    union all
    select f.id, 0, 0, f.updated_at from public.rc_forms f where f.id = p_first and f.kind = 'profile' and not ('everyone' = any (f.for_labels) and f.status = 'open')
    union all
    select f.id, 1, case when exists (select 1 from codes where codes.now_ and codes.label = any (f.for_labels)) then 0 else 1 end, f.updated_at
      from public.rc_forms f
     where f.kind = 'profile' and f.status = 'open' and f.id is distinct from p_first and not ('everyone' = any (f.for_labels))
       and exists (select 1 from codes where codes.label = any (f.for_labels))
  )
  select coalesce(array_agg(id order by grp, old_, updated_at desc, id), '{}'::uuid[]) from pick;
$$;
revoke all on function public.rc_profile_sets_for(uuid, uuid) from public, anon, authenticated;

-- ---------- 2. 「更多關於你」那一套 ----------
-- 固定的 id：已經在了（不管改過沒有）就不動，題目也不補。刪掉的話重跑會再出現，不要它就把它「關閉」。
-- 題目與選項中英寫在一起：一套題目只有一種語言，而這一套是每一個人都會看到的。
with ins as (
  insert into public.rc_forms (id, title, intro, kind, lang, status, anonymous, for_labels)
  values ('b7a1c0de-0000-4000-8000-000000000006', '更多關於你（每個人都有）',
          '謝謝你成為 BT 的一份子。我們越了解你走過的路，越能幫學生找到走過同一條路的人。每一題都可以不寫。 Thank you for being part of BT. The more we know about your path, the better we can point a student to someone who has walked it. Every question is optional.',
          'profile', 'zh', 'open', false, '{everyone}')
  on conflict (id) do nothing returning id
)
insert into public.rc_questions (form_id, ord, key, label, help, type, options)
select q.form_id::uuid, q.ord, q.key, q.label, q.help, q.type, q.options::text[]
  from (values
    ('b7a1c0de-0000-4000-8000-000000000006', 1, 'nickname', '怎麼稱呼你？ What should we call you?', '', 'short', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 2, 'hometown', '在台灣哪裡長大？ Where in Taiwan did you grow up?', '寫縣市就好，例如花蓮、台南。不是在台灣長大的，就寫你長大的地方。 A city or county is enough. If you grew up somewhere else, tell us where.', 'short', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 3, 'industry', '待過哪些產業？ Which industries have you worked in?', '可以選好幾個。 Tick all that apply.', 'multi', '{"科技與軟體 Technology and software","工程與製造 Engineering and manufacturing","金融 Finance","顧問 Consulting","醫療與生技 Healthcare and biotech","學術研究 Academia and research","教育 Education","法律 Law","政府與非營利 Government and non-profit","設計、藝術與媒體 Design, arts and media","行銷、業務與營運 Marketing, sales and operations","還在念書 Still a student","其他 Other"}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 4, 'path', '你是怎麼去念大學的？ How did you get to university?', '', 'single', '{"高中畢業直接申請 Applied straight from high school","先在台灣念大學，再轉學出去 Transferred from a university in Taiwan","先念社區大學再轉學 Community college, then transferred","先休息或工作一段時間才申請 Took time off or worked first","其他 Something else"}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 5, 'aid', '有沒有拿過獎學金或學費補助？ Did you receive a scholarship or financial aid?', '不想說可以跳過。學生最常問的就是錢從哪裡來。 Only if you are comfortable sharing. Paying for it is what students ask about most.', 'single', '{"有 Yes","沒有 No"}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 6, 'aid_note', '是哪一種獎學金或補助？ Which one, if you would like to say?', '例如學校給的全額獎學金、教育部的公費。 For example a full scholarship from the university, or a government grant.', 'short', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 7, 'languages', '可以用哪些語言跟學生聊？ Which languages are you comfortable helping students in?', '例如中文、英文、台語。 For example Mandarin, English, Taiwanese.', 'short', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 8, 'time', '一個月大概可以給多少時間？ Roughly how much time could you give in a month?', '選「現在沒辦法」也完全沒關係。 “None right now” is a perfectly good answer.', 'single', '{"現在沒辦法 None right now","大概 1 小時 About an hour","2 到 3 小時 Two to three hours","4 小時以上 Four hours or more"}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 9, 'contact_pref', '最方便怎麼聯絡你？ What is the best way to reach you?', '', 'single', '{"Email","電話 Phone","LINE","LinkedIn","Instagram"}'),
    ('b7a1c0de-0000-4000-8000-000000000006', 10, 'met_bt', '你是怎麼認識 BT 的？ How did you come to know BT?', '', 'short', '{}')
  ) q(form_id, ord, key, label, help, type, options)
 where q.form_id::uuid in (select id from ins);

-- ---------- 3. more 的第二版：國中與高中各一串 ----------
create or replace function public.rc_profile_more_norm(m jsonb)
returns jsonb language plpgsql immutable
set search_path = public, pg_temp
as $$
declare o jsonb := '{}'::jsonb; k text; it jsonb; rows jsonb; v text; y text; r jsonb;
begin
  if m is null or jsonb_typeof(m) <> 'object' then return o; end if;
  foreach k in array array['middle', 'high'] loop
    continue when not (m ? k);
    if jsonb_typeof(m->k) <> 'array' then raise exception 'bad_list' using errcode = 'P0001'; end if;
    if jsonb_array_length(m->k) > 10 then raise exception 'too_many_rows' using errcode = 'P0001'; end if;
    rows := '[]'::jsonb;
    for it in select * from jsonb_array_elements(m->k) loop
      v := btrim(coalesce(it->>'name', ''));
      continue when v = '';
      if char_length(v) > 120 then raise exception 'too_long:row' using errcode = 'P0001'; end if;
      y := btrim(coalesce(it->>'year', ''));
      if y <> '' and (y !~ '^\d{4}$' or y::int not between 1950 and 2100) then raise exception 'bad_year' using errcode = 'P0001'; end if;
      r := jsonb_build_object('name', v);
      if y <> '' then r := r || jsonb_build_object('year', y::int); end if;
      rows := rows || jsonb_build_array(r);
    end loop;
    if jsonb_array_length(rows) > 0 then o := o || jsonb_build_object(k, rows); end if;
  end loop;
  return o;
end $$;
revoke all on function public.rc_profile_more_norm(jsonb) from public, anon, authenticated;
comment on column public.rc_profiles.more is
  '他自己在 /profile/「學經歷」填的國中與高中（2027-02-14 起）：middle 與 high 各一串，每一筆是 name 與 year。只有 BT 內部看得到。收什麼由 rc_profile_more_norm 決定。';

-- ---------- 4. 上一支那幾天填過的搬過來 ----------
do $$
declare r record; q record; v text; m jsonb; st jsonb; sq jsonb;
  gid constant uuid := 'b7a1c0de-0000-4000-8000-000000000006';
  -- 上一支存的是選項的代號，這一套題目存的是選項的字
  map constant jsonb := '{"industry": {"tech": "科技與軟體 Technology and software", "engineering": "工程與製造 Engineering and manufacturing", "finance": "金融 Finance", "consulting": "顧問 Consulting", "healthcare": "醫療與生技 Healthcare and biotech", "research": "學術研究 Academia and research", "education": "教育 Education", "law": "法律 Law", "public": "政府與非營利 Government and non-profit", "media": "設計、藝術與媒體 Design, arts and media", "business": "行銷、業務與營運 Marketing, sales and operations", "student": "還在念書 Still a student", "other": "其他 Other"}, "path": {"direct": "高中畢業直接申請 Applied straight from high school", "transfer": "先在台灣念大學，再轉學出去 Transferred from a university in Taiwan", "cc": "先念社區大學再轉學 Community college, then transferred", "gap": "先休息或工作一段時間才申請 Took time off or worked first", "other": "其他 Something else"}, "aid": {"yes": "有 Yes", "no": "沒有 No"}, "time": {"none": "現在沒辦法 None right now", "1": "大概 1 小時 About an hour", "2_3": "2 到 3 小時 Two to three hours", "4_plus": "4 小時以上 Four hours or more"}, "contact_pref": {"email": "Email", "phone": "電話 Phone", "line": "LINE", "linkedin": "LinkedIn", "ig": "Instagram"}}';
begin
  for r in select pf.person_id, pf.more, pf.story, pf.story_q, pe.school
             from public.rc_profiles pf join public.people pe on pe.id = pf.person_id
            where pf.more ?| array['nickname','hometown','middle_school','hs_year','path','aid','aid_note','industry','languages','topics','time','contact_pref','met_bt'] loop
    st := coalesce(r.story, '{}'::jsonb); sq := coalesce(r.story_q, '{}'::jsonb);
    for q in select qq.* from public.rc_questions qq where qq.form_id = gid loop
      continue when q.key is null or st ? q.key or not (r.more ? q.key);
      v := case when map ? q.key then map->q.key->>(r.more->>q.key) else btrim(r.more->>q.key) end;
      continue when coalesce(v, '') = '' or (cardinality(q.options) > 0 and not (v = any (q.options)));
      st := st || jsonb_build_object(q.key, v);
      sq := sq || jsonb_build_object(q.key, jsonb_build_object('label', q.label, 'type', q.type, 'ord', q.ord, 'set', (select title from public.rc_forms where id = gid), 'form_id', gid));
    end loop;
    m := public.rc_profile_more_norm(r.more);
    if not (m ? 'middle') and btrim(coalesce(r.more->>'middle_school', '')) <> '' then
      m := m || jsonb_build_object('middle', jsonb_build_array(jsonb_build_object('name', left(btrim(r.more->>'middle_school'), 120))));
    end if;
    if not (m ? 'high') and coalesce(r.more->>'hs_year', '') ~ '^\d{4}$' and btrim(coalesce(r.school, '')) <> '' then
      m := m || jsonb_build_object('high', jsonb_build_array(jsonb_build_object('name', left(btrim(r.school), 120), 'year', (r.more->>'hs_year')::int)));
    end if;
    update public.rc_profiles set story = st, story_q = sq, more = m where person_id = r.person_id;
  end loop;
end $$;

-- ---------- 5. 一個人的檔案：多回 more_v ----------
create or replace function public.rc_profile_json(p_person uuid, p_internal boolean)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select jsonb_build_object('photo_url', pf.photo_url, 'city', pf.city, 'country', pf.country, 'job_title', pf.job_title, 'job_org', pf.job_org, 'field', pf.field,
                              'bio', pf.bio, 'story', pf.story, 'story_q', pf.story_q, 'offer_speak', pf.offer_speak, 'offer_mentor', pf.offer_mentor, 'contact_ok', pf.contact_ok,
                              'share_profile', pf.share_profile, 'share_story', pf.share_story, 'consent_at', pf.consent_at, 'done_at', pf.done_at, 'updated_at', pf.updated_at,
                              -- 2027-02-13：每個人都問的那幾格（小名、家鄉、國中、產業、可以問什麼…），一格一個鍵，見 rc_profile_more_norm。
                              'more', pf.more,
                              -- 2027-02-14：more 現在是第二版的形狀（國中與高中各一串）。畫面看到 2 才畫那兩串，舊的資料庫沒有這一格。
                              'more_v', 2)
           || case when p_internal then jsonb_build_object('rel_owner', pf.rel_owner, 'rel_owner_name', public.rc_person_name(pf.rel_owner),
                                                           'rel_last_contact', pf.rel_last_contact, 'rel_open', pf.rel_open, 'rel_note', pf.rel_note)
                   else '{}'::jsonb end
      from public.rc_profiles pf where pf.person_id = p_person),
    jsonb_build_object('photo_url', null, 'city', '', 'country', '', 'job_title', '', 'job_org', '', 'field', '', 'bio', '', 'story', '{}'::jsonb, 'story_q', '{}'::jsonb,
                       'offer_speak', false, 'offer_mentor', false, 'contact_ok', false, 'share_profile', false, 'share_story', false,
                       'consent_at', null, 'done_at', null, 'updated_at', null, 'more', '{}'::jsonb, 'more_v', 2)
      || case when p_internal then jsonb_build_object('rel_owner', null, 'rel_owner_name', null, 'rel_last_contact', null, 'rel_open', 'unknown', 'rel_note', '') else '{}'::jsonb end);
$$;
revoke all on function public.rc_profile_json(uuid, boolean) from public, anon, authenticated;

-- ---------- 4. 讀：每一所學校多回 country ----------
create or replace function public.rc_public_profile(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_person uuid := public.rc_link_person(p_token); pe public.people%rowtype;
begin
  if v_person is null then return null; end if;
  select * into pe from public.people where id = v_person;
  update public.rc_profile_links set opened_at = coalesce(opened_at, now()) where token = p_token;
  return jsonb_build_object(
    'person', jsonb_build_object('name_zh', pe.name_zh, 'name_en', pe.name_en, 'school', pe.school),
    'profile', public.rc_profile_json(v_person, false),
    'contacts', coalesce((select jsonb_object_agg(k.kind, k.value) from (
                   select distinct on (i.kind) i.kind, i.value from public.rc_identities i
                    where i.person_id = v_person and i.kind in ('email', 'phone', 'linkedin', 'ig', 'line', 'website')
                    -- 一種只回一個：他自己填的優先（換過 email 就看到新的那個），再來是登入用的，再來是最後加的。
                    order by i.kind, (i.source = 'self') desc, i.verified desc, i.id desc) k), '{}'::jsonb),
    'education', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'institution', o.institution, 'country', o.country, 'major', o.major, 'title', o.title, 'year', o.year)
                                            order by o.year nulls last, o.recorded_at)
                             from public.rc_outcomes o where o.person_id = v_person and o.kind in ('enrolled', 'graduated') and o.visibility <> 'private'), '[]'::jsonb),
    'career', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'institution', o.institution, 'title', coalesce(nullif(o.title, ''), o.note), 'year', o.year)
                                         order by o.year desc nulls last, o.recorded_at desc)
                          from public.rc_outcomes o where o.person_id = v_person and o.kind = 'working' and o.visibility <> 'private'), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('title_zh', e.title_zh, 'title_en', e.title_en, 'starts_at', e.starts_at) order by e.starts_at)
                          from public.event_speakers s join public.events e on e.id = s.event_id where s.person_id = v_person and e.status = 'published'), '[]'::jsonb),
    'expires_at', (select expires_at from public.rc_profile_links where token = p_token),
    -- 2027-02-12：這個人存的時候要不要勾「我已滿 18 歲」。畫面照這一格決定畫不畫那個勾；擋的是下面存的那一支。
    'need_adult', public.rc_needs_adult(v_person),
    -- 2027-01-26：這一條連結用哪一套故事題。null 是內建的六題（中英都有）。
    'set', public.rc_profile_set_json((select form_id from public.rc_profile_links where token = p_token)),
    -- 2027-02-09：一個人可以有好幾套（一個標籤一套，畫面上一套一個分頁）。這一條連結的那一套排第一，後面是他的標籤對到的每一套。
    -- 每一套多帶 for_labels，畫面拿它講這一套的答案會出現在哪裡。上面的 'set' 留著給還沒換版的舊畫面。
    'sets', coalesce((select jsonb_agg(public.rc_profile_set_json(x.id) || jsonb_build_object('for_labels', to_jsonb(f.for_labels)) order by x.n)
                        from unnest(public.rc_profile_sets_for(v_person, (select form_id from public.rc_profile_links where token = p_token))) with ordinality x(id, n)
                        join public.rc_forms f on f.id = x.id), '[]'::jsonb));
end $function$;
revoke all on function public.rc_profile_json(uuid, boolean) from public, anon, authenticated;

-- ---------- 6. 存：內建六題有送也收 ----------
create or replace function public.rc_public_profile_save(p_token text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_person uuid := public.rc_link_person(p_token); lk public.rc_profile_links%rowtype; pf jsonb := coalesce(p->'profile', '{}'::jsonb);
  st jsonb := coalesce(p->'story', '{}'::jsonb); ct jsonb := coalesce(p->'contacts', '{}'::jsonb);
  v_zh text := nullif(btrim(coalesce(p->>'name_zh', '')), ''); v_en text := nullif(btrim(coalesce(p->>'name_en', '')), '');
  v_story jsonb := '{}'::jsonb; k text; v text; it jsonb; v_keep uuid[] := '{}'; v_id uuid; v_year int; v_kind text; v_owner uuid; v_sp boolean; v_ss boolean;
  v_old_sp boolean; v_old_ss boolean; v_more jsonb;
  v_keys text[] := array['highschool', 'turning', 'hardest', 'decision', 'wish17', 'first_step']; v_q jsonb := '{}'::jsonb; v_set text; q public.rc_questions; v_forms uuid[];
begin
  if v_person is null then raise exception 'bad_link' using errcode = 'P0001'; end if;
  select * into lk from public.rc_profile_links where token = p_token for update;
  -- 一條連結一小時最多存 40 次（擋灌水，不擋真人）
  if lk.saves_from is null or lk.saves_from < now() - interval '1 hour' then
    update public.rc_profile_links set saves = 1, saves_from = now() where id = lk.id;
  elsif lk.saves >= 40 then raise exception 'too_many' using errcode = 'P0001';
  else update public.rc_profile_links set saves = saves + 1 where id = lk.id;
  end if;
  -- 2027-02-12（Paul：「only students need that」）：只有學員要勾。幹部、BT 的朋友、校友不用（rc_needs_adult）。
  if public.rc_needs_adult(v_person) and not coalesce((p->>'adult')::boolean, false) then raise exception 'adult_only' using errcode = 'P0001'; end if;
  if v_zh is null and v_en is null then raise exception 'need_name' using errcode = 'P0001'; end if;
  if char_length(coalesce(v_zh, '')) > 40 or char_length(coalesce(v_en, '')) > 80 then raise exception 'too_long:name' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p->>'school', ''))) > 120 then raise exception 'too_long:school' using errcode = 'P0001'; end if;
  foreach k in array array['city', 'country'] loop if char_length(btrim(coalesce(pf->>k, ''))) > 80 then raise exception 'too_long:%', k using errcode = 'P0001'; end if; end loop;
  foreach k in array array['job_title', 'job_org', 'field'] loop if char_length(btrim(coalesce(pf->>k, ''))) > 120 then raise exception 'too_long:%', k using errcode = 'P0001'; end if; end loop;
  if char_length(btrim(coalesce(pf->>'bio', ''))) > 600 then raise exception 'too_long:bio' using errcode = 'P0001'; end if;
  -- 2027-02-13：more 那一段先檢查（太長、年份不對在這裡就擋），下面有送這一段才整段換掉。2027-02-14 起裡面是國中與高中各一串。
  v_more := public.rc_profile_more_norm(p->'more');
  -- 2027-01-26：故事題照這一條連結的那一套。沒有（null，或那一套被刪了）就是內建的六題，跟以前一樣。
  -- 一套題目：每一題用代號當鍵（沒填代號就用題目的 id），答案照回饋表同一支 rc_norm_answer 檢查（選項、分數、長度、格式）。
  -- 這一套每一題的題目與題型抄一份進 story_q：題目之後被改了，已經寫的答案還是對著當時問的那一句。
  -- 必填交給前端（條件邏輯會讓題目藏起來，伺服器不重算，跟回饋表同一個理由）。
  -- 2027-02-09：不只這一條連結的那一套，他的標籤對到的每一套都收（rc_profile_sets_for，跟 rc_public_profile 回的 sets 同一份、同一個順序）。
  -- 兩套用同一個代號的題目算同一題，照排前面的那一套。**這一次沒送來的鍵不動**：還沒換版的舊畫面只送它那一套，別套寫過的不會被洗掉。
  v_forms := public.rc_profile_sets_for(v_person, lk.form_id);
  if cardinality(v_forms) > 0 then
    v_keys := '{}';
    for q in select qq.* from public.rc_questions qq join unnest(v_forms) with ordinality x(id, n) on x.id = qq.form_id
              where qq.type not in ('heading', 'text', 'page') order by x.n, qq.ord, qq.id loop
      k := coalesce(q.key, q.id::text);
      continue when k = any (v_keys) or not (st ? k);
      v_keys := v_keys || k;
      v := public.rc_norm_answer(q, st->k);
      if v <> '' then
        select title into v_set from public.rc_forms where id = q.form_id;
        v_story := v_story || jsonb_build_object(k, v);
        v_q := v_q || jsonb_build_object(k, jsonb_build_object('label', q.label, 'type', q.type, 'ord', q.ord, 'set', v_set, 'form_id', q.form_id));
      end if;
    end loop;
    -- 2027-02-14：每個人都有「更多關於你」那一套之後，沒有別套題目的人照舊有內建的六題（「你的故事」那一頁）。
    -- 畫面有送那六個鍵才收；那一套題目已經用掉的代號（例如 wish17、first_step）照那一套算，這裡不重複。
    foreach k in array array['highschool', 'turning', 'hardest', 'decision', 'wish17', 'first_step'] loop
      continue when k = any (v_keys) or not (st ? k);
      v := btrim(coalesce(st->>k, ''));
      if char_length(v) > 3000 then raise exception 'too_long:%', k using errcode = 'P0001'; end if;
      v_keys := v_keys || k;
      if v <> '' then v_story := v_story || jsonb_build_object(k, v); end if;
    end loop;
  else
    foreach k in array v_keys loop
      v := btrim(coalesce(st->>k, ''));
      if char_length(v) > 3000 then raise exception 'too_long:%', k using errcode = 'P0001'; end if;
      if v <> '' then v_story := v_story || jsonb_build_object(k, v); end if;
    end loop;
  end if;
  if jsonb_typeof(coalesce(p->'education', '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p->'career', '[]'::jsonb)) <> 'array' then raise exception 'bad_list' using errcode = 'P0001'; end if;
  if jsonb_array_length(coalesce(p->'education', '[]'::jsonb)) > 10 or jsonb_array_length(coalesce(p->'career', '[]'::jsonb)) > 10 then raise exception 'too_many_rows' using errcode = 'P0001'; end if;

  update public.people set name_zh = v_zh, name_en = v_en,
         school = case when p ? 'school' then nullif(btrim(coalesce(p->>'school', '')), '') else school end
   where id = v_person;

  -- 聯絡方式：一種一格。email 空的不動（BT 至少要有一條找得到他的路）；其他空的就是他要拿掉。
  -- 值已經在別人身上：不寫、不告訴他，記一筆給管的人。
  foreach k in array array['email', 'phone', 'linkedin', 'ig', 'line', 'website'] loop
    continue when not (ct ? k);
    begin v := public.rc_contact_norm(k, ct->>k);
    exception when others then
      if k = 'email' then raise exception 'bad_email' using errcode = 'P0001'; end if;
      raise exception 'too_long:%', k using errcode = 'P0001';
    end;
    if v is null then
      if k <> 'email' then delete from public.rc_identities where person_id = v_person and kind = k; end if;
      continue;
    end if;
    select person_id into v_owner from public.rc_identities where kind = k and lower(value) = lower(v);
    if v_owner is not null and v_owner <> v_person then
      perform public.rc_log_it('profile_contact_conflict', v_person, null, jsonb_build_object('kind', k));
      continue;
    end if;
    if k <> 'email' then delete from public.rc_identities where person_id = v_person and kind = k and lower(value) <> lower(v); end if;
    if v_owner is null then
      insert into public.rc_identities (person_id, kind, value, source) values (v_person, k, v, 'self') on conflict do nothing;
      if k = 'email' then update public.people set email = coalesce(email, v) where id = v_person; end if;
    end if;
  end loop;

  -- 學歷（enrolled、graduated）與經歷（working）。帶 id 的改那一列（要是他自己的），沒帶的加一列；這次沒送回來的就是他拿掉的。
  for it in select * from jsonb_array_elements(coalesce(p->'education', '[]'::jsonb)) union all
            select x || jsonb_build_object('kind', 'working') from jsonb_array_elements(coalesce(p->'career', '[]'::jsonb)) x loop
    v := btrim(coalesce(it->>'institution', ''));
    continue when v = '';
    if char_length(v) > 160 or char_length(btrim(coalesce(it->>'major', ''))) > 120 or char_length(btrim(coalesce(it->>'title', ''))) > 120
       or char_length(btrim(coalesce(it->>'country', ''))) > 80 then raise exception 'too_long:row' using errcode = 'P0001'; end if;
    v_kind := case when it->>'kind' in ('enrolled', 'graduated', 'working') then it->>'kind' else 'graduated' end;
    v_year := case when coalesce(it->>'year', '') ~ '^\d{4}$' and (it->>'year')::int between 1950 and 2100 then (it->>'year')::int end;
    v_id := null;
    if coalesce(it->>'id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into v_id from public.rc_outcomes where id = (it->>'id')::uuid and person_id = v_person and kind in ('enrolled', 'graduated', 'working') and visibility <> 'private';
    end if;
    if v_id is null then
      insert into public.rc_outcomes (person_id, kind, institution, country, major, title, year, source, visibility)
      values (v_person, v_kind, v, btrim(coalesce(it->>'country', '')), btrim(coalesce(it->>'major', '')), btrim(coalesce(it->>'title', '')), v_year, 'self', 'internal') returning id into v_id;
    else
      update public.rc_outcomes set kind = v_kind, institution = v, major = btrim(coalesce(it->>'major', '')), title = btrim(coalesce(it->>'title', '')), year = v_year,
             -- 學校在哪一個國家：這一列有送才換。BT 在後台填過的國家，不會因為舊畫面沒送就被洗掉。
             country = case when it ? 'country' then btrim(coalesce(it->>'country', '')) else country end where id = v_id;
    end if;
    v_keep := array_append(v_keep, v_id);
  end loop;
  if p ? 'education' then delete from public.rc_outcomes where person_id = v_person and kind in ('enrolled', 'graduated') and visibility <> 'private' and not (id = any (v_keep)); end if;
  if p ? 'career' then delete from public.rc_outcomes where person_id = v_person and kind = 'working' and visibility <> 'private' and not (id = any (v_keep)); end if;

  v_sp := coalesce((p->>'share_profile')::boolean, false); v_ss := coalesce((p->>'share_story')::boolean, false);
  insert into public.rc_profiles (person_id) values (v_person) on conflict (person_id) do nothing;
  select share_profile, share_story into v_old_sp, v_old_ss from public.rc_profiles where person_id = v_person;
  -- profile 與 story 兩段：這次有送那一段才整段換掉（跟學歷、經歷同一個規矩），沒送的那一段不動。
  -- 舉的手與同意每一次都照這次送的算：沒勾就是沒有，同意不會因為少送一個鍵就留著。
  update public.rc_profiles set
    city = case when p ? 'profile' then btrim(coalesce(pf->>'city', '')) else city end,
    country = case when p ? 'profile' then btrim(coalesce(pf->>'country', '')) else country end,
    job_title = case when p ? 'profile' then btrim(coalesce(pf->>'job_title', '')) else job_title end,
    job_org = case when p ? 'profile' then btrim(coalesce(pf->>'job_org', '')) else job_org end,
    field = case when p ? 'profile' then btrim(coalesce(pf->>'field', '')) else field end,
    bio = case when p ? 'profile' then btrim(coalesce(pf->>'bio', '')) else bio end,
    more = case when p ? 'more' then v_more else more end,
    -- 這一套的題目整段換掉（沒寫的那一題就是拿掉），別套留下來的答案不動：BT 換給他另一套題目，之前寫的不會不見。
    story = case when p ? 'story' then (coalesce(story, '{}'::jsonb) - v_keys) || v_story else story end,
    story_q = case when p ? 'story' then (coalesce(story_q, '{}'::jsonb) - v_keys) || v_q else story_q end,
    offer_speak = coalesce((p->>'offer_speak')::boolean, false), offer_mentor = coalesce((p->>'offer_mentor')::boolean, false),
    contact_ok = coalesce((p->>'contact_ok')::boolean, false), share_profile = v_sp, share_story = v_ss,
    consent_at = case when v_sp is distinct from v_old_sp or v_ss is distinct from v_old_ss or consent_at is null then now() else consent_at end,
    done_at = now(), updated_at = now()
   where person_id = v_person;
  update public.rc_profile_links set submitted_at = now() where id = lk.id;
  perform public.rc_log_it('profile_self', v_person, null, jsonb_build_object('share_profile', v_sp, 'share_story', v_ss));
  return jsonb_build_object('ok', true);
end $function$;

revoke all on function public.rc_public_profile_save(text, jsonb) from public;
grant execute on function public.rc_public_profile_save(text, jsonb) to anon, authenticated;

commit;

-- ============================================================================
-- 驗收
-- ============================================================================
with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body, p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('rc_profile_sets_for', 'rc_profile_more_norm', 'rc_profile_json', 'rc_public_profile_save', 'public_event_extras')),
  t as (select
      (select pg_get_constraintdef(oid) like '%everyone%' from pg_constraint where conname = 'rc_forms_for_labels_check') as chk_ok,
      (select body like '%''everyone'' = any (f.for_labels)%' and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'rc_profile_sets_for') as sets_ok,
      (select not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'rc_profile_more_norm') as norm_internal,
      (select public.rc_profile_more_norm('{"nickname":"Amy","hacker":"x","middle":[{"name":" A 國中 ","year":"2010","x":1},{"name":""}],"high":[{"name":"B 高中"}]}'::jsonb)
              = '{"middle":[{"name":"A 國中","year":2010}],"high":[{"name":"B 高中"}]}'::jsonb) as norm_ok,
      (select body like '%''more_v'', 2%' and not has_function_privilege('anon', oid, 'execute') from fn where proname = 'rc_profile_json') as json_ok,
      (select body like '%continue when k = any (v_keys) or not (st ? k);%v := btrim(coalesce(st->>k, ''''));%'
          and body like '%v_more := public.rc_profile_more_norm(p->''more'')%'
          and body like '%if public.rc_needs_adult(v_person) and not coalesce((p->>''adult'')::boolean, false) then raise exception ''adult_only''%' from fn where proname = 'rc_public_profile_save') as save_ok,
      (select coalesce(bool_and(body like '%''speaker'' = any (f.for_labels)%' and body not like '%everyone%'), true) from fn where proname = 'public_event_extras') as not_public,
      (select count(*) from public.rc_profiles where more ?| array['nickname','hometown','middle_school','hs_year','path','aid','aid_note','industry','languages','topics','time','contact_pref','met_bt']) as old_left,
      (select count(*) from public.rc_forms where kind = 'profile' and status = 'open' and 'everyone' = any (for_labels)) as general_n,
      (select had_old from _pg14) as had_old, (select had_topics from _pg14) as had_topics,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('people', 'rc_profiles', 'rc_profile_links', 'rc_forms', 'rc_questions')) as pol
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when chk_ok and sets_ok and norm_internal and norm_ok and json_ok and save_ok and not_public and old_left = 0 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '一套題目可以給每一個人（for_labels 收得了 everyone）', 'true', coalesce(chk_ok::text, '（沒有那一條檢查）'), case when chk_ok then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 一個人該看到哪幾套：給每一個人的排最前面；那一支前端叫不到', 'true', coalesce(sets_ok::text, '（函式不在）'), case when sets_ok then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 檢查那一支前端叫不到', 'true', coalesce(norm_internal::text, '（函式不在）'), case when norm_internal then 'PASS' else 'FAIL' end from t
  union all select 4, '★ more 只收國中與高中那兩串，別的鍵都丟掉', 'true', coalesce(norm_ok::text, '（函式不在）'), case when norm_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '一個人的檔案多回 more_v = 2', 'true', coalesce(json_ok::text, '（函式不在）'), case when json_ok then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 存的那一支：內建六題有送才收；more 先過檢查；滿 18 歲那一道門還在', 'true', coalesce(save_ok::text, '（函式不在）'), case when save_ok then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 對外活動頁那一支照舊只讀給講者的那幾套', 'true', not_public::text, case when not_public then 'PASS' else 'FAIL' end from t
  union all select 8, '上一支那幾格都搬完了（more 裡沒有舊的鍵）', '0', old_left::text, case when old_left = 0 then 'PASS' else 'FAIL' end from t
  union all select 9, '（參考）跑之前有幾個人填過上一支那幾格／其中幾個人勾過「學生可以問你什麼」（那一格拿掉了）', '（看一眼就好）', had_old::text || ' / ' || had_topics::text, 'PASS' from t
  union all select 10, '（參考）開放中、給每一個人的題目有幾套（應該是 1；0 是被關掉或刪掉了）', '1', general_n::text, 'PASS' from t
  union all select 11, '（參考）這五張表的 RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
  order by 1;
