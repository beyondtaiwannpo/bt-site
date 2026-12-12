// 計畫介紹頁、這一場屬於哪個計畫、Records 的舊活動勾出來對外顯示（2026-12-09，supabase/migrations/2027-02-18-programme-pages.sql）。
// Paul：「开放时程是一个 in general 这些类型活动的介绍……它不是真正的 event pages，它是介绍的。那这个介绍的 pages 我要在后台也可以更新。」
// 「要每場都可以勾 但如果我這場活動有照片可以呈現嗎？」資料庫那一半在 scripts/db/smoke.sh 最後一段實際跑過；這裡守前端的判斷與遷移檔裡不能少的那幾句。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../team/src/logic.js";
import * as EV from "../events/src/ui.js";
import * as TP from "../team/src/programmes.js";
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
  // 2026-12-09 晚：團隊頁上，計畫的名字連到介紹頁，底下一場一行列出還沒結束的活動，各自連到那一場的頁。
  assert.deepEqual(tp.curriculum[0].editions.map(c => [c.slug, c.state]), [["overseas-unpacked", "open"]]); assert.deepEqual(tp.internship[0].editions, []);
  const row = TP.rowHTML(tp.curriculum[0], "zh");
  assert.match(row, /^<li><a href="\.\.\/events\/\?lang=zh#bootcamp"><b>探索營<\/b><span>計畫介紹<\/span><\/a><ul class="tm-evs"><li><a href="\.\.\/events\/\?lang=zh#overseas-unpacked"><b>Overseas Unpacked<\/b><span>1 月 3 日<em>開放報名中<\/em><\/span><\/a><\/li><\/ul><\/li>$/);
  assert.match(TP.rowHTML(tp.internship[0], "zh"), /<b>高中生實習招募<\/b><span>這一屆：大約 8 月<em>已結束<\/em><\/span><\/a><\/li>$/, "底下沒有活動的計畫照原本那一行");
  assert.equal(L.programmeFor(evs, now, "mentorship", "coffee").slug, "coffee-chat");
  assert.equal(L.programmeFor(evs, now, "curriculum", "unpacked"), null, "這一屆的名字不拿來認計畫");
  const apply = read("apply/index.html");
  for (const n of ["探索營", "配對", "實習", "講座"]) assert.ok(apply.includes(`data-name="${n}"`), n);
  for (const n of ["coffee", "essay"]) assert.ok(!apply.includes(`data-name="${n}"`), `${n} 2026-12-10 從開放時程拿掉了`);
});

test("★ 年曆：計畫這一屆已經排在月份上，介紹頁那一筆不再排一次「日期還沒定」；沒有這一屆的計畫照舊排", () => {
  const plan = L.yearPlan(evs, now);
  assert.deepEqual(plan.teams.curriculum.placed.map(e => e.slug), ["overseas-unpacked"]);
  assert.deepEqual(plan.teams.curriculum.loose, []);
  assert.deepEqual(plan.teams.mentorship.loose.map(e => e.slug), ["coffee-chat"]);
});

