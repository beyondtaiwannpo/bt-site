// 後台的搜尋（2026-11-26，admin/search）：網址怎麼存搜尋、每一筆連到哪、字怎麼標、整理怎麼畫。
// 讀不讀得到是資料庫的門（scripts/db/smoke.sh「後台的搜尋」那一段）；這裡守的是畫面。
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as UI from "../admin/search/src/ui.js";
import * as RAIL from "../shared/rail.js";

UI.setLang("zh");
const ID = "29de7ece-afc6-470e-ada2-3597dac50e62";

test("★ 網址存得下搜尋的字與篩選，認不得的值當成沒填", () => {
  const f = { sources: ["meeting", "feedback"], kind: "post-event", event: ID, from: "2026-01-01", to: "2026-06-30" };
  const h = UI.queryHash("bootcamp 場地", f);
  assert.deepEqual(UI.parseQuery("#" + h), { q: "bootcamp 場地", f });
  const bad = UI.parseQuery("#q=x&src=meeting,pair,evil,meeting&kind=pair-mentee&event=1;drop&from=2026-13&to=yesterday");
  assert.deepEqual(bad.f, { sources: ["meeting"], kind: "", event: "", from: "", to: "" }, "配對回饋不是一種可以篩的來源");
  assert.equal(UI.queryHash("", { sources: [] }), "");
  assert.equal(UI.parseQuery("#q=" + "x".repeat(300)).q.length, 200);
});

test("送給資料庫的篩選：空的不送", () => {
  assert.deepEqual(UI.filtersOf({ sources: [], kind: "", event: "", from: "", to: "" }), {});
  assert.deepEqual(UI.filtersOf({ sources: ["review"], kind: "", event: ID, from: "", to: "2026-02-01" }), { sources: ["review"], event: ID, to: "2026-02-01" });
  assert.equal(UI.hasFilters({ sources: [] }), false);
  assert.equal(UI.hasFilters({ from: "2026-01-01" }), true);
});

test("★ 每一筆連回原本那一頁（會議、回饋表的結果、內部表單的結果、活動的記分卡）", () => {
  assert.equal(UI.hitHref({ source: "meeting", ref: ID }), `../?lang=zh#meetings/${ID}`);
  assert.equal(UI.hitHref({ source: "feedback", ref: ID }), `../records/?lang=zh#forms/${ID}/results`);
  assert.equal(UI.hitHref({ source: "internal", ref: ID }), `../team-forms/?lang=zh#build/${ID}/results`);
  assert.equal(UI.hitHref({ source: "review", ref: ID }), `../records/?lang=zh#overview/${ID}`);
  assert.equal(UI.hitHref({ source: "evil", ref: ID }), "");
  // 那幾頁真的認得這幾個分頁（改了那邊的網址，這裡要跟著改）。
  assert.ok(RAIL.ITEMS.some(i => i.group === "forms" && i.key === "meetings"));
  assert.ok(RAIL.ITEMS.some(i => i.group === "records" && i.key === "forms"));
  assert.ok(RAIL.ITEMS.some(i => i.group === "records" && i.key === "overview"));
  assert.match(readFileSync("admin/team-forms/src/main.js", "utf8"), /\["build", "all"\]\.includes\(parts\[0\]\)/);
});

test("★ 找到的字包 <mark>，其他字一律跳脫（使用者寫的字不會變成 HTML）", () => {
  assert.equal(UI.markHTML("Bootcamp <img src=x onerror=alert(1)> camp", ["camp"]), "Boot<mark>camp</mark> &lt;img src=x onerror=alert(1)&gt; <mark>camp</mark>");
  assert.equal(UI.markHTML("a.b (c)", [".", "(c)"]), "a<mark>.</mark>b <mark>(c)</mark>", "詞裡的符號照字面找");
  assert.equal(UI.markHTML("營隊改到七月", ["七月", "七"]), "營隊改到<mark>七月</mark>", "長的詞先標");
  assert.equal(UI.markHTML("<b>", []), "&lt;b&gt;");
  assert.equal(UI.markHTML(null, ["x"]), "");
});

test("清單用哪一份：懂意思的那一次有結果了就用它的，還在找就先用認字的", () => {
  const res = { terms: ["camp"], results: [{ source: "meeting", ref: "a" }] };
  const more = [{ source: "meeting", ref: "a" }, { source: "internal", ref: "b", near: true }];
  assert.equal(UI.hitsOf({ res, ask: { status: "retrieving" } }), res.results);
  assert.equal(UI.hitsOf({ res, ask: { status: "summarizing", hits: more } }), more);
  assert.equal(UI.hitsOf({ res, ask: { status: "failed", hits: more } }), more);
  assert.equal(UI.hitsOf({ res, ask: { status: "done", hits: [] } }), res.results);
  assert.deepEqual(UI.termsOf({ res, ask: { status: "done", terms: ["camp", "營隊"] } }), ["camp", "營隊"]);
  assert.equal(UI.citeTarget([{ cite: [1, 2] }, { cite: [3] }], 3), 1);
  assert.equal(UI.citeTarget([{}], 1), -1);
});

