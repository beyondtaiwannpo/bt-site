// /resources/ 的畫面。**esc 是自己的一份**（資料夾之間不互相依賴）。
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 類型用文字不用圖示：圖示要另外學，而「PDF」三個字誰都看得懂。
const KIND = {
  pdf:    ["PDF", "PDF"],
  video:  ["影片", "Video"],
  slides: ["投影片", "Slides"],
  sheet:  ["表格", "Sheet"],
  book:   ["手冊", "Book"],
  link:   ["連結", "Link"],
};
const T = {
  open:    ["打開", "Open"],
  openLink:["打開連結", "Open link"],
  locked:  ["登入就拿得到", "Sign in to get it"],
  read:    ["看內容", "Read"],
  back:    ["全部資源", "All resources"],
  draft:   ["這一篇還沒發布，外面的人看不到。", "This one is not published yet. Visitors cannot see it."],
  gone:    ["找不到這一篇。可能還沒發布，或已經拿下來了。", "We could not find this one. It may not be published yet, or it was taken down."],
  none:    ["還沒有放上來的東西。之後會陸續加。",
            "Nothing here yet. More is coming."],
  needIn:  ["這些東西是免費的，但要先有一個帳號。開帳號兩分鐘。",
            "These are free, but you need an account. It takes two minutes."],
  signin:  ["登入或註冊", "Sign in or sign up"],
  onPage:  ["這一頁有什麼", "On this page"],
  readTime:["讀完大約 {n} 分鐘。", "About {n} min to read."],
  more:    ["其他資源", "More resources"],
  parts:   ["{n} 段", "{n} sections"],
  all:     ["全部", "All"],
  cats:    ["分類", "Categories"],
  privacy: ["我們保存哪些資料、誰看得到，寫在<a href=\"../privacy/\">隱私政策</a>裡。",
            "What we keep and who can see it is in the <a href=\"../privacy/\">privacy policy</a>."],
};
const t = (k, en) => T[k][en ? 1 : 0];
const kindLabel = (k, en) => (KIND[k] || KIND.link)[en ? 1 : 0];

// signedIn 決定那顆按鈕是「打開」還是「登入就拿得到」。
//
// ⚠ **沒登入的時候，資料裡根本沒有 url 那一欄**（欄位層級授權擋著，
// 見 supabase/migrations/2026-09-11-resources.sql）。
// 所以這裡不是「有連結但不給點」，是真的沒有那個值 ——
// 前端就算被改掉也拿不到。畫面上的鎖不是那道門，資料庫才是。
const needInHTML = en => `<div class="warn">${esc(t("needIn", en))}
      <div style="margin-top:12px"><button class="btn" data-act="signin">${esc(t("signin", en))}</button></div>
    </div>`;
// ── 清單：一筆一張卡，點下去是那一篇自己的頁（2027-02-16，Paul 2026-12-07）──────────
// 「right now it feels like a link we can just click into, whereas I wanted it to be… you click into it, we jump into another pages」。
// 卡片上只有封面、種類、標題、介紹。**連結不在清單上**，在那一篇裡面（要登入才拿得到的規矩沒有變，見 articleHTML）。
// cards 是 { 資源 id: { cover_url, parts } }，從 public_resource_cards() 來；讀不到就是空的，卡片照畫，只是沒有封面。
// 那一篇的網址：/resources/?r=<id>&lang=<zh|en>。**中文也要帶 lang**：這幾張卡是 JavaScript 畫的，頁面上那一段補語言的程式碰不到，
// 不帶的話下一頁會照瀏覽器的語言重新決定，選了中文的人點進去變英文。
const langQ = en => "lang=" + (en ? "en" : "zh");
export function articleHref(id, en) {
  return "./?r=" + encodeURIComponent(String(id || "")) + "&" + langQ(en);
}
const NOIMG = "this.remove()";
export function rowsHTML(items, signedIn, en, cards) {
  const c = cards || {};
  return `<ul class="rcards">${items.map((r, i) => { const cover = https((c[r.id] || {}).cover_url), n = Number((c[r.id] || {}).parts) || 0; return `<li>
      <a class="rcard" href="${esc(articleHref(r.id, en))}">
        ${cover ? `<img class="rcover" src="${esc(cover)}" alt="" loading="lazy" onerror="${NOIMG}">`
          : `<span class="rtile a-${PLATES[i % PLATES.length]}"><h3>${esc(r.title)}</h3></span>`}
        <span class="rcard-t">
          <span class="kind">${esc(kindLabel(r.kind, en))}${n > 1 ? `<i>${esc(t("parts", en).replace("{n}", String(n)))}</i>` : ""}</span>
          ${cover ? `<h3>${esc(r.title)}</h3>` : ""}
          ${r.blurb ? `<p>${esc(r.blurb)}</p>` : ""}
          <span class="rgo">${esc(t("read", en))}</span>
        </span>
      </a>
    </li>`; }).join("")}</ul>`;
}
// 沒有大標的時候整頁就是這一塊。
export function listHTML(items, signedIn, en, cards) {
  if (!items.length) return `<p class="note">${esc(t("none", en))}</p>`;
  return rowsHTML(items, signedIn, en, cards);
}

