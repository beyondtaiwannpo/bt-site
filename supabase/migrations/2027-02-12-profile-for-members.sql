-- 幹部也用 /profile/ 那一頁；「我已滿 18 歲」只有學員要勾　2027-02-12（寫於 2026-12-04）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，每一列都要是 PASS。
-- **接在 2027-02-11-account-follows-roles.sql 後面跑**（順序照日期）。
--
-- Paul 2026-12-04：看過做法（幹部用同一頁個人檔案、多一個「幹部」分頁；設定頁只留帳號的事）回「Good. Build everything.」
-- 問到「那一頁每一次儲存都要勾我已滿 18 歲，而幹部裡有高中生，幹部要不要免勾」，他回：
--   「yes only students need that」
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
--   1. rc_needs_adult(人)（新的，前端叫不到）：這個人存個人檔案的時候要不要勾「我已滿 18 歲」。
--        幹部（帳號是幹部，或這一屆有職位）→ 不用。
--        名單上勾著「現在還在念高中」、帳號是學員、或紀錄裡有「學員」或「Mentee」標籤的人 → 要。
--        其他人（BT 的朋友、校友、講者、教授、招生官）→ 不用。
--      「學員」「Mentee」標籤看的是有沒有過，不看現在還是不是：名單上的種類標錯的時候（一位高中生被標成來賓），
--      這是最後一道會問他年紀的地方，所以寧可多問。
--   2. rc_public_profile(連結)：多回一格 need_adult，畫面照它決定畫不畫那個勾。其他一個字沒有改。
--   3. rc_public_profile_save(連結, 內容)：要勾的人沒勾才擋（adult_only）。以前每一個人每一次都擋。其他一個字沒有改。
--   4. rc_my_profile_link()（登入的人跟資料庫要自己的那一條）：
--        幹部不再被擋（以前是 not_for_cadre，被送回設定頁）。
--        「還在念高中的學員沒有這一頁」那一道門照舊，**只是幹部不過這一道門**。
--        校友不用 BT 先給過連結（以前要）。學員與實習生照舊要 BT 給過連結才有。
--   5. rc_my_profile()（設定頁那八格）：page 那一格對幹部是 true，對不是在學高中生的校友是 true。
--      設定頁看到 true 就不再問那八格（同一份資料在 /profile/ 的「關於我」），換成一條到那一頁的路。
--
-- 誰看得到什麼，改了的與沒改的：
--   - **沒有新的表、沒有新的欄位、沒有動任何一條 RLS 政策。這一支跑的時候不改任何一列資料。**
--   - 對外看得到什麼沒有改：講者的答案照舊要他自己勾同意引用、那一場的講者卡勾了放在對外頁才出現；團隊頁照舊要他自己勾、Co-President 核可。
--   - 改的是「誰填得了」：幹部（含高中生幹部）現在開得了 /profile/，看得到那一頁上的五個同意勾。
--     那五個勾沒有一個是預先勾好的。
--   - 還在念高中、又不是幹部的人，照舊開不了這一頁，BT 也照舊開不了連結給他（rc_profile_link 沒有改）。
--
-- ⚠ 重跑順序：這一支重新定義了 rc_public_profile、rc_public_profile_save（2027-02-09 之後最後一版）、rc_my_profile_link（2027-01-26）、
--   rc_my_profile（2027-02-10）。之後重跑那幾支的任何一支，要再跑一次這一支。四支都是從資料庫裡現在那一份**一字不差抄過來**，只改上面講的那幾處。

begin;

-- ---------- 1. 要不要勾「我已滿 18 歲」 ----------
create or replace function public.rc_needs_adult(p_person uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  -- 找不到這個人：當成要勾（不會發生，rc_public_profile_save 先檢查過連結）。
  select coalesce((
    select not (coalesce(pr.role, '') = 'cadre'
                or exists (select 1 from positions po join terms t on t.id = po.term_id and t.status = 'current' where po.person_id = pe.id))
       and (pe.kind = 'student' or coalesce(pr.role, '') = 'student'
            or exists (select 1 from jsonb_array_elements(public.rc_labels_of(pe.id)) l where l->>'label' in ('student', 'mentee')))
      from people pe left join profiles pr on pr.id = pe.profile_id
     where pe.id = p_person), true);
$$;
revoke all on function public.rc_needs_adult(uuid) from public, anon, authenticated;

-- ---------- 2. 讀：多回 need_adult ----------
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
    'education', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'institution', o.institution, 'major', o.major, 'title', o.title, 'year', o.year)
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

