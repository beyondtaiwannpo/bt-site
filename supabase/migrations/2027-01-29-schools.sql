-- 2027-01-29：紀錄裡的「學校」（Paul 2026-11-30）。
--
-- Paul 的原話：
--   「for records, can you also do a schools? … when we're having events, we are sending out to like different schools, [departments]…
--     if Taipei First School is our target, they have different [departments], and then they have different emails and contact as well.」
--   「right now when I click into people, there's 100 different way to say Taipei First Girl High School, which is 北一女中.」
--   「build a school records that we can add different [departments] onto it. It keeps tracks of their contacts.
--     Second of all, find a way to make sure schools are the same to solve the problem with different names.」
--
-- 這一支做什麼：
--   1. sc_schools：一所學校一列（校名、英文名、種類、縣市、國家、公私立、地址、電話、網址、備註）。
--      教育部名冊上的學校帶著教育部的學校代碼（code）；自己加的（大學、海外的學校、名冊外的）沒有代碼。
--   2. sc_departments：一所學校底下的處室（輔導室、教務處、圖書館…），處室自己可以有 email 與電話。
--      sc_contacts：聯絡人（名字、職稱、email、電話、備註），可以掛在某個處室底下，也可以直接掛在學校底下。
--   3. sc_names：一所學校的「其他寫法」（北一女、北一女中、Taipei First Girls、TFG…）。一種寫法只能指到一所學校。
--   4. 一個人的學校照舊是一格字（people.school 與讀過的學校 rc_schools.school），**沒有改成外鍵**：名冊外的學校一定會出現，
--      擋掉它們等於擋掉那些人。改的是：那一格字只要認得出是哪一所（校名、英文名、其他寫法，或去掉「市立、國立、高級中學」之後只對得到一所），
--      存進去的時候就換成那一所的校名。兩個 trigger 做這件事，所以不管哪一條路寫進來（後台改、合併、學生自己填、匯入）都一樣。
--      認不出來的字原樣留著，排在「還沒對到學校的寫法」那張清單上（sc_untidy），等管紀錄的人點一次。
--   5. sc_import()：把教育部名冊（admin/records/schools-directory.json，scripts/schools/build.mjs 產生）送進來。
--      沒有的加進去；有的用代碼認，校名改了就跟著改、舊校名變成其他寫法；地址、電話、網址只補空著的，人手改過的不蓋。
--
-- 誰看得到、誰改得動（Paul 2026-11-30 照提案拍板：「Same people who can open Records today」）：
--   看：rc_can_view()（管紀錄的人與 Senior Adviser），跟名錄同一道門。
--   改：rc_can_manage()（Co-President 與紀錄工作區的人），跟改一個人同一道門。
--   四張表都不開給前端，一律走下面的函式；沒登入的人一支都叫不到。聯絡人是學校的老師與職員，不會出現在任何對外頁面。
--
-- 沒有動的：
--   - rc_can_view、rc_can_manage 與任何既有的 RLS、角色、函式都沒有改。只多兩個 trigger（people、rc_schools 的 school 那一格）。
--   - profiles.school（學生自己在帳號裡填的那一格）不動：那是他自己打的字，他在自己的頁面上看到的還是他打的。
--   - 這一支本身不改任何一個人的學校：sc_schools 是空的時候什麼都對不到。要到有人按了「從教育部名冊更新」（sc_import）才會開始對，
--     那時候改了幾個人會回給畫面、也寫進變動紀錄（rc_log）。
--
-- 可以重跑。跑完看最後那張表，每一列都要是 PASS。
begin;

-- ---------- 1. 比對用的兩把鑰匙 ----------
-- sc_norm：全形半形、大小寫、台與臺、空白與標點都不算。「台北市立 第一女子高級中學」與「臺北市立第一女子高級中學」是同一把。
create or replace function public.sc_norm(p text)
returns text language sql immutable
as $f$
  select regexp_replace(translate(lower(normalize(coalesce(p, ''), NFKC)), '台', '臺'), '[\s.,''’"()\[\]\-_/・·、，。:;]+', '', 'g')
$f$;

