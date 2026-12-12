// 幹部也用 /profile/ 那一頁；「我已滿 18 歲」只有學員要勾（2027-02-12，supabase/migrations/2027-02-12-profile-for-members.sql）。
// Paul 2026-12-04 看過做法（幹部用同一頁、多一個「幹部」分頁；設定頁只留帳號的事）回「Good. Build everything.」，
// 問到幹部裡有高中生、那一頁每一次儲存都要勾滿 18 歲怎麼辦，回：「yes only students need that」。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
// 2026-12-11 稍晚：「關於我」拿掉了。滿 18 歲那個勾與儲存只有題目的分頁才有，所以這一檔的人預設帶一套題目。
const SET = { id: "set-1", title: "更多關於你", intro: "", lang: "zh", for_labels: ["everyone"], questions: [{ id: "q1", key: "nickname", type: "short", label: "怎麼稱呼你？", options: [], config: {}, logic: [] }] };
const server = x => ({ person: { name_en: "Demo Person", name_zh: "" }, profile: {}, contacts: {}, education: [], career: [], sets: [SET], ...x });

test("★ 「我已滿 18 歲」那一格拿掉了（2026-12-11，Paul：「I'm just going to take that function out entirely」）：不畫、不擋，資料庫講要勾也不理", () => {
  for (const x of [{ need_adult: false }, { need_adult: true }, {}]) {
    const s = P.fromServer(server(x)), h = P.formHTML(s, { step: 1, en: true, meta: { self: true } });
    assert.equal(P.validate(s, 1, true).ok, true);
    assert.doesNotMatch(h, /name="adult"/); assert.match(h, /data-nav="save"/);
  }
});

test("★ 草稿不記滿 18 歲了沒、後面的分頁開了沒：每次照資料庫那一份", () => {
  const box = {}; const store = { setItem: (k, v) => { box[k] = v; }, getItem: k => box[k] || null, removeItem: k => { delete box[k]; } };
  P.draftSave("t".repeat(64), { ...P.fromServer(server()), over18: true, ask: true, open: true }, 1, "", store);
  const kept = JSON.parse(Object.values(box)[0]).state;
  for (const k of ["over18", "open", "ask"]) assert.equal(k in kept, false, k);
  assert.match(read("profile/src/main.js"), /over18: S\.form\.over18/, "main.js 把資料庫那一份蓋回草稿上");
});

// 2026-12-12 Paul：「everybody should be the same」。「幹部」與「校友頁」那兩個分頁拿掉了，每一種帳號的分頁一樣；
// 團隊頁的現況在設定，校友頁的小卡也從設定進去。同一頁的證明在 test/my-record.test.mjs。
test("★ 沒有只給某一種帳號的分頁", () => {
  const s = { ...P.fromServer(server()), member: { team: "live" }, alumni: { state: "live" } };
  assert.deepEqual(P.tabsOf(s).map(t => t.k), ["set"]);
  assert.equal(P.memberState, undefined); assert.equal(P.alumniState, undefined);
  assert.doesNotMatch(read("profile/src/main.js"), /from\("alumni_stories"\)|memberFor|withAlumni/);
});

test("★ 遷移檔的形狀", () => {
  const sql = read("supabase/migrations/2027-02-12-profile-for-members.sql");
  const body = sql.slice(0, sql.indexOf("\ncommit;")).replace(/^\s*--.*$/gm, "");
  assert.match(body, /^begin;/m);
  assert.doesNotMatch(body, /create table|alter table|create policy|drop policy/i, "不動表、不動政策");
  // 要不要勾：那一支前端叫不到；幹部不用；名單或帳號是學員、有學員或 mentee 標籤的要
  assert.match(body, /revoke all on function public\.rc_needs_adult\(uuid\) from public, anon, authenticated;/);
  const need = body.slice(body.indexOf("function public.rc_needs_adult"), body.indexOf("revoke all on function public.rc_needs_adult"));
  assert.match(need, /'cadre'/);
  assert.match(need, /pe\.kind = 'student'/);
  assert.match(need, /in \('student', 'mentee'\)/);
  // 讀：多回 need_adult。存：要勾的人才擋。
  assert.match(body, /'need_adult', public\.rc_needs_adult\(v_person\)/);
  assert.match(body, /if public\.rc_needs_adult\(v_person\) and not coalesce\(\(p->>'adult'\)::boolean, false\) then raise exception 'adult_only'/);
  assert.equal((body.match(/raise exception 'adult_only'/g) || []).length, 1, "沒有第二個地方無條件擋");
  // 登入的人自己的那一條：幹部不再被擋；還在念高中的那一道門只對不是幹部的人
  const link = body.slice(body.indexOf("function public.rc_my_profile_link"), body.indexOf("function public.rc_my_profile()"));
  assert.doesNotMatch(link, /not_for_cadre/);
  assert.match(link, /if v_role <> 'cadre' and pe\.kind = 'student' and \(pe\.grad_year is null or pe\.grad_year >= extract\(year from now\(\)\)::int\) then raise exception 'minor_no_link'/);
  assert.match(link, /if v_role not in \('connection', 'cadre', 'alumni'\) and not exists/);
  // 設定頁那一格：幹部是 true
  assert.match(body, /'page', \(pr\.role = 'cadre'/);
  // 這一支跑的時候不改任何一列
  assert.doesNotMatch(body.replace(/\$function\$[\s\S]*?\$function\$/g, "").replace(/\$\$[\s\S]*?\$\$/g, ""), /\bupdate\s+public\.|\bdelete from|\binsert into/i);
  assert.match(read("scripts/db/smoke.sh"), /2027-02-12-profile-for-members\.sql/, "smoke 的清單是寫死的，要補");
});
