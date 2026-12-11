-- ============================================================================
-- 2027-03-07 公開連結：名單上還沒有的人，自己把自己加進名單
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- **接在 2027-03-06-profile-link-picks.sql 後面跑**（也要跑過 2027-02-19-meeting-mail-cron.sql 與 2027-01-25-profile-link-account.sql）。
--
-- Paul 2026-12-11：「I'm building the link for entire stranger that can build a new person in the databases. So yeah, build that.」
-- 問了三件事，他的回答：
--   1. 填的 email 已經在名單上：不建第二個人，把開帳號的信寄到那個 email。
--   2. 新的人直接進名單，標「自己加的，還沒看過」。
--   3. 未滿 18 歲的也可以用（Claude 提過不建議，Paul 選了可以）。
--
-- 原本的樣子：個人連結（/profile/?t=…）一定要 BT 先在名單上有這個人才開得出來。完全陌生的人沒有路可以自己進名單。
--
-- 這一支做的事：
--   1. 新的表 rc_open_links（公開連結）：一條連結誰拿到都能用。管紀錄的人開的時候決定：新的人掛哪一個標籤、之後看哪幾套題目、
--      幾天過期（最多 90 天）、最多收幾個人（最多 500）。可以撤銷。
--   2. 新的表 rc_joins：哪一個人是從哪一條公開連結自己加進來的、什麼時候、他勾同意的時間、管的人看過了沒。一個人一列。
--   3. 沒登入的人叫得動的只有兩支：
--        rc_public_join_info(連結)   只回這條連結還開著沒有，與預設語言。連結的名字、標籤、收了幾個人都不回。
--        rc_public_join(連結, 資料)  資料是名字、email、滿 18 歲了沒、同意；未滿 18 歲再加學校與高中畢業年。
--      **不管那個 email 在不在名單上，rc_public_join 回的東西一模一樣**（{ ok, adult }），拿連結的人探不出誰在名單上。差別只在信箱裡：
--        - email 是新的、滿 18：建一個人（來賓）、掛標籤、先開好他的個人連結（勾的那幾套題目），寄一封信請他用那個 email 登入。
--          他登入之後就是名單上這一個人（走 2027-01-25 那一條認領的路，不會多一列），接著填他的個人檔案。
--        - email 是新的、未滿 18：建一個人（學員）、記學校與畢業年。不寄信、不開個人連結（未成年一律不對外，個人連結那一道門照舊擋他）。
--        - email 已經在名單上：一列都不建、名單上那一列一個字都不改。滿 18、那個人還沒有帳號、也不是還在念高中的學員：
--          把同一種信寄到那個 email（只有信箱的主人收得到）。其他情況只記一筆給管紀錄的人。
--        - email 已經有帳號但名單上沒有他：不建、不寄，記一筆。他直接登入就可以。
--      一條連結一小時最多收 40 次（填得對、送得進來的才算；填錯被擋的不算，那種回答跟 email 是誰無關），擋拿連結的人拿來亂建、亂寄、一個一個試 email。
--   4. 管紀錄的人用的三支：rc_open_link_save（開、改、撤銷）、rc_open_links（列出連結與自己加進來的人）、rc_join_seen（標成看過了）。
--   5. 信：用既有的那一種（profile_account，按鈕連到 /app/?invite=碼），字是這一支自己帶的（中英各一段），
--      **不讀後台「信件文案」那一份**，因為那一份寫的是「謝謝你填了 BT 的個人檔案」，這裡他還沒填。要改字改這一支裡的 rc_join_mail。
--      mail_outbox 的種類清單、mail_button_url、send_pending_mail 都沒有動。
--
-- 誰看得到什麼：
--   - 兩張新表都開著 RLS、沒有任何政策、不發任何讀寫權限，只有函式碰得到。沒有動任何一條既有的 RLS 政策。
--   - 沒登入的人多的一條路：在名單上**新增**一列（他自己）。讀不到名單上任何東西，也改不到任何既有的一列。
--   - 沒有重寫任何一支既有的函式。
--
-- 沒跑這一支的時候：後台「公開連結」那一塊只印一句要先跑這一支；/profile/?j=… 顯示「這條連結現在不能用」。
-- ============================================================================

