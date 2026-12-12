// 對外頁的結構（2026-11-21 兩次重整、2026-11-22 拆掉 /programs/ 加上 /year/）幾條不能壞的事。跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import * as L from "../team/src/logic.js";
import { rowHTML, teamHistory, historyDate, runGroups, runCardHTML, runsHTML, runPhotos, flipRun, photoUrls, monthYear, HISTORY_TEAMS } from "../team/src/programmes.js";
import { split, fmtWhen, names, whenText, cardHTML, detailHTML } from "../events/src/ui.js";
import * as AP from "../apply/src/ui.js";

const NOW = new Date("2026-11-22T04:00:00Z");
const f = (id, title, extra) => Object.assign({ id, kind: "program", status: "open", title, opens_at: null, closes_at: null }, extra);
const ev = (slug, team, extra) => Object.assign({ slug, team, title_zh: slug, title_en: slug, starts_at: null, ends_at: null, is_past: false, signup_open: false, is_full: false, form_id: null }, extra);

test("開放中的表單：只算給高中生的、過了開放時間、還沒截止；掛在活動上的由活動卡帶", () => {
  const forms = [f("a", "探索營"), f("b", "幹部招募", { kind: "board" }), f("c", "導生", { opens_at: "2026-12-01T00:00:00Z" }),
    f("d", "實習", { closes_at: "2026-11-20T00:00:00Z" }), f("e", "講座", { status: "closed" }), f("g", "導生", { closes_at: "2026-12-05T15:59:00Z" })];
  assert.deepEqual(L.openForms(forms, NOW).map(x => x.id), ["a", "g"]);
  assert.deepEqual(L.looseForms(forms, [{ form_id: "a" }], NOW).map(x => x.id), ["g"]);
  assert.deepEqual(L.openForms(null, NOW), []);
});

test("日期一律用台灣的日期", () => {
  assert.equal(L.fmtDay("2026-12-05T15:59:00Z", false), "12 月 5 日");
  assert.equal(L.fmtDay("2026-12-05T16:01:00Z", true), "6 Dec");
  assert.equal(L.fmtDay("not a date", true), "");
});

