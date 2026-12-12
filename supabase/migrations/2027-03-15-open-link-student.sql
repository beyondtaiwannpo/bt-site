-- ============================================================================
-- 2027-03-15 公開連結的標籤多一種「學員」
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- **接在 2027-03-14-link-order-and-age.sql 後面跑。先跑這一支，再把網站推上去。**
--
-- Paul 2026-12-11：「Can they not be associated with students?」「Just do the as students or label choices.」
--
-- 這一支做的事：
--   1. 開公開連結的時候，標籤可以選 student（原本七種，現在八種）。
--   2. 從掛 student 的連結加進來的新人，在名單上就是學員（people.kind = student），不是來賓。
--      其他標籤的連結照舊是來賓。email 已經在名單上的人照舊一個字都不改。
-- 活動信寄給誰的規則沒有動。沒有動任何一條 RLS 政策，沒有改任何一筆現有的資料。
-- ============================================================================
begin;

do $$ begin
  if to_regprocedure('public.rc_public_join_step(text, text, jsonb)') is null then
    raise exception '先跑 2027-03-14-link-order-and-age.sql，再跑這一支';
  end if;
end $$;

-- ---------- 1. 標籤多一種 ----------
alter table public.rc_open_links drop constraint if exists rc_open_links_label_check;
alter table public.rc_open_links add constraint rc_open_links_label_check
  check (label is null or label in ('student', 'speaker', 'mentor', 'mentee', 'volunteer', 'professor', 'admission_officer', 'connection'));

-- 內容就是 2027-03-07 那一支，只有標籤那一串多了 student。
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
  if v_label is not null and v_label not in ('student', 'speaker', 'mentor', 'mentee', 'volunteer', 'professor', 'admission_officer', 'connection') then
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

-- ---------- 2. 掛學員的連結，新人就是學員 ----------
-- 內容就是 2027-03-14 那一支，只有建人那一句的 kind 多看一眼連結的標籤。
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
    values (v_zh, v_en, case when v_adult and l.label is distinct from 'student' then 'guest' else 'student' end, case when v_adult then null else v_school end, v_year, v_email)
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
revoke all on function public.rc_public_join(text, jsonb) from public;
grant execute on function public.rc_public_join(text, jsonb) to anon, authenticated;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      (select pg_get_constraintdef(oid) like '%''student''%' from pg_constraint where conrelid = 'public.rc_open_links'::regclass and conname = 'rc_open_links_label_check') as tab,
      (select prosrc like '%not in (''student'', ''speaker''%' and prosrc like '%rc_can_manage()%' from pg_proc where oid = 'public.rc_open_link_save(uuid, jsonb)'::regprocedure) as save,
      (select prosrc like '%when v_adult and l.label is distinct from ''student'' then ''guest'' else ''student'' end%' from pg_proc where oid = 'public.rc_public_join(text, jsonb)'::regprocedure) as kind,
      not has_function_privilege('anon', 'public.rc_open_link_save(uuid, jsonb)', 'execute') as anon_out,
      has_function_privilege('anon', 'public.rc_public_join(text, jsonb)', 'execute') as anon_join
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是, case when tab and save and kind and anon_out and anon_join then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '連結的標籤收 student', 'true', tab::text, case when tab then 'PASS' else 'FAIL' end from t
  union all select 2, '開連結收 student；照舊要管得了紀錄的人', 'true', save::text, case when save then 'PASS' else 'FAIL' end from t
  union all select 3, '掛 student 的連結，新人在名單上是學員', 'true', kind::text, case when kind then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒登入的人開不了連結', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 5, '沒登入的人照舊填得了', 'true', anon_join::text, case when anon_join then 'PASS' else 'FAIL' end from t
) x order by ord;
