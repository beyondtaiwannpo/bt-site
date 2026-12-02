// 「最近更新」（2026-12-02）：右下角那一顆「回報問題、許願功能」裡的第二個分頁，內容是根目錄的 updates.json。
// Paul：「when i click report a bug i can still do that but also theres a tab i can click to see all the version that has been publish
//   sort of like an updates notice so people can see new features and how to use them」
// 這一支守：分頁長什麼樣（回報那一頁照舊是第一個）、清單怎麼印與怎麼找、連結只收站內的資料夾、updates.json 每一則的格式、
// 點進一則那一頁（步驟、截圖、之前與現在）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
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
  assert.equal((html.match(/<article class="fb-up" /g) || []).length, RAIL.UP_PAGE);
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
  assert.equal((RAIL.updatesHTML(many, "en", { q: "title" }).match(/<article class="fb-up" /g) || []).length, 20);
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

// 2026-12-02 Paul：「can you like have each of these tab be clickable into it, and then there's also like a screenshot of their pages and how to use them…
//   If it's new, then there's new page. If it's improved, maybe there's a comparison of like what's old and what's new」
test("★ 每一則點得進去：整張卡與標題那顆按鈕都帶著 id；卡片裡「打開那一頁」照舊是連結", () => {
  const html = RAIL.updatesHTML([up({ id: "2026-01-01-x", link: "admin/records/" })], "en", { base: "https://site/" });
  assert.match(html, /<article class="fb-up" data-fb="up" data-id="2026-01-01-x">/);
  assert.match(html, /<h4><button type="button" class="fb-up-open" data-fb="up" data-id="2026-01-01-x">Title<\/button><\/h4>/);
  assert.match(html, /<span class="fb-up-see">See how it works<\/span><a class="fb-up-link" href="https:\/\/site\/admin\/records\/">Open that page<\/a>/);
  assert.match(RAIL.updatesHTML([up()], "zh"), /<span class="fb-up-see">看怎麼用<\/span>/);
  const src = read("shared/rail.js");
  assert.ok(src.includes('if (b.dataset.fb === "up" && e.target.closest("a")) return;'), "點卡片裡的連結不進那一則");
  assert.ok(src.includes('else if (a === "up") upOpen(b.dataset.id);') && src.includes('else if (a === "back") upBack();'));
});

