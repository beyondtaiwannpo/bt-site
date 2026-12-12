// 幹部也用 /profile/ 那一頁；「我已滿 18 歲」只有學員要勾（2027-02-12，supabase/migrations/2027-02-12-profile-for-members.sql）。
// Paul 2026-12-04 看過做法（幹部用同一頁、多一個「幹部」分頁；設定頁只留帳號的事）回「Good. Build everything.」，
// 問到幹部裡有高中生、那一頁每一次儲存都要勾滿 18 歲怎麼辦，回：「yes only students need that」。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";
import * as ST from "../settings/src/ui.js";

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
  P.draftSave("t".repeat(64), { ...P.fromServer(server()), over18: true, ask: true, open: true, member: { team: "live" } }, 1, "", store);
  const kept = JSON.parse(Object.values(box)[0]).state;
  for (const k of ["over18", "open", "ask", "member"]) assert.equal(k in kept, false, k);
  assert.match(read("profile/src/main.js"), /over18: S\.form\.over18/, "main.js 把資料庫那一份蓋回草稿上");
});

test("★ 登入的幹部多一個分頁「幹部」：團隊頁現在的狀態、兩條到設定頁的路；這一頁不存東西", () => {
  assert.equal(P.memberState(null), "off");
  assert.equal(P.memberState({ public_profile: false, public_approved: true }), "off", "他自己沒勾，核可過也不算");
  assert.equal(P.memberState({ public_profile: true, public_approved: false }), "pending");
  assert.equal(P.memberState({ public_profile: true, public_approved: true }), "live");
  const s = { ...P.fromServer(server({ need_adult: false })), member: { team: "pending" } };
  const tabs = P.tabsOf(s);
  assert.deepEqual(tabs.map(t => t.k), ["set", "member"]);
  assert.deepEqual(P.tabsOf({ ...P.fromServer(server({ sets: [] })), member: { team: "off" } }).map(t => t.k), ["member"], "沒有題目的幹部只有這一頁");
  assert.equal(tabs[tabs.length - 1].k, "member");
  assert.equal(P.tabLabel(tabs[tabs.length - 1], true), "Team member");
  assert.equal(P.tabLabel(tabs[tabs.length - 1], false), "幹部");
  const h = P.formHTML(s, { step: tabs.length, en: true, meta: { self: true } });
  assert.match(h, /data-member="pending"/);
  assert.match(h, /href="\.\.\/settings\/"/);
  assert.match(h, /href="\.\.\/settings\/#story"/);
  assert.doesNotMatch(h, /data-nav="save"/, "這一頁沒有東西可以存");
  assert.doesNotMatch(h, /name="adult"/);
  // 沒有 member 的人（拿連結的人、BT 的朋友、校友）沒有這一頁
  assert.equal(P.tabsOf(P.fromServer(server())).some(t => t.k === "member"), false);
  // 上一個分頁的儲存鈕不會寫「接著是幹部」（那一頁不是要填的）
  const prev = P.formHTML(s, { step: tabs.length - 1, en: true, meta: { self: false } });
  assert.match(prev, /data-nav="save">Save</); assert.doesNotMatch(prev, /data-nav="save"[^>]*>[^<]*Team member/);
  const m = read("profile/src/main.js");
  assert.match(m, /public_profile, public_approved/, "只讀自己那一列的兩格");
  assert.match(m, /role === "cadre"/);
  assert.doesNotMatch(m.slice(m.indexOf("async function memberFor"), m.indexOf("async function memberFor") + 900), /\.update\(|\.upsert\(|\.insert\(/, "這一頁不寫 profiles");
});

test("★ 設定頁：幹部有 /profile/ 那一頁之後不再問那八格，換成一條路過去；遷移檔還沒跑照舊", () => {
  const MINE = { city: "", country: "", job_title: "", job_org: "", field: "", bio: "", offer_speak: false, offer_mentor: false };
  const me = { id: "u1", email: "c@example.com", role: "cadre", name_en: "Demo Cadre", team: "Curriculum Team" };
  const on = ST.settingsHTML(me, "", false, null, [], null, null, { ...MINE, page: true });
  assert.doesNotMatch(on, /data-autosave="mine"/, "同一份資料不問兩次");
  assert.match(on, /href="\.\.\/profile\/"/);
  assert.match(on, /name="name_en"/, "帳號的事（名字、team、大頭照、時區）都還在");
  assert.match(ST.settingsHTML(me, "", false, null, [], null, null, { ...MINE, page: false }), /data-autosave="mine"/);
  assert.match(ST.settingsHTML(me, "", false, null, [], null, null, MINE), /data-autosave="mine"/, "遷移檔還沒跑（資料庫對幹部回 false 或沒有那一格）照舊");
  assert.match(ST.storyPageHTML(me, "", null, [], null, { ...MINE, page: true }), /href="\.\.\/profile\/"/, "我的故事那一頁有回去的路");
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
