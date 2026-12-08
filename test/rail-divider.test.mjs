// 側欄跟內容中間那一條直線（2026-12-07）。樣式在 shared/rail.css 的 .shell。
// 守兩件事：線的位置跟側欄寬度、間距對得上；手機、沒有側欄的頁面、列印沒有這條線。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../shared/rail.css", import.meta.url), "utf8");
const shell = css.match(/\n\.shell\{[^}]*\}/)[0];

test("線畫在側欄跟內容中間那一段間距的正中間", () => {
  const rail = Number(shell.match(/grid-template-columns:(\d+)px/)[1]);
  const gap = Number(shell.match(/gap:(\d+)px/)[1]);
  const x = Number(shell.match(/background:linear-gradient\([^;]*?\)\s*(\d+)px 0\/1px 100% no-repeat/)[1]);
  assert.equal(x, rail + gap / 2);
});

test("內容很短的頁面，線也畫到螢幕底", () => {
  assert.match(shell, /min-height:calc\(100vh - \d+px\)/);
});

test("手機、沒有側欄的頁面、列印沒有這條線", () => {
  assert.match(css, /\.shell\.solo\{[^}]*background:none/);
  const phone = css.slice(css.indexOf("@media (max-width:720px){\n  .shell{"));
  assert.match(phone.slice(0, 120), /\.shell\{display:block;min-height:0;background:none\}/);
  const print = css.slice(css.indexOf("@media print{"));
  assert.match(print.slice(0, 200), /\.shell\{display:block;min-height:0;background:none\}/);
});
