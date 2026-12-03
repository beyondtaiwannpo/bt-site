// 帳號是哪一種，跟著這個人的職位走（2027-02-11，supabase/migrations/2027-02-11-account-follows-roles.sql）。
// Paul 2026-12-04：「there's account type, there's position, and there's labels, which is really complicated… They're not really connected」，
// 看過做法（帳號是哪一種從職位算，不是另外設）回「Good. Build everything.」
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as PE from "../admin/people/src/ui.js";
import * as RC from "../admin/records/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const CUR = "2026-27", OLD = "2025-26";
const pos = (term, team) => ({ term, title_en: "Associate", title_zh: "組員", team: team || "Curriculum Team" });
const person = (x = {}) => ({ person_id: "p1", profile_id: "u1", name_en: "Demo Person", role: "cadre", board_role: "member", team: "", positions: [], workspaces: [], ...x });

test("★ 帳號跟職位對不對得上：這一屆有職位而帳號不是幹部要升，帳號是幹部而這一屆沒有職位要降，其他不動", () => {
  assert.equal(PE.accountPlan(person({ role: "connection", positions: [pos(CUR)] }), CUR), "join");
  assert.equal(PE.accountPlan(person({ role: "alumni", positions: [pos(OLD), pos(CUR)] }), CUR), "join");
  assert.equal(PE.accountPlan(person({ role: "student", positions: [pos(CUR)] }), CUR), "join");
  assert.equal(PE.accountPlan(person({ role: "cadre", positions: [pos(OLD)] }), CUR), "leave");
  assert.equal(PE.accountPlan(person({ role: "cadre", positions: [] }), CUR), "leave");
  assert.equal(PE.accountPlan(person({ role: "cadre", positions: [pos(CUR)] }), CUR), "", "對得上");
  assert.equal(PE.accountPlan(person({ role: "alumni", positions: [pos(OLD)] }), CUR), "", "校友沒有這一屆的職位，本來就對");
  assert.equal(PE.accountPlan(person({ role: "connection", positions: [] }), CUR), "");
  assert.equal(PE.accountPlan(person({ role: "intern", positions: [pos(CUR)] }), CUR), "", "實習生不動");
  assert.equal(PE.accountPlan(person({ profile_id: null, role: null, positions: [pos(CUR)] }), CUR), "", "沒有帳號的人沒有東西可以改");
  assert.equal(PE.accountPlan(person(), ""), "", "不知道這一屆是哪一屆就不判斷");
});

test("★ 這是不是他這一屆最後一筆職位（刪掉就不再是幹部）", () => {
  const one = person({ positions: [pos(OLD), pos(CUR)] });
  assert.equal(PE.lastPosition(one, CUR, CUR), true);
  assert.equal(PE.lastPosition(one, OLD, CUR), false, "刪的是以前的屆，這一屆的還在");
  assert.equal(PE.lastPosition(person({ positions: [pos(CUR, "A"), pos(CUR, "B")] }), CUR, CUR), false, "這一屆還有另一筆");
  assert.equal(PE.lastPosition(person({ role: "alumni", positions: [pos(CUR)] }), CUR, CUR), false, "帳號本來就不是幹部");
  assert.equal(PE.lastPosition(person({ profile_id: null, positions: [pos(CUR)] }), CUR, CUR), false, "沒有帳號");
});

test("那個人的頁面多一行：帳號是哪一種、為什麼", () => {
  PE.setLang("en");
  assert.match(PE.accountLineHTML(person({ positions: [pos(CUR)] }), CUR), /id="pe-acct"[^>]*>[^<]*member/i);
  assert.match(PE.accountLineHTML(person({ role: "connection" }), CUR), /BT friend/);
  assert.match(PE.accountLineHTML(person({ profile_id: null, role: null }), CUR), /No login/);
  PE.setLang("zh");
  assert.match(PE.accountLineHTML(person({ role: "alumni", positions: [pos(OLD)] }), CUR), /校友/);
});

