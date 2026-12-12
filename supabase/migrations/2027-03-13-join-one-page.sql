-- ============================================================================
-- 2027-03-13 公開連結：跟個人連結同一頁，一次填完
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- **接在 2027-03-07-open-links.sql 與 2027-03-10-name-and-ig-fix.sql 後面跑。先跑這一支，再把網站推上去。**
--
-- Paul 2026-12-11：「can we not just make this page the … pages we make in the personal links?」
-- 原本：公開連結先問名字與 email，收信、登入之後才看得到題目。現在：打開就是題目，一次送出。
--
-- 這一支做的事：
--   1. rc_public_join_form(連結)：連結還開著的話，回這條連結的那幾套題目。連結的名字、標籤、收了幾個人照舊不回。
--   2. rc_public_join_full(連結, 資料)：先走原本的 rc_public_join（所有的門都在那一支，沒有改），新的人接著把答案存進他的紀錄。
--      **email 已經在名單上的：答案不寫進去**，放進 rc_join_held 等管紀錄的人看過。不然知道別人 email 的人就改得了別人的資料。
--      不管是哪一種，回的東西一模一樣（{ ok, adult }）。新的人的答案萬一存不進去（格式不對），人照建，答案一樣放進 rc_join_held。
--      未滿 18 歲的只留名字、email、學校、畢業年，答案一律不收。
--   3. rc_join_held_list()、rc_join_held_done(id, 要不要寫進去)：只有管紀錄的人叫得到。寫進去的時候只補有填的格子，
--      空的不會把原本的洗掉；同意公開那幾個勾照紀錄上原本的，不跟著改。處理完那一列就刪掉。
--   4. rc_join_mail 的字改掉（原本請他登入之後「繼續填」，現在已經填完了）。其他一個字都沒動。
-- 沒有動任何一條 RLS 政策。個人連結存的那幾支一支都沒改。
-- ============================================================================
begin;

-- ---------- 1. 等管紀錄的人看的答案 ----------
create table if not exists public.rc_join_held (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid references public.people(id) on delete cascade,
  link_id     uuid references public.rc_open_links(id) on delete set null,
  email       text not null,
  why         text not null check (why in ('existing', 'account', 'error')),
  set_ids     uuid[] not null default '{}',
  payload     jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists rc_join_held_person on public.rc_join_held (person_id);
create index if not exists rc_join_held_link on public.rc_join_held (link_id);
alter table public.rc_join_held enable row level security;
revoke all on public.rc_join_held from public, anon, authenticated;
comment on table public.rc_join_held is '從公開連結送來、沒有直接寫進紀錄的答案（多半是 email 已經在名單上）。管紀錄的人寫進去或丟掉之後，那一列就刪掉。2027-03-13。';

-- 一個人被「忘記」（forgotten_at）的時候，等著看的答案也要跟著刪。
create or replace function public.rc_join_held_forget()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if new.forgotten_at is not null then delete from public.rc_join_held where person_id = new.id; end if;
  return new;
end $$;
revoke all on function public.rc_join_held_forget() from public, anon, authenticated;
drop trigger if exists rc_join_held_forget on public.people;
create trigger rc_join_held_forget after update of forgotten_at on public.people for each row execute function public.rc_join_held_forget();

-- ---------- 2. 信 ----------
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
  v_sub := '用這個 email 登入 Beyond Taiwan' || '　' || 'Sign in to Beyond Taiwan with this email';
  v_body := '{name} 你好，' || E'\n\n' ||
    '剛剛有人在 Beyond Taiwan 的問卷上填了這個 email。如果是你，謝謝你花時間填。按下面的按鈕，用收到這封信的 email 登入，之後就可以改你的答案、放照片、看我們最新的活動。第一次會請你設一組密碼（用 Google 登入也可以，選同一個 email）。這個連結 30 天內有效，只有你用得了。' || E'\n\n' ||
    '如果不是你，不用理這封信，什麼都不會發生。' || E'\n\n' ||
    '{link}' ||
    E'\n\n[[en]]\n' ||
    'Hi {name},' || E'\n\n' ||
    'Someone just gave this email on a Beyond Taiwan questionnaire. If that was you, thank you for taking the time. Use the button below and sign in with the email this was sent to. After that you can change your answers, add a photo and see our latest events. The first time, you will set a password (Google sign-in works too, pick the same email). The link works for 30 days and only for you.' || E'\n\n' ||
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
-- 這條連結看哪幾套題目（內部用）。跟 rc_profile_sets_for 同一套規矩：每個人都有的排最前面，
-- 再來是連結上勾的；一套都沒勾過（null）就照連結的標籤。
create or replace function public.rc_open_link_sets(l public.rc_open_links)
returns uuid[] language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(f.id order by ('everyone' = any (f.for_labels)) desc, f.updated_at desc, f.id), '{}'::uuid[])
    from public.rc_forms f
   where f.kind = 'profile' and f.status = 'open'
     and ('everyone' = any (f.for_labels)
          or (l.set_ids is not null and f.id = any (l.set_ids))
          or (l.set_ids is null and l.label is not null and l.label = any (f.for_labels)));
