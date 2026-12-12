// 個人連結的「念過的學校」「工作經歷」兩題：他加一筆，名單上多一列（2026-12-11）。
// Paul：「whenever they add a school, there's gonna be one row in their people databases just up there automatically…
//        The same applies for work… I can add as many as I want… and I needed that to be able to show up in the form editor」
// 他選的兩件事：原本寫死的「學經歷」那一頁「整頁拿掉」；連結照舊一人一條。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../shared/forms.js";
import * as P from "../profile/src/ui.js";

const SCH = Object.assign(F.presetBlock("schools", false), { id: "q-sch", key: "schools" });
const WORK = Object.assign(F.presetBlock("work", false), { id: "q-work", key: "work" });
const NICK = { id: "q-nick", key: "nickname", type: "short", label: "怎麼稱呼你？", config: {} };
const SET = { id: "set-1", title: "關於你", intro: "", lang: "zh", questions: [NICK, SCH, WORK], for_labels: [] };
const ID1 = "11111111-1111-4111-8111-111111111111", ID3 = "33333333-3333-4333-8333-333333333333";
// rc_public_profile 回的形狀（全部是假資料）
const SERVER = {
  person: { name_zh: "測試來賓", name_en: "Test Guest", school: "" },
  profile: { photo_url: null, city: "", country: "", job_title: "", job_org: "", field: "", bio: "", story: { nickname: "阿測" }, more_v: 2,
             more: { middle: [{ name: "示範國中", year: "2008" }], high: [{ name: "示範高中", year: "2011" }] },
             offer_speak: false, offer_mentor: false, contact_ok: true, share_profile: true, share_story: true, updated_at: "2027-01-01T00:00:00Z" },
  contacts: { email: "guest@example.com" }, need_adult: false,
  education: [{ id: ID1, kind: "graduated", institution: "Example University", country: "USA", major: "Physics", title: "BSc", year: 2015 }],
  career: [{ id: ID3, institution: "Example Corp", title: "Engineer", year: 2016 }],
  sets: [SET], events: [],
};
// rc_public_profile_rows 回的形狀
const ROWS = { v: 1,
  schools: [{ name: "示範國中", level: "middle", from: 2005, to: 2008 }, { name: "示範高中", level: "high", from: null, to: 2011 }, { name: "Example University", level: "university", from: 2011, to: 2015 }],
  work: [{ org: "Example Corp", title: "Engineer", from: 2016, to: 2019 }, { org: "Sample Labs", title: "", from: 2019, to: null }] };

test("表單引擎：現成的兩題是可以加好幾筆的短答，四格各連到一欄；rowLinkOf 讀得出哪一格是什麼", () => {
  assert.deepEqual(F.ROW_PRESETS.map(p => p.v), ["schools", "work"]);
  for (const q of [SCH, WORK]) { assert.equal(q.type, "short"); assert.equal(q.config.repeat, true); assert.equal(F.isGrid(q), true); assert.equal(F.boxesOf(q).length, 4); }
  assert.deepEqual(F.rowLinkOf(SCH), { kind: "schools", cols: { name: 0, level: 1, from: 2, to: 3 } });
  assert.deepEqual(F.rowLinkOf(WORK), { kind: "work", cols: { org: 0, title: 1, from: 2, to: 3 } });
  assert.equal(F.rowLinkOf(NICK), null, "一般的短答不是");
  assert.equal(F.rowLinkOf({ id: "x", type: "short", config: { placeholder: "中文", to: "name_zh", extra: [{ placeholder: "English", to: "name_en" }] } }), null, "連到名字的那一種也不是");
  // 存進資料庫再讀回來（normalize）之後，每一格連到哪裡都還在
  assert.deepEqual(F.boxesOf(F.normalize(SCH)).map(b => b.to), ["school.name", "school.level", "school.from", "school.to"]);
  assert.equal(F.presetBlock("work", true).label, "Where have you worked?");
  assert.equal(F.blankBlock("short", false, "schools").config.to, "school.name");
  assert.equal(F.blankBlock("short", false, "nope").config && F.blankBlock("short", false, "nope").config.to, undefined, "不認得的現成題就是一般的短答");
});