-- sc_loose：再去掉開頭的縣市與「國立、市立、縣立、私立、財團法人、天主教」，結尾的「高級中等學校、高級中學、高中、中學」當成同一個。
-- 「臺北市立建國高級中學」「建國中學」「建國高中」都是「建國高中」。**只在全部學校裡剛好對到一所的時候才算數**（sc_find），
-- 所以「復興高中」這種公私立各有一所的不會被自動對走。結尾的縣市也去掉：名冊上同名的學校寫成「市立中山高中（高雄市）」
-- 「市立中山高中（基隆市）」，兩所都是「中山高中」，有人只寫「中山高中」的時候對到兩所，就不猜。
create or replace function public.sc_loose(p text)
returns text language sql immutable
as $f$
  select coalesce(nullif(regexp_replace(regexp_replace(regexp_replace(public.sc_norm(p),
    '^((臺北|新北|桃園|臺中|臺南|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|臺東|澎湖|金門|連江)[市縣]立?)?(國立|市立|縣立|私立|財團法人|天主教)*', ''),
    '(臺北|新北|桃園|臺中|臺南|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|臺東|澎湖|金門|連江)[市縣]$', ''),
    '(高級中等學校|高級中學|高中|中學)$', '高中'), ''), public.sc_norm(p))
$f$;

