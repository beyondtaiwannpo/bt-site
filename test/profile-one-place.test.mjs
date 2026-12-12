// 個人檔案重做的最後兩批（2027-02-10，supabase/migrations/2027-02-10-speaker-answered.sql）。
// Paul 2026-12-03 看過做法回「Yes, build it」的第 3、4 項：
//   3.「Alumni story becomes a tab; Settings loses its duplicate sections for outside people.」
//   4.「Event editor shows which speakers have answered.」
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";
import * as ST from "../settings/src/ui.js";
import * as F from "../admin/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SERVER = { person: { name_zh: "", name_en: "Demo Alumni", school: "" }, profile: { story: {} }, contacts: {}, education: [], career: [], events: [], sets: [] };
// 2026-12-11 稍晚：「關於我」與內建的六題拿掉了，要有別的分頁就要有一套題目。
const ONE_SET = { id: "set-1", title: "更多關於你", intro: "", lang: "zh", for_labels: ["everyone"], questions: [{ id: "q1", key: "nickname", type: "short", label: "怎麼稱呼你？", options: [], config: {}, logic: [] }] };
const MINE = { city: "Taipei", country: "Taiwan", job_title: "Student", job_org: "Example University", field: "Robotics", bio: "A short bio.", offer_speak: true, offer_mentor: false };
const acct = (x = {}) => ({ id: "u1", role: "alumni", email: "a@b.c", name_en: "Demo Alumni", ...x });

test("★ 校友的檔案多一個分頁「校友頁」：排最後，別人沒有", () => {
  const s = P.fromServer(SERVER);
  // 2026-12-11：「學經歷」「關於我」與內建的六題都拿掉了。沒有題目的校友只有這一頁；有題目的，校友頁排在每一套題目後面。
  assert.deepEqual(P.tabsOf(s).map(x => x.k), ["empty"], "不是校友的人沒有這一頁");
  s.alumni = { state: "none" };
  assert.deepEqual(P.tabsOf(s).map(x => x.k), ["alumni"], "有校友頁就不用那一頁「現在沒有要填的」");
  const withSet = Object.assign(P.fromServer(Object.assign({}, SERVER, { sets: [ONE_SET] })), { alumni: { state: "none" } });
  const tabs = P.tabsOf(withSet);
  assert.deepEqual(tabs.map(x => x.k), ["set", "alumni"]);
  assert.equal(P.tabLabel(tabs[1], false), "校友頁");
  assert.equal(P.tabLabel(tabs[1], true), "Alumni page");
  assert.deepEqual(P.tabsOf(P.fromServer(Object.assign({}, SERVER, { sets: [ONE_SET] }))).map(x => x.k), ["set"], "有題目但不是校友的人照舊沒有");
});

test("校友故事現在的狀態：沒寫、還沒填完、等核可、已經在校友頁上", () => {
  assert.equal(P.alumniState(null), "none");
  assert.equal(P.alumniState({ public_story: false, story_approved: false }), "draft");
  assert.equal(P.alumniState({ public_story: true, story_approved: false }), "pending");
  assert.equal(P.alumniState({ public_story: true, story_approved: true }), "live");
  assert.equal(P.alumniState({ public_story: false, story_approved: true }), "draft", "沒勾公開就不算在頁面上");
});

