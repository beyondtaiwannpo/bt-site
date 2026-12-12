-- 2027-03-10：兩個 Paul 2026-12-11 晚上用測試帳號找到的問題。
--
-- 1. Instagram 那一格貼一條網址，存進去只剩「https:」。
--    原因：rc_contact_norm 認 Instagram 的時候，先拿掉 instagram.com/ 前面那一段，再把第一個「/」或「?」之後全部切掉，
--    想留下帳號名稱。貼的不是 instagram.com 的網址（例如 instagr.am、m.instagram.com，或貼錯成別的網站）時，
--    前面那一段拿不掉，切完就剩「https:」。
--    改法：instagram.com、www.、m.、instagr.am、_u/ 都認；認得出是 Instagram 的才切成帳號名稱。
--    認不出來、但看起來是一條網址的，整條留著（只拿掉最後面的「/」），不切。
--
-- 2. 名單上那個人的名字一直是「testing」，他在個人連結改成王小明、Popo 之後還是一樣。
--    原因：rc_person_name（名單上每一個地方印名字都用它）先拿帳號上的名字，帳號沒有才拿名單上的。
--    有帳號的人在個人連結、或管紀錄的人在後台改了名字，名單那一格改了，畫面上的名字卻不動。
--    改法：先拿名單上的名字，名單上空著才拿帳號上的。
--    另外，名單上的名字改了，舊的那個記成「別名」（rc_identities 的 name_en、name_zh，人物頁名字底下那一行「也叫」）：
--    people 上一個觸發器，誰改的都算（個人連結、後台、合併）。有帳號、帳號上的名字跟名單上不一樣的，帳號上的那個也記一次。
--    別名跟 email 一樣全名單只能屬於一個人（既有的規矩）：別人已經有同一個別名就不記，不報錯。
--
-- 誰可以做什麼：沒有變。兩支函式都還是只給內部用（revoke 給 public、anon、authenticated），觸發器跟著 people 的寫入走。
-- 改寫的函式：rc_contact_norm 抄自 2026-12-12-records-contacts.sql，rc_person_name 抄自 2026-12-01-records.sql（兩支在那之後都沒有新版）。
-- 接在 2027-03-09-profile-photo-nickname.sql 後面跑。可以重跑。已經存成「https:」的那幾筆不會自己變回來，要請他再貼一次。
begin;

-- ---------- 1. Instagram ----------
create or replace function public.rc_contact_norm(p_kind text, p_value text)
returns text language plpgsql immutable
set search_path = public, pg_temp
as $$
declare v text := regexp_replace(trim(coalesce(p_value, '')), '\s+', ' ', 'g');
begin
  if p_kind not in ('email', 'line', 'ig', 'linkedin', 'phone', 'wechat', 'whatsapp', 'facebook', 'website') then raise exception 'bad_contact_kind' using errcode = 'P0001'; end if;
  if lower(v) in ('', '-', '--', 'n/a', 'na', 'none', 'nil', 'null', '無', '沒有', 'x') then return null; end if;
  if p_kind = 'email' then
    v := lower(v);
    if v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = 'P0001'; end if;
  elsif p_kind = 'ig' then
    if v ~* '^(https?://)?((www|m)\.)?(instagram\.com|instagr\.am)/' then
      -- 認得出是 Instagram：留帳號名稱。
      v := regexp_replace(v, '^(https?://)?((www|m)\.)?(instagram\.com|instagr\.am)/(_u/)?', '', 'i');
      v := regexp_replace(regexp_replace(v, '^@', ''), '[/?#].*$', '');
    elsif v ~* '^https?://' or v ~ '^[^\s/@]+\.[a-z]{2,}/' then
      -- 一條認不出來的網址：整條留著，不切（以前會切成「https:」）。
      v := regexp_replace(v, '/+$', '');
    else
      v := regexp_replace(regexp_replace(v, '^@', ''), '[/?#].*$', '');
    end if;
  elsif p_kind in ('linkedin', 'website', 'facebook') then
    v := regexp_replace(v, '/+$', '');
  end if;
  if length(v) > 200 then raise exception 'too_long' using errcode = 'P0001'; end if;
  return nullif(v, '');
end $$;
revoke all on function public.rc_contact_norm(text, text) from public, anon, authenticated;

-- ---------- 2. 名字：名單上的先 ----------
create or replace function public.rc_person_name(p_person uuid)
returns text language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(nullif(trim(coalesce(pe.name_en, '')), ''), nullif(trim(coalesce(pe.name_zh, '')), ''),
                  nullif(trim(coalesce(pr.name_en, '')), ''), nullif(trim(coalesce(pr.name_zh, '')), ''), '')
    from public.people pe left join public.profiles pr on pr.id = pe.profile_id where pe.id = p_person;
