// /profile/ 個人連結的填寫頁（2027-01-03，遷移檔 2027-01-03-people-network.sql）：profile/src/ui.js 的純函式與 HTML 外殼。
// 資料全是假的（public repo，不放真人的名字）。★ 是資料庫的規矩要前端配合的那幾條，壞了會刪到別人的資料或收回別人的同意。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";

const TOKEN = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ID1 = "11111111-1111-4111-8111-111111111111", ID2 = "22222222-2222-4222-8222-222222222222", ID3 = "33333333-3333-4333-8333-333333333333";
// rc_public_profile 回的形狀
const SERVER = {
  person: { name_zh: "測試講者", name_en: "Test Speaker", school: "Example Senior High School" },
  profile: { photo_url: null, city: "Madison", country: "USA", job_title: "Engineer", job_org: "Example Corp", field: "Robotics", bio: "A short bio.",
             story: { turning: "A fake turning point." }, offer_speak: true, offer_mentor: false, contact_ok: false, share_profile: false, share_story: true,
             consent_at: "2027-01-01T00:00:00Z", done_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:00Z" },
  contacts: { email: "speaker@example.com", phone: "+1 608 555 0100" },
  education: [{ id: ID1, kind: "graduated", institution: "Example University", major: "Physics", title: "BSc", year: 2019 },
              { id: ID2, kind: "enrolled", institution: "Example Institute", major: "Robotics", title: "PhD", year: 2028 }],
  career: [{ id: ID3, institution: "Old Example Ltd", title: "Intern", year: 2018 }],
  events: [{ title_zh: "寒假探索營（假）", title_en: "Winter Camp (fake)", starts_at: "2027-01-03T01:00:00Z" }],
  expires_at: "2027-04-03T00:00:00Z",
};
const NOW = "2026-12-20T00:00:00Z";
const metaOf = d => ({ events: d.events, photo_url: d.profile.photo_url, expires_at: d.expires_at, done_at: d.profile.done_at, now: NOW });
// 2026-12-11 稍晚（Paul：「delete 關於我… retire them completely… a tab up there with different forms… I need another form that has the consent」）：
// 「關於我」與內建的六題都拿掉了，分頁只剩題目。SERVER 這個沒有題目的人只有一頁「現在沒有要填的」；要看題目的分頁用 WITH_SETS。
// 三套假的題目：給每一個人的（名字、email、介紹三格寫回名單，加一題一般的長答）、給講者的、同意與意願（五個勾裡的兩個）。
const QN = "aaaaaaaa-0000-4000-8000-0000000000c1", QE = "aaaaaaaa-0000-4000-8000-0000000000c2", QB = "aaaaaaaa-0000-4000-8000-0000000000c3", QW = "aaaaaaaa-0000-4000-8000-0000000000c4";
const QT = "aaaaaaaa-0000-4000-8000-0000000000c5", C1 = "aaaaaaaa-0000-4000-8000-0000000000c6", C2 = "aaaaaaaa-0000-4000-8000-0000000000c7";
const qq = (id, ord, key, type, label, config) => ({ id, ord, key, type, label, required: false, options: [], config: config || {}, logic: [] });
const ABOUT = { id: "bbbbbbbb-0000-4000-8000-0000000000c1", title: "更多關於你（每個人都有）", intro: "", lang: "zh", for_labels: ["everyone"], questions: [
  qq(QN, 1, "your_name", "short", "你的名字", { placeholder: "中文", to: "name_zh", extra: [{ placeholder: "English", to: "name_en" }] }),
  qq(QE, 2, "your_email", "email", "Email", { to: "contacts.email" }),
  qq(QB, 3, "about", "long", "簡短介紹自己", { to: "bio" }),
  qq(QW, 4, "why_bt", "long", "為什麼想幫 BT？")] };
const TALK = { id: "bbbbbbbb-0000-4000-8000-0000000000c2", title: "講者（假）", intro: "", lang: "zh", for_labels: ["speaker"], questions: [qq(QT, 1, "talk_topic", "short", "你講了什麼？")] };
const CONSENT_SET = { id: "bbbbbbbb-0000-4000-8000-0000000000c3", title: "同意與意願（每個人都有）", intro: "", lang: "zh", for_labels: ["everyone"], questions: [
  qq(C1, 1, "offer_speak", "consent", "我願意在 BT 的活動分享"), qq(C2, 2, "share_profile", "consent", "BT 可以公開我的名字、照片跟職稱")] };
const WITH_SETS = Object.assign({}, SERVER, { profile: Object.assign({}, SERVER.profile, { story: { turning: "A fake turning point.", why_bt: "A fake reason.", talk_topic: "A fake talk." } }), sets: [ABOUT, TALK] });
// 這個人的每一個分頁接在一起
const allSteps = (state, en, extra) => P.tabsOf(state).map((x, i) => P.formHTML(state, Object.assign({ step: i + 1, en, meta: metaOf(SERVER) }, extra || {}))).join("\n");

test("★ 送出去的那一份：名字、現在、故事、聯絡方式、五個旗標每一次都在；學校、學歷、經歷那幾段不送", () => {
  // 2026-12-11 稍晚：五個旗標照「同意與意願」那幾題（P.flagsOut）。SERVER 沒有那幾題，五個都照資料庫現在的值送回去。
  const p = P.toPayload(P.fromServer(SERVER), SERVER.profile);
  assert.deepEqual(Object.keys(p).sort(), ["contact_ok", "contacts", "name_en", "name_zh", "offer_mentor", "offer_speak", "profile", "share_profile", "share_story", "story"]);
  // 2026-12-11：「學經歷」那一頁拿掉了。這幾段沒送，資料庫就不會動它們（有送的那一段才整段換掉）。
  for (const k of ["school", "education", "career", "more"]) assert.equal(k in p, false, k + " 不送");
  assert.deepEqual(p.profile, { city: "Madison", country: "USA", job_title: "Engineer", job_org: "Example Corp", field: "Robotics", bio: "A short bio." });
  // 內建的六題退掉了：沒有題目的人 story 是空的一包（沒送的鍵資料庫不動，以前寫過的 turning 還在資料庫裡）；有題目的人只送題目的鍵。
  assert.deepEqual(p.story, {});
  const withSets = P.toPayload(P.fromServer(WITH_SETS), WITH_SETS.profile);
  assert.deepEqual(withSets.story, { why_bt: "A fake reason.", talk_topic: "A fake talk." }, "寫回名單的那三題不存進故事，內建六題的鍵不送");
  assert.deepEqual(Object.keys(withSets).sort(), Object.keys(p).sort(), "有沒有題目，送的都是同一組鍵");
  for (const k of P.FLAGS) assert.equal(typeof p[k], "boolean", k + " 每一次都要送");
  assert.deepEqual(P.FLAGS.map(k => p[k]), [false, true, false, true, false]);
  assert.equal(p.name_zh, "測試講者");
  // 完全空白的狀態也一樣：那幾段不送。
  const empty = P.toPayload(P.blank());
  for (const k of ["school", "education", "career", "more"]) assert.equal(k in empty, false, k + " 不送");
  // 2026-12-11 稍晚：沒有資料庫那一份（第一次填）也不會自己變成 true。五個都是 false，他自己勾了才算。
  assert.deepEqual(P.FLAGS.map(k => empty[k]), [false, false, false, false, false]);
  assert.deepEqual(P.FLAGS.map(k => P.toPayload(P.blank(), {})[k]), [false, false, false, false, false]);
  assert.deepEqual(empty.story, {});
});

test("★ 改別的格子不會動到載進來的學歷與經歷；以前那四串的格子不再認得，寫不進狀態", () => {
  let s = P.fromServer(SERVER);
  // 狀態裡還留著載進來的列（帶 id）：資料庫還沒有新函式的時候，學校與工作那兩題要靠它們對回原本那一列。
  const before = JSON.stringify([s.education, s.career]);
  s = P.readForm([{ name: "name_en", type: "text", value: "Test Speaker II" }, { name: "contacts.line", type: "text", value: "fake-line" }, { name: "share_profile", type: "checkbox", checked: true, value: "on" }], s);
  // 2026-12-11：education.0.major 這一種路徑（「學經歷」那一頁的格子）現在跟別的不認得的路徑一樣，不寫進狀態
  s = P.readForm([{ name: "education.0.major", type: "text", value: "Applied Physics" }, { name: "education.0.enrolled", type: "checkbox", checked: true }, { name: "career.0.title", type: "text", value: "x" }, { name: "", value: "x" }, { name: "nope.0.evil", value: "x" }, { name: "__proto__.x", value: "x" }], s);
  assert.equal(JSON.stringify([s.education, s.career]), before, "載進來的列一格都沒有變");
  assert.deepEqual(s.education.map(r => r.id), [ID1, ID2]); assert.deepEqual(s.career.map(r => r.id), [ID3]);
  const p = P.toPayload(s);
  assert.equal(p.name_en, "Test Speaker II"); assert.equal(p.contacts.line, "fake-line"); assert.equal(p.share_profile, true);
  assert.equal(({}).x, undefined, "不認得的路徑不會寫進任何地方");
  // 加一筆、拿掉一筆那兩支跟著那一頁拿掉了（學校與工作那兩題的加一筆是表單引擎自己的按鈕）
  for (const k of ["addRow", "removeRow", "schoolsDatalistHTML"]) assert.equal(k in P, false, k);
});

test("★ 聯絡方式六種都送；清空的那一格送空字串（資料庫才會拿掉），沒有的也是空字串", () => {
  let s = P.fromServer(SERVER);
  s = P.setField(s, "contacts.phone", "   ");
  const c = P.toPayload(s).contacts;
  assert.deepEqual(Object.keys(c), ["email", "phone", "linkedin", "ig", "line", "website"]);
  assert.equal(c.phone, ""); assert.equal(c.email, "speaker@example.com"); assert.equal(c.linkedin, ""); assert.equal(c.website, "");
  assert.equal(P.toPayload(P.setField(s, "contacts.email", "")).contacts.email, "", "email 清空也照送空字串（資料庫不會因此刪掉它）");
});

// 2027-02-07 到 2026-12-11 這一段時間畫面上不問同意（填了就算，第一次存三個都送 true）。
// 2026-12-11 稍晚 Paul：「I need another form that has the consent, which is gonna also be set up to everyone」，他選「五個勾」。
// 現在：題目裡「同意勾選」那一種題、代號是五個旗標其中一個，那一題就是那個勾。起手的那一套在 2027-03-07-consent-set.sql。
test("★ 同意改回用勾的：同意勾選題的代號是旗標，那一題就是那個勾；沒有那一題的旗標照資料庫現在的值；第一次存不會自己變成 true", () => {
  for (const k of ["shareOut", "SHARE", "OFFERS"]) assert.equal(k in P, false, k + " 拿掉了");
  assert.deepEqual(P.FLAGS, ["share_profile", "share_story", "contact_ok", "offer_speak", "offer_mentor"]);
  const pf = { offer_speak: true, share_profile: false, contact_ok: true, done_at: "2027-01-01T00:00:00Z" };
  const d = { person: { name_en: "Test Guest" }, profile: pf, contacts: {}, education: [], career: [], events: [], sets: [CONSENT_SET] };
  const s = P.fromServer(d);
  // 打開時照資料庫現在的值勾
  assert.equal(s.answers[C1], "yes"); assert.equal(s.answers[C2], "");
  assert.deepEqual(P.flagsOut(s), { share_profile: false, share_story: false, contact_ok: true, offer_speak: true, offer_mentor: false });
  const p = P.toPayload(s, pf);
  assert.equal(p.offer_speak, true); assert.equal(p.share_profile, false);
  assert.equal(p.contact_ok, true, "沒有那一題的旗標：資料庫現在的值原樣送回去");
  assert.equal(p.share_story, false); assert.equal(p.offer_mentor, false);
  // 他勾了「可以公開」、取消了「願意分享」：照畫面上的送
  const ticked = Object.assign({}, s, { answers: Object.assign({}, s.answers, { [C2]: "yes", [C1]: "" }) });
  assert.equal(P.toPayload(ticked, pf).share_profile, true); assert.equal(P.toPayload(ticked, pf).offer_speak, false);
  assert.equal(P.toPayload(ticked, pf).contact_ok, true, "別的旗標不跟著動");
  // 有那一題的旗標只看那一題的答案：狀態裡的值（草稿、被亂改過的）改不動它；只有 "yes" 才算
  assert.equal(P.toPayload(Object.assign({}, s, { share_profile: true }), pf).share_profile, false);
  for (const v of ["on", "true", true, 1, null]) assert.equal(P.flagsOut(Object.assign({}, s, { answers: Object.assign({}, s.answers, { [C2]: v }) })).share_profile, false, String(v));
  // BT 替他取消過（資料庫是 false）：再打開不會自己勾回來，就算故事裡還留著他以前勾過的 "yes"
  const withdrawn = P.fromServer(Object.assign({}, d, { profile: Object.assign({}, pf, { offer_speak: false, story: { offer_speak: "yes" } }) }));
  assert.equal(withdrawn.answers[C1], ""); assert.equal(P.toPayload(withdrawn, pf).offer_speak, false);
  // ★ 第一次存（資料庫那一份沒有 done_at）：分享那三個不會自己打開。有那幾題沒勾是 false，沒有那幾題也是 false。
  const first = { person: { name_en: "Test Guest" }, profile: {}, contacts: {}, education: [], career: [], events: [] };
  for (const sets of [[CONSENT_SET], [ABOUT], []]) {
    const out = P.toPayload(P.fromServer(Object.assign({}, first, { sets })), {});
    assert.deepEqual(P.FLAGS.map(k => out[k]), [false, false, false, false, false], sets.length + " 套");
  }
  // 被條件邏輯藏起來的那一題：不算勾了
  const hiddenSet = Object.assign({}, CONSENT_SET, { questions: [
    Object.assign({}, CONSENT_SET.questions[0], { logic: [{ match: "all", when: [{ q: C1, op: "is", v: "yes" }], do: "show", target: C2 }] }), CONSENT_SET.questions[1]] });
  const hid = P.fromServer(Object.assign({}, d, { sets: [hiddenSet], profile: Object.assign({}, pf, { offer_speak: false, share_profile: true }) }));
  assert.equal(hid.answers[C2], "yes"); assert.equal(P.flagsOut(hid).share_profile, false, "那一題沒顯示，就不算同意");
  assert.equal(P.flagsOut(Object.assign({}, hid, { answers: Object.assign({}, hid.answers, { [C1]: "yes" }) })).share_profile, true);
  // 代號不是五個旗標的同意勾選題只是一般的題目，不會寫到那五格
  const plain = P.fromServer(Object.assign({}, d, { sets: [Object.assign({}, CONSENT_SET, { questions: [qq(C1, 1, "photo_ok", "consent", "可以拍照")] })] }));
  assert.deepEqual(P.flagsOut(Object.assign({}, plain, { answers: { [C1]: "yes" } })), { share_profile: false, share_story: false, contact_ok: true, offer_speak: true, offer_mentor: false });
  // 畫面：那一套自己一個分頁，名字是那一套的名稱（括號裡給後台看的那一段不印）；兩個勾照資料庫現在的值，沒有任何一個是這一頁自己預先勾的
  assert.equal(P.tabLabel(P.tabsOf(s)[0], false), "同意與意願");
  const html = P.formHTML(s, { step: 1, en: false });
  assert.match(html, new RegExp(`data-fxq="${C1}"[^>]* value="yes" checked>`)); assert.match(html, new RegExp(`data-fxq="${C2}"[^>]* value="yes">`));
  assert.equal((html.match(/type="checkbox"/g) || []).length, 2, "只有那兩個勾");
  assert.equal((html.match(/ checked/g) || []).length, 1);
  // 以前「關於我」最下面那兩個寫死的勾與「填了就是願意公開」那一段話都不在了，哪一種人的哪一頁都沒有
  const pages = allSteps(s, false) + allSteps(s, true) + allSteps(P.fromServer(WITH_SETS), false) + allSteps(P.fromServer(WITH_SETS), true) + allSteps(P.fromServer(SERVER), false);
  assert.doesNotMatch(pages, /name="(share_profile|share_story|contact_ok|offer_speak|offer_mentor)"|data-share-note|What you fill in on this page|你在這一頁填的名字、照片、職稱跟故事/);
  // 沒有同意那幾題的人：畫面上一個勾都沒有
  assert.equal((P.formHTML(P.fromServer(WITH_SETS), { step: 1, en: true }).match(/type="checkbox"/g) || []).length, 0);
  // main.js 照舊把資料庫那一份交給 toPayload
  assert.match(readFileSync("profile/src/main.js", "utf8"), /p: UI\.savePayload\(S\.form, S\.data && S\.data\.profile\) \}\)/);
});

