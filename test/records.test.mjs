import { readFileSync } from "node:fs";
// BT Records（2026-12-01）的純函式：記分卡怎麼算、固定題目怎麼變成題目清單、結果怎麼統計、CSV、名單。
// 資料庫那一半（誰讀得到、誰改得動）在 scripts/db/smoke.sh 的「BT Records」那一段。資料全是假的。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as UI from "../admin/records/src/ui.js";

UI.setLang("en");

test("記分卡：四個數字從資料庫回的 numbers 來，沒資料是 null 不是 0；跟上一場比正數是進步", () => {
  const n = UI.scorecard({ registered: 40, attended: 30, attendance_rate: "75.0", recommend_avg: "4.25", recommend_n: 20, useful_avg: null, responses: 22, response_rate: "73.3" });
  assert.equal(n.attendance, 75); assert.equal(n.recommend, 4.25); assert.equal(n.useful, null); assert.equal(n.responses, 22);
  assert.equal(UI.scorecard(null).responses, 0);
  assert.equal(UI.delta(4.25, 4.0), 0.25); assert.equal(UI.delta(3.5, 4.0), -0.5); assert.equal(UI.delta(4, null), null);
  assert.equal(UI.fmtDelta(0.25), "+0.25"); assert.equal(UI.fmtDelta(-5, "%"), "-5%"); assert.equal(UI.fmtDelta(null), "");
  assert.equal(UI.fmtPct(null), "–"); assert.equal(UI.fmtPct(66.7), "67%"); assert.equal(UI.fmtNum(4), "4.00");
});

test("★ 固定題目：每一種回饋表都有 recommend 或 useful 那種跨年可以比的 key，照語言出字，選項也跟著語言", () => {
  for (const kind of ["post-event", "alumni-yearly", "pair-mentee", "pair-mentor"]) {
    const zh = UI.templateQuestions(kind, "zh"), en = UI.templateQuestions(kind, "en");
    assert.ok(zh.length >= 5, kind);
    assert.deepEqual(zh.map(q => q.key), en.map(q => q.key), `${kind} 兩個語言的 key 一樣`);
    assert.ok(zh.every(q => /^[a-z][a-z0-9_]{0,29}$/.test(q.key)), `${kind} 的 key 合法`);
    assert.ok(zh.every(q => q.label && q.label !== en.find(x => x.key === q.key).label), `${kind} 中英文字不一樣`);
    for (const q of zh) if (q.type === "single" || q.type === "multi") assert.ok(q.options.length >= 2, `${kind}.${q.key} 有選項`);
  }
  const pe = UI.templateQuestions("post-event", "en");
  assert.ok(pe.some(q => q.key === "recommend" && q.type === "scale" && q.required), "活動後回饋的 recommend 是必填的分數題");
  assert.ok(pe.some(q => q.key === "change" && q.type === "long"));
  assert.deepEqual(UI.templateQuestions("nope", "en"), []);
  // 年齡不是題目：填寫頁另外問「18 歲以下嗎」，不問生日（計畫 6b）。
  assert.ok(!pe.some(q => /birth|生日/i.test(q.label)));
});

test("結果統計：分數題平均與分布、單選計票、文字題列出來；CSV 匿名不印名字、印 key", () => {
  const qs = [{ id: "q1", key: "recommend", type: "scale", label: "Recommend?", scale_min: 1, scale_max: 5 }, { id: "q2", key: "first_time", type: "single", label: "First?", options: ["Yes", "No"] }, { id: "q3", key: "change", type: "long", label: "Change?" }];
  const rs = [{ id: "r1", answers: { q1: "5", q2: "Yes", q3: "shorter day" }, submitted_at: "2026-11-07", age_band: "under18" }, { id: "r2", answers: { q1: "3", q2: "No" }, submitted_at: "2026-11-07", age_band: "18plus", contact_ok: true }];
  const s = UI.summarize(qs, rs);
  assert.equal(s[0].avg, 4); assert.deepEqual(s[0].dist.map(d => d.n), [0, 0, 1, 0, 1]);
  assert.deepEqual(s[1].counts, [{ option: "Yes", n: 1 }, { option: "No", n: 1 }]);
  assert.equal(s[2].texts.length, 1);
  const csv = UI.resultsCSV(qs, rs, true);
  assert.match(csv, /^﻿When,Age,Contact ok,recommend · Recommend\?/);
  assert.doesNotMatch(csv, /Who/);
  assert.match(csv, /Under 18/); assert.match(csv, /yes/);
  assert.equal(UI.csvFilename("Winter Bootcamp 2027 · feedback"), "bt-winter-bootcamp-2027-feedback.csv");
  assert.match(UI.yearlyCSV([{ term_id: "2026-27", kind: "bootcamp", title_en: "Winter", numbers: { registered: 40, attended: 30, responses: 22, recommend_avg: 4.3, recommend_n: 20 }, review: { we_change: "shorter" } }]), /2026-27,bootcamp,1,40,30,75,22,4.3,,Winter: shorter/);
});

test("名單：配對回饋只點名；名單的開關與比對跟內部表單一樣", () => {
  const PEOPLE = [{ id: "p1", name: "Alex Chen", team: "Marketing Team", rank: "member" }, { id: "p2", name: "Bea Lin", team: "Mentorship Team", rank: "director" }];
  assert.deepEqual(UI.peopleIn(PEOPLE, [{ kind: "team", value: "mentorship team" }]).map(p => p.id), ["p2"]);
  assert.deepEqual(UI.peopleIn(PEOPLE, [{ kind: "person", value: "p1" }, { kind: "rank", value: "director" }]).map(p => p.id), ["p1", "p2"]);
  let it = UI.toggleItem([], { kind: "person", value: "p1" }); it = UI.toggleItem(it, { kind: "person", value: "p1" });
  assert.deepEqual(it, []);
  assert.deepEqual(UI.audOf([{ role: "reader", kind: "person", value: "p2" }, { role: "editor", kind: "rank", value: "director" }], "reader"), [{ kind: "person", value: "p2" }]);
  assert.deepEqual(UI.findPeople(PEOPLE, "bea").map(p => p.id), ["p2"]);
});