test("★ 「校友頁」那一頁：寫明會出現在哪裡、現在的狀態、一顆鈕到寫故事的地方；沒有儲存、沒有滿 18 歲那個勾", () => {
  const s = Object.assign(P.fromServer(Object.assign({}, SERVER, { sets: [ONE_SET] })), { alumni: { state: "pending" } });
  for (const en of [false, true]) {
    const h = P.formHTML(s, { step: 2, en, meta: { self: true } });
    assert.match(h, /data-go="2" data-tab="alumni" aria-current="page"/);
    assert.match(h, /data-shows="showsAlumni"/);
    assert.match(h, /data-alumni="pending"/);
    assert.match(h, /href="\.\.\/settings\/#story"/);
    assert.doesNotMatch(h, /data-nav="save"/, "這一頁沒有東西要存");
    assert.doesNotMatch(h, /name="adult"/);
    assert.doesNotMatch(h, /pf-keep/, "「按儲存才算數」那一句在這一頁沒有意義");
  }
  assert.match(P.formHTML(s, { step: 2, en: true, meta: { self: true } }), /Co-President/);
  // 別的分頁（題目那一頁）照舊有儲存；拿連結的人在題目那一頁的那顆鈕不會寫「接著填校友頁」（那一頁沒有東西可以存）
  assert.match(P.formHTML(s, { step: 1, en: true, meta: { self: true } }), /data-nav="save"/);
  assert.match(P.formHTML(s, { step: 1, en: true, meta: {} }), /data-nav="save">Save</);
  // 四種狀態各有一句
  const seen = new Set();
  for (const st of ["none", "draft", "pending", "live"]) {
    const h = P.formHTML(Object.assign(P.fromServer(SERVER), { alumni: { state: st } }), { step: 1, en: true, meta: { self: true } });
    const m = h.match(/data-alumni="[a-z]+">([^<]+)</);
    assert.ok(m && m[1].length > 10, st); seen.add(m[1]);
  }
  assert.equal(seen.size, 4);
});

test("草稿不帶「校友頁」那一格（每次照資料庫現在的狀態）", () => {
  const mem = {}; const store = { setItem: (k, v) => { mem[k] = v; }, getItem: k => mem[k] || null, removeItem: k => { delete mem[k]; } };
  const s = Object.assign(P.fromServer(SERVER), { alumni: { state: "live" } });
  P.draftSave("t".repeat(64), s, 1, "", store);
  assert.doesNotMatch(Object.values(mem).join(""), /alumni/);
});