test("★ 點進去那一頁：回去的按鈕、種類與日期、內文、步驟、截圖、打開那一頁；新的一張圖，變好用的有之前就兩張並排", () => {
  const u = up({ kind: "better", steps: { zh: ["到紀錄", "按學校"], en: ["Open Records", "Press Schools"] }, shot: "2026-01-01-x.jpg", before: "2026-01-01-x-before.jpg", link: "admin/records/#schools" });
  const en = RAIL.updateHTML(u, "en", { base: "https://site/" });
  assert.match(en, /^<div class="fb-one" data-id="2026-01-01-x"><button type="button" class="fb-back" data-fb="back">All updates<\/button>/);
  assert.match(en, /k-better">Improved<\/span><span class="fb-area">Records<\/span><span class="fb-area">1 Jan 2026<\/span>/);
  assert.match(en, /<h3 class="fb-one-h" tabindex="-1">Title<\/h3><p class="fb-one-body">Body<\/p>/);
  assert.match(en, /<h4 class="fb-lab">How to use it<\/h4><ol class="fb-steps"><li>Open Records<\/li><li>Press Schools<\/li><\/ol>/);
  assert.match(en, /<div class="fb-shots two"><figure class="fb-shot"><figcaption>Before<\/figcaption><a href="https:\/\/site\/updates\/2026-01-01-x-before\.jpg" target="_blank" rel="noopener"><img src="https:\/\/site\/updates\/2026-01-01-x-before\.jpg" loading="lazy" decoding="async" alt="Title: screenshot, Before"><\/a><\/figure><figure class="fb-shot"><figcaption>Now<\/figcaption>/);
  assert.match(en, /made-up sample data/);
  assert.match(en, /<p class="fb-one-go"><a class="fb-btn" href="https:\/\/site\/admin\/records\/#schools">Open that page<\/a><\/p><\/div>$/);
  const zh = RAIL.updateHTML(u, "zh", {});
  assert.match(zh, /<ol class="fb-steps"><li>到紀錄<\/li><li>按學校<\/li><\/ol>/); assert.match(zh, /<figcaption>之前<\/figcaption>/); assert.match(zh, /<figcaption>現在<\/figcaption>/);
  // 只有現在的畫面：一張，沒有「之前、現在」的字
  const one = RAIL.updateHTML(up({ shot: "a.jpg" }), "en", {});
  assert.match(one, /<div class="fb-shots"><figure class="fb-shot"><a href="updates\/a\.jpg"/); assert.doesNotMatch(one, /figcaption/);
  // 只有之前沒有現在：不印圖。什麼都沒有：只有字。
  assert.doesNotMatch(RAIL.updateHTML(up({ before: "a.jpg" }), "en", {}), /<img/);
  const bare = RAIL.updateHTML(up(), "en", {});
  assert.doesNotMatch(bare, /fb-steps|<img|fb-one-go/);
  // 檔名只收一段小寫英數加連字號：別的網站、往上一層、有斜線的都不印
  for (const ok of ["2026-12-02-whats-new.jpg", "a.png", "x-before.webp"]) assert.ok(RAIL.updateShotOk(ok), ok);
  for (const no of ["", null, "../x.jpg", "a/b.jpg", "https://evil.example/x.jpg", "x.svg", "x.jpg?y", "X.JPG", "x.jpg onerror=1"]) assert.ok(!RAIL.updateShotOk(no), String(no));
  assert.doesNotMatch(RAIL.updateHTML(up({ shot: "https://evil.example/x.jpg" }), "en", {}), /<img/);
  // 字都跳脫過
  const bad = RAIL.updateHTML(up({ title: { zh: "x", en: "<b>" }, steps: { zh: [], en: ["<img onerror=1>", "", 5] } }), "en", {});
  assert.doesNotMatch(bad, /<b>|<img/); assert.match(bad, /<li>&lt;img onerror=1&gt;<\/li><\/ol>/, "空的與不是字的步驟不印");
  assert.equal(RAIL.updateHTML(null, "en"), ""); assert.equal(RAIL.updateHTML({ id: "x" }, "en"), "");
  // 找的時候步驟裡的字也算
  assert.deepEqual(RAIL.updatesFilter([u], "press schools").map(x => x.id), ["2026-01-01-x"]);
});

test("★ 點進去與回來在瀏覽器裡怎麼接：格子變寬、找的那一格收起來；回來捲回原本的地方；換分頁與重新打開都回到清單", () => {
  const src = read("shared/rail.js"), css = read("shared/rail.css");
  assert.ok(src.includes('d.classList.toggle("wide", !!one); d.classList.toggle("pair", !!(one && updateShotOk(one.shot) && updateShotOk(one.before)));'));
  assert.ok(css.includes(".fb-find[hidden],.fb-lede[hidden]{display:none}"), "收起來的那一格真的要不見（.fb-find 自己有 display）");
  assert.ok(src.includes('h.querySelectorAll("#fb-pane-news > .fb-lede, #fb-pane-news > .fb-find").forEach(el => { el.hidden = !!one; });'));
  assert.match(src, /function upOpen\(id\) \{[\s\S]*?upTop = d\.scrollTop; upOne = id; upDraw\(\); d\.scrollTop = 0;/);
  assert.match(src, /function upBack\(\) \{[\s\S]*?upOne = ""; upDraw\(\); d\.scrollTop = upTop;/);
  assert.ok(src.includes('upOne = ""; upDraw();\n  upLoad()'), "切到最近更新那一頁永遠從清單開始");
  for (const c of [".fb-dlg.wide{", ".fb-steps li::before{", ".fb-shot img{", ".fb-back{", ".fb-up-open{", ".fb-dlg.wide.pair{", "@media (min-width:1000px){.fb-shots.two{grid-template-columns:1fr 1fr}}"]) assert.ok(css.includes(c), c);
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
    // 步驟（選填）：中英各一串，一樣多步，二到四步；中文一步最多 60 個字、英文 130
    if (u.steps !== undefined) {
      assert.ok(Array.isArray(u.steps.zh) && Array.isArray(u.steps.en) && u.steps.zh.length === u.steps.en.length && u.steps.zh.length >= 2 && u.steps.zh.length <= 4, "步驟：" + at);
      for (const x of u.steps.zh) assert.ok(typeof x === "string" && x.trim() && len(x) <= 60, "中文步驟太長或空的：" + at);
      for (const x of u.steps.en) assert.ok(typeof x === "string" && x.trim() && len(x) <= 130, "英文步驟太長或空的：" + at);
    }
    // 截圖（選填）：檔名要收得進去，檔案要真的在 updates/；有之前就一定要有現在；一張不超過 400 KB
    for (const f of ["shot", "before"]) if (u[f] !== undefined) {
      assert.ok(RAIL.updateShotOk(u[f]), f + " 的檔名：" + at);
      const file = new URL("../updates/" + u[f], import.meta.url);
      assert.ok(existsSync(file), "updates/ 裡沒有這張圖：" + u[f]);
      assert.ok(statSync(file).size <= 400 * 1024, "圖太大（超過 400 KB）：" + u[f]);
    }
    if (u.before !== undefined) assert.ok(u.shot !== undefined, "有之前的圖就要有現在的：" + at);
    const all = [u.area, u.title, u.body].map(x => x.zh + " " + x.en).concat(u.steps ? [...u.steps.zh, ...u.steps.en] : []).join(" ");
    assert.doesNotMatch(all, /[—–]| - |\p{Extended_Pictographic}/u, "破折號或 emoji：" + at);
    assert.doesNotMatch(all, /\bPaul\b|Supabase|\bSQL\b|migration|遷移檔|\bcommit\b|\bRPC\b/i, "人名或工程用語：" + at);
    assert.doesNotMatch(u.title.zh + u.body.zh + u.area.zh + (u.steps ? u.steps.zh.join("") : ""), /[,;!?](?![A-Za-z0-9 ])|\(|\)/, "中文裡的半形標點：" + at);
  }
  assert.equal(RAIL.updatesFilter(LIST, "").length, LIST.length, "每一則畫面都印得出來");
});
