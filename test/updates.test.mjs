// 「最近更新」（2026-12-02）：右下角那一顆「回報問題、許願功能」裡的第二個分頁，內容是根目錄的 updates.json。
// Paul：「when i click report a bug i can still do that but also theres a tab i can click to see all the version that has been publish
//   sort of like an updates notice so people can see new features and how to use them」
// 這一支守：分頁長什麼樣（回報那一頁照舊是第一個）、清單怎麼印與怎麼找、連結只收站內的資料夾、updates.json 每一則的格式。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import * as RAIL from "../shared/rail.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const FILE = JSON.parse(read("updates.json")), LIST = FILE.updates;
const up = o => ({ id: "2026-01-01-x", date: "2026-01-01", kind: "new", area: { zh: "紀錄", en: "Records" }, title: { zh: "標題", en: "Title" }, body: { zh: "內文", en: "Body" }, ...o });

test("★ 那一格多了兩個分頁：回報在前面而且預設開著，原本的表單一樣都在；最近更新那一頁有找的那一格", () => {
  const en = RAIL.feedbackHTML("en"), zh = RAIL.feedbackHTML("zh");
  assert.match(en, /<div class="fb-tabs" role="tablist"[^>]*><button type="button" role="tab" class="fb-tab on" id="fb-tab-report" data-fb="tab" data-tab="report" aria-selected="true"[^>]*>Report<\/button><button type="button" role="tab" class="fb-tab" id="fb-tab-news" data-fb="tab" data-tab="news" aria-selected="false"[^>]*>What&#39;s new<span class="fb-dot" hidden><\/span><\/button>/);
  assert.match(en, /<div class="fb-pane" id="fb-pane-report" role="tabpanel" aria-labelledby="fb-tab-report">\s*<p class="fb-lede">This goes to the people in Senior/);
  assert.match(en, /<div class="fb-pane" id="fb-pane-news" role="tabpanel" aria-labelledby="fb-tab-news" hidden>/);
  for (const c of ['name="fb-kind" value="bug" checked', 'id="fb-body"', 'data-fb="files"', 'data-fb="send"']) assert.ok(en.indexOf(c) > en.indexOf('id="fb-pane-report"') && en.indexOf(c) < en.indexOf('id="fb-pane-news"'), c);
  assert.match(en, /<input type="search" class="fb-find" placeholder="Search updates"/);
  assert.match(zh, />回報<\/button>/); assert.match(zh, />最近更新<span class="fb-dot" hidden>/);
  assert.match(en, /<h2 id="fb-h" data-report="Report a bug or ask for a feature" data-news="What&#39;s new on the site">Report a bug or ask for a feature<\/h2>/);
  assert.match(en, /class="fb-fab"[^>]*>[\s\S]*?<span class="fb-dot" hidden><\/span><\/button>/, "按鈕上的點平常是藏著的");
});

test("★ 清單：照日期分段、新的在上面；種類印成字；一頁十二則，剩下的按了再出來；字都跳脫過", () => {
  const list = Array.from({ length: 30 }, (_, i) => up({ id: "u" + i, date: i < 2 ? "2026-12-02" : "2026-11-30", kind: ["new", "better", "fixed"][i % 3], title: { zh: "標題" + i, en: "Title " + i } }));
  const html = RAIL.updatesHTML(list, "en", { base: "https://site/" });
  assert.equal((html.match(/<article class="fb-up">/g) || []).length, RAIL.UP_PAGE);
  assert.equal(RAIL.UP_PAGE, 12);
  assert.deepEqual([...html.matchAll(/<h3 class="fb-day">([^<]+)</g)].map(m => m[1]), ["2 Dec 2026", "30 Nov 2026"]);
  assert.match(html, /<span class="fb-tag k-new">New<\/span><span class="fb-area">Records<\/span>/);
  assert.match(html, /k-better">Improved</); assert.match(html, /k-fixed">Fixed</);
  assert.match(html, /data-fb="more">Show 12 more</);
  assert.match(RAIL.updatesHTML(list, "en", { shown: 24 }), /data-fb="more">Show 6 more</);
  assert.doesNotMatch(RAIL.updatesHTML(list, "en", { shown: 36 }), /data-fb="more"/);
  assert.match(RAIL.updatesHTML(list, "zh"), /<h3 class="fb-day">2026 年 12 月 2 日<\/h3>/);
  assert.match(RAIL.updatesHTML(list, "zh"), /k-new">新功能</);
  const bad = RAIL.updatesHTML([up({ title: { zh: "x", en: "<img onerror=1>" }, body: { zh: "x", en: "a & <b>" }, area: { zh: "x", en: "<i>" } })], "en");
  assert.doesNotMatch(bad, /<img|<b>|<i>/); assert.match(bad, /&lt;img onerror=1&gt;/);
  assert.match(RAIL.updatesHTML([], "en"), /No updates yet\./);
  assert.match(RAIL.updatesHTML(null, "zh"), /還沒有任何一則更新。/);
  assert.match(RAIL.updatesHTML([up({ kind: "weird" })], "en"), /k-better">Improved</, "不認得的種類當成變好用");
});

test("★ 找：每一個詞都要出現（標題、內文、在哪裡，中英都算）；找的時候不分頁；找不到講一句", () => {
  const list = [up({ id: "a", title: { zh: "搜尋框找得到人", en: "Search finds people" } }), up({ id: "b", area: { zh: "活動", en: "Events" }, body: { zh: "講者的照片", en: "Speaker photos" } }), { id: "", title: {}, body: {} }, null];
  assert.deepEqual(RAIL.updatesFilter(list, "").map(u => u.id), ["a", "b"], "沒有 id 的、空的不算");
  assert.deepEqual(RAIL.updatesFilter(list, "PEOPLE search").map(u => u.id), ["a"]);
  assert.deepEqual(RAIL.updatesFilter(list, "講者").map(u => u.id), ["b"]);
  assert.deepEqual(RAIL.updatesFilter(list, "events photos").map(u => u.id), ["b"]);
  assert.deepEqual(RAIL.updatesFilter(list, "people photos"), []);
  assert.match(RAIL.updatesHTML(list, "en", { q: "zzz" }), /No update mentions that\./);
  const many = Array.from({ length: 20 }, (_, i) => up({ id: "m" + i }));
  assert.equal((RAIL.updatesHTML(many, "en", { q: "title" }).match(/fb-up"/g) || []).length, 20);
});

test("★ 連結只收站內的資料夾：別的網站、javascript:、兩條斜線開頭的一律不印成連結", () => {
  for (const ok of ["admin/records/", "admin/records/#schools", "home/#calendar", "admin/team-forms/#all", "team/"]) assert.ok(RAIL.updateLinkOk(ok), ok);
  for (const no of ["", null, "/admin/", "//evil.example/", "https://evil.example/", "javascript:alert(1)/", "admin/records", "admin//records/", "admin/?x=1", "a b/"]) assert.ok(!RAIL.updateLinkOk(no), String(no));
  assert.match(RAIL.updatesHTML([up({ link: "admin/records/#schools" })], "en", { base: "https://site/" }), /<a class="fb-up-link" href="https:\/\/site\/admin\/records\/#schools">Open that page<\/a>/);
  assert.doesNotMatch(RAIL.updatesHTML([up({ link: "https://evil.example/" })], "en", { base: "https://site/" }), /<a /);
  assert.equal(RAIL.updateDay("2026-01-09", "en"), "9 Jan 2026"); assert.equal(RAIL.updateDay("nope", "en"), "");
});

test("★ 這一段在瀏覽器裡怎麼接：點到分頁才拿整份；有沒有新的只問一次而且不擋頁面；記在瀏覽器的每一句都包 try；每一次打開都先回到回報", () => {
  const src = read("shared/rail.js");
  assert.ok(src.includes('new URL("../updates.json", import.meta.url)'), "從 shared/ 往上一層拿，哪一頁都一樣");
  assert.match(src, /const upGet = \(store, k\) => \{ try \{/); assert.match(src, /const upSet = \(store, k, v\) => \{ try \{/);
  assert.match(src, /requestIdleCallback\(go, \{ timeout: 4000 \}\)/);
  assert.ok(src.includes('if (a === "open") { if (!d.open) { upTab("report"); d.showModal(); }'));
  assert.ok(src.includes('upSet("l", UP_SEEN, list[0].id)'), "打開最近更新才算看過");
  const css = read("shared/rail.css");
  for (const c of [".fb-tabs{", ".fb-tab.on{", ".fb-fab .fb-dot{", ".fb-up{", ".fb-tag.k-fixed{", ".fb-find{"]) assert.ok(css.includes(c), c);
});

test("★ updates.json：每一則有 id、日期、種類、中英的標題與內文；新的在上面；字數、連結、不該出現的字", () => {
  assert.ok(Array.isArray(FILE._readme) && FILE._readme.length >= 3, "最上面有怎麼加一則的說明");
  assert.ok(LIST.length >= 40);
  const ids = new Set(), len = s => [...s].length;
  let prev = "9999-99-99";
  for (const u of LIST) {
    const at = u.id;
    assert.match(u.id, /^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/, at); assert.ok(!ids.has(u.id), "id 重複：" + at); ids.add(u.id);
    assert.match(u.date, /^\d{4}-\d{2}-\d{2}$/, at); assert.ok(!Number.isNaN(Date.parse(u.date)), at);
    assert.ok(u.id.startsWith(u.date), "id 開頭是日期：" + at);
    assert.ok(u.date <= prev, "新的要在上面：" + at); prev = u.date;
    assert.ok(["new", "better", "fixed"].includes(u.kind), at);
    for (const f of ["area", "title", "body"]) assert.ok(u[f] && typeof u[f].zh === "string" && u[f].zh.trim() && typeof u[f].en === "string" && u[f].en.trim(), at + " " + f);
    assert.ok(len(u.title.zh) <= 30 && len(u.title.en) <= 70, "標題太長：" + at);
    assert.ok(len(u.body.zh) <= 140 && len(u.body.en) <= 320, "內文太長：" + at);
    if (u.link !== undefined) {
      assert.ok(RAIL.updateLinkOk(u.link), "連結：" + at);
      assert.ok(existsSync(new URL("../" + u.link.split("#")[0] + "index.html", import.meta.url)), "那個資料夾沒有 index.html：" + at);
    }
    const all = [u.area, u.title, u.body].map(x => x.zh + " " + x.en).join(" ");
    assert.doesNotMatch(all, /[—–]| - |\p{Extended_Pictographic}/u, "破折號或 emoji：" + at);
    assert.doesNotMatch(all, /\bPaul\b|Supabase|\bSQL\b|migration|遷移檔|\bcommit\b|\bRPC\b/i, "人名或工程用語：" + at);
    assert.doesNotMatch(u.title.zh + u.body.zh + u.area.zh, /[,;!?](?![A-Za-z0-9 ])|\(|\)/, "中文裡的半形標點：" + at);
  }
  assert.equal(RAIL.updatesFilter(LIST, "").length, LIST.length, "每一則畫面都印得出來");
});
