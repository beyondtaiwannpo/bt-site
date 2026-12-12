// 表單編輯器一題一個框（2026-12-12）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { EDITOR_CSS, canvasHTML } from "../shared/forms.js";

test("每一題有一圈淡淡的框，換頁沒有", () => {
  assert.match(EDITOR_CSS, /\.fx-blk\{[^}]*border:1px solid rgba\(16,42,134,\.13\)/);
  assert.match(EDITOR_CSS, /\.fx-blk:has\(\.fx-pgline\)\{border-color:transparent/);
  assert.match(canvasHTML([{ id: "p", type: "page", label: "二" }], { canEdit: true }), /fx-pgline/);
});
test("只能看的畫布，框跟框之間也有空隙", () => {
  assert.match(EDITOR_CSS, /\.fx-cro \.fx-blk\+\.fx-blk\{margin-top:12px\}/);
  assert.match(canvasHTML([{ id: "a", type: "short", label: "一" }], {}), /fx-cro/);
});
test("手機上選項很長也不會把卡撐出框", () => {
  assert.match(EDITOR_CSS, /\.fx-boxes\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
});
