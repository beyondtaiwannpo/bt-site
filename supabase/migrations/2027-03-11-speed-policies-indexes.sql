-- 2027-03-11：資料庫的速度（2026-12-11 全站速度與安全那一輪，Paul：「I want them to run the quickest they can」）。
--
-- **只改「怎麼算」，不改「誰看得到什麼」。** 每一段都在這一支裡自己驗證，驗收表會說。
--
-- 1. 申請與信（applications、mail_outbox）的讀取規則，每一列都問一次 form_can_view(這一列的表單)。
--    本機量到每一列約 3.7 毫秒：一萬筆申請，學生打開 /app/、後台打開總覽，光是過濾就要三四十秒。
--    改法：先一次算出「我看得到的表單」是哪幾份（form_ids_i_can_view），再拿每一列的表單去比。
--    為什麼結果一樣：兩張表的 form_id 都指向 forms（外鍵），form_can_view(那一份) 成立 ⇔ 那一份在「我看得到的表單」裡。
--    **只有在規則還是原本那一句的時候才換**；正式站的規則跟這裡寫的對不上，就不動，驗收表那一行會是 SKIP。
--
-- 2. 其他規則裡的 auth.uid()、is_cadre() 這類「跟哪一列無關」的判斷，Postgres 預設每一列都重算一次。
--    包成 (select …) 之後一個查詢只算一次（Supabase 官方建議的寫法）。本機 people 38 列從 9ms 降到 2.6ms。
--    **不是手抄每一條規則**：從資料庫現在的規則（pg_policies）讀出來，只把那幾個呼叫包起來再寫回去，
--    所以正式站的規則跟 repo 有出入也不會被蓋掉。驗收表會把每一條「拆掉包裝之後」跟原本那一句逐字比對。
--    只包：auth.uid()、沒有參數的判斷（is_cadre、is_senior…）、參數是一個固定字串的（can_view('apps')）。
--    這些判斷都是 STABLE（同一個查詢裡答案不會變），包不包答案一樣。
--
-- 3. rc_duplicates()（紀錄頁一打開就跑）找同名的人，每一個人都把整個名單掃一次，人數平方。
--    改成用 window function 一次分組：min(k) over (partition by kz)。本機 37 人新舊對照 0 筆不同；
--    k 不會是 null，所以「排除自己的最小值再跟自己取小」就是「包含自己的最小值」。同樣只在函式裡還是原本那一段的時候換。
--
-- 4. 補索引：被規則或前端拿來篩選、或刪除時要用到，卻沒有索引的欄位。表或欄位不在（那一支遷移檔還沒跑）就跳過。
--
-- 誰可以做什麼：沒有變。新的 form_ids_i_can_view() 只回呼叫的人本來就看得到的表單 id。
-- 接在 2027-03-10-name-and-ig-fix.sql 後面跑。可以重跑（第二次跑，第 1、3 段會是「已經換過」，第 2 段沒有東西可以包）。
begin;

-- ---------- 1. 我看得到的表單 ----------
create or replace function public.form_ids_i_can_view()
returns setof uuid language sql stable security definer
set search_path = public, pg_temp
as $$ select f.id from public.forms f where public.form_can_view(f.id) $$;
revoke all on function public.form_ids_i_can_view() from public;
grant execute on function public.form_ids_i_can_view() to anon, authenticated;

drop table if exists pg_temp.speed_log;
create temp table speed_log (step text, what text, result text);

do $$
declare cur text;
  norm text;
begin
  -- applications.apps_read
  select regexp_replace(qual, '\s+', ' ', 'g') into cur from pg_policies where schemaname = 'public' and tablename = 'applications' and policyname = 'apps_read';
  if cur = '((user_id = auth.uid()) OR form_can_view(form_id))' then
    execute 'alter policy apps_read on public.applications using ((user_id = (select auth.uid())) or (form_id in (select public.form_ids_i_can_view())))';
    insert into pg_temp.speed_log values ('1', 'apps_read', 'changed');
  elsif cur like '%form_ids_i_can_view%' then insert into pg_temp.speed_log values ('1', 'apps_read', 'already');
  else insert into pg_temp.speed_log values ('1', 'apps_read', 'skip: ' || coalesce(cur, 'missing')); end if;

  -- mail_outbox.mail_read
  select regexp_replace(qual, '\s+', ' ', 'g') into cur from pg_policies where schemaname = 'public' and tablename = 'mail_outbox' and policyname = 'mail_read';
  if cur = '(((form_id IS NOT NULL) AND form_can_view(form_id)) OR is_president())' then
    execute 'alter policy mail_read on public.mail_outbox using (((form_id is not null) and (form_id in (select public.form_ids_i_can_view()))) or (select public.is_president()))';
    insert into pg_temp.speed_log values ('1', 'mail_read', 'changed');
  elsif cur like '%form_ids_i_can_view%' then insert into pg_temp.speed_log values ('1', 'mail_read', 'already');
  else insert into pg_temp.speed_log values ('1', 'mail_read', 'skip: ' || coalesce(cur, 'missing')); end if;
