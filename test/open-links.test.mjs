// 公開連結（2026-12-11，遷移檔 2027-03-07-open-links.sql）：名單上還沒有的人自己把自己加進名單。
// Paul：「I'm building the link for entire stranger that can build a new person in the databases. So yeah, build that.」
// 這裡測前端那一半：/profile/?j=… 那一步（profile/src/join.js）與後台名單頁的「公開連結」分頁（admin/records/src/ui.js）。資料全是假的。
// 資料庫那一半（誰叫得動、email 在不在名單上回的都一樣、未滿 18 歲不開連結不寄信、收滿與撤銷）在 scripts/db/smoke.sh 的 2027-03-07 那一段。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as J from "../profile/src/join.js";
import * as U from "../profile/src/ui.js";
import * as F from "../shared/forms.js";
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

test("★ 公開連結就是個人連結那一頁：問 email 的那一套排第一頁；第一頁存好之前後面點不開；固定的那兩題拿掉了", () => {
  const s = U.joinState(FORM), h = U.formHTML(s, { step: 1 });
  assert.match(h, /class="pf-hero"/); assert.match(h, /名字（假題）/);
  assert.doesNotMatch(h, /滿 18 歲了嗎|登入用的 email|name="age"|name="agree"|此連結還包含/);
  assert.match(h, /data-nav="save"/); assert.match(h, /data-go="2"[^>]* aria-disabled="true"/); assert.match(h, /跟爸媽或照顧你的人說一聲/);
  assert.doesNotMatch(U.formHTML(s, { step: 2 }), /故事（假題）/, "還沒存第一頁，硬要第 2 頁也沒有");
  const last = U.formHTML({ ...s, open: true }, { step: 2 });
  assert.match(last, /故事（假題）/); assert.match(last, /data-nav="save-go">儲存並登入/);
});

test("★ email 照題目裡的那一格、檔案不收：上傳的格子不畫，也不擋必填", () => {
  let s = U.joinState(FORM);
  const h = U.formHTML(s, { step: 1 });
  assert.equal((h.match(/name="contacts\.email"/g) || []).length, 0, "題目裡有了就不再問一次"); assert.doesNotMatch(h, /type="file"|整題上傳/);
  assert.match(h, /LINE/); assert.match(h, /照片與檔案等你登入之後再放/);
  s.answers.a1 = [["測試的人", ""]]; s.answers.a2 = [["fake@example.com", "", ""]]; s.answers.b1 = "一段故事";
  s = U.readSet({ querySelector: () => null }, s);
  assert.equal(s.contacts.email, "fake@example.com", "那一格就是登入用的 email");
  assert.deepEqual(U.validate(s, null).errors, {});
  assert.match(U.formHTML(U.joinState({ sets: [set("s1", "x", ["everyone"], [QA])] }), { step: 1 }), /name="contacts\.email"/, "題目沒問 email：固定的一格補問");
});

test("★ 存之前的檢查：名字、email 都要有；前面那一頁不看後面的", () => {
  const s = U.joinState(FORM), one = U.validate(s, 1).errors;
  assert.ok(one["ans.a1"]); assert.ok(one["ans.a2"]); assert.equal(one["ans.b1"], undefined); assert.ok(U.validate(s, null).errors["ans.b1"]);
  const bad = U.readSet({ querySelector: () => null }, Object.assign(U.joinState(FORM), { answers: { a1: [["甲", ""]], a2: [["nope", "", ""]], b1: "" } }));
  assert.match(U.validate(bad, 1).errors["ans.a2"], /格式/);
});


test("★ 送的那一包：答案跟個人連結存的同一個形狀；滿 18 歲了沒照題目裡那一個勾，沒有那一題就是沒滿", () => {
  const Q18 = { id: "a9", ord: 9, key: "over18", type: "consent", label: "我已滿 18 歲", options: [], config: {}, logic: [] };
  const go = (qs, ans) => { const s = U.joinState({ sets: [set("s1", "x", ["everyone"], qs), FORM.sets[0]] }); Object.assign(s.answers, ans); return U.joinPayload(U.readSet({ querySelector: () => null }, s), false); };
  const base = { a1: [["測試的人", "Fake"]], a2: [["fake@example.com", "", ""]], b1: "一段故事" };
  const p = go([QA, QC, Q18], { ...base, a9: "yes" });
  assert.equal(p.name_zh, "測試的人"); assert.equal(p.name_en, "Fake"); assert.equal(p.email, "fake@example.com"); assert.equal(p.over18, true);
  assert.equal(p.answers.profile.story.st, "一段故事"); assert.equal("over18" in p.answers, false); assert.equal(p.answers.profile.story.over18, undefined);
  assert.equal(go([QA, QC, Q18], base).over18, false); assert.equal(go([QA, QC], base).over18, false);
});

test("★ 草稿記著第 2 頁、可是後面還沒開：存的是第 1 頁，不會跳過同意那一頁；按了登入離開，草稿不寫回去", () => {
  const m = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.equal((m.match(/if \(UI\.isLocked\(S\.form\)\) S\.step = 1;[^\n]*\n  const here = S\.step/g) || []).length, 2);
  assert.match(m, /S\.view === "form" && !S\.left/); assert.equal((m.match(/S\.left = true; location\.assign/g) || []).length, 2);
});
test("沒有任何題目的公開連結：還是收得了人（名字與 email 由固定的格子問）", () => {
  const s = U.joinState({ sets: [] }), h = U.formHTML(s, { step: 1 });
  for (const n of ['name="contacts.email"', 'name="name_zh"', 'name="name_en"', 'data-nav="save"']) assert.ok(h.includes(n), n);
  assert.doesNotMatch(h, /aria-disabled/, "只有一頁，沒有東西要鎖");
  assert.equal(U.validate(s, null).errors.name_en, "need_name");
});


