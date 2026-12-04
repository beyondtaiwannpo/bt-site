// 中文大標題照意思斷行，與右上角那道暖光跟著頁面捲走（2026-12-04，Marketing 的回饋）。
// 跑法：node --test test/headline-breaks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const read = f => readFileSync(f, "utf8");
const groups = h => (h.match(/<span class="nb">[^<]*<\/span>/g) || []).map(s => s.replace(/<[^>]+>/g, ""));
const zhH1 = (html, first) => { const m = html.match(new RegExp("<h1>(<span class=\"nb\">" + first + "[\\s\\S]*?)</h1>")); return m ? m[1] : ""; };

test("★ 三個中文大標題分好組：只會斷在兩組中間，字一個都沒少", () => {
  const partner = read("partner/index.html"), about = read("about/index.html"), home = read("index.html");
  assert.deepEqual(groups(zhH1(partner, "一起做")), ["一起做", "這件事。"], "/partner/：放得下就一行，放不下是「一起做 / 這件事。」");
  for (const [name, html] of [["首頁", home], ["/about/", about]]) {
    const g = groups(zhH1(html, "我們相信，"));
    assert.deepEqual(g, ["我們相信，", "人人都有選擇", "自己教育的權利。"], name + " 的三組");
    assert.equal(g.join(""), "我們相信，人人都有選擇自己教育的權利。", name + " 接起來還是定稿那一句");
  }
  for (const [name, html] of [["首頁", home], ["/about/", about], ["/partner/", partner]]) {
    assert.match(html, /\n\.nb\{display:inline-block\}/, name + " 有 .nb 的樣式");
    assert.equal((html.match(/class="nb"/g) || []).length, name === "/partner/" ? 2 : 3, name + " 只有中文大標題用 .nb");
  }
  // 英文標題沒有動
  for (const html of [home, about]) assert.ok(html.includes("<h1>We believe that everyone has the right to choose their own education.</h1>"));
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

test("★ 右上角那道暖光只在最上面那一屏，會跟著頁面捲走（不是 position:fixed）", () => {
  const files = ["index.html", "admin/admin.css"].concat(
    readdirSync(".", { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(d.name + "/index.html")).map(d => d.name + "/index.html"));
  const withGlow = files.filter(f => read(f).includes("radial-gradient(118% 88% at 80% 4%"));
  assert.equal(withGlow.length, 20, "有這道光的檔案是二十個；多了或少了要回來看這一條");
  for (const f of withGlow) {
    const css = read(f), i = css.indexOf("body::before{"), rule = css.slice(i, css.indexOf("}", i)).replace(/\s+/g, "");
    assert.ok(rule.startsWith('body::before{content:"";position:absolute;top:0;left:0;right:0;height:100vh;pointer-events:none;z-index:0;'), f + "：" + rule.slice(0, 90));
    assert.ok(!rule.includes("position:fixed"), f + " 的光還釘在螢幕上");
  }
});
