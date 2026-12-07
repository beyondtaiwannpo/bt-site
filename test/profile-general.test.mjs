// 個人檔案：每個人都問的那幾格多十三格（2027-02-13，supabase/migrations/2027-02-13-profile-general.sql）。
// Paul 2026-12-07：「everybody who has a personal link is going to get a general list of questions that basically gets every information
// out of them… their middle school, high school, colleges… their work position… their contacts」，看過要加哪幾格回「Yes, build it」。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";
import * as A from "../admin/records/src/ui.js";
import { STRINGS } from "../admin/records/src/strings.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SQL = read("supabase/migrations/2027-02-13-profile-general.sql");
const server = x => ({ person: { name_en: "Demo Person", name_zh: "" }, profile: { more: {} }, contacts: {}, education: [], career: [], sets: [], need_adult: false, ...x });
const html = (s, step, en) => P.formHTML(s, { step, en: en !== false, meta: {} });

test("★ 資料庫還沒跑那一支（profile 裡沒有 more）：新的那幾格不畫、不送，不會讓人白填", () => {
  const old = P.fromServer(server({ profile: {}, education: [{ id: "", institution: "U", kind: "graduated" }] }));
  assert.equal(old.hasMore, false);
  for (const step of [1, 2]) assert.doesNotMatch(html(old, step), /name="more\.|name="education\.0\.country"/);
  const out = P.toPayload(old, {});
  assert.equal("more" in out, false);
  assert.equal("country" in out.education[0], false, "沒送國家那個鍵，資料庫就不會動那一欄");
});

test("★ 跑過之後：關於我與學經歷各多幾格，每一格都有中英文的字", () => {
  const s = P.fromServer(server());
  assert.equal(s.hasMore, true);
  const about = html(s, 1), bg = html(P.addRow(s, "education"), 2);
  for (const k of ["nickname", "industry", "languages", "time", "contact_pref", "met_bt"]) assert.match(about, new RegExp(`name="more\\.${k}"`), k);
  for (const k of P.MORE.topics) assert.match(about, new RegExp(`name="more\\.topics\\.${k}"`), k);
  for (const k of ["hometown", "middle_school", "hs_year", "path", "aid", "aid_note"]) { assert.match(bg, new RegExp(`name="more\\.${k}"`), k); assert.doesNotMatch(about, new RegExp(`name="more\\.${k}"`)); }
  assert.match(bg, /name="education\.0\.country"/);
  for (const k of Object.keys(P.MORE.text).concat(Object.keys(P.MORE.choice), ["topics"])) { const l = P.LABEL["more." + k]; assert.ok(l && l[0] && l[1], "少了字：" + k); }
  for (const [k, list] of Object.entries(P.MORE.choice).concat([["topics", P.MORE.topics]])) for (const v of list) { const o = P.MORE_OPT[k + "." + v]; assert.ok(o && o[0] && o[1], `少了選項的字：${k}.${v}`); }
  assert.match(html(s, 1, false), /怎麼稱呼你/);
  assert.match(about, /What should we call you\?/);
  assert.match(about, /“None right now” is a perfectly good answer\./);
});

test("★ 改一格、勾一個、送出去：文字去頭尾空白，單選只收清單裡的，多選照清單的順序", () => {
  let s = P.fromServer(server());
  s = P.readForm([
    { name: "more.nickname", type: "text", value: "  Amy " }, { name: "more.industry", type: "select-one", value: "tech" },
    { name: "more.path", type: "select-one", value: "not-a-choice" }, { name: "more.topics.visa", type: "checkbox", checked: true },
    { name: "more.topics.essays", type: "checkbox", checked: true }, { name: "more.topics.hacker", type: "checkbox", checked: true },
    { name: "more.rel_note", type: "text", value: "x" }, { name: "more.hs_year", type: "text", value: "2015" },
  ], s);
  const m = P.toPayload(s, {}).more;
  assert.equal(m.nickname, "Amy");
  assert.equal(m.industry, "tech");
  assert.equal(m.path, "", "不在清單裡的選項當成沒選");
  assert.deepEqual(m.topics, ["essays", "visa"]);
  assert.equal("rel_note" in m, false, "不認得的鍵進不了狀態");
  assert.equal(m.hs_year, "2015");
  s = P.setField(s, "more.topics.visa", false);
  assert.deepEqual(P.toPayload(s, {}).more.topics, ["essays"]);
  assert.match(html(s, 1), /name="more\.topics\.essays" checked/);
  assert.match(html(s, 1), /<option value="tech" selected>/);
});

test("載回來：資料庫存的那一份倒回畫面；學校的國家也是", () => {
  const s = P.fromServer(server({ profile: { more: { nickname: "Amy", hs_year: 2015, aid: "yes", topics: ["aid", "essays", "zzz"] } },
    education: [{ id: "a", institution: "U of T", country: "Canada", kind: "graduated", year: 2019 }] }));
  assert.equal(s.more.nickname, "Amy");
  assert.equal(s.more.hs_year, "2015");
  assert.deepEqual(s.more.topics, ["essays", "aid"]);
  assert.equal(s.education[0].country, "Canada");
  assert.equal(P.toPayload(s, {}).education[0].country, "Canada");
  assert.match(html(s, 2), /name="education\.0\.country"[^>]*value="Canada"/);
});

test("檢查：寫太長、年份不對，錯在對的那一頁、講得出是哪一格", () => {
  let s = P.fromServer(server());
  s = P.setField(P.setField(s, "more.nickname", "x".repeat(61)), "more.hs_year", "15");
  const v = P.validate(s, 1, true);
  assert.equal(v.errors["more.nickname"], "too_long:more.nickname");
  assert.equal(v.errors["more.hs_year"], "bad_year");
  assert.equal(P.stepOf("more.nickname", s), 1);
  assert.equal(P.stepOf("more.hs_year", s), 2);
  assert.match(P.errorText("too_long:more.nickname", true), /What should we call you\?.*60/);
  assert.equal(P.errorField({ message: "too_long:more.met_bt" }), "more.met_bt", "資料庫丟回來的也對得到格子");
});

test("★ 草稿：新的那幾格留得住；資料庫認不認得不從草稿拿；舊版的草稿不會把存過的蓋成空的", () => {
  const box = {}; const store = { setItem: (k, v) => { box[k] = v; }, getItem: k => box[k] || null, removeItem: k => { delete box[k]; } };
  const s = P.setField(P.fromServer(server()), "more.hometown", "Hualien");
  P.draftSave("tok", s, 2, "b", store);
  assert.doesNotMatch(box[P.draftKey("tok")], /hasMore/);
  const d = P.draftLoad("tok", "b", store);
  assert.equal(d.state.more.hometown, "Hualien");
  assert.equal(d.state.hasMore, false, "照資料庫那一份，main.js 載進來的時候補");
  box[P.draftKey("tok")] = JSON.stringify({ state: { name_en: "Old" }, step: 1, base: "b" });
  assert.equal("more" in P.draftLoad("tok", "b", store).state, false, "舊草稿沒有這一段，main.js 就用資料庫那一份");
  assert.match(read("profile/src/main.js"), /hasMore: S\.form\.hasMore, more: draft\.state\.more \|\| S\.form\.more/);
});

test("★ 前端與資料庫收的是同一份清單（文字的上限、單選的選項、多選的選項）", () => {
  const lim = JSON.parse(SQL.match(/lim constant jsonb := '(\{[^']+\})'/)[1]);
  const text = { ...P.MORE.text }; delete text.hs_year;
  assert.deepEqual(lim, text);
  assert.deepEqual(JSON.parse(SQL.match(/ch constant jsonb := '(\{[^']+\})'/)[1]), P.MORE.choice);
  assert.deepEqual(SQL.match(/topics constant text\[\] := array\[([^\]]+)\]/)[1].split(",").map(x => x.trim().replace(/'/g, "")), P.MORE.topics);
});

test("★ 後台一個人的頁：他自己補的那幾格只讀，選項印成字；沒填就不畫；選項的字跟他看到的同一份", () => {
  assert.equal(A.personMoreHTML({ profile: {} }), "");
  assert.equal(A.personMoreHTML({ profile: { more: {} } }), "");
  const h = A.personMoreHTML({ profile: { more: { nickname: "<b>Amy</b>", industry: "tech", topics: ["essays", "aid"], hs_year: 2015 } } });
  assert.match(h, /&lt;b&gt;Amy&lt;\/b&gt;/, "他填的字要逃脫");
  assert.doesNotMatch(h, /<input|<select|<textarea/, "只讀");
  assert.match(h, /2015/);
  assert.deepEqual([...A.PM_KEYS].sort(), Object.keys(P.MORE.text).concat(Object.keys(P.MORE.choice), ["topics"]).sort());
  for (const k of A.PM_KEYS) assert.ok(STRINGS["pm." + k], "後台少了字：" + k);
  for (const [k, o] of Object.entries(P.MORE_OPT)) assert.deepEqual([STRINGS["pm.o." + k].zh, STRINGS["pm.o." + k].en], o, k);
});

test("★ 遷移檔的形狀：一個交易、只多一欄、沒有新的表與 RLS 政策、檢查那一支不給前端叫、沒有任何一條對外的路讀 more", () => {
  const body = SQL.replace(/--[^\n]*/g, "");
  assert.equal((body.match(/^begin;/gm) || []).length, 1);
  assert.equal((body.match(/^commit;/gm) || []).length, 1);
  assert.doesNotMatch(body, /create table|create policy|alter policy|drop policy|grant (select|insert|update|delete|all)/i);
  assert.equal((body.match(/add column/gi) || []).length, 1);
  assert.match(body, /revoke all on function public\.rc_profile_more_norm\(jsonb\) from public, anon, authenticated;/);
  assert.match(body, /revoke all on function public\.rc_profile_json\(uuid, boolean\) from public, anon, authenticated;/);
  assert.match(body, /if public\.rc_needs_adult\(v_person\) and not coalesce\(\(p->>'adult'\)::boolean, false\) then raise exception 'adult_only'/, "滿 18 歲那一道門照抄");
  for (const f of ["events/src/ui.js", "team/index.html", "alumni/index.html"]) assert.doesNotMatch(read(f), /\.more\b[^A-Za-z(]|profile\.more/, f + " 不該讀 more");
});