test("畫面：記分卡頁印四個數字與上一場的差；一場活動的頁面有檢討框；配對回饋的名單頁沒有職級與 team 的 chip", () => {
  const ev = { id: "e1", kind: "bootcamp", term_id: "2026-27", title_zh: "冬令營", title_en: "Winter camp", starts_at: "2027-01-30T01:00:00Z", numbers: { registered: 40, attended: 30, attendance_rate: 75, recommend_avg: 4.2, recommend_n: 20, useful_avg: 3.9, responses: 22 }, review: { we_change: "shorter day 2" } };
  const prev = { id: "e0", kind: "bootcamp", title_en: "Summer camp", starts_at: "2026-06-06T01:00:00Z", numbers: { registered: 30, attended: 20, attendance_rate: 66.7, recommend_avg: 4.0, recommend_n: 15, useful_avg: 4.1, responses: 18 }, review: { we_change: "more alumni" } };
  const ov = UI.overviewHTML({ can_view: true, counts: { people: 250 }, events: [ev] }, "");
  assert.match(ov, /75%/); assert.match(ov, /4\.20/); assert.match(ov, /shorter day 2/); assert.match(ov, /2026-27/);
  const page = UI.eventHTML({ event: ev, previous: prev, can_edit: true, sessions: [], participation: [], forms: [], comments: [], scales: [], review: {} }, { boot: { terms: [], can_manage: true }, msg: "", busy: false });
  assert.match(page, /\+8%/, "出席率跟上一場比");
  assert.match(page, /\+0\.20/, "推薦分數跟上一場比");
  assert.match(page, /more alumni/, "上一場說要改的印出來問改了沒");
  assert.match(page, /name="we_change"/);
  assert.match(page, /data-act="part-add"/);
  const aud = UI.audienceHTML({ form: { kind: "pair-mentee", owner_name: "x" }, can_edit: true, can_manage: true }, [{ id: "p1", name: "A", team: "Mentorship Team", rank: "member" }], { reader: [], editor: [] }, { reader: [], editor: [] }, {}, "", false);
  assert.doesNotMatch(aud, /data-kind="team"/); assert.doesNotMatch(aud, /data-kind="rank"/);
  assert.match(aud, /tf-find/);
  const aud2 = UI.audienceHTML({ form: { kind: "post-event" }, can_edit: true, can_manage: true }, [{ id: "p1", name: "A", team: "Mentorship Team", rank: "member" }], { reader: [], editor: [] }, { reader: [], editor: [] }, {}, "", false);
  assert.match(aud2, /data-kind="team"/);
});

test("畫面：結果頁匿名不印名字、印未成年提醒；人的頁面有去向與移除；年度比較印 ✓ ✗", () => {
  const r = { form: { id: "f1", title: "Feedback", kind: "post-event", status: "open", anonymous: true, token: "abc", responses: 1 }, questions: [{ id: "q1", key: "recommend", type: "scale", label: "R", scale_min: 1, scale_max: 5 }], responses: [{ id: "r1", name: "", answers: { q1: "4" }, submitted_at: "2026-11-07", age_band: "under18" }], can_edit: true };
  const res = UI.resultsHTML(r, "", {});
  assert.doesNotMatch(res, /<th>Who<\/th>/); assert.match(res, /minors/i); assert.match(res, /Average 4/);
  assert.match(UI.formHeadHTML(r, "results"), /data-act="fx-share"/, "2026-12-07 填寫連結改成頁首的「分享」，按了才看得到連結");
  assert.equal(UI.feedbackURL("abc").split("/feedback/")[1], "?t=abc");
  const p = UI.personHTML({ person: { id: "p1", name: "學員丁", kind: "student", school: "中山女高" }, participation: [], pairs: [], outcomes: [{ id: "o1", kind: "admitted", institution: "UW", year: 2027, visibility: "internal", source: "mentorship" }], responses: [] }, { boot: { can_manage: true }, me: { pres: true }, msg: "" });
  assert.match(p, /UW/); assert.match(p, /data-act="forget"/); assert.match(p, /data-oadd/);
  const EV = [
    { id: "w", term_id: "2026-27", kind: "bootcamp", team: "Curriculum Team", title_en: "W", numbers: { registered: 40, attended: 30, responses: 25, recommend_avg: 4.0, recommend_n: 20 }, review: { we_change: "a", change_happened: true } },
    { id: "s", term_id: "2026-27", kind: "bootcamp", team: "Curriculum Team", title_en: "S", numbers: { registered: 30, attended: 20, responses: 15, recommend_avg: 4.5, recommend_n: 10 }, review: { we_change: "b", change_happened: false } },
    { id: "f", term_id: "2025-26", kind: "bootcamp", team: "Curriculum Team", title_en: "F", numbers: { registered: 20, attended: 10, responses: 0 } },
    { id: "m", term_id: "2025-26", kind: "mentorship-term", team: "Mentorship Team", title_en: "M", numbers: { registered: 12, attended: 12 } },
  ];
  const y = UI.yearlyHTML({ boot: { events: EV }, yf: {}, msg: "" });
  assert.match(y, /a ✓/); assert.match(y, /b ✗/); assert.match(y, /50\/70/); assert.match(y, /10\/20/);
});

