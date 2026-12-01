-- 2027-02-02：一格字拆成兩所學校、一次加學校的時候連其他寫法一起加（Paul 2026-12-01）。
-- 要先跑過 2027-01-29-schools.sql 與 2027-01-31-universities.sql。
--
-- Paul 的原話（看著「還沒對到的寫法」）：
--   「a pretty obvious school. For example, Taipei American School… the Ohio State University… Hsinchu International School… Northeastern…
--     Pacific American School is a private school in Hsinchu as well. Like, how are these not in the system? Also, Taipei European School,
--     and also there's one that has like Taipei First Girl High School and UWC Costa Rica. These are two different schools, but again,
--     they might have made it into one school. So how do we solve that?」
--
-- 這一支做什麼（兩支函式，沒有新的表）：
--   1. sc_add_many()（從 2027-01-31 那版來）每一列多收一個 names：那一所學校的其他寫法。
--      為什麼要：名冊上的校名常常跟人寫的不一樣（名冊寫 Ohio State University - Columbus，人寫 The Ohio State University；
--      國際學校的正式名字是英文，人會寫「台北美國學校」）。加學校的同一下把人寫的那個字記成其他寫法，寫著它的人才會跟著換。
--      學校已經在清單上的話不加第二所，只把還沒有的寫法補上去。一種寫法已經指到別所學校、或它本身是別所的校名，就跳過不搶。
--   2. sc_split()：一格字其實是兩所學校（「Taipei First Girls High School & UWC Costa Rica」「南科實中/ UWC Costa Rica」）。
--      管紀錄的人照先後順序挑兩到四所，寫著那一格字的每一個人：讀過的學校那一列換成這幾所（已經有的不重複），
--      名錄上印的那一所（people.school）換成**最後一所**（照挑的順序，最後的是最近的）。**不記成其他寫法**：那一格字不是任何一所的名字。
--
-- 門都是 rc_can_manage（跟加一所學校同一道）。表、trigger、比對規則、別的函式都沒有動。這一支本身不改任何人的資料，有人按了才會。
-- 可以重跑。跑完看最後那張表，每一列都要是 PASS。
-- ⚠ 之後如果重跑 2027-01-31-universities.sql，要再跑一次這一支，不然 sc_add_many 會被換回不收其他寫法的版本。
begin;

