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
import { TEAMS, teamProgrammes, whenLabel, teamKey, taipei } from "./logic.js";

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
const H = {
  zh: { head: "過往活動" },
  en: { head: "Past events" },
};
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
export function historyCardHTML(e, l) {
  const cover = typeof e.cover_url === "string" && /^https:\/\//.test(e.cover_url) ? `<img src="${esc(e.cover_url)}" alt="" loading="lazy">` : "";
  const place = typeof e.place === "string" ? e.place.trim() : "";
  return `<li><a href="../events/?lang=${l}#${esc(e.slug)}">${cover}<span class="tm-h-t"><small>${esc(historyDate(e, l))}</small><b>${esc(pick(e, "title", l))}</b>${place ? `<span>${esc(place)}</span>` : ""}</span></a></li>`;
}
export function historyHTML(list, l) {
  return list && list.length ? `<h4>${H[l].head}</h4><ul class="tm-h-list">${list.map(e => historyCardHTML(e, l)).join("")}</ul>` : "";
}

if (typeof document !== "undefined") (async () => {
  if (document.documentElement.hasAttribute("data-past")) return;   // 前幾屆那一頁（?term=）沒有這幾格，見 past.js
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/public_events", { method: "POST", body: "{}", signal: ctl.signal,
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" } });
    if (!r.ok) throw new Error("public_events " + r.status);
    const events = await r.json();
    const by = teamProgrammes(events, new Date()), past = teamHistory(events);
    for (const l of ["zh", "en"]) for (const k of TEAMS) {
      const hist = document.querySelector(`.${l} .tm[data-team="${k}"] .tm-history`), hh = historyHTML(past[k], l);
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