end $$;

-- ---------- 2. 每一列重算的判斷包成 (select …) ----------
-- 包的規則寫成一支函式，驗收表也用它（把包裝拆掉，跟原本那一句比）。
create or replace function pg_temp.speed_wrap(q text) returns text language plpgsql immutable as $$
declare fns text;
begin
  if q is null then return null; end if;
  -- 沒有參數、STABLE 或 IMMUTABLE 的 public 函式。
  select string_agg(p.proname, '|') into fns from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.pronargs = 0 and p.provolatile in ('s', 'i') and p.proname ~ '^[a-z_]+$';
  -- auth.uid()（前面不是 SELECT 的才包，包過的不再包）
  q := regexp_replace(q, '(?<!SELECT )\mauth\.uid\(\)', '(select auth.uid())', 'g');
  -- 沒有參數的判斷
  if fns is not null then
    q := regexp_replace(q, '(?<!SELECT )(?<![a-z_.])((public\.)?(' || fns || ')\(\))', '(select \1)', 'g');
  end if;
  -- 參數是一個固定字串的判斷（can_view('apps'::text) 這種）
  q := regexp_replace(q, '(?<!SELECT )(?<![a-z_.])((public\.)?(can_view|can_edit|can_manage)\(''[^'']*''::text\))', '(select \1)', 'g');
  return q;
end $$;
-- 把 pg_policies 印出來的包裝拆掉：( SELECT x() AS y) → x()
create or replace function pg_temp.speed_unwrap(q text) returns text language sql immutable as $$
  select regexp_replace(q, '\( SELECT ((auth\.)?(public\.)?[a-z_]+\((''[^'']*''::text)?\)) AS [a-z_]+\)', '\1', 'g')
$$;

drop table if exists pg_temp.speed_before;
create temp table speed_before (tbl text, pol text, qual text, wc text);
insert into pg_temp.speed_before
  select tablename, policyname, qual, with_check from pg_policies where schemaname = 'public';

do $$
declare r record; nq text; nw text; n int := 0;
begin
  for r in select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' loop
    nq := pg_temp.speed_wrap(r.qual); nw := pg_temp.speed_wrap(r.with_check);
    if nq is distinct from r.qual and nw is distinct from r.with_check then
      execute format('alter policy %I on public.%I using (%s) with check (%s)', r.policyname, r.tablename, nq, nw);
    elsif nq is distinct from r.qual then
      execute format('alter policy %I on public.%I using (%s)', r.policyname, r.tablename, nq);
    elsif nw is distinct from r.with_check then
      execute format('alter policy %I on public.%I with check (%s)', r.policyname, r.tablename, nw);
    else continue; end if;
    n := n + 1;
  end loop;
  insert into pg_temp.speed_log values ('2', 'policies wrapped', n::text);
end $$;

-- ---------- 3. rc_duplicates() 同名分組一次算完 ----------
do $$
declare def text;
  old_grp text := 'least(a.k, coalesce((select min(b.k) from pe b where b.id <> a.id and a.kz <> '''' and b.kz = a.kz), a.k)) as gkey';
  new_grp text := 'case when a.kz <> '''' then min(a.k) over (partition by a.kz) else a.k end as gkey';
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p where p.proname = 'rc_duplicates' and p.pronamespace = 'public'::regnamespace;
  if def is null then insert into pg_temp.speed_log values ('3', 'rc_duplicates', 'skip: missing');
  elsif strpos(def, new_grp) > 0 then insert into pg_temp.speed_log values ('3', 'rc_duplicates', 'already');
  elsif strpos(def, old_grp) > 0 then
    execute replace(def, old_grp, new_grp);
    insert into pg_temp.speed_log values ('3', 'rc_duplicates', 'changed');
  else insert into pg_temp.speed_log values ('3', 'rc_duplicates', 'skip: grp 那一段跟預期的不一樣'); end if;
end $$;

