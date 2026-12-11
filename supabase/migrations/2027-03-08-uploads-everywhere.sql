-- ============================================================================
-- 2027-03-08 每一種表單都可以上傳檔案（照片、PDF、Word）
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張驗收表，第一列 OVERALL 是 PASS 才算跑成功
-- （本機 smoke 的 Postgres 有 storage 的替身，所以那幾格也驗得到；真的沒有 storage 的地方印 SKIP）。
-- **接在 2027-03-07 那兩支後面跑**（真正要先跑過的是 2026-12-22-form-uploads.sql、2026-12-23、2026-12-24、
-- 2027-02-14-profile-everyone.sql、2027-02-15-form-signin.sql、2027-03-04-save-form-everyone.sql、2027-03-06-profile-link-picks.sql）。
--
-- Paul 2026-12-11：「I need every form to be able to do that」。原本只有申請表單（/apply/）有「上傳檔案」這一種題，
-- 這一支讓另外三種也有：回饋表（/feedback/）、個人連結的題目（/profile/）、內部表單（後台的內部表單，幹部填的）。
--
-- ── 誰讀得到（Paul 定的，這一支最重要的就是這一段）──
--   回饋表與個人連結傳上來的檔：**只有管紀錄的人**（rc_can_manage()，後台「BT Records」改得動的人）讀得到。
--   內部表單傳上來的檔：**只有改得動那一份表單的人**（tf_is_editor）讀得到。看得到結果、但改不動表單的讀者打不開。
--   **上傳的人自己都讀不回來**，沒登入的人、別的填寫人也讀不到。改、刪沒有任何政策，等於誰都不能（要清檔案由 Paul 在 Supabase 後台做）。
--   跟申請表單（2026-12-22-form-uploads.sql）同一套規矩。那一支這裡一個字都沒動。
--
-- ── 檔案放在哪 ──
-- 兩個新的私人 bucket（沒有公開網址），跟 form-uploads 一樣最大 10 MB、只收 PDF、Word、JPG、PNG、WebP：
--   rc-uploads          回饋表與個人連結
--   team-form-uploads   內部表單
-- 路徑一律是 <表單 id>/<資料夾>/<題目 id>-<亂數>.<副檔名>。**不用原本的檔名**：學生的檔名常常就是自己的全名。
--   回饋表：資料夾是瀏覽器每打開一次頁面產的一串亂數（uuid）。填的人多半沒登入，沒有別的東西能當資料夾，
--           而亂數不會透露是誰（匿名的回饋表照樣匿名）。
--   個人連結：資料夾是那一條連結的 sha256 雜湊（64 個十六進位字）。**連結本身是祕密，不能出現在路徑裡**，
--           雜湊算不回連結，BT 看得到路徑也打不開那個人的檔案頁。
--   內部表單：資料夾是填的人自己的帳號 id（跟申請表單一樣）。
--
-- ── 傳的那一刻擋什麼（rc_upload_ok、tf_upload_ok）──
--   共同：路徑剛好三段、沒有 ..、第三段開頭是一題真的收檔案的題（整題是上傳題，或好幾格的題裡有一格是上傳），
--         同一個資料夾最多 20 個檔（擋有人寫程式一直傳把空間塞滿）。
--   回饋表：那一份開著、還沒過截止時間、不是個人連結的題目；要登入才能填的那幾份要登入；
--           一份表單一小時最多 200 個檔（不用登入就能傳，多一道擋灌水）。
--   個人連結：雜湊對得到一條還有效的連結（沒撤銷、沒過期、那個人沒被刪），而且這一套題目是那條連結真的看得到的（rc_profile_sets_for）。
--   內部表單：要登入、在填的名單上、表單開著、還沒送過（或這一份可以回去改）、**不是匿名的表單**。
--
-- ── 送出時另外擋什麼 ──
--   答案裡的路徑一定要在對的資料夾（不能拿別人的檔案路徑當答案）：
--   rc_norm_answer：<這份表單>/<uuid 或 64 字雜湊>/<這一題>-…；rc_public_profile_save 再比一次雜湊是不是「這一條」連結的
--   （跟已經存著的一樣就放行，BT 換過連結之後舊的檔照樣留著）；tf_norm_answer：<這份表單>/<送出的這個人>/<這一題>-…。
--   好幾格的題（其中一格是上傳）照舊存成一段文字，資料庫不拆開看；後台只在路徑落在對的資料夾時才給「打開檔案」那顆鈕。
--   匿名的內部表單不收上傳題（tf_save_form 丟 anon_file_q）：路徑裡有帳號 id，改得動表單的人一打開就知道是誰。
--
-- ── 重新定義了哪幾支（之後重跑那幾支，要再跑一次這一支）──
--   rc_save_form            抄自 2027-03-04-save-form-everyone.sql，題型多 file
--   tf_save_form            抄自 2026-12-23-team-forms-engine.sql，題型多 file、匿名的表單不收檔案
--   rc_norm_answer          抄自 2026-12-24-feedback-engine.sql，檔案那一題驗路徑
--   tf_norm_answer          抄自 2026-12-23-team-forms-engine.sql，檔案那一題驗路徑（因為要問 auth.uid()，immutable 改 stable）
--   rc_public_profile_save  抄自 2027-02-14-profile-everyone.sql，檔案要在這一條連結的資料夾
--   兩個題型檢查 rc_questions_type_check、tf_questions_type_check 多 file。
--   新的：q_takes_file、rc_upload_ok、rc_upload_readable、tf_upload_ok、tf_upload_readable，storage.objects 上四條政策。
--
-- 沒有動：任何一張表的 RLS 政策、申請表單的上傳（form-uploads 與那兩支門）、誰看得到哪一份答案。
-- ============================================================================
begin;

