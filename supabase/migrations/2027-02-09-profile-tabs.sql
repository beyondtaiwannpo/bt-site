-- 個人檔案改成一頁、一個標籤一個分頁　2027-02-09（寫於 2026-12-04）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張 PASS / FAIL 表，每一列都要是 PASS。
-- **接在 2027-02-08-speaker-account-avatar.sql 後面跑**（順序照日期）。
--
-- Paul 2026-12-03 的原話：
--   「I wanted to make… a set of personal profile pages with labels… let's say there is this speaker that came to our event, and I'll send him
--    our personal link… he's going to be labeled as speaker, and… his profile is going to have a tab that says, speaker questions. Whereas that
--    questions can be shown up on our events page. And the same apply for, mentor, professor, admission officer. Each have their own questions
--    in their profile tab. But like right now… they log in, they see exactly the same thing as an admission officer will see… I want it to be
--    as simple as possible.」看過做法回「Yes, build it」。
--
-- ============================================================================
-- 這一支在做什麼
-- ============================================================================
--   1. rc_profile_sets_for(人, 連結的那一套)（新的，前端叫不到）：一個人該看到哪幾套題目。連結的那一套排第一，
--      後面是他的標籤對到的每一套開放中的題目（現在還有的標籤排前面）。原本的 rc_profile_set_for（只挑一套）留著，開連結的時候照舊用它。
--   2. rc_public_profile 多回 'sets'：那幾套的題目，每一套帶 for_labels。'set'（連結的那一套）照舊回，舊畫面不會壞。
--   3. rc_public_profile_save：故事題從「只收連結的那一套」改成「那幾套都收」。兩套用同一個代號的題目算同一題。
--      **這一次沒送來的鍵不動**（原本是沒送就當成拿掉）：新畫面每一題都會送，舊畫面只送它那一套，別套寫過的答案不會被洗掉。
--   4. public_event_extras（對外活動頁的講者）多回 'answers'：講者那一套題目裡他有寫的短答與長答，帶當時問的那一句。
--      原本只回內建那六個代號（turning、wish17、first_step…），講者那一套自己的題目（講的主題、學生最常問什麼）從來沒有出現在活動頁上。
--      **只收給講者的那幾套**（for_labels 有 speaker）。招生官、教授、mentor、以前的 mentee 的題目不對外，只在 BT 內部。
--      照舊要 share_story 是 true、活動頁那一格勾了「放在對外頁」才回。
--   5. rc_claim_connection（用個人連結開帳號）兩件事：
--      - 身分只看有沒有職位：有職位的是校友，沒有的是 BT 的朋友。原本名單上被標成成員（kind = member）也算校友，
--        一位從來沒有職位的講者會看到「你是 BT 的校友」。已經開好的帳號不動。
--      - 帳號上兩個名字都是空的，就填名單上這個人的名字。
--   6. 題目：多兩套（Mentor、教授），原本「教授與招生官」那一套改成只給招生官（只在它的標籤還是原本那兩個的時候改，名稱還是原本的才改名）。
--      原本三套的開場白裡有一句「BT 要用這些內容之前，一定要你在下一步同意才行」，2026-12-02 起沒有那一步了：
--      **只在開場白還是原本那一句的時候**換成新的（改過的不動）。
--
-- 誰看得到什麼，改了的與沒改的：
--   - **沒有新的表、沒有新的欄位、沒有動任何一條 RLS 政策。**
--   - 拿連結的人多拿到的：他的標籤對到的那幾套題目（題目本來就是要給他看的）。沒有別人的答案。
--   - 對外多出來的：講者自己在講者題目裡寫的短答與長答，出現在他講的那一場活動頁上（他點得開的那一張卡）。
--     這是 Paul 要的；講者的檔案頁那個分頁最上面有一行寫明會出現在哪裡。
--   - rc_public_profile、rc_public_profile_save 照舊開給沒登入的人（拿連結的人），門照舊是那一條連結；public_event_extras 照舊開給所有人。
--
-- ⚠ 重跑順序：這一支重新定義了 rc_public_profile、rc_public_profile_save（2027-01-26）、public_event_extras（2027-02-08）、
--   rc_claim_connection（2027-01-25）。之後重跑那三支其中一支，要再跑一次這一支。
--   每一支都是從資料庫裡現在那一份**一字不差抄過來**，只加這一支要的那幾處（每一處都寫了 2027-02-09）。

begin;