-- ---------- 4. 索引 ----------
do $$
declare ix text[]; n int := 0;
begin
  foreach ix slice 1 in array array[
    ['applications', 'applications_user', '(user_id)', ''],
    ['events', 'events_form', '(form_id)', 'form_id is not null'],
    ['events', 'events_workspace', '(workspace_id)', ''],
    ['mail_outbox', 'mail_outbox_form', '(form_id, created_at)', 'form_id is not null'],
    ['mail_outbox', 'mail_outbox_application', '(application_id)', 'application_id is not null'],
    ['invite_codes', 'invite_codes_person', '(person_id)', 'person_id is not null'],
    ['people', 'people_member_name_en', '(lower(name_en))', 'kind = ''member'''],
    ['tf_responses', 'tf_responses_form', '(form_id)', ''],
    ['tf_responses', 'tf_responses_user', '(user_id)', 'user_id is not null'],
    ['rc_participation', 'rc_participation_application', '(application_id)', 'application_id is not null'],
    ['rc_participation', 'rc_participation_session', '(session_id)', 'session_id is not null'],
    ['rc_responses', 'rc_responses_participation', '(participation_id)', 'participation_id is not null'],
    ['rc_pairs', 'rc_pairs_mentor', '(mentor_id)', 'mentor_id is not null'],
    ['rc_pairs', 'rc_pairs_mentee', '(mentee_id)', 'mentee_id is not null'],
    ['rc_not_same', 'rc_not_same_b', '(b)', ''],
    ['application_answers', 'application_answers_question', '(question_id)', ''],
    ['meeting_attendees', 'meeting_attendees_meeting', '(meeting_id)', ''],
    ['meeting_rsvp_notes', 'meeting_rsvp_notes_meeting', '(meeting_id)', ''],
    ['assignments', 'assignments_workspace', '(workspace_id)', ''],
    ['profiles', 'profiles_role', '(role)', '']
  ] loop
    if to_regclass('public.' || ix[1]) is null then continue; end if;
    begin
      execute format('create index if not exists %I on public.%I %s%s', ix[2], ix[1], ix[3], case when ix[4] <> '' then ' where ' || ix[4] else '' end);
      n := n + 1;
    exception when undefined_column then null;   -- 那一欄還不在（那一支遷移檔還沒跑），跳過
    end;
  end loop;
  insert into pg_temp.speed_log values ('4', 'indexes', n::text);
end $$;

commit;

-- ---------- 驗收 ----------
select * from (
  with t as (
    select
      -- 每一條規則拆掉包裝之後，跟這一支跑之前逐字一樣（第 1 段換掉的那兩條另外比）
      (select count(*) from pg_policies p join pg_temp.speed_before b on b.tbl = p.tablename and b.pol = p.policyname
        where p.schemaname = 'public' and p.policyname not in ('apps_read', 'mail_read')
          and (pg_temp.speed_unwrap(p.qual) is distinct from pg_temp.speed_unwrap(b.qual)
               or pg_temp.speed_unwrap(p.with_check) is distinct from pg_temp.speed_unwrap(b.wc))) as drift,
      (select count(*) from pg_policies where schemaname = 'public') = (select count(*) from pg_temp.speed_before) as same_count,
      -- 還有沒包到的 auth.uid()
      (select count(*) from pg_policies where schemaname = 'public'
        and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )\mauth\.uid\(\)') as bare_uid,
      (select result from pg_temp.speed_log where step = '1' and what = 'apps_read') as apps,
      (select result from pg_temp.speed_log where step = '1' and what = 'mail_read') as mail,
      (select result from pg_temp.speed_log where step = '3') as dups,
      (select result from pg_temp.speed_log where step = '4') as idx,
      (select result from pg_temp.speed_log where step = '2') as wrapped,
      (select prosecdef and provolatile = 's' and proconfig::text like '%search_path%' from pg_proc where proname = 'form_ids_i_can_view' and pronamespace = 'public'::regnamespace) as fn_shape,
      (select count(*) from public.forms f where public.form_can_view(f.id)) = (select count(*) from public.form_ids_i_can_view()) as fn_same
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when drift = 0 and same_count and bare_uid = 0 and fn_shape and fn_same
              and apps in ('changed', 'already') and mail in ('changed', 'already') and dups in ('changed', 'already') then 'PASS'
         when drift = 0 and same_count and fn_shape and fn_same then 'PASS（有 SKIP，見下面）' else 'FAIL' end as 結果 from t
  union all select 1, '★ 每一條規則拆掉包裝之後跟原本逐字一樣（不一樣的條數）', '0', drift::text, case when drift = 0 then 'PASS' else 'FAIL' end from t
  union all select 2, '規則的條數沒變', 'true', same_count::text, case when same_count then 'PASS' else 'FAIL' end from t
  union all select 3, '沒有包到的 auth.uid()', '0', bare_uid::text, case when bare_uid = 0 then 'PASS' else 'FAIL' end from t
  union all select 4, '申請的讀取規則改用「我看得到的表單」', 'changed 或 already', apps, case when apps in ('changed', 'already') then 'PASS' else 'SKIP' end from t
  union all select 5, '信的讀取規則改用「我看得到的表單」', 'changed 或 already', mail, case when mail in ('changed', 'already') then 'PASS' else 'SKIP' end from t
  union all select 6, 'rc_duplicates 同名分組一次算完', 'changed 或 already', dups, case when dups in ('changed', 'already') then 'PASS' else 'SKIP' end from t
  union all select 7, 'form_ids_i_can_view 是 SECURITY DEFINER、STABLE、固定 search_path', 'true', fn_shape::text, case when fn_shape then 'PASS' else 'FAIL' end from t
  union all select 8, '★ form_ids_i_can_view 跟逐份問 form_can_view 數目一樣', 'true', fn_same::text, case when fn_same then 'PASS' else 'FAIL' end from t
  union all select 9, '這一次包起來的規則條數（資訊）', '-', wrapped, 'INFO' from t
  union all select 10, '有的索引（資訊）', '-', idx, 'INFO' from t
) x order by ord;
