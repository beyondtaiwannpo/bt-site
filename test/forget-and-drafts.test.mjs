// 2026-12-12：（1）BT 的朋友與學員在「設定」一次刪掉帳號與紀錄；（2）打到一半的會議不會被忘記：首頁與會議清單提醒，排會那一塊也存草稿。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as REC from "../admin/records/src/ui.js";
import * as ADMIN from "../admin/src/ui.js";
import * as HOME from "../home/src/ui.js";
import * as SCH from "../home/src/schedule.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const person = (role, pres = true) => REC.personHTML({ person: { id: "p1", name: "BT testing", kind: "guest", has_account: !!role, role } }, { boot: { can_manage: true, events: [] }, me: { pres }, msg: "" });
const NOW = new Date("2026-12-12T04:00:00Z");

test("★ BT 的朋友與學員：一顆鈕，帳號與紀錄一起刪", () => {
  for (const r of ["connection", "student"]) assert.match(person(r), /data-act="forget" data-id="p1" data-login="1"/, r);
  assert.match(person(null), /data-act="forget" data-id="p1">/, "沒有帳號的照舊");
});
test("★ 幹部、校友、實習生：沒有刪除鈕，給一條到成員頁的連結", () => {
  for (const r of ["cadre", "alumni", "intern"]) {
    const h = person(r);
    assert.doesNotMatch(h, /data-act="forget"/, r);
    assert.match(h, /href="\/admin\/people\/#person=p1"/, r);
  }
  assert.doesNotMatch(person("connection", false), /data-act="forget"/, "不是 Co-President 看不到");
});

const TYPED = { title: "週會", agenda: "海報", message: "", doc: "", scope: "Marketing Team", required: "0", ticked: ["u1"], key: "2026-12-20", min: 540 };
test("★ 排會的草稿：存進去讀得回來；日期時間不存；沒打字不算；過期與壞掉的當成沒有", () => {
  const p = SCH.draftPack(TYPED, NOW), back = SCH.draftUnpack(JSON.stringify(p), NOW);
  assert.deepEqual(back, { title: "週會", agenda: "海報", message: "", doc: "", scope: "Marketing Team", required: "0", ticked: ["u1"] });
  assert.equal(SCH.draftPack({ title: " ", ticked: ["u1"] }, NOW), null);
  assert.equal(SCH.draftUnpack(JSON.stringify(p), new Date(+NOW + 15 * 86400000)), null);
  for (const raw of [null, "x", "[]", JSON.stringify({ v: 1, title: "沒有時間" }), JSON.stringify({ ...p, v: 2 })]) assert.equal(SCH.draftUnpack(raw, NOW), null, String(raw));
  assert.notEqual(SCH.draftKey("a"), SCH.draftKey("b"));
});
test("★ 排會：排成功才清草稿，失敗那一邊不清", () => {
  const m = read("home/src/main.js"), f = m.slice(m.indexOf("async function sendSch"));
  const ok = f.indexOf("schDraftClear()"), bad = f.indexOf("} catch (err)");
  assert.ok(ok > f.indexOf("await D.scheduleMeeting") && ok < bad);
  assert.doesNotMatch(f.slice(bad, bad + 200), /schDraftClear/);
});

test("★ 首頁「等你處理」第一行是沒記完的會議；鑰匙跟後台同一個", () => {
  assert.equal(HOME.MT_DRAFT_KEY + "u1", ADMIN.mtDraftKey({ id: "u1" }));
  const raw = JSON.stringify(ADMIN.mtDraftPack({ title: "Marketing 週會" }, NOW));
  const ctx = { me: "u1", tz: "Asia/Taipei", now: NOW, ws: {}, w: {}, forms: [{ id: "f", title: "表單", closes_at: "2026-12-13T00:00:00Z" }], mtDraft: HOME.mtDraftOf(raw) };
  const L = HOME.waitingList([], ctx);
  assert.equal(L[0].kind, "mtdraft"); assert.equal(L[0].title, "Marketing 週會"); assert.match(L[0].href, /\/admin\/.*#meetings\/new$/);
  assert.equal(HOME.waitingList([], { ...ctx, mtDraft: HOME.mtDraftOf(null) }).some(o => o.kind === "mtdraft"), false);
  assert.equal(HOME.mtDraftOf("壞的"), null);
});
test("★ 會議清單最上面也有一行回得去；沒有草稿就沒有", () => {
  const left = ADMIN.mtDraftUnpack(JSON.stringify(ADMIN.mtDraftPack({ title: "<b>週會" }, NOW)));
  const h = ADMIN.meetingsListHTML([], null, ["board"], null, [], "", false, "", left);
  assert.match(h, /id="mt-left"><a href="#meetings\/new">[^<]*&lt;b&gt;週會/);
  assert.doesNotMatch(ADMIN.meetingsListHTML([], null, ["board"], null, [], "", false, "", null), /mt-left/);
});