const HIT = { source: "feedback", ref: ID, title: "Winter Bootcamp 2027 feedback", event_zh: "冬令營", date: "2027-01-12", n: 3,
  snippets: [{ q: "What should we change next time?", t: "Shorter afternoon." }] };

test("★ 一筆：哪一種、名稱、日期、活動、幾則回答、哪一題與那一段字；沒有誰寫的", () => {
  const h = UI.hitHTML(HIT, 0, ["afternoon"]);
  assert.match(h, /<span class="tag sx-feedback">回饋表<\/span>/);
  assert.match(h, /href="\.\.\/records\/\?lang=zh#forms\/[^"]+\/results"/);
  assert.match(h, /2027-01-12 · 冬令營 · 3 則回答提到/);
  assert.match(h, /<span class="sx-qn">What should we change next time\?<\/span>Shorter <mark>afternoon<\/mark>\./);
  assert.doesNotMatch(h, /under18|person|typed_name/);
  assert.match(UI.hitHTML({ ...HIT, near: true }, 0, []), /意思接近/);
  assert.match(UI.hitHTML({ ...HIT, snippets: [] }, 0, []), /標題對上了/);
  assert.match(UI.hitHTML({ ...HIT, title: "<script>" }, 0, []), /&lt;script&gt;/);
});

test("清單的三種空的樣子：還沒打字、找不到、有結果", () => {
  assert.match(UI.resultsHTML({ q: "" }), /從上面那一格開始/);
  assert.match(UI.resultsHTML({ q: "x", res: { terms: ["x"], results: [] } }), /找不到/);
  const r = UI.resultsHTML({ q: "x", res: { terms: ["x"], results: [HIT, { ...HIT, ref: "b" }] } });
  assert.match(r, /找到 2 筆/);
  assert.equal((r.match(/class="sx-hit"/g) || []).length, 2);
});

test("★ 最上面的整理：沒開的時候只有 Co-President 看到一句怎麼開；開了照狀態畫", () => {
  assert.equal(UI.summaryHTML({ q: "x", opts: { claude: false, can_settings: false } }), "", "一般幹部看不到「還沒開」那一句");
  assert.match(UI.summaryHTML({ q: "x", opts: { claude: false, can_settings: true } }), /ANTHROPIC_API_KEY/);
  const opts = { claude: true, limit: 60, used_today: 2, ai_sources: ["meeting", "internal"] };
  assert.match(UI.summaryHTML({ q: "x", opts, ask: { status: "summarizing" } }), /正在整理/);
  assert.match(UI.summaryHTML({ q: "x", opts, ask: { status: "failed" } }), /這一次整理不出來/);
  assert.match(UI.summaryHTML({ q: "x", opts, ask: { status: "done", summary: { empty: true } } }), /會議紀錄、內部表單/);
  const done = UI.summaryHTML({ q: "x", opts, ask: { status: "done", hits: [{ cite: [1] }, { cite: [2] }], summary: { points: [{ text: "營隊改到七月。<b>", cites: [2, 9] }], note: "" } } });
  assert.match(done, /<li>營隊改到七月。&lt;b&gt; <span class="sx-cites"><button type="button" class="sx-cite" data-act="cite" data-i="1"/);
  assert.doesNotMatch(done, /data-i="-1"/, "對不到的引用不畫");
  assert.match(done, /你今天整理了 2 次，上限 60 次。/);
  assert.match(done, /可能讀錯/);
  assert.match(UI.summaryHTML({ q: "x", opts, ask: { status: "done", hits: [], summary: { points: [], note: "" } } }), /沒有真的在講這件事/);
});

test("★ 哪幾種給 AI 讀：只有 Co-President 有那一格；勾了回饋表就提醒先補隱私政策", () => {
  const admin = { asks_30d: 4, usd_30d: 0.2, chunks: 10, embedded: 8, embed_error: null };
  assert.equal(UI.settingsHTML({ opts: { can_settings: false, admin: null } }), "");
  const s = UI.settingsHTML({ opts: { can_settings: true, admin, ai_sources: ["meeting", "internal"], claude: true, voyage: true } });
  assert.match(s, /value="meeting" checked/);
  assert.match(s, /value="feedback">/);
  assert.doesNotMatch(s, /隱私政策/);
  assert.match(s, /最近 30 天：4 次整理，大約 US\$0\.20。/);
  assert.match(s, /換成數字的小段：8／10。/);
  assert.match(UI.settingsHTML({ aiSel: ["feedback"], opts: { can_settings: true, admin, ai_sources: [], voyage: false } }), /隱私政策[\s\S]*Voyage 關掉/);
});