$$;
revoke all on function public.rc_open_link_sets(public.rc_open_links) from public, anon, authenticated;

create or replace function public.rc_public_join_form(p_token text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select jsonb_build_object('state', 'open', 'lang', l.lang,
             'sets', coalesce((select jsonb_agg(public.rc_profile_set_json(x.id) || jsonb_build_object('for_labels', to_jsonb(f.for_labels)) order by x.n)
                                 from unnest(public.rc_open_link_sets(l)) with ordinality x(id, n) join public.rc_forms f on f.id = x.id), '[]'::jsonb))
      from public.rc_open_links l
     where l.token = p_token and l.revoked_at is null and l.expires_at > now() and l.uses < l.max_uses),
    jsonb_build_object('state', 'closed'));
$$;
revoke all on function public.rc_public_join_form(text) from public;
grant execute on function public.rc_public_join_form(text) to anon, authenticated;

-- 資料：{ name_zh, name_en, email, adult, agree, lang, school, grad_year, answers: { profile, rows, contacts, about } }。
-- answers 的四段就是個人連結那一頁存的時候送的四包（rc_public_profile_save、_rows_save、_contacts_save、_about_save）。
create or replace function public.rc_public_join_full(p_token text, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  l public.rc_open_links%rowtype; v_sets uuid[]; r jsonb; v_known uuid; v_account boolean; v_id uuid; v_tok text; v_why text;
  v_zh text := btrim(coalesce(p->>'name_zh', '')); v_en text := btrim(coalesce(p->>'name_en', ''));
  v_email text := lower(btrim(coalesce(p->>'email', ''))); a jsonb := coalesce(p->'answers', '{}'::jsonb); v_p jsonb;
begin
  if length(coalesce(p, '{}'::jsonb)::text) > 120000 or jsonb_typeof(a) <> 'object' then raise exception 'too_big' using errcode = 'P0001'; end if;
  if char_length(v_zh) > 40 or char_length(v_en) > 80 then raise exception 'bad_name' using errcode = 'P0001'; end if;
  -- 先鎖住這條連結：同一個 email 連送兩次，第二次要看得到第一次建的人。
  select * into l from public.rc_open_links where token = p_token for update;
  if not found then raise exception 'closed_link' using errcode = 'P0001'; end if;
  v_sets := public.rc_open_link_sets(l);
  v_known := public.rc_find_by_email(v_email);
  if v_known is null then select x.id into v_known from public.people x join auth.users u on u.id = x.profile_id where lower(u.email) = v_email limit 1; end if;
  v_account := exists (select 1 from auth.users u where lower(u.email) = v_email);

  -- 所有的門（開著沒有、一小時幾次、名字、email、滿 18 歲了沒、同意）與建人、排信，都在原本那一支。
  r := public.rc_public_join(p_token, (p - 'answers' - 'name_zh' - 'name_en') || jsonb_build_object('name', coalesce(nullif(v_zh, ''), v_en)));
  if coalesce(r->>'adult', '') <> 'true' then
    -- 未滿 18 歲：答案不收。兩種名字都填了的話補上另外那一個。
    if v_known is null and not v_account then
      update public.people set name_zh = coalesce(nullif(v_zh, ''), name_zh), name_en = coalesce(nullif(v_en, ''), name_en) where id = public.rc_find_by_email(v_email);
    end if;
    return r;
  end if;

  if v_known is not null then v_why := 'existing'; v_id := v_known;
  elsif v_account then v_why := 'account';
  else
    v_id := public.rc_find_by_email(v_email);
    select token into v_tok from public.rc_profile_links where person_id = v_id and revoked_at is null order by created_at desc limit 1;
    begin
      -- 他打的名字就是名單上的名字；email 已經由上面那一支記好了，答案裡的 email 不收。
      v_p := coalesce(a->'profile', '{}'::jsonb) || jsonb_build_object('adult', true, 'name_zh', v_zh, 'name_en', v_en);
      if jsonb_typeof(v_p->'contacts') = 'object' then v_p := jsonb_set(v_p, '{contacts}', (v_p->'contacts') - 'email'); end if;
      perform public.rc_public_profile_save(v_tok, v_p);
      if jsonb_typeof(a->'rows') = 'object' then perform public.rc_public_profile_rows_save(v_tok, (a->'rows') || '{"adult":true}'::jsonb); end if;
      if jsonb_typeof(a->'contacts') = 'object' then perform public.rc_public_profile_contacts_save(v_tok, (a->'contacts') || '{"adult":true}'::jsonb); end if;
      if jsonb_typeof(a->'about') = 'object' then perform public.rc_public_profile_about_save(v_tok, (a->'about') || '{"adult":true}'::jsonb); end if;
    exception when others then v_why := 'error';   -- 答案存不進去：人留著，答案等人看。回的東西照舊一樣。
    end;
  end if;
  -- 同一個 email 最多留五份沒處理的（擋灌水）。
  if v_why is not null and (select count(*) from public.rc_join_held h where h.email = v_email) < 5 then
    insert into public.rc_join_held (person_id, link_id, email, why, set_ids, payload)
    values (v_id, l.id, v_email, v_why, v_sets, jsonb_build_object('name_zh', v_zh, 'name_en', v_en, 'answers', a));
    perform public.rc_log_it('open_link_held', v_id, null, jsonb_build_object('link', l.id, 'why', v_why));
  end if;
  return r;
end $$;
revoke all on function public.rc_public_join_full(text, jsonb) from public;
grant execute on function public.rc_public_join_full(text, jsonb) to anon, authenticated;

-- ---------- 4. 管紀錄的人用的兩支 ----------
-- 一包裡有填字的那幾格（內部用）：空的、不是物件的都不算。
create or replace function public.rc_join_filled(p jsonb)
returns jsonb language sql immutable
as $$
  select case when jsonb_typeof(p) = 'object' then coalesce((select jsonb_object_agg(k, v) from jsonb_each(p) x(k, v) where btrim(coalesce(v #>> '{}', '')) <> '' and v <> 'null'::jsonb), '{}'::jsonb)
              else '{}'::jsonb end;
$$;
revoke all on function public.rc_join_filled(jsonb) from public, anon, authenticated;

-- 等著看的：一份一包，lines 是他填了字的每一格 { k, label, v, old }。label 是題目的字（固定的格子是空的，名稱由畫面照 k 印）。
create or replace function public.rc_join_held_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', h.id, 'person', h.person_id, 'name', case when h.person_id is not null then public.rc_person_name(h.person_id) end, 'email', h.email, 'why', h.why, 'at', h.created_at,
      'link_title', coalesce(l.title, ''),
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('k', z.k, 'label', z.label, 'v', z.v, 'old', z.old) order by z.ord, z.n), '[]'::jsonb) from (
          select 1 ord, 1::bigint n, 'name_zh' k, '' label, h.payload->>'name_zh' v, coalesce(pe.name_zh, '') old
          union all select 1, 2, 'name_en', '', h.payload->>'name_en', coalesce(pe.name_en, '')
          union all select 2, row_number() over (order by x.k), x.k, '', x.v #>> '{}', coalesce(to_jsonb(pf)->>x.k, '')
            from jsonb_each(public.rc_join_filled(h.payload->'answers'->'profile'->'profile')) x(k, v)
          union all select 3, row_number() over (order by x.k), x.k, '', x.v #>> '{}', coalesce(to_jsonb(pf)->>x.k, '')
            from jsonb_each(public.rc_join_filled(h.payload->'answers'->'about') - 'adult') x(k, v)
          union all select 4, row_number() over (order by x.k), 'contacts.' || x.k, '', x.v #>> '{}',
                 coalesce((select string_agg(i.value, '、') from public.rc_identities i where i.person_id = h.person_id and i.kind = x.k), '')
            from jsonb_each((public.rc_join_filled(h.payload->'answers'->'profile'->'contacts') || public.rc_join_filled(h.payload->'answers'->'contacts'->'contacts')) - 'email') x(k, v)
          union all select 5, row_number() over (), 'school', '', concat_ws(' ', s->>'name', nullif(concat_ws('–', nullif(s->>'from', ''), nullif(s->>'to', '')), '')), ''
            from jsonb_array_elements(case when jsonb_typeof(h.payload->'answers'->'rows'->'schools') = 'array' then h.payload->'answers'->'rows'->'schools' else '[]'::jsonb end) s
          union all select 6, row_number() over (), 'work', '', concat_ws(' ', s->>'org', s->>'title', nullif(concat_ws('–', nullif(s->>'from', ''), nullif(s->>'to', '')), '')), ''
            from jsonb_array_elements(case when jsonb_typeof(h.payload->'answers'->'rows'->'work') = 'array' then h.payload->'answers'->'rows'->'work' else '[]'::jsonb end) s
          union all select 7, row_number() over (order by q.ord nulls last, x.k), 'story', coalesce(q.label, x.k), x.v #>> '{}', coalesce(pf.story->>x.k, '')
            from jsonb_each(public.rc_join_filled(h.payload->'answers'->'profile'->'story')) x(k, v)
            left join lateral (select qq.label, qq.ord from public.rc_questions qq where qq.form_id = any (h.set_ids) and coalesce(qq.key, qq.id::text) = x.k order by qq.ord limit 1) q on true
        ) z where btrim(coalesce(z.v, '')) <> '')) order by h.created_at desc)
    -- 送的時候名單上還沒有他（只有帳號），後來加了：照 email 找回來。
    from (select z.id, coalesce(z.person_id, public.rc_find_by_email(z.email)) as person_id, z.link_id, z.email, z.why, z.set_ids, z.payload, z.created_at from public.rc_join_held z) h left join public.people pe on pe.id = h.person_id left join public.rc_profiles pf on pf.person_id = h.person_id
    left join public.rc_open_links l on l.id = h.link_id), '[]'::jsonb);
