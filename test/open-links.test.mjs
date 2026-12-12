// 公開連結（2026-12-11，遷移檔 2027-03-07-open-links.sql）：名單上還沒有的人自己把自己加進名單。
// Paul：「I'm building the link for entire stranger that can build a new person in the databases. So yeah, build that.」
// 這裡測前端那一半：/profile/?j=… 那一步（profile/src/join.js）與後台名單頁的「公開連結」分頁（admin/records/src/ui.js）。資料全是假的。
// 資料庫那一半（誰叫得動、email 在不在名單上回的都一樣、未滿 18 歲不開連結不寄信、收滿與撤銷）在 scripts/db/smoke.sh 的 2027-03-07 那一段。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as J from "../profile/src/join.js";
import * as U from "../profile/src/ui.js";
import * as R from "../admin/records/src/ui.js";
import { STRINGS } from "../admin/records/src/strings.js";

const TOK = "0123456789abcdef0123456789abcdef";
const QA = { id: "a1", ord: 1, key: "nm", type: "short", label: "名字（假題）", required: true, options: [], logic: [],
  config: { to: "name_zh", box: { need: true }, placeholder: "中文", extra: [{ placeholder: "English", to: "name_en" }] } };
const QC = { id: "a2", ord: 2, key: "ct", type: "short", label: "聯絡方式（假題）", required: true, options: [], logic: [],
  config: { placeholder: "email", to: "contacts.email", extra: [{ placeholder: "LINE", to: "contacts.line" }, { placeholder: "照片", kind: "file", to: "photo", need: true }] } };
const QF = { id: "a3", ord: 3, key: "fl", type: "file", label: "整題上傳（假題）", required: true, options: [], config: {}, logic: [] };
const QE = { id: "a4", ord: 4, key: "em", type: "email", label: "只問 email（假題）", required: true, options: [], config: { to: "contacts.email" }, logic: [] };
const QL = { id: "b1", ord: 1, key: "st", type: "long", label: "故事（假題）", required: true, options: [], config: {}, logic: [] };
const set = (id, title, labels, questions) => ({ id, title, intro: "", lang: "zh", for_labels: labels, questions });
const FORM = { state: "open", lang: "zh", sets: [set("s2", "講者的題目（假）", ["speaker"], [QL]), set("s1", "關於你（假）", ["everyone"], [QA, QC, QF])] };
const fillIn = (s, o) => Object.entries(o).reduce((x, [k, v]) => U.setField(x, k, v), s);

test("連結上的碼要是 32 個十六進位的字；換語言的網址帶著同一條", () => {
  assert.equal(J.looksLikeToken(TOK), true);
  for (const bad of ["", "abc", TOK + "0", TOK.slice(0, 31) + "z", null]) assert.equal(J.looksLikeToken(bad), false, String(bad));
  assert.equal(J.langHref(TOK, "en"), `?j=${TOK}&lang=en`);
  assert.equal(J.langHref(TOK, "xx"), `?j=${TOK}&lang=zh`);
});

test("★ 公開連結就是個人連結那一頁：問名字的那一套排第一頁，最上面是滿 18 歲了沒與登入用的 email", () => {
  const s = U.joinState(FORM), h = U.formHTML(s, { step: 1 });
  assert.match(h, /class="pf-hero"/); assert.match(h, /名字（假題）/);
  assert.match(h, /你滿 18 歲了嗎？/); assert.match(h, /不會拿去做別的事/);
  assert.match(h, /登入用的 email/); assert.match(h, /只用來登入 BT 網站/);
  assert.match(h, /data-nav="next"/, "前面幾頁只往下一頁，不存"); assert.doesNotMatch(h, /data-nav="save"|name="agree"/);
  const last = U.formHTML(s, { step: 2 });
  assert.match(last, /故事（假題）/); assert.match(last, /name="agree"/); assert.match(last, /data-nav="send"/); assert.doesNotMatch(last, /name="age"/);
});

test("★ email 只問一次、檔案不收：題目裡連到 email 的格子與上傳的格子不畫，也不擋必填", () => {
  let s = U.joinState(FORM);
  const h = U.formHTML(s, { step: 1 });
  assert.equal((h.match(/type="email"/g) || []).length, 1); assert.doesNotMatch(h, /type="file"|整題上傳/);
  assert.match(h, /LINE/); assert.match(U.formHTML(s, { step: 2 }), /照片與檔案等你登入之後再放/);
  s = fillIn(s, { age: "yes", "contacts.email": "fake@example.com", agree: true });
  s.answers.a1 = [["測試的人", ""]]; s.answers.b1 = "一段故事";
  s = U.readSet({ querySelector: () => null }, s);
  assert.equal(s.answers.a2[0][0], "fake@example.com", "題目裡的那一格跟著走");
  assert.deepEqual(U.validate(s, null).errors, {});
  const only = U.joinState({ sets: [set("s1", "x", ["everyone"], [QA, QE])] });
  assert.doesNotMatch(U.formHTML(only, { step: 1 }), /只問 email（假題）/, "整題就是 email 的那一題不印");
});