test("一屆是八月到隔年七月；這一筆算不算這一屆", () => {
  assert.deepEqual(L.TERM, [8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(L.termIndex(8), 0); assert.equal(L.termIndex(7), 11); assert.equal(L.termIndex(0), -1);
  assert.equal(L.termStart(NOW), 2026); assert.equal(L.termStart(new Date("2027-03-01T00:00:00Z")), 2026); assert.equal(L.termStart(new Date("2027-08-02T00:00:00Z")), 2027);
  assert.equal(L.inTerm(ev("a", "Curriculum", { starts_at: "2027-01-02T16:00:00Z" }), NOW), true);
  assert.equal(L.inTerm(ev("b", "Curriculum", { starts_at: "2026-06-10T02:00:00Z" }), NOW), false, "上一屆六月的不算");
  assert.equal(L.inTerm(ev("c", "Curriculum", { starts_at: "2027-08-05T02:00:00Z" }), NOW), false, "下一屆八月的不算");
  assert.equal(L.inTerm(ev("d", "Curriculum", { usual_month: 10 }), NOW), true, "沒有日期的計畫每一屆都算");
});

test("★ 排在哪個月、什麼狀態、怎麼寫時間", () => {
  const dated = ev("ou", "Curriculum Team", { starts_at: "2027-01-02T16:00:00Z", usual_month: 1, edition_zh: "Overseas Unpacked", edition_en: "Overseas Unpacked", title_zh: "寒假探索營", title_en: "Winter College Bootcamp" });
  assert.equal(L.monthOf(dated), 1, "有日期看日期（台灣 1 月 3 日）");
  assert.equal(L.whenLabel(dated, false), "1 月 3 日"); assert.equal(L.whenLabel(dated, true), "3 Jan");
  assert.deepEqual(L.nameOf(dated, "zh"), { main: "Overseas Unpacked", sub: "寒假探索營" }, "這一屆有自己的名字就用它，計畫的名字放後面");
  const month = ev("intake", "Internship", { usual_month: 8 });
  assert.equal(L.monthOf(month), 8); assert.equal(L.whenLabel(month, false), "大約 8 月"); assert.equal(L.whenLabel(month, true), "Around August");
  assert.equal(L.stateOf(month, NOW), "past", "十一月看八月的，已經過了");
  assert.equal(L.stateOf(ev("x", "CR", { usual_month: 3 }), NOW), "upcoming");
  const none = ev("coffee", "Mentorship");
  assert.equal(L.monthOf(none), 0); assert.equal(L.whenLabel(none, false), ""); assert.equal(L.stateOf(none, NOW), "upcoming");
  assert.deepEqual(L.nameOf(none, "en"), { main: "coffee", sub: "" });
  assert.equal(L.stateOf(ev("o", "CR", { signup_open: true }), NOW), "open");
  assert.equal(L.stateOf(ev("full", "CR", { signup_open: true, is_full: true, starts_at: "2027-02-01T00:00:00Z" }), NOW), "upcoming", "滿了不算報得了名");
  assert.equal(L.stateOf(ev("p", "CR", { starts_at: "2026-09-01T00:00:00Z", is_past: true }), NOW), "past");
  // 那四格是新的：資料庫還沒跑那支遷移檔的時候不會有，不能壞
  assert.equal(L.monthOf({ slug: "old", team: "Curriculum" }), 0); assert.deepEqual(L.nameOf({ title_zh: "舊", title_en: "Old" }, "zh"), { main: "舊", sub: "" });
});

test("六個 team：後台那一格是字，認成六個代號；認不出來不排進去", () => {
  for (const [t, k] of [["Curriculum Team", "curriculum"], ["curriculum", "curriculum"], ["Sponsorship", "sponsorship"], ["Internship Team", "internship"],
    ["Mentorship", "mentorship"], ["Marketing Team", "marketing"], ["CR", "cr"], ["CR Team", "cr"], ["Community Relations", "cr"], ["Board", ""], ["", ""], [null, ""]]) assert.equal(L.teamKey(t), k, String(t));
  assert.deepEqual(L.TEAMS, ["sponsorship", "curriculum", "internship", "mentorship", "marketing", "cr"]);
});

test("★ 這一年的版面：照 team 分列、照月份排、沒有月份的另外放、別屆的不算", () => {
  const evs = [ev("ou", "Curriculum", { starts_at: "2027-01-02T16:00:00Z" }), ev("intake", "Internship", { usual_month: 8 }), ev("match", "Mentorship"),
    ev("talk", "Curriculum", { usual_month: 10 }), ev("old", "Curriculum", { starts_at: "2026-03-01T00:00:00Z", is_past: true }), ev("who", "Board", { usual_month: 9 })];
  const p = L.yearPlan(evs, NOW);
  assert.equal(p.count, 4, "上一屆的與認不出 team 的不算");
  assert.deepEqual(p.teams.curriculum.placed.map(x => x.slug), ["talk", "ou"], "十月排在一月前面（一屆從八月開始）");
  assert.deepEqual(p.teams.mentorship.loose.map(x => x.slug), ["match"]); assert.deepEqual(p.loose.map(x => x.slug), ["match"]);
  assert.deepEqual(p.months[8].map(x => x.slug), ["intake"]); assert.equal(p.teams.internship.placed[0].state, "past");
  assert.equal(L.yearPlan([], NOW).count, 0); assert.equal(L.yearPlan(null, NOW).count, 0);
});

test("★ 團隊頁的固定計畫：只拿勾了「多數年份都會辦」的，這一屆的版本一行", () => {
  const evs = [ev("ou", "Curriculum", { recurring: true, starts_at: "2027-01-02T16:00:00Z", title_zh: "寒假探索營", edition_zh: "Overseas Unpacked" }),
    ev("once", "Curriculum", { usual_month: 10 }), ev("match", "Mentorship", { recurring: true, title_zh: "Mentor 配對" }), ev("intake", "Internship", { recurring: true, usual_month: 8, title_zh: "高中生實習招募" })];
  const by = L.teamProgrammes(evs, NOW);
  assert.deepEqual(by.curriculum.map(x => x.slug), ["ou"]); assert.deepEqual(by.sponsorship, [], "後台還沒有資料的 team 是空的，頁面那一格不出現");
  assert.match(rowHTML(by.curriculum[0], "zh"), /<b>寒假探索營<\/b><span>這一屆：Overseas Unpacked，1 月 3 日<\/span>/);
  assert.match(rowHTML(by.mentorship[0], "zh"), /<b>Mentor 配對<\/b><span>這一屆的時間還沒定<\/span>/);
  assert.match(rowHTML(by.internship[0], "zh"), /這一屆：大約 8 月<em>已結束<\/em>/);
  assert.match(rowHTML(by.curriculum[0], "en"), /href="\.\.\/events\/\?lang=en#ou"/);
});

test("活動卡：只知道日期的不印 00:00；沒有日期的計畫不排進近期活動", () => {
  assert.equal(fmtWhen("2027-01-02T16:00:00Z", null, "zh"), "2027-01-03");
  assert.match(fmtWhen("2027-01-03T06:30:00Z", null, "zh"), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  const s = split([{ slug: "a", is_past: false, starts_at: null }, { slug: "b", is_past: false, starts_at: "2099-01-01T00:00:00Z" }]);
  assert.deepEqual(s.upcoming.map(e => e.slug), ["b"]);
});

// 2026-11-25 Paul 與幹部討論完的定案：「活動與計畫」從頂欄拿掉（計畫改放首頁與團隊頁），「團隊」變成下拉：現在的團隊與前兩屆。
test("★ 頂欄：十一個檔同一份，現在開放、團隊（下拉）、免費資源、關於我們、合作；沒有藥丸也沒有圖示", () => {
  const want = ["apply|現正開放|Open now", "team|現在的團隊|Current team", "team?term=2025-26|2025-2026|2025-2026", "team?term=2024-25|2024-2025|2024-2025", // 2026-12-09 Paul：「2025-26 那一屆改成 2025-2026 就好，不用那一屆」；網址照舊是短的
    "resources|免費資源|Resources", "about|關於我們|About", "partner|合作|Partner"];
  for (const p of ["index.html", "about/index.html", "alumni/index.html", "apply/index.html", "events/index.html", "partner/index.html", "resources/index.html", "team/index.html", "island/index.html"]) {
    const h = readFileSync(p, "utf8"), a = h.indexOf('<div class="navlinks" id="navlinks">'), nav = h.slice(a, h.indexOf('<button class="lang"', a));
    const got = [...nav.matchAll(/href="\.\.?\/([a-z]+)\/(\?term=[\d-]+)?"[^>]*><span class="zh">([^<]*)<\/span><span class="en">([^<]*)<\/span>/g)].map(m => m[1] + (m[2] || "") + "|" + m[3] + "|" + m[4]);
    assert.deepEqual(got, want, p); assert.doesNotMatch(nav, /<svg|flame/, p);
    assert.match(nav, /<details class="navdrop">\s*<summary><span class="zh">團隊<\/span><span class="en">Teams<\/span><\/summary>\s*<div class="navsub">/, p + " 的「團隊」是一個下拉");
    assert.doesNotMatch(nav, /year\/|programs\//, p + " 的頂欄沒有活動與計畫");
    // 那兩屆的連結帶 ?term=：補語言的那一段只改 lang 一個參數，不把 ? 後面整段換掉
    assert.doesNotMatch(h, /split\("\?"\)\[0\] \+ "\?lang="/, p);
    // 點別的地方或按 Esc 會收起來（那一小段跟在頂欄後面）
    assert.match(h, /<\/nav>\n<script>\n\/\* 頂欄的下拉：[^\n]*\n\(function\(\)\{function shut\(e\)/, p);
  }
  const css = readFileSync("island/island.css", "utf8"), isl = readFileSync("island/index.html", "utf8");
  assert.doesNotMatch(css, /\.navlinks \.nav-cta\{[^}]*background:var\(--bt-orange\)/, "不是橘色藥丸");
  assert.match(css, /\.topbar\{position:fixed;top:12px;left:var\(--gut\);right:calc\(var\(--side-w\) \+ var\(--gut\)\)/);
  assert.match(css, /\.brand,\.toolbar\{background:linear-gradient\(180deg,rgba\(255,255,255,\.78\),rgba\(237,229,216,\.6\)\);backdrop-filter:blur\(20px\) saturate\(180%\)/, "牌子與工具列跟頂欄同一種玻璃");
  assert.equal((isl.match(/id="lang"/g) || []).length, 1); assert.equal((isl.match(/id="home"/g) || []).length, 1);
});

test("★ 每一頁只做一件事：現在開放、這一年、團隊、關於我們、數字；/programs/ 只剩轉址", () => {
  const ap = readFileSync("apply/index.html", "utf8"), yr = readFileSync("year/index.html", "utf8") /* 2026-12-09 起只剩轉址 */, tm = readFileSync("team/index.html", "utf8");
  const ab = readFileSync("about/index.html", "utf8"), im = readFileSync("test/fixtures/impact-2026-12-09.html", "utf8"), pr = readFileSync("programs/index.html", "utf8"), home = readFileSync("index.html", "utf8");
  assert.match(ap, /<title>現正開放 \/ Beyond Taiwan<\/title>/); assert.match(ap, /<h2><span class="zh">開放時程<\/span>/, "什麼都沒開的時候還是有下一步");
  // 2026-12-09 Paul：「/year/ 清掉」。網址留著轉址到 /apply/，三個地方都要對；/programs/ 也直接轉到 /apply/。
  for (const r of [yr, pr]) { assert.match(r, /<meta http-equiv="refresh" content="0; url=\.\.\/apply\/">/); assert.match(r, /location\.replace\("\.\.\/apply\/" \+ location\.search\)/); assert.match(r, /<a href="\.\.\/apply\/">/); }
  assert.ok(!existsSync("year/src"), "/year/ 底下沒有程式了");
  for (const k of L.TEAMS) assert.equal((tm.match(new RegExp(`<article class="tm" data-team="${k}">`, "g")) || []).length, 2, k + " 中英各一塊");
  assert.equal((tm.match(/<div class="tm-live" hidden><\/div>/g) || []).length, 12, "後台畫的那一格預設不出現");
  // 2026-11-24：/team/ 的檔案帶版本號了（?v=…），這裡認得帶與不帶兩種。
  assert.match(tm, /<script type="module" src="\.\/src\/programmes\.js(\?v=[\w-]+)?"><\/script>/);
  // 2026-11-25：/about/ 改成捲動的故事，中英文在每一格裡各一塊（不再是整頁兩份），所以標題從每一個中文那一塊裡撈。
  // 五年的時間軸 Paul 同一天同意放回來一份（跟 /impact/ 一字不差，test/public-pages-2026-11-24.test.mjs 守著）；數字還是只在 /impact/。
  const abZh = [...ab.matchAll(/<div class="zh" lang="zh-Hant">([\s\S]*?)<\/div>/g)].map(m => m[1]).join("\n");
  assert.deepEqual([...abZh.matchAll(/<h2(?: class="big")?>([^<]*)<\/h2>/g)].map(m => m[1]), ["五年走過來", "我們在處理的是資訊落差。", "使命", "願景", "價值", "免費是刻意的"], "/about/ 的順序（「五年下來」那一格 2026-12-09 跟 /impact/ 一起拿掉）");
  assert.doesNotMatch(ab, /class="nums"/, "數字不在 /about/");
  for (const s of ["五年，這些是真的發生過的事。", "這些數字怎麼來的", "收到超過 150 份申請"]) assert.ok(im.includes(s), "/impact/ 拿掉前的定稿少了：" + s);
  // 2026-12-09 Paul：「/impact/ 數字 也拿掉」。網址留著轉址到 /about/，三個地方都要對。
  const ip = readFileSync("impact/index.html", "utf8");
  assert.match(ip, /<meta http-equiv="refresh" content="0; url=\.\.\/about\/">/); assert.match(ip, /location\.replace\("\.\.\/about\/" \+ location\.search\)/); assert.match(ip, /<a href="\.\.\/about\/">/);
  assert.doesNotMatch(home + ap + tm + ab + yr + readFileSync("partner/index.html", "utf8"), /href="\.\.?\/impact\//, "沒有連結還指到拿掉的 /impact/");
  assert.ok(!existsSync("programs/src"), "/programs/ 底下沒有程式了，判斷在 team/src/logic.js（原本在 year/src/，2026-12-09 /year/ 拿掉時搬過來）");
  assert.equal((home.match(/<p class="hero-act"><a class="cta warm" href="\.\/apply\/">/g) || []).length, 2, "首頁第一屏的按鈕到現在開放");
  assert.doesNotMatch(home + ap + tm + ab + yr, /href="\.\.?\/programs\//, "沒有連結還指到拆掉的那一頁");
});

test("★ 信念、使命、願景、價值：Paul 2026-11-21 的定稿，首頁與 /about/ 一字不差", () => {
  // 大標題裡的 <span class="nb"> 只管換行（test/headline-breaks.test.mjs），比對文案之前先拿掉。
  const noNb = s => s.replace(/<span class="nb">([^<]*)<\/span>/g, "$1");
  const home = noNb(readFileSync("index.html", "utf8")), about = noNb(readFileSync("about/index.html", "utf8"));
  const BELIEF = ["我們相信，人人都有選擇自己教育的權利。", "We believe that everyone has the right to choose their own education."];
  for (const s of BELIEF) { assert.ok(home.includes(`<h1>${s}</h1>`), "首頁大標題：" + s); assert.ok(about.includes(`<h1>${s}</h1>`), "/about/ 大標題：" + s); }
  const VALUES = ["你無法選擇你從未看見的東西。", "選擇的權利，不該取決於出身或家庭的資源。", "沒有人該獨自摸索。走過的人，拉下一個人一把。",
    "You can't choose what you've never seen.", "The right to choose shouldn't depend on where you come from or what your family has.",
    "No one should have to figure it out alone. Those who've walked the road pull the next person up."];
  const VISION = ["一個台灣，升學不再只有一條路。每個學生，無論來自哪裡，都能看見自己的選項，並擁有選擇的權利與勇氣。",
    "A Taiwan where success is no longer defined by a single path, where every student, wherever they come from, can see their options and has the right, and the courage, to choose."];
  // 2026-11-24 首頁第三次重整：三個價值與願景不再放首頁（那一段會把捲動停住三個螢幕），只在 /about/。首頁留信念那一句大標題。
  for (const s of [...VALUES, ...VISION]) assert.ok(about.includes(s), "/about/ 少了：" + s);
  for (const s of ["因此，我們為台灣公立學校的學生打開被忽略的可能，讓他們看見「唯一一條路」之外的選項。那可能是走向世界去留學，也可能是留在台灣，用更開闊的方式學習與生活。",
    "我們同時維繫一個由「選擇了自己道路的人」所組成的社群，讓走過的人成為後來者的引路人，也讓這個網絡長久地延續下去。",
    "Therefore, we help students in Taiwan's public schools discover the possibilities they were never shown: the options beyond the single path they'd been told to follow.",
    "And we're building a lasting community of people who chose their own path, where those who went before can guide the ones coming after."]) assert.ok(about.includes(s), "/about/ 的使命少了：" + s);
  for (const s of ["never shown —", "single path —"]) assert.ok(!about.includes(s) && !home.includes(s), "英文的使命與願景不用破折號（Paul 同意換成冒號與逗號）");
});

test("★ 首頁搬走的六段長文與原本 /programs/ 的字，每一句都還在某一頁上", () => {
  const pages = ["about", "team", "partner", "apply"].map(d => readFileSync(d + "/index.html", "utf8")).join("\n") + readFileSync("index.html", "utf8");
  for (const s of ["這不完全是錯覺。留學代辦的費用不低", "於是很多人在還沒認真了解之前，就先把這個選項刪掉了。", "Beyond Taiwan 處理的就是這一段落差。",
    "我們會事先問你想讀什麼，再去找對應背景的人回來。", "有些配對從申請季開始，到現在超過兩年還在聯絡。", "第一屆在 2023 年六月，超過 80 位高中生參加。", "導生制度從 2020 年九月開始，第一批 36 人。",
    "不定期舉辦，也不收費。場次同樣會在 Instagram 公布。", "實習生進 BT 的各個 team 做真的事，有自己的實習護照記錄做過什麼。",
    "追蹤 <a href=\"https://www.instagram.com/beyondtaiwan/\">@beyondtaiwan</a>，或直接私訊問我們，看到都會回。",
    "BT 仍持續尋找願意分享 BT 願景的</span><span class=\"ph\">個人、企業與學校。", "BT 每年 7 到 8 月都會招募志同道合的幹部，</span><span class=\"ph\">歡迎你的加入。", "看看開放的活動與活動時程。", "That impression is not baseless.", "That gap is the reason Beyond Taiwan exists.", "No two years have the same line-up.",
    "We read everything."]) assert.ok(pages.includes(s), "找不到：" + s);
  // 2026-12-08 晚上：Paul 貼了團隊頁整塊深藍（引言加三張卡：每年換一批人、校友去了哪、想一起做這件事）的截圖說「這個先拿掉」。
  // 那一塊當天做了兩版又整塊拿掉，HTML 不在了，樣式留著（他說的是「先」）。要放回來見 team/index.html 樣式裡 .tm-quote 上面那段說明。
  const teamPage = readFileSync("team/index.html", "utf8"), teamBody = teamPage.slice(teamPage.indexOf("</style>"));
  for (const t of ["tm-quote", "tm-card", "我們不是老師", "We are not teachers", "<h2>每年換一批人</h2>", "<h2>校友去了哪</h2>", "<h2>想一起做這件事</h2>", "願意具名的幹部"])
    assert.ok(!teamBody.includes(t), "團隊頁又出現了：" + t);
});

test("★ 首頁的動畫：沒有任何一段會把捲動停住；module 只發訊號不碰動畫", () => {
  const h = readFileSync("index.html", "utf8");
  // 2026-11-24：三個價值那一段（停住三個螢幕、一句一句換）拿掉了。首頁剩下的動畫只有第一屏那座島。
  assert.doesNotMatch(h, /pin:\s*true/, "首頁不再有停住的段落");
  assert.doesNotMatch(h, /vals-on|class="val\b/);
  assert.doesNotMatch(h, /<script type="module">/, "2026-12-08 起首頁沒有 module（問資料庫的那一段跟著三段一起拿掉了）");
});

test("★ 首頁只剩兩個畫面（2026-12-08）：信念、從哪裡開始；拿掉的都還在自己的那一頁", () => {
  // Paul 2026-12-08：「Home 下面 2020 年到現在 數字 活動與計畫 現正開放 都刪掉 直接跳到 下一步」。之前是五個畫面（2026-11-24）。
  const h = readFileSync("index.html", "utf8"), body = h.slice(h.indexOf("<main"), h.indexOf("</main>"));
  const at = k => { const i = body.indexOf(k); assert.ok(i >= 0, "找不到 " + k); return i; };
  assert.ok(at("</header>") < at('id="start"'), "第一屏之後是從哪裡開始");
  // 沒有藏起來的段落只有這兩個（宣傳影片那兩段沒填影片編號的時候是 hidden）
  const shown = [...body.matchAll(/<(?:header|section)\b[^>]*>/g)].map(m => m[0]).filter(t => !/\bhidden\b/.test(t));
  // 2026-12-10 使用者加回「我們做什麼」，2026-12-11 只留 B 長條（.wwd-b），深藍的 A 航線拿掉。見 README「首頁加回我們做什麼」。
  assert.equal(shown.length, 3, "首頁多了一段？加之前先看 README「首頁只剩標題與從哪裡開始」：" + shown.join(" "));
  assert.deepEqual(shown.filter(t => /class="wwd /.test(t)).map(t => t.match(/wwd-[ab]/)[0]), ["wwd-b"], "我們做什麼只留長條");
  for (const gone of ["wwd-a\"", "wwd-a ", "wwd-route", "wwd-plane", "wwd-steps"]) assert.ok(!h.includes(gone), "深藍的航線那一塊拿掉了，不該再有 " + gone);
  assert.ok(at('class="wwd wwd-b"') < at('id="unis"'), "在「BT 遍及」上面");
  for (const gone of ['id="what"', 'id="now"', 'id="numbers"', 'class="wrow"', 'class="fig"', "nums-src", "<picture"]) assert.ok(!body.includes(gone), "首頁不該再有 " + gone);
  // 從哪裡開始：三條路，第一條是高中生
  assert.deepEqual([...body.matchAll(/<a class="pcard(?: main)?" href="([^"]+)">/g)].map(m => m[1]), ["./apply/", "./team/", "./partner/"]);
  assert.match(body, /<a class="pcard" href="\.\/apply\/">/, "高中生那一張排第一");
  assert.doesNotMatch(h, /pcard main|\.pcard\.main/, "2026-12-09 Paul：三顆都是底線連結，沒有哪一顆是藥丸");
  // 拿掉的東西不在首頁，但都還在自己的那一頁
  for (const gone of ["isle-block", "pstrip", "photo-lead", "vals-stage", "走進 BT 島", "Step onto BT Island"]) assert.ok(!h.includes(gone), "首頁不該再有 " + gone);
  // 2026-12-09 Paul：/year/、/alumni/、/island/、/history/、/impact/「全站的連結都拿掉」。五頁都還在，首頁不再連過去。
  // 同一天稍晚 Paul：「footer 加 BT 島回去到最後一個」，所以 /island/ 只在頁尾最後一條，其他四頁照舊不連。
  for (const gone of ["./year/", "./alumni/", "./history/", "./impact/"]) assert.ok(!h.includes(`href="${gone}`), "首頁不該再連到 " + gone);
  assert.equal(h.split('href="./island/"').length - 1, 1, "首頁只有頁尾那一條連到 BT 島");
  assert.ok(readFileSync("about/index.html", "utf8").includes("你無法選擇你從未看見的東西。"), "三個價值在 /about/");
  // 頁尾還連得到 /apply/（/impact/ 2026-12-09 拿掉了；/year/ 同一天從頁尾拿掉）
  for (const to of ["./apply/"]) assert.ok(h.slice(h.indexOf("<footer")).includes(`<a href="${to}">`), "頁尾少了 " + to);
});

test("★ shared/public.js：募資橫條預設關著、日期含頭含尾、開了減少動態效果就不動", () => {
  const src = readFileSync("shared/public.js", "utf8");
  assert.match(src, /url: "",/, "網址是空的，橫條不出現");
  assert.match(src, /from: "2027-01-26", to: "2027-04-21"/);
  assert.ok(src.indexOf("if (reduce ||") < src.indexOf("new IntersectionObserver("), "先看 reduce 再做任何會動的事");
  assert.match(src, /if \(el\.getBoundingClientRect\(\)\.top < vh \* 0\.92\) continue;/, "一開頁就看得到的東西不藏");
});

test("★ 活動卡與活動頁：這一屆有自己的名字就用它，計畫的名字放旁邊；沒有日期的寫大約幾月", () => {
  const ou = { slug: "winter-bootcamp", team: "Curriculum Team", title_zh: "寒假探索營", title_en: "Winter College Bootcamp", edition_zh: "Overseas Unpacked", edition_en: "Overseas Unpacked", starts_at: "2027-01-02T16:00:00Z", is_past: false };
  assert.deepEqual(names(ou, "zh"), { main: "Overseas Unpacked", sub: "寒假探索營" });
  assert.deepEqual(names({ title_zh: "講座", title_en: "Talk" }, "en"), { main: "Talk", sub: "" }, "沒有那一格就照舊");
  assert.match(cardHTML(ou, "en", "./"), /<span class="ev-body"><b>Overseas Unpacked<\/b><span class="ev-when">Winter College Bootcamp<\/span><\/span>[^]*<i>Date<\/i><b>SUN JAN 3 · 2027<\/b>/);   // 2026-11-25 票卡：名字在上面那一塊，日期在票根的第一格
  assert.match(detailHTML(ou, "zh"), /<p class="ev-by">Curriculum 主辦・寒假探索營<\/p><h1>Overseas Unpacked<\/h1>/);
  assert.equal(whenText({ usual_month: 8 }, "zh"), "大約 8 月"); assert.equal(whenText({ usual_month: 8 }, "en"), "Around August");
  assert.equal(whenText({}, "zh"), "日期還沒定"); assert.equal(whenText(ou, "zh"), "2027-01-03");
  assert.match(detailHTML({ slug: "coffee-chat", team: "Mentorship Team", title_zh: "Coffee chat", title_en: "Coffee chat" }, "en"), /<li><b>When<\/b><span>Date to be confirmed<\/span><\/li>/);
});

test("★ 從活動頁按立即報名：/apply/?f= 只有那一張表，回去那顆回那一場活動（Paul 2026-11-23）", () => {
  const html = readFileSync("apply/index.html", "utf8"), main = readFileSync("apply/src/main.js", "utf8");
  assert.match(html, /if \(new URLSearchParams\(location\.search\)\.get\("f"\)\) document\.documentElement\.classList\.add\("ap-one"\);/, "在 head 就加 class，大標題不會先閃出來");
  assert.match(html, /html\.ap-one main > \.hero, html\.ap-one #upcoming, html\.ap-one \.ap-more, html\.ap-one #ap-sec \.sec-in > h2\{display:none\}/);
  assert.match(html, /<section class="sec" id="ap-sec">/); assert.match(html, /<section class="sec ap-more ap-wide">/);
  assert.match(main, /if \(S\.event && S\.event\.slug\) \{ location\.href = "\.\.\/events\/\?lang="/, "活動的報名表按回去，回那一場");
  assert.match(main, /document\.documentElement\.classList\.remove\("ap-one"\);/, "回清單的時候把只填一張表的樣子拿掉");
  const form = { id: "f1", title: "報名表", intro: "", notify_by: null, closes_at: null }, ev = { slug: "overseas-unpacked", starts_at: "2027-01-03T01:00:00Z", place: "Taipei" };
  const withEv = AP.formHTML(form, [], "needIn", "", false, false, "", "", null, ev), plain = AP.formHTML(form, [], "needIn", "", false, false, "", "", null, null);
  assert.match(withEv, /data-act="back">← 回到這場活動<\/button>/); assert.match(withEv, /<p class="ap-ev">[^<]*Taipei<\/p>/);
  assert.match(plain, /data-act="back">← 看全部開放中的<\/button>/); assert.doesNotMatch(plain, /class="ap-ev"/);
  assert.match(withEv, /報名要先登入，或開一個免費的 BT 帳號，一分鐘。登入之後會回到這張表。/);
  // 2026-12-03：原本兩種情況都寫「現在還不能填」，Paul 開了表、用自己的帳號點進去，以為表單沒開（「the form says 現在還不能填, which is like not open at this point」）。
  // 現在講的是還差哪一步：沒登入的寫登入，資料沒填完的寫資料，而且那一條提示先講這張表開放中。
  assert.match(withEv, /<p class="ap-pre">這張表會問的問題（登入之後就可以填）<\/p>/, "底下只是先給他看，講清楚還差登入");
  const needP = AP.formHTML(form, [], "needProfile", "", false, false, "", "", null, ev);
  assert.match(needP, /填我的資料，填完會回到這張表/);
  assert.match(needP, /<p class="ap-pre">這張表會問的問題（填完你的資料就可以填）<\/p>/);
  assert.match(needP, /<div class="warn">這張表開放中。先把你的姓名、學校、年級填一下，送出申請要用。<\/div>/);
  for (const st of ["needIn", "needProfile"]) for (const en of [false, true]) assert.doesNotMatch(AP.formHTML(form, [], st, "", false, en, "", "", null, ev), /現在還不能填|cannot fill it in yet/, st + " 不准再寫得像表單沒開");
  assert.match(AP.formHTML(form, [], "needIn", "", false, true, "", "", null, ev), /<p class="ap-pre">What this form asks \(sign in to fill it in\)<\/p>/);
  assert.match(AP.formHTML(form, [], "needProfile", "", false, true, "", "", null, ev), /<p class="ap-pre">What this form asks \(fill in your details first, then you can answer\)<\/p>/);
  assert.match(AP.formHTML(form, [], "needProfile", "", false, true, "", "", null, ev), /This form is open\. Fill in your name, school and year first\. We need them to send your application\./);
  assert.doesNotMatch(AP.formHTML(form, [], "signedIn", "", false, false, "", "", null, ev), /class="ap-pre"/, "可以填的時候沒有那一行");
});

// ── 團隊頁的「活動歷史」（2026-12-08 Paul：「改成 活動歷史 每個 card 代表一個 past event」）──
test("★ /team/ 的活動歷史：只收已經結束、有日期的活動，照 team 分，最近的在前；沒有就不出現", () => {
  const ev = [
    { slug: "a", team: "Curriculum Team", title_zh: "夏季探索營", title_en: "Summer Bootcamp", starts_at: "2025-07-05T01:00:00+00:00", place: "Taipei", is_past: true, cover_url: "https://x.test/a.jpg" },
    { slug: "b", team: "Curriculum", title_zh: "<b>講座</b>", starts_at: "2026-01-10T01:00:00+00:00", place: " ", is_past: true, cover_url: "javascript:alert(1)" },
    { slug: "c", team: "Curriculum Team", title_zh: "還沒辦", starts_at: "2027-01-03T01:00:00+00:00", is_past: false },
    { slug: "d", team: "Mentorship Team", title_zh: "固定計畫沒有日期", starts_at: null, is_past: true },
    { slug: "e", team: "不認得的 team", title_zh: "x", starts_at: "2025-01-01T00:00:00+00:00", is_past: true }, null,
  ];
  const by = teamHistory(ev);
  assert.deepEqual(by.curriculum.map(e => e.slug), ["b", "a"], "最近的排前面；還沒辦的不算");
  assert.deepEqual(by.mentorship, [], "沒有日期的不算"); assert.deepEqual(teamHistory(null).cr, []);
  assert.equal(historyDate(by.curriculum[1], "zh"), "2025 年 7 月 5 日"); assert.equal(historyDate(by.curriculum[1], "en"), "5 Jul 2025"); assert.equal(historyDate({}, "zh"), "");
  const page0 = readFileSync("team/src/programmes.js", "utf8");
  assert.match(page0, /if \(hist && hh && HISTORY_TEAMS\.includes\(k\)\) \{ hist\.innerHTML = hh; hist\.hidden = false; \}/);
  const page = readFileSync("team/index.html", "utf8");
  assert.equal((page.match(/<div class="tm-people" hidden><\/div>\n    <div class="tm-history" hidden><\/div>/g) || []).length, 12, "六個 team 中英各一格，在名單下面，預設收著");
  assert.match(page, /html\[data-tm\] \.tm-history\{grid-column:1\/-1\}/);
  assert.deepEqual(HISTORY_TEAMS, ["curriculum"], "2026-12-09：名單下面那一塊六個 team 各一種，過往活動只有 Curriculum 有");
});

// ── 「我們辦過的活動」（2026-12-10，照幹部給的圖「Events we've run」：一張卡是一個計畫，不是一場）──
test("★ /team/ 辦過的活動：同一個計畫的幾場疊成一張卡，數辦過幾次、從哪一年；之後有一場就有「下一場」", () => {
  const ev = [
    { slug: "bootcamp", team: "Curriculum Team", title_zh: "探索營", title_en: "College Bootcamp", summary_en: "Two days. Free.", recurring: true, starts_at: null, is_past: false, cover_url: "https://x.test/p.jpg" },
    { slug: "s26", team: "Curriculum Team", title_en: "Summer Bootcamp 2026", programme: "bootcamp", starts_at: "2026-06-06T01:00:00+00:00", is_past: true, cover_url: "javascript:x" },
    { slug: "s24", team: "Curriculum Team", title_en: "Summer Bootcamp 2024", programme: "bootcamp", starts_at: "2024-06-08T01:00:00+00:00", is_past: true, cover_url: "https://x.test/s24.jpg" },
    { slug: "w27", team: "Curriculum Team", title_en: "Overseas Unpacked", programme: "bootcamp", starts_at: "2027-01-03T01:00:00+00:00", is_past: false, signup_open: true },
    { slug: "clinic", team: "Curriculum Team", title_zh: "申請診間", title_en: "<i>Clinics</i>", starts_at: "2026-10-01T01:00:00+00:00", is_past: true },
    { slug: "m", team: "Mentorship Team", title_en: "Other team", starts_at: "2026-01-01T01:00:00+00:00", is_past: true },
  ];
  const g = runGroups(ev, "curriculum");
  assert.deepEqual(g.map(x => [x.slug, x.runs.map(r => r.slug)]), [["clinic", ["clinic"]], ["bootcamp", ["s26", "s24"]]], "最近辦過的在前；同一個計畫的幾場合成一張；別的 team 不算");
  assert.equal(g[1].cover, "https://x.test/s24.jpg", "封面只認 https：最近那一場的不能用，就用下一場有的");
  assert.equal(g[1].next.slug, "w27"); assert.equal(g[0].next, null);
  const en = runCardHTML(g[1], "en");
  assert.match(en, /<a class="tm-run-t" href="\.\.\/events\/\?lang=en#bootcamp">/, "名字與連結連到計畫的介紹頁");
  // 2026-12-10「how can i click through the photos」：兩張以上照片，那一疊是按鈕，一次換一張，月份跟著換。
  assert.deepEqual(runPhotos(g[1], "en"), [{ src: "https://x.test/s24.jpg", when: "Jun 2024" }, { src: "https://x.test/p.jpg", when: "" }], "每一場有封面的各一張，再加計畫的封面");
  assert.match(en, /^<li><button type="button" class="tm-run-pic" data-photos="[^"]+" data-first="Jun 2024" data-i="0" aria-label="College Bootcamp: 2 photos, press for the next one">/);
  assert.match(en, /<small>Jun 2024<\/small>/, "最前面那張寫它自己是哪一場的月份");
  assert.equal((en.match(/class="tm-run-back/g) || []).length, 1, "辦過兩次：後面疊一張");
  assert.match(en, /<span class="tm-run-next"><small>Next one<\/small>Jan 2027<\/span>/);
  assert.match(en, /<b>College Bootcamp<\/b><span class="tm-run-sum">Two days\. Free\.<\/span><span class="tm-run-n">Run 2 times since 2024<\/span><u>See photos and learn more<\/u>/, "2026-12-10：「on the bottom say see photos and learn more」");
  const one = runCardHTML(g[0], "en");
  assert.match(one, /^<li><a class="tm-run-pic" href="\.\.\/events\/\?lang=en#clinic" tabindex="-1" aria-hidden="true">/, "一張或沒有照片：照片也連到介紹頁，不是按鈕");
  assert.match(one, /<small>Oct 2026<\/small>/, "沒有照片的寫最近一次的月份");
  assert.match(one, /Run once, in 2026/); assert.match(one, /<b>&lt;i&gt;Clinics&lt;\/i&gt;<\/b>/); assert.match(one, /class="tm-run-ph"/); assert.match(one, /<u>Learn more<\/u>/, "沒有照片不說「看照片」");
  assert.doesNotMatch(one, /tm-run-back|tm-run-next|javascript:/);
  assert.match(runCardHTML(g[1], "zh"), /辦過 2 次，從 2024 年開始/); assert.match(runCardHTML(g[0], "zh"), /辦過一次，2026 年/);
  assert.equal(monthYear("2026-06-06T01:00:00+00:00", "zh"), "2026 年 6 月");
  const many = runGroups([...ev, ...[1, 2, 3].map(i => ({ slug: "x" + i, team: "Curriculum Team", programme: "bootcamp", starts_at: `201${i}-06-01T01:00:00+00:00`, is_past: true }))], "curriculum");
  assert.equal((runCardHTML(many[1], "en").match(/class="tm-run-back/g) || []).length, 2, "最多疊三張");
  // 後台傳的活動照片也翻得到（2026-12-10「can upload to event photo」）：接在封面後面，重複的不算、只認 https。
  const withGallery = runPhotos({ ...g[1], photos: [{ src: "https://x.test/p.jpg", at: null }, { src: "https://x.test/e1.jpg", at: "2026-06-06T01:00:00+00:00" },
    { src: "http://x.test/no.jpg", at: null }, { src: "https://x.test/e1.jpg", at: null }, { src: "https://x.test/proj.jpg", at: null }] }, "en");
  assert.deepEqual(withGallery.map(p => [p.src, p.when]), [["https://x.test/s24.jpg", "Jun 2024"], ["https://x.test/p.jpg", ""], ["https://x.test/e1.jpg", "Jun 2026"], ["https://x.test/proj.jpg", ""]],
    "每一場的照片帶那一場的月份；只屬於專案的沒有月份");
  assert.deepEqual(photoUrls({ photos: [{ url: "https://a" }, null, {}] }), ["https://a"]); assert.deepEqual(photoUrls(null), []);
  const src = readFileSync("team/src/programmes.js", "utf8");
  assert.match(src, /g\.runs\.map\(r => one\(r\.records \? "public_past_event_extras" : "public_event_extras", r\.slug, r\.starts_at\)\)/, "每一場各問一次，照片才知道是哪一場的");
  assert.match(src, /one\("public_project_extras", g\.slug, null\)/, "專案自己的照片");
  // 2026-12-10「can you try adding to the curriculum page now」：對外顯示、還沒辦過的專案也一張卡，排最後、不寫次數那一行。
  const fresh = runGroups([{ slug: "sa101", recurring: true, team: "Curriculum Team", title_en: "Study Abroad 101" }, { slug: "other", recurring: true, team: "Mentorship Team" }], "curriculum");
  assert.deepEqual(fresh.map(x => [x.slug, x.runs.length]), [["sa101", 0]]);
  const fh = runCardHTML(fresh[0], "en");
  assert.doesNotMatch(fh, /tm-run-n|New programme/, "不寫次數也不寫「新計畫」（「but is not new」）"); assert.match(fh, /<u>Learn more<\/u>/); assert.doesNotMatch(fh, /Run \d|Run once/);
  // 按一下：換下一張、月份跟著換、最後一張之後回到第一張。
  const img = { src: "a" }, when = { textContent: "Jun 2024" }, attrs = { "data-photos": JSON.stringify(runPhotos(g[1], "en")), "data-first": "Jun 2024", "data-i": "0" };
  const btn = { getAttribute: k => attrs[k], setAttribute: (k, v) => { attrs[k] = v; }, querySelector: q => (q.endsWith("img") ? img : when), classList: { remove() {}, add() {} }, offsetWidth: 0 };
  flipRun(btn); assert.deepEqual([img.src, when.textContent, attrs["data-i"]], ["https://x.test/p.jpg", "", "1"], "沒有月份的照片那一行空著，不留上一張的月份");
  flipRun(btn); assert.deepEqual([img.src, when.textContent, attrs["data-i"]], ["https://x.test/s24.jpg", "Jun 2024", "0"]);
  assert.match(runsHTML(g, "en"), /^<h4>Events we've run<\/h4><ul class="tm-runs"><li>/); assert.match(runsHTML(g, "zh"), /^<h4>我們辦過的活動<\/h4>/);
  assert.equal(runsHTML([], "zh"), ""); assert.deepEqual(runGroups(null, "curriculum"), []);
  assert.doesNotMatch(runCardHTML({ ...g[1], item: { ...g[1].item, summary_en: " College Bootcamp " } }, "en"), /tm-run-sum/, "簡介跟名字一樣就不印（正式站的探索營就是這樣）");
  assert.match(readFileSync("team/index.html", "utf8"), /\.tm-runs\{[^}]*grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/, "寬螢幕一排四張（2026-12-10「make the pictures bigger」）");
});

// ── 大數字跑動（2026-12-08 Paul：「這個數字可以跑動嗎 就是跑跑跑跑 然後停在這裡」）──
test("★ /partner/ 的大數字會跑動，但 HTML 裡寫的還是最後那個數字（/impact/ 2026-12-09 拿掉了）", () => {
  for (const f of ["partner/index.html"]) {
    const h = readFileSync(f, "utf8");
    assert.ok((h.match(/<li><b>250\+<\/b>/g) || []).length === 2, f + "：中英兩版的 250+ 都還寫在 HTML 裡");
    assert.match(h, /document\.querySelectorAll\("\.p-nums b, \.nums b"\)\.forEach/, f + "：有那一段腳本");
    assert.match(h, /matchMedia\("\(prefers-reduced-motion:reduce\)"\)\.matches\)\) return;/, f + "：減少動態效果的人不跑");
    assert.match(h, /if \(!end\) return;/, f + "：0 不跑"); assert.match(h, /io\.unobserve\(b\)/, f + "：一格只跑一次");
  }
});

test("★ /apply/「開放時程」的卡片連到哪個計畫：那個 team 的固定計畫裡名字對得上的那一個，對不上就不連（2026-12-09）", () => {
  const now = new Date("2026-12-09T04:00:00Z");
  const evs = [
    { slug: "coffee-chat", team: "Mentorship Team", title_zh: "Coffee chat", recurring: true },
    { slug: "mentor-matching", team: "Mentorship Team", title_zh: "Mentor 配對", title_en: "Mentor matching", recurring: true },
    { slug: "overseas-unpacked", team: "Curriculum Team", title_zh: "2026 冬季海外留學探索營", edition_en: "Overseas Unpacked", starts_at: "2027-01-03T01:00:00Z", recurring: true },
    { slug: "one-off", team: "Curriculum Team", title_zh: "探索營說明會", starts_at: "2026-12-20T01:00:00Z", recurring: false },
  ];
  assert.equal(L.programmeFor(evs, now, "mentorship", "配對").slug, "mentor-matching", "三個計畫裡挑名字有「配對」的，不是第一個");
  assert.equal(L.programmeFor(evs, now, "mentorship", "MATCHING").slug, "mentor-matching", "英文名字也看，大小寫不分");
  assert.equal(L.programmeFor(evs, now, "curriculum", "探索營").slug, "overseas-unpacked", "只認勾了「多數年份都會辦」的，單場活動不算");
  assert.equal(L.programmeFor(evs, now, "curriculum", "unpacked").slug, "overseas-unpacked", "這一屆的名字也看");
  assert.equal(L.programmeFor(evs, now, "mentorship", "").slug, "coffee-chat", "沒給名字就拿那個 team 的第一個");
  assert.equal(L.programmeFor(evs, now, "cr", "講座"), null, "那個 team 沒有計畫：不連");
  assert.equal(L.programmeFor(evs, now, "mentorship", "實習"), null, "名字對不上：不連，不要連到別的計畫");
  assert.equal(L.programmeFor(null, now, "nope", "x"), null);
});

test("★ 年曆的格子：一個專案一列，勾的月份各一顆點，這一屆有日期的場次排在它的專案那一列", () => {
  const now = new Date("2026-12-09T04:00:00Z");
  const evs = [
    { slug: "summer-2026", team: "Curriculum Team", title_zh: "去年暑假那一場", starts_at: "2026-06-06T01:00:00Z", programme: "bootcamp", is_past: true },
    { slug: "clinics", team: "Curriculum Team", title_zh: "申請診所", starts_at: "2026-10-01T01:00:00Z", programme: "bootcamp", is_past: true },
    { slug: "overseas-unpacked", team: "Curriculum Team", title_zh: "2026 冬季海外留學探索營", edition_zh: "Overseas Unpacked", starts_at: "2027-01-03T01:00:00Z", programme: "bootcamp", signup_open: true },
    { slug: "bootcamp", team: "Curriculum Team", title_zh: "留學探索營", recurring: true, usual_months: [1, 7] },
    { slug: "intern-intake", team: "Internship Team", title_zh: "高中生實習招募", recurring: true, usual_months: [8] },
    { slug: "coffee-chat", team: "Mentorship Team", title_zh: "Coffee chat", recurring: true },
    { slug: "matching", team: "Mentorship Team", title_zh: "Mentor 配對", recurring: true, usual_months: [2, 9], signup_open: true },
    { slug: "one-off", team: "Community Relations", title_zh: "校友聚會", starts_at: "2027-03-20T01:00:00Z" },
    { slug: "no-team", team: "", title_zh: "沒有 team 的不排", recurring: true, usual_months: [5] },
  ];
  const { rows, count } = L.projectRows(evs, now);
  const show = r => r.dots.map(d => `${d.month}:${d.state}:${d.slug}${d.dated ? ":d" : ""}`).join(" ");
  assert.deepEqual(rows.map(r => r.slug), ["bootcamp", "intern-intake", "matching", "coffee-chat", "one-off"], "照 team 的順序；同一個 team 裡有點的排前面");
  assert.equal(count, 5);
  assert.equal(show(rows[0]), "10:past:clinics:d 1:open:overseas-unpacked:d 7:upcoming:bootcamp", "一月那顆換成有日期的那一場；去年六月那一場不在這一屆，不排");
  assert.equal(show(rows[1]), "8:past:intern-intake", "八月已經過了");
  assert.equal(show(rows[2]), "9:past:matching 2:open:matching", "專案自己開放報名中：只有最近還沒過的那個月亮，不是每一顆");
  assert.equal(show(rows[3]), "", "一個月份都沒勾：照樣一列，沒有點");
  assert.equal(show(rows[4]), "3:upcoming:one-off:d", "沒有所屬專案的場次自己一列");
  assert.deepEqual(L.projectRows(null, now), { rows: [], count: 0 });
});

test("★ /apply/「開放時程」下面的年曆（2026-12-09 照合作提案簡報「2026 活動計畫」重畫）：一個專案一列、月份一格一顆點、兩條學期；沒有資料就不出現", async () => {
  const { yearHTML } = await import("../apply/src/year.js");
  const now = new Date("2026-12-09T04:00:00Z");
  const evs = [
    { slug: "overseas-unpacked", team: "Curriculum Team", title_zh: "2026 冬季海外留學探索營", edition_zh: "Overseas Unpacked", starts_at: "2027-01-03T01:00:00Z", signup_open: true, programme: "bootcamp" },
    { slug: "bootcamp", team: "Curriculum Team", title_zh: "留學探索營", title_en: "College Bootcamp", recurring: true, usual_months: [1, 7] },
    { slug: "intern-intake", team: "Internship Team", title_zh: "高中生實習招募", usual_month: 8 },
    { slug: "coffee-chat", team: "Mentorship Team", title_zh: "Coffee chat", recurring: true },
  ];
  const zh = yearHTML(evs, "zh", now);
  assert.match(zh, /<p class="yr-term">2026 年 8 月到 2027 年 7 月<\/p>/);
  assert.match(zh, /<div class="yr-row yr-terms"><div class="yr-name"><\/div><div class="yr-cells"><span>Fall Term<\/span><span>Spring Term<\/span><\/div><\/div>/, "月份上面兩條學期，字照簡報");
  assert.equal((zh.match(/<div class="yr-row">/g) || []).length, 3, "三個專案各一列（不是六個 team 各一列）");
  assert.equal((zh.match(/<span class="yr-cell">/g) || []).length, 36, "每一列十二格");
  assert.match(zh, /<div class="yr-name"><span class="yr-team">Curriculum<\/span><h3><a href="\.\.\/events\/\?lang=zh#bootcamp">留學探索營<\/a><\/h3><\/div>/, "名字連到專案那一頁");
  assert.match(zh, /<a class="yr-dot is-open" href="\.\.\/events\/\?lang=zh#overseas-unpacked" title="Overseas Unpacked，1 月 3 日，開放報名中" aria-label="Overseas Unpacked，1 月 3 日，開放報名中"><i><\/i><small>1\/3<\/small><\/a>/, "有日期的那一顆：底下寫日期，連到那一場");
  assert.match(zh, /<a class="yr-dot is-upcoming" href="\.\.\/events\/\?lang=zh#bootcamp" title="留學探索營，7 月，還沒到" aria-label="留學探索營，7 月，還沒到"><i><\/i><\/a>/, "只勾了月份的那一顆：沒有日期，連到專案那一頁");
  assert.match(zh, /<a class="yr-dot is-past" href="\.\.\/events\/\?lang=zh#intern-intake"/);
  assert.match(zh, /<h3><a href="\.\.\/events\/\?lang=zh#coffee-chat">Coffee chat<\/a><\/h3><p class="yr-tbc">月份還沒定<\/p><\/div>/, "一個月份都沒勾的專案照樣一列，名字底下寫「月份還沒定」");
  assert.match(zh, /<p class="yr-key"><span class="is-open"><i><\/i>開放報名中<\/span><span class="is-upcoming"><i><\/i>還沒到<\/span><span class="is-past"><i><\/i>已結束<\/span><\/p>/, "最下面說明三種顏色");
  assert.doesNotMatch(zh, /yr-ev|yr-pin|yr-lane|yr-track/, "舊的畫法（一個 team 一列、日期的膠囊）整個換掉了");
  assert.match(zh, /is-past" href="\.\.\/events\/\?lang=zh#intern-intake">[\s\S]*?大約 8 月[\s\S]*?已結束/, "窄螢幕那份清單照舊");
  assert.match(zh, /<div class="yr-list">/, "手機用的清單也一起畫");
  const en = yearHTML(evs, "en", now);
  assert.match(en, /August 2026 to July 2027/);
  assert.match(en, /title="Overseas Unpacked, 3 Jan, Open now"[^>]*><i><\/i><small>3 Jan<\/small>/);
  assert.match(en, /<h3><a href="\.\.\/events\/\?lang=en#bootcamp">College Bootcamp<\/a><\/h3>/);
  assert.equal(yearHTML([], "zh", now), "", "這一屆一筆都沒有：空字串，那一塊不佔位置");
  const page = readFileSync("apply/index.html", "utf8");
  assert.match(page, /<\/ul>\s*<!--[^>]*-->\s*<div class="zh yr-box" id="yr-zh"><\/div><div class="en yr-box" id="yr-en"><\/div>\s*<p class="acts2">/, "年曆在開放時程那排卡片下面、兩顆按鈕上面");
  assert.match(page, /@media \(max-width:760px\)\{\.yr\{display:none\}\.yr-list\{display:block\}\}/, "760px 以下改成照月份排的清單");
  assert.match(page, /\.yr-cells\{display:grid;grid-template-columns:repeat\(var\(--months\),minmax\(0,1fr\)\)/, "十二格用 --months，不直接寫數字（check.sh 的舊守門）");
  assert.doesNotMatch(page, /\.yr-ev\b|\.yr-pin\b|\.yr-lane\b|\.yr-track\b/, "舊畫法的樣式沒有留著");
  assert.match(readFileSync("apply/src/upcoming.js", "utf8"), /y\.innerHTML = yearHTML\(data \|\| \[\], l, new Date\(\)\)/, "跟最上面那張票卡用同一次查到的資料");
});