begin;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rc_profile_links' and column_name = 'set_ids') then
    raise exception '先跑 2027-03-06-profile-link-picks.sql，再跑這一支';
  end if;
  if not coalesce((select prosrc like '%bt.mail_internal%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'public' and p.proname = 'meeting_try_send' limit 1), false) then
    raise exception '先跑 2027-02-19-meeting-mail-cron.sql，再跑這一支';
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_claim_connection') then
    raise exception '先跑 2027-01-25-profile-link-account.sql，再跑這一支';
  end if;
end $$;

-- ---------- 1. 兩張表 ----------
create table if not exists public.rc_open_links (
  id          uuid primary key default gen_random_uuid(),
  token       text not null unique,
  title       text not null default '' check (char_length(title) <= 80),
  label       text check (label is null or label in ('speaker', 'mentor', 'mentee', 'volunteer', 'professor', 'admission_officer', 'connection')),
  set_ids     uuid[],
  lang        text not null default 'zh' check (lang in ('zh', 'en')),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  max_uses    int not null default 100 check (max_uses between 1 and 500),
  uses        int not null default 0,
  tries       int not null default 0,
  tries_from  timestamptz
);
alter table public.rc_open_links enable row level security;
revoke all on public.rc_open_links from public, anon, authenticated;
comment on table public.rc_open_links is '公開連結（/profile/?j=token）：名單上還沒有的人自己把自己加進名單。uses 是建了幾個新的人，tries 是這一小時送了幾次。2027-03-07。';
comment on column public.rc_open_links.label is '新的人（滿 18 歲的）掛哪一個標籤。null 是不掛。';
comment on column public.rc_open_links.set_ids is '新的人的個人連結看哪幾套題目（跟 rc_profile_links.set_ids 同一個意思）。null 是照標籤。';

create table if not exists public.rc_joins (
  person_id  uuid primary key references public.people(id) on delete cascade,
  link_id    uuid references public.rc_open_links(id) on delete set null,
  adult      boolean not null,
  agreed_at  timestamptz not null,
  joined_at  timestamptz not null default now(),
  seen_at    timestamptz,
  seen_by    uuid references public.profiles(id) on delete set null
);
alter table public.rc_joins enable row level security;
revoke all on public.rc_joins from public, anon, authenticated;
comment on table public.rc_joins is '從公開連結自己加進名單的人。agreed_at 是他勾「同意 BT 保存這些資料」的時間；seen_at 是管紀錄的人按「看過了」的時間。2027-03-07。';

-- ---------- 2. 信（內部用，前端叫不到）----------
-- 開一組綁著這個人與這個 email 的碼，排一封信。回 true 是排了一封。
-- 不排的情況：這個人已經有一組活著的邀請、這個 email 綁在另一個人活著的邀請上、這個人今天已經開了三組。
-- 字是這裡自己帶的，中英合成一封（寄的時候照收信人的語言只留一種，跟其他的信同一套）。
create or replace function public.rc_join_mail(p_person uuid, p_email text, p_lang text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_code text; n int; v_name text; v_link text; v_sub text; v_body text;
  v_lang text := case when p_lang in ('zh', 'en') then p_lang else 'zh' end;
begin
  if exists (select 1 from public.invite_codes where person_id = p_person and email is not null and uses_left > 0 and revoked_at is null
               and (expires_at is null or expires_at > now())) then return false; end if;
  if exists (select 1 from public.invite_codes where lower(email) = p_email and person_id is distinct from p_person and uses_left > 0 and revoked_at is null
               and (expires_at is null or expires_at > now())) then return false; end if;
  select count(*) into n from public.invite_codes where person_id = p_person and grants = 'connection' and created_at > now() - interval '1 day';
  if n >= 3 then return false; end if;
  loop
    v_code := 'bt-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
    exit when not exists (select 1 from public.invite_codes where upper(btrim(code)) = upper(v_code));
  end loop;
  insert into public.invite_codes (code, uses_left, grants, person_id, email, expires_at, invited_by, lang)
  values (v_code, 1, 'connection', p_person, p_email, now() + interval '30 days', null, v_lang);
  select coalesce(nullif(btrim(pe.name_zh), ''), nullif(btrim(pe.name_en), ''), '') into v_name from public.people pe where pe.id = p_person;
  v_link := 'https://beyondtaiwannpo.com/app/?invite=' || v_code || case when v_lang = 'en' then '&lang=en' else '&lang=zh' end;
  v_sub := '用這個 email 登入 Beyond Taiwan，繼續填你的資料' || '　' || 'Sign in to Beyond Taiwan with this email to continue';
  v_body := '{name} 你好，' || E'\n\n' ||
    '剛剛有人在 Beyond Taiwan 的連結上留了這個 email。如果是你，按下面的按鈕，用收到這封信的 email 登入，就可以繼續填你的資料。第一次會請你設一組密碼（用 Google 登入也可以，選同一個 email）。這個連結 30 天內有效，只有你用得了。' || E'\n\n' ||
    '如果不是你，不用理這封信，什麼都不會發生。' || E'\n\n' ||
    '{link}' ||
    E'\n\n[[en]]\n' ||
    'Hi {name},' || E'\n\n' ||
    'Someone just left this email on a Beyond Taiwan link. If that was you, use the button below and sign in with the email this was sent to, then carry on filling in your details. The first time, you will set a password (Google sign-in works too, pick the same email). The link works for 30 days and only for you.' || E'\n\n' ||
    'If it was not you, ignore this email and nothing will happen.' || E'\n\n' ||
    '{link}';
  v_sub  := public.invite_fill(v_sub, v_name, '', '', v_link, 'Beyond Taiwan');
  v_body := public.invite_fill(v_body, v_name, '', '', v_link, 'Beyond Taiwan') || public.mail_tail('profile_account');
  insert into public.mail_outbox (to_email, subject, body, kind, invite_code, lang)
  values (p_email, v_sub, v_body, 'profile_account', v_code, v_lang);
  return true;
end $$;
revoke all on function public.rc_join_mail(uuid, text, text) from public, anon, authenticated;

-- ---------- 3. 沒登入的人叫得動的兩支 ----------
-- 這條連結還開著沒有。不對、過期、撤銷、收滿，一律回 closed，分不出是哪一種。
create or replace function public.rc_public_join_info(p_token text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce((select jsonb_build_object('state', 'open', 'lang', l.lang) from public.rc_open_links l
                    where l.token = p_token and l.revoked_at is null and l.expires_at > now() and l.uses < l.max_uses),
                  jsonb_build_object('state', 'closed'));
$$;
revoke all on function public.rc_public_join_info(text) from public;
grant execute on function public.rc_public_join_info(text) to anon, authenticated;

-- 自己加進名單。**email 在不在名單上，回的東西都一樣。**
create or replace function public.rc_public_join(p_token text, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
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
    if v_adult and pe.forgotten_at is null and pe.profile_id is null and not v_has_account
       and not (pe.kind = 'student' and (pe.grad_year is null or pe.grad_year >= v_this)) then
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
end $$;
revoke all on function public.rc_public_join(text, jsonb) from public;
grant execute on function public.rc_public_join(text, jsonb) to anon, authenticated;

-- ---------- 4. 管紀錄的人用的三支 ----------
create or replace function public.rc_open_link_json(l public.rc_open_links)
returns jsonb language sql stable
as $$
  select jsonb_build_object('id', l.id, 'token', l.token, 'title', l.title, 'label', l.label, 'set_ids', to_jsonb(l.set_ids), 'lang', l.lang,
    'created_at', l.created_at, 'expires_at', l.expires_at, 'revoked_at', l.revoked_at, 'max_uses', l.max_uses, 'uses', l.uses,
    'live', (l.revoked_at is null and l.expires_at > now() and l.uses < l.max_uses));
$$;
revoke all on function public.rc_open_link_json(public.rc_open_links) from public, anon, authenticated;

-- 開、改、撤銷。p_id 是 null 就是開一條新的。
create or replace function public.rc_open_link_save(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare l public.rc_open_links%rowtype; v_sets uuid[]; v_label text; v_days int; v_max int; v_title text; v_lang text;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if p_id is not null then
    select * into l from public.rc_open_links where id = p_id for update;
    if not found then raise exception 'no_such_link' using errcode = 'P0001'; end if;
  end if;
  if p->>'action' = 'revoke' then
    if p_id is null then raise exception 'no_such_link' using errcode = 'P0001'; end if;
    update public.rc_open_links set revoked_at = coalesce(revoked_at, now()) where id = p_id returning * into l;
    perform public.rc_log_it('open_link_revoke', null, null, jsonb_build_object('link', p_id));
    return public.rc_open_link_json(l);
  end if;

  v_title := left(btrim(coalesce(p->>'title', l.title, '')), 80);
  v_label := case when p ? 'label' then nullif(p->>'label', '') else l.label end;
  if v_label is not null and v_label not in ('speaker', 'mentor', 'mentee', 'volunteer', 'professor', 'admission_officer', 'connection') then
    raise exception 'bad_label' using errcode = 'P0001';
  end if;
  v_lang := case when p->>'lang' in ('zh', 'en') then p->>'lang' else coalesce(l.lang, 'zh') end;
  v_max := coalesce(nullif(p->>'max_uses', '')::int, l.max_uses, 100);
  if v_max < 1 or v_max > 500 then raise exception 'bad_max' using errcode = 'P0001'; end if;
  -- 勾的題目：沒給這一格就不動（新的連結是 null，照標籤）；給了就照給的，每一套都要是開放中的個人連結題目。
  if p ? 'set_ids' and jsonb_typeof(p->'set_ids') = 'array' then
    select coalesce(array_agg(distinct x::uuid), '{}'::uuid[]) into v_sets from jsonb_array_elements_text(p->'set_ids') x
     where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    if coalesce(array_length(v_sets, 1), 0) > 20 then raise exception 'too_many_sets' using errcode = 'P0001'; end if;
    if exists (select 1 from unnest(v_sets) x where not exists (select 1 from public.rc_forms f where f.id = x and f.kind = 'profile' and f.status = 'open')) then
      raise exception 'set_not_open' using errcode = 'P0001';
    end if;
  elsif p ? 'set_ids' then v_sets := null;
  else v_sets := l.set_ids;
  end if;

  if p_id is null then
    v_days := coalesce(nullif(p->>'days', '')::int, 30);
    if v_days < 1 or v_days > 90 then raise exception 'bad_days' using errcode = 'P0001'; end if;
    insert into public.rc_open_links (token, title, label, set_ids, lang, created_by, expires_at, max_uses)
    values (replace(gen_random_uuid()::text, '-', ''), v_title, v_label, v_sets, v_lang, auth.uid(), now() + make_interval(days => v_days), v_max)
    returning * into l;
    perform public.rc_log_it('open_link_create', null, null, jsonb_build_object('link', l.id, 'label', v_label, 'days', v_days, 'max_uses', v_max));
  else
    update public.rc_open_links set title = v_title, label = v_label, set_ids = v_sets, lang = v_lang, max_uses = v_max where id = p_id returning * into l;
    perform public.rc_log_it('open_link_edit', null, null, jsonb_build_object('link', l.id, 'label', v_label, 'max_uses', v_max));
  end if;
  return public.rc_open_link_json(l);
end $$;
revoke all on function public.rc_open_link_save(uuid, jsonb) from public, anon;
grant execute on function public.rc_open_link_save(uuid, jsonb) to authenticated;

-- 列出來：連結（新的在前面）與自己加進來的人（還沒看過的在前面，最多 300 位）。
create or replace function public.rc_open_links()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'links', coalesce((select jsonb_agg(public.rc_open_link_json(l) order by l.created_at desc) from public.rc_open_links l), '[]'::jsonb),
    'joined', coalesce((select jsonb_agg(x.j order by x.seen, x.at desc) from (
        select jsonb_build_object('person', j.person_id, 'name', public.rc_person_name(j.person_id), 'kind', pe.kind, 'adult', j.adult,
                 'at', j.joined_at, 'seen', j.seen_at is not null, 'link', j.link_id, 'link_title', coalesce(l.title, ''),
                 'account', pe.profile_id is not null) as j,
               (j.seen_at is not null) as seen, j.joined_at as at
          from public.rc_joins j join public.people pe on pe.id = j.person_id and pe.forgotten_at is null
          left join public.rc_open_links l on l.id = j.link_id
         order by (j.seen_at is not null), j.joined_at desc limit 300) x), '[]'::jsonb));
end $$;
revoke all on function public.rc_open_links() from public, anon;
grant execute on function public.rc_open_links() to authenticated;

-- 標成看過了（或改回沒看過）。
create or replace function public.rc_join_seen(p_person uuid, p_seen boolean)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  update public.rc_joins set seen_at = case when coalesce(p_seen, true) then coalesce(seen_at, now()) else null end,
         seen_by = case when coalesce(p_seen, true) then coalesce(seen_by, auth.uid()) else null end
   where person_id = p_person;
  if not found then raise exception 'no_such_person' using errcode = 'P0001'; end if;
  return coalesce(p_seen, true);
end $$;
revoke all on function public.rc_join_seen(uuid, boolean) from public, anon;
grant execute on function public.rc_join_seen(uuid, boolean) to authenticated;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with f as (
    select p.proname, p.prosrc,
           has_function_privilege('anon', p.oid, 'execute') as anon_x,
           has_function_privilege('authenticated', p.oid, 'execute') as auth_x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('rc_public_join_info', 'rc_public_join', 'rc_join_mail', 'rc_open_link_save', 'rc_open_links', 'rc_join_seen', 'rc_open_link_json')
  ), t as (
    select
      (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('rc_open_links', 'rc_joins')) as tabs,
      (select count(*) from pg_class where oid in ('public.rc_open_links'::regclass, 'public.rc_joins'::regclass) and relrowsecurity) as rls_on,
      (select count(*) from pg_policies where schemaname = 'public' and tablename in ('rc_open_links', 'rc_joins')) as pols,
      (select bool_or(has_table_privilege(r, c, pr)) from unnest(array['anon', 'authenticated']) r, unnest(array['public.rc_open_links', 'public.rc_joins']) c,
              unnest(array['select', 'insert', 'update', 'delete']) pr) as table_open,
      (select count(*) from f where proname in ('rc_public_join_info', 'rc_public_join') and anon_x) as anon_two,
      (select count(*) from f where proname not in ('rc_public_join_info', 'rc_public_join') and anon_x) as anon_more,
      (select count(*) from f where proname in ('rc_open_link_save', 'rc_open_links', 'rc_join_seen') and auth_x and prosrc like '%rc_can_manage()%') as mgr_three,
      (select count(*) from f where proname in ('rc_join_mail', 'rc_open_link_json') and (anon_x or auth_x)) as internal_open,
      coalesce((select prosrc from f where proname = 'rc_public_join'), '') as src_j,
      coalesce((select prosrc from f where proname = 'rc_join_mail'), '') as src_m,
      coalesce((select prosrc from f where proname = 'rc_public_join_info'), '') as src_i,
      (select count(*) from public.rc_open_links) as n_links,
      (select count(*) from public.rc_joins) as n_joins
  ), c as (
    select *,
      (src_j like '%return jsonb_build_object(''ok'', true, ''adult'', v_adult)%'
        and (length(src_j) - length(replace(src_j, 'return jsonb_build_object', ''))) / length('return jsonb_build_object') = 1) as same_answer,
      (src_j like '%l.tries >= 40%' and src_j like '%l.uses >= l.max_uses%' and src_j like '%need_agree%') as limits,
      (src_j like '%pe.kind = ''student'' and (pe.grad_year is null or pe.grad_year >= v_this)%' and src_j like '%if v_adult then%'
        and src_j like '%case when v_adult then ''guest'' else ''student'' end%') as minors,
      (src_j not like '%update public.people%' and src_j not like '%delete from%' and src_j not like '%rc_upsert_person%') as no_touch,
      (src_m like '%''profile_account''%' and src_m like '%n >= 3%' and src_m like '%person_id is distinct from p_person%') as mail_ok,
      (src_i not like '%title%' and src_i not like '%label%' and src_i not like '%uses''%') as info_small
    from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when tabs = 2 and rls_on = 2 and pols = 0 and not table_open and anon_two = 2 and anon_more = 0 and mgr_three = 3 and internal_open = 0
              and same_answer and limits and minors and no_touch and mail_ok and info_small then 'PASS' else 'FAIL' end as 結果 from c
  union all select 1, '兩張新表都在', '2', tabs::text, case when tabs = 2 then 'PASS' else 'FAIL' end from c
  union all select 2, '★ 兩張表都開著 RLS、沒有政策、沒有發任何讀寫權限', '2|0|false', rls_on::text || '|' || pols::text || '|' || table_open::text, case when rls_on = 2 and pols = 0 and not table_open then 'PASS' else 'FAIL' end from c
  union all select 3, '★ 沒登入的人叫得動的只有兩支（看連結開著沒有、自己加進名單）', '2|0', anon_two::text || '|' || anon_more::text, case when anon_two = 2 and anon_more = 0 then 'PASS' else 'FAIL' end from c
  union all select 4, '★ 開連結、列出來、標成看過了：登入才叫得到，進去再看是不是管紀錄的人', '3', mgr_three::text, case when mgr_three = 3 then 'PASS' else 'FAIL' end from c
  union all select 5, '★ 排信那一支與內部的小函式誰都不能直接叫', '0', internal_open::text, case when internal_open = 0 then 'PASS' else 'FAIL' end from c
  union all select 6, '★ 自己加進名單那一支只有一個回的地方，email 在不在名單上回的都一樣', 'true', same_answer::text, case when same_answer then 'PASS' else 'FAIL' end from c
  union all select 7, '★ 一小時 40 次、收滿就關、要勾同意', 'true', limits::text, case when limits then 'PASS' else 'FAIL' end from c
  union all select 8, '★ 未滿 18 歲的建成學員、不開個人連結、不寄信；名單上還在念高中的學員不寄信', 'true', minors::text, case when minors then 'PASS' else 'FAIL' end from c
  union all select 9, '★ 那一支不改、不刪名單上任何既有的一列', 'true', no_touch::text, case when no_touch then 'PASS' else 'FAIL' end from c
  union all select 10, '★ 信：用開帳號那一種、一個人一天最多三組、不搶別人的邀請', 'true', mail_ok::text, case when mail_ok then 'PASS' else 'FAIL' end from c
  union all select 11, '★ 看連結開著沒有那一支不回連結的名字、標籤、收了幾個人', 'true', info_small::text, case when info_small then 'PASS' else 'FAIL' end from c
  union all select 12, '（參考）公開連結幾條、自己加進來的人幾位', '', n_links::text || '|' || n_joins::text, 'PASS' from c
) x order by ord;
