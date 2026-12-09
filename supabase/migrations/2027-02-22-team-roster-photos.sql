-- 2027-02-22 團隊頁：沒有自己傳大頭照的人，用名單（records）裡的那一張；2026 秋天交照片的那 29 位都上團隊頁
--
-- Paul 2026-12-09：「there's a folder in downloads called Fall 2026 Intro Photos. That's every member's photo right now in this turn.
-- … upload their photos into their designated people, and then show their picture in our Teams page.」
-- 問了三件事，他的答案：
--   1. 兩張照片都有的時候用哪一張：帳號自己傳的那一張優先，沒有才用名單裡的。
--   2. 誰出現：資料夾裡的每一位都出現（不管他自己有沒有在設定打開「公開團隊頁」）。
--   3. 這些照片公開，每一位都同意了，包含未滿 18 歲的：是。
--
-- 這一支做兩件事：
--   A. public_team()（團隊頁讀的那一支）的 avatar 那一格：帳號的大頭照是空的，就拿名單上那個人的照片（rc_profiles.photo_url，只收 https）。
--      誰會出現的規則沒有動：照舊是「自己打開公開、被核可、是幹部、這一屆有職位」。所以名單的照片只會跟著本來就公開的人出去。
--   B. 把那 29 位的帳號設成公開並核可（一次性的資料更新）。用的是原本就有的那兩格（public_profile、public_approved），
--      所以之後誰想從團隊頁下來，照舊自己到設定關掉就好；Co-President 也照舊可以在後台取消核可。
--      下面那 29 個 id 是名單上的人的 id（people.id），不是名字。照片是 2026-12-09 從後台傳進 people 這個 bucket 的。
--      資料夾裡原本有一位這一屆沒有職位，Paul 同一天請我在後台把他加進 Community Relations Team，所以他也在下面（第 29 位）。（第 27 位在名單上只有名沒有姓，Paul 確認是同一個人之後補上的。第 28 位是 Paul 同一天另外貼照片補的。）
--
--   C. 名字也一樣：帳號上沒有填名字的人，用名單上的名字。有一位的帳號中英文名都是空的，團隊頁不印沒有名字的人，所以他照片有了卻不出現。
--
-- 可以重跑。下一屆不用再跑這一支：新的人自己在設定打開公開、Co-President 核可，就會出現；照片在後台的人的頁面上傳。

begin;

create or replace function public.public_team()
returns table (id uuid, name_zh text, name_en text, team text, avatar text, title_zh text, title_en text, term text)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select p.id, coalesce(nullif(btrim(p.name_zh), ''), pe.name_zh), coalesce(nullif(btrim(p.name_en), ''), pe.name_en),
         coalesce(po.team, nullif(btrim(split_part(coalesce(p.team, ''), ',', 1)), '')),
         coalesce(nullif(p.avatar, ''),
                  (select ph.photo_url from rc_profiles ph where ph.person_id = pe.id and ph.photo_url ~ '^https://')),
         po.title_zh, po.title_en, t.id
    from profiles p
    join people pe on pe.profile_id = p.id
    join positions po on po.person_id = pe.id
    join terms t on t.id = po.term_id and t.status = 'current'
   where p.public_profile and p.public_approved and p.role = 'cadre'
   order by coalesce(nullif(btrim(p.name_en), ''), pe.name_en), po.team nulls first;
$$;
revoke all on function public.public_team() from public;
grant execute on function public.public_team() to anon, authenticated;

