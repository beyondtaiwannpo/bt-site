-- 2027-01-31：學校裡的大學（Paul 2026-12-01）。要先跑過 2027-01-29-schools.sql 與 2027-01-30-mailing.sql。
--
-- Paul 的原話（看著「還沒對到的寫法」上一整排 Boston University、Emory University、New York University、Vanderbilt University）：
--   「right now on the ministry, there's only high school. Like a lot of these, for example, my school, Vanderbilt, [NYU], all these university,
--     how do we count that? You know, there's a lot of like professor, admission officer that can be linked to that school as well.
--     So I needed that list as well.」
--   「if we add university into it, the filter will no longer work like how it's supposed to be. Like right now it says cities, and there's only Taiwan city」
--
-- 這一支做什麼：
--   1. sc_add_many()：一次加很多所學校。給「還沒對到的寫法」那一頁的「把認得出來的大學加進來」用：前端拿有人填過的字去對
--      全世界大學的名冊（admin/records/universities.json，scripts/schools/build-universities.mjs 產生），對得到的那幾所連同國家與網站送進來。
--      已經認得出來的（校名、英文名、其他寫法）跳過，不會重複加。**只加紀錄裡真的有人填過的大學，不是把一萬所都灌進來。**
--   2. ml_school_emails() 多回一個 country：寄信名單可以照國家篩（有了大學之後，縣市那一格不再只有台灣的縣市）。其他一個字都沒改。
--
-- 沒有動的：四張學校的表、兩個 trigger、比對規則、誰看得到誰改得動，都沒有改。sc_add_many 的門跟加一所學校同一道（rc_can_manage）。
-- 這一支本身不改任何人的資料。按了那一顆之後，寫著那些大學的人的學校那一格本來就跟校名一樣，只有大小寫或空白不同的才會被換成校名。
--
-- 可以重跑。跑完看最後那張表，每一列都要是 PASS。
-- ⚠ 之後如果重跑 2027-01-30-mailing.sql，要再跑一次這一支，不然 ml_school_emails 會被換回沒有 country 的版本。
begin;

-- p 是陣列，每一格 { name, name_en, kind, city, country, url }。最多 2000 所。
create or replace function public.sc_add_many(p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r jsonb; v_name text; v_kind text; v_added int := 0; v_skipped int := 0; v_people int;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 or jsonb_array_length(p) > 2000 then raise exception 'bad_school_list' using errcode = 'P0001'; end if;
  for r in select * from jsonb_array_elements(p) loop
    v_name := trim(coalesce(r->>'name', '')); v_kind := coalesce(nullif(r->>'kind', ''), 'university');
    if v_name = '' or length(v_name) > 120 or v_kind not in ('high_school', 'university', 'other')
       or length(coalesce(r->>'country', '')) > 60 or length(coalesce(r->>'city', '')) > 60 or length(coalesce(r->>'url', '')) > 200 then
      raise exception 'bad_school_list' using errcode = 'P0001';
    end if;
    -- 已經認得出是哪一所了：不加第二所
    if public.sc_find(v_name) is not null then v_skipped := v_skipped + 1; continue; end if;
    insert into public.sc_schools (name, name_en, kind, city, country, url, created_by)
    values (v_name, trim(coalesce(r->>'name_en', '')), v_kind, trim(coalesce(r->>'city', '')), coalesce(nullif(trim(r->>'country'), ''), 'Taiwan'),
            trim(coalesce(r->>'url', '')), auth.uid());
    v_added := v_added + 1;
  end loop;
  v_people := public.sc_apply_names();
  perform public.rc_log_it('sc_add_many', null, null, jsonb_build_object('rows', jsonb_array_length(p), 'added', v_added, 'skipped', v_skipped, 'people', v_people));
  return jsonb_build_object('added', v_added, 'skipped', v_skipped, 'people', v_people);
end $$;

-- 學校那一邊的每一個 email（從 2027-01-30 那版來，多回 country）
create or replace function public.ml_school_emails()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'school_id', x.school_id, 'school', s.name, 'city', s.city, 'country', s.country, 'kind', s.kind, 'is_public', s.is_public,
      'src', x.src, 'dept', x.dept, 'who', x.who, 'role', x.role, 'email', x.email) order by s.name, x.dept, x.src desc, x.who)
    from (
      select d.school_id, 'dept' as src, d.name as dept, '' as who, '' as role, d.email from public.sc_departments d where d.email <> ''
      union all
      select c.school_id, 'contact', coalesce(d.name, ''), c.name, c.role, c.email
        from public.sc_contacts c left join public.sc_departments d on d.id = c.department_id where c.email <> ''
    ) x join public.sc_schools s on s.id = x.school_id), '[]'::jsonb);
end $$;

revoke all on function public.sc_add_many(jsonb), public.ml_school_emails() from public, anon, authenticated;
grant execute on function public.sc_add_many(jsonb), public.ml_school_emails() to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  t as (
    select (select body like '%if not public.rc_can_manage() then raise exception%' from fn where proname = 'sc_add_many') as add_gate,
           (select body like '%if public.sc_find(v_name) is not null then%' from fn where proname = 'sc_add_many') as no_dupes,
           (select body like '%rc_can_view()%' and body like '%''country'', s.country%' from fn where proname = 'ml_school_emails') as mail_ok,
           (select bool_and(not has_function_privilege('anon', oid, 'execute')) from fn where proname in ('sc_add_many', 'ml_school_emails')) as anon_out,
           (select not has_table_privilege('authenticated', 'public.sc_schools', 'select') and not has_table_privilege('anon', 'public.sc_schools', 'select')) as tables_closed
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when add_gate and no_dupes and mail_ok and anon_out and tables_closed then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 一次加很多所學校要管得了紀錄（rc_can_manage）', 'true', add_gate::text, case when add_gate then 'PASS' else 'FAIL' end from t
  union all select 2, '已經認得出來的學校不會加第二所', 'true', no_dupes::text, case when no_dupes then 'PASS' else 'FAIL' end from t
  union all select 3, '學校的 email 多回國家，門沒變（rc_can_view）', 'true', mail_ok::text, case when mail_ok then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒登入的人兩支都叫不到', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 學校的表照舊不開給前端', 'true', tables_closed::text, case when tables_closed then 'PASS' else 'FAIL' end from t
  union all select 6, '現在有幾所大學', '', (select count(*)::text from public.sc_schools where kind = 'university'), 'PASS'
) x order by ord;
