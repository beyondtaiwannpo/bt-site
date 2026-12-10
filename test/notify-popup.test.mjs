// 「開放時通知我」的彈出視窗（2026-12-10，⚠ 還在討論，還沒定案）。不用登入，送到 notify_signup()（2027-02-27-notify-signups.sql）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { payload, isEmail, SAY } from "../apply/src/notify.js";

test("★ 送出去的內容：email 要像 email、至少一個活動；名字可以空", () => {
  assert.deepEqual(payload({ name: " Ann ", email: " a@b.co ", programmes: ["探索營"], website: "" }, "en").body,
    { name: "Ann", email: "a@b.co", programmes: ["探索營"], website: "", lang: "en" });
  assert.equal(payload({ email: "a@b.co", programmes: ["探索營"] }, "zh").body.name, "", "名字選填");
  assert.equal(payload({ email: "nope", programmes: ["探索營"] }).err, "bad_email");
  assert.equal(payload({ email: "a@b.co", programmes: [] }).err, "no_programme");
  assert.equal(payload({ email: "a@b.co", programmes: ["", null] }).err, "no_programme");
  assert.ok(isEmail("x@y.tw") && !isEmail("x@y") && !isEmail(""));
  for (const L of ["zh", "en"]) for (const k of ["bad_email", "no_programme", "too_many", "fail", "sending", "done_h", "done_p"]) assert.ok(SAY[L][k], L + "." + k);
});

test("★ /apply/：按鈕沒有 JavaScript 照舊連到 /app/；視窗裡有名字、email、活動、看不到的那一格、說明", () => {
  const page = readFileSync("apply/index.html", "utf8");
  assert.match(page, /<a class="cta" id="notify-btn" href="\.\.\/app\/"><span class="zh">開放時通知我<\/span>/);
  const dlg = page.slice(page.indexOf('<dialog class="nd" id="notify-dlg"'), page.indexOf("</dialog>"));
  assert.ok(dlg.length > 100, "有那個視窗");
  assert.match(dlg, /<input name="name" maxlength="100" autocomplete="name">/);
  assert.match(dlg, /<input name="email" type="email"[^>]*required>/);
  assert.match(dlg, /<div class="nd-opts" id="nd-opts"><\/div>/, "活動照卡片生，HTML 裡是空的");
  assert.match(dlg, /<label class="nd-trap" aria-hidden="true">Website<input name="website" tabindex="-1"/);
  assert.match(dlg, /只用來通知你勾的活動開放報名/);
  assert.doesNotMatch(page, /<iframe|data-notify-form/, "不再用 iframe 與後台表單");
  assert.match(page, /<script type="module" src="\.\/src\/notify\.js"><\/script>/);
  const js = readFileSync("apply/src/notify.js", "utf8");
  assert.match(js, /supabase\.rpc\("notify_signup", \{ p: r\.body \}\)/);
  assert.match(js, /querySelectorAll\("\.when > li"\)/, "選項跟開放時程的卡片同一份");
});

test("★ 遷移檔：表前端讀不到、送出沒登入叫得到、讀名單與移除只有管紀錄的人、只加不減", () => {
  const sql = readFileSync("supabase/migrations/2027-02-27-notify-signups.sql", "utf8");
  assert.match(sql, /alter table public\.notify_signups enable row level security;\s+revoke all on public\.notify_signups from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create policy/i, "沒有任何政策");
  assert.match(sql, /grant execute on function public\.notify_signup\(jsonb\) to anon, authenticated;/);
  assert.match(sql, /revoke all on function public\.ml_notify_emails\(\) from public, anon;/);
  assert.match(sql, /revoke all on function public\.ml_notify_remove\(uuid\) from public, anon;/);
  assert.equal((sql.match(/if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/g) || []).length, 2);
  assert.match(sql, /notify_signups\.programmes \|\| excluded\.programmes/, "同一個 email 再送一次只加不減");
  assert.match(sql, /interval '1 hour'\)\) >= 60|interval '1 hour'\) >= 60/);
  assert.match(sql, /還在討論，還沒定案/);
});