// 名錄（2026-12-03）：搜尋與篩選是純函式，假資料，沒有真人。
test("★ 名錄：搜尋忽略大小寫與空格；篩選身分、帳號、team、學校、畢業年、屆別、活動、國家；選項帶人數", () => {
  const L = [
    { id: "a", name: "En Lo", name_en: "En Lo", kind: "student", school: "TFG", grad_year: 2027, has_account: false, role: null, team: null, terms: ["2025-26"], events: ["e1"], countries: [], n: 1 },
    { id: "b", name: "Ann Chen", name_en: "Ann Chen", name_zh: "陳安", kind: "member", school: "", has_account: true, role: "cadre", team: "Curriculum Team, Marketing Team", terms: ["2025-26", "2026-27"], events: ["e1", "e2"], countries: ["US"], n: 2 },
    { id: "c", name: "Guest One", name_en: "Guest One", kind: "guest", school: "Wagor", has_account: true, role: "alumni", team: "", terms: ["2024-25"], events: [], countries: ["US", "Canada"], n: 0 },
  ];
  const ids = (q, f) => UI.filterDirectory(L, q, f).map(p => p.id);
  assert.deepEqual(ids("enlo"), ["a"]); assert.deepEqual(ids("陳"), ["b"]); assert.deepEqual(ids("wag"), ["c"]);
  assert.deepEqual(ids("", { kind: "member" }), ["b"]);
  assert.deepEqual(ids("", { role: "none" }), ["a"]); assert.deepEqual(ids("", { role: "alumni" }), ["c"]);
  assert.deepEqual(ids("", { team: "Marketing Team" }), ["b"]);
  assert.deepEqual(ids("", { school: "TFG" }), ["a"]); assert.deepEqual(ids("", { grad: "2027" }), ["a"]);
  // 2026-12-10：別名找得到、讀過的學校篩得到、學校選項連舊學校一起算（同一人同一所只算一次）
  const L2 = L.concat([{ id: "d", name: "Yun Tsai", name_en: "Yun Tsai", name_zh: "蔡昀蓁", kind: "student", school: "UWC Costa Rica", schools: ["UWC Costa Rica", "TFG"], aliases: ["Alecia Tsai"], terms: [], events: [], countries: [], n: 1 }]);
  const ids2 = (q, f) => UI.filterDirectory(L2, q, f).map(p => p.id);
  assert.deepEqual(ids2("alecia"), ["d"]); assert.deepEqual(ids2("", { school: "TFG" }), ["a", "d"]); assert.deepEqual(ids2("", { school: "UWC Costa Rica" }), ["d"]);
  assert.deepEqual(UI.dirOptions(L2, []).school.find(([k]) => k === "TFG"), ["TFG", 2]); assert.deepEqual(UI.dirOptions(L2, []).school.find(([k]) => k === "UWC Costa Rica"), ["UWC Costa Rica", 1]);
  assert.deepEqual(ids("", { term: "2025-26" }), ["a", "b"]); assert.deepEqual(ids("", { event: "e2" }), ["b"]);
  assert.deepEqual(ids("", { country: "US" }), ["b", "c"]); assert.deepEqual(ids("ann", { country: "Canada" }), []);
  const o = UI.dirOptions(L, [{ id: "e1", slug: "camp", title_en: "Camp" }, { id: "e2", slug: "fair", title_en: "Fair" }]);
  assert.deepEqual(o.team, [["Curriculum Team", 1], ["Marketing Team", 1]]);
  assert.deepEqual(o.event.map(x => [x[0], x[1], x[2]]), [["e1", 2, "Camp"], ["e2", 1, "Fair"]]);
  assert.deepEqual(o.role, [["alumni", 1], ["cadre", 1], ["none", 1]], "人數一樣就照字母排");
  assert.deepEqual(o.country, [["US", 2], ["Canada", 1]]);
});

test("★ 名錄是主畫面：三個分頁帶人數，重複的在自己那頁，篩選下拉與人數都在；沒跑遷移檔時說哪一支", () => {
  const dir = [{ id: "a", name: "Someone", kind: "student", school: "S", has_account: false, terms: [], events: [], countries: [], n: 0 }];
  const boot = { can_manage: true, duplicates: [{ a: "x", a_name: "A", a_kind: "student", b: "y", b_name: "A", b_kind: "guest" }], events: [], counts: { people: 1 } };
  const h = UI.peopleHTML(boot, { boot, dir, df: {}, pq: "", msg: "", ptab: "dir", dfOpen: true });   // 2026-11-25：篩選按開才印
  assert.match(h, /data-act="ptab" data-t="dups"/); assert.match(h, /Directory \(1\)|名錄（1）/); assert.match(h, /duplicates \(1\)|可能重複（1）/);
  assert.match(h, /class="rc-dfilter"/); assert.match(h, /data-dir-count/); assert.match(h, /data-act="open-person" data-id="a"/);
  assert.doesNotMatch(h, /data-act="dup-merge"/, "重複那一組不在名錄分頁上");
  const d = UI.peopleHTML(boot, { boot, dir, df: {}, pq: "", msg: "", ptab: "dups" });
  assert.match(d, /data-act="dup-merge"/); assert.doesNotMatch(d, /rc-dfilter/);
  const v = UI.peopleHTML({ ...boot, can_manage: false }, { boot: { ...boot, can_manage: false }, dir, df: {}, pq: "", msg: "", ptab: "dir" });
  assert.doesNotMatch(v, /data-t="add"/, "看的人沒有「加一個人」");
  const e = UI.peopleHTML(boot, { boot, dir: null, dirErr: UI.T("dir.noFn"), df: {}, pq: "", msg: "", ptab: "dir" });
  assert.match(e, /2026-12-03-records-directory\.sql/);
  const f = UI.peopleHTML(boot, { boot, dir, df: { kind: "member" }, pq: "", msg: "", ptab: "dir" });
  assert.match(f, /data-act="dir-clear"/); assert.match(f, /0 of 1|0 個人（全部 1）/);
});

