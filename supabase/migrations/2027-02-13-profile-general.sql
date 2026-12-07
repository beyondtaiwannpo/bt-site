-- 個人檔案：每個人都問的那幾格多十三格　2027-02-13（寫於 2026-12-07）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，每一列都要是 PASS。
-- **接在 2027-02-12-profile-for-members.sql 後面跑**（順序照日期）。
--
-- Paul 2026-12-07：「everybody who has a personal link is going to get a general list of questions that basically gets every information
--   out of them, including their names, their academic experiences, their middle school, high school, colleges… their work position,
--   company that they worked in, their contacts」。看過要加哪幾格、要動資料庫，回「Yes, build it」。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
-- /profile/（個人連結那一頁）前兩個分頁「關於我」「學經歷」是每個人都有的，寫在程式裡，不是表單。這一支讓那兩頁多收幾格：
--   關於我：怎麼稱呼你、產業、可以用哪些語言幫學生、可以問你什麼（多選）、一個月大概有多少時間、最方便怎麼聯絡、怎麼認識 BT 的。
--   學經歷：在台灣哪裡長大、國中、高中畢業年、每一所大學在哪個國家、怎麼去念的（高中直接申請、轉學、社區大學…）、有沒有拿獎學金或補助。
--
--   1. rc_profiles 多一欄 more（jsonb，預設空的）：上面那幾格一格一個鍵。**只多這一欄，既有的資料一列都不改。**
--   2. rc_profile_more_norm(內容)（新的，前端叫不到）：只收認得的鍵。文字照上限擋，選項要在清單裡（不在的當成沒填），
--      「可以問你什麼」只留清單裡有的。要加一格或加一個選項：改這一支，再改 profile/src/ui.js 的 MORE。
--   3. rc_profile_json：多回 more。後台一個人的頁面（rc_person）是叫這一支拿的，所以不用另外改就看得到。
--   4. rc_public_profile：每一所學校多回 country（rc_outcomes 本來就有這一欄，以前沒回）。其他一個字沒有改。
--   5. rc_public_profile_save：收 more（有送這一段才整段換掉，跟 profile 那一段同一個規矩）、每一所學校收 country（這一列有送才換）。
--      其他一個字沒有改。
--
-- 誰看得到什麼：
--   - **沒有新的表、沒有動任何一條 RLS 政策。** rc_profiles 照舊沒有政策、不發權限，讀寫只走函式。
--   - 新的這幾格**只有 BT 內部管紀錄的人看得到**（後台一個人的頁面），沒有任何一條對外的路會讀 more：
--     對外活動頁（public_event_extras）、團隊頁、校友頁都不讀它。
--   - 拿連結的人照舊只讀得到、改得到自己的那一份。
--
-- ⚠ 重跑順序：這一支重新定義了 rc_profile_json（2027-01-26）、rc_public_profile、rc_public_profile_save（2027-02-12）。
--   之後重跑那幾支的任何一支，要再跑一次這一支。三支都是從那幾支**一字不差抄過來**，只改上面講的那幾處。

begin;

-- ---------- 1. 多一欄 ----------
alter table public.rc_profiles add column if not exists more jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'rc_profiles_more_object') then
    alter table public.rc_profiles add constraint rc_profiles_more_object check (jsonb_typeof(more) = 'object');
  end if;
end $$;
comment on column public.rc_profiles.more is
  '每個人都問的那幾格（2027-02-13）：nickname、hometown、middle_school、hs_year、path、aid、aid_note、industry、languages、topics、time、contact_pref、met_bt。他自己在 /profile/ 填的，只有 BT 內部看得到。收什麼由 rc_profile_more_norm 決定。';

