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
  // NAME 是以前存的「整題必填」：讀進來第一格算必填（2026-12-11 稍晚起必填在每一格上），所以第一格多一個星號。
  assert.match(html, /aria-required="true"[^>]*placeholder="中文 \*"[^>]*aria-label="中文（必填）"/);
  assert.match(html, /placeholder="English"[^>]*aria-label="English"/, "第二格不是必填");
  assert.doesNotMatch(html, /data-fxaddrow/, "沒有勾「可以加好幾筆」就沒有那一顆");
  const text = F.toText(NAME, [["王小明", "Paul Wang"]]);
  assert.equal(text, "中文：王小明｜English：Paul Wang");
  assert.deepEqual(F.fromText(NAME, text), [["王小明", "Paul Wang"]]);
  assert.deepEqual(F.fromText(NAME, "English：Paul Wang"), [["", "Paul Wang"]], "只填了第二格也讀得回第二格");
  assert.deepEqual(F.fromText(NAME, "Amy"), [["Amy", ""]], "加第二格以前存的舊答案放在第一格");
});

test("必填的好幾格：以前整題必填的，第一格算必填；沒有任何一格必填而規則要它必填，至少填一格；整題超過 500 字請他精簡", () => {
  assert.equal(F.validate(NAME, [["", " "]], false, true), "中文：這一格要填。");
  assert.equal(F.validate(NAME, [["", "Paul"]], false, true), "中文：這一格要填。", "以前這樣過得了，現在第一格必填");
  assert.equal(F.validate(NAME, [["王小明", ""]], false, true), "");
  const loose = { id: "q-loose", type: "short", label: "x", required: false, config: { placeholder: "a", extra: [{ placeholder: "b" }] } };
  assert.equal(F.validate(loose, [["", ""]], false, true), "這一題要填。", "規則把它變成必填：至少填一格");
  assert.equal(F.validate(loose, [["", "y"]], false, true), "");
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
  assert.match(boxes, /name="boxop"[^>]*data-fx-redraw="1"/, "加一格、拿掉、往前往後移都寫在這一格，交給後台存一次、重畫一次（2026-12-11 稍晚，不再從樣板抄）");
  assert.doesNotMatch(boxes, /data-fx-boxtpl/);
  assert.match(pop, /name="repeat"[\s\S]*?gets a “\+ Add another” button/);
  const full = Object.assign({}, NAME, { config: { extra: [{}, {}, {}, {}] } });
  assert.match(F.blockHTML(full, [full], { canEdit: true }), /data-fx-local="box-add"[^>]* disabled/, "五格滿了那一顆按不下去");
  // 2026-12-11 稍晚：每一種會收答案的題都可以再加一格（每一格有自己的種類）；不收答案的區塊沒有。
  assert.match(F.blockHTML({ id: "e", type: "email", label: "Email" }, [], { canEdit: true }), /data-fx-local="box-add"/);
  assert.doesNotMatch(F.blockHTML({ id: "h", type: "heading", label: "x" }, [], { canEdit: true }), /data-fx-local="box-add"/, "小標題沒有答案格");
});

