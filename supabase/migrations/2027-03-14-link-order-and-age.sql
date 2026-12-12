-- ============================================================================
-- 2027-03-14 兩種連結：先填「關於你」才有登入；未滿 18 歲走同一條路
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- **接在 2027-03-13-join-one-page.sql 後面跑。先跑這一支，再把網站推上去。**
--
-- Paul 2026-12-11：「Take away the two questions… it's kind of useless to have people who is not 18 not having a personal link…
-- I'm just going to take that function out entirely. The only differences between an 18 years old or a non-18 years old is how we
-- use their data… in order for us to create a login link, they have to fill out the email… So create that order sequence as well.」
--
-- 這一支做的事：
--   1. rc_profiles 多一格 over18（滿 18 歲了沒：true／false／null 沒答）。由表單裡那一題「滿 18 歲」的勾選（代號 over18）決定。
--   2. **沒滿 18 歲的人，同意公開那兩個勾一律不算**（觸發器 rc_profiles_over18，誰寫都擋）：
--        false：兩個勾一律是沒勾。
--        null：從公開連結進來的人、學員（不是幹部的）不能新勾；已經勾著的不動；其他人照舊。
--   3. 「還在念高中的開不了個人連結」拿掉（rc_profile_link_set、rc_my_profile_link、rc_public_join 寄信那一句）。
--      rc_needs_adult 一律回 false（存的時候不再要勾「我已滿 18 歲」）。
--   4. rc_public_profile_save_all：個人連結一次存完（原本要叫四支）。裡面還是原本那四支，檢查一條都沒少。
--   5. rc_public_join_step：公開連結分段存。第一段存好就建人、開登入，回一把鑰匙，後面幾段拿鑰匙接著存。
--      **email 已經在名單上的照舊不寫進去**，放著等管紀錄的人看。兩種情況回的東西一樣，鑰匙只能寫、讀不到任何東西，24 小時失效。
--   6. rc_claim_by_email：從這一頁按「登入」的人，用那個 email 登入之後把帳號接到他的紀錄（不用先去收信找那一顆按鈕）。
--      只認已經確認過的 email，只接寄給那個 email 的那一組邀請。
-- 舊的 rc_public_join_full 留著，網站換版那幾分鐘還有人在用。沒有動任何一條 RLS 政策。
-- ============================================================================
begin;

-- ---------- 1. 滿 18 歲了沒 ----------
alter table public.rc_profiles add column if not exists over18 boolean;
comment on column public.rc_profiles.over18 is '滿 18 歲了沒，本人在連結上勾的（題目代號 over18）。null 是沒問過。false 的人同意公開那兩個勾一律不算。2027-03-14。';

