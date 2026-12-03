// 這一屆沒有職位、帳號還在的人（2026-12-04）。
// Paul 2026-12-03：「I have an account called testing, and I added that account into our roster not too long ago, but I think I deleted it
// because right now in roster I don't see that account. But… if I log into testing… it still shows it's associate for curriculum.」
// 他按的是「刪掉這一屆的職位」：帳號、帳號上的 team、十三個工作區都還在，而名單預設只列這一屆有職位的人，所以那個帳號從畫面上消失了，
// 存取卻一樣都沒少。這一批只改畫面（沒有動資料庫）：名單把這種帳號另外列一組；那個人的頁面最上面講還剩什麼，Co-President 多一顆「收回存取」。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rosterHTML, personEditHTML, looseAccount, setLang, T } from "../admin/people/src/ui.js";
setLang("zh");

const ME = "11111111-1111-1111-1111-111111111111";
const TERMS = [
  { id: "2026-27", title_zh: "2026-27 屆", title_en: "TERM 2026-27", starts_on: "2026-08-01", ends_on: "2027-07-31", status: "current" },
  { id: "2024-25", title_zh: "", title_en: "", starts_on: "2024-08-01", ends_on: "2025-07-31", status: "ended" },
];
const pres = { person_id: "p1", profile_id: ME, name_zh: "王平", name_en: "Paul", role: "cadre", board_role: "president", team: "",
  positions: [{ term: "2026-27", title_en: "Co-President", team: "" }], workspaces: [], maybe_dup: null };
const inTerm = { person_id: "p2", profile_id: "a2", name_zh: "", name_en: "Still Here", role: "cadre", board_role: "member", team: "Marketing Team",
  positions: [{ term: "2026-27", title_en: "Associate, Marketing Team", team: "Marketing Team" }], workspaces: [{ id: "res:Marketing Team", level: "edit" }], maybe_dup: null };
// 就是 testing 那個帳號的樣子：幹部帳號、帳號上還有 team、還有工作區，哪一屆都沒有職位。
const testing = { person_id: "p3", profile_id: "a3", name_zh: "測試帳號", name_en: "testing", role: "cadre", board_role: "member", team: "Curriculum Team",
  positions: [], workspaces: [{ id: "res:Curriculum Team", level: "edit" }, { id: "apps:Curriculum Team", level: "edit" }], maybe_dup: null };
const oldCadre = { person_id: "p4", profile_id: "a4", name_zh: "", name_en: "Last Year", role: "cadre", board_role: "member", team: "",
  positions: [{ term: "2024-25", title_en: "Associate, Marketing Team", team: "Marketing Team" }], workspaces: [], maybe_dup: null };
const alum = { person_id: "p5", profile_id: "a5", name_zh: "", name_en: "An Alum", role: "alumni", board_role: null, team: "",
  positions: [{ term: "2024-25", title_en: "Director, Curriculum Team", team: "Curriculum Team" }], workspaces: [], maybe_dup: null };
const noAccount = { person_id: "p6", profile_id: null, name_zh: "", name_en: "No Login", positions: [], workspaces: [], maybe_dup: null };
const PEOPLE = [pres, inTerm, testing, oldCadre, alum, noAccount];
const roster = (filter, people) => rosterHTML(people || PEOPLE, TERMS, ME, true, "", false, filter || {}, [], null, null);

test("★ 誰算「這一屆沒有職位、帳號還在」：幹部帳號或還有工作區，而且這一屆沒有職位", () => {
  assert.equal(looseAccount(testing, "2026-27"), true);
  assert.equal(looseAccount(oldCadre, "2026-27"), true, "去年的幹部帳號沒被改成校友，也算");
  assert.equal(looseAccount(inTerm, "2026-27"), false);
  assert.equal(looseAccount(pres, "2026-27"), false);
  assert.equal(looseAccount(alum, "2026-27"), false, "校友本來就沒有這一屆的職位，也進不了後台");
  assert.equal(looseAccount(noAccount, "2026-27"), false, "沒有帳號就沒有東西可以登入");
  assert.equal(looseAccount(Object.assign({}, alum, { workspaces: [{ id: "apps", level: "view" }] }), "2026-27"), true, "不是幹部但還掛著工作區，也要看得到");
  assert.equal(looseAccount(testing, ""), false, "沒有「這一屆」就不判");
});

test("★ 名單預設那一頁：這種帳號另外列一組，不再從畫面上消失", () => {
  const h = roster();
  assert.match(h, /id="ro-loose"/);
  const part = h.slice(h.indexOf('id="ro-loose"'));
  assert.match(part, /測試帳號/);
  assert.match(part, /Last Year/);
  assert.doesNotMatch(part, /Still Here|An Alum|No Login/);
  assert.match(part, new RegExp(T("ro.looseTitle", { n: 2 }).replace(/[()（）]/g, "\\$&")));
  assert.match(part, /data-act="person-edit" data-id="p3"/, "點得進那個人的頁面");
  // 上面那張表照舊只有這一屆有職位的人。
  const top = h.slice(0, h.indexOf('id="ro-loose"'));
  assert.match(top, /Still Here/);
  assert.doesNotMatch(top, /測試帳號/);
});

