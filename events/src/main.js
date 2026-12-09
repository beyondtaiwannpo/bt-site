// /events/（2026-11-01 活動上架批 3）。讀 public_events()，畫清單或一場活動。
// **不載 supabase-js**：只拿 shared/supabase-config.js 的網址與公開金鑰，用瀏覽器的 fetch 打 PostgREST。
// 公開金鑰本來就是公開的（每一頁的 supabase-js 都帶著它），真正的門是資料庫的 RLS 與 public_events() 只回 published。
// 讀不到就印一句「活動載不到」，不留壞掉的框。
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../../shared/supabase-config.js";
import * as UI from "./ui.js";
// 計畫底下有哪幾屆（判斷在團隊頁那一支裡，三頁共用同一份）。
import { editionsOf } from "../../team/src/logic.js";

// 網址：./#<代號> 是一場活動（用 # 不用 ?e=，因為這一站的語言切換會把 ? 後面的東西換掉）。語言可能黏在後面：#slug?lang=en。
const slugOf = () => (location.hash.slice(1).split("?")[0] || new URLSearchParams(location.search).get("e") || "").trim();
// 開了「減少動態效果」的人：照片那一排按左右鍵是直接跳過去，不是滑過去（CSS 那邊也關了，這裡是 scrollBy 自己帶的那一個）。
const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

async function rpc(name, body, timeoutMs) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST", signal: ctl.signal,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const load = () => rpc("public_events", {}, 4000);
// 一場活動除了那一列之外要印的東西（照片、講者、報名類型）：public_event_extras(代號)，2027-01-01-event-photos.sql 與 2027-01-02-event-speakers-tickets.sql。
// 載不到、逾時、函式還不在（遷移檔還沒跑）一律回 null，不印錯誤：那一頁就是沒有那幾塊，其他照畫。
// 問過的記下來（代號 → 回的東西），換語言或按上一頁重畫的時候不再問一次。
const extras = new Map();
async function loadExtras(slug) {
  if (extras.has(slug)) return extras.get(slug);
  let x = null;
  // Records 裡勾了對外顯示的舊活動（records）走另一支，只回照片（2027-02-18-programme-pages.sql）。
  const old = (cache || []).some(v => v.slug === slug && v.records === true);
  // 計畫介紹頁（recurring）現在是後台的一個專案，照片從它底下的活動拿（2027-02-21-projects-are-programmes.sql）。
  // 那一支還沒跑，或這一筆是還沒搬成專案的舊計畫：回 null，退回原本那一支。
  const prog = (cache || []).some(v => v.slug === slug && v.recurring === true);
  if (prog) { try { x = await rpc("public_project_extras", { p_slug: slug }, 2500); } catch (e) { x = null; } }
  if (!x) { try { x = await rpc(old ? "public_past_event_extras" : "public_event_extras", { p_slug: slug }, 2500); } catch (e) { x = null; } }
  extras.set(slug, x);
  return x;
}
// 專案介紹頁的相簿是「專案自己的照片」加「底下活動的照片」。同一張兩邊各傳一次，網址不一樣，相簿就會出現兩張一樣的。
// 畫完之後問每一張的檔案大小（只問檔頭，不下載），一樣大的只留前面那一張，後面那幾格從畫面上拿掉；問不到就照舊。
// 記在那一筆上（x.same），換語言重畫的時候不再問一次。
async function dropSamePhotos(slug) {
  const x = extras.get(slug), ps = x && Array.isArray(x.photos) ? x.photos : [];
  if (ps.length < 2 || x.same) return; x.same = true;
  const size = async u => { try { const r = await fetch(u, { method: "HEAD", signal: AbortSignal.timeout(4000) }); return (r.ok && r.headers.get("content-length")) || ""; } catch (e) { return ""; } };
  const keep = UI.dropSame(ps, await Promise.all(ps.map(p => size(p && p.url))));
  if (keep.length === ps.length) return;
  x.photos = keep;
  const urls = new Set(keep.map(p => p.url));
  for (const img of document.querySelectorAll(".ev-prog .ev-strip-list img")) if (!urls.has(img.getAttribute("src"))) img.closest("li").remove();
  for (const list of document.querySelectorAll(".ev-strip-list")) stripEnds(list);
}
// 這一頁的網址（行事曆的說明裡放的那一條）：不帶 ?lang=，只有路徑與 #代號。
const pageUrl = slug => location.origin + location.pathname + "#" + slug;