update public.profiles pr
   set public_profile = true, public_approved = true
  from public.people pe
 where pe.profile_id = pr.id and pr.role = 'cadre'
   and (not pr.public_profile or not pr.public_approved)
   and pe.id in (
     'bf0dab5f-52af-4855-b7a3-e4596436877b','d274bbd1-1238-4c1e-8efd-cda7c7aacf93','98ee7be2-ef8e-4b6f-8001-2169630673a7','cfed955c-09ef-460e-8576-7d4c9d94797c',
     'd4a0c245-f2e0-4e0b-ae24-a5b5d6681f0a','16c26032-ce50-41a0-92c9-69f02b7ace01','1f79b819-8e13-4829-8e32-1a5373f5c793','0a3df1cd-c370-4d0a-9c57-3c7178729417',
     'e20b6d2e-72fc-43f9-8a8e-5e09312cdce3','ff49bdb6-7d00-4b10-96b9-5fbbbd6f5bde','6ef908ce-14e1-4730-a96e-b5c3bb7885fe','a4bbafb8-0dee-4b25-99db-a6c7fb066730',
     '2acb61c2-d890-4d41-91b7-1d4318fa2517','9067e3f0-650c-4892-85cf-8c04d292b2bf','316509d3-75f7-44d0-9a26-7d2e8fd9323f','b0dadc49-5399-4c6f-a7c5-0e33d1c42348',
     '654f8e6d-da26-4dcf-949d-af3f15c0773e','4590899b-1292-4126-ac86-8acc3c08fb60','680c8f38-f21d-4fbc-9989-00441745b3f5','1bc318e7-6d0b-4036-84d8-82a07709fec6',
     '5fb184d1-86cf-4603-8e1f-5c4b6cbff3b8','8c761b0a-cfad-4f4d-8c46-08d8b53ea192','b95009c7-016d-4f46-bbea-6bcf8b2932cb','65a7e577-d752-4849-98ef-6a997339c9e9',
     'b1af20b7-a66e-477f-ac4d-e7d3410b3ebd','4fd503cf-e55e-4741-89df-f39ecd9a381c',
     '1d610161-0666-422b-93ba-0c2e908e48b2','1f929581-86c2-47ed-b1bb-96d75ed7a4cc',
     '9bf1dd14-69c0-42bb-aa4e-9eab7afc97fe');

commit;

-- ---------- 驗收 ----------
select 項目, 應該是, 實際是, 結果 from (
  with t as (
    select
      coalesce((select prosrc like '%coalesce(nullif(p.avatar, ''''),%' and prosrc like '%from rc_profiles ph where ph.person_id = pe.id and ph.photo_url ~ ''^https://''%'
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'public_team'), false) as fallback,
      coalesce((select prosrc like '%where p.public_profile and p.public_approved and p.role = ''cadre''%'
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'public_team'), false) as gate,
      coalesce((select has_function_privilege('anon', p.oid, 'execute')
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'public_team'), false) as anon_x,
      coalesce((select prosrc like '%coalesce(nullif(btrim(p.name_en), ''''), pe.name_en)%' and prosrc like '%coalesce(nullif(btrim(p.name_zh), ''''), pe.name_zh)%'
                  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'public_team'), false) as name_fb,
      (select count(distinct id) from public.public_team()) as shown,
      (select count(distinct id) from public.public_team() where avatar is not null and avatar <> '') as with_photo
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when fallback and gate and anon_x and name_fb then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 沒有帳號大頭照的人，用名單裡的照片（只收 https）', 'true', fallback::text, case when fallback then 'PASS' else 'FAIL' end from t
  union all select 2, '★ 誰會出現的規則沒有動（自己公開、被核可、是幹部）', 'true', gate::text, case when gate then 'PASS' else 'FAIL' end from t
  union all select 3, '沒登入的人讀得到團隊頁那一支', 'true', anon_x::text, case when anon_x then 'PASS' else 'FAIL' end from t
  union all select 31, '★ 帳號沒填名字的人，用名單上的名字', 'true', name_fb::text, case when name_fb then 'PASS' else 'FAIL' end from t
  union all select 4, '現在團隊頁上有幾個人（看一下數字對不對，不算過不過）', '29 左右', shown::text, 'PASS' from t
  union all select 5, '其中有照片的有幾個人（看一下）', '跟上一列一樣', with_photo::text, 'PASS' from t
) x order by case ord when 31 then 3.5 else ord end;
