// 名單上一個人的頁面（2026-12-11 重排）：學校一塊、工作一塊、聯絡方式一筆一行。
// Paul：「Schools is a different category than work… middle school, high school, college… work can be multiple work… year from year… I don't need now」。
// 這一份守的是純函式（哪一種學校、每一塊列哪幾列、資料庫多回的那兩樣怎麼併進來）；畫面排在哪裡的測試在 people-network-admin 與 records。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as UI from "../admin/records/src/ui.js";
import { mergeExtra, says } from "../admin/records/src/data.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
UI.setLang("zh");

test("★ 一所學校是哪一種：有人選過的先算，沒有就照校名；分不出來的回 other", () => {
  for (const [name, want] of [["市立新莊高中", "high"], ["國立臺中一中", "high"], ["北一女中", "high"], ["Taipei American School", "high"], ["Lincoln High School", "high"], ["建國中學", "high"],
    ["鳳山國中", "middle"], ["建國國中", "middle"], ["XX Junior High School", "middle"], ["國立臺灣大學", "university"], ["University of Washington", "university"], ["Santa Monica College", "university"], ["臺北科大", "university"],
    ["AIA", "other"], ["", "other"], [null, "other"]]) assert.equal(UI.schoolLevel(name), want, String(name));
  assert.equal(UI.schoolLevel("AIA", "high"), "high", "選過的贏過校名");
  assert.equal(UI.schoolLevel("鳳山國中", "nonsense"), "middle", "不認得的值當作沒選");
  assert.equal(UI.dirLevel([{ name: "AIA", name_en: "American International Academy", kind: "high_school" }], " american international academy "), "high");
  assert.equal(UI.dirLevel([{ name: "UW", kind: "university" }], "uw"), "university"); assert.equal(UI.dirLevel([{ name: "X", kind: "other" }], "X"), ""); assert.equal(UI.dirLevel(null, "X"), "");
});

test("★ 學校那一塊：國中、高中、大學的順序；三個來源併成一串；高中沒寫結束年就印畢業年", () => {
  const d = { person: { school: "示範高中", grad_year: 2014 },
    schools: [{ id: "s2", school: "Demo University", year_from: 2014, year_to: 2018, level: "university" }, { id: "s1", school: "示範高中", year_from: 2011, year_to: null, current: true, note: "音樂班" }],
    outcomes: [{ id: "o1", kind: "graduated", institution: "demo university", year: 2018 }, { id: "o2", kind: "enrolled", institution: "Grad Institute X", major: "CS", year: 2019 }, { id: "o3", kind: "enrolled", institution: "Grad Institute X", year: null },
      { id: "o4", kind: "working", institution: "Google", year: 2020 }, { id: "o5", kind: "admitted", institution: "MIT", year: 2014 }],
    profile: { more: { middle: [{ name: "示範國中", year: "2011" }], high: [{ name: "示範高中" }, { name: "另一所高中", year: 2012 }] } } };
  const rows = UI.schoolRowsOf(d, []);
  assert.deepEqual(rows.map(r => `${r.level}:${r.name}:${r.src}`), ["middle:示範國中:self", "high:另一所高中:self", "high:示範高中:school", "university:Demo University:school", "university:Grad Institute X:outcome", "university:Grad Institute X:outcome"]);
  const hs = rows.find(r => r.name === "示範高中");
  assert.deepEqual([hs.from, hs.to, hs.note, hs.id], [2011, 2014, "音樂班", "s1"], "高中沒寫結束年，印名單上的畢業年");
  assert.deepEqual(rows.filter(r => r.src === "outcome").map(r => r.id), ["o2", "o3"], "同一所大學的兩筆去向都列（才刪得掉多的），跟 BT 記的同名的不再列；工作、錄取不在這裡");
  // 兩所高中都沒寫結束年：分不出畢業年是哪一所的，只給名單上印的那一所
  const two = UI.schoolRowsOf({ person: { school: "B 高中", grad_year: 2020 }, schools: [{ id: "a", school: "A 高中" }, { id: "b", school: "B 高中", current: true }] }, []);
  assert.deepEqual(two.map(r => r.name + ":" + r.to).sort(), ["A 高中:null", "B 高中:2020"]);
  // 學校清單記的種類也算（校名看不出來的那種）
  assert.equal(UI.schoolRowsOf({ schools: [{ id: "a", school: "AIA" }] }, [{ name: "AIA", kind: "high_school" }])[0].level, "high");
  assert.deepEqual(UI.schoolRowsOf({}, null), []); assert.deepEqual(UI.schoolRowsOf(null), []);
});

test("★ 工作那一塊：去向裡的工作一筆一列（開始年、結束年），個人檔案上現在那一筆接在最後；同一家公司只留有年份的那一列", () => {
  const outs = [{ id: "w2", kind: "working", institution: "Tesla", title: "Engineer", year: 2021, year_to: null }, { id: "w1", kind: "working", institution: "Google", note: "Intern", year: 2018, year_to: 2020 }, { id: "e1", kind: "enrolled", institution: "UW", year: 2014 }];
  assert.deepEqual(UI.workRowsOf({ outcomes: outs, profile: { job_org: "tesla", job_title: "Senior Engineer" } }).map(r => [r.src, r.org, r.title, r.from, r.to]),
    [["outcome", "Google", "Intern", 2018, 2020], ["outcome", "Tesla", "Engineer", 2021, null]], "舊的在前；職稱沒有就拿備註；同一家公司不重複");
  assert.deepEqual(UI.workRowsOf({ outcomes: outs, profile: { job_org: "Acme", job_title: "PM" } }).map(r => r.src + ":" + r.org), ["outcome:Google", "outcome:Tesla", "profile:Acme"]);
  assert.deepEqual(UI.workRowsOf({ outcomes: [], profile: { job_title: "Freelancer" } }).map(r => [r.src, r.org, r.title]), [["profile", "", "Freelancer"]]);
  assert.deepEqual(UI.workRowsOf({ outcomes: [], profile: {} }), []); assert.deepEqual(UI.workRowsOf(null), []);
});

