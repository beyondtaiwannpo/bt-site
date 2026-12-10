// 紀錄裡的「寄信名單」（2026-12-01，admin/records/src/mailing.js，supabase/migrations/2027-01-30-mailing.sql）。
// Paul 2026-11-30：「a mail system where we can just pull out from all the schools, all the records, all the people, and then… go to BT [email]」
// 照提案拍板：網站只挑名單，寄是在 BT 的 Gmail 裡寄；學員要自己勾過電子報才列得出來。
// 這一支守：名單怎麼算（篩選、去重、分批）、Gmail 的網址、CSV、畫面誰看得到什麼、**這個功能沒有任何一條路會自己寄信**、同意那一關在資料庫。
// 資料庫那一半（真的跑函式）在 scripts/db/smoke.sh 的「寄信名單」那一段。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ML from "../admin/records/src/mailing.js";
import * as RAIL from "../shared/rail.js";
import { setLang } from "../admin/records/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SQL = read("supabase/migrations/2027-01-30-mailing.sql");
const ROWS = [
  { school_id: "a", school: "市立北一女中", city: "臺北市", kind: "high_school", is_public: true, src: "dept", dept: "輔導室", who: "", role: "", email: "guide@fg.example" },
  { school_id: "a", school: "市立北一女中", city: "臺北市", kind: "high_school", is_public: true, src: "contact", dept: "輔導室", who: "王老師", role: "組長", email: "wang@fg.example" },
  { school_id: "b", school: "私立復興實驗高中", city: "臺北市", kind: "high_school", is_public: false, src: "contact", dept: "", who: "陳主任", role: "", email: "Chen@FH.example" },
  { school_id: "c", school: "市立高雄中學", city: "高雄市", kind: "high_school", is_public: true, src: "dept", dept: "輔導室", who: "", role: "", email: "guide@kshs.example" },
  { school_id: "c", school: "市立高雄中學", city: "高雄市", kind: "high_school", is_public: true, src: "dept", dept: "教務處", who: "", role: "", email: "guide@kshs.example" },
];
const LOG = [{ id: "o1", title: "2027 Bootcamp", sent_on: "2026-12-01", schools: ["a"], n_emails: 2 }];

test("★ 學校那一邊：照縣市、公私立、處室篩；處室信箱與有名字的聯絡人可以各自關掉；聯絡過的學校可以不列", () => {
  const emails = f => ML.schoolRows(ROWS, f, LOG).map(r => r.email);
  assert.equal(emails({}).length, 5);
  assert.deepEqual(emails({ city: "高雄市" }), ["guide@kshs.example", "guide@kshs.example"]);
  assert.deepEqual(emails({ type: "private" }), ["Chen@FH.example"]);
  assert.deepEqual(emails({ type: "public", dept: "輔導室" }), ["guide@fg.example", "wang@fg.example", "guide@kshs.example"], "每一所公立高中的輔導室");
  assert.deepEqual(emails({ dept: ML.NO_DEPT }), ["Chen@FH.example"]);
  assert.deepEqual(emails({ noContact: true }).length, 3); assert.deepEqual(emails({ noDept: true }), ["wang@fg.example", "Chen@FH.example"]);
  assert.deepEqual(emails({ skip: "o1" }).length, 3, "第一所聯絡過了，不列");
  assert.deepEqual(emails({ skip: "nothing" }).length, 5);
  assert.deepEqual(ML.schoolRows(null, {}, null), []);
  const o = ML.schoolOptions(ROWS);
  assert.deepEqual(o.city[0], ["臺北市", 3]); assert.deepEqual(o.dept[0], ["輔導室", 3]);
  const r = ML.schoolRows(ROWS, {}, LOG)[1];
  assert.deepEqual([r.name, r.sub, r.school_id], ["王老師", "市立北一女中 · 輔導室 · 組長", "a"]);
});

