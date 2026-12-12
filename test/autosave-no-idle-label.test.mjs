// 每一格旁邊那一行「改了就存 / saves as you change it」拿掉了（2026-12-06 Paul 看著表單編輯器每一題右上角都印一次：
// 「remove all saves as you change it」）。
// 那個 <span class="autosave"> 還在：平常是空的，存的時候才印「存檔中…」「存好了」「沒存進去」，兩秒後清空。
// 講「這一頁會自己存」的整句說明（設定頁最上面那一句、「怎麼用」的導覽）沒有動，那是講一次的，不是每一格印一次的。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, ROOT), "utf8");
// 有自己一份 strings.js 的資料夾（一層與 admin 底下那一層）
const dirs = [];
for (const d of readdirSync(ROOT, { withFileTypes: true })) {
  if (!d.isDirectory() || d.name.startsWith(".") || d.name === "node_modules") continue;
  if (existsSync(new URL(`${d.name}/src/strings.js`, ROOT))) dirs.push(d.name);
  if (d.name === "admin") for (const s of readdirSync(new URL("admin/", ROOT), { withFileTypes: true }))
    if (s.isDirectory() && existsSync(new URL(`admin/${s.name}/src/strings.js`, ROOT))) dirs.push(`admin/${s.name}`);
}
const COPIES = dirs.filter(d => existsSync(new URL(`${d}/src/ui.js`, ROOT)) && /export function autosaveHint\(/.test(read(`${d}/src/ui.js`)));

test("★ 沒有一份 strings.js 還留著那一句，也沒有程式去讀它", () => {
  assert.ok(dirs.length >= 15, "找得到每一份 strings.js");
  for (const d of dirs) {
    assert.doesNotMatch(read(`${d}/src/strings.js`), /"auto\.hint"/, d);
    for (const f of ["ui.js", "main.js"]) if (existsSync(new URL(`${d}/src/${f}`, ROOT)))
      assert.doesNotMatch(read(`${d}/src/${f}`), /auto\.hint/, `${d}/src/${f}`);
  }
  assert.doesNotMatch(read("shared/forms.js"), /auto\.hint|saves as you change it/);
});

test("★ 十三份 autosaveHint 畫的都是空的那一格，存完兩秒清空，不是印回那一句", () => {
  assert.equal(COPIES.length, 13);
  for (const d of COPIES) {
    const s = read(`${d}/src/ui.js`);
    assert.ok(s.includes('export function autosaveHint(act, extra) { return `<span class="autosave" data-for="${esc(act)}"${extra ? ` ${extra}` : ""}></span>`; }'), d);
    assert.ok(s.includes('el._t = setTimeout(() => { el.classList.remove("saved"); el.textContent = ""; }, 2000); }'), d);
    assert.ok(s.includes('  else el.textContent = "";'), d);
  }
});

test("★ 真的跑一次：平常是空的，存的時候才有字，存完兩秒清空", async () => {
  const UI = await import("../admin/team-forms/src/ui.js");
  UI.setLang("en");
  assert.equal(UI.autosaveHint("save-q", 'data-id="q1"'), '<span class="autosave" data-for="save-q" data-id="q1"></span>');
  const cls = new Set(), el = { textContent: "", classList: { add: c => cls.add(c), remove: (...c) => c.forEach(x => cls.delete(x)) } };
  const box = { querySelector: s => s === ".autosave" ? el : null };
  UI.autosaveState(box, "saving"); assert.equal(el.textContent, "Saving…"); assert.ok(cls.has("saving"));
  UI.autosaveState(box, "failed"); assert.ok(el.textContent.length > 0); assert.ok(cls.has("failed"));
  UI.autosaveState(box, "saved"); assert.equal(el.textContent, "Saved"); assert.ok(cls.has("saved"));
  clearTimeout(el._t);
  UI.autosaveState(box, ""); assert.equal(el.textContent, ""); assert.equal(cls.size, 0);
});

test("★ 會跟著變的那幾個地方：成員頁的標題、設定頁只剩那一格的那兩行、時間看板的導覽", () => {
  // 成員頁「存取」那一段的標題旁邊原本也印那一句
  assert.doesNotMatch(read("admin/people/src/ui.js"), /\{ hint: T\("auto\./);
  // 設定頁：只放那一格的那兩行，平常是空的，不要留一條分隔線
  const st = read("settings/src/ui.js");
  assert.match(st, /<div class="autorow solo">\$\{autosaveHint\("story"\)\}<\/div>/);
  assert.match(st, /<div class="autorow solo">\$\{autosaveHint\("profile"\)\}<\/div>/);
  assert.match(read("settings/index.html"), /\.autorow\.solo\{[^}]*border-top:0[^}]*min-height:/);
  // 導覽「會自己存」那一步原本框的是那一句，空的框不到，改框整條
  const rail = read("shared/rail.js");
  assert.doesNotMatch(rail, /at: "\.main \.autosave"/);
  assert.match(rail, /\{ at: "\.main \.row\.sticky\[data-autosave\]", t: \{ zh: "會自己存"/);
});
