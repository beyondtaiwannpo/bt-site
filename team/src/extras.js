// /team/ 每個 team 名單下面、頁尾上面的那一塊（2026-12-09 Paul：「每一個 team 在 team people 下面 footer 上面 都要有不同區域功能」）。
//
// 六個 team 各一種：
//   Curriculum   過往活動            後台發布、日期已經過了的活動。那一塊在 programmes.js（跟「固定在做的」同一次查詢）。
//   Mentorship   Mentor 與 Mentee 的故事   ┐ 這兩塊是這支檔畫的，資料是後台「資源」裡的文章，
//   Internship   過往實習專案              ┘ 規則在下面 POSTS。
//   Marketing    Instagram 最新貼文    Instagram 自己的嵌入框，這支檔只負責「打開 Marketing 才載入」。
//   CR           現有服務            字直接寫在 index.html。
//   Sponsorship  合作過誰            logo 直接寫在 index.html，圖檔是 /partner/logos/ 那四張。
//
// 故事與專案怎麼出現：到後台「對外網站 → 資源」加一個大標，名字裡有下面那幾個字（例如「Mentor 與 Mentee 的故事」
// 「實習生做過的專案」），把文章放進那個大標、上架，這一頁就會多一張卡，點進去是 /resources/ 上的那一篇。不用改程式。
// 沒有文章的時候那一塊不出現：不留空位，也不編內容。問不到資料庫（四秒）整頁照舊。
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../../shared/supabase-config.js";
import { esc } from "../../events/src/ui.js";

// 哪個 team 收哪些大標：看大標的名字（中文或英文）裡有沒有這幾個字。
export const POSTS = {
  mentorship: { re: /mentor|mentee|導生/i, zh: "Mentor 與 Mentee 的故事", en: "Mentor and mentee stories" },
  internship: { re: /intern|實習/i, zh: "過往實習專案", en: "Past intern projects" },
};

// resources：已經上架的資源（id、title、blurb、section_id、ord）；sections：大標（id、name_zh、name_en）。
// 回 { mentorship: [...], internship: [...] }，照後台的排序。沒有大標的資源不算。
export function teamPosts(resources, sections) {
  const out = {}, where = {};
  for (const k of Object.keys(POSTS)) out[k] = [];
  for (const s of sections || []) {
    if (!s || !s.id) continue;
    const name = (s.name_zh || "") + " " + (s.name_en || "");
    for (const k of Object.keys(POSTS)) if (POSTS[k].re.test(name)) { where[s.id] = k; break; }
  }
  for (const r of resources || []) {
    if (!r || !r.id || !r.title || !r.section_id) continue;
    const k = where[r.section_id]; if (k) out[k].push(r);
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => (a.ord ?? 100) - (b.ord ?? 100));
  return out;
}

// 一張卡：有封面就放上面（只認 https），下面標題與介紹。整張卡連到 /resources/ 上的那一篇。
export function postCardHTML(r, cover) {
  const img = typeof cover === "string" && /^https:\/\//.test(cover) ? `<img src="${esc(cover)}" alt="" loading="lazy">` : "";
  const blurb = typeof r.blurb === "string" ? r.blurb.trim() : "";
  return `<li><a href="../resources/?r=${encodeURIComponent(r.id)}">${img}<span class="tm-h-t"><b>${esc(r.title)}</b>${blurb ? `<span>${esc(blurb)}</span>` : ""}</span></a></li>`;
}
export function postsHTML(key, list, covers, l) {
  const p = POSTS[key];
  return p && list && list.length ? `<h4>${p[l]}</h4><ul class="tm-h-list">${list.map(r => postCardHTML(r, covers && covers[r.id])).join("")}</ul>` : "";
}

// Instagram 的嵌入框：一個 iframe，網址是那個帳號自己的嵌入頁，Instagram 會放上最新六則貼文，不用有人去換。
// 這一頁只露出第一排（最新三則），切成三張分開的卡，怎麼切的在 index.html 的 .tm-ig-clip。
// 嵌入框要放大幾倍：寬度不到 540 不放大，超過就是寬度除以 540（小數三位）。
export const igScale = w => Math.max(1, Math.round((Number(w) || 0) / 540 * 1000) / 1000);
export const igEmbedSrc = handle => "https://www.instagram.com/" + encodeURIComponent(String(handle || "").trim()) + "/embed/";

