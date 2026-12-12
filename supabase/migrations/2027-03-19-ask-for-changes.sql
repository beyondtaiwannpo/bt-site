-- 2027-03-19：請申請人補充再送一次、刪掉一份申請（Paul 2026-12-12）。
--
-- Paul 的原話：「if we decline somebody's application, we might want them to write a better answer than come back to it.」
-- 以前婉拒之後，那個人再送一次會看到「收到了」，可是資料庫什麼都沒改；也沒有任何地方刪得掉一份申請。
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。接在前面每一支後面跑。可以重跑。
-- 最後印一張驗收表，OVERALL 是 PASS 才算跑成功。
-- 跑這一支**不會寄出任何信，也不會改到任何一份既有的申請**。
--
-- 做了什麼：
--   1. 申請的狀態多一種 changes（已請他補充）。applications 多四欄：補充說明、什麼時候請的、誰請的、什麼時候改好送回來的。
--   2. ask_for_changes(ids, note)：改得動那份表單的人，對選起來的人寫一段話，一人寄一封信。
--      已經錄取的人不能請（會把錄取收回去），整批擋下來。婉拒過的可以。
--   3. submit_application：狀態是 changes 的人再送一次，答案換成新的、狀態回到「還沒處理」、記下改好的時間。
--      表單開著就一直改得了；**表單關了，被請的那天起七天內還送得了**，額滿也不擋（位子是我們請他回來的）。
--      沒有被請的人跟以前一樣，一份表單送一次。藏起來的題（後台勾了「藏起來」）他看不到，原本的答案留著。
--   4. 表單關了之後，被請的人在那七天裡讀得到那一份表單與題目（平常關了的表單外面的人讀不到），上傳題也傳得了。
--   5. delete_applications(ids)：刪掉申請與答案，救不回來，不寄信。那個人可以重新申請。還沒寄出去的信一起拿掉，
--      活動紀錄裡「報名了」那一筆也一起拿掉（手動記的不動）。上傳的檔案由後台接著刪（多一條政策，見 6）。
--   6. form-uploads 多一條刪的政策：改得動那份表單的人，而且**那個人在這份表單已經沒有申請了**，才刪得掉。
--   7. 信多一種 changes，中英兩版，在「網站 → 信件文案」改得到。{留言} 是後台寫的那一段話。
-- ============================================================================
begin;

-- ---------- 1. 狀態與欄位 ----------
alter table public.applications drop constraint if exists applications_status_check;
alter table public.applications add constraint applications_status_check
  check (status in ('received', 'changes', 'interview', 'accepted', 'rejected'));
alter table public.applications add column if not exists change_note text;
alter table public.applications add column if not exists change_asked_at timestamptz;
alter table public.applications add column if not exists change_asked_by uuid references public.profiles(id) on delete set null;
alter table public.applications add column if not exists revised_at timestamptz;
comment on column public.applications.change_note is '請他補充什麼（2027-03-19）。申請人自己看得到這一段。';
comment on column public.applications.revised_at is '被請補充之後，他改好送回來的時間。沒有就是沒改過。';

-- 這個人現在改不改得了這一份：被請了，而且表單還開著，或是被請還不到七天。
create or replace function public.application_revisable(p_form uuid, p_uid uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.applications a join public.forms f on f.id = a.form_id
     where a.form_id = p_form and a.user_id = p_uid and a.status = 'changes'
       and (a.change_asked_at > now() - interval '7 days'
            or (f.status = 'open' and (f.opens_at is null or now() >= f.opens_at)
                and (f.closes_at is null or now() <= f.closes_at) and public.form_is_listed(f.id))))
$$;
revoke all on function public.application_revisable(uuid, uuid) from public, anon, authenticated;

-- 關了的表單：被請的那幾個人讀得到（題目的政策是跟著表單走的，所以只加這一條）。
create or replace function public.form_ids_i_am_revising()
returns setof uuid language sql stable security definer
set search_path = public, pg_temp
as $$
  select a.form_id from public.applications a
   where a.user_id = auth.uid() and a.status = 'changes' and public.application_revisable(a.form_id, a.user_id)