end $$;
revoke all on function public.rc_join_held_list() from public, anon;
grant execute on function public.rc_join_held_list() to authenticated;

-- 處理一份：p_apply 是 true 就把有填的格子寫進紀錄，false 就丟掉。兩種之後那一列都刪掉。
-- 寫進去走個人連結原本那四支（檢查、記錄、衝突的聯絡方式不搶，都照原本的），所以要借他的個人連結用一下，用完還原；沒有的話開一條、用完刪掉。
create or replace function public.rc_join_held_done(p_id uuid, p_apply boolean)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  h public.rc_join_held%rowtype; lk public.rc_profile_links%rowtype; pe public.people%rowtype; pf public.rc_profiles%rowtype;
  a jsonb; v_tok text; v_cur jsonb; v_schools jsonb; v_work jsonb;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  select * into h from public.rc_join_held where id = p_id for update;
  if not found then raise exception 'no_such_held' using errcode = 'P0001'; end if;
  h.person_id := coalesce(h.person_id, public.rc_find_by_email(h.email));
  if coalesce(p_apply, false) then
    select * into pe from public.people where id = h.person_id and forgotten_at is null for update;
    if not found then raise exception 'no_such_person' using errcode = 'P0001'; end if;
    select * into pf from public.rc_profiles where person_id = h.person_id;
    a := coalesce(h.payload->'answers', '{}'::jsonb);
    select * into lk from public.rc_profile_links where person_id = h.person_id and revoked_at is null order by created_at desc limit 1 for update;
    if lk.id is not null then
      v_tok := lk.token;
      update public.rc_profile_links set set_ids = h.set_ids, expires_at = now() + interval '1 hour', saves = 0, saves_from = null where id = lk.id;
    else
      v_tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
      insert into public.rc_profile_links (person_id, token, created_by, expires_at, set_ids) values (h.person_id, v_tok, auth.uid(), now() + interval '1 hour', h.set_ids);
    end if;
    perform public.rc_public_profile_save(v_tok, jsonb_build_object('adult', true,
      'name_zh', coalesce(nullif(h.payload->>'name_zh', ''), pe.name_zh, ''), 'name_en', coalesce(nullif(h.payload->>'name_en', ''), pe.name_en, ''),
      'profile', jsonb_build_object('city', coalesce(pf.city, ''), 'country', coalesce(pf.country, ''), 'job_title', coalesce(pf.job_title, ''), 'job_org', coalesce(pf.job_org, ''),
                                    'field', coalesce(pf.field, ''), 'bio', coalesce(pf.bio, '')) || public.rc_join_filled(a->'profile'->'profile'),
      'story', public.rc_join_filled(a->'profile'->'story'),
      'contacts', public.rc_join_filled(a->'profile'->'contacts') - 'email',
      -- 同意與意願照紀錄上原本的：送這一份的人不一定是本人。
      'share_profile', coalesce(pf.share_profile, false), 'share_story', coalesce(pf.share_story, false), 'contact_ok', coalesce(pf.contact_ok, false),
      'offer_speak', coalesce(pf.offer_speak, false), 'offer_mentor', coalesce(pf.offer_mentor, false)));
    if jsonb_typeof(a->'rows') = 'object' then
      -- 學校、工作：紀錄上原本的全部留著，同名的補上他填的，沒有的加在後面。
      v_cur := public.rc_public_profile_rows(v_tok);
      select coalesce(jsonb_agg(c.x || public.rc_join_filled(n.x) order by c.n), '[]'::jsonb) into v_schools
        from jsonb_array_elements(coalesce(v_cur->'schools', '[]'::jsonb)) with ordinality c(x, n)
        left join lateral (select y as x from jsonb_array_elements(case when jsonb_typeof(a->'rows'->'schools') = 'array' then a->'rows'->'schools' else '[]'::jsonb end) y
                            where lower(btrim(y->>'name')) = lower(btrim(c.x->>'name')) limit 1) n on true;
      select v_schools || coalesce(jsonb_agg(y), '[]'::jsonb) into v_schools from jsonb_array_elements(case when jsonb_typeof(a->'rows'->'schools') = 'array' then a->'rows'->'schools' else '[]'::jsonb end) y
       where not exists (select 1 from jsonb_array_elements(coalesce(v_cur->'schools', '[]'::jsonb)) c where lower(btrim(y->>'name')) = lower(btrim(c->>'name')));
      select coalesce(jsonb_agg(c.x || public.rc_join_filled(n.x) order by c.n), '[]'::jsonb) into v_work
        from jsonb_array_elements(coalesce(v_cur->'work', '[]'::jsonb)) with ordinality c(x, n)
        left join lateral (select y as x from jsonb_array_elements(case when jsonb_typeof(a->'rows'->'work') = 'array' then a->'rows'->'work' else '[]'::jsonb end) y
                            where lower(btrim(y->>'org')) = lower(btrim(c.x->>'org')) and lower(btrim(coalesce(y->>'title', ''))) = lower(btrim(coalesce(c.x->>'title', ''))) limit 1) n on true;
      select v_work || coalesce(jsonb_agg(y), '[]'::jsonb) into v_work from jsonb_array_elements(case when jsonb_typeof(a->'rows'->'work') = 'array' then a->'rows'->'work' else '[]'::jsonb end) y
       where not exists (select 1 from jsonb_array_elements(coalesce(v_cur->'work', '[]'::jsonb)) c
                          where lower(btrim(y->>'org')) = lower(btrim(c->>'org')) and lower(btrim(coalesce(y->>'title', ''))) = lower(btrim(coalesce(c->>'title', ''))));
      perform public.rc_public_profile_rows_save(v_tok, jsonb_build_object('adult', true, 'schools', v_schools, 'work', v_work));
    end if;
    perform public.rc_public_profile_contacts_save(v_tok, jsonb_build_object('adult', true, 'contacts', public.rc_join_filled(a->'contacts'->'contacts')));
    perform public.rc_public_profile_about_save(v_tok, (public.rc_join_filled(a->'about') - 'adult') || '{"adult":true}'::jsonb);
    if lk.id is not null then
      update public.rc_profile_links set set_ids = lk.set_ids, expires_at = lk.expires_at, saves = lk.saves, saves_from = lk.saves_from, submitted_at = lk.submitted_at where id = lk.id;
    else delete from public.rc_profile_links where token = v_tok;
    end if;
  end if;
  delete from public.rc_join_held where id = p_id;
  perform public.rc_log_it(case when coalesce(p_apply, false) then 'open_link_held_apply' else 'open_link_held_drop' end, h.person_id, null, jsonb_build_object('link', h.link_id));
  return coalesce(p_apply, false);
