// 「我能進哪裡」問不到的時候（2026-12-03）。跑法：node --test test/access-cache.test.mjs
//
// Paul 貼著紀錄的「人」那一頁：側欄只剩首頁、需求、Sponsorship（看），頭銜印「President · Sponsorship Team」，問「why?」。
// 原因：whoAmI() 把「my_access() 這一趟沒問到」當成「他什麼都沒被派」，而且把這個答案存進分頁快取十分鐘。
// 在 Senior 裡的 President 沒有 custom:internal 那一格就被 internalRow() 當成一般成員，所以側欄整個縮起來。
// 門在資料庫，資料沒有少給也沒有多給，壞的只有畫面。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as AUTH from "../shared/auth.js";

const good = { data: { rank: "president", senior: true, workspaces: [
  { id: "custom:internal", kind: "custom", team: null, level: "manage", title_zh: "Senior", title_en: "Senior" },
  { id: "records", kind: "records", team: null, level: "manage", title_zh: "紀錄", title_en: "Records" },
] }, error: null };

test("★ my_access() 問到了：照它回的排，算數（可以存進快取）", () => {
  const a = AUTH.accessFrom(good, null);
  assert.equal(a.ok, true);
  assert.deepEqual(a.ws, { "custom:internal": "manage", records: "manage" });
  assert.deepEqual(a.info.records, { kind: "records", team: "", title_zh: "紀錄", title_en: "Records" });
  // 真的什麼都沒被派（回了一個空的清單）也是「問到了」，跟沒問到是兩回事。
  const none = AUTH.accessFrom({ data: { workspaces: [] }, error: null }, { ws: { records: "manage" }, info: {} });
  assert.equal(none.ok, true); assert.deepEqual(none.ws, {});
});

test("★ 沒問到（出錯、逾時、回空的）：不算數，而且沿用上一次問到的，不把人當成什麼都沒被派", () => {
  const old = { ws: { "custom:internal": "manage", records: "manage" }, info: { records: { kind: "records", team: "", title_zh: "紀錄", title_en: "Records" } } };
  for (const bad of [{ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }, { data: null }, null, undefined, { data: {} }, { data: { workspaces: null } }, { data: good.data, error: { message: "x" } }]) {
    const a = AUTH.accessFrom(bad, old);
    assert.equal(a.ok, false, JSON.stringify(bad));
    assert.deepEqual(a.ws, old.ws, "沿用上一次的"); assert.deepEqual(a.info, old.info);
  }
  // 連上一次都沒有：只好當成空的，但照樣標成不算數，所以不會被存起來，下一頁會再問。
  const cold = AUTH.accessFrom({ data: null, error: { message: "x" } }, null);
  assert.equal(cold.ok, false); assert.deepEqual(cold.ws, {}); assert.deepEqual(cold.info, {});
  // 沿用上一次的那一份，在 Senior 裡的 President 照舊是 president，不會掉成一般成員。
  const row = { role: "cadre", board_role: "president", team: "Sponsorship Team" };
  assert.equal(AUTH.internalRow(row, AUTH.accessFrom({ data: null }, old).ws).board_role, "president");
  assert.equal(AUTH.internalRow(row, {}).board_role, "member", "這就是 Paul 看到的那個畫面：空的清單會把他當成一般成員");
});

test("★ whoAmI()：沒問到再問一次；還是沒問到就不存進快取", () => {
  const src = readFileSync("shared/auth.js", "utf8");
  const body = src.slice(src.indexOf("export async function whoAmI"), src.indexOf("// Senior（custom:internal）是唯一的鑰匙。"));
  assert.match(body, /let ac = await askAccess\(\);\s*\n\s*if \(!accessOk\(ac\)\) ac = await askAccess\(\);/, "問兩次");
  assert.match(body, /const a = accessFrom\(ac, lastMe\(userId\)\);/);
  assert.match(body, /if \(row && a\.ok\) rememberMe\(userId, row, a\.ws, a\.info\);/, "只有問到了才存");
  assert.doesNotMatch(body, /if \(row\) rememberMe\(/, "不准再無條件存");
});

test("上一次問到的：過期了也拿得到（只給沒問到的時候墊著用），換一個人就不算", () => {
  const store = new Map();
  globalThis.sessionStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  try {
    AUTH.rememberMe("u1", { role: "cadre" }, { records: "manage" }, {});
    const item = JSON.parse(store.get("bt-me")); item.at = Date.now() - 60 * 60 * 1000; store.set("bt-me", JSON.stringify(item));
    assert.equal(AUTH.recallMe("u1"), null, "過期的不當快取用");
    assert.deepEqual(AUTH.lastMe("u1").ws, { records: "manage" });
    assert.equal(AUTH.lastMe("u2"), null);
    AUTH.forgetMe(); assert.equal(AUTH.lastMe("u1"), null);
  } finally { delete globalThis.sessionStorage; }
});
