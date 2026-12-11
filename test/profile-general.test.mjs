// 個人檔案：每個人都問的題目（2027-02-13 與 2027-02-14 兩支遷移檔）。
// 第一版（Paul 2026-12-07：「everybody who has a personal link is going to get a general list of questions」）把十三格寫死在頁面裡。
// 同一天 Paul 改成：「can you make the general question also a personal link… I can get to edit it, and my teammate might be able to edit
// it in the future… for high school, middle school, university… they can add one, they can delete one… take away topics」。
// 現在：名字、聯絡方式、國中、高中、大學、工作是寫死的格子；其他的是一套題目（給每一個人），在「表單 → 個人連結」改。
// 2026-12-11：國中、高中、大學、工作那四串寫死的格子（「學經歷」那一頁）拿掉了，Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目。
// 狀態照舊載那四串（資料庫還沒有新函式的時候要靠它們），所以這一檔還守著「載得進來」，但不再守「畫出來、加一筆、拿掉、送出去」。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";
import * as A from "../admin/records/src/ui.js";
import { STRINGS } from "../admin/records/src/strings.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SQL13 = read("supabase/migrations/2027-02-13-profile-general.sql");
const SQL = read("supabase/migrations/2027-02-14-profile-everyone.sql");
const GENERAL = { id: "g", title: "更多關於你（每個人都有）", lang: "zh", for_labels: ["everyone"], questions: [
  { id: "q1", key: "nickname", type: "short", label: "怎麼稱呼你 What should we call you?" },
  { id: "q2", key: "industry", type: "multi", label: "產業 Industry", options: ["科技與軟體 Technology and software", "金融 Finance"] }] };
const MENTOR = { id: "m", title: "Mentor 的題目", lang: "zh", for_labels: ["mentor"], questions: [{ id: "q9", key: "why", type: "long", label: "為什麼想帶人" }] };
const server = x => ({ person: { name_en: "Demo Person", name_zh: "" }, profile: { more_v: 2, more: {} }, contacts: {}, education: [], career: [], sets: [], need_adult: false, ...x });
const html = (s, step, en) => P.formHTML(s, { step, en: en !== false, meta: {} });
// 這個人的每一個分頁，中英兩版接在一起
const everyPage = s => P.tabsOf(s).map((x, i) => html(s, i + 1, true) + html(s, i + 1, false)).join("\n");
const OLD_BOXES = /name="(school|middle|high|education|career)[".]|data-add=|data-del=|list="pf-schools"/;

test("★ 資料庫還沒跑 02-14（沒有 more_v = 2）：狀態裡沒有國中、高中那兩串；哪一頁都不畫學校的格子，存的時候也不送", () => {
  for (const profile of [{}, { more: { nickname: "Amy" } }]) {
    const old = P.fromServer(server({ profile, person: { name_en: "D", school: "花蓮高中" }, education: [{ id: "", institution: "U", kind: "graduated" }] }));
    assert.equal(old.hasMore, false);
    assert.deepEqual([old.middle, old.high], [[], []]);
    assert.equal(old.school, "花蓮高中", "名單上那一格高中照舊載進狀態");
    assert.doesNotMatch(everyPage(old), OLD_BOXES);
    const out = P.toPayload(old, {});
    for (const k of ["more", "school", "education", "career"]) assert.equal(k in out, false, k + " 不送，資料庫就不會動");
  }
});

test("★ 跑過之後：國中、高中兩串照舊載進狀態（原本那一格高中是第一筆）；哪一頁都不畫，存的時候也不送", () => {
  const s = P.fromServer(server({ person: { name_en: "D", school: "花蓮高中" }, profile: { more_v: 2, more: { middle: [{ name: "花崗國中", year: 2012 }] } } }));
  assert.equal(s.hasMore, true);
  assert.deepEqual(s.middle, [{ name: "花崗國中", year: "2012" }]);
  assert.deepEqual(s.high, [{ name: "花蓮高中", year: "" }]);
  // 2026-12-11：那兩串沒有自己的格子了，也沒有「加一所學校」「拿掉這一筆」
  const pages = everyPage(s);
  assert.doesNotMatch(pages, OLD_BOXES);
  assert.doesNotMatch(pages, /花崗國中|花蓮高中|No junior high listed yet|還沒有列高中/);
  const out = P.toPayload(s, {});
  for (const k of ["more", "school", "education", "career"]) assert.equal(k in out, false, k + " 不送，資料庫就不會動");
});