// 年度比較（2026-12-04 改版）：篩選、每屆每種一列、合計、同一種活動一屆一欄；空的列與欄不印。
test("★ 年度比較：每屆每種一列加權平均、合計、篩選、比較表只留有數字的欄", () => {
  const EV = [
    { id: "w", term_id: "2026-27", kind: "bootcamp", team: "Curriculum Team", title_en: "W", numbers: { registered: 40, attended: 30, responses: 25, recommend_avg: 4.0, recommend_n: 20 }, review: { we_change: "a", change_happened: true } },
    { id: "s", term_id: "2026-27", kind: "bootcamp", team: "Curriculum Team", title_en: "S", numbers: { registered: 30, attended: 20, responses: 15, recommend_avg: 4.5, recommend_n: 10 } },
    { id: "f", term_id: "2025-26", kind: "bootcamp", team: "Curriculum Team", title_en: "F", numbers: { registered: 20, attended: 10, responses: 0 } },
    { id: "m", term_id: "2025-26", kind: "mentorship-term", team: "Mentorship Team", title_en: "M", numbers: { registered: 12, attended: 12 } },
    { id: "x", term_id: "", kind: "other", team: "", title_en: "X", numbers: {} },
  ];
  const rows = UI.yearlyRows(EV);
  assert.deepEqual(rows.map(r => [r.term_id, r.kind, r.events, r.registered, r.attended, r.rate, r.recommend_avg]), [
    ["2026-27", "bootcamp", 2, 70, 50, 71.4, 4.17], ["2025-26", "bootcamp", 1, 20, 10, 50, null], ["2025-26", "mentorship-term", 1, 12, 12, 100, null], ["", "other", 1, 0, 0, null, null]]);
  const t = UI.yearlyTotals(rows); assert.equal(t.events, 5); assert.equal(t.registered, 102); assert.equal(t.rate, 70.6);
  assert.deepEqual(UI.yearlyFilter(EV, { team: "Mentorship Team" }).map(e => e.id), ["m"]);
  assert.deepEqual(UI.yearlyFilter(EV, { term: "2026-27", kind: "bootcamp" }).map(e => e.id), ["w", "s"]);
  const c = UI.compareTable(rows, "attended");
  assert.deepEqual(c.terms, ["2026-27", "2025-26", ""]); assert.deepEqual(c.kinds, ["bootcamp", "mentorship-term", "other"]);
  assert.deepEqual(c.cells, [[50, 10, null], [null, 12, null], [null, null, 0]]);
  const r = UI.compareTable(rows, "recommend");
  assert.deepEqual(r.terms, ["2026-27"], "沒有推薦分數的屆別不印那一欄"); assert.deepEqual(r.kinds, ["bootcamp"]); assert.deepEqual(r.cells, [[4.17]]);
  const h = UI.yearlyHTML({ boot: { events: EV }, yf: { kind: "bootcamp", metric: "rate" }, msg: "" });
  assert.match(h, /class="rc-yfilter"/); assert.match(h, /data-act="yr-clear"/); assert.match(h, /3 events in this view|3 場活動/); assert.match(h, /class="total"/);
  assert.match(h, /rc-compare/); assert.match(h, /71\.4/); assert.doesNotMatch(h, /<td><span class="tag">Mentorship term/, "篩掉的種類不在表裡（下拉裡還在）");
  const one = UI.yearlyHTML({ boot: { events: EV.slice(0, 2) }, yf: {}, msg: "" });
  assert.doesNotMatch(one, /class="total"/, "只有一列就不印合計"); assert.doesNotMatch(one, /rc-compare/, "只有一屆沒有東西可以比");
});