test("資料庫丟回來的錯誤對到哪一格；連結不能用不屬於哪一格", () => {
  assert.deepEqual(J.parseError({ message: "bad_email" }), { code: "bad_email", field: "contacts.email", error: "bad_email" });
  assert.equal(J.parseError({ message: "bad_name" }).field, "name_en");
  for (const c of ["closed_link", "too_many"]) assert.deepEqual(J.parseError({ message: c }), { code: c, field: "", error: "" });
  assert.equal(J.parseError(new Error("Failed to fetch")).code, "network");
  assert.equal(J.parseError({ message: "duplicate key value violates…" }).code, "unknown");
});

test("★ 存好之後的畫面只有一種，不講那個 email 原本在不在名單上；登入那一顆帶著 invite=mine", () => {
  const a = J.sentHTML("fake@example.com", false);
  assert.match(a, /fake@example\.com/); assert.match(a, /href="\.\.\/app\/\?invite=mine&amp;lang=zh"/); assert.match(a, /data-nav="edit"/);
  for (const h of [a, J.sentHTML("x@example.com", true), J.closedHTML(false), J.closedHTML(true)]) assert.doesNotMatch(h, /名單上已經|already on (the|our) list|已經有你/);
  assert.doesNotMatch(J.sentHTML('<b>@x.co', false), /<b>@/);
  const m = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.match(m, /rpc\("rc_public_join_step", \{ p_token: joinToken\(\), p_key: S\.key \|\| "", p: UI\.joinPayload\(S\.form, isEn\(\)\) \}\)/);
  const app = readFileSync(new URL("../app/src/main.js", import.meta.url), "utf8");
  assert.match(app, /code === MINE \? await supabase\.rpc\("rc_claim_by_email"\)/);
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

test("★ 開一條新的要送的那一包：標籤只收那八種，一套都沒勾就照標籤", () => {
  assert.deepEqual(R.openPayload({ title: "  假的  ", label: "speaker", lang: "en", days: "14", max_uses: "20", sets: [] }),
    { title: "假的", label: "speaker", lang: "en", days: 14, max_uses: 20, set_ids: null });
  const p = R.openPayload({ title: "", label: "member", lang: "", days: "", max_uses: "abc", sets: ["x"] });
  assert.equal(p.label, "", "成員不從公開連結來"); assert.equal(p.lang, "zh"); assert.equal(p.days, 30); assert.equal(p.max_uses, 100); assert.deepEqual(p.set_ids, ["x"]);
  assert.equal(R.openPayload({ label: "student" }).label, "student");
  assert.deepEqual(R.OPEN_LABELS, ["student", "speaker", "mentor", "mentee", "volunteer", "professor", "admission_officer", "connection"]);
  const sql = readFileSync(new URL("../supabase/migrations/2027-03-15-open-link-student.sql", import.meta.url), "utf8");
  assert.ok(sql.includes("('student', 'speaker', 'mentor', 'mentee', 'volunteer', 'professor', 'admission_officer', 'connection')"), "跟資料庫那一份同一串");
});

test("★「公開連結」分頁：自己加進來的人、連結、開一條新的", () => {
  const h = R.openLinksHTML(S0);
  assert.match(h, /自己加進來的人（3）/); assert.match(h, /公開連結（2）/);
  assert.match(h, /Fake Adult[\s\S]*自己加的，還沒看過/);
  assert.match(h, /假學生[\s\S]*沒勾滿 18 歲/);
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

test("★ 連結的題目少了 email 或滿 18 歲的勾：那一條底下提醒；編輯器有現成的一題", () => {
  const tick = F.presetBlock("over18", false);
  assert.equal(tick.type, "consent"); assert.equal(tick.key, "over18"); assert.equal(tick.required, false); assert.equal(F.normalize(tick).key, "over18");
  assert.match(F.insertMenuHTML(null, 0, false, "", F.ROW_PRESETS, []), /data-type="consent" data-preset="over18"/);
  assert.deepEqual(R.linkGaps([{ questions: [QA] }]), ["email", "over18"]); assert.deepEqual(R.linkGaps([{ questions: [QA, QC, tick] }]), []);
  const h = R.openLinksHTML({ ...S0, openGaps: { [L1.id]: ["over18"] } });
  assert.match(h, /data-gap="over18"/); assert.doesNotMatch(h, /data-gap="email"/);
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

test("★ 重新整理：好幾格的題（名字、聯絡方式）打到一半的內容還在", () => {
  const mem = {}, store = { setItem: (k, v) => { mem[k] = v; }, getItem: k => mem[k] || null, removeItem: k => { delete mem[k]; } };
  const s = fillIn(U.joinState(FORM), { "contacts.email": "fake@example.com" }); s.answers.a1 = [["測試的人", "Fake"]];
  U.draftSave("join:x", s, 1, "", store);
  const d = U.draftLoad("join:x", "", store).state;
  assert.deepEqual(d.answers.a1, [["測試的人", "Fake"]]); assert.equal(d.contacts.email, "fake@example.com"); assert.equal(d.open, undefined); assert.equal(d.join, undefined);
});
