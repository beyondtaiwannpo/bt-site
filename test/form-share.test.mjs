// 每一份表單都有一顆「分享」（Paul 2026-12-07：「every form should have a share button where we can share outside of our organization」）。
// 按了跳出一格：連結、複製、QR code，再加一句「誰填得到」。三個後台共用 shared/forms.js 的 shareHTML / openShare。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../shared/forms.js";
import { resolveKey } from "../app/src/nav.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("分享那一格：連結、複製、QR code 的框，還有誰填得到", () => {
  const h = F.shareHTML({ url: "https://beyondtaiwannpo.com/feedback/?t=abc", en: false, state: "open", who: "anyone" });
  assert.match(h, /<input readonly id="fx-share-url" value="https:\/\/beyondtaiwannpo\.com\/feedback\/\?t=abc"/);
  assert.match(h, /data-fx-share="copy">複製連結</);
  assert.match(h, /id="fx-share-qr"/);
  assert.match(h, /拿到連結的人都可以填，不用登入。/);
  assert.doesNotMatch(h, /fx-share-warn/, "開放中的表單不用提醒");
  const en = F.shareHTML({ url: "https://x/apply/?f=1", en: true, state: "open", who: "account" });
  assert.match(en, />Copy link</);
  assert.match(en, /sign in with a BT account/);
});

test("還沒開放、已經關閉的表單，分享那一格會先講一句", () => {
  const d = F.shareHTML({ url: "u", en: false, state: "draft", who: "account" });
  assert.match(d, /class="fx-share-warn">這份表單還沒開放/);
  const c = F.shareHTML({ url: "u", en: true, state: "closed", who: "team" });
  assert.match(c, /class="fx-share-warn">This form is closed/);
  assert.match(c, /Only teammates on this form&#39;s list/);
});

test("連結裡的字會跳脫", () => {
  assert.doesNotMatch(F.shareHTML({ url: 'x"><script>', state: "open" }), /<script>/);
});

test("三個後台的表單頁首都有那一顆，按了開同一格", () => {
  for (const d of ["admin", "admin/records", "admin/team-forms"]) {
    const ui = read(d + "/src/ui.js"), main = read(d + "/src/main.js");
    assert.match(ui, /act: "fx-share", label: F\.shareLabel\(/, d + " 的頁首有分享");
    assert.match(main, /if \(act === "fx-share"\)/, d + " 接得到那一顆");
    assert.match(main, /F\.openShare\(document, \{/, d + " 開的是共用的那一格");
    assert.match(main, /import\("\.\/qr\.js"\)/, d + " 的 QR code 按了才載");
  }
  assert.match(read("admin/src/main.js"), /\/apply\/\?f=\$\{/);
  assert.match(read("admin/records/src/main.js"), /UI\.feedbackURL\(/);
  assert.match(read("admin/team-forms/src/main.js"), /\/admin\/team-forms\/#fill\/\$\{/);
});

test("個人連結的題目沒有分享（它跟著每一個人的連結走）", () => {
  assert.match(read("admin/records/src/ui.js"), /if \(f\.kind !== "profile"\) acts\.push\(\{ act: "fx-share"/);
});

test("QR code 產生器三個資料夾各一份，內容一模一樣（後台的資料夾之間不能互相 import）", () => {
  const a = read("admin/records/src/qr.js");
  assert.equal(read("admin/src/qr.js"), a);
  assert.equal(read("admin/team-forms/src/qr.js"), a);
});

test("舊的那兩行連結拿掉了，不會同一件事有兩個地方", () => {
  assert.doesNotMatch(read("admin/src/ui.js"), /beyondtaiwannpo\.com\/apply\/\?f=/);
  assert.doesNotMatch(read("admin/records/src/ui.js"), /class="note rc-link"/);
});

test("內部表單的連結：沒登入的人登入完回到那一份表單", () => {
  const id = "2a550a45-99b3-4816-81a4-587ab752643a";
  assert.equal(resolveKey("team-form:" + id), "../admin/team-forms/#fill/" + id);
  assert.equal(resolveKey("team-form:../../evil"), null);
  assert.equal(resolveKey("team-form:"), null);
  assert.match(read("admin/team-forms/src/main.js"), /"team-form:" \+/);
});