// ── 貼文系列／Post Series（2026-12-11 從「我們的系列／Our series」改名；2026-12-10，使用者給的設計圖；**現在只有版面，格子都是灰色的佔位**）──
// 上面一排圓圈，點一個，下面換成那個系列：系列名、「到 Instagram 看全部」、最新一篇放大加八格。
// 使用者說「design only for now with placeholders」，選了「everyone」：對外看得到，還沒有接任何貼文。
// 不寫「幾篇」：沒有真的數字就不寫。之後要接真的貼文，再決定資料從哪裡來。
// 系列的名字與順序在這裡改。note 是系列名下面那一句，可以空著。icon 是圓圈裡的圖示（下面 SR_ICONS 的名字）。
export const SERIES = [
  { key: "college",  zh: "大學介紹", en: "College intro", noteZh: "", noteEn: "", icon: "college" },
  { key: "timeline", zh: "申請時程", en: "Application Timeline",  noteZh: "", noteEn: "", icon: "calendar" },
  // 小撇步先拿掉（2026-12-11 使用者：「remove tips series」），跟活動回顧一樣，要加回來把 // 拿掉，後台那一份也一樣。
  // { key: "tips",     zh: "小撇步",   en: "Tips",          noteZh: "", noteEn: "", icon: "bulb" },
  // 活動回顧先拿掉（2026-12-11 使用者：「remove events recap for now」）。要加回來，把下一行的 // 拿掉，
  // admin/marketing/src/ui.js 的 SERIES 也一樣。資料庫不用動，之前放進這個系列的貼文還在，加回來就會出現。
  // { key: "recaps",   zh: "活動回顧", en: "Event Recaps",  noteZh: "", noteEn: "", icon: "camera" },
];
// 圓圈裡的圖示（2026-12-11 使用者：圓圈不放貼文的圖，改放跟那個系列有關的圖示）。線條圖，顏色跟著 CSS 的 stroke。
// 加一個系列要一個新圖示：在這裡加一個 24×24 的 SVG 路徑，SERIES 那一行的 icon 寫它的名字。沒寫或寫錯就用 bulb。
export const SR_ICONS = {
  college:  '<path d="M3 9.5 12 5l9 4.5-9 4.5z"/><path d="M7 11.5V16c0 1.3 2.2 2.5 5 2.5s5-1.2 5-2.5v-4.5"/><path d="M21 9.5V14"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 16.5h2M11 16.5h2"/>',
  bulb:     '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
  camera:   '<path d="M4 8h3.2l1.6-2.5h6.4L16.8 8H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.6"/>',
};
export const seriesIcon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${SR_ICONS[name] || SR_ICONS.bulb}</svg>`;
// 圓圈下面的名字排兩行（2026-12-11 使用者：「do two rows so the gap between each circle is the same」）：
// 英文兩個字以上的，第一個字一行、其餘一行；一個字的（Tips）或中文就一行。每一格一樣寬，圓圈之間的距離就一樣。
export const seriesLabel = (x, l) => { const n = l === "en" ? x.en : x.zh, i = n.indexOf(" ");
  return l === "en" && i > 0 ? `${esc(n.slice(0, i))}<br>${esc(n.slice(i + 1))}` : esc(n); };
export const IG_HANDLE = "beyondtaiwan";
const SR = {
  zh: { head: "貼文系列", hint: "點一個圓圈，看那個系列的貼文。", series: n => `${n}系列`, all: "到 Instagram 看全部", newest: "最新", open: (n, i) => `在 Instagram 打開${n}第 ${i} 則` },
  en: { head: "Post Series", hint: "Tap a circle to see that series.", series: n => `${n} series`, all: "See all on Instagram", newest: "Newest", open: (n, i) => `Open ${n} post ${i} on Instagram` },
};
const PH = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17l5-5 4 4 2.5-2.5L20 17"/></svg>`;
// 圖的公開網址（ig-series bucket，後台「我們的系列」傳的，見 supabase/migrations/2027-02-28-ig-series.sql）。
export const seriesImg = path => SUPABASE_URL + "/storage/v1/object/public/ig-series/" + encodeURIComponent(String(path || ""));
// public_ig_series() 回的每一列（series、permalink、image_path、added_at、posted_on）分到各系列，
// 照發文日期排，新的在前面；同一天的，後加的在前面（跟後台 admin/marketing/src/ui.js 的 seriesSort 同一個規則）。
// 資料庫還沒跑 2027-03-01-series-posted-on.sql 的時候沒有 posted_on，就用 added_at，等於照加進來的時間排。
const srDay = r => String(r.posted_on || r.added_at || "").slice(0, 10);
export function groupSeries(rows) {
  const out = {};
  for (const r of rows || []) {
    if (!r || !r.series || !r.image_path || !/^https:\/\/(www\.)?instagram\.com\//.test(r.permalink || "")) continue;
    (out[r.series] = out[r.series] || []).push(r);
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => srDay(b).localeCompare(srDay(a)) || String(b.added_at || "").localeCompare(String(a.added_at || ""))).splice(9);
  return out;
}
// 一個系列那一塊。posts 是那個系列加好的貼文（最多 9 則）：有就放圖，點了開那一則 Instagram；沒有就是九個灰格子。
// 每一格一樣大，三欄排（2026-12-11 使用者：「make each post the same size」，原本第一則是大的）。最新的那一格左上角有「最新」。
export function seriesPanelHTML(x, l, handle = IG_HANDLE, posts = []) {
  const s = SR[l], name = l === "en" ? x.en : x.zh, note = l === "en" ? x.noteEn : x.noteZh;
  const tiles = posts.length
    ? posts.map((p, i) => `<li><a class="tm-sr-pic" href="${esc(p.permalink)}" target="_blank" rel="noopener" aria-label="${esc(s.open(name, i + 1))}">`
        + `<img src="${esc(seriesImg(p.image_path))}" alt="" loading="lazy" decoding="async">${i === 0 ? `<span class="tm-sr-new">${s.newest}</span>` : ""}</a></li>`).join("")
    : Array.from({ length: 9 }, (_, i) => `<li><span class="tm-sr-ph">${PH}${i === 0 ? `<span class="tm-sr-new">${s.newest}</span>` : ""}</span></li>`).join("");
  return `<div class="tm-sr-top"><div><h5>${esc(s.series(name))}</h5>${note ? `<p>${esc(note)}</p>` : ""}</div>`
    + `<a class="tm-sr-all" href="https://www.instagram.com/${encodeURIComponent(handle)}/" target="_blank" rel="noopener">${s.all}</a></div>`
    + `<ul class="tm-sr-grid"${posts.length ? "" : ' aria-hidden="true"'}>${tiles}</ul>`;
}
// by：groupSeries() 的結果，只給下面那一塊用。圓圈裡放的是那個系列的圖示，不放貼文的圖。
export function seriesHTML(l, list = SERIES, handle = IG_HANDLE, by = {}, active) {
  const s = SR[l], on = list.find(x => x.key === active) || list[0];
  const dots = list.map(x => `<li><button type="button" class="tm-sr-dot" data-k="${esc(x.key)}" aria-pressed="${x === on}">`
    + `<span class="tm-sr-ring"><span class="tm-sr-ic">${seriesIcon(x.icon)}</span></span><span class="tm-sr-name">${seriesLabel(x, l)}</span></button></li>`).join("");
  return `<h4>${s.head}</h4><p class="tm-sr-hint">${s.hint}</p><ul class="tm-sr-dots">${dots}</ul>`
    + `<div class="tm-sr-panel" aria-live="polite">${seriesPanelHTML(on, l, handle, by[on.key] || [])}</div>`;
}

if (typeof document !== "undefined") {
  const html = document.documentElement;
  if (!html.hasAttribute("data-past")) {   // 前幾屆那一頁（?term=）沒有這幾格，見 past.js

    // ── Instagram：那一塊進到畫面附近才把 iframe 放進來 ──
    // 其他 team 開著的時候 Marketing 那一塊是 display:none，不會進到畫面，所以沒打開 Marketing 的人不會連到 Instagram。
    // 那一塊在 HTML 裡是 hidden：沒有 JavaScript 就放不了 iframe，整塊不出現，免得只剩一個標題（2026-12-09 Paul 把原本墊底的那條連結拿掉了）。
    const boxes = [...document.querySelectorAll(".tm-ig-box[data-ig]")];
    boxes.forEach(b => { const blk = b.closest(".tm-ig"); if (blk) blk.hidden = false; });
    const load = box => {
      if (box.dataset.on) return; box.dataset.on = "1";
      const f = document.createElement("iframe");
      f.src = igEmbedSrc(box.dataset.ig); f.title = "Instagram @" + box.dataset.ig; f.loading = "lazy";
      f.referrerPolicy = "no-referrer"; f.setAttribute("scrolling", "no");
      const clip = document.createElement("div"); clip.className = "tm-ig-clip";   // 只露出最新三則，一則一格，見 index.html 的 .tm-ig-clip
      clip.append(f); box.append(clip);
      // 三張鋪滿整排：那一排寬過 540（Instagram 嵌入框的上限）就整個放大，幾倍寫進 --ig-s，樣式在 index.html 的 .tm-ig-clip iframe。
      const fit = () => box.style.setProperty("--ig-s", String(igScale(box.clientWidth)));
      fit(); if ("ResizeObserver" in window) new ResizeObserver(fit).observe(box);
    };
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); load(e.target); } }, { rootMargin: "300px" });
      boxes.forEach(b => io.observe(b));
    }

    // ── 我們的系列：先畫灰格子，問到資料庫再換成圖。點圓圈換下面那一塊 ──
    // 圖是後台「我們的系列」一則一則加的（public_ig_series），問不到（四秒）就留灰格子。
    let srBy = {};
    const srBoxes = [...document.querySelectorAll(".tm-series")];
    const srPaint = box => {
      const l = box.closest(".en") ? "en" : "zh", cur = box.querySelector('.tm-sr-dot[aria-pressed="true"]');
      box.innerHTML = seriesHTML(l, SERIES, IG_HANDLE, srBy, cur && cur.dataset.k); box.hidden = false;
    };
    for (const box of srBoxes) {
      srPaint(box);
      box.addEventListener("click", e => {
        const b = e.target.closest && e.target.closest(".tm-sr-dot"); if (!b) return;
        const x = SERIES.find(v => v.key === b.dataset.k); if (!x) return;
        const l = box.closest(".en") ? "en" : "zh";
        box.querySelectorAll(".tm-sr-dot").forEach(d => d.setAttribute("aria-pressed", String(d === b)));
        box.querySelector(".tm-sr-panel").innerHTML = seriesPanelHTML(x, l, IG_HANDLE, srBy[x.key] || []);
      });
    }
    if (srBoxes.length) (async () => {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 4000);
      try {
        const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/public_ig_series", { method: "POST", body: "{}", signal: ctl.signal,
          headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" } });
        if (!r.ok) throw new Error("public_ig_series " + r.status);
        srBy = groupSeries(await r.json());
        if (Object.keys(srBy).length) srBoxes.forEach(srPaint);
      } catch (e) { console.warn("/team/ 問不到我們的系列，留灰格子。", e); }
      finally { clearTimeout(timer); }
    })();

    // ── 故事與專案 ──
    (async () => {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 4000);
      const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" };
      const get = async path => { const r = await fetch(SUPABASE_URL + "/rest/v1/" + path, { headers, signal: ctl.signal }); if (!r.ok) throw new Error(path + " " + r.status); return r.json(); };
      try {
        const [sections, resources] = await Promise.all([
          get("resource_sections?select=id,name_zh,name_en"),
          get("resources?select=id,title,blurb,section_id,ord&status=eq.published&section_id=not.is.null&order=ord"),
        ]);
        const by = teamPosts(resources, sections);
        if (!Object.keys(by).some(k => by[k].length)) return;
        // 封面在另一支函式裡。問不到就沒有封面，卡片照畫。
        const covers = {};
        try {
          const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/public_resource_cards", { method: "POST", body: "{}", headers, signal: ctl.signal });
          if (r.ok) for (const c of await r.json()) if (c && c.id) covers[c.id] = c.cover_url;
        } catch (e) { /* 沒有封面不影響卡片 */ }
        for (const l of ["zh", "en"]) for (const k of Object.keys(by)) {
          const box = document.querySelector(`.${l} .tm[data-team="${k}"] .tm-posts`), h = postsHTML(k, by[k], covers, l);
          if (box && h) { box.innerHTML = h; box.hidden = false; }
        }
        if (window.btKeepLang) window.btKeepLang();
      } catch (e) {
        console.warn("/team/ 問不到故事與專案的清單，其他照舊。", e);
      } finally { clearTimeout(timer); }
    })();
  }
}
