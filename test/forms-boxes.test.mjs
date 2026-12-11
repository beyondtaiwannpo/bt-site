// 一題好幾格、可以加好幾筆、答案寫回名單（2026-12-11）。
// Paul：「can I not have one question and then 2 answer boxes?… One is Chinese, one is English」
//       「there's a plus button at the bottom of that, and then they can just add that set of question again」
//       「Can they like just automatically link to our records?」
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../shared/forms.js";
import * as P from "../profile/src/ui.js";

const NAME = { id: "q-name", key: "nickname", type: "short", label: "如何稱呼您？", required: true,
  config: { placeholder: "中文", to: "name_zh", extra: [{ placeholder: "English", to: "name_en" }] } };
const SCHOOLS = { id: "q-sch", key: "schools", type: "short", label: "念過哪些學校？",
  config: { placeholder: "學校", extra: [{ placeholder: "從哪一年" }, { placeholder: "到哪一年" }], repeat: true } };
const PLAIN = { id: "q-plain", key: "hometown", type: "short", label: "在哪裡長大？", config: {} };

test("短答沒有多的格子、也不能加好幾筆的時候，跟以前一模一樣（答案是一段字）", () => {
  assert.equal(F.isGrid(PLAIN), false);
  assert.equal(F.toText(PLAIN, " 花蓮 "), "花蓮");
  assert.equal(F.fromText(PLAIN, "花蓮"), "花蓮");
  assert.match(F.questionHTML(PLAIN, "花蓮", {}), /type="text" value="花蓮"/);
  assert.doesNotMatch(F.questionHTML(PLAIN, "花蓮", {}), /data-fxgrid/);
});

test("兩格的題：畫兩格、各有自己的提示字；存成一行「提示字：值」用｜隔開，讀回來是原本的兩格", () => {
  assert.equal(F.isGrid(NAME), true);
  assert.deepEqual(F.boxesOf(NAME).map(b => b.placeholder), ["中文", "English"]);
  const html = F.questionHTML(NAME, [["王小明", "Paul Wang"]], {});
  assert.equal((html.match(/data-fxbox=/g) || []).length, 2);
  assert.match(html, /placeholder="中文"[^>]*aria-label="中文"/);
  assert.doesNotMatch(html, /data-fxaddrow/, "沒有勾「可以加好幾筆」就沒有那一顆");
  const text = F.toText(NAME, [["王小明", "Paul Wang"]]);
  assert.equal(text, "中文：王小明｜English：Paul Wang");
  assert.deepEqual(F.fromText(NAME, text), [["王小明", "Paul Wang"]]);
  assert.deepEqual(F.fromText(NAME, "English：Paul Wang"), [["", "Paul Wang"]], "只填了第二格也讀得回第二格");
  assert.deepEqual(F.fromText(NAME, "Amy"), [["Amy", ""]], "加第二格以前存的舊答案放在第一格");
});

test("必填的好幾格：一格都沒填才擋；整題超過 500 字請他精簡", () => {
  assert.notEqual(F.validate(NAME, [["", " "]], false, true), "");
  assert.equal(F.validate(NAME, [["", "Paul"]], false, true), "");
  assert.notEqual(F.validate(SCHOOLS, [["x".repeat(200), "y".repeat(200), "z".repeat(200)]], false, false), "");
});

test("可以加好幾筆：一筆一行，空的那一筆不存，最多八筆；畫面上有「再加一筆」與每一筆的拿掉", () => {
  const v = [["花蓮高中", "2015", "2018"], ["", "", ""], ["UW", "", "2022"]];
  const text = F.toText(SCHOOLS, v);
  assert.equal(text, "學校：花蓮高中｜從哪一年：2015｜到哪一年：2018\n學校：UW｜到哪一年：2022");
  assert.deepEqual(F.fromText(SCHOOLS, text), [["花蓮高中", "2015", "2018"], ["UW", "", "2022"]]);
  assert.equal(F.gridRows(SCHOOLS, Array.from({ length: 12 }, () => ["a", "", ""])).length, F.ROW_MAX);
  const html = F.questionHTML(SCHOOLS, v, {});
  assert.equal((html.match(/data-fxrow/g) || []).length, 3);
  assert.match(html, /data-fxaddrow[^>]*>＋ 再加一筆/);
  assert.equal((html.match(/data-fxdelrow/g) || []).length, 3);
  assert.match(F.questionHTML(SCHOOLS, "", {}), /data-fxdelrow[^>]* hidden/, "只有一筆的時候不給拿掉");
});

test("條件邏輯看得到好幾格的題：任何一格有填就算有答", () => {
  const c = { q: "q-name", op: "not_empty" };
  assert.equal(F.condHolds(c, [["", " "]], NAME), false);
  assert.equal(F.condHolds(c, [["", "Paul"]], NAME), true);
  assert.equal(F.condHolds({ q: "q-name", op: "contains", v: "paul" }, [["", "Paul Wang"]], NAME), true);
});

