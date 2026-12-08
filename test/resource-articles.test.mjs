// 免費資源變成一篇一篇的文章（2027-02-16-resource-articles.sql）。跑法：node --test test/resource-articles.test.mjs
// Paul 2026-12-07：「right now it feels like a link we can just click into, whereas I wanted it to be… you click into it, we jump into
// another pages, and there's an article… a few pictures of the Notion pages that we built. And there's like introduction below…
// on top it's going to be forage. Down there it's going to be Spring Pod… It should feel like a article」
// 這一支守：那一篇怎麼畫（連結要登入、沒勾同意的圖不畫是資料庫的事，這裡守「拿到什麼畫什麼、不是 https 不畫」）、
// 那支遷移檔還沒跑的時候對外頁不會壞、內文的排版跟活動那一份一模一樣、後台那一塊、遷移檔自己的幾道門。
// 真的在資料庫上跑起來對不對由 scripts/db/smoke.sh 最後一段守。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../resources/src/ui.js";
import * as RM from "../resources/src/main.js";
import * as E from "../events/src/ui.js";
import * as M from "../admin/site/src/ui.js";
import { STRINGS as STR } from "../admin/site/src/strings.js";
import { resolveKey, isPublicNext } from "../app/src/nav.js";
M.setLang("zh");

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const FILE = "supabase/migrations/2027-02-16-resource-articles.sql";
const sql = read(FILE);
const code = sql.replace(/--[^\n]*/g, "");
const ID = "a47a0000-0000-4000-8000-000000000001";

const article = o => Object.assign({ id: ID, kind: "link", title: "探索科系", blurb: "還不知道要念什麼，先試試看。", status: "published",
  body: "## 怎麼用這一頁\n\n從上面開始。", cover_url: null, has_link: false, url: null,
  parts: [
    { id: "p1", heading: "Forage", body: "做一次真實公司出的任務。", image_url: "https://x.supabase.co/storage/v1/object/public/resources/a/1.jpg", has_link: true, url: null },
    { id: "p2", heading: "Springpod", body: "- 試上一堂課\n- 全英文", image_url: null, has_link: true, url: null },
    { id: "p3", heading: "", body: "沒有小標也沒有連結的一段。", image_url: null, has_link: false, url: null },
  ] }, o || {});

// ── 那一篇怎麼畫 ──────────────────────────────────────────────────────
test("那一篇：標題是 h1，每一段的小標是 h2，照給的順序排；有圖的那一段有圖", () => {
  const h = R.articleHTML(article(), false, false);
  assert.match(h, /<h1>探索科系<\/h1>/);
  assert.deepEqual([...h.matchAll(/<h2>(.*?)<\/h2>/g)].map(m => m[1]), ["Forage", "Springpod"]);
  assert.ok(h.indexOf("Forage") < h.indexOf("Springpod"));
  assert.equal((h.match(/<img class="a-img"/g) || []).length, 1);
  assert.match(h, /<h3>怎麼用這一頁<\/h3>/, "內文的 ## 是 h3（h2 留給每一段的小標）");
  assert.match(h, /<ul><li>試上一堂課<\/li><li>全英文<\/li><\/ul>/);
  assert.match(h, /href="\.\/\?lang=zh"/, "有一條回清單的連結，帶著語言");
});

test("★ 沒登入：有連結的那幾段各一顆「登入就拿得到」，整篇找不到任何外部連結", () => {
  const h = R.articleHTML(article(), false, false);
  assert.equal((h.match(/class="btn ghost" data-act="signin"/g) || []).length, 2);
  assert.doesNotMatch(h, /<a class="btn"/);
  assert.equal((h.match(/這些東西是免費的/g) || []).length, 1, "勸人登入那一塊只出現一次");
});

test("★ 登入了：每一段的連結是真的可以點的按鈕；沒有連結的那一段沒有按鈕", () => {
  const a = article();
  a.parts[0].url = "https://www.theforage.com/"; a.parts[1].url = "https://www.springpod.com/subject-spotlights";
  const h = R.articleHTML(a, true, false);
  assert.match(h, /href="https:\/\/www\.theforage\.com\/" target="_blank" rel="noopener noreferrer">打開 theforage\.com</);
  assert.match(h, /href="https:\/\/www\.springpod\.com\/subject-spotlights"/);
  assert.equal((h.match(/class="art-link"/g) || []).length, 2);
  assert.doesNotMatch(h, /data-act="signin"/);
  assert.doesNotMatch(h, /這些東西是免費的/);
  assert.match(R.articleHTML(a, true, true), />Open theforage\.com</);
});

