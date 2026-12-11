// 「寫回名單」多了短介紹與三種聯絡方式；編輯器每一種題型的「寫回名單」都不再自己佔一行；一個人的頁面沒有「存起來」那一顆（2026-12-11 稍晚）。
// Paul：「there's no Facebook and short bio, which I'm gonna ask in their personal link」
//       「just make save to records… the same line. Like a couple of these, they're just one extra lining」
//       「these boxes, it feels a little tight. Can you just maybe move them apart a little bit more?」
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../shared/forms.js";
import * as P from "../profile/src/ui.js";
import * as UI from "../admin/records/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const FB = { id: "q-fb", key: "fb", type: "short", label: "Facebook 連結", config: { to: "contacts.facebook" } };
const BIO = { id: "q-bio", key: "about", type: "long", label: "簡短介紹自己", config: { to: "bio" } };
const SET = { id: "set-1", title: "關於你", intro: "", lang: "zh", questions: [FB, BIO], for_labels: [] };
// rc_public_profile 回的形狀（全部是假資料）
const SERVER = { person: { name_zh: "測試來賓", name_en: "Test Guest", school: "" },
  profile: { bio: "原本的介紹", story: {}, offer_speak: false, offer_mentor: false, contact_ok: true, share_profile: true, share_story: true, updated_at: "2027-01-01T00:00:00Z" },
  contacts: { email: "guest@example.com" }, need_adult: false, sets: [SET], events: [] };

test("★ 寫回名單的清單：後台聯絡方式的九種都有，多一格短介紹", () => {
  const vs = F.PERSON_LINKS.map(l => l.v);
  for (const k of UI.CONTACT_KINDS) assert.ok(vs.includes("contacts." + k), `少了 ${k}`);
  assert.ok(vs.includes("bio"), "短介紹");
  assert.equal(new Set(vs).size, vs.length, "沒有重複的");
  for (const l of F.PERSON_LINKS) assert.ok(l.zh && l.en, l.v + " 中英都有名字");
  assert.deepEqual(P.EXTRA_CONTACTS, ["facebook", "wechat", "whatsapp"]);
  assert.deepEqual(P.CONTACT_KEYS, ["email", "phone", "linkedin", "ig", "line", "website"], "原本那六種照舊（「關於我」只畫這六格）");
});

test("★ 資料庫有新的那一支：Facebook 那一格讀寫名單上那一格，另外一包送；原本那一包照舊只有六種", () => {
  const s = P.fromServer(SERVER, null, { v: 1, contacts: { facebook: "https://facebook.com/test.guest" } });
  assert.equal(s.ctV, true);
  assert.equal(s.answers["q-fb"], "https://facebook.com/test.guest", "名單上的值帶進題目的格子");
  assert.equal(P.isLinked(s, "contacts.facebook"), true);
  assert.deepEqual(P.contactsPayload(s), { adult: false, contacts: { facebook: "https://facebook.com/test.guest" } }, "只送有題目連過去的那一種，WeChat、WhatsApp 不送（不動名單上的值）");
  const pl = P.toPayload(s, SERVER.profile);
  assert.deepEqual(Object.keys(pl.contacts), P.CONTACT_KEYS, "rc_public_profile_save 那一包不帶新的三種（它不認得）");
  assert.equal("fb" in pl.story, false, "連到名單的格子不存進故事");
  // 他清空那一格：送空字串，資料庫那一支把那一列拿掉
  const cleared = P.setField(s, "contacts.facebook", "");
  assert.deepEqual(P.contactsPayload(cleared).contacts, { facebook: "" });
  // 沒有任何題目連到這三種：不叫那一支
  assert.equal(P.contactsPayload(P.fromServer({ ...SERVER, sets: [{ ...SET, questions: [BIO] }] }, null, { v: 1, contacts: {} })), null);
});