// ── 大標（2027-01-13-resource-sections.sql）──────────────────────────────
// 後台「資源」那一頁可以加大標（例如「大學介紹」），每一筆資源選一個放進去。
// 這裡把資源照大標分組，一個大標一塊，長得跟原本那個「資源」一樣重。
// 沒有大標、或大標那張表還讀不到的時候，回的就是原本那一塊，一個字都不會不一樣。
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 100);

// 分組，不碰畫面。回 [{ section, items }]：
//   大標照 ord 排，一樣的照中文名（筆畫少的在前）；裡面的資源照自己的 ord，一樣的維持原本的先後。
//   沒有資源的大標不回（對外頁不畫空的大標）。
//   沒有分、或指到一個已經不在的大標的資源，放在最後一組，section 是 null。
export function groupBySection(items, sections) {
  const secs = (sections || []).filter(s => s && s.id).slice()
    .sort((a, b) => num(a.ord) - num(b.ord) || String(a.name_zh || "").localeCompare(String(b.name_zh || ""), "zh-Hant"));
  const known = new Set(secs.map(s => s.id));
  const sorted = (items || []).map((r, i) => [r, i]).sort((a, b) => num(a[0].ord) - num(b[0].ord) || a[1] - b[1]).map(x => x[0]);
  const out = [];
  for (const s of secs) {
    const mine = sorted.filter(r => r.section_id === s.id);
    if (mine.length) out.push({ section: s, items: mine });
  }
  const rest = sorted.filter(r => !r.section_id || !known.has(r.section_id));
  if (rest.length) out.push({ section: null, items: rest });
  return out;
}
// 大標的字：中文版用中文名；英文版用英文名，沒填就用中文名。
export function sectionName(s, en) {
  const zh = String(s.name_zh || "").trim(), enName = String(s.name_en || "").trim();
  return en ? (enName || zh) : zh;
}
// 每個大標一個錨點，可以直接連到那一段（/resources/#s-1a2b3c4d）。
export function sectionAnchor(id) {
  return "s-" + String(id || "").replace(/[^0-9a-z]/gi, "").slice(0, 8).toLowerCase();
}
// 整個資源區（2026-12-09 重新架構，Paul：「重新架構 面費資源這個 page… 現在看起來好醜」）。
// 原本一個大標一大塊（左邊大標、右邊一排卡），資源少的時候每一塊只有一張卡，三分之二是空的。現在：
//   - 所有資源排在同一片格子裡，照大標的順序排。三篇以上，第一張是橫跨整排的大卡（.is-lead）；
//     一兩篇的時候沒有大卡，並排平分整排（.is-few），不然大卡底下會剩一張孤零零的。
//   - 大標變成格子上面一排可以點的分類（全部、探索科系……），點了只看那一類。只有一類的時候這一排不出現。
//     每一類的錨點照舊是 s-xxxxxxxx（舊連結 /resources/#s-1a2b3c4d 打開就是那一類），main.js 負責點與讀網址。
//   - 沒登入的人，格子底下一行字加一顆「登入或註冊」。登入的人看不到。
// 沒有封面的卡用色塊配大字，顏色照整片格子的順序輪流（不是每一類從頭數，不然每一類第一張都是深藍）。
export function pageHTML(items, sections, signedIn, en, cards) {
  const groups = groupBySection(items, sections);
  if (!groups.length) return listBlockHTML(`<p class="note">${esc(t("none", en))}</p>`);
  const named = groups.filter(g => g.section);
  const chips = named.length > 1 || (named.length === 1 && groups.length > 1)
    ? `<div class="rs-chips" role="group" aria-label="${esc(t("cats", en))}">
      <button type="button" class="rs-chip" data-cat="" aria-pressed="true">${esc(t("all", en))}</button>${
      groups.map(g => `<button type="button" class="rs-chip" data-cat="${g.section ? sectionAnchor(g.section.id) : "s-other"}" aria-pressed="false">${
        g.section ? esc(sectionName(g.section, en)) : esc(t("more", en))}</button>`).join("")}
    </div>` : "";
  const flat = [];
  for (const g of groups) for (const r of g.items) flat.push([r, g.section ? sectionAnchor(g.section.id) : "s-other"]);
  const grid = rowsHTML(flat.map(x => x[0]), signedIn, en, cards)
    .replace('<ul class="rcards">', `<ul class="rcards rgrid${flat.length < 3 ? " is-few" : ""}">`)
    .replace(/<li>/g, (() => { let i = 0; return () => { const cat = flat[i][1]; return `<li data-cat="${cat}"${i++ === 0 && flat.length >= 3 ? ' class="is-lead"' : ""}>`; }; })());
  const gate = signedIn ? "" : `<div class="rs-gate">
      <p>${esc(t("needIn", en))}</p>
      <button class="btn" data-act="signin">${esc(t("signin", en))}</button>
      <p class="note">${t("privacy", en)}</p>
    </div>`;
  return listBlockHTML(chips + grid + gate);
}
const listBlockHTML = body => `<section class="rs-list">${body}</section>`;

