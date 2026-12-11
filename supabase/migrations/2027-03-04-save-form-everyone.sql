-- 「每個人都有」那一套題目存不進去　2027-03-04（寫於 2026-12-11）
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑，不動任何資料。最後印一張 PASS / FAIL 表，每一列都要是 PASS。
-- **要先跑過 2027-01-26-profile-question-sets.sql 與 2027-02-14-profile-everyone.sql。**
--
-- Paul 2026-12-11：後台「更多關於你（每個人都有）」那一套，改開頭那一段話存不進去，跳「這一種標籤資料庫還不收」。
--
-- 為什麼：2027-02-14 讓 rc_forms.for_labels 收得了 everyone（表的檢查改了），但存設定的函式 rc_save_form（2027-01-26）
--   自己還有一份十一種標籤的清單，沒有 everyone。那一套勾著「每個人」，所以名稱、開頭那段話、語言、標籤，改哪一格都整筆被擋。
--   那一套是 2027-02-14 直接用 SQL 建的，從來沒有從後台存過一次，所以當時沒有發現。
--
-- 這一支只做一件事：rc_save_form 照 2027-01-26 的版本重新定義一次，清單多一個 everyone，其他一個字都沒改。
--   沒有新的表、沒有動 RLS、沒有動任何資料。權限照舊：只有登入的人叫得到，裡面的門照舊（rc_can_manage、rc_form_editor）。
--
-- ⚠ 之後如果重跑 2027-01-26-profile-question-sets.sql，要再跑一次這一支，不然 rc_save_form 會被換回不認得 everyone 的版本。

