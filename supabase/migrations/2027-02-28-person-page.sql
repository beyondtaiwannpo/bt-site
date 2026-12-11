-- 名單個人頁重排要的三樣：工作有結束年、學校記是哪一種、畢業年跟著高中那一筆（2026-12-11）。
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 要先跑過 2027-01-03-people-network.sql（去向那張表的 title 欄是那一支加的）。
--
-- Paul 2026-12-11：「Schools is a different category than work… the first school… should be middle school, high school, college…
-- work can be multiple work… there's year from year, the same as school… Graduation year, why is that there?」
-- 他在後台回答的三題：工作可以加欄位記結束年；領域、城市、國家放進照片旁邊；畢業年「跟著高中那一筆的結束年」。
--
-- 這一支做什麼：
--   1. rc_outcomes 多一欄 year_to（結束年，可以空）。原本的 year 就是開始年。工作那幾筆（kind = working）會用到。
--   2. rc_schools 多一欄 level（middle 國中、high 高中、university 大學與研究所、other 其他，可以空）。
--      空的就是還沒有人選過，後台照校名判斷（admin/records/src/ui.js 的 schoolLevel）。
--   3. rc_person_extra(人)：回那兩欄的值（哪一筆去向的結束年、哪一所學校是哪一種）。
--      個人頁原本那一支 rc_person 很長，這裡不重寫它，另外問這一支再併起來；看得到的範圍跟 rc_person 一樣（rc_can_view，別人的 private 去向只有管的人拿得到）。
--   4. rc_save_work(哪一筆, 內容)：管紀錄的人加或改一筆工作（公司、職稱、開始年、結束年）。存成一筆 kind = working 的去向。
--   5. rc_save_school_as(哪一所, 內容)：先照原本的 rc_save_school 存，再記是哪一種；
--      是高中而且有結束年，就把那一年寫進 people.grad_year（名單的篩選與寄信名單讀的還是那一格）。
--
-- 沒有動的：
--   - 既有的每一筆去向、每一所學校都沒有動；兩個新欄位在舊資料上都是空的。people.grad_year 既有的值也沒有動。
--   - rc_person、rc_save_school、rc_save_outcome 一個字都沒有改。
--   - 兩張表照舊開著 RLS、不發任何權限，只能透過函式讀寫。

alter table public.rc_outcomes add column if not exists year_to smallint;
alter table public.rc_outcomes drop constraint if exists rc_outcomes_year_to_check;
alter table public.rc_outcomes add constraint rc_outcomes_year_to_check check (year_to is null or year_to between 1950 and 2100);   -- 下限 1950：講者、教授的工作很多在 2000 年以前（跟 2027-03-01-profile-rows.sql 同一個範圍）
comment on column public.rc_outcomes.year_to is '結束年（2026-12-11）。year 是開始年。空的就是沒寫或還在。';

alter table public.rc_schools add column if not exists level text;
alter table public.rc_schools drop constraint if exists rc_schools_level_check;
alter table public.rc_schools add constraint rc_schools_level_check check (level is null or level in ('middle', 'high', 'university', 'other'));
comment on column public.rc_schools.level is '哪一種學校（2026-12-11）：middle 國中、high 高中、university 大學與研究所、other 其他。空的由後台照校名判斷。';

create or replace function public.rc_person_extra(p_person uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'v', 1,
    'outcome_to', coalesce((select jsonb_object_agg(o.id::text, o.year_to) from public.rc_outcomes o
                             where o.person_id = p_person and o.year_to is not null and (o.visibility <> 'private' or public.rc_can_manage())), '{}'::jsonb),
    'school_level', coalesce((select jsonb_object_agg(s.id::text, s.level) from public.rc_schools s where s.person_id = p_person and s.level is not null), '{}'::jsonb));
end $$;