test("找名字找得到這一組的人；找不到別人的時候不印「這個篩選裡沒有人」", () => {
  const h = roster({ q: "testing" });
  assert.match(h, /id="ro-loose"/);
  assert.match(h, /測試帳號/);
  assert.doesNotMatch(h, new RegExp(T("ro.emptyFilter")));
  assert.doesNotMatch(roster({ q: "still" }), /id="ro-loose"/, "沒有符合的就整組不印");
});

test("只在看「這一屆」的時候印：看全部、看別屆、篩 team、篩沒有帳號都不印", () => {
  assert.doesNotMatch(roster({ term: "all" }), /id="ro-loose"/, "全部那一頁本來就列得到他");
  assert.doesNotMatch(roster({ term: "2024-25" }), /id="ro-loose"/);
  assert.doesNotMatch(roster({ team: "Marketing Team" }), /id="ro-loose"/);
  assert.doesNotMatch(roster({ noacc: true }), /id="ro-loose"/);
  assert.doesNotMatch(roster({}, [pres, inTerm, alum, noAccount]), /id="ro-loose"/, "沒有這種帳號就沒有這一組");
});

test("★ 那個人的頁面最上面講還剩什麼，Co-President 多一顆「收回存取」", () => {
  const h = personEditHTML(testing, TERMS, ME, true, "", false, null, PEOPLE, null, "t@example.com", [], null);
  assert.match(h, /id="pe-loose"/);
  const part = h.slice(h.indexOf('id="pe-loose"'), h.indexOf('id="pe-loose"') + 1500);
  assert.match(part, /Curriculum Team/, "帳號上的 team 講出來");
  assert.match(part, /2 個工作區/);
  assert.match(part, /data-act="access-clear" data-id="p3"/);
  // 不是 Co-President：看得到那一段，沒有那顆鈕。
  const sa = personEditHTML(testing, TERMS, ME, false, "", false, null, PEOPLE, null, "t@example.com", [], null);
  assert.match(sa, /id="pe-loose"/);
  assert.doesNotMatch(sa, /data-act="access-clear"/);
  // 這一屆有職位的人、校友、沒有帳號的人都沒有這一段。
  for (const p of [inTerm, alum, noAccount]) assert.doesNotMatch(personEditHTML(p, TERMS, ME, true, "", false, null, PEOPLE, null, null, [], null), /id="pe-loose"/);
});

test("team 與工作區都清掉之後，那一段還在（帳號還登得進來），但沒有東西可以收回了", () => {
  const bare = Object.assign({}, testing, { team: "", workspaces: [] });
  const h = personEditHTML(bare, TERMS, ME, true, "", false, null, PEOPLE, null, null, [], null);
  assert.match(h, /id="pe-loose"/);
  assert.doesNotMatch(h, /data-act="access-clear"/);
});

test("英文版也有，中英都不寫破折號", () => {
  setLang("en");
  try {
    const h = roster();
    assert.match(h, /id="ro-loose"/);
    assert.match(h, /no position this term/i);
    const p = personEditHTML(testing, TERMS, ME, true, "", false, null, PEOPLE, null, null, [], null);
    assert.match(p, /Workspaces still assigned: 2/);
  } finally { setLang("zh"); }
  const src = readFileSync(new URL("../admin/people/src/strings.js", import.meta.url), "utf8");
  for (const k of ["ro.looseTitle", "ro.looseNote", "pe.looseHead", "pe.looseHas", "pe.looseClear", "pe.looseNext", "confirm.accessClear", "msg.accessCleared"]) {
    const line = src.split("\n").find(l => l.includes(`"${k}"`));
    assert.ok(line, k + " 要有");
    assert.doesNotMatch(line, /[—–]/, k + " 不用破折號");
  }
});

test("★ main.js：「收回存取」只叫既有的兩支（set_team、unassign），先問過才動", () => {
  const src = readFileSync(new URL("../admin/people/src/main.js", import.meta.url), "utf8");
  const at = src.indexOf('act === "access-clear"');
  assert.ok(at > 0);
  const part = src.slice(at, at + 1400);
  assert.match(part, /UI\.needAsk\(S, b, T\("confirm\.accessClear"/);
  assert.match(part, /D\.setTeam\(p\.profile_id, ""\)/);
  assert.match(part, /D\.unassign\(p\.profile_id, w\.id\)/);
  assert.match(part, /isPres\(\)/, "只有 Co-President");
});