$$;
revoke all on function public.form_ids_i_am_revising() from public, anon;
grant execute on function public.form_ids_i_am_revising() to authenticated;
drop policy if exists forms_read_revising on public.forms;
create policy forms_read_revising on public.forms for select to authenticated
  using (id in (select public.form_ids_i_am_revising()));

-- ---------- 2. 信 ----------
do $$
declare t record; v text;
begin
  -- 種類的清單照現在資料庫裡有的再加一種，不另外寫死一份（寫死的那份會把之後加的種類弄丟）。
  for t in select * from (values ('public.mail_outbox', 'mail_outbox_kind_check'), ('public.mail_templates', 'mail_templates_kind_check')) x(tbl, con) loop
    select string_agg(distinct quote_literal(m[1]), ', ') into v
      from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''::text', 'g') m
     where c.conrelid = t.tbl::regclass and c.conname = t.con;
    if v is null then raise exception '% 沒有種類的清單，前面的遷移檔還沒跑完', t.tbl; end if;
    if position('''changes''' in v) = 0 then
      execute format('alter table %s drop constraint %I', t.tbl, t.con);
      execute format('alter table %s add constraint %I check (kind in (%s, ''changes''))', t.tbl, t.con, v);
    end if;
  end loop;
end $$;

insert into public.mail_templates (kind, subject_zh, body_zh, subject_en, body_en) values
('changes',
 '想請你補充一下：{活動名稱}',
 '{姓名} 你好，' || E'\n\n' ||
 '謝謝你申請「{活動名稱}」。我們看過你寫的答案了，想請你再多寫一點，改好之後我們會重新看一次。' || E'\n\n' ||
 '想請你補充的是：' || E'\n\n' ||
 '{留言}' || E'\n\n' ||
 '按下面的按鈕就會打開你的申請，之前寫的答案都還在，直接改，改好再送出一次。請在七天內送出。' || E'\n\n' ||
 '這封信還不是結果，我們會看你改過的這一份再決定。',
 'Please add to your application: {活動名稱}',
 'Hi {姓名},' || E'\n\n' ||
 'Thanks for applying to {活動名稱}. We read your answers and would like you to add to them. We will read your application again once you do.' || E'\n\n' ||
 'What we would like you to add:' || E'\n\n' ||
 '{留言}' || E'\n\n' ||
 'The button below opens your application with your earlier answers still filled in. Edit them and submit again within 7 days.' || E'\n\n' ||
 'This is not a decision yet. We will decide after reading your new version.')
on conflict (kind) do nothing;