test("★ 名單那一頁：刪最後一筆職位會先講清楚再把帳號對回去；兩顆鈕都叫 account_follow", () => {
  const m = read("admin/people/src/main.js"), d = read("admin/people/src/data.js"), s = read("admin/people/src/strings.js");
  assert.match(d, /export const accountFollow\s*=\s*person => rpc\("account_follow", \{ p_person: person \}\)/);
  assert.match(m, /UI\.lastPosition\(/);
  assert.match(m, /confirm\.deleteLast/);
  assert.match(m, /act === "account-follow"/);
  assert.match(s, /"confirm\.deleteLast"/);
  // 刪職位那一支本身沒有改：改 team 是先刪再加，資料庫自己降的話每改一次就收回一次存取
  const sql = read("supabase/migrations/2027-02-11-account-follows-roles.sql");
  assert.doesNotMatch(sql.replace(/^\s*--.*$/gm, ""), /function public\.delete_position/);
});

test("★ 紀錄那一頁：帳號那一行、對不上的時候一顆鈕、拿掉最後一屆之後把帳號對回去", () => {
  RC.setLang("en");
  const S = { personTerms: { can_edit: true, terms: [{ id: CUR, status: "current" }, { id: OLD, status: "ended" }], positions: [{ term: CUR, title_en: "Associate", team: "Curriculum Team" }] } };
  const d = role => ({ person: { id: "p1", has_account: true, role, kind: "member" }, positions: [] });
  assert.equal(RC.acctPlan(d("connection"), S), "join");
  assert.equal(RC.acctPlan(d("cadre"), S), "");
  assert.equal(RC.acctPlan(d("cadre"), { personTerms: { ...S.personTerms, positions: [] } }), "leave");
  assert.equal(RC.acctPlan(d("alumni"), { personTerms: { ...S.personTerms, positions: [{ term: OLD }] } }), "");
  assert.equal(RC.acctPlan({ person: { id: "p1", has_account: false } }, S), "");
  assert.equal(RC.acctPlan(d("cadre"), { personTerms: null }), "", "不知道屆別就不判斷");
  assert.match(RC.acctLineHTML(d("connection"), S), /data-act="acct-follow"/, "對不上、而且他加得了職位：一顆鈕");
  assert.doesNotMatch(RC.acctLineHTML(d("connection"), { personTerms: { ...S.personTerms, can_edit: false } }), /data-act="acct-follow"/, "加不了職位的人沒有那顆鈕");
  assert.doesNotMatch(RC.acctLineHTML(d("cadre"), S), /data-act="acct-follow"/);
  assert.match(RC.acctLineHTML(d("cadre"), S), /id="rc-acct"/);
  RC.setLang("zh");
  const m = read("admin/records/src/main.js"), dd = read("admin/records/src/data.js");
  assert.match(dd, /accountFollow/);
  assert.match(m, /act === "acct-follow"/);
  assert.match(m, /pt\.removeLastAsk/);
});

test("★ 遷移檔的形狀", () => {
  const sql = read("supabase/migrations/2027-02-11-account-follows-roles.sql");
  const body = sql.slice(0, sql.indexOf("\ncommit;")).replace(/^\s*--.*$/gm, "");
  assert.match(body, /^begin;/m);
  assert.doesNotMatch(body, /create table|alter table|create policy|drop policy/i, "不動表、不動政策");
  // 算的那一支與升的那一支前端叫不到
  assert.match(body, /revoke all on function public\.account_type_for\(uuid\) from public, anon, authenticated;/);
  assert.match(body, /revoke all on function public\.account_join\(uuid\) from public, anon, authenticated;/);
  // 升：只動校友、朋友、學員；最高兩級只有 President 能直接給
  const join = body.slice(body.indexOf("function public.account_join"), body.indexOf("function public.positions_account_trg"));
  assert.match(join, /not in \('alumni', 'connection', 'student'\)/);
  assert.match(join, /president_only_promotion/);
  assert.match(join, /log_role_change/);
  // trigger 只在加或搬職位的時候跑，刪的時候不跑
  assert.match(body, /create trigger positions_account after insert or update of term_id, person_id on public\.positions/);
  assert.doesNotMatch(body, /create trigger positions_account[^;]*delete/i);
  // 對回去那一支：門、不能對自己、校友與朋友與學員之間不互相改
  const follow = body.slice(body.indexOf("function public.account_follow"), body.indexOf("function public.roster"));
  assert.match(follow, /perform public\.require_senior\(\);/);
  assert.match(follow, /cannot_end_self/);
  assert.match(follow, /if v_role <> 'cadre' then return/);
  assert.match(body, /revoke all on function public\.account_follow\(uuid\) from public, anon;/);
  // 這一支跑的時候不改任何一列帳號（只有函式與 trigger）
  assert.doesNotMatch(body.replace(/\$\$[\s\S]*?\$\$/g, "").replace(/\$function\$[\s\S]*?\$function\$/g, ""), /update\s+(public\.)?profiles|delete from/i);
  assert.match(read("scripts/db/smoke.sh"), /2027-02-11-account-follows-roles\.sql/, "smoke 的清單是寫死的，要補");
});
