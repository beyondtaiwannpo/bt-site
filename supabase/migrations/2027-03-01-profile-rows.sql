-- 個人連結上「念過的學校」「工作經歷」兩題：他加一筆，名單上就多一列（2026-12-11）。
--
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 要先跑過 2027-02-12-profile-for-members.sql（rc_needs_adult 是那一支的）。2027-02-28-person-page.sql 有沒有先跑都可以，
-- 這一支自己會把那兩個欄位（rc_outcomes.year_to、rc_schools.level）補上。
--
-- Paul 2026-12-11：「whenever they add a school, there's gonna be one row in their people databases just up there automatically…
-- I went to Hojia Middle School… HCAS for high school… Vanderbilt for university. The same applies for work. I went to Google,
-- I went to Microsoft. I can add as many as I want, and then it just automatically goes into our databases as different rows」。
-- 表單編輯器那一半在 shared/forms.js（ROW_LINKS、ROW_PRESETS），個人連結那一頁在 profile/src/。
--
-- 這一支做什麼：
--   1. rc_schools 的 source 多一種 self（他自己在個人連結填的）。
--   2. 年份的下限從 2000 放寬到 1950：rc_schools 的 year_from、year_to，rc_outcomes 的 year、year_to。
--      講者、教授、mentor 很多是 2000 年以前念書、工作的；原本個人連結收得了 1950 之後的年份，可是表上的限制是 2000，
--      填 1998 會被資料庫擋下來。people.grad_year 沒有動（那一格是給現在的學員用的）。
--   3. rc_public_profile_rows(連結)：拿連結的人讀自己的學校與工作，一筆一列。學校是三個地方併起來的：
--      BT 記的（rc_schools）、去向裡念過的（就讀、轉學、畢業）、他以前在個人連結填的國中與高中（rc_profiles.more）。
--      **不回備註**（BT 寫的備註是內部的），private 的去向不回。
--   4. rc_public_profile_rows_save(連結, 內容)：他送回來的那一串就是他要的樣子。
--      - 學校：同名的那一列改年份與種類，沒有的加一列（source = self）。他拿掉的：自己填的那幾列刪掉
--        （rc_schools 的 self、去向裡 source = self 的就讀與畢業、more 裡的國中高中）；**BT 記的列不刪**。
--        BT 記的那幾列他補得了年份與種類，清不掉已經有的年份。
--      - 工作：公司與職稱都一樣的那一筆改年份，沒有的加一筆（kind = working、source = self、visibility = internal）。
--        他拿掉的：自己填的刪掉，BT 記的不刪。
--      - 名單上那一格學校（people.school）是空的才填（最後念的那一所）；畢業年是空的、而且他有一所高中寫了結束年，才填。已經有值的不動。
--      - 只送 schools 就只動學校，只送 work 就只動工作；沒送的那一半一列都不碰。
--
-- 誰叫得動：跟個人連結原本那兩支（rc_public_profile、rc_public_profile_save）一樣，拿著有效連結的人。連結不對、過期、被收回、
-- 這個人被移除了，讀的那一支回 null、存的那一支丟 bad_link。學員照舊要勾「我已滿 18 歲」才存得了。
-- 一條連結一小時存太多次照舊會被擋（跟原本那一支共用同一個計數，這一支自己不加計數，因為它一定跟在那一支後面）。
--
-- 沒有動的：
--   - rc_public_profile、rc_public_profile_save 一個字都沒有改。還沒換版的舊畫面照舊能用。
--   - 兩張表照舊開著 RLS、不發任何權限，只能透過函式讀寫。
--   - 既有的每一列都沒有動。

-- ---------- 1. 欄位與限制 ----------
alter table public.rc_outcomes add column if not exists year_to smallint;
alter table public.rc_schools add column if not exists level text;
alter table public.rc_schools drop constraint if exists rc_schools_level_check;
alter table public.rc_schools add constraint rc_schools_level_check check (level is null or level in ('middle', 'high', 'university', 'other'));

alter table public.rc_schools drop constraint if exists rc_schools_source_check;
alter table public.rc_schools add constraint rc_schools_source_check check (source in ('admin', 'merge', 'backfill', 'auto', 'import', 'outcome', 'self'));