test("以前那兩串裡不對的格子不再擋儲存：畫面上沒有了，查出來他也改不了", () => {
  const s = P.fromServer(server());
  s.middle = [{ name: "", year: "2012" }]; s.high = [{ name: "x".repeat(121), year: "15" }];
  assert.deepEqual(P.validate(s, 1, true), { ok: true, errors: {}, step: 0 });
  assert.deepEqual(P.validate(s, null, true), { ok: true, errors: {}, step: 0 });
  // 那幾種路徑不再對到哪一個分頁、哪一格
  assert.equal(P.stepOf("middle.0.name", s), 1);
  assert.equal(P.stepOf("high.3.year", s), 1);
  assert.equal(P.errorField({ message: "too_long:high.0.name" }), "", "對不到格子，放最上面");
  assert.equal(P.errorText("too_long:high.0.name", true), P.ERR.too_long_row[1], "講整段的那一句，不是某一格");
  assert.equal(P.setField(s, "high.0.name", "改不到").high[0].name, "x".repeat(121), "那幾格的路徑寫不進狀態");
});

test("★ 給每一個人的那一套：自己一個分頁，排在別的題目前面；沒有別的題目的人照舊有內建六題", () => {
  const only = P.fromServer(server({ sets: [GENERAL] }));
  assert.deepEqual(P.tabsOf(only).map(x => x.k), ["about", "set", "story"]);
  assert.equal(P.showsStory(only), true);
  assert.equal(P.tabLabel(P.tabsOf(only)[1], true), "More about you");
  assert.equal(P.tabLabel(P.tabsOf(only)[1], false), "更多關於你");
  assert.equal(P.stepOf("story.turning", only), 3, "內建六題排在所有題目後面");
  const both = P.fromServer(server({ sets: [GENERAL, MENTOR] }));
  assert.deepEqual(P.tabsOf(both).map(x => x.k), ["about", "set", "set"]);
  assert.equal(P.showsStory(both), false, "有自己那一套的人不再問內建六題");
  assert.equal(P.showsStory(P.fromServer(server())), true);
  const tab = html(only, 2);
  assert.match(tab, /What should we call you\?/);
  assert.match(tab, /Technology and software/);
  assert.doesNotMatch(html(only, 1) + html(only, 3), /What should we call you\?|more\.nickname|more\.topics/, "那幾格不在關於我與內建六題那兩頁");
});

test("★ 送出去：內建六題與一套題目的答案在同一包 story 裡，誰也不蓋誰", () => {
  let s = P.fromServer(server({ sets: [GENERAL], profile: { more_v: 2, more: {}, story: { nickname: "Bee", turning: "那一年" } } }));
  s = P.setField(s, "story.hardest", " 最難的 ");
  const st = P.toPayload(s, {}).story;
  assert.equal(st.nickname, "Bee");
  assert.equal(st.turning, "那一年");
  assert.equal(st.hardest, "最難的");
  const withSet = P.fromServer(server({ sets: [GENERAL, MENTOR], profile: { more_v: 2, more: {}, story: { nickname: "Bee", turning: "那一年" } } }));
  const st2 = P.toPayload(withSet, {}).story;
  assert.equal(st2.nickname, "Bee");
  assert.equal("turning" in st2, false, "不問內建六題的時候不送它們，資料庫就不動那幾題");
  assert.deepEqual(P.storyCount(only()).of, 2 + P.STORY_KEYS.length);
  function only() { return P.fromServer(server({ sets: [GENERAL] })); }
});

test("★ 草稿：那兩串留得住；資料庫認不認得不從草稿拿；舊版的草稿不會把存過的蓋成空的", () => {
  const box = {}; const store = { setItem: (k, v) => { box[k] = v; }, getItem: k => box[k] || null, removeItem: k => { delete box[k]; } };
  const s = P.fromServer(server()); s.middle = [{ name: "花崗國中", year: "" }];
  P.draftSave("tok", s, 2, "b", store);
  assert.doesNotMatch(box[P.draftKey("tok")], /hasMore/);
  const d = P.draftLoad("tok", "b", store);
  assert.equal(d.state.middle[0].name, "花崗國中");
  assert.equal(d.state.hasMore, false, "照資料庫那一份，main.js 載進來的時候補");
  box[P.draftKey("tok")] = JSON.stringify({ state: { name_en: "Old", more: { nickname: "x" } }, step: 1, base: "b" });
  const old = P.draftLoad("tok", "b", store).state;
  assert.equal("middle" in old, false, "舊草稿沒有這兩串，main.js 就用資料庫那一份");
  assert.equal("high" in old, false);
  // 2026-12-11：多兩件照資料庫那一份的事。rowsV（有沒有學校與工作那兩支新函式），還有學歷與經歷那兩串（畫面上改不到它們了，草稿裡的只會比較舊）。
  assert.match(read("profile/src/main.js"), /hasMore: S\.form\.hasMore, rowsV: S\.form\.rowsV, ctV: S\.form\.ctV, education: S\.form\.education, career: S\.form\.career, middle: draft\.state\.middle \|\| S\.form\.middle, high: draft\.state\.high \|\| S\.form\.high/);
});