-- ---------- 2. 四張表 ----------
create table if not exists public.sc_schools (
  id         uuid primary key default gen_random_uuid(),
  code       text,
  name       text not null check (trim(name) <> ''),
  name_en    text not null default '',
  kind       text not null default 'high_school' check (kind in ('high_school', 'university', 'other')),
  city       text not null default '',
  country    text not null default 'Taiwan',
  is_public  boolean,
  address    text not null default '',
  phone      text not null default '',
  url        text not null default '',
  notes      text not null default '',
  norm       text not null default '',
  norm_en    text not null default '',
  loose      text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists sc_schools_code on public.sc_schools (code) where code is not null;
create unique index if not exists sc_schools_norm on public.sc_schools (norm);
create index if not exists sc_schools_loose on public.sc_schools (loose);
create index if not exists sc_schools_name on public.sc_schools (name);
comment on table public.sc_schools is '學校（2027-01-29）。看：rc_can_view；改：rc_can_manage。前端只走 sc_* 函式。norm、norm_en、loose 是比對用的，trigger 自己算。';

-- 三把鑰匙跟著校名走
create or replace function public.sc_schools_keys_trg()
returns trigger language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.name := trim(new.name);
  new.name_en := trim(coalesce(new.name_en, ''));
  new.norm := public.sc_norm(new.name);
  new.norm_en := public.sc_norm(new.name_en);
  new.loose := public.sc_loose(new.name);
  return new;
end $$;
drop trigger if exists sc_schools_keys on public.sc_schools;
create trigger sc_schools_keys before insert or update of name, name_en on public.sc_schools
  for each row execute function public.sc_schools_keys_trg();
-- 重跑這一支的時候（比對規則改過），現有的每一所重算一次鑰匙。第一次跑表是空的，這一句不做事。
update public.sc_schools set name = name;

create table if not exists public.sc_names (
  norm       text primary key check (norm <> ''),
  name       text not null,
  school_id  uuid not null references public.sc_schools(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists sc_names_school on public.sc_names (school_id);
comment on table public.sc_names is '一所學校的其他寫法（2027-01-29）。norm 是 sc_norm(寫法)，一種寫法只指到一所學校。';

create table if not exists public.sc_departments (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references public.sc_schools(id) on delete cascade,
  name       text not null check (trim(name) <> ''),
  email      text not null default '',
  phone      text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists sc_departments_one on public.sc_departments (school_id, lower(trim(name)));

create table if not exists public.sc_contacts (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references public.sc_schools(id) on delete cascade,
  department_id uuid references public.sc_departments(id) on delete set null,
  name          text not null default '',
  role          text not null default '',
  email         text not null default '',
  phone         text not null default '',
  note          text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (trim(name) <> '' or trim(email) <> '' or trim(phone) <> '')
);
create index if not exists sc_contacts_school on public.sc_contacts (school_id);

alter table public.sc_schools enable row level security;
alter table public.sc_names enable row level security;
alter table public.sc_departments enable row level security;
alter table public.sc_contacts enable row level security;
revoke all on public.sc_schools, public.sc_names, public.sc_departments, public.sc_contacts from public, anon, authenticated;

-- ---------- 3. 一格字是哪一所學校 ----------
-- 順序：校名一樣 → 是某一所的其他寫法 → 英文名一樣 → 去掉市立、高級中學之後只對到一所。都不是就回 null。
create or replace function public.sc_find(p text)
returns uuid language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare n text := public.sc_norm(p); k text; v uuid; c int;
begin
  if n = '' then return null; end if;
  select id into v from public.sc_schools where norm = n;
  if v is not null then return v; end if;
  select school_id into v from public.sc_names where norm = n;
  if v is not null then return v; end if;
  select id into v from public.sc_schools where norm_en = n limit 1;
  if v is not null then return v; end if;
  k := public.sc_loose(p);
  select count(*), min(id::text)::uuid into c, v from public.sc_schools where loose = k;
  if c = 1 then return v; end if;
  return null;
end $$;

-- 認得出來就回那一所的校名，認不出來原樣回去。
create or replace function public.sc_canon(p text)
returns text language sql stable security definer
set search_path = public, pg_temp
as $$ select coalesce((select s.name from public.sc_schools s where s.id = public.sc_find(p)), p) $$;

-- people.school 寫進來的那一刻換成校名
create or replace function public.sc_people_school_trg()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if nullif(trim(coalesce(new.school, '')), '') is not null then new.school := public.sc_canon(new.school); end if;
  return new;
end $$;
drop trigger if exists sc_people_school on public.people;
create trigger sc_people_school before insert or update of school on public.people
  for each row execute function public.sc_people_school_trg();

-- 讀過的學校也一樣。那個人已經有同一所學校的另一列就不換（一個人同一所只記一列的規矩在 rc_school_add 與 rc_save_school，
-- 它們比的是寫進來的字；這裡換了字會讓同一所出現兩列）。
create or replace function public.sc_history_school_trg()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v text := public.sc_canon(new.school);
begin
  if v is distinct from new.school and not exists (select 1 from public.rc_schools s where s.person_id = new.person_id and s.id <> new.id and lower(trim(s.school)) = lower(trim(v))) then
    new.school := v;
  end if;
  return new;
end $$;
drop trigger if exists sc_history_school on public.rc_schools;
create trigger sc_history_school before insert or update of school on public.rc_schools
  for each row execute function public.sc_history_school_trg();

-- 把現有的每一格字再對一次（新加了學校、新加了其他寫法、名冊更新之後叫）。回改了幾個人。
-- 先改讀過的學校、再改現在的學校：後者會觸發「現在的學校進紀錄」（rc_people_school），那時候紀錄裡已經是校名，不會多一列。
create or replace function public.sc_apply_names()
returns int language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r record; v_people uuid[] := '{}'; v_ids uuid[];
begin
  for r in
    select t.raw, public.sc_canon(t.raw) as canon from (
      select school as raw from public.people where forgotten_at is null and nullif(trim(coalesce(school, '')), '') is not null
      union
      select school from public.rc_schools
    ) t where not exists (select 1 from public.sc_schools s where s.name = t.raw)
  loop
    continue when r.canon is not distinct from r.raw;
    -- 同一個人已經有這一所：年份併過去，這一列刪掉
    update public.rc_schools k set year_from = coalesce(k.year_from, d.year_from), year_to = coalesce(k.year_to, d.year_to),
           note = case when k.note = '' then d.note else k.note end
      from public.rc_schools d
     where d.school = r.raw and d.person_id = k.person_id and d.id <> k.id and lower(trim(k.school)) = lower(trim(r.canon));
    with gone as (
      delete from public.rc_schools d where d.school = r.raw
         and exists (select 1 from public.rc_schools k where k.person_id = d.person_id and k.id <> d.id and lower(trim(k.school)) = lower(trim(r.canon)))
      returning d.person_id)
    select coalesce(array_agg(person_id), '{}') into v_ids from gone;
    v_people := v_people || v_ids;
    -- 一個人有兩種寫法、都指到這一所、還沒有校名那一列：第一列換成校名，其他的在上面那一步的下一輪被併掉；這裡一列一列換，不會同時變成兩列。
    with first as (select distinct on (person_id) id, person_id from public.rc_schools where school = r.raw order by person_id, year_from nulls last, recorded_at),
    upd as (update public.rc_schools s set school = r.canon from first f where s.id = f.id returning s.person_id)
    select coalesce(array_agg(person_id), '{}') into v_ids from upd;
    v_people := v_people || v_ids;
    with upd as (update public.people set school = r.canon where school = r.raw and forgotten_at is null returning id)
    select coalesce(array_agg(id), '{}') into v_ids from upd;
    v_people := v_people || v_ids;
  end loop;
  return (select count(distinct x) from unnest(v_people) x);
end $$;

-- ---------- 4. 讀 ----------
-- 清單：每一所加幾個人（現在或讀過）、幾個處室、幾位聯絡人、幾個 email；另外回還沒對到的寫法有幾種。
create or replace function public.sc_list()
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'can_manage', public.rc_can_manage(),
    'n_untidy', (select count(*) from (
        select school as raw from public.people where forgotten_at is null and nullif(trim(coalesce(school, '')), '') is not null
        union select school from public.rc_schools) t
      where not exists (select 1 from public.sc_schools s where s.name = t.raw) and public.sc_find(t.raw) is null),
    'schools', coalesce((
      with ppl as (
        select x.school, count(distinct x.person_id) as n from (
          select id as person_id, school from public.people where forgotten_at is null and school is not null
          union select h.person_id, h.school from public.rc_schools h join public.people pe on pe.id = h.person_id and pe.forgotten_at is null) x
         group by x.school),
      dep as (select school_id, count(*) as n, count(*) filter (where email <> '') as e from public.sc_departments group by school_id),
      con as (select school_id, count(*) as n, count(*) filter (where email <> '') as e from public.sc_contacts group by school_id)
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'code', s.code, 'name', s.name, 'name_en', s.name_en, 'kind', s.kind, 'city', s.city, 'country', s.country, 'is_public', s.is_public,
          'n_people', coalesce(ppl.n, 0), 'n_depts', coalesce(dep.n, 0), 'n_contacts', coalesce(con.n, 0), 'n_emails', coalesce(dep.e, 0) + coalesce(con.e, 0),
          'names', coalesce((select jsonb_agg(a.name order by a.name) from public.sc_names a where a.school_id = s.id), '[]'::jsonb))
        order by s.name)
        from public.sc_schools s left join ppl on ppl.school = s.name left join dep on dep.school_id = s.id left join con on con.school_id = s.id), '[]'::jsonb));
end $$;

-- 一所學校：資料、其他寫法、處室、聯絡人、這所學校的人（現在在這裡的排前面）
create or replace function public.sc_get(p_id uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare s public.sc_schools%rowtype;
begin
  if not public.rc_can_view() then raise exception 'not_records_viewer' using errcode = 'P0001'; end if;
  select * into s from public.sc_schools where id = p_id;
  if not found then raise exception 'no_such_school_rec' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'can_manage', public.rc_can_manage(),
    'school', to_jsonb(s) - 'created_by' - 'norm' - 'norm_en' - 'loose',
    'names', coalesce((select jsonb_agg(jsonb_build_object('norm', a.norm, 'name', a.name) order by a.name) from public.sc_names a where a.school_id = s.id), '[]'::jsonb),
    'departments', coalesce((select jsonb_agg(to_jsonb(d) - 'school_id' order by d.created_at) from public.sc_departments d where d.school_id = s.id), '[]'::jsonb),
    'contacts', coalesce((select jsonb_agg(to_jsonb(c) - 'school_id' order by c.created_at) from public.sc_contacts c where c.school_id = s.id), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', public.rc_person_name(x.id), 'grad_year', x.grad_year, 'current', x.cur) order by x.cur desc, x.grad_year desc nulls last)
       from (select pe.id, pe.grad_year, (pe.school = s.name) as cur from public.people pe
              where pe.forgotten_at is null and (pe.school = s.name or exists (select 1 from public.rc_schools h where h.person_id = pe.id and h.school = s.name))
              order by (pe.school = s.name) desc, pe.grad_year desc nulls last limit 500) x), '[]'::jsonb));
