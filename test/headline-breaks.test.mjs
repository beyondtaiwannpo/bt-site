// 中文大標題照意思斷行；右上角那道暖光拿掉；點綴色換成色票選項 3 的霧藍（2026-12-04，Marketing 的回饋）。
// 跑法：node --test test/headline-breaks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const read = f => readFileSync(f, "utf8");
const groups = h => (h.match(/<span class="nb">[^<]*<\/span>/g) || []).map(s => s.replace(/<[^>]+>/g, ""));
const zhH1 = (html, first) => { const m = html.match(new RegExp("<h1>(<span class=\"nb\">" + first + "[\\s\\S]*?)</h1>")); return m ? m[1] : ""; };

test("★ 首頁與 /about/ 的中文大標題分好組：只會斷在兩組中間，字一個都沒少", () => {
  const partner = read("partner/index.html"), about = read("about/index.html"), home = read("index.html");
  // /partner/ 的標題 2026-12-04 Paul 改成「加入我們。」，不用分組；2026-12-09 他把句號拿掉。
  assert.ok(partner.includes("<h1>加入我們</h1>"), "/partner/ 的中文大標題");
  assert.ok(!partner.includes("一起做這件事。") && !partner.includes('class="nb"') && !partner.includes(".nb{"), "/partner/ 沒有舊標題與用不到的 .nb");
  assert.ok(partner.includes("<h1>Build this with us.</h1>"), "/partner/ 的英文標題沒有動");
  for (const [name, html] of [["首頁", home], ["/about/", about]]) {
    const g = groups(zhH1(html, "我們相信，"));
    assert.deepEqual(g, ["我們相信，", "人人都有選擇", "自己教育的權利。"], name + " 的三組");
    assert.equal(g.join(""), "我們相信，人人都有選擇自己教育的權利。", name + " 接起來還是定稿那一句");
  }
  for (const [name, html] of [["首頁", home], ["/about/", about]]) {
    assert.match(html, /\n\.nb\{display:inline-block\}/, name + " 有 .nb 的樣式");
    // 2026-12-08（Paul：「先改英文版標題」）：首頁的英文大標題也分成三組，所以首頁是六個，/about/ 還是三個。
    assert.equal((html.match(/class="nb"/g) || []).length, name === "首頁" ? 6 : 3, name + " 只有大標題用 .nb");
  }
  // /about/ 的英文標題沒有動；首頁的分成三組，組與組中間是空白，接起來還是定稿那一句
  assert.ok(about.includes("<h1>We believe that everyone has the right to choose their own education.</h1>"));
  const enH1 = (home.match(/<h1>(<span class="nb">We believe that[\s\S]*?)<\/h1>/) || [])[1] || "";
  assert.deepEqual(groups(enH1), ["We believe that", "everyone has the right to choose", "their own education."], "首頁英文的三組");
  assert.equal(enH1.replace(/<[^>]+>/g, ""), "We believe that everyone has the right to choose their own education.", "首頁英文接起來一字沒改");
  // 「我們相信，」與 We believe that 小一號自己一行；最後一組墊一條斜的橘色（中文只墊前四個字，英文墊到句點前面）
  assert.match(home, /\.zh h1 \.nb:first-child,\.en h1 \.nb:first-child\{display:block;font-size:\.56em/);
  assert.match(home, /\.zh h1 \.nb:last-child::before,\.en h1 \.nb:last-child::before\{\s*content:"";position:absolute;z-index:-1;[^}]*background:var\(--bt-orange\);transform:rotate\(-3deg\)/);
  assert.match(home, /\.en h1 \.nb:last-child\{white-space:nowrap\}/, "最後一組不拆成兩行，色塊才不會蓋到兩行");
});

test("最長那一組（八個字）在每一種寬度都放得下", () => {
  const home = read("index.html"), about = read("about/index.html");
  // 首頁：左邊那一欄大約是螢幕的 47%，八個字要在 5.8vw 以下才放得下；行寬放到 8.2em。
  assert.match(home, /\.zh h1\{max-width:8\.2em;font-size:clamp\(36px,5\.8vw,100px\)\}/);
  assert.match(home, /@media \(max-width:400px\)\{\.zh h1\{font-size:min\(36px,calc\(\(100vw - 44px\) \/ 8\)\)\}\}/);
  assert.match(about, /@media \(max-width:400px\)\{\.zh h1\{font-size:min\(40px,calc\(\(100vw - 80px\) \/ 8\)\)\}\}/);
});

test("兩頁的開場動畫認得 .nb：/about/ 在每一組裡面拆詞，首頁一組當一行", () => {
  const about = read("about/index.html"), home = read("index.html");
  assert.match(about, /var groups = h\.querySelectorAll\("\.nb"\), n = 0;/);
  assert.match(about, /groups\.length \? groups : \[h\]/);
  assert.match(home, /var nb = el\.querySelectorAll\("\.nb"\);\s*if \(nb\.length > 1\) return Array\.prototype\.slice\.call\(nb\);/);
});

const pages = () => ["index.html", "admin/admin.css", "shared/brand.css", "shared/forms.js"].concat(
  readdirSync(".", { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(d.name + "/index.html")).map(d => d.name + "/index.html"));

test("★ 右上角那道暖光整個拿掉了：沒有一頁還有那個 body::before 的漸層", () => {
  for (const f of pages()) {
    const css = read(f);
    assert.ok(!css.includes("radial-gradient(118% 88% at 80% 4%"), f + " 還有那道光");
    assert.ok(!/body::before\{\s*content:"";position:(fixed|absolute)/.test(css), f + " 還有那條 body::before");
  }
});

test("★ 點綴色是色票選項 3 的霧藍 #97B7C9：蒂芬妮綠的色碼與 rgb 三個數字都不在了", () => {
  assert.match(read("shared/brand.css"), /--bt-teal:#97B7C9;/);
  for (const f of pages()) {
    const css = read(f);
    assert.ok(!/#6bc6bb/i.test(css), f + " 還有 #6BC6BB");
    assert.ok(!/107, *198, *187/.test(css), f + " 還有 rgba(107,198,187");
  }
  const sh = read("check.sh");
  assert.ok(sh.includes('BRAND_HEX="#EDE5D8 #FFE8C5 #FFC46C #C6C6C6 #102A86 #97B7C9 #FFF789"'), "check.sh 的品牌色清單跟著換");
  assert.ok(sh.includes("rgba(151,183,201,"), "check.sh 的 rgba 白名單跟著換");
});