test("★ /profile/ 只在登入的人身上問校友故事，而且只讀自己那一列", () => {
  const m = read("profile/src/main.js");
  assert.match(m, /from\("alumni_stories"\)\s*\.select\("public_story, story_approved"\)\s*\.eq\("id", /, "只拿兩格、只拿自己的");
  assert.match(m, /const selfP = S\.self \? selfTabs\(S\.uid\) : null;/, "拿連結、沒登入的人不問");
  assert.match(m, /if \(me\.role !== "alumni"\) return;/, "不是校友不問校友故事");
  assert.doesNotMatch(m, /from\("alumni_stories"\)[^;]*\.(insert|update|upsert|delete)\(/, "這一頁不寫校友故事");
});

test("★ 設定頁：有檔案頁的校友不再有那八格，換成一條到「我的檔案」的路；沒有檔案頁的校友與幹部照舊", () => {
  ST.setLang("en");
  const page = ST.settingsHTML(acct(), "", false, null, [], null, null, { ...MINE, page: true });
  assert.doesNotMatch(page, /data-autosave="mine"/, "同一份資料不問兩次");
  assert.match(page, /href="\.\.\/profile\/"/);
  const none = ST.settingsHTML(acct(), "", false, null, [], null, null, { ...MINE, page: false });
  assert.match(none, /data-autosave="mine"/, "沒有檔案頁的校友照舊在這裡填");
  assert.doesNotMatch(none, /href="\.\.\/profile\/"/);
  assert.match(ST.settingsHTML(acct(), "", false, null, [], null, null, MINE), /data-autosave="mine"/, "遷移檔還沒跑（沒有 page 那一格）照舊");
  // 「我的故事」那一頁：有檔案頁的校友多一條回去的路，別人沒有
  assert.match(ST.storyPageHTML(acct(), "", null, [], null, { ...MINE, page: true }), /href="\.\.\/profile\/"/);
  assert.doesNotMatch(ST.storyPageHTML(acct(), "", null, [], null, MINE), /href="\.\.\/profile\/"/);
  // 2027-02-12：幹部也有 /profile/ 那一頁了（test/profile-for-members.test.mjs）。資料庫對幹部回 page: false（那一支還沒跑）的時候照舊。
  const cadre = ST.settingsHTML(acct({ role: "cadre" }), "", false, null, [], null, null, { ...MINE, page: false });
  assert.match(cadre, /data-autosave="mine"/);
  assert.doesNotMatch(cadre, /href="\.\.\/profile\/"/);
  ST.setLang("zh");
});

test("★ 活動編輯頁：每一位講者一句話，講他答了幾題、活動頁上看不看得到", () => {
  F.setLang("en");
  const sp = x => ({ id: "s1", person_id: "p1", display_name: "Demo Speaker", consent: true, answered: 0, shared: false, ...x });
  assert.equal(F.evSpeakerAnswers(sp({ person_id: null })), "", "沒連到名單的不講");
  assert.equal(F.evSpeakerAnswers(sp({ answered: undefined })), "", "遷移檔還沒跑就不講，不是印 0");
  assert.match(F.evSpeakerAnswers(sp()), /data-sp-ans="none"/);
  assert.match(F.evSpeakerAnswers(sp({ answered: 3, shared: true })), /data-sp-ans="shown"[^>]*>[^<]*3/);
  assert.match(F.evSpeakerAnswers(sp({ answered: 3, shared: false })), /data-sp-ans="unshared"/);
  assert.match(F.evSpeakerAnswers(sp({ answered: 2, shared: true, consent: false })), /data-sp-ans="hidden"/);
  // 收著的那一行也看得到（不用一位一位打開）
  assert.match(F.evSpeakerAnsTag(sp({ answered: 3, shared: true })), /class="tag[^"]*"[^>]*>[^<]*3/);
  assert.match(F.evSpeakerAnsTag(sp()), /class="tag draft"/);
  assert.equal(F.evSpeakerAnsTag(sp({ answered: undefined })), "");
  assert.equal(F.evSpeakerAnsTag(sp({ person_id: null })), "");
  F.setLang("zh");
  assert.match(F.evSpeakerAnswers(sp({ answered: 3, shared: true })), /3 題/);
});

test("★ 遷移檔的形狀：兩支函式、門沒有鬆、沒有新的表或政策", () => {
  const sql = read("supabase/migrations/2027-02-10-speaker-answered.sql");
  const body = sql.slice(0, sql.indexOf("\ncommit;"));
  assert.match(body, /^begin;/m);
  assert.doesNotMatch(body.replace(/^\s*--.*$/gm, ""), /create table|alter table|create policy|drop policy|insert into|delete from|\bupdate\s+public\./i, "不動表、不動政策、不改任何一列");
  // 講者答了幾題：照舊只給那一場的編輯者，算的是給講者的那幾套
  const ev = body.slice(body.indexOf("function public.event_speakers_list"));
  assert.match(ev, /if not public\.can_edit\(e\.workspace_id\) then raise exception 'not_event_editor'/);
  assert.match(ev, /'answered',[\s\S]*'speaker' = any \(f\.for_labels\)/);
  assert.match(ev, /'shared',/);
  assert.match(body, /revoke all on function public\.event_speakers_list\(uuid\) from public, anon;/);
  // 自己的檔案：多一格 page，只有校友、只有 BT 給過連結的人
  const my = body.slice(body.indexOf("function public.rc_my_profile()"), body.indexOf("function public.event_speakers_list"));
  assert.match(my, /'page',[\s\S]*pr\.role = 'alumni'[\s\S]*rc_profile_links/);
  assert.match(my, /where pe\.profile_id = auth\.uid\(\)/, "照舊只回自己的");
  assert.match(body, /revoke all on function public\.rc_my_profile\(\) from public, anon;/);
  assert.match(read("scripts/db/smoke.sh"), /2027-02-10-speaker-answered\.sql/, "smoke 的清單是寫死的，要補");
});
