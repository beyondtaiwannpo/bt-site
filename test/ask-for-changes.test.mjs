// 請申請人補充再送一次、刪掉一份申請（2026-12-12，資料庫 2027-03-19-ask-for-changes.sql）。
// 資料庫那一半在 scripts/db/smoke.sh；這裡守畫面。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as A from "../admin/src/ui.js";
import * as P from "../apply/src/ui.js";
import * as H from "../app/src/ui.js";

const FORM = { id: "f1", title: "測試表", status: "open", kind: "program", team: "Curriculum" };
const APP = { id: "a1", user_id: "u1", applicant_name: "AC", applicant_email: "ac@example.com", status: "received", submitted_at: "2026-12-01T00:00:00Z", answers: new Map() };
const page = (apps, sel, ask, can = true) => A.appsHTML(FORM, apps, [], can, new Set(sel), "all", [], "", false, null, ask);

test("後台：勾了人才按得了「請他補充」與「刪掉」，看得到但改不動的人沒有這兩顆", () => {
  for (const act of ["ask-changes", "apps-delete"]) {
    const tag = h => (h.match(new RegExp(`<button[^>]*data-act="${act}"[^>]*>`)) || [""])[0];
    assert.match(tag(page([APP], [], null)), /disabled/);
    assert.ok(tag(page([APP], ["a1"], null)) && !/disabled/.test(tag(page([APP], ["a1"], null))));
    assert.equal(tag(page([APP], [], null, false)), "");
  }
});
test("後台：寫到一半的那一段話重畫之後還在，而且跳脫過", () => {
  assert.doesNotMatch(page([APP], ["a1"], null), /id="ap-note"/);
  const h = page([APP], ["a1"], { note: "<b>多寫一點</b>" });
  assert.match(h, /id="ap-note"[^>]*>&lt;b&gt;多寫一點/);
  assert.match(h, /data-act="ask-changes-send"/);
});
test("後台：等他補充是一個自己的篩選；送回來之後是還沒處理，加一個改過的標記", () => {
  const h = page([{ ...APP, status: "changes", change_note: "<i>x</i>", change_asked_at: "2026-12-10T00:00:00Z" }], [], null);
  assert.match(h, /data-f="changes">[^<]* 1</);
  assert.match(h, /&lt;i&gt;x/);
  assert.match(page([{ ...APP, revised_at: "2026-12-11T00:00:00Z" }], [], null), /data-revised/);
  assert.doesNotMatch(page([APP], [], null), /data-revised/);
});

const REV = { id: "a1", status: "changes", change_note: "多寫一點\n<b>x</b>", change_asked_at: "2026-12-10T04:00:00Z" };
test("申請頁：被請的人看到那段話、期限與表單，不會看到「已經送出過」", () => {
  const h = P.formHTML(FORM, [], "signedIn", "", false, false, "", "closed", { tickets: [{ id: "t", name_zh: "一般" }], picked: null }, null, REV);
  assert.match(h, /id="ap-rev"/); assert.match(h, /id="fx-run"/); assert.match(h, /&lt;b&gt;x/);
  assert.doesNotMatch(h, /ticket-pick/, "報名類型不再問一次");
  assert.doesNotMatch(P.formHTML(FORM, [], "signedIn", "", false, false, "", "", null, null, null), /id="ap-rev"/);
});
test("七天：表單關了只有七天內改得了，表單開著一直可以；數字跟資料庫同一個", () => {
  const asked = new Date(REV.change_asked_at).getTime(), day = 864e5, shut = { ...FORM, status: "closed" };
  assert.ok(P.revisable(REV, shut, asked + 6.9 * day));
  assert.ok(!P.revisable(REV, shut, asked + 7.1 * day));
  assert.ok(P.revisable(REV, FORM, asked + 30 * day));
  const sql = readFileSync(new URL("../supabase/migrations/2027-03-19-ask-for-changes.sql", import.meta.url), "utf8");
  assert.ok(sql.includes(`interval '${P.REVISE_DAYS} days'`));
});
test("學員首頁：下一步第一件是去改申請，那一列也有連結", () => {
  const n = H.nextStep([{ form_id: "f1", title: "測試表", status: "changes" }, { form_id: "f2", title: "b", status: "interview", interview_url: "https://x.y" }], [], [], []);
  assert.match(n.href, /apply\/\?f=f1/);
});
