-- 2027-02-01：台灣的大學從教育部名冊來，有中文校名（Paul 2026-12-01）。要先跑過 2027-01-29-schools.sql。
--
-- Paul 的原話（看到加進來的大學只有英文校名）：「why taiwan [university] dont have a chinese name」
--
-- 原因：前一批認大學用的是全世界大學的名冊，那一份只有英文。教育部另外有一份「大專校院名錄」（139 所，中文校名、縣市、公私立、
-- 地址、電話、網址），2026-12-01 第一次抓的時候網址猜錯了，後來在政府資料開放平臺上找到對的。
-- scripts/schools/build.mjs 現在把它跟高中放進同一份名冊（admin/records/schools-directory.json），大學那幾列多兩格：
-- kind: university，與 name_en（英文校名，用網站的網域跟全世界大學的名冊對來的，對不到是空的）。
--
-- 這一支只重寫一支函式：sc_import()（從 2027-01-29 那版來）。改了三個地方，其他一個字沒動：
--   1. 每一列可以帶 kind（沒帶就是高中）與 name_en。新加的學校照著寫；已經有的學校英文名是空的才補，人手填過的不蓋。
--   2. 找「是不是已經有這一所」多一步：名冊上的英文名，跟某一所沒有代碼的學校的校名一樣。
--      這是為了接住前一批用英文名加進來的台灣的大學（例如 National Taiwan University）：那一所會變成名冊上的這一所，
--      校名換成「國立臺灣大學」、英文名留著、舊的英文校名變成其他寫法，寫著英文名的人跟著換成中文校名。**不會變成兩所。**
--   3. 種類不對的整批不收（bad_school_list）。
-- 門沒有變（rc_can_manage），表、trigger、比對規則都沒有動。這一支本身不改任何人的資料，按了「從教育部名冊更新」才會。
--
-- 可以重跑。跑完看最後那張表，每一列都要是 PASS。
-- ⚠ 之後如果重跑 2027-01-29-schools.sql，要再跑一次這一支，不然 sc_import 會被換回只認高中的版本。
begin;

create or replace function public.sc_import(p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r jsonb; v public.sc_schools%rowtype; v_name text; v_code text; v_kind text; v_en text;
        v_added int := 0; v_updated int := 0; v_renamed int := 0; v_people int;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 or jsonb_array_length(p) > 3000 then raise exception 'bad_school_list' using errcode = 'P0001'; end if;
  for r in select * from jsonb_array_elements(p) loop
    v_name := trim(coalesce(r->>'name', '')); v_code := nullif(trim(coalesce(r->>'code', '')), '');
    v_kind := coalesce(nullif(r->>'kind', ''), 'high_school'); v_en := trim(coalesce(r->>'name_en', ''));
    if v_name = '' or v_code is null or length(v_name) > 120 or length(v_en) > 120 or v_kind not in ('high_school', 'university', 'other') then
      raise exception 'bad_school_list' using errcode = 'P0001';
    end if;
    select * into v from public.sc_schools where code = v_code;
    if not found then select * into v from public.sc_schools where norm = public.sc_norm(v_name) and code is null; end if;
    -- 之前用英文名自己加的那一所（沒有代碼）：就是它
    if not found and v_en <> '' then select * into v from public.sc_schools where norm = public.sc_norm(v_en) and code is null; end if;
    if not found then
      -- 另一所（別的代碼）已經叫這個名字：名冊自己不會這樣，跳過比整批失敗好
      continue when exists (select 1 from public.sc_schools where norm = public.sc_norm(v_name));
      insert into public.sc_schools (code, name, name_en, kind, city, country, is_public, address, phone, url)
      values (v_code, v_name, v_en, v_kind, trim(coalesce(r->>'county', '')), 'Taiwan', (r->>'pub')::boolean,
              trim(coalesce(r->>'address', '')), trim(coalesce(r->>'phone', '')), trim(coalesce(r->>'url', '')));
      delete from public.sc_names where norm = public.sc_norm(v_name);
      v_added := v_added + 1;
    else
      if public.sc_norm(v_name) <> v.norm then
        continue when exists (select 1 from public.sc_schools where norm = public.sc_norm(v_name) and id <> v.id);
        insert into public.sc_names (norm, name, school_id) values (v.norm, v.name, v.id)
        on conflict (norm) do update set school_id = excluded.school_id, name = excluded.name;
        delete from public.sc_names where norm = public.sc_norm(v_name);
        v_renamed := v_renamed + 1;
      end if;
      if v.code is distinct from v_code or v.name <> v_name or v.city <> trim(coalesce(r->>'county', '')) or v.is_public is distinct from (r->>'pub')::boolean
         or v.kind <> v_kind or v.country <> 'Taiwan' or (v.name_en = '' and v_en <> '')
         or (v.address = '' and coalesce(r->>'address', '') <> '') or (v.phone = '' and coalesce(r->>'phone', '') <> '') or (v.url = '' and coalesce(r->>'url', '') <> '') then
        update public.sc_schools set code = v_code, name = v_name, kind = v_kind, country = 'Taiwan',
               city = trim(coalesce(r->>'county', '')), is_public = (r->>'pub')::boolean,
               name_en = case when name_en = '' then v_en else name_en end,
               address = case when address = '' then trim(coalesce(r->>'address', '')) else address end,
               phone = case when phone = '' then trim(coalesce(r->>'phone', '')) else phone end,
               url = case when url = '' then trim(coalesce(r->>'url', '')) else url end,
               updated_at = now()
         where id = v.id;
        if v.name <> v_name then
          update public.rc_schools set school = v_name where school = v.name;
          update public.people set school = v_name where school = v.name;
        end if;
        v_updated := v_updated + 1;
      end if;
    end if;
  end loop;
  v_people := public.sc_apply_names();
  perform public.rc_log_it('sc_import', null, null, jsonb_build_object('rows', jsonb_array_length(p), 'added', v_added, 'updated', v_updated, 'renamed', v_renamed, 'people', v_people));
  return jsonb_build_object('added', v_added, 'updated', v_updated, 'renamed', v_renamed, 'people', v_people, 'total', (select count(*) from public.sc_schools));
end $$;

revoke all on function public.sc_import(jsonb) from public, anon, authenticated;
grant execute on function public.sc_import(jsonb) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace and proname = 'sc_import'),
  t as (
    select (select body like '%if not public.rc_can_manage() then raise exception%' from fn) as gate,
           (select body like '%v_kind not in (''high_school'', ''university'', ''other'')%' and body like '%name_en = case when name_en = '''' then v_en else name_en end%' from fn) as kind_en,
           (select body like '%where norm = public.sc_norm(v_en) and code is null%' from fn) as joins_english,
           (select not has_function_privilege('anon', oid, 'execute') from fn) as anon_out
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when gate and kind_en and joins_english and anon_out then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 送名冊要管得了紀錄（rc_can_manage），門沒變', 'true', gate::text, case when gate then 'PASS' else 'FAIL' end from t
  union all select 2, '每一列可以帶種類與英文名；英文名只補空的', 'true', kind_en::text, case when kind_en then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 之前用英文名加的那一所會被認成同一所，不會變兩所', 'true', joins_english::text, case when joins_english then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 沒登入的人叫不到', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 5, '現在有幾所有代碼的大學（按「從教育部名冊更新」之前是 0）', '', (select count(*)::text from public.sc_schools where kind = 'university' and code is not null), 'PASS'
) x order by ord;