-- ---------- 1. 題型多 file ----------
alter table public.rc_questions drop constraint if exists rc_questions_type_check;
alter table public.rc_questions add constraint rc_questions_type_check check (type in
  ('short', 'long', 'email', 'phone', 'number', 'date', 'single', 'multi', 'dropdown', 'scale', 'consent', 'file',
   'heading', 'text', 'page'));
comment on column public.rc_questions.type is
  '2027-03-08 起十五種。會收答案的：short、long、email、phone、number、date、single、multi、dropdown、scale、consent、file。
   不收答案的排版區塊：heading 小標題、text 一段說明、page 換頁。file 的答案是 rc-uploads 裡的路徑（2027-03-08-uploads-everywhere.sql）。
   畫法與驗證在 shared/forms.js。';
alter table public.tf_questions drop constraint if exists tf_questions_type_check;
alter table public.tf_questions add constraint tf_questions_type_check check (type in
  ('short', 'long', 'email', 'phone', 'number', 'date', 'single', 'multi', 'dropdown', 'scale', 'consent', 'file',
   'heading', 'text', 'page'));
comment on column public.tf_questions.type is
  '2027-03-08 起十五種。會收答案的：short、long、email、phone、number、date、single、multi、dropdown、scale、consent、file。
   不收答案的排版區塊：heading 小標題、text 一段說明、page 換頁。file 的答案是 team-form-uploads 裡的路徑，匿名的表單不收。
   畫法與驗證在 shared/forms.js，三套表單共用。';

-- ---------- 2. 傳與讀的門 ----------
-- 一題收不收檔案：整題是上傳題，或好幾格的題（短答、長答加上 extra 或 repeat）裡有一格的種類是 file。
-- 跟 shared/forms.js 的 isGrid、boxesOf 同一個判斷。
create or replace function public.q_takes_file(p_type text, p_config jsonb)
returns boolean language sql immutable
set search_path = public, pg_temp
as $$
  select coalesce(p_type = 'file'
    or (p_type in ('short', 'long') and jsonb_typeof(p_config) = 'object'
        and ((jsonb_typeof(p_config->'extra') = 'array' and jsonb_array_length(p_config->'extra') > 0)
             or coalesce(p_config->>'repeat', '') not in ('', 'false', '0', 'null'))
        and ((jsonb_typeof(p_config->'box') = 'object' and p_config->'box'->>'kind' = 'file')
             or (jsonb_typeof(p_config->'extra') = 'array'
                 and exists (select 1 from jsonb_array_elements(p_config->'extra') e where jsonb_typeof(e) = 'object' and e->>'kind' = 'file')))), false);
$$;
revoke all on function public.q_takes_file(text, jsonb) from public, anon, authenticated;

-- 回饋表與個人連結：傳的那一刻。沒登入的人也會走到這裡（兩種都不用登入），所以第一句問的是路徑是不是空的，
-- 身分在下面兩條路各自問（回饋表看要不要登入，個人連結看雜湊對不對得到一條有效的連結）。
create or replace function public.rc_upload_ok(p_name text)
returns boolean language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_form text := split_part(coalesce(p_name, ''), '/', 1);
  v_dir  text := split_part(coalesce(p_name, ''), '/', 2);
  v_file text := split_part(coalesce(p_name, ''), '/', 3);
  f public.rc_forms%rowtype; v_person uuid; v_first uuid;
begin
  if coalesce(p_name, '') = '' then return false; end if;
  -- 形狀：剛好三段、沒有 ..、第三段是「題目 id-亂數.副檔名」。
  if split_part(p_name, '/', 4) <> '' or p_name like '%..%' or substr(v_file, 37, 1) <> '-' or length(v_file) < 38 or length(v_file) > 80 then
    return false;
  end if;
  -- 用文字比對，亂打的路徑不會變成轉型錯誤。
  select * into f from public.rc_forms where id::text = v_form;
  if not found then return false; end if;
  if not exists (select 1 from public.rc_questions q where q.form_id = f.id and q.id::text = left(v_file, 36) and public.q_takes_file(q.type, q.config)) then
    return false;
  end if;
  if f.kind = 'profile' then
    -- 個人連結：資料夾是連結的雜湊，對得到一條還有效的連結，而且這一套是那條連結看得到的。
    if v_dir !~ '^[0-9a-f]{64}$' then return false; end if;
    select l.person_id, l.form_id into v_person, v_first
      from public.rc_profile_links l join public.people pe on pe.id = l.person_id
     where encode(sha256(convert_to(l.token, 'UTF8')), 'hex') = v_dir
       and char_length(l.token) >= 32 and l.revoked_at is null and l.expires_at > now() and pe.forgotten_at is null
     limit 1;
    if v_person is null then return false; end if;
    if not (f.id = any (public.rc_profile_sets_for(v_person, v_first))) then return false; end if;
  else
    -- 回饋表：資料夾是瀏覽器產的 uuid；表單開著；要登入的那幾份要登入；一份表單一小時最多 200 個檔。
    if v_dir !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
    if f.status <> 'open' or (f.closes_at is not null and f.closes_at <= now()) then return false; end if;
    if f.require_signin and auth.uid() is null then return false; end if;
    if to_regclass('storage.objects') is not null then
      if (select count(*) from storage.objects o
           where o.bucket_id = 'rc-uploads' and split_part(o.name, '/', 1) = v_form and o.created_at > now() - interval '1 hour') >= 200 then
        return false;
      end if;
    end if;
  end if;
  -- 同一個資料夾最多 20 個檔。
  if to_regclass('storage.objects') is not null then
    if (select count(*) from storage.objects o
         where o.bucket_id = 'rc-uploads' and split_part(o.name, '/', 1) = v_form and split_part(o.name, '/', 2) = v_dir) >= 20 then
      return false;
    end if;
  end if;
  return true;