// 可能重複兩欄並排、一個人的頁面加進活動、活動頁從名單選人（2026-12-05）。假資料。
test("★ 同名一群一張卡：N 欄、不一樣的格子標 diff、建議留的那欄有 tag、radio 留哪欄、checkbox 預設只勾判成 same 的（說過不是的不勾）；dupPick 讀得回來；沒有摘要退回名字", () => {
  const g = { key: "k", name: "Same Name", suggest: "y", not_same: [["x", "z"]],
    members: [
      { id: "x", name: "Same Name", name_en: "Same Name", kind: "student", school: "TFG", grad_year: 2027, has_account: false, emails: ["a@x.io"], vs_keep: { verdict: "same", same: ["school_same"], diff: [] }, n_events: 1, events: [{ title: "Camp", year: 2025, role: "student" }], n_pairs: 0, n_outcomes: 0, n_answers: 0, created_at: "2026-11-07T00:00:00Z" },
      { id: "y", name: "Same Name", name_zh: "同名", name_en: "Same Name", kind: "member", school: "TFG", has_account: true, role: "cadre", emails: [], n_events: 3, events: [], n_pairs: 1, n_outcomes: 1, n_answers: 2, created_at: "2026-11-01T00:00:00Z" },
      { id: "z", name: "same name", name_en: "same name", kind: "guest", school: "Wagor", has_account: false, emails: ["b@x.io", "c@x.io"], vs_keep: { verdict: "same", same: ["roster_twice"], diff: [] }, n_events: 0, events: [], n_pairs: 0, n_outcomes: 0, n_answers: 0, created_at: "2026-11-08T00:00:00Z" },
    ] };
  const h = UI.dupGroupHTML(g, false);
  assert.equal((h.match(/<thead><tr><th><\/th>(<th[\s\S]*?<\/th>){3}<\/tr>/g) || []).length, 1, "三欄");
  assert.match(h, /class="kept"[^>]*><a href="#people\/y"/); assert.match(h, /Suggested to keep|建議留這一欄/);
  assert.match(h, /name="keep-k" value="y"[^>]*checked/); assert.match(h, /name="merge-k" value="x"[^>]*checked/);
  assert.match(h, /name="merge-k" value="z" data-noauto="1" checked/);
  assert.match(h, /name="merge-k" value="y"[^>]*disabled/);
  assert.match(h, /a@x\.io/); assert.match(h, /b@x\.io<br>c@x\.io/); assert.match(h, /同名/);
  assert.match(h, /data-act="dup-merge" data-group="k"/); assert.match(h, /data-act="dup-not-same" data-group="k"/);
  assert.ok((h.match(/<tr class="diff">/g) || []).length >= 6);
  // dupPick 用假的 DOM
  const fake = { querySelector: sel => sel.includes("radio") ? { value: "y" } : null, querySelectorAll: () => [{ value: "x" }, { value: "z" }, { value: "y" }] };
  assert.deepEqual(UI.dupPick(fake), { keep: "y", drops: ["x", "z"] });
  // 2026-12-09：每欄跟建議留的那欄比的結果（資料庫的 vs_keep）決定預設勾不勾：same 勾、unsure 與 different 不勾；
  // 沒有 vs_keep（遷移檔還沒跑）退回瀏覽器的粗略版：email 跟中文名都不同算 different，中文名一樣算 same，其他 unsure。
  const g2 = { key: "k2", suggest: "y", members: [
      { id: "y", name: "Anika", name_zh: "安妮卡", emails: ["anika@a.io"] },
      { id: "p", name: "Anika", name_zh: "安妮可", emails: ["other@b.io"] },          // 兩樣都不同 → different，不勾
      { id: "q", name: "Anika", name_zh: "安妮卡", emails: ["other@b.io"] },          // 中文名一樣 → same，勾
      { id: "r", name: "Anika", name_zh: "安妮可", emails: ["ANIKA@a.io "] },         // 粗略版看不出 → unsure，不勾
      { id: "s", name: "Anika", name_zh: "安妮可", emails: [] },                      // 資料不夠 → unsure，不勾
      { id: "t", name: "Anika", emails: [], vs_keep: { verdict: "same", same: ["roster_twice", "school_same"], diff: [] } },   // 資料庫說 same → 勾
    ] };
  const h2 = UI.dupGroupHTML(g2, false);
  assert.match(h2, /name="merge-k2" value="p" data-noauto="1" aria-label/, "p 不預設勾");
  assert.match(h2, /name="merge-k2" value="q" data-noauto="1" checked/); assert.match(h2, /name="merge-k2" value="t" data-noauto="1" checked/);
  assert.match(h2, /name="merge-k2" value="r" data-noauto="1" aria-label/); assert.match(h2, /name="merge-k2" value="s" data-noauto="1" aria-label/);
  assert.equal((h2.match(/class="other"/g) || []).length, 1);
  assert.match(h2, /looks like someone else|像兩個人/); assert.match(h2, /not enough to tell|資料不夠判斷/); assert.match(h2, /on the same roster twice|同一場活動同一身分出現兩次/);
  assert.match(h2, /class="rc-verdict">2 columns look like the same person|class="rc-verdict">2 欄像同一個人/);
  assert.match(h2, /Column 4, 5 has too little data|第 4、5 欄資料不夠/); assert.match(h2, /Column 2 looks like someone else|第 2 欄像是別人/);
  assert.match(h2, /Merge 2 ticked columns into column 1|把勾起來的 2 欄併進第 1 欄/);
  assert.equal(UI.verdictOf(g2.members[1], g2.members[0]).verdict, "different"); assert.equal(UI.verdictOf(g2.members[5], g2.members[0]).verdict, "same"); assert.equal(UI.verdictOf(g2.members[0], g2.members[0]).verdict, "keep");
  assert.equal(UI.likelyOther(g2.members[1], g2.members[0]), true); assert.equal(UI.likelyOther(g2.members[3], g2.members[0]), false);
  // 鈕的字跟著勾選變；沒勾就叫人先勾
  const fakeBox = (ki, n) => ({ querySelectorAll: sel => sel.includes("radio") ? [{ checked: ki === 0, value: "y" }, { checked: ki === 1, value: "p" }, { checked: ki === 2, value: "q" }] : Array.from({ length: n }, (_, i) => ({ value: "d" + i })) });
  assert.match(UI.dupBtnLabel(fakeBox(2, 1)), /Merge 1 ticked column into column 3|把勾起來的 1 欄併進第 3 欄/);
  assert.match(UI.dupBtnLabel(fakeBox(0, 0)), /Tick a column to merge in first|先勾要併進去的那一欄/);
  // 判成兩個人的那幾對列在最下面，有「其實是同一個人」那顆鈕（act merge，左邊留）；只剩 set_aside 的群不算一張卡
  // 2026-12-11：登入帳號。兩邊都有：不是 Co-President 就擋（不勾、勾不了、標「needs Co-President」）；是 Co-President 就標「login retired」、說明會刪登入；只有這欄有：留的那列接手
  const g3 = { key: "k5", suggest: "a", members: [
      { id: "a", name: "Yun", name_zh: "蔡", has_account: true, role: "cadre", kind: "member", emails: ["yun@gmail.com"], vs_keep: { verdict: "same", same: ["zh_same"], diff: [] } },
      { id: "b", name: "Yun", name_zh: "蔡", has_account: true, role: "student", kind: "student", emails: ["yun@nyu.edu"], vs_keep: { verdict: "same", same: ["zh_same"], diff: [] } },
      { id: "c", name: "Yun", name_zh: "蔡", has_account: false, kind: "student", emails: [], vs_keep: { verdict: "same", same: ["zh_same"], diff: [] } },
    ] };
  const hm = UI.dupGroupHTML(g3, false, false);   // 一般管紀錄的人
  assert.match(hm, /name="merge-k5" value="b" data-noauto="1" disabled/); assert.match(hm, /name="merge-k5" value="c" data-noauto="1" checked/);
  assert.match(hm, /needs Co-President|你併不了/); assert.match(hm, /Column 2 cannot be merged by you|第 2 欄你併不了/); assert.match(hm, /class="rc-verdict">1 column looks like the same person|class="rc-verdict">1 欄像同一個人/); assert.match(hm, /Merge 1 ticked column into column 1|把勾起來的 1 欄併進第 1 欄/);
  const hp = UI.dupGroupHTML(g3, false, true);    // Co-President
  assert.match(hp, /name="merge-k5" value="b" data-noauto="1" checked/); assert.match(hp, /login retired|登入會刪掉/); assert.match(hp, /yun@nyu\.edu/);
  assert.match(hp, /Column 2 has a login \(yun@nyu\.edu\): merging retires that login|第 2 欄有登入帳號（yun@nyu\.edu）/); assert.match(hp, /Merge 2 ticked columns into column 1|把勾起來的 2 欄併進第 1 欄/);
  assert.equal(UI.dupBlocker(g3.members[1], g3.members[0], false).kind, "block"); assert.equal(UI.dupBlocker(g3.members[1], g3.members[0], true).kind, "retire");
  assert.equal(UI.dupBlocker(g3.members[2], g3.members[0], false), null); assert.equal(UI.dupBlocker(g3.members[0], g3.members[2], true).kind, "takeover"); assert.equal(UI.dupBlocker(g3.members[0], g3.members[2], false).kind, "block");
  // 2026-11-25：「同名但不是同一個人」那一段拿掉了（Paul：「there's no need to show this section… Just delete that」）。資料庫照樣回 set_aside，畫面不印；
  // 換成一句話說要自己併的到名錄按「合併兩個人」。
  assert.equal(UI.dupAsideHTML, undefined);
  const pp = UI.peopleHTML({ duplicates: [{ key: "k3", members: [], set_aside: [{ a: "m", b: "n", a_name: "A", b_name: "A", why: [] }] }], counts: {}, can_manage: true }, { ptab: "dups", dir: [] });
  assert.match(pp, /Possible duplicates \(0\)|可能重複（0）/); assert.doesNotMatch(pp, /different people|不是同一個人（/); assert.doesNotMatch(pp, /data-aside/);
  assert.match(pp, /class="mini rc-duphow">[^<]*Merge people/);
  // 卡上多一列「讀過的學校」（不重印現在那一所）
  const h3 = UI.dupGroupHTML({ key: "k4", suggest: "y", members: [{ id: "y", name: "A", school: "UWC", schools: ["UWC", "TFG"] }, { id: "z", name: "A", school: "", schools: [] }] }, false);
  assert.match(h3, /Schools over time|讀過的學校/); assert.match(h3, /<td>TFG<\/td>/); assert.doesNotMatch(h3, /<td>UWC<br>TFG<\/td>/);
  const plain = UI.dupGroupHTML({ a: "x", b: "y", a_name: "N", b_name: "N", a_kind: "student", b_kind: "guest" }, false);
  assert.match(plain, /data-act="dup-merge"/); assert.match(plain, /name="keep-x,y" value="x"[^>]*checked/);
});

