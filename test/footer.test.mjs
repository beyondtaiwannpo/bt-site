// 對外頁的頁尾（2026-12-09 重新設計）。跑法：node --test test/footer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGES = ["index.html", "apply/index.html", "team/index.html", "resources/index.html", "about/index.html", "partner/index.html", "events/index.html"];
const read = f => readFileSync(f, "utf8");
const footer = h => h.slice(h.indexOf("<footer"), h.indexOf("</footer>") + 9);
// 首頁的連結是 ./ 開頭，其他頁是 ../ 開頭；換成同一個記號之後八頁應該一字不差。
const norm = (f, h) => footer(h).replaceAll(f === "index.html" ? '="./' : '="../', '="@/');

test("★ 七個對外頁的頁尾一模一樣（只有連結前面的 ./ 或 ../ 不同）", () => {
  const first = norm(PAGES[0], read(PAGES[0]));
  assert.match(first, /^<footer class="ft">/);
  for (const f of PAGES) assert.equal(norm(f, read(f)), first, f + " 的頁尾跟首頁不一樣：改頁尾要七頁一起改");
});

test("★ 頁尾只有這五條站內連結，加 Instagram、信箱、隱私政策、使用者規範（2026-12-11）與回首頁的 logo（Paul 2026-12-09：五頁「都從 footer 拿掉」）", () => {
  const f = norm("index.html", read("index.html"));
  const hrefs = [...f.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(hrefs, ["@/", "@/apply/", "@/team/", "@/resources/", "@/about/", "@/partner/", "@/island/",
    "https://www.instagram.com/beyondtaiwan/", "mailto:main@beyondtaiwannpo.com", "@/privacy/", "@/terms/"]);
  for (const gone of ["year/", "alumni/", "history/", "impact/"]) assert.ok(!f.includes(gone), "頁尾不該有 " + gone);
  assert.doesNotMatch(f, /不使用任何追蹤|no tracking/, "那一句 2026-12-09 拿掉了");
  assert.match(f, /<a href="https:\/\/www\.instagram\.com\/beyondtaiwan\/" target="_blank" rel="noopener">Instagram<\/a>/);
});

test("★ 頁尾中英兩版的字都在；只有兩行，沒有信念那一句與小標（同一天 Paul：「還是太高了 弄矮很多」）", () => {
  const f = footer(read("index.html"));
  for (const [zh, en] of [["現正開放", "Open now"], ["免費資源", "Resources"], ["關於我們", "About"], ["團隊", "Teams"], ["合作", "Partner"]])
    assert.ok(f.includes(`<span class="zh">${zh}</span><span class="en">${en}</span>`), zh);
  assert.ok(f.includes("隱私政策 / Privacy Policy")); assert.ok(f.includes("© Beyond Taiwan"));
  assert.ok(f.includes('alt="Beyond Taiwan"'), "logo 要有說明文字，它是回首頁的連結");
  assert.doesNotMatch(f, /©\s*20\d\d/, "不寫年份：寫了每年要七頁各改一次");
  for (const gone of ["我們相信", "We believe", "給學生", "認識我們", "<h2", "<svg"]) assert.ok(!f.includes(gone), "為了矮拿掉的東西又回來了：" + gone);
  assert.ok(f.split("\n").length <= 20, "頁尾變長了：它是刻意壓矮的，加東西之前先想清楚");
});

test("★ 每一頁都有新頁尾的樣式：底色是頁面的米白色，不是另一塊顏色（Paul：「Footer 用正常的米白色呀」）", () => {
  for (const p of PAGES) {
    const h = read(p);
    assert.match(h, /^footer\.ft\{[^}]*background:var\(--paper\);border-top:1px solid/m, p);
    assert.doesNotMatch(h, /foot-links|ft-cols|ft-brand|ft-reach/, p + " 還有舊頁尾的東西");
    assert.equal((h.match(/<footer/g) || []).length, 1, p);
  }
});
