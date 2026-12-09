// /team/ 最上面那一張目錄（2026-12-09 以前是一排大照片）。跑法：node --test test/team-reel.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { step, shotX } from "../team/src/reel.js";
import { splitGroups, crewHTML, groupsHTML, teamSlug, toPerson, isLeadership, leadRank, leadHeading, LEAD_KEY, TEAM_ORDER } from "../team/src/ui.js";

const page = readFileSync("team/index.html", "utf8");
const part = l => page.slice(page.indexOf(`<div class="${l}" lang=`), l === "zh" ? page.indexOf('<div class="en" lang=') : page.indexOf("</main>"));
const order = (h, re) => [...h.matchAll(re)].map(m => m[1]);

test("浮著的照片：在游標右邊，不蓋住左邊的名字，也不超出右邊界", () => {
  assert.equal(shotX(200, 1440, 374), Math.round(1440 * 0.76), "游標在左邊的名字上：照片待在右邊");
  assert.equal(shotX(1400, 1440, 374), 1440 - 187 - 12, "游標很靠右：照片貼著右邊界，不超出去");
  assert.ok(shotX(300, 800, 220) + 110 <= 800, "窄一點的螢幕也不超出去");
});
test("★ 照片從名字裡彈出來、移開被吸回去（Paul 2026-12-09）：平常縮在名字的中心，位置由 reel.js 寫進 --ox、--oy", () => {
  assert.match(page, /\.shot\{position:fixed;[^}]*opacity:0;translate:calc\(-50% \+ var\(--ox,0px\)\) calc\(-50% \+ var\(--oy,0px\)\);scale:\.04 \.02/);
  assert.match(page, /\.row a:hover~\.shot,\.row a:focus-visible~\.shot\{opacity:1;translate:-50% -50%;scale:1;rotate:-4deg/);
  const js = readFileSync("team/src/reel.js", "utf8");
  assert.match(js, /row\.style\.setProperty\("--ox"/); assert.match(js, /row\.style\.setProperty\("--oy"/);
  assert.match(page, /@media \(prefers-reduced-motion:reduce\)\{\.shot,\.row a\{transition:none\}\}/, "減少動態效果的人不看這段動畫");
});
test("上一個、下一個到頭就停，不繞回去", () => {
  assert.equal(step(0, -1, 6), 0); assert.equal(step(5, 1, 6), 5); assert.equal(step(2, 1, 6), 3);
});

// 2026-12-03：第七張 Leadership 拿掉了（Paul：「take out leadership」，那些人「Remove them from the page」）。
test("★ 中英兩版各六個名字（六個 team，沒有 Leadership）、六塊，順序一樣", () => {
  for (const l of ["zh", "en"]) {
    const h = part(l);
    const slides = order(h, /<li class="row" data-team="([a-z]+)">/g), panels = order(h, /<article class="tm" data-team="([a-z]+)">/g);
    assert.equal(slides.length, 6, l); assert.deepEqual(slides, panels, l + " 名字與介紹的順序要一樣，第幾個就是第幾塊");
    assert.deepEqual(order(h, /<a href="#([a-z]+)"><i aria-hidden="true">\d\d<\/i><h2>/g), slides, l + " 每個名字連到自己的代號");
    assert.equal((h.match(/<div class="tm-people" hidden><\/div>/g) || []).length, 6, l + " 人那一格預設不出現");
    // 只看上面那一排大照片。下面 Sponsorship 的合作單位 logo 旁邊就是那個單位的名字，alt 刻意留空（2026-12-09）。
    for (const m of h.slice(0, h.indexOf('<section class="tm-wrap">')).matchAll(/<img [^>]*>/g)) assert.match(m[0], /alt="[^"]+"/, "照片要有說明文字");
  }
  const keys = order(part("zh"), /<li class="row" data-team="([a-z]+)">/g);
  assert.deepEqual(keys.slice().sort(), TEAM_ORDER.map(teamSlug).sort(), "就是那六個 team，沒有第七張");
  for (const gone of ['class="reel"', 'class="rail"', 'class="arw', "<figcaption>", "scroll-snap"]) assert.ok(!page.includes(gone), "大照片那一排的東西不該留著：" + gone);
  assert.doesNotMatch(page, /data-team="leadership"|aria-label="Leadership"|\|leadership\)/, "Leadership 那一張、那一格、那一塊、網址的代號都不准回來");
});

test("★ 現在是哪一個 team 在 <head> 就定好，六個代號跟照片的一樣；沒有 JavaScript 六塊都在", () => {
  const head = page.slice(0, page.indexOf("</head>"));
  const m = head.match(/\/\^\(([a-z|]+)\)\$\/\.test\(h\)/);
  assert.ok(m, "找不到 <head> 裡認代號的那一行");
  assert.deepEqual(m[1].split("|"), order(part("zh"), /<li class="row" data-team="([a-z]+)">/g));
  for (const k of m[1].split("|")) assert.ok(page.includes(`html[data-tm="${k}"] .tm[data-team="${k}"]`), k + " 那一塊沒有對應的顯示規則，選到它下面會是空的");
  assert.match(page, /html\[data-tm\] \.row a\{opacity:\.3\}/, "名字變淡要掛在 data-tm 上：沒有 JavaScript 的時候六個名字都是深藍");
  assert.match(page, /html\[data-tm\] \.row p\{display:none\}/, "沒有 JavaScript 的時候六句介紹都在");
  for (const k of m[1].split("|")) assert.ok(page.includes(`html[data-tm="${k}"] .row[data-team="${k}"] a`) && page.includes(`html[data-tm="${k}"] .row[data-team="${k}"] p`), k + " 選到的時候名字要亮、那一句要出現");
});

test("★ Paul 2026-11-24 拿掉的三樣不要回來：三十個人的大標、BT 島那一塊、怎麼運作", () => {
  for (const s of ["三十個人，全部是學生", "Thirty people. All students.", "isle-block", "走進 BT 島", "Step onto BT Island", "<h2>怎麼運作</h2>", "<h2>How it works</h2>"])
    assert.ok(!page.includes(s), "又出現了：" + s);
  // 2026-12-08 起「校友去了哪」那一段也不在這一頁了（Paul：「這個先拿掉」，整塊深藍連同三張卡）。校友航線圖從頁尾連過去。
  assert.doesNotMatch(part("zh"), /<h2>校友去了哪<\/h2>/); assert.doesNotMatch(part("en"), /<h2>Where they went<\/h2>/);
  // 2026-12-09：頁尾也不連校友航線圖了（Paul：五頁「全站的連結都拿掉」）。那一頁還在，只是站上沒有入口。
  assert.doesNotMatch(page, /href="\.\.\/alumni\//, "這一頁不該再連到校友航線圖");
});

test("★ 人分兩個地方：六個 team 的進那個 team，Co-President 與沒填 team 的進 Leadership 那一張", () => {
  const row = (name_en, team, title_en) => toPerson({ name_en, team, title_en, term: "2026-27" });
  const { teams, rest } = splitGroups([row("A", "Curriculum Team", "Director, Curriculum Team"), row("B", "Community Relations Team", "Associate, CR"),
    row("C", "Sponsorship Team", "Co-President"), row("D", "", "Associate"), row("E", "Design", "Associate, Design")]);
  assert.deepEqual(teams.map(g => teamSlug(g.key)), ["curriculum", "cr"]);
  assert.deepEqual(rest.map(g => g.key), [LEAD_KEY, "Design", ""]);
  assert.equal(crewHTML([]), ""); assert.match(crewHTML(teams[0].people), /^<ul class="crew"><li>/);
  assert.doesNotMatch(groupsHTML(rest, "en", true), /Leadership/, "下面那一段的 h2 已經寫了，不再印一次");
  assert.match(groupsHTML(rest, "en"), /<h3>Leadership<\/h3>/);
});

test("★ Paul 2026-12-03：President 與 Senior Adviser 不在每個 team 底下，這一頁也沒有 Leadership 那一張", () => {
  for (const x of ["sec-people", "faces-zh", "faces-en"]) assert.ok(!page.includes(x), "每個 team 底下那一排又回來了：" + x);
  const main = readFileSync("team/src/main.js", "utf8");
  assert.doesNotMatch(main, /fill\("leadership"|public_founders"\)|withFounders\(|groupsHTML\(/, "不屬於六個 team 的人這一頁不畫，創辦人那一支也不問");
  assert.match(main, /const \{ teams \} = splitGroups\(people\);/, "只拿六個 team 的那幾組");
  // 一位 President 另外有一筆 team 裡的職位：那一筆照常在那個 team 底下，President 那一筆不在任何一個 team。
  const both = [toPerson({ name_en: "Paul", team: "Sponsorship", title_en: "Co-President", term: "2026-27" }), toPerson({ name_en: "Paul", team: "Sponsorship", title_en: "Associate, Sponsorship Team", term: "2026-27" })];
  const sg = splitGroups(both);
  assert.deepEqual(sg.teams.map(g => [g.key, g.people.map(p => p.title)]), [["Sponsorship", ["Associate, Sponsorship Team · 2026-27"]]]);
  assert.deepEqual(sg.rest.map(g => g.key), [LEAD_KEY]);
  // 誰算 Leadership、誰排前面、標題只寫真的有的職位（前幾屆的名單 past.js 與設定頁還在用這個分法）
  assert.equal(isLeadership("Co-President"), true); assert.equal(isLeadership("Founder"), true); assert.equal(isLeadership("Adviser, Curriculum Team"), false);
  assert.ok(leadRank("Founder") < leadRank("Co-President · 2026-27") && leadRank("Co-President") < leadRank("Senior Adviser"));
  const P = title => ({ title });
  assert.equal(leadHeading([P("Co-President · 2026-27"), P("Senior Adviser · 2026-27")], "en"), "President and Senior Advisers");
  // 同一屆兩位以上才是 Co-President（Paul 2026-11-28）。
  assert.equal(leadHeading([{ id: "a", title: "Co-President · 2026-27" }, { id: "b", title: "President · 2026-27" }, P("Senior Adviser · 2026-27")], "en"), "Co-Presidents and Senior Advisers");
  assert.equal(leadHeading([P("Founder"), P("Co-President"), P("Senior Adviser")], "en"), "Founders, President and Senior Advisers");
  assert.equal(leadHeading([P("Co-President"), P("Senior Adviser")], "zh"), "President 與 Senior Adviser");
  assert.equal(leadHeading([], "en"), "");
});

test("★ /team/ 的檔案都帶版本號，新的 HTML 不會配到舊的程式（Paul 2026-11-24 看到每個 team 的人疊在一起）", () => {
  for (const m of page.matchAll(/<script[^>]* src="(\.[^"]+)"/g)) assert.match(m[1], /\.js\?v=[\w-]+$/, m[1] + " 沒帶版本號");
  assert.match(page, /<link rel="stylesheet" href="\.\.\/shared\/brand\.css\?v=[\w-]+">/);
  const map = page.match(/<script type="importmap">(.*?)<\/script>/s);
  assert.ok(map, "沒有 importmap"); const imports = JSON.parse(map[1]).imports;
  assert.ok(page.indexOf('<script type="importmap">') < page.indexOf('<script type="module"'), "importmap 要在第一支模組之前");
  // team/src 裡每一支 import 到的檔，importmap 都要有：少一支，那一支就會是快取裡的舊版
  for (const f of ["main.js", "programmes.js", "extras.js", "reel.js", "ui.js"]) {
    assert.ok(imports["/team/src/" + f], f);
    for (const m of readFileSync("team/src/" + f, "utf8").matchAll(/^import [^"]*"([^"]+)"/gm)) {
      const abs = new URL(m[1], "https://x/team/src/" + f).pathname;
      assert.ok(imports[abs], f + " import 的 " + abs + " 不在 importmap 裡（加進 scripts/bump-version.sh 的 extra）");
    }
  }
  assert.match(readFileSync("scripts/bump-version.sh", "utf8"), /FOLDERS="[^"]* team"/);
  const hook = readFileSync("scripts/pre-commit-bump.sh", "utf8");
  assert.match(hook, /team\/index\.html/); assert.match(hook, /WATCH='[^']*\|team\)/);
});