-- 退路多 changes 一種，其他一個字沒變。
CREATE OR REPLACE FUNCTION public.mail_body(p_kind text, p_name text, p_title text, p_extra text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v text;
begin
  select body into v from public.mail_templates where kind = p_kind;
  if v is null then
    -- 退路。**刻意只留最短的一份**，它的工作是「信寄得出去」，不是好看。
    v := case p_kind
      when 'guardian' then '您好，' || E'\n\n' || '{姓名} 剛剛向 Beyond Taiwan 報名了「{活動名稱}」。'
      when 'accepted' then '{姓名} 你好，' || E'\n\n' || '你申請的「{活動名稱}」錄取了。'
      when 'rejected' then '{姓名} 你好，' || E'\n\n' || '謝謝你申請「{活動名稱}」。這一次我們沒有辦法把名額給你。'
      when 'received' then '{姓名} 你好，' || E'\n\n' || '我們收到你申請「{活動名稱}」的資料了。有結果會再寄信給你。'
      when 'changes' then '{姓名} 你好，' || E'\n\n' || '你申請的「{活動名稱}」，想請你再補充一下。登入 Beyond Taiwan 就改得了。'
      else '{姓名} 你好，' || E'\n\n' || '關於你申請的「{活動名稱}」，我們想跟你聊聊。' end;
  end if;
  return public.mail_fill(v, p_name, p_title)
       || coalesce(E'\n\n' || nullif(btrim(coalesce(p_extra, '')), ''), '')
       || public.mail_tail(p_kind);
end $function$
;

-- 按鈕的字，多 changes 一種。
CREATE OR REPLACE FUNCTION public.mail_defaults(p_kind text, p_lang text)
 RETURNS TABLE(button_label text, hero text)
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case p_kind
      when 'invite' then case when p_lang = 'en' then 'Accept invitation' else '接受邀請' end
      when 'meeting_invite' then case when p_lang = 'en' then 'Reply' else '回覆出席' end
      when 'meeting_reminder' then case when p_lang = 'en' then 'Reply' else '回覆出席' end
      when 'meeting_update' then case when p_lang = 'en' then 'Reply' else '回覆出席' end
      when 'meeting_summary' then case when p_lang = 'en' then 'Open meeting' else '看這場會' end
      when 'request_new' then case when p_lang = 'en' then 'Open request' else '打開需求單' end
      when 'request_done' then case when p_lang = 'en' then 'Open request' else '看回覆' end
      when 'request_rejected' then case when p_lang = 'en' then 'Read the note' else '看說明' end
      when 'interview' then case when p_lang = 'en' then 'Pick a time' else '挑一個時段' end
      when 'received' then case when p_lang = 'en' then 'See my application' else '看我的申請' end
      when 'changes' then case when p_lang = 'en' then 'Edit my application' else '改我的申請' end
      else case when p_lang = 'en' then 'Open Beyond Taiwan' else '打開 Beyond Taiwan' end end,
    'https://beyondtaiwannpo.com/photos/' || case p_kind
      when 'invite' then 'group-photo.jpg'
      when 'meeting_invite' then 'talking-laptop.jpg'
      when 'meeting_reminder' then 'talking-laptop.jpg'
      when 'meeting_update' then 'talking-laptop.jpg'
      when 'meeting_cancel' then 'talking-laptop.jpg'
      when 'meeting_summary' then 'talking-laptop.jpg'
      when 'request_new' then 'sharing-mic.jpg'
      when 'request_done' then 'sharing-mic.jpg'
      when 'request_rejected' then 'sharing-mic.jpg'
      when 'guardian' then 'hero-listening.jpg'
      when 'accepted' then 'three-at-laptop.jpg'
      when 'received' then 'hero-listening.jpg'
      else 'hero-listening.jpg' end
$function$
;

-- 按鈕連到那一份申請，多 changes 一種。
CREATE OR REPLACE FUNCTION public.mail_button_url(r mail_outbox)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when r.kind = 'invite' and r.invite_code is not null then 'https://beyondtaiwannpo.com/app/?invite=' || r.invite_code
    when r.kind = 'profile_account' and r.invite_code is not null then 'https://beyondtaiwannpo.com/app/?invite=' || r.invite_code || case when r.lang = 'en' then '&lang=en' else '&lang=zh' end
    when r.kind in ('meeting_invite', 'meeting_reminder', 'meeting_summary', 'meeting_update') and r.meeting_id is not null then 'https://beyondtaiwannpo.com/home/?meeting=' || r.meeting_id::text
    when r.kind = 'request_new' and r.request_id is not null then 'https://beyondtaiwannpo.com/admin/#requests/' || r.request_id::text
    when r.kind in ('request_done', 'request_rejected') and r.request_id is not null then 'https://beyondtaiwannpo.com/admin/#request/' || r.request_id::text
    when r.kind = 'interview' and r.form_id is not null then coalesce((select f.interview_url from forms f where f.id = r.form_id), 'https://beyondtaiwannpo.com/apply/')
    when r.kind = 'changes' and r.form_id is not null then 'https://beyondtaiwannpo.com/apply/?f=' || r.form_id::text
    when r.kind = 'received' then 'https://beyondtaiwannpo.com/app/'
    when r.kind in ('accepted', 'rejected', 'notice', 'guardian') then 'https://beyondtaiwannpo.com/apply/'
    else '' end
$function$
;


-- ---------- 3. 再送一次 ----------
-- 上傳題：被請的人傳得了。其他的門（本人資料夾、真的有這一題、最多 20 個）一個字沒變。
CREATE OR REPLACE FUNCTION public.form_upload_ok(p_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_form text := split_part(coalesce(p_name, ''), '/', 1);
  v_file text := split_part(coalesce(p_name, ''), '/', 3);
begin
  if v_uid is null then return false; end if;
  -- 形狀：剛好三段、第二段是本人、沒有 ..、第三段是「題目 id-亂數.副檔名」。
  if split_part(p_name, '/', 2) <> v_uid::text or split_part(p_name, '/', 4) <> '' or p_name like '%..%'
     or substr(v_file, 37, 1) <> '-' or length(v_file) > 80 then
    return false;
  end if;
  -- 那份表單開著（狀態、時間、活動上架）、真的有這一題上傳題。用文字比對，亂打的路徑不會變成轉型錯誤。
  if not exists (
    select 1 from public.forms f join public.form_questions q on q.form_id = f.id
     where f.id::text = v_form and q.id::text = left(v_file, 36) and q.type = 'file'
       and (public.application_revisable(f.id, v_uid)
            or (f.status = 'open'
                and (f.opens_at is null or now() >= f.opens_at)
                and (f.closes_at is null or now() <= f.closes_at)
                and public.form_is_listed(f.id)))) then
    return false;
  end if;
  -- 送出之後就不能再傳（答案已經定了，多傳的檔沒有人會用到）。2027-03-19：被請補充的人例外，他正在改。
  if exists (select 1 from public.applications a where a.form_id::text = v_form and a.user_id = v_uid and not public.application_revisable(a.form_id, v_uid)) then
    return false;
  end if;
  -- 每個人每份表單最多 20 個檔。
  if to_regclass('storage.objects') is not null then
    if (select count(*) from storage.objects o
         where o.bucket_id = 'form-uploads' and split_part(o.name, '/', 1) = v_form and split_part(o.name, '/', 2) = v_uid::text) >= 20 then
      return false;
    end if;
  end if;
  return true;
end $function$
;


-- 送出：照 2027-01-02 那一版，只多「被請補充的人是改原本那一份」。
CREATE OR REPLACE FUNCTION public.submit_application(p_form_id uuid, p_answers jsonb, p_guardian_email text DEFAULT NULL::text, p_meta jsonb DEFAULT NULL::jsonb, p_ticket uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_form  public.forms%rowtype;
  v_app   uuid;
  v_name  text; v_school text; v_grade text; v_email text;
  v_bad   text;
  v_meta  jsonb := '{}'::jsonb;
  v_ans   jsonb := case when jsonb_typeof(p_answers) = 'array' then p_answers else '[]'::jsonb end;
  k text;
  v_tcap  int;
  v_old   public.applications%rowtype;
  v_rev   boolean := false;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select * into v_form from public.forms where id = p_form_id;
  if not found then raise exception 'no_such_form' using errcode = 'P0001'; end if;
  -- 2027-03-19：被請補充的人，這一次是「改」不是「送第二份」。鎖住那一列，按兩下的第二下看到的就是已經改好的。
  select * into v_old from public.applications where form_id = p_form_id and user_id = v_uid for update;
  v_rev := v_old.id is not null and public.application_revisable(p_form_id, v_uid);
  if not v_rev then
  if v_form.status <> 'open'
     or (v_form.opens_at  is not null and now() < v_form.opens_at)
     or (v_form.closes_at is not null and now() > v_form.closes_at)
  then raise exception 'form_closed' using errcode = 'P0001'; end if;
  if not public.form_is_listed(p_form_id) then raise exception 'form_closed' using errcode = 'P0001'; end if;
  end if;
  -- 已經送過的人不擋，走到最底下 unique_violation 那條回原本那一筆（按兩下、開兩個分頁）。
  if not exists (select 1 from public.applications where form_id = p_form_id and user_id = v_uid) then
    if public.event_is_full(p_form_id) or public.form_is_full(p_form_id) then
      raise exception 'full' using errcode = 'P0001';
    end if;
  end if;
  -- 2027-01-02 報名類型：這份表單的活動有分類型，就一定要帶一種，而且要是這場活動的；那一種有名額、滿了就擋。
  -- 已經送過的人一樣不擋（回原本那一筆）。活動沒有分類型、也沒帶 p_ticket 的，這一段什麼都不做，跟以前一樣。
  -- for update：同一種類型同時進來兩個人，排隊一個一個數，不會兩個都數到「還有一個位子」。
  if not exists (select 1 from public.applications where form_id = p_form_id and user_id = v_uid) then
    if p_ticket is null then
      if exists (select 1 from public.event_tickets t join public.events e on e.id = t.event_id where e.form_id = p_form_id) then
        raise exception 'ticket_required' using errcode = 'P0001';
      end if;
    else
      select t.capacity into v_tcap from public.event_tickets t join public.events e on e.id = t.event_id
       where t.id = p_ticket and e.form_id = p_form_id for update of t;
      if not found then raise exception 'bad_ticket' using errcode = 'P0001'; end if;
      if v_tcap > 0 and (select count(*) from public.applications a where a.ticket_id = p_ticket and a.status <> 'rejected') >= v_tcap then
        raise exception 'ticket_full' using errcode = 'P0001';
      end if;
    end if;
  end if;
  select coalesce(name_zh, name_en, ''), school, grade into v_name, v_school, v_grade from public.profiles where id = v_uid;
  if coalesce(v_name, '') = '' then raise exception 'profile_incomplete' using errcode = 'P0001'; end if;
  select email into v_email from auth.users where id = v_uid;
  -- 一個 email 一份：同一個信箱用別的帳號（例如改過登入信箱）也送不了第二份。
  if exists (select 1 from public.applications where form_id = p_form_id and user_id <> v_uid
                and lower(applicant_email) = lower(coalesce(v_email, ''))) then
    raise exception 'email_used' using errcode = 'P0001';
  end if;
  v_bad := public.form_answer_problem(p_form_id, v_ans, v_uid);
  if v_bad like 'missing:%' then raise exception '%', v_bad using errcode = 'P0001'; end if;
  if v_bad is not null then raise exception '%', v_bad using errcode = 'P0001'; end if;
  -- 隱藏欄位：只收表單設定列的名字，值是文字、最多 200 字。
  if jsonb_typeof(p_meta) = 'object' then
    foreach k in array coalesce(v_form.hidden_fields, '{}') loop
      if p_meta ? k and jsonb_typeof(p_meta->k) in ('string', 'number') then
        v_meta := v_meta || jsonb_build_object(k, left(p_meta->>k, 200));
      end if;
    end loop;
  end if;
  if v_rev then
    update public.applications
       set applicant_name = v_name, applicant_school = v_school, applicant_grade = v_grade,
           applicant_email = coalesce(v_email, applicant_email),
           guardian_email = coalesce(nullif(btrim(coalesce(p_guardian_email, '')), ''), guardian_email),
           status = 'received', revised_at = now(), decided_at = null, decided_by = null
     where id = v_old.id;
    -- 整份換成新的。藏起來的題他看不到也沒送，原本的答案留著。
    delete from public.application_answers x using public.form_questions q
     where x.application_id = v_old.id and q.id = x.question_id
       and (not coalesce((q.config->>'hidden')::boolean, false) or exists (select 1 from jsonb_array_elements(v_ans) e where e->>'q' = q.id::text));
    insert into public.application_answers (application_id, question_id, value)
    select v_old.id, q.id, left(btrim(coalesce(a.value->>'v', '')), 10000)
      from public.form_questions q
      join lateral (select x as value from jsonb_array_elements(v_ans) x where x->>'q' = q.id::text limit 1) a on true
     where q.form_id = p_form_id and q.type not in ('heading', 'text', 'page');
    -- 第一次沒填家長信箱、這一次填了：表單上寫著「我們會寄一封信告訴他」，所以補寄那一封。
    if coalesce(btrim(v_old.guardian_email), '') = '' and btrim(coalesce(p_guardian_email, '')) <> '' then
      insert into public.mail_outbox (to_email, subject, body, kind, application_id, form_id)
      values (btrim(p_guardian_email), public.mail_subject('guardian', v_name, v_form.title), public.mail_body('guardian', v_name, v_form.title, null), 'guardian', v_old.id, p_form_id);
    end if;
    return v_old.id;
  end if;
  insert into public.applications
    (form_id, user_id, applicant_name, applicant_school, applicant_grade, applicant_email, guardian_email, meta, ticket_id)
  values (p_form_id, v_uid, v_name, v_school, v_grade, v_email, nullif(btrim(coalesce(p_guardian_email, '')), ''), v_meta, p_ticket)
  returning id into v_app;
  -- 只存這份表單真的有、會收答案、而且有送進來的題。被條件藏起來的題前端不送，這裡就沒有那一列。
  insert into public.application_answers (application_id, question_id, value)
  select v_app, q.id, left(btrim(coalesce(a.value->>'v', '')), 10000)
    from public.form_questions q
    join lateral (select x as value from jsonb_array_elements(v_ans) x where x->>'q' = q.id::text limit 1) a on true
   where q.form_id = p_form_id and q.type not in ('heading', 'text', 'page');
  return v_app;
exception
  when unique_violation then
    select id into v_app from public.applications where form_id = p_form_id and user_id = v_uid;
    if v_app is null then raise; end if;
    return v_app;
end $function$
;


-- ---------- 4. 後台的兩個動作 ----------
create or replace function public.ask_for_changes(p_ids uuid[], p_note text)
returns integer language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid(); v_note text := btrim(coalesce(p_note, '')); r record; v_body text; v_n int := 0;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  if v_note = '' then raise exception 'need_change_note' using errcode = 'P0001'; end if;
  if char_length(v_note) > 2000 then raise exception 'change_note_too_long' using errcode = 'P0001'; end if;
  for r in
    select a.*, f.title, f.team, f.lang as form_lang from public.applications a join public.forms f on f.id = a.form_id
     where a.id = any(p_ids) order by a.id for update of a
  loop
    -- 每一筆各自檢查，跟 decide_applications 一樣。
    if not public.form_can_edit(r.form_id) then raise exception 'not_director_of:%', r.team using errcode = 'P0001'; end if;
    if r.status = 'accepted' then raise exception 'already_accepted' using errcode = 'P0001'; end if;
    -- 防連點：十分鐘內同一段話不寄第二封。改了字、或隔天想再提醒一次，照寄，七天重新算。
    continue when r.status = 'changes' and r.change_note = v_note and r.change_asked_at > now() - interval '10 minutes';
    update public.applications set status = 'changes', change_note = v_note, change_asked_at = now(), change_asked_by = v_uid, decided_at = now(), decided_by = v_uid
     where id = r.id;
    -- 婉拒信或上一封請他補充的信還卡著沒寄出去的話，不寄了：不然他會先收到婉拒、再收到這一封。
    delete from public.mail_outbox where application_id = r.id and sent_at is null and kind in ('rejected', 'changes');
    -- 信的文案改得到。有人把 {留言} 那一格刪掉的話，那段話接在信的最後面，不會不見。
    v_body := public.mail_body('changes', r.applicant_name, r.title, null);
    if position('{留言}' in v_body) > 0 then v_body := replace(v_body, '{留言}', v_note);
    else v_body := replace(public.mail_body('changes', r.applicant_name, r.title, null), public.mail_tail('changes'), '');
         v_body := case when position(E'\n\n[[en]]\n' in v_body) > 0
                        then replace(v_body, E'\n\n[[en]]\n', E'\n\n' || v_note || E'\n\n[[en]]\n') else v_body end
                   || E'\n\n' || v_note || public.mail_tail('changes');
    end if;
    insert into public.mail_outbox (to_email, subject, body, kind, application_id, form_id, lang)
    values (r.applicant_email, public.mail_subject('changes', r.applicant_name, r.title), v_body, 'changes', r.id, r.form_id, nullif(r.form_lang, ''));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.ask_for_changes(uuid[], text) from public, anon;
grant execute on function public.ask_for_changes(uuid[], text) to authenticated;

create or replace function public.delete_applications(p_ids uuid[])
returns integer language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r record; v_n int := 0;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  for r in select a.id, a.form_id, f.team from public.applications a join public.forms f on f.id = a.form_id where a.id = any(p_ids) for update of a loop
    if not public.form_can_edit(r.form_id) then raise exception 'not_director_of:%', r.team using errcode = 'P0001'; end if;
    delete from public.mail_outbox where application_id = r.id and sent_at is null;
    delete from public.rc_participation where application_id = r.id and source = 'site';
    delete from public.applications where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.delete_applications(uuid[]) from public, anon;
grant execute on function public.delete_applications(uuid[]) to authenticated;

-- ---------- 5. 上傳的檔案跟著刪 ----------
create or replace function public.form_upload_removable(p_name text)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and public.form_upload_readable(p_name)
     and not exists (select 1 from public.applications a
                      where a.form_id::text = split_part(p_name, '/', 1) and a.user_id::text = split_part(p_name, '/', 2))
$$;
revoke all on function public.form_upload_removable(text) from public, anon;
grant execute on function public.form_upload_removable(text) to authenticated;
do $$
begin
  if to_regclass('storage.objects') is null then raise notice 'storage schema 不在（只有本機 smoke 會這樣），略過刪檔的政策'; return; end if;
  execute 'drop policy if exists form_uploads_admin_delete on storage.objects';
  execute 'create policy form_uploads_admin_delete on storage.objects for delete to authenticated using (bucket_id = ''form-uploads'' and public.form_upload_removable(name))';
end $$;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with fn as (select oid, proname, regexp_replace(prosrc, '--[^\n]*', '', 'g') as src from pg_proc where pronamespace = 'public'::regnamespace),
  t as (
    select (select pg_get_constraintdef(oid) like '%changes%' from pg_constraint where conrelid = 'public.applications'::regclass and conname = 'applications_status_check')
             and (select count(*) = 4 from information_schema.columns where table_schema = 'public' and table_name = 'applications' and column_name in ('change_note', 'change_asked_at', 'change_asked_by', 'revised_at')) as cols,
           (select src like '%form_can_edit(r.form_id)%already_accepted%' from fn where proname = 'ask_for_changes') as ask_gate,
           (select src like '%form_can_edit(r.form_id)%delete from public.applications%' from fn where proname = 'delete_applications') as del_gate,
           not has_function_privilege('anon', 'public.ask_for_changes(uuid[],text)', 'execute') and not has_function_privilege('anon', 'public.delete_applications(uuid[])', 'execute')
             and not has_function_privilege('authenticated', 'public.application_revisable(uuid,uuid)', 'execute') as anon_out,
           (select src like '%interval ''7 days''%' and src like '%a.status = ''changes''%' from fn where proname = 'application_revisable')
             and (select src like '%application_revisable(p_form_id, v_uid)%' from fn where proname = 'submit_application') as resub,
           exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'forms' and policyname = 'forms_read_revising' and qual like '%form_ids_i_am_revising%') as pol,
           (select body_zh like '%{留言}%' and body_en like '%{留言}%' from public.mail_templates where kind = 'changes') as mail,
           case when to_regclass('storage.objects') is null then null
                else exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'form_uploads_admin_delete' and cmd = 'DELETE' and qual like '%form_upload_removable%') end as st)
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
         case when cols and ask_gate and del_gate and anon_out and resub and pol and mail and coalesce(st, true) then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '申請多一種狀態與四欄', 'true', cols::text, case when cols then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 請人補充：改得動那份表單的人才行，錄取的擋', 'true', ask_gate::text, case when ask_gate then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 刪申請：改得動那份表單的人才行', 'true', del_gate::text, case when del_gate then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒登入的人叫不動', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 只有被請的人能再送一次，表單關了給七天', 'true', resub::text, case when resub then 'PASS' else 'FAIL' end from t
  union all select 6, '被請的人讀得到關了的那一份', 'true', pol::text, case when pol then 'PASS' else 'FAIL' end from t
  union all select 7, '信的文案中英兩版都有（有人改過、把 {留言} 刪掉的話這一格會紅）', 'true', mail::text, case when mail then 'PASS' else 'FAIL' end from t
  union all select 8, '★ 申請刪掉之後，上傳的檔案才刪得掉', 'true', coalesce(st::text, '沒有 storage schema'), case when st is null then 'SKIP' when st then 'PASS' else 'FAIL' end from t
) x order by ord;