create or replace function public.sc_add_many(p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r jsonb; v_name text; v_kind text; v_school uuid; v_alias text; v_n text;
        v_added int := 0; v_skipped int := 0; v_names int := 0; v_people int;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 or jsonb_array_length(p) > 2000 then raise exception 'bad_school_list' using errcode = 'P0001'; end if;
  for r in select * from jsonb_array_elements(p) loop
    v_name := trim(coalesce(r->>'name', '')); v_kind := coalesce(nullif(r->>'kind', ''), 'university');
    if v_name = '' or length(v_name) > 120 or v_kind not in ('high_school', 'university', 'other')
       or length(coalesce(r->>'country', '')) > 60 or length(coalesce(r->>'city', '')) > 60 or length(coalesce(r->>'url', '')) > 200
       or (r ? 'names' and (jsonb_typeof(r->'names') <> 'array' or jsonb_array_length(r->'names') > 20)) then
      raise exception 'bad_school_list' using errcode = 'P0001';
    end if;
    -- 已經認得出是哪一所了：不加第二所
    v_school := public.sc_find(v_name);
    if v_school is not null then v_skipped := v_skipped + 1;
    else
      insert into public.sc_schools (name, name_en, kind, city, country, url, created_by)
      values (v_name, trim(coalesce(r->>'name_en', '')), v_kind, trim(coalesce(r->>'city', '')), coalesce(nullif(trim(r->>'country'), ''), 'Taiwan'),
              trim(coalesce(r->>'url', '')), auth.uid())
      returning id into v_school;
      v_added := v_added + 1;
    end if;
    -- 其他寫法：還沒有人用的才記。已經指到別所、或本身是某一所的校名的，不搶。
    if r ? 'names' then
      for v_alias in select trim(x) from jsonb_array_elements_text(r->'names') x loop
        v_n := public.sc_norm(v_alias);
        continue when v_n = '' or length(v_alias) > 200;
        continue when exists (select 1 from public.sc_schools where norm = v_n) or exists (select 1 from public.sc_names where norm = v_n);
        insert into public.sc_names (norm, name, school_id, created_by) values (v_n, v_alias, v_school, auth.uid());
        v_names := v_names + 1;
      end loop;
    end if;
  end loop;
  v_people := public.sc_apply_names();
  perform public.rc_log_it('sc_add_many', null, null, jsonb_build_object('rows', jsonb_array_length(p), 'added', v_added, 'skipped', v_skipped, 'names', v_names, 'people', v_people));
  return jsonb_build_object('added', v_added, 'skipped', v_skipped, 'names', v_names, 'people', v_people);
end $$;

-- 一格字拆成幾所學校。p_schools 照先後順序（最後一所是最近的）。回動到幾個人。
create or replace function public.sc_split(p_raw text, p_schools uuid[])
returns int language plpgsql security definer
set search_path = public, pg_temp
as $$
declare n text := public.sc_norm(p_raw); v_names text[]; v_person uuid; v_people uuid[]; v_base uuid; v_name text; v_count int := 0;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if n = '' then raise exception 'need_school_name' using errcode = 'P0001'; end if;
  if p_schools is null or array_length(p_schools, 1) is null or array_length(p_schools, 1) < 2 or array_length(p_schools, 1) > 4
     or (select count(distinct x) from unnest(p_schools) x) <> array_length(p_schools, 1) then
    raise exception 'need_two_schools' using errcode = 'P0001';
  end if;
  -- 照挑的順序拿校名；有一所不存在就不做
  select array_agg(s.name order by t.ord) into v_names from unnest(p_schools) with ordinality t(id, ord) join public.sc_schools s on s.id = t.id;
  if v_names is null or array_length(v_names, 1) <> array_length(p_schools, 1) then raise exception 'no_such_school_rec' using errcode = 'P0001'; end if;
  -- 這一格字本身就是某一所學校：那不是「兩所寫在一起」，不拆
  if public.sc_find(p_raw) is not null then raise exception 'name_is_school' using errcode = 'P0001'; end if;

  select coalesce(array_agg(distinct x.person_id), '{}') into v_people from (
    select pe.id as person_id from public.people pe where pe.forgotten_at is null and public.sc_norm(pe.school) = n
    union select h.person_id from public.rc_schools h join public.people pe on pe.id = h.person_id and pe.forgotten_at is null where public.sc_norm(h.school) = n) x;

  foreach v_person in array v_people loop
    -- 那個人寫著這一格字的那一列（有的話）拿來當第一所，年份與備註留在它身上
    select id into v_base from public.rc_schools where person_id = v_person and public.sc_norm(school) = n order by recorded_at limit 1;
    foreach v_name in array v_names loop
      continue when exists (select 1 from public.rc_schools where person_id = v_person and school = v_name);
      if v_base is not null then
        update public.rc_schools set school = v_name where id = v_base; v_base := null;
      else
        insert into public.rc_schools (person_id, school, source, recorded_by) values (v_person, v_name, 'admin', auth.uid());
      end if;
    end loop;
    delete from public.rc_schools where person_id = v_person and public.sc_norm(school) = n;
    update public.people set school = v_names[array_length(v_names, 1)] where id = v_person and public.sc_norm(school) = n;
    v_count := v_count + 1;
  end loop;
  perform public.rc_log_it('sc_split', p_schools[1], null, jsonb_build_object('raw', trim(p_raw), 'schools', to_jsonb(v_names), 'people', v_count));
  return v_count;
end $$;

revoke all on function public.sc_add_many(jsonb), public.sc_split(text, uuid[]) from public, anon, authenticated;
grant execute on function public.sc_add_many(jsonb), public.sc_split(text, uuid[]) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  t as (
    select (select bool_and(body like '%if not public.rc_can_manage() then raise exception%') from fn where proname in ('sc_add_many', 'sc_split')) as gates,
           (select count(*) = 2 and bool_and(not has_function_privilege('anon', oid, 'execute')) from fn where proname in ('sc_add_many', 'sc_split')) as anon_out,
           (select body like '%insert into public.sc_names (norm, name, school_id, created_by) values (v_n, v_alias, v_school, auth.uid())%'
               and body like '%exists (select 1 from public.sc_schools where norm = v_n) or exists (select 1 from public.sc_names where norm = v_n)%' from fn where proname = 'sc_add_many') as names_ok,
           (select body like '%array_length(p_schools, 1) < 2 or array_length(p_schools, 1) > 4%' and body like '%v_names[array_length(v_names, 1)]%'
               and body not like '%insert into public.sc_names%' from fn where proname = 'sc_split') as split_ok,
           (select not has_table_privilege('authenticated', 'public.sc_schools', 'select') and not has_table_privilege('anon', 'public.sc_names', 'select')) as tables_closed
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when gates and anon_out and names_ok and split_ok and tables_closed then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 兩支都要管得了紀錄（rc_can_manage）', 'true', gates::text, case when gates then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 沒登入的人兩支都叫不到', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 3, '加學校的時候連其他寫法一起記；已經有人用的寫法不搶', 'true', names_ok::text, case when names_ok then 'PASS' else 'FAIL' end from t
  union all select 4, '拆學校：兩到四所、名錄上印最後一所、不記成其他寫法', 'true', split_ok::text, case when split_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 學校的表照舊不開給前端', 'true', tables_closed::text, case when tables_closed then 'PASS' else 'FAIL' end from t
) x order by ord;
