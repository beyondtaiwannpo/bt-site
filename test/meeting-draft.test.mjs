// 「記一場會議」打到一半自動存成草稿（2026-12-03）。
// Paul 2026-12-03：「I was trying to log a meeting and I accidentally click onto the other pages and it's just gone.
// Can you automatically save it as a draft? … log a meeting serves as like kind of like a meeting notes or meeting recorder in a way.」
// 草稿存在這台電腦的瀏覽器（localStorage），一人一格；按「記下來」成功或按「重新開始」才清。沒有動資料庫。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../admin/src/ui.js";

F.setLang("zh");
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const NOW = new Date("2026-12-03T13:05:00.000Z");
const TYPED = {
  scope: "Marketing Team", required: false, title: "Marketing 週會", starts_at: "2026-12-03T12:00:00.000Z", ends_at: "2026-12-03T13:00:00.000Z",
  agenda: "海報進度", doc_url: "", tpl: "t1", minutes: [{ h: "決定的事", text: "海報 12/10 前交" }, { h: "下次", text: "" }],
  pk: { ticked: ["u1", "u2"], q: "王", mq: "安", teams: ["Marketing Team"], level: "view" },
  attendees: [{ user_id: "u1" }],
};

test("★ 草稿一人一格：鑰匙帶著這個人的 id（同一台電腦換人登入看不到別人的草稿）", () => {
  assert.equal(F.mtDraftKey({ id: "u1" }), "bt.admin.mtDraft.v1.u1");
  assert.notEqual(F.mtDraftKey({ id: "u1" }), F.mtDraftKey({ id: "u2" }));
  assert.equal(F.mtDraftKey(null), "bt.admin.mtDraft.v1.anon");
});

test("★ 什麼才值得留：打過字、選過時間、勾過人；只有範本帶出來的小標題不算", () => {
  assert.equal(F.mtDraftHas(null), false);
  assert.equal(F.mtDraftHas({ scope: "board", required: true, title: "", agenda: "", doc_url: "", starts_at: "", ends_at: "" }), false, "只換了下拉選單不算");
  assert.equal(F.mtDraftHas({ minutes: [{ h: "決定的事", text: "" }], tpl: "t1" }), false, "範本的小標題不是他打的");
  assert.equal(F.mtDraftHas({ minutes: [{ h: "決定的事", text: " 有一句 " }] }), true);
  assert.equal(F.mtDraftHas({ title: "週會" }), true);
  assert.equal(F.mtDraftHas({ agenda: "海報" }), true);
  assert.equal(F.mtDraftHas({ doc_url: "https://docs.google.com/x" }), true);
  assert.equal(F.mtDraftHas({ starts_at: "2026-12-03T12:00:00.000Z" }), true);
  assert.equal(F.mtDraftHas({ pk: { ticked: ["u1"] } }), true);
  assert.equal(F.mtDraftHas({ pk: { ticked: [], q: "王" } }), false, "找名字打的字不算");
});

test("★ 存進去再讀出來：每一格、會議紀錄、範本、勾的人都回得來；找名字打到一半的字不留", () => {
  const packed = F.mtDraftPack(TYPED, NOW);
  assert.equal(packed.v, 1);
  assert.equal(packed.at, NOW.toISOString());
  assert.equal("attendees" in packed, false, "名單每次照勾的人重算，不存兩份");
  const back = F.mtDraftUnpack(JSON.stringify(packed));
  for (const k of ["scope", "required", "title", "starts_at", "ends_at", "agenda", "doc_url", "tpl"]) assert.deepEqual(back[k], TYPED[k], k);
  assert.deepEqual(back.minutes, TYPED.minutes);
  assert.deepEqual(back.pk, { ticked: ["u1", "u2"], q: "", mq: "", teams: ["Marketing Team"], level: "view" });
  assert.equal(back.savedAt, NOW.toISOString());
  assert.equal(F.mtDraftPack({ scope: "board", title: "" }, NOW), null, "沒有東西就不存（main.js 會把舊的那一格清掉）");
});

test("★ 讀到壞掉的、別的版本的、空的草稿，都當成沒有（表單照樣打得開）", () => {
  for (const raw of [null, "", "not json", "[]", "42", JSON.stringify({ v: 2, title: "新版" }), JSON.stringify({ v: 1, title: "" })]) assert.equal(F.mtDraftUnpack(raw), null, String(raw));
  const odd = F.mtDraftUnpack(JSON.stringify({ v: 1, at: "x", title: "週會", minutes: "不是陣列", pk: { ticked: "u1" }, required: "0" }));
  assert.equal(odd.title, "週會");
  assert.equal("minutes" in odd, false, "紀錄壞掉就照範本重排，不把怪東西塞進表單");
  assert.deepEqual(odd.pk.ticked, []);
  assert.equal(odd.savedAt, "", "時間壞掉就不印時間");
  const mins = F.mtDraftUnpack(JSON.stringify({ v: 1, title: "x", minutes: [{ h: 1, text: null }, "怪", { h: "下次", text: "再約" }] }));
  assert.deepEqual(mins.minutes, [{ h: "1", text: "" }, { h: "下次", text: "再約" }]);
});

