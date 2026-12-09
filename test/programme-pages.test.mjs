// 計畫介紹頁、這一場屬於哪個計畫、Records 的舊活動勾出來對外顯示（2026-12-09，supabase/migrations/2027-02-18-programme-pages.sql）。
// Paul：「开放时程是一个 in general 这些类型活动的介绍……它不是真正的 event pages，它是介绍的。那这个介绍的 pages 我要在后台也可以更新。」
// 「要每場都可以勾 但如果我這場活動有照片可以呈現嗎？」資料庫那一半在 scripts/db/smoke.sh 最後一段實際跑過；這裡守前端的判斷與遷移檔裡不能少的那幾句。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../team/src/logic.js";
import * as EV from "../events/src/ui.js";
import * as AD from "../admin/src/ui.js";
import * as RC from "../admin/records/src/ui.js";

const read = p => readFileSync(p, "utf8");
const now = new Date("2026-12-09T04:00:00Z");
// 示範資料：探索營是計畫，底下一場還沒辦的（Overseas Unpacked）、一場 Records 的舊活動；另一場舊活動沒有掛在任何計畫底下。
const evs = [
  { slug: "bootcamp", team: "Curriculum Team", title_zh: "探索營", title_en: "College Bootcamp", recurring: true, is_past: false, body_zh: "## 這是什麼\n<b>介紹</b>" },
  { slug: "overseas-unpacked", team: "Curriculum Team", title_zh: "2026 冬季海外留學探索營", edition_zh: "Overseas Unpacked", starts_at: "2027-01-03T01:00:00Z", form_id: "f1", signup_open: true, is_past: false, programme: "bootcamp", place: "台北" },
  { slug: "camp-2024", team: "Curriculum Team", title_zh: "2024 夏季探索營", starts_at: "2024-07-06T01:00:00Z", is_past: true, records: true, programme: "bootcamp", place: "台中" },
  { slug: "camp-2023", team: "Curriculum Team", title_zh: "2023 冬季探索營", starts_at: "2023-01-14T01:00:00Z", is_past: true, records: true, programme: "bootcamp" },
  { slug: "fair-2024", team: "Curriculum Team", title_zh: "2024 大學博覽會", starts_at: "2024-10-05T01:00:00Z", is_past: true, records: true },
  { slug: "intern-intake", team: "Internship Team", title_zh: "高中生實習招募", title_en: "High school intern intake", recurring: true, usual_month: 8, is_past: false },
  { slug: "coffee-chat", team: "Mentorship Team", title_zh: "Coffee chat", title_en: "Coffee chat", recurring: true, is_past: false },
];

test("★ 計畫底下的各屆：還沒結束的與結束了的分開，最近的排前面；沒有掛的不算", () => {
  const ed = L.editionsOf(evs, "bootcamp");
  assert.deepEqual(ed.current.map(e => e.slug), ["overseas-unpacked"]);
  assert.deepEqual(ed.past.map(e => e.slug), ["camp-2024", "camp-2023"]);
  assert.deepEqual(L.editionsOf(evs, "coffee-chat"), { current: [], past: [] });
  assert.deepEqual(L.editionsOf(evs, ""), { current: [], past: [] }, "沒有代號不會把所有沒掛的活動都算進來");
});

test("★ 團隊頁「固定在做的」與現正開放的卡片：連到計畫自己（介紹頁），「這一屆」那一行用底下那一場的名字與報名狀態", () => {
  const tp = L.teamProgrammes(evs, now);
  assert.deepEqual(tp.curriculum.map(e => [e.slug, e.edition_zh, e.state, e.month]), [["bootcamp", "Overseas Unpacked", "open", 1]]);
  assert.deepEqual(tp.internship.map(e => [e.slug, e.edition_zh || "", e.month]), [["intern-intake", "", 8]], "底下沒有掛任何一場的計畫照舊");
  assert.equal(L.programmeFor(evs, now, "curriculum", "探索營").slug, "bootcamp", "卡片連到探索營的介紹頁，不是今年那一場");
  assert.equal(L.programmeFor(evs, now, "mentorship", "coffee").slug, "coffee-chat");
  assert.equal(L.programmeFor(evs, now, "curriculum", "unpacked"), null, "這一屆的名字不拿來認計畫");
  const apply = read("apply/index.html");
  for (const n of ["探索營", "配對", "coffee", "essay", "實習", "講座"]) assert.ok(apply.includes(`data-name="${n}"`), n);
});