test("別的題型不能有多的格子、不能加好幾筆（設定會被整理掉）", () => {
  const n = F.normalize({ id: "e", type: "email", config: { extra: [{ placeholder: "x" }], repeat: true, to: "contacts.email" } });
  assert.equal(n.config.extra, undefined); assert.equal(n.config.repeat, undefined);
  assert.equal(n.config.to, "contacts.email");
  assert.equal(F.normalize({ id: "e", type: "short", config: { to: "DROP TABLE" } }).config.to, undefined);
});

test("編輯器：短答有「再加一格」與「填的人可以加好幾筆」；給了 links 才有「寫回名單」的選單，Email 與電話各有一句說明", () => {
  const withLinks = F.blockHTML(NAME, [NAME], { canEdit: true, links: F.PERSON_LINKS });
  assert.match(withLinks, /data-fx-local="box-add"/);
  assert.match(withLinks, /name="repeat"/);
  assert.match(withLinks, /name="to"[\s\S]*<option value="name_zh" selected>中文名字/);
  assert.match(withLinks, /name="xto"[\s\S]*<option value="name_en" selected>英文名字/);
  const without = F.blockHTML(NAME, [NAME], { canEdit: true });
  assert.doesNotMatch(without, /name="to"|name="xto"/);
  assert.match(without, /name="xph"[^>]*value="English"/);
  assert.match(F.blockHTML({ id: "e", type: "email", label: "Email" }, [], { canEdit: true }), /只收 email/);
  assert.match(F.blockHTML({ id: "p", type: "phone", label: "電話" }, [], { canEdit: true }), /只收電話號碼/);
});

// 2026-12-11 稍晚，Paul 看著編輯器講的四件事。
test("編輯器：「再加一格答案」在六個點的選單裡，不在題目底下；「可以加好幾筆」下面有一句講那是什麼", () => {
  const h = F.blockHTML(NAME, [NAME], { canEdit: true, en: true });
  const pop = h.slice(h.indexOf('class="fx-pop"'), h.indexOf("</details>")), boxes = h.slice(h.indexOf('data-fx-boxes="1"'));
  assert.match(pop, /data-fx-local="box-add"[^>]*>[\s\S]*?Add another answer box/);
  assert.doesNotMatch(boxes, /data-fx-local="box-add"/, "題目底下那一顆拿掉了");
  assert.match(boxes, /<template data-fx-boxtpl="1">/, "新的一格還是從這一份樣板抄");
  assert.match(pop, /name="repeat"[\s\S]*?gets a “\+ Add another” button/);
  const full = Object.assign({}, NAME, { config: { extra: [{}, {}, {}, {}] } });
  assert.match(F.blockHTML(full, [full], { canEdit: true }), /data-fx-local="box-add" disabled/, "五格滿了那一顆按不下去");
  assert.doesNotMatch(F.blockHTML({ id: "e", type: "email", label: "Email" }, [], { canEdit: true }), /data-fx-local="box-add"/, "只有短答有");
});

test("編輯器：Email、電話、數字、日期的格子跟「寫回名單」排同一行，說明在下面一行", () => {
  for (const type of ["email", "phone", "number", "date"]) {
    const h = F.blockHTML({ id: "q", type, label: "x" }, [], { canEdit: true, links: F.PERSON_LINKS });
    assert.match(h, /<div class="fx-brow fx-brow1"><div class="fx-afield">[\s\S]*?<\/div><label class="fx-to">/, type);
    assert.equal((h.match(/class="fx-to"/g) || []).length, 1, type + "：寫回名單只畫一次");
  }
  assert.match(F.blockHTML({ id: "q", type: "email", label: "x" }, [], { canEdit: true, links: F.PERSON_LINKS }), /<\/label><\/div><p class="fx-anote">/);
  assert.equal((F.blockHTML({ id: "q", type: "long", label: "x" }, [], { canEdit: true, links: F.PERSON_LINKS }).match(/class="fx-to"/g) || []).length, 1, "長答照舊在格子下面");
});

