-- ============================================================================
-- 2027-03-18 每一種帳號登入之後都有「我的檔案」那一頁
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- 先跑後跑都不會壞：還沒跑的時候，幹部、校友、BT 的朋友照常；學員與實習生點「我的檔案」會看到一句「還沒接上名單」。
--
-- Paul 2026-12-12：「I want you to fix all account… they should look exactly the same as the profile we just built」
--
-- 這一支只改一支函式 rc_my_profile_link()（登入的人跟資料庫要他自己那一條連結），改兩件事：
--   1. 學員與實習生以前要 BT 給過連結才有這一頁，現在登入就有，跟其他人一樣。
--   2. 帳號在名單上還沒有那一列的（多半是學員），第一次打開的時候接上：同一個 email 已經在名單上就接那一列，沒有才新開一列。
--      用的是原本就有的 rc_ensure_person（幹部、校友、實習生、BT 的朋友註冊時走的同一支），**email 沒有驗證過的帳號不接**，
--      不然拿別人的 email 註冊就讀得到那個人的資料。
-- 會看到的改變：有打開過「我的檔案」的學員，會出現在後台「紀錄 → 人」的名單裡。
-- 沒有動任何一條 RLS 政策，沒有改任何資料表。刪掉過的人（forgotten）照舊沒有這一頁。
-- ============================================================================
begin;

create or replace function public.rc_my_profile_link()
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_uid uuid := auth.uid(); v_role text; pe public.people%rowtype; v_token text; v_exp timestamptz; v_form uuid;
begin
  if v_uid is null then raise exception 'not_signed_in' using errcode = 'P0001'; end if;
  select role into v_role from public.profiles where id = v_uid;
  -- 帳號上沒有身分的人沒有這一頁。
  if v_role is null then return null; end if;
  if not exists (select 1 from public.people where profile_id = v_uid)
     and exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then
    perform public.rc_ensure_person(v_uid);
  end if;
  -- 接完一定再照 profile_id 找一次：同一個 email 那一列要是已經接著別的帳號，rc_ensure_person 不會搶，這裡就找不到，回空的。
  select * into pe from public.people where profile_id = v_uid and forgotten_at is null limit 1;
  if not found then return null; end if;
  select token into v_token from public.rc_profile_links
   where person_id = pe.id and revoked_at is null and expires_at > now() order by created_at desc limit 1;
  if v_token is null then
    -- 2027-01-26：新的那一條沿用上一條的題目（那一套還在、還開著）；沒有就照標籤挑。
    select l.form_id into v_form from public.rc_profile_links l join public.rc_forms f on f.id = l.form_id and f.kind = 'profile' and f.status = 'open'
     where l.person_id = pe.id order by l.created_at desc limit 1;
    if v_form is null and not exists (select 1 from public.rc_profile_links where person_id = pe.id) then v_form := public.rc_profile_set_for(pe.id); end if;
    update public.rc_profile_links set revoked_at = now() where person_id = pe.id and revoked_at is null;
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    v_exp := now() + interval '90 days';
    insert into public.rc_profile_links (person_id, token, created_by, expires_at, form_id) values (pe.id, v_token, v_uid, v_exp, v_form);
    perform public.rc_log_it('profile_link_self', pe.id, null, jsonb_build_object('expires_at', v_exp));
  end if;
  return jsonb_build_object('token', v_token);
end $$;
revoke all on function public.rc_my_profile_link() from public, anon;
grant execute on function public.rc_my_profile_link() to authenticated;

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with f as (select prosrc as src, has_function_privilege('anon', oid, 'execute') as anon_x, has_function_privilege('authenticated', oid, 'execute') as auth_x
               from pg_proc where oid = 'public.rc_my_profile_link()'::regprocedure),
  t as (select src not like '%v_role not in%' as everyone, src like '%rc_ensure_person(v_uid)%' as joins, src like '%email_confirmed_at is not null%' as checked,
               src like '%where profile_id = v_uid and forgotten_at is null%' as mine, not anon_x as anon_out, auth_x as auth_in from f)
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是, case when everyone and joins and checked and mine and anon_out and auth_in then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 每一種帳號都有這一頁', 'true', everyone::text, case when everyone then 'PASS' else 'FAIL' end from t
  union all select 2, '名單上還沒有的，第一次打開時接上', 'true', joins::text, case when joins then 'PASS' else 'FAIL' end from t
  union all select 3, '★ email 沒有驗證過的不接', 'true', checked::text, case when checked then 'PASS' else 'FAIL' end from t
  union all select 4, '★ 只拿得到自己那一列', 'true', mine::text, case when mine then 'PASS' else 'FAIL' end from t
  union all select 5, '★ 沒登入的人叫不動', 'true', anon_out::text, case when anon_out then 'PASS' else 'FAIL' end from t
  union all select 6, '登入的人叫得動', 'true', auth_in::text, case when auth_in then 'PASS' else 'FAIL' end from t
) x order by ord;