test("篩選：一般幹部（活動清單是空的）只有來源與日期；讀得到回饋的人多兩格", () => {
  const plain = UI.filtersHTML({ f: { sources: ["meeting"] }, opts: { events: [] } });
  assert.match(plain, /data-v="meeting" aria-pressed="true"/);
  assert.doesNotMatch(plain, /data-act="kind"|data-act="event"/);
  const full = UI.filtersHTML({ f: { sources: [], event: ID }, opts: { events: [{ id: ID, zh: "冬令營", en: "Winter", date: "2027-01-10" }] } });
  assert.match(full, new RegExp(`<option value="${ID}" selected>冬令營 · 2027-01</option>`));
  assert.match(full, /會議與內部表單沒有掛活動/);
});

test("★ 側欄：每一位幹部都有搜尋，學員沒有；只有一頁所以點下去不帶 #", () => {
  const item = RAIL.ITEMS.find(i => i.group === "search");
  assert.ok(item);
  assert.equal(RAIL.GROUPS.find(g => g.key === "search").href, "/admin/search/");
  assert.ok(RAIL.canSee(item, { role: "cadre", board: "member", team: "", ws: {} }));
  assert.ok(!RAIL.canSee(item, { role: "student", board: "member", team: "", ws: {} }));
  assert.equal(RAIL.itemHref(item, "zh"), "/admin/search/?lang=zh");
});

test("資料層：資料庫的代碼都翻得成人話", async () => {
  const D = await import("../admin/search/src/data.js").catch(() => null);
  if (!D) return; // 沒有瀏覽器的 supabase 也 import 得進來的話才驗（跟其他資料夾一樣）
  for (const code of ["not_cadre", "not_president", "ai_not_ready", "too_many_today", "too_short", "not_found"]) {
    assert.notEqual(D.says(new Error(code)), code, code);
  }
});

test("★ 遷移檔裡每一個 delete 都有 where（Supabase 從前端呼叫時會擋沒有 where 的，本機 psql 擋不到）", () => {
  const sql = readFileSync("supabase/migrations/2027-01-21-smart-search.sql", "utf8");
  const bare = [...sql.matchAll(/delete\s+from\s+[\w.]+(\s+\w+)?\s*;/gi)].map(m => m[0]);
  assert.deepEqual(bare, []);
});

