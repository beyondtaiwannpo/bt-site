-- 2027-02-03：「還沒對到的寫法」裡不是學校的那些字，可以標成「不是學校」收起來（Paul 2026-12-02）。
-- 要先跑過 2027-01-29-schools.sql。
--
-- Paul 的原話（貼著那一頁的截圖，上面是「無」「目前還沒有學校」「自學生」「在家自學」「國際部」「臺北市非學校型態實驗教育」）：
--   「also theres a lot of like 自學 目前還沒有學校」
--
-- 為什麼要：那一頁每一列只有三條路（就是這一所、加成新的學校、這是兩所學校），三條都是「它是一所學校」。
-- 「無」「gap year」「自學」不是任何一所，放著不管就永遠留在清單上，真的要整理的被它們蓋住。
--
-- 這一支做什麼：
--   1. 新的表 sc_skipped：被標成「不是學校」的寫法。norm 是 sc_norm(寫法)，跟其他寫法（sc_names）同一種比法，
--      所以「自學」標過一次，之後再有人寫「自學」也不會回到清單上。
--   2. sc_untidy() 多一個條件：標過的不列。其他照舊（回的形狀沒有變）。
--   3. 三支新的函式：sc_skip(寫法) 標起來、sc_unskip(norm) 放回去、sc_skipped_list() 列出標過的與各有幾個人寫。
--
-- **不改任何人的資料。** 寫著「自學」的人，他的頁面上照舊是「自學」，只是不再出現在要整理的清單上。
-- 門：標與放回去是 rc_can_manage（跟「就是這一所」同一道），看清單是 rc_can_view。表不開給前端，只走函式。
-- 可以重跑。跑完看最後那張表，每一列都要是 PASS。
-- ⚠ 之後如果重跑 2027-01-29-schools.sql，要再跑一次這一支，不然 sc_untidy 會被換回不看這張表的版本。
begin;

create table if not exists public.sc_skipped (
  norm       text primary key check (norm <> ''),
  name       text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.sc_skipped is '「還沒對到的寫法」裡被標成不是學校的字（2027-02-03）。norm 是 sc_norm(寫法)。標了只是不再列出來，不改任何人的資料。';
alter table public.sc_skipped enable row level security;
revoke all on public.sc_skipped from public, anon, authenticated;

-- 還沒對到的寫法：跟 2027-01-29 那版一樣，多一個「沒有被標成不是學校」。
create or replace function public.sc_untidy()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', t.raw, 'n', t.n) order by t.n desc, t.raw)
    from (select x.raw, count(distinct x.person_id) as n from (
            select id as person_id, school as raw from public.people where forgotten_at is null and nullif(trim(coalesce(school, '')), '') is not null
            union select h.person_id, h.school from public.rc_schools h join public.people pe on pe.id = h.person_id and pe.forgotten_at is null) x
           where not exists (select 1 from public.sc_schools s where s.name = x.raw)
           group by x.raw) t
   where public.sc_find(t.raw) is null
     and not exists (select 1 from public.sc_skipped k where k.norm = public.sc_norm(t.raw))), '[]'::jsonb);
end $$;

-- 標過的那些，各有幾個人這樣寫。
create or replace function public.sc_skipped_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('norm', k.norm, 'name', k.name, 'n', coalesce(c.n, 0)) order by k.name)
    from public.sc_skipped k
    left join (select public.sc_norm(x.raw) as norm, count(distinct x.person_id) as n from (
                 select id as person_id, school as raw from public.people where forgotten_at is null and nullif(trim(coalesce(school, '')), '') is not null
                 union select h.person_id, h.school from public.rc_schools h join public.people pe on pe.id = h.person_id and pe.forgotten_at is null) x
               group by 1) c on c.norm = k.norm), '[]'::jsonb);
end $$;

-- 標成「不是學校」。這個字本身對得到一所學校（校名或其他寫法）就不收：那是學校。
create or replace function public.sc_skip(p_raw text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare n text := public.sc_norm(p_raw);
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if n = '' then raise exception 'need_school_name' using errcode = 'P0001'; end if;
  if length(p_raw) > 200 then raise exception 'too_long' using errcode = 'P0001'; end if;
  if public.sc_find(p_raw) is not null then raise exception 'name_is_school' using errcode = 'P0001'; end if;
  insert into public.sc_skipped (norm, name, created_by) values (n, trim(p_raw), auth.uid()) on conflict (norm) do nothing;
  perform public.rc_log_it('sc_skip', null, null, jsonb_build_object('name', trim(p_raw)));
  return true;
end $$;

-- 放回要整理的清單。
create or replace function public.sc_unskip(p_norm text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v jsonb;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  select to_jsonb(k) into v from public.sc_skipped k where norm = p_norm;
  if v is null then return false; end if;
  delete from public.sc_skipped where norm = p_norm;
  perform public.rc_log_it('sc_unskip', null, v, null);
  return true;
end $$;

revoke all on function public.sc_untidy(), public.sc_skipped_list(), public.sc_skip(text), public.sc_unskip(text) from public, anon, authenticated;
grant execute on function public.sc_untidy(), public.sc_skipped_list(), public.sc_skip(text), public.sc_unskip(text) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  t as (
    select (select count(*) = 2 and bool_and(body like '%if not public.rc_can_manage() then raise exception%') from fn where proname in ('sc_skip', 'sc_unskip')) as write_gates,
           (select count(*) = 2 and bool_and(body like '%if not public.rc_can_view() then raise exception%') from fn where proname in ('sc_untidy', 'sc_skipped_list')) as read_gates,
           (select count(*) = 4 and bool_and(not has_function_privilege('anon', oid, 'execute')) from fn where proname in ('sc_untidy', 'sc_skipped_list', 'sc_skip', 'sc_unskip')) as anon_out,
           (select body like '%not exists (select 1 from public.sc_skipped k where k.norm = public.sc_norm(t.raw))%' and body like '%public.sc_find(t.raw) is null%' from fn where proname = 'sc_untidy') as untidy_ok,
           (select body like '%if public.sc_find(p_raw) is not null then raise exception ''name_is_school''%'
               and body not like '%update public.people%' and body not like '%public.rc_schools%' from fn where proname = 'sc_skip') as skip_ok,
           (select relrowsecurity from pg_class where oid = 'public.sc_skipped'::regclass)
             and not has_table_privilege('authenticated', 'public.sc_skipped', 'select') and not has_table_privilege('anon', 'public.sc_skipped', 'select') as table_closed
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when write_gates and read_gates and anon_out and untidy_ok and skip_ok and table_closed then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 標與放回去要管得了紀錄（rc_can_manage）', 'true', write_gates::text, case when write_gates then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 兩張清單要讀得到紀錄（rc_can_view）', 'true', read_gates::text, case when read_gates then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 沒登入的人四支都叫不到', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 4, '還沒對到的寫法不列標過的，其他條件照舊', 'true', untidy_ok::text, case when untidy_ok then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 標成不是學校不改任何人的資料；本身是學校的字不收', 'true', skip_ok::text, case when skip_ok then 'PASS' else 'FAIL' end from t
  union all select 6, '★ 新的表不開給前端', 'true', table_closed::text, case when table_closed then 'PASS' else 'FAIL' end from t
) x order by ord;