-- ---------- 2. 只收認得的鍵 ----------
create or replace function public.rc_profile_more_norm(m jsonb)
returns jsonb language plpgsql immutable
set search_path = public, pg_temp
as $$
declare
  o jsonb := '{}'::jsonb; k text; v text; t jsonb;
  -- 文字那幾格與上限（跟 profile/src/ui.js 的 LIMITS 同一組數字）
  lim constant jsonb := '{"nickname":60,"hometown":80,"middle_school":120,"languages":160,"met_bt":300,"aid_note":300}';
  -- 單選那幾格與選項（跟 profile/src/ui.js 的 MORE 同一份）
  ch constant jsonb := '{"path":["direct","transfer","cc","gap","other"],
    "aid":["yes","no"],
    "industry":["tech","engineering","finance","consulting","healthcare","research","education","law","public","media","business","student","other"],
    "time":["none","1","2_3","4_plus"],
    "contact_pref":["email","phone","line","linkedin","ig"]}';
  topics constant text[] := array['schools','essays','tests','aid','major','interviews','visa','life','internships','career','grad'];
begin
  if m is null or jsonb_typeof(m) <> 'object' then return o; end if;
  for k in select jsonb_object_keys(lim) loop
    v := btrim(coalesce(m->>k, ''));
    if char_length(v) > (lim->>k)::int then raise exception 'too_long:more.%', k using errcode = 'P0001'; end if;
    if v <> '' then o := o || jsonb_build_object(k, v); end if;
  end loop;
  v := btrim(coalesce(m->>'hs_year', ''));
  if v <> '' then
    if v !~ '^\d{4}$' or v::int not between 1950 and 2100 then raise exception 'bad_year' using errcode = 'P0001'; end if;
    o := o || jsonb_build_object('hs_year', v::int);
  end if;
  for k in select jsonb_object_keys(ch) loop
    v := coalesce(m->>k, '');
    if v <> '' and (ch->k) ? v then o := o || jsonb_build_object(k, v); end if;
  end loop;
  if jsonb_typeof(m->'topics') = 'array' then
    select jsonb_agg(d.x order by array_position(topics, d.x)) into t
      from (select distinct x from jsonb_array_elements_text(m->'topics') x where x = any (topics)) d;
    if t is not null then o := o || jsonb_build_object('topics', t); end if;
  end if;
  return o;
end $$;
revoke all on function public.rc_profile_more_norm(jsonb) from public, anon, authenticated;

-- ---------- 3. 一個人的檔案：多回 more ----------
create or replace function public.rc_profile_json(p_person uuid, p_internal boolean)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select jsonb_build_object('photo_url', pf.photo_url, 'city', pf.city, 'country', pf.country, 'job_title', pf.job_title, 'job_org', pf.job_org, 'field', pf.field,
                              'bio', pf.bio, 'story', pf.story, 'story_q', pf.story_q, 'offer_speak', pf.offer_speak, 'offer_mentor', pf.offer_mentor, 'contact_ok', pf.contact_ok,
                              'share_profile', pf.share_profile, 'share_story', pf.share_story, 'consent_at', pf.consent_at, 'done_at', pf.done_at, 'updated_at', pf.updated_at,
                              -- 2027-02-13：每個人都問的那幾格（小名、家鄉、國中、產業、可以問什麼…），一格一個鍵，見 rc_profile_more_norm。
                              'more', pf.more)
           || case when p_internal then jsonb_build_object('rel_owner', pf.rel_owner, 'rel_owner_name', public.rc_person_name(pf.rel_owner),
                                                           'rel_last_contact', pf.rel_last_contact, 'rel_open', pf.rel_open, 'rel_note', pf.rel_note)
                   else '{}'::jsonb end
      from public.rc_profiles pf where pf.person_id = p_person),
    jsonb_build_object('photo_url', null, 'city', '', 'country', '', 'job_title', '', 'job_org', '', 'field', '', 'bio', '', 'story', '{}'::jsonb, 'story_q', '{}'::jsonb,
                       'offer_speak', false, 'offer_mentor', false, 'contact_ok', false, 'share_profile', false, 'share_story', false,
                       'consent_at', null, 'done_at', null, 'updated_at', null, 'more', '{}'::jsonb)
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

-- ---------- 5. 存：收 more，每一所學校收 country ----------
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
  -- 2027-02-13：每個人都問的那幾格。先檢查（太長、年份不對在這裡就擋），下面有送這一段才整段換掉。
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