test("★ 計畫介紹頁：上面是專案自己的介紹，下面列這一屆的活動與歷屆；沒有行事曆與地圖；內容照樣先跳脫", () => {
  const h = EV.programmeHTML(evs[0], "zh", null, { editions: L.editionsOf(evs, "bootcamp") });
  assert.match(h, /<p class="ev-by">計畫介紹・Curriculum Team<\/p><h1>探索營<\/h1>/);
  // 2026-12-09 晚（Paul：「they still show up as the events」）：這一屆的活動不再是右邊那張報名卡，是下面「這一屆的活動」裡的一張活動卡，點了到那一場的頁。
  assert.match(h, /<div class="ev-now"><h3>這一屆的活動<\/h3><div class="ev-cards"><a class="ev-card" href="\.\/\?lang=zh#overseas-unpacked"/, "報名在那一場的頁，這裡只連過去");
  assert.doesNotMatch(h, /ev-go|class="ev-ed"/, "沒有那張像活動頁的報名卡");
  assert.ok(h.indexOf("<h1>探索營</h1>") < h.indexOf("這是什麼") && h.indexOf("這是什麼") < h.indexOf('class="ev-now"') && h.indexOf('class="ev-now"') < h.indexOf("歷屆"), "名稱 → 說明 → 這一屆的活動 → 歷屆");
  // 這一屆只有一場、又有歷屆：兩樣並排（.pg-run 沒有 solo）。
  assert.match(h, /<section class="pg-run"><div class="ev-now">[\s\S]*<\/div><div class="ev-editions"><h3>歷屆<\/h3>/);
  // 2026-12-09 第三次重排（Paul 選的「版面 A」）：深藍橫幅（名稱、按鈕）→ 一排重點 → 介紹 → 這一屆與歷屆。
  assert.match(h, /<header class="pg-band">\s*<p class="ev-by">計畫介紹・Curriculum Team<\/p><h1>探索營<\/h1>\s*<a class="cta pg-cta" href="\.\/\?lang=zh#overseas-unpacked">(立即報名|看這一場)<\/a>/, "這一屆只有一場：橫幅上的按鈕直接連到那一場");
  assert.match(h, /<ul class="pg-facts n\d"><li><small>下一場<\/small><b>[^<]+<\/b><\/li>/, "沒有勾月份：那一排從「下一場」開始，沒有「什麼時候」");
  assert.doesNotMatch(h, /pg-hero|pg-when|ev-grid|ev-side|ev-card2/, "上一版的東西都不在了");
  assert.ok(h.indexOf('class="pg-band"') < h.indexOf('class="pg-facts') && h.indexOf('class="pg-facts') < h.indexOf('class="pg-intro') && h.indexOf('class="pg-intro') < h.indexOf('class="pg-run'), "橫幅 → 重點 → 介紹 → 這一屆");
  assert.match(EV.programmeHTML(evs[0], "zh", null, { editions: { current: [], past: L.editionsOf(evs, "bootcamp").past } }), /<section class="pg-run solo"><div class="ev-editions">/, "只有歷屆：一欄");
  // 封面：專案自己的才放；借用底下活動海報的那一張不放（放了整頁就像那一場活動）。
  const ed = L.editionsOf(evs.map(e => e.slug === "overseas-unpacked" ? { ...e, cover_url: "https://x.test/ou.jpg" } : e), "bootcamp");
  assert.doesNotMatch(EV.programmeHTML({ ...evs[0], cover_url: "https://x.test/ou.jpg" }, "zh", null, { editions: ed }), /class="ev-cover"/, "借來的海報不當這一頁的大圖");
  // 2026-12-09 Paul：「活動照片就直接拉上來這邊可以嗎？就全部都這邊」。全部的照片都在介紹旁邊那一格（一排，一次看一張），最下面不再有「活動照片」。
  const OWN = { ...evs[0], cover_url: "https://x.test/own.jpg" };
  assert.match(EV.programmeHTML(OWN, "zh", null, { editions: ed }), /<section class="pg-intro"><div class="pg-intro-t"><div class="ev-text">[\s\S]*<div class="pg-intro-p"><div class="ev-strip">[\s\S]*<ul class="ev-strip-list"[^>]*><li><img src="https:\/\/x\.test\/own\.jpg"/, "只有自己的封面：那一格就放它");
  const dup = EV.programmeHTML(OWN, "zh", { photos: [{ url: "https://x.test/own.jpg" }, { url: "https://x.test/b.jpg" }] }, { editions: ed });
  assert.equal(dup.split("https://x.test/own.jpg").length - 1, 1, "封面那一張整頁只出現一次");
  assert.match(dup, /<div class="pg-intro-p"><div class="ev-strip">[\s\S]*<li><img src="https:\/\/x\.test\/own\.jpg"[^>]*><\/li><li><img src="https:\/\/x\.test\/b\.jpg"/, "封面第一張，其他的接在後面，同一格");
  assert.doesNotMatch(dup, /class="ev-photos"|活動照片<\/h3>/, "有介紹的字：最下面沒有「活動照片」那一段");
  assert.ok(dup.indexOf('class="pg-intro-p"') < dup.indexOf('class="pg-run'), "照片在這一屆的活動上面");
  // 借來的海報不另外補進那一格；底下活動的照片本來就在相簿裡，照樣放。
  const lent = EV.programmeHTML({ ...evs[0], cover_url: "https://x.test/ou.jpg" }, "zh", { photos: [{ url: "https://x.test/b.jpg" }] }, { editions: ed });
  assert.doesNotMatch(lent.slice(lent.indexOf('class="pg-intro-p"'), lent.indexOf('class="pg-run')), /ou\.jpg/); assert.match(lent, /<div class="pg-intro-p"><div class="ev-strip">[\s\S]*b\.jpg/);
  assert.match(EV.programmeHTML(evs[0], "zh", null, { editions: ed }), /<section class="pg-intro solo">/, "一張照片都沒有：介紹自己一欄");
  // 沒有介紹的字：照片自己一段（標題加一排），放在同一個位置（這一屆的活動上面）。
  const bare = EV.programmeHTML({ ...OWN, body_zh: "", body_en: "" }, "zh", { photos: [{ url: "https://x.test/own.jpg" }] }, { editions: ed });
  assert.doesNotMatch(bare, /pg-intro/); assert.match(bare, /<div class="ev-photos"><h3>活動照片<\/h3><div class="ev-strip">[\s\S]*own\.jpg/);
  assert.ok(bare.indexOf('class="ev-photos"') < bare.indexOf('class="pg-run'));
  // 簡介跟名稱一樣（後台兩格填了同樣的字）：不印第二次。
  assert.doesNotMatch(EV.programmeHTML({ ...evs[0], summary_zh: " 探索營 " }, "zh", null, {}), /class="lead"/);
  assert.match(EV.programmeHTML({ ...evs[0], summary_zh: "給高中生的兩天" }, "zh", null, {}), /<h1>探索營<\/h1><p class="lead">給高中生的兩天<\/p>/);
  assert.match(h, /<h3>歷屆<\/h3><ul class="ev-past"><li><a href="\.\/\?lang=zh#camp-2024"><small>2024\.07\.06（六）<\/small><b>2024 夏季探索營<\/b><span>台中<\/span><\/a><\/li><li><a href="\.\/\?lang=zh#camp-2023">/);
  assert.doesNotMatch(h, /fair-2024/, "沒掛在這個計畫底下的舊活動不在歷屆裡");
  assert.doesNotMatch(h, /ev-cal|ev-mapbtn|data-ev-signup/, "不是某一場，所以沒有加入行事曆、地圖、報名區塊");
  assert.match(h, /&lt;b&gt;介紹&lt;\/b&gt;/, "說明裡打的 HTML 只是字");
  assert.match(h, /<h3>這是什麼<\/h3>/, "說明認得「## 」的標題，跟活動頁同一套");
  // 這一屆還沒開成一場活動：講通常幾月，或一句還沒定。
  assert.match(EV.programmeHTML(evs[5], "zh", null, { editions: L.editionsOf(evs, "intern-intake") }), /<ul class="pg-facts n\d"><li><small>什麼時候<\/small><b>通常在 8 月<\/b><\/li>/);
  assert.match(EV.programmeHTML({ ...evs[5], usual_months: [6, 1] }, "zh", null, {}), /<li><small>什麼時候<\/small><b>通常在 1、6 月<\/b><\/li>/, "好幾個月");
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
  // 舊活動那一行只寫哪一天（標籤已經講了它是紀錄），拿出去走不動權限的那一顆。
  assert.match(h, /2024 夏季探索營<\/a><\/b> <span class="tag">紀錄・對外顯示中<\/span><\/div>\s*<div class="fmeta">2024-07-06・<a href="\/admin\/records\/#overview\/o1">記分卡<\/a>・<button class="lnk" data-act="pj-ev-unshow" data-id="o1"/, "列在這裡的舊活動：拿出去走不動權限的那一顆");
  assert.match(h, /data-act="pj-ev-out" data-id="e1"/, "正式放進來的照舊走原本那一顆");
  // 2026-12-09：兩種「加一場已經有的活動」收在同一格，紀錄裡的舊活動自己一組。
  assert.match(h, /id="pj-ev-add"[\s\S]*<select id="pj-ev-pick"[^>]*><optgroup label="紀錄裡的舊活動"><option value="o2">2023 冬季探索營（2023-01-14）<\/option><\/optgroup><\/select>[\s\S]*data-act="pj-ev-add" data-id="project:bootcamp"/, "可以列進來的只有還沒列在任何專案底下的舊活動");
  assert.doesNotMatch(h, /pj-ev-show/, "原本分開的那一格收掉了");
  assert.match(h, /<section class="section" id="pj-page"><h2>對外介紹/);
  assert.match(h, /<input type="checkbox" id="pj-pg-public" name="is_public" checked>/);
  assert.match(h, /<input id="pj-pg-szh" name="summary_zh" value="一天看懂出國念書"/); assert.match(h, /<textarea id="pj-pg-bzh"[^>]*>說明 &lt;b&gt;<\/textarea>/, "內容跳脫過");
  // 月份：十二個勾。資料庫還沒有「好幾個月」那一格（02-24 那一支沒跑）就照舊的那一個月勾，並講只存得了一個。
  assert.match(h, /<input type="checkbox" name="month-1" data-month="1" checked><span>1 月<\/span>/);
  assert.equal((h.match(/data-month="/g) || []).length, 12);
  assert.match(h, /現在只存得了一個月/); assert.match(h, /2027-02-24-project-photos-months-delete\.sql/); assert.doesNotMatch(h, /id="pj-photos"/, "那一支沒跑：不畫照片");
  // 改了就存：整塊掛自動儲存，沒有存的鈕。
  assert.match(h, /<div data-autosave="pj-page-save" data-id="project:bootcamp">[\s\S]*href="\/events\/\?e=bootcamp"/, "勾了對外才有「看對外的頁」");
  assert.doesNotMatch(h, /data-act="pj-page-save"/);
  // 2026-12-09 同一天再改：分成四個分頁（活動、報名表、對外介紹、設定），對外介紹是其中一個，沒開著的時候只是藏起來。
  assert.ok(h.indexOf('id="pj-events"') < h.indexOf('id="pj-page"') && h.indexOf('id="pj-page"') < h.indexOf('id="pj-name"') && h.indexOf('id="pj-name"') < h.indexOf('id="pj-settings"'), "活動 → 對外介紹 → 設定（名稱、專案設定）");
  assert.match(h, /<div class="tabp" data-ptabs="pj" data-tabp="intro" hidden><section class="section" id="pj-page">/, "對外介紹自己一個分頁，還在畫面裡（照 id 讀那幾格一起存）");
  // 活動的順序：日期還沒定的在最上面，接著從新到舊（Paul 2026-12-09）。
  assert.deepEqual(AD.pjEventsSorted([{ slug: "a", starts_at: "2023-01-14T01:00:00Z" }, { slug: "b" }, { slug: "c", starts_at: "2027-01-24T01:00:00Z" }, { slug: "d", starts_at: "2024-07-06T01:00:00Z" }]).map(e => e.slug), ["b", "c", "d", "a"]);
  assert.ok(h.indexOf(">OU</a>") < h.indexOf(">2024 夏季探索營</a>"), "沒日期的 OU 排在 2024 那一場上面");
  // 照片與好幾個月（02-24 那一支跑過之後）。第一張是封面；每一張可以拿掉，不是第一張的可以設成封面。
  const p2 = { ...p, page: { ...page, usual_month: 1, usual_months: [6, 1, 6, 13], photos: ["https://x.test/a.jpg", "https://x.test/b.jpg", "http://bad/c.jpg"] } };
  assert.deepEqual(AD.pjPageMonths(p2.page), [1, 6]); assert.deepEqual(AD.pjPhotos(p2.page.photos), ["https://x.test/a.jpg", "https://x.test/b.jpg"]);
  const h2 = AD.projectPageHTML(p2, false);
  assert.match(h2, /data-month="1" checked/); assert.match(h2, /data-month="6" checked/); assert.equal((h2.match(/ checked><span>\d+ 月/g) || []).length, 2);
  assert.match(h2, /id="pj-photos"><i class="pj-lab">照片 <span class="hint">2<\/span>/);
  assert.match(h2, /<img src="https:\/\/x\.test\/a\.jpg"[^>]*>\s*<span class="tag open ev-thumb-tag">封面<\/span>\s*<div class="pj-ph-acts"><button[^>]*data-act="pj-photo-del"/, "第一張是封面，沒有「設成封面」");
  assert.match(h2, /data-act="pj-photo-first" data-id="project:bootcamp" data-url="https:\/\/x\.test\/b\.jpg"/);
  assert.match(h2, /<input type="file" id="pj-photo-files" accept="image\/\*" multiple data-noauto="1"/, "一次可以選好幾張，而且不會觸發自動儲存");
  assert.doesNotMatch(h2, /現在只存得了一個月/);
  assert.match(AD.projectPageHTML(p2, false, { photoUp: { pct: 40, name: "a.jpg", i: 1, n: 2 } }), /<progress value="40" max="100">/);
  assert.deepEqual(AD.pjPhotosAfter(p2.page.photos, "https://x.test/b.jpg", "first"), ["https://x.test/b.jpg", "https://x.test/a.jpg"]);
  assert.deepEqual(AD.pjPhotosAfter(p2.page.photos, "https://x.test/a.jpg", "del"), ["https://x.test/b.jpg"]);
  // 刪掉：空的專案才有那一顆。
  const empty = { ...p, events: [], forms: [] };
  assert.equal(AD.pjIsEmpty(empty, []), true); assert.equal(AD.pjIsEmpty(empty, evs), false, "有活動列在底下就不算空的"); assert.equal(AD.pjIsEmpty({ ...empty, forms: [{ id: "f" }] }, []), false);
  assert.match(AD.projectHTML(empty, [empty], [], ME, "", false, {}), /data-act="pj-delete" data-id="project:bootcamp"/);
  assert.doesNotMatch(AD.projectHTML({ ...empty, level: "edit" }, [empty], [], ME, "", false, {}), /pj-delete/, "只是「改」的人沒有");
  assert.doesNotMatch(h, /pj-delete/);
  // 專案清單上的場數含列在這裡的。
  assert.match(AD.projectsListHTML([p], [], null, "", false, false, evs), /2 場活動[\s\S]*對外顯示中/);
  // 「改」的人：改得了字，勾不了對外。「看」的人：全部唯讀、沒有存的鈕。
  const ed = AD.projectPageHTML({ ...p, level: "edit" }, false);
  assert.match(ed, /id="pj-pg-public" name="is_public" checked disabled>/); assert.match(ed, /data-autosave="pj-page-save"/); assert.match(ed, /要專案是「管」的人或 Co-President/);
  const ro = AD.projectPageHTML({ ...p, level: "view" }, false);
  assert.match(ro, /<input id="pj-pg-szh"[^>]* readonly>/); assert.doesNotMatch(ro, /pj-page-save/);
  // 遷移檔還沒跑：講要跑哪一支；資料層沒帶 page（undefined）就不畫。
  assert.match(AD.projectPageHTML({ ...p, page: null }, false), /2027-02-21-projects-are-programmes\.sql/);
  assert.equal(AD.projectPageHTML({ ...p, page: undefined }, false), "");
  // 還沒有 shown_in_project 那一欄（遷移檔沒跑）：不畫「把紀錄裡的舊活動列進來」。
  assert.doesNotMatch(AD.projectHTML(p, [p], evs.map(({ shown_in_project, ...e }) => e), ME, "", false, {}), /紀錄裡的舊活動/);
  // 資料層
  const D = read("admin/src/data.js"), M = read("admin/src/main.js");
  assert.match(D, /rpcV\("set_project_page", \{ p_id: id, p_public: d\.is_public === true,/);
  assert.match(D, /loadProjectPages\(\)\.catch\(\(\) => null\)/, "介紹那一支出錯不會讓專案清單整個載不出來");
  // 2026-12-09：紀錄裡的舊活動只是列在這裡（不動權限），網站上的活動正式放進來；兩種走同一顆鈕。
  assert.match(M, /if \(pid && one\.source === "import"\) await D\.setEventProgramme\(evId, pid\); else await D\.setEventProject\(evId, pid\);/);
  assert.match(M, /act === "pj-ev-unshow"[\s\S]{0,400}D\.setEventProgramme\(id, ""\)/);
  assert.match(M, /if \(act === "pj-page-save"\) \{[\s\S]{0,600}D\.setProjectPage\(id, d\)/, "對外介紹改了就存");
  assert.match(M, /if \(act === "pj-save"\) \{[\s\S]{0,700}D\.updateProject\(id, zh, en, pj\.active !== false\)/, "名稱改了就存");
  assert.match(M, /if \(UI\.needAsk\(S, b, T\("confirm\.pjDelete", \{ t \}\)\)\) return;[\s\S]{0,300}await D\.deleteProject\(id\);/, "刪專案先問一次");
  assert.match(M, /e\.target\.id === "pj-photo-files"\) \{ const fs = Array\.from\(e\.target\.files \|\| \[\]\); if \(fs\.length\) await uploadProjectPhotos/);
  // 資料層：有 usual_months 走新的那一支（照片沒給就是 null = 不動），沒有就走只收一個月的舊的。
  assert.match(D, /Array\.isArray\(d\.usual_months\)\s*\? rpcV\("set_project_page", Object\.assign\(\{[^}]*p_usual_months: d\.usual_months, p_photos: Array\.isArray\(d\.photos\) \? d\.photos : null \},\s*Array\.isArray\(d\.blocks\) \? \{ p_blocks: d\.blocks \} : \{\}\)\)\s*: rpcV\("set_project_page", \{[^}]*p_usual_month: d\.usual_month \|\| null \}\)/);
  assert.match(D, /export const deleteProject\s*= id => rpcV\("delete_project", \{ p_id: id \}\);/);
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
  assert.match(main, /D\.eventPublic\(id\)\.catch\(\(\) => null\)/);
  assert.match(main, /if \(d && d\.event && d\.event\.source === "import"\) \{ d\.pub = pub; d\.programmes = pub \? progs : \[\]; \}/, "只有舊活動才放上去");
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

test("★ 遷移檔 2027-02-24：專案的照片與好幾個月份、只有空的專案刪得掉；對外多一欄、前面 26 欄不動", () => {
  const sql = read("supabase/migrations/2027-02-24-project-photos-months-delete.sql");
  assert.match(sql, /add column if not exists photos text\[\] not null default '\{\}'/);
  assert.match(sql, /add column if not exists usual_months smallint\[\] not null default '\{\}'/);
  assert.doesNotMatch(sql, /create policy|drop policy|drop table|drop column/i, "不動任何 RLS 政策、不丟任何欄位");
  // 刪專案：要「管」或 Co-President，而且有活動（放進來的或列在底下的）或報名表就擋。
  const del = sql.slice(sql.indexOf("function public.delete_project"), sql.indexOf("$$;", sql.indexOf("function public.delete_project")));
  assert.match(del, /public\.is_senior\(\) or public\.can_manage\(p_id\)/);
  assert.match(del, /project_id = p_id or \w*\.?shown_in_project = p_id/); assert.match(del, /raise exception 'project_has_events'/); assert.match(del, /raise exception 'project_has_forms'/);
  assert.doesNotMatch(del, /delete from (public\.)?(events|forms)\b/, "刪專案不刪任何活動、任何報名表");
  assert.match(sql, /revoke all on function public\.delete_project\(text\) from public, anon;/);
  // 整支只有兩個地方會刪東西，刪的都是 workspaces 裡的一個專案：函式裡那一句，與 Paul 要刪的那個空的「留學探索營」。
  const dels = sql.match(/delete from [\w.]+/g) || [];
  assert.deepEqual([...new Set(dels)], ["delete from public.workspaces"]);
  const one = sql.slice(sql.indexOf("▼▼▼"), sql.indexOf("▲▲▲"));
  assert.match(one, /project:winterbootcamp2026/); assert.match(one, /not exists \(select 1 from public\.events/); assert.match(one, /not exists \(select 1 from public\.forms/);
  // 存：月份 1 到 12、照片要 https、最多 24 張；舊的那一支（只收一個月）留著。
  assert.match(sql, /raise exception 'bad_month'/); assert.match(sql, /raise exception 'bad_photo'/); assert.match(sql, /raise exception 'too_many_photos'/);
  assert.match(sql, /set_project_page\(text, boolean, text, text, text, text, int\[\], text\[\]\)/); assert.match(sql, /set_project_page\(text, boolean, text, text, text, text, int\)/);
  // 對外：最後多一欄 usual_months；專案的封面是它自己的第一張，沒有才用底下活動的。
  assert.match(sql, /records boolean, usual_months smallint\[\]/);
  assert.match(sql, /coalesce\(p\.photos\[1\],/);
  assert.match(sql, /grant execute on function public\.public_events\(\), public\.public_event\(text\) to anon, authenticated;/, "重建之後授權補回來");
});

test("★ 對外：通常在哪幾個月可以好幾個（行事曆每個月各排一筆、文字寫「大約 1、6 月」）；資料庫還沒回那一格照舊看一個月", () => {
  assert.deepEqual(L.usualMonths({ usual_months: [6, 1, 6, 13, 9], usual_month: 1 }), [9, 1, 6], "照一屆的順序：九月、一月、六月");
  assert.deepEqual(L.usualMonths({ usual_month: 8 }), [8]); assert.deepEqual(L.usualMonths({ usual_months: [], usual_month: 3 }), [3]); assert.deepEqual(L.usualMonths({}), []);
  assert.equal(L.monthOf({ usual_months: [6, 1] }), 1); assert.equal(L.monthOf({ usual_months: [6, 1], starts_at: "2027-03-05T02:00:00Z" }), 3, "有日期看日期");
  assert.equal(L.whenLabel({ usual_months: [6, 1] }, false), "大約 1、6 月"); assert.equal(L.whenLabel({ usual_months: [6, 1] }, true), "Around Jan, Jun");
  assert.equal(L.whenLabel({ usual_month: 8 }, false), "大約 8 月"); assert.equal(L.whenLabel({ usual_month: 8 }, true), "Around August"); assert.equal(L.whenLabel({}, false), "");
  // 好幾個月的：最後一個月也過了才算過（現在是十二月）。
  assert.equal(L.stateOf({ usual_months: [9, 6] }, now), "upcoming"); assert.equal(L.stateOf({ usual_months: [9, 10] }, now), "past");
  // 行事曆：一個計畫勾了一月與六月，兩個月各有一筆，各自寫自己那個月；算一項。
  const plan = L.yearPlan([{ slug: "camp", title_zh: "探索營", team: "Curriculum Team", recurring: true, usual_months: [6, 1], usual_month: 1 }], now);
  assert.equal(plan.count, 1);
  assert.deepEqual([plan.months[1].length, plan.months[6].length, plan.loose.length], [1, 1, 0]);
  assert.equal(L.whenLabel(plan.months[6][0], false), "大約 6 月"); assert.equal(plan.months[6][0].slug, "camp");
  // 對外活動頁
  assert.deepEqual(EV.usualMonths({ usual_months: [6, 1] }), [1, 6]);
  assert.equal(EV.whenText({ usual_months: [6, 1] }, "zh"), "大約 1、6 月"); assert.equal(EV.whenText({ usual_months: [6, 1] }, "en"), "Around January and June");
  assert.equal(EV.whenText({ usual_months: [], usual_month: 8 }, "zh"), "大約 8 月"); assert.equal(EV.whenText({ usual_months: [] }, "zh"), "日期還沒定");
});

// ── 專案介紹的區塊（2026-12-09，2027-02-25-project-blocks.sql）──
// Paul 給了合作提案簡報上探索營那兩頁：「這個是 College bootcamp 的介紹 可以做的這麼好看嗎？」「每一個 project 它的形式都不一樣」。
const demoBlocks = [
  { type: "text", title_zh: "關於探索營", title_en: "", body_zh: "自 2023 年暑假起\n\n- 文書\n- **資源**分享", body_en: "" },
  { type: "cards", title_zh: "", title_en: "", items: [{ title_zh: "Summer Bootcamp", title_en: "", body_zh: "為期兩天", body_en: "Two days" }, { title_zh: "", title_en: "", body_zh: "", body_en: "" }] },
  { type: "stats", title_zh: "兩年來", title_en: "In two years", items: [{ num: "150+", label_zh: "學員申請", label_en: "applications" }, { num: "", label_zh: "沒有數字的不畫", label_en: "" }] },
  { type: "features", title_zh: "活動特色", title_en: "", items: [{ photo: "https://x.test/f1.jpg", title_zh: "學長姐經驗分享", title_en: "", body_zh: "第一手的真實故事", body_en: "" }, { photo: "javascript:alert(1)", title_zh: "壞的照片不畫", title_en: "", body_zh: "", body_en: "" }] },
  { type: "quotes", title_zh: "", title_en: "", items: [{ text_zh: "很有幫助<script>", text_en: "", by_zh: "2025 學員", by_en: "2025 student" }] },
];

test("★ 區塊的五種名字，資料庫、對外頁、後台三邊是同一份", () => {
  const sql = read("supabase/migrations/2027-02-25-project-blocks.sql");
  const inSql = /not in \('text', 'cards', 'stats', 'features', 'quotes'\)/.test(sql);
  assert.ok(inSql, "資料庫的 project_blocks_problem() 認得的五種");
  assert.deepEqual(EV.BLOCK_TYPES, ["text", "cards", "stats", "features", "quotes"]);
  assert.deepEqual(AD.PJ_BLOCK_TYPES, EV.BLOCK_TYPES);
  assert.deepEqual(Object.keys(AD.PJ_ITEM_KEYS), EV.BLOCK_TYPES.slice(1), "text 沒有項目，其他四種各有自己的格子");
});

test("★ 對外：區塊照後台排的順序畫，五種各有樣子；空的不畫、字都處理過、壞的照片不畫", () => {
  const zh = EV.blocksHTML(demoBlocks, "zh");
  assert.deepEqual([...zh.matchAll(/<section class="pb is-(\w+)">/g)].map(m => m[1]), ["text", "cards", "stats", "features", "quotes"]);
  assert.match(zh, /<section class="pb is-text"><h3>關於探索營<\/h3><div class="ev-text"><p>自 2023 年暑假起<\/p><ul><li>文書<\/li><li><b>資源<\/b>分享<\/li><\/ul><\/div><\/section>/, "內文吃跟說明一樣的寫法");
  assert.match(zh, /<ul class="pb-cards"><li><h4>Summer Bootcamp<\/h4><div class="pb-body"><p>為期兩天<\/p><\/div><\/li><\/ul>/, "空的那一張卡不畫");
  assert.match(zh, /<section class="pb is-stats"><h3>兩年來<\/h3><ul class="pb-stats"><li><b>150\+<\/b><span>學員申請<\/span><\/li><\/ul><\/section>/, "沒有數字的那一項不畫");
  assert.match(zh, /<li><img src="https:\/\/x\.test\/f1\.jpg" alt="" loading="lazy" onerror="this\.remove\(\)"><h4>學長姐經驗分享<\/h4>/);
  assert.doesNotMatch(zh, /javascript:/, "不是 https 的照片不畫");
  assert.match(zh, /<li><h4>壞的照片不畫<\/h4><\/li>/);
  assert.match(zh, /<blockquote><p>很有幫助&lt;script&gt;<\/p><\/blockquote><cite>2025 學員<\/cite>/, "字都處理過，不會被當成程式");
  const en = EV.blocksHTML(demoBlocks, "en");
  assert.match(en, /<h3>In two years<\/h3><ul class="pb-stats"><li><b>150\+<\/b><span>applications<\/span>/);
  assert.match(en, /<h3>關於探索營<\/h3>/, "英文沒寫的那一格用中文");
  assert.match(en, /<div class="pb-body"><p>Two days<\/p><\/div>/);
  assert.match(en, /<cite>2025 student<\/cite>/);
  assert.equal(EV.blocksHTML([{ type: "cards", items: [] }, { type: "html", body_zh: "x" }, null, "x", { type: "text" }], "zh"), "", "空的、不認得的種類都不畫");
  assert.equal(EV.blocksHTML(undefined, "zh"), "");
  assert.match(EV.blocksHTML([{ type: "text", title_zh: "只有標題" }], "zh"), /<section class="pb is-text"><h3>只有標題<\/h3><\/section>/);
});

test("★ 對外的專案介紹頁：區塊排在說明後面、照片前面，都是整頁寬；資料庫還沒回 blocks 那一格，頁面照舊", () => {
  const prog = evs.find(e => e.slug === "bootcamp");
  const withB = EV.programmeHTML({ ...prog, body_zh: "說明" }, "zh", { photos: [], blocks: demoBlocks }, { editions: { current: [], past: [] } });
  assert.ok(withB.indexOf('<div class="ev-text"><p>說明</p></div>') < withB.indexOf('<div class="ev-blocks"><section class="pb is-text">') && withB.indexOf('<div class="ev-blocks">') > withB.indexOf("</section>"), "有說明：說明是介紹，區塊全部排在後面");
  // 沒有說明、第一個區塊是文字：那一段當介紹（跟封面並排），不在下面的區塊裡再出現一次。
  const noBody = EV.programmeHTML({ ...prog, body_zh: "", body_en: "" }, "zh", { photos: [], blocks: [{ type: "text", body_zh: "第一段介紹" }, { type: "stats", items: [{ num: "150+", label_zh: "學員申請" }] }] }, { editions: { current: [], past: [] } });
  assert.match(noBody, /<section class="pg-intro solo"><div class="pg-intro-t"><div class="ev-blocks"><section class="pb is-text">[\s\S]*第一段介紹/);
  assert.equal(noBody.split("第一段介紹").length - 1, 1, "那一段只出現一次"); assert.match(noBody, /<\/section>\s*<div class="ev-blocks"><section class="pb is-stats">/);
  const without = EV.programmeHTML({ ...prog, body_zh: "說明" }, "zh", { photos: [] }, { editions: { current: [], past: [] } });
  assert.doesNotMatch(withB + without, /ev-grid|ev-rest/, "專案介紹頁不用一場活動那一頁的左右兩欄：第一屏以下每一段都是整頁寬");
  assert.doesNotMatch(without, /ev-blocks/);
  assert.doesNotMatch(EV.programmeHTML({ ...prog, body_zh: "說明" }, "zh", null, { editions: { current: [], past: [] } }), /ev-blocks/, "extras 沒載到也不會壞");
  const page = read("events/index.html");
  for (const c of [".ev-blocks{", "ul.pb-cards{", "ul.pb-stats{", "ul.pb-feats{", "ul.pb-quotes{"]) assert.ok(page.includes(c), "少了樣式 " + c);
  assert.match(page, /\.pb-feats img\{[^}]*border-radius:50%/, "特色的照片是圓的（照簡報）");
  assert.doesNotMatch(page, /\.ev-grid\.wide|\.pg-hero|\.pg-when/, "前兩版的樣式拿掉了");
  assert.match(page, /\n\.pg-band\{background:var\(--bt-navy\);color:rgba\(255,255,255,1\);/, "第一屏是一塊深藍的橫幅");
  assert.match(page, /\.body \.pg-band \.pg-cta\{[^}]*background:var\(--bt-orange\);color:var\(--bt-navy\)/, "橫幅上的按鈕是橘底深藍字（要蓋過 .body a.cta 的字色）");
  assert.match(page, /\n\.pg-facts\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\);/, "那一排重點：手機兩格一排");
  assert.match(page, /\.pg-facts\.n4,\.pg-facts\.n5\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)\}/, "寬螢幕四格一排");
  assert.match(page, /@media \(min-width:900px\)\{\s*\.pg-intro\{grid-template-columns:minmax\(0,1\.15fr\) minmax\(0,1fr\);[^}]*\}\s*\.pg-intro\.solo\{[^}]*\}[^@]*\.pg-run\{grid-template-columns:minmax\(0,360px\) minmax\(0,1fr\);/, "桌機：介紹與照片並排，這一屆與歷屆並排");
  assert.match(page, /\.pg-intro-p \.ev-strip-list li\{width:88%;border-radius:22px\}/, "介紹旁邊那一格：手機露出下一張的一點邊");
  assert.match(page, /@media \(min-width:900px\)\{[^@]*\.pg-intro-p \.ev-strip-list li\{width:100%\}/, "桌機一次一張");
  assert.match(page, /\.pg-intro-p \.ev-strip-b\[disabled\]\{opacity:0;pointer-events:none\}/, "到頭的那一顆按鈕不出現");
});

test("★ 後台：區塊的整理（只留認得的、最多 12 個）、加減移動、把畫面上的字蓋回去", () => {
  const messy = [{ type: "cards", title_zh: " 兩種營隊 ", extra: "x", items: [{ title_zh: " 暑期 ", evil: 1 }, "x", null] }, { type: "html" }, null, { type: "text", body_zh: "字", items: [{ a: 1 }] },
    { type: "features", items: [{ photo: "http://x.test/a.jpg" }, { photo: " https://x.test/b.jpg " }] }];
  assert.deepEqual(AD.pjBlocks(messy), [
    { type: "cards", title_zh: "兩種營隊", title_en: "", items: [{ title_zh: "暑期", title_en: "", body_zh: "", body_en: "" }] },
    { type: "text", title_zh: "", title_en: "", body_zh: "字", body_en: "" },
    { type: "features", title_zh: "", title_en: "", items: [{ photo: "", title_zh: "", title_en: "", body_zh: "", body_en: "" }, { photo: "https://x.test/b.jpg", title_zh: "", title_en: "", body_zh: "", body_en: "" }] }]);
  assert.equal(AD.pjBlocks(Array.from({ length: 20 }, () => ({ type: "text" }))).length, 12);
  assert.equal(AD.pjBlocks([{ type: "stats", items: Array.from({ length: 20 }, () => ({ num: "1" })) }])[0].items.length, 12);
  assert.deepEqual(AD.pjBlocks("x"), []);
  assert.deepEqual(AD.pjBlockNew("stats"), { type: "stats", title_zh: "", title_en: "", items: [{ num: "", label_zh: "", label_en: "" }] });
  assert.deepEqual(AD.pjBlockNew("text"), { type: "text", title_zh: "", title_en: "", body_zh: "", body_en: "" });
  assert.equal(AD.pjBlockNew("html"), null);
  let list = AD.pjBlocksAfter([], { what: "blk-add", type: "text" });
  list = AD.pjBlocksAfter(list, { what: "blk-add", type: "features" });
  list = AD.pjBlocksAfter(list, { what: "blk-add", type: "nope" });
  assert.deepEqual(list.map(b => b.type), ["text", "features"]);
  assert.deepEqual(AD.pjBlocksAfter(list, { what: "blk-down", b: 0 }).map(b => b.type), ["features", "text"]);
  assert.deepEqual(AD.pjBlocksAfter(list, { what: "blk-up", b: 0 }).map(b => b.type), ["text", "features"], "已經在最上面：不動");
  assert.deepEqual(AD.pjBlocksAfter(list, { what: "blk-down", b: 1 }).map(b => b.type), ["text", "features"], "已經在最下面：不動");
  assert.deepEqual(AD.pjBlocksAfter(list, { what: "blk-del", b: 0 }).map(b => b.type), ["features"]);
  assert.deepEqual(AD.pjBlocksAfter(list, { what: "blk-del", b: 9 }).map(b => b.type), ["text", "features"], "沒有那一個：不動");
  const two = AD.pjBlocksAfter(list, { what: "it-add", b: 1 });
  assert.equal(two[1].items.length, 2); assert.equal(list[1].items.length, 1, "原本的清單不動");
  assert.equal(AD.pjBlocksAfter(two, { what: "it-del", b: 1, i: 0 })[1].items.length, 1);
  assert.equal(AD.pjBlocksAfter(list, { what: "it-add", b: 0 }).length, 2, "文字區塊沒有項目：不動");
  const withPhoto = AD.pjBlocksAfter(two, { what: "photo", b: 1, i: 1, url: "https://x.test/p.jpg" });
  assert.equal(withPhoto[1].items[1].photo, "https://x.test/p.jpg");
  assert.equal(AD.pjBlocksAfter(withPhoto, { what: "photo", b: 1, i: 1, url: "" })[1].items[1].photo, "", "拿掉照片");
  assert.deepEqual(AD.pjBlockPhotos(withPhoto), ["https://x.test/p.jpg"]);
  let full = []; for (let n = 0; n < 15; n++) full = AD.pjBlocksAfter(full, { what: "blk-add", type: "text" });
  assert.equal(full.length, 12, "加到 12 個就不再加");
  const merged = AD.pjBlocksMerge(withPhoto, [{ b: 0, i: null, k: "body_zh", v: " 新的字 " }, { b: 1, i: 1, k: "title_zh", v: "特色二" }, { b: 1, i: 1, k: "photo", v: "https://evil.test/x.jpg" },
    { b: 1, i: 7, k: "title_zh", v: "沒有這一項" }, { b: 5, i: null, k: "title_zh", v: "沒有這個區塊" }, { b: 0, i: null, k: "items", v: "x" }]);
  assert.equal(merged[0].body_zh, "新的字"); assert.equal(merged[1].items[1].title_zh, "特色二");
  assert.equal(merged[1].items[1].photo, "https://x.test/p.jpg", "照片不從畫面上的格子讀，照原本的");
  assert.equal(merged.length, 2); assert.equal(merged[1].items.length, 2); assert.ok(!("items" in merged[0]));
});

test("★ 後台專案頁的「區塊」：那一支 SQL 還沒跑就說要先跑；跑了之後每一格都有 name 與位置；只有「看」的人沒有按鈕", () => {
  const p = { id: "project:bootcamp", level: "manage", page: { slug: "bootcamp", is_public: true, usual_months: [1], photos: [] } };
  const need = AD.projectPageHTML(p, false);
  assert.match(need, /id="pj-blocks"[\s\S]*2027-02-25-project-blocks\.sql/, "資料庫還沒有那一格：說要先跑哪一支");
  assert.doesNotMatch(need, /data-act="pj-blk-add"/);
  const p2 = { ...p, page: { ...p.page, blocks: demoBlocks } };
  const h = AD.projectPageHTML(p2, false, { blkGen: 3 });
  assert.ok(h.indexOf('id="pj-blocks"') > h.indexOf('name="body_en"') && h.indexOf('id="pj-blocks"') < h.indexOf('class="pj-months"'), "區塊在說明下面、月份上面");
  assert.ok(h.indexOf('id="pj-blocks"') > h.indexOf('data-autosave="pj-page-save"'), "在同一個改了就存的容器裡");
  assert.equal((h.match(/<li class="pj-blk" data-type="/g) || []).length, 5);
  assert.match(h, /<input name="blk-3-0-x-title_zh" data-blk="0" data-it="" data-k="title_zh" value="關於探索營" maxlength="200">/);
  assert.match(h, /<textarea name="blk-3-0-x-body_zh" data-blk="0" data-it="" data-k="body_zh"[^>]*>自 2023 年暑假起/);
  assert.match(h, /<input name="blk-3-2-0-num" data-blk="2" data-it="0" data-k="num" value="150\+" maxlength="20">/);
  assert.match(h, /<textarea name="blk-3-4-0-text_zh" data-blk="4" data-it="0" data-k="text_zh"[^>]*>很有幫助&lt;script&gt;<\/textarea>/);
  assert.match(h, /<img src="https:\/\/x\.test\/f1\.jpg" alt="" loading="lazy">[\s\S]*?class="pj-blk-file" accept="image\/\*" data-noauto="1" data-id="project:bootcamp" data-blk="3" data-it="0"/, "照片的檔案框不走改了就存");
  assert.match(h, /data-act="pj-it-photo-del" data-id="project:bootcamp" data-blk="3" data-it="0"/);
  assert.doesNotMatch(h, /data-act="pj-blk-up" data-id="project:bootcamp" data-blk="0"/, "第一個沒有上移");
  assert.doesNotMatch(h, /data-act="pj-blk-down" data-id="project:bootcamp" data-blk="4"/, "最後一個沒有下移");
  assert.equal((h.match(/data-act="pj-blk-add"/g) || []).length, 5, "五種各一顆加的鈕");
  assert.match(h, /不要寫學員的名字/, "引言那一種提醒署名不寫學員的名字");
  const ro = AD.projectPageHTML({ ...p2, level: "view" }, false);
  assert.doesNotMatch(ro, /data-act="pj-(blk|it)-|pj-blk-file/, "只有「看」的人沒有任何按鈕");
  assert.match(ro, /data-k="title_zh" value="關於探索營" maxlength="200" readonly/);
  const many = AD.projectPageHTML({ ...p2, page: { ...p2.page, blocks: Array.from({ length: 12 }, () => ({ type: "text" })) } }, false);
  assert.doesNotMatch(many, /data-act="pj-blk-add"/, "12 個滿了就沒有加的鈕");
  // 存：有 blocks 才多帶 p_blocks（走九個參數的那一支），沒有就走原本的
  const data = read("admin/src/data.js"), main = read("admin/src/main.js");
  assert.match(data, /Array\.isArray\(d\.blocks\) \? \{ p_blocks: d\.blocks \} : \{\}/);
  assert.match(main, /if \(UI\.pjHasBlocks\(pg\)\) d\.blocks = box/);
  assert.match(main, /if \(\/\^pj-\(blk\|it\)-\/\.test\(act\)\)/);
  const strings = read("admin/src/strings.js");
  for (const t of AD.PJ_BLOCK_TYPES) { assert.ok(strings.includes(`"pj.blk.${t}"`)); assert.ok(strings.includes(`"pj.blkHelp.${t}"`)); }
  for (const k of new Set(Object.values(AD.PJ_ITEM_KEYS).flat().filter(k => k !== "photo"))) assert.ok(strings.includes(`"pj.f.${k}"`), "少了欄位的名字 " + k);
});

test("★ 遷移檔 2027-02-25：只加一個欄位、舊的存檔轉給新的、對外只多一格、不動政策與 public_events()", () => {
  const sql = read("supabase/migrations/2027-02-25-project-blocks.sql");
  assert.match(sql, /add column if not exists blocks jsonb not null default '\[\]'::jsonb/);
  assert.match(sql, /p_usual_months int\[\], p_photos text\[\], p_blocks jsonb\)/);
  assert.match(sql, /select public\.set_project_page\(p_id, p_public, p_summary_zh, p_summary_en, p_body_zh, p_body_en, p_usual_months, p_photos, null::jsonb\);/, "八個參數的那一支轉給新的，區塊不動");
  assert.match(sql, /if p_blocks is null then v_blocks := coalesce\(v_old\.blocks, '\[\]'::jsonb\);/);
  assert.match(sql, /'blocks', coalesce\(pp\.blocks, '\[\]'::jsonb\)\)\s*from workspaces w join project_pages pp on pp\.project_id = w\.id\s*where w\.kind = 'project' and w\.active and pp\.is_public/, "對外只回勾了對外的專案的區塊");
  assert.match(sql, /revoke all on function public\.set_project_page\(text, boolean, text, text, text, text, int\[\], text\[\], jsonb\) from public, anon;/);
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /create policy|drop policy|alter policy|grant select|public_events\(\)\s*returns|delete from|update public\./i, "不動政策、不動 public_events()、不改不刪任何資料");
  assert.match(read("scripts/db/smoke.sh"), /2027-02-25-project-blocks\.sql/, "本機試跑的腳本有這一支");
});

test("★ 直接開專案介紹頁的網址（還不知道它是專案的時候）：兩支額外資料一起問，清單回來再挑專案那一份", () => {
  // 2026-12-09 上線後才發現：開頁那一刻活動清單還沒回來，不知道這個代號是專案，
  // 就只問了 public_event_extras()，那一支沒有區塊。從清單點進去看得到，直接開網址看不到。
  const m = read("events/src/main.js");
  assert.doesNotMatch(m, /Promise\.all\(\[load\(\), slug \? loadExtras\(slug\) : null\]\)/, "清單還沒回來就叫 loadExtras，它分不出是不是專案");
  assert.match(m, /Promise\.all\(\[load\(\), ask\("public_project_extras"\), ask\("public_event_extras"\)\]\)/);
  assert.match(m, /if \(e && e\.records !== true\) extras\.set\(slug, \(e\.recurring === true && px\) \|\| ex \|\| null\);/, "專案用專案那一份（有區塊）；Records 的舊活動不記，交給 loadExtras 問它自己那一支");
});

test("★ 相簿裡同一個檔只留一張：專案與底下的活動各傳一次，網址不一樣但檔案一樣大", () => {
  const ps = [{ url: "https://x/a.jpg" }, { url: "https://x/b.jpg" }, { url: "https://x/c.jpg" }, { url: "https://x/d.jpg" }];
  assert.deepEqual(EV.dropSame(ps, ["100", "200", "100", "200"]).map(p => p.url), ["https://x/a.jpg", "https://x/b.jpg"], "一樣大的留前面那一張");
  assert.deepEqual(EV.dropSame(ps, ["", "", "", ""]).length, 4, "大小問不到的全部留著");
  assert.deepEqual(EV.dropSame(ps, ["100", "", "100", ""]).map(p => p.url), ["https://x/a.jpg", "https://x/b.jpg", "https://x/d.jpg"]);
  assert.deepEqual(EV.dropSame(ps, null).length, 4); assert.deepEqual(EV.dropSame(null, []), []);
  const m = read("events/src/main.js");
  assert.match(m, /fetch\(u, \{ method: "HEAD", signal: AbortSignal\.timeout\(4000\) \}\)/, "只問檔頭，不把照片下載一次");
  assert.match(m, /if \(\(cache \|\| \[\]\)\.some\(v => v\.slug === slug && v\.recurring === true\)\) dropSamePhotos\(slug\);/, "只有專案介紹頁做（一場活動的照片只有一個來源）；不等它，頁面先畫");
  assert.match(m, /if \(ps\.length < 2 \|\| x\.same\) return; x\.same = true;/, "一筆只問一次");
});

test("★ 專案介紹頁的橫幅與那一排重點：有什麼列什麼；這一屆不只一場，按鈕是捲到下面", () => {
  const prog = evs.find(e => e.slug === "bootcamp"), ed = L.editionsOf(evs, "bootcamp"), one = ed.current[0];
  const full = EV.programmeHTML({ ...prog, usual_months: [1, 7] }, "zh", null, { editions: { current: [{ ...one, place: "台北車站", capacity: 70 }], past: [] } });
  assert.deepEqual([...full.matchAll(/<li><small>([^<]+)<\/small><b>/g)].map(m => m[1]), ["什麼時候", "下一場", "地點", "名額"]);
  assert.match(full, /<ul class="pg-facts n4">/); assert.match(full, /<small>名額<\/small><b>70<\/b>/);
  const two = EV.programmeHTML(prog, "zh", null, { editions: { current: [one, { ...one, slug: "second" }], past: [] } });
  assert.match(two, /<button type="button" class="cta pg-cta" data-act="pg-run">這一屆的活動<\/button>/); assert.match(two, /<section class="pg-run solo">/);
  const none = EV.programmeHTML({ ...prog, usual_months: [] }, "zh", null, { editions: { current: [], past: ed.past } });
  assert.doesNotMatch(none, /pg-cta/, "這一屆還沒排活動：沒有按鈕");
  assert.deepEqual([...none.matchAll(/<li><small>([^<]+)<\/small><b>([^<]+)<\/b>/g)].map(m => m[1] + ":" + m[2]), ["什麼時候:這一屆的時間還沒定。", `已經辦過:${ed.past.length} 場`]);
  assert.match(EV.programmeHTML({ ...prog, usual_months: [] }, "en", null, { editions: { current: [], past: ed.past.slice(0, 1) } }), /<small>Held so far<\/small><b>1 edition<\/b>/);
  // 計畫自己掛著報名表：報名那一塊在那一排下面，是一張白卡，不在深藍橫幅上。
  assert.match(EV.programmeHTML({ ...prog, form_id: "f9", signup_open: true }, "zh", null, null), /<\/ul>\s*<div class="ev-card2 pg-signup"><a class="cta ev-go" href="\.\.\/apply\/\?f=f9">立即報名<\/a>/);
  assert.match(read("events/src/main.js"), /if \(act === "pg-run"\) \{[^\n]*scrollIntoView\(\{ behavior: reduce \? "auto" : "smooth", block: "start" \}\)/, "不用 #連結（這一頁的 # 是活動的代號），用捲的");
});

test("★ /apply/ 開放時程的小卡：這一屆排了活動就多一顆狀態與一行「下一場」", () => {
  const ev = { slug: "ou", starts_at: "2027-01-03T01:00:00Z", place: "台北<車站>", form_id: "f1", signup_open: true, signup_opens_at: null, signup_closes_at: null, capacity: 70, signed_up: 3, is_past: false };
  const open = EV.whenCardBits(ev);
  assert.equal(open.state, EV.signupState(ev)); assert.equal(open.state, "open");
  assert.equal(open.status, '<span class="zh">開放報名中</span><span class="en">Sign-up open</span>');
  assert.equal(open.foot, '<span class="zh">下一場 2027.01.03（日）・台北&lt;車站&gt;</span><span class="en">Next: 2027.01.03 (Sun) · 台北&lt;車站&gt;</span>', "日期與地點；地點先跳脫");
  const quiet = EV.whenCardBits({ ...ev, form_id: null, signup_open: false, place: "" });
  assert.equal(quiet.state, ""); assert.equal(quiet.status, ""); assert.match(quiet.foot, /^<span class="zh">下一場 2027\.01\.03（日）<\/span>/);
  const none = EV.whenCardBits(null);
  assert.deepEqual(none, { state: "", status: "", foot: '<span class="zh">看計畫介紹</span><span class="en">About this programme</span>' }, "這一屆還沒排活動");
  assert.match(EV.whenCardBits({ ...ev, starts_at: null }).foot, /看計畫介紹/, "活動還沒有日期：不寫下一場");
});
