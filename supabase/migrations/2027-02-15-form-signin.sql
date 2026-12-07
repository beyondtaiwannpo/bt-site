-- 2027-02-15-form-signin.sql
-- 回饋表可以選「要先登入 BT 帳號才能填」。
--
-- Paul 2026-12-07：「there's going to be one kind of survey or form that requires sign in, and another that's anonymous」，
-- 聽完計畫回「Yes, both. Like i should get to choose if they need to sign in or not」。
--
-- ── 這一支做什麼 ──
-- 1. rc_forms 多一欄 require_signin（預設 false，也就是現在的樣子：拿到連結的人都可以填）。
-- 2. rc_set_signin(表單, 開或關)：改得動那一份表單的人才叫得動。個人連結的題目沒有這個開關。
-- 3. rc_public_form 多回這一欄，填寫頁才知道要不要先請人登入。
-- 4. rc_public_submit：這一欄開著的時候，沒登入的人送不進來；不匿名的表單，答案記在登入的那個人名下。
-- 5. rc_form_json 多回這一欄，後台的設定頁才畫得出那一格。
--
-- ── 沒有動的 ──
-- 沒有新的 RLS 政策，沒有新開給沒登入的人的函式（rc_set_signin 只給登入的人）。
-- 既有的表單全部是 false，跑完之後每一份的行為跟跑之前一樣，要有人去設定頁勾了才會變。
-- 報名表（forms / applications）與內部表單（tf_*）這一支沒有碰。
--
-- 可以重跑。三支抄過來的函式是從 2027-01-26-profile-question-sets.sql 那一版抄的，改的地方都標了 2027-02-15。

begin;

alter table public.rc_forms add column if not exists require_signin boolean not null default false;

-- ---------- 1. 抄過來的函式 ----------
create or replace function public.rc_form_json(p_form uuid)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', f.id, 'title', f.title, 'intro', f.intro, 'kind', f.kind, 'event_id', f.event_id, 'term_id', f.term_id, 'lang', f.lang,
                            'status', f.status, 'closes_at', f.closes_at, 'for_labels', to_jsonb(f.for_labels), 'anonymous', f.anonymous, 'require_signin', f.require_signin, 'token', f.token, 'source', f.source, 'owner', f.owner,
                            'event_title', (select coalesce(nullif(e.title_zh, ''), e.title_en) from public.events e where e.id = f.event_id),
                            'responses', (select count(*) from public.rc_responses r where r.form_id = f.id),
                            'created_at', f.created_at, 'updated_at', f.updated_at)
    from public.rc_forms f where f.id = p_form;
$$;

create or replace function public.rc_public_form(p_token text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'form', jsonb_build_object('id', f.id, 'title', f.title, 'intro', f.intro, 'kind', f.kind, 'lang', f.lang, 'anonymous', f.anonymous, 'require_signin', f.require_signin,
                               'event_title', (select coalesce(nullif(e.title_zh, ''), e.title_en) from public.events e where e.id = f.event_id),
                               'open', f.status = 'open' and (f.closes_at is null or f.closes_at > now())),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'ord', q.ord, 'key', q.key, 'label', q.label, 'help', q.help, 'type', q.type,
                    'required', q.required, 'options', to_jsonb(q.options), 'scale_min', q.scale_min, 'scale_max', q.scale_max, 'min_label', q.min_label, 'max_label', q.max_label,
                    'config', q.config, 'logic', q.logic)
                    order by q.ord, q.id), '[]'::jsonb) from public.rc_questions q where q.form_id = f.id))
    from public.rc_forms f where f.token = p_token and f.status <> 'draft' and f.kind <> 'profile';
$$;

