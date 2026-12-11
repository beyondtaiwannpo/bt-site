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
  assert.deepEqual(P.CONTACT_KEYS, ["email", "phone", "linkedin", "ig", "line", "website"], "原本那六種照舊（rc_public_profile_save 那一包只收這六種）");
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

// 2026-12-11 稍晚：「關於我」整頁拿掉了（Paul：「delete 關於我」）。短介紹現在只有一個入口：連到它的那一題。
test("★ 短介紹連到題目：名單上的介紹帶進那一題，改了寫回名單；沒有題目連過去就沒有地方填，名單上的值照原樣送回去", () => {
  const s = P.fromServer(SERVER, null, null);
  assert.equal(s.answers["q-bio"], "原本的介紹");
  assert.equal(P.isLinked(s, "bio"), true, "短介紹不用新的遷移檔，原本那兩支就會讀會存");
  const page = P.formHTML(s, { step: 1, en: false, meta: { events: [], now: Date.now() } });
  assert.doesNotMatch(page, /name="bio"/); assert.match(page, /data-fx="q-bio"/); assert.match(page, />原本的介紹<\/textarea>/);
  // 他在那一題改了字：寫進狀態的 bio，存的時候在 profile 那一包裡，不存進故事
  const els = { "q-fb": { value: "" }, "q-bio": { value: " 新的介紹 " } };
  const root = { querySelector: sel => { const m = sel.match(/data-fxq?="([^"]+)"/); return m && els[m[1]] ? els[m[1]] : null; }, querySelectorAll: () => [] };
  const out = P.toPayload(P.readSet(root, s), SERVER.profile);
  assert.equal(out.profile.bio, "新的介紹"); assert.equal("about" in out.story, false);
  // 沒有題目連過去：哪一頁都沒有那一格（以前「關於我」會畫），名單上的介紹照原樣送回去，不會被洗掉
  const none = P.fromServer({ ...SERVER, sets: [{ ...SET, questions: [FB] }] }, null, null);
  assert.equal(P.isLinked(none, "bio"), false);
  assert.doesNotMatch(P.formHTML(none, { step: 1, en: false, meta: { events: [], now: Date.now() } }), /name="bio"|原本的介紹/);
  assert.equal(P.toPayload(none, SERVER.profile).profile.bio, "原本的介紹");
  assert.doesNotMatch(P.formHTML(P.fromServer({ ...SERVER, sets: [] }, null, null), { step: 1, en: false, meta: { events: [], now: Date.now() } }), /name="bio"|<textarea|<input/, "一套題目都沒有：一格都不畫");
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

// ── 高中生照學生帳號的年級自動判斷（2027-03-03-high-school-from-grade.sql）──
// Paul：「if they were registered their account as a student… and they say they were a sophomore, then they're high school students」，規則他回「照建議做」：
// 高一到高三自動勾（資料庫做）；改成已畢業不自動取消，後台提醒管的人確認之後取消。
const HS_PROFILE = { photo_url: null, city: "", country: "", job_title: "", job_org: "", field: "", bio: "", story: {}, share_profile: false, share_story: false };
const HS_PERSON = kind => ({ person: { id: "p1", name: "示範學員", name_zh: "示範學員", name_en: "", kind, school: "", grad_year: null, note: "" }, labels: [], given: [], profile: HS_PROFILE,
  identities: [], schools: [], outcomes: [], participation: [], pairs: [], responses: [], positions: [], link: null, speaking: [] });
const HS_MGR = { boot: { can_manage: true, forms: [], labels: [] }, me: { pres: false }, busy: false, msg: "", open: {}, schools: { schools: [] } };

test("★ 高中那一格跟學生帳號的年級對不上的時候，後台講一句；系統永遠不自己取消", () => {
  UI.setLang("zh");
  assert.deepEqual(UI.hsNote({ ...HS_PERSON("student"), account_grade: "高二" }), { key: "auto", grade: "高二" });
  assert.deepEqual(UI.hsNote({ ...HS_PERSON("student"), account_grade: "已畢業" }), { key: "grad", grade: "已畢業" });
  assert.deepEqual(UI.hsNote({ ...HS_PERSON("guest"), account_grade: "高一" }), { key: "off", grade: "高一" });
  assert.equal(UI.hsNote({ ...HS_PERSON("guest"), account_grade: "已畢業" }), null, "沒勾、也畢業了：沒什麼好講的");
  assert.equal(UI.hsNote({ ...HS_PERSON("member"), account_grade: "高二" }), null, "成員沒有那一格");
  assert.equal(UI.hsNote(HS_PERSON("student")), null, "沒有學生帳號、或那一支遷移檔還沒跑：照舊什麼都不印");
  // 已畢業還勾著：分頁外面一句（打開這個人就看得到），「設定」分頁那一格底下一句
  const grad = UI.personHTML({ ...HS_PERSON("student"), account_grade: "已畢業" }, HS_MGR);
  assert.match(grad, /<div class="note" data-hs-top>他的學生帳號已經改成「已畢業」，但「現在還在念高中」還勾著。系統不會自己取消：確認他滿 18 歲了，再到「設定」分頁取消。<\/div>/);
  assert.ok(grad.indexOf("data-hs-top") < grad.indexOf('data-ptab="rc-person"'), "在分頁前面");
  assert.match(grad.slice(grad.indexOf('id="rc-hs"')), /name="hs" checked>[^]*?<div class="note" data-hs-note="grad">/);
  // 高二、勾著：只在「設定」分頁講一句小字，分頁外面不吵
  const auto = UI.personHTML({ ...HS_PERSON("student"), account_grade: "高二" }, HS_MGR);
  assert.doesNotMatch(auto, /data-hs-top/);
  assert.match(auto, /<div class="mini" data-hs-note="auto">他的學生帳號寫的是高二，所以這一格是系統自動勾的。<\/div>/);
  // 高一、沒勾（有人手動取消過）
  assert.match(UI.personHTML({ ...HS_PERSON("guest"), account_grade: "高一" }, HS_MGR), /<div class="note" data-hs-note="off">他的學生帳號寫的是高一，但這一格沒有勾（有人手動取消過）。他還在念高中的話請勾回來。<\/div>/);
  assert.doesNotMatch(UI.personHTML(HS_PERSON("student"), HS_MGR), /data-hs-note|data-hs-top/);
  // 看的人（改不了的人）不印
  assert.doesNotMatch(UI.personHTML({ ...HS_PERSON("student"), account_grade: "已畢業" }, { ...HS_MGR, boot: { can_manage: false, forms: [], labels: [] } }), /data-hs-top|data-hs-note/);
  UI.setLang("en");
  try { assert.match(UI.personHTML({ ...HS_PERSON("student"), account_grade: "高二" }, HS_MGR), /Their student account says Grade 11, so this was ticked automatically\./); } finally { UI.setLang("zh"); }
  const dj = read("admin/records/src/data.js");
  assert.match(dj, /rpc\("rc_person_grade", \{ p_person: id \}\)\.catch\(\(\) => null\)/, "那一支還沒跑就是沒有，頁面照舊");
  assert.match(dj, /if \(d && \["高一", "高二", "高三", "已畢業"\]\.includes\(gr\)\) d\.account_grade = gr;/);
});

test("★ 遷移檔：只會把來賓變成學員，沒有任何一句會取消那一格或碰成員", () => {
  const sql = read("supabase/migrations/2027-03-03-high-school-from-grade.sql").replace(/^\s*--.*$/gm, "");
  assert.equal((sql.match(/update public\.people/g) || []).length, 1, "整支只有一句改名單");
  assert.match(sql, /update public\.people pe set kind = 'student'[\s\S]*?and pe\.kind = 'guest' and pr\.role = 'student' and pr\.grade in \('高一', '高二', '高三'\)/);
  assert.doesNotMatch(sql, /set kind = 'guest'|set kind = 'member'|delete from public\.people/);
  assert.match(sql, /if tg_op = 'UPDATE' and new\.grade is not distinct from old\.grade and new\.role is not distinct from old\.role then return new; end if;/, "年級沒變不重勾：管的人手動取消之後不會被勾回去");
  assert.match(sql, /revoke all on function public\.rc_hs_from_grade\(uuid\) from public, anon, authenticated;/);
  assert.match(sql, /if not public\.rc_can_view\(\) then raise exception 'not_records_viewer'/);
  assert.doesNotMatch(sql, /create policy|alter table|create or replace function public\.rc_(person|save_person|needs_adult)\(/);
});
