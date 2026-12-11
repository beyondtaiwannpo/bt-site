// 個人檔案一頁幾個分頁：一個標籤一套題目（2027-02-09，supabase/migrations/2027-02-09-profile-tabs.sql）。
// Paul 2026-12-03：「I wanted to make… a set of personal profile pages with labels… he's going to be labeled as speaker, and… his profile is going
// to have a tab that says, speaker questions. Whereas that questions can be shown up on our events page. And the same apply for, mentor, professor,
// admission officer… I want it to be as simple as possible… Even I don't know where to fill out what and what's going to show up where.」
// 這一檔守的是新的那幾件事；原本那三檔（profile-page、profile-sets、profile-account）守的規矩都還在。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";
import * as EV from "../events/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const A1 = "aaaaaaaa-0000-4000-8000-0000000000a1", A2 = "aaaaaaaa-0000-4000-8000-0000000000a2";
const B1 = "aaaaaaaa-0000-4000-8000-0000000000b1", B2 = "aaaaaaaa-0000-4000-8000-0000000000b2";
const q = (id, key, label, more) => Object.assign({ id, ord: 1, key, type: "long", label, required: false, options: [], config: {}, logic: [] }, more || {});
const SPEAKER = { id: "b7a1c0de-0000-4000-8000-000000000001", title: "講者的故事題", intro: "謝謝你來分享（假）。", lang: "zh", for_labels: ["speaker"],
  questions: [q(A1, "talk_topic", "你講了什麼？"), q(A2, "first_step", "第一步該做什麼？", { ord: 2 })] };
const PROF = { id: "b7a1c0de-0000-4000-8000-000000000005", title: "教授的故事題", intro: "", lang: "zh", for_labels: ["professor"],
  questions: [q(B1, "prof_now", "你在哪一所學校？", { type: "short", required: true }), q(B2, "first_step", "第一步該做什麼？", { ord: 2 })] };
const SERVER = {
  person: { name_zh: "", name_en: "Test Speaker", school: "" },
  profile: { story: { talk_topic: "假的講題", first_step: "假的第一步", prof_now: "Example University" } },
  contacts: {}, education: [], career: [], events: [], set: SPEAKER, sets: [SPEAKER, PROF],
};

