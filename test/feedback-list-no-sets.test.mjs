// 回饋表那一頁不再列個人連結的題目（2026-12-06 Paul 看著那一頁：「Why are these personal link questions feedback forms?」→「Yes, hide them」）。
// 它們在資料庫裡跟回饋表同一張表（rc_forms.kind = 'profile'），所以以前那一頁把整張表都列出來。
// 現在個人連結在側欄有自己的一行（表單 → 個人連結，/admin/team-forms/#all/personal），這一頁只列回饋表，多一行說它們在哪。
// 資料庫與編輯頁都沒有動：同一份題目照舊在 #forms/<id> 改，只是不從這一張清單進去。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../admin/records/src/ui.js";
import { STRINGS } from "../admin/records/src/strings.js";
import * as RAIL from "../shared/rail.js";

R.setLang("zh");
const MAIN = readFileSync(new URL("../admin/records/src/main.js", import.meta.url), "utf8");
const FB = { id: "f1", kind: "post-event", title: "冬令營回饋", status: "open", responses: 7, event_title: "冬令營" };
const SET = { id: "p1", kind: "profile", title: "講者的故事題", status: "open", responses: 0 };
const list = html => (html.match(/<ul class="flist">[\s\S]*?<\/ul>/) || [""])[0];

test("★ 回饋表清單不列個人連結的題目，多一行說它們在「表單 → 個人連結」", () => {
  const h = R.formsListHTML({ can_manage: true, forms: [SET, FB], events: [] }, "", false, null);
  assert.match(list(h), /冬令營回饋/);
  assert.doesNotMatch(h, /講者的故事題/, "那一套題目不在這一頁");
  assert.doesNotMatch(list(h), /個人連結的故事題/, "清單裡沒有那一種的標籤");
  assert.match(h, /<p class="note rc-sets-at">個人連結的題目不列在這裡，在<a href="\/admin\/team-forms\/[^"#]*#all\/personal">表單 → 個人連結<\/a>。<\/p>/);
  // 那一行排在清單後面
  assert.ok(h.indexOf('class="flist"') < h.indexOf("rc-sets-at"));
});

test("只有個人連結的題目、沒有回饋表：畫「還沒有回饋表」，那一行照樣在", () => {
  const h = R.formsListHTML({ can_manage: true, forms: [SET], events: [] }, "", false, null);
  assert.equal(list(h), "");
  assert.match(h, /還沒有回饋表/);
  assert.match(h, /rc-sets-at/);
});

test("讀不到任何一套題目的人看不到那一行（他也沒有側欄那一行）", () => {
  const h = R.formsListHTML({ can_manage: false, forms: [FB], events: [] }, "", false, null);
  assert.doesNotMatch(h, /rc-sets-at/);
  assert.match(list(h), /冬令營回饋/);
});

test("★ 打開一套題目：上面那顆「回去」到個人連結的清單，不是回饋表清單；回饋表照舊", () => {
  const set = R.formHeadHTML({ form: SET, can_edit: true }, "questions");
  assert.match(set, /<button class="back" data-act="back-sets">← 回個人連結的題目<\/button>/);
  assert.doesNotMatch(set, /back-forms/);
  const fb = R.formHeadHTML({ form: { ...FB, token: "t" }, can_edit: true }, "questions");
  assert.match(fb, /<button class="back" data-act="back-forms">← 回回饋表清單<\/button>/);
  assert.match(R.setsHref(), /^\/admin\/team-forms\/[^#]*#all\/personal$/);
  assert.match(MAIN, /if \(act === "back-sets"\) \{ location\.href = UI\.setsHref\(\); return; \}/);
  // 刪掉一套題目之後也回個人連結那一張清單
  assert.match(MAIN, /if \(wasSet\) \{ location\.href = UI\.setsHref\(\); return; \}/);
});

test("★ 講「題目在哪裡改」的那幾句都指到「表單 → 個人連結」", () => {
  for (const k of ["link.setHint", "link.setNone"]) {
    assert.match(STRINGS[k].zh, /「表單 → 個人連結」/, k);
    assert.match(STRINGS[k].en, /Forms → Personal link/, k);
    assert.doesNotMatch(STRINGS[k].zh, /種類是|開一份「個人連結的故事題」/, k);
  }
  const step = RAIL.TOURS.flatMap(t => t.steps).find(s => s.at === "#rc-linkset");
  assert.match(step.b.zh, /「表單 → 個人連結」/);
  assert.match(step.b.en, /Forms → Personal link/);
  assert.ok(step.b.zh.length <= 110 && step.b.en.length <= 240);
});

test("沒有動的：管紀錄的人在「建一份新的」照舊選得到這一種（用內建六題起手只有這裡有）", () => {
  assert.ok(R.formsListHTML({ can_manage: true, forms: [], events: [] }, "", false, { title: "" }).includes('value="profile"'));
  assert.ok(!R.formsListHTML({ can_manage: false, forms: [], events: [{ id: "e", title: "活動" }] }, "", false, { title: "" }).includes('value="profile"'));
});
