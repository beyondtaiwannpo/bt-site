// 隱私權保護政策那一頁的外殼（2026-12-11）：整欄在畫面中間、有跟其他對外頁同一條頂欄。跑法：node --test test/privacy-page.test.mjs
// 頂欄的連結跟首頁一不一樣由 check.sh 比對，這裡只管這一頁自己的事。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const h = readFileSync(new URL("../privacy/index.html", import.meta.url), "utf8");

test("★ 條文那一欄放在畫面中間（以前 margin:0，寬螢幕上擠在左邊）", () => {
  assert.match(h, /\.wrap\{[^}]*max-width:38em;margin:0 auto;/);
});

test("★ 有頂欄：logo 回首頁、選單、語言、登入；只有一個 logo", () => {
  assert.match(h, /<nav class="topbar"[^>]*>\s*<a class="home" href="\.\.\/"/);
  for (const id of ["navlinks", "lang", "burger"]) assert.ok(h.includes(`id="${id}"`), id);
  assert.match(h, /<a class="login" href="\.\.\/app\/">/);
  assert.equal((h.match(/<img /g) || []).length, 1);
});

test("★ 中英兩版條文都留在頁面上，不會因為頂欄切語言而藏起來", () => {
  assert.match(h, /<section id="zh" lang="zh-Hant">/);
  assert.match(h, /<section id="en" lang="en">/);
  assert.match(h, /<nav class="jump"[^>]*>\s*<a href="#zh">中文<\/a>\s*<a href="#en">English<\/a>/);
});

test("★ 跳到某一條時讓出頂欄的高度；沒有載 supabase", () => {
  assert.match(h, /section\[id\],h2\[id\],h3\[id\],h4\[id\]\{scroll-margin-top:84px\}/);
  assert.doesNotMatch(h, /<script[^>]*src=[^>]*supabase|import .*supabase/);
});
