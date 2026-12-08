// /resources/ 與後台的資源那一頁（批 5，2026-09-08）。
import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../resources/src/ui.js";
import * as M from "../admin/site/src/ui.js";
// 後台 2026-10-19 起有中英切換，字典預設英文；這一支斷言的是中文，所以先切成中文。
M.setLang("zh");

const items = [
  { id: "1", kind: "book", title: "College Resource Book", blurb: "從高一到送出申請的完整時程。",
    url: "https://drive.google.com/x" },
  { id: "2", kind: "pdf", title: "申請文書怎麼開頭", blurb: "六個真的被錄取的開頭段落。" },
];

// ⚠ 這一條守的是 2026-09-07「全部要登入」那個決定的**補償設計**：
// 標題與介紹公開，只有連結要登入。全部鎖起來的話 Google 就搜不到，
// 而那是外人找到 BT 最有效的一條路。
const DAY = { "custom:calendar": "edit", "custom:meetings": "edit", "custom:projects": "edit", "custom:forms": "edit", "custom:my-passport": "edit", "custom:venues": "edit" };  // 2027-01-24：整個 BT 每天用的六樣

// 2027-02-16：清單變成一張一張的卡，點下去是那一篇自己的頁（/resources/?r=<id>）。連結搬到那一篇裡面，
// 「標題公開、連結要登入」這條規矩沒有變。那一篇拿到的資料是資料庫 public_resource() 回的：沒登入的人 url 是空的、只有 has_link。
const art = (o) => Object.assign({ id: "1", kind: "book", title: "College Resource Book", blurb: "從高一到送出申請的完整時程。",
  status: "published", body: "", cover_url: null, has_link: true, url: null, parts: [] }, o || {});

test("★ 清單：標題與介紹看得到，每一筆是一條連到那一篇的連結，清單上沒有任何外部連結", () => {
  for (const signedIn of [false, true]) {
    const h = R.listHTML(items, signedIn, false);
    assert.match(h, /College Resource Book/);
    assert.match(h, /從高一到送出申請的完整時程/);
    assert.ok(!h.includes("drive.google.com"), "清單上不該出現連結");
    assert.match(h, /<a class="rcard" href="\.\/\?r=1&amp;lang=zh">/);
  }
  assert.match(R.listHTML(items, false, true), /href="\.\/\?r=1&amp;lang=en"/, "英文版的卡帶著語言");
});

test("★ 那一篇，沒登入：標題、介紹、內文看得到，連結沒有，只有一顆「登入就拿得到」", () => {
  const h = R.articleHTML(art({ body: "## 這本書怎麼用\n\n先看時程。" }), false, false);
  assert.match(h, /<h1>College Resource Book<\/h1>/);
  assert.match(h, /從高一到送出申請的完整時程/);
  assert.match(h, /<h3>這本書怎麼用<\/h3>/);
  assert.ok(!h.includes("drive.google.com"), "沒登入不該出現連結");
  assert.match(h, /登入就拿得到/);
  assert.match(h, /data-act="signin"/);
  assert.match(h, /這些東西是免費的/, "有鎖著的連結才勸他登入");
});

test("那一篇，登入了：連結變成真的可以點的按鈕，而且開新分頁", () => {
  const h = R.articleHTML(art({ url: "https://drive.google.com/x" }), true, false);
  assert.match(h, /href="https:\/\/drive\.google\.com\/x"/);
  assert.match(h, /rel="noopener noreferrer"/, "開新分頁一定要有 noopener");
  assert.match(h, /打開 drive\.google\.com/, "按鈕上寫要去哪裡");
  assert.doesNotMatch(h, /這些東西是免費的/, "已經登入就不要再勸他登入");
});

