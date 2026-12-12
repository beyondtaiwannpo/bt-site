// 2026-11-29 Paul 貼了三張圖：
//   「the workspace took too much space in roster. Also why doesn't request have an icon. And what is the purpose of marketing tab?
//     like right now its not a project nor tool and it doesn't live under marketing」
// 三件事各一條：名單的工作區那一格收起來、提需求有圖示、大學介紹貼文與 IG 搬到 Marketing Team 那一行底下。
import { test } from "node:test";
import assert from "node:assert/strict";
import * as RAIL from "../shared/rail.js";
import { rosterHTML, wsCellHTML, WS_INLINE, setLang } from "../admin/people/src/ui.js";

const cadre = (ws, extra) => ({ role: "cadre", board: "member", team: "", name: "測試", ws, ...extra });

test("★ 名單的工作區那一格：三格以內照舊一格一個標籤，超過收成一行（幾個、每一級幾個），點了才打開整份", () => {
  setLang("zh");
  const few = [{ id: "apps", level: "view" }, { id: "res:Marketing Team", level: "edit" }, { id: "passport", level: "manage" }];
  assert.equal(few.length, WS_INLINE);
  const a = wsCellHTML(few, []);
  assert.doesNotMatch(a, /<details/);
  assert.equal((a.match(/<span class="tag">/g) || []).length, 3);
  const many = RAIL.TEAMS.map(t => ({ id: "res:" + t, level: "manage" })).concat([{ id: "apps", level: "edit" }, { id: "passport", level: "view" }, { id: "custom:records", level: "view" }]);
  const b = wsCellHTML(many, []);
  assert.match(b, /^<details class="ro-wsd"><summary><b>9 個工作區<\/b><span class="mini">管 6・改 1・看 2<\/span><\/summary><div class="ro-wsd-all">/);
  assert.doesNotMatch(b, /<details[^>]* open/, "預設收著");
  assert.equal((b.match(/<span class="tag">/g) || []).length, 9, "打開之後每一格都還在，沒有少印");
  setLang("en");
  assert.match(wsCellHTML(many, []), /<b>9 workspaces<\/b><span class="mini">Manage 6 · Edit 1 · View 2<\/span>/);
  setLang("zh");
  // 名單那一列真的用這一支。
  const p = { person_id: "p1", profile_id: "u1", role: "cadre", board_role: "president", name_zh: "甲", name_en: "A", team: "", positions: [{ term: "2026-27", title_zh: "", title_en: "Co-President", team: "" }], workspaces: many, maybe_dup: null };
  const h = rosterHTML([p], [{ id: "2026-27", status: "current" }], "u9", true, "", false, null, []);
  assert.match(h, /<td class="t-ws"><details class="ro-wsd">/);
});

test("★ 提需求那一行有圖示；側欄上每一行都有圖示", () => {
  const me = cadre({ "custom:calendar": "view", "custom:meetings": "view", "custom:projects": "view", "custom:forms": "view", "custom:records": "view", passport: "view", "custom:website": "edit" });
  const h = RAIL.railHTML("home", "home", me, {}, "en");
  const row = h.slice(h.indexOf("<b>Request</b>") - 600, h.indexOf("<b>Request</b>"));
  assert.match(row.slice(row.lastIndexOf("<a ")), /<svg class="rail-ico"[^>]*><path d="M21 3L3 10\.5l7 2\.5 2\.5 7z"\/>/);
  assert.doesNotMatch(h, /<svg class="rail-ico"[^>]*><\/svg>/, "沒有空的圖示");
});

