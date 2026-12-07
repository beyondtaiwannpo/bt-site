// 個人檔案：每個人都問的題目（2027-02-13 與 2027-02-14 兩支遷移檔）。
// 第一版（Paul 2026-12-07：「everybody who has a personal link is going to get a general list of questions」）把十三格寫死在頁面裡。
// 同一天 Paul 改成：「can you make the general question also a personal link… I can get to edit it, and my teammate might be able to edit
// it in the future… for high school, middle school, university… they can add one, they can delete one… take away topics」。
// 現在：名字、聯絡方式、國中、高中、大學、工作是寫死的格子；其他的是一套題目（給每一個人），在「表單 → 個人連結」改。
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

test("★ 資料庫還沒跑 02-14（沒有 more_v = 2）：國中、高中那兩串不畫、不送，高中照舊一格", () => {
  for (const profile of [{}, { more: { nickname: "Amy" } }]) {
    const old = P.fromServer(server({ profile, person: { name_en: "D", school: "花蓮高中" }, education: [{ id: "", institution: "U", kind: "graduated" }] }));
    assert.equal(old.hasMore, false);
    const bg = html(old, 2);
    assert.doesNotMatch(bg, /name="(middle|high)\.|data-add="(middle|high)"|name="education\.0\.country"/);
    assert.match(bg, /name="school"/);
    const out = P.toPayload(old, {});
    assert.equal("more" in out, false);
    assert.equal(out.school, "花蓮高中");
    assert.equal("country" in out.education[0], false);
  }
});

test("★ 跑過之後：國中、高中各是一串，可以加、可以拿掉；原本那一格高中變成第一筆", () => {
  let s = P.fromServer(server({ person: { name_en: "D", school: "花蓮高中" }, profile: { more_v: 2, more: { middle: [{ name: "花崗國中", year: 2012 }] } } }));
  assert.equal(s.hasMore, true);
  assert.deepEqual(s.middle, [{ name: "花崗國中", year: "2012" }]);
  assert.deepEqual(s.high, [{ name: "花蓮高中", year: "" }]);
  let bg = html(s, 2);
  assert.doesNotMatch(bg, /name="school"/, "那一格高中換成一串了");
  for (const l of ["middle", "high"]) { assert.match(bg, new RegExp(`name="${l}\\.0\\.name"`)); assert.match(bg, new RegExp(`data-add="${l}"`)); assert.match(bg, new RegExp(`data-del="${l}\\.0"`)); }
  assert.match(bg, /name="high\.0\.name"[^>]*list="pf-schools"/, "高中照舊有合作學校的建議");
  s = P.addRow(s, "high");
  s = P.setField(P.setField(s, "high.1.name", " 建國中學 "), "high.1.year", "2015");
  assert.match(html(s, 2), /name="high\.1\.name"/);
  s = P.removeRow(s, "middle", 0);
  assert.match(html(s, 2), /No junior high listed yet\./);
  const out = P.toPayload(s, {});
  assert.deepEqual(out.more, { middle: [], high: [{ name: "花蓮高中", year: "" }, { name: "建國中學", year: "2015" }] });
  assert.equal(out.school, "花蓮高中", "people.school 跟第一所高中走");
  s = P.removeRow(P.removeRow(s, "high", 0), "high", 0);
  assert.equal(P.toPayload(s, {}).school, "", "高中都拿掉，那一格也清掉");
  assert.match(html(s, 2, false), /還沒有列高中。/);
});

test("空的那一筆不送；只填了畢業年沒填學校要擋；年份不對、名字太長講得出是哪一格", () => {
  let s = P.addRow(P.addRow(P.fromServer(server()), "middle"), "high");
  assert.deepEqual(P.toPayload(s, {}).more, { middle: [], high: [] });
  s = P.setField(s, "middle.0.year", "2012");
  s = P.setField(P.setField(s, "high.0.name", "x".repeat(121)), "high.0.year", "15");
  const v = P.validate(s, 2, true);
  assert.equal(v.errors["middle.0.name"], "row_need_school");
  assert.equal(v.errors["high.0.name"], "too_long:high.0.name");
  assert.equal(v.errors["high.0.year"], "bad_year");
  assert.equal(P.stepOf("middle.0.name", s), 2);
  assert.equal(P.stepOf("high.3.year", s), 2);
  assert.match(P.errorText("too_long:high.0.name", true), /120/);
});

test("★ 給每一個人的那一套：自己一個分頁，排在別的題目前面；沒有別的題目的人照舊有內建六題", () => {
  const only = P.fromServer(server({ sets: [GENERAL] }));
  assert.deepEqual(P.tabsOf(only).map(x => x.k), ["about", "background", "set", "story"]);
  assert.equal(P.showsStory(only), true);
  assert.equal(P.tabLabel(P.tabsOf(only)[2], true), "More about you");
  assert.equal(P.tabLabel(P.tabsOf(only)[2], false), "更多關於你");
  assert.equal(P.stepOf("story.turning", only), 4, "內建六題排在所有題目後面");
  const both = P.fromServer(server({ sets: [GENERAL, MENTOR] }));
  assert.deepEqual(P.tabsOf(both).map(x => x.k), ["about", "background", "set", "set"]);
  assert.equal(P.showsStory(both), false, "有自己那一套的人不再問內建六題");
  assert.equal(P.showsStory(P.fromServer(server())), true);
  const tab = html(only, 3);
  assert.match(tab, /What should we call you\?/);
  assert.match(tab, /Technology and software/);
  assert.doesNotMatch(html(only, 1) + html(only, 2), /What should we call you\?|more\.nickname|more\.topics/, "那幾格不在關於我與學經歷了");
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
  const s = P.setField(P.addRow(P.fromServer(server()), "middle"), "middle.0.name", "花崗國中");
  P.draftSave("tok", s, 2, "b", store);
  assert.doesNotMatch(box[P.draftKey("tok")], /hasMore/);
  const d = P.draftLoad("tok", "b", store);
  assert.equal(d.state.middle[0].name, "花崗國中");
  assert.equal(d.state.hasMore, false, "照資料庫那一份，main.js 載進來的時候補");
  box[P.draftKey("tok")] = JSON.stringify({ state: { name_en: "Old", more: { nickname: "x" } }, step: 1, base: "b" });
  const old = P.draftLoad("tok", "b", store).state;
  assert.equal("middle" in old, false, "舊草稿沒有這兩串，main.js 就用資料庫那一份");
  assert.equal("high" in old, false);
  assert.match(read("profile/src/main.js"), /hasMore: S\.form\.hasMore, middle: draft\.state\.middle \|\| S\.form\.middle, high: draft\.state\.high \|\| S\.form\.high/);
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