end $$;

-- 還沒對到學校的寫法：每一種寫法、幾個人。人數多的排前面。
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
   where public.sc_find(t.raw) is null), '[]'::jsonb);
end $$;

-- ---------- 5. 寫：學校 ----------
create or replace function public.sc_save(p_id uuid, p jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_old public.sc_schools%rowtype; v_name text := trim(coalesce(p->>'name', '')); v_pub boolean;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if p ? 'kind' and coalesce(p->>'kind', '') not in ('high_school', 'university', 'other') then raise exception 'bad_school_kind' using errcode = 'P0001'; end if;
  if p ? 'name' and v_name = '' then raise exception 'need_school_name' using errcode = 'P0001'; end if;
  if length(coalesce(p->>'notes', '')) > 4000 or length(v_name) > 120 then raise exception 'too_long' using errcode = 'P0001'; end if;
  v_pub := case lower(coalesce(p->>'is_public', '')) when 'true' then true when 'false' then false else null end;
  if p_id is null then
    if v_name = '' then raise exception 'need_school_name' using errcode = 'P0001'; end if;
    if exists (select 1 from public.sc_schools where norm = public.sc_norm(v_name)) then raise exception 'school_exists' using errcode = 'P0001'; end if;
    insert into public.sc_schools (name, name_en, kind, city, country, is_public, address, phone, url, notes, created_by)
    values (v_name, trim(coalesce(p->>'name_en', '')), coalesce(nullif(p->>'kind', ''), 'high_school'), trim(coalesce(p->>'city', '')),
            coalesce(nullif(trim(p->>'country'), ''), 'Taiwan'), v_pub, trim(coalesce(p->>'address', '')), trim(coalesce(p->>'phone', '')),
            trim(coalesce(p->>'url', '')), coalesce(p->>'notes', ''), auth.uid())
    returning id into v_id;
    -- 這個寫法以前被指到別所學校的話，現在它自己就是一所了
    delete from public.sc_names where norm = public.sc_norm(v_name);
  else
    select * into v_old from public.sc_schools where id = p_id;
    if not found then raise exception 'no_such_school_rec' using errcode = 'P0001'; end if;
    v_id := p_id;
    begin
      update public.sc_schools set
        name      = case when p ? 'name' then v_name else name end,
        name_en   = case when p ? 'name_en' then trim(coalesce(p->>'name_en', '')) else name_en end,
        kind      = case when p ? 'kind' then p->>'kind' else kind end,
        city      = case when p ? 'city' then trim(coalesce(p->>'city', '')) else city end,
        country   = case when p ? 'country' then coalesce(nullif(trim(p->>'country'), ''), 'Taiwan') else country end,
        is_public = case when p ? 'is_public' then v_pub else is_public end,
        address   = case when p ? 'address' then trim(coalesce(p->>'address', '')) else address end,
        phone     = case when p ? 'phone' then trim(coalesce(p->>'phone', '')) else phone end,
        url       = case when p ? 'url' then trim(coalesce(p->>'url', '')) else url end,
        notes     = case when p ? 'notes' then coalesce(p->>'notes', '') else notes end,
        updated_at = now()
       where id = v_id;
    exception when unique_violation then raise exception 'school_exists' using errcode = 'P0001';
    end;
    -- 改了校名：舊校名變成其他寫法，寫著舊校名的人才會跟著換
    if p ? 'name' and public.sc_norm(v_name) <> v_old.norm then
      insert into public.sc_names (norm, name, school_id, created_by) values (v_old.norm, v_old.name, v_id, auth.uid())
      on conflict (norm) do update set school_id = excluded.school_id, name = excluded.name;
      delete from public.sc_names where norm = public.sc_norm(v_name);
    end if;
    if p ? 'name' and v_name <> v_old.name then
      update public.rc_schools set school = v_name where school = v_old.name;
      update public.people set school = v_name where school = v_old.name;
    end if;
  end if;
  perform public.sc_apply_names();
  perform public.rc_log_it('sc_save', v_id, case when p_id is null then null else to_jsonb(v_old) - 'norm' - 'norm_en' - 'loose' end, p);
  return v_id;
end $$;

-- 刪一所學校：其他寫法、處室、聯絡人一起刪。人的那一格字不動（之後會排回「還沒對到」的清單）。
create or replace function public.sc_delete(p_id uuid)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v jsonb;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  select to_jsonb(x) - 'norm' - 'norm_en' - 'loose' into v from public.sc_schools x where id = p_id;
  if v is null then return false; end if;
  delete from public.sc_schools where id = p_id;
  perform public.rc_log_it('sc_delete', p_id, v, null);
  return true;
end $$;

-- 把一種寫法指到一所學校。寫著這個寫法的人馬上換成那一所的校名。回改了幾個人。
create or replace function public.sc_link(p_raw text, p_school uuid)
returns int language plpgsql security definer
set search_path = public, pg_temp
as $$
declare n text := public.sc_norm(p_raw); v_n int;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if n = '' then raise exception 'need_school_name' using errcode = 'P0001'; end if;
  if length(p_raw) > 200 then raise exception 'too_long' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.sc_schools where id = p_school) then raise exception 'no_such_school_rec' using errcode = 'P0001'; end if;
  -- 這個寫法本身就是另一所學校的校名：不能把一所學校指到另一所
  if exists (select 1 from public.sc_schools where norm = n and id <> p_school) then raise exception 'name_is_school' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.sc_schools where norm = n and id = p_school) then
    insert into public.sc_names (norm, name, school_id, created_by) values (n, trim(p_raw), p_school, auth.uid())
    on conflict (norm) do update set school_id = excluded.school_id, name = excluded.name, created_by = excluded.created_by, created_at = now();
  end if;
  v_n := public.sc_apply_names();
  perform public.rc_log_it('sc_link', p_school, null, jsonb_build_object('name', trim(p_raw), 'people', v_n));
  return v_n;