-- ---------- 1. 一個人該看到哪幾套 ----------
create or replace function public.rc_profile_sets_for(p_person uuid, p_first uuid)
returns uuid[] language sql stable security definer
set search_path = public, pg_temp
as $$
  with codes as (
    select split_part(c, ':', 1) as label, c not like '%:past' as now_
      from jsonb_array_elements_text(public.rc_label_codes(p_person)) c
  ), pick as (
    select f.id, 0 as grp, 0 as old_, f.updated_at from public.rc_forms f where f.id = p_first and f.kind = 'profile'
    union all
    select f.id, 1, case when exists (select 1 from codes where codes.now_ and codes.label = any (f.for_labels)) then 0 else 1 end, f.updated_at
      from public.rc_forms f
     where f.kind = 'profile' and f.status = 'open' and f.id is distinct from p_first
       and exists (select 1 from codes where codes.label = any (f.for_labels))
  )
  select coalesce(array_agg(id order by grp, old_, updated_at desc, id), '{}'::uuid[]) from pick;
$$;
revoke all on function public.rc_profile_sets_for(uuid, uuid) from public, anon, authenticated;

-- ---------- 2. 抄過來的四支（每一處改動都標了 2027-02-09） ----------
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
    -- 2027-01-26：這一條連結用哪一套故事題。null 是內建的六題（中英都有）。
    'set', public.rc_profile_set_json((select form_id from public.rc_profile_links where token = p_token)),
    -- 2027-02-09：一個人可以有好幾套（一個標籤一套，畫面上一套一個分頁）。這一條連結的那一套排第一，後面是他的標籤對到的每一套。
    -- 每一套多帶 for_labels，畫面拿它講這一套的答案會出現在哪裡。上面的 'set' 留著給還沒換版的舊畫面。
    'sets', coalesce((select jsonb_agg(public.rc_profile_set_json(x.id) || jsonb_build_object('for_labels', to_jsonb(f.for_labels)) order by x.n)
                        from unnest(public.rc_profile_sets_for(v_person, (select form_id from public.rc_profile_links where token = p_token))) with ordinality x(id, n)
                        join public.rc_forms f on f.id = x.id), '[]'::jsonb));
end $function$;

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
  if not coalesce((p->>'adult')::boolean, false) then raise exception 'adult_only' using errcode = 'P0001'; end if;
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
                                                          'story', case when pf.share_story then nullif(coalesce((select jsonb_object_agg(k.key, btrim(k.value)) from jsonb_each_text(pf.story) k
                                                                                                                    where k.key in ('highschool', 'turning', 'hardest', 'decision', 'wish17', 'first_step') and btrim(k.value) <> ''), '{}'::jsonb), '{}'::jsonb) end,
                                                          -- 2027-02-09：講者那一套題目的答案（個人檔案的「講者」分頁）。只收題目是給講者的那幾套（for_labels 有 speaker）、
                                                          -- 短答與長答、他有寫的那幾題；帶當時問的那一句（story_q）。別的標籤的題目（招生官、教授、mentor…）不在這裡，只在 BT 內部。
                                                          'answers', case when pf.share_story then (select jsonb_agg(jsonb_build_object('k', k.key, 'q', pf.story_q->k.key->>'label', 'a', btrim(k.value))
                                                                                                                      order by case when pf.story_q->k.key->>'ord' ~ '^\d+$' then (pf.story_q->k.key->>'ord')::int end nulls last, k.key)
                                                                                                             from jsonb_each_text(pf.story) k
                                                                                                            where btrim(k.value) <> '' and pf.story_q->k.key->>'type' in ('short', 'long')
                                                                                                              and coalesce(pf.story_q->k.key->>'label', '') <> ''
                                                                                                              and exists (select 1 from rc_forms f where f.id::text = pf.story_q->k.key->>'form_id'
                                                                                                                             and f.kind = 'profile' and 'speaker' = any (f.for_labels))) end))
                                                          from rc_profiles pf join people pe on pe.id = pf.person_id
                                                         where pf.person_id = s.person_id and pe.forgotten_at is null), '{}'::jsonb)
                                           order by s.sort, s.created_at, s.id)
                            from event_speakers s where s.event_id = e.id and s.consent), '[]'::jsonb),
    'tickets', public.event_tickets_public(e.id),
    'map_url', e.map_url)
    from events e
   where e.slug = p_slug and e.status = 'published';
$function$;