// 2026-12-11：「學經歷」那個分頁拿掉了（Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目）。
// 同一天稍晚「關於我」也拿掉了（Paul：「delete 關於我… a tab up there with different forms」），題目的分頁從第 1 頁開始。
test("★ 一個標籤一個分頁：一套題目一個，沒有固定的「關於我」；分頁的名字照標籤", () => {
  const s = P.fromServer(SERVER);
  assert.deepEqual(s.sets.map(x => x.id), [SPEAKER.id, PROF.id], "照資料庫給的順序（連結的那一套排第一）");
  assert.deepEqual(P.tabsOf(s).map(x => x.k), ["set", "set"]);
  assert.deepEqual(P.tabsOf(s).map(x => P.tabLabel(x, true)), ["Speaker questions", "Professor questions"]);
  assert.deepEqual(P.tabsOf(s).map(x => P.tabLabel(x, false)), ["講者的題目", "教授的題目"]);
  // 給好幾種標籤的那一套（BT 自己做的）用它自己的名稱
  assert.equal(P.tabLabel({ k: "set", set: { title: "我們自己做的一套", for_labels: ["speaker", "mentor"] } }, true), "我們自己做的一套");
  for (const k of ["speaker", "mentor", "professor", "admission_officer", "mentee"]) { assert.equal(P.SET_TAB[k].length, 2, k); assert.match(P.SET_TAB[k][1], /questions$/); }
  const h = P.formHTML(s, { step: 1, en: true });
  assert.equal((h.match(/data-go="/g) || []).length, 2);
  assert.match(h, /data-go="1" data-tab="set" aria-current="page">Speaker questions<\/button>/);
  assert.match(h, /data-go="2" data-tab="set">Professor questions<\/button>/);
  assert.doesNotMatch(h, /data-tab="(background|about|story)"|Background|About me|Your story/);
  // 沒有任何一套的人：內建的六題退掉了，剩一頁說現在沒有要填的
  assert.deepEqual(P.tabsOf(P.blank()), [{ k: "empty" }]);
});

test("★ 每一套題目的分頁最上面寫會出現在哪裡：講者的會上活動頁，其他的只在 BT 內部", () => {
  const s = P.fromServer(SERVER);
  const sp = P.formHTML(s, { step: 1, en: true }), pr = P.formHTML(s, { step: 2, en: true });
  assert.match(sp, /<h2 id="pf-h" tabindex="-1">Speaker questions<\/h2>/);
  assert.match(sp, /data-shows="showsSpeaker"><b>Where this shows:<\/b> Your answers appear with your name on the public page of the event you speak at\./);
  assert.match(pr, /data-shows="showsInternal"><b>Where this shows:<\/b> BT&#39;s team only\. Nothing here is put on a public page automatically\./);
  // 一頁只畫那一套的題目
  assert.ok(sp.includes(`data-fx="${A1}"`) && !sp.includes(`data-fx="${B1}"`));
  assert.ok(pr.includes(`data-fx="${B1}"`) && !pr.includes(`data-fx="${A1}"`));
  assert.match(P.formHTML(s, { step: 1, en: false }), /你的答案會跟名字一起，出現在你分享的那一場活動頁上。不想公開的就不要寫。/);
  // 拿連結的人：往下一頁的那顆鈕寫著下一套的名字，最後一頁才是單純的儲存
  assert.match(sp, /data-nav="save">Save and continue to Professor questions</); assert.match(pr, /data-nav="save">Save</);
});

test("★ 送出去的 story：每一套的鍵都在，兩套都有的那一題只送一次，照排前面的那一套", () => {
  const s = P.fromServer(SERVER);
  assert.deepEqual(P.toPayload(s).story, { talk_topic: "假的講題", first_step: "假的第一步", prof_now: "Example University" });
  s.answers[A2] = "講者那一頁改過的"; s.answers[B2] = "教授那一頁沒跟上的";
  assert.equal(P.toPayload(s).story.first_step, "講者那一頁改過的");
  assert.deepEqual(P.storyCount(s), { of: 3, n: 3 }, "兩套都有的那一題算一題");
});

test("★ 在一頁改了兩套都有的那一題，另一套那一題跟著改（不然存的時候會被排前面的那一套蓋回去）", () => {
  const s = P.fromServer(SERVER);
  // 假的畫面：只有教授那一頁的兩題在上面
  const els = { [B1]: { value: "New University" }, [B2]: { value: "在教授那一頁改的" } };
  const root = { querySelector: sel => { const m = sel.match(/data-fxq?="([^"]+)"/); return m && els[m[1]] ? els[m[1]] : null; }, querySelectorAll: () => [] };
  const out = P.readSet(root, s);
  assert.equal(out.answers[B2], "在教授那一頁改的"); assert.equal(out.answers[A2], "在教授那一頁改的", "講者那一套的同一題跟著改");
  assert.equal(out.answers[A1], "假的講題", "不在畫面上的別題不動");
  assert.equal(P.toPayload(out).story.first_step, "在教授那一頁改的");
  assert.equal(s.answers[A2], "假的第一步", "原本那一份狀態不改");
});

test("★ 在前面的分頁存，後面那一套還沒看到的必填題不擋；到了那一頁才擋", () => {
  const s = Object.assign(P.fromServer(SERVER), { adult: true });
  s.answers[B1] = "";
  assert.equal(P.stepOf("ans." + B1, s), 2); assert.equal(P.stepOf("ans." + A1, s), 1);
  assert.equal(P.validate(s, 1, true).ok, true, "第 1 頁（講者那一套）存得了");
  const v = P.validate(s, 2, true);
  assert.equal(v.ok, false); assert.equal(v.step, 2); assert.match(v.errors["ans." + B1], /^fx:/);
  assert.equal(P.validate(s, null, true).ok, false, "整份看的時候算");
});

test("草稿不存題目；資料庫還沒跑 2027-02-09 那一支（只回 set）就當成只有那一套", () => {
  const old = P.fromServer(Object.assign({}, SERVER, { sets: undefined }));
  assert.deepEqual(old.sets.map(x => x.id), [SPEAKER.id]);
  assert.deepEqual(P.tabsOf(old).map(x => P.tabLabel(x, true)), ["Speaker questions"]);
  const mem = new Map(), store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const tok = "f".repeat(64);
  P.draftSave(tok, P.fromServer(SERVER), 4, "b", store);
  assert.doesNotMatch(mem.get(P.draftKey(tok)), /questions|for_labels/);
  assert.equal(P.draftLoad(tok, "b", store).step, 4, "第四頁的草稿載得回來（有幾頁由 main.js 照實際的分頁數收）");
  assert.match(read("profile/src/main.js"), /S\.step = Math\.min\(draft\.step, tabCount\(\)\)/);
});

test("★ main.js：登入的人存完留在原地；拿連結的人往下一頁，最後一頁才到「存好了」；語言帶著走", () => {
  const main = read("profile/src/main.js");
  const save = main.slice(main.indexOf("async function save()"), main.indexOf("async function accountFor()"));
  assert.match(save, /if \(S\.self\) S\.ok = UI\.t\("saved", isEn\(\)\);\s*else if \(here < tabs\.length\) \{ S\.step = here \+ 1;[^\n]*\}\s*else S\.view = "done";/);
  assert.equal((save.match(/rc_public_profile_save/g) || []).length, 1, "不管在哪一頁存，都是同一支、送整份");
  assert.match(main, /dataset\.nav === "edit"\) \{ S\.view = "form"; S\.step = Math\.min\(S\.step, tabCount\(\)\);/, "回去改：回到剛才那一頁，不是第一頁");
  // /app/：帶著 ?invite= 與 ?lang= 來的人把語言記下來；BT 的朋友進檔案的時候帶著語言
  const app = read("app/src/main.js");
  assert.match(app, /q\.get\("invite"\) && \(q\.get\("lang"\) === "zh" \|\| q\.get\("lang"\) === "en"\)\) localStorage\.setItem\(STORE_KEY, lang\(\)\)/);
  assert.match(app, /location\.replace\("\.\.\/profile\/\?lang=" \+ lang\(\)\)/);
  // 那一頁自己照舊不記語言、不碰 localStorage
  assert.doesNotMatch(read("profile/index.html").replace(/<!--[\s\S]*?-->/g, ""), /localStorage/);
});

test("★ 對外活動頁：講者那一套的答案排前面（帶當時問的那一句），內建六題裡沒被問過的接在後面；每一段都逃脫", () => {
  const x = { name: "Emily", job: "Engineer",
    answers: [{ k: "talk_topic", q: "你講了什麼？<i>", a: "How I applied.\nTwice." }, { k: "wish17", q: "你希望 17 歲的時候有人告訴你什麼？", a: "<b>Ask</b>" }, { k: "empty", q: "", a: "x" }, { k: "blank", q: "有題目", a: "  " }, "junk"],
    story: { wish17: "<b>Ask</b>", highschool: "I was shy." } };
  assert.deepEqual(EV.speakerQA(x, 0), [["你講了什麼？&lt;i&gt;", "How I applied.\nTwice."], ["你希望 17 歲的時候有人告訴你什麼？", "<b>Ask</b>"], [EV.STORY_Q.highschool[0], "I was shy."]],
    "wish17 兩邊都有，只印一次；沒有題目或沒有答案的不印");
  assert.deepEqual(EV.speakerQA({ name: "Old", story: { turning: "A" } }, 1), [[EV.STORY_Q.turning[1], "A"]], "資料庫還沒回 answers 的時候跟以前一樣");
  assert.deepEqual(EV.speakerQA({ name: "None" }, 0), []); assert.deepEqual(EV.speakerQA({ answers: "nope" }, 0), []);
  const h = EV.speakersHTML({ speakers: [x, { name: "OnlyAnswers", answers: [{ k: "talk_topic", q: "Q?", a: "A." }] }] }, "zh");
  assert.equal((h.match(/data-act="sp-open"/g) || []).length, 2, "只有那一套的答案、沒有內建題的講者也點得開");
  assert.match(h, /<dt>你講了什麼？&lt;i&gt;<\/dt><dd>How I applied\.<br>Twice\.<\/dd><dt>你希望 17 歲的時候有人告訴你什麼？<\/dt><dd>&lt;b&gt;Ask&lt;\/b&gt;<\/dd><dt>高中的你是什麼樣子？那時候想成為什麼樣的人？<\/dt><dd>I was shy\.<\/dd>/);
  assert.doesNotMatch(h, /<i>|<b>Ask/);
});

test("★ 遷移檔的形狀：一個交易、沒有新的表與 RLS 政策、內部函式不給前端叫、四支抄過來的函式每一處改動都標了日期", () => {
  const sql = read("supabase/migrations/2027-02-09-profile-tabs.sql"), live = sql.replace(/--[^\n]*/g, "");
  assert.match(sql.split("\n")[0], /2027-02-09/); assert.match(sql, /Paul 2026-12-03/);
  assert.equal((live.match(/^begin;$/gm) || []).length, 1); assert.equal((live.match(/^commit;$/gm) || []).length, 1);
  // 驗收表（commit 之後）裡有那幾個字，是在檢查函式裡沒有它們；所以只看 commit 之前
  assert.doesNotMatch(live.slice(0, live.indexOf("\ncommit;")), /create policy|alter policy|drop policy|create table|alter table|drop table|drop function|delete from public\.people|insert into public\.people/i);
  assert.match(live, /revoke all on function public\.rc_profile_sets_for\(uuid, uuid\) from public, anon, authenticated;/);
  assert.match(live, /revoke all on function public\.rc_claim_connection\(text\) from public, anon;/);
  for (const fn of ["rc_public_profile", "rc_public_profile_save", "public_event_extras", "rc_claim_connection"]) {
    const at = sql.indexOf(`create or replace function public.${fn}(`);
    assert.ok(at > 0, fn + " 重新定義了");
    assert.match(sql.slice(at, sql.indexOf("$function$;", at)), /-- 2027-02-09/, fn + " 的改動有標日期");
  }
  // 對外那一支：只收給講者的那幾套、只收短答與長答、要他願意
  const ev = live.slice(live.indexOf("function public.public_event_extras("), live.indexOf("function public.rc_claim_connection("));
  assert.match(ev, /'answers', case when pf\.share_story then/); assert.match(ev, /'speaker' = any \(f\.for_labels\)/); assert.match(ev, /in \('short', 'long'\)/);
  // 用連結開帳號：有職位才是校友
  const cl = live.slice(live.indexOf("function public.rc_claim_connection("));
  assert.doesNotMatch(cl.slice(0, cl.indexOf("$function$;")), /pe\.kind = 'member'/);
  // 兩套新題目用固定的 id，已經在了就不動
  assert.match(live, /b7a1c0de-0000-4000-8000-000000000004/); assert.match(live, /b7a1c0de-0000-4000-8000-000000000005/); assert.match(live, /on conflict \(id\) do nothing returning id/);
  // smoke.sh 的清單是寫死的，要記得補
  assert.match(read("scripts/db/smoke.sh"), /TBM=supabase\/migrations\/2027-02-09-profile-tabs\.sql/);
});