test("★ 記一場會議那一頁：有草稿就講它存在這台電腦、什麼時候存的，有一顆「重新開始」；沒有草稿那一行藏著", () => {
  const TPL = [{ id: "t1", title: "週會", scope: "", archived: false, sections: [{ h: "決定的事", hint: "" }, { h: "下次", hint: "" }] }];
  const back = F.mtDraftUnpack(JSON.stringify(F.mtDraftPack(TYPED, NOW)));
  const h = F.meetingNewHTML(["Marketing Team", "board"], back, [], "", false, TPL);
  assert.match(h, /<p class="mini mt-draft" id="mt-draft">/);
  assert.match(h, /<span id="mt-draft-at">2026-12-0\d \d\d:05<\/span>/);
  assert.match(h, /data-act="mt-draft-clear"[^>]*>重新開始<\/button>/);
  assert.match(h, /id="mt-title" name="title" value="Marketing 週會"/);
  assert.match(h, /id="mt-agenda" name="agenda" value="海報進度"/);
  assert.match(h, /<option value="0" selected>/, "選擇參加也記得");
  assert.match(h, /海報 12\/10 前交/, "會議紀錄打的字回來了");
  const fresh = F.meetingNewHTML(["Marketing Team"], null, [], "", false, TPL);
  assert.match(fresh, /<p class="mini mt-draft" id="mt-draft" hidden>/, "那一行先藏著，打了第一個字 main.js 才把它打開");
  assert.doesNotMatch(fresh, /打的字會自動存在這台電腦/, "2026-12-07 Paul：這種說明句全部拿掉");
  assert.doesNotMatch(F.meetingNewHTML([], back, [], "", false, TPL), /mt-draft/, "記不了會議的人沒有表單也沒有草稿那一行");
  F.setLang("en");
  assert.match(F.meetingNewHTML(["board"], back, [], "", false, TPL), /data-act="mt-draft-clear"[^>]*>Start over<\/button>/);
  F.setLang("zh");
});

test("★ main.js 的接法：打字就存、重畫的那幾個動作也存、打開那一頁讀回來、記下來成功才清", () => {
  const m = read("admin/src/main.js");
  const fn = (name, n = 700) => { const i = m.indexOf("function " + name); assert.ok(i > 0, name); return m.slice(i, i + n); };
  assert.match(fn("mtDraftStore"), /if \(S\.view !== "meetings" \|\| !S\.mtNew\) return;/, "只有記一場會議那一頁；既有的會改了就進資料庫，不走這條");
  assert.match(fn("mtDraftStore"), /localStorage\.setItem\(UI\.mtDraftKey\(S\.me\)/);
  assert.match(fn("mtDraftStore"), /localStorage\.removeItem\(UI\.mtDraftKey\(S\.me\)\)/, "打了又全部刪掉，舊草稿不留");
  assert.match(fn("mtDraftStore"), /try \{/, "私密瀏覽存不了的時候表單照樣能填");
  assert.match(fn("mtDraftLoad"), /UI\.mtDraftUnpack\(localStorage\.getItem\(UI\.mtDraftKey\(S\.me\)\)\)/);
  // 打開 #meetings/new 讀回來
  assert.match(m, /if \(S\.mtNew\) S\.mtDraft = mtDraftLoad\(\);/);
  // 打字（不重畫）
  assert.match(m, /e\.target\.closest\("#mt-form"\)\) \{ keepMtDraft\(\); mtDraftStore\(\); return; \}/);
  // 重畫的那幾個動作：勾人（按的與選的）、找名字、換範本、加一段與拿掉一段
  assert.ok((m.match(/mtDraftStore\(\)/g) || []).length >= 7, "打字一處、勾人兩處、找名字、換範本、加減一段、函式自己");
  // 記下來成功才清；失敗（catch）那一邊不清
  const save = m.slice(m.indexOf('if (act === "mt-save") {', m.indexOf("「記下來」只剩新開一場")));
  const ok = save.slice(0, save.indexOf("} catch (e)"));
  assert.match(ok, /mtDraftClear\(\);/);
  assert.doesNotMatch(save.slice(save.indexOf("} catch (e)"), save.indexOf("} catch (e)") + 120), /mtDraftClear/);
  // 重新開始：先問一次
  assert.match(m, /if \(act === "mt-draft-clear"\) \{\s*if \(UI\.needAsk\(S, b, T\("confirm\.mtDraftClear"\)\)\) return;/);
});