-- 都是 create or replace，原本誰叫得到照舊（重跑也不會變）；這裡再寫一次，免得哪一天有人從頭建。
revoke all on function public.rc_public_profile(text) from public;
grant execute on function public.rc_public_profile(text) to anon, authenticated;
revoke all on function public.rc_public_profile_save(text, jsonb) from public;
grant execute on function public.rc_public_profile_save(text, jsonb) to anon, authenticated;

commit;

-- ============================================================================
-- 驗收
-- ============================================================================
with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body, p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('rc_profile_more_norm', 'rc_profile_json', 'rc_public_profile', 'rc_public_profile_save', 'public_event_extras')),
  t as (select
      (select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'rc_profiles' and column_name = 'more' and data_type = 'jsonb') as col_ok,
      (select not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'rc_profile_more_norm') as norm_internal,
      (select public.rc_profile_more_norm('{"nickname":" Amy ","hacker":"x","industry":"nope","path":"cc","topics":["essays","zzz","aid","essays"],"hs_year":"2015"}'::jsonb)
              = '{"nickname":"Amy","path":"cc","topics":["essays","aid"],"hs_year":2015}'::jsonb) as norm_ok,
      (select body like '%''more'', pf.more%' and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'rc_profile_json') as json_ok,
      (select body like '%''country'', o.country, ''major''%' and body like '%''need_adult'', public.rc_needs_adult(v_person)%' and has_function_privilege('anon', oid, 'execute') from fn where proname = 'rc_public_profile') as read_ok,
      (select body like '%v_more := public.rc_profile_more_norm(p->''more'')%' and body like '%more = case when p ? ''more'' then v_more else more end%'
          and body like '%country = case when it ? ''country''%'
          and body like '%if public.rc_needs_adult(v_person) and not coalesce((p->>''adult'')::boolean, false) then raise exception ''adult_only''%' from fn where proname = 'rc_public_profile_save') as save_ok,
      (select coalesce(bool_and(body not like '%more%'), true) from fn where proname = 'public_event_extras') as not_public,
      (select has_table_privilege('anon', 'public.rc_profiles', 'select') or has_table_privilege('authenticated', 'public.rc_profiles', 'select')) as tbl_open,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('people', 'rc_profiles', 'rc_profile_links', 'rc_outcomes', 'rc_identities')) as pol,
      (select count(*) from public.rc_profiles where more <> '{}'::jsonb) as filled
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when col_ok and norm_internal and norm_ok and json_ok and read_ok and save_ok and not_public and not tbl_open then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, 'rc_profiles 多了 more 那一欄', 'true', col_ok::text, case when col_ok then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 檢查那一支前端叫不到', 'true', coalesce(norm_internal::text, '（函式不在）'), case when norm_internal then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 只收認得的鍵：不認得的鍵、不在清單裡的選項都丟掉', 'true', coalesce(norm_ok::text, '（函式不在）'), case when norm_ok then 'PASS' else 'FAIL' end from t
  union all select 4, '一個人的檔案多回 more；那一支照舊前端叫不到', 'true', coalesce(json_ok::text, '（函式不在）'), case when json_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '讀的那一支：學校多回國家，其他照舊', 'true', coalesce(read_ok::text, '（函式不在）'), case when read_ok then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 存的那一支：more 先過檢查才存；國家有送才換；滿 18 歲那一道門還在', 'true', coalesce(save_ok::text, '（函式不在）'), case when save_ok then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 對外活動頁那一支不讀 more', 'true', not_public::text, case when not_public then 'PASS' else 'FAIL' end from t
  union all select 8, '★ rc_profiles 這張表照舊誰都不能直接讀', 'false', tbl_open::text, case when not tbl_open then 'PASS' else 'FAIL' end from t
  union all select 9, '（參考）這五張表的 RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
  union all select 10, '（參考）已經有人填了新那幾格的人數（第一次跑是 0）', '（看一眼就好）', filled::text, 'PASS' from t
  order by 1;