-- ---------- 3. 存：要勾的人沒勾才擋 ----------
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
  v_old_sp boolean; v_old_ss boolean;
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
    if char_length(v) > 160 or char_length(btrim(coalesce(it->>'major', ''))) > 120 or char_length(btrim(coalesce(it->>'title', ''))) > 120 then raise exception 'too_long:row' using errcode = 'P0001'; end if;
    v_kind := case when it->>'kind' in ('enrolled', 'graduated', 'working') then it->>'kind' else 'graduated' end;
    v_year := case when coalesce(it->>'year', '') ~ '^\d{4}$' and (it->>'year')::int between 1950 and 2100 then (it->>'year')::int end;
    v_id := null;
    if coalesce(it->>'id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into v_id from public.rc_outcomes where id = (it->>'id')::uuid and person_id = v_person and kind in ('enrolled', 'graduated', 'working') and visibility <> 'private';
    end if;
    if v_id is null then
      insert into public.rc_outcomes (person_id, kind, institution, major, title, year, source, visibility)
      values (v_person, v_kind, v, btrim(coalesce(it->>'major', '')), btrim(coalesce(it->>'title', '')), v_year, 'self', 'internal') returning id into v_id;
    else
      update public.rc_outcomes set kind = v_kind, institution = v, major = btrim(coalesce(it->>'major', '')), title = btrim(coalesce(it->>'title', '')), year = v_year where id = v_id;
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

-- ---------- 4. 登入的人自己的那一條：幹部也有 ----------
create or replace function public.rc_my_profile_link()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid(); v_role text; pe public.people%rowtype; v_token text; v_exp timestamptz; v_form uuid;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select role into v_role from public.profiles where id = v_uid;
  -- 2027-02-12：幹部也用這一頁（以前在這裡被擋回設定頁）。帳號上沒有身分的人照舊沒有這一頁。
  if v_role is null then return null; end if;
  select * into pe from public.people where profile_id = v_uid and forgotten_at is null limit 1;
  if not found then return null; end if;
  -- 跟開連結同一道門：還在念高中的學員（多半未滿 18 歲）不行，畢業年沒填的也擋。
  -- 2027-02-12：幹部不過這一道門（幹部裡有高中生；Paul 2026-11-28 定幹部都同意出現，學員那一邊照舊）。
  if v_role <> 'cadre' and pe.kind = 'student' and (pe.grad_year is null or pe.grad_year >= extract(year from now())::int) then raise exception 'minor_no_link' using errcode = 'P0001'; end if;
  -- BT 的朋友、幹部、校友都有這一頁。其他人（學員、實習生）要 BT 給過他連結才有。
  -- 2027-02-12 以前：校友也要 BT 給過連結才有，幹部沒有。
  if v_role not in ('connection', 'cadre', 'alumni') and not exists (select 1 from public.rc_profile_links where person_id = pe.id) then return null; end if;
  select token into v_token from public.rc_profile_links
   where person_id = pe.id and revoked_at is null and expires_at > now() order by created_at desc limit 1;
  if v_token is null then
    -- 2027-01-26：新的那一條沿用上一條的題目（那一套還在、還開著）；沒有就照標籤挑。
    select l.form_id into v_form from public.rc_profile_links l join public.rc_forms f on f.id = l.form_id and f.kind = 'profile' and f.status = 'open'
     where l.person_id = pe.id order by l.created_at desc limit 1;
    if v_form is null and not exists (select 1 from public.rc_profile_links where person_id = pe.id) then v_form := public.rc_profile_set_for(pe.id); end if;
    update public.rc_profile_links set revoked_at = now() where person_id = pe.id and revoked_at is null;
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    v_exp := now() + interval '90 days';
    insert into public.rc_profile_links (person_id, token, created_by, expires_at, form_id) values (pe.id, v_token, v_uid, v_exp, v_form);
    perform public.rc_log_it('profile_link_self', pe.id, null, jsonb_build_object('expires_at', v_exp));
  end if;
  return jsonb_build_object('token', v_token);
end $function$;

-- ---------- 5. 設定頁那八格：幹部與校友有 /profile/ 那一頁 ----------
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
           -- 他有沒有 /profile/ 那一頁可以用。跟 rc_my_profile_link() 同一道門，只是這裡只讀、不開新的連結。
           -- 是 true 的時候設定頁不再問這八格（同一份資料在 /profile/ 的「關於我」），改成一條到那一頁的路。
           -- 2027-02-12：幹部都有；校友只要不是還在念高中的學員就有（以前還要 BT 給過連結）。
           'page', (pr.role = 'cadre'
                    or (pr.role = 'alumni' and not (pe.kind = 'student' and (pe.grad_year is null or pe.grad_year >= extract(year from now())::int)))))
    from public.people pe
    join public.profiles pr on pr.id = pe.profile_id
    left join public.rc_profiles pf on pf.person_id = pe.id
   where pe.profile_id = auth.uid() and pe.forgotten_at is null
     and pr.role in ('cadre', 'alumni')
   order by pe.created_at
   limit 1;
