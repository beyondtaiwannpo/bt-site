// 下拉選單的「其他」可以自己寫（2026-12-11 稍晚）。
// Paul：「for choices, for others, can there be a like actual others where people can fill out their own,
//        like if they choose others, it's like blank, they can fill out whatever they want option, added to all my form editor」
import { test } from "node:test";
import assert from "node:assert/strict";
import * as F from "../shared/forms.js";

const DROP = { id: "d1", type: "dropdown", label: "你從哪裡知道 BT？", options: ["IG", "朋友"], config: { other: true } };

test("★ 一般下拉：打開「其他」，選單最後多一個「其他」，緊接著一格自己寫（沒選的時候收著）", () => {
  const h = F.questionHTML(DROP, "", {});
  assert.match(h, new RegExp(`<option value="${F.OTHER}">其他</option></select><input type="text" class="fx-selo"`));
  assert.match(h, /class="fx-selo"[^>]* hidden>/, "還沒選其他：那一格收著");
  assert.match(h, new RegExp(`data-fxsother="${F.OTHER}"`));
  // 自己寫過的字：選單停在其他，字放回那一格
  const w = F.questionHTML(DROP, "學校老師", {});
  assert.match(w, new RegExp(`<option value="${F.OTHER}" selected>`));
  assert.match(w, /class="fx-selo"[^>]*value="學校老師"/); assert.doesNotMatch(w, /class="fx-selo"[^>]* hidden>/);
  // 沒打開「其他」：跟以前一樣
  const plain = F.questionHTML(Object.assign({}, DROP, { config: {} }), "", {});
  assert.doesNotMatch(plain, /fx-selo|data-fxsother/);
});

test("★ 一般下拉的驗證：選了其他沒寫字要寫，寫了什麼都收；沒打開其他就只收選項", () => {
  assert.equal(F.validate(DROP, F.OTHER, false, false), "選了「其他」就寫一下是什麼。");
  assert.equal(F.validate(DROP, "學校老師", false, true), "");
  assert.equal(F.validate(DROP, "IG", false, true), "");
  assert.notEqual(F.validate(Object.assign({}, DROP, { config: {} }), "學校老師", false, true), "");
});

test("★ 好幾格的題裡的下拉，與「學校：哪一種」：選其他多一格自己寫，寫的字照收", () => {
  const q = { id: "g1", type: "short", label: "學校", config: { repeat: true, box: { to: "school.name" },
    extra: [{ to: "school.level", placeholder: "哪一種學校" }, { kind: "dropdown", options: ["公立", "私立"], other: true, placeholder: "公私立" }] } };
  const n = F.normalize(q);
  assert.equal(F.boxesOf(n)[2].other, true, "下拉那一格的「其他」存得住");
  const h = F.questionHTML(n, [["建中", "研究所", "實驗學校"]], {});
  assert.match(h, /<option value="other" selected>/, "學校種類寫了自己的字：選單停在其他");
  assert.match(h, /data-fxbother="1"[^>]*value="研究所"/);
  assert.match(h, /data-fxbother="2"[^>]*value="實驗學校"/);
  assert.equal(F.validate(n, [["建中", "研究所", "實驗學校"]], false, false), "", "自己寫的字不算錯");
  assert.equal(F.lvCode("研究所"), "other", "寫回名單記成其他");
  // 「其他」那一種關掉了：沒有自己寫的格子
  const off = F.normalize(JSON.parse(JSON.stringify(q))); off.config.extra[0].lvoff = ["other"];
  assert.doesNotMatch(F.questionHTML(F.normalize(off), [["", "", ""]], {}), /data-fxbother="1"/);
});

test("★ 編輯器：下拉也有「多一個『其他』可以自己寫」的開關，選項清單最後印一個「其他」", () => {
  const ed = F.blockHTML(DROP, [DROP], { canEdit: true, en: false });
  assert.match(ed, /name="other" checked/);
  assert.match(ed, /fx-oother/);
});

test("★ 太長的提示字會滑：樣式在，原生的提示字變透明那一條也在", () => {
  assert.match(F.CSS, /@keyframes fx-phslide/);
  assert.match(F.CSS, /input\.fx-phon::placeholder\{color:transparent\}/);
});
