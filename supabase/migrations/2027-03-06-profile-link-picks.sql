-- ============================================================================
-- 2027-03-06 個人連結：一條連結裡有哪幾套題目，用勾的（可以勾好幾套）
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- **接在 2027-02-14-profile-everyone.sql 後面跑**（那一支已經在正式資料庫跑過了）。
--
-- Paul 2026-12-11（貼著一個人的頁面上「個人連結」那一段，那一格寫「照他的標籤自動挑」）：
--   「right now personal link is picked by their labels, which is kind of weird. What I need is to… have multiple different personal link
--     showed up and I can tick, and that personal link is gonna contain all of those form that I need to send out. So for example… about you
--     is automatically ticked because it's for every label. But then I can also take mentor, I can also take speaker, I can also take
--     something else that I wanted to send out to this person. But right now it's only letting me choose one.」
--
-- 原本的樣子：一條連結記「一套」題目（form_id），他實際看到的是「每個人都有的那幾套」加「這一套」加「他的標籤對得上的每一套」。
--   所以後台只能挑一套，其他幾套由標籤決定，想多給一套或少給一套都做不到。
--
-- 這一支做的事：
--   1. rc_profile_links 多一欄 set_ids（一串題目的 id）。null 是沒有人勾過，照舊（照標籤）。
--   2. rc_profile_sets_for（一個人該看到哪幾套）：他現在那一條連結有勾過，就只回「每個人都有的那幾套」加「勾的那幾套」，不再看標籤。
--      沒勾過的連結（這一支之前開的、講者頁開的、幹部自己開的）一個字都沒變。
--      對外的兩支（rc_public_profile、rc_public_profile_save）本來就是叫這一支決定有哪幾套，所以**那兩支沒有動**。
--   3. 新的函式 rc_profile_link_picks(人, 動作, 勾的那幾套)：
--        get     回 { picked: 勾過的那一串或 null, shown: 他現在會看到的那幾套 }。後台用 shown 決定哪幾格先勾起來
--                （還沒開連結、或沒勾過的時候，shown 就是照標籤算出來的，所以預設還是照標籤，只是現在改得動）。
--        create  開一條新的連結（走原本那一支 rc_profile_link_set，所以高中生擋掉、舊的那一條作廢、記一筆，都照舊），再把勾的記上去。
--        set     只換現在那一條勾的是哪幾套，連結不變，已經傳出去的照樣能開。
--      只有管紀錄的人叫得到（跟開連結同一條 rc_can_manage）。勾的每一套都要是開放中的個人連結題目，不然整個擋掉（set_not_open）。
--
-- 誰看得到什麼：
--   - 沒有新的表、沒有動任何一條 RLS 政策。rc_profile_links 照舊沒有發任何讀寫權限，只有函式碰得到。
--   - 拿著連結的人看到的還是「題目」而已，而且只會是後台勾給他的那幾套加每個人都有的那幾套。答案誰看得到，一個字都沒改。
--
-- ⚠ 重跑順序：這一支重新定義了 rc_profile_sets_for（2027-02-09、2027-02-14 都定義過）。之後重跑那兩支的任何一支，要再跑一次這一支。
-- 沒跑這一支的時候：後台那一格照舊是一個下拉選單（一次挑一套）。
-- ============================================================================

begin;

alter table public.rc_profile_links add column if not exists set_ids uuid[];
comment on column public.rc_profile_links.set_ids is
  '2027-03-06：這一條連結勾了哪幾套題目。null 是沒有人勾過（照標籤挑，跟以前一樣）；有值就只看這一串加每個人都有的那幾套。';

create or replace function public.rc_profile_sets_for(p_person uuid, p_first uuid)
returns uuid[] language sql stable security definer
set search_path = public, pg_temp
as $$
  with lk as (
    -- 2027-03-06：他現在那一條連結勾了哪幾套（沒有連結、或沒勾過，這裡就是沒有列或 null）。
    select l.set_ids from public.rc_profile_links l
     where l.person_id = p_person and l.revoked_at is null and l.set_ids is not null
     order by l.created_at desc limit 1
  ), codes as (
    select split_part(c, ':', 1) as label, c not like '%:past' as now_
      from jsonb_array_elements_text(public.rc_label_codes(p_person)) c
  ), pick as (
    -- 2027-02-14：給每一個人的那幾套（for_labels 有 everyone）排最前面，不看他有什麼標籤。
    select f.id, -1 as grp, 0 as old_, f.updated_at from public.rc_forms f
     where f.kind = 'profile' and f.status = 'open' and 'everyone' = any (f.for_labels)
    union all
    -- 2027-03-06：勾過的連結只看勾的那幾套。
    select f.id, 0, 0, f.updated_at from public.rc_forms f
     where exists (select 1 from lk) and f.id = any (coalesce((select set_ids from lk), '{}'::uuid[])) and f.kind = 'profile' and f.status = 'open'
       and not ('everyone' = any (f.for_labels))
    union all
    -- 下面兩段是原本的規矩，沒勾過的連結才走。
    select f.id, 0, 0, f.updated_at from public.rc_forms f
     where not exists (select 1 from lk) and f.id = p_first and f.kind = 'profile' and not ('everyone' = any (f.for_labels) and f.status = 'open')
    union all
    select f.id, 1, case when exists (select 1 from codes where codes.now_ and codes.label = any (f.for_labels)) then 0 else 1 end, f.updated_at
      from public.rc_forms f
     where not exists (select 1 from lk)
       and f.kind = 'profile' and f.status = 'open' and f.id is distinct from p_first and not ('everyone' = any (f.for_labels))
       and exists (select 1 from codes where codes.label = any (f.for_labels))
  )
  select coalesce(array_agg(id order by grp, old_, updated_at desc, id), '{}'::uuid[]) from pick;