test("★ 送之前的檢查：滿 18 歲了沒、email、名字、同意都要有；前面幾頁不看後面的", () => {
  const s = U.joinState(FORM), all = U.validate(s, null).errors;
  assert.equal(all.age, "need_age"); assert.equal(all["contacts.email"], "need_email"); assert.equal(all.agree, "need_agree"); assert.ok(all["ans.a1"]); assert.ok(all["ans.b1"]);
  const one = U.validate(s, 1).errors;
  assert.equal(one.agree, undefined); assert.equal(one["ans.b1"], undefined); assert.equal(one.age, "need_age");
  // 只差同意的時候停在最後一頁（2026-12-11 在瀏覽器裡抓到：原本跳回第一頁，看不到是哪裡沒勾）
  let f = fillIn(s, { age: "yes", "contacts.email": "fake@example.com" }); f.answers.a1 = [["測試的人", ""]]; f.answers.b1 = "一段";
  f = U.readSet({ querySelector: () => null }, f);
  assert.deepEqual(U.validate(f, null), { ok: false, errors: { agree: "need_agree" }, step: 2 });
  assert.equal(U.validate(U.setField(s, "contacts.email", "nope"), 1).errors["contacts.email"], "bad_email");
});

test("★ 未滿 18 歲：題目收起來，只問名字、email、學校、畢業年；送的那一包沒有任何答案", () => {
  const y = new Date().getFullYear();
  let s = U.joinState(FORM); s.answers.b1 = "打到一半的故事";
  s = fillIn(s, { age: "no", "contacts.email": " kid@example.com ", name_zh: "假學生", kid_school: "假的高中", kid_year: String(y + 2), agree: true });
  const h = U.formHTML(s, { step: 1 });
  for (const n of ['name="name_zh"', 'name="kid_school"', 'name="kid_year"', 'name="agree"', 'data-nav="send"']) assert.ok(h.includes(n), n);
  assert.doesNotMatch(h, /假題|data-go=/);
  assert.deepEqual(U.validate(s, null).errors, {});
  assert.deepEqual(U.joinPayload(s, true), { name_zh: "假學生", name_en: "", email: "kid@example.com", adult: false, agree: true, lang: "en", school: "假的高中", grad_year: String(y + 2) });
  for (const bad of [String(y - 1), String(y + 8), "28", ""]) assert.equal(U.validate(U.setField(s, "kid_year", bad), null).errors.kid_year, "bad_grad_year", bad);
  assert.match(U.formHTML(s, { step: 1, errors: { kid_year: "bad_grad_year" } }), new RegExp(`${y} 到 ${y + 7} 之間`));
});

test("★ 滿 18 歲送的那一包：答案跟個人連結存的同一個形狀", () => {
  let s = fillIn(U.joinState(FORM), { age: "yes", "contacts.email": "fake@example.com", agree: true });
  s.answers.a1 = [["測試的人", "Fake"]]; s.answers.b1 = "一段故事";
  s = U.readSet({ querySelector: () => null }, s);
  const p = U.joinPayload(s, false);
  assert.equal(p.name_zh, "測試的人"); assert.equal(p.name_en, "Fake"); assert.equal(p.adult, true);
  assert.equal(p.answers.profile.story.st, "一段故事"); assert.equal(p.answers.profile.adult, true); assert.equal(p.school, undefined);
});

test("沒有任何題目的公開連結：還是收得了人（名字由固定的格子問）", () => {
  const s = U.joinState({ sets: [] }), h = U.formHTML(s, { step: 1 });
  for (const n of ['name="age"', 'name="contacts.email"', 'name="name_zh"', 'name="name_en"', 'data-nav="send"']) assert.ok(h.includes(n), n);
  assert.equal(U.validate(s, null).errors.name_en, "need_name");
});