test("★ 大學介紹貼文與 IG 在 Marketing Team 那一行底下，不再自己一行標「指派」；誰看得到沒有變", () => {
  const A = RAIL.AREAS.find(a => a.key === "marketing");
  assert.deepEqual([A.sec, A.team], ["team", "Marketing Team"]);
  assert.equal(RAIL.AREAS.filter(a => a.sec === "ws").length, 0, "「我的工作區」只剩 team 那幾行");
  // 2026-12-11 上面那一排只剩「貼文系列」（大學介紹貼文與 Instagram 收起來了，見 shared/rail.js）。
  assert.deepEqual(RAIL.ITEMS.filter(i => i.group === "marketing").map(i => i.key), ["series"]);
  assert.equal(RAIL.ITEMS.find(i => i.group === "marketing" && i.key === "series").who, "ws:res:Marketing Team|custom:marketing-requests");
  // Marketing 的人：Marketing 那一行底下有「貼文與 IG」，連到 /admin/marketing/；整個側欄沒有「指派」那個小標。
  const mk = cadre({ "res:Marketing Team": "edit" }, { team: "Marketing Team" });
  const h = RAIL.railHTML("home", "home", mk, {}, "en");
  assert.match(h, /<a class="rail-item rail-sub" href="\/admin\/marketing\/\?lang=en#series">Posts &amp; Instagram<\/a>/);
  assert.doesNotMatch(h, /Assigned/);
  assert.doesNotMatch(h, /<b>Marketing<\/b><small>/, "沒有另外一行 Marketing");
  // 在那一頁上：Marketing 那一行展開，「貼文與 IG」亮著；內容區上方那一排照樣有兩頁（側欄不列每一頁）。
  const on = RAIL.railHTML("marketing", "series", mk, {}, "zh");
  assert.match(on, /rail-team here"[\s\S]*?<a class="rail-item rail-sub on" href="#series" data-act="tab" data-t="series" aria-current="page">貼文與 IG<\/a>/);
  const tabs = RAIL.areaTabsHTML("marketing", "series", mk, "zh");
  assert.doesNotMatch(tabs, /大學介紹貼文|>Instagram</, "大學介紹貼文與 Instagram 收起來了");
  // 只被派進需求單的人（不在 Marketing）：多一行 Marketing，底下有這兩樣。
  const rq = RAIL.railHTML("home", "home", cadre({ "custom:marketing-requests": "edit" }), {}, "en");
  assert.match(rq, /<b>Marketing<\/b>/); assert.match(rq, /Posts &amp; Instagram/); assert.match(rq, /Requests from people/);
  // 六個 team 都派了的人：收成 Teams 一行，Marketing 後面接這兩樣。
  const all = cadre(Object.fromEntries(RAIL.TEAMS.map(t => ["res:" + t, "manage"]).concat([["custom:marketing-requests", "manage"]])));
  assert.match(RAIL.railHTML("home", "home", all, {}, "en"), />Marketing<\/a><a class="rail-item rail-sub rail-sub2" href="\/admin\/marketing\/\?lang=en#series">Posts &amp; Instagram<\/a><a class="rail-item rail-sub rail-sub2" href="\/admin\/\?lang=en#requests">Requests from people<\/a>/);
  // 沒被派的幹部看不到。
  assert.doesNotMatch(RAIL.railHTML("home", "home", cadre({ "res:Curriculum Team": "edit" }), {}, "en"), /Posts &amp; Instagram/);
});

// 同一天 Paul 貼著紀錄的名錄：「why does the people I clicked becomes dark?」「why do we need a underscore?」
test("★ 後台的連結一律墨色、點過不變色；清單上當標題的名字不畫底線", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync("admin/admin.css", "utf8");
  assert.match(css, /^:where\(#bt-root\) a\{color:var\(--ink\)\}$/m, "最弱的一條，有自己顏色的照舊蓋得過");
  assert.match(css, /^\.fhead a\{text-decoration:none\}$/m);
  assert.match(css, /^\.fhead a:hover\{text-decoration:underline/m, "滑過去才有底線");
  assert.doesNotMatch(css, /a:visited/, "不另外給點過的顏色");
});

// 同一天：「they look like they are just word with a link… I mean all places with these clickable data」
test("★ 名字是連結的那一列整列點得到：空白處開那個名字，按鈕、勾、別的連結照舊；樣式只認 .fhead a 與 td.t-main a", async () => {
  const link = { tag: "a" };
  const row = sel => ({ querySelector: q => (q === ".fhead a[href], td.t-main a[href]" ? sel : null) });
  // 假的 DOM 節點：closest(選擇器) 回它在不在那種東西裡面。
  const node = (inside, r) => ({ closest: q => (q.startsWith("a, button") ? (inside ? {} : null) : q === ".flist > li, .table tbody tr" ? r : null) });
  assert.equal(RAIL.rowLink(node(false, row(link))), link, "點空白處：開那個名字");
  assert.equal(RAIL.rowLink(node(true, row(link))), null, "點在按鈕、勾、下拉、別的連結上：不搶");
  assert.equal(RAIL.rowLink(node(false, row(null))), null, "名字不是連結的列：不動");
  assert.equal(RAIL.rowLink(node(false, null)), null, "不在任何一列裡");
  assert.equal(RAIL.rowLink(null), null);
  let n = 0; const a = { click: () => n++ };
  RAIL.openRow({ target: node(false, row(a)) }); assert.equal(n, 1);
  RAIL.openRow({ target: node(false, row(a)), defaultPrevented: true }); RAIL.openRow({ target: node(false, row(a)), button: 2 }); assert.equal(n, 1, "別人處理過的、右鍵的不算");
  const { readFileSync } = await import("node:fs");
  const css = readFileSync("admin/admin.css", "utf8"), js = readFileSync("shared/rail.js", "utf8");
  assert.match(js, /document\.addEventListener\("click", openRow\)/);
  assert.match(css, /\.flist > li:has\(\.fhead a\):hover\{background:/); assert.match(css, /\.table tbody tr:has\(td\.t-main a\):hover\{background:/);
  assert.match(css, /@media \(min-width:1000px\)\{\s*\.flist > li:has\(> \.fhead a\),\.flist > li > div:has\(> \.fhead a\)\{display:grid/, "寬螢幕兩欄");
  // 用得到這個樣子的幾張清單，名字都還是包在連結裡。
  const rec = readFileSync("admin/records/src/ui.js", "utf8");
  assert.ok((rec.match(/class="fhead"><a href/g) || []).length >= 5); assert.ok((rec.match(/<td class="t-main">(\$\{[^<]*)?<a href/g) || []).length >= 3);
  assert.match(readFileSync("admin/team-forms/src/ui.js", "utf8"), /class="fhead"><a href="#build\//);
});

// 同一天：「change ask marketing to marketing request and why is it blue?」
test("★ 首頁右上角三顆長得一樣（都是外框），英文叫 Marketing request", async () => {
  const H = await import("../home/src/ui.js");
  const me = { role: "cadre", board: "member", ws: { "res:Curriculum Team": "edit" } };
  H.setLang("en");
  const h = H.quickHTML(me);
  assert.equal((h.match(/<a class="btn ghost sm"/g) || []).length, 3); assert.doesNotMatch(h, /<a class="btn sm"/);
  assert.match(h, />Marketing request<\/a>/); assert.doesNotMatch(h, /Ask Marketing/);
  assert.equal(RAIL.ITEMS.find(i => i.key === "request").label.en, "Marketing request");
  H.setLang("zh");
  assert.match(H.quickHTML(me), />跟 Marketing 提需求<\/a>/);
});
