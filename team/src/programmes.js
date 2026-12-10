// /team/ 每個 team 底下那張「固定在做的」清單。
//
// 資料是後台「網站上的活動」發布的那幾筆裡，勾了「多數年份都會辦」的（public_events() 的 recurring）。
// 一個計畫一列：上面是計畫的名字（連到計畫的介紹頁），下面一行是這一屆的版本（這一屆叫什麼、哪一天或大約幾月、現在報不報得了名）。
// 2026-12-09 晚：計畫底下有還沒結束的活動，就一場一行列在計畫名字下面，每一行連到那一場自己的頁（報名在那裡）；
// 計畫的名字照舊連到介紹頁。底下沒有活動的計畫照原本那一行。已經結束的活動在介紹頁的「歷屆」，Curriculum 另外有「過往活動」那一排卡片。
// 那個 team 在後台還沒有這種資料，那一格就維持 hidden：不留空位，也不編內容。
// 問不到資料庫（四秒）整頁照舊，六塊的介紹都還在。判斷在 ./logic.js（2026-12-09 從 year/src/ 搬過來，/year/ 拿掉了）。
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../../shared/supabase-config.js";
import { esc } from "../../events/src/ui.js";
import { TEAMS, teamProgrammes, whenLabel, teamKey, taipei, editionsOf } from "./logic.js";

const T = {
  zh: { head: "固定在做的", this: "這一屆：", tbc: "這一屆的時間還沒定", open: "開放報名中", past: "已結束", about: "計畫介紹", evTbc: "日期還沒定" },
  en: { head: "Runs most years", this: "This year: ", tbc: "This year's date is not set yet", open: "Open now", past: "Done", about: "About this programme", evTbc: "Date to be confirmed" },
};
const pick = (e, k, l) => (l === "zh" ? (e[k + "_zh"] || e[k + "_en"]) : (e[k + "_en"] || e[k + "_zh"])) || "";

export function rowHTML(e, l) {
  const s = T[l];
  const tagOf = x => (x.state === "open" ? `<em>${s.open}</em>` : x.state === "past" ? `<em>${s.past}</em>` : "");
  if (Array.isArray(e.editions) && e.editions.length) {
    const ev = c => `<li><a href="../events/?lang=${l}#${esc(c.slug)}"><b>${esc(pick(c, "edition", l) || pick(c, "title", l))}</b><span>${esc(whenLabel(c, l === "en") || s.evTbc)}${tagOf(c)}</span></a></li>`;
    return `<li><a href="../events/?lang=${l}#${esc(e.slug)}"><b>${esc(pick(e, "title", l))}</b><span>${s.about}</span></a><ul class="tm-evs">${e.editions.map(ev).join("")}</ul></li>`;
  }
  const edition = pick(e, "edition", l), when = whenLabel(e, l === "en");
  const line = [edition, when].filter(Boolean).join(l === "zh" ? "，" : ", ");
  const tag = e.state === "open" ? `<em>${s.open}</em>` : e.state === "past" ? `<em>${s.past}</em>` : "";
  return `<li><a href="../events/?lang=${l}#${esc(e.slug)}"><b>${esc(pick(e, "title", l))}</b><span>${line ? s.this + esc(line) : s.tbc}${tag}</span></a></li>`;
}