end $$;

-- 回饋表與個人連結：讀。只有管紀錄的人。
create or replace function public.rc_upload_readable(p_name text)
returns boolean language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then return false; end if;
  return public.rc_can_manage() and exists (select 1 from public.rc_forms f where f.id::text = split_part(coalesce(p_name, ''), '/', 1));
end $$;

-- 內部表單：傳的那一刻。跟 tf_submit 同一套「填不填得了」：在填的名單上、開著、沒過截止時間、還沒送過或可以回去改。
create or replace function public.tf_upload_ok(p_name text)
returns boolean language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_form text := split_part(coalesce(p_name, ''), '/', 1);
  v_file text := split_part(coalesce(p_name, ''), '/', 3);
  f public.tf_forms%rowtype;
begin
  if v_uid is null then return false; end if;
  -- 形狀：剛好三段、第二段是本人、沒有 ..、第三段是「題目 id-亂數.副檔名」。
  if split_part(p_name, '/', 2) <> v_uid::text or split_part(p_name, '/', 4) <> '' or p_name like '%..%'
     or substr(v_file, 37, 1) <> '-' or length(v_file) < 38 or length(v_file) > 80 then
    return false;
  end if;
  select * into f from public.tf_forms where id::text = v_form;
  if not found then return false; end if;
  if f.status <> 'open' or (f.closes_at is not null and f.closes_at <= now()) then return false; end if;
  -- 匿名的表單不收檔案（路徑裡有帳號 id）。tf_save_form 也擋，這裡再擋一次。
  if f.anonymous then return false; end if;
  if not public.tf_is_recipient(f.id) then return false; end if;
  if exists (select 1 from public.tf_responses r where r.form_id = f.id and r.user_id = v_uid) and not f.allow_edit then return false; end if;
  if not exists (select 1 from public.tf_questions q where q.form_id = f.id and q.id::text = left(v_file, 36) and public.q_takes_file(q.type, q.config)) then
    return false;
  end if;
  if to_regclass('storage.objects') is not null then
    if (select count(*) from storage.objects o
         where o.bucket_id = 'team-form-uploads' and split_part(o.name, '/', 1) = v_form and split_part(o.name, '/', 2) = v_uid::text) >= 20 then
      return false;
    end if;
  end if;
  return true;
end $$;

-- 內部表單：讀。只有改得動那一份的人（讀者看得到結果，但打不開檔案）。
create or replace function public.tf_upload_readable(p_name text)
returns boolean language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then return false; end if;
  return coalesce((select public.tf_is_editor(f.id) from public.tf_forms f where f.id::text = split_part(coalesce(p_name, ''), '/', 1)), false);
end $$;

-- 政策是用傳檔的人的身分去叫這幾支。rc_upload_ok 沒登入也要叫得到（回饋表與個人連結不用登入）；其他三支只有登入的人。
revoke all on function public.rc_upload_ok(text) from public;
grant execute on function public.rc_upload_ok(text) to anon, authenticated;
revoke all on function public.rc_upload_readable(text), public.tf_upload_ok(text), public.tf_upload_readable(text) from public, anon;
grant execute on function public.rc_upload_readable(text), public.tf_upload_ok(text), public.tf_upload_readable(text) to authenticated;