create or replace function public.rc_save_form(p_form uuid, p_data jsonb, p_questions jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid; v_old public.rc_forms%rowtype; v_has int := 0; v_anon boolean; v_title text; v_kind text; v_event uuid;
  q jsonb; i int := 0; v_qid uuid; v_want uuid; v_keep uuid[] := '{}'; v_type text; v_opts text[]; v_min int; v_max int;
  v_prev public.rc_questions%rowtype; v_key text; v_label text; v_cfg jsonb; v_logic jsonb; v_lmin text; v_lmax text; v_s text;
  v_labels text[];
begin
  v_title := trim(coalesce(p_data->>'title', ''));
  v_event := nullif(p_data->>'event_id', '')::uuid;
  if p_form is null then
    v_kind := coalesce(nullif(p_data->>'kind', ''), 'post-event');
    if v_kind not in ('post-event', 'alumni-yearly', 'pair-mentor', 'pair-mentee', 'other', 'profile') then raise exception 'bad_kind' using errcode = 'P0001'; end if;
    -- 2027-01-26：個人連結的題目只有管紀錄的人建得了，而且不掛在任何一場活動上。
    if v_kind = 'profile' then
      if not public.rc_can_manage() then raise exception 'not_form_creator' using errcode = 'P0001'; end if;
      v_event := null;
    end if;
    -- 建：管的人；或掛在一場活動上而且是那場活動「改」以上的人（配對回饋除外，那個只有管的人）。
    if not (public.rc_can_manage() or (v_event is not null and v_kind not like 'pair-%' and public.rc_event_editor(v_event))) then
      raise exception 'not_form_creator' using errcode = 'P0001';
    end if;
    if v_title = '' then raise exception 'need_title' using errcode = 'P0001'; end if;
    if v_event is not null and not exists (select 1 from public.events where id = v_event) then raise exception 'no_such_event' using errcode = 'P0001'; end if;
    insert into public.rc_forms (title, kind, event_id, owner) values (v_title, v_kind, v_event, auth.uid()) returning id into v_id;
    select * into v_old from public.rc_forms where id = v_id;
    perform public.rc_log_it('form_create', v_id, null, jsonb_build_object('title', v_title, 'kind', v_kind));
  else
    if not public.rc_form_editor(p_form) then raise exception 'not_form_editor' using errcode = 'P0001'; end if;
    select * into v_old from public.rc_forms where id = p_form for update;
    if not found then raise exception 'form_not_found' using errcode = 'P0001'; end if;
    v_id := p_form;
    v_kind := v_old.kind;
    if p_data ? 'title' and v_title = '' then raise exception 'need_title' using errcode = 'P0001'; end if;
    if p_data ? 'event_id' and v_event is not null and not exists (select 1 from public.events where id = v_event) then raise exception 'no_such_event' using errcode = 'P0001'; end if;
  end if;
  select count(*) into v_has from public.rc_responses where form_id = v_id;
  v_anon := coalesce((p_data->>'anonymous')::boolean, v_old.anonymous);
  -- 2027-01-26：個人連結的題目不匿名（答案本來就是那個人自己的檔案）、不掛活動、不掛屆。
  if v_kind = 'profile' then
    v_anon := false;
    if p_data ? 'event_id' then v_event := null; end if;
    if jsonb_typeof(p_data->'for_labels') = 'array' then
      select coalesce(array_agg(distinct x order by x), '{}') into v_labels from jsonb_array_elements_text(p_data->'for_labels') x;
      if not (v_labels <@ array['member', 'intern', 'student', 'mentee', 'mentor', 'speaker', 'volunteer', 'organizer', 'professor', 'admission_officer', 'connection', 'everyone']) then
        raise exception 'bad_label' using errcode = 'P0001';
      end if;
    end if;
  end if;
  if v_old.anonymous and not v_anon and v_has > 0 then raise exception 'anonymous_locked' using errcode = 'P0001'; end if;
  if p_data ? 'term_id' and nullif(p_data->>'term_id', '') is not null and not exists (select 1 from public.terms where id = p_data->>'term_id') then raise exception 'no_such_term' using errcode = 'P0001'; end if;
  update public.rc_forms set
    title     = case when p_data ? 'title' then v_title else title end,
    intro     = case when p_data ? 'intro' then coalesce(p_data->>'intro', '') else intro end,
    event_id  = case when p_data ? 'event_id' then v_event else event_id end,
    term_id   = case when v_kind = 'profile' then null when p_data ? 'term_id' then nullif(p_data->>'term_id', '') else term_id end,
    for_labels = case when v_kind = 'profile' and v_labels is not null then v_labels else for_labels end,
    lang      = case when p_data->>'lang' in ('zh', 'en') then p_data->>'lang' else lang end,
    closes_at = case when p_data ? 'closes_at' then nullif(p_data->>'closes_at', '')::timestamptz else closes_at end,
    anonymous = v_anon,
    updated_at = now()
  where id = v_id;

  if p_questions is not null then
    if jsonb_typeof(p_questions) <> 'array' then raise exception 'bad_questions' using errcode = 'P0001'; end if;
    for q in select value from jsonb_array_elements(p_questions) loop
      i := i + 1;
      v_type := coalesce(q->>'type', '');
      if v_type not in ('short', 'long', 'email', 'phone', 'number', 'date', 'single', 'multi', 'dropdown', 'scale', 'consent', 'heading', 'text', 'page') then
        raise exception 'bad_question_type:%', i using errcode = 'P0001';
      end if;
      -- 2027-01-26：個人連結的故事那一步只有一頁（前後還有四步），不收換頁。
      if v_kind = 'profile' and v_type = 'page' then raise exception 'bad_question_type:%', i using errcode = 'P0001'; end if;
      v_label := trim(coalesce(q->>'label', ''));
      if v_label = '' and v_type not in ('text', 'page') then raise exception 'need_question_label:%', i using errcode = 'P0001'; end if;
      v_key := nullif(lower(trim(coalesce(q->>'key', ''))), '');
      if v_key is not null and v_key !~ '^[a-z][a-z0-9_]{0,29}$' then raise exception 'bad_key:%', i using errcode = 'P0001'; end if;
      -- 排版區塊與同意勾選不會被記分卡比，不留代號。
      if v_type in ('heading', 'text', 'page') then v_key := null; end if;
      select coalesce(array_agg(distinct_o order by first_at), '{}') into v_opts from (
        select trim(o) as distinct_o, min(n) as first_at
          from jsonb_array_elements_text(coalesce(case when jsonb_typeof(q->'options') = 'array' then q->'options' end, '[]'::jsonb)) with ordinality t(o, n)
         where trim(o) <> '' group by trim(o)) s;
      if v_type in ('single', 'multi', 'dropdown') and cardinality(v_opts) < 2 then raise exception 'need_options:%', i using errcode = 'P0001'; end if;
      if v_type not in ('single', 'multi', 'dropdown') then v_opts := '{}'; end if;
      v_cfg := case when jsonb_typeof(q->'config') = 'object' then q->'config' else '{}'::jsonb end;
      v_logic := case when jsonb_typeof(q->'logic') = 'array' then q->'logic' else '[]'::jsonb end;
      if length(v_cfg::text) > 4000 then raise exception 'bad_config:%', i using errcode = 'P0001'; end if;
      if length(v_logic::text) > 20000 or jsonb_array_length(v_logic) > 30 then raise exception 'bad_logic:%', i using errcode = 'P0001'; end if;
      -- 分數題的兩端：config 有就用 config 的，沒有就用舊欄位（還沒換上引擎的前端只送舊欄位），兩邊寫成一樣。
      v_s := coalesce(nullif(v_cfg->>'scale_min', ''), nullif(q->>'scale_min', ''), '1');
      if v_s !~ '^-?[0-9]+$' then raise exception 'bad_scale:%', i using errcode = 'P0001'; end if;
      v_min := v_s::int;
      v_s := coalesce(nullif(v_cfg->>'scale_max', ''), nullif(q->>'scale_max', ''), '5');
      if v_s !~ '^-?[0-9]+$' then raise exception 'bad_scale:%', i using errcode = 'P0001'; end if;
      v_max := v_s::int;
      v_lmin := left(coalesce(v_cfg->>'min_label', q->>'min_label', ''), 80);
      v_lmax := left(coalesce(v_cfg->>'max_label', q->>'max_label', ''), 80);
      if v_type = 'scale' then
        if v_min not in (0, 1) or v_max < 2 or v_max > 10 or v_max <= v_min then raise exception 'bad_scale:%', i using errcode = 'P0001'; end if;
        v_cfg := v_cfg || jsonb_build_object('scale_min', v_min, 'scale_max', v_max, 'min_label', v_lmin, 'max_label', v_lmax);
      else
        v_min := 1; v_max := 5; v_lmin := ''; v_lmax := '';
        v_cfg := v_cfg - 'scale_min' - 'scale_max' - 'min_label' - 'max_label';
      end if;
      v_qid := null; v_want := null;
      if coalesce(q->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_want := (q->>'id')::uuid;
        select * into v_prev from public.rc_questions where id = v_want and form_id = v_id;
        if found then
          v_qid := v_prev.id;
          if v_prev.type <> v_type and exists (select 1 from public.rc_answers a where a.question_id = v_qid) then raise exception 'question_type_locked:%', i using errcode = 'P0001'; end if;
          update public.rc_questions set ord = i, key = v_key, label = v_label, help = coalesce(q->>'help', ''), type = v_type,
                 required = coalesce((q->>'required')::boolean, false) and v_type not in ('heading', 'text', 'page'), options = v_opts,
                 scale_min = v_min, scale_max = v_max, min_label = v_lmin, max_label = v_lmax, config = v_cfg, logic = v_logic
           where id = v_qid;
        -- 前端先給的 id：**任何一份表單都沒有這個 id 才用**，不然當作沒給（不能拿別份表單的題目 id 來佔）。
        elsif exists (select 1 from public.rc_questions x where x.id = v_want) then
          v_want := null;
        end if;
      end if;
      if v_qid is null then
        insert into public.rc_questions (id, form_id, ord, key, label, help, type, required, options, scale_min, scale_max, min_label, max_label, config, logic)
        values (coalesce(v_want, gen_random_uuid()), v_id, i, v_key, v_label, coalesce(q->>'help', ''), v_type,
                coalesce((q->>'required')::boolean, false) and v_type not in ('heading', 'text', 'page'), v_opts, v_min, v_max, v_lmin, v_lmax, v_cfg, v_logic)
        returning id into v_qid;
      end if;
      v_keep := v_keep || v_qid;
    end loop;
    if exists (select 1 from public.rc_questions tq where tq.form_id = v_id and not (tq.id = any(v_keep)) and exists (select 1 from public.rc_answers a where a.question_id = tq.id)) then
      raise exception 'question_has_answers' using errcode = 'P0001';
    end if;
    delete from public.rc_questions where form_id = v_id and not (id = any(v_keep));
  end if;
  -- 匿名的表單不收 email 題、電話題：結果頁對匿名表單的承諾是「email 本身不印」，
  -- 一題 email 題的答案會照原樣印在結果上，等於繞過去。要聯絡就用填寫頁最後那一格「可以用 email 通知我」。
  -- 放在最後檢查：改題目與把表單改成匿名兩條路都會經過這裡，丟錯整個呼叫一起退回。
  if v_anon and exists (select 1 from public.rc_questions x where x.form_id = v_id and x.type in ('email', 'phone')) then
    raise exception 'anon_contact_q' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

create or replace function public.rc_public_form(p_token text)
returns jsonb language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'form', jsonb_build_object('id', f.id, 'title', f.title, 'intro', f.intro, 'kind', f.kind, 'lang', f.lang, 'anonymous', f.anonymous,
                               'event_title', (select coalesce(nullif(e.title_zh, ''), e.title_en) from public.events e where e.id = f.event_id),
                               'open', f.status = 'open' and (f.closes_at is null or f.closes_at > now())),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'ord', q.ord, 'key', q.key, 'label', q.label, 'help', q.help, 'type', q.type,
                    'required', q.required, 'options', to_jsonb(q.options), 'scale_min', q.scale_min, 'scale_max', q.scale_max, 'min_label', q.min_label, 'max_label', q.max_label,
                    'config', q.config, 'logic', q.logic)
                    order by q.ord, q.id), '[]'::jsonb) from public.rc_questions q where q.form_id = f.id))
    from public.rc_forms f where f.token = p_token and f.status <> 'draft' and f.kind <> 'profile';
