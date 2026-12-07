// 回饋表可以選「要先登入 BT 帳號才能填」（Paul 2026-12-07：「i should get to choose if they need to sign in or not」）。
// 資料庫那一半在 supabase/migrations/2027-02-15-form-signin.sql（scripts/db/smoke.sh 有一段在跑）；這裡守畫面與接線。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as FB from "../feedback/src/ui.js";
import * as RC from "../admin/records/src/ui.js";
import { resolveKey, isPublicNext } from "../app/src/nav.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
RC.setLang("zh");
const TOKEN = "0123456789abcdef01234567";

test("填寫頁：要登入的表單，沒登入的人看到的是請他登入，不是題目", () => {
  const h = FB.signinHTML({ form: { title: "冬令營回饋", open: true, require_signin: true } }, TOKEN);
  assert.match(h, /<h1>冬令營回饋<\/h1>/);
  assert.match(h, /要先登入 BT 帳號才能填/);
  assert.match(h, new RegExp(`href="\\.\\./app/\\?next=feedback%3A${TOKEN}"`), "登入完回到這一份");
  assert.doesNotMatch(h, /fx-run/, "題目不印");
  assert.match(FB.signinHTML({ form: { title: "x", open: false, require_signin: true } }, TOKEN), /已經收起來了/, "關掉的表單先講關了");
});

test("登入之後回得來：feedback:<token> 只收 24 個十六進位字，而且學員也去得了", () => {
  assert.equal(resolveKey("feedback:" + TOKEN), "../feedback/?t=" + TOKEN);
  assert.ok(isPublicNext(resolveKey("feedback:" + TOKEN)));
  for (const bad of ["feedback:", "feedback:../../evil", "feedback:" + TOKEN + "x", "feedback:" + TOKEN.toUpperCase() + "&a=b", "feedback://evil.com"]) assert.equal(resolveKey(bad), null, bad);
});

test("填寫頁：登入的人看得到自己用哪個帳號，具名與匿名各講各的實話", () => {
  const named = FB.shellHTML({ form: { title: "t", open: true, require_signin: true, anonymous: false } }, "", "amy@example.com");
  assert.match(named, /你用 amy@example\.com 登入。這一份會記在你的名下/);
  const anon = FB.shellHTML({ form: { title: "t", open: true, require_signin: true, anonymous: true } }, "", "amy@example.com");
  assert.match(anon, /這份表單是匿名的，答案不會記你的名字/);
  assert.doesNotMatch(anon, /記在你的名下/);
  assert.doesNotMatch(FB.shellHTML({ form: { title: "t", open: true } }, "", ""), /登入。/, "不用登入的表單不印這一行");
});

test("填寫頁：記在名下的那一種，最後不再問 email 與名字，勾了就用登入的 email", () => {
  const h = FB.metaHTML({}, false, "amy@example.com");
  assert.doesNotMatch(h, /id="fb-email"/); assert.doesNotMatch(h, /id="fb-name"/);
  assert.match(h, /data-meta="contact_ok"/);
  assert.match(h, /寄到你登入用的 email/);
  assert.doesNotMatch(h, /不留就是匿名的/, "那一句在這裡不是實話");
  assert.equal(FB.metaProblem({ contact_ok: true }, "amy@example.com"), "", "不用再檢查他打的 email");
  assert.equal(FB.metaProblem({ contact_ok: true }, ""), "bad_email", "沒登入的照舊");
  assert.deepEqual(FB.metaOut({ contact_ok: true, age_band: "18plus", email: "x@y.z", name: "N" }, "amy@example.com"), { age_band: "18plus", contact_ok: true, email: "", name: "" });
  assert.match(FB.metaHTML({}, false, ""), /id="fb-email"/, "不用登入的表單照舊");
  assert.match(FB.says("not_signed_in", false), /登入/);
});

test("填寫頁的接線：要登入的表單先看有沒有登入，具名才把帳號交給最後那一段", () => {
  const m = read("feedback/src/main.js");
  assert.match(m, /if \(data\.form\.require_signin\)/);
  assert.match(m, /supabase\.auth\.getSession\(\)/);
  assert.match(m, /S\.view = "signin"/);
  assert.match(m, /const named = \(\) => S\.data && S\.data\.form\.require_signin && !S\.data\.form\.anonymous \? S\.acct : ""/);
});

test("後台：設定頁多一格，資料庫還沒有那一欄的時候不印", () => {
  const S = { sub: "settings", boot: { can_manage: true, events: [], terms: [] }, questions: [], fx: {} };
  const r = on => ({ form: Object.assign({ id: "f1", title: "T", kind: "post-event", status: "open", anonymous: false, lang: "zh", token: "abc" }, on), can_edit: true, questions: [], responses: [] });
  const withCol = RC.formEditHTML(r({ require_signin: true }), S);
  assert.match(withCol, /<input type="checkbox" name="require_signin" checked>/);
  assert.match(withCol, /要先登入 BT 帳號才能填/);
  assert.match(RC.formEditHTML(r({ require_signin: false }), S), /<input type="checkbox" name="require_signin">/);
  assert.doesNotMatch(RC.formEditHTML(r({}), S), /name="require_signin"/, "還沒跑 2027-02-15 的資料庫：不印，其他照舊");
});

test("後台的接線：勾了另外叫 rc_set_signin；分享那一格照開關講誰填得到", () => {
  assert.match(read("admin/records/src/data.js"), /setSignin\s+= \(id, on\) => rpc\("rc_set_signin", \{ p_form: id, p_on: !!on \}\)/);
  const m = read("admin/records/src/main.js");
  assert.match(m, /await D\.setSignin\(S\.id, signin\)/);
  assert.match(m, /who: f\.require_signin \? "account" : "anyone"/);
});

test("遷移檔：沒有新開給沒登入的人的函式，三支抄過來的都標了改在哪", () => {
  const sql = read("supabase/migrations/2027-02-15-form-signin.sql");
  assert.match(sql, /add column if not exists require_signin boolean not null default false/);
  assert.match(sql, /revoke all on function public\.rc_set_signin\(uuid, boolean\) from public, anon;/);
  assert.doesNotMatch(sql, /grant execute on function public\.rc_set_signin\(uuid, boolean\) to anon/);
  assert.match(sql, /if f\.require_signin and auth\.uid\(\) is null then raise exception 'not_signed_in'/);
  assert.ok((sql.match(/2027-02-15：/g) || []).length >= 3);
  assert.match(read("scripts/db/smoke.sh"), /2027-02-15-form-signin\.sql/, "smoke.sh 有跑這一支");
});