test("填的畫面：種類那一格是選單（國中、高中、大學、其他），年份那兩格只收四位數字；按再加一筆多一排", () => {
  const html = F.questionHTML(SCH, [["示範國中", "middle", "2005", "2008"]], {});
  assert.match(html, /<select[^>]*data-fxbox[^>]*class="[^"]*fx-lv/);
  for (const lv of F.SCHOOL_LEVELS) assert.match(html, new RegExp(`<option value="${lv}"`));
  assert.match(html, /<option value="middle" selected/);
  assert.equal((html.match(/class="fx-yr"/g) || []).length, 2);
  assert.match(html, /inputmode="numeric"[^>]*maxlength="4"|maxlength="4"[^>]*inputmode="numeric"/);
  assert.match(html, /data-fxaddrow/);
  // 工作那一題沒有選單
  assert.doesNotMatch(F.questionHTML(WORK, [["Example Corp", "Engineer", "2016", ""]], {}), /<select/);
});

test("編輯器：個人連結的題目「加一題」選單裡多兩顆現成的題；別的表單沒有", () => {
  const withP = F.insertMenuHTML(F.TYPES || [], 0, false, "", F.ROW_PRESETS), without = F.insertMenuHTML(F.TYPES || [], 0, false, "", null);
  assert.match(withP, /data-preset="schools"/); assert.match(withP, /data-preset="work"/);
  assert.match(withP, /念過的學校（寫進名單）/); assert.match(withP, /工作經歷（寫進名單）/);
  assert.doesNotMatch(without, /data-preset=/);
  const main = readFileSync(new URL("../admin/records/src/main.js", import.meta.url), "utf8");
  assert.match(main, /kind === "profile" \? b\.dataset\.preset : ""/, "回饋表單就算有人自己塞 data-preset 也不會加進去");
});

// 同一天稍晚「關於我」與內建的六題也拿掉了（Paul：「delete 關於我… retire them completely」），所以現在一套題目一個分頁，從第 1 頁開始。
test("★ 「學經歷」那一頁拿掉了：分頁只剩每一套題目；題目從第 1 頁開始", () => {
  const s = P.fromServer(SERVER, ROWS);
  assert.deepEqual(P.tabsOf(s).map(t => t.k), ["set"]);
  assert.equal(P.stepOf("ans.q-sch", s), 1);
  const html = [1, 2].map(step => P.formHTML(s, { step, en: false, meta: { events: [], now: "2026-12-20T00:00:00Z" } })).join("\n");
  assert.match(html, /data-fx="q-sch"/, "學校那一題畫在那一套的分頁裡");
  assert.doesNotMatch(html, /學經歷|大學與研究所|以前的工作/);
  assert.doesNotMatch(html, /name="education\.|name="career\.|name="middle\.|name="high\./);
});

test("★ 打開的時候：名單上的學校與工作一筆一排排進那兩題，種類是選好的", () => {
  const s = P.fromServer(SERVER, ROWS);
  assert.equal(s.rowsV, true);
  assert.deepEqual(s.answers["q-sch"], [["示範國中", "middle", "2005", "2008"], ["示範高中", "high", "", "2011"], ["Example University", "university", "2011", "2015"]]);
  // 有開始年、沒有結束年 = 還在做：打開的時候「現在還在做」勾著（2026-12-11）
  assert.deepEqual(s.answers["q-work"], [["Example Corp", "Engineer", "2016", "2019"], ["Sample Labs", "", "2019", F.NOW]]);
  assert.equal(s.answers["q-nick"], "阿測", "別的題目照舊從故事讀");
  const html = P.formHTML(s, { step: 1, en: false, meta: { events: [], now: "2026-12-20T00:00:00Z" } });
  assert.match(html, /value="Example University"/); assert.match(html, /value="Sample Labs"/);
  assert.match(html, /<option value="university" selected/);
});

