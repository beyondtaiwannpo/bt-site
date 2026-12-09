// 對外頁的頁尾（2026-12-09 重新設計）。跑法：node --test test/footer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGES = ["index.html", "apply/index.html", "year/index.html", "team/index.html", "resources/index.html", "about/index.html", "partner/index.html", "events/index.html"];
const read = f => readFileSync(f, "utf8");
const footer = h => h.slice(h.indexOf("<footer"), h.indexOf("</footer>") + 9);
// 首頁的連結是 ./ 開頭，其他頁是 ../ 開頭；換成同一個記號之後八頁應該一字不差。
const norm = (f, h) => footer(h).replaceAll(f === "index.html" ? '="./' : '="../', '="@/');

test("★ 八個對外頁的頁尾一模一樣（只有連結前面的 ./ 或 ../ 不同）", () => {
  const first = norm(PAGES[0], read(PAGES[0]));
  assert.match(first, /^<footer class="ft">/);
  for (const f of PAGES) assert.equal(norm(f, read(f)), first, f + " 的頁尾跟首頁不一樣：改頁尾要八頁一起改");
});

test("★ 頁尾只有這五條站內連結，加隱私政策與回首頁的 logo（Paul 2026-12-09：五頁「都從 footer 拿掉」）", () => {
  const f = norm("index.html", read("index.html"));
  const hrefs = [...f.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(hrefs, ["@/", "https://www.instagram.com/beyondtaiwan/", "mailto:main@beyondtaiwannpo.com",
    "@/apply/", "@/resources/", "@/about/", "@/team/", "@/partner/", "@/privacy/"]);
  for (const gone of ["year/", "alumni/", "island/", "history/", "impact/"]) assert.ok(!f.includes(gone), "頁尾不該有 " + gone);
  assert.doesNotMatch(f, /不使用任何追蹤|no tracking/, "那一句 2026-12-09 拿掉了");
  assert.match(f, /<a href="https:\/\/www\.instagram\.com\/beyondtaiwan\/" target="_blank" rel="noopener">/);
});

test("★ 頁尾中英兩版的字都在，信念那一句跟首頁大標題同一句", () => {
  const f = footer(read("index.html"));
  for (const [zh, en] of [["給學生", "For students"], ["認識我們", "About us"], ["現正開放", "Open now"], ["免費資源", "Resources"], ["關於我們", "About"], ["團隊", "Teams"], ["合作", "Partner"]])
    assert.ok(f.includes(`<span class="zh">${zh}</span><span class="en">${en}</span>`), zh);
  assert.ok(f.includes("<span>我們相信，</span><span>人人都有選擇自己教育的權利。</span>"));
  assert.ok(f.includes("We believe that everyone has the right to choose their own education."));
  assert.ok(f.includes("隱私政策 / Privacy Policy")); assert.ok(f.includes("© Beyond Taiwan"));
  assert.doesNotMatch(f, /©\s*20\d\d/, "不寫年份：寫了每年要八頁各改一次");
});

test("★ 每一頁都有新頁尾的樣式，舊的 .foot-links 那一套不在了", () => {
  for (const p of PAGES) {
    const h = read(p);
    assert.match(h, /^footer\.ft\{[^}]*background:var\(--bt-sand\)/m, p);
    assert.doesNotMatch(h, /foot-links/, p + " 還有舊頁尾的東西");
    assert.equal((h.match(/<footer/g) || []).length, 1, p);
  }
});