test("★ 年曆：計畫這一屆已經排在月份上，介紹頁那一筆不再排一次「日期還沒定」；沒有這一屆的計畫照舊排", () => {
  const plan = L.yearPlan(evs, now);
  assert.deepEqual(plan.teams.curriculum.placed.map(e => e.slug), ["overseas-unpacked"]);
  assert.deepEqual(plan.teams.curriculum.loose, []);
  assert.deepEqual(plan.teams.mentorship.loose.map(e => e.slug), ["coffee-chat"]);
});

test("★ 計畫介紹頁：講這一類活動；右邊是這一屆，下面是歷屆；沒有行事曆與地圖；內容照樣先跳脫", () => {
  const h = EV.programmeHTML(evs[0], "zh", null, { editions: L.editionsOf(evs, "bootcamp") });
  assert.match(h, /<p class="ev-by">計畫介紹・Curriculum Team<\/p><h1>探索營<\/h1>/);
  assert.match(h, /<p class="ev-ed-by">這一屆<\/p>\s*<div class="ev-ed"><p class="ev-ed-t">Overseas Unpacked<\/p><p class="ev-note">2026 冬季海外留學探索營<\/p>/);
  assert.match(h, /<a class="cta ev-go" href="\.\/\?lang=zh#overseas-unpacked">立即報名<\/a>/, "報名在那一場的頁，這裡只連過去");
  assert.match(h, /<h3>歷屆<\/h3><ul class="ev-past"><li><a href="\.\/\?lang=zh#camp-2024"><small>2024\.07\.06（六）<\/small><b>2024 夏季探索營<\/b><span>台中<\/span><\/a><\/li><li><a href="\.\/\?lang=zh#camp-2023">/);
  assert.doesNotMatch(h, /fair-2024/, "沒掛在這個計畫底下的舊活動不在歷屆裡");
  assert.doesNotMatch(h, /ev-cal|ev-mapbtn|data-ev-signup/, "不是某一場，所以沒有加入行事曆、地圖、報名區塊");
  assert.match(h, /&lt;b&gt;介紹&lt;\/b&gt;/, "說明裡打的 HTML 只是字");
  assert.match(h, /<h3>這是什麼<\/h3>/, "說明認得「## 」的標題，跟活動頁同一套");
  // 這一屆還沒開成一場活動：講通常幾月，或一句還沒定。
  assert.match(EV.programmeHTML(evs[5], "zh", null, { editions: L.editionsOf(evs, "intern-intake") }), /<p class="ev-ed-by">這一屆<\/p>\s*<p class="ev-note">通常在 8 月<\/p>/);
  assert.match(EV.programmeHTML(evs[5], "en", null, {}), /<p class="ev-by">Programme・Internship Team<\/p><h1>High school intern intake<\/h1>[\s\S]*Usually around August/);
  assert.match(EV.programmeHTML(evs[6], "zh", null, null), /這一屆的時間還沒定。/);
  // 計畫自己掛著報名表（有些計畫直接在這一筆收報名）：報名按鈕照樣在。
  assert.match(EV.programmeHTML({ ...evs[6], form_id: "f9", signup_open: true }, "zh", null, null), /href="\.\.\/apply\/\?f=f9">立即報名<\/a>/);
});