// ── 過往活動（2026-12-08 Paul：「改成 活動歷史 每個 card 代表一個 past event」；2026-12-09 改名「過往活動」，而且只有 Curriculum 有）──
// 2026-12-09 Paul：「每一個 team … 都要有不同區域功能 Curriculum 下面要有 past event 過往活動」。名單下面那一塊六個 team 各一種（其他五種見 extras.js），
// 所以這一塊現在只畫在 HISTORY_TEAMS 裡的 team。要讓別的 team 也有：把它的代號加進那個陣列。
// 每個 team 的名單下面一排卡片，一張卡是一場**已經結束**的活動。資料跟上面同一次 public_events()：
// 後台「網站上的活動」發布的活動裡，日期已經過了的（is_past），照 team 那一欄分到六個 team，最近的排前面。
// 沒有日期的固定計畫不算（它沒有「哪一場」可言）。那個 team 沒有辦完的活動，那一格就維持 hidden，不留空位也不編內容。
// 要讓某一場出現：到後台把它發布，填對 team 與日期。日期一過它自己會出現在這裡，不用改程式。
export const HISTORY_TEAMS = ["curriculum"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function teamHistory(events) {
  const out = {}; for (const k of TEAMS) out[k] = [];
  for (const e of events || []) {
    if (!e || !e.is_past || !e.starts_at || !e.slug) continue;
    const key = teamKey(e.team); if (key && out[key]) out[key].push(e);
  }
  for (const k of TEAMS) out[k].sort((a, b) => String(b.starts_at).localeCompare(String(a.starts_at)));
  return out;
}
export function historyDate(e, l) {
  const t = taipei(e && e.starts_at); if (!t) return "";
  return l === "en" ? `${t.d} ${MON[t.m - 1]} ${t.y}` : `${t.y} 年 ${t.m} 月 ${t.d} 日`;
}
// 一張卡：有封面圖就放上面（只認 https），下面日期、活動名稱、地點。整張卡連到那一場的活動頁。
// ── 辦過的活動（2026-12-10：「on the bottom instead of past event, i want it to look like this」，給的圖是「Events we've run」）──
// 以前一張卡是一場；現在**一張卡是一個計畫**，辦過幾次就疊幾張照片（最多疊三張），上面那張是最近一次的封面。
// 哪幾場算同一個計畫：那一場的 programme（後台把它掛在哪個專案底下）。沒有掛的就自己一張卡。
// 卡片下面：計畫的名字、計畫的簡介、「辦過幾次、從哪一年開始」（只數後台發布、日期已經過了的那幾場，不估、不補）、
//   一條連到計畫介紹頁的連結。那個計畫還有排在之後、有日期的一場，右上角多一個圓「下一場 2027 年 1 月」。
// 要多一張卡或多數一次：到後台把那一場發布、填對 team、日期，掛在對的專案底下。日期一過自己算進來，不用改程式。
const R = {
  zh: { head: "我們辦過的活動", next: "下一場", once: y => `辦過一次，${y} 年`, many: (n, y) => `辦過 ${n} 次，從 ${y} 年開始`, flip: (t, n) => `${t}：${n} 張照片，按一下換下一張`, photos: "看照片與了解更多", more: "了解更多" },
  en: { head: "Events we've run", next: "Next one", once: y => `Run once, in ${y}`, many: (n, y) => `Run ${n} times since ${y}`, flip: (t, n) => `${t}: ${n} photos, press for the next one`, photos: "See photos and learn more", more: "Learn more" },
};
export function monthYear(iso, l) {
  const t = taipei(iso); if (!t) return "";
  return l === "en" ? `${MON[t.m - 1]} ${t.y}` : `${t.y} 年 ${t.m} 月`;
}
const httpsOnly = u => (typeof u === "string" && /^https:\/\//.test(u) ? u : "");
// 一個 team 的「辦過的活動」：回一個陣列，一個計畫一筆，最近辦過的排前面。
// { slug（連到哪一頁）, item（名字與簡介從這一筆拿）, runs（辦過的那幾場，最近的在前）, cover, next（之後那一場，可能是 null） }
export function runGroups(events, team) {
  const all = (events || []).filter(Boolean), bySlug = new Map(all.map(e => [e.slug, e]));
  const groups = new Map();
  for (const e of teamHistory(all)[team] || []) {
    const prog = e.programme && bySlug.get(e.programme) ? bySlug.get(e.programme) : null;
    const key = prog ? prog.slug : e.slug;
    if (!groups.has(key)) groups.set(key, { slug: key, item: prog || e, runs: [] });
    groups.get(key).runs.push(e);
  }
  // 2026-12-10（「can you try adding to the curriculum page now」）：這個 team 對外顯示的專案（計畫）還沒有任何一場辦過的，也放一張卡，
  //   排在最後面，不寫次數那一行（後台還沒登記辦過的場次就不數；也不寫「新計畫」，因為它不一定是新的，2026-12-10：「but is not new」）。之後掛一場辦過的在它底下，它就變成一般的卡。
  for (const e of all) if (e.recurring && e.slug && !groups.has(e.slug) && teamKey(e.team) === team) groups.set(e.slug, { slug: e.slug, item: e, runs: [] });
  const last = g => (g.runs[0] ? String(g.runs[0].starts_at) : "");
  return [...groups.values()].map(g => {
    const cover = httpsOnly((g.runs.find(r => httpsOnly(r.cover_url)) || {}).cover_url) || httpsOnly(g.item.cover_url);
    const next = g.item !== g.runs[0] ? (editionsOf(all, g.slug).current.find(e => e.starts_at) || null) : null;
    return { ...g, cover, next };
  }).sort((a, b) => last(b).localeCompare(last(a)));
}
// 這張卡能翻的照片：每一場有封面的各一張（最近的在前，各帶自己那一個月），再加計畫自己的封面，
//   再加後台傳的活動照片與專案照片（g.photos）。重複的網址不算第二次。最多 40 張。
export function runPhotos(g, l) {
  const out = [], seen = new Set();
  for (const r of g.runs) { const u = httpsOnly(r.cover_url); if (u && !seen.has(u)) { seen.add(u); out.push({ src: u, when: monthYear(r.starts_at, l) }); } }
  const pc = httpsOnly(g.item.cover_url); if (pc && !seen.has(pc)) { seen.add(pc); out.push({ src: pc, when: "" }); }
  // 後台每一場的「活動照片」與專案自己的照片（2026-12-10：「can upload to event photo」）。畫之前另外問的（loadPhotos），沒問到就沒有。
  //   每一場的照片帶那一場的月份；只屬於專案、不屬於哪一場的照片沒有月份，左下角那一行就空著（不要寫錯的月份）。
  for (const p of g.photos || []) { const u = httpsOnly(p && p.src); if (u && !seen.has(u)) { seen.add(u); out.push({ src: u, when: p.at ? monthYear(p.at, l) : "" }); } }
  return out.slice(0, 40);
}
// 2026-12-10 再改（「how can i click through the photos」）：照片那一疊有兩張以上，就是一顆按鈕，按一下換下一張（最前面那張翻到後面），
//   左下角的月份跟著換。名字與下面那條連結才連到計畫的介紹頁。只有一張或沒有照片的，照片也連到介紹頁。
export function runCardHTML(g, l) {
  const s = R[l], n = g.runs.length, first = n ? taipei(g.runs[n - 1].starts_at) : null, y = first ? first.y : "";
  const photos = runPhotos(g, l), href = `../events/?lang=${l}#${esc(g.slug)}`;
  const layers = Math.max(1, Math.min(Math.max(n, photos.length), 3)), p0 = photos[0];
  const front = p0 ? `<img src="${esc(p0.src)}" alt="" loading="lazy">` : `<i class="tm-run-ph" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 8.5h3l1.6-2.2h6.8L17 8.5h3v10H4z"/><circle cx="12" cy="13.2" r="3.2"/></svg></i>`;
  const stack = Array.from({ length: layers - 1 }, (_, i) => `<span class="tm-run-back b${i + 1}" aria-hidden="true"></span>`).join("");
  const badge = g.next ? `<span class="tm-run-next"><small>${s.next}</small>${esc(monthYear(g.next.starts_at, l))}</span>` : "";
  // 最前面那張寫卡片的月份（那一張有自己的月份就寫它的，沒有就寫最近一次辦的那個月，跟圖上一樣）；翻回第一張的時候寫回這個。
  const label = (p0 && p0.when) || (n ? monthYear(g.runs[0].starts_at, l) : "");
  const inner = `${stack}<span class="tm-run-front">${front}<small>${esc(label)}</small></span>${badge}`;
  const title = pick(g.item, "title", l), sum0 = pick(g.item, "summary", l), sum = sum0.trim() === title.trim() ? "" : sum0;   // 簡介只是把名字再寫一次就不印
  const pic = photos.length > 1
    ? `<button type="button" class="tm-run-pic" data-photos="${esc(JSON.stringify(photos))}" data-first="${esc(label)}" data-i="0" aria-label="${esc(s.flip(title, photos.length))}">${inner}</button>`
    : `<a class="tm-run-pic" href="${href}" tabindex="-1" aria-hidden="true">${inner}</a>`;
  // 2026-12-10：「on the bottom say see photos and learn more」。有照片「See photos and learn more」，沒有照片「Learn more」（不說看照片）。
  const link = photos.length ? s.photos : s.more;
  return `<li>${pic}<a class="tm-run-t" href="${href}"><b>${esc(title)}</b>${sum ? `<span class="tm-run-sum">${esc(sum)}</span>` : ""}`
    + (n ? `<span class="tm-run-n">${esc(n === 1 ? s.once(y) : s.many(n, y))}</span>` : "") + `<u>${link}</u></a></li>`;
}
// 按照片那一疊：換下一張。資料在按鈕的 data-photos，畫的時候放好了，不用再問資料庫。
export function flipRun(btn) {
  let list = []; try { list = JSON.parse(btn.getAttribute("data-photos") || "[]"); } catch (e) { return; }
  if (list.length < 2) return;
  const i = (Number(btn.getAttribute("data-i")) + 1) % list.length, p = list[i];
  const img = btn.querySelector(".tm-run-front img"), when = btn.querySelector(".tm-run-front small");
  if (img) img.src = p.src;
  // 第一張寫卡片的月份；其他張寫自己那一場的月份，只屬於專案的照片空著（不留上一張的月份）。
  if (when) when.textContent = i === 0 ? (btn.getAttribute("data-first") || "") : (p.when || "");
  btn.setAttribute("data-i", String(i));
  btn.classList.remove("flip"); void btn.offsetWidth; btn.classList.add("flip");
}
export function runsHTML(groups, l) {
  return groups && groups.length ? `<h4>${R[l].head}</h4><ul class="tm-runs">${groups.map(g => runCardHTML(g, l)).join("")}</ul>` : "";
}

// 一張卡的相簿：掛在專案底下的就問 public_project_extras（專案自己的照片＋底下每一場的活動照片，跟介紹頁的相簿同一份）；
//   每一場另外問 public_event_extras（records 的舊活動問 public_past_event_extras），照片才知道是哪一場的。問不到、逾時就是空的，卡片照樣畫。
async function rpcJSON(fn, body, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + fn, { method: "POST", body: JSON.stringify(body || {}), signal: ctl.signal,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" } });
    if (!r.ok) throw new Error(fn + " " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
export const photoUrls = x => (x && Array.isArray(x.photos) ? x.photos.map(p => p && p.url).filter(Boolean) : []);
async function loadPhotos(g) {
  const one = async (fn, slug, at) => { try { return photoUrls(await rpcJSON(fn, { p_slug: slug }, 2500)).map(src => ({ src, at })); } catch (e) { return []; } };
  // 每一場各問一次（照片帶那一場的日期），最近的那一場在前。掛在專案底下的，再問專案（專案自己傳的照片在這裡，重複的 runPhotos 會拿掉）。
  const lists = await Promise.all(g.runs.map(r => one(r.records ? "public_past_event_extras" : "public_event_extras", r.slug, r.starts_at)));
  const prog = g.item !== g.runs[0] ? await one("public_project_extras", g.slug, null) : [];
  g.photos = lists.flat().concat(prog);
}

if (typeof document !== "undefined") document.addEventListener("click", e => {
  const b = e.target && e.target.closest && e.target.closest("button.tm-run-pic[data-photos]");
  if (b) flipRun(b);
});
if (typeof document !== "undefined") (async () => {
  if (document.documentElement.hasAttribute("data-past")) return;   // 前幾屆那一頁（?term=）沒有這幾格，見 past.js
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/public_events", { method: "POST", body: "{}", signal: ctl.signal,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" } });
    if (!r.ok) throw new Error("public_events " + r.status);
    const events = await r.json();
    const by = teamProgrammes(events, new Date()), runs = {}; for (const k of HISTORY_TEAMS) runs[k] = runGroups(events, k);
    await Promise.all(Object.values(runs).flat().map(loadPhotos));   // 每一張卡的相簿，一起問，最多等 2.5 秒
    for (const l of ["zh", "en"]) for (const k of TEAMS) {
      const hist = document.querySelector(`.${l} .tm[data-team="${k}"] .tm-history`), hh = runs[k] ? runsHTML(runs[k], l) : "";
      if (hist && hh && HISTORY_TEAMS.includes(k)) { hist.innerHTML = hh; hist.hidden = false; }
      const box = document.querySelector(`.${l} .tm[data-team="${k}"] .tm-live`);
      if (!box || !by[k].length) continue;
      box.innerHTML = `<small>${T[l].head}</small><ul>${by[k].map(e => rowHTML(e, l)).join("")}</ul>`;
      box.hidden = false;
    }
    if (window.btKeepLang) window.btKeepLang();
  } catch (e) {
    console.warn("/team/ 問不到固定計畫的清單，六塊的介紹照舊。", e);
  } finally { clearTimeout(timer); }
})();