-- 年份的舊限制（2000 到 2100）不管叫什麼名字都先拿掉，再用固定的名字加回 1950 到 2100。
do $$
declare r record;
begin
  for r in select c.conrelid::regclass as tbl, c.conname from pg_constraint c
            where c.contype = 'c' and c.conrelid in ('public.rc_schools'::regclass, 'public.rc_outcomes'::regclass)
              and pg_get_constraintdef(c.oid) ~ '\myear(_from|_to)?\M' and pg_get_constraintdef(c.oid) ~ '\m2000\M' loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;
alter table public.rc_schools drop constraint if exists rc_schools_year_from_check;
alter table public.rc_schools add constraint rc_schools_year_from_check check (year_from is null or year_from between 1950 and 2100);
alter table public.rc_schools drop constraint if exists rc_schools_year_to_check;
alter table public.rc_schools add constraint rc_schools_year_to_check check (year_to is null or year_to between 1950 and 2100);
alter table public.rc_outcomes drop constraint if exists rc_outcomes_year_check;
alter table public.rc_outcomes add constraint rc_outcomes_year_check check (year is null or year between 1950 and 2100);
alter table public.rc_outcomes drop constraint if exists rc_outcomes_year_to_check;
alter table public.rc_outcomes add constraint rc_outcomes_year_to_check check (year_to is null or year_to between 1950 and 2100);

-- ---------- 2. 一格年份：空的回 null，四位數而且在範圍裡回數字，其他丟 bad_year ----------
create or replace function public.rc_row_year(p text)
returns int language plpgsql immutable
set search_path = public, pg_temp
as $$
begin
  if btrim(coalesce(p, '')) = '' then return null; end if;
  if btrim(p) !~ '^\d{4}$' or btrim(p)::int not between 1950 and 2100 then raise exception 'bad_year' using errcode = 'P0001'; end if;
  return btrim(p)::int;
end $$;
revoke all on function public.rc_row_year(text) from public, anon, authenticated;

-- ---------- 3. 讀：他的學校與工作，一筆一列 ----------
create or replace function public.rc_public_profile_rows(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare v_person uuid := public.rc_link_person(p_token); v_more jsonb; v_s jsonb; v_w jsonb;
begin
  if v_person is null then return null; end if;
  select coalesce(more, '{}'::jsonb) into v_more from public.rc_profiles where person_id = v_person;
  v_more := coalesce(v_more, '{}'::jsonb);
  with ml as (
    -- 他以前在個人連結填的國中與高中（同一所只留一筆）
    select distinct on (lower(btrim(e.v->>'name'))) btrim(e.v->>'name') as name, e.lv as level,
           case when coalesce(e.v->>'year', '') ~ '^\d{4}$' and (e.v->>'year')::int between 1950 and 2100 then (e.v->>'year')::int end as y2
      from (select x as v, 'middle'::text as lv from jsonb_array_elements(case when jsonb_typeof(v_more->'middle') = 'array' then v_more->'middle' else '[]'::jsonb end) x
            union all
            select x, 'high' from jsonb_array_elements(case when jsonb_typeof(v_more->'high') = 'array' then v_more->'high' else '[]'::jsonb end) x) e
     where jsonb_typeof(e.v) = 'object' and btrim(coalesce(e.v->>'name', '')) <> ''
     order by lower(btrim(e.v->>'name'))
  ), bt as (
    -- 名單上的學校。沒有人選過種類的：他以前把這一所填在國中或高中底下就照那個；從去向帶進來的那幾列當大學；其他留空讓他自己選。
    select btrim(s.school) as name,
           coalesce(s.level, (select ml.level from ml where lower(ml.name) = lower(btrim(s.school))), case when s.source = 'outcome' then 'university' else '' end) as level,
           s.year_from::int as y1, coalesce(s.year_to::int, (select ml.y2 from ml where lower(ml.name) = lower(btrim(s.school)))) as y2
      from public.rc_schools s where s.person_id = v_person
  ), oc as (
    -- 去向裡念過的（同一所只列一次，名字跟上面重複的不列）
    select distinct on (lower(btrim(o.institution))) btrim(o.institution) as name, 'university'::text as level,
           case when o.kind <> 'graduated' then o.year::int end as y1, case when o.kind = 'graduated' then o.year::int end as y2
      from public.rc_outcomes o
     where o.person_id = v_person and o.kind in ('enrolled', 'transferred', 'graduated') and o.visibility <> 'private' and btrim(coalesce(o.institution, '')) <> ''
       and not exists (select 1 from bt where lower(bt.name) = lower(btrim(o.institution)))
     order by lower(btrim(o.institution)), o.year desc nulls last
  ), mo as (
    -- 以前填的國中與高中裡，名單與去向都沒有的那幾所
    select ml.name, ml.level, null::int as y1, ml.y2 from ml
     where not exists (select 1 from bt where lower(bt.name) = lower(ml.name))
       and not exists (select 1 from oc where lower(oc.name) = lower(ml.name))
  ), u as (select * from bt union all select * from oc union all select * from mo)
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'level', level, 'from', y1, 'to', y2)
           order by array_position(array['middle', 'high', 'university', 'other', ''], level), coalesce(y2, y1, 9999), name), '[]'::jsonb)
    into v_s from u;
  select coalesce(jsonb_agg(jsonb_build_object('org', btrim(coalesce(o.institution, '')), 'title', btrim(coalesce(o.title, '')), 'from', o.year, 'to', o.year_to)
           order by coalesce(o.year, o.year_to, 9999), o.recorded_at, o.id), '[]'::jsonb)
    into v_w
    from public.rc_outcomes o
   where o.person_id = v_person and o.kind = 'working' and o.visibility <> 'private'
     and (btrim(coalesce(o.institution, '')) <> '' or btrim(coalesce(o.title, '')) <> '');
  return jsonb_build_object('v', 1, 'schools', v_s, 'work', v_w);