test("★ 一場活動屬於某個計畫：標題下面多一行連回介紹頁；不屬於的沒有", () => {
  const h = EV.detailHTML(evs[1], "zh", null, { url: "u", programme: evs[0] });
  assert.match(h, /<p class="ev-part"><a href="\.\/\?lang=zh#bootcamp">這是「探索營」的其中一屆，看計畫介紹<\/a><\/p>/);
  assert.doesNotMatch(EV.detailHTML(evs[1], "zh", null, { url: "u" }), /ev-part/);
  const m = read("events/src/main.js");
  assert.match(m, /const old = \(cache \|\| \[\]\)\.some\(v => v\.slug === slug && v\.records === true\);/, "Records 的舊活動走只回照片的那一支");
  assert.match(m, /\(!e\.recurring && \(e\.edition_zh \|\| e\.edition_en\)\) \|\| e\.title_zh/, "介紹頁的分頁標題是計畫的名字");
});

test("★ 後台活動編輯頁：不是計畫的有「屬於哪個固定計畫」下拉；計畫自己列出底下各屆；遷移檔沒跑講要跑哪一支", () => {
  const base = { id: "e1", slug: "overseas-unpacked", title_zh: "OU", recurring: false, programme_id: "p1", show_public: false, source: "site", status: "published", workspace_id: "w" };
  const all = [base,
    { id: "p1", slug: "bootcamp", title_zh: "探索營", team: "Curriculum Team", recurring: true, programme_id: null, source: "site", status: "published" },
    { id: "p2", slug: "gone", title_zh: "撤下的計畫", recurring: true, programme_id: null, source: "site", status: "archived" },
    { id: "o1", slug: "camp-2024", title_zh: "2024 夏季探索營", recurring: false, programme_id: "p1", show_public: true, source: "import", status: "archived", starts_at: "2024-07-06T01:00:00Z" },
    { id: "o2", slug: "camp-2023", title_zh: "2023 冬季探索營", recurring: false, programme_id: "p1", show_public: false, source: "import", status: "archived", starts_at: "2023-01-14T01:00:00Z" }];
  const pick = AD.eventParentHTML(base, all, true, false);
  assert.match(pick, /<select id="ev-programme" data-id="e1"><option value="">[^<]+<\/option><option value="bootcamp" selected>探索營・Curriculum Team<\/option><\/select>/, "撤下的計畫與舊活動不在下拉裡");
  assert.match(AD.eventParentHTML(base, all, false, false), /<select id="ev-programme" data-id="e1" disabled>/, "只有「看」的人改不了");
  const prog = AD.eventParentHTML(all[1], all, true, false);
  assert.doesNotMatch(prog, /ev-programme/, "計畫自己不能再屬於別的計畫");
  assert.match(prog, /<ul class="ev-kids"><li><a href="#events\/camp-2024">2024 夏季探索營<\/a>[\s\S]*<li><a href="\/admin\/records\/#overview\/o2">2023 冬季探索營<\/a>[\s\S]*<li><a href="#events\/overseas-unpacked">OU<\/a>/, "有日期的最近的排前面；沒勾對外的舊活動連到 Records");
  const noCols = { id: "e9", slug: "x", recurring: false };
  assert.match(AD.eventParentHTML(noCols, [], true, false), /2027-02-18-programme-pages\.sql/);
  assert.equal(AD.evHasPages(noCols), false);
  const main = read("admin/src/main.js"), data = read("admin/src/data.js");
  assert.match(main, /one\.source === "import" && !one\.show_public\) \{ location\.replace\("\/admin\/records\/#overview\/"/, "沒勾對外的舊活動照舊轉去 Records，勾了的留在編輯頁放介紹與照片");
  assert.match(main, /e\.target\.id === "ev-programme"[\s\S]{0,400}D\.setEventProgramme\(evId, slug\)/);
  assert.match(data, /rpcV\("set_event_programme", \{ p_event: eventId, p_slug: slug \|\| "" \}\)/);
  assert.match(data, /export const EV_PAGES_COLS = "programme_id, show_public";/);
});

test("★ Records 一場舊活動：「對外顯示」預設沒勾、勾了才有放介紹與照片的連結；網站上開的活動沒有這一塊", () => {
  const S = { boot: { terms: [] }, busy: false };
  const d = show => ({ event: { id: "o1", source: "import", kind: "bootcamp" }, pub: { slug: "camp-2024", show_public: show, programme: "bootcamp", can_edit: true }, programmes: [{ slug: "bootcamp", title_zh: "探索營", team: "Curriculum Team" }] });
  const off = RC.eventPublicHTML(d(false), S);
  assert.match(off, /<input type="checkbox" data-evpub="show" data-noauto="1">/, "沒勾");
  assert.match(off, /<select data-evpub="programme" data-noauto="1">[\s\S]*<option value="bootcamp" selected>探索營・Curriculum Team<\/option>/);
  assert.doesNotMatch(off, /\/admin\/#events\//, "沒勾就沒有放照片的連結");
  const on = RC.eventPublicHTML(d(true), S);
  assert.match(on, /data-evpub="show" data-noauto="1" checked>/);
  assert.match(on, /href="\/admin\/#events\/camp-2024\/photos"/);
  assert.match(RC.eventPublicHTML({ ...d(false), pub: { ...d(false).pub, can_edit: false } }, S), /data-evpub="show" data-noauto="1" disabled>/, "只看得到的人勾不了");
  assert.equal(RC.eventPublicHTML({ event: { id: "s1", source: "site" }, pub: null }, S), "", "網站上開的活動要對外走上架那兩道門");
  assert.match(RC.eventPublicHTML({ event: { id: "o1", source: "import" }, pub: null }, S), /2027-02-18-programme-pages\.sql/, "遷移檔還沒跑：講要跑哪一支");
  const main = read("admin/records/src/main.js");
  assert.match(main, /what === "show" \? D\.setEventPublic\(S\.id, el\.checked\) : D\.setEventProgramme\(S\.id, el\.value\)/);
  assert.match(main, /d\.event\.source === "import"\) \{\s*d\.pub = await D\.eventPublic\(id\)\.catch\(\(\) => null\);/);
});

test("★ 遷移檔：舊活動要勾了才對外、只回活動本身與勾了同意的照片；原本的 public_event_extras 沒有動", () => {
  const sql = read("supabase/migrations/2027-02-18-programme-pages.sql");
  const code = sql.replace(/--[^\n]*/g, "");
  assert.match(code, /add column if not exists show_public boolean not null default false;/, "預設不對外");
  assert.match(code, /where e\.status = 'published'\s+or \(e\.show_public and e\.source = 'import' and e\.status = 'archived'\)/);
  assert.match(code, /case when e\.cover_consent then e\.cover_url end/, "封面照舊要勾過同意");
  const extras = code.slice(code.indexOf("function public.public_past_event_extras"), code.indexOf("commit;", code.indexOf("function public.public_past_event_extras")));
  assert.match(extras, /p\.event_id = e\.id and p\.consent/);
  assert.match(extras, /where e\.slug = p_slug and e\.show_public and e\.source = 'import' and e\.status = 'archived'/);
  assert.doesNotMatch(extras, /people|rc_participation|person_id|profiles/, "不帶任何人的資料");
  assert.doesNotMatch(code, /create or replace function public\.public_event_extras/, "原本那一支一個字都不動");
  for (const fn of ["set_event_programme", "rc_set_event_public"]) {
    const body = code.slice(code.indexOf(`function public.${fn}(`), code.indexOf("end $$;", code.indexOf(`function public.${fn}(`)));
    assert.match(body, /if not public\.rc_event_editor\(p_event\) then raise exception 'not_event_editor'/, fn);
    assert.match(code, new RegExp(`revoke all on function public\\.${fn}\\([a-z, ]+\\) from public, anon;`), fn);
  }
  assert.match(code, /if e\.source <> 'import' then raise exception 'not_records_event'/, "網站上的活動不能用這個勾繞過上架");
  assert.doesNotMatch(code, /create policy|alter policy|drop policy|grant (select|insert|update|delete|all) on/i, "沒有動任何 RLS 政策與資料表權限");
  assert.match(read("scripts/db/smoke.sh"), /2027-02-18-programme-pages\.sql/, "本機試跑腳本有跑這一支");
});
