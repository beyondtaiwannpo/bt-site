-- 2027-02-04：信尾那一句「有問題請寄到 ...」的信箱，從 beyondtaiwan2020@gmail.com 換成 main@beyondtaiwannpo.com（Paul 2026-12-02）。
-- 要先跑過到 2027-02-03 為止的每一支。
--
-- Paul 的原話：「i want to change my beyondtaiwan2020@gmail.com to my domain beyondtaiwannpo.com」，
--   Google Workspace 開好、信箱叫 main@ 之後：「ok change the email on website」。
--
-- 為什麼要一支遷移檔：網站頁面上的信箱改 HTML 就好，但寄出去的信（錄取通知、家長告知、活動通知、會議邀請）
-- 信尾那一句是**資料庫裡的函式**加的，舊信箱寫在好幾支函式的內文裡。前面那幾支遷移檔已經在正式資料庫跑過，
-- 回頭改它們不會改到正式資料庫，所以用這一支換。
--
-- 這一支做什麼：把 public 底下每一支內文裡有舊信箱的函式，原樣重建一次，只把那個信箱換掉。
--   不是把每一支函式重貼一遍，是讀資料庫裡現在的定義（pg_get_functiondef）、換字、再建回去，
--   所以不管正式資料庫現在是哪一版，都只動那一個信箱，其他一個字不變。誰叫得到哪一支（權限）也不變。
--
-- **不改任何一列資料。** 已經排進 mail_outbox 還沒寄的信、mail_settings 的 calendar_main（收會議邀請的 BT 主帳號）都沒有動。
--   calendar_main 要不要換是另一件事：它跟 Google 日曆是用哪個帳號接的綁在一起，見 docs/2026-10-29-google-calendar-setup.md。
-- 可以重跑。跑完看最後那張表，每一列都要是 PASS。
-- ⚠ 之後如果重跑比這一支舊、內文有舊信箱的遷移檔（2026-09-10、09-12、09-16、11-05、11-16、12-15 那幾支），
--   要再跑一次這一支，不然信尾會被換回舊信箱。
begin;

do $$
declare
  r record;
  v_old constant text := 'beyondtaiwan2020@gmail.com';
  v_new constant text := 'main@beyondtaiwannpo.com';
begin
  for r in
    select p.oid, p.proname
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind = 'f'
       and p.prosrc like '%' || v_old || '%'
  loop
    execute replace(pg_get_functiondef(r.oid), v_old, v_new);
    raise notice '換了信箱：%', r.proname;
  end loop;
end $$;

-- ---------- 驗收 ----------
select * from (
  with t as (
    select (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%beyondtaiwan2020@gmail.com%') as old_left,
           (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%main@beyondtaiwannpo.com%') as new_in
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是,
    case when old_left = 0 and new_in >= 1 then 'PASS' else 'FAIL' end as 結果 from t
  union all select 1, '★ 沒有任何一支函式還寫著舊信箱', '0', old_left::text, case when old_left = 0 then 'PASS' else 'FAIL' end from t
  union all select 2, '信尾的函式寫著新信箱（至少一支）', '>= 1', new_in::text, case when new_in >= 1 then 'PASS' else 'FAIL' end from t
) x order by ord;

commit;