test("★ 存的時候：那兩題排成 schools、work 兩串交給 rc_public_profile_rows_save；原本那一支不再送學歷、經歷、國中高中", () => {
  let s = Object.assign(P.fromServer(SERVER, ROWS), { adult: true });
  s.answers["q-sch"] = s.answers["q-sch"].concat([["Vanderbilt University", "university", "2015", ""], ["", "", "", ""]]);
  s.answers["q-work"] = [["Google", "Engineer", "2015", "2019"], ["Microsoft", "PM", "2019", ""]];
  const rp = P.rowsPayload(s);
  assert.equal(rp.adult, true);
  assert.equal(rp.schools.length, 4, "整排空白的那一筆不送");
  assert.deepEqual(rp.schools[3], { name: "Vanderbilt University", level: "university", from: "2015", to: "" });
  assert.deepEqual(rp.work, [{ org: "Google", title: "Engineer", from: "2015", to: "2019" }, { org: "Microsoft", title: "PM", from: "2019", to: "" }]);
  const p = P.toPayload(s, SERVER.profile);
  for (const k of ["school", "education", "career", "more"]) assert.equal(k in p, false, k + " 不送，資料庫那一段就不會動");
  assert.equal("schools" in p.story || "work" in p.story, false, "這兩題不存進故事");
  assert.equal(p.story.nickname, "阿測");
  assert.equal(P.validate(s, 1, false).ok, true);
});

test("表單裡沒有這兩題：什麼都不送，名單上的學校與工作一列都不會動", () => {
  const d = Object.assign({}, SERVER, { sets: [Object.assign({}, SET, { questions: [NICK] })] });
  const s = P.fromServer(d, ROWS);
  assert.equal(P.rowsPayload(s), null);
  const p = P.toPayload(s, d.profile);
  for (const k of ["school", "education", "career", "more"]) assert.equal(k in p, false);
  // 只放了學校那一題：只送 schools，工作那一半資料庫不碰
  const s2 = P.fromServer(Object.assign({}, SERVER, { sets: [Object.assign({}, SET, { questions: [SCH] })] }), ROWS);
  assert.deepEqual(Object.keys(P.rowsPayload(s2)).sort(), ["adult", "schools"]);
});

test("檢查：有寫東西卻沒有校名、年份不是 1950 到 2100 的四位數、結束年比開始年早，都擋在那一題上", () => {
  const base = () => Object.assign(P.fromServer(SERVER, ROWS), { adult: true });
  const errOf = (qid, rows) => { const s = base(); s.answers[qid] = rows; return P.validate(s, 1, false).errors["ans." + qid] || ""; };
  assert.match(errOf("q-sch", [["", "high", "2008", "2011"]]), /少了學校的名字/);
  assert.match(errOf("q-sch", [["示範高中", "high", "08", ""]]), /4 位數/);
  assert.match(errOf("q-sch", [["示範高中", "high", "1949", ""]]), /1950/);
  assert.match(errOf("q-work", [["Google", "", "2020", "2019"]]), /結束的年份不能比開始的早/);
  assert.match(errOf("q-work", [["", "", "2020", ""]]), /少了公司或單位的名字/);
  assert.equal(errOf("q-work", [["", "顧問", "2020", ""]]), "", "只有職稱也可以（自己接案的人）");
  assert.equal(errOf("q-sch", [["示範大學", "university", "1988", "1992"]]), "", "2000 年以前的年份收得下");
  assert.equal(P.stepOf("ans.q-work", base()), 1);
});

test("資料庫還沒跑 2027-03-01 那一支：照原本那幾段的資料畫，存的時候也排回原本那幾段，主修與學位不會被洗掉", () => {
  let s = Object.assign(P.fromServer(SERVER, null), { adult: true });
  assert.equal(s.rowsV, false);
  assert.deepEqual(s.answers["q-sch"], [["示範國中", "middle", "", "2008"], ["示範高中", "high", "", "2011"], ["Example University", "university", "", "2015"]]);
  assert.deepEqual(s.answers["q-work"], [["Example Corp", "Engineer", "2016", ""]]);
  s.answers["q-sch"] = s.answers["q-sch"].concat([["Vanderbilt University", "university", "2015", ""]]);
  s.answers["q-work"] = s.answers["q-work"].concat([["Old Firm", "Clerk", "1995", "1999"]]);
  const p = P.toPayload(s, SERVER.profile);
  assert.deepEqual(p.more, { middle: [{ name: "示範國中", year: "2008" }], high: [{ name: "示範高中", year: "2011" }] });
  assert.deepEqual(p.education, [
    { id: ID1, kind: "graduated", institution: "Example University", major: "Physics", title: "BSc", year: 2015, country: "USA" },
    { kind: "enrolled", institution: "Vanderbilt University", major: "", title: "", year: 2015, country: "" }]);
  assert.deepEqual(p.career, [{ id: ID3, institution: "Example Corp", title: "Engineer", year: 2016 }, { institution: "Old Firm", title: "Clerk", year: null }],
    "舊欄位收不下 2000 年以前的年份，那一筆照樣存，年份先空著");
  assert.equal("schools" in p.story || "work" in p.story, false);
});

