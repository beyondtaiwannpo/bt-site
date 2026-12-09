// /apply/「開放時程」下面那張年曆：把這一屆的活動與計畫畫成一張時間軸。
//
// 2026-12-09 Paul：「那個 yearly calender 要放到 開放時程下面」。這是 /year/ 那一頁原本的時間軸（2026-11-22 做的），/year/ 拿掉之後搬到這裡。
// 橫的是八月到隔年七月，一個 team 一列。有確定日期的寫日期，只知道大概的寫「大約幾月」，連月份都還沒有的排在那一列最後「日期還沒定」。
// 資料是後台「網站上的活動」發布的那幾筆（public_events()），由 ./upcoming.js 問一次、交給這裡畫。排版的判斷全部在 team/src/logic.js。
// 寬螢幕（1200px 以上）畫格子，窄的畫照月份排的清單：兩份都畫，CSS 決定顯示哪一份。這一屆一筆都還沒有就回空字串，那一塊不出現。
import { esc } from "../../events/src/ui.js";
import { TEAMS, TEAM_LABEL, TERM, termIndex, termStart, monthName, taipei, yearPlan, whenLabel, nameOf } from "../../team/src/logic.js";

const T = {
  zh: { open: "開放報名中", past: "已結束", loose: "日期還沒定", team: "Team", now: "現在", term: (a, b) => `${a} 年 8 月到 ${b} 年 7 月`, none: "這個月還沒有排東西。" },
  en: { open: "Open now", past: "Done", loose: "Date to be confirmed", team: "Team", now: "Now", term: (a, b) => `August ${a} to July ${b}`, none: "Nothing planned for this month yet." },
};

// 一筆畫成一顆。點了到那一場的頁（/events/#代號），報名按鈕在那裡。
function chip(it, l, withTeam) {
  const s = T[l], n = nameOf(it, l), when = whenLabel(it, l === "en");
  const tag = it.state === "open" ? `<span class="yr-tag on">${s.open}</span>` : it.state === "past" ? `<span class="yr-tag">${s.past}</span>` : "";
  return `<a class="yr-chip is-${it.state}" href="../events/?lang=${l}#${esc(it.slug)}">` +
    (withTeam ? `<span class="yr-team">${esc(TEAM_LABEL[it.team_key])}</span>` : "") +
    `<b>${esc(n.main)}</b>${n.sub ? `<span class="yr-sub">${esc(n.sub)}</span>` : ""}` +
    `<span class="yr-when">${esc(when)}</span>${tag}</a>`;
}

// 寬螢幕的格子。2026-12-09 深夜重畫（Paul：「overseas unpacked 她怎麼會橫跨到 3 月呢」）：
// 以前每一場是一個往右佔三格的框，看起來像辦了三個月。現在月份那一格只放一顆寫日期的膠囊（剛好一格寬），名字與狀態寫在旁邊、沒有框。
// 一場一行：四月以前名字在膠囊右邊（那一行從它的月份佔到七月），四月以後右邊沒位置，名字在左邊（那一行從八月佔到它的月份）。
// 日期還沒定的放在左邊 team 的名字底下，不佔月份那一邊。
const LEFT_FROM = 8;                       // TERM 裡第幾個月開始把名字寫在左邊（8 是四月）
function eventRow(it, l) {
  const s = T[l], n = nameOf(it, l), i = termIndex(it.month), left = i >= LEFT_FROM;
  const tag = it.state === "open" ? `<em>${s.open}</em>` : it.state === "past" ? `<em>${s.past}</em>` : "";
  return `<div class="yr-ev is-${it.state}${left ? " is-left" : ""}" style="grid-column:${left ? `1 / ${i + 2}` : `${i + 1} / -1`}">` +
    `<a href="../events/?lang=${l}#${esc(it.slug)}"><span class="yr-pin">${esc(whenLabel(it, l === "en"))}</span>` +
    `<span class="yr-lab"><b>${esc(n.main)}${tag}</b>${n.sub ? `<small>${esc(n.sub)}</small>` : ""}</span></a></div>`;
}
function gridHTML(plan, l, nowM) {
  const s = T[l], en = l === "en";
  const head = TERM.map(m => `<span class="${m === nowM ? "is-now" : ""}"><i>${monthName(m, en)}</i></span>`).join("");
  const rows = TEAMS.map(k => {
    const t = plan.teams[k];
    const loose = t.loose.length ? `<div class="yr-tbc"><span>${s.loose}</span>${t.loose.map(it => `<a href="../events/?lang=${l}#${esc(it.slug)}">${esc(nameOf(it, l).main)}</a>`).join("")}</div>` : "";
    return `<div class="yr-row"><div class="yr-name"><h3>${esc(TEAM_LABEL[k])}</h3>${loose}</div><div class="yr-lane"><div class="yr-track">${t.placed.map(it => eventRow(it, l)).join("")}</div></div></div>`;
  }).join("");
  return `<div class="yr" style="--now:${termIndex(nowM)}"><div class="yr-row yr-head"><div class="yr-name"><h3>${s.team}</h3></div><div class="yr-lane"><div class="yr-months">${head}</div></div></div>${rows}</div>`;
}

function listHTML(plan, l, nowM) {
  const s = T[l], en = l === "en";
  const months = TERM.filter(m => plan.months[m].length || m === nowM).map(m =>
    `<section class="yr-m${m === nowM ? " is-now" : ""}"><h3>${monthName(m, en)}${m === nowM ? `<span>${s.now}</span>` : ""}</h3>` +
    (plan.months[m].length ? plan.months[m].map(it => chip(it, l, true)).join("") : `<p class="yr-none">${s.none}</p>`) + `</section>`).join("");
  const loose = plan.loose.length ? `<section class="yr-m"><h3>${s.loose}</h3>${plan.loose.map(it => chip(it, l, true)).join("")}</section>` : "";
  return `<div class="yr-list">${months}${loose}</div>`;
}

// 整張年曆的 HTML（l 是 "zh" 或 "en"）。這一屆一筆都還沒有回空字串。
export function yearHTML(events, l, now) {
  const t = now || new Date(), plan = yearPlan(events, t); if (!plan.count) return "";
  const nowM = taipei(t).m, y = termStart(t);
  return `<p class="yr-term">${T[l].term(y, y + 1)}</p>` + gridHTML(plan, l, nowM) + listHTML(plan, l, nowM);
}
