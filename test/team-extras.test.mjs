// /team/ 每個 team 名單下面的那一塊（2026-12-09）。跑法：node --test test/team-extras.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POSTS, teamPosts, postCardHTML, postsHTML, igEmbedSrc, igScale, SERIES, seriesHTML, seriesPanelHTML, groupSeries, seriesImg, SR_ICONS, seriesLabel } from "../team/src/extras.js";

// 小撇步 2026-12-11 先從 SERIES 拿掉了；測試裡還用它當「一個字的系列」與「一個沒有說明的系列」的例子。
const TIPS = { key: "tips", zh: "小撇步", en: "Tips", noteZh: "", noteEn: "", icon: "bulb" };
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

test("★ Marketing「我們的系列」（2026-12-10）：還沒有圖的時候是灰色佔位、四個圓圈、不寫假的篇數", () => {
  assert.deepEqual(SERIES.map(x => x.en), ["College intro", "Application Timeline"]);
  assert.deepEqual(SERIES.map(x => x.zh), ["大學介紹", "申請時程"]);
  const en = seriesHTML("en");
  assert.match(en, /^<h4>Post Series<\/h4><ul class="tm-sr-dots">/, "標題下面直接是圓圈，「Tap a circle…」那一行拿掉了（2026-12-12）");
  assert.doesNotMatch(en + seriesHTML("zh"), /tm-sr-hint|Tap a circle|點一個圓圈/);
  assert.equal(en.match(/class="tm-sr-dot"/g).length, 2);   // 2026-12-11 小撇步與活動回顧先拿掉 assert.match(en, /data-k="college" aria-pressed="true"/);
  assert.match(en, /<h5>College intro series<\/h5><\/div>/, "「One university each.」拿掉了（2026-12-11）");
  assert.match(en, /href="https:\/\/www\.instagram\.com\/beyondtaiwan\/" target="_blank" rel="noopener">See all on Instagram</);
  const tips = seriesPanelHTML(SERIES[1], "zh");
  assert.match(tips, /<h5>申請時程系列<\/h5><\/div>/, "沒有說明就不印那一行");
  assert.equal(tips.match(/<li/g).length, 9); assert.match(tips, /^[\s\S]*?<li><span class="tm-sr-ph">.*?<span class="tm-sr-new">最新<\/span>/); assert.doesNotMatch(tips, /class="big"/, "每一格一樣大");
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

test("★ 我們的系列放真的貼文（2026-12-11）：後台一則一則加的圖，點了開那一則；沒有圖的系列照舊灰格子", async () => {
  const row = (series, id, day) => ({ series, permalink: `https://www.instagram.com/p/${id}/`, image_path: id + ".webp", added_at: `2026-${day}T10:00:00Z` });
  const rows = [row("tips", "A1", "03-01"), row("tips", "A2", "05-01"), row("college", "C1", "04-01"),
    { series: "tips", permalink: "https://evil.example/p/x/", image_path: "x.webp", added_at: "2026-06-01" },   // 不是 instagram.com 的連結不放
    { series: "tips", permalink: "https://www.instagram.com/p/n/", image_path: null, added_at: "2026-06-01" }];  // 沒有圖的不放
  for (let i = 0; i < 12; i++) rows.push(row("recaps", "R" + i, "01-" + String(i + 10)));
  const by = groupSeries(rows);
  assert.deepEqual(by.tips.map(p => p.permalink), ["https://www.instagram.com/p/A2/", "https://www.instagram.com/p/A1/"], "最新加的在前面");
  assert.equal(by.recaps.length, 9, "一個系列最多九則");
  assert.equal(by.recaps[0].image_path, "R11.webp");
  assert.equal(seriesImg("A1.webp"), seriesImg("A1.webp").split("/storage/")[0] + "/storage/v1/object/public/ig-series/A1.webp");
  const tips = seriesPanelHTML(TIPS, "en", "beyondtaiwan", by.tips);
  assert.equal(tips.match(/<li/g).length, 2, "有圖就只放真的，不補灰格子");
  assert.match(tips, /<li><a class="tm-sr-pic" href="https:\/\/www\.instagram\.com\/p\/A2\/" target="_blank" rel="noopener" aria-label="Open Tips post 1 on Instagram"><img src="[^"]+\/ig-series\/A2\.webp" alt="" loading="lazy" decoding="async"><span class="tm-sr-new">Newest<\/span><\/a><\/li>/);
  assert.doesNotMatch(tips, /aria-hidden|tm-sr-ph|caption/, "只有圖，沒有 Instagram 的框與字");
  const all = seriesHTML("zh", [...SERIES, TIPS], "beyondtaiwan", by, "tips");
  assert.match(all, /data-k="tips" aria-pressed="true"/, "重畫的時候留在原本選的那一個系列");
  // 2026-12-11 使用者：圓圈不放貼文的圖，改放跟系列有關的圖示；名字排兩行、每一格一樣寬。
  assert.match(all, /data-k="college" aria-pressed="false"><span class="tm-sr-ring"><span class="tm-sr-ic"><svg viewBox="0 0 24 24" aria-hidden="true">/, "圓圈放的是圖示");
  assert.doesNotMatch(all.slice(0, all.indexOf('class="tm-sr-panel"')), /<img/, "圓圈裡不放貼文的圖");
  // 後台的系列跟團隊頁同一份（資料夾之間不互相 import，所以兩份，這裡比對）。
  const adminUi = readFileSync(new URL("../admin/marketing/src/ui.js", import.meta.url), "utf8");
  const block = adminUi.slice(adminUi.indexOf("export const SERIES = ["), adminUi.indexOf("];", adminUi.indexOf("export const SERIES = [")));
  for (const x of SERIES) assert.match(block, new RegExp(`key: "${x.key}",\\s+zh: "${x.zh}",\\s+en: "${x.en}"`), "後台少了 " + x.key);
  assert.equal((block.match(/^\s*\{ key:/gm) || []).length, SERIES.length, "後台跟團隊頁一樣多個系列（註解掉的不算）");
  // 資料庫：表沒有給任何角色直接讀寫；寫的四支第一句是門；圖的路徑只收 <id>.webp 或 .jpg；連結只收 instagram.com 的一則貼文。
  const sql = readFileSync(new URL("../supabase/migrations/2027-02-28-ig-series.sql", import.meta.url), "utf8");
  assert.match(sql, /revoke all on public\.series_posts from public, anon, authenticated;/);
  assert.match(sql, /not in \(p_id::text \|\| '\.webp', p_id::text \|\| '\.jpg'\)/);
  for (const fn of ["series_add", "series_move", "series_remove"]) {
    const body = sql.slice(sql.indexOf(`create or replace function public.${fn}(`));
    assert.match(body.slice(0, 600), /if not public\.mkt_can_edit\(\) then raise exception 'not_marketing_editor'/, fn + " 第一句要是門");
  }
  assert.match(sql, /'\^https\?:\/\/\(\?:www\\\.\)\?instagram\\\.com\//);
  assert.doesNotMatch(sql, /graph\.instagram|ig_get|ig_daily/, "不需要 Instagram 連線");
  // 後台先擋明顯打錯的連結（真正的檢查在資料庫）。
  const UI = await import("../admin/marketing/src/ui.js");
  assert.equal(UI.looksLikeIgPost("https://www.instagram.com/beyondtaiwan/p/DgeZ4h0Fmxc/?igsh=x"), true);
  assert.equal(UI.looksLikeIgPost("https://www.instagram.com/reel/DfjQgrzFhRq/"), true);
  assert.equal(UI.looksLikeIgPost("https://www.instagram.com/beyondtaiwan/"), false, "帳號首頁不是一則貼文");
  assert.equal(UI.looksLikeIgPost("https://evil.example/p/DgeZ4h0Fmxc/"), false);
  assert.deepEqual(UI.fitWidth(1080, 1350), { w: 720, h: 900 });
  assert.deepEqual(UI.fitWidth(600, 750), { w: 600, h: 750 }, "小的不放大");
});

test("★ 我們的系列照發文日期排（2026-12-11）：補加舊貼文順序不會反過來；後台與團隊頁同一個規則", async () => {
  // 加進來的時間跟發文日期故意相反：最晚加的是最舊的貼文。
  const rows = [
    { series: "tips", permalink: "https://www.instagram.com/p/OLD/", image_path: "o.webp", added_at: "2026-12-11T09:00:00Z", posted_on: "2025-03-01" },
    { series: "tips", permalink: "https://www.instagram.com/p/NEW/", image_path: "n.webp", added_at: "2026-12-10T09:00:00Z", posted_on: "2026-11-20" },
    { series: "tips", permalink: "https://www.instagram.com/p/MID/", image_path: "m.webp", added_at: "2026-12-09T09:00:00Z", posted_on: "2026-06-01" },
    { series: "tips", permalink: "https://www.instagram.com/p/SAME/", image_path: "s.webp", added_at: "2026-12-11T10:00:00Z", posted_on: "2026-11-20" },
  ];
  const want = ["SAME", "NEW", "MID", "OLD"];   // 同一天（11-20）的，後加的在前面
  assert.deepEqual(groupSeries(rows).tips.map(p => p.permalink.split("/")[4]), want, "團隊頁照發文日期");
  const UI = await import("../admin/marketing/src/ui.js");
  assert.deepEqual(UI.seriesSort(rows).map(p => p.permalink.split("/")[4]), want, "後台照發文日期");
  assert.deepEqual(UI.seriesFilter(rows, "tips").map(p => p.permalink.split("/")[4]), want, "篩過之後也是");
  // 資料庫還沒跑新的那一支（沒有 posted_on），就照加進來的時間，跟以前一樣。
  const old = rows.map(({ posted_on, ...r }) => r);
  assert.deepEqual(groupSeries(old).tips.map(p => p.permalink.split("/")[4]), ["SAME", "OLD", "NEW", "MID"]);
  assert.equal(UI.seriesDay({ added_at: "2026-12-11T09:00:00Z" }), "2026-12-11");
  assert.equal(UI.todayISO(new Date(2027, 0, 5)), "2027-01-05");
  // 後台：表單有日期、每一格可以改日期，改了叫 series_set_date。
  const main = readFileSync(new URL("../admin/marketing/src/main.js", import.meta.url), "utf8");
  const data = readFileSync(new URL("../admin/marketing/src/data.js", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../admin/marketing/src/ui.js", import.meta.url), "utf8");
  assert.match(ui, /id="sr-date" type="date"/);
  assert.match(ui, /data-act="sr-date"/);
  assert.match(main, /D\.seriesAdd\(id, link, series, path, day\)/);
  assert.match(main, /t\.dataset\.act === "sr-date"[\s\S]{0,200}D\.seriesSetDate/);
  assert.match(data, /rpc\("series_add", \{[^}]*p_posted_on: day \}\)/);
  assert.match(data, /rpc\("series_set_date"/);
  // 資料庫：新的一支有門、擋怪日期、舊的四參數版本拿掉、團隊頁那一支照日期排。
  const sql = readFileSync(new URL("../supabase/migrations/2027-03-01-series-posted-on.sql", import.meta.url), "utf8");
  for (const fn of ["series_add", "series_set_date"]) {
    const body = sql.slice(sql.indexOf(`create or replace function public.${fn}(`));
    assert.match(body.slice(0, 700), /if not public\.mkt_can_edit\(\) then raise exception 'not_marketing_editor'/, fn + " 第一句要是門");
    assert.match(body.slice(0, 900), /if not public\.series_date_ok\(p_posted_on\) then raise exception 'bad_date'/, fn + " 要擋怪日期");
  }
  assert.match(sql, /drop function if exists public\.series_add\(uuid, text, text, text\);/);
  assert.match(sql, /partition by p\.series order by public\.series_day\(p\) desc, p\.added_at desc/);
  assert.match(sql, /revoke all on function public\.series_set_date\(uuid, date\) from public, anon;/);
});

test("★ 系列的圓圈放圖示、名字兩行（2026-12-11）", () => {
  for (const x of SERIES) assert.ok(SR_ICONS[x.icon], x.key + " 要有圖示");
  assert.equal(seriesLabel(SERIES[1], "en"), "Application<br>Timeline");
  assert.equal(seriesLabel(SERIES[0], "en"), "College<br>intro");
  assert.equal(seriesLabel(TIPS, "en"), "Tips", "一個字的就一行");
  assert.ok(!SERIES.some(x => x.key === "tips"), "小撇步先拿掉（2026-12-11）");
  assert.equal(seriesLabel(SERIES[1], "zh"), "申請時程", "中文一行");
  const zh = seriesHTML("zh", SERIES, "beyondtaiwan", {}, "college"), en = seriesHTML("en", SERIES, "beyondtaiwan", {}, "college");
  assert.equal((en.match(/class="tm-sr-ic"/g) || []).length, SERIES.length);
  assert.match(en, /<span class="tm-sr-name">College<br>intro<\/span>/);
  assert.ok(!SERIES.some(x => x.key === "recaps"), "活動回顧先拿掉（2026-12-11）");
  assert.match(page, /\.tm-sr-grid\{[^}]*grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/, "貼文一樣大、寬螢幕五格");
  assert.doesNotMatch(page, /\.tm-sr-grid\{[^}]*max-width/, "佔滿寬度，右邊不留空");
  assert.match(zh, /<span class="tm-sr-name">申請時程<\/span>/);
  assert.match(page, /\.tm-sr-dots>li\{flex:none;width:/, "每一格一樣寬，圓圈之間的距離才會一樣");
});
