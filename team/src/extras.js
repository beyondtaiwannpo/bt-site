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