// 起手的那一套「同意與意願」：只加資料。函式、表、RLS 政策一個都沒有動（存的那一支本來就收這五個值）。
test("★ 遷移檔 2027-03-07-consent-set.sql：只加一套題目與五題同意勾選，代號就是五個旗標；沒有函式、政策、改表", () => {
  const sql = readFileSync(new URL("../supabase/migrations/2027-03-07-consent-set.sql", import.meta.url), "utf8"), live = sql.replace(/--[^\n]*/g, "");
  assert.doesNotMatch(sql, /create or replace function|create function|create policy|alter policy|drop policy|alter table|create table|drop table|drop function/i);
  assert.equal((live.match(/^begin;$/gm) || []).length, 1); assert.equal((live.match(/^commit;$/gm) || []).length, 1);
  assert.match(live, /'b7a1c0de-0000-4000-8000-000000000007'/); assert.match(live, /'profile', 'zh', 'open', false, '\{everyone\}'/);
  assert.match(live, /on conflict \(id\) do nothing returning id/, "已經在了就不動，Paul 改過的題目不會被蓋回去");
  for (const k of P.FLAGS) assert.match(live, new RegExp(`'b7a1c0de-0000-4000-8000-000000000007', \\d, '${k}', `), k);
  assert.equal((live.slice(0, live.indexOf("\ncommit;")).match(/'b7a1c0de-0000-4000-8000-000000000007', \d, '/g) || []).length, 5, "剛好五題");
  assert.match(live, /select q\.form_id::uuid, q\.ord, q\.key, q\.label, q\.help, 'consent'/, "五題都是同意勾選那一種");
  assert.doesNotMatch(live.slice(0, live.indexOf("\ncommit;")), /\bupdate\s+public\.|delete from/i, "不改、不刪任何一列");
});

const Q18 = "aaaaaaaa-0000-4000-8000-0000000000c8";
const with18 = (pf, extra) => P.fromServer(Object.assign({}, SERVER, { profile: Object.assign({}, SERVER.profile, { share_profile: false, share_story: false }, pf), sets: [ABOUT, Object.assign({}, CONSENT_SET, { questions: CONSENT_SET.questions.concat([Object.assign(qq(Q18, 3, "over18", "consent", "我已滿 18 歲"), extra)]) })] }));
const tickOn = (s, ...ids) => Object.assign({}, s, { answers: Object.assign({}, s.answers, Object.fromEntries(ids.map(i => [i, "yes"]))) });
test("★「滿 18 歲」是題目裡的一個勾（代號 over18）：沒勾照樣存得了，可是同意公開的勾不算數，畫面會講", () => {
  const s = with18({}, { required: true });
  assert.equal(P.validate(s).ok, true, "設成必填也不擋：還沒滿的人要填得下去");
  assert.equal(P.over18Out(s), false); assert.equal(P.savePayload(s).over18, false);
  const kid = tickOn(s, C2), ok = tickOn(s, C2, Q18);
  assert.equal(P.flagsOut(kid).share_profile, false); assert.equal(P.flagsOut(ok).share_profile, true); assert.equal(P.savePayload(ok).over18, true);
  assert.equal(P.toPayload(ok).story.over18, undefined, "不另外存進故事");
  assert.match(P.formHTML(kid, { step: 2 }), /data-under18>還沒勾「滿 18 歲」/); assert.match(P.formHTML(ok, { step: 2 }), /data-under18 hidden>/);
  // 資料庫記過的帶回來
  assert.equal(with18({ over18: true }).answers[Q18], "yes"); assert.equal(P.over18Out(with18({ over18: false, share_profile: true })), false);
  // 這一題加進來之前就同意公開的人，沒動它就不送，原本的同意留著
  const before = with18({ share_profile: true });
  assert.equal(P.over18Out(before), undefined); assert.equal("over18" in P.savePayload(before), false); assert.equal(P.flagsOut(before).share_profile, true);
  // 沒有這一題的表單不送
  assert.equal("over18" in P.savePayload(P.fromServer(WITH_SETS)), false);
  const save = readFileSync("profile/src/main.js", "utf8").match(/async function save\(leave\)[\s\S]*?\n\}\n/)[0];
  assert.ok(save.indexOf("UI.validate(S.form, here, isEn())") < save.indexOf("if (!v.ok) { badForm(v); return; }") && save.indexOf("badForm(v); return") < save.indexOf("rc_public_profile_save_all"), "沒過 validate 就 return，之後才叫資料庫");
});
test("★ 拿連結的人：第一頁（有 email）存好之前，後面的分頁點不開；存好之後最後一頁最下面是登入", () => {
  const s = Object.assign(P.fromServer(Object.assign({}, WITH_SETS, { sets: [CONSENT_SET, ABOUT] })), { ask: true });
  assert.equal(P.tabLabel(P.tabsOf(s)[0]), "更多關於你"); assert.equal(P.isLocked(s), true);
  const h = P.formHTML(s, { step: 2 });
  assert.match(h, /data-go="1"[^>]* aria-current="page"/, "硬要第 2 頁也只給第 1 頁"); assert.match(h, /data-go="2"[^>]* aria-disabled="true"/); assert.match(h, /先填好「更多關於你」/);
  assert.equal(P.validate(P.setField(s, "contacts.email", ""), 1).errors["ans." + QE], "fx:請填 email，登入要用。");
  assert.doesNotMatch(h, /data-nav="save-go"|登入用的 email|滿 18 歲了嗎/);
  const o = Object.assign({}, s, { open: true }), h2 = P.formHTML(o, { step: 2 });
  assert.doesNotMatch(h2, /aria-disabled/); assert.match(h2, /speaker@example\.com/); assert.match(h2, /data-nav="save-go">儲存並登入</);
  assert.doesNotMatch(P.formHTML(o, { step: 1 }), /save-go/);
  // 登入的人沒有這個順序
  assert.equal(P.isLocked(P.fromServer(WITH_SETS)), false);
  // 題目裡沒有 email 那一格：固定的一格補問
  assert.match(P.formHTML(Object.assign(P.fromServer(Object.assign({}, SERVER, { sets: [TALK] })), { ask: true }), { step: 1 }), /name="contacts\.email"/);
  assert.equal(P.accountHref({ state: "invited", code: "bt-0123abcd" }, true), "../app/?invite=bt-0123abcd&lang=en");
  assert.equal(P.accountHref({ state: "has_account", code: "javascript:1" }, false), "../app/?next=profile&lang=zh");
});

test("送出前的檢查：名字只在有題目連到名字的時候查；email 的格式、寫太長掛在連過去的那一題上；內建六題與以前那四串不再檢查", () => {
  // 沒有題目連到名字的人：兩格名字都空的也存得了（「關於我」拿掉之後他沒有地方填，擋了也沒用）
  let s = P.blank();
  assert.deepEqual(P.validate(s), { ok: true, errors: {}, step: 0 });
  const noName = P.fromServer(Object.assign({}, WITH_SETS, { person: { name_zh: "", name_en: "" }, sets: [TALK] }));
  assert.equal(P.validate(noName).ok, true, "有題目、但沒有一格連到名字：不查");
  // 有題目連到名字：兩格都空的就擋，錯掛在那一題上（不是掛在已經不存在的 name_en 那一格）
  const linked = P.fromServer(Object.assign({}, WITH_SETS, { person: { name_zh: "", name_en: "" } }));
  assert.equal(P.isLinked(linked, "name_zh") && P.isLinked(linked, "name_en"), true);
  const v = P.validate(linked, null, false);
  assert.equal(v.ok, false); assert.equal(v.step, 1); assert.equal("name_en" in v.errors, false);
  assert.equal(v.errors["ans." + QN], "fx:中文名字或英文名字至少填一個。");
  assert.equal(P.validate(linked, null, true).errors["ans." + QN], "fx:Please fill in at least one name, English or Chinese.");
  assert.equal(P.validate(P.setField(linked, "name_zh", "測試講者")).ok, true, "中英有一個就過");
  assert.equal(P.validate(P.setField(linked, "name_en", "Test Speaker")).ok, true);
  // 只有一格名字連出去也查
  const zhOnly = Object.assign({}, ABOUT, { questions: [qq(QN, 1, "your_name", "short", "你的名字", { to: "name_zh" })] });
  assert.match(P.validate(P.fromServer(Object.assign({}, SERVER, { person: {}, sets: [zhOnly] }))).errors["ans." + QN], /^fx:中文名字或英文名字至少填一個。/);
  // email 的格式、寫太長：有題目連過去就掛在那一題；沒有的話照舊記在那一格的路徑上
  const ok = P.fromServer(WITH_SETS);
  assert.equal(P.validate(ok).ok, true);
  assert.equal(P.validate(P.setField(ok, "contacts.email", "nope")).errors["ans." + QE], "fx:email 的格式不對，再看一下。");
  assert.equal(P.validate(P.setField(ok, "contacts.email", " a@example.com ")).ok, true);
  assert.equal(P.validate(P.setField(ok, "bio", "字".repeat(601))).errors["ans." + QB], "fx:「簡短的自我介紹」寫太長了，最多 600 個字。");
  assert.equal(P.validate(P.setField(ok, "bio", "字".repeat(600))).ok, true);
  s = P.setField(s, "name_zh", "測試講者");
  assert.equal(P.validate(P.setField(s, "contacts.email", "nope")).errors["contacts.email"], "bad_email");
  assert.equal(P.validate(P.setField(s, "bio", "字".repeat(601))).errors.bio, "too_long:bio");
  // 2026-12-11：那四串畫面上沒有了，裡面有不對的也不擋（查出來他也看不到、改不了）。學校與工作那兩題的檢查在 test/profile-rows.test.mjs。
  const odd = P.fromServer(SERVER);
  odd.career[0].institution = ""; odd.career[0].year = "19"; odd.education[0].institution = ""; odd.middle = [{ name: "", year: "2012" }]; odd.high = [{ name: "x".repeat(121), year: "15" }];
  assert.deepEqual(P.validate(odd), { ok: true, errors: {}, step: 0 });
  // 內建的六題退掉了：story.* 的長度不再查（畫面上沒有那幾格，也不送出去）
  assert.deepEqual(P.validate(P.setField(s, "story.wish17", "x".repeat(3001))), { ok: true, errors: {}, step: 0 });
  // 上限跟資料庫同一組數字
  assert.deepEqual([P.LIMITS.name_zh, P.LIMITS.name_en, P.LIMITS.school, P.LIMITS.city, P.LIMITS.country, P.LIMITS.job_title, P.LIMITS.job_org, P.LIMITS.field, P.LIMITS.bio, P.LIMITS.story, P.LIMITS.institution, P.LIMITS.major, P.LIMITS.title, P.LIMITS.rows],
                   [40, 80, 120, 80, 80, 120, 120, 120, 600, 3000, 160, 120, 120, 10]);
  // 分頁：一套題目一頁，從 1 算。題目的路徑（ans.題目 id）對到它那一套；其他的路徑一律是第 1 頁。
  assert.deepEqual([P.stepOf("ans." + QN, ok), P.stepOf("ans." + QW, ok), P.stepOf("ans." + QT, ok)], [1, 1, 2]);
  assert.equal(P.stepOf("ans.nope", ok), 1, "對不到的題目放第 1 頁");
  for (const path of ["name_en", "contacts.ig", "job_title", "bio", "offer_speak", "story.turning", "school", "education.0.year", "career.2.title", "middle.0.name", "high.3.year"]) assert.equal(P.stepOf(path, ok), 1, path);
  // 每一次存都看整份名單上的格子：在第 2 頁存，第 1 頁那一題連到的 email 不對，別頁的題目先不擋（拿連結的人是一頁一頁往下存的）
  assert.equal(P.validate(P.setField(ok, "contacts.email", "nope"), 2).ok, true);
  const bad = P.validate(P.setField(ok, "contacts.email", "nope"), 1);
  assert.equal(bad.ok, false); assert.equal(bad.step, 1);
});

test("每一種錯誤代碼兩種語言各有一句人話，放得到格子的放在那一格", () => {
  const CODES = ["bad_link", "need_name", "bad_email", "too_long:city", "too_long:bio", "too_long:name", "too_long:school", "too_long:wish17", "too_long:phone", "too_long:row", "too_many", "too_many_rows", "bad_list"];
  const seen = { zh: new Set(), en: new Set() };
  for (const code of CODES) {
    const err = { message: code, code: "P0001" };
    const zh = P.errorText(err, false), en = P.errorText(err, true);
    assert.ok(zh && en && zh !== en, code);
    assert.match(zh, /[一-鿿]/, code + " 的中文"); assert.doesNotMatch(en, /[一-鿿]/, code + " 的英文裡沒有中文");
    assert.notEqual(zh, P.ERR.unknown[0], code + " 不是落到「不知道」那一句"); assert.notEqual(en, P.ERR.unknown[1], code);
    assert.doesNotMatch(zh + en, /too_|bad_|adult_only|need_name|P0001/, code + "：代碼本身不印給人看");
    seen.zh.add(zh); seen.en.add(en);
  }
  assert.equal(seen.zh.size, CODES.length, "每一種各自一句，沒有兩種共用同一句"); assert.equal(seen.en.size, CODES.length);
  // too_many_rows 不會被當成 too_many
  assert.match(P.errorText({ message: "too_many_rows" }, true), /at most 12/); assert.match(P.errorText({ message: "too_many" }, true), /hour/);
  // 寫太長了：講得出是哪一格、上限多少
  assert.equal(P.errorText({ message: "too_long:city" }, false), "「現在住的城市」寫太長了，最多 80 個字。");
  assert.equal(P.errorText({ message: "too_long:bio" }, true), "“Short bio” is too long. The limit is 600 characters.");
  assert.match(P.errorText({ message: "too_long:wish17" }, false), /你希望 17 歲的時候有人告訴你什麼？.*3000/);
  // 放在哪一格
  assert.deepEqual(["need_name", "bad_email", "too_long:city", "too_long:name", "too_long:school", "too_long:wish17", "too_long:phone", "too_long:bio"].map(c => P.errorField({ message: c })),
                   ["name_en", "contacts.email", "city", "name_en", "school", "story.wish17", "contacts.phone", "bio"]);
  for (const c of ["bad_link", "too_many", "too_many_rows", "bad_list", "too_long:row", "something else"]) assert.equal(P.errorField({ message: c }), "", c + " 對不到格子，放最上面");
  // 那一格底下真的印得出那一句
  // 2026-12-11 稍晚：「關於我」的格子拿掉了，名單上的格子只剩連過去的那一題一個入口，錯就印在那一題底下
  const s = P.fromServer(WITH_SETS), badMail = P.setField(s, "contacts.email", "nope");
  for (const en of [false, true]) {
    const h = P.formHTML(badMail, { step: 1, en, errors: P.validate(badMail, 1, en).errors });
    assert.match(h, new RegExp(`<div class="fx-q fx-bad" data-fx="${QE}">[\\s\\S]*?data-fxq="${QE}"[^>]*aria-invalid="true"[\\s\\S]*?id="fx-${QE}-err" role="alert">${en ? "That email does not look right" : "email 的格式不對"}`));
    assert.equal((h.match(/class="fx-q fx-bad"/g) || []).length, 1, "只標那一題");
  }
  assert.doesNotMatch(P.formHTML(s, { step: 1, en: true, errors: { city: "too_long:city", "contacts.email": "bad_email" } }), /id="pf-city|id="pf-contacts-email|fx-bad/, "以前那幾格的 id 不在畫面上了");
  // 網路斷掉與不認得的錯誤：也各有一句，而且說他打的字還在
  for (const m of ["TypeError: Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed"]) {
    assert.match(P.errorText({ message: m }, false), /連不上.*都還在/); assert.match(P.errorText({ message: m }, true), /could not reach.*still here/);
  }
  assert.match(P.errorText({ message: "weird" }, false), /沒有存進去.*都還在/); assert.match(P.errorText(null, true), /did not save/);
  // 這一頁自己先擋的三種也有兩種語言
  for (const c of ["bad_year", "row_need_school", "row_need_org"]) { assert.notEqual(P.errorText(c, false), P.ERR.unknown[0]); assert.notEqual(P.errorText(c, true), P.ERR.unknown[1]); }
  for (const [code, pair] of Object.entries(P.ERR)) { assert.equal(pair.length, 2, code); assert.ok(pair[0] && pair[1], code); }
});

test("連結不對：一句話加 BT 的信箱，沒有表單、沒有任何格子", () => {
  for (const en of [false, true]) {
    const h = P.wrongLinkHTML(en);
    assert.doesNotMatch(h, /<form|<input|<textarea|<button|<select|data-nav/);
    assert.match(h, /mailto:main@beyondtaiwannpo\.com/);
    assert.match(h, en ? /This link does not work/ : /這條連結打不開/);
    const f = P.loadFailHTML(en, false), off = P.loadFailHTML(en, true);
    assert.doesNotMatch(f + off, /<form|<input|<textarea|<button/);
    assert.match(off, en ? /offline/ : /沒有連上網路/);
  }
  // main.js：網址上沒有 token 或太短，不問資料庫；資料庫回 null 也是同一句
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.match(main, /if \(token\(\)\.length < 32\) \{ S\.view = "wrong"; render\(\); return; \}/);
  assert.match(main, /if \(!d\) \{ S\.view = "wrong"; render\(\); return; \}/);
});

test("★ 內建的六題退掉了：哪一頁都沒有那六格，也不送出去；六題的字還留著（「寫太長了」那一句用得到），一字不差", () => {
  const WANT = {
    highschool: ["高中的你是什麼樣子？那時候想成為什麼樣的人？", "What were you like in high school, and what did you want to become then?"],
    turning: ["是哪一個轉捩點，讓你走上現在這條路？", "What was the turning point that set you on your current path?"],
    hardest: ["最難的一刻是什麼？你怎麼走過來的？", "What was the hardest moment, and how did you get through it?"],
    decision: ["有哪一個決定你會再做一次？哪一個你會改？", "What's one decision you'd make again, and one you'd change?"],
    wish17: ["你希望 17 歲的時候有人告訴你什麼？", "What do you wish someone had told you at 17?"],
    first_step: ["如果一個台灣學生想走你這條路，他第一步該做什麼？", "If a Taiwanese student wanted your path, what should they do first?"],
  };
  assert.deepEqual(P.STORY_KEYS, Object.keys(WANT));
  assert.deepEqual(P.STORY, WANT);
  assert.deepEqual(Object.keys(P.blank().story), P.STORY_KEYS, "狀態裡還留著那六格（資料庫裡以前寫過的載得進來）");
  // Paul 2026-12-11：「retire them completely」。不管有沒有題目，誰都不問。
  for (const k of ["storyHTML", "aboutHTML", "contactsHTML", "bioHTML"]) assert.equal(k in P, false, k + " 拿掉了");
  for (const d of [SERVER, WITH_SETS, Object.assign({}, SERVER, { sets: [ABOUT] })]) {
    const s = P.fromServer(d);
    assert.equal(P.showsStory(s), false);
    assert.equal(s.story.turning, "A fake turning point.", "以前寫過的照舊載進狀態");
    assert.ok(!P.tabsOf(s).some(x => x.k === "story" || x.k === "about"));
    for (const en of [false, true]) {
      const h = allSteps(s, en);
      assert.doesNotMatch(h, /name="story\.|id="pf-story-|data-tab="story"|data-shows="showsStory"|A fake turning point\./);
      for (const k of P.STORY_KEYS) assert.ok(!h.includes(P.esc(WANT[k][en ? 1 : 0])), k + " 的題目不印");
    }
    // 送出去的 story 裡沒有那六個鍵（沒送的鍵資料庫不動）；在狀態裡改了也送不出去
    const out = P.toPayload(P.setField(s, "story.hardest", "A fake hard moment."), d.profile).story;
    for (const k of P.STORY_KEYS) assert.equal(k in out, false, k);
  }
  assert.deepEqual(P.storyCount(P.fromServer(SERVER)), { of: 0, n: 0 }, "題數不再把那六題算進去");
  assert.deepEqual(P.storyCount(P.fromServer(WITH_SETS)), { of: 5, n: 5 });
});

test("★ token 不出現在畫面、草稿與送出去的那一份裡，只在換語言的網址上", () => {
  const s = P.fromServer(SERVER);
  const w = P.fromServer(WITH_SETS);   // 有題目的人的每一頁也一起看
  const out = [allSteps(s, false), allSteps(s, true), allSteps(w, false), allSteps(w, true), allSteps(w, true, { errors: P.validate(P.blank()).errors, msg: "x", busy: true }),
               P.doneHTML(w, metaOf(SERVER), false), JSON.stringify(P.toPayload(w)),
               P.doneHTML(s, metaOf(SERVER), false), P.doneHTML(s, metaOf(SERVER), true), P.wrongLinkHTML(false), P.wrongLinkHTML(true), P.loadFailHTML(false, true),
               JSON.stringify(P.toPayload(s)), P.stepsHTML(2, true), P.draftKey(TOKEN), P.hashToken(TOKEN)].join("\n");
  assert.ok(!out.includes(TOKEN)); assert.ok(!out.includes(TOKEN.slice(0, 16)), "連一半都沒有");
  assert.doesNotMatch(out, /[?&]t=/, "畫面上沒有任何帶著 t= 的網址");
  // 換語言的網址：token 留著，只換 lang
  assert.equal(P.langHref(TOKEN, "en"), `?t=${TOKEN}&lang=en`); assert.equal(P.langHref(TOKEN, "zh"), `?t=${TOKEN}&lang=zh`);
  assert.equal(P.langHref(TOKEN, "whatever"), `?t=${TOKEN}&lang=zh`); assert.equal(P.langHref("", "en"), "?lang=en");
  assert.equal(P.langHref("a b&c", "en"), "?t=a%20b%26c&lang=en");
  // 草稿：鑰匙是雜湊，內容裡沒有 token
  const mem = new Map(), store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  P.draftSave(TOKEN, s, 3, "2027-01-01T00:00:00Z", store);
  assert.equal(mem.size, 1);
  for (const [k, v] of mem) { assert.ok(!k.includes(TOKEN) && !v.includes(TOKEN)); assert.match(k, /^bt\.pf\.draft\.[a-z0-9]+$/); }
  assert.notEqual(P.hashToken(TOKEN), P.hashToken(TOKEN.replace("0", "1"))); assert.equal(P.hashToken(TOKEN), P.hashToken(TOKEN));
  // main.js：token 只餵給兩支 rpc 與 langHref、草稿那三支；不印到 console、不碰 localStorage
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  const uses = main.match(/token\(\)/g).length;
  const okUses = (main.match(/p_token: token\(\)/g) || []).length + (main.match(/UI\.langHref\(token\(\)/g) || []).length + (main.match(/UI\.draft(Save|Load|Clear|Key)\(token\(\)/g) || []).length + (main.match(/token\(\)\.length < 32/g) || []).length
    + (main.match(/UI\.linkHash\(token\(\)\)/g) || []).length;   // 2027-03-08：上傳檔案的資料夾是 token 的 sha256，token 本身不出去
  assert.equal(uses, okUses, "main.js 裡每一個 token() 都是 rpc、langHref、草稿、長度檢查或算雜湊");
  // 八支，逐支點名：讀、存、存完開帳號（2027-01-25），加上 2026-12-11 學校與工作那兩題的讀與存、Facebook 那三種聯絡方式的讀與存，
  // 2027-03-09 暱稱與「怎麼認識 BT」的讀與存、照片那一格的號碼與存。多一支、少一支、換一支都要回來改這裡。
  assert.deepEqual([...main.matchAll(/supabase\.rpc\("([a-z_]+)", \{ p_token: token\(\)/g)].map(m => m[1]),
    ["rc_public_profile", "rc_public_profile_rows", "rc_public_profile_contacts", "rc_public_profile_about", "rc_public_profile_save_all",
     "rc_public_profile_photo", "rc_public_profile_account", "rc_public_photo_slot"]);
  assert.equal((main.match(/p_token: token\(\)/g) || []).length, 8);
  // 換語言的網址只帶網址上本來就有的那一條：登入的人跟資料庫要來的那一條（S.tok）不進網址。
  assert.equal((main.match(/UI\.langHref\(token\(\)/g) || []).length, 0);
  assert.equal((main.match(/UI\.langHref\(urlToken\(\)/g) || []).length, 2);
  assert.doesNotMatch(main, /S\.tok[^=]*(location|history|href|Storage|console)/);
  assert.doesNotMatch(main, /console\.[a-z]+\([^)]*token|location\.href\s*=/);
  // 2026-12-12：localStorage 只記語言，而且只有登入的人
  assert.deepEqual(main.match(/[^\n]*localStorage[^\n]*/g).map(x => x.trim().slice(0, 49)), ['if (S.self) try { localStorage.setItem("bt-lang",']);
  for (const line of main.split("\n").filter(l => /console\./.test(l))) assert.doesNotMatch(line, /token|err\)|, e\)|err\.message/, "console 只印錯誤代碼：" + line.trim());
});

test("草稿只放這個分頁（sessionStorage 的位置），存成功就清；別處存過新的就不拿舊草稿；壞掉的儲存空間不會讓頁面掛掉", () => {
  const mem = new Map(), store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  let s = P.setField(P.fromServer(SERVER), "story.hardest", "A fake hard moment.");
  P.draftSave(TOKEN, s, 4, "base-1", store);
  const d = P.draftLoad(TOKEN, "base-1", store);
  // rowsV（資料庫有沒有學校與工作那兩支新函式）不從草稿拿，main.js 載進來的時候照資料庫那一份補，跟 hasMore 一樣。
  const want = Object.assign({}, s); delete want.rowsV; delete want.over18;
  assert.equal(d.step, 4); assert.deepEqual(d.state, want);
  assert.deepEqual([d.state.education.map(r => r.id), d.state.career.map(r => r.id)], [[ID1, ID2], [ID3]], "草稿倒回來，載進來的列還帶著 id");
  assert.equal(P.draftLoad(TOKEN, "base-2", store), null, "資料庫那一份比草稿新");
  assert.equal(P.draftLoad("another-token-another-token-another", "base-1", store), null, "別條連結讀不到");
  P.draftClear(TOKEN, store);
  assert.equal(P.draftLoad(TOKEN, "base-1", store), null); assert.equal(mem.size, 0);
  // 草稿被亂改過：多出來的鍵不進狀態、步數不對回第一步
  mem.set(P.draftKey(TOKEN), JSON.stringify({ state: { name_en: "X", evil: "y", adult: true, share_story: "yes", education: "nope", career: [null] }, step: 99, base: "b" }));
  const odd = P.draftLoad(TOKEN, "b", store);
  assert.equal(odd.step, 1); assert.equal(odd.state.evil, undefined); assert.equal(odd.state.adult, undefined); assert.equal(odd.state.share_story, false);
  assert.deepEqual(odd.state.education, []); assert.equal(odd.state.career.length, 1);
  mem.set(P.draftKey(TOKEN), "{not json");
  assert.equal(P.draftLoad(TOKEN, "b", store), null);
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.equal(P.draftLoad(TOKEN, "b", broken), null);
  assert.doesNotThrow(() => P.draftSave(TOKEN, s, 1, "b", broken)); assert.doesNotThrow(() => P.draftClear(TOKEN, broken));
  assert.doesNotThrow(() => P.draftSave(TOKEN, s, 1, "b"), "node 底下沒有 sessionStorage 也不會掛");
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.match(main, /UI\.draftClear\(token\(\)\)/); assert.ok(main.indexOf("UI.draftClear(token())") > main.indexOf("rc_public_profile_save"), "存成功之後才清");
});

test("每一頁最上面那一塊（2026-12-11 晚上 Paul 換掉）：標題、兩段開頭；登入那一塊也拿掉了；你好、BT 是誰、上次存的、你會在哪一場都拿掉了", () => {
  const s = P.fromServer(WITH_SETS);
  const zh = P.formHTML(s, { step: 1, en: false, meta: metaOf(SERVER) }), en = P.formHTML(s, { step: 1, en: true, meta: metaOf(SERVER) });
  assert.match(zh, /<header class="pf-hero">\s*<p class="pf-eyebrow">Beyond Taiwan<\/p>\s*<h1>感謝您願意成為 BT 的一份子。<\/h1>/); assert.match(en, /<h1>Thank you for being part of BT\.<\/h1>/);
  assert.match(zh, /<p>以下是一份簡短的問卷，目的是讓 BT 的成員更認識您。我們越了解您走過的歷程，越能為學生媒合走過相同道路的前輩。<\/p>/);
  assert.match(zh, /<p class="pf-thanks">再次感謝您願意花時間填寫此問卷，您的寶貴時間與分享對我們來說意義重大。<\/p>/);
  // 2026-12-11 深夜 Paul：登入那一塊拿掉，改到最後一頁最下面
  assert.doesNotMatch(zh + en, /此連結還包含|pf-login-btn|href="\.\.\/app\//);
  assert.doesNotMatch(zh + en, /你好|Hello|非營利組織|non-profit|大概花 10 分鐘|你會在「|You are speaking at|你上次是|You last saved|pf-hello|pf-ev|pf-again/);
  // ★ 那一塊在分頁那一排上面，每一個分頁都有，一頁只有一塊
  const alum = Object.assign(P.fromServer(WITH_SETS), { alumni: { state: "none" } });
  for (const [state, n] of [[s, 2], [alum, 3], [P.fromServer(SERVER), 1]]) for (let step = 1; step <= n; step++) {
    const h = P.formHTML(state, { step, en: false, meta: metaOf(SERVER) });
    assert.equal((h.match(/class="pf-hero"/g) || []).length, 1, `第 ${step} 頁`);
    assert.ok(h.indexOf('class="pf-hero"') < h.indexOf('class="pf-tabs"') && h.indexOf('class="pf-tabs"') < h.indexOf('id="pf-form"'), "最上面、分頁、表單");
  }
  // 台灣已經是隔天、UTC 還在前一天的時間，印的是台灣那一天
  assert.equal(P.dateText("2027-01-02T16:30:00Z", false), "2027 年 1 月 3 日（日）"); assert.equal(P.dateText("2027-01-02T16:30:00Z", true), "Sunday, 3 January 2027");
  assert.equal(P.dateText(null, true), ""); assert.equal(P.dateText("nope", false), "");
  // 過去的場次不說「會」；沒有日期就不印日期；沒有活動就沒有那一句
  assert.deepEqual(P.eventLines(SERVER.events, true, "2027-02-01T00:00:00Z"), ["You spoke at Winter Camp (fake) on Sunday, 3 January 2027."]);
  assert.deepEqual(P.eventLines([{ title_zh: "", title_en: "Info Session (fake)", starts_at: null }], false, NOW), ["你會在「Info Session (fake)」分享。"]);
  assert.deepEqual(P.eventLines([], true, NOW), []); assert.deepEqual(P.eventLines(undefined, true, NOW), []);
  // 登入的人只看標題：開頭三段與登入那一顆都不畫（最上面那一行已經說他登入了）
  const self = P.formHTML(s, { step: 1, en: false, meta: Object.assign(metaOf(SERVER), { self: true }) });
  assert.match(self, /<h1>感謝您願意成為 BT 的一份子。<\/h1>/); assert.doesNotMatch(self, /以下是一份簡短的問卷|pf-login|再次感謝/);
  // ★「關於我」那一頁整個拿掉了（Paul：「delete 關於我」）：名字、現在、所在地、介紹、聯絡方式那幾格與兩個意願的勾，哪一頁都不畫。
  // 要問就在題目裡加一格、選「寫回名單」：名字、email、介紹在 ABOUT 那一套裡，帶著名單上現在的值。
  const pages = allSteps(s, false) + allSteps(s, true) + allSteps(alum, false) + allSteps(P.fromServer(SERVER), false) + allSteps(P.fromServer(SERVER), true);
  assert.doesNotMatch(pages, /name="(name_en|name_zh|city|country|job_title|job_org|field|bio|offer_speak|offer_mentor)"|name="contacts\.|class="pf-l"|id="pf-bio|data-tab="about"|data-shows="showsAbout"|關於我|About me/);
  assert.doesNotMatch(pages, /Madison|Engineer|Example Corp|Robotics|\+1 608 555 0100/, "沒有題目連過去的那幾格（城市、職稱、電話）不印，值留在狀態裡照原樣送回去");
  assert.match(zh, new RegExp(`data-fxq="${QN}" data-fxbox="0"[^>]* value="測試講者"`)); assert.match(zh, new RegExp(`data-fxq="${QN}" data-fxbox="1"[^>]* value="Test Speaker"`));
  assert.match(zh, new RegExp(`data-fxq="${QE}"[^>]* value="speaker@example\\.com"`)); assert.match(zh, new RegExp(`data-fxq="${QB}"[^>]*>A short bio\\.</textarea>`));
  const kept = P.toPayload(s, WITH_SETS.profile);
  assert.deepEqual(kept.profile, { city: "Madison", country: "USA", job_title: "Engineer", job_org: "Example Corp", field: "Robotics", bio: "A short bio." });
  assert.equal(kept.contacts.phone, "+1 608 555 0100");
  assert.doesNotMatch(pages, /type="file"/, "這一頁不收檔案");
  // 照片那一塊也跟著「關於我」拿掉了：有沒有照片都不畫、不講
  assert.doesNotMatch(pages + P.formHTML(s, { step: 1, en: true, meta: { photo_url: "https://example.com/p.jpg" } }), /<img|BT added this photo|沒辦法上傳照片|cannot take photo uploads/);
  // 資料庫裡的字先逃脫再印（名字在招呼裡、介紹在連過去的那一題裡）
  const evil = P.fromServer(Object.assign({}, WITH_SETS, { person: { name_en: '<img src=x onerror="1">' }, profile: { bio: "</textarea><script>", job_org: '"><i>evil', story: { why_bt: '"><i>evil' } }, contacts: {} }));
  const eh = allSteps(evil, true);
  assert.doesNotMatch(eh, /<img src=x|<script>|"><i>evil/); assert.match(eh, /&quot;&gt;&lt;i&gt;evil/); assert.match(eh, /&lt;\/textarea&gt;&lt;script&gt;/);
});

test("分頁：一套題目一頁，每一頁都有儲存，沒有上一步下一步；沒有題目的人只有一頁、沒有儲存；「學經歷」「關於我」都拿掉了", () => {
  const s = P.fromServer(WITH_SETS);
  assert.deepEqual(P.tabsOf(s).map(x => x.k), ["set", "set"]);
  for (const en of [false, true]) {
    for (let step = 1; step <= 2; step++) {
      const h = P.formHTML(s, { step, en, meta: metaOf(SERVER) });
      assert.equal((h.match(/aria-current="page"/g) || []).length, 1); assert.match(h, new RegExp(`data-go="${step}" data-tab="set" aria-current="page"`));
      assert.equal((h.match(/data-go="/g) || []).length, 2, "兩個分頁都點得到");
      assert.equal((h.match(/<h2 /g) || []).length, 1, "一次只有一頁");
      assert.doesNotMatch(h, /data-nav="back"|data-nav="next"|Step \d of|第 \d 步/); assert.equal((h.match(/data-nav="save"/g) || []).length, 1, "每一頁都有儲存");
      // 一般的題目不再寫會出現在哪裡（2026-12-11 晚上 Paul：全部刪掉）；給講者的那一套照舊有一行（答案會公開在活動頁上）
      assert.ok((h.match(/data-shows="/g) || []).length <= 1 && !/data-shows="(?!showsSpeaker")/.test(h));
      // 拿連結的人一頁一頁往下存：不是最後一頁的那顆鈕寫著接著是哪一頁
      assert.equal(/Save and continue to |儲存，接著填「/.test(h), step < 2);
      // 每一個有 id 的 input 與 textarea 都有對得上的 label（一題好幾格的，後面幾格沒有 id，用 aria-label）
      for (const m of h.matchAll(/<(?:input|textarea)[^>]* id="([^"]+)"|<(?:input|textarea) id="([^"]+)"/g)) { const id = m[1] || m[2]; assert.ok(h.includes(`for="${id}"`), `${id} 沒有 label`); }
      assert.doesNotMatch(h, /[—–]/, "不用破折號"); assert.doesNotMatch(h, /undefined|\{\w+\}|NaN/);
      // 題目是那一套的語言（這幾套是中文的），所以英文版只看題目以外的地方
      if (en) assert.doesNotMatch(h.replace(/<div class="fx-form[\s\S]*?<div class="pf-save">/, "").replace(/測試講者|寒假探索營（假）/g, ""), /[一-鿿]/, `英文版第 ${step} 頁沒有漏翻的中文`);
    }
  }
  assert.match(P.formHTML(s, { step: 1, en: true }), /data-nav="save">Save and continue to Speaker questions</);
  assert.match(P.formHTML(s, { step: 1, en: false }), /data-nav="save">儲存，接著填「講者的題目」</);
  assert.match(P.formHTML(s, { step: 2, en: true }), /data-nav="save">Save</);
  // 登入的人改哪一頁存哪一頁：每一頁都是單純的「儲存」，存完留在原地、講一句
  for (let step = 1; step <= 2; step++) assert.match(P.formHTML(s, { step, en: true, meta: { self: true } }), /data-nav="save">Save</);
  assert.match(P.formHTML(s, { step: 1, en: true, ok: "Saved." }), /<div class="pf-ok" role="status">Saved\.<\/div>/);
  assert.match(P.formHTML(s, { step: 2, en: true, busy: true }), /data-nav="save" disabled>Saving…/);
  // ★ 一套題目都沒有的人（也不是校友或幹部）：只有一頁，講一句「現在沒有要填的」加 BT 的信箱。沒有儲存、沒有任何格子、沒有「按了儲存才算數」那一句。
  const none = P.fromServer(SERVER);
  assert.deepEqual(P.tabsOf(none), [{ k: "empty" }]); assert.deepEqual(P.tabsOf(P.blank()), [{ k: "empty" }]); assert.deepEqual(P.tabsOf(null), [{ k: "empty" }]);
  for (const en of [false, true]) {
    const h = P.formHTML(none, { step: 1, en, meta: metaOf(SERVER) });
    assert.match(h, /data-go="1" data-tab="empty" aria-current="page"/); assert.equal((h.match(/data-go="/g) || []).length, 1);
    assert.match(h, en ? /<h2 id="pf-h" tabindex="-1">Your details with BT<\/h2>/ : /<h2 id="pf-h" tabindex="-1">你在 BT 的資料<\/h2>/);
    assert.ok(h.includes(`<p class="pf-lead">${P.esc(P.t("emptyNote", en)).replace(P.MAIL, `<a href="mailto:${P.MAIL}">${P.MAIL}</a>`)}</p>`), "emptyNote 那一句，信箱點得下去");
    assert.match(h, en ? /There is nothing for you to fill in right now\./ : /現在沒有要請你填的東西。/);
    assert.doesNotMatch(h, /data-nav="save"|<input|<textarea|<select|name="adult"|pf-keep|data-shows=/);
    if (en) assert.doesNotMatch(h.replace(/測試講者|寒假探索營（假）/g, ""), /[一-鿿]/);
  }
  // 2026-12-11：「學經歷」那一頁拿掉了（Paul 選「整頁拿掉」）。SERVER 帶著一所高中、兩筆學歷、一筆經歷，哪一頁都不畫它們：
  // 沒有那個分頁、沒有那四串的格子、沒有「加一筆」「拿掉這一筆」、沒有高中的建議清單，載進來的學校與公司的名字也不印。
  const pages = allSteps(s, false) + allSteps(s, true) + allSteps(none, false) + allSteps(none, true);
  assert.doesNotMatch(pages, /data-tab="(background|about|story)"|學經歷|Background|showsBackground/);
  assert.doesNotMatch(pages, /name="(school|education|career|middle|high)[".]|data-add=|data-del=|pf-row|pf-del|list="pf-schools"|<fieldset/);
  assert.doesNotMatch(pages, /Example Senior High School|Example University|Example Institute|Old Example Ltd/);
  assert.doesNotMatch(pages, new RegExp(ID1 + "|" + ID2 + "|" + ID3), "列的 id 不印在畫面上，留在狀態裡");
  for (const k of ["s_background", "showsBackground"]) assert.equal(k in P.TX, false, k);
  // 自我介紹那一格（600 字、有字數）跟著「關於我」拿掉了；字數那一支小函式還在
  assert.doesNotMatch(pages, /id="pf-bio|pf-bio-c|BT uses it to match you with students/);
  assert.equal(P.countText("字字字", 600), "3 / 600");
  // 頁數亂給也不會壞
  assert.match(P.formHTML(s, { step: 99, en: false }), /data-go="2" data-tab="set" aria-current="page"/); assert.match(P.formHTML(s, {}), /data-go="1" data-tab="set" aria-current="page"/);
  assert.match(P.formHTML(s, { step: -3, en: false }), /data-go="1" data-tab="set" aria-current="page"/); assert.match(P.formHTML(none, { step: 99 }), /data-go="1" data-tab="empty" aria-current="page"/);
  // main.js：沒有上一步下一步了；換分頁不檢查也不存。那四串的按鈕與高中名冊也不在了
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(main, /function next\(|dataset\.nav === "back"/);
  assert.doesNotMatch(main, /nextJoin|dataset\.nav === "next"/);
  assert.doesNotMatch(main.replace(/^\s*\/\/.*$/gm, ""), /dataset\.add|dataset\.del|data-add|data-del|UI\.addRow|UI\.removeRow|schools\.json|pf-schools/);
  // 樣式也跟著拿掉了（留著的那一句是註解）
  assert.doesNotMatch(readFileSync(new URL("../profile/index.html", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""), /\.pf-rows?\b|\.pf-del\b|\.pf-empty\b/);
});

test("存好之後：說存了什麼、連結到哪一天、一顆回去改的按鈕", () => {
  const s = P.fromServer(SERVER);
  const zh = P.doneHTML(s, metaOf(SERVER), false), en = P.doneHTML(s, metaOf(SERVER), true);
  assert.match(zh, /存好了，謝謝你。/); assert.match(en, /Saved\. Thank you\./);
  // 2026-12-11 稍晚：內建的六題不算了。沒有題目的人是 0 題裡寫了 0 題；有題目的照題目算（WITH_SETS 兩套共五題，都有值）。
  assert.match(zh, /名字：測試講者 \/ Test Speaker/); assert.match(zh, /故事：0 題裡寫了 0 題/);
  assert.match(en, /Story questions answered: 0 of 0/);
  const ws = P.fromServer(WITH_SETS); ws.answers[QW] = "";
  assert.match(P.doneHTML(ws, metaOf(SERVER), false), /故事：5 題裡寫了 4 題/); assert.match(P.doneHTML(ws, metaOf(SERVER), true), /Story questions answered: 4 of 5/);
  // 2026-12-11：學校幾所、工作幾筆那兩行，表單裡有那兩題才印（test/profile-rows.test.mjs）。SERVER 沒有題目，載進來的兩筆學歷、一筆經歷不算進去。
  assert.doesNotMatch(zh + en, /學歷：|以前的工作：|學校：|工作：|Education entries|Past roles|Schools:|Jobs:/);
  // 五個旗標裡是 true 的每一個都列出來（P.flagsOut）：SERVER 是「願意分享」與「可以引用」，另外三個沒有就不列
  assert.match(zh, /<p>你勾了這幾項：<\/p><ul class="pf-sum"><li>BT 可以引用我寫的故事<\/li><li>我願意在 BT 的活動分享<\/li><\/ul>/);
  assert.match(en, /<p>You ticked:<\/p><ul class="pf-sum"><li>BT may quote my story answers<\/li><li>I am open to speaking at a BT event<\/li><\/ul>/);
  assert.doesNotMatch(zh, /BT 可以公開我的名字|BT 之後可以再聯絡我|我願意當學生的 mentor/);
  // 有同意那幾題的人照畫面上勾的列：取消「願意分享」、勾「可以公開」
  const cs = P.fromServer(Object.assign({}, SERVER, { sets: [CONSENT_SET] })); cs.answers[C1] = ""; cs.answers[C2] = "yes";
  const cd = P.doneHTML(cs, metaOf(SERVER), false);
  assert.match(cd, /<li>BT 可以公開我的名字、照片跟職稱<\/li><li>BT 可以引用我寫的故事<\/li><\/ul>/); assert.doesNotMatch(cd, /我願意在 BT 的活動分享/);
  assert.match(zh, /這條連結到台灣時間 2027 年 4 月 3 日（六）之前都打得開/); assert.match(en, /keeps working until Saturday, 3 April 2027 \(Taiwan time\)/);
  assert.match(zh, /data-nav="edit">回去修改/); assert.match(en, /data-nav="edit">Go back and edit/);
  assert.doesNotMatch(zh + en, /<input|<textarea|[—–]|undefined/);
  const none = P.doneHTML(Object.assign(P.blank(), { name_en: "Test Guest" }), {}, true);
  assert.doesNotMatch(none, /You ticked|five boxes/); assert.match(none, /just open this same link again/);
});

test("每一句都有中英兩版，沒有破折號與 emoji；用「你」不用「您」", () => {
  const pairs = [...Object.entries(P.TX), ...Object.entries(P.ERR), ...Object.entries(P.LABEL), ...Object.entries(P.STORY)];
  for (const [k, pair] of pairs) {
    assert.equal(pair.length, 2, k); assert.ok(pair[0] !== "" && pair[1] !== "", k + " 兩版都要有字");
    assert.doesNotMatch(pair[0] + pair[1], /[—–]|\p{Extended_Pictographic}/u, k);
    assert.doesNotMatch(pair[1], /[一-鿿]/, k + " 的英文版裡有中文"); if (!["title", "intro1", "intro2", "intro3"].includes(k)) assert.doesNotMatch(pair[0], /您/, k); // 最上面那一塊是 Paul 親手寫的，用「您」
  }
  for (const [k, [zh, en]] of Object.entries(P.CONSENT)) { assert.equal(zh.length, 2, k); assert.equal(en.length, 2, k); assert.doesNotMatch(zh.join("") + en.join(""), /[—–]|您|\p{Extended_Pictographic}/u, k); }
  assert.deepEqual(Object.keys(P.CONSENT), P.FLAGS);
  // 用到的每一個字串鍵都真的存在（t() 對不到會印空字串，畫面上就少一句）
  const src = readFileSync(new URL("../profile/src/ui.js", import.meta.url), "utf8"), main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  for (const m of (src + main).matchAll(/\bt\("([a-zA-Z_]+)",/g)) assert.ok(P.TX[m[1]], "TX 裡沒有 " + m[1]);
  for (const k of P.STEPS) assert.ok(P.TX["s_" + k], k);
  for (const k of ["saving", "save", "loadOffline", "loadFail", "evPast", "evNext"]) assert.ok(P.TX[k], k);
  // 2026-12-11：「學經歷」那一頁的字跟著那一頁拿掉了，不留沒人用的句子
  for (const k of ["eduLead", "eduLead2", "eduH", "middleH", "highH", "careerH", "eduRow", "careerRow", "eduDel", "careerDel", "eduAdd", "careerAdd", "eduEmpty", "middleEmpty", "highEmpty", "careerEmpty", "eduYearHint", "careerYearHint", "enrolled", "majorHint", "del", "rowsMax"]) assert.equal(k in P.TX, false, k);
  assert.deepEqual(Object.keys(P.LABEL).filter(k => /^(education|career|middle|high)\./.test(k)), []);
});

test("HTML 外殼：noindex、no-referrer、拿連結的人預設中文、站台的頂欄只有登入的人才載、沒有上傳、有點擊回饋與 reduced-motion", () => {
  const html = readFileSync(new URL("../profile/index.html", import.meta.url), "utf8"), live = html.replace(/<!--[\s\S]*?-->/g, "");
  assert.match(live, /<meta name="robots" content="noindex">/);
  assert.match(live, /<meta name="referrer" content="no-referrer">/);
  assert.match(live, /<html lang="zh-Hant">/);
  assert.match(live, /setAttribute\("data-lang", q === "en" \? "en" : "zh"\)/, "預設中文，只有 ?lang=en 才是英文（不看瀏覽器語言）");
  assert.match(live, /<a class="lang" id="lang" href="\?lang=en"/, "看得到的換語言按鈕");
  assert.match(live, /<script type="module" src="\.\/src\/main\.js"><\/script>/);
  assert.match(live, /<a class="home" href="\.\.\/" aria-label="Beyond Taiwan 首頁">/);
  assert.match(live, /href="\.\.\/privacy\/"/); assert.match(live, /main@beyondtaiwannpo\.com/);
  assert.doesNotMatch(live, /<script[^>]*(nav|rail|auth|forms)\.js/, "不直接載站內選單");
  const mainSrc = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(mainSrc, /^import .*(nav|auth)\.js/m, "頂欄與帳號是登入之後才動態載的，拿連結的人不會載到");
  assert.doesNotMatch(live, /type="file"|<form/);
  assert.match(live, /if \(!q && !p\.get\("t"\) && !p\.get\("j"\)\) try \{ q = localStorage\.getItem\("bt-lang"\)/, "記著的語言只給登入的人用");
  assert.equal(live.match(/localStorage/g).length, 1);
  assert.match(live, /點下去要有回饋/); assert.match(live, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(live, /\.pf-f input\[type=text\][^{]*\{[^}]*font-size:16px/, "格子的字 16px，iOS 才不會放大畫面");
  assert.match(live, /overflow-x:clip/);
  // 外部資源只有 Google Fonts（跟回饋表同一行）；沒有別的 CDN
  const ext = [...live.matchAll(/(?:href|src)="(https?:\/\/[^"]+)"/g)].map(m => new URL(m[1]).host);
  assert.deepEqual([...new Set(ext)].sort(), ["fonts.googleapis.com", "fonts.gstatic.com"]);
  const fb = readFileSync(new URL("../feedback/index.html", import.meta.url), "utf8");
  const fonts = h => h.match(/https:\/\/fonts\.googleapis\.com\/css2[^"]+/)[0];
  assert.equal(fonts(live), fonts(fb), "字體跟回饋表要的一模一樣");
  // ui.js 只 import 表單引擎（2027-01-26，一套故事題用它畫；純函式，node 底下照樣測得了）；main.js 只 import 共用的連線與 ui.js
  const ui = readFileSync(new URL("../profile/src/ui.js", import.meta.url), "utf8"), main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.deepEqual([...ui.matchAll(/^\s*import .* from "([^"]+)";$/gm)].map(m => m[1]), ["../../shared/forms.js", "./record.js"]);
  assert.deepEqual([...main.matchAll(/^import .* from "([^"]+)";$/gm)].map(m => m[1]), ["../../shared/supabase.js", "./ui.js", "./join.js", "./record.js", "./tour.js"]);   // 2026-12-11：公開連結那一步（?j=）在 join.js，同一個資料夾
  assert.match(main, /supabase\.rpc\("rc_public_profile", \{ p_token: token\(\) \}\)/);
  assert.match(main, /supabase\.rpc\("rc_public_profile_save_all", \{ p_token: token\(\), p: UI\.savePayload\(S\.form, S\.data && S\.data\.profile\) \}\)/);
});