test("★ 人那一邊：資料庫沒給 email 的人進不了名單，只算進「沒勾電子報」「沒有 email」兩個數字", () => {
  const dir = [
    { id: "p1", name: "Ann", school: "市立北一女中", grad_year: 2027, labels: ["student"], terms: [], events: [], roles: [] },
    { id: "p2", name: "Ben", school: "", labels: ["mentor"], terms: [], events: [], roles: [] },
    { id: "p3", name: "Cat", school: "", labels: ["student"], terms: [], events: [], roles: [] },
    { id: "p4", name: "Dan", school: "", labels: [], terms: [], events: [], roles: [] },
    { id: "p5", name: "Eve", school: "", labels: [], terms: [], events: [], roles: [] },
  ];
  const emails = [{ id: "p1", email: "ann@x.example", why: null }, { id: "p2", email: "ben@x.example", why: null }, { id: "p3", email: null, why: "no_consent" }, { id: "p4", email: null, why: "no_email" }];
  const r = ML.peopleRows(dir, emails, "", {});
  assert.deepEqual(r.rows.map(x => x.email), ["ann@x.example", "ben@x.example"]);
  assert.deepEqual([r.noConsent, r.noEmail], [1, 2], "資料庫沒回的人（p5）也算沒有 email");
  assert.deepEqual(ML.peopleRows(dir, emails, "", { label: "student" }).rows.map(x => x.name), ["Ann"], "篩選跟名錄同一套");
  assert.equal(ML.peopleRows(dir, emails, "", { label: "student" }).noConsent, 1);
  assert.deepEqual(ML.peopleRows(dir, null, "", {}), { rows: [], noEmail: 5, noConsent: 0 });
  // 就算前端的資料被動了手腳（no_consent 的人帶著 email），why 不管用：有 email 才進名單，而 email 是資料庫決定給不給的
  assert.match(SQL, /'email', case when x\.email is not null and x\.allowed then x\.email end/);
});

test("名單：同一個 email 只留一個（大小寫不算）；取消勾選的拿掉；五十個一批", () => {
  const all = ML.dedupe(ML.schoolRows(ROWS, {}, LOG));
  assert.deepEqual(all.map(r => r.email), ["guide@fg.example", "wang@fg.example", "chen@fh.example", "guide@kshs.example"]);
  assert.deepEqual(ML.picked(ML.schoolRows(ROWS, {}, LOG), ["wang@fg.example"]).length, 3);
  assert.deepEqual(ML.dedupe([{ email: "" }, { email: null }, { email: " A@b.c " }, { email: "a@B.C" }]).map(r => r.email), ["a@b.c"]);
  assert.deepEqual(ML.schoolIds(all), ["a", "b", "c"]);
  const big = Array.from({ length: 120 }, (_, i) => ({ email: `s${i}@x.example` }));
  assert.deepEqual(ML.batches(big, ML.BATCH).map(g => g.length), [50, 50, 20]);
  assert.deepEqual(ML.batches([], 50), []);
  assert.equal(ML.BATCH, 50); assert.equal(ML.GMAIL_DAILY, 500);
});

test("★ Gmail 的網址：開的是 BT 的帳號，收件人是 BT 自己，其他人全部在密件副本；五十個收件人的網址不會太長", () => {
  const u = new URL(ML.gmailURL(["a@x.example", "b@y.example"], " 2027 Bootcamp 開放報名 "));
  assert.equal(u.origin + u.pathname, "https://mail.google.com/mail/");
  assert.equal(u.searchParams.get("authuser"), "main@beyondtaiwannpo.com");
  assert.equal(u.searchParams.get("to"), "main@beyondtaiwannpo.com");
  assert.equal(u.searchParams.get("bcc"), "a@x.example,b@y.example");
  assert.equal(u.searchParams.get("cc"), null, "不放副本：放副本的話收到的人看得到彼此");
  assert.equal(u.searchParams.get("su"), "2027 Bootcamp 開放報名");
  assert.equal(u.searchParams.get("view"), "cm");
  assert.equal(new URL(ML.gmailURL(["a@x.example"], "")).searchParams.has("su"), false);
  const long = ML.gmailURL(Array.from({ length: ML.BATCH }, (_, i) => `counselling-office-${i}@some-long-school-name.tp.edu.tw`), "主旨".repeat(30));
  assert.ok(long.length < 6000, `五十個長 email 的網址有 ${long.length} 個字元`);
});

test("CSV：有表頭、UTF-8 BOM；開頭是 = + - @ 的字不會被試算表當公式", () => {
  const csv = ML.listCSV([{ name: "王老師", school: "市立北一女中", dept: "輔導室", role: "組長", email: "wang@fg.example" }, { name: "=HYPERLINK(\"x\")", school: "A, B", dept: "", role: "", email: "@x" }]);
  assert.ok(csv.startsWith("﻿name,school,department,title,email\r\n"));
  assert.match(csv, /王老師,市立北一女中,輔導室,組長,wang@fg\.example\r\n/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)","A, B",,,"'@x"\r\n$/);
});

