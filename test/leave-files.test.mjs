// 刪帳號的時候，自己傳過的檔一起刪掉（2027-03-08-leave-files.sql，2026-12-11）。
// Paul 問「申請檔刪帳號不會跟著刪，要修嗎」，回「Yes, fix it」。隱私權保護政策 10.2 寫了會一起刪，這裡守那一句還是真的。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as A from "../app/src/ui.js";
import * as S from "../settings/src/ui.js";
import * as AS from "../app/src/strings.js";
import * as SS from "../settings/src/strings.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const code = s => s.replace(/^\s*--[^\n]*$/gm, "").replace(/\/\/[^\n]*/g, "");

test("★ 排成一批一批：申請檔在 form-uploads、照片在 people，一批最多 100 個，空的與不是字串的不送", () => {
  for (const U of [A, S]) {
    const r = { uploads: Array.from({ length: 205 }, (_, i) => `f/u/${i}.pdf`), photos: ["p/1.jpg", null, "", 3] };
    assert.deepEqual(U.leaveBatches(r).map(b => [b[0], b[1].length]), [["form-uploads", 100], ["form-uploads", 100], ["form-uploads", 5], ["people", 1]]);
    assert.equal(U.leaveCount(r), 206);
    assert.deepEqual(U.leaveBatches(null), []);
    assert.equal(U.leaveCount({ uploads: [], photos: [] }), 0);
  }
});

test("那一支還沒跑（叫不到 start_leaving）認得出來，別的錯不算", () => {
  for (const U of [A, S]) {
    assert.ok(U.leaveNotInstalled({ code: "PGRST202" }));
    assert.ok(U.leaveNotInstalled({ message: "Could not find the function public.start_leaving" }));
    assert.ok(!U.leaveNotInstalled({ code: "P0001", message: "cadre_must_ask" }));
    assert.ok(!U.leaveNotInstalled(null));
  }
});

test("★ /app/ 與 /settings/ 的刪帳號：先刪檔，再刪帳號", () => {
  for (const f of ["app/src/main.js", "settings/src/main.js"]) {
    const s = code(read(f));
    const block = s.slice(s.indexOf('act === "do-delete"'));
    const rm = block.indexOf("await removeMyFiles()"), del = block.indexOf('supabase.rpc("delete_my_account")');
    assert.ok(rm > 0 && del > rm, `${f}：removeMyFiles 要在 delete_my_account 前面`);
    assert.match(s, /async function removeMyFiles\(\)[\s\S]*start_leaving[\s\S]*storage\.from\(bucket\)\.remove\(names\)[\s\S]*leaveCount[\s\S]*m\.filesLeft/);
  }
});

test("刪不光的那一句中英都有，帶得進數字", () => {
  for (const M of [AS, SS]) {
    M.setLang("zh"); assert.match(M.T("m.filesLeft", { n: 2 }), /還有 2 個/);
    M.setLang("en"); assert.match(M.T("m.filesLeft", { n: 1 }), /^1 file you/); assert.match(M.T("m.filesLeft", { n: 3 }), /^3 files you/);
    M.setLang("zh");
  }
});

test("★ 後台「忘記這個人」之後刪掉他在 people bucket 的資料夾", () => {
  const s = code(read("admin/records/src/main.js"));
  const block = s.slice(s.indexOf('act === "forget"'));
  assert.ok(block.indexOf("D.removePersonFolder(b.dataset.id)") > block.indexOf("D.forgetPerson(b.dataset.id)"));
  assert.match(read("admin/records/src/data.js"), /export async function removePersonFolder\(personId\)[\s\S]*from\("people"\)\.list\(personId/);
});

test("★ 資料庫那一支沒有在 SQL 裡刪檔（那樣檔案本體會留著），只加政策不改既有的", () => {
  const sql = code(read("supabase/migrations/2027-03-08-leave-files.sql"));
  assert.doesNotMatch(sql, /delete\s+from\s+storage\.objects/i);
  const dropped = [...sql.matchAll(/drop policy if exists (\w+)/g)].map(m => m[1]).sort();
  assert.deepEqual(dropped, ["form_uploads_leaving_delete", "form_uploads_leaving_read", "people_leaving_delete"]);
  assert.doesNotMatch(sql, /create or replace function public\.delete_my_account/);
});