// ── 內文的排版 ─────────────────────────────────────────────────────────
// 跟活動的說明同一套記號（events/src/ui.js 的 richInline 與 richText，那裡有完整的說明）：
//   ## 大標題、### 小標題、- 清單、> 引言；**粗體**、==橘色螢光==、{{綠色螢光}}、[[藍底橘字]]。其他都是純文字。
// **每一段字都先 esc() 再加標籤**，內文裡打了 <script> 或任何 HTML，印出來也只是字。
// ⚠ 這兩支是從 events/src/ui.js 抄的（資料夾之間不互相 import）。那邊改了這邊要跟著改，
//    test/resource-articles.test.mjs 拿同一批字餵兩份，要一模一樣。
export function richInline(s) {
  return esc(s)
    .replace(/==(.+?)==/g, "<mark>$1</mark>")
    .replace(/\{\{(.+?)\}\}/g, '<mark class="hl2">$1</mark>')
    .replace(/\[\[(.+?)\]\]/g, '<span class="rt-c">$1</span>')
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}
export function richText(text) {
  const out = []; let para = [], list = [], quote = [];
  const endP = () => { if (para.length) { out.push(`<p>${para.join("<br>")}</p>`); para = []; } };
  const endL = () => { if (list.length) { out.push(`<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`); list = []; } };
  const endQ = () => { if (quote.length) { out.push(`<blockquote>${quote.join("<br>")}</blockquote>`); quote = []; } };
  for (const raw of String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) { endP(); endL(); endQ(); continue; }
    const h = /^(#{2,3})\s+(.+)$/.exec(line), li = /^-\s+(.+)$/.exec(line), q = /^>\s+(.+)$/.exec(line);
    if (h) { endP(); endL(); endQ(); out.push(h[1].length === 2 ? `<h3>${richInline(h[2])}</h3>` : `<h4>${richInline(h[2])}</h4>`); }
    else if (li) { endP(); endQ(); list.push(richInline(li[1])); }
    else if (q) { endP(); endL(); quote.push(richInline(q[1])); }
    else { endL(); endQ(); para.push(richInline(line)); }
  }
  endP(); endL(); endQ();
  return out.join("");
}