test("存檔那一段：先存原本那一支，再存學校與工作；資料庫沒有新函式就不叫", () => {
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  const a = main.indexOf('rpc("rc_public_profile_save"'), b = main.indexOf('rpc("rc_public_profile_rows_save"');
  assert.ok(a > 0 && b > a, "順序：先原本那一支");
  assert.match(main, /S\.form\.rowsV \? UI\.rowsPayload\(S\.form\) : null/);
  assert.match(main, /rpc\("rc_public_profile_rows", \{ p_token: token\(\) \}\)\.then\(r => \(r\.error \? null : r\.data\), \(\) => null\)/, "讀不到就是 null，整頁照樣打得開");
});

// 2026-12-11（Paul：「there's supposed to be an option that says this is my current school or this is my current job, which then take away… the end year」）
test("★ 現在還在念／還在做：結束年旁邊一個勾，勾了結束年藏起來，存成沒有結束年", () => {
  const html = F.questionHTML(WORK, [["Sample Labs", "", "2019", F.NOW]], {});
  assert.match(html, /<input type="checkbox" data-fxnow="3" checked/, "工作的結束年有勾，現在勾著");
  assert.match(html, /現在還在做/);
  assert.match(F.questionHTML(SCH, [["示範高中", "high", "2008", ""]], {}), /data-fxnow="3">[\s\S]*?現在還在念/, "學校的叫「現在還在念」，沒勾");
  assert.doesNotMatch(F.questionHTML(SCH, [["a", "high", "2008", ""]], {}).replace(/data-fxnow="3"/, ""), /data-fxnow/, "只有結束年那一格有");
  assert.equal(F.nowCell("work.to"), true); assert.equal(F.nowCell("school.from"), false);
  // 讀回來（勾著就是 NOW）在瀏覽器裡試過；這裡守 CSS：勾了結束年那一格藏起來
  assert.match(F.CSS, /\.fx-yrw:has\(\[data-fxnow\]:checked\) \.fx-yr\{display:none\}/);
  // 存的時候：NOW 變成沒有結束年；年份檢查不會擋
  let s = Object.assign(P.fromServer(SERVER, ROWS), { adult: true });
  s.answers["q-sch"] = [["Example University", "university", "2015", F.NOW]];
  const rp = P.rowsPayload(s);
  assert.deepEqual(rp.schools, [{ name: "Example University", level: "university", from: "2015", to: "" }]);
  assert.deepEqual(rp.work[1], { org: "Sample Labs", title: "", from: "2019", to: "" });
  assert.equal(P.validate(s, 1, false).ok, true);
  // 舊的那一支（沒有 rowsV）回的資料不推「還在做」：舊資料只有開始年，全部勾起來是錯的
  const old = P.fromServer(SERVER, null);
  for (const r of old.answers["q-work"] || []) assert.notEqual(r[3], F.NOW);
});

