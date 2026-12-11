// 公開連結（2026-12-11，遷移檔 2027-03-07-open-links.sql）：名單上還沒有的人自己把自己加進名單。
// Paul：「I'm building the link for entire stranger that can build a new person in the databases. So yeah, build that.」
// 這裡測前端那一半：/profile/?j=… 那一步（profile/src/join.js）與後台名單頁的「公開連結」分頁（admin/records/src/ui.js）。資料全是假的。
// 資料庫那一半（誰叫得動、email 在不在名單上回的都一樣、未滿 18 歲不開連結不寄信、收滿與撤銷）在 scripts/db/smoke.sh 的 2027-03-07 那一段。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as J from "../profile/src/join.js";
import * as R from "../admin/records/src/ui.js";
import { STRINGS } from "../admin/records/src/strings.js";

const TOK = "0123456789abcdef0123456789abcdef";
const OK = { name: "測試的人", email: "fake@example.com", adult: "yes", school: "", grad_year: "", agree: true };

test("連結上的碼要是 32 個十六進位的字；換語言的網址帶著同一條", () => {
  assert.equal(J.looksLikeToken(TOK), true);
  for (const bad of ["", "abc", TOK + "0", TOK.slice(0, 31) + "z", null]) assert.equal(J.looksLikeToken(bad), false, String(bad));
  assert.equal(J.langHref(TOK, "en"), `?j=${TOK}&lang=en`);
  assert.equal(J.langHref(TOK, "xx"), `?j=${TOK}&lang=zh`);
});

test("★ 送之前的檢查：名字、email、滿 18 歲了沒、同意都要有", () => {
  assert.deepEqual(J.validate(OK, 2026), {});
  assert.deepEqual(J.validate(J.blank(), 2026), { name: "bad_name", email: "bad_email", adult: "need_age", agree: "need_agree" });
  assert.equal(J.validate({ ...OK, email: "not an email" }, 2026).email, "bad_email");
  assert.equal(J.validate({ ...OK, name: "x".repeat(81) }, 2026).name, "bad_name");
  assert.equal(J.validate({ ...OK, agree: false }, 2026).agree, "need_agree");
});

test("★ 未滿 18 歲多問學校與高中畢業年：今年到七年後之間的四位數", () => {
  const kid = { ...OK, adult: "no", school: "假的高中", grad_year: "2028" };
  assert.deepEqual(J.validate(kid, 2026), {});
  assert.deepEqual(J.validate({ ...kid, school: " ", grad_year: "" }, 2026), { school: "need_school", grad_year: "bad_grad_year" });
  for (const y of ["2025", "2034", "28", "二零二八"]) assert.equal(J.validate({ ...kid, grad_year: y }, 2026).grad_year, "bad_grad_year", y);
  assert.equal(J.validate({ ...kid, grad_year: "2026" }, 2026).grad_year, undefined, "今年畢業的還算");
  assert.equal(J.validate({ ...kid, grad_year: "2033" }, 2026).grad_year, undefined);
  // 滿 18 歲的不看那兩格
  assert.deepEqual(J.validate({ ...OK, school: "", grad_year: "亂填" }, 2026), {});
});

test("★ 送給資料庫的那一包：滿 18 歲的不送學校與畢業年，就算格子裡有殘留的字", () => {
  assert.deepEqual(J.payload({ ...OK, name: "  測試的人 ", email: " fake@example.com ", school: "殘留", grad_year: "2028" }, false),
    { name: "測試的人", email: "fake@example.com", adult: true, agree: true, lang: "zh" });
  assert.deepEqual(J.payload({ ...OK, adult: "no", school: " 假的高中 ", grad_year: "2028" }, true),
    { name: "測試的人", email: "fake@example.com", adult: false, agree: true, lang: "en", school: "假的高中", grad_year: "2028" });
});

test("資料庫丟回來的錯誤對到哪一格；連結不能用不屬於哪一格", () => {
  assert.deepEqual(J.parseError({ message: "bad_email" }), { code: "bad_email", field: "email" });
  assert.deepEqual(J.parseError({ message: "need_school" }), { code: "need_school", field: "school" });
  assert.deepEqual(J.parseError({ message: "closed_link" }), { code: "closed_link", field: "" });
  assert.deepEqual(J.parseError({ message: "too_many" }), { code: "too_many", field: "" });
  assert.equal(J.parseError(new Error("Failed to fetch")).code, "network");
  assert.equal(J.parseError({ message: "duplicate key value violates…" }).code, "unknown");
});

test("★ 那一步的畫面：四格、學校那一塊平常收著、選了未滿 18 歲才打開；打的字有跳脫", () => {
  const h = J.formHTML({ form: J.blank(), errors: {}, msg: "", busy: false, year: 2026 }, false);
  for (const n of ['name="name"', 'name="email"', 'name="adult" value="yes"', 'name="adult" value="no"', 'name="school"', 'name="grad_year"', 'name="agree"']) assert.ok(h.includes(n), n);
  assert.match(h, /id="pj-minor" hidden/);
  assert.match(h, /href="\.\.\/privacy\/\?lang=zh"/, "同意那一格連到隱私政策");
  const kid = J.formHTML({ form: { ...J.blank(), adult: "no", name: '<img src=x onerror="1">' }, errors: { school: "need_school", grad_year: "bad_grad_year" }, msg: "", busy: true, year: 2026 }, true);
  assert.doesNotMatch(kid, /id="pj-minor" hidden/);
  assert.doesNotMatch(kid, /<img src=x/);
  assert.match(kid, /between 2026 and 2033/);
  assert.match(kid, /<button type="submit" class="btn" disabled>Sending…/);
});

test("★ 送出之後的畫面不講那個 email 原本在不在名單上：滿 18 歲請收信，未滿 18 歲收到了", () => {
  const a = J.sentHTML(true, "fake@example.com", false), k = J.sentHTML(false, "fake@example.com", false);
  assert.match(a, /請到信箱收信/); assert.match(a, /fake@example\.com/);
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
  assert.match(src, /if \(joinToken\(\)\) Join\.start\(/);
  assert.match(src, /if \(joinToken\(\)\) return;/, "換語言的時候不能把 ?j= 從網址上洗掉");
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
  assert.match(tabs, /公開連結（2 位還沒看過）/);
  assert.match(R.joinNoteHTML("bbbbbbbb-0000-4000-8000-0000000000b1", S0), /自己加進來的[\s\S]*data-act="join-seen"/);
  assert.equal(R.joinNoteHTML("bbbbbbbb-0000-4000-8000-0000000000b3", S0), "", "看過的沒有那一句");
  assert.equal(R.joinNoteHTML("nobody", S0), "");
});

test("★ 不是管紀錄的人沒有那個分頁（硬把分頁切過去也只看得到名單）", () => {
  const h = R.peopleHTML({ can_manage: false }, { ...S0, boot: { can_manage: false }, ptab: "open", dir: [] });
  assert.doesNotMatch(h, /data-t="open"/); assert.doesNotMatch(h, /data-act="open-create"/);
});