do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema 不在，略過 bucket 與政策';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('rc-uploads', 'rc-uploads', false, 10485760,
          array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'image/jpeg', 'image/png', 'image/webp']),
         ('team-form-uploads', 'team-form-uploads', false, 10485760,
          array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  execute 'drop policy if exists rc_uploads_insert on storage.objects';
  execute 'create policy rc_uploads_insert on storage.objects for insert to anon, authenticated with check (bucket_id = ''rc-uploads'' and public.rc_upload_ok(name))';
  execute 'drop policy if exists rc_uploads_read on storage.objects';
  execute 'create policy rc_uploads_read on storage.objects for select to authenticated using (bucket_id = ''rc-uploads'' and public.rc_upload_readable(name))';
  execute 'drop policy if exists tf_uploads_insert on storage.objects';
  execute 'create policy tf_uploads_insert on storage.objects for insert to authenticated with check (bucket_id = ''team-form-uploads'' and public.tf_upload_ok(name))';
  execute 'drop policy if exists tf_uploads_read on storage.objects';
  execute 'create policy tf_uploads_read on storage.objects for select to authenticated using (bucket_id = ''team-form-uploads'' and public.tf_upload_readable(name))';
  -- 改與刪刻意沒有政策。重跑時把以前可能手動加過的拿掉。
  execute 'drop policy if exists rc_uploads_update on storage.objects';
  execute 'drop policy if exists rc_uploads_delete on storage.objects';
  execute 'drop policy if exists tf_uploads_update on storage.objects';
  execute 'drop policy if exists tf_uploads_delete on storage.objects';
end $$;


-- ---------- 3. 存題目：多收 file ----------
-- rc_save_form 抄自 2027-03-04-save-form-everyone.sql，只在題型清單多一個 'file'。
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
      if v_type not in ('short', 'long', 'email', 'phone', 'number', 'date', 'single', 'multi', 'dropdown', 'scale', 'consent', 'file', 'heading', 'text', 'page') then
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

-- tf_save_form 抄自 2026-12-23-team-forms-engine.sql，題型清單多一個 'file'，最後多一道「匿名的表單不收檔案」。
create or replace function public.tf_save_form(p_form uuid, p_data jsonb, p_questions jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid; v_old public.tf_forms%rowtype; v_has int := 0; v_anon boolean; v_title text;
  q jsonb; i int := 0; v_qid uuid; v_want uuid; v_new uuid; v_keep uuid[] := '{}'; v_type text; v_label text; v_opts text[];
  v_min int; v_max int; v_minl text; v_maxl text; v_cfg jsonb; v_logic jsonb; v_req boolean; v_prev public.tf_questions%rowtype;
begin
  v_title := trim(coalesce(p_data->>'title', ''));
  if p_form is null then
    if not public.tf_can_create() then raise exception 'not_form_creator' using errcode = 'P0001'; end if;
    if v_title = '' then raise exception 'need_title' using errcode = 'P0001'; end if;
    insert into public.tf_forms (title, owner) values (v_title, auth.uid()) returning id into v_id;
    select * into v_old from public.tf_forms where id = v_id;
    perform public.tf_log_it(v_id, 'create', null, jsonb_build_object('title', v_title));
  else
    if not public.tf_is_editor(p_form) then raise exception 'not_form_editor' using errcode = 'P0001'; end if;
    select * into v_old from public.tf_forms where id = p_form for update;
    if not found then raise exception 'form_not_found' using errcode = 'P0001'; end if;
    v_id := p_form;
    if p_data ? 'title' and v_title = '' then raise exception 'need_title' using errcode = 'P0001'; end if;
  end if;
  select count(*) into v_has from public.tf_responses where form_id = v_id;
  v_anon := coalesce((p_data->>'anonymous')::boolean, v_old.anonymous);
  if v_old.anonymous and not v_anon and v_has > 0 then raise exception 'anonymous_locked' using errcode = 'P0001'; end if;
  if v_anon is distinct from v_old.anonymous then
    perform public.tf_log_it(v_id, 'anonymous', to_jsonb(v_old.anonymous), to_jsonb(v_anon));
  end if;
  update public.tf_forms set
    title      = case when p_data ? 'title' then v_title else title end,
    intro      = case when p_data ? 'intro' then coalesce(p_data->>'intro', '') else intro end,
    closes_at  = case when p_data ? 'closes_at' then nullif(p_data->>'closes_at', '')::timestamptz else closes_at end,
    allow_edit = coalesce((p_data->>'allow_edit')::boolean, allow_edit),
    anonymous  = v_anon,
    updated_at = now()
  where id = v_id;

  if p_questions is not null then
    if jsonb_typeof(p_questions) <> 'array' then raise exception 'bad_questions' using errcode = 'P0001'; end if;
    if jsonb_array_length(p_questions) > 200 then raise exception 'too_many_questions' using errcode = 'P0001'; end if;
    for q in select value from jsonb_array_elements(p_questions) loop
      i := i + 1;
      if jsonb_typeof(q) <> 'object' then raise exception 'bad_questions' using errcode = 'P0001'; end if;
      v_type := coalesce(q->>'type', '');
      if v_type not in ('short', 'long', 'email', 'phone', 'number', 'date', 'single', 'multi', 'dropdown', 'scale', 'consent', 'file', 'heading', 'text', 'page') then raise exception 'bad_question_type:%', i using errcode = 'P0001'; end if;
      v_label := trim(coalesce(q->>'label', ''));
      if v_label = '' and v_type not in ('text', 'page') then raise exception 'need_question_label:%', i using errcode = 'P0001'; end if;
      select coalesce(array_agg(distinct_o order by first_at), '{}') into v_opts from (
        select trim(o) as distinct_o, min(n) as first_at
          from jsonb_array_elements_text(coalesce(case when jsonb_typeof(q->'options') = 'array' then q->'options' end, '[]'::jsonb)) with ordinality t(o, n)
         where trim(o) <> '' group by trim(o)) s;
      if v_type in ('single', 'multi', 'dropdown') and cardinality(v_opts) < 2 then raise exception 'need_options:%', i using errcode = 'P0001'; end if;
      if v_type not in ('single', 'multi', 'dropdown') then v_opts := '{}'; end if;
      v_cfg := case when jsonb_typeof(q->'config') = 'object' then q->'config' else '{}'::jsonb end;
      v_logic := case when jsonb_typeof(q->'logic') = 'array' then q->'logic' else '[]'::jsonb end;
      if length(v_cfg::text) > 4000 or length(v_logic::text) > 20000 then raise exception 'bad_question_config:%', i using errcode = 'P0001'; end if;
      -- 分數題的兩端：最外層（舊的前端）先，再看 config（引擎）。只收整數的寫法，其他的當沒給。
      v_min := coalesce(case when q->>'scale_min' ~ '^-?[0-9]{1,3}$' then (q->>'scale_min')::int end,
                        case when v_cfg->>'scale_min' ~ '^-?[0-9]{1,3}$' then (v_cfg->>'scale_min')::int end, 1);
      v_max := coalesce(case when q->>'scale_max' ~ '^-?[0-9]{1,3}$' then (q->>'scale_max')::int end,
                        case when v_cfg->>'scale_max' ~ '^-?[0-9]{1,3}$' then (v_cfg->>'scale_max')::int end, 5);
      if v_type = 'scale' and (v_min not in (0, 1) or v_max < 2 or v_max > 10 or v_max <= v_min) then
        raise exception 'bad_scale:%', i using errcode = 'P0001';
      end if;
      v_minl := left(coalesce(q->>'min_label', v_cfg->>'min_label', ''), 80);
      v_maxl := left(coalesce(q->>'max_label', v_cfg->>'max_label', ''), 80);
      if v_type = 'scale' then
        v_cfg := v_cfg || jsonb_build_object('scale_min', v_min, 'scale_max', v_max, 'min_label', v_minl, 'max_label', v_maxl);
      else
        v_cfg := v_cfg - 'scale_min' - 'scale_max' - 'min_label' - 'max_label';
      end if;
      -- 排版區塊不收答案，所以也不會是必填。
      v_req := coalesce((q->>'required')::boolean, false) and v_type not in ('heading', 'text', 'page');
      v_qid := null;
      v_want := case when coalesce(q->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (q->>'id')::uuid end;
      if v_want is not null then
        if v_want = any(v_keep) then raise exception 'duplicate_question:%', i using errcode = 'P0001'; end if;
        select * into v_prev from public.tf_questions where id = v_want and form_id = v_id;
        if found then
          v_qid := v_prev.id;
          if v_prev.type <> v_type and exists (select 1 from public.tf_answers a where a.question_id = v_qid) then raise exception 'question_type_locked:%', i using errcode = 'P0001'; end if;
          update public.tf_questions set ord = i, label = v_label, help = coalesce(q->>'help', ''), type = v_type,
                 required = v_req, options = v_opts, scale_min = v_min, scale_max = v_max,
                 min_label = v_minl, max_label = v_maxl, config = v_cfg, logic = v_logic
           where id = v_qid and form_id = v_id;
        end if;
      end if;
      if v_qid is null then
        -- 新的一題。前端先產好的 id 在任何表單都還沒有人用，就照它的（條件邏輯可能已經指到它）；否則自己產。
        if v_want is not null and not exists (select 1 from public.tf_questions x where x.id = v_want) then v_new := v_want; else v_new := gen_random_uuid(); end if;
        insert into public.tf_questions (id, form_id, ord, label, help, type, required, options, scale_min, scale_max, min_label, max_label, config, logic)
        values (v_new, v_id, i, v_label, coalesce(q->>'help', ''), v_type, v_req, v_opts, v_min, v_max, v_minl, v_maxl, v_cfg, v_logic)
        returning id into v_qid;
      end if;
      v_keep := v_keep || v_qid;
    end loop;
    if exists (select 1 from public.tf_questions tq where tq.form_id = v_id and not (tq.id = any(v_keep))
                  and exists (select 1 from public.tf_answers a where a.question_id = tq.id)) then
      raise exception 'question_has_answers' using errcode = 'P0001';
    end if;
    delete from public.tf_questions where form_id = v_id and not (id = any(v_keep));
  end if;
  -- 2027-03-08：匿名的表單不收上傳檔案（整題的或好幾格裡的一格都算）。檔案放在 <表單>/<帳號 id>/ 底下，
  -- 改得動表單的人打開檔案就看得到路徑裡的帳號 id，匿名就破了。放在最後檢查：改題目與改成匿名兩條路都會經過這裡。
  if v_anon and exists (select 1 from public.tf_questions x where x.form_id = v_id and public.q_takes_file(x.type, x.config)) then
    raise exception 'anon_file_q' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

revoke all on function public.rc_save_form(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.rc_save_form(uuid, jsonb, jsonb) to authenticated;
revoke all on function public.tf_save_form(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.tf_save_form(uuid, jsonb, jsonb) to authenticated;

-- ---------- 4. 檢查答案：檔案的路徑要在對的資料夾 ----------
-- rc_norm_answer 抄自 2026-12-24-feedback-engine.sql；tf_norm_answer 抄自 2026-12-23-team-forms-engine.sql。
create or replace function public.rc_norm_answer(q public.rc_questions, v jsonb)
returns text language plpgsql stable
set search_path = public, pg_temp
as $$
declare s text; arr text[]; x text; n numeric; c jsonb; v_other boolean; v_max int; v_extra text; v_kind text;
begin
  if q.type in ('heading', 'text', 'page') then return ''; end if;
  if v is null or jsonb_typeof(v) = 'null' then return ''; end if;
  -- 2027-03-08：上傳檔案的答案是私人 bucket（rc-uploads）裡的路徑，一定要是 <這份表單>/<資料夾>/<這一題>-… 這個樣子。
  -- 資料夾：回饋表是瀏覽器產的一串亂數（uuid）；個人連結是那一條連結的雜湊（64 個十六進位字），
  -- 是不是「這一條」連結由 rc_public_profile_save 另外比對。
  if q.type = 'file' then
    s := trim(v #>> '{}');
    if s = '' then return ''; end if;
    select f.kind into v_kind from public.rc_forms f where f.id = q.form_id;
    if char_length(s) > 300 or s like '%..%' or split_part(s, '/', 4) <> ''
       or position(q.form_id::text || '/' in s) <> 1
       or position(q.id::text || '-' in split_part(s, '/', 3)) <> 1
       or split_part(s, '/', 2) !~ (case when v_kind = 'profile' then '^[0-9a-f]{64}$'
                                         else '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' end) then
      raise exception 'bad_answer:%', q.ord using errcode = 'P0001';
    end if;
    return s;
  end if;
  c := coalesce(q.config, '{}'::jsonb);
  v_other := coalesce(c->>'other', '') = 'true' and q.type in ('single', 'multi');
  if q.type = 'multi' then
    if jsonb_typeof(v) = 'array' then select coalesce(array_agg(trim(e)), '{}') into arr from jsonb_array_elements_text(v) e where trim(e) <> '';
    else select coalesce(array_agg(trim(e)), '{}') into arr from unnest(string_to_array(v #>> '{}', E'\n')) e where trim(e) <> ''; end if;
    foreach x in array arr loop
      if not (x = any(q.options)) and (not v_other or x = '__other__') then raise exception 'bad_option:%', q.ord using errcode = 'P0001'; end if;
      if char_length(x) > 500 then raise exception 'too_long:%', q.ord using errcode = 'P0001'; end if;
    end loop;
    -- 選項照表單上的順序排；「其他」自己寫的接在後面（照填的順序、重複的只留一份）。
    select coalesce(string_agg(o, E'\n' order by i), '') into s from unnest(q.options) with ordinality t(o, i) where o = any(arr);
    select string_agg(e, E'\n' order by k) into v_extra
      from (select e, min(k) as k from unnest(arr) with ordinality u(e, k) where not (e = any(q.options)) group by e) w;
    if v_extra is not null then s := case when s = '' then v_extra else s || E'\n' || v_extra end; end if;
    if char_length(s) > 10000 then raise exception 'too_long:%', q.ord using errcode = 'P0001'; end if;
    return s;
  end if;
  s := trim(v #>> '{}');
  if s = '' then return ''; end if;
  if q.type = 'single' and (s = '__other__' or (not (s = any(q.options)) and not v_other)) then raise exception 'bad_option:%', q.ord using errcode = 'P0001'; end if;
  if q.type = 'dropdown' and not (s = any(q.options)) then raise exception 'bad_option:%', q.ord using errcode = 'P0001'; end if;
  if q.type = 'scale' then
    if s !~ '^\d+$' then raise exception 'bad_scale_value:%', q.ord using errcode = 'P0001'; end if;
    if s::int < q.scale_min or s::int > q.scale_max then raise exception 'bad_scale_value:%', q.ord using errcode = 'P0001'; end if;
  end if;
  v_max := case q.type when 'short' then 500 when 'long' then 10000 when 'email' then 200 when 'phone' then 40
                       when 'number' then 40 when 'date' then 10 when 'consent' then 3 else 500 end;
  if q.type in ('short', 'long') and jsonb_typeof(c->'max_len') = 'number' then v_max := least(v_max, (c->>'max_len')::numeric::int); end if;
  if char_length(s) > v_max then raise exception 'too_long:%', q.ord using errcode = 'P0001'; end if;
  if q.type in ('short', 'long') and jsonb_typeof(c->'min_len') = 'number' and char_length(s) < (c->>'min_len')::numeric then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
  if q.type = 'email' and s !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
  if q.type = 'phone' and (s !~ '^\+?[0-9 ().-]{7,22}$' or length(regexp_replace(s, '[^0-9]', '', 'g')) < 7) then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
  if q.type = 'number' then
    if s !~ '^-?[0-9]+(\.[0-9]+)?$' then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
    n := s::numeric;
    if (jsonb_typeof(c->'min') = 'number' and n < (c->>'min')::numeric) or (jsonb_typeof(c->'max') = 'number' and n > (c->>'max')::numeric) then
      raise exception 'bad_answer:%', q.ord using errcode = 'P0001';
    end if;
  end if;
  if q.type = 'date' then
    if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
    -- 2 月 30 日這種轉不成日期的，轉的那一步會丟錯誤，接住當成格式不對（不然學員看到的是一串資料庫的錯誤）。
    begin
      if to_char(s::date, 'YYYY-MM-DD') <> s then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
    exception when others then raise exception 'bad_answer:%', q.ord using errcode = 'P0001';
    end;
  end if;
  if q.type = 'consent' and s <> 'yes' then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
  return s;
end $$;
revoke all on function public.rc_norm_answer(public.rc_questions, jsonb) from public, anon, authenticated;

create or replace function public.tf_norm_answer(q public.tf_questions, v jsonb)
returns text language plpgsql stable   -- 2027-03-08：immutable 改 stable（檔案那一題要問 auth.uid()）
set search_path = public, pg_temp
as $$
declare s text; arr text[]; x text; n numeric; c jsonb := coalesce(q.config, '{}'::jsonb); v_other boolean; v_max int;
begin
  -- 排版區塊（小標題、一段說明、換頁）不收答案：送了什麼都當作沒有。
  if q.type in ('heading', 'text', 'page') then return ''; end if;
  if v is null or jsonb_typeof(v) = 'null' then return ''; end if;
  -- 2027-03-08：上傳檔案的答案是私人 bucket（team-form-uploads）裡的路徑，
  -- 一定要是 <這份表單>/<送出的這個人>/<這一題>-… 這個樣子，不能填別人的檔案路徑。
  if q.type = 'file' then
    s := trim(v #>> '{}');
    if s = '' then return ''; end if;
    if auth.uid() is null or char_length(s) > 300 or s like '%..%' or split_part(s, '/', 4) <> ''
       or position(q.form_id::text || '/' || auth.uid()::text || '/' || q.id::text || '-' in s) <> 1 then
      raise exception 'bad_answer:%', q.ord using errcode = 'P0001';
    end if;
    return s;
  end if;
  v_other := coalesce(case when jsonb_typeof(c->'other') = 'boolean' then (c->>'other')::boolean end, false);
  if q.type = 'multi' then
    if jsonb_typeof(v) = 'array' then
      select coalesce(array_agg(trim(e) order by k), '{}') into arr from jsonb_array_elements_text(v) with ordinality t(e, k) where trim(e) <> '';
    else
      select coalesce(array_agg(trim(e) order by k), '{}') into arr from unnest(string_to_array(v #>> '{}', E'\n')) with ordinality t(e, k) where trim(e) <> '';
    end if;
    foreach x in array arr loop
      if not (x = any(q.options)) and (not v_other or x = '__other__') then raise exception 'bad_option:%', q.ord using errcode = 'P0001'; end if;
      if char_length(x) > 500 then raise exception 'too_long:%', q.ord using errcode = 'P0001'; end if;
    end loop;
    -- 照選項的順序存，「其他」自己寫的接在最後面。
    select coalesce(string_agg(o, E'\n' order by k), '') into s from (
      select o, k from unnest(q.options) with ordinality t(o, k) where o = any(arr)
      union all
      select e, 100000 + k from unnest(arr) with ordinality t(e, k) where not (e = any(q.options))) z;
    if char_length(s) > 10000 then raise exception 'too_long:%', q.ord using errcode = 'P0001'; end if;
    return s;
  end if;
  s := trim(v #>> '{}');
  if s = '' then return ''; end if;
  if q.type in ('single', 'dropdown') then
    if s = '__other__' or (not (s = any(q.options)) and not (q.type = 'single' and v_other)) then raise exception 'bad_option:%', q.ord using errcode = 'P0001'; end if;
  end if;
  if q.type = 'scale' then
    if s !~ '^\d+$' then raise exception 'bad_scale_value:%', q.ord using errcode = 'P0001'; end if;
    if s::numeric < q.scale_min or s::numeric > q.scale_max then raise exception 'bad_scale_value:%', q.ord using errcode = 'P0001'; end if;
  end if;
  if q.type = 'consent' and s <> 'yes' then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
  if q.type = 'email' and s !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
  if q.type = 'phone' and (s !~ '^\+?[0-9 ().-]{7,22}$' or length(regexp_replace(s, '[^0-9]', '', 'g')) < 7) then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
  if q.type = 'number' then
    if s !~ '^[-+]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][-+]?[0-9]{1,3})?$' then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
    n := s::numeric;
    if (jsonb_typeof(c->'min') = 'number' and n < (c->>'min')::numeric) or (jsonb_typeof(c->'max') = 'number' and n > (c->>'max')::numeric) then
      raise exception 'bad_answer:%', q.ord using errcode = 'P0001';
    end if;
  end if;
  if q.type = 'date' then
    if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'bad_answer:%', q.ord using errcode = 'P0001'; end if;
    -- 2 月 30 日這種轉不成日期的，轉的那一步會丟錯誤，接住當成格式不對。
    begin
      if to_char(s::date, 'YYYY-MM-DD') <> s then raise exception 'bad_date'; end if;
    exception when others then raise exception 'bad_answer:%', q.ord using errcode = 'P0001';
    end;
  end if;
  -- 字數：每一種題型有自己的上限，短答長答可以在 config 再設小一點，也可以設最少幾個字。
  v_max := case q.type when 'short' then 500 when 'long' then 10000 when 'email' then 200 when 'phone' then 40
                       when 'number' then 40 when 'date' then 10 else 2000 end;
  if q.type in ('short', 'long') and jsonb_typeof(c->'max_len') = 'number' and (c->>'max_len')::numeric >= 1 then v_max := least(v_max, (c->>'max_len')::numeric::int); end if;
  if char_length(s) > v_max then raise exception 'too_long:%', q.ord using errcode = 'P0001'; end if;
  if q.type in ('short', 'long') and jsonb_typeof(c->'min_len') = 'number' and char_length(s) < (c->>'min_len')::numeric then
    raise exception 'bad_answer:%', q.ord using errcode = 'P0001';
  end if;
  return s;
end $$;
revoke all on function public.tf_norm_answer(public.tf_questions, jsonb) from public, anon, authenticated;

-- ---------- 5. 個人連結存答案：檔案要在這一條連結的資料夾 ----------
-- rc_public_profile_save 抄自 2027-02-14-profile-everyone.sql，多兩處（標 2027-03-08）。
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
  v_hash text := encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');   -- 2027-03-08：這一條連結的雜湊（上傳檔案的資料夾）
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
      -- 2027-03-08：上傳的檔案要在這一條連結自己的資料夾裡（<那一套>/<這條連結的雜湊>/）。
      -- 跟已經存著的答案一模一樣就放行：BT 換過連結之後，舊連結時傳的檔照舊留著，不然他之後每一次存都會失敗。
      if q.type = 'file' and v <> '' and split_part(v, '/', 2) <> v_hash
         and v is distinct from (select r.story->>k from public.rc_profiles r where r.person_id = v_person) then
        raise exception 'bad_answer:%', q.ord using errcode = 'P0001';
      end if;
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

-- ---------- 順手修：回饋表的「要登入才能填」 ----------
-- 2027-03-04-save-form-everyone.sql 重寫 rc_public_form 的時候少抄了 require_signin 那一格（2027-02-15-form-signin.sql 加的），
-- 跑過那一支之後，/feedback/ 不會先請人登入，要登入的表單送出時才被擋（「not_signed_in」）。這裡照 2027-02-15 那一版放回來，其他一個字都沒改。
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
revoke all on function public.rc_public_form(text) from public;
grant execute on function public.rc_public_form(text) to anon, authenticated;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, prosecdef, provolatile, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  t as (
    select
      (select pg_get_constraintdef(oid) like '%''file''%' from pg_constraint where conname = 'rc_questions_type_check' and conrelid = 'public.rc_questions'::regclass)
        and (select pg_get_constraintdef(oid) like '%''file''%' from pg_constraint where conname = 'tf_questions_type_check' and conrelid = 'public.tf_questions'::regclass) as types,
      (select body like '%''consent'', ''file'', ''heading''%' from fn where proname = 'rc_save_form')
        and (select body like '%''consent'', ''file'', ''heading''%' and body like '%anon_file_q%' and body like '%q_takes_file(%' from fn where proname = 'tf_save_form') as saves,
      (select body like '%q.type = ''file''%' and body like '%^[0-9a-f]{64}$%' and body like '%position(q.form_id::text || ''/'' in s) <> 1%' from fn where proname = 'rc_norm_answer') as rc_norm,
      (select body like '%q.type = ''file''%' and body like '%auth.uid()::text || ''/'' || q.id::text%' and provolatile = 's' from fn where proname = 'tf_norm_answer') as tf_norm,
      (select body like '%v_hash%' and body like '%split_part(v, ''/'', 2) <> v_hash%' and body like '%rc_norm_answer(q, st->k)%' from fn where proname = 'rc_public_profile_save') as pp_save,
      (select prosecdef and body like '%coalesce(p_name, '''') = '''' then return false%' and body like '%q_takes_file(%' and body like '%rc_profile_sets_for(%'
              and body like '%sha256(%' and body like '%require_signin and auth.uid() is null%' and body like '%>= 200%' and body like '%>= 20%' from fn where proname = 'rc_upload_ok') as rc_up,
      (select prosecdef and body like '%auth.uid() is null then return false%' and body like '%rc_can_manage()%' from fn where proname = 'rc_upload_readable') as rc_read,
      (select prosecdef and body like '%v_uid is null then return false%' and body like '%<> v_uid::text%' and body like '%tf_is_recipient(%'
              and body like '%f.anonymous then return false%' and body like '%allow_edit%' and body like '%>= 20%' from fn where proname = 'tf_upload_ok') as tf_up,
      (select prosecdef and body like '%auth.uid() is null then return false%' and body like '%tf_is_editor(%' from fn where proname = 'tf_upload_readable') as tf_read,
      has_function_privilege('anon', 'public.rc_upload_ok(text)', 'execute')
        and not has_function_privilege('anon', 'public.rc_upload_readable(text)', 'execute')
        and not has_function_privilege('anon', 'public.tf_upload_ok(text)', 'execute')
        and not has_function_privilege('anon', 'public.tf_upload_readable(text)', 'execute')
        and not has_function_privilege('anon', 'public.q_takes_file(text, jsonb)', 'execute')
        and not has_function_privilege('authenticated', 'public.q_takes_file(text, jsonb)', 'execute') as privs,
      (select pg_get_functiondef(p.oid) like '%''require_signin'', f.require_signin%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_public_form') as signin_back,
      to_regclass('storage.buckets') is not null as has_storage
  ),
  s as (
    select t.*,
      case when not has_storage then null
           else (select count(*) = 2 from storage.buckets where id in ('rc-uploads', 'team-form-uploads') and not public and file_size_limit = 10485760 and array_length(allowed_mime_types, 1) = 6) end as bucket_ok,
      case when not has_storage then null
           else (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and (policyname like 'rc\_uploads\_%' or policyname like 'tf\_uploads\_%')) = 4
                and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'rc_uploads_insert' and cmd = 'INSERT' and roles @> array['anon', 'authenticated']::name[] and with_check like '%rc_upload_ok%')
                and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'rc_uploads_read' and cmd = 'SELECT' and roles = array['authenticated']::name[] and qual like '%rc_upload_readable%')
                and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'tf_uploads_insert' and cmd = 'INSERT' and roles = array['authenticated']::name[] and with_check like '%tf_upload_ok%')
                and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'tf_uploads_read' and cmd = 'SELECT' and roles = array['authenticated']::name[] and qual like '%tf_upload_readable%') end as pols_ok
      from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when types and saves and rc_norm and tf_norm and pp_save and rc_up and rc_read and tf_up and tf_read and privs and signin_back
              and coalesce(bucket_ok, true) and coalesce(pols_ok, true) then 'PASS' else 'FAIL' end as 結果 from s
  union all select 1, '兩種題目都收 file（回饋表、個人連結、內部表單）', 'true', types::text, case when types then 'PASS' else 'FAIL' end from s
  union all select 2, '存題目收 file；匿名的內部表單不收檔案', 'true', saves::text, case when saves then 'PASS' else 'FAIL' end from s
  union all select 3, '★ 回饋表、個人連結的答案：路徑要在這份表單、這一題、對的資料夾', 'true', rc_norm::text, case when rc_norm then 'PASS' else 'FAIL' end from s
  union all select 4, '★ 內部表單的答案：路徑要在送出的這個人自己的資料夾', 'true', tf_norm::text, case when tf_norm then 'PASS' else 'FAIL' end from s
  union all select 5, '★ 個人連結存答案：檔案要在這一條連結的資料夾', 'true', pp_save::text, case when pp_save then 'PASS' else 'FAIL' end from s
  union all select 6, '★ 回饋表、個人連結傳的門：開著、連結有效、真的有上傳題、最多 20 個、一小時 200 個', 'true', rc_up::text, case when rc_up then 'PASS' else 'FAIL' end from s
  union all select 7, '★ 回饋表、個人連結讀的門：只有管紀錄的人', 'true', rc_read::text, case when rc_read then 'PASS' else 'FAIL' end from s
  union all select 8, '★ 內部表單傳的門：本人資料夾、在填的名單上、開著、不匿名、最多 20 個', 'true', tf_up::text, case when tf_up then 'PASS' else 'FAIL' end from s
  union all select 9, '★ 內部表單讀的門：只有改得動那一份的人', 'true', tf_read::text, case when tf_read then 'PASS' else 'FAIL' end from s
  union all select 10, '★ 沒登入只叫得到回饋表與個人連結傳的那一道門', 'true', privs::text, case when privs then 'PASS' else 'FAIL' end from s
  union all select 13, '回饋表的「要登入才能填」回來了（rc_public_form 帶 require_signin）', 'true', signin_back::text, case when signin_back then 'PASS' else 'FAIL' end from s
  union all select 11, '★ 兩個 bucket 都是私人的、10 MB、6 種檔', 'true', coalesce(bucket_ok::text, '沒有 storage schema'), case when bucket_ok is null then 'SKIP' when bucket_ok then 'PASS' else 'FAIL' end from s
  union all select 12, '★ 只有四條政策（兩個 bucket 各一條傳、一條讀），讀只給登入的人，沒有改與刪', 'true', coalesce(pols_ok::text, '沒有 storage schema'), case when pols_ok is null then 'SKIP' when pols_ok then 'PASS' else 'FAIL' end from s
) x order by ord;