$$;
revoke all on function public.rc_profile_sets_for(uuid, uuid) from public, anon, authenticated;

create or replace function public.rc_profile_link_picks(p_person uuid, p_action text, p_sets uuid[])
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare lk public.rc_profile_links%rowtype; v_sets uuid[]; r jsonb;
begin
  if not public.rc_can_manage() then raise exception 'not_records_manager' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.people where id = p_person and forgotten_at is null) then raise exception 'no_such_person' using errcode = 'P0001'; end if;

  if p_action = 'get' then
    select * into lk from public.rc_profile_links where person_id = p_person and revoked_at is null order by created_at desc limit 1;
    return jsonb_build_object('picked', to_jsonb(lk.set_ids), 'shown', to_jsonb(public.rc_profile_sets_for(p_person, lk.form_id)));
  end if;

  -- 勾的那一串：去掉重複，最多 20 套；每一套都要是開放中的個人連結題目。
  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_sets from unnest(coalesce(p_sets, '{}'::uuid[])) x where x is not null;
  if coalesce(array_length(v_sets, 1), 0) > 20 then raise exception 'too_many_sets' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(v_sets) x where not exists (select 1 from public.rc_forms f where f.id = x and f.kind = 'profile' and f.status = 'open')) then
    raise exception 'set_not_open' using errcode = 'P0001';
  end if;

  if p_action = 'create' then
    -- 開連結走原本那一支（高中生擋掉、舊的作廢、產生連結、記一筆都在那裡），form_id 留空，哪幾套看 set_ids。
    r := public.rc_profile_link_set(p_person, 'create', 'builtin');
    update public.rc_profile_links set set_ids = v_sets where person_id = p_person and revoked_at is null;
    perform public.rc_log_it('profile_link_picks', p_person, null, jsonb_build_object('set_ids', to_jsonb(v_sets)));
    return r || jsonb_build_object('set_ids', to_jsonb(v_sets));
  elsif p_action = 'set' then
    update public.rc_profile_links set set_ids = v_sets where person_id = p_person and revoked_at is null;
    if not found then raise exception 'no_link' using errcode = 'P0001'; end if;
    perform public.rc_log_it('profile_link_picks', p_person, null, jsonb_build_object('set_ids', to_jsonb(v_sets)));
    return jsonb_build_object('set_ids', to_jsonb(v_sets));
  end if;
  raise exception 'bad_action' using errcode = 'P0001';
end $$;

revoke all on function public.rc_profile_link_picks(uuid, text, uuid[]) from public, anon;
grant execute on function public.rc_profile_link_picks(uuid, text, uuid[]) to authenticated;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rc_profile_links' and column_name = 'set_ids' and data_type = 'ARRAY') as col,
      coalesce((select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_profile_sets_for'), '') as src_f,
      coalesce((select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_profile_link_picks'), '') as src_p,
      coalesce((select has_function_privilege('anon', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_profile_link_picks'), true) as picks_anon,
      coalesce((select has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_profile_link_picks'), false) as picks_auth,
      coalesce((select has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_profile_sets_for'), true) as for_open,
      coalesce((select relrowsecurity from pg_class where oid = 'public.rc_profile_links'::regclass), false) as rls_on,
      (has_table_privilege('anon', 'public.rc_profile_links', 'select') or has_table_privilege('authenticated', 'public.rc_profile_links', 'select')
        or has_table_privilege('anon', 'public.rc_profile_links', 'update') or has_table_privilege('authenticated', 'public.rc_profile_links', 'update')) as table_open,
      (select count(*) from public.rc_profile_links where set_ids is not null) as picked_links
  ), c as (
    select *,
      (src_f like '%set_ids is not null%' and src_f like '%not exists (select 1 from lk)%' and src_f like '%''everyone'' = any (f.for_labels)%') as for_ok,
      (src_p like '%rc_can_manage()%' and src_p like '%set_not_open%' and src_p like '%rc_profile_link_set(p_person, ''create'', ''builtin'')%') as picks_ok
    from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when col = 1 and for_ok and picks_ok and not picks_anon and picks_auth and not for_open and rls_on and not table_open then 'PASS' else 'FAIL' end as 結果 from c
  union all select 1, '個人連結多一欄：勾了哪幾套', '1', col::text, case when col = 1 then 'PASS' else 'FAIL' end from c
  union all select 2, '★ 該看到哪幾套：勾過的只看勾的；沒勾過的照舊；每個人都有的那幾套一定在', 'true', for_ok::text, case when for_ok then 'PASS' else 'FAIL' end from c
  union all select 3, '★ 勾的那一支：只有管紀錄的人；每一套都要開放中；開連結走原本那一支', 'true', picks_ok::text, case when picks_ok then 'PASS' else 'FAIL' end from c
  union all select 4, '★ 勾的那一支沒登入的人叫不到，登入的人叫得到（進去再看是不是管紀錄的人）', 'false|true', picks_anon::text || '|' || picks_auth::text, case when not picks_anon and picks_auth then 'PASS' else 'FAIL' end from c
  union all select 5, '★ 算哪幾套的那一支照舊誰都不能直接叫', 'false', for_open::text, case when not for_open then 'PASS' else 'FAIL' end from c
  union all select 6, '★ 連結那張表照舊開著 RLS、沒有發任何讀寫權限', 'true|false', rls_on::text || '|' || table_open::text, case when rls_on and not table_open then 'PASS' else 'FAIL' end from c
  union all select 7, '（參考）已經勾過的連結有幾條', '', picked_links::text, 'PASS' from c
) x order by ord;
