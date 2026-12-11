-- ============================================================================
-- 2027-03-02 個人連結的題目可以寫回名單的聯絡方式多三種：Facebook、WeChat、WhatsApp
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
--
-- Paul 2026-12-11（貼著後台聯絡方式那一格的選單：LINE、Email、Phone、Instagram、LinkedIn、WeChat、WhatsApp、Facebook、Website）：
--   「in the form editor… if I go to personal link and then I say I'm gonna save to record, like there's no short bio. And there's no Facebook
--     as well. Like yeah, there's like LinkedIn, Instagram, phone, email, anything, but there's no Facebook and short bio, which I'm gonna ask
--     in their personal link.」
--
-- 為什麼要動資料庫：個人連結原本那兩支（rc_public_profile、rc_public_profile_save）只認六種聯絡方式
--   （email、phone、linkedin、ig、line、website）。後台的聯絡方式有九種，少的就是這三種。短介紹（bio）那兩支本來就會讀會存，這一支不用管。
--
-- 這一支做的事：兩支新的小函式，沒有重寫那兩支大的。
--   1. rc_public_profile_contacts(連結)：回他名單上這三種聯絡方式現在的值。
--   2. rc_public_profile_contacts_save(連結, p)：存這三種。規矩跟原本那六種一模一樣：
--      有送的鍵才動；空的就是他要拿掉；值已經在別人身上就不寫、不告訴他，記一筆給管的人；新寫的那一列來源記成 self。
--      學員的連結照舊要勾「我已滿 18 歲」才存得了（rc_needs_adult，跟 rc_public_profile_rows_save 同一個判斷）。
--
-- 沒有做的：
--   - 沒有新的表、沒有新的欄位、沒有動任何 RLS 政策。rc_identities 的種類本來就收這三種（2026-12-12-records-contacts.sql）。
--   - 誰拿得到：跟原本那兩支一樣，拿著連結的人（不登入）讀寫自己那一份。認人只靠 rc_link_person（過期、收回的連結回 null）。
--   - 沒跑這一支的時候，網頁把連到這三種的格子當成一般的題目（答案存在故事裡），不會掉。
-- ============================================================================

begin;

create or replace function public.rc_public_profile_contacts(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare v_person uuid := public.rc_link_person(p_token);
begin
  if v_person is null then return null; end if;
  return jsonb_build_object('v', 1, 'contacts', coalesce((
    select jsonb_object_agg(x.kind, x.value) from (
      select distinct on (i.kind) i.kind, i.value from public.rc_identities i
       where i.person_id = v_person and i.kind in ('facebook', 'wechat', 'whatsapp')
       order by i.kind, i.created_at desc) x), '{}'::jsonb));
end $$;

create or replace function public.rc_public_profile_contacts_save(p_token text, p jsonb)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_person uuid := public.rc_link_person(p_token); lk public.rc_profile_links%rowtype;
  ct jsonb := coalesce(p->'contacts', '{}'::jsonb); k text; v text; v_owner uuid;
begin
  if v_person is null then raise exception 'bad_link' using errcode = 'P0001'; end if;
  select * into lk from public.rc_profile_links where token = p_token for update;
  -- 這一支跟在 rc_public_profile_save 後面叫，計數是那一支加的；超過了就一起擋。
  if lk.saves_from is not null and lk.saves_from >= now() - interval '1 hour' and lk.saves > 40 then raise exception 'too_many' using errcode = 'P0001'; end if;
  if public.rc_needs_adult(v_person) and not coalesce((p->>'adult')::boolean, false) then raise exception 'adult_only' using errcode = 'P0001'; end if;
  if jsonb_typeof(ct) <> 'object' then raise exception 'bad_list' using errcode = 'P0001'; end if;

  foreach k in array array['facebook', 'wechat', 'whatsapp'] loop
    continue when not (ct ? k);
    begin v := public.rc_contact_norm(k, ct->>k);
    exception when others then raise exception 'too_long:%', k using errcode = 'P0001';
    end;
    if v is null then
      delete from public.rc_identities where person_id = v_person and kind = k;
      continue;
    end if;
    select person_id into v_owner from public.rc_identities where kind = k and lower(value) = lower(v);
    if v_owner is not null and v_owner <> v_person then
      perform public.rc_log_it('profile_contact_conflict', v_person, null, jsonb_build_object('kind', k));
      continue;
    end if;
    delete from public.rc_identities where person_id = v_person and kind = k and lower(value) <> lower(v);
    if v_owner is null then
      insert into public.rc_identities (person_id, kind, value, source) values (v_person, k, v, 'self') on conflict do nothing;
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.rc_public_profile_contacts(text), public.rc_public_profile_contacts_save(text, jsonb) from public;
grant execute on function public.rc_public_profile_contacts(text), public.rc_public_profile_contacts_save(text, jsonb) to anon, authenticated;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_public_profile_contacts', 'rc_public_profile_contacts_save')) as fns,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_public_profile_contacts', 'rc_public_profile_contacts_save')
          and has_function_privilege('anon', p.oid, 'execute')) as anon_x,
      (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rc_public_profile_contacts', 'rc_public_profile_contacts_save')
          and p.prosrc like '%rc_link_person(p_token)%') as by_link,
      coalesce((select prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rc_public_profile_contacts_save'), '') as src_s,
      coalesce((select relrowsecurity from pg_class where oid = 'public.rc_identities'::regclass), false) as rls_on,
      (has_table_privilege('anon', 'public.rc_identities', 'select') or has_table_privilege('authenticated', 'public.rc_identities', 'select')
        or has_table_privilege('anon', 'public.rc_identities', 'insert') or has_table_privilege('authenticated', 'public.rc_identities', 'insert')) as table_open
  ), c as (
    select *, (src_s like '%adult_only%' and src_s like '%array[''facebook'', ''wechat'', ''whatsapp'']%' and src_s not like '%''email''%') as save_safe from t
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when fns = 2 and anon_x = 2 and by_link = 2 and save_safe and rls_on and not table_open then 'PASS' else 'FAIL' end as 結果 from c
  union all select 1, '讀與存兩支函式都在，拿連結的人（不登入）叫得到', '2|2', fns::text || '|' || anon_x::text, case when fns = 2 and anon_x = 2 then 'PASS' else 'FAIL' end from c
  union all select 2, '★ 兩支都先用連結認人（rc_link_person）', '2', by_link::text, case when by_link = 2 then 'PASS' else 'FAIL' end from c
  union all select 3, '★ 存的那一支：學員要勾滿 18 歲；只碰 Facebook、WeChat、WhatsApp 三種', 'true', save_safe::text, case when save_safe then 'PASS' else 'FAIL' end from c
  union all select 4, '★ 聯絡方式那張表照舊開著 RLS、沒有發任何讀寫權限', 'true|false', rls_on::text || '|' || table_open::text, case when rls_on and not table_open then 'PASS' else 'FAIL' end from c
) x order by ord;