end $$;
revoke all on function public.rc_join_held_done(uuid, boolean) from public, anon;
grant execute on function public.rc_join_held_done(uuid, boolean) to authenticated;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with f as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as src,
           has_function_privilege('anon', p.oid, 'execute') as anon_x, has_function_privilege('authenticated', p.oid, 'execute') as auth_x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('rc_public_join_form', 'rc_public_join_full', 'rc_join_held_list', 'rc_join_held_done', 'rc_open_link_sets', 'rc_join_filled', 'rc_join_held_forget', 'rc_join_mail')
  ), t as (
    select
      (select relrowsecurity from pg_class where oid = 'public.rc_join_held'::regclass)
        and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rc_join_held')
        and not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) pr where has_table_privilege(r, 'public.rc_join_held', pr)) as tab,
      (select string_agg(proname, ',' order by proname) from f where anon_x) as anon_two,
      (select count(*) from f where proname in ('rc_join_held_list', 'rc_join_held_done') and auth_x and src like '%rc_can_manage()%') as mgr,
      (select count(*) from f where proname in ('rc_open_link_sets', 'rc_join_filled', 'rc_join_held_forget', 'rc_join_mail') and (anon_x or auth_x)) as internal_open,
      (select src like '%r := public.rc_public_join(p_token%' and src like '%v_why := ''existing''%' and src not like '%jsonb_build_object(''ok''%' from f where proname = 'rc_public_join_full') as held,
      (select src not like '%''title'', l.title%' and src not like '%max_uses''%' from f where proname = 'rc_public_join_form') as form_small,
      (select src like '%''share_profile'', coalesce(pf.share_profile, false)%' from f where proname = 'rc_join_held_done') as consent,
      exists (select 1 from pg_trigger where tgname = 'rc_join_held_forget' and tgrelid = 'public.people'::regclass) as trg,
      (select src like '%問卷上填了這個 email%' from f where proname = 'rc_join_mail') as mail
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when tab and anon_two = 'rc_public_join_form,rc_public_join_full' and mgr = 2 and internal_open = 0 and held and form_small and consent and trg and mail then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 等著看的那張表：開著 RLS、沒有政策、沒有發讀寫權限', 'true', tab::text, case when tab then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 沒登入的人多叫得動的只有兩支', 'rc_public_join_form,rc_public_join_full', anon_two, case when anon_two = 'rc_public_join_form,rc_public_join_full' then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 看與處理：只有管紀錄的人', '2', mgr::text, case when mgr = 2 then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 內部的那幾支誰都不能直接叫', '0', internal_open::text, case when internal_open = 0 then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 走原本那一支的門；email 已經在名單上的放著等人看；回的東西照原本那一支', 'true', held::text, case when held then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 看題目那一支不回連結的名字與收了幾個人', 'true', form_small::text, case when form_small then 'PASS' else 'FAIL' end from t
  union all select 7, '★ 寫進紀錄的時候，同意公開的勾照原本的', 'true', consent::text, case when consent then 'PASS' else 'FAIL' end from t
  union all select 8, '一個人被忘記的時候，等著看的答案一起刪', 'true', trg::text, case when trg then 'PASS' else 'FAIL' end from t
  union all select 9, '信的字換成新的', 'true', mail::text, case when mail then 'PASS' else 'FAIL' end from t
) x order by ord;