test("★ 個人連結：拿連結的人也問這兩題；要滿 18 歲的那幾種人選「還沒」就擋下來，其他人照填但不公開；登入的人不問", () => {
  const base = U.fromServer({ person: { name_zh: "甲" }, contacts: { email: "a@example.com" }, need_adult: false, profile: { share_profile: true }, sets: [set("s1", "x", ["everyone"], [QA, QC])] });
  const ask = U.setField({ ...base, ask: true }, "age", "no"), h = U.formHTML(ask, { step: 1 });
  assert.match(h, /name="age"/); assert.match(h, /value="a@example\.com"/); assert.match(h, /data-nav="save"/);
  assert.equal(U.validate(ask).errors.age, undefined); assert.equal(U.flagsOut(ask).share_profile, false);
  assert.equal(U.validate({ ...ask, needAdult: true }).errors.age, "under_18");
  assert.equal(U.flagsOut(U.setField(ask, "age", "yes")).share_profile, true);
  assert.equal((U.formHTML({ ...ask, needAdult: true }, { step: 1 }).match(/name="adult"/g) || []).length, 0, "不問兩次");
  assert.doesNotMatch(U.formHTML(base, { step: 1 }), /name="age"|登入用的 email/);
});

test("資料庫丟回來的錯誤對到哪一格；連結不能用不屬於哪一格", () => {
  assert.deepEqual(J.parseError({ message: "bad_email" }), { code: "bad_email", field: "contacts.email", error: "bad_email" });
  assert.equal(J.parseError({ message: "need_school" }).field, "kid_school");
  for (const c of ["closed_link", "too_many"]) assert.deepEqual(J.parseError({ message: c }), { code: c, field: "", error: "" });
  assert.equal(J.parseError(new Error("Failed to fetch")).code, "network");
  assert.equal(J.parseError({ message: "duplicate key value violates…" }).code, "unknown");
});

test("★ 送出之後的畫面不講那個 email 原本在不在名單上：滿 18 歲請收信，未滿 18 歲收到了", () => {
  const a = J.sentHTML(true, "fake@example.com", false), k = J.sentHTML(false, "fake@example.com", false);
  assert.match(a, /寄了一封信/); assert.match(a, /fake@example\.com/);
  assert.match(k, /收到了，謝謝你/); assert.doesNotMatch(k, /fake@example\.com/);
  for (const h of [a, k, J.sentHTML(true, "x@example.com", true), J.closedHTML(false), J.closedHTML(true)]) assert.doesNotMatch(h, /名單上已經|already on (the|our) list|已經有你/);
  assert.doesNotMatch(J.sentHTML(true, '<b>@x.co', false), /<b>@/);
});

test("每一句字中英都有，沒有破折號", () => {
  for (const [k, v] of Object.entries(J.STR)) {
    assert.equal(v.length, 2, k); assert.ok(v[0] && v[1], k);
    assert.doesNotMatch(v[0] + v[1], /[—–]/, k);
  }
  for (const k of Object.keys(STRINGS).filter(k => k.startsWith("open.") || ["msg.openMade", "msg.openRevoked", "err.open", "err.seen", "says.noOpen", "says.badDays", "says.badMax"].includes(k))) {
    assert.ok(STRINGS[k].zh && STRINGS[k].en, k); assert.doesNotMatch(STRINGS[k].zh + STRINGS[k].en, /[—–]/, k);
  }
});

