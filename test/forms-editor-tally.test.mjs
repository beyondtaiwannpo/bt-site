// 表單編輯器照 Tally 的樣子重做（2026-12-07 Paul 貼了五張 Tally 的截圖：「renovate the form editor for all site again, I wanna make it
// look like tally form… take away the advanced placeholder… a box and placeholder just live on it… there's 6 dots on the side…
// delete, duplicate, hide, add conditional logic, turn into」，看過計畫回「Yes, build it」）。
// 三個後台（活動報名表、回饋表與個人連結的題目、內部表單）用的是同一支 shared/forms.js，所以改一次三邊都換。
//   1. 一題不再是一張卡：題目直接打在畫布上，答案那一格畫成填的人看到的樣子，提示字直接打在格子裡（沒有「進階」了）。
//   2. 左邊六個點：拖曳換位置，點一下開選單（必填、字數、刪掉、複製、藏起來、加條件邏輯、換成、往上往下）。
//   3. 選項是一顆一顆的（A、B、C），直接改，不是一行一個的文字框。
//   4. 條件邏輯是題目底下自己的一塊，有規則才畫。
//   5. 「藏起來」是新的行為：填的人看不到，除非有一條「顯示」的規則成立。存在那一題的 config.hidden，資料庫沒有動。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../shared/forms.js";

const Q = (id, type, more) => Object.assign({ id, type, label: "題目 " + id, help: "", required: false, options: [], config: {}, logic: [] }, more || {});
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
// readBlock 用的假框：fields 是 name → 那一格，opts 是選項那幾顆（null = 這一題沒有選項那一塊）
const box = (fields, opts) => ({
  querySelector: s => { const m = s.match(/^\[name="(.+)"\]$/); if (m) return fields[m[1]] || null; if (s === "[data-fx-opts]") return opts ? {} : null; return null; },
  querySelectorAll: s => s === '[name="opt"]' ? (opts || []).map(v => ({ value: v })) : [],
});

test("★ 藏起來的題：填的人看不到、不必填、答案不送；有一條「顯示」的規則成立才出現", () => {
  const items = [Q("a", "single", { options: ["要", "不要"], logic: [{ match: "all", when: [{ q: "a", op: "is", v: "要" }], do: "show", target: "b" }] }),
    Q("b", "short", { config: { hidden: true } }), Q("c", "short", { config: { hidden: true }, required: true }), Q("d", "short")];
  let e = F.evaluate(items, {});
  assert.deepEqual([...e.hidden].sort(), ["b", "c"]);
  assert.ok(!e.required.has("c"), "藏起來的題不會變成必填");
  assert.deepEqual(F.validateAll(e, {}, false), {}, "所以也不會擋送出");
  e = F.evaluate(items, { a: "要", b: "有字", c: "偷塞的" });
  assert.ok(e.visible("b"), "規則成立，b 出現");
  assert.ok(!e.visible("c"), "沒有規則顯示 c，它一直藏著");
  assert.deepEqual(F.collect(e, { a: "要", b: "有字", c: "偷塞的" }).map(x => x.id || x.question_id || x.q), F.collect(e, { a: "要", b: "有字" }).map(x => x.id || x.question_id || x.q), "藏著的那一題答案不送");
  assert.ok(F.conditional(items, "c"), "藏起來的題算是被條件影響的題");
});

