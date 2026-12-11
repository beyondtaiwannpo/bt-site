// /team/ 每個 team 名單下面的那一塊（2026-12-09）。跑法：node --test test/team-extras.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POSTS, teamPosts, postCardHTML, postsHTML, igEmbedSrc, igScale, SERIES, seriesHTML, seriesPanelHTML } from "../team/src/extras.js";

const page = readFileSync("team/index.html", "utf8");
const part = l => page.slice(page.indexOf(`<div class="${l}" lang=`), l === "zh" ? page.indexOf('<div class="en" lang=') : page.indexOf("</main>"));
const panel = (l, k) => { const h = part(l), i = h.indexOf(`<article class="tm" data-team="${k}">`); return h.slice(i, h.indexOf("</article>", i)); };

test("★ Marketing 排在 Internship 前面（Paul 2026-12-09），照片、按鈕、介紹三處同一個順序，中英一樣", () => {
  const want = ["curriculum", "mentorship", "marketing", "internship", "cr", "sponsorship"];
  const label = { Curriculum: "curriculum", Mentorship: "mentorship", Marketing: "marketing", Internship: "internship", "Community Relations": "cr", Sponsorship: "sponsorship" };
  for (const l of ["zh", "en"]) {
    const h = part(l);
    assert.deepEqual([...h.matchAll(/<figure class="slide[^"]*" data-team="([a-z]+)">/g)].map(m => m[1]), want, l + " 照片");
    assert.deepEqual([...h.matchAll(/<button type="button" aria-label="([^"]+)"><i>/g)].map(m => label[m[1]]), want, l + " 按鈕");
    assert.deepEqual([...h.matchAll(/<article class="tm" data-team="([a-z]+)">/g)].map(m => m[1]), want, l + " 介紹");
  }
});

test("★ 故事與專案：看大標的名字分到 Mentorship 或 Internship，照後台的排序；沒有大標或認不得的不算", () => {
  const sections = [
    { id: "s1", name_zh: "Mentor 與 Mentee 的故事", name_en: null }, { id: "s2", name_zh: "實習生做過的專案", name_en: "Intern projects" },
    { id: "s3", name_zh: "探索科系", name_en: "Explore majors" }, { id: "s4", name_zh: "導生的話" }, { id: "s5", name_zh: "x", name_en: "Past internship work" }, null, {},
  ];
  const resources = [
    { id: "a", title: "A", section_id: "s1", ord: 20 }, { id: "b", title: "B", section_id: "s1", ord: 10 }, { id: "c", title: "C", section_id: "s4" },
    { id: "d", title: "D", section_id: "s2", ord: 5, blurb: " 做了一個網站 " }, { id: "e", title: "E", section_id: "s5", ord: 1 },
    { id: "f", title: "F", section_id: "s3" }, { id: "g", title: "G", section_id: null }, { id: "h", title: "", section_id: "s1" }, { title: "沒有 id", section_id: "s1" }, null,
  ];
  const by = teamPosts(resources, sections);
  assert.deepEqual(by.mentorship.map(r => r.id), ["b", "a", "c"]);
  assert.deepEqual(by.internship.map(r => r.id), ["e", "d"]);
  assert.deepEqual(teamPosts(null, null), { mentorship: [], internship: [] });
  assert.deepEqual(Object.keys(POSTS), ["mentorship", "internship"]);
});

test("★ 故事與專案的卡：連到 /resources/ 的那一篇，標題與介紹逃脫，封面只認 https；沒有文章就是空字串", () => {
  assert.equal(postCardHTML({ id: "d", title: "D", blurb: " 做了一個網站 " }, "https://x.test/c.jpg"),
    '<li><a href="../resources/?r=d"><img src="https://x.test/c.jpg" alt="" loading="lazy"><span class="tm-h-t"><b>D</b><span>做了一個網站</span></span></a></li>');
  const bad = postCardHTML({ id: 'x"y', title: "<i>T</i>", blurb: "" }, "javascript:alert(1)");
  assert.doesNotMatch(bad, /<img|javascript:|<i>/); assert.match(bad, /href="\.\.\/resources\/\?r=x%22y"/); assert.match(bad, /<b>&lt;i&gt;T&lt;\/i&gt;<\/b><\/span>/);
  assert.match(postsHTML("mentorship", [{ id: "a", title: "A" }], {}, "zh"), /^<h4>Mentor 與 Mentee 的故事<\/h4><ul class="tm-h-list"><li>/);
  assert.match(postsHTML("internship", [{ id: "a", title: "A" }], { a: "https://x.test/a.jpg" }, "en"), /^<h4>Past intern projects<\/h4><ul class="tm-h-list"><li><a href="[^"]+"><img /);
  assert.equal(postsHTML("mentorship", [], {}, "zh"), ""); assert.equal(postsHTML("cr", [{ id: "a", title: "A" }], {}, "zh"), "");
});

test("★ 頁面上每個 team 名單下面是哪一塊：位置對、預設收著的收著、沒有塞錯 team", () => {
  const src = readFileSync("team/src/extras.js", "utf8");
  for (const l of ["zh", "en"]) {
    for (const k of ["mentorship", "internship"]) assert.match(panel(l, k), /<div class="tm-history" hidden><\/div>\n    <div class="tm-posts" hidden><\/div>\n\s*$/, l + " " + k);
    for (const [k, cls] of [["marketing", "tm-ig"], ["cr", "tm-serv"], ["sponsorship", "tm-partners"]]) {
      assert.match(panel(l, k), new RegExp(`<div class="tm-history" hidden></div>\\n    <div class="${cls}"${cls === "tm-ig" ? " hidden" : ""}>`), l + " " + k);   // Instagram 那一塊先藏著，程式打開
      for (const other of ["tm-ig", "tm-serv", "tm-partners", "tm-posts"]) if (other !== cls) assert.doesNotMatch(panel(l, k), new RegExp(`class="${other}"`), l + " " + k + " 不該有 " + other);
    }
    assert.doesNotMatch(panel(l, "curriculum"), /tm-posts|tm-ig|tm-serv|tm-partners/, "Curriculum 那一塊是過往活動（.tm-history）");
    assert.equal((panel(l, "cr").match(/<li><span class="tm-note-i">/g) || []).length, 5, "校友活動五張（2026-12-10 取代原本的現有服務兩項）");
    assert.equal((panel(l, "sponsorship").match(/<img [^>]*src="\.\.\/partner\/logos\//g) || []).length, 4);
    assert.match(panel(l, "sponsorship"), /<a class="cta" href="\.\.\/partner\/">/);
  }
  assert.match(page, /html\[data-tm\] \.tm-posts,html\[data-tm\] \.tm-ig,html\[data-tm\] \.tm-serv,html\[data-tm\] \.tm-partners\{grid-column:1\/-1\}/);
  assert.match(page, /<script type="module" src="\.\/src\/extras\.js\?v=[\w-]+"><\/script>/);
  assert.match(src, /hasAttribute\("data-past"\)/, "前幾屆那一頁不跑");
  // 合作過誰那四家跟 /partner/ 同一批：那邊拿掉一家，這邊也要拿掉
  const partner = readFileSync("partner/index.html", "utf8");
  for (const m of page.matchAll(/src="\.\.\/partner\/(logos\/[\w.-]+)"/g)) assert.ok(partner.includes(`src="${m[1]}"`), m[1] + " 在 /partner/ 上已經沒有了");
});

test("★ Instagram 那一格：HTML 裡是空的而且整塊先藏著，iframe 是打開 Marketing 才由程式放進來，不載 Instagram 的程式；最新三則一則一格", () => {
  assert.equal(igEmbedSrc("beyondtaiwan"), "https://www.instagram.com/beyondtaiwan/embed/");
  assert.equal(igEmbedSrc(" a/b "), "https://www.instagram.com/a%2Fb/embed/");
  const src = readFileSync("team/src/extras.js", "utf8");
  for (const l of ["zh", "en"]) {
    const m = panel(l, "marketing");
    // 2026-12-09 Paul：下面那條「到 Instagram 看 @beyondtaiwan」與那句說明「拿掉」。整塊在 HTML 裡是 hidden，程式放得了 iframe 才打開。
    assert.match(m, /<div class="tm-ig" hidden>\s*<h4>[^<]+<\/h4>\s*<div class="tm-ig-box" data-ig="beyondtaiwan"><\/div>\s*<\/div>/);
    assert.doesNotMatch(m, /tm-ig-note|到 Instagram 看|See @beyondtaiwan/);
  }
  assert.doesNotMatch(page, /<iframe|instagram\.com\/embed\.js/, "HTML 裡沒有 iframe，也不載 Instagram 的 embed.js");
  assert.doesNotMatch(src, /embed\.js/);
  assert.match(src, /blk\.hidden = false/, "程式要把那一塊打開");
  // 「不能是三則貼文分開嗎」：帳號的頭往上推出去，一排縮圖上面挖出三個圓角方塊
  assert.match(page, /\.tm-ig-clip iframe\{[^}]*margin-top:calc\(-1 \* var\(--ig-head\)\);transform:scale\(var\(--ig-s\)\);transform-origin:0 var\(--ig-head\)\}/);
  // 「spread out 為什麼都壓在左邊」：三張鋪滿整排，寬過 540 就整個放大
  assert.doesNotMatch(page, /\.tm-ig-box\{[^}]*max-width/, "那一排不設寬度上限");
  assert.deepEqual([igScale(335), igScale(540), igScale(810), igScale(1152), igScale(0)], [1, 1, 1.5, 2.133, 1]);
  assert.match(page, /\.tm-ig-clip\{height:180px;height:calc\(100cqw \/ 3\);overflow:hidden;\s*-webkit-mask:url\([^)]+\) 0 0\/calc\(\(100% - 2 \* var\(--ig-gap\)\) \/ 3\) 100% space no-repeat;\s*mask:/);
  assert.match(src, /IntersectionObserver/); assert.match(src, /referrerPolicy = "no-referrer"/);
});

test("★ Marketing「我們的系列」（2026-12-10）：只有版面、灰色佔位、四個圓圈、不寫假的篇數", () => {
  assert.deepEqual(SERIES.map(x => x.en), ["College intro", "App Timeline", "Tips", "Event Recaps"]);
  assert.deepEqual(SERIES.map(x => x.zh), ["大學介紹", "申請時程", "小撇步", "活動回顧"]);
  const en = seriesHTML("en");
  assert.match(en, /^<h4>Our series<\/h4><p class="tm-sr-hint">Tap a circle to see that series\.<\/p>/);
  assert.equal(en.match(/class="tm-sr-dot"/g).length, 4); assert.match(en, /data-k="college" aria-pressed="true"/);
  assert.match(en, /<h5>College intro series<\/h5><p>One university each\.<\/p>/);
  assert.match(en, /href="https:\/\/www\.instagram\.com\/beyondtaiwan\/" target="_blank" rel="noopener">See all on Instagram</);
  const tips = seriesPanelHTML(SERIES[2], "zh");
  assert.match(tips, /<h5>小撇步系列<\/h5><\/div>/, "沒有說明就不印那一行");
  assert.equal(tips.match(/<li/g).length, 9); assert.match(tips, /<li class="big"><span class="tm-sr-ph">.*<span class="tm-sr-new">最新<\/span>/);
  assert.doesNotMatch(en + tips, /\d+ posts|\d+ 篇|<img/, "不寫假的篇數、沒有圖");
  for (const l of ["zh", "en"]) assert.match(panel(l, "marketing"), /<div class="tm-series" hidden><\/div>/);
});

test("★ Marketing 右邊「在這裡找到我們／Check us out on」（2026-12-10）：四個帳號、中英都有、新分頁打開、LINE 不帶 utm", () => {
  const want = ["https://www.instagram.com/beyondtaiwan/", "https://www.facebook.com/beyondtaiwan2020",
    "https://line.me/ti/g2/D2K2Bwzi2rU1GpPf9LVndlP8fdlivzkbV6UOCQ", "https://www.threads.com/@beyondtaiwan"];
  for (const l of ["zh", "en"]) {
    const m = panel(l, "marketing"), aside = m.slice(m.indexOf('<aside class="tm-social"'), m.indexOf("</aside>"));
    assert.ok(aside.length > 0, l + " 有那一塊");
    assert.deepEqual([...aside.matchAll(/href="([^"]+)" target="_blank" rel="noopener"/g)].map(x => x[1]), want);
    assert.match(aside, l === "en" ? /<small>Check us out on<\/small>/ : /<small>在這裡找到我們<\/small>/);
    assert.doesNotMatch(aside, /utm_/);
    assert.ok(m.indexOf("tm-social") < m.indexOf("tm-people"), "在名單上面、介紹旁邊");
  }
  assert.match(page, /html\[data-tm\] \.tm-social\{grid-column:2;margin-top:0\}/);
});

test("★ CR 最下面「我們為校友辦的活動」（2026-12-10）：五張一樣大的便利貼，中英各一份，舊的兩項拿掉", () => {
  const titles = { en: ["Alumni newsletter", "In-person meetups", "Career roundtable", "Speed networking", "Coffee chats"],
                   zh: ["校友電子報", "線下聚會", "職涯圓桌", "快速交流", "咖啡聊聊"] };
  for (const l of ["zh", "en"]) {
    const c = panel(l, "cr"), m = c.slice(c.indexOf('<div class="tm-serv">'));
    assert.deepEqual([...m.matchAll(/<li><span class="tm-note-i">.*?<b>([^<]+)<\/b>/g)].map(x => x[1]), titles[l]);
    assert.equal((m.match(/<em>/g) || []).length, 5, "每一張底下一行");
    assert.doesNotMatch(m, /校園大使|Campus ambassadors|回公立高中演講|Alumni talks/, "舊的兩項拿掉了");
  }
  assert.match(panel("en", "cr"), /<h4>What we run for alumni<\/h4>\s*<p class="tm-serv-hint">Join us and enjoy these perks\. All free for Beyond Taiwan alumni\.<\/p>/);
  assert.match(page, /grid-template-columns:repeat\(6,minmax\(0,1fr\)\);grid-auto-rows:1fr;/, "五張一樣大：同一個格子，兩排一樣高");
  assert.doesNotMatch(page, /\.tm-serv li:nth-child\(\d\)\{[^}]*(width|height|aspect|span 1|span 3)/, "沒有哪一張自己改大小");
});