CREATE OR REPLACE FUNCTION public.rc_maybe_minor(p_person uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- 內容就是 2027-02-12 那一支 rc_needs_adult：學員（不是幹部的）當成可能未滿 18 歲。找不到這個人也算。
  select coalesce((
    select not (coalesce(pr.role, '') = 'cadre'
                or exists (select 1 from positions po join terms t on t.id = po.term_id and t.status = 'current' where po.person_id = pe.id))
       and (pe.kind = 'student' or coalesce(pr.role, '') = 'student'
            or exists (select 1 from jsonb_array_elements(public.rc_labels_of(pe.id)) l where l->>'label' in ('student', 'mentee')))
      from people pe left join profiles pr on pr.id = pe.profile_id
     where pe.id = p_person), true);
$function$;
revoke all on function public.rc_maybe_minor(uuid) from public, anon, authenticated;

create or replace function public.rc_needs_adult(p_person uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$ select false $$;   -- 2027-03-14：存的時候不再要求滿 18 歲。簽名留著，因為存的那幾支與 rc_public_profile 還在叫它。
revoke all on function public.rc_needs_adult(uuid) from public, anon, authenticated;

create or replace function public.rc_profiles_over18()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_p boolean := false; v_s boolean := false;
begin
  if new.over18 is true or not (new.share_profile or new.share_story) then return new; end if;
  if new.over18 is false then new.share_profile := false; new.share_story := false; return new; end if;
  if tg_op = 'UPDATE' then v_p := old.share_profile; v_s := old.share_story; end if;
  if (new.share_profile and not v_p) or (new.share_story and not v_s) then
    if public.rc_maybe_minor(new.person_id) or exists (select 1 from public.rc_joins j where j.person_id = new.person_id and not j.adult) then
      new.share_profile := new.share_profile and v_p; new.share_story := new.share_story and v_s;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.rc_profiles_over18() from public, anon, authenticated;
drop trigger if exists rc_profiles_over18 on public.rc_profiles;
create trigger rc_profiles_over18 before insert or update on public.rc_profiles for each row execute function public.rc_profiles_over18();

CREATE OR REPLACE FUNCTION public.rc_profile_json(p_person uuid, p_internal boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((
    select jsonb_build_object('photo_url', pf.photo_url, 'city', pf.city, 'country', pf.country, 'job_title', pf.job_title, 'job_org', pf.job_org, 'field', pf.field,
                              'bio', pf.bio, 'story', pf.story, 'story_q', pf.story_q, 'offer_speak', pf.offer_speak, 'offer_mentor', pf.offer_mentor, 'contact_ok', pf.contact_ok,
                              'share_profile', pf.share_profile, 'share_story', pf.share_story, 'consent_at', pf.consent_at, 'done_at', pf.done_at, 'updated_at', pf.updated_at,
                              -- 2027-02-13：每個人都問的那幾格（小名、家鄉、國中、產業、可以問什麼…），一格一個鍵，見 rc_profile_more_norm。
                              'more', pf.more, 'over18', pf.over18,
                              -- 2027-02-14：more 現在是第二版的形狀（國中與高中各一串）。畫面看到 2 才畫那兩串，舊的資料庫沒有這一格。
                              'more_v', 2)
           || case when p_internal then jsonb_build_object('rel_owner', pf.rel_owner, 'rel_owner_name', public.rc_person_name(pf.rel_owner),
                                                           'rel_last_contact', pf.rel_last_contact, 'rel_open', pf.rel_open, 'rel_note', pf.rel_note)
                   else '{}'::jsonb end
      from public.rc_profiles pf where pf.person_id = p_person),
    jsonb_build_object('photo_url', null, 'city', '', 'country', '', 'job_title', '', 'job_org', '', 'field', '', 'bio', '', 'story', '{}'::jsonb, 'story_q', '{}'::jsonb,
                       'offer_speak', false, 'offer_mentor', false, 'contact_ok', false, 'share_profile', false, 'share_story', false,
                       'consent_at', null, 'done_at', null, 'updated_at', null, 'more', '{}'::jsonb, 'over18', null, 'more_v', 2)
      || case when p_internal then jsonb_build_object('rel_owner', null, 'rel_owner_name', null, 'rel_last_contact', null, 'rel_open', 'unknown', 'rel_note', '') else '{}'::jsonb end);
$function$;

-- ---------- 2. 還在念高中的也開得了連結 ----------
CREATE OR REPLACE FUNCTION public.rc_profile_link_set(p_person uuid, p_action text, p_set text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare pe public.people%rowtype; v_token text; v_exp timestamptz; v_form uuid;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  select * into pe from public.people where id = p_person and forgotten_at is null;
  if not found then raise exception 'no_such_person' using errcode = 'P0001'; end if;
  -- 用哪一套題目：'' 是照標籤自己挑，'builtin' 是內建的六題，其他是一套題目的 id（要是個人連結的題目、而且開放中）。
  if coalesce(p_set, '') = '' then v_form := public.rc_profile_set_for(p_person);
  elsif p_set = 'builtin' then v_form := null;
  elsif p_set ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and exists (select 1 from public.rc_forms where id = p_set::uuid and kind = 'profile' and status = 'open') then v_form := p_set::uuid;
  else raise exception 'set_not_open' using errcode = 'P0001';
  end if;
  if p_action = 'set' then
    -- 換掉現在那一條的題目，連結本身不變（已經傳出去的那一條照樣能開）。
    update public.rc_profile_links set form_id = v_form where person_id = p_person and revoked_at is null;
    if not found then raise exception 'no_link' using errcode = 'P0001'; end if;
    perform public.rc_log_it('profile_link_set', p_person, null, jsonb_build_object('form_id', v_form));
    return jsonb_build_object('form_id', v_form);
  elsif p_action = 'revoke' then
    update public.rc_profile_links set revoked_at = now() where person_id = p_person and revoked_at is null;
    perform public.rc_log_it('profile_link_revoke', p_person, null, null);
    return jsonb_build_object('token', null);
  elsif p_action = 'create' then
    -- 2027-03-14：還在念高中的學員也開得了（以前擋）。沒滿 18 歲的同意公開不算數，擋在 rc_profiles_over18 那個觸發器。
    update public.rc_profile_links set revoked_at = now() where person_id = p_person and revoked_at is null;
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    v_exp := now() + interval '90 days';
    insert into public.rc_profile_links (person_id, token, created_by, expires_at, form_id) values (p_person, v_token, auth.uid(), v_exp, v_form);
    perform public.rc_log_it('profile_link_create', p_person, null, jsonb_build_object('expires_at', v_exp));
    return jsonb_build_object('token', v_token, 'expires_at', v_exp, 'form_id', v_form);
  end if;
  raise exception 'bad_action' using errcode = 'P0001';
end $function$;

CREATE OR REPLACE FUNCTION public.rc_my_profile_link()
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
  -- 2027-03-14：還在念高中的學員也有這一頁（以前擋），跟 rc_profile_link_set 一起拿掉的。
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

CREATE OR REPLACE FUNCTION public.rc_public_join(p_token text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  l public.rc_open_links%rowtype; pe public.people%rowtype;
  v_name text := btrim(regexp_replace(coalesce(p->>'name', ''), '\s+', ' ', 'g'));
  v_email text := lower(btrim(coalesce(p->>'email', '')));
  v_adult boolean := case when p->>'adult' = 'true' then true when p->>'adult' = 'false' then false else null end;
  v_school text := nullif(btrim(coalesce(p->>'school', '')), '');
  v_year int; v_lang text; v_person uuid; v_has_account boolean; v_id uuid; v_zh text; v_en text; v_token text; v_form uuid;
  v_this int := extract(year from now())::int;
begin
  select * into l from public.rc_open_links where token = p_token for update;
  if not found or l.revoked_at is not null or l.expires_at <= now() or l.uses >= l.max_uses then raise exception 'closed_link' using errcode = 'P0001'; end if;
  -- 一條連結一小時最多收 40 次（下面填錯被擋的那幾種會整筆退回去，不算）。
  if l.tries_from is null or l.tries_from < now() - interval '1 hour' then
    update public.rc_open_links set tries = 1, tries_from = now() where id = l.id;
  elsif l.tries >= 40 then raise exception 'too_many' using errcode = 'P0001';
  else update public.rc_open_links set tries = tries + 1 where id = l.id;
  end if;
  v_lang := case when p->>'lang' in ('zh', 'en') then p->>'lang' else l.lang end;

  -- 填的東西對不對（跟那個 email 是誰無關，所以可以直接講哪裡不對）。
  if char_length(v_name) < 1 or char_length(v_name) > 80 then raise exception 'bad_name' using errcode = 'P0001'; end if;
  if char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = 'P0001'; end if;
  if v_adult is null then raise exception 'need_age' using errcode = 'P0001'; end if;
  if coalesce(p->>'agree', '') <> 'true' then raise exception 'need_agree' using errcode = 'P0001'; end if;
  if not v_adult then
    if v_school is null or char_length(v_school) > 120 then raise exception 'need_school' using errcode = 'P0001'; end if;
    if coalesce(p->>'grad_year', '') !~ '^\d{4}$' then raise exception 'bad_grad_year' using errcode = 'P0001'; end if;
    v_year := (p->>'grad_year')::int;
    if v_year < v_this or v_year > v_this + 7 then raise exception 'bad_grad_year' using errcode = 'P0001'; end if;
  end if;

  -- 這個 email 是誰：名單上的人（他留過的任何一個 email，或他登入用的），或一個名單上沒有的帳號。
  v_person := public.rc_find_by_email(v_email);
  if v_person is null then
    select x.id into v_person from public.people x join auth.users u on u.id = x.profile_id where lower(u.email) = v_email limit 1;
  end if;
  v_has_account := exists (select 1 from auth.users u where lower(u.email) = v_email);

  if v_person is not null then
    -- 已經在名單上：一列都不建、那一列一個字都不改。
    select * into pe from public.people where id = v_person;
    perform public.rc_log_it('open_link_existing', v_person, null, jsonb_build_object('link', l.id, 'adult', v_adult));
    if v_adult and pe.forgotten_at is null and pe.profile_id is null and not v_has_account then   -- 2027-03-14：還在念高中的學員也寄（以前不寄）
      if public.rc_join_mail(v_person, v_email, v_lang) then
        perform public.rc_log_it('open_link_mail', v_person, null, jsonb_build_object('link', l.id));
      end if;
    end if;
  elsif v_has_account then
    -- 有帳號但名單上沒有他：不建、不寄。他直接登入就可以。
    perform public.rc_log_it('open_link_existing', null, null, jsonb_build_object('link', l.id, 'adult', v_adult, 'account', true));
  else
    -- 新的人。名字有中文字就放中文名字那一格，不然放英文那一格。
    if v_name ~ '[一-鿿㐀-䶿]' then v_zh := v_name; else v_en := v_name; end if;
    insert into public.people (name_zh, name_en, kind, school, grad_year, email)
    values (v_zh, v_en, case when v_adult then 'guest' else 'student' end, case when v_adult then null else v_school end, v_year, v_email)
    returning id into v_id;
    insert into public.rc_identities (person_id, kind, value, source) values (v_id, 'email', v_email, 'self') on conflict do nothing;
    insert into public.rc_joins (person_id, link_id, adult, agreed_at) values (v_id, l.id, v_adult, now());
    update public.rc_open_links set uses = uses + 1 where id = l.id;
    perform public.rc_log_it('open_link_join', v_id, null, jsonb_build_object('link', l.id, 'adult', v_adult));
    if v_adult then
      if l.label is not null then
        insert into public.rc_labels (person_id, label) values (v_id, l.label) on conflict do nothing;
      end if;
      -- 先開好他的個人連結（勾的那幾套題目記在上面）。他登入之後拿到的就是這一條。
      if l.set_ids is null then v_form := public.rc_profile_set_for(v_id); end if;
      v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
      insert into public.rc_profile_links (person_id, token, created_by, expires_at, form_id, set_ids)
      values (v_id, v_token, null, now() + interval '90 days', v_form,
              (select coalesce(array_agg(x), '{}'::uuid[]) from unnest(l.set_ids) x
                where exists (select 1 from public.rc_forms f where f.id = x and f.kind = 'profile' and f.status = 'open')));
      if l.set_ids is null then update public.rc_profile_links set set_ids = null where token = v_token; end if;
      perform public.rc_join_mail(v_id, v_email, v_lang);
    end if;
  end if;
  -- 試著馬上寄（寄不出去就等排程，每 15 分鐘一次）。
  begin perform public.meeting_try_send(); exception when others then null; end;
  return jsonb_build_object('ok', true, 'adult', v_adult);
end $function$;

-- ---------- 3. 一次存完 ----------
-- p：{ profile, rows, contacts, about, over18 }。前四段就是原本那四支各自的 p；沒有的那一段不叫。over18 沒送就不動。
create or replace function public.rc_public_profile_save_all(p_token text, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_person uuid := public.rc_link_person(p_token);
begin
  if v_person is null then raise exception 'bad_link' using errcode = 'P0001'; end if;
  if length(coalesce(p, '{}'::jsonb)::text) > 200000 or jsonb_typeof(p->'profile') is distinct from 'object' then raise exception 'bad_list' using errcode = 'P0001'; end if;
  -- 先記滿 18 歲了沒，下面存同意的時候觸發器要看。
  if jsonb_typeof(p->'over18') = 'boolean' then
    insert into public.rc_profiles (person_id) values (v_person) on conflict (person_id) do nothing;
    update public.rc_profiles set over18 = (p->>'over18')::boolean where person_id = v_person and over18 is distinct from (p->>'over18')::boolean;
  end if;
  perform public.rc_public_profile_save(p_token, p->'profile');
  if jsonb_typeof(p->'rows') = 'object' then perform public.rc_public_profile_rows_save(p_token, p->'rows'); end if;
  if jsonb_typeof(p->'contacts') = 'object' then perform public.rc_public_profile_contacts_save(p_token, p->'contacts'); end if;
  if jsonb_typeof(p->'about') = 'object' then perform public.rc_public_profile_about_save(p_token, p->'about'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.rc_public_profile_save_all(text, jsonb) from public;
grant execute on function public.rc_public_profile_save_all(text, jsonb) to anon, authenticated;

-- ---------- 4. 公開連結分段存 ----------
-- 鑰匙只存雜湊。person_id 是這把鑰匙建出來的人；held_id 是放著等人看的那一份。兩個都不會回給填的人。
create table if not exists public.rc_join_keys (
  key_hash    text primary key,
  link_id     uuid not null references public.rc_open_links(id) on delete cascade,
  email       text not null,
  person_id   uuid references public.people(id) on delete cascade,
  held_id     uuid references public.rc_join_held(id) on delete set null,
  saves       int not null default 1,
  created_at  timestamptz not null default now()
);
create index if not exists rc_join_keys_link on public.rc_join_keys (link_id);
create index if not exists rc_join_keys_person on public.rc_join_keys (person_id);
create index if not exists rc_join_keys_held on public.rc_join_keys (held_id);
alter table public.rc_join_keys enable row level security;
revoke all on public.rc_join_keys from public, anon, authenticated;
comment on table public.rc_join_keys is '公開連結分段存的鑰匙（只存雜湊，24 小時）。2027-03-14。';

-- p：{ name_zh, name_en, email, lang, over18, answers: { profile, rows, contacts, about } }。回 { ok, key }，跟 email 在不在名單上無關。
create or replace function public.rc_public_join_step(p_token text, p_key text, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  l public.rc_open_links%rowtype; s public.rc_join_keys%rowtype; v_sets uuid[]; v_known uuid; v_account boolean; v_id uuid; v_tok text; v_why text; v_key text := p_key; v_p jsonb;
  v_zh text := btrim(coalesce(p->>'name_zh', '')); v_en text := btrim(coalesce(p->>'name_en', '')); v_lang text;
  v_email text := lower(btrim(coalesce(p->>'email', ''))); a jsonb := coalesce(p->'answers', '{}'::jsonb); v_adult boolean := p->'over18' = 'true'::jsonb; v_held uuid;
begin
  v_adult := coalesce(v_adult, false);
  if length(coalesce(p, '{}'::jsonb)::text) > 120000 or jsonb_typeof(a) <> 'object' then raise exception 'too_big' using errcode = 'P0001'; end if;
  if char_length(v_zh) > 40 or char_length(v_en) > 80 or v_zh || v_en = '' then raise exception 'bad_name' using errcode = 'P0001'; end if;
  if char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = 'P0001'; end if;
  -- 先鎖住這條連結：同一個 email 連送兩次，第二次要看得到第一次建的人。
  select * into l from public.rc_open_links where token = p_token for update;
  if not found or l.revoked_at is not null then raise exception 'closed_link' using errcode = 'P0001'; end if;
  v_sets := public.rc_open_link_sets(l);
  v_lang := case when p->>'lang' in ('zh', 'en') then p->>'lang' else l.lang end;
  v_known := public.rc_find_by_email(v_email);
  if v_known is null then select x.id into v_known from public.people x join auth.users u on u.id = x.profile_id where lower(u.email) = v_email limit 1; end if;
  v_account := exists (select 1 from auth.users u where lower(u.email) = v_email);

  delete from public.rc_join_keys where created_at < now() - interval '1 day';
  if coalesce(p_key, '') <> '' then
    select * into s from public.rc_join_keys where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex') and link_id = l.id for update;
    if s.key_hash is not null and s.saves >= 40 then raise exception 'too_many' using errcode = 'P0001'; end if;
  end if;
  -- 這個人之後登入了（帳號接好了）：他改資料走登入後那一頁，鑰匙不能再改他的紀錄。
  if s.person_id is not null and exists (select 1 from public.people where id = s.person_id and (profile_id is not null or forgotten_at is not null)) then
    s := null; 
  end if;
  -- 回第一頁改了 email。
  if s.key_hash is not null and s.email <> v_email then
    if s.person_id is not null and v_known is null and not v_account then
      -- 剛建的這個人打錯了：換成新的，舊的那一組邀請作廢，信寄到新的。
      update public.invite_codes set uses_left = 0, revoked_at = now() where person_id = s.person_id and grants = 'connection' and uses_left > 0 and revoked_at is null;
      delete from public.rc_identities where person_id = s.person_id and kind = 'email' and lower(value) = s.email;
      insert into public.rc_identities (person_id, kind, value, source) values (s.person_id, 'email', v_email, 'self') on conflict do nothing;
      update public.people set email = v_email where id = s.person_id;
      perform public.rc_join_mail(s.person_id, v_email, v_lang);
      begin perform public.meeting_try_send(); exception when others then null; end;
      v_known := s.person_id;
    else
      s := null;   -- 換成別人的、或原本那個就是別人的：當成重新開始（下面照 email 判斷）。
    end if;
  end if;

  if s.key_hash is null then
    -- 第一次：所有的門（開著沒有、收滿了沒、一小時幾次、名字、email）與建人、排信都在原本那一支。
    -- 那一支的 adult 講的是「要不要當成要填學校的高中生」，現在一律走同一條，滿 18 歲了沒記在下面。
    perform public.rc_public_join(p_token, jsonb_build_object('name', coalesce(nullif(v_zh, ''), v_en), 'email', v_email, 'adult', true, 'agree', true, 'lang', v_lang));
    if v_known is not null then v_why := 'existing'; v_id := v_known;
    elsif v_account then v_why := 'account';
    else v_id := public.rc_find_by_email(v_email);
    end if;
    v_key := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.rc_join_keys (key_hash, link_id, email, person_id) values (encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), l.id, v_email, case when v_why is null then v_id end) returning * into s;
  else
    v_id := coalesce(s.person_id, v_known);
    if s.person_id is null then v_why := case when v_id is not null then 'existing' else 'account' end; end if;
    update public.rc_join_keys set saves = saves + 1, email = v_email where key_hash = s.key_hash;
  end if;

  if v_why is null then
    update public.rc_joins set adult = v_adult where person_id = v_id;
    select token into v_tok from public.rc_profile_links where person_id = v_id and revoked_at is null and expires_at > now() order by created_at desc limit 1;
    begin
      -- 他打的名字就是名單上的名字；email 上面記好了，答案裡的不收。
      v_p := coalesce(a->'profile', '{}'::jsonb) || jsonb_build_object('name_zh', v_zh, 'name_en', v_en);
      if jsonb_typeof(v_p->'contacts') = 'object' then v_p := jsonb_set(v_p, '{contacts}', (v_p->'contacts') - 'email'); end if;
      perform public.rc_public_profile_save_all(v_tok, (a - 'over18') || jsonb_build_object('profile', v_p, 'over18', v_adult));
    exception when others then v_why := 'error';   -- 存不進去：人留著，答案等人看。回的東西照舊一樣。
    end;
  end if;
  if v_why is null then
    if s.held_id is not null then delete from public.rc_join_held where id = s.held_id; end if;   -- 上一次存不進去、這一次好了
  else
    v_p := jsonb_build_object('name_zh', v_zh, 'name_en', v_en, 'answers', a);
    update public.rc_join_held set payload = v_p, set_ids = v_sets, person_id = v_id, why = v_why where id = s.held_id returning id into v_held;
    -- 同一個 email 最多留五份沒處理的（擋灌水）。
    if v_held is null and (select count(*) from public.rc_join_held h where h.email = v_email) < 5 then
      insert into public.rc_join_held (person_id, link_id, email, why, set_ids, payload) values (v_id, l.id, v_email, v_why, v_sets, v_p) returning id into v_held;
      perform public.rc_log_it('open_link_held', v_id, null, jsonb_build_object('link', l.id, 'why', v_why));
    end if;
    update public.rc_join_keys set held_id = v_held where key_hash = s.key_hash;
  end if;
  return jsonb_build_object('ok', true, 'key', v_key);
end $$;
revoke all on function public.rc_public_join_step(text, text, jsonb) from public;
grant execute on function public.rc_public_join_step(text, text, jsonb) to anon, authenticated;

-- ---------- 5. 登入之後接上紀錄 ----------
-- 回 rc_claim_connection 的那幾種結果、linked（本來就接好了），或 null（沒有寄給這個 email 的邀請，什麼都不做）。
create or replace function public.rc_claim_by_email()
returns text language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_email text; v_code text;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if exists (select 1 from public.people where profile_id = auth.uid()) then return 'linked'; end if;
  if v_email is null then return null; end if;
  select c.code into v_code from public.invite_codes c join public.people pe on pe.id = c.person_id and pe.forgotten_at is null and pe.profile_id is null
   where c.grants = 'connection' and lower(c.email) = v_email and c.uses_left > 0 and c.revoked_at is null and (c.expires_at is null or c.expires_at > now())
   order by c.created_at desc limit 1;
  if v_code is null then return null; end if;
  return public.rc_claim_connection(v_code);
end $$;
revoke all on function public.rc_claim_by_email() from public, anon;
grant execute on function public.rc_claim_by_email() to authenticated;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with f as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as src,
           has_function_privilege('anon', p.oid, 'execute') as anon_x, has_function_privilege('authenticated', p.oid, 'execute') as auth_x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  ), t as (
    select
      exists (select 1 from pg_trigger where tgname = 'rc_profiles_over18' and tgrelid = 'public.rc_profiles'::regclass)
        and (select src like '%if new.over18 is false then new.share_profile := false; new.share_story := false;%' and src like '%rc_maybe_minor(new.person_id)%' from f where proname = 'rc_profiles_over18') as guard,
      (select count(*) from public.rc_profiles where over18 is false and (share_profile or share_story)) as leaked,
      (select count(*) from f where src like '%''minor_no_link''%' and proname in ('rc_profile_link_set', 'rc_my_profile_link')) as gates,
      (select relrowsecurity from pg_class where oid = 'public.rc_join_keys'::regclass)
        and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rc_join_keys')
        and not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) pr where has_table_privilege(r, 'public.rc_join_keys', pr)) as tab,
      (select string_agg(proname, ',' order by proname) from f where anon_x and proname in ('rc_public_profile_save_all', 'rc_public_join_step', 'rc_claim_by_email', 'rc_maybe_minor', 'rc_needs_adult', 'rc_profiles_over18', 'rc_public_join', 'rc_profile_link_set', 'rc_my_profile_link', 'rc_profile_json')) as anon_list,
      (select count(*) from f where auth_x and proname in ('rc_maybe_minor', 'rc_needs_adult', 'rc_profiles_over18', 'rc_profile_json')) as internal_open,
      (select src like '%perform public.rc_public_join(p_token%' and src like '%v_why := ''existing''%' and src like '%return jsonb_build_object(''ok'', true, ''key'', v_key)%' from f where proname = 'rc_public_join_step') as held,
      (select src like '%email_confirmed_at is not null%' and auth_x and not anon_x from f where proname = 'rc_claim_by_email') as claim
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when guard and leaked = 0 and gates = 0 and tab and anon_list = 'rc_public_join,rc_public_join_step,rc_public_profile_save_all' and internal_open = 0 and held and claim then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 沒滿 18 歲的人，同意公開的勾一律不算（誰寫都擋）', 'true', guard::text, case when guard then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 現在沒有任何一個未滿 18 歲的人是公開的', '0', leaked::text, case when leaked = 0 then 'PASS' else 'FAIL' end from t
  union all select 3, '還在念高中的也開得了連結', '0', gates::text, case when gates = 0 then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 放鑰匙的那張表：開著 RLS、沒有政策、沒有發讀寫權限', 'true', tab::text, case when tab then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 沒登入的人叫得動的只有這三支', 'rc_public_join,rc_public_join_step,rc_public_profile_save_all', anon_list, case when anon_list = 'rc_public_join,rc_public_join_step,rc_public_profile_save_all' then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 內部的那幾支誰都不能直接叫', '0', internal_open::text, case when internal_open = 0 then 'PASS' else 'FAIL' end from t
  union all select 7, '★ email 已經在名單上的放著等人看；兩種情況回的東西一樣', 'true', held::text, case when held then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 登入之後接紀錄：只認確認過的 email、要登入', 'true', claim::text, case when claim then 'PASS' else 'FAIL' end from t
) x order by ord;