create or replace function public.rc_claim_connection(p_code text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid(); v_role text; c public.invite_codes%rowtype; pe public.people%rowtype; v_bound text; v_mine text;
  v_other uuid; v_new text;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select role into v_role from public.profiles where id = v_uid;
  select * into c from public.invite_codes where upper(btrim(code)) = upper(btrim(p_code)) for update;
  if not found or c.grants <> 'connection' then raise exception 'invalid_invite' using errcode = 'P0001'; end if;
  if c.revoked_at is not null then raise exception 'invite_revoked' using errcode = 'P0001'; end if;
  if c.expires_at is not null and c.expires_at <= now() then raise exception 'invite_expired' using errcode = 'P0001'; end if;
  v_mine := lower(c.email);
  select lower(email) into v_bound from auth.users where id = v_uid;
  if v_bound is distinct from v_mine then
    raise exception 'invite_wrong_email:%', left(v_mine, 1) || '***' || substr(v_mine, position('@' in v_mine)) using errcode = 'P0001';
  end if;
  select * into pe from public.people where id = c.person_id and forgotten_at is null for update;
  if not found then raise exception 'invalid_invite' using errcode = 'P0001'; end if;
  -- 已經接好了（點了兩次、或在別的分頁接過）：把碼收掉，當作成功。
  if pe.profile_id = v_uid then
    if c.uses_left > 0 then
      update public.invite_codes set uses_left = 0 where code = c.code;
      insert into public.invite_uses (code, user_id, grants) values (c.code, v_uid, 'connection');
    end if;
    return 'claimed_record';
  end if;
  if c.uses_left <= 0 then raise exception 'invalid_invite' using errcode = 'P0001'; end if;
  if pe.profile_id is not null then raise exception 'record_claimed' using errcode = 'P0001'; end if;
  -- 這個帳號已經是名單上另一個人：碼不燒、什麼都不接、不刪任何一列，記一筆給管紀錄的人合併。
  select id into v_other from public.people where profile_id = v_uid and id <> pe.id limit 1;
  if v_other is not null then
    perform public.rc_log_it('profile_account_conflict', pe.id, null, jsonb_build_object('other', v_other));
    return 'record_conflict';
  end if;
  update public.invite_codes set uses_left = uses_left - 1 where code = c.code;
  update public.people set profile_id = v_uid where id = pe.id and profile_id is null;
  insert into public.rc_identities (person_id, kind, value, source, verified)
  select pe.id, 'email', lower(u.email), 'login', true from auth.users u where u.id = v_uid and u.email is not null
  on conflict do nothing;
  update public.rc_identities set verified = true where person_id = pe.id and kind = 'email' and lower(value) = v_bound;
  -- 身分：見檔頭第 3 點。
  v_new := case
    when v_role in ('cadre', 'alumni', 'intern', 'connection') then v_role
    -- 2027-02-09：只看有沒有職位。原本名單上被標成成員（kind = member）也算校友，一位講者的紀錄被標過成員、從來沒有職位，
    -- 開了帳號就看到「你是 BT 的校友」。校友的定義是以前當過幹部（2026-10-23），當過幹部的人有職位。
    when exists (select 1 from public.positions po where po.person_id = pe.id) then 'alumni'
    when exists (select 1 from public.applications a where a.user_id = v_uid) then 'student'
    else 'connection' end;
  if v_new is distinct from v_role then update public.profiles set role = v_new where id = v_uid; end if;
  -- 2027-02-09：帳號上兩個名字都是空的，就用名單上這個人的（設定頁才不會是兩格空的）。帳號上已經有名字的不動。
  update public.profiles set name_zh = pe.name_zh, name_en = pe.name_en
   where id = v_uid and nullif(btrim(coalesce(name_zh, '')), '') is null and nullif(btrim(coalesce(name_en, '')), '') is null
     and (pe.name_zh is not null or pe.name_en is not null);
  insert into public.invite_uses (code, user_id, grants) values (c.code, v_uid, 'connection');
  perform public.log_change(v_uid, public.person_name(pe.id), 'claimed', null, pe.id::text);
  perform public.rc_log_it('profile_account_claim', pe.id, null, jsonb_build_object('role', v_new));
  return case when v_new is distinct from v_role then 'upgraded_' || v_new else 'claimed_record' end;
end $function$;

revoke all on function public.rc_public_profile(text) from public;
grant execute on function public.rc_public_profile(text) to anon, authenticated;
revoke all on function public.rc_public_profile_save(text, jsonb) from public;
grant execute on function public.rc_public_profile_save(text, jsonb) to anon, authenticated;
revoke all on function public.rc_claim_connection(text) from public, anon;

-- ---------- 3. 題目 ----------
-- 原本「教授與招生官」那一套：標籤還是原本那兩個才改成只給招生官，名稱還是原本的才改名。改過的不動。
update public.rc_forms set for_labels = '{admission_officer}'
 where id = 'b7a1c0de-0000-4000-8000-000000000002' and kind = 'profile' and for_labels @> '{professor,admission_officer}' and cardinality(for_labels) = 2;
update public.rc_forms set title = '招生官的故事題'
 where id = 'b7a1c0de-0000-4000-8000-000000000002' and kind = 'profile' and title = '教授與招生官的故事題' and for_labels = '{admission_officer}';
-- 開場白：還是原本那一句（裡面講「在下一步同意」，那一步 2026-12-02 拿掉了）才換。
update public.rc_forms set intro = '謝謝你來 BT 分享。下面每一題都可以不寫，短短幾句老實話就很好。'
 where id = 'b7a1c0de-0000-4000-8000-000000000001' and intro = '謝謝你來 BT 分享。下面每一題都可以不寫，短短幾句老實話就很好。BT 要用這些內容之前，一定要你在下一步同意才行。';
update public.rc_forms set intro = '謝謝你願意幫台灣的學生。下面每一題都可以不寫，寫的時候可以想像對面是一位第一次申請國外大學的公立高中生。'
 where id = 'b7a1c0de-0000-4000-8000-000000000002' and intro = '謝謝你願意幫台灣的學生。下面每一題都可以不寫，寫的時候可以想像對面是一位第一次申請國外大學的公立高中生。BT 要用這些內容之前，一定要你在下一步同意才行。';
update public.rc_forms set intro = '好久不見。想聽聽你一路走到現在的經過，給正在申請的學弟妹參考。下面每一題都可以不寫。'
 where id = 'b7a1c0de-0000-4000-8000-000000000003' and intro = '好久不見。想聽聽你一路走到現在的經過，給正在申請的學弟妹看。下面每一題都可以不寫，BT 要用這些內容之前，一定要你在下一步同意才行。';

-- 多兩套。固定的 id：已經在了（不管改過沒有）就不動，題目也不補。中文；要英文版就在後台複製一份改成英文。
with s(id, title, intro, labels) as (values
  ('b7a1c0de-0000-4000-8000-000000000004', 'Mentor 的故事題',
   '謝謝你願意陪一位學生走一段。下面每一題都可以不寫，Mentorship 的幹部會照你寫的幫你配學生。', '{mentor}'),
  ('b7a1c0de-0000-4000-8000-000000000005', '教授的故事題',
   '謝謝你願意幫台灣的學生。下面每一題都可以不寫，寫的時候可以想像對面是一位還不知道大學在做什麼的公立高中生。', '{professor}')
), ins as (
  insert into public.rc_forms (id, title, intro, kind, lang, status, anonymous, for_labels)
  select id::uuid, title, intro, 'profile', 'zh', 'open', false, labels::text[] from s
  on conflict (id) do nothing returning id
)
insert into public.rc_questions (form_id, ord, key, label, help, type, options)
select q.form_id::uuid, q.ord, q.key, q.label, q.help, q.type, q.options::text[]
  from (values
    ('b7a1c0de-0000-4000-8000-000000000004', 1, 'mentor_why', '你為什麼願意當 mentor？', '', 'long', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000004', 2, 'mentor_fit', '你最幫得上忙的是哪一種學生、哪一類問題？', '例如想念工程的、要申請獎學金的、家裡沒有人出過國的。', 'long', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000004', 3, 'mentor_time', '一個月大概可以撥多少時間？', '', 'short', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000004', 4, 'wish17', '你希望 17 歲的時候有人告訴你什麼？', '', 'long', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000004', 5, 'mentor_how', '你方便用哪些方式跟學生聊？', '可以複選。勾了只代表你有意願，BT 會先問過你。', 'multi',
     '{視訊,文字訊息,幫忙看申請文件,在台灣的時候見面}'),
    ('b7a1c0de-0000-4000-8000-000000000005', 1, 'prof_now', '你現在在哪一所學校、教什麼或研究什麼？', '', 'short', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000005', 2, 'prof_ready', '你希望來找你的學生先準備好什麼？', '', 'long', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000005', 3, 'prof_research', '大學部的學生要怎麼開始接觸研究？', '', 'long', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000005', 4, 'public_school', '對資源比較少的公立高中生，你會給什麼建議？', '', 'long', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000005', 5, 'first_step', '如果一個台灣學生想走你這條路，他第一步該做什麼？', '', 'long', '{}'),
    ('b7a1c0de-0000-4000-8000-000000000005', 6, 'prof_help', '你願意用哪些方式幫 BT 的學生？', '可以複選。勾了只代表你有意願，BT 會先問過你。', 'multi',
     '{線上講座,回答學生的問題,介紹你的領域,讓學生旁聽或參觀}')
  ) q(form_id, ord, key, label, help, type, options)
 where q.form_id::uuid in (select id from ins);

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body, p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace
  ), t as (
    select
      (select count(*) = 1 from fn where proname = 'rc_profile_sets_for') as sets_fn,
      (select not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('authenticated', oid, 'execute') from fn where proname = 'rc_profile_sets_for') as sets_internal,
      (select body like '%''sets''%' and body like '%rc_profile_sets_for(v_person%' and body like '%''set'', public.rc_profile_set_json%' from fn where proname = 'rc_public_profile') as read_sets,
      (select body like '%rc_profile_sets_for(v_person, lk.form_id)%' and body like '%not (st ? k)%' and body like '%adult_only%' and body like '%bad_link%'
          and body not like '%insert into public.people%' from fn where proname = 'rc_public_profile_save') as save_sets,
      (select has_function_privilege('anon', oid, 'execute') from fn where proname = 'rc_public_profile') as read_open,
      (select has_function_privilege('anon', oid, 'execute') from fn where proname = 'rc_public_profile_save') as save_open,
      (select body like '%''answers''%' and body like '%''speaker'' = any (f.for_labels)%' and body like '%pf.share_story%' and body like '%s.consent%' from fn where proname = 'public_event_extras') as ev_answers,
      (select body not like '%pe.kind = ''member''%' and body like '%then ''alumni''%' and body like '%set name_zh = pe.name_zh%' and body like '%record_conflict%'
          and body not like '%insert into public.people%' and body not like '%delete from public.people%' from fn where proname = 'rc_claim_connection') as claim_ok,
      (select not has_function_privilege('anon', oid, 'execute') from fn where proname = 'rc_claim_connection') as claim_closed,
      (select count(*) from public.rc_forms where kind = 'profile' and id in ('b7a1c0de-0000-4000-8000-000000000004', 'b7a1c0de-0000-4000-8000-000000000005')) as seeds,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('rc_forms', 'rc_questions', 'rc_profiles', 'rc_profile_links', 'people')) as pol
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when sets_fn and sets_internal and read_sets and save_sets and read_open and save_open and ev_answers and claim_ok and claim_closed and seeds = 2 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '一個人該看到哪幾套那一支在', 'true', sets_fn::text, case when sets_fn then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 那一支前端叫不到', 'true', coalesce(sets_internal::text, '（函式不在）'), case when sets_internal then 'PASS' else 'FAIL' end from t
  union all select 3, '拿連結的人讀得到他那幾套（sets），連結的那一套（set）照舊回', 'true', coalesce(read_sets::text, '（函式不在）'), case when read_sets then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 存：那幾套都收、沒送來的鍵不動、照舊要滿 18 歲、照舊認連結、不新增任何人', 'true', coalesce(save_sets::text, '（函式不在）'), case when save_sets then 'PASS' else 'FAIL' end from t
  union all select 5, '拿連結的人照舊讀得到、存得了', 'true', (read_open and save_open)::text, case when read_open and save_open then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 活動頁只多講者那幾套的答案，照舊要他願意、要勾了放在對外頁', 'true', coalesce(ev_answers::text, '（函式不在）'), case when ev_answers then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 用連結開帳號：有職位才是校友、空的名字補上、照舊不新增不刪除名單上任何一列', 'true', coalesce(claim_ok::text, '（函式不在）'), case when claim_ok then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 開帳號那一支沒登入叫不到', 'true', coalesce(claim_closed::text, '（函式不在）'), case when claim_closed then 'PASS' else 'FAIL' end from t
  union all select 9, 'Mentor 與教授兩套題目在', '2', seeds::text, case when seeds = 2 then 'PASS' else 'FAIL' end from t
  union all select 10, '（參考）這五張表的 RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
) x order by ord;