test("★ 一題畫出來：題目直接打、答案那一格就是提示字、沒有「進階」", () => {
  const items = [Q("a", "short", { config: { placeholder: "line、電話或 Email 都可以" }, required: true }), Q("b", "long")];
  const a = F.blockHTML(items[0], items, { canEdit: true, en: true, index: 0, count: 2 });
  assert.match(a, /data-autosave="q-save" data-id="a" data-fx-blk="a"/, "存檔的框與代號照舊，三個後台不用改讀法");
  assert.match(a, /<textarea name="label" class="fx-ltitle"[^>]*data-fx-grow="1"[^>]*>題目 a<\/textarea>/, "題目是會自己長高的一格，長的題目不會被切掉");
  assert.match(a, /<input name="placeholder" class="fx-abox"[^>]*value="line、電話或 Email 都可以"[^>]*placeholder="Type placeholder text"/);
  assert.doesNotMatch(a, /fx-adv|Advanced|<summary>Logic/);
  assert.match(a, /class="fx-star"/, "必填的那顆星在題目後面");
  const b = F.blockHTML(items[1], items, { canEdit: true, en: false, index: 1, count: 2 });
  assert.match(b, /<textarea name="placeholder" class="fx-abox fx-along"/);
  assert.doesNotMatch(b, /進階/);
  // 每一種題型都畫得出來，而且都有那一格題目
  for (const t of F.TYPES) {
    const h = F.blockHTML(Q("q", t.v, { options: ["x", "y"] }), [Q("q", t.v, { options: ["x", "y"] })], { canEdit: true, en: true });
    assert.match(h, /name="label"/, t.v);
    assert.doesNotMatch(h, /undefined|\[object/, t.v);
  }
});

test("★ 左邊六個點：一張選單，Tally 那幾項都在，動作的代號照舊", () => {
  const items = [Q("a", "short"), Q("b", "short"), Q("c", "single", { options: ["x", "y"] })];
  const h = F.blockHTML(items[1], items, { canEdit: true, en: true, index: 1, count: 3 });
  // 2026-12-11 稍晚：六個點搬到答案那一格的左邊（Paul：「the 6 dot thing shouldn't be on the text box. Instead, it should be on the answer boxes」）。只有一格的題還是同一張選單。
  assert.match(h, /<div class="fx-main"><details class="fx-dots fx-idots">\s*<summary class="fx-grip" draggable="true" data-fx-drag="b"/, "六個點在答案格旁邊，可以拖，也可以點開");
  assert.match(h.slice(h.indexOf('class="fx-gut"'), h.indexOf('class="fx-body"')), /class="fx-gsp"/, "左邊那一欄只剩「＋」，六個點的位置留空");
  assert.doesNotMatch(h.slice(h.indexOf('class="fx-gut"'), h.indexOf('class="fx-body"')), /fx-dots/);
  const pop = h.slice(h.indexOf('class="fx-pop"'), h.indexOf("</details>"));
  const order = ["name=\"required\"", "data-fx-sw=\"min_len\"", "data-fx-sw=\"max_len\"", "data-act=\"fx-del\"", "data-act=\"fx-dup\"", "name=\"hidden\"", "data-act=\"fx-add-rule\"", "data-act=\"fx-up\"", "data-act=\"fx-down\"", "name=\"type\""];
  let at = -1; for (const k of order) { const i = pop.indexOf(k); assert.ok(i > at, "選單裡要有 " + k + "，而且照這個順序"); at = i; }
  for (const w of ["Required", "Min characters", "Max characters", "Delete", "Duplicate", "Hide", "Add conditional logic", "Turn into"]) assert.ok(pop.includes(w), w);
  assert.match(pop, /<select name="type"[^>]*data-fx-redraw="1"/, "換題型要重畫");
  assert.match(pop, /<option value="email">Email<\/option>/);
  assert.match(pop, /name="min_len"[^>]*inputmode="numeric"/);
  assert.match(pop, /name="key"/, "網址帶入的代號收進選單");
  assert.doesNotMatch(F.blockHTML(items[1], items, { canEdit: true, en: true, prefill: false }), /name="key"/, "不用網址帶入的那兩個後台沒有這一格");
  // 旁邊那顆「＋」加在這一題下面
  // 2026-12-11 稍晚：「＋」在畫面上直接開「加一題」那一行（bindLocal 的 openIns），不經過後台重畫。
  assert.match(h, /<button type="button" class="fx-add" data-fx-local="ins" data-at="2"/);
  // 各題型自己的設定也在選單裡
  assert.match(F.blockHTML(items[2], items, { canEdit: true, en: true }), /class="fx-pop"[\s\S]*name="other"/);
  assert.match(F.blockHTML(Q("n", "number"), [], { canEdit: true, en: true }), /class="fx-pop"[\s\S]*name="min"[\s\S]*name="max"/);
  assert.match(F.blockHTML(Q("f", "file"), [], { canEdit: true, en: true }), /class="fx-pop"[\s\S]*name="accept"[\s\S]*name="max_mb"/);
  // 後台自己要放進選單的東西（紀錄那一格「代號」）
  assert.match(F.blockHTML(items[0], items, { canEdit: true, en: true, menu: "<b id=\"mine\">x</b>" }), /class="fx-pop"[\s\S]*<b id="mine">x<\/b>[\s\S]*<\/details>/);
});

test("★ 選項是一顆一顆的，直接改；讀回來照畫面上的順序，空的不算", () => {
  const q = Q("c", "single", { options: ["想預約", "想再想一想"], config: { other: true } });
  const h = F.blockHTML(q, [q], { canEdit: true, en: true });
  assert.doesNotMatch(h, /name="options"/, "不再是一行一個的文字框");
  assert.equal((h.match(/<input name="opt"/g) || []).length, 2);
  assert.match(h, /data-fx-opts="1"/);
  assert.match(h, /<input name="opt" value="想預約"/);
  assert.match(h, /data-fx-local="opt-add"/);
  assert.match(h, /data-fx-local="opt-del"/);
  const back = F.readBlock(box({ label: { value: "題目 c" } }, [" 想預約 ", "", "都不要", "想再想一想"]), q);
  assert.deepEqual(back.options, ["想預約", "都不要", "想再想一想"]);
  assert.equal(back.config.other, true, "選單沒畫出來的設定照舊留著");
  // 一顆都沒有也讀得出來（存的時候後台會擋「至少兩個選項」）
  assert.deepEqual(F.readBlock(box({}, []), q).options, []);
  // 沒有選項那一塊的題，選項不動
  assert.deepEqual(F.readBlock(box({}, null), q).options, ["想預約", "想再想一想"]);
});

test("★ 讀回一題：藏起來寫進 config.hidden，藏起來的題的必填存在 config.req；換題型不會把它放出來；題目裡的換行變空白", () => {
  const q = Q("a", "short", { required: true, config: { placeholder: "舊的" } });
  let b = F.readBlock(box({ label: { value: "第一行\n 第二行 " }, required: { type: "checkbox", checked: true }, hidden: { type: "checkbox", checked: true }, placeholder: { value: "" }, min_len: { value: "3" }, max_len: { value: "" } }, null), q);
  assert.equal(b.label, "第一行 第二行");
  assert.equal(b.config.hidden, true);
  // 2026-12-11（Paul：「once it show up, it should be required. But if it's hide, then it's not required」）：藏起來的題可以必填。
  // 伺服器會擋沒有規則的必填題，藏起來的題可能一直看不到，所以 required 那一欄送 false，必填記在 config.req；讀進來（normalize）併回 required。
  assert.equal(b.config.req, true); assert.equal(b.required, true, "編輯器裡那一顆是開的，出現了就必填");
  assert.equal(F.wireRequired(b), false, "送給資料庫的那一欄是 false");
  assert.equal(F.wireRequired(Q("z", "short", { required: true })), true, "沒藏起來的題照舊");
  assert.equal(b.config.placeholder, undefined);
  assert.equal(b.config.min_len, 3);
  b = F.readBlock(box({ hidden: { type: "checkbox", checked: false }, required: { type: "checkbox", checked: true } }, null), Q("a", "short", { config: { hidden: true } }));
  assert.equal(b.config.hidden, undefined); assert.equal(b.required, true);
  b = F.readBlock(box({ type: { value: "long" }, hidden: { type: "checkbox", checked: true } }, null), Q("a", "short", { config: { hidden: true, placeholder: "x" } }));
  assert.equal(b.type, "long"); assert.equal(b.config.hidden, true); assert.equal(b.config.placeholder, undefined, "題型自己的設定照舊清掉");
  // 一段說明可以換行
  assert.equal(F.readBlock(box({ label: { value: "第一行\n第二行" } }, null), Q("t", "text")).label, "第一行\n第二行");
});

test("★ 條件邏輯是題目底下自己的一塊：有規則才畫，一條規則讀回來還是一條", () => {
  const items = [Q("a", "single", { options: ["x", "y"] }), Q("b", "short")];
  const none = F.blockHTML(items[0], items, { canEdit: true, en: true });
  assert.doesNotMatch(none, /class="fx-logic"/, "沒有規則就不畫那一塊（要加從六個點的選單）");
  const withRule = Object.assign({}, items[0], { logic: [{ match: "all", when: [{ q: "a", op: "is", v: "x" }], do: "show", target: "b" }] });
  const h = F.blockHTML(withRule, [withRule, items[1]], { canEdit: true, en: true });
  // 2026-12-11：那一塊可以收起來（<details>），預設收著，收著的時候看得到一句話講這條規則做什麼。
  assert.match(h, /<details class="fx-fold fx-logic" data-fx-fold="lg:a" data-fx-lg="a">/, "預設收著");
  assert.match(h, /<summary class="fx-fsum">[\s\S]*Conditional logic[\s\S]*When “[^”]*” is x, then show “[^”]*”/);
  assert.match(F.blockHTML(withRule, [withRule, items[1]], { canEdit: true, en: true, logicOpen: true }), /<details class="fx-fold fx-logic" data-fx-fold="lg:a" data-fx-lg="a" open>/, "剛加規則的那一題是開的");
  const bad = Object.assign({}, items[0], { logic: [{ match: "all", when: [{ q: "a", op: "is", v: "x" }], do: "show", target: "gone" }] });
  assert.match(F.blockHTML(bad, [bad, items[1]], { canEdit: true, en: true }), /<details class="fx-fold fx-logic" data-fx-fold="lg:a" data-fx-lg="a" open>/, "有一條規則壞掉就一定開著");
  assert.equal((h.match(/class="fx-rule" data-rule=/g) || []).length, 1);
  assert.match(h, /<b class="fx-rlab">When<\/b>/); assert.match(h, /<b class="fx-rlab">Then<\/b>/);
  assert.match(h, /name="lg-0-match"/, "「全部成立／任一個成立」那一格照舊讀得到");
  assert.match(h, /data-act="fx-add-rule"[^>]*>\+ Add a rule/, "已經有規則的時候，下面可以再加一條");
});

test("★ 唯讀、有人填過、換頁", () => {
  const items = [Q("a", "single", { options: ["x", "y"], required: true }), Q("p", "page", { label: "第二頁" }), Q("b", "short", { config: { hidden: true } })];
  const ro = F.canvasHTML(items, { canEdit: false, en: true });
  assert.doesNotMatch(ro, /fx-gut|fx-dots|data-act="fx-|data-fx-local/, "看的人沒有六個點、沒有任何按鈕");
  assert.match(ro, /class="fx-blk[^"]*fx-isreq/, "但看得出哪一題必填");
  assert.match(ro, /class="fx-blk[^"]*fx-ishid/, "也看得出哪一題藏起來了");
  assert.doesNotMatch(ro.replace(/<[^>]+ disabled[^>]*>/g, ""), /<(input|textarea|select)\b/, "每一格都是 disabled");
  const locked = F.canvasHTML(items, { canEdit: true, en: true, lockedIds: new Set(["a"]) });
  const a = locked.slice(locked.indexOf('data-fx-blk="a"'), locked.indexOf('data-fx-blk="p"'));
  assert.doesNotMatch(a, /data-act="fx-del"/); assert.match(a, /<select name="type"[^>]* disabled/); assert.match(a, /Someone has answered/);
  const h = F.canvasHTML(items, { canEdit: true, en: true });
  assert.match(h, /class="fx-pgline"[^>]*>Page 2</, "換頁那一塊寫的是它開始的那一頁");
  assert.match(h, /data-fx-slash/);
});