$$;

revoke all on function public.rc_save_form(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.rc_save_form(uuid, jsonb, jsonb) to authenticated;

-- ---------- 驗收 ----------
with fn as (
  select p.proname, pg_get_functiondef(p.oid) as body, p.oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'rc_save_form'
), t as (
  select
    (select body like '%''connection'', ''everyone''%' from fn) as fn_ok,
    (select body like '%rc_can_manage()%' and body like '%rc_form_editor%' and body like '%bad_label%' and body like '%v_kind = ''profile''%' from fn) as gates_ok,
    (select pg_get_constraintdef(oid) like '%everyone%' from pg_constraint where conname = 'rc_forms_for_labels_check') as chk_ok,
    (select has_function_privilege('anon', oid, 'execute') from fn) as anon_ok
)
select 1 as n, '存設定的函式認得 everyone' as item, 'true' as expected, coalesce(fn_ok, false)::text as actual, case when fn_ok then 'PASS' else 'FAIL' end as result from t
union all select 2, '門沒有變（管紀錄、改得動這份表單、標籤檢查、故事題的規則）', 'true', coalesce(gates_ok, false)::text, case when gates_ok then 'PASS' else 'FAIL' end from t
union all select 3, '表的檢查也收 everyone（2027-02-14 跑過了）', 'true', coalesce(chk_ok::text, '（沒有那一條檢查，先跑 2027-02-14）'), case when chk_ok then 'PASS' else 'FAIL' end from t
union all select 4, '沒登入的人叫不到', 'false', anon_ok::text, case when not anon_ok then 'PASS' else 'FAIL' end from t
union all select 9, 'OVERALL', 'PASS', '', case when fn_ok and gates_ok and chk_ok and not anon_ok then 'PASS' else 'FAIL' end from t
order by n;
