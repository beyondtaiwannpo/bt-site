-- ============================================================================
-- 2027-03-07 個人連結：「同意與意願」那一套題目（每個人都有，五個勾）
-- ============================================================================
-- 用法：整份貼進 Supabase SQL Editor 按一次 Run。可以重跑。最後印一張表，每一列都要是 PASS。
-- **接在 2027-02-14-profile-everyone.sql 後面跑**（那一支已經在正式資料庫跑過了）。
--
-- Paul 2026-12-11：「I need another form that has the consent, which is gonna also be set up to everyone so they can, so we get their consent」，
--   同一段話裡要把個人連結的「關於我」那一頁拿掉（原本那一頁最下面有兩個意願的勾，加一段「填了就是願意公開」的話）。
--   問他同意要怎麼做，他選的是「五個勾」：願意分享、願意當 mentor、可以再聯絡、名字照片職稱可以公開、答案可以引用。沒勾就是沒有。
--
-- 這一支做的事：**只加資料，沒有改任何函式、任何表、任何 RLS 政策。**
--   加一套題目「同意與意願」（固定 id b7a1c0de-0000-4000-8000-000000000007，給每一個人，中英寫在一起），裡面五題都是「同意勾選」那一種題，
--   代號分別是 offer_speak、offer_mentor、contact_ok、share_profile、share_story。
--   /profile/ 那一頁看到「同意勾選」題的代號是這五個其中一個，就把那一題當成那個勾：打開時照資料庫現在的值勾，存的時候送那五個值
--   （存的那一支 rc_public_profile_save 本來就收這五個值，滿 18 歲那一道門也在那一支裡，都沒有動）。
--   題目的字可以在後台「表單 → 個人連結」改；**代號不要動**，動了那一題就只是一般的勾，不會寫到那五格。
--
-- 已經在了（不管改過沒有）就不動，題目也不補。刪掉的話重跑會再出現；不要它就把它「關閉」。
-- 沒跑這一支的時候：個人連結上沒有地方勾這五格，每個人的五格都停在現在的值。
-- ============================================================================

begin;

with ins as (
  insert into public.rc_forms (id, title, intro, kind, lang, status, anonymous, for_labels)
  values ('b7a1c0de-0000-4000-8000-000000000007', '同意與意願（每個人都有）',
          '下面五件事，願意的請打勾，沒勾就是不願意。之後隨時可以回來改，或寫信到 main@beyondtaiwannpo.com。 Please tick what you are happy with. Anything left unticked means no. You can change these at any time, or write to main@beyondtaiwannpo.com.',
          'profile', 'zh', 'open', false, '{everyone}')
  on conflict (id) do nothing returning id
)
insert into public.rc_questions (form_id, ord, key, label, help, type)
select q.form_id::uuid, q.ord, q.key, q.label, q.help, 'consent'
  from (values
    ('b7a1c0de-0000-4000-8000-000000000007', 1, 'offer_speak', '我願意在 BT 的活動分享 I am open to speaking at a BT event', '勾了只代表你有意願。有適合的場次，BT 會先問過你。 Ticking this only says you are open to it. BT will ask you first when a session fits.'),
    ('b7a1c0de-0000-4000-8000-000000000007', 2, 'offer_mentor', '我願意當學生的 mentor I am open to mentoring a student', '勾了只代表你有意願。BT 會先問過你，才會安排。 Ticking this only says you are open to it. BT will ask you before arranging anything.'),
    ('b7a1c0de-0000-4000-8000-000000000007', 3, 'contact_ok', 'BT 之後可以再聯絡我 BT may contact me again', '例如有活動想邀請你，或是有學生的問題想請教你。 For example to invite you to a later event, or to pass on a student''s question.'),
    ('b7a1c0de-0000-4000-8000-000000000007', 4, 'share_profile', 'BT 可以公開我的名字、照片跟職稱 BT may show my name, photo and title publicly', '例如放在活動頁，或是歷屆講者的名單上。 For example on event pages and the list of past speakers.'),
    ('b7a1c0de-0000-4000-8000-000000000007', 5, 'share_story', 'BT 可以引用我在這條連結上寫的答案 BT may quote what I write here', '用在介紹你的文字、社群貼文，還有給學生看的材料裡。 In introductions, posts and materials for students.')
  ) q(form_id, ord, key, label, help)
 where q.form_id::uuid in (select id from ins);

commit;

-- ── 驗收表：每一列都要是 PASS ───────────────────────────────────────────
select 項目, 應該是, 實際是, 結果 from (
  with c as (
    select
      (select count(*) from public.rc_forms where id = 'b7a1c0de-0000-4000-8000-000000000007' and kind = 'profile' and 'everyone' = any (for_labels)) as form_n,
      (select count(*) from public.rc_questions where form_id = 'b7a1c0de-0000-4000-8000-000000000007' and type = 'consent'
          and key in ('offer_speak', 'offer_mentor', 'contact_ok', 'share_profile', 'share_story')) as q_n,
      (select status from public.rc_forms where id = 'b7a1c0de-0000-4000-8000-000000000007') as st
  )
  select 0 ord, 'OVERALL' as 項目, null::text as 應該是, null::text as 實際是, case when form_n = 1 then 'PASS' else 'FAIL' end as 結果 from c
  union all select 1, '「同意與意願」那一套在，給每一個人', '1', form_n::text, case when form_n = 1 then 'PASS' else 'FAIL' end from c
  union all select 2, '（參考）那五個勾的題目還有幾題（在後台刪過、改過就會少）', '5', q_n::text, 'PASS' from c
  union all select 3, '（參考）那一套現在的狀態（open 才會出現在連結上）', 'open', coalesce(st, ''), 'PASS' from c
) x order by ord;
