// /partner/ 與 /about/ 2026-11-24 的改版：只換版面，不換字、不加新數字。/about/ 2026-11-25 再改成捲動的故事，守門在這個檔的後半。跑法：node --test test/public-pages-2026-11-24.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const partner = readFileSync("partner/index.html", "utf8"), about = readFileSync("about/index.html", "utf8"), impact = readFileSync("test/fixtures/impact-2026-12-09.html", "utf8"); // /impact/ 2026-12-09 拿掉了（Paul：「/impact/ 數字 也拿掉」），拿掉前那一版存在這裡當數字的定稿
const body = h => h.slice(h.indexOf("<main"), h.indexOf("</main>"));

test("★ /partner/ 上的數字每一格都跟 /impact/ 一字不差（不在這一頁另外寫一份會走鐘的數字）", () => {
  const nums = [...body(partner).matchAll(/<li><b>[^<]*<\/b><i>[^<]*<\/i><span>[^<]*<\/span><\/li>/g)].map(m => m[0]);
  assert.equal(nums.length, 8, "中英各四格");
  // 2026-12-09 Paul：「0 元 幾乎所有活動都免費，也改成所有活動皆免費」。只有這一格的說明字跟那份存檔不一樣，數字（0 元）照舊；其他三格還是一字不差。
  const was = { "<span>所有活動皆免費。</span>": "<span>幾乎所有活動都免費。</span>", "<span>Everything we run is free.</span>": "<span>Almost everything we run is free.</span>" };
  for (const k of Object.keys(was)) assert.equal(nums.filter(n => n.includes(k)).length, 1, "0 元那一格的說明：" + k);
  assert.doesNotMatch(body(partner), /幾乎所有活動|Almost everything we run/);
  for (const n of nums) { const o = Object.keys(was).reduce((t, k) => t.replace(k, was[k]), n); assert.ok(impact.includes(o), "這一格 /impact/ 上沒有：" + n); }
  assert.doesNotMatch(partner, /href="\.\.\/impact\//, "/impact/ 拿掉了，數字底下不再連過去");
});

test("★ /partner/ 的用語紅線：只有贊助與支持", () => {
  for (const w of ["捐款", "善款", "愛心", "donat", "charity"]) assert.ok(!body(partner).toLowerCase().includes(w), "出現了不准用的字：" + w);
  for (const s of ["美國在臺協會 AIT", "EducationUSA", "TRÈS BON 好伴 café", "臺北市立第一女子高級中學"])
    assert.ok(partner.includes(s), "原本的字不見了：" + s);
  assert.equal((partner.match(/href="mailto:main@beyondtaiwannpo\.com"/g) || []).length, 3, "中英各一個寫信的地方：表單旁邊那一條；第三個是 2026-12-09 新頁尾的信箱，中英共用一個");
  // 2026-12-09 Paul：「寫信給我們改成聯絡我們，然後直接拉到下面的有話對我們說的這個表格…看可以怎麼合作，刪掉，沒有必要」。
  assert.ok(partner.includes('<p class="p-acts"><a class="cta warm" href="#contact">聯絡我們</a></p>') && partner.includes('<p class="p-acts"><a class="cta warm" href="#contact-en">Contact us</a></p>'), "最上面那顆按了捲到表格，不再開信箱");
  assert.match(partner, /<section class="p-start" id="contact">\s*<div>\s*<h2>有話想對我們說<\/h2>/); assert.match(partner, /<section class="p-start" id="contact-en">\s*<div>\s*<h2>Something to tell us\?<\/h2>/);
  assert.match(partner, /\.p-start\{scroll-margin-top:96px;/, "頂欄黏在上面，捲過去標題不能被蓋住");
  assert.doesNotMatch(partner, />(寫信給我們|看可以怎麼合作|Write to us|Ways to work with us)<\/a>|class="p-more"|\.p-more\{/, "舊的那顆寫信按鈕與旁邊那條連結都拿掉了");
  // 2026-12-09 Paul：「這個 logo 可以幫我直接去找丟上去嗎」。AIT、EducationUSA、北一女是各自官方網站上的；TRÈS BON 的是 Paul 給的圖。
  assert.deepEqual([...body(partner).matchAll(/<li><img(?: class="sq")? src="logos\/([a-z]+)\.png" alt="" width="\d+" height="\d+" loading="lazy">/g)].map(m => m[1]),
    ["ait", "educationusa", "tresbon", "tfg", "ait", "educationusa", "tresbon", "tfg"], "中英各四張，檔名與順序一樣");
  assert.match(body(partner), /<img src="logos\/educationusa\.png" alt="" width="377" height="167"/, "EducationUSA 只留星星與字樣（2026-12-09）");
  assert.match(body(partner), /<img src="logos\/tfg\.png" alt="" width="113" height="100"/, "北一女只留校徽（2026-12-09）");
  assert.match(partner, /\.p-names li\{[^}]*text-wrap:balance\}/, "名字換行的時候兩行一樣長");
  // 預算圖與「贊助的錢用在哪」2026-12-09 稍晚 Paul 說全部拿掉，見下面那一條測試。
  const teamPage = readFileSync("team/index.html", "utf8");
  for (const [pg, tag] of [[partner, "h2"], [teamPage, "h4"]]) { assert.ok(pg.includes(`<${tag}>合作夥伴</${tag}>`) && pg.includes(`<${tag}>Our partners</${tag}>`), "標題是「合作夥伴」（2026-12-09 Paul）"); assert.ok(!pg.includes("合作過誰</h")); }
  assert.equal((teamPage.match(/logos\/educationusa\.png" alt="" width="377" height="167"/g) || []).length, 2, "/team/ 用同一張圖，尺寸跟著改");
  for (const f of ["ait", "educationusa", "tresbon", "tfg"]) assert.ok(readFileSync("partner/logos/" + f + ".png").subarray(1, 4).toString() === "PNG", f + ".png 在，而且是 PNG");
  assert.equal((body(partner).match(/<li><img[^>]*>(TRÈS BON 好伴 café|TRÈS BON café)<\/li>/g) || []).length, 2, "圖後面名字的字還在（圖的 alt 是空的，名字靠字）");
});

test("★ /about/ 換版面不換字：每一段原本的字都在，照片還是站上本來就有的那兩張", () => {
  // 2026-11-25 改成捲動的故事。最上面那一句拆成三格（字與順序都沒變），所以這裡分三段對。
  for (const s of ["在台灣，「出國念書」常被當成一件家裡有錢才能想的事。", "「我們不是老師，也不是顧問。多數人只比你早走一兩步。」", "學員不收費。這不是還沒開始收，是刻意的設計。",
    "Beyond Taiwan 從 2020 年五月開始，七個人。", "到現在五年，接近三十位幹部，全部是學生，", "分布在七個國家。",
    "Beyond Taiwan started in May 2020 with seven people.", "Five years on, we are close to thirty organisers, all of us students,", "spread across seven countries.",
    "In Taiwan, studying abroad is still widely treated as something only well-off families get to consider.",
    "Students pay nothing. This is not a fee we have yet to introduce. It is a deliberate design choice.", "<li><b>看見</b><span>你無法選擇你從未看見的東西。</span></li>", "<li><b>Company</b><span>"])
    assert.ok(about.includes(s), "原本的字不見了：" + s);
  assert.deepEqual([...new Set([...body(about).matchAll(/src="\.\.\/photos\/([a-z-]+)\.jpg"/g)].map(m => m[1]))].sort(), ["hero-listening", "talking-laptop"]);
  for (const m of body(about).matchAll(/<img [^>]*>/g)) assert.match(m[0], /alt="[^"]+"/);
  assert.equal((about.match(/<p class="a-zero" aria-hidden="true">0<\/p>/g) || []).length, 2, "那個大 0 是裝飾，讀螢幕的軟體不唸");
  assert.match(about, /@media \(prefers-reduced-motion:reduce\)\{html\{scroll-behavior:auto\}\*\{animation:none!important;transition:none!important\}\}/, "減少動態效果要全關");
});

// ── 2026-11-25：/about/ 改成捲動的故事（Paul 的一位 mentor 給的原型，Paul：「Can you build the about page something like this?」）──
const beats = [...body(about).replace(/<!--[\s\S]*?-->/g, "").matchAll(/<section class="beat[^"]*"([^>]*)>([\s\S]*?)<\/section>/g)].map(m => ({ attrs: m[1], html: m[2] }));
const attr = (b, k) => (b.attrs.match(new RegExp(" " + k + '="([^"]*)"')) || [])[1];

test("★ /about/ 的時間軸七格跟 /impact/ 一字不差（兩頁各一份，不能各走各的）", () => {
  const rows = [...body(about).matchAll(/<li><b>[^<]*<\/b><span>[^<]*<\/span><\/li>/g)].map(m => m[0]).filter(r => !/看見|平等|陪伴|Seeing|Equality|Company/.test(r));
  assert.equal(rows.length, 14, "中英各七格");
  const tl = [...impact.matchAll(/<ul class="tl">([\s\S]*?)<\/ul>/g)].map(m => [...m[1].matchAll(/<li>.*?<\/li>/g)].map(x => x[0]));
  assert.equal(tl.length, 2);
  assert.deepEqual(rows.slice(0, 7), tl[0], "中文那七格跟 /impact/ 順序與字都一樣");
  assert.deepEqual(rows.slice(7), tl[1], "英文那七格跟 /impact/ 順序與字都一樣");
  assert.equal((body(about).match(/<h2>五年走過來<\/h2>|<h2>Five years<\/h2>/g) || []).length, 2, "標題也用 /impact/ 那一個");
  assert.ok(impact.includes("<h2>五年走過來</h2>") && impact.includes("<h2>Five years</h2>"));
});

test("★ /about/ 每一格都是中文一塊、英文一塊，字在 HTML 裡不在程式裡", () => {
  assert.equal(beats.length, 19, "2026-12-09 最後那一格「五年下來」跟 /impact/ 一起拿掉了（15 格）；同一天 Paul 要把合作提案簡報第 4 頁放進來，多四格：三個圈、第一段、第二段拆兩格");
  for (const b of beats) {
    assert.equal((b.html.match(/<div class="zh" lang="zh-Hant">/g) || []).length, 1, "這一格少了中文那一塊：" + b.html.slice(0, 60));
    assert.equal((b.html.match(/<div class="en" lang="en">/g) || []).length, 1, "這一格少了英文那一塊：" + b.html.slice(0, 60));
    assert.equal(!!attr(b, "data-ch-zh"), !!attr(b, "data-ch-en"), "章名要中英都寫");
  }
  assert.deepEqual(beats.map(b => attr(b, "data-ch-zh")).filter(Boolean), ["關於我們", "五年走過來", "我們是誰", "我們在處理的是資訊落差。", "使命", "願景", "價值", "免費是刻意的"], "右邊那一排的章名都是頁面上本來就有的字（「我們是誰」是 2026-12-09 新加那三格的章名）");
  // 2026-12-09 Paul：「字都不要改用我上面的字」。簡報第 4 頁的兩段中文一字不差。
  for (const t of ["Beyond Taiwan 是一個致力於協助台灣公立高中與普通班學生探索並選擇自身教育道路的非營利組織。我們相信，當學生擁有選擇教育環境的權利，並獲得適切的資源與支持時，每個人都能在屬於自己的學習與職涯領域中發光發熱。",
    "在台灣，出國留學仍普遍被視為家境寬裕學生才能負擔的選項。公、私立學校間的資源落差明顯，加上留學代辦服務所帶來的高額費用，常使普通家庭學生望之卻步。",
    "為幫助選擇非傳統教育路徑的學生，Beyond Taiwan 團隊提供海外校系申請知識傳遞、一對一導生制度、留學指南、各類與不同機構合作承辦之留學工作坊，藉此建立一個相互扶持、經驗傳承的社群，實質協助學生完成大學申請過程，讓擁有出國留學夢想的學生都有同等選擇機會。"])
    assert.ok(about.replace(/<\/?b>/g, "").includes(t), "簡報第 4 頁的字被改過了：" + t.slice(0, 20));
  assert.match(about, /<ul class="trio"><li>海外校系申請<br>知識傳遞<\/li><li class="mid">社群<\/li><li>導生制度<\/li><\/ul>/, "三個圈的字照簡報");
  const js = about.slice(about.lastIndexOf("<script>"));
  assert.doesNotMatch(js, /textContent = "[^"]*[\u4e00-\u9fffA-Za-z]{2,}/, "程式裡不寫給人看的字");
  assert.doesNotMatch(body(about), /\[[^\]]*\]|Play the story|See what's open|→/, "原型的佔位文字、播放鈕、箭頭都沒有拿過來");
  assert.doesNotMatch(body(about), /Bootcamp 探索營|Mentorship Program|高中生實習/, "活動與計畫那一章沒有搬過來（那些字在 /team/ 與 /year/）");
});

test("★ /about/ 的點：HTML 上寫的每一個形狀，程式裡都有", () => {
  const js = about.slice(about.lastIndexOf("<script>"));
  const shapes = new Set([...js.slice(js.indexOf("function shapes() {")).matchAll(/^ {8}([a-z]+): function \(i/gm)].map(m => m[1]));
  assert.ok(shapes.size >= 12, "形狀表讀不到");
  for (const b of beats) for (const name of (attr(b, "data-dots") || "field").split(/\s+/)) assert.ok(shapes.has(name), "data-dots 寫了程式裡沒有的形狀：" + name);
  const values = beats.find(b => b.attrs.includes('id="values"'));
  assert.equal(attr(values, "data-dots").split(/\s+/).length, 3, "價值那一格停三步，一步一個價值");
  assert.equal((values.html.match(/<ul class="a-vals steps">/g) || []).length, 2);
  assert.match(js, /var N = 30, FOUNDERS = 7;/, "三十個點、前七個是創辦的那七個人，跟頁面上的字同一組數字");
});

test("★ /about/ 的捲動故事關得掉：減少動態效果、?motion=off、程式出錯，都退回一格接一格的文章", () => {
  const head = about.slice(0, about.indexOf("<style>"));
  assert.match(head, /if \(!reduce && !off && window\.innerHeight >= 520\) document\.documentElement\.classList\.add\("story-on"\);/);
  assert.match(head, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/);
  const js = about.slice(about.lastIndexOf("<script>"));
  assert.match(js, /if \(!html\.classList\.contains\("story-on"\)\) return;/);
  assert.match(js, /try \{ start\(\); \} catch \(e\) \{ html\.classList\.remove\("story-on"\);/, "程式出錯就把 story-on 拿掉");
  assert.doesNotMatch(js, /\b(gsap|ScrollTrigger|localStorage|fetch\()/, "這一頁的動態不用 GSAP、不存東西、不連任何地方");
  // 停在原地、疊在一起、藏起來的樣式全部掛在 html.story-on 底下：沒有這個 class 的時候每一格都是普通的一段。
  const css = about.slice(about.indexOf("<style>"), about.indexOf("</style>"));
  for (const rule of css.match(/[^{}]*\{[^{}]*\}/g) || [])
    if (/position:(sticky|absolute)[^}]*inset:0|opacity:0;pointer-events:none;will-change/.test(rule) && /\.(beat|stage|shot)\b/.test(rule.split("{")[0]))
      assert.match(rule.split("{")[0], /html\.story-on/, "這一條會把字疊起來或藏起來，要掛在 html.story-on 底下：" + rule.slice(0, 80));
});

// ── 聯絡表單（2026-12-08 Paul：「這邊改成一個 build in 一個 contact form」，送出之後選「存後台，並寄通知信」）──
test("★ /partner/「合作形式」：只剩一行字與六個不同顏色的圈；「合作價值與形式」整段拿掉了，那兩段字在卡片背面", () => {
  // 2026-12-09 稍晚 Paul：「合作價值與形式，就這一整段就可以刪掉，就不需要了。然後下面那個合作形式包括但不限於 6 個圈圈，能不能不同顏色」。
  // 同一天再晚一點：每一個圈是一條連結，點了捲到表單並選好那一種；標題跟別段一樣大（不再有 p-forms-h 那條小一號的規則）。
  const ring = (to, items) => '<ul class="p-forms">' + items.map(([v, t]) => `<li><a href="#${to}" data-way="${v}">${t}</a></li>`).join("") + "</ul>";
  for (const t of ["<h2>合作形式包括但不限於：</h2>", ring("contact", [["funding", "活動經費"], ["venue", "場地"], ["food", "飲食"], ["skills", "技能服務"], ["speaker", "講者"], ["school", "學校合作"]]),
    "<h2>Forms of partnership include, but are not limited to:</h2>", ring("contact-en", [["funding", "Event funding"], ["venue", "Venue"], ["food", "Food and drink"], ["skills", "Skills and services"], ["speaker", "Speakers"], ["school", "School partnerships"]])])
    assert.ok(partner.includes(t), "合作形式少了或改了：" + t.slice(0, 24));
  assert.doesNotMatch(partner, /p-forms-h/, "三段的標題同一個大小（Paul：「2 個 headline 又不同大小」）");
  assert.match(partner, /\.p-forms a:hover,\.p-forms a:focus-visible\{transform:translateY\(-6px\) scale\(1\.04\);/, "滑鼠移上去圈會浮起來");
  assert.match(partner, /var a = e\.target\.closest && e\.target\.closest\("\.p-forms a\[data-way\]"\); if \(!a\) return;[\s\S]*?if \(r\) r\.checked = true;/, "點圈：把表單的合作方式選成那一種");
  assert.doesNotMatch(partner, /<h2>合作價值與形式<\/h2>|提升品牌形象與社會影響力|青年人才連結與培育|Why partner with us, and how|class="p-(val|why|sdg)"|\.p-(val|why|sdg)[ {.:]|sdg-\d+\.png/, "整段（標題、兩欄、SDG 圖）與它的樣式都不留");
  const at = k => partner.indexOf(k);
  assert.ok(at("<h2>合作夥伴</h2>") < at('id="value"') && at('id="value"') < at('id="contact"'), "中文：合作夥伴 → 合作形式 → 聯絡表單");
  assert.ok(at("<h2>Our partners</h2>") < at('id="value-en"') && at('id="value-en"') < at('id="contact-en"'), "英文同一個順序");
  // 六個圈六個顏色（Paul 給的色票）：主橘、深藍（字改米白）、淺橘、米白（跟底色一樣，多一圈深藍的邊）、珊瑚、淺藍。
  const bg = n => (partner.match(new RegExp("\\.p-forms li:nth-child\\(" + n + "\\) a\\{([^}]*)\\}")) || [])[1] || "";
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(n => /background:var\((--[a-z-]+)\)/.exec(bg(n))[1]), ["--bt-orange", "--bt-navy", "--bt-sand", "--bt-cream", "--p-coral", "--p-sky"]);
  assert.match(bg(2), /color:var\(--bt-cream\)/, "深藍那一顆字是米白，不然讀不到"); assert.match(bg(4), /box-shadow:inset 0 0 0 2px var\(--bt-navy\)/, "米白那一顆有一圈邊，不然跟底色分不出來");
  assert.match(partner, /\.p-forms\{--p-coral:#F2B6A0;--p-sky:#B5C7E5;/, "不在全站色票裡的兩色只定義在這六個圈上");
  assert.doesNotMatch(readFileSync("shared/brand.css", "utf8"), /F2B6A0|B5C7E5/i, "沒有加進全站的色票");
  // 那兩段字（Paul 給的，一字不改；只把「誠摯得」改成「誠摯地」）在卡片背面，中英各一份。
  for (const t of ["<p>Beyond Taiwan 的每一位幹部，都是曾走過留學申請路的台灣高中生與大學生。我們因為深知那段過程中的迷惘與掙扎，想把自己的經驗分享給學弟妹們，讓他們在追尋夢想的路上，能獲得更多機會與支持。</p>",
    "<p>從創立以來，我們用課餘與假期的時間，一起打造出這個溫暖的社群。身為非營利組織，Beyond Taiwan 所有活動皆為免費，只希望每位高中生都能不受經濟條件限制，獲得平等的教育與留學資源。如今，為了讓這份影響力能持續擴散，我們誠摯地邀請您加入，成為 Beyond Taiwan 社群的一份子。</p>",
    "we sincerely invite you to join us and become part of the Beyond Taiwan community.</p>"])
    assert.equal(partner.split(t).length - 1, 1, "卡片背面少了或改了：" + t.slice(0, 24));
  for (const m of partner.matchAll(/<div class="p-face p-back" inert>[\s\S]*?<\/div><\/div>/g)) assert.equal((m[0].match(/<p>/g) || []).length, 2, "背面兩段");
  // 第一屏那一句也換了
  assert.ok(partner.includes('<h1>加入我們</h1>\n    <p class="lead">一起陪伴更多台灣學生，看見世界、改變未來</p>'));
  assert.doesNotMatch(partner, /仍持續在尋找|still looking for individuals/, "原本那一句拿掉了");
});

test("★ /partner/「有話想對我們說」是一張聯絡表單，中英各一張，欄位與資料庫那一支對得上", () => {
  const forms = [...partner.matchAll(/<form class="p-form" data-lang="(zh|en)" novalidate>[\s\S]*?<\/form>/g)];
  assert.deepEqual(forms.map(m => m[1]), ["zh", "en"]);
  const sql = readFileSync("supabase/migrations/2027-02-17-partner-inquiries.sql", "utf8");
  for (const [f] of forms) {
    for (const n of ["name", "org", "email", "message", "website"]) { assert.equal((f.match(new RegExp(`name="${n}"`, "g")) || []).length, 1, n); assert.ok(sql.includes(`p->>'${n}'`), "資料庫沒有讀 " + n); }
    // 2026-12-09 Paul：「問卷的合作方式要加入上面這個合作形式包括但不限於下面的 6 種選項」。六種照上面那六個圈的順序，再加「其他」（預設選它）。
    assert.deepEqual([...f.matchAll(/name="way" value="([a-z]+)"/g)].map(m => m[1]), ["funding", "venue", "food", "skills", "speaker", "school", "other"]);
    assert.equal((f.match(/name="way" value="other" checked/g) || []).length, 1);
    assert.match(f, /<div class="p-hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"><\/label><\/div>/, "給程式踩的那一格：人看不到、鍵盤走不到");
    assert.match(f, /name="email" maxlength="200" autocomplete="email" inputmode="email" required/); assert.match(f, /role="status" aria-live="polite"/);
  }
  assert.ok(sql.includes("check (way in ('venue', 'speaker', 'school', 'sponsor', 'other'))"));
  // 新的三種在 2027-02-26-partner-ways.sql：表單上每一種那一支都收，原本的五種一種都沒拿掉（sponsor 留給以前的那幾則）。
  const ways = readFileSync("supabase/migrations/2027-02-26-partner-ways.sql", "utf8"), all = "('funding', 'venue', 'food', 'skills', 'speaker', 'school', 'sponsor', 'other')";
  assert.ok(ways.includes("check (way in " + all + ")")); assert.ok(ways.includes("if v_way not in " + all + " then raise exception 'bad_way'"));
  for (const v of ["funding", "venue", "food", "skills", "speaker", "school", "other"]) assert.ok(all.includes(`'${v}'`), v);
  assert.match(ways, /revoke all on function public\.send_partner_inquiry\(jsonb\) from public;\ngrant execute on function public\.send_partner_inquiry\(jsonb\) to anon, authenticated;/);
  assert.doesNotMatch(ways, /create policy|grant (select|insert|update|delete|all)|disable row level security|delete from|drop table|truncate/i, "不開任何讀寫權限、不刪任何一則");
  assert.equal((partner.match(/<label><input type="radio" name="way" value="school"><span>學校合作<\/span><\/label>/g) || []).length, 1);
  assert.match(partner, /\.p-chips label:hover span\{background:var\(--bt-sand\);border-color:var\(--bt-navy\)\}/, "滑鼠移上去有反應（Paul：「there's no hover onto it」）");
  // 2026-12-09 Paul：「怎麼開始 改成 有話想對我們說 然後下面是 聯絡我們 IG link email」「想怎麼合作 改成 合作方式」，三句說明拿掉，底色不要漸層。
  for (const s of ["<h2>有話想對我們說</h2>", "<h3 class=\"p-contact-h\">聯絡我們</h3>", "<legend>合作方式</legend>", "<h2>Something to tell us?</h2>", "<h3 class=\"p-contact-h\">Contact us</h3>"]) assert.ok(partner.includes(s), "少了：" + s);
  assert.equal((partner.match(/<ul class="p-contact">\s*<li><a href="https:\/\/www\.instagram\.com\/beyondtaiwan\/" target="_blank" rel="noopener">Instagram @beyondtaiwan<\/a><\/li>\s*<li><a href="mailto:main@beyondtaiwannpo\.com">main@beyondtaiwannpo\.com<\/a><\/li>/g) || []).length, 2, "中英各一份：IG 與信箱");
  for (const s of ["填這張表", "我們是學生組織", "你填的內容只有 BT 的幹部看得到", "想怎麼合作", "<h2>怎麼開始</h2>"]) assert.ok(!partner.includes(s), "應該拿掉了：" + s);
  assert.doesNotMatch(partner.slice(partner.indexOf(".p-start{"), partner.indexOf("}", partner.indexOf(".p-start{"))), /gradient/, "聯絡表單那一塊不要漸層");
  // 2026-12-09 Paul：「拿掉學員不收費是刻意的設計…」「下面那個 form 我不要這個橘色 我就直接背景米白就好」。
  assert.ok(!partner.includes("學員不收費是刻意的設計") && !partner.includes("Students pay nothing, and that is deliberate"), "那一段中英都拿掉了");
  assert.match(partner.slice(partner.indexOf(".p-start{"), partner.indexOf("}", partner.indexOf(".p-start{"))), /background:var\(--bt-cream\)/, "表單那一塊是米白");
  assert.ok(!partner.includes('class="p-mail"'), "大字的信箱拿掉了");
});
test("★ 聯絡表單送出：不載 supabase 套件，送不出去請他改寄 email，字不清掉", () => {
  const js = partner.slice(partner.indexOf("/* 聯絡表單送出"));
  assert.match(js, /import\("\.\.\/shared\/supabase-config\.js"\)\.then\(function \(cfg\) \{\s*return fetch\(cfg\.SUPABASE_URL \+ "\/rest\/v1\/rpc\/send_partner_inquiry"/);
  assert.match(js, /body: JSON\.stringify\(\{ p: b \}\)/); assert.match(js, /website: v\("website"\), lang: L/);
  // 資料庫還不認得新的三種（2027-02-26-partner-ways.sql 還沒跑）：改用「其他」再送一次，他選的那一種寫在內容最前面，這一則不會掉。
  assert.match(js, /post\(body\)\.catch\(function \(err\) \{\s*if \(!err \|\| err\.message !== "bad_way" \|\| body\.way === "other"\) throw err;/);
  assert.match(js, /again\.way = "other"; again\.message = "【合作方式：" \+ label \+ "】\\n" \+ body\.message;\s*return post\(again\);/);
  assert.ok(!/shared\/supabase\.js|vendor\/supabase-js/.test(partner), "這一頁照舊不載 supabase 套件");
  assert.match(js, /\.catch\(function \(err\) \{\s*btn\.disabled = false; say\(T\[err && err\.message\] \|\| T\.fail, true\);/, "失敗：按鈕放開、字留著、印一句");
  assert.ok(!/f\.reset\(\)/.test(js), "失敗不清表單");
  for (const k of ["empty_name", "bad_email", "empty_message", "too_many"]) { assert.equal((js.match(new RegExp(k + ":", "g")) || []).length, 2, k + " 中英各一句"); assert.ok(readFileSync("supabase/migrations/2027-02-17-partner-inquiries.sql", "utf8").includes(`'${k}'`), "資料庫丟的錯誤碼：" + k); }
  assert.match(js, /p\.textContent = T\.done_p \+ body\.email/, "他的 email 用 textContent 放，不是 innerHTML"); assert.ok(!/innerHTML/.test(js));
});
test("★ 聯絡表單那張表：前端誰都讀不到，沒登入的人只叫得到送出那一支", () => {
  const sql = readFileSync("supabase/migrations/2027-02-17-partner-inquiries.sql", "utf8");
  assert.match(sql, /alter table public\.partner_inquiries enable row level security;\nrevoke all on public\.partner_inquiries from public, anon, authenticated;/);
  assert.ok(!/create policy/.test(sql), "沒有任何政策"); assert.ok(!/grant (select|insert|update|delete|all)/.test(sql), "沒有發任何表的權限");
  assert.deepEqual([...sql.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to ([a-z, ]+);/g)].map(m => m[1] + ":" + m[2]), ["send_partner_inquiry:anon, authenticated"]);
  assert.match(sql, /interval '24 hours'\) >= 3/); assert.match(sql, /interval '1 hour'\) >= 30/);
  assert.match(sql, /if btrim\(coalesce\(p->>'website', ''\)\) <> '' then return true; end if;/);
  assert.match(sql, /v_to\s+constant text := 'main@beyondtaiwannpo\.com';/);
  assert.ok(readFileSync("scripts/db/smoke.sh", "utf8").includes("PIM=supabase/migrations/2027-02-17-partner-inquiries.sql"), "本機資料庫測試有跑這一支");
});

// ── 「可以怎麼合作」與「贊助的錢用在哪」（2026-12-09 稍晚 Paul：「可以怎麼合作就全部拿掉」「贊助的錢用在哪 全部拿掉」）──
test("★ /partner/：「可以怎麼合作」四格與「贊助的錢用在哪」（三顆按鈕、預算圖）都拿掉了，樣式與程式一起", () => {
  assert.doesNotMatch(partner, /可以怎麼合作<\/h2>|贊助的錢用在哪<\/h2>|Ways to work with us<\/h2>|Where sponsorship goes<\/h2>/);
  assert.doesNotMatch(partner, /id="ways|class="p-(ways|band|three|pick|shown|budget)"|\.p-(ways|band|three|pick|shown|budget)[ {.:]|NT\$131,200/, "標記、樣式、預算的數字都不留");
  assert.doesNotMatch(partner, /querySelectorAll\("\.p-band"\)/, "那三顆按鈕的程式也拿掉了");
  assert.match(partner, /<\/section>\s*<section class="p-start" id="contact">/, "合作形式下面直接是聯絡表單");
});

// ── 首頁「BT 遍及」那一排大學（2026-12-09 Paul：「我要在 home 做一個像這樣的校友行列」）──
test("★ 首頁「BT 遍及」：名單在 universities/list.json；空的時候整段不出現；圖的檔名只收安全的字", () => {
  const home = readFileSync("index.html", "utf8");
  assert.match(home, /<section class="unis" id="unis" aria-labelledby="unis-h" hidden>\s*<h2 id="unis-h"><span class="zh">BT 成員、Mentor 及 Mentee 遍及<\/span><span class="en">Where BT members, mentors and mentees study<\/span><\/h2>\s*<div class="unis-win"><ul class="unis-row" id="unis-row"><\/ul><\/div>\s*<div class="unis-win"><ul class="unis-row rev" id="unis-row2"><\/ul><\/div>\s*<\/section>/, "兩排（2026-12-09 Paul：「可以變成兩排嗎」），標題他改的");
  assert.match(home, /\.unis-row\.rev\{animation-direction:reverse\}/, "第二排往反方向跑");
  assert.match(home, /\.unis-row li\{flex:none;width:clamp\(170px,19vw,280px\);/, "每一格固定寬度：圖載入的時候整排不會變寬、不會跳（2026-12-09 Paul：「現在動畫會卡一下」）");
  assert.match(home, /\.unis\{margin:max\(calc\(var\(--hero-fade\) \+ clamp\(36px,6vh,80px\)\), calc\(var\(--globe-d\) \/ 2 - 46svh \+ 35px \+ clamp\(56px,10vh,120px\)\)\) 0 0;/, "排在漸層與地球下面的米白底上");
  assert.match(home, /\.hero::after\{[^}]*height:var\(--hero-fade\);/, "漸層的高度與下一段的間距要用同一個變數 --hero-fade，不要各寫各的數字");
  assert.match(home, /var mine = ok\.filter\(function \(u, n\) \{ return n % 2 === k; \}\);/, "名單一所一所輪流分到兩排");
  assert.ok(home.indexOf('id="unis"') < home.indexOf('id="start"'), "在「讓下一步，現在開始」上面");
  assert.match(home, /fetch\("\.\/universities\/list\.json"\)/);
  assert.match(home, /\/\^\[a-z0-9-\]\+\\\.\(png\|svg\|webp\|jpg\)\$\/\.test\(u\.logo \|\| ""\)/, "檔名只收小寫英數與 -");
  assert.match(home, /if \(!ok\.length\) return;[\s\S]{0,1200}sec\.hidden = false;/, "有圖才拿掉 hidden");
  assert.match(home, /@media \(prefers-reduced-motion:reduce\)\{\.unis-win\{overflow-x:auto\}\.unis-row\{animation:none\}\}/);
  const list = JSON.parse(readFileSync("universities/list.json", "utf8"));
  assert.ok(Array.isArray(list));
  const per = {};
  for (const u of list) {
    assert.ok(u.name && u.country && /^[a-z0-9-]+\.(png|svg|webp|jpg)$/.test(u.logo), JSON.stringify(u));
    assert.ok(readFileSync("universities/logos/" + u.logo).length > 0, u.logo + " 在");
    per[u.country] = (per[u.country] || 0) + 1;
  }
  for (const [c, n] of Object.entries(per)) assert.ok(n <= (c === "United States" ? 55 : 10), c + " 超過上限：" + n);
});

// 2026-12-09：/partner/ 最上面的大合照換成一張「邀請函」卡片（Paul 選的，幹部說字壓在照片上不搭）。
// 同一天稍晚：卡片點得開（Paul：「點下去以後，它反過來，然後就拉到中間放大，然後上面我們的一句話」）。
test("★ /partner/ 最上面是邀請函卡片，中英各一張，沒有照片；點了翻面放大，背面是那兩段字；手機與減少動態效果的人看到平的", () => {
  const h = readFileSync("partner/index.html", "utf8");
  assert.equal((h.match(/<div class="p-slot"><div class="p-card">/g) || []).length, 2);
  assert.match(h, /<b><em>謹邀<\/em>下一位合作夥伴<\/b>/); assert.match(h, /<b><em>TO<\/em>Our next partner<\/b>/);
  assert.equal((h.match(/<span class="p-yr">Beyond Taiwan 2026-2027<i>(點一下打開|Tap to open)<\/i><\/span><\/button>/g) || []).length, 2, "卡片最下面是 Beyond Taiwan 與屆別，再一行小字說點得開");
  assert.doesNotMatch(h, /p-seal|p-logo|場地 · 講者 · 學校 · 贊助|Venue · Speaking/, "印章、Logo 與四種合作方式那一行 Paul 2026-12-09 都拿掉了");
  assert.doesNotMatch(h, /\.p-(card|front|back)::after\{[^}]*dashed/, "卡片中間那條虛線 Paul 2026-12-09 要拿掉");
  for (const m of h.matchAll(/<header class="p-hero">[\s\S]*?<\/header>/g)) assert.doesNotMatch(m[0], /<img|<picture/, "最上面不該再有照片");
  // 正面是一顆真的按鈕（鍵盤按得到），背面平常碰不到（inert），有一顆關上的叉。
  assert.equal((h.match(/<button type="button" class="p-face p-front" aria-expanded="false" aria-label="(打開邀請函|Open the invitation)">/g) || []).length, 2);
  assert.equal((h.match(/<div class="p-face p-back" inert><button type="button" class="p-x" aria-label="(關上|Close)">×<\/button>/g) || []).length, 2);
  assert.match(h, /\.p-card\.open\{transform:perspective\(1800px\) rotateX\(0deg\) rotateY\(180deg\)\}/, "打開就是翻到背面");
  // 背面跟正面是同一張卡（Paul：「卡片要一樣呀，就是那張邀請函的背面呀」）：深藍底、米白字、同一圈金色細框、同樣的 Invitation 小字與屆別。
  assert.match(h, /\.p-back\{transform:rotateY\(180deg\);background:var\(--bt-navy\);color:var\(--bt-cream\);/);
  assert.match(h, /\.p-front::after,\.p-back::after\{[^}]*border:1px solid rgba\(255,196,108,\.7\)/, "正反兩面同一圈金框");
  assert.equal((h.match(/<div class="p-back-t">\s*<small>Invitation<\/small>/g) || []).length, 2); assert.equal((h.match(/<span class="p-yr">Beyond Taiwan 2026-2027<\/span>\s*<\/div><\/div>/g) || []).length, 2);
  assert.match(h, /\.p-face\{[^}]*backface-visibility:hidden/); assert.match(h, /\.p-back\{transform:rotateY\(180deg\);/);
  assert.doesNotMatch(h, /\.p-hero\{[^}]*perspective:/, "遠近感不能寫在外層，不然固定在螢幕上的卡片飛不到螢幕中間");
  assert.match(h, /html\.p-open main\{z-index:60\}/, "打開的時候排到頂欄上面");
  // 關上的四條路：叉、外面暗的地方、Esc、頁面捲動。
  assert.match(h, /if \(e\.target\.closest\("\.p-x"\) \|\| e\.target === veil\) close\(\);/);
  assert.match(h, /if \(e\.key === "Escape"\) close\(\);/); assert.match(h, /addEventListener\("scroll", close, \{ passive: true \}\);/);
  assert.match(h, /var DUR = matchMedia\("\(prefers-reduced-motion:reduce\)"\)\.matches \? 0 : 750;/, "減少動態效果：沒有飛與翻的過程");
  assert.match(h, /@media \(prefers-reduced-motion:reduce\)\{\.p-card\{transform:perspective\(1400px\) rotateX\(0deg\) rotateY\(0deg\);transition:none\}\}/);
  assert.match(h, /@media \(max-width:820px\)\{[\s\S]*?\.p-card\{transform:perspective\(1400px\) rotateX\(0deg\) rotateY\(0deg\)\}/, "手機上卡片是平的");
  assert.match(h, /matchMedia\("\(hover:hover\) and \(min-width:821px\)"\)\.matches \|\| matchMedia\("\(prefers-reduced-motion:reduce\)"\)\.matches\) return;/, "沒有滑鼠或開了減少動態效果就不傾斜");
  assert.match(h, /querySelectorAll\("\.p-card:not\(\.fly\)"\)/, "打開著的那一張不跟著滑鼠動");
});
