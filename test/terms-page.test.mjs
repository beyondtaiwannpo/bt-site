// 使用者規範那一頁（2026-12-11）。跑法：node --test test/terms-page.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const h = read("terms/index.html");
const sec = l => h.slice(h.indexOf(`<section id="${l}"`), h.indexOf("</section>", h.indexOf(`<section id="${l}"`)));

test("★ 中英兩版的條數、每一條的編號與清單長度都一樣（改一邊忘了另一邊會紅）", () => {
  const shape = s => ({
    h2: [...s.matchAll(/<h2 id="\w+-(\w+)">(\d+)\./g)].map(m => m[1] + m[2]),
    p: [...s.matchAll(/<p>(\d+\.\d+) /g)].map(m => m[1]),
    li: [...s.matchAll(/<ol>([\s\S]*?)<\/ol>/g)].map(m => m[1].split("<li>").length - 1),
  });
  assert.equal(shape(sec("zh")).h2.length, 12);
  assert.deepEqual(shape(sec("zh")), shape(sec("en")));
});

test("★ 回報由 Co-President 處理，牽涉到自己的那一位不參與；緊急電話在", () => {
  assert.match(sec("zh"), /回報由 BT 的 Co-President 負責處理/); assert.match(sec("zh"), /當事人不得參與處理/);
  assert.match(sec("zh"), /110/); assert.match(sec("zh"), /113 保護專線/);
});

test("★ 標題底下要嘛是草稿那一行、要嘛是生效日期，不會兩個都沒有或都有", () => {
  assert.notEqual(h.includes('class="draft">'), /<p class="meta">生效日期 \/ Effective date: \d{4}-\d\d-\d\d<\/p>/.test(h));
});

test("★ 登入與註冊那張卡片、隱私頁、回饋表、個人連結、校友頁都連得到", () => {
  assert.match(read("app/src/strings.js"), /"auth\.terms":.*\.\.\/terms\//);
  assert.match(read("app/src/ui.js"), /T\("auth\.terms"\)/);
  for (const f of ["privacy", "feedback", "profile", "alumni"]) assert.ok(read(f + "/index.html").includes('href="../terms/"'), f);
});
