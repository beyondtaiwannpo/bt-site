// 側欄「表單」底下多兩行：報名表、個人連結（2026-12-06 Paul：「Why is internal form feedback form part of the side tab,
// but sign up and personal link isn't?」→「Yes, add both」）。
// 原本側欄只有內部表單與回饋表，因為只有這兩種有自己的一頁；報名表在每一場活動裡，個人連結的題目跟回饋表同一頁。
// 新的兩行開的是「所有表單」，上面那一排已經選好那一種（#all/signup、#all/personal）。原本的四行一行都沒動。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as RAIL from "../shared/rail.js";
import * as UI from "../admin/team-forms/src/ui.js";

const DAY = { "custom:calendar": "edit", "custom:meetings": "edit", "custom:projects": "edit", "custom:forms": "edit", "custom:my-passport": "edit", "custom:venues": "edit" };
const ASSOC = { role: "cadre", board: "member", team: "Curriculum Team", name: "小安", ws: DAY };
const REC = { ...ASSOC, ws: { ...DAY, records: "edit", "team-forms": "edit" } };   // 被派進紀錄與內部表單的人
const MAIN = readFileSync(new URL("../admin/team-forms/src/main.js", import.meta.url), "utf8");

test("★ 側欄多兩行：報名表每一位幹部都有，個人連結只給改得動紀錄的人", () => {
  const su = RAIL.itemOf("teamforms", "all/signup"), pl = RAIL.itemOf("teamforms", "all/personal");
  assert.ok(su && pl, "ITEMS 要有 all/signup 與 all/personal");
  assert.deepEqual([su.area, su.who, su.label.zh, su.label.en], ["forms", "ws:custom:forms", "報名表", "Sign-up forms"]);
  assert.deepEqual([pl.area, pl.who, pl.label.zh, pl.label.en], ["forms", "edit:records", "個人連結", "Personal link"]);
  // 只是看得到紀錄的人：有回饋表那一行（那一頁他看得到），沒有個人連結那一行（題目只有改得動紀錄的人管得到，點進去會是空的）
  assert.deepEqual(RAIL.visibleItems("forms", { ...ASSOC, ws: { ...DAY, records: "view" } }).map(i => i.key), ["fill", "all", "forms", "all/signup"]);
  assert.deepEqual(RAIL.visibleItems("forms", ASSOC).map(i => i.key), ["fill", "all", "all/signup"]);
  assert.deepEqual(RAIL.visibleItems("forms", REC).map(i => i.key), ["fill", "all", "build", "forms", "all/signup", "all/personal"], "原本四行的順序沒有動，新的兩行接在後面");
});

test("★ 兩行連到「所有表單」那一頁，網址帶著那一種", () => {
  assert.match(RAIL.itemHref(RAIL.itemOf("teamforms", "all/signup"), "zh"), /\/admin\/team-forms\/[^#]*#all\/signup$/);
  assert.match(RAIL.itemHref(RAIL.itemOf("teamforms", "all/personal"), "zh"), /\/admin\/team-forms\/[^#]*#all\/personal$/);
  // 在那一頁上是不重新載入的 #連結
  const h = RAIL.railHTML("teamforms", "all", REC, {}, "en");
  assert.match(h, /href="#all\/signup" data-act="tab" data-t="all\/signup">Sign-up forms</);
  assert.match(h, /href="#all\/personal" data-act="tab" data-t="all\/personal">Personal link</);
});

test("★ 網址、上面那一排、側欄亮的那一行，三個講同一件事", () => {
  // 網址的第二段是哪一種；不認得的當成全部
  assert.equal(UI.allFilterOf("signup"), "signup");
  assert.equal(UI.allFilterOf("personal"), "personal");
  assert.equal(UI.allFilterOf("internal"), "internal");
  for (const bad of ["", undefined, null, "x", "all", "<b>"]) assert.equal(UI.allFilterOf(bad), "");
  // 選了哪一種，網址就是哪一個
  assert.equal(UI.allHash(""), "all");
  assert.equal(UI.allHash("signup"), "all/signup");
  assert.equal(UI.allHash("nope"), "all");
  // 側欄與分頁按下去要去哪裡：以前只認 build 與 all，別的都當成「要我填的」
  assert.equal(UI.tabRoute("all/signup"), "all/signup");
  assert.equal(UI.tabRoute("all/personal"), "all/personal");
  assert.equal(UI.tabRoute("all"), "all");
  assert.equal(UI.tabRoute("build"), "build");
  for (const bad of ["fill", "", undefined, "all/x", "x/signup"]) assert.equal(UI.tabRoute(bad), "fill");
  // 側欄亮哪一行：有那一行、而且這個人看得到，才亮那一行；不然亮「所有表單」
  assert.equal(UI.railTabOf("all", "signup", ASSOC), "all/signup");
  assert.equal(UI.railTabOf("all", "personal", REC), "all/personal");
  assert.equal(UI.railTabOf("all", "personal", ASSOC), "all", "看不到個人連結那一行的人，亮的是所有表單");
  assert.equal(UI.railTabOf("all", "internal", REC), "all", "內部表單與回饋表那兩行開的是別的頁，這裡不亮它們");
  assert.equal(UI.railTabOf("all", "feedback", REC), "all");
  assert.equal(UI.railTabOf("all", "", REC), "all");
  assert.equal(UI.railTabOf("fill", "signup", REC), "fill");
  assert.equal(UI.railTabOf("build", "signup", REC), "build");
  // 亮的真的是那一行，而且只有一行
  const h = RAIL.railHTML("teamforms", UI.railTabOf("all", "signup", REC), REC, {}, "en");
  assert.match(h, /class="rail-item rail-sub on" href="#all\/signup"[^>]*aria-current="page">Sign-up forms/);
  assert.equal((h.match(/rail-sub on"/g) || []).length, 1);
});

test("★ 那一頁照這幾支走：讀網址、按側欄、按上面那一排、畫側欄", () => {
  assert.match(MAIN, /S\.pick = Object\.assign\(\{\}, S\.pick, \{ filter: S\.view === "all" \? UI\.allFilterOf\(parts\[1\]\) : "" \}\)/, "讀網址的時候把那一種放進清單的篩選");
  assert.match(MAIN, /if \(act === "tab"\) \{ e\.preventDefault\(\); go\(UI\.tabRoute\(b\.dataset\.t\)\); return; \}/);
  assert.match(MAIN, /if \(act === "all-filter"\) \{[^\n]*history\.replaceState\(null, "", "#" \+ UI\.allHash\(/, "按上面那一排，網址跟著換（側欄才亮對那一行）");
  assert.match(MAIN, /UI\.railHTML\("teamforms", UI\.railTabOf\(S\.view, S\.pick\.filter, S\.me\), S\.me, counts\)/);
});

test("★ 「怎麼用」：兩行開的是同一頁，用同一段導覽，那一段多講一句側欄", () => {
  const t = RAIL.TOURS.find(x => x.id === "forms-all");
  assert.deepEqual([].concat(t.page), ["teamforms:all", "teamforms:all/signup", "teamforms:all/personal"]);
  const s = t.steps.find(x => x.at === ".main > .chips");
  assert.match(s.b.zh, /側欄/);
  assert.match(s.b.en, /sidebar/);
  assert.ok(s.b.zh.length <= 110 && s.b.en.length <= 240);
});