create or replace function public.rc_public_submit(p_token text, p_answers jsonb, p_meta jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare f public.rc_forms%rowtype; q public.rc_questions; v_rid uuid; v_val text; v_vals jsonb := '{}'::jsonb; v_person uuid; v_band text; v_ok boolean; v_email text; v_name text;
        v_rules jsonb; v_acct text; v_signed boolean := false;   -- 2027-02-15
begin
  select * into f from public.rc_forms where token = p_token;
  -- 2027-01-26：個人連結的題目不是回饋表，用這條路送不進來（它的答案只從個人連結存）。
  if not found or f.kind = 'profile' then raise exception 'form_not_found' using errcode = 'P0001'; end if;
  if f.status <> 'open' or (f.closes_at is not null and f.closes_at <= now()) then raise exception 'form_closed' using errcode = 'P0001'; end if;
  -- 2027-02-15：這份表單要登入才能填，沒登入的人送不進來（畫面會先請他登入，這一行是真正的門）。
  if f.require_signin and auth.uid() is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if (select count(*) from public.rc_responses r where r.form_id = f.id and r.submitted_at > now() - interval '1 hour') >= 200 then raise exception 'too_many' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then raise exception 'bad_answers' using errcode = 'P0001'; end if;
  -- 這份表單所有的規則，帶著擁有者的題號（跳頁規則後面的題可能被跳過）。
  select coalesce(jsonb_agg(r || jsonb_build_object('owner_ord', rq.ord)), '[]'::jsonb) into v_rules
    from public.rc_questions rq,
         jsonb_array_elements(case when jsonb_typeof(rq.logic) = 'array' then rq.logic else '[]'::jsonb end) r
   where rq.form_id = f.id;
  -- 排版區塊（小標題、一段說明、換頁）不收答案：前端送了也不看。
  for q in select * from public.rc_questions where form_id = f.id and type not in ('heading', 'text', 'page') order by ord, id loop
    v_val := public.rc_norm_answer(q, p_answers->(q.id::text));
    -- 必填，而且沒有任何規則會影響它（影響它的交給前端，理由見檔頭）。
    if q.required and v_val = '' and not exists (
         select 1 from jsonb_array_elements(v_rules) r
          where (r->>'target' = q.id::text and coalesce(r->>'do', 'show') <> 'jump')
             or (r->>'do' = 'jump' and coalesce((r->>'owner_ord')::int, 0) < q.ord))
    then raise exception 'required:%', q.ord using errcode = 'P0001'; end if;
    v_vals := v_vals || jsonb_build_object(q.id::text, v_val);
  end loop;
  v_band := coalesce(nullif(p_meta->>'age_band', ''), 'unknown');
  if v_band not in ('under18', '18plus', 'unknown') then v_band := 'unknown'; end if;
  v_ok := coalesce((p_meta->>'contact_ok')::boolean, false);
  v_email := nullif(lower(trim(coalesce(p_meta->>'email', ''))), '');
  v_name := nullif(trim(coalesce(p_meta->>'name', '')), '');
  -- 2027-02-15：要登入、又不匿名的表單，這一份記在登入的那個人名下，不看他打的 email（打的 email 沒有驗證過，登入的帳號有）。
  -- 匿名的表單照舊：登入只是門，答案不掛人，除非他自己勾「可以 email 我」。
  if f.require_signin and not f.anonymous then
    v_person := public.rc_me_person();
    if v_person is null then   -- 帳號在名單上還沒有對到人：用他登入的 email 找，找不到就開一筆
      select nullif(lower(trim(u.email)), '') into v_acct from auth.users u where u.id = auth.uid();
      if v_acct is not null then v_person := public.rc_upsert_person(v_acct, null, null, 'student', null, null, 'feedback:' || f.id::text); end if;
    end if;
    v_signed := true;
  end if;
  if v_signed then
    v_name := null;   -- 名字用名單上的；他打的 email 與名字在這種表單上一律不看（就算帳號對不到人也不退回去用打的）
  elsif v_ok and v_email is not null then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = 'P0001'; end if;
    v_person := public.rc_upsert_person(v_email, v_name, null, 'student', null, null, 'feedback:' || f.id::text);
  elsif not f.anonymous and v_email is not null then
    v_person := public.rc_upsert_person(v_email, v_name, null, 'student', null, null, 'feedback:' || f.id::text);
  end if;
  insert into public.rc_responses (form_id, person_id, age_band, contact_ok, typed_name, source)
  values (f.id, v_person, v_band, v_ok and (case when v_signed then v_person is not null else v_email is not null end),   -- 2027-02-15：登入的人勾了「可以 email 我」，用的是他登入的 email
          case when v_person is null then '' else coalesce(v_name, '') end, 'site')
  returning id into v_rid;
  insert into public.rc_answers (response_id, question_id, value)
  select v_rid, key::uuid, value #>> '{}' from jsonb_each(v_vals) where value #>> '{}' <> '';
  return v_rid;
end $$;

-- ---------- 2. 開關 ----------
create or replace function public.rc_set_signin(p_form uuid, p_on boolean)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_old boolean; v_kind text; v_on boolean := coalesce(p_on, false);
begin
  if not public.rc_form_editor(p_form) then raise exception 'not_form_editor' using errcode = 'P0001'; end if;
  select require_signin, kind into v_old, v_kind from public.rc_forms where id = p_form for update;
  if not found then raise exception 'form_not_found' using errcode = 'P0001'; end if;
  -- 個人連結的題目跟著每一個人自己的連結走，那一條連結就是他的身分，沒有「要不要登入」這件事。
  if v_kind = 'profile' then raise exception 'not_for_sets' using errcode = 'P0001'; end if;
  update public.rc_forms set require_signin = v_on, updated_at = now() where id = p_form;
  if v_old is distinct from v_on then perform public.rc_log_it('form_signin', p_form, to_jsonb(v_old), to_jsonb(v_on)); end if;
  return v_on;
end $$;

revoke all on function public.rc_form_json(uuid) from public, anon, authenticated;
revoke all on function public.rc_public_form(text) from public;
grant execute on function public.rc_public_form(text) to anon, authenticated;
revoke all on function public.rc_public_submit(text, jsonb, jsonb) from public;
grant execute on function public.rc_public_submit(text, jsonb, jsonb) to anon, authenticated;
revoke all on function public.rc_set_signin(uuid, boolean) from public, anon;
grant execute on function public.rc_set_signin(uuid, boolean) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (
    select p.proname, regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body,
           has_function_privilege('anon', p.oid, 'execute') as anon_x, has_function_privilege('authenticated', p.oid, 'execute') as auth_x
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('rc_public_form', 'rc_public_submit', 'rc_set_signin', 'rc_form_json')
  ), t as (
    select
      (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rc_forms' and column_name = 'require_signin'
          and is_nullable = 'NO' and column_default = 'false') as col,
      (select count(*) from public.rc_forms where require_signin) as on_now,
      (select anon_x and body like '%require_signin%' and body like '%f.kind <> ''profile''%' from fn where proname = 'rc_public_form') as pub_form,
      (select anon_x and body like '%f.require_signin and auth.uid() is null%' and body like '%not_signed_in%' from fn where proname = 'rc_public_submit') as gate,
      (select body like '%f.require_signin and not f.anonymous then%' and body like '%v_person := public.rc_me_person()%' and body like '%from auth.users u where u.id = auth.uid()%' and body like '%case when v_signed then v_person is not null else v_email is not null end%'
              from fn where proname = 'rc_public_submit') as named,
      (select body like '%f.kind = ''profile''%' and body like '%form_closed%' and body like '%too_many%' and body like '%required:%' and body like '%bad_email%'
              and body like '%rc_norm_answer%' from fn where proname = 'rc_public_submit') as old_rules,
      (select not anon_x and auth_x and body like '%rc_form_editor(p_form)%' and body like '%not_for_sets%' from fn where proname = 'rc_set_signin') as switch,
      (select not anon_x and not auth_x and body like '%require_signin%' from fn where proname = 'rc_form_json') as form_json,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'rc\_%' and has_function_privilege('anon', p.oid, 'execute')) as anon_fns,
      (select count(*) from pg_policies where schemaname = 'public') as pol
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when col = 1 and pub_form and gate and named and old_rules and switch and form_json then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '回饋表多一欄「要登入才能填」，預設是不用', '1', col::text, case when col = 1 then 'PASS' else 'FAIL' end from t
  union all select 2, '填寫頁讀得到這一欄（沒登入也讀得到，才知道要先請人登入），照舊不給個人連結的題目', 'true', coalesce(pub_form::text, '（函式不在）'), case when pub_form then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 開著的時候，沒登入的人送不進來', 'true', coalesce(gate::text, '（函式不在）'), case when gate then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 要登入又不匿名：答案記在登入的那個人名下', 'true', coalesce(named::text, '（函式不在）'), case when named then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 原本的門都還在（關閉、一小時 200 份、必填、email 格式、個人連結的題目送不進來）', 'true', coalesce(old_rules::text, '（函式不在）'), case when old_rules then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 開關只有改得動那一份表單的人叫得動，沒登入叫不到，個人連結的題目不收', 'true', coalesce(switch::text, '（函式不在）'), case when switch then 'PASS' else 'FAIL' end from t
  union all select 7, '讀表單那一支前端直接叫不到，後台拿得到這一欄', 'true', coalesce(form_json::text, '（函式不在）'), case when form_json then 'PASS' else 'FAIL' end from t
  union all select 8, '（參考）現在有幾份表單開著這個開關，第一次跑應該是 0', '0', on_now::text, 'PASS' from t
  union all select 9, '（參考）開給沒登入的人的 rc_ 函式有幾支，這一支沒有多開', '（跑之前一樣）', anon_fns::text, 'PASS' from t
  union all select 10, '（參考）RLS 政策條數，這一支沒有動', '（跑之前一樣）', pol::text, 'PASS' from t
) x order by ord;