test("★ 上一版寫死的那幾格整個拿掉了（頁面、後台的字、樣式）", () => {
  for (const k of ["MORE", "MORE_OPT"]) assert.equal(k in P, false, k);
  assert.doesNotMatch(read("profile/src/ui.js"), /more\.topics|more\.nickname|helpH|topicsHint/);
  assert.doesNotMatch(read("profile/index.html"), /pf-chips|pf-chip\b/);
  assert.equal(Object.keys(STRINGS).filter(k => k.startsWith("pm.o.")).length, 0);
  for (const k of ["nickname", "topics", "industry"]) assert.equal("pm." + k in STRINGS, false, k);
});

test("★ 後台：「給哪些人」多一個「每一個人」；一個人的頁只讀地列他的國中與高中", () => {
  assert.equal(A.SET_LABELS[0], "everyone");
  assert.deepEqual([STRINGS["lab.everyone"].zh, STRINGS["lab.everyone"].en], ["每一個人", "Everyone"]);
  assert.match(STRINGS["set.forNote"].en, /Everyone/);
  assert.equal(A.personMoreHTML({ profile: {} }), "");
  assert.equal(A.personMoreHTML({ profile: { more: { middle: [], high: [] } } }), "");
  const h = A.personMoreHTML({ profile: { more: { middle: [{ name: "<b>花崗</b>", year: 2012 }], high: [{ name: "花蓮高中" }, { name: "建國中學", year: 2015 }] } } });
  assert.match(h, /&lt;b&gt;花崗&lt;\/b&gt;（2012）/, "他填的字要逃脫");
  assert.match(h, /花蓮高中、建國中學（2015）/);
  assert.doesNotMatch(h, /<input|<select|<textarea/, "只讀");
  for (const k of A.PM_KEYS) assert.ok(STRINGS["pm." + k], "後台少了字：" + k);
});

test("★ 前端與資料庫收的是同一份（一串最多幾筆、名字多長、年份的範圍）", () => {
  const body = SQL.replace(/--[^\n]*/g, "");
  assert.match(body, /jsonb_array_length\([^)]*\) > 10 then raise exception 'too_many_rows'/);
  assert.equal(P.LIMITS.rows, 10);
  assert.match(body, new RegExp(`> ${P.LIMITS.name} then raise exception 'too_long:row'`));
  assert.match(body, /1950/); assert.match(body, /2100/);
  assert.match(body, /'more_v', 2/);
});

test("★ 那一套題目：十題、鍵跟上一版的格子同名（搬得過去）、沒有 topics、每一題都有中英文", () => {
  const keys = ["nickname", "hometown", "industry", "path", "aid", "aid_note", "languages", "time", "contact_pref", "met_bt"];
  for (const k of keys) assert.match(SQL, new RegExp(`'${k}'`), k);
  assert.match(SQL, /'\{everyone\}'/);
  assert.match(SQL, /What should we call you\?/);
  assert.match(SQL, /怎麼稱呼你/);
  assert.match(SQL, /on conflict[^;]*do nothing/, "重跑不會把 Paul 改過的題目蓋回去");
  const body = SQL.replace(/--[^\n]*/g, "");
  assert.doesNotMatch(body, /insert into public\.rc_questions[^;]*'topics'/);
});

test("★ 兩支遷移檔的形狀：各一個交易、沒有新的表與 RLS 政策、檢查那一支不給前端叫、沒有任何一條對外的路讀 more", () => {
  for (const [name, sql] of [["02-13", SQL13], ["02-14", SQL]]) {
    const body = sql.replace(/--[^\n]*/g, "");
    assert.equal((body.match(/^begin;/gm) || []).length, 1, name);
    assert.equal((body.match(/^commit;/gm) || []).length, 1, name);
    assert.doesNotMatch(body, /create table public|create policy|alter policy|drop policy|grant (select|insert|update|delete|all)/i, name);
    assert.match(body, /revoke all on function public\.rc_profile_more_norm\(jsonb\) from public, anon, authenticated;/, name);
    assert.match(body, /revoke all on function public\.rc_profile_json\(uuid, boolean\) from public, anon, authenticated;/, name);
    assert.match(body, /if public\.rc_needs_adult\(v_person\) and not coalesce\(\(p->>'adult'\)::boolean, false\) then raise exception 'adult_only'/, name + "：滿 18 歲那一道門照抄");
  }
  assert.equal((SQL13.replace(/--[^\n]*/g, "").match(/add column/gi) || []).length, 1);
  assert.doesNotMatch(SQL.replace(/--[^\n]*/g, ""), /add column|drop column/i, "02-14 不動欄位");
  for (const f of ["events/src/ui.js", "team/index.html", "alumni/index.html"]) assert.doesNotMatch(read(f), /\.more\b[^A-Za-z(]|profile\.more/, f + " 不該讀 more");
});
