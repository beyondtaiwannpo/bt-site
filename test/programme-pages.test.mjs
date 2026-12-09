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

// 2026-12-09 深夜：計畫併進專案（supabase/migrations/2027-02-21-projects-are-programmes.sql）。
// Paul：「instead of naming a program, I wanted it to be just a project… project can now add events into, or past events that live in records」。
test("★ 後台活動編輯頁：沒有「屬於哪個固定計畫」下拉了；搬成專案的舊計畫講去專案頁改；只是列在專案底下的講列在哪", () => {
  AD.setLang("zh");
  const PJ = [{ id: "project:bootcamp", title_zh: "探索營", team: "Curriculum Team", level: "manage", events: [], forms: [] },
              { id: "project:other", title_zh: "別的專案", team: "Curriculum Team", level: "manage", events: ["e2"], forms: [] }];
  const base = { id: "e1", slug: "overseas-unpacked", title_zh: "OU", recurring: false, programme_id: null, shown_in_project: "project:bootcamp", show_public: false, source: "site", status: "published", workspace_id: "w" };
  const listed = AD.eventParentHTML(base, [base], true, false, PJ);
  assert.doesNotMatch(listed, /ev-programme/, "沒有下拉了");
  assert.match(listed, /對外列在專案「探索營」底下。 <a href="#projects\/project%3Abootcamp">打開專案<\/a>/);
  assert.equal(AD.eventParentHTML({ ...base, shown_in_project: null }, [base], true, false, PJ), "", "沒有列在任何專案底下就不畫");
  assert.match(AD.eventParentHTML({ ...base, id: "e2" }, [base], true, false, PJ), /對外列在專案「探索營」底下/, "放在別的專案裡、對外列在這個專案底下：照樣講（Overseas Unpacked 就是這樣）");
  assert.equal(AD.eventParentHTML({ ...base, id: "e2", shown_in_project: "project:other" }, [base], true, false, PJ), "", "放的跟列的是同一個專案，下面「專案」那一塊講過了，這裡不重複");
  const moved = AD.eventParentHTML({ id: "p1", slug: "bootcamp", title_zh: "探索營", recurring: true, programme_id: null }, [base], true, false, PJ);
  assert.match(moved, /這一筆已經搬成專案[\s\S]*在專案「探索營」那一頁改/);
  // 還沒搬成專案的舊計畫：照舊列出掛在它底下的各屆。
  const all = [{ id: "p9", slug: "legacy", title_zh: "舊計畫", recurring: true, programme_id: null, source: "site", status: "published" },
    { id: "o1", slug: "camp-2024", title_zh: "2024 夏季探索營", recurring: false, programme_id: "p9", show_public: true, source: "import", status: "archived", starts_at: "2024-07-06T01:00:00Z" },
    { id: "o2", slug: "camp-2023", title_zh: "2023 冬季探索營", recurring: false, programme_id: "p9", show_public: false, source: "import", status: "archived", starts_at: "2023-01-14T01:00:00Z" }];
  assert.match(AD.eventParentHTML(all[0], all, true, false, PJ), /<ul class="ev-kids"><li><a href="#events\/camp-2024">2024 夏季探索營<\/a>[\s\S]*<li><a href="\/admin\/records\/#overview\/o2">2023 冬季探索營<\/a>/);
  // 「多數年份都會辦」的勾：那一格照舊在畫面裡（存的時候照 id 讀整頁），不是計畫的藏起來、勾不到。
  assert.match(AD.eventProgrammeHTML({ ...base, usual_month: null }, true, false), /<div class="ev-chk" hidden><label class="check"><input type="checkbox" id="ev-recurring" name="recurring">/);
  assert.match(AD.eventProgrammeHTML({ ...all[0], usual_month: null }, true, false), /<div class="ev-chk"><label class="check"><input type="checkbox" id="ev-recurring" name="recurring" checked>/);
  const main = read("admin/src/main.js"), data = read("admin/src/data.js");
  assert.match(main, /one\.source === "import" && !one\.show_public\) \{ location\.replace\("\/admin\/records\/#overview\/"/, "沒勾對外的舊活動照舊轉去 Records，勾了的留在編輯頁放介紹與照片");
  assert.doesNotMatch(main, /"ev-programme"/, "那個下拉的處理拿掉了");
  assert.match(data, /rpcV\("set_event_programme", \{ p_event: eventId, p_slug: slug \|\| "" \}\)/);
  assert.match(data, /export const EV_PAGES_COLS = "programme_id, show_public";/);
  assert.match(data, /export const EV_SHOWN_COLS = "shown_in_project";/);
});

test("★ 後台專案頁：對外介紹那一塊、列在這裡的舊活動、把紀錄裡的舊活動列進來", async () => {
  AD.setLang("zh");
  const ME = { role: "cadre", team: "Curriculum Team", ws: { "custom:records": "manage", "custom:event-ou": "edit" } };
  const page = { id: "project:bootcamp", slug: "bootcamp", is_public: true, summary_zh: "一天看懂出國念書", summary_en: "", body_zh: "說明 <b>", body_en: "", usual_month: 1 };
  const p = { id: "project:bootcamp", title_zh: "探索營", team: "Curriculum Team", level: "manage", active: true, events: ["e1"], forms: [], page };
  const evs = [
    { id: "e1", slug: "ou", title_zh: "OU", team: "Curriculum Team", source: "site", status: "published", workspace_id: "custom:event-ou", shown_in_project: null },
    { id: "o1", slug: "camp-2024", title_zh: "2024 夏季探索營", team: "Curriculum Team", source: "import", status: "archived", show_public: true, workspace_id: "custom:records", shown_in_project: "project:bootcamp", starts_at: "2024-07-06T01:00:00Z" },
    { id: "o2", slug: "camp-2023", title_zh: "2023 冬季探索營", team: "Curriculum Team", source: "import", status: "archived", show_public: false, workspace_id: "custom:records", shown_in_project: null, starts_at: "2023-01-14T01:00:00Z" },
    { id: "o3", slug: "fair-2022", title_zh: "2022 博覽會", team: "Curriculum Team", source: "import", status: "archived", show_public: false, workspace_id: "custom:records", shown_in_project: "project:other" }];
  assert.deepEqual(AD.pjShownOnly(evs, [p], p).map(e => e.id), ["o1"], "只是列在這裡的：不含正式放進來的，也不含列在別的專案的");
  // 放在別的專案裡做事、對外列在這裡的也算（2027-02-23）。
  const ed2 = { id: "project:edition", title_zh: "留學探索營", team: "Curriculum Team", level: "manage", events: ["e7"], forms: [] };
  const e7 = { id: "e7", slug: "ou2", title_zh: "OU2", team: "Curriculum Team", source: "site", status: "published", workspace_id: "custom:event-ou", shown_in_project: "project:bootcamp" };
  assert.deepEqual(AD.pjShownOnly([...evs, e7], [p, ed2], p).map(e => e.id), ["o1", "e7"]);
  assert.match(AD.projectHTML(p, [p, ed2], [...evs, e7], ME, "", false, {}), /OU2<\/a>[\s\S]*?・列在這裡・[\s\S]*?data-act="pj-ev-unshow" data-id="e7"/);
  const h = AD.projectHTML(p, [p], evs, ME, "", false, {});
  assert.match(h, /<h2>活動<span class="hint">2<\/span>/, "正式放進來的一場，加上列在這裡的一場");
  assert.match(h, /2024 夏季探索營<\/a><\/b> <span class="tag">紀錄・對外顯示中<\/span>[\s\S]*?・列在這裡・[\s\S]*?data-act="pj-ev-unshow" data-id="o1"/, "列在這裡的舊活動：拿出去走不動權限的那一顆");
  assert.match(h, /data-act="pj-ev-out" data-id="e1"/, "正式放進來的照舊走原本那一顆");
  assert.match(h, /id="pj-ev-show"[\s\S]*<select id="pj-ev-show-pick"[^>]*><option value="o2">2023 冬季探索營（2023-01-14）・Curriculum<\/option><\/select>[\s\S]*data-act="pj-ev-show" data-id="project:bootcamp"/, "可以列進來的只有還沒列在任何專案底下的舊活動");
  assert.match(h, /<section class="section" id="pj-page"><h2>對外介紹/);
  assert.match(h, /<input type="checkbox" id="pj-pg-public" checked>/);
  assert.match(h, /<input id="pj-pg-szh" value="一天看懂出國念書"/); assert.match(h, /<textarea id="pj-pg-bzh"[^>]*>說明 &lt;b&gt;<\/textarea>/, "內容跳脫過");
  assert.match(h, /<option value="1" selected>1 月<\/option>/);
  assert.match(h, /data-act="pj-page-save" data-id="project:bootcamp"[\s\S]*href="\/events\/\?e=bootcamp"/, "勾了對外才有「看對外的頁」");
  assert.ok(h.indexOf('id="pj-page"') < h.indexOf("專案設定"), "對外介紹在專案設定上面");
  // 「改」的人：改得了字，勾不了對外。「看」的人：全部唯讀、沒有存的鈕。
  const ed = AD.projectPageHTML({ ...p, level: "edit" }, false);
  assert.match(ed, /id="pj-pg-public" checked disabled>/); assert.match(ed, /data-act="pj-page-save"/); assert.match(ed, /要專案是「管」的人或 Co-President/);
  const ro = AD.projectPageHTML({ ...p, level: "view" }, false);
  assert.match(ro, /<input id="pj-pg-szh"[^>]* readonly>/); assert.doesNotMatch(ro, /pj-page-save/);
  // 遷移檔還沒跑：講要跑哪一支；資料層沒帶 page（undefined）就不畫。
  assert.match(AD.projectPageHTML({ ...p, page: null }, false), /2027-02-21-projects-are-programmes\.sql/);
  assert.equal(AD.projectPageHTML({ ...p, page: undefined }, false), "");
  // 還沒有 shown_in_project 那一欄（遷移檔沒跑）：不畫「把紀錄裡的舊活動列進來」。
  assert.doesNotMatch(AD.projectHTML(p, [p], evs.map(({ shown_in_project, ...e }) => e), ME, "", false, {}), /pj-ev-show/);
  // 資料層
  const D = read("admin/src/data.js"), M = read("admin/src/main.js");
  assert.match(D, /rpcV\("set_project_page", \{ p_id: id, p_public: d\.is_public === true,/);
  assert.match(D, /loadProjectPages\(\)\.catch\(\(\) => null\)/, "介紹那一支出錯不會讓專案清單整個載不出來");
  assert.match(M, /act === "pj-ev-show" \|\| act === "pj-ev-unshow"[\s\S]{0,700}D\.setEventProgramme\(evId, act === "pj-ev-show" \? id : ""\)/);
  assert.match(M, /act === "pj-page-save"[\s\S]{0,700}D\.setProjectPage\(id, d\)/);
  const { pjWithPages } = await import("../admin/src/data.js").catch(() => ({}));
  if (pjWithPages) {
    assert.deepEqual(pjWithPages([{ id: "project:a" }], [{ id: "project:a", is_public: true }])[0].page, { id: "project:a", is_public: true });
    assert.deepEqual(pjWithPages([{ id: "project:b" }], [])[0].page, { id: "project:b", slug: "b", is_public: false }, "還沒寫過介紹的專案：空的、沒對外");
    assert.equal(pjWithPages([{ id: "project:a" }], null)[0].page, null); assert.equal(pjWithPages(null, []), null);
  }
});

test("★ 遷移檔 2027-02-23：對外先看 shown_in_project，沒有才看 project_id；不動 project_id、不動政策", () => {
  const sql = read("supabase/migrations/2027-02-23-shown-in-project-first.sql");
  assert.equal((sql.match(/coalesce\([ec]\.shown_in_project, [ec]\.project_id\)/g) || []).length >= 4, true, "三支函式裡四處都換了順序");
  assert.doesNotMatch(sql.slice(sql.indexOf("begin;"), sql.indexOf("commit;")), /coalesce\([ec]\.project_id, [ec]\.shown_in_project\)/, "沒有漏掉舊順序");
  assert.match(sql, /create or replace function public\.public_events\(\)/, "同樣的 26 欄，不用先 drop，授權留著");
  assert.doesNotMatch(sql, /drop function|create policy|drop policy|delete from|set\s+project_id/i);
  assert.match(sql, /update public\.events e set shown_in_project = 'project:bootcamp'\s+where e\.slug = 'overseas-unpacked' and e\.source = 'site' and e\.shown_in_project is null/);
});

test("★ 遷移檔 2027-02-21：專案的介紹只走函式、列進專案不給權限、對外只回勾了的專案；對外頁的計畫照片從專案拿", () => {
  const sql = read("supabase/migrations/2027-02-21-projects-are-programmes.sql");
  assert.match(sql, /alter table public\.project_pages enable row level security;\s*revoke all on table public\.project_pages from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create policy/, "沒有任何 RLS 政策");
  assert.match(sql, /add column if not exists shown_in_project text references public\.workspaces\(id\) on delete set null/);
  const setEv = sql.slice(sql.indexOf("create or replace function public.set_event_programme"), sql.indexOf("-- Records 那一塊讀的"));
  assert.match(setEv, /rc_event_editor\(p_event\)/); assert.match(setEv, /update public\.events set shown_in_project = v_pid/);
  assert.doesNotMatch(setEv, /project_id\s*=/, "列進專案不動 project_id（權限是跟著 project_id 傳的）");
  const setPg = sql.slice(sql.indexOf("create or replace function public.set_project_page"), sql.indexOf("-- ---------- 5."));
  assert.match(setPg, /public\.is_senior\(\) or public\.can_edit\(p_id\)/); assert.match(setPg, /v_want is distinct from v_was and not \(public\.is_senior\(\) or public\.can_manage\(p_id\)\)/, "勾對外要「管」");
  assert.match(setPg, /raise exception 'slug_in_use'/);
  const pub = sql.slice(sql.indexOf("create function public.public_events()"), sql.indexOf("create function public.public_event(p_slug text)"));
  assert.match(pub, /where w\.kind = 'project' and w\.active and pp\.is_public\n/, "只回勾了對外、還開著的專案");
  assert.match(pub, /where not \(e\.recurring and exists \(select 1 from workspaces w where w\.kind = 'project' and public\.project_slug\(w\.id\) = e\.slug\)\)/, "被專案取代的舊計畫那一筆不再回");
  assert.match(pub, /select p\.slug from pub p where p\.id = coalesce\(e\.project_id, e\.shown_in_project\)/);
  assert.match(sql, /revoke all on function public\.set_project_page\(text, boolean, text, text, text, text, int\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.public_project_extras\(text\) to anon, authenticated;/);
  assert.doesNotMatch(sql, /delete from|drop table|drop column/i, "不刪任何資料");
  const seed = sql.slice(sql.indexOf("▼▼▼ 搬資料從這裡開始"), sql.indexOf("▲▲▲ 搬資料到這裡結束"));
  assert.doesNotMatch(seed, /set\s+project_id|show_public\s*=/, "搬資料不動 project_id，也不替任何一場勾對外");
  const main = read("events/src/main.js");
  assert.match(main, /if \(prog\) \{ try \{ x = await rpc\("public_project_extras", \{ p_slug: slug \}, 2500\); \} catch \(e\) \{ x = null; \} \}\s*if \(!x\) \{ try \{ x = await rpc\(old \? "public_past_event_extras" : "public_event_extras"/, "那一支還沒跑或不是專案，退回原本那一支");
  const RS = read("admin/records/src/strings.js");
  assert.match(RS, /"pub\.programme": \{ zh: "列在哪個專案底下"/);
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