$$;
revoke all on function public.rc_person_name(uuid) from public, anon, authenticated;

-- 名單上的名字改了：舊的記成別名。
create or replace function public.rc_people_name_history()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if nullif(trim(coalesce(old.name_en, '')), '') is not null and lower(trim(old.name_en)) <> lower(trim(coalesce(new.name_en, ''))) then
    insert into public.rc_identities (person_id, kind, value, source) values (new.id, 'name_en', trim(old.name_en), 'renamed') on conflict do nothing;
  end if;
  if nullif(trim(coalesce(old.name_zh, '')), '') is not null and lower(trim(old.name_zh)) <> lower(trim(coalesce(new.name_zh, ''))) then
    insert into public.rc_identities (person_id, kind, value, source) values (new.id, 'name_zh', trim(old.name_zh), 'renamed') on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function public.rc_people_name_history() from public, anon, authenticated;
drop trigger if exists rc_people_name_history on public.people;
create trigger rc_people_name_history after update of name_en, name_zh on public.people
  for each row execute function public.rc_people_name_history();

-- 有帳號、帳號上的名字跟名單上不一樣的：帳號上的那個記一次（以前畫面上印的是它）。
insert into public.rc_identities (person_id, kind, value, source)
select pe.id, 'name_en', trim(pr.name_en), 'account'
  from public.people pe join public.profiles pr on pr.id = pe.profile_id
 where pe.forgotten_at is null and nullif(trim(coalesce(pr.name_en, '')), '') is not null
   and lower(trim(pr.name_en)) <> lower(trim(coalesce(pe.name_en, '')))
on conflict do nothing;
insert into public.rc_identities (person_id, kind, value, source)
select pe.id, 'name_zh', trim(pr.name_zh), 'account'
  from public.people pe join public.profiles pr on pr.id = pe.profile_id
 where pe.forgotten_at is null and nullif(trim(coalesce(pr.name_zh, '')), '') is not null
   and lower(trim(pr.name_zh)) <> lower(trim(coalesce(pe.name_zh, '')))
on conflict do nothing;

commit;

-- ---------- 驗收 ----------
select * from (
  with t as (
    select public.rc_contact_norm('ig', 'https://www.instagram.com/bt.taiwan/?igsh=abc') = 'bt.taiwan' as ig_url,
           public.rc_contact_norm('ig', 'https://m.instagram.com/_u/bt.taiwan') = 'bt.taiwan'
             and public.rc_contact_norm('ig', 'instagr.am/bt.taiwan') = 'bt.taiwan' as ig_short,
           public.rc_contact_norm('ig', '@bt.taiwan') = 'bt.taiwan' as ig_handle,
           public.rc_contact_norm('ig', 'https://linktr.ee/bt.taiwan/') = 'https://linktr.ee/bt.taiwan' as ig_other,
           (select strpos(prosrc, 'pe.name_en') > 0 and strpos(prosrc, 'pe.name_en') < strpos(prosrc, 'pr.name_en') and strpos(prosrc, 'pe.name_zh') < strpos(prosrc, 'pr.name_en') from pg_proc where proname = 'rc_person_name' and pronamespace = 'public'::regnamespace) as name_order,
           exists (select 1 from pg_trigger where tgname = 'rc_people_name_history' and tgrelid = 'public.people'::regclass and not tgisinternal) as trig,
           (select not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
              from pg_proc p where p.proname = 'rc_person_name' and p.pronamespace = 'public'::regnamespace)
             and (select not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
              from pg_proc p where p.proname = 'rc_contact_norm' and p.pronamespace = 'public'::regnamespace) as grants
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when ig_url and ig_short and ig_handle and ig_other and name_order and trig and grants then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, 'Instagram 網址（帶 ?igsh=）留帳號名稱', 'true', ig_url::text, case when ig_url then 'PASS' else 'FAIL' end from t
  union all select 2, 'm.instagram.com、_u/、instagr.am 也認得', 'true', ig_short::text, case when ig_short then 'PASS' else 'FAIL' end from t
  union all select 3, '@帳號 照舊', 'true', ig_handle::text, case when ig_handle then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 認不出來的網址整條留著（不再變成 https:）', 'true', ig_other::text, case when ig_other then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 名字先拿名單上的，空著才拿帳號上的', 'true', name_order::text, case when name_order then 'PASS' else 'FAIL' end from t
  union all select 6, '名單上的名字改了，舊的記成別名（觸發器）', 'true', trig::text, case when trig then 'PASS' else 'FAIL' end from t
  union all select 7, '兩支函式照舊只給內部用', 'true', grants::text, case when grants then 'PASS' else 'FAIL' end from t
  union all select 8, '帳號上的名字記成別名的筆數（資訊）', '-', (select count(*) from public.rc_identities where source = 'account')::text, 'INFO'
) x order by ord;
