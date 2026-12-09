// /apply/「開放時程」下面那張年曆：把這一屆的活動與計畫畫成一張時間軸。
//
// 2026-12-09 Paul：「那個 yearly calender 要放到 開放時程下面」。這是 /year/ 那一頁原本的時間軸（2026-11-22 做的），/year/ 拿掉之後搬到這裡。
// 橫的是八月到隔年七月。寬螢幕是一張格子：一個專案一列，哪個月有就在那一格一顆點（2026-12-09 照合作提案簡報「2026 活動計畫」那一頁重畫，之前是一個 team 一列）。
// 窄螢幕是照月份排的清單：有確定日期的寫日期，只知道大概的寫「大約幾月」，連月份都還沒有的排在最後「日期還沒定」。
// 資料是後台「網站上的活動」發布的那幾筆（public_events()），由 ./upcoming.js 問一次、交給這裡畫。排版的判斷全部在 team/src/logic.js。
// 寬螢幕（760px 以上）畫格子，窄的畫照月份排的清單：兩份都畫，CSS 決定顯示哪一份。這一屆一筆都還沒有就回空字串，那一塊不出現。
import { esc } from "../../events/src/ui.js";
import { TEAM_LABEL, TERM, termIndex, termStart, monthName, fmtDay, taipei, yearPlan, projectRows, whenLabel, nameOf } from "../../team/src/logic.js";

const T = {
  zh: { open: "開放報名中", past: "已結束", upcoming: "還沒到", loose: "日期還沒定", project: "專案", nomonth: "月份還沒定", now: "現在", term: (a, b) => `${a} 年 8 月到 ${b} 年 7 月`, none: "這個月還沒有排東西。" },
  en: { open: "Open now", past: "Done", upcoming: "Coming up", loose: "Date to be confirmed", project: "Project", nomonth: "Month to be confirmed", now: "Now", term: (a, b) => `August ${a} to July ${b}`, none: "Nothing planned for this month yet." },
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

// 寬螢幕的格子。2026-12-09 再重畫一次（Paul 給了合作提案簡報「2026 活動計畫」那一頁：「我要的其實那個有點像 yearly calendar 的樣子，其實就跟這個很像」）：
// 一個專案一列（不是一個 team 一列），右邊十二格月份，哪個月有就在那一格畫一顆點。月份上面兩條學期：Fall Term（八月到一月）、Spring Term（二月到七月）。
// 點的顏色講狀態：開放報名中橘色、還沒到深藍、結束的淡。有確定日期的那一顆底下寫日期，點了到那一場；沒有日期的點連到專案那一頁。
// 一個月份都還沒勾的專案照樣一列，名字底下寫「月份還沒定」。哪個專案哪幾個月有點，是 team/src/logic.js 的 projectRows() 算的。
const short = (v, en) => { const t = taipei(v); return !t ? "" : en ? fmtDay(v, true) : `${t.m}/${t.d}`; };
function dot(d, l) {
  const s = T[l], en = l === "en", n = nameOf(d.item, l);
  const when = d.dated ? fmtDay(d.item.starts_at, en) : monthName(d.month, en);
  const state = d.state === "open" ? s.open : d.state === "past" ? s.past : s.upcoming;
  const label = [n.main, when, state].join(en ? ", " : "，");
  return `<a class="yr-dot is-${d.state}" href="../events/?lang=${l}#${esc(d.slug)}" title="${esc(label)}" aria-label="${esc(label)}"><i></i>` +
    (d.dated ? `<small>${esc(short(d.item.starts_at, en))}</small>` : "") + `</a>`;
}
function gridHTML(plan, l, nowM) {
  const s = T[l], en = l === "en";
  const head = TERM.map(m => `<span class="${m === nowM ? "is-now" : ""}"><i>${monthName(m, en)}</i></span>`).join("");
  const rows = plan.rows.map(r => {
    const cells = TERM.map(m => `<span class="yr-cell">${r.dots.filter(d => d.month === m).map(d => dot(d, l)).join("")}</span>`).join("");
    return `<div class="yr-row"><div class="yr-name"><span class="yr-team">${esc(TEAM_LABEL[r.team_key])}</span>` +
      `<h3><a href="../events/?lang=${l}#${esc(r.slug)}">${esc(nameOf(r, l).main)}</a></h3>${r.dots.length ? "" : `<p class="yr-tbc">${s.nomonth}</p>`}</div>` +
      `<div class="yr-cells">${cells}</div></div>`;
  }).join("");
  return `<div class="yr" style="--now:${termIndex(nowM)}">` +
    `<div class="yr-row yr-terms"><div class="yr-name"></div><div class="yr-cells"><span>Fall Term</span><span>Spring Term</span></div></div>` +
    `<div class="yr-row yr-head"><div class="yr-name"><h3>${s.project}</h3></div><div class="yr-cells yr-months">${head}</div></div>${rows}` +
    `<p class="yr-key"><span class="is-open"><i></i>${s.open}</span><span class="is-upcoming"><i></i>${s.upcoming}</span><span class="is-past"><i></i>${s.past}</span></p></div>`;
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
  const t = now || new Date(), plan = yearPlan(events, t), grid = projectRows(events, t); if (!plan.count && !grid.count) return "";
  const nowM = taipei(t).m, y = termStart(t);
  return `<p class="yr-term">${T[l].term(y, y + 1)}</p>` + gridHTML(grid, l, nowM) + listHTML(plan, l, nowM);
}