test("★ 不是 https 開頭的連結與圖一律不畫（資料庫也擋，這裡是第二道）", () => {
  const a = article({ url: "javascript:alert(1)", has_link: true, cover_url: "http://x/y.jpg" });
  a.parts[0].url = "http://insecure.example.com"; a.parts[0].image_url = "data:image/png;base64,AAAA";
  const h = R.articleHTML(a, true, false);
  assert.ok(!h.includes("javascript:"));
  assert.ok(!h.includes("insecure.example.com"));
  assert.ok(!h.includes("data:image"));
  assert.doesNotMatch(h, /<img/);
});

test("封面：有就畫在標題底下；清單的卡片上也有", () => {
  const cover = "https://x.supabase.co/storage/v1/object/public/resources/a/c.jpg";
  assert.match(R.articleHTML(article({ cover_url: cover }), false, false), /<img class="a-cover" src="https:\/\/x\.supabase\.co/);
  const items = [{ id: ID, kind: "link", title: "探索科系", blurb: "b", ord: 1 }];
  assert.match(R.rowsHTML(items, false, false, { [ID]: { id: ID, cover_url: cover } }), /<img class="rcover" src="https:\/\/x\.supabase\.co/);
  assert.doesNotMatch(R.rowsHTML(items, false, false, {}), /<img/);
  assert.doesNotMatch(R.rowsHTML(items, false, false), /<img/, "封面讀不到（沒有那一份）卡片照畫");
});

// ── 2026-12-07 重排（Paul：「right now it looks like words and that's it」，看過示意圖回「Yes, build it」）──────────
test("小標「名字：一句話」拆成兩半；沒有冒號、名字太長就不拆", () => {
  assert.deepEqual(R.splitHeading("Forage：做一次真實公司出的工作任務"), { name: "Forage", what: "做一次真實公司出的工作任務" });
  assert.deepEqual(R.splitHeading("BigFuture: College Board 的職業探索"), { name: "BigFuture", what: "College Board 的職業探索" }, "半形冒號也收");
  assert.deepEqual(R.splitHeading("怎麼用這一頁"), { name: "怎麼用這一頁", what: "" });
  assert.deepEqual(R.splitHeading(""), { name: "", what: "" });
  const long = "這是一個" + "很長".repeat(14) + "的名字：後面";
  assert.equal(R.splitHeading(long).what, "", "冒號前面超過 28 個字就不拆");
});
test("沒有圖、小標又拆得開的那一段：開頭是一張色塊加名字的大字；有圖就不畫色塊，小標在圖上面", () => {
  const a = article({ parts: [
    { id: "p1", heading: "Forage：做一次任務", body: "x", image_url: "https://x.supabase.co/a.jpg", has_link: false, url: null },
    { id: "p2", heading: "Springpod Subject Spotlights：試上一堂課", body: "x", image_url: null, has_link: false, url: null },
    { id: "p3", heading: "IOH 開放個人經驗平台：聽學長姐講", body: "x", image_url: null, has_link: false, url: null },
    { id: "p4", heading: "怎麼挑", body: "x", image_url: null, has_link: false, url: null },
  ] });
  const h = R.articleHTML(a, false, false);
  assert.equal((h.match(/class="a-plate /g) || []).length, 2, "只有沒圖又拆得開的那兩段有色塊");
  assert.match(h, /<div class="a-plate a-sand is-long" aria-hidden="true"><span>Springpod Subject Spotlights<\/span>/, "名字長就用小一號的字");
  assert.match(h, /<div class="a-plate a-teal is-han" aria-hidden="true"><span>IOH 開放個人經驗平台<\/span>/, "有中文就用中文的標題字");
  assert.match(h, /<h2><span class="vh">Springpod Subject Spotlights：<\/span>試上一堂課<\/h2>/, "色塊是裝飾，名字還是在 h2 裡（給讀螢幕的人）");
  assert.match(h, /<h2>Forage<span class="a-what">做一次任務<\/span><\/h2>\s*<img class="a-img"/, "有圖：名字、後半句、然後才是圖");
  assert.match(h, /<h2>怎麼挑<\/h2>/);
  assert.deepEqual([...h.matchAll(/<section class="a-part" id="(p-\d)"/g)].map(m => m[1]), ["p-1", "p-2", "p-3", "p-4"]);
});
test("右邊那張卡：這一頁有哪幾段、讀完大約多久；沒登入而且有鎖著的連結才多一顆登入", () => {
  const h = R.articleHTML(article(), false, false);
  assert.match(h, /<b class="a-card-h">這一頁有什麼<\/b>/);
  assert.deepEqual([...h.matchAll(/<li><a href="#(p-\d)">(.*?)<\/a><\/li>/g)].map(m => m[1] + m[2]), ["p-1Forage", "p-2Springpod"], "沒有小標的那一段不在清單上");
  assert.match(h, /<p class="a-time">讀完大約 1 分鐘。<\/p>/);
  assert.match(h, /<div class="a-lock"><p>[^<]+<\/p><button class="btn" data-act="signin">/);
  assert.doesNotMatch(R.articleHTML(article(), true, false), /a-lock/, "登入了就沒有那一塊");
  assert.match(R.articleHTML(article(), false, true), /On this page/);
  const bare = R.articleHTML(article({ parts: [] }), false, false);
  assert.doesNotMatch(bare, /a-side/, "沒有段落也沒有鎖著的連結：整張卡不畫");
  assert.match(bare, /class="art no-side"/);
});
test("讀完大約幾分鐘：中文 450 字、英文 220 個字一分鐘，至少 1", () => {
  assert.equal(R.readMinutes({ parts: [] }), 1);
  assert.equal(R.readMinutes({ body: "字".repeat(900), parts: [] }), 2);
  assert.equal(R.readMinutes({ body: "", parts: [{ heading: "a", body: Array(661).fill("word").join(" ") }] }), 3);
});
test("文章最下面有「其他資源」：最多三張、不含自己；沒有別筆就不畫", () => {
  const others = [1, 2, 3, 4].map(n => ({ id: "b" + n, kind: "pdf", title: "別的 " + n, blurb: "", ord: n }));
  const h = R.articleHTML(article(), false, false, [{ id: ID, kind: "link", title: "探索科系" }].concat(others), {});
  assert.match(h, /<section class="a-more"><h2>其他資源<\/h2>/);
  assert.equal((h.match(/class="rcard"/g) || []).length, 3);
  assert.doesNotMatch(h.slice(h.indexOf("a-more")), /探索科系/);
  assert.doesNotMatch(R.articleHTML(article(), false, false, [{ id: ID, kind: "link", title: "探索科系" }], {}), /a-more/);
  assert.doesNotMatch(R.articleHTML(article(), false, false), /a-more/, "清單讀不到，文章照畫");
});
test("清單的卡：沒有封面就是一張色塊，標題在色塊上而且只出現一次；有幾段寫在種類旁邊；連結字後面沒有箭頭", () => {
  const items = [{ id: ID, kind: "link", title: "探索科系", blurb: "b", ord: 1 }];
  const plain = R.rowsHTML(items, false, false, { [ID]: { parts: 7 } });
  assert.match(plain, /<span class="rtile a-navy"><h3>探索科系<\/h3><\/span>/);
  assert.equal((plain.match(/<h3>/g) || []).length, 1);
  assert.match(plain, /<i>7 段<\/i>/);
  assert.match(R.rowsHTML(items, false, true, { [ID]: { parts: 7 } }), /<i>7 sections<\/i>/);
  assert.doesNotMatch(R.rowsHTML(items, false, false, { [ID]: { parts: 1 } }), /<i>/, "只有一段就不寫");
  const cov = R.rowsHTML(items, false, false, { [ID]: { cover_url: "https://x.supabase.co/c.jpg" } });
  assert.doesNotMatch(cov, /rtile/);
  assert.equal((cov.match(/<h3>/g) || []).length, 1);
  assert.doesNotMatch(plain + cov, /→/, "設計規矩：按鈕與連結的字後面不放箭頭");
});

test("草稿：最上面有一句「還沒發布」；找不到那一篇：一句話加回清單的連結", () => {
  assert.match(R.articleHTML(article({ status: "draft" }), true, false), /class="warn">這一篇還沒發布/);
  assert.doesNotMatch(R.articleHTML(article(), true, false), /還沒發布/);
  assert.match(R.goneHTML(false), /找不到這一篇/);
  assert.match(R.goneHTML(true), /href="\.\/\?lang=en"/);
});

test("★ 跳脫：小標、內文、介紹都是人打的字", () => {
  const a = article({ title: "<script>1</script>", blurb: "<b>x</b>", body: "<img src=x onerror=1>" });
  a.parts[0].heading = '"><svg onload=1>'; a.parts[0].body = "<iframe>";
  const h = R.articleHTML(a, true, false);
  for (const bad of ["<script>", "<b>x</b>", "<img src=x", "<svg", "<iframe>"]) assert.ok(!h.includes(bad), bad);
});

test("★ 內文的排版跟活動的說明是同一套：同一批字餵兩份，一模一樣", () => {
  const samples = ["", "一行字", "## 大標\n### 小標\n\n一段\n同一段第二行\n\n- 甲\n- 乙\n> 引言\n> 第二行",
    "**粗** ==橘== {{綠}} [[藍底]] <script>alert(1)</script> & \"q\"", "##沒有空格\n-沒有空格\n#### 四個井號", "a\r\nb\r\rc", null, undefined];
  for (const s of samples) {
    assert.equal(R.richText(s), E.richText(s));
    assert.equal(R.richInline(String(s)), E.richInline(String(s)));
  }
});

test("按鈕上的字：寫要去哪個網站；讀不出網域就寫「打開連結」", () => {
  assert.equal(R.linkLabel("https://www.theforage.com/x", false), "打開 theforage.com");
  assert.equal(R.linkLabel("https://collego.edu.tw/", true), "Open collego.edu.tw");
  assert.equal(R.linkLabel("not a url", false), "打開連結");
  assert.equal(R.articleHref(ID, false), "./?r=" + ID + "&lang=zh", "中文也帶 lang，不然下一頁照瀏覽器的語言重新決定");
  assert.equal(R.articleHref(ID, true), "./?r=" + ID + "&lang=en");
});

// ── 對外頁：網址、退路、登入完回到那一篇 ──────────────────────────────
test("★ 網址上的 ?r= 只收 uuid 的形狀，其他一律當成清單", () => {
  assert.equal(RM.articleId("?r=" + ID), ID);
  assert.equal(RM.articleId("?lang=en&r=" + ID.toUpperCase()), ID);
  for (const bad of ["", "?r=", "?r=1", "?r=../../app", "?r=<script>", "?x=" + ID]) assert.equal(RM.articleId(bad), "");
});

test("★ 那支遷移檔還沒跑（函式不存在）：退回直接讀那一列，沒登入的那一份照樣沒有 url", async () => {
  for (const signedIn of [false, true]) {
    const asked = [];
    const ask = async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    const row = async (id, cols) => { asked.push(cols); return { data: { id, title: "T", blurb: "B", kind: "pdf", url: signedIn ? "https://drive.google.com/x" : undefined }, error: null }; };
    const a = await RM.loadArticle(ID, signedIn, ask, row);
    assert.equal(/\burl\b/.test(asked[0]), signedIn, "url 只在登入的那一份");
    assert.equal(a.title, "T"); assert.deepEqual(a.parts, []);
    assert.equal(a.url, signedIn ? "https://drive.google.com/x" : null);
    assert.equal(a.has_link, true);
    const h = R.articleHTML(a, signedIn, false);
    assert.equal(h.includes("drive.google.com"), signedIn);
  }
});

test("函式在的時候只問一次；回空的就是找不到；兩條路都失敗才算失敗", async () => {
  let n = 0;
  const got = await RM.loadArticle(ID, false, async () => ({ data: { id: ID, title: "x" }, error: null }), async () => { n++; return { data: null, error: null }; });
  assert.equal(got.title, "x"); assert.equal(n, 0);
  assert.equal(await RM.loadArticle(ID, false, async () => ({ data: null, error: null })), null);
  assert.equal(await RM.loadArticle(ID, false, async () => ({ data: null, error: { code: "PGRST202" } }), async () => ({ data: null, error: null })), null);
  await assert.rejects(RM.loadArticle(ID, false, async () => ({ data: null, error: new Error("a") }), async () => ({ data: null, error: new Error("down") })), /down/);
});

test("封面那一份讀不到（那支還沒跑、或連不上）：當作沒有封面，不擋清單", async () => {
  assert.deepEqual(await RM.loadCards(async () => ({ data: null, error: { code: "PGRST202" } })), {});
  assert.deepEqual(await RM.loadCards(async () => { throw new Error("down"); }), {});
  assert.deepEqual(await RM.loadCards(async () => ({ data: [{ id: "a", cover_url: "https://x/y.jpg", parts: 2 }, null, {}], error: null })),
    { a: { id: "a", cover_url: "https://x/y.jpg", parts: 2 } });
});

test("★ 登入完回到那一篇：鑰匙 resource:<uuid>，只收 uuid 的形狀", () => {
  assert.equal(resolveKey("resource:" + ID), "../resources/?r=" + ID);
  assert.ok(isPublicNext(resolveKey("resource:" + ID)), "學員也去得了");
  for (const bad of ["resource:", "resource:1", "resource:../../admin", "resource:<script>"]) assert.equal(resolveKey(bad), null);
  const src = read("resources/src/main.js");
  assert.match(src, /"\.\.\/app\/\?next=" \+ \(RID \? "resource:" \+ RID : "resources"\)/);
});

test("對外頁的 HTML：看一篇的時候大標題收起來，卡片與文章的樣子都在", () => {
  const html = read("resources/index.html");
  assert.match(html, /\/\[\?&\]r=\/\.test\(location\.search\)\) document\.documentElement\.className \+= " is-article"/);
  for (const cls of [".rcards", ".rcard", ".rcover", ".rtile", ".a-top h1", ".a-part h2", ".a-cover", ".a-img", ".a-plate", ".a-card", ".a-toc a.on", ".a-more", ".a-prog", ".rt mark.hl2", ".rt blockquote"]) assert.ok(html.includes(cls), cls);
  assert.match(html, /\.is-article \.hero,/);
});

// ── 後台 ──────────────────────────────────────────────────────────────
const res = { id: ID, title: "探索科系", status: "draft" };
const art = { can_edit: true, body: "開頭", cover_url: "https://x/c.jpg", cover_ok: false, parts: [
  { id: "p1", heading: "Forage", body: "一", image_url: "https://x/1.jpg", image_ok: true, url: "https://www.theforage.com/" },
  { id: "p2", heading: "Springpod", body: "二", image_url: null, image_ok: false, url: "" } ] };

test("後台：還在讀、那支還沒跑、新的一筆，各自的樣子", () => {
  assert.equal(M.resArticleHTML(null, art, false), "", "新的一筆還沒有 id，沒有這一塊");
  assert.match(M.resArticleHTML(res, null, false), /讀取中/);
  const miss = M.resArticleHTML(res, { missing: true }, false);
  assert.match(miss, /2027-02-16-resource-articles\.sql/);
  assert.doesNotMatch(miss, /data-autosave/);
});

test("後台：封面、開頭的說明、每一段各自是一個自動儲存的容器；圖與同意不走自動儲存", () => {
  const h = M.resArticleHTML(res, art, false);
  assert.match(h, new RegExp(`data-autosave="ra-save" data-id="${ID}"`));
  assert.equal((h.match(/data-autosave="ra-part-save"/g) || []).length, 2);
  assert.match(h, /data-act="ra-cover-ok" data-noauto="1"/);
  assert.match(h, /data-act="ra-img-ok" data-noauto="1" data-id="p1" checked/);
  assert.doesNotMatch(h, /data-act="ra-cover-ok" data-noauto="1" data-id="[^"]*" checked/, "封面還沒勾");
  assert.equal((h.match(/class="ra-file"[^>]*data-noauto="1"/g) || []).length, 3, "封面一格、兩段各一格");
  assert.match(h, new RegExp(`href="\\.\\./\\.\\./resources/\\?r=${ID}" target="_blank"`), "看這一頁");
  assert.match(h, /name="url" value="https:\/\/www\.theforage\.com\/"/);
  assert.match(h, /data-act="ra-part-add"/);
});

test("後台：第一段不能往上、最後一段不能往下；改不動的人每一格都鎖著", () => {
  const h = M.resArticleHTML(res, art, false);
  assert.match(h, /data-act="ra-part-up" data-id="p1" disabled/);
  assert.match(h, /data-act="ra-part-down" data-id="p2" disabled/);
  assert.doesNotMatch(h, /data-act="ra-part-down" data-id="p1" disabled/);
  const ro = M.resArticleHTML(res, Object.assign({}, art, { can_edit: false }), false);
  assert.match(ro, /data-act="ra-part-add" data-id="[^"]*" disabled/);
  assert.match(ro, /<textarea name="body" style="min-height:150px" disabled>/);
});

test("後台：移動一段回新的順序，動不了回 null", () => {
  const parts = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(M.raMove(parts, "c", "up"), ["a", "c", "b"]);
  assert.deepEqual(M.raMove(parts, "a", "down"), ["b", "a", "c"]);
  assert.equal(M.raMove(parts, "a", "up"), null);
  assert.equal(M.raMove(parts, "c", "down"), null);
  assert.equal(M.raMove(parts, "zz", "up"), null);
});

test("★ 後台：跳脫", () => {
  const h = M.resArticleHTML(res, { can_edit: true, body: "</textarea><script>", cover_url: "", cover_ok: false,
    parts: [{ id: 'p"><script>', heading: '"><img src=x>', body: "</textarea>", url: '"onfocus="1' }] }, false);
  assert.ok(!h.includes("<script>")); assert.ok(!h.includes("<img src=x")); assert.ok(!h.includes('"onfocus="1"'));
});

test("後台：資源的連結可以空著（清單不印 null，表單不印 null）；有填就要 https", () => {
  const list = M.resListHTML([{ id: ID, title: "探索科系", kind: "link", status: "draft", url: null }], true, "", true, [], { rows: [], missing: false }, false);
  assert.doesNotMatch(list, /null/);
  assert.doesNotMatch(M.resEditHTML({ id: ID, title: "x", kind: "link", status: "draft", url: null, ord: 1 }, "", false, null), /value="null"/);
  const src = read("admin/site/src/data.js");
  assert.doesNotMatch(src, /throw new Error\(T\("err\.resUrl"\)\)/, "連結空的不再擋");
  assert.match(src, /if \(clean\.url && !\/\^https:\\\/\\\/\/i\.test\(clean\.url\)\) throw new Error\(T\("err\.raUrl"\)\);/);
});

test("後台的字：每一個 ra. 開頭的鍵中英都有，中文沒有半形標點", () => {
  const keys = Object.keys(STR).filter(k => /^(ra\.|msg\.ra|err\.ra|confirm\.ra)/.test(k));
  assert.ok(keys.length >= 30);
  for (const k of keys) {
    assert.ok(STR[k].zh && STR[k].en, k);
    assert.doesNotMatch(STR[k].zh.replace(/https:\/\/|## |### |- |> |\*\*|==|\{\{|\}\}|2027-02-16-resource-articles\.sql|<\/?b>/g, ""), /[,;!?]|: /, k);
  }
});

// ── 遷移檔自己的幾道門 ────────────────────────────────────────────────
test("★ 遷移檔：兩張表前端碰不到（RLS 開著、沒有政策、權限全收）", () => {
  for (const t of ["resource_articles", "resource_parts"]) {
    assert.match(code, new RegExp(`alter table public\\.${t}\\s+enable row level security`));
    assert.match(code, new RegExp(`revoke all on public\\.${t}\\s+from public, anon, authenticated`));
  }
  assert.doesNotMatch(code, /create policy [^;]* on public\.resource_(articles|parts)/);
});

test("★ 遷移檔：對外那兩支給 anon，後台那五支只給登入的人；內部兩支誰都叫不到", () => {
  for (const f of ["public_resource(uuid)", "public_resource_cards()"]) assert.ok(code.includes(`grant execute on function public.${f} to anon, authenticated`), f);
  for (const f of ["resource_article(uuid)", "save_resource_article(uuid, jsonb)", "save_resource_part(uuid, uuid, jsonb)", "delete_resource_part(uuid)", "reorder_resource_parts(uuid, uuid[])"]) {
    assert.ok(code.includes(`grant execute on function public.${f} to authenticated`), f);
    assert.ok(!code.includes(`grant execute on function public.${f} to anon`), f);
  }
  for (const f of ["res_level(uuid)", "resource_part_json(resource_parts)"]) assert.ok(!code.includes(`grant execute on function public.${f}`), f);
});

test("★ 遷移檔：連結只回給登入的人、圖只回勾了同意的；每一支寫入都先問是不是改得動", () => {
  assert.match(code, /'url', case when v_in then nullif\(btrim\(r\.url\), ''\) end/);
  assert.match(code, /'url', case when v_in then p\.url end/);
  assert.match(code, /'image_url', case when p\.image_ok then p\.image_url end/);
  assert.equal((code.match(/'cover_url', \(select case when a\.cover_ok then a\.cover_url end from resource_articles a/g) || []).length, 2, "那一篇與卡片兩處");
  assert.ok((code.match(/raise exception 'not_resource_editor'/g) || []).length >= 6);
});

test("遷移檔登記在 smoke.sh，有自己的一段", () => {
  const smoke = read("scripts/db/smoke.sh");
  assert.ok(smoke.includes(FILE));
  assert.match(smoke, /免費資源變成文章/);
});