test("★ 新的那一支還沒跑：那一格當成一般的題目，答案照舊存在故事裡，不會掉；跑了之後以前答過的字還在", () => {
  const s = P.fromServer({ ...SERVER, profile: { ...SERVER.profile, story: { fb: "fb.com/old.answer" } } }, null, null);
  assert.equal("ctV" in s, false);
  assert.equal(P.isLinked(s, "contacts.facebook"), false);
  assert.equal(P.contactsPayload(s), null, "不叫不存在的函式");
  assert.equal(s.answers["q-fb"], "fb.com/old.answer");
  assert.equal(P.toPayload(s, SERVER.profile).story.fb, "fb.com/old.answer", "答案在故事裡");
  // 遷移檔跑了、名單上那一格還是空的：他以前答過的字留在格子裡，下一次存就寫進名單
  const later = P.fromServer({ ...SERVER, profile: { ...SERVER.profile, story: { fb: "fb.com/old.answer" } } }, null, { v: 1, contacts: {} });
  assert.equal(later.answers["q-fb"], "fb.com/old.answer");
  assert.equal(P.isLinked(later, "contacts.facebook"), true);
  const m = read("profile/src/main.js");
  assert.match(m, /supabase\.rpc\("rc_public_profile_contacts", \{ p_token: token\(\) \}\)\.then\(r => \(r\.error \? null : r\.data\), \(\) => null\)/, "讀不到（還沒跑）就是 null，頁面照樣開");
  assert.match(m, /const cp = UI\.contactsPayload\(S\.form\);\s*if \(cp\) \{ const r3 = await supabase\.rpc\("rc_public_profile_contacts_save", \{ p_token: token\(\), p: cp \}\); if \(r3\.error\) throw r3\.error; \}/);
});

test("★ 短介紹連到題目：名單上的介紹帶進那一題，「關於我」不再畫那一格", () => {
  const s = P.fromServer(SERVER, null, null);
  assert.equal(s.answers["q-bio"], "原本的介紹");
  assert.equal(P.isLinked(s, "bio"), true, "短介紹不用新的遷移檔，原本那兩支就會讀會存");
  assert.doesNotMatch(P.formHTML(s, { step: 1, en: false, meta: { events: [], now: Date.now() } }), /name="bio"/);
  assert.match(P.formHTML(P.fromServer({ ...SERVER, sets: [] }, null, null), { step: 1, en: false, meta: { events: [], now: Date.now() } }), /name="bio"/, "沒有題目連過去的時候照舊畫");
});

test("★ 編輯器：長答與選擇題的「寫回名單」跟格子、跟「加一個選項」同一行，不再自己佔一行", () => {
  const o = { canEdit: true, links: F.PERSON_LINKS };
  const long = F.blockHTML({ id: "q", type: "long", label: "x" }, [], o);
  assert.match(long, /<div class="fx-brow fx-brow1 fx-browl"><div class="fx-afield fx-awide"><textarea name="placeholder"[\s\S]*?<\/div><label class="fx-to">/);
  for (const type of ["single", "multi", "dropdown"]) {
    const h = F.blockHTML({ id: "q", type, label: "x", options: ["甲", "乙"] }, [], o);
    assert.match(h, /<div class="fx-ofoot"><button type="button" class="fx-oadd" data-fx-local="opt-add">[^<]*<\/button><label class="fx-to">/, type);
    assert.equal((h.match(/class="fx-to"/g) || []).length, 1, type + "：只畫一次");
    assert.doesNotMatch(h, /<\/div><\/div><label class="fx-to">/, type + "：不再接在選項區外面");
  }
  for (const type of ["short", "long", "email", "phone", "number", "date", "single", "multi", "dropdown"])
    assert.match(F.blockHTML({ id: "q", type, label: "x", options: ["甲"] }, [], o), /<div class="(fx-brow[^"]*|fx-ofoot)">(?:(?!<div class="fx-brow|<\/div><\/div>)[\s\S])*?<label class="fx-to">/, type + "：那一格在一排裡面");
  const src = read("shared/forms.js");
  assert.match(src, /box\.querySelector\("\.fx-oother, \.fx-ofoot, \.fx-oadd"\)/, "加一個選項：新的那一列插在「其他」或那一行按鈕前面");
  // 沒有連結清單的表單（申請表、內部表單）：那一行只有按鈕；唯讀又沒有清單的時候是空的，樣式把它藏起來
  assert.match(F.blockHTML({ id: "q", type: "single", label: "x", options: ["甲"] }, [], { canEdit: false }), /<div class="fx-ofoot"><\/div>/);
  assert.match(src, /\.fx-ofoot:empty\{display:none\}/);
});

test("編輯器：題目、說明、答案格之間拉開（6px、16px）；沒寫說明的題不多出空白", () => {
  const src = read("shared/forms.js");
  assert.match(src, /\.fx-blk textarea\.fx-lhelp\{margin-top:6px\}/);
  assert.match(src, /\.fx-blk textarea\.fx-lhelp:placeholder-shown\{height:0;min-height:0;opacity:0;padding:0;margin-top:0\}/);
  for (const sel of [".fx-afield{position:relative;max-width:440px;margin-top:16px}", ".fx-boxes{display:grid;gap:9px;margin-top:16px;", ".fx-brow1{margin-top:16px}", ".fx-afile{display:inline-flex;margin-top:16px;"]) assert.ok(src.includes(sel), sel);
  assert.match(src, /\.fx-oeds\{[^}]*margin-top:16px/);
});