test("★ 畫面：管的人有「人」那一邊與「記下來」，看的人只有學校；每一批兩顆按鈕；有人填的字不會變成 HTML", () => {
  setLang("en");
  const evil = { ...ROWS[0], school_id: "z", who: `<img src=x onerror=alert(1)>`, src: "contact", email: "evil@x.example" };
  const S = { ml: { rows: ROWS.concat([evil]), log: LOG, people: [], can_manage: true, src: "schools", sf: {}, pf: {}, off: ["wang@fg.example"], subject: "Hi" }, dir: [], boot: { events: [] } };
  const h = ML.mailingHTML(S);
  assert.match(h, /data-act="ml-src" data-t="people"/);
  assert.match(h, /<b>4 addresses from 4 schools<\/b>/, "五個不重複的 email，取消勾選一個");
  assert.match(h, /class="ml-row" value="wang@fg\.example" data-noauto="1" aria-label/, "取消勾選的那一列還在，只是沒勾");
  assert.match(h, /class="ml-row" value="guide@fg\.example" data-noauto="1" checked/);
  assert.match(h, /data-act="ml-open" data-i="0">Open in Gmail</); assert.match(h, /data-act="ml-copy" data-i="0">Copy addresses</); assert.match(h, /data-act="ml-csv"/);
  assert.match(h, /data-act="ml-record"[^>]*>Record 4 schools as contacted</);
  assert.match(h, /id="ml-subject" maxlength="200" value="Hi"/);
  assert.match(h, /<option value="o1">2027 Bootcamp \(2026-12-01\)<\/option>/);
  assert.match(h, /id="ml-log"[\s\S]*data-act="ml-log-del" data-id="o1"/);
  assert.doesNotMatch(h, /<img src=x/); assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;/);
  for (const id of ["ml-who", "ml-list", "ml-send"]) assert.ok(h.includes(`id="${id}"`), id + "（導覽指到這一塊）");
  // 看的人：沒有「人」、沒有「記下來」、不能刪紀錄；就算 src 被設成 people 也只畫學校
  const v = ML.mailingHTML({ ...S, ml: { ...S.ml, can_manage: false, src: "people", people: null } });
  assert.doesNotMatch(v, /ml-src|ml-record|ml-log-del|ml-pf/); assert.match(v, /data-act="ml-open"/); assert.match(v, /addresses from/);
  // 人那一邊：規則那一句印在最上面，沒勾電子報的人數看得到
  const dir = [{ id: "p1", name: "Ann", labels: ["student"], terms: [], events: [], roles: [] }, { id: "p3", name: "Cat", labels: ["student"], terms: [], events: [], roles: [] }];
  const p = ML.mailingHTML({ ...S, dir, ml: { ...S.ml, src: "people", off: [], people: [{ id: "p1", email: "ann@x.example" }, { id: "p3", email: null, why: "no_consent" }] } });
  assert.match(p, /Students appear only if they ticked the newsletter box/); assert.match(p, /<b>1 address<\/b>/); assert.match(p, /not ticked the newsletter box: 1\./);
  assert.doesNotMatch(p, /ml-record/, "人那一邊不記聯絡紀錄（紀錄只記學校）"); assert.doesNotMatch(p, /Cat/);
  // 沒有任何學校有 email：說要去哪裡加，不畫第三步
  const e = ML.mailingHTML({ ...S, ml: { ...S.ml, rows: [], off: [] } });
  assert.match(e, /No school has an email yet/); assert.doesNotMatch(e, /ml-open/);
  // 兩支遷移檔還沒跑
  assert.match(ML.mailingHTML({ ml: { err: "run the SQL" } }), /class="msg err"/);
  // 超過一天寄得出去的量：講一聲
  const many = Array.from({ length: 501 }, (_, i) => ({ ...ROWS[0], school_id: "s" + i, email: `s${i}@x.example` }));
  const m = ML.mailingHTML({ ...S, ml: { ...S.ml, rows: many, off: [] } });
  assert.match(m, /about 500 recipients a day/); assert.match(m, /Batch 11 \(1\)/); assert.match(m, /data-i="all">Copy all 501</);
  setLang("zh");
  assert.match(ML.mailingHTML(S), /4 個 email，來自 4 所學校/);
  assert.equal(ML.contactedHTML(null), ""); assert.match(ML.contactedHTML([]), /id="sc-contacted"/); assert.match(ML.contactedHTML([{ id: "o1", title: "<b>x</b>", sent_on: "2026-12-01", note: "" }]), /&lt;b&gt;x&lt;\/b&gt;/);
});

