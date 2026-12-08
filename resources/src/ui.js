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
  return `<ul class="rcards">${items.map(r => { const cover = (c[r.id] || {}).cover_url; return `<li>
      <a class="rcard" href="${esc(articleHref(r.id, en))}">
        ${cover ? `<img class="rcover" src="${esc(cover)}" alt="" loading="lazy" onerror="${NOIMG}">` : ""}
        <span class="rcard-t">
          <span class="kind">${esc(kindLabel(r.kind, en))}</span>
          <h3>${esc(r.title)}</h3>
          ${r.blurb ? `<p>${esc(r.blurb)}</p>` : ""}
          <span class="rgo">${esc(t("read", en))}<span aria-hidden="true"> →</span></span>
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
const DEFAULT_HEAD = `<span class="zh">資源</span><span class="en">Resources</span>`;
const blockHTML = (id, head, body) => `<section class="sec"${id ? ` id="${esc(id)}"` : ""}>
  <div class="sec-in">
    <h2>${head}</h2>
    <div class="body">${body}</div>
  </div>
</section>`;
// 整個資源區。「要先登入」那一塊只出現一次，在第一個大標底下。
export function pageHTML(items, sections, signedIn, en, cards) {
  const groups = groupBySection(items, sections);
  if (!groups.length) return blockHTML("", DEFAULT_HEAD, listHTML([], signedIn, en));
  return groups.map(g => blockHTML(
    g.section ? sectionAnchor(g.section.id) : "",
    g.section ? esc(sectionName(g.section, en)) : DEFAULT_HEAD,
    rowsHTML(g.items, signedIn, en, cards))).join("\n");
}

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
export function partHTML(p, signedIn, en) {
  const heading = String(p.heading || "").trim();
  return `<section class="art-part">
      ${heading ? `<h2>${esc(heading)}</h2>` : ""}
      ${imgHTML(p.image_url, "art-img")}
      ${p.body ? `<div class="rt">${richText(p.body)}</div>` : ""}
      ${linkHTML(p.url, p.has_link, signedIn, en)}
    </section>`;
}
export function articleHTML(a, signedIn, en) {
  const parts = Array.isArray(a.parts) ? a.parts : [];
  const locked = !signedIn && (a.has_link || parts.some(p => p.has_link));
  return `<article class="art">
    <p class="art-back"><a href="./?${langQ(en)}"><span aria-hidden="true">← </span>${esc(t("back", en))}</a></p>
    ${a.status && a.status !== "published" ? `<div class="warn">${esc(t("draft", en))}</div>` : ""}
    <header class="art-head">
      <span class="kind">${esc(kindLabel(a.kind, en))}</span>
      <h1>${esc(a.title)}</h1>
      ${a.blurb ? `<p class="art-lead">${esc(a.blurb)}</p>` : ""}
    </header>
    ${imgHTML(a.cover_url, "art-cover")}
    ${locked ? needInHTML(en) : ""}
    ${a.body ? `<div class="rt">${richText(a.body)}</div>` : ""}
    ${linkHTML(a.url, a.has_link, signedIn, en)}
    ${parts.map(p => partHTML(p, signedIn, en)).join("\n")}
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
  return blockHTML("", DEFAULT_HEAD, errorHTML(text));
}