test("★ 藏起來的題可以必填：出現了才必填，藏著的時候不擋；送給資料庫的 required 是 false", () => {
  const HID = { id: "fb", type: "short", label: "Facebook link", required: false, config: { hidden: true, req: true } };
  const PICK = { id: "pick", type: "single", label: "怎麼聯絡你？", options: ["Facebook", "Email"], logic: [{ match: "all", when: [{ q: "pick", op: "is", v: "Facebook" }], do: "show", target: "fb" }] };
  assert.equal(F.normalize(HID).required, true);
  let e = F.evaluate([PICK, HID], { pick: "Email" });
  assert.ok(e.hidden.has("fb") && !e.required.has("fb"), "沒選 Facebook：藏著、不必填");
  assert.deepEqual(F.validateAll(e, { pick: "Email" }, false), {});
  e = F.evaluate([PICK, HID], { pick: "Facebook" });
  assert.ok(e.visible("fb") && e.required.has("fb"), "選了 Facebook：出現，而且必填");
  assert.ok(F.validateAll(e, { pick: "Facebook" }, false).fb, "沒填就擋");
  // 沒有任何規則顯示它：一直藏著，勾了必填也不會擋送出
  e = F.evaluate([Object.assign({}, PICK, { logic: [] }), HID], {});
  assert.deepEqual(F.validateAll(e, {}, false), {});
  // 編輯器：藏起來的題「必填」那一顆是開的、沒有被鎖住；說明講的是新的規矩
  const h = F.blockHTML(HID, [PICK, HID], { canEdit: true, en: true });
  assert.match(h, /name="required" checked/);
  assert.match(h, /it only counts once the question shows/);
  assert.doesNotMatch(h, /cannot be Required by itself/);
  const css = readFileSync(new URL("../shared/forms.js", import.meta.url), "utf8");
  assert.doesNotMatch(css, /input\[name=hidden\]:checked\) \.fx-sw-req/, "不再把「必填」那一顆變灰");
  // 三個編輯器存題目的地方都走 wireRequired：藏起來的題送 false，設定裡帶著 req
  assert.equal(F.wireRequired(HID), false);
  for (const [file, re] of [["../admin/src/data.js", /required: F\.wireRequired\(q\)/g], ["../admin/records/src/ui.js", /required: F\.wireRequired\(n\)/g], ["../admin/team-forms/src/data.js", /required: F\.wireRequired\(n\)/g]])
    assert.ok((readFileSync(new URL(file, import.meta.url), "utf8").match(re) || []).length >= 1, file);
  assert.doesNotMatch(readFileSync(new URL("../admin/src/data.js", import.meta.url), "utf8"), /required: !!q\.required/);
  // 放出來（不藏了）：必填回到 required 那一欄，config.req 不留
  assert.equal(F.normalize({ id: "x", type: "short", label: "x", config: { req: true } }).required, false, "沒藏起來的題不認 config.req");
});

// ── 個人連結頁：題目的格子就是名單上那一格 ─────────────────────────────
const SERVER = {
  person: { name_zh: "王小明", name_en: "", school: "" },
  profile: { story: { nickname: "小明", hometown: "花蓮" } },
  contacts: { email: "a@b.co" },
  need_adult: false,
  sets: [{ id: "s1", title: "更多關於你", for_labels: ["everyone"], questions: [NAME, PLAIN, { id: "q-mail", key: "mail", type: "email", label: "Email", config: { to: "contacts.email" } }] }],
};

test("打開的時候，連到名單的格子顯示名單上現在的值（不是以前存在故事裡的字）", () => {
  const s = P.fromServer(SERVER);
  assert.deepEqual(s.answers["q-name"], [["王小明", ""]]);
  assert.equal(s.answers["q-mail"], "a@b.co");
  assert.equal(s.answers["q-plain"], "花蓮");
  assert.deepEqual(P.linkedBoxes(s).map(l => l.path), ["name_zh", "name_en", "contacts.email"]);
});

test("存的時候：格子的字寫進名單那一格，連出去的格子不再存進故事；沒連的題照舊存故事", () => {
  const s = P.fromServer(SERVER);
  const root = { querySelector: sel => {
    const hit = id => sel.includes(id);
    if (sel.startsWith("[data-fx=")) return (hit("q-name") || hit("q-mail")) ? {} : null;
    if (sel.startsWith("[data-fxgrid=")) return { querySelectorAll: () => [{ querySelectorAll: () => [{ value: "王大明" }, { value: " Paul Wang " }] }] };
    if (hit("q-mail")) return { value: "new@b.co" };
    return null;
  } };
  const s2 = P.readSet(root, s);
  assert.equal(s2.name_zh, "王大明"); assert.equal(s2.name_en, "Paul Wang"); assert.equal(s2.contacts.email, "new@b.co");
  const p = P.toPayload(s2, {});
  assert.equal(p.name_zh, "王大明"); assert.equal(p.name_en, "Paul Wang"); assert.equal(p.contacts.email, "new@b.co");
  assert.equal("nickname" in p.story, false, "整題都連到名單：故事裡不送這個鍵，以前寫的留著不動");
  assert.equal("mail" in p.story, false);
  assert.equal(p.story.hometown, "花蓮");
});

test("名字兩格搬進題目之後，「關於我」不再畫名字；沒有題目連到名字的人照舊在「關於我」填", () => {
  const linked = P.fromServer(SERVER);
  assert.equal(P.isLinked(linked, "name_zh") && P.isLinked(linked, "name_en"), true);
  const plain = P.fromServer(Object.assign({}, SERVER, { sets: [{ id: "s1", title: "t", for_labels: ["everyone"], questions: [PLAIN] }] }));
  assert.equal(P.isLinked(plain, "name_zh"), false);
});

test("名字一格都沒填：錯誤掛在那一題上（「關於我」已經沒有名字那一格可以標）", () => {
  const s = P.fromServer(Object.assign({}, SERVER, { person: { name_zh: "", name_en: "" } }));
  const v = P.validate(s, null, false);
  assert.equal(v.ok, false);
  assert.equal("name_en" in v.errors, false);
  assert.match(v.errors["ans.q-name"], /^fx:/);
});