test("★ 聯絡方式、學校、工作同一個排法：一列三欄（小標、內容、刪除），內容都跳脫", () => {
  const h = UI.rowsHTML([{ k: "<i>", v: "<b>ok</b>", del: { act: "x-del", id: 'a"b' } }, { k: "", v: "", del: null }], { busy: true }, "c1");
  assert.equal(h, `<ul class="rc-rows c1"><li><span class="rc-rk">&lt;i&gt;</span><span class="rc-rv"><b>ok</b></span><button class="btn quiet sm" data-act="x-del" data-id="a&quot;b" disabled>刪掉</button></li><li><span class="rc-rk"></span><span class="rc-rv"></span><span></span></li></ul>`);
  const d = { person: { id: "p", name: "Demo", kind: "guest" }, labels: [], profile: {}, schools: [], outcomes: [], participation: [], pairs: [],
    identities: [{ id: "i1", kind: "email", value: "demo@example.com", source: "admin" }, { id: "i2", kind: "facebook", value: "https://facebook.com/demo", source: "note" }] };
  const m = UI.personHTML(d, { boot: { can_manage: true }, me: {}, msg: "" });
  const ct = m.slice(m.indexOf('<ul class="rc-rows rc-contacts">'), m.indexOf("data-cadd"));
  assert.equal((ct.match(/<li><span class="rc-rk">[^<]+<\/span><span class="rc-rv"><a href="[^"]+" target="_blank" rel="noopener">[^<]+<\/a><\/span><button class="btn quiet sm" data-act="contact-del" data-id="i\d">刪掉<\/button><\/li>/g) || []).length, 2, "兩筆都是同一個樣子");
  assert.doesNotMatch(m, /從備註搬過來的|Moved from the note|class="fmeta"><span class="mini">/, "「從備註搬過來的」拿掉了");
});

test("資料庫多回的那兩樣併進這個人的資料：工作的結束年、學校是哪一種；那一支還沒跑就照舊", () => {
  const d = { outcomes: [{ id: "o1", year: 2018 }, { id: "o2", year: 2020 }], schools: [{ id: "s1", school: "X" }, { id: "s2", school: "Y" }] };
  const out = mergeExtra(d, { v: 1, outcome_to: { o1: 2020 }, school_level: { s2: "high" } });
  assert.deepEqual(out.outcomes, [{ id: "o1", year: 2018, year_to: 2020 }, { id: "o2", year: 2020 }]); assert.deepEqual(out.schools, [{ id: "s1", school: "X" }, { id: "s2", school: "Y", level: "high" }]);
  const same = { outcomes: [{ id: "o1" }] }; assert.equal(mergeExtra(same, null), same); assert.equal(mergeExtra(null, {}), null);
  assert.equal(says(new Error("need_work")), "公司與職稱至少寫一個。"); assert.equal(says(new Error("bad_year")), "年份要是 2000 到 2100 之間的數字。");
  assert.equal(says(new Error("bad_years")), "結束的年份不能比開始的早，而且要在 1950 到 2100 之間。", "bad_year 沒有蓋掉 bad_years");
  const dj = read("admin/records/src/data.js");
  assert.match(dj, /rpc\("rc_person_extra", \{ p_person: id \}\)\.catch\(\(\) => null\)/, "那一支不在就當作沒有");
  assert.match(dj, /export const saveSchoolAs  = \(id, p\) => rpc\("rc_save_school_as", [^\n]*if \(!fnMissing\(e\)\) throw e; return saveSchool\(id, p\); \}\);/);
  assert.match(dj, /if \(!fnMissing\(e\) \|\| id\) throw e;\n  return rpc\("rc_save_outcome", \{ p_outcome: null, p: \{ person_id: p\.person_id, kind: "working"/);
});

test("遷移檔 2027-02-28-person-page.sql：兩個欄位、三支函式，只有管得了紀錄的人存得了", () => {
  const sql = read("supabase/migrations/2027-02-28-person-page.sql");
  assert.match(sql, /add column if not exists year_to smallint/); assert.match(sql, /add column if not exists level text/);
  for (const fn of ["rc_person_extra", "rc_save_work", "rc_save_school_as"]) { assert.match(sql, new RegExp(`create or replace function public\\.${fn}\\(`)); assert.match(sql, new RegExp(`revoke [^;]*${fn}[^;]*from public`, "i")); }
  assert.ok((sql.match(/not_records_manager/g) || []).length >= 2); assert.match(sql, /not_records_viewer|rc_can_view\(\)/);
  assert.doesNotMatch(sql, /create or replace function public\.rc_person\(/, "那一支很長的 rc_person 沒有重寫");
  assert.match(read("scripts/db/smoke.sh"), /2027-02-28-person-page\.sql/);
});