test("編輯器：Email、電話、數字、日期的格子跟「寫回名單」排同一行，說明在下面一行", () => {
  for (const type of ["email", "phone", "number", "date"]) {
    const h = F.blockHTML({ id: "q", type, label: "x" }, [], { canEdit: true, links: F.PERSON_LINKS });
    assert.match(h, /<div class="fx-brow fx-brow1"><div class="fx-afield">[\s\S]*?<\/div><label class="fx-to">/, type);
    assert.equal((h.match(/class="fx-to"/g) || []).length, 1, type + "：寫回名單只畫一次");
  }
  assert.match(F.blockHTML({ id: "q", type: "email", label: "x" }, [], { canEdit: true, links: F.PERSON_LINKS }), /<\/label><\/div><p class="fx-anote">/);
  assert.equal((F.blockHTML({ id: "q", type: "long", label: "x" }, [], { canEdit: true, links: F.PERSON_LINKS }).match(/class="fx-to"/g) || []).length, 1, "長答也只畫一次");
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
    // 一筆裡的格子是一格一格讀的（[data-fxbox="0"]、[data-fxbox="1"]…，2026-12-11 稍晚每一格有自己的種類之後）。
    if (sel.startsWith("[data-fxgrid=")) return { querySelectorAll: () => [{ querySelectorAll: bsel => { const all = [{ value: "王大明" }, { value: " Paul Wang " }], m = /data-fxbox="(\d+)"/.exec(bsel); return m ? [all[+m[1]]] : all; } }] };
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

// ── 每一格有自己的種類（2026-12-11 稍晚）──
// Paul：「the 6 dot thing shouldn't be on the text box. Instead, it should be on the answer boxes… We can change answer boxes to different type.
//        It can be a short answer, it can be a multiple choices, it can be a drop down, it can be a scale, anything… if I want to change one, I gotta change all 4 boxes」
// 問過要做到哪幾種，他回「全部十五種」：會收答案的十二種都可以當一格（小標題、說明、換頁不收答案，不是格子）。
const MIX = { id: "mx", type: "short", label: "About you", config: { placeholder: "Name", repeat: true, extra: [
  { placeholder: "Languages", kind: "multi", options: ["中文", "English"], other: true },
  { placeholder: "Agree", kind: "consent" },
  { placeholder: "CV", kind: "file", accept: "pdf" },
  { placeholder: "Bio", kind: "long" }] } };
// 一題最多五格（BOX_MAX），下拉另外一題測。
const DD = { id: "dd", type: "short", label: "Shirt", config: { placeholder: "Name", repeat: true, extra: [{ placeholder: "Size", kind: "dropdown", options: ["S", "M"] }] } };

test("每一格自己的種類：十二種收答案的都可以；有長答、多選、檔案那種格子的題存成長答（資料庫的字數上限才夠）", () => {
  assert.deepEqual(F.BOX_KINDS, ["short", "long", "email", "phone", "number", "date", "single", "multi", "dropdown", "scale", "consent", "file"]);
  const n = F.normalize(MIX);
  assert.equal(n.type, "long");
  assert.deepEqual(F.boxesOf(n).map(b => b.kind), ["short", "multi", "consent", "file", "long"]);
  assert.deepEqual(F.boxesOf(n)[1].options, ["中文", "English"]);
  assert.equal(F.normalize({ id: "a", type: "short", config: { extra: [{ placeholder: "x", kind: "dropdown", options: ["a"] }] } }).type, "short", "只有短的格子就還是短答");
  assert.equal(F.normalize({ id: "a", type: "short", config: { extra: [{ placeholder: "x", kind: "heading" }] } }).config.extra[0].kind, undefined, "不收答案的種類不是格子，當短答");
  // 第一格的種類在 config.box
  const first = F.normalize({ id: "b", type: "short", config: { box: { kind: "scale", scale_min: 1, scale_max: 7 }, extra: [{ placeholder: "why" }] } });
  assert.equal(F.boxesOf(first)[0].kind, "scale"); assert.equal(F.boxesOf(first)[0].scale_max, 7);
  // 只有一格、也不能加好幾筆：box 與 extra 都整理掉
  assert.equal(F.normalize({ id: "c", type: "email", config: { box: { kind: "scale" } } }).config.box, undefined);
});

test("每一格自己的種類：連到「學校：哪一種」與年份的格子，種類照舊跟著名單走", () => {
  const q = { id: "s", type: "short", config: { placeholder: "校名", to: "school.name", repeat: true, extra: [{ placeholder: "哪一種", to: "school.level", kind: "long" }, { placeholder: "入學", to: "school.from", kind: "multi" }] } };
  const bs = F.boxesOf(F.normalize(q));
  assert.deepEqual(bs.map(F.cellKind), ["short", "lv", "yr"]);
  const h = F.blockHTML(q, [q], { canEdit: true, en: true, links: F.PERSON_LINKS });
  assert.equal((h.match(/name="xkind"/g) || []).length, 0, "這兩格沒有換種類的選單");
  assert.match(h, /school kind or\s+a year/);
});

test("每一格自己的種類：存成一段字、讀回來一樣；長答的換行、多選的好幾個、同意、檔案的路徑都在", () => {
  const rows = [["Amy", "中文；English", "yes", "f1/u1/mx-1.pdf", "第一行\n第二行"], ["Ben", "", "", "", "再一行"]];
  const text = F.toText(MIX, rows);
  assert.equal(text, "Name：Amy｜Languages：中文；English｜Agree：yes｜CV：f1/u1/mx-1.pdf｜Bio：第一行↵第二行\nName：Ben｜Bio：再一行");
  assert.deepEqual(F.fromText(MIX, text), rows);
  const cells = F.gridCells(MIX, text);
  assert.equal(cells.length, 2);
  assert.deepEqual(cells[0].map(c => c.kind), ["short", "multi", "consent", "file", "long"]);
  assert.equal(cells[0][4].v, "第一行\n第二行");
  assert.deepEqual(cells[1].map(c => c.label), ["Name", "Bio"], "空的格子不列");
  assert.equal(F.gridCells({ id: "p", type: "short" }, "x"), null, "只有一格的題不拆");
});

test("每一格自己的種類：檢查照那一格的種類（選項外的、沒勾的同意），錯誤訊息講是哪一格", () => {
  const ok = [["Amy", "中文；自己打的", "yes", "", ""]];
  assert.equal(F.validate(MIX, ok, true), "", "多選開了「其他」，自己打的也收");
  assert.match(F.validate(DD, [["Amy", "XL"]], true), /^Size: /);
  assert.equal(F.validate(DD, [["Amy", "M"]], true), "");
  assert.match(F.validate(MIX, [["Amy", "", "no", "", ""]], true), /^Agree: /);
  const strict = JSON.parse(JSON.stringify(MIX)); delete strict.config.extra[0].other;
  assert.match(F.validate(strict, [["Amy", "中文；法文", "", "", ""]], false), /^Languages：/);
  assert.equal(F.validate(Object.assign({}, MIX, { required: true }), [["", "", "", "", ""]], true), "Name: this box is required.", "以前整題必填，現在是第一格");
});

test("每一格自己的種類：填的人看到的——每一格畫成它那一種，名字是 fx-題目-r筆-b格", () => {
  const h = F.questionHTML(MIX, [["", "", "", "", ""]], { en: true });
  assert.match(h, /type="checkbox"[^>]*name="fx-mx-r0-b1"[^>]*data-fxbox="1"/, "多選");
  assert.match(h, /data-fxother="mx"[^>]*data-fxbother="1"/, "「其他」那一格");
  assert.match(h, /type="checkbox"[^>]*data-fxbox="2"/, "同意");
  assert.match(h, /type="file"[^>]*data-fxupbox="3"/, "檔案");
  assert.match(h, /<textarea[^>]*data-fxbox="4"/, "長答");
  assert.match(F.questionHTML(DD, [["", ""]], { en: true }), /<select[^>]*data-fxbox="1"[^>]*class="fx-gsel"/, "下拉");
  assert.match(h, /class="fx-clab"[^>]*>Languages</, "那一格的名字印在上面");
  assert.match(h, /class="fx-grow fx-gblk"/);
  // 只有短的格子：排法跟以前一樣（一行）
  assert.doesNotMatch(F.questionHTML(NAME, [["", ""]], {}), /fx-gblk/);
});

test("編輯器：好幾格的題，每一格左邊有自己的六個點（換種類、移動、拿掉），整題的設定在題目左邊那一張", () => {
  const h = F.blockHTML(MIX, [MIX], { canEdit: true, en: true, index: 0, count: 1 });
  const gut = h.slice(h.indexOf('class="fx-gut"'), h.indexOf('class="fx-body"')), body = h.slice(h.indexOf('class="fx-body"'));
  assert.match(gut, /<details class="fx-dots">\s*<summary class="fx-grip" draggable="true" data-fx-drag="mx"/, "整題的六個點拖得動");
  assert.match(gut, /Whole question/);
  // 2026-12-11 稍晚：好幾格的題，必填在每一格自己的選單裡（第一格 need、後面的 xneed），整題那一張沒有。
  assert.doesNotMatch(gut, /name="required"/, "整題那一張沒有必填");
  assert.match(body, /Box 1: Short answer[\s\S]*?name="need"/);
  assert.equal((body.match(/name="xneed"/g) || []).length, 3, "同意那一格沒有必填（要勾才算有答，必填就是要他勾）");
  for (const k of ['data-fx-local="box-add"', 'name="repeat"', 'data-act="fx-del"', 'data-act="fx-dup"', 'name="hidden"', 'data-act="fx-add-rule"']) assert.ok(gut.includes(k), "整題那一張有 " + k);
  assert.doesNotMatch(gut, /name="type"/, "換種類不在整題那一張");
  assert.equal((body.match(/class="fx-dots fx-idots fx-bdots"/g) || []).length, 5, "五格各一張");
  assert.match(body, /Box 1: Short answer[\s\S]*?<select name="type"[^>]*data-fx-redraw="1"/);
  assert.equal((body.match(/<select name="xkind"[^>]*data-fx-redraw="1"/g) || []).length, 4);
  assert.match(body, /Box 2: Checkboxes[\s\S]*?name="xother" checked/);
  assert.match(body, /Box 4: File upload[\s\S]*?name="xaccept"[\s\S]*?name="xmaxmb"/);
  assert.match(body, /data-op="up:1"[\s\S]*?data-op="down:1"[\s\S]*?data-op="del:1"/);
  assert.match(body, /data-fx-xopts="1" data-name="xopt"[\s\S]*?name="xopt" value="中文"/, "那一格自己的選項");
  assert.doesNotMatch(body, /draggable="true"/, "格子的六個點不拖（拖是整題的事）");
  // 能當格子的種類：呼叫的人給的題型裡收答案的那幾種。名單與團隊表單沒有檔案上傳，選單裡就沒有。
  const noFile = F.blockHTML(MIX, [MIX], { canEdit: true, en: true, types: F.ALL_TYPES.filter(t => t !== "file") });
  const sel = noFile.slice(noFile.indexOf('name="xkind"')); const one = sel.slice(0, sel.indexOf("</select>"));
  assert.doesNotMatch(one, /value="file"|value="heading"|value="text"|value="page"/);
  assert.match(F.blockHTML(MIX, [MIX], { canEdit: true, en: true }).split('name="xkind"')[1].split("</select>")[0], /value="file"/);
  assert.doesNotMatch(F.blockHTML(MIX, [MIX], { canEdit: true, en: true }).split('name="xkind"')[1].split("</select>")[0], /value="heading"/);
});

test("題目範本：好幾格的題存成範本，每一格的種類與選項留著，只拿掉「寫回名單」", () => {
  const q = { id: "t", type: "short", label: "x", config: { placeholder: "a", to: "name_zh", extra: [{ placeholder: "b", to: "name_en", kind: "single", options: ["1", "2"] }] } };
  const out = F.tplBlocks({ items: [q] }, F.ALL_TYPES, false)[0];
  assert.equal(out.config.to, undefined);
  assert.deepEqual(out.config.extra, [{ placeholder: "b", kind: "single", options: ["1", "2"] }]);
  // 這一種表單不收檔案上傳（名單、團隊表單）：範本裡的檔案格加進來變成短答，別的格子不動
  const noFile = F.tplBlocks({ items: [MIX] }, F.ALL_TYPES.filter(t => t !== "file"), false)[0];
  assert.deepEqual(noFile.config.extra.map(b => b.kind || "short"), ["multi", "consent", "short", "long"]);
  assert.equal(noFile.config.extra[2].placeholder, "CV");
});

// 2026-12-11 稍晚（Paul：「answer boxes, I need to have them to be able to be required… there could be a situation where we were asking one question
// and there are 4 different answers, and maybe one answer is required and the other 3 isn't」「I gotta be able to edit that dropdown」）。
const FOUR = { id: "q4", type: "short", label: "念過的學校", required: false, config: { repeat: true, placeholder: "校名", to: "school.name", box: { need: true },
  extra: [{ placeholder: "哪一種學校", to: "school.level", lvl: ["", "高中職", "大學", ""], lvoff: ["other"] }, { placeholder: "入學年", to: "school.from" }, { placeholder: "畢業年", to: "school.to", need: true }] } };

test("★ 必填在每一格上：題目的必填就是「至少一格必填」；以前整題必填的讀進來第一格必填", () => {
  const q = F.normalize(FOUR);
  assert.equal(q.required, true, "有格子必填，整題就算必填（資料庫那一端的必填檢查照舊）");
  assert.deepEqual(F.boxNeeds(q), [true, false, false, true]);
  const none = F.normalize({ id: "n", type: "short", label: "x", required: false, config: { placeholder: "a", extra: [{ placeholder: "b" }] } });
  assert.equal(none.required, false); assert.deepEqual(F.boxNeeds(none), [false, false]);
  const old = F.normalize({ id: "o", type: "short", label: "x", required: true, config: { placeholder: "a", extra: [{ placeholder: "b" }] } });
  assert.deepEqual(F.boxNeeds(old), [true, false], "以前的整題必填：第一格");
  const hid = F.normalize({ id: "h", type: "short", label: "x", required: false, config: { hidden: true, req: true, placeholder: "a", extra: [{ placeholder: "b" }] } });
  assert.deepEqual(F.boxNeeds(hid), [true, false], "藏起來的題（必填記在 config.req）也一樣");
  assert.deepEqual(F.boxNeeds({ id: "p", type: "short", label: "x", required: true, config: {} }), [], "一格的題沒有格子的必填，照舊是題目的必填");
});

test("★ 必填的格子：第一筆要填；他加了、開始填的那一筆也要填；加了沒填的那一筆不算；錯的那一句講是哪一格", () => {
  assert.equal(F.validate(FOUR, [["花蓮高中", "high", "", "2018"]], false, true), "");
  assert.equal(F.validate(FOUR, [["", "", "", ""]], false, true), "校名：這一格要填。");
  assert.equal(F.validate(FOUR, [["花蓮高中", "", "", ""]], false, true), "畢業年：這一格要填。");
  assert.equal(F.validate(FOUR, [["花蓮高中", "", "", "2018"], ["", "", "", ""]], false, true), "", "多加的那一筆是空的：不算");
  assert.equal(F.validate(FOUR, [["花蓮高中", "", "", "2018"], ["UW", "", "", ""]], false, true), "畢業年：這一格要填。", "開始填的那一筆，必填格也要填");
  assert.equal(F.validate(FOUR, [["", "", "", ""]], true, true), "校名: this box is required.");
  const longName = { id: "l", type: "short", label: "x", config: { placeholder: "縣市+學校名稱，例如臺北市立第一女子高級中學或國立花蓮高級中學", box: { need: true }, extra: [{ placeholder: "b" }] } };
  assert.match(F.validate(longName, [["", "x"]], false, true), /^縣市\+學校名稱，例如臺北市立第一女子高級中學或國…：這一格要填。$/, "名字太長的截短");
  assert.equal(F.validate({ id: "u", type: "short", label: "x", config: { extra: [{ placeholder: "", need: true }] } }, [["", ""]], false, true), "第 2 格：這一格要填。", "沒有名字的格子叫第幾格");
});

test("★ 每一格自己的字數與數字範圍", () => {
  const q = { id: "m", type: "short", label: "x", config: { placeholder: "代號", box: { max_len: 3 }, extra: [{ placeholder: "年紀", kind: "number", min: 15, max: 99 }] } };
  assert.equal(F.normalize(q).config.box.max_len, 3);
  assert.match(F.validate(q, [["abcd", ""]], false, false), /^代號：/);
  assert.equal(F.validate(q, [["abc", "20"]], false, false), "");
  assert.match(F.validate(q, [["abc", "12"]], false, false), /^年紀：/);
});

test("★ 填的人看到：必填的格子提示字後面一個星號、讀螢幕的人聽到必填；有格子自己標必填的題，題目後面不再寫「必填」", () => {
  const h = F.questionHTML(FOUR, [["", "", "", ""]], {});
  assert.match(h, /aria-required="true"[^>]*placeholder="校名 \*"[^>]*aria-label="校名（必填）"/);
  assert.match(h, /placeholder="入學年"[^>]*aria-label="入學年"/, "不是必填的沒有星號");
  assert.match(h, /placeholder="畢業年 \*"/);
  assert.doesNotMatch(h, /class="fx-req"/, "題目後面沒有「必填」");
  assert.match(F.questionHTML(NAME_ONE(), "", {}), /class="fx-req"/, "一格的題照舊在題目後面寫必填");
  // 「學校：哪一種」的選單：改過的名字、關掉的不列；他存過的值就算關掉了也留著。
  assert.match(h, /<select[^>]*class="fx-lv"[^>]*><option value="">哪一種學校<\/option><option value="middle">國中<\/option><option value="high">高中職<\/option><option value="university">大學<\/option><\/select>/);
  assert.match(F.questionHTML(FOUR, [["x", "other", "", "2018"]], {}), /<option value="other" selected>其他<\/option>/);
  assert.deepEqual(F.lvChoices({}, true, "").map(x => x.label), ["Middle school", "High school", "University", "Other"]);
  assert.equal(F.validate(FOUR, [["x", "other", "", "2018"]], false, true), "", "關掉的那一個，以前存的照樣收（名單上存的就是那個代號）");
});
function NAME_ONE() { return { id: "one", type: "short", label: "名字", required: true, config: {} }; }

test("★ 「學校：哪一種」的名字與關掉的：整理成固定的樣子；四個都關掉等於沒關", () => {
  const c = F.normalize(FOUR).config.extra[0];
  assert.deepEqual([c.lvl, c.lvoff], [["", "高中職", "大學", ""], ["other"]]);
  const all = F.normalize({ id: "z", type: "short", label: "x", config: { placeholder: "a", extra: [{ placeholder: "k", to: "school.level", lvl: ["", "", "", ""], lvoff: ["middle", "high", "university", "other", "bogus"] }] } }).config.extra[0];
  assert.equal(all.lvl, undefined, "名字都空著就不存"); assert.equal(all.lvoff, undefined, "全部關掉不行（填的人會沒得選）");
});

test("★ 編輯器：每一格的選單是「換種類、必填、這一種的設定、移動與拿掉」；整題那一張沒有必填；一格的題照舊一張", () => {
  const h = F.blockHTML(FOUR, [FOUR], { canEdit: true, en: true, links: F.PERSON_LINKS, index: 0, count: 1 });
  const gut = h.slice(h.indexOf('class="fx-gut"'), h.indexOf('class="fx-body"')), body = h.slice(h.indexOf('class="fx-body"'));
  assert.doesNotMatch(gut, /name="required"/);
  assert.match(body, /Box 1: Short answer[\s\S]*?<input type="checkbox" name="need" checked/, "第一格必填勾著");
  assert.match(body, /Box 4: Year[\s\S]*?<input type="checkbox" name="xneed" checked/, "第四格必填勾著");
  assert.match(body, /Box 2: Dropdown[\s\S]*?<input type="checkbox" name="xneed"(?! checked)/);
  assert.match(body, /data-fx-lved="x">[\s\S]*?name="xlvon" value="other"(?! checked)[\s\S]*?name="xlvl" class="fx-lvin" value=""/, "關掉的那一個沒勾");
  assert.match(body, /name="xlvl" class="fx-lvin" value="高中職" placeholder="High school"/);
  const plain = { id: "x", type: "short", label: "x", config: { placeholder: "a", extra: [{ placeholder: "b" }, { placeholder: "c", kind: "number" }] } };
  const pb = F.blockHTML(plain, [plain], { canEdit: true, en: true });
  assert.match(pb, /Box 2: Short answer[\s\S]*?name="xminlen"[\s\S]*?name="xmaxlen"/, "短答的格子有字數");
  assert.match(pb, /Box 3: Number[\s\S]*?name="xmin"[\s\S]*?name="xmax"/, "數字的格子有範圍");
  const one = F.blockHTML(NAME_ONE(), [NAME_ONE()], { canEdit: true, en: true });
  assert.match(one, /name="required" checked/, "一格的題：必填照舊在那一張裡");
  assert.doesNotMatch(one, /name="need"|name="xneed"/);
});