test("個人連結那一頁把路讓給公開連結：網址上有 ?j= 才走，同時有 ?t= 照個人連結走", () => {
  const src = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.match(src, /const joinToken = \(\) => \(urlToken\(\) \? "" : /);
  assert.match(src, /if \(joinToken\(\)\) bootJoin\(\);/);
  assert.match(src, /if \(joinToken\(\)\) \{\s*sync\(\);/, "換語言的時候不能把 ?j= 從網址上洗掉");
  // 那一步的碼只送給資料庫那兩支，不進儲存空間、不印出來。
  const j = readFileSync(new URL("../profile/src/join.js", import.meta.url), "utf8");
  assert.doesNotMatch(j, /localStorage|sessionStorage|console\./);
});

// ── 後台 ─────────────────────────────────────────────────────────────────
R.setLang("zh");
const NOW = Date.parse("2026-12-11T00:00:00Z");
const L1 = { id: "aaaaaaaa-0000-4000-8000-0000000000a1", token: TOK, title: "假的講座講者", label: "speaker", set_ids: null, lang: "en", created_at: "2026-12-10T00:00:00Z", expires_at: "2099-01-01T00:00:00Z", revoked_at: null, max_uses: 50, uses: 2, live: true };
const S0 = {
  busy: false, boot: { can_manage: true, forms: [
    { id: "ffffffff-0000-4000-8000-000000000001", kind: "profile", status: "open", title: "每個人的題目（假）", for_labels: ["everyone"] },
    { id: "ffffffff-0000-4000-8000-000000000002", kind: "profile", status: "open", title: "講者的題目（假）", for_labels: ["speaker"] },
    { id: "ffffffff-0000-4000-8000-000000000003", kind: "profile", status: "closed", title: "關著的（假）", for_labels: [] },
    { id: "ffffffff-0000-4000-8000-000000000004", kind: "feedback", status: "open", title: "回饋表（假）", for_labels: [] }] },
  open: { links: [L1, { ...L1, id: "aaaaaaaa-0000-4000-8000-0000000000a2", title: "", revoked_at: "2026-12-10T01:00:00Z", live: false }],
    joined: [
      { person: "bbbbbbbb-0000-4000-8000-0000000000b1", name: "Fake Adult", kind: "guest", adult: true, at: "2026-12-10T05:00:00Z", seen: false, link: L1.id, link_title: L1.title, account: false },
      { person: "bbbbbbbb-0000-4000-8000-0000000000b2", name: "假學生", kind: "student", adult: false, at: "2026-12-10T06:00:00Z", seen: false, link: L1.id, link_title: L1.title, account: false },
      { person: "bbbbbbbb-0000-4000-8000-0000000000b3", name: "Seen One", kind: "guest", adult: true, at: "2026-12-09T06:00:00Z", seen: true, link: null, link_title: "", account: true }] },
};

test("一條連結現在是哪一種：開著、撤銷了、過期了、收滿了", () => {
  assert.equal(R.openState(L1, NOW), "live");
  assert.equal(R.openState({ ...L1, revoked_at: "2026-12-10T00:00:00Z" }, NOW), "revoked");
  assert.equal(R.openState({ ...L1, expires_at: "2026-12-10T00:00:00Z" }, NOW), "expired");
  assert.equal(R.openState({ ...L1, uses: 50 }, NOW), "full");
  assert.equal(R.openState(null, NOW), "closed");
});

test("★ 公開連結的網址是 /profile/?j=…，帶著語言；跟個人連結（?t=）不是同一種", () => {
  assert.equal(R.openURL(TOK, "en"), `https://beyondtaiwannpo.com/profile/?j=${TOK}&lang=en`);
  assert.equal(R.openURL(TOK), `https://beyondtaiwannpo.com/profile/?j=${TOK}&lang=zh`);
  assert.ok(!R.openURL(TOK).includes("?t="));
});

test("★ 開一條新的要送的那一包：標籤只收那七種，一套都沒勾就照標籤", () => {
  assert.deepEqual(R.openPayload({ title: "  假的  ", label: "speaker", lang: "en", days: "14", max_uses: "20", sets: [] }),
    { title: "假的", label: "speaker", lang: "en", days: 14, max_uses: 20, set_ids: null });
  const p = R.openPayload({ title: "", label: "member", lang: "", days: "", max_uses: "abc", sets: ["x"] });
  assert.equal(p.label, "", "成員不從公開連結來"); assert.equal(p.lang, "zh"); assert.equal(p.days, 30); assert.equal(p.max_uses, 100); assert.deepEqual(p.set_ids, ["x"]);
  assert.deepEqual(R.OPEN_LABELS, ["speaker", "mentor", "mentee", "volunteer", "professor", "admission_officer", "connection"]);
  const sql = readFileSync(new URL("../supabase/migrations/2027-03-07-open-links.sql", import.meta.url), "utf8");
  assert.ok(sql.includes("('speaker', 'mentor', 'mentee', 'volunteer', 'professor', 'admission_officer', 'connection')"), "跟資料庫那一份同一串");
});

test("★「公開連結」分頁：自己加進來的人、連結、開一條新的", () => {
  const h = R.openLinksHTML(S0);
  assert.match(h, /自己加進來的人（3）/); assert.match(h, /公開連結（2）/);
  assert.match(h, /Fake Adult[\s\S]*自己加的，還沒看過/);
  assert.match(h, /假學生[\s\S]*未滿 18 歲/);
  assert.equal((h.match(/data-act="join-seen"/g) || []).length, 3);
  assert.match(h, /data-id="bbbbbbbb-0000-4000-8000-0000000000b3" data-seen="0"/, "看過的那一位可以改回沒看過");
  // 開著的那一條有網址、複製、QR code、撤銷；撤銷了的那一條沒有
  assert.equal((h.match(/data-act="open-copy"/g) || []).length, 1);
  assert.equal((h.match(/data-act="open-revoke"/g) || []).length, 1);
  assert.ok(h.includes(`/profile/?j=${TOK}&amp;lang=en`));
  assert.match(h, /沒有名字的連結[\s\S]*撤銷了/);
  // 開一條新的：開放中的個人連結題目才列出來，每個人都有的那一套勾著、不能取消
  assert.match(h, /每個人的題目（假）/); assert.match(h, /講者的題目（假）/);
  assert.doesNotMatch(h, /關著的（假）|回饋表（假）/);
  assert.match(h, /value="ffffffff-0000-4000-8000-000000000001" data-noauto="1" checked disabled/);
  assert.match(h, /data-act="open-create"/);
});

test("那一支還沒跑：只印一句要先跑哪一支；還在載就印載入中", () => {
  assert.match(R.openLinksHTML({ openErr: "要先跑 2027-03-07-open-links.sql" }), /2027-03-07-open-links\.sql/);
  assert.match(R.openLinksHTML({ open: null }), /載入中/);
});

test("★ 還沒看過的才有記號：名單的分頁印人數，那個人的頁面最上面一句與一顆「看過了」", () => {
  assert.deepEqual([...R.unseenJoins(S0)], ["bbbbbbbb-0000-4000-8000-0000000000b1", "bbbbbbbb-0000-4000-8000-0000000000b2"]);
  assert.equal(R.unseenJoins({}).size, 0);
  const tabs = R.peopleHTML(S0.boot, { ...S0, ptab: "open", dir: [] });
  assert.match(tabs, /公開連結（2 件要看）/);
  assert.match(R.joinNoteHTML("bbbbbbbb-0000-4000-8000-0000000000b1", S0), /自己加進來的[\s\S]*data-act="join-seen"/);
  assert.equal(R.joinNoteHTML("bbbbbbbb-0000-4000-8000-0000000000b3", S0), "", "看過的沒有那一句");
  assert.equal(R.joinNoteHTML("nobody", S0), "");
});

test("★ 不是管紀錄的人沒有那個分頁（硬把分頁切過去也只看得到名單）", () => {
  const h = R.peopleHTML({ can_manage: false }, { ...S0, boot: { can_manage: false }, ptab: "open", dir: [] });
  assert.doesNotMatch(h, /data-t="open"/); assert.doesNotMatch(h, /data-act="open-create"/);
});

test("★ 等著看的答案：email 已經在名單上的印在公開連結那一頁，跟紀錄不一樣的才列、原本的也印；數進分頁的記號", () => {
  const held = [{ id: "h1", person: "p1", name: "假的人", email: "fake@example.com", why: "existing", at: "2026-12-11T00:00:00Z", link_title: "測試連結", lines: [
    { k: "city", label: "", v: "台中", old: "台北" }, { k: "story", label: "題目（假）", v: "<b>字</b>", old: "" }, { k: "name_zh", label: "", v: "假的人", old: "假的人" }, { k: "contacts.line", label: "", v: "fakeline", old: "" }] }];
  const h = R.openLinksHTML({ open: { links: [], joined: [] }, held });
  assert.match(h, /等你看過的答案（1）/); assert.match(h, /台中/); assert.match(h, /原本：台北/); assert.match(h, /題目（假）/); assert.match(h, /&lt;b&gt;/);
  assert.match(h, /data-act="held-apply" data-id="h1"/); assert.match(h, /data-act="held-drop"/); assert.match(h, /另外 1 格跟紀錄上的一樣/);
  assert.match(R.peopleHTML({ can_manage: true }, { ptab: "open", open: { links: [], joined: [] }, held }), /公開連結（1 件要看）/);
  assert.doesNotMatch(R.openLinksHTML({ open: { links: [], joined: [] } }), /等你看過的答案/);
  assert.doesNotMatch(R.heldHTML({ held: [{ ...held[0], person: null, why: "account" }] }), /held-apply/);
});

test("★ 重新整理：好幾格的題（名字、聯絡方式）打到一半的內容還在；滿 18 歲了沒要重選", () => {
  const mem = {}, store = { setItem: (k, v) => { mem[k] = v; }, getItem: k => mem[k] || null, removeItem: k => { delete mem[k]; } };
  const s = fillIn(U.joinState(FORM), { age: "yes", "contacts.email": "fake@example.com" }); s.answers.a1 = [["測試的人", "Fake"]];
  U.draftSave("join:x", s, 1, "", store);
  const d = U.draftLoad("join:x", "", store).state;
  assert.deepEqual(d.answers.a1, [["測試的人", "Fake"]]); assert.equal(d.contacts.email, "fake@example.com"); assert.equal(d.age, undefined); assert.equal(d.join, undefined);
});