test("★ 頁面照後台的規矩：一個資料夾、讀三個共用檔、不 import 別的功能資料夾", () => {
  const html = readFileSync("admin/search/index.html", "utf8");
  assert.match(html, /shared\/rail\.css\?v=/);
  assert.match(html, /<script type="module" src="\.\/src\/main\.js\?v=/);
  for (const f of ["main.js", "ui.js", "data.js", "strings.js"]) {
    const body = readFileSync(`admin/search/src/${f}`, "utf8");
    for (const m of body.matchAll(/from "([^"]+)"/g)) assert.match(m[1], /^\.\/|^\.\.\/\.\.\/\.\.\/shared\//, `${f} import 了 ${m[1]}`);
  }
  assert.match(readFileSync("app/src/nav.js", "utf8"), /"admin-search": "\.\.\/admin\/search\/"/, "登入完回得來");
});

// ── 人（2026-12-01）：讀得到紀錄的人，打名字或學校也找得到人。名錄是紀錄那一頁本來就在用的 rc_directory（門在資料庫），這裡只在瀏覽器裡比字。 ──
const PEOPLE = [
  { id: "a1", name: "Aaron Chen", name_zh: "陳亞倫", name_en: "Aaron Chen", school: "市立北一女中", grad_year: 2025, schools: ["市立北一女中", "UWC Costa Rica"], aliases: ["Ya-Lun Chen"] },
  { id: "b2", name: "Betty Wang", name_zh: "王貝蒂", name_en: "Betty Wang", school: "Taipei American School", grad_year: null, schools: [], aliases: [] },
  { id: "c3", name: "王小明", name_zh: "王小明", name_en: "", school: "Aaron Academy", grad_year: 2024, schools: [], aliases: [] },
  { id: "d4", name: "", name_zh: "", name_en: "", school: "", schools: [], aliases: [] },
];
const SP = (q, extra) => Object.assign({ q, f: { sources: [], kind: "", event: "", from: "", to: "" }, people: PEOPLE, res: { terms: [q], results: [] }, opts: {} }, extra || {});

test("★ 人：名字、中文名、別的寫法、學校、讀過的學校都對得上；大小寫與空白不算；名字對上的排前面", () => {
  assert.deepEqual(UI.peopleHits(PEOPLE, "aaron").map(p => p.id), ["a1", "c3"], "名字對上的在學校對上的前面");
  assert.deepEqual(UI.peopleHits(PEOPLE, "王").map(p => p.id), ["b2", "c3"]);
  assert.deepEqual(UI.peopleHits(PEOPLE, "ya-lun").map(p => p.id), ["a1"], "別的寫法");
  assert.deepEqual(UI.peopleHits(PEOPLE, "TAIPEI  american").map(p => p.id), ["b2"]);
  assert.deepEqual(UI.peopleHits(PEOPLE, "uwc costa rica").map(p => p.id), ["a1"], "讀過的學校也算");
  assert.deepEqual(UI.peopleHits(PEOPLE, "zzz"), []);
  // 2026-12-02：學校只從一個字的開頭比。Am-eric-an 裡有 eric，但打 eric 不該找到念 American School 的人。
  assert.deepEqual(UI.peopleHits(PEOPLE, "eric"), []);
  assert.deepEqual(UI.peopleHits(PEOPLE, "amer").map(p => p.id), ["b2"]);
  assert.deepEqual(UI.peopleHits(PEOPLE, "北一").map(p => p.id), ["a1"], "中文每一個字都算開頭");
  assert.deepEqual(UI.peopleHits(PEOPLE.concat([{ id: "e5", name: "Frederic Lin" }, { id: "f6", name: "Eric Chu" }]), "eric").map(p => p.id), ["f6", "e5"], "字的開頭對上的排在字中間對上的前面");
});

test("人：一個英文字母不找（太多），一個中文字找；名錄還沒回來或讀不到就是空的", () => {
  assert.deepEqual(UI.peopleHits(PEOPLE, "a"), []);
  assert.deepEqual(UI.peopleHits(PEOPLE, "  "), []);
  assert.equal(UI.peopleHits(PEOPLE, "陳").length, 1);
  assert.deepEqual(UI.peopleHits(null, "aaron"), []);
});

test("★ 人：每一位連到紀錄裡他那一頁；「看全部」把打的字帶去名錄", () => {
  assert.equal(UI.personHref("a1"), "../records/?lang=zh#people/a1");
  assert.equal(UI.peopleAllHref("北一女 中"), "../records/?pq=" + encodeURIComponent("北一女 中") + "&lang=zh#people");
});

test("★ 人那一段：名字是別人打的字，一律跳脫；最多印八位，多的給一條去名錄的連結", () => {
  const evil = [{ id: "x", name: '<img src=x onerror=alert(1)>', name_zh: "", school: '"><script>', schools: [], aliases: [] }];
  const html = UI.peopleHTML(SP("img", { people: evil }));
  assert.ok(!html.includes("<img") && !html.includes("<script>"));
  const many = Array.from({ length: 30 }, (_, i) => ({ id: "p" + i, name: "Lin " + i, school: "", schools: [], aliases: [] }));
  const big = UI.peopleHTML(SP("lin", { people: many }));
  assert.equal((big.match(/class="sx-person"/g) || []).length, UI.PEOPLE_MAX);
  assert.match(big, /30/);
  assert.ok(big.includes(UI.peopleAllHref("lin").replace(/&/g, "&amp;")));
  assert.ok(!UI.peopleHTML(SP("aaron")).includes("sx-pall"), "八位以內不用那一條連結");
});

test("人那一段：沒有打字、沒有人對上、名錄沒回來、開了篩選（篩選講的是紀錄不是人）都不畫", () => {
  assert.equal(UI.peopleHTML(SP("")), "");
  assert.equal(UI.peopleHTML(SP("zzz")), "");
  assert.equal(UI.peopleHTML(SP("aaron", { people: null })), "");
  assert.equal(UI.peopleHTML(SP("aaron", { f: { sources: ["meeting"], kind: "", event: "", from: "", to: "" } })), "");
  assert.match(UI.peopleHTML(SP("aaron")), /Aaron/);
});

test("★ 紀錄裡沒有提到、但有人對上：不印「找不到」", () => {
  assert.ok(!UI.resultsHTML(SP("aaron")).includes(UI.T("r.none")));
  assert.ok(UI.resultsHTML(SP("zzz")).includes(UI.T("r.none")));
  assert.ok(UI.resultsHTML(SP("aaron", { people: null })).includes(UI.T("r.none")), "讀不到名錄的人照舊");
});

test("★ 人從紀錄的名錄來（rc_directory，門在資料庫），沒有新的資料庫函式；只有讀得到紀錄的人才問", () => {
  const data = readFileSync("admin/search/src/data.js", "utf8"), main = readFileSync("admin/search/src/main.js", "utf8");
  assert.match(data, /rpc\("rc_directory"\)/);
  assert.match(main, /UI\.wsLevel\(S\.me, "records"\)/);
  assert.match(readFileSync("admin/records/src/main.js", "utf8"), /get\("pq"\)/, "紀錄的名錄認得帶過去的字");
});