test("那一篇沒有任何連結：不畫按鈕，也不勸人登入", () => {
  for (const signedIn of [false, true]) {
    const h = R.articleHTML(art({ has_link: false }), signedIn, false);
    assert.doesNotMatch(h, /class="btn/);
    assert.doesNotMatch(h, /這些東西是免費的/);
  }
});

test("類型用文字不用圖示", () => {
  assert.match(R.listHTML(items, false, false), /手冊/);
  assert.match(R.listHTML(items, false, true), /Book/);
});

test("什麼都沒有的時候說一句話", () => {
  assert.match(R.listHTML([], false, false), /還沒有放上來的東西/);
  assert.match(R.listHTML([], true, true), /Nothing here yet/);
});

test("跳脫：標題與連結都要跳脫", () => {
  const bad = { id: 'x"><script>', kind: "pdf", title: '<img src=x>', blurb: "", url: 'https://a"onmouseover="alert(1)' };
  for (const h of [R.listHTML([bad], true, false), R.articleHTML(art(bad), true, false)]) {
    assert.ok(!h.includes("<img src=x"));
    assert.ok(!h.includes('"onmouseover='));
    assert.ok(!h.includes("<script>"));
  }
});

// ── 後台 ──────────────────────────────────────────────────────────────
test("後台的資源清單：草稿與已發布分得出來，連結看得到", () => {
  const h = M.resListHTML([{ ...items[0], status: "published" },
                           { ...items[1], url: "https://x", status: "draft" }], true, "");
  assert.match(h, /已發布/);
  assert.match(h, /還在寫/);
  assert.match(h, /drive\.google\.com/);
});

test("一般幹部改不動資源", () => {
  const h = M.resListHTML([{ ...items[0], status: "published" }], false, "");
  assert.doesNotMatch(h, /data-act="res-new"/);
  assert.doesNotMatch(h, /data-act="res-edit"/);
});

// ⚠ Drive 的分享權限設錯，網站看不出來，而學生看到的是一頁「你需要存取權」。
test("★ 編輯頁一定要有那句「用無痕視窗自己點一次」", () => {
  const h = M.resEditHTML(null, "", false);
  assert.match(h, /無痕視窗/);
  assert.match(h, /你需要存取權/);
});

// 2026-11-06 自動儲存：既有的資源改了就存，狀態變成一顆上架／下架鈕；新的一筆還是一顆「新增」鈕加狀態下拉。
test("編輯頁：既有的在自動儲存容器裡、留上架下架與刪掉；新的留新增鈕", () => {
  const old = M.resEditHTML(items[0], "", false);
  assert.match(old, /<div data-autosave="res-save" data-id="1">/);
  assert.doesNotMatch(old, /data-act="res-save"/); assert.doesNotMatch(old, /id="rstatus"/);
  assert.match(old, /<span class="autosave" data-for="res-save">/);
  assert.match(old, /data-act="res-status" data-id="1" data-to="published"/, "草稿那一筆的鈕是上架");
  assert.match(M.resEditHTML({ ...items[0], status: "published" }, "", false), /data-act="res-status" data-id="1" data-to="draft"/, "上架的那一筆是下架");
  assert.match(old, /data-act="res-del" data-id="1"/);
  for (const n of ["title", "blurb", "kind", "ord", "team", "url"]) assert.match(old, new RegExp(`name="${n}"`), n);
  const fresh = M.resEditHTML(null, "", false);
  assert.match(fresh, /data-act="res-save"/); assert.match(fresh, /id="rstatus" name="status"/);
  assert.doesNotMatch(fresh, /data-autosave/); assert.doesNotMatch(fresh, /res-status/);
});

test("編輯頁講清楚介紹是公開的（那是搜尋引擎唯一看得到的東西）", () => {
  assert.match(M.resEditHTML(null, "", false), /Google 也看得到/);
});

// 2026-10-15 後台拆資料夾：資源在「對外」那一組（/admin/site/），所有幹部進得去；
// 申請在 /admin/ 首頁，從分組列過去。
test("資源分頁是這一組的第一個分頁，當前的那一個有標記", () => {
  // 2026-11-27：資源庫只畫給改得動的人，一般幹部（tabsHTML 的 false）沒有。
  // 2026-11-28：Co-President（tabsHTML 的 true）沒被派進任何 team 也沒有（Senior 不再是萬能鑰匙）；當前那一個有標記拿團隊頁看。
  assert.doesNotMatch(M.tabsHTML("res", true), /data-t="res"/);
  assert.doesNotMatch(M.tabsHTML("res", false), /data-t="res"/);
  assert.match(M.tabsHTML("team", true), /class="rail-item on" href="#team" data-act="tab" data-t="team"/);
  assert.ok(!M.tabsHTML("res", false).includes('data-t="team"'), "一般幹部看不到團隊頁那個分頁");
  // 2026-11-27 第二版：資源庫在改得動的那個 team 底下；「對外網站」那一行只給被派進對外網站（custom:website）的人。
  const ed = { role: "cadre", board: "member", team: "", name: "王平", ws: { ...DAY, "res:Curriculum Team": "edit" } };
  const rail = M.railHTML("site", "res", ed);
  assert.ok(rail.includes('href="/admin/?lang=zh#projects"'), "側欄上有專案");
  assert.match(rail, /rail-team here"[\s\S]*?<a class="rail-item rail-sub on" href="#res" data-act="tab" data-t="res" aria-current="page">資源庫<\/a>/, "Curriculum 那一行展開，資源庫亮著");
  assert.ok(!rail.includes("<b>對外網站</b>"), "沒被派進對外網站的人沒有那一行");
  assert.ok(M.railHTML("site", "res", { ...ed, ws: { ...ed.ws, "custom:website": "edit" } }).includes('class="rail-item rail-area here" href="#history"'), "被派進去的人：對外網站那一行亮著（點下去先是歷史之路）");
  assert.ok(!M.railHTML("site", "res", { role: "cadre", board: "member", team: "", name: "王平" }).includes("<b>對外網站</b>"), "一般幹部沒有對外網站那一行");
});