test("★ 一個人的頁面：管的人有「加進一場活動」（活動、身分、狀態），成員預設講者；看的人沒有", () => {
  const boot = { can_manage: true, events: [{ id: "e1", title_en: "Camp", term_id: "2025-26", starts_at: "2025-06-01" }, { id: "e2", title_en: "Fair", term_id: "2026-27", starts_at: "2026-06-01" }] };
  const h = UI.personHTML({ person: { id: "p1", name: "Someone", kind: "member" }, participation: [], pairs: [], outcomes: [], responses: [] }, { boot, me: { pres: true }, msg: "" });
  assert.match(h, /data-paddev/); assert.match(h, /data-act="person-add-event"/); assert.match(h, /<option value="speaker" selected>/);
  assert.ok(h.indexOf('value="e2"') < h.indexOf('value="e1"'), "活動照日期新到舊");
  const v = UI.personHTML({ person: { id: "p1", name: "Someone", kind: "student" }, participation: [], pairs: [], outcomes: [], responses: [] }, { boot: { ...boot, can_manage: false }, me: {}, msg: "" });
  assert.doesNotMatch(v, /data-paddev/);
});

test("★ 活動頁加人：先有「名單上已經有的人」的清單，選到那一行就對得回 id", () => {
  const dir = [{ id: "a", name: "Ann Chen", kind: "student", school: "TFG", grad_year: 2027 }, { id: "b", name: "Ann Chen", kind: "guest", school: "Wagor" }, { id: "c", name: "No School", kind: "member" }];
  assert.equal(UI.dirLabel(dir[0]), "Ann Chen · TFG · 2027"); assert.equal(UI.dirLabel(dir[2]), "No School · Member");
  assert.equal(UI.dirMatch(dir, "Ann Chen · Wagor").id, "b"); assert.equal(UI.dirMatch(dir, "Ann Chen"), null, "只打名字沒選到不算（兩個 Ann Chen）");
  const ev = { event: { id: "e1", kind: "bootcamp", title_en: "Camp" }, can_edit: true, participation: [], forms: [], sessions: [] };
  const h = UI.eventHTML(ev, { boot: { terms: [], events: [] }, dir, msg: "", busy: false });
  assert.match(h, /list="rc-dir-list"/); assert.match(h, /<option value="Ann Chen · TFG · 2027">/);
});

test("★ 配對表單也有名單清單：mentor 與 mentee 各一格，選到就帶 id", () => {
  const dir = [{ id: "m", name: "Mentor One", kind: "member" }, { id: "s", name: "Student One", kind: "student", school: "TFG" }];
  const ev = { event: { id: "t1", kind: "mentorship-term", title_en: "Fall" }, can_edit: true, participation: [], forms: [], sessions: [], pairs: [] };
  const h = UI.eventHTML(ev, { boot: { terms: [], events: [], can_manage: true }, dir, msg: "", busy: false });
  assert.match(h, /name="mentor_who"[^>]*list="rc-dir-list"/); assert.match(h, /name="mentee_who"/);
  assert.equal(UI.dirMatch(dir, "Mentor One · Member").id, "m");
});