end $$;

-- 拿掉一種寫法。已經換成校名的人不會換回去。
create or replace function public.sc_unlink(p_norm text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v jsonb;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  select to_jsonb(a) into v from public.sc_names a where norm = p_norm;
  if v is null then return false; end if;
  delete from public.sc_names where norm = p_norm;
  perform public.rc_log_it('sc_unlink', (v->>'school_id')::uuid, v, null);
  return true;
end $$;

-- 教育部名冊送進來。p 是陣列，每一格 { code, name, county, pub, address, phone, url }。
create or replace function public.sc_import(p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r jsonb; v public.sc_schools%rowtype; v_name text; v_code text; v_added int := 0; v_updated int := 0; v_renamed int := 0; v_people int;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 or jsonb_array_length(p) > 3000 then raise exception 'bad_school_list' using errcode = 'P0001'; end if;
  for r in select * from jsonb_array_elements(p) loop
    v_name := trim(coalesce(r->>'name', '')); v_code := nullif(trim(coalesce(r->>'code', '')), '');
    if v_name = '' or v_code is null or length(v_name) > 120 then raise exception 'bad_school_list' using errcode = 'P0001'; end if;
    select * into v from public.sc_schools where code = v_code;
    if not found then select * into v from public.sc_schools where norm = public.sc_norm(v_name) and code is null; end if;
    if not found then
      -- 另一所（別的代碼）已經叫這個名字：名冊自己不會這樣，跳過比整批失敗好
      continue when exists (select 1 from public.sc_schools where norm = public.sc_norm(v_name));
      insert into public.sc_schools (code, name, kind, city, country, is_public, address, phone, url)
      values (v_code, v_name, 'high_school', trim(coalesce(r->>'county', '')), 'Taiwan', (r->>'pub')::boolean,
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
         or (v.address = '' and coalesce(r->>'address', '') <> '') or (v.phone = '' and coalesce(r->>'phone', '') <> '') or (v.url = '' and coalesce(r->>'url', '') <> '') then
        update public.sc_schools set code = v_code, name = v_name, city = trim(coalesce(r->>'county', '')), is_public = (r->>'pub')::boolean,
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

-- ---------- 6. 寫：處室與聯絡人 ----------
create or replace function public.sc_dept_save(p_id uuid, p jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_school uuid; v_email text := lower(trim(coalesce(p->>'email', '')));
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = 'P0001'; end if;
  if (p_id is null or p ? 'name') and trim(coalesce(p->>'name', '')) = '' then raise exception 'need_dept_name' using errcode = 'P0001'; end if;
  if length(coalesce(p->>'name', '')) > 80 or length(coalesce(p->>'note', '')) > 2000 then raise exception 'too_long' using errcode = 'P0001'; end if;
  begin
    if p_id is null then
      v_school := nullif(p->>'school_id', '')::uuid;
      if not exists (select 1 from public.sc_schools where id = v_school) then raise exception 'no_such_school_rec' using errcode = 'P0001'; end if;
      insert into public.sc_departments (school_id, name, email, phone, note)
      values (v_school, trim(p->>'name'), v_email, trim(coalesce(p->>'phone', '')), coalesce(p->>'note', '')) returning id into v_id;
    else
      select id, school_id into v_id, v_school from public.sc_departments where id = p_id;
      if v_id is null then raise exception 'no_such_dept' using errcode = 'P0001'; end if;
      update public.sc_departments set
        name  = case when p ? 'name' then trim(p->>'name') else name end,
        email = case when p ? 'email' then v_email else email end,
        phone = case when p ? 'phone' then trim(coalesce(p->>'phone', '')) else phone end,
        note  = case when p ? 'note' then coalesce(p->>'note', '') else note end
       where id = v_id;
    end if;
  exception when unique_violation then raise exception 'dept_exists' using errcode = 'P0001';
  end;
  perform public.rc_log_it('sc_dept_save', v_school, null, p);
  return v_id;
end $$;

-- 刪一個處室：底下的聯絡人留著，變成直接掛在學校底下
create or replace function public.sc_dept_delete(p_id uuid)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_school uuid; v jsonb;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  select school_id, to_jsonb(d) into v_school, v from public.sc_departments d where id = p_id;
  if v_school is null then return false; end if;
  delete from public.sc_departments where id = p_id;
  perform public.rc_log_it('sc_dept_delete', v_school, v, null);
  return true;
end $$;

create or replace function public.sc_contact_save(p_id uuid, p jsonb)
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; v_school uuid; v_dept uuid := nullif(p->>'department_id', '')::uuid; v_email text := lower(trim(coalesce(p->>'email', '')));
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = 'P0001'; end if;
  if length(coalesce(p->>'name', '')) > 80 or length(coalesce(p->>'role', '')) > 80 or length(coalesce(p->>'note', '')) > 2000 then raise exception 'too_long' using errcode = 'P0001'; end if;
  if p_id is null then
    v_school := nullif(p->>'school_id', '')::uuid;
    if not exists (select 1 from public.sc_schools where id = v_school) then raise exception 'no_such_school_rec' using errcode = 'P0001'; end if;
  else
    select id, school_id into v_id, v_school from public.sc_contacts where id = p_id;
    if v_id is null then raise exception 'no_such_contact' using errcode = 'P0001'; end if;
  end if;
  -- 處室要是同一所學校的
  if v_dept is not null and not exists (select 1 from public.sc_departments where id = v_dept and school_id = v_school) then raise exception 'no_such_dept' using errcode = 'P0001'; end if;
  begin
    if p_id is null then
      insert into public.sc_contacts (school_id, department_id, name, role, email, phone, note)
      values (v_school, v_dept, trim(coalesce(p->>'name', '')), trim(coalesce(p->>'role', '')), v_email, trim(coalesce(p->>'phone', '')), coalesce(p->>'note', ''))
      returning id into v_id;
    else
      update public.sc_contacts set
        department_id = case when p ? 'department_id' then v_dept else department_id end,
        name  = case when p ? 'name' then trim(coalesce(p->>'name', '')) else name end,
        role  = case when p ? 'role' then trim(coalesce(p->>'role', '')) else role end,
        email = case when p ? 'email' then v_email else email end,
        phone = case when p ? 'phone' then trim(coalesce(p->>'phone', '')) else phone end,
        note  = case when p ? 'note' then coalesce(p->>'note', '') else note end,
        updated_at = now()
       where id = v_id;
    end if;
  exception when check_violation then raise exception 'need_contact' using errcode = 'P0001';
  end;
  perform public.rc_log_it('sc_contact_save', v_school, null, p - 'email' - 'phone');
  return v_id;
end $$;

create or replace function public.sc_contact_delete(p_id uuid)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_school uuid;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  select school_id into v_school from public.sc_contacts where id = p_id;
  if v_school is null then return false; end if;
  delete from public.sc_contacts where id = p_id;
  perform public.rc_log_it('sc_contact_delete', v_school, jsonb_build_object('contact', p_id), null);
  return true;
end $$;

-- ---------- 7. 誰叫得到 ----------
revoke all on function public.sc_norm(text), public.sc_loose(text), public.sc_find(text), public.sc_canon(text), public.sc_apply_names(),
  public.sc_schools_keys_trg(), public.sc_people_school_trg(), public.sc_history_school_trg(),
  public.sc_list(), public.sc_get(uuid), public.sc_untidy(), public.sc_save(uuid, jsonb), public.sc_delete(uuid), public.sc_link(text, uuid), public.sc_unlink(text),
  public.sc_import(jsonb), public.sc_dept_save(uuid, jsonb), public.sc_dept_delete(uuid), public.sc_contact_save(uuid, jsonb), public.sc_contact_delete(uuid)
  from public, anon, authenticated;
grant execute on function public.sc_list(), public.sc_get(uuid), public.sc_untidy(), public.sc_save(uuid, jsonb), public.sc_delete(uuid), public.sc_link(text, uuid),
  public.sc_unlink(text), public.sc_import(jsonb), public.sc_dept_save(uuid, jsonb), public.sc_dept_delete(uuid), public.sc_contact_save(uuid, jsonb),
  public.sc_contact_delete(uuid) to authenticated;

commit;

-- ---------- 驗收 ----------
select * from (
  with fn as (select proname, oid, regexp_replace(prosrc, '--[^\n]*', '', 'g') as body from pg_proc where pronamespace = 'public'::regnamespace),
  api as (select unnest(array['sc_list', 'sc_get', 'sc_untidy', 'sc_save', 'sc_delete', 'sc_link', 'sc_unlink', 'sc_import', 'sc_dept_save', 'sc_dept_delete', 'sc_contact_save', 'sc_contact_delete']) as proname),
  t as (
    select (select count(*) = 4 from pg_tables where schemaname = 'public' and tablename in ('sc_schools', 'sc_names', 'sc_departments', 'sc_contacts') and rowsecurity) as tables_ok,
           (select bool_and(not has_table_privilege('authenticated', c.oid, 'select') and not has_table_privilege('anon', c.oid, 'select'))
              from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('sc_schools', 'sc_names', 'sc_departments', 'sc_contacts')) as tables_closed,
           (select count(*) = 12 and bool_and(not has_function_privilege('anon', fn.oid, 'execute')) from fn join api using (proname)) as anon_out,
           (select bool_and(body like '%rc_can_view()%') from fn where proname in ('sc_list', 'sc_get', 'sc_untidy')) as read_gate,
           (select bool_and(body like '%if not public.rc_can_manage() then raise exception%') from fn
             where proname in ('sc_save', 'sc_delete', 'sc_link', 'sc_unlink', 'sc_import', 'sc_dept_save', 'sc_dept_delete', 'sc_contact_save', 'sc_contact_delete')) as write_gate,
           (select bool_and(not has_function_privilege('authenticated', fn.oid, 'execute')) from fn where proname in ('sc_find', 'sc_canon', 'sc_apply_names')) as inner_closed,
           (select count(*) = 2 from pg_trigger where not tgisinternal and tgname in ('sc_people_school', 'sc_history_school')) as trg_ok,
           (select public.sc_norm('台北市立 第一女子高級中學') = public.sc_norm('臺北市立第一女子高級中學')
               and public.sc_loose('臺北市立建國高級中學') = public.sc_loose('建國中學') and public.sc_loose('市立建國中學') = '建國高中'
               and public.sc_loose('市立大安高工') <> public.sc_loose('市立大安高中')
               and public.sc_loose('市立中山高中（高雄市）') = '中山高中' and public.sc_loose('市立中山高中（基隆市）') = '中山高中') as keys_ok
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when tables_ok and tables_closed and anon_out and read_gate and write_gate and inner_closed and trg_ok and keys_ok then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '四張表在、RLS 開著', 'true', tables_ok::text, case when tables_ok then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 四張表不開給前端（聯絡人是個資，只走函式）', 'true', tables_closed::text, case when tables_closed then 'PASS' else 'FAIL' end from t
  union all select 3, '★ 沒登入的人十二支都叫不到', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 看學校要讀得到紀錄（rc_can_view）', 'true', read_gate::text, case when read_gate then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 改學校、處室、聯絡人、寫法、名冊都要管得了紀錄（rc_can_manage）', 'true', write_gate::text, case when write_gate then 'PASS' else 'FAIL' end from t
  union all select 6, '裡面用的三支（sc_find、sc_canon、sc_apply_names）前端叫不到', 'true', inner_closed::text, case when inner_closed then 'PASS' else 'FAIL' end from t
  union all select 7, '兩個 trigger 裝上了（people、rc_schools 的 school）', 'true', trg_ok::text, case when trg_ok then 'PASS' else 'FAIL' end from t
  union all select 8, '比對的兩把鑰匙：台與臺、空白不算；市立與高級中學不算；高工與高中不混；同名不同縣市的算同一把', 'true', keys_ok::text, case when keys_ok then 'PASS' else 'FAIL' end from t
  union all select 9, '現在有幾所學校（還沒按「從教育部名冊更新」之前是 0）', '', (select count(*)::text from public.sc_schools), 'PASS'
) x order by ord;