// ── 一篇（2027-02-16-resource-articles.sql）────────────────────────────
// a 是 public_resource(id) 回的那一份：{ id, title, blurb, kind, status, body, cover_url, has_link, url, parts: [{ id, heading, body, image_url, has_link, url }] }。
//
// ⚠ **沒登入的時候，a 裡面每一個 url 都是空的**：資料庫那一支函式對沒登入的人不回連結，只回「這裡有一條連結」（has_link）。
// 所以這裡不是「有連結但不給點」，是真的沒有那個值。畫面上的鎖不是那道門，資料庫才是。
// 沒勾同意的封面與圖也一樣：資料庫不回，這裡拿到的 cover_url、image_url 就是空的。
// 連結只收 https 開頭的（資料庫也擋）：別的開頭一律當成沒有這個值，不印進 href。
const https = u => (/^https:\/\//i.test(String(u || "")) ? String(u) : "");
// 按鈕上寫要去哪裡：「打開 theforage.com」。讀不出網域就寫「打開連結」。
export function linkLabel(url, en) {
  let host = "";
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { host = ""; }
  return host ? `${t("open", en)} ${host}` : t("openLink", en);
}
function linkHTML(url, hasLink, signedIn, en) {
  const u = https(url);
  if (signedIn && u) return `<p class="art-link"><a class="btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(linkLabel(u, en))}</a></p>`;
  if (hasLink && !signedIn) return `<p class="art-link"><button class="btn ghost" data-act="signin">${esc(t("locked", en))}</button></p>`;
  return "";
}
const imgHTML = (url, cls) => (https(url) ? `<img class="${cls}" src="${esc(https(url))}" alt="" loading="lazy" onerror="${NOIMG}">` : "");
// ── 那一篇的版面（2026-12-07 重排，Paul：「right now it looks like words and that's it」）──────────
// 跟活動那一頁同一個骨架（events/index.html 的 .ev-grid）：桌機兩欄，左邊是文章，右邊一張卡往下捲的時候一直在畫面上；
// 手機一欄，那張卡接在標題下面。最上面一整條淺橘色的底，標題靠左、很大；封面壓在那條底的下緣上。
// 每一段開頭都有一塊看得到的東西：有圖就是圖；沒有圖、小標又是「名字：一句話」這種寫法，就是一張色塊，上面是那個名字的大字。
// 所以一張圖都還沒放的時候，這一頁也不是一整面字。
//
// 小標「Forage：做一次真實公司出的工作任務」拆成名字（Forage）與後半句。冒號全形半形都收；名字最多 28 個字，太長就不拆。
export function splitHeading(h) {
  const s = String(h || "").trim();
  const m = /^(.{1,28}?)[：:]\s*(.+)$/.exec(s);
  return m ? { name: m[1].trim(), what: m[2].trim() } : { name: s, what: "" };
}
// 讀完大約幾分鐘：中文一分鐘 450 個字、英文一分鐘 220 個字，兩種加起來，至少 1。
export function readMinutes(a) {
  const text = [a.blurb, a.body].concat((a.parts || []).map(p => [p.heading, p.body].join(" "))).join(" ");
  const han = (text.match(/[㐀-鿿]/g) || []).length;
  const words = (text.replace(/[㐀-鿿]/g, " ").match(/[A-Za-z0-9]+/g) || []).length;
  return Math.max(1, Math.round(han / 450 + words / 220));
}
// 色塊的四種顏色輪流用（都是品牌色）：深藍底橘字、淺橘底、霧藍底、主橘底。
const PLATES = ["navy", "sand", "teal", "orange"];
const HAN = /[㐀-鿿]/;
export function partHTML(p, i, signedIn, en) {
  const h = splitHeading(p.heading), img = https(p.image_url);
  const plate = !img && h.name && h.what;
  const head = !h.name ? ""
    : plate ? `<h2><span class="vh">${esc(h.name)}：</span>${esc(h.what)}</h2>`
    : `<h2>${esc(h.name)}${h.what ? `<span class="a-what">${esc(h.what)}</span>` : ""}</h2>`;
  return `<section class="a-part" id="p-${i + 1}">
      ${plate ? `<div class="a-plate a-${PLATES[i % PLATES.length]}${HAN.test(h.name) ? " is-han" : ""}${h.name.length > 14 ? " is-long" : ""}" aria-hidden="true"><span>${esc(h.name)}</span></div>` : ""}
      ${head}
      ${img ? `<img class="a-img" src="${esc(img)}" alt="" loading="lazy" onerror="${NOIMG}">` : ""}
      ${p.body ? `<div class="rt">${richText(p.body)}</div>` : ""}
      ${linkHTML(p.url, p.has_link, signedIn, en)}
    </section>`;
}
// 右邊那張卡：這一頁有哪幾段（點了跳過去）、讀完大約多久、沒登入而且有鎖著的連結就多一顆登入。
function sideHTML(a, parts, signedIn, en, locked) {
  const toc = parts.map((p, i) => ({ i, name: splitHeading(p.heading).name })).filter(x => x.name);
  if (!toc.length && !locked) return "";
  return `<aside class="a-side"><div class="a-card">
      ${toc.length ? `<b class="a-card-h">${esc(t("onPage", en))}</b>
      <ol class="a-toc">${toc.map(x => `<li><a href="#p-${x.i + 1}">${esc(x.name)}</a></li>`).join("")}</ol>` : ""}
      <p class="a-time">${esc(t("readTime", en).replace("{n}", String(readMinutes(a))))}</p>
      ${locked ? `<div class="a-lock"><p>${esc(t("needIn", en))}</p><button class="btn" data-act="signin">${esc(t("signin", en))}</button></div>` : ""}
    </div></aside>`;
}
// more 是清單上的其他幾筆（最多三張卡），放在文章最下面；沒有就不畫。
export function articleHTML(a, signedIn, en, more, cards) {
  const parts = Array.isArray(a.parts) ? a.parts : [];
  const locked = !signedIn && (a.has_link || parts.some(p => p.has_link));
  const cover = https(a.cover_url);
  const others = (more || []).filter(r => r.id !== a.id).slice(0, 3);
  const side = sideHTML(a, parts, signedIn, en, locked);
  return `<article class="art${cover ? " has-cover" : ""}${side ? "" : " no-side"}">
    <div class="a-prog" aria-hidden="true"></div>
    <header class="a-top"><div class="a-top-in">
      <p class="art-back"><a href="./?${langQ(en)}"><span aria-hidden="true">← </span>${esc(t("back", en))}</a></p>
      ${a.status && a.status !== "published" ? `<div class="warn">${esc(t("draft", en))}</div>` : ""}
      <h1>${esc(a.title)}</h1>
      ${a.blurb ? `<p class="art-lead">${esc(a.blurb)}</p>` : ""}
    </div></header>
    <div class="a-grid">
      ${cover ? `<img class="a-cover" src="${esc(cover)}" alt="" onerror="${NOIMG}">` : ""}
      <div class="a-main">
        ${a.body ? `<div class="rt a-intro">${richText(a.body)}</div>` : ""}
        ${linkHTML(a.url, a.has_link, signedIn, en)}
        ${parts.map((p, i) => partHTML(p, i, signedIn, en)).join("\n")}
      </div>
      ${side}
    </div>
    ${others.length ? `<section class="a-more"><h2>${esc(t("more", en))}</h2>${rowsHTML(others, signedIn, en, cards)}</section>` : ""}
  </article>`;
}
// 找不到那一篇（id 不對、還沒發布、已經拿下來）。
export function goneHTML(en) {
  return `<article class="art">
    <p class="art-back"><a href="./?${langQ(en)}"><span aria-hidden="true">← </span>${esc(t("back", en))}</a></p>
    <div class="warn">${esc(t("gone", en))}</div>
  </article>`;
}

export function errorHTML(text) {
  return `<div class="warn">${esc(text)}</div>`;
}
// 連不上資料庫的時候：原本那個「資源」大標還在，底下是那一句話。
export function errorPageHTML(text) {
  return listBlockHTML(errorHTML(text));
}