create or replace function public.rc_save_work(p_work uuid, p jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_person uuid; v_from int; v_to int;
        v_org text := trim(coalesce(p->>'institution', '')); v_title text := trim(coalesce(p->>'title', ''));
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if coalesce(p->>'year', '') !~ '^\s*\d{0,4}\s*$' or coalesce(p->>'year_to', '') !~ '^\s*\d{0,4}\s*$' then raise exception 'bad_year' using errcode = 'P0001'; end if;
  v_from := nullif(trim(coalesce(p->>'year', '')), '')::int; v_to := nullif(trim(coalesce(p->>'year_to', '')), '')::int;
  if (v_from is not null and v_from not between 2000 and 2100) or (v_to is not null and v_to not between 2000 and 2100) then raise exception 'bad_year' using errcode = 'P0001'; end if;
  if v_from is not null and v_to is not null and v_from > v_to then raise exception 'years_backwards' using errcode = 'P0001'; end if;
  if char_length(v_org) > 120 or char_length(v_title) > 120 then raise exception 'too_long' using errcode = 'P0001'; end if;
  if p_work is null then
    v_person := nullif(p->>'person_id', '')::uuid;
    if not exists (select 1 from public.people where id = v_person and forgotten_at is null) then raise exception 'no_such_person' using errcode = 'P0001'; end if;
    if v_org = '' and v_title = '' then raise exception 'need_work' using errcode = 'P0001'; end if;
    insert into public.rc_outcomes (person_id, kind, institution, title, year, year_to, source, visibility, recorded_by)
    values (v_person, 'working', v_org, v_title, v_from, v_to, 'mentorship', 'internal', auth.uid()) returning id into v_id;
  else
    select id, person_id into v_id, v_person from public.rc_outcomes where id = p_work and kind = 'working';
    if v_id is null then raise exception 'no_such_work' using errcode = 'P0001'; end if;
    update public.rc_outcomes set
      institution = case when p ? 'institution' then v_org else institution end,
      title = case when p ? 'title' then v_title else title end,
      year = case when p ? 'year' then v_from else year end,
      year_to = case when p ? 'year_to' then v_to else year_to end,
      recorded_by = auth.uid(), recorded_at = now()
     where id = v_id;
  end if;
  perform public.rc_log_it('work_save', v_person, null, p);
  return v_id;
end $$;

create or replace function public.rc_save_school_as(p_school uuid, p jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_person uuid; v_level text; v_to smallint;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if p ? 'level' and coalesce(p->>'level', '') not in ('', 'middle', 'high', 'university', 'other') then raise exception 'bad_level' using errcode = 'P0001'; end if;
  v_id := public.rc_save_school(p_school, p);
  if p ? 'level' then update public.rc_schools set level = nullif(p->>'level', '') where id = v_id; end if;
  select person_id, level, year_to into v_person, v_level, v_to from public.rc_schools where id = v_id;
  -- 畢業年跟著高中那一筆的結束年（Paul 2026-12-11）。沒寫結束年的不動原本的值。
  if v_level = 'high' and v_to is not null then
    update public.people set grad_year = v_to where id = v_person and grad_year is distinct from v_to;
  end if;
  return v_id;
end $$;

revoke all on function public.rc_person_extra(uuid), public.rc_save_work(uuid, jsonb), public.rc_save_school_as(uuid, jsonb) from public, anon;
grant execute on function public.rc_person_extra(uuid), public.rc_save_work(uuid, jsonb), public.rc_save_school_as(uuid, jsonb) to authenticated;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rc_outcomes' and column_name = 'year_to') as c_to,
      (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rc_schools' and column_name = 'level') as c_level,
      (select count(*) from pg_constraint where conrelid = 'public.rc_outcomes'::regclass and conname = 'rc_outcomes_year_to_check') as k_to,
      (select count(*) from pg_constraint where conrelid = 'public.rc_schools'::regclass and conname = 'rc_schools_level_check') as k_level,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_person_extra', 'rc_save_work', 'rc_save_school_as')) as fns,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_person_extra', 'rc_save_work', 'rc_save_school_as')
          and has_function_privilege('anon', p.oid, 'execute')) as anon_x,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_person_extra', 'rc_save_work', 'rc_save_school_as')
          and has_function_privilege('authenticated', p.oid, 'execute')) as auth_x,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_save_work', 'rc_save_school_as')
          and p.prosrc like '%rc_can_manage()%not_records_manager%') as gated,
      coalesce((select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_person_extra'), '') as src_x,
      coalesce((select relrowsecurity from pg_class where oid = 'public.rc_outcomes'::regclass), false) and coalesce((select relrowsecurity from pg_class where oid = 'public.rc_schools'::regclass), false) as rls_on,
      (has_table_privilege('anon', 'public.rc_outcomes', 'select') or has_table_privilege('authenticated', 'public.rc_outcomes', 'select')
        or has_table_privilege('anon', 'public.rc_schools', 'select') or has_table_privilege('authenticated', 'public.rc_schools', 'select')
        or has_table_privilege('authenticated', 'public.rc_outcomes', 'update') or has_table_privilege('authenticated', 'public.rc_schools', 'update')) as table_open,
      (select count(*) from public.rc_schools where level is not null and level not in ('middle', 'high', 'university', 'other')) as odd_levels
  ), c as (
    select *, (src_x like '%rc_can_view()%' and src_x like '%o.visibility <> ''private'' or public.rc_can_manage()%') as view_gate from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when c_to = 1 and c_level = 1 and k_to = 1 and k_level = 1 and fns = 3 and anon_x = 0 and auth_x = 3 and gated = 2 and view_gate and rls_on and not table_open and odd_levels = 0
         then 'PASS' else 'FAIL' end as 結果 from c
  union all select 1, '去向多一欄結束年 year_to，學校多一欄種類 level', '1|1', c_to::text || '|' || c_level::text, case when c_to = 1 and c_level = 1 then 'PASS' else 'FAIL' end from c
  union all select 2, '兩欄各有一條限制（年份 1950 到 2100、種類只有四種）', '1|1', k_to::text || '|' || k_level::text, case when k_to = 1 and k_level = 1 then 'PASS' else 'FAIL' end from c
  union all select 3, '三支新函式都在', '3', fns::text, case when fns = 3 then 'PASS' else 'FAIL' end from c
  union all select 4, '★ 沒登入的人三支都叫不到', '0', anon_x::text, case when anon_x = 0 then 'PASS' else 'FAIL' end from c
  union all select 5, '登入的人叫得到（進去之後再看是不是管紀錄的人）', '3', auth_x::text, case when auth_x = 3 then 'PASS' else 'FAIL' end from c
  union all select 6, '★ 存工作、存學校種類這兩支只有管紀錄的人過得去', '2', gated::text, case when gated = 2 then 'PASS' else 'FAIL' end from c
  union all select 7, '★ 讀的那一支跟個人頁同一道門，別人的 private 去向只有管的人拿得到', 'true', view_gate::text, case when view_gate then 'PASS' else 'FAIL' end from c
  union all select 8, '★ 兩張表照舊開著 RLS', 'true', rls_on::text, case when rls_on then 'PASS' else 'FAIL' end from c
  union all select 9, '★ 沒登入與登入的人照舊不能直接讀寫這兩張表', 'false', table_open::text, case when not table_open then 'PASS' else 'FAIL' end from c
  union all select 10, '既有的學校沒有不認得的種類', '0', odd_levels::text, case when odd_levels = 0 then 'PASS' else 'FAIL' end from c
) x order by ord;