test("★ 後台三邊：紀錄的「代號」那一格進選單；樣式裡沒有舊的那幾塊", () => {
  assert.match(read("admin/records/src/ui.js"), /menu: q => keyBox\(q\)/);
  assert.doesNotMatch(read("admin/records/src/ui.js"), /hint: q => keyBox\(q\) \+/);
  for (const k of [".fx-pop{", ".fx-gut{", ".fx-abox", ".fx-oed", ".fx-star{"]) assert.ok(F.EDITOR_CSS.includes(k), k);
  for (const k of [".fx-adv", ".fx-btop", ".fx-tools{"]) assert.ok(!F.EDITOR_CSS.includes(k), k);
  assert.match(read("shared/forms.js"), /data-fx-local/);
});

// 2026-12-07 Paul 看著預覽：「預覽可以整頁嗎」「預覽：這是填的人看到的樣子…這句拿掉」。
test("★ 預覽是整頁的一塊，上面只有「回去編輯」，沒有那一句說明", () => {
  const h = F.previewHTML(true, "zh-Hant");
  assert.match(h, /^<div class="fx-pvpage"/);
  assert.match(h, /<button type="button" class="fx-pvback" data-act="fx-mode" data-v="edit">← Back to editing<\/button>/);
  assert.match(h, /<div class="fx-pvbox" id="fx-pv" lang="zh-Hant"><\/div>/);
  assert.match(F.previewHTML(false), /← 回去編輯/);
  assert.ok(F.EDITOR_CSS.includes(".fx-pvpage{position:fixed;inset:0"), "蓋滿整個視窗");
  assert.ok(F.EDITOR_CSS.includes("#bt-root:has(.fx-pvpage){z-index:100}"), "蓋過最上面那一條與側欄");
  const src = read("shared/forms.js");
  assert.doesNotMatch(src, /按送出不會真的送出|Submit does not send anything/);
  assert.doesNotMatch(src, /class="fx-pv"/);
  for (const f of ["admin/src/ui.js", "admin/team-forms/src/ui.js", "admin/records/src/ui.js"]) {
    assert.match(read(f), /F\.previewHTML\(/, f);
    assert.doesNotMatch(read(f), /class="fx-pv"|class="fx-pvbox"/, f);
  }
  assert.doesNotMatch(read("admin/team-forms/src/strings.js"), /ed\.previewNote/);
});

// 2026-12-11（Paul：「in editor, how do I know which answers box is multiple choices… in preview it shows up as multiple choices… but in the form editor, I couldn't really see」
// 「whenever I press add on any of the question, it just shows up below the question that I press plus, which is kind of hard to see」）。
test("編輯器：選單與年份的格子看得出來；題目左邊的「＋」把選單開在那一顆旁邊", () => {
  assert.deepEqual(["school.level", "school.from", "work.to", "school.name", "contacts.facebook", ""].map(F.boxKind), ["lv", "yr", "yr", "", "", ""]);
  const sch = Object.assign(F.presetBlock("schools", false), { id: "s1" });
  const h = F.blockHTML(sch, [sch], { canEdit: true, en: false, links: F.PERSON_LINKS, index: 0, count: 1 });
  assert.equal((h.match(/data-fx-glyph="1" aria-hidden="true">選單 ▾</g) || []).length, 1, "「哪一種學校」那一格寫選單");
  assert.equal((h.match(/data-fx-glyph="1" aria-hidden="true">年份</g) || []).length, 2, "兩個年份的格子");
  // 2026-12-11 稍晚（Paul：「I gotta be able to edit that dropdown」）：四個選項攤在那一格下面，一個一行，勾著才看得到、名字改得動。
  assert.match(h, /data-fx-lved="x"><p class="fx-lvh">填的人可以選這幾個/, "「哪一種學校」是第二格：選項攤在它下面");
  assert.equal((h.match(/name="xlvon" value="(middle|high|university|other)" checked/g) || []).length, 4, "預設四個都勾著");
  assert.match(h, /name="xlvl" class="fx-lvin" value="" placeholder="大學或研究所"/, "空著就用預設的名字");
  assert.doesNotMatch(h, /填的人用選的/, "不再只印一句");
  assert.match(h, /<select name="xto" data-fx-redraw="1"/, "換了寫回名單會重畫（選項那一塊跟著出現或消失）");
  assert.match(h, /data-fx-boxes="1" data-k-lv="選單 ▾" data-k-yr="年份"/, "換了寫回名單，bindLocal 照這幾個字換");
  assert.match(F.blockHTML(sch, [sch], { canEdit: true, en: true, links: F.PERSON_LINKS }), /People can pick these/);
  // 「＋」（2026-12-11 稍晚，Paul：Tally 加一題是在那一題下面打字）：每一題左邊與最上面那一顆都是 data-fx-local="ins"，
  // 在畫面上直接開一行（openIns），後台不用記哪一條開著、不用重畫。畫布帶著選單要的東西（能加的題型、語言、現成的兩題）。
  const items = [Q("a", "short"), Q("b", "short")];
  const c1 = F.canvasHTML(items, { canEdit: true, en: true, menuAt: 1 });
  assert.match(c1, /class="fx-plus" data-fx-local="ins" data-at="0"/, "最上面那一顆");
  assert.match(c1, /class="fx-add" data-fx-local="ins" data-at="1"/, "第一題下面");
  assert.match(c1, /class="fx-add" data-fx-local="ins" data-at="2"/, "第二題下面");
  assert.doesNotMatch(c1, /fx-addpop|data-act="fx-menu" data-at="1"/, "不再由後台畫在「＋」旁邊");
  assert.match(c1, /data-fx-canvas="1" data-fx-types="short,[^"]*" data-fx-en="1"/);
  assert.match(F.canvasHTML(items, { canEdit: true, en: true, links: F.PERSON_LINKS }), /data-fx-links="1"/, "個人連結的題目：選單裡有現成的兩題");
  const c2 = F.canvasHTML(items, { canEdit: true, en: true, menuAt: 2 });
  assert.match(c2, /class="fx-tail">[\s\S]*class="fx-menu"/, "最底下那一排照舊（打 / 選題型）");
  assert.doesNotMatch(F.canvasHTML(items, { canEdit: false, en: true, menuAt: 1 }), /fx-local="ins"|fx-menu"/, "不能改的人沒有");
});

// 題目範本（2026-12-11 Paul：「there's several questions that's gonna be the same for every event… can we make a question template as well?」，
// 問過要一張新的表，他回「Yes, build it」）。資料表在 supabase/migrations/2027-03-05-question-templates.sql，scripts/db/smoke.sh 守權限。
test("題目範本：存哪幾題、存成什麼樣、加進來的樣子、選單與三個按鈕", async () => {
  const items = [Q("h1", "heading", { label: "基本資料" }), Q("a", "short", { label: "名字", key: "name", required: true, config: { to: "name_zh", extra: [{ placeholder: "English", to: "name_en" }], hidden: true, req: true }, logic: [{ match: "all", when: [{ q: "b", op: "is", v: "x" }], do: "show", target: "b" }] }),
    Q("b", "file", { label: "照片" }), Q("pg", "page"), Q("c", "long", { label: "下一頁" }), Q("h2", "heading", { label: "第二段" }), Q("d", "single", { label: "選", options: ["一", "二"] })];
  // 標題：它與下面的題目，到下一個標題或換頁為止。別的題就那一題。
  assert.deepEqual(F.tplPick(items, "h1").map(q => q.id), ["h1", "a", "b"]);
  assert.deepEqual(F.tplPick(items, "h2").map(q => q.id), ["h2", "d"]);
  assert.deepEqual(F.tplPick(items, "a").map(q => q.id), ["a"]);
  assert.deepEqual(F.tplPick(items, "nope"), []);
  // 存進範本：只留題目本身。id、網址代號、規則、藏起來都不帶；換頁不存。
  const clean = F.tplClean(F.tplPick(items, "h1").concat([items[3]]));
  assert.deepEqual(clean.map(q => Object.keys(q).join()), Array(3).fill("type,label,help,required,options,config"));
  // 以前存的「整題必填」讀進來變成第一格必填（box.need）。
  assert.deepEqual(clean[1], { type: "short", label: "名字", help: "", required: true, options: [], config: { to: "name_zh", extra: [{ placeholder: "English", to: "name_en" }], box: { need: true } } });
  // 加進表單：只留這一種表單收的題型；不是個人連結的題目，「寫回名單」拿掉。
  const tpl = { id: "t1", name: "基本資料", items: clean };
  const noFile = F.ALL_TYPES.filter(t => t !== "file");
  const plain = F.tplBlocks(tpl, noFile, false);
  assert.deepEqual(plain.map(q => q.type), ["heading", "short"], "這一種表單不收檔案上傳，那一題不加");
  assert.deepEqual(plain[1].config, { extra: [{ placeholder: "English" }], box: { need: true } }, "別種表單沒有寫回名單那一格");
  assert.deepEqual([plain[1].id, plain[1].key, plain[1].logic], ["", "", []]);
  assert.deepEqual(F.tplBlocks(tpl, null, true)[1].config, { to: "name_zh", extra: [{ placeholder: "English", to: "name_en" }], box: { need: true } }, "個人連結的題目留著");
  // 選單：範本在最下面自己一行，名字後面一顆「×」；這一種表單一題都用不上的範本不列；打 / 的字也篩範本。
  F.tplSet([tpl, { id: "t2", name: "只有檔案", items: [{ type: "file", label: "x" }] }]);
  const menu = F.insertMenuHTML(noFile, 3, true, "");
  assert.match(menu, /<p class="fx-menu-h">Templates<\/p><span class="fx-tpl"><button type="button" role="menuitem" class="fx-mi fx-mi-tpl" data-act="fx-tpl-insert" data-tpl="t1" data-at="3">基本資料<i>2 blocks<\/i><\/button><button type="button" class="fx-tpl-x" data-act="fx-tpl-del" data-tpl="t1"/);
  assert.doesNotMatch(menu, /data-tpl="t2"/);
  assert.doesNotMatch(F.insertMenuHTML(noFile, 3, true, "email"), /fx-menu-h/, "篩的字對不上就不列");
  assert.match(F.insertMenuHTML(noFile, 3, true, "基本"), /data-tpl="t1"/);
  // 六個點：一般的題是「存成範本」，標題是「這一段存成範本」，換頁沒有。畫布帶著收哪幾種題型與有沒有寫回名單（tplAction 讀這兩個）。
  assert.match(F.blockHTML(items[1], items, { canEdit: true, en: true }), /data-act="fx-tpl-save" data-id="a">[\s\S]*?<span>Save as template<\/span>/);
  assert.match(F.blockHTML(items[0], items, { canEdit: true, en: true }), /<span>Save this section as a template<\/span>/);
  assert.doesNotMatch(F.blockHTML(items[3], items, { canEdit: true, en: true }), /fx-tpl-save/);
  assert.match(F.canvasHTML(items, { canEdit: true, en: true, types: noFile, links: F.PERSON_LINKS }), /data-fx-canvas="1" data-fx-types="short,[^"]*" data-fx-links="1"/);
  // 三個按鈕（資料庫那三支是假的）。
  const db = []; let asked = "";
  F.tplUse({ list: async () => db.slice(), save: async (name, its) => { const r = { id: "n" + db.length, name, items: its }; db.push(r); return r; }, del: async id => { db.splice(db.findIndex(x => x.id === id), 1); } });
  await F.tplLoad(true);
  const cv = { dataset: { fxTypes: noFile.join(",") } }, btn = d => ({ dataset: d, closest: () => cv });
  const win = { prompt: (q, def) => { asked = def; return "  報名基本題  "; }, confirm: () => true };
  const saved = await F.tplAction("fx-tpl-save", btn({ id: "h1" }), { items, en: false, win });
  assert.equal(asked, "基本資料", "名字預設是第一題的字");
  assert.match(saved.msg, /範本「報名基本題」存好了/); assert.equal(db.length, 1); assert.equal(db[0].items.length, 3);
  assert.equal(await F.tplAction("fx-tpl-save", btn({ id: "a" }), { items, en: false, win: { prompt: () => null } }), null, "按取消就什麼都不做");
  const ins = await F.tplAction("fx-tpl-insert", btn({ tpl: "n0", at: "2" }), { items, en: false, win });
  assert.equal(ins.at, 2); assert.deepEqual(ins.insert.map(q => q.type), ["heading", "short"]);
  assert.equal(await F.tplAction("fx-tpl-del", btn({ tpl: "n0" }), { items, en: false, win: { confirm: () => false } }), null, "不確認就不拿掉");
  await F.tplAction("fx-tpl-del", btn({ tpl: "n0" }), { items, en: false, win }); assert.equal(db.length, 0); assert.deepEqual(F.tplList(), []);
  // 資料表還沒建：讀不到，選單沒有範本、六個點沒有「存成範本」，編輯器照常用。
  F.tplUse({ list: async () => { throw new Error("relation does not exist"); }, save: async () => { throw new Error("x"); }, del: async () => {} });
  assert.equal(await F.tplLoad(true), null);
  assert.doesNotMatch(F.blockHTML(items[1], items, { canEdit: true, en: true }), /fx-tpl-save/);
  assert.doesNotMatch(F.insertMenuHTML(noFile, 0, true, ""), /fx-menu-h/);
  F.tplUse(null); F.tplSet(undefined);
  // 這一支不碰資料庫：三個編輯器的 data.js 各自交三支函式進來，main.js 把三個按鈕交給 tplAction。
  for (const dir of ["admin", "admin/records", "admin/team-forms"]) {
    assert.match(read(dir + "/src/data.js"), /tplUse\(\{\s+list: async \(\) => \{ need\(\); const r = await supabase\.from\("form_question_templates"\)\.select\("id,name,items"\)\.order\("name"\)/, dir);
    const m = read(dir + "/src/main.js");
    assert.match(m, /await UI\.F\.tplLoad\(\);/, dir + "：開選單之前讀一次");
    assert.match(m, /act === "fx-tpl-save" \|\| act === "fx-tpl-del" \|\| act === "fx-tpl-insert"\)[^\n]*\n\s+const r = await UI\.F\.tplAction\(act, b, \{/, dir);
  }
  const sql = read("supabase/migrations/2027-03-05-question-templates.sql");
  assert.match(sql, /for select to authenticated using \(public\.is_cadre\(\)\)/);
  assert.match(sql, /for insert to authenticated with check \(public\.is_cadre\(\) and created_by = auth\.uid\(\)\)/);
  assert.doesNotMatch(sql, /for update/, "沒有改的政策");
  assert.match(read("scripts/db/smoke.sh"), /QTM=supabase\/migrations\/2027-03-05-question-templates\.sql/, "smoke 有跑這一支");
});

// 2026-12-11 稍晚（Paul：「the drop down right now, can we fold them like it's one big chunk… make conditional logic… look better… everything that requires folding,
// I want them to be the same style, same layout… not look clumsy and taking up so much spaces」）。
test("★ 收得起來的那幾塊是同一張小卡：選項、條件邏輯、「學校：哪一種」", () => {
  const dd = Q("d", "dropdown", { label: "城市", options: ["台北", "新北", "桃園", "台中", "台南", "高雄"] });
  const h = F.blockHTML(dd, [dd], { canEdit: true, en: true });
  assert.match(h, /<details class="fx-fold fx-ofold" data-fx-fold="d:o1" data-fx-say="opts" data-fx-en="1"><summary class="fx-fsum"><svg[^>]*>[\s\S]*?<\/svg><b>Dropdown options<\/b><span class="fx-fsay">6 · 台北, 新北, 桃園, 台中, …<\/span><svg class="fx-fchev"/, "下拉預設收著，一行摘要");
  assert.match(h, /<div class="fx-fbody"><div class="fx-oeds" data-fx-opts="1"/, "點開才是可以改的選項");
  assert.doesNotMatch(h, /fx-odrop/, "不再另外畫一個假的下拉");
  const single = F.blockHTML(Q("s", "single", { options: ["甲", "乙"] }), [], { canEdit: true, en: false });
  assert.match(single, /<b>選項<\/b><span class="fx-fsay">2 個：甲、乙<\/span>/);
  assert.match(F.blockHTML(Q("n", "multi", { options: [] }), [], { canEdit: true }), /data-fx-fold="n:o1"[^>]* open>/, "還沒有選項（剛加的題）就開著，看得到要打字的地方");
  // 好幾格的題，下拉那一格的選項也是同一張
  const mix = Q("m", "short", { config: { placeholder: "名字", extra: [{ placeholder: "尺寸", kind: "dropdown", options: ["S", "M"] }] } });
  assert.match(F.blockHTML(mix, [mix], { canEdit: true, en: true }), /data-fx-fold="m:o2"[^>]*><summary class="fx-fsum">[\s\S]*?<b>Dropdown options<\/b><span class="fx-fsay">2 · S, M<\/span>/);
  // 「學校：哪一種」
  const sch = Object.assign(F.presetBlock("schools", false), { id: "s1" });
  assert.match(F.blockHTML(sch, [sch], { canEdit: true, en: true, links: F.PERSON_LINKS }), /<details class="fx-fold fx-lvfold" data-fx-fold="s1:lv2"[^>]*><summary class="fx-fsum">[\s\S]*?<b>Choices<\/b><span class="fx-fsay">Middle school, High school, University, Other<\/span>/);
  // 三種用同一套樣式
  assert.match(F.EDITOR_CSS, /\.fx-fold\{/); assert.match(F.EDITOR_CSS, /\.fx-fold\[open\]>\.fx-fsum \.fx-fchev\{transform:rotate\(180deg\)\}/);
  assert.doesNotMatch(F.EDITOR_CSS, /\.fx-lhint|\.fx-odrop/);
});