function paint(events, slug, x) {
  const e = slug && (events || []).find(v => v.slug === slug);
  for (const l of ["zh", "en"]) {
    const el = document.getElementById("ev-" + l); if (!el) continue;
    // 勾了「多數年份都會辦」的那一筆是計畫介紹頁（講這一類活動，底下列這一屆與歷屆）；其他的是一場活動。
    // 一場活動屬於某個計畫（programme 是那個計畫的代號），那一頁多一行連回介紹頁。
    el.innerHTML = !slug ? UI.listHTML(events, l) : !e ? UI.notFoundHTML(l)
      : e.recurring ? UI.programmeHTML(e, l, x, { editions: editionsOf(events, slug) })
      : UI.detailHTML(e, l, x, { url: pageUrl(slug), programme: (e.programme && (events || []).find(v => v.slug === e.programme && v.recurring)) || null });
  }
  // 一場活動那一頁沒有最上面「活動」那一大塊標題（index.html 的 <head> 先照網址判斷過一次，這裡跟著換頁再對一次）。
  document.documentElement.classList.toggle("ev-single", !!slug);
  // 手機上有固定在最下面的報名條的時候，頁尾要多留一段，連結才不會被蓋住。
  document.documentElement.classList.toggle("ev-bar-on", !!document.querySelector(".ev-page.has-bar"));
  document.title = e ? `${(!e.recurring && (e.edition_zh || e.edition_en)) || e.title_zh || e.title_en} / Beyond Taiwan` : "活動 / Beyond Taiwan";
  for (const list of document.querySelectorAll(".ev-strip-list")) { list.addEventListener("scroll", () => stripEnds(list), { passive: true }); stripEnds(list); }
  // 語言切換那支把連結上的 ? 換掉，這裡重跑一次讓新畫出來的連結也帶語言（只改 lang，f 與 ticket 都留著）。
  if (typeof window.btKeepLang === "function") window.btKeepLang();
}
// 一場活動：等那一場的講者、報名類型、照片回來才畫（最多等兩秒半），畫出來之後版面就不會再跳。清單不用等。
// 等的時候人已經換到別的地方（按了上一頁），就不畫這一次。
// 從清單點進一場活動（或從一場換到另一場）：回到最上面。清單捲到一半點進來，不回到上面的話會落在那一頁的中間。
let cache = null, shown = null;
async function render() {
  const slug = slugOf();
  if (!slug) { paint(cache, "", null); shown = ""; return; }
  const x = (cache || []).some(v => v.slug === slug) ? await loadExtras(slug) : null;
  if (slugOf() !== slug) return;
  paint(cache, slug, x);
  if (shown !== null && shown !== slug) window.scrollTo({ top: 0, behavior: "auto" });
  shown = slug;
  if ((cache || []).some(v => v.slug === slug && v.recurring === true)) dropSamePhotos(slug);
}
// 照片那一排捲到頭或尾，那一邊的按鈕就按不了。
function stripEnds(list) {
  const box = list.parentElement; if (!box) return;
  const [prev, next] = box.querySelectorAll(".ev-strip-b");
  if (prev) prev.disabled = list.scrollLeft <= 2;
  if (next) next.disabled = list.scrollLeft + list.clientWidth >= list.scrollWidth - 2;
}
// 把一段字變成一個檔讓瀏覽器存下來（.ics）。全部在瀏覽器裡，沒有送到任何地方。
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.addEventListener("click", ev => {
  // 點那一格外面的暗色地方也關得掉（點到的是 <dialog> 自己，不是它裡面的東西）。
  if (ev.target && ev.target.tagName === "DIALOG" && ev.target.classList.contains("ev-sp-dlg")) { ev.target.close(); return; }
  const b = ev.target.closest("[data-act]"); if (!b) return;
  const act = b.dataset.act;
  // 照片往前、往後：一次捲差不多一個畫面寬。
  if (act === "strip") {
    const list = b.parentElement.querySelector(".ev-strip-list"); if (!list) return;
    list.scrollBy({ left: Number(b.dataset.dir) * Math.max(200, list.clientWidth * 0.85), behavior: reduce ? "auto" : "smooth" });
    return;
  }
  // 專案介紹頁橫幅上的「這一屆的活動」（這一屆不只一場的時候）：捲到下面那一段。不能用 #連結，這一頁的 # 是活動的代號。
  if (act === "pg-run") { const t = b.closest(".ev-prog") && b.closest(".ev-prog").querySelector(".pg-run"); if (t) t.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); return; }
  // 講者的「看他的經歷」：開那一位的那一格（<dialog>，Esc 與那顆叉叉都關得掉）。
  if (act === "sp-open") { const d = document.getElementById(b.dataset.dlg); if (d && d.showModal) d.showModal(); return; }
  if (act === "sp-close") { const d = b.closest("dialog"); if (d) d.close(); return; }
  // 下載行事曆檔。
  if (act === "ics") {
    const e = (cache || []).find(v => v.slug === b.dataset.slug), l = b.dataset.l === "en" ? "en" : "zh";
    const c = e && UI.calData(e, l, pageUrl(e.slug));
    if (c) download(`${e.slug}.ics`, UI.icsText(c), "text/calendar;charset=utf-8");
    return;
  }
  // 手機最下面那一條的按鈕（活動有分報名類型的時候）：捲到那張卡的報名類型。
  if (act === "to-signup") {
    const page = b.closest(".ev-page"), box = page && page.querySelector("[data-ev-signup]");
    if (box) box.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  }
});
async function boot() {
  try {
    // 網址上已經有代號的話，那一場的講者、報名類型、照片跟活動清單同時問，不多等一趟。
    // 這一刻清單還沒回來，不知道這個代號是專案還是一場活動，所以兩支一起問，清單回來再挑：
    // 專案用 public_project_extras() 那一份（區塊只有它有），一場活動用 public_event_extras() 那一份。
    // Records 的舊活動兩份都不是，不記，render() 裡的 loadExtras 會問它自己那一支。
    // （2026-12-09 之前這裡直接叫 loadExtras，它分不出是不是專案，直接開專案的網址就看不到區塊。）
    const slug = slugOf();
    const ask = name => slug ? rpc(name, { p_slug: slug }, 2500).catch(() => null) : null;
    const [events, px, ex] = await Promise.all([load(), ask("public_project_extras"), ask("public_event_extras")]);
    cache = events;
    const e = slug && (events || []).find(v => v.slug === slug);
    if (e && e.records !== true) extras.set(slug, (e.recurring === true && px) || ex || null);
    await render();
  }
  catch (e) {
    for (const l of ["zh", "en"]) { const el = document.getElementById("ev-" + l); if (el) el.innerHTML = `<section class="sec"><div class="sec-in"><div class="body"><p>${l === "zh" ? "活動載不到，等一下再來。" : "Could not load events. Please try again shortly."}</p></div></div></section>`; }
  }
}
window.addEventListener("hashchange", () => { if (cache) render(); });
boot();