test("★★ 這個功能沒有任何一條路會自己寄信：前端只複製與開 Gmail，資料庫那一支沒有寄信的東西", () => {
  const js = read("admin/records/src/mailing.js"), main = read("admin/records/src/main.js"), data = read("admin/records/src/data.js");
  const jsCode = js.split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  assert.doesNotMatch(jsCode, /fetch\(|XMLHttpRequest|supabase|sendBeacon|data\.js/, "mailing.js 是純畫面，不連任何地方");
  const block = main.slice(main.indexOf("// ── 寄信名單"), main.indexOf("// ── 人 ──"));
  assert.ok(block.length > 500);
  assert.doesNotMatch(block, /fetch\(|send_pending_mail|mail_outbox|queue_mail|rpc\(/, "那一段只叫 D.* 與 window.open、clipboard");
  assert.deepEqual([...block.matchAll(/D\.(\w+)\(/g)].map(m => m[1]).sort(), ["mlNotifyRemove", "scOutreachDelete", "scOutreachSave"], "會寫資料庫的只有記一筆與刪一筆聯絡紀錄，與從「開放時通知我」移除一個人（2026-12-10）");
  assert.match(block, /window\.open\(ML\.gmailURL\(emails, subj\), "_blank", "noopener"\)/);
  for (const fn of ["ml_school_emails", "ml_people_emails", "sc_outreach_list", "sc_outreach_of", "sc_outreach_save", "sc_outreach_delete"]) assert.ok(data.includes(`rpc("${fn}"`), fn);
  // 驗收表那一段自己就在找這幾個字（確認函式裡沒有），所以只看 commit 之前的部分。
  const code = SQL.slice(0, SQL.indexOf("-- ---------- 驗收")).replace(/--[^\n]*/g, "");
  assert.ok(code.length > 3000);
  assert.doesNotMatch(code, /net\.http|mail_outbox|send_pending_mail|mail_templates|vault\./, "遷移檔沒有寄信、沒有金鑰");
  assert.doesNotMatch(code, /create policy|alter policy|grant (select|insert|update|delete)|create or replace function public\.(rc_|sc_(list|get|save|link|import))/i, "沒有新的 RLS 政策、沒有重寫既有的函式");
});

test("★ 同意那一關在資料庫：人的 email 只有管的人拿得到；還在念高中的學員一定要自己勾；學員與 mentee 不算一起做事的人", () => {
  const body = fn => { const m = SQL.match(new RegExp(`create or replace function public\\.${fn}\\([^)]*\\)[\\s\\S]*?\\n(end \\$\\$|\\$\\$);`)); assert.ok(m, fn); return m[0]; };
  assert.match(body("ml_people_emails"), /begin\s+if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/);
  assert.match(body("ml_people_emails"), /case when pe\.kind = 'student' then coalesce\(pr\.newsletter_opt_in, false\)\s+else coalesce\(pr\.newsletter_opt_in, false\) or public\.ml_is_partner\(pe\.id\) end as allowed/);
  assert.match(body("ml_people_emails"), /where pe\.forgotten_at is null/, "忘記的人不在名單上");
  const partner = body("ml_is_partner");
  assert.match(partner, /pr\.role in \('cadre', 'alumni', 'intern'\)/); assert.match(partner, /pa\.role in \('mentor', 'speaker', 'organizer', 'volunteer', 'alumni'\)/);
  assert.match(partner, /l\.label not in \('student', 'mentee'\)/); assert.doesNotMatch(partner, /mentee_id/);
  for (const fn of ["ml_school_emails", "sc_outreach_list", "sc_outreach_of"]) assert.match(body(fn), /begin\s+if not public\.rc_can_view\(\) then raise exception 'not_records_viewer'/, fn);
  for (const fn of ["sc_outreach_save", "sc_outreach_delete"]) assert.match(body(fn), /begin\s+if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/, fn);
  assert.match(SQL, /revoke all on public\.sc_outreach, public\.sc_outreach_schools from public, anon, authenticated;/);
  assert.doesNotMatch(SQL.match(/grant execute on function[\s\S]*?to authenticated;/)[0], /ml_is_partner/);
});

test("側欄：紀錄多一頁寄信名單，排在學校後面，跟名錄同一批人；有導覽", () => {
  const keys = RAIL.ITEMS.filter(i => i.group === "records").map(i => i.key);
  assert.equal(keys.indexOf("mailing"), keys.indexOf("schools") + 1);
  const it = RAIL.ITEMS.find(i => i.group === "records" && i.key === "mailing");
  assert.deepEqual([it.who, it.label.en, it.label.zh], ["ws:records", "Mailing list", "寄信名單"]);
  assert.equal(RAIL.pickTour("records:mailing", () => false).id, "records-mailing");
  assert.ok(read("admin/records/src/main.js").includes('const VIEWS = ["overview", "forms", "people", "schools", "mailing", "yearly"]'));
});

// 2026-12-01 第二輪：有了大學之後，寄信名單也可以照國家篩，縣市跟著國家走。
test("寄信名單照國家篩；國家那一欄還沒有（2027-01-31 那一支沒跑）就沒有那個下拉", () => {
  const rows = ROWS.map(r => ({ ...r, country: "Taiwan" })).concat([{ school_id: "u", school: "New York University", city: "New York", country: "United States", kind: "university", is_public: null, src: "dept", dept: "Admissions", who: "", role: "", email: "admissions@nyu.example" }]);
  assert.deepEqual(ML.schoolRows(rows, { country: "United States" }, []).map(r => r.email), ["admissions@nyu.example"]);
  assert.deepEqual(ML.schoolOptions(rows, "United States").city, [["New York", 1]]);
  assert.deepEqual(ML.schoolOptions(rows).country[0], ["Taiwan", 5]);
  setLang("en");
  const S = { ml: { rows, log: [], people: [], can_manage: true, src: "schools", sf: {}, pf: {}, off: [] }, dir: [], boot: { events: [] } };
  assert.match(ML.mailingHTML(S), /<select name="country" class="ml-sf"/);
  assert.doesNotMatch(ML.mailingHTML({ ...S, ml: { ...S.ml, rows: ROWS } }), /<select name="country"/);
  setLang("zh");
});

// 2026-12-10：「開放時通知我」（⚠ 還在討論，還沒定案；2027-02-27-notify-signups.sql）。一個 email 一列，挑活動就只列想知道那個活動的人。
test("★ 開放時通知我：一列一個 email、依活動篩、只有管的人有這個分頁、沒跑遷移檔要講", () => {
  setLang("en");
  const L = [{ id: "n1", name: "Ann", email: "ann@x.example", programmes: ["探索營", "導生配對計畫"] }, { id: "n2", name: "", email: "bo@x.example", programmes: ["導生配對計畫"] },
    { id: "n3", name: "<b>x</b>", email: "", programmes: ["探索營"] }];
  const all = ML.notifyRows(L);
  assert.deepEqual(all.rows.map(r => [r.email, r.name, r.sub]), [["ann@x.example", "Ann", "探索營、導生配對計畫"], ["bo@x.example", "", "導生配對計畫"]], "沒有 email 的不列");
  assert.deepEqual(all.options, [["導生配對計畫", 2], ["探索營", 1]], "下拉的人數只算寄得到的，多的排前面");
  assert.deepEqual(ML.notifyRows(L, "探索營").rows.map(r => r.email), ["ann@x.example"]);
  assert.deepEqual(ML.notifyRows(null).rows, []);
  const base = { ml: { rows: [], log: [], people: [], can_manage: true, src: "notify", sf: {}, pf: {}, off: [], notify: L }, dir: [], boot: { events: [] } };
  const h = ML.mailingHTML(base);
  assert.match(h, /data-act="ml-src" data-t="notify"/); assert.match(h, /<b>2 addresses<\/b>/);
  assert.match(h, /data-act="ml-notify-rm" data-id="n1" data-email="ann@x\.example"/, "有人說不要了，可以移除");
  assert.match(h, /asked to hear when the events they ticked open/);
  assert.match(ML.mailingHTML({ ...base, ml: { ...base.ml, notify: null } }), /Run 2027-02-27-notify-signups\.sql in Supabase first/);
  const v = ML.mailingHTML({ ...base, ml: { ...base.ml, can_manage: false } });
  assert.doesNotMatch(v, /data-t="notify"|ml-notify-rm|ann@x/, "看的人沒有這個分頁，就算 src 被設成 notify 也只畫學校");
});