// 讀過的學校（2026-12-10）：一所一列、現在的有標記、年份、來源；管的人有「設成現在的」「刪掉」與加一所的表單；看的人只看得到清單；別名印在名字底下
test("★ 一個人的頁面：讀過的學校清單與別名", () => {
  const d = { person: { id: "p1", name: "Yun Tsai", kind: "student", school: "UWC Costa Rica" }, participation: [], pairs: [], outcomes: [], responses: [],
    schools: [{ id: "s1", school: "Taipei First Girls High School", year_from: 2020, year_to: 2022, source: "merge", note: "", current: false }, { id: "s2", school: "UWC Costa Rica", year_from: 2022, year_to: null, source: "backfill", note: "IB", current: true }],
    aliases: ["Alecia Tsai"] };
  const h = UI.personHTML(d, { boot: { can_manage: true }, me: { pres: true }, msg: "" });
  assert.match(h, /Schools \(2\)|學校（2）/); assert.match(h, /Taipei First Girls High School/); assert.match(h, /2020 to 2022|2020 到 2022/); assert.match(h, /from 2022|2022 起/);
  assert.doesNotMatch(h, /school-current/, "2026-11-25「設成現在的」拿掉了");
  // 2026-12-11：學校自己一塊，照國中、高中、大學排，同一種裡舊的在前；不再標「現在」。分不出哪一種的印「學校」，排最後。
  assert.match(h, /<span class="rc-rk">(High school|高中)<\/span><span class="rc-rv"><b>Taipei First Girls High School<\/b>/); assert.match(h, /<span class="rc-rk">(School|學校)<\/span><span class="rc-rv"><b>UWC Costa Rica<\/b>[^]*?IB/);
  assert.ok(h.indexOf("<b>Taipei First Girls High School</b>") < h.indexOf("<b>UWC Costa Rica</b>"));
  assert.doesNotMatch(h, /<span class="tag open">(now|現在)<\/span>/);
  assert.match(h, /data-act="school-del" data-id="s2"/); assert.match(h, /data-sadd/); assert.match(h, /data-act="school-add"/);
  assert.match(h, /Also known as|也叫/); assert.match(h, /Alecia Tsai/); assert.doesNotMatch(h.slice(h.indexOf('id="rc-schools"'), h.indexOf("data-sadd")), /from a merge|合併帶進來|backfill/, "2026-12-11 學校那一列不再印從哪裡來的");
  const v = UI.personHTML(d, { boot: { can_manage: false }, me: {}, msg: "" });
  assert.match(v, /Taipei First Girls High School/); assert.doesNotMatch(v, /data-act="school-/); assert.doesNotMatch(v, /data-sadd/);
  const none = UI.personHTML({ ...d, schools: [], aliases: [] }, { boot: { can_manage: true }, me: {}, msg: "" });
  assert.match(none, /No schools recorded yet|還沒有學校的紀錄/); assert.match(none, /<select name="level"/); assert.doesNotMatch(none, /name="make_current"/); assert.doesNotMatch(none, /Also known as|也叫/);
});

// 2026-12-12 聯絡方式
test("contactsOf keeps contact kinds only, in menu order, and marks the sign-in email", () => {
  const c = UI.contactsOf([
    { id: 1, kind: "name_en", value: "Paul" }, { id: 2, kind: "ig", value: "paul.w" },
    { id: 3, kind: "email", value: "a@b.co", verified: true }, { id: 4, kind: "line", value: "pinwang.0705", source: "note" },
    { id: 5, kind: "typed", value: "paul" }, { id: 6, kind: "email", value: "x@y.co" },
  ]);
  assert.deepEqual(c.map(x => x.id), [4, 3, 6, 2]);
  assert.equal(c.find(x => x.id === 3).login, true);
  assert.equal(c.find(x => x.id === 6).login, false);
  const withLogin = UI.contactsOf([{ id: 6, kind: "email", value: "X@y.co" }], "x@y.co");
  assert.equal(withLogin.length, 1); assert.equal(withLogin[0].login, true);
  const added = UI.contactsOf([], "me@bt.org");
  assert.deepEqual(added.map(x => [x.value, x.login, x.id]), [["me@bt.org", true, null]]);
});
test("contactHref builds a link only when it can", () => {
  assert.equal(UI.contactHref("line", "pinwang.0705"), "https://line.me/ti/p/~pinwang.0705");
  assert.equal(UI.contactHref("ig", "paul.w"), "https://www.instagram.com/paul.w/");
  assert.equal(UI.contactHref("linkedin", "linkedin.com/in/paul"), "https://linkedin.com/in/paul");
  assert.equal(UI.contactHref("linkedin", "paul-wang-123"), "https://www.linkedin.com/in/paul-wang-123");
  assert.equal(UI.contactHref("linkedin", "Paul Wang"), "");
  assert.equal(UI.contactHref("phone", "+886 912-345-678"), "tel:+886912345678");
  assert.equal(UI.contactHref("whatsapp", "+1 (415) 555-0100"), "https://wa.me/14155550100");
  assert.equal(UI.contactHref("email", "a@b.co"), "mailto:a@b.co");
  assert.equal(UI.contactHref("wechat", "paulw"), "");
  assert.equal(UI.contactHref("website", "bt.org"), "https://bt.org");
  assert.equal(UI.contactHref("line", "javascript:alert(1)"), "");
});
test("person page shows contacts to managers only, without the old add-email box", () => {
  const d = { person: { id: "p", name: "Paul", kind: "member", note: "" }, identities: [{ id: 9, kind: "line", value: "pinwang.0705" }] };
  const mgr = UI.personHTML(d, { boot: { can_manage: true }, me: {} });
  assert.match(mgr, /line\.me\/ti\/p\/~pinwang\.0705/);
  assert.match(mgr, /data-act="contact-add"/);
  assert.doesNotMatch(mgr, /name="email"/);
  const viewer = UI.personHTML(d, { boot: { can_manage: false }, me: {} });
  assert.doesNotMatch(viewer, /pinwang/);
});

// 2026-11-10 加一個…的表單預設收起來
test("add forms on the person page are folded by default and stay open once opened", () => {
  const d = { person: { id: "p1", name: "Paul", kind: "member", note: "" }, identities: [], schools: [] };
  const S = { view: "people", id: "p1", boot: { can_manage: true, events: [{ id: "e", title_en: "Camp", starts_at: "2025-01-01" }] }, me: {} };
  const h = UI.personHTML(d, S);
  for (const a of ["data-cadd", "data-sadd", "data-paddev", "data-oadd"]) {
    const m = h.match(new RegExp(`<details class="fold rc-fold" ${a}[^>]*>`));
    assert.ok(m, a); assert.doesNotMatch(m[0], / open/);
  }
  assert.equal((h.match(/<details/g) || []).length, (h.match(/<\/details>/g) || []).length);
  UI.setFold(UI.foldKey("cadd", S), true);
  assert.match(UI.personHTML(d, S), /data-cadd data-fold="[^"]*" open/);
  assert.doesNotMatch(UI.personHTML(d, { ...S, id: "p2" }), /data-cadd data-fold="[^"]*" open/);
  UI.setFold(UI.foldKey("cadd", S), false);
});

// 2026-11-10 名錄上的「當過什麼」標籤
test("whoTags: intern from the account, mentor, mentee, student from events, in a fixed order", () => {
  assert.deepEqual(UI.whoTags(["student", "mentor", "mentee"], "student"), ["mentor", "mentee", "student"]);
  assert.deepEqual(UI.whoTags(["student"], "intern"), ["intern", "student"]);
  assert.deepEqual(UI.whoTags(["organizer"], "cadre"), ["organizer"]);
  assert.deepEqual(UI.whoTags([], null), []);
});
test("rowTags: no double Student tag; members keep Member", () => {
  const a = UI.rowTags({ kind: "student", roles: ["student", "mentee"] });
  assert.equal((a.match(/>Student</g) || []).length, 1);
  assert.match(a, /who-mentee/);
  const b = UI.rowTags({ kind: "member", role: "cadre", roles: ["mentor"] });
  assert.match(b, />Member</); assert.match(b, /who-mentor/);
  const c = UI.rowTags({ kind: "student", roles: [] });
  assert.match(c, />Student</);
});
test("directory filter by who", () => {
  const L = [{ id: 1, name: "A", kind: "student", roles: ["mentee"] }, { id: 2, name: "B", kind: "member", role: "intern", roles: [] }, { id: 3, name: "C", kind: "student", roles: ["student"] }];
  assert.deepEqual(UI.filterDirectory(L, "", { who: "mentee" }).map(p => p.id), [1]);
  assert.deepEqual(UI.filterDirectory(L, "", { who: "intern" }).map(p => p.id), [2]);
  assert.deepEqual(UI.dirOptions(L, []).who.map(x => x[0]), ["intern", "mentee", "student"]);
});

// 2026-12-02 Paul 在名錄打 eric，第一個是 Angel Huang：「when i search eric why is the first one appear as angel huang?」
// 學校本來是「裡面有這幾個字就算」，Am-eric-an 裡有 eric；而且名錄照名字排，所以念 American School 的人排在所有 Eric 前面。
const ERIC = [
  { id: "angel", name: "Angel Huang", name_en: "Angel Huang", school: "University of Washington", schools: ["University of Washington", "Hsinchu American School"], aliases: [] },
  { id: "austin", name: "Austin Wei", name_en: "Austin Wei", school: "American School in Taichung", schools: [], aliases: [] },
  { id: "eric1", name: "Eric Chiu", name_en: "Eric Chiu", school: "Riverstone International School", schools: [], aliases: [] },
  { id: "fred", name: "Frederic Lin", name_en: "Frederic Lin", school: "", schools: [], aliases: [] },
  { id: "kao", name: "高小明", name_zh: "高小明", name_en: "", school: "市立北一女中", schools: [], aliases: ["Eric Kao"] },
  { id: "tas", name: "Zoe Wu", name_en: "Zoe Wu", school: "Taipei American School", schools: [], aliases: [] },
  { id: "eri", name: "Mina Ho", name_en: "Mina Ho", school: "Erickson Academy", schools: ["St. Stephen's School"], aliases: [] },
];
test("★ 名錄打 eric：念 American School 的人不出來；名字開頭對上的排最前面，字中間對上的其次，只有學校對上的最後", () => {
  const ids = q => UI.filterDirectory(ERIC, q, {}).map(x => x.id);
  assert.deepEqual(ids("eric"), ["eric1", "kao", "fred", "eri"], "Eric Chiu 與別的寫法是 Eric Kao 的在前面，Frederic 其次，Erickson Academy 最後；Angel、Austin、Zoe 不在");
  assert.deepEqual(ids("american"), ["angel", "austin", "tas"], "打學校裡某一個字的開頭照樣找得到（讀過的學校也算）");
  assert.deepEqual(ids("amer"), ["angel", "austin", "tas"]); assert.deepEqual(ids("merican"), [], "字的中間不算");
  assert.deepEqual(ids("TAIPEI  american"), ["tas"], "大小寫與空白不算"); assert.deepEqual(ids("taichung"), ["austin"]);
  assert.deepEqual(ids("st stephen"), ["eri"], "標點不算"); assert.deepEqual(ids("北一"), ["kao"], "中文每一個字都算開頭");
  assert.deepEqual(ids("chiu"), ["eric1"]); assert.deepEqual(ids("ederic"), ["fred"], "名字照舊裡面有就算");
  assert.deepEqual(ids(""), ERIC.map(x => x.id), "沒打字一個都不動，順序也不動");
  assert.deepEqual(UI.filterDirectory(ERIC, "eric", { school: "市立北一女中" }).map(x => x.id), ["kao"], "跟別的篩選一起用照舊");
  assert.deepEqual([UI.dirRank(ERIC[2], "eric"), UI.dirRank(ERIC[3], "eric"), UI.dirRank(ERIC[6], "eric"), UI.dirRank(ERIC[0], "eric"), UI.dirRank(null, "eric"), UI.dirRank(ERIC[0], "")], [1, 2, 3, 0, 0, 0]);
  assert.ok(UI.wordStartHit("Taipei American School", "amer") && !UI.wordStartHit("Taipei American School", "eric") && !UI.wordStartHit("", "a") && !UI.wordStartHit("abc", ""));
});

test("★ 側欄的搜尋找人跟名錄是同一套比法：同一批人、同一個字，兩邊找到的人與順序一樣", async () => {
  const SX = await import("../admin/search/src/ui.js");
  for (const q of ["eric", "american", "amer", "merican", "taichung", "st stephen", "北一", "chiu", "ederic", "TAIPEI  american", "zzz"])
    assert.deepEqual(SX.peopleHits(ERIC, q).map(x => x.id), UI.filterDirectory(ERIC, q, {}).map(x => x.id), q);
  const a = readFileSync(new URL("../admin/records/src/ui.js", import.meta.url), "utf8"), b = readFileSync(new URL("../admin/search/src/ui.js", import.meta.url), "utf8");
  const body = (src, name) => src.slice(src.indexOf("export function " + name + "(v, qq) {"), src.indexOf("\n}\n", src.indexOf("export function " + name + "(v, qq) {"))).replace(/\b[wp](AN|squash)\b/g, "$1").replace(name, "f");
  assert.equal(body(a, "wordStartHit"), body(b, "pWordStart"), "兩份「從字的開頭比」要一模一樣");
});