end $$;

-- ---------- 4. 存 ----------
create or replace function public.rc_public_profile_rows_save(p_token text, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_person uuid := public.rc_link_person(p_token); lk public.rc_profile_links%rowtype; it jsonb;
  v_name text; v_title text; v_level text; v_from int; v_to int; v_id uuid; v_src text;
  v_keep uuid[] := '{}'; v_wkeep uuid[] := '{}'; v_names text[] := '{}'; v_last text; v_hs_to int;
begin
  if v_person is null then raise exception 'bad_link' using errcode = 'P0001'; end if;
  select * into lk from public.rc_profile_links where token = p_token for update;
  -- 這一支跟在 rc_public_profile_save 後面叫，計數是那一支加的；超過了就一起擋。
  if lk.saves_from is not null and lk.saves_from >= now() - interval '1 hour' and lk.saves > 40 then raise exception 'too_many' using errcode = 'P0001'; end if;
  if public.rc_needs_adult(v_person) and not coalesce((p->>'adult')::boolean, false) then raise exception 'adult_only' using errcode = 'P0001'; end if;
  if (p ? 'schools' and jsonb_typeof(p->'schools') <> 'array') or (p ? 'work' and jsonb_typeof(p->'work') <> 'array') then raise exception 'bad_list' using errcode = 'P0001'; end if;
  if jsonb_array_length(coalesce(p->'schools', '[]'::jsonb)) > 12 or jsonb_array_length(coalesce(p->'work', '[]'::jsonb)) > 12 then raise exception 'too_many_rows' using errcode = 'P0001'; end if;

  if p ? 'schools' then
    for it in select * from jsonb_array_elements(p->'schools') loop
      v_name := btrim(coalesce(it->>'name', ''));
      continue when v_name = '' or lower(v_name) = any (v_names);
      if char_length(v_name) > 160 then raise exception 'too_long:row' using errcode = 'P0001'; end if;
      v_level := case when it->>'level' in ('middle', 'high', 'university', 'other') then it->>'level' end;
      v_from := public.rc_row_year(it->>'from'); v_to := public.rc_row_year(it->>'to');
      if v_from is not null and v_to is not null and v_from > v_to then raise exception 'years_backwards' using errcode = 'P0001'; end if;
      v_id := null;
      select id, source into v_id, v_src from public.rc_schools where person_id = v_person and lower(btrim(school)) = lower(v_name) order by recorded_at limit 1;
      if v_id is null then
        insert into public.rc_schools (person_id, school, level, year_from, year_to, source)
        values (v_person, v_name, v_level, v_from, v_to, 'self') returning id into v_id;
      elsif v_src = 'self' then
        update public.rc_schools set level = v_level, year_from = v_from, year_to = v_to where id = v_id;
      else
        -- BT 記的那一列：他補得了，清不掉
        update public.rc_schools set level = coalesce(v_level, level), year_from = coalesce(v_from, year_from), year_to = coalesce(v_to, year_to) where id = v_id;
      end if;
      v_keep := array_append(v_keep, v_id); v_names := array_append(v_names, lower(v_name));
    end loop;
    -- 他拿掉的：自己填的才刪。
    delete from public.rc_schools where person_id = v_person and source = 'self' and not (id = any (v_keep));
    delete from public.rc_outcomes where person_id = v_person and source = 'self' and kind in ('enrolled', 'graduated') and visibility <> 'private'
       and not (lower(btrim(institution)) = any (v_names));
    -- 從去向帶進來的那幾列：對應的去向都沒有了、他也沒有留著，就跟著拿掉（不然下次打開又出現）
    delete from public.rc_schools s where s.person_id = v_person and s.source = 'outcome' and not (s.id = any (v_keep))
       and not exists (select 1 from public.rc_outcomes o where o.person_id = v_person and lower(btrim(o.institution)) = lower(btrim(s.school)));
    update public.rc_profiles set more = more
        || case when jsonb_typeof(more->'middle') = 'array' then jsonb_build_object('middle', coalesce(
             (select jsonb_agg(x) from jsonb_array_elements(more->'middle') x where lower(btrim(coalesce(x->>'name', ''))) = any (v_names)), '[]'::jsonb)) else '{}'::jsonb end
        || case when jsonb_typeof(more->'high') = 'array' then jsonb_build_object('high', coalesce(
             (select jsonb_agg(x) from jsonb_array_elements(more->'high') x where lower(btrim(coalesce(x->>'name', ''))) = any (v_names)), '[]'::jsonb)) else '{}'::jsonb end
     where person_id = v_person and (jsonb_typeof(more->'middle') = 'array' or jsonb_typeof(more->'high') = 'array');
    -- 名單上那一格學校、畢業年：空的才填
    select school into v_last from public.rc_schools where id = any (v_keep)
     order by coalesce(year_to, year_from) desc nulls last, array_position(array['university', 'high', 'middle', 'other'], coalesce(level, 'other')) limit 1;
    select max(year_to) into v_hs_to from public.rc_schools where id = any (v_keep) and level = 'high' and year_to between 2000 and 2100;
    update public.people set school = case when nullif(btrim(coalesce(school, '')), '') is null then coalesce(v_last, school) else school end,
                             grad_year = case when grad_year is null then coalesce(v_hs_to::smallint, grad_year) else grad_year end
     where id = v_person and ((nullif(btrim(coalesce(school, '')), '') is null and v_last is not null) or (grad_year is null and v_hs_to is not null));
  end if;

  if p ? 'work' then
    for it in select * from jsonb_array_elements(p->'work') loop
      v_name := btrim(coalesce(it->>'org', '')); v_title := btrim(coalesce(it->>'title', ''));
      continue when v_name = '' and v_title = '';
      if char_length(v_name) > 160 or char_length(v_title) > 120 then raise exception 'too_long:row' using errcode = 'P0001'; end if;
      v_from := public.rc_row_year(it->>'from'); v_to := public.rc_row_year(it->>'to');
      if v_from is not null and v_to is not null and v_from > v_to then raise exception 'years_backwards' using errcode = 'P0001'; end if;
      v_id := null;
      select id, source into v_id, v_src from public.rc_outcomes
       where person_id = v_person and kind = 'working' and visibility <> 'private' and not (id = any (v_wkeep))
         and lower(btrim(coalesce(institution, ''))) = lower(v_name) and lower(btrim(coalesce(title, ''))) = lower(v_title)
       order by (source = 'self') desc, recorded_at limit 1;
      if v_id is null then
        insert into public.rc_outcomes (person_id, kind, institution, title, year, year_to, source, visibility)
        values (v_person, 'working', v_name, v_title, v_from, v_to, 'self', 'internal') returning id into v_id;
      elsif v_src = 'self' then
        update public.rc_outcomes set year = v_from, year_to = v_to where id = v_id;
      else
        update public.rc_outcomes set year = coalesce(v_from, year), year_to = coalesce(v_to, year_to) where id = v_id;
      end if;
      v_wkeep := array_append(v_wkeep, v_id);
    end loop;
    delete from public.rc_outcomes where person_id = v_person and kind = 'working' and source = 'self' and visibility <> 'private' and not (id = any (v_wkeep));
  end if;

  perform public.rc_log_it('profile_self_rows', v_person, null,
    jsonb_build_object('schools', case when p ? 'schools' then cardinality(v_keep) end, 'work', case when p ? 'work' then cardinality(v_wkeep) end));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.rc_public_profile_rows(text), public.rc_public_profile_rows_save(text, jsonb) from public;
grant execute on function public.rc_public_profile_rows(text), public.rc_public_profile_rows_save(text, jsonb) to anon, authenticated;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name = 'rc_outcomes' and column_name = 'year_to') or (table_name = 'rc_schools' and column_name = 'level'))) as cols,
      (select pg_get_constraintdef(oid) like '%self%' from pg_constraint where conrelid = 'public.rc_schools'::regclass and conname = 'rc_schools_source_check') as src_self,
      (select count(*) from pg_constraint c where c.contype = 'c' and c.conrelid in ('public.rc_schools'::regclass, 'public.rc_outcomes'::regclass)
          and c.conname in ('rc_schools_year_from_check', 'rc_schools_year_to_check', 'rc_outcomes_year_check', 'rc_outcomes_year_to_check') and pg_get_constraintdef(c.oid) ~ '\m1950\M') as y1950,
      (select count(*) from pg_constraint c where c.contype = 'c' and c.conrelid in ('public.rc_schools'::regclass, 'public.rc_outcomes'::regclass)
          and pg_get_constraintdef(c.oid) ~ '\myear(_from|_to)?\M' and pg_get_constraintdef(c.oid) ~ '\m2000\M') as y2000,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_public_profile_rows', 'rc_public_profile_rows_save')) as fns,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_public_profile_rows', 'rc_public_profile_rows_save')
          and has_function_privilege('anon', p.oid, 'execute')) as anon_x,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_public_profile_rows', 'rc_public_profile_rows_save')
          and p.prosrc like '%rc_link_person(p_token)%') as by_link,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_row_year'
          and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) as helper_open,
      coalesce((select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_public_profile_rows'), '') as src_r,
      coalesce((select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_public_profile_rows_save'), '') as src_s,
      coalesce((select relrowsecurity from pg_class where oid = 'public.rc_outcomes'::regclass), false) and coalesce((select relrowsecurity from pg_class where oid = 'public.rc_schools'::regclass), false) as rls_on,
      (has_table_privilege('anon', 'public.rc_outcomes', 'select') or has_table_privilege('authenticated', 'public.rc_outcomes', 'select')
        or has_table_privilege('anon', 'public.rc_schools', 'select') or has_table_privilege('authenticated', 'public.rc_schools', 'select')
        or has_table_privilege('anon', 'public.rc_outcomes', 'insert') or has_table_privilege('anon', 'public.rc_schools', 'insert')) as table_open
  ), c as (
    select *, (src_r not like '%note%' and src_r like '%visibility <> ''private''%') as read_safe,
              (src_s like '%adult_only%' and src_s like '%source = ''self'' and not (id = any (v_keep))%') as save_safe from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when cols = 2 and src_self and y1950 = 4 and y2000 = 0 and fns = 2 and anon_x = 2 and by_link = 2 and helper_open = 0 and read_safe and save_safe and rls_on and not table_open
         then 'PASS' else 'FAIL' end as 結果 from c
  union all select 1, '去向有結束年 year_to，學校有種類 level', '2', cols::text, case when cols = 2 then 'PASS' else 'FAIL' end from c
  union all select 2, '學校的來源多一種 self（他自己填的）', 'true', coalesce(src_self, false)::text, case when src_self then 'PASS' else 'FAIL' end from c
  union all select 3, '四個年份的下限都是 1950，沒有剩下 2000 的舊限制', '4|0', y1950::text || '|' || y2000::text, case when y1950 = 4 and y2000 = 0 then 'PASS' else 'FAIL' end from c
  union all select 4, '讀與存兩支函式都在，拿連結的人（不登入）叫得到', '2|2', fns::text || '|' || anon_x::text, case when fns = 2 and anon_x = 2 then 'PASS' else 'FAIL' end from c
  union all select 5, '★ 兩支都先用連結認人（rc_link_person）', '2', by_link::text, case when by_link = 2 then 'PASS' else 'FAIL' end from c
  union all select 6, '★ 讀的那一支不回備註、不回 private 的去向', 'true', read_safe::text, case when read_safe then 'PASS' else 'FAIL' end from c
  union all select 7, '★ 存的那一支：學員要勾滿 18 歲；刪只刪他自己填的', 'true', save_safe::text, case when save_safe then 'PASS' else 'FAIL' end from c
  union all select 8, '算年份的小函式前端叫不到', '0', helper_open::text, case when helper_open = 0 then 'PASS' else 'FAIL' end from c
  union all select 9, '★ 兩張表照舊開著 RLS、沒有發任何讀寫權限', 'true|false', rls_on::text || '|' || table_open::text, case when rls_on and not table_open then 'PASS' else 'FAIL' end from c
) x order by ord;