// 2026-12-11（Paul：「the drop down right now, there's no way I can insert more choices or options into that」）
test("★「學校：哪一種」可以自己加種類（例如研究所）；名單上記成「其他」", () => {
  const q = JSON.parse(JSON.stringify(SCH));
  q.config.extra[0].lvx = ["研究所", "研究所", "high", "", "x".repeat(70)];
  const b = F.boxesOf(F.normalize(q))[1];
  assert.deepEqual(b.lvx, ["研究所", "x".repeat(60)], "去掉重複、空的、四個代號，太長的截掉");
  const ch = F.lvChoices(b, false);
  assert.equal(ch[ch.length - 2].v, "研究所", "加在四個預設的後面");
  assert.match(F.questionHTML(F.normalize(q), [["Example University", "研究所", "2015", ""]], {}), /<option value="研究所" selected/);
  assert.equal(F.lvCode("研究所"), "other"); assert.equal(F.lvCode("high"), "high"); assert.equal(F.lvCode(""), "");
  let s = Object.assign(P.fromServer(SERVER, ROWS), { adult: true });
  s.answers["q-sch"] = [["Example University", "研究所", "2015", "2017"]];
  assert.equal(P.rowsPayload(s).schools[0].level, "other");
  q.config.extra[0].lvx = Array.from({ length: 20 }, (_, i) => "種類" + i);
  assert.equal(F.boxesOf(F.normalize(q))[1].lvx.length, F.LVX_MAX);
});

test("★ 編輯器：新加的一題畫成空的格子（提示字在），空著讀回來照舊是預設的字；改過的照舊", () => {
  for (const label of F.NEW_LABELS) {
    const q = { id: "n1", type: "short", label, config: {} };
    const h = F.blockHTML(q, [q], { canEdit: true, en: false });
    assert.match(h, /<textarea name="label"[^>]*><\/textarea>/, label + " 畫成空的");
  }
  const q = { id: "n2", type: "short", label: "你念哪一所？", config: {} };
  assert.match(F.blockHTML(q, [q], { canEdit: true, en: false }), />你念哪一所？<\/textarea>/);
});

// 2026-12-11 稍晚（Paul：「where can I add and delete that at the backstage」）
test("★ 編輯器：結束年那一格下面可以關掉「現在還在念」那個勾、換一句話；填的畫面照著", () => {
  const q = JSON.parse(JSON.stringify(SCH));
  const ed = F.blockHTML(F.normalize(q), [q], { canEdit: true, en: false, links: F.PERSON_LINKS });
  // 2026-12-11 稍晚：搬進整題的六個點選單，排在「可以加好幾筆」下面；說明收在一顆 i 後面。
  assert.equal((ed.match(/name="nowon" checked/g) || []).length, 1, "有結束年那一格的題才有，預設開著");
  assert.ok(ed.indexOf('name="repeat"') < ed.indexOf('name="nowon"'), "排在可以加好幾筆下面");
  assert.match(ed, /name="nowl" value="" placeholder="現在還在念"/);
  assert.match(ed, /data-fx-local="info" data-k="now"/); assert.match(ed, /data-fx-note="now" hidden/);
  assert.match(ed, /data-fx-note="repeat" hidden/, "可以加好幾筆的說明也收起來");
  assert.doesNotMatch(ed, /xnowon/, "格子下面那一行拿掉了");
  const plain = { id: "p1", type: "short", label: "名字", config: { repeat: true } };
  assert.doesNotMatch(F.blockHTML(plain, [plain], { canEdit: true, en: false }), /name="nowon"/, "沒有結束年的題沒有這個勾");
  // 換一句話
  q.config.extra[2].nowl = "還在這裡念";
  assert.match(F.questionHTML(F.normalize(q), [["a", "high", "2008", ""]], {}), /<span>還在這裡念<\/span>/);
  // 關掉：填的畫面沒有那個勾，打開個人連結的時候也不勾
  q.config.extra[2].nowoff = true;
  const n = F.normalize(q);
  assert.equal(F.boxesOf(n)[3].nowoff, true); assert.equal(F.boxesOf(n)[3].nowl, undefined, "關掉了就不記那一句");
  assert.doesNotMatch(F.questionHTML(n, [["a", "high", "2008", ""]], {}), /data-fxnow/);
  assert.match(F.blockHTML(n, [n], { canEdit: true, en: false, links: F.PERSON_LINKS }), /name="nowon"(?! checked)/);
  const d = Object.assign({}, SERVER, { sets: [Object.assign({}, SET, { questions: [NICK, n, WORK] })] });
  const s = P.fromServer(d, ROWS);
  assert.ok(s.answers[n.id].every(r => r[3] !== F.NOW), "學校那一題不勾");
  assert.equal(s.answers["q-work"][1][3], F.NOW, "工作那一題照舊勾");
});