$function$;

-- 四支都是 create or replace，原本誰叫得到照舊（重跑也不會變）；這裡再寫一次，免得哪一天有人從頭建。
revoke all on function public.rc_public_profile(text) from public;
grant execute on function public.rc_public_profile(text) to anon, authenticated;
revoke all on function public.rc_public_profile_save(text, jsonb) from public;
grant execute on function public.rc_public_profile_save(text, jsonb) to anon, authenticated;
revoke all on function public.rc_my_profile_link() from public, anon;
grant execute on function public.rc_my_profile_link() to authenticated;
revoke all on function public.rc_my_profile() from public, anon;
grant execute on function public.rc_my_profile() to authenticated;

commit;

-- ============================================================================
-- 驗收
-- ============================================================================
with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body, p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('rc_needs_adult', 'rc_public_profile', 'rc_public_profile_save', 'rc_my_profile_link', 'rc_my_profile')),
  t as (select
      (select not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'rc_needs_adult') as need_internal,
      (select body like '%= ''cadre''%' and body like '%pe.kind = ''student''%' and body like '%in (''student'', ''mentee'')%' from fn where proname = 'rc_needs_adult') as need_ok,
      (select body like '%''need_adult'', public.rc_needs_adult(v_person)%' and has_function_privilege('anon', oid, 'execute') from fn where proname = 'rc_public_profile') as read_ok,
      (select body like '%if public.rc_needs_adult(v_person) and not coalesce((p->>''adult'')::boolean, false) then raise exception ''adult_only''%'
          and (length(body) - length(replace(body, 'adult_only', ''))) / length('adult_only') = 1 from fn where proname = 'rc_public_profile_save') as save_ok,
      (select body not like '%not_for_cadre%' and body like '%if v_role <> ''cadre'' and pe.kind = ''student''%minor_no_link%'
          and body like '%v_role not in (''connection'', ''cadre'', ''alumni'')%' from fn where proname = 'rc_my_profile_link') as link_ok,
      (select not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'rc_my_profile_link') as link_closed,
      (select body like '%''page'', (pr.role = ''cadre''%' and not has_function_privilege('anon', oid, 'execute') from fn where proname = 'rc_my_profile') as my_ok,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('people', 'profiles', 'rc_profiles', 'rc_profile_links', 'rc_outcomes', 'rc_identities')) as pol,
      (select count(*) from people pe join profiles pr on pr.id = pe.profile_id where pe.forgotten_at is null and pr.role = 'cadre'
          and pe.kind = 'student' and (pe.grad_year is null or pe.grad_year >= extract(year from now())::int)) as hs_cadre,
      (select count(*) from people pe where pe.forgotten_at is null and public.rc_needs_adult(pe.id)
          and exists (select 1 from rc_profile_links l where l.person_id = pe.id and l.revoked_at is null and l.expires_at > now())) as asked
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when need_internal and need_ok and read_ok and save_ok and link_ok and link_closed and my_ok then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 要不要勾那一支前端叫不到', 'true', coalesce(need_internal::text, '（函式不在）'), case when need_internal then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 幹部不用勾；名單或帳號是學員、有學員或 Mentee 標籤的人要勾', 'true', coalesce(need_ok::text, '（函式不在）'), case when need_ok then 'PASS' else 'FAIL' end from t
  union all select 3, '讀的那一支多回 need_adult，照舊開給拿連結的人', 'true', coalesce(read_ok::text, '（函式不在）'), case when read_ok then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 存的那一支：要勾的人沒勾才擋，而且只有這一個地方擋', 'true', coalesce(save_ok::text, '（函式不在）'), case when save_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 登入的人自己的那一條：幹部不再被擋；還在念高中的那一道門只放過幹部；學員與實習生照舊要 BT 給過連結', 'true', coalesce(link_ok::text, '（函式不在）'), case when link_ok then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 那一支沒登入叫不到', 'true', coalesce(link_closed::text, '（函式不在）'), case when link_closed then 'PASS' else 'FAIL' end from t
  union all select 7, '設定頁那一格：幹部有 /profile/ 那一頁；沒登入叫不到', 'true', coalesce(my_ok::text, '（函式不在）'), case when my_ok then 'PASS' else 'FAIL' end from t
  union all select 8, '（參考）這六張表的 RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
  union all select 9, '（參考）名單上還勾著在念高中的幹部人數。他們現在開得了 /profile/，不用勾滿 18 歲', '（看一眼就好）', hs_cadre::text, 'PASS' from t
  union all select 10, '（參考）手上有還能用的個人連結、存的時候照舊要勾滿 18 歲的人數', '（看一眼就好）', asked::text, 'PASS' from t
  order by 1;
