// /events/ 的畫面（2026-11-01 活動上架批 3）。純函式：吃 public_events() 回的列，吐 HTML。
// 兩種語言都畫（.zh 與 .en 各一塊），頁面上的語言切換只是顯示其中一塊，跟團隊頁同一個做法。
// 不載 supabase-js：資料是 main.js 用 fetch 打 public_events() 拿的。
export const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const T = {
  zh: { past: "過去的活動", upcoming: "近期活動", none: "現在沒有公開的活動。", signup: "報名", full: "額滿", closed: "報名已截止", ended: "已結束",
        opens: d => `${d} 開放報名`, cap: (n, c) => c ? `${n} / ${c} 人` : `${n} 人報名`, login: "報名要先登入，一分鐘。", back: "現正開放", notFound: "找不到這場活動。", place: "地點", map: "在 Google 地圖上看", when: "時間", around: m => `大約 ${m} 月`, tbc: "日期還沒定", by: t => `${t.replace(/\s*Team$/i, "")} 主辦`,
        speakers: "講者", types: "報名類型", left: n => `還有 ${n} 個名額`,
        register: "立即報名", deadline: d => `報名到 ${d} 截止`, cal: "加入行事曆", gcal: "Google 日曆", apple: "Apple 行事曆", outlook: "Outlook", mapTitle: "地點的地圖",
        photos: "活動照片", prev: "看前面的照片", next: "看後面的照片",
        starts: "開始", noTime: "時間還沒定", tw: "台灣時間", view: "看這場活動", opensShort: d => `${d} 開放報名`,
        spMore: "看他的經歷", spClose: "關上", spStory: "他的故事",
        tkDate: "日期", tkTime: "時間", seats: "名額", more: n => `還有 ${n} 場活動，看全部`,
        prog: "計畫介紹", nextEd: "下一場", held: "已經辦過", heldN: n => `${n} 場`, progWhen: "什麼時候", progNow: "這一屆的活動", thisYear: "這一屆", pastEd: "歷屆", seeEdition: "看這一場", edTbc: "這一屆的時間還沒定。", usually: m => `通常在 ${m} 月`, partOf: n => `這是「${n}」的其中一屆，看計畫介紹` },
  en: { past: "Past events", upcoming: "Upcoming", none: "No public events right now.", signup: "Sign up", full: "Full", closed: "Sign-up closed", ended: "Ended",
        opens: d => `Sign-up opens ${d}`, cap: (n, c) => c ? `${n} / ${c} signed up` : `${n} signed up`, login: "Signing up takes a one-minute login.", back: "Open now", notFound: "Event not found.", place: "Place", map: "Open in Google Maps", when: "When", around: m => `Around ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]}`, tbc: "Date to be confirmed", by: t => `Hosted by ${t.replace(/\s*Team$/i, "")}`,
        speakers: "Speakers", types: "Sign-up types", left: n => `${n} ${n === 1 ? "place" : "places"} left`,
        register: "Register now", deadline: d => `Sign-up closes ${d}`, cal: "Add to calendar", gcal: "Google Calendar", apple: "Apple Calendar", outlook: "Outlook", mapTitle: "Map of the place",
        photos: "Photos", prev: "Previous photos", next: "Next photos",
        starts: "Starts", noTime: "Time to be confirmed", tw: "Taiwan time", view: "View event", opensShort: d => `Opens ${d}`,
        spMore: "Read their story", spClose: "Close", spStory: "Their story",
        tkDate: "Date", tkTime: "Time", seats: "Seats", more: n => `${n} more ${n === 1 ? "event" : "events"} coming up. See all`,
        prog: "Programme", nextEd: "Next", held: "Held so far", heldN: n => `${n} ${n === 1 ? "edition" : "editions"}`, progWhen: "When", progNow: "Events this year", thisYear: "This year", pastEd: "Past editions", seeEdition: "View this edition", edTbc: "This year's date is not set yet.", usually: (m, around) => `Usually ${around.charAt(0).toLowerCase()}${around.slice(1)}`, partOf: n => `One edition of ${n}. About the programme` },
};
export const pick = (e, k, l) => (l === "zh" ? (e[k + "_zh"] || e[k + "_en"]) : (e[k + "_en"] || e[k + "_zh"])) || "";
// 日期印成「2027-01-20（三）10:00」這種，兩個語言一樣（數字最不會翻錯）。
export function fmtWhen(starts, ends, l) {
  if (!starts) return "";
  const a = new Date(starts), b = ends ? new Date(ends) : null;
  const d = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const t = x => `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`;
  // 只知道哪一天、還不知道幾點的，後台存的是台灣的半夜十二點（例如 2027-01-03 00:00）。那種只印日期，印「00:00」會讓人以為半夜開始。
  if (!b && new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(a) === "00:00")
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(a);
  if (!b) return `${d(a)} ${t(a)}`;
  return d(a) === d(b) ? `${d(a)} ${t(a)}–${t(b)}` : `${d(a)} – ${d(b)}`;
}
// 報名那一行的狀態：沒有表單就不印；過了就「已結束」；滿了「額滿」；開放中「報名」；還沒開「X 開放」；關了「截止」。
export function signupState(e) {
  if (!e.form_id) return "none";
  if (e.is_past) return "ended";
  if (e.is_full) return "full";
  if (e.signup_open) return "open";
  if (e.signup_opens_at && new Date(e.signup_opens_at) > new Date()) return "soon";
  return "closed";
}
// 名字：這一屆有自己的名字（後台「這一屆叫什麼」，例如寒假探索營這一屆叫 Overseas Unpacked）就用它當大字，計畫本來的名字放在旁邊當說明。
// 跟「這一年」那一頁同一個規則（year/src/logic.js 的 nameOf）。那一格是 2026-12-31-programmes.sql 加的，沒有就照舊只有標題。
export function names(e, l) {
  const edition = pick(e, "edition", l), title = pick(e, "title", l);
  return edition && edition !== title ? { main: edition, sub: title } : { main: title, sub: "" };
}
// 什麼時候：有日期照舊；沒有日期的計畫寫「大約幾月」，連月份都沒有就說還沒定，不留一格空的。
export function whenText(e, l) {
  const w = fmtWhen(e.starts_at, e.ends_at, l); if (w) return w;
  return aroundText(usualMonths(e), l) || T[l].tbc;
}
// 通常在哪幾個月（2027-02-24-project-photos-months-delete.sql：專案可以勾好幾個）。只留 1 到 12、不重複，照一屆的順序排（八月到隔年七月）。
// 資料庫還沒回 usual_months 的時候看舊的 usual_month。跟 team/src/logic.js 的 usualMonths 同一個算法（這一頁不 import 那一支）。
const TERM_ORDER = [8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7];
export function usualMonths(e) {
  const raw = e && Array.isArray(e.usual_months) && e.usual_months.length ? e.usual_months : [e && e.usual_month];
  const out = [];
  for (const x of raw) { const m = Number(x); if (m >= 1 && m <= 12 && !out.includes(m)) out.push(m); }
  return out.sort((a, b) => TERM_ORDER.indexOf(a) - TERM_ORDER.indexOf(b));
}
// 「大約 1 月、6 月」／「Around January and June」。沒有月份回空字串。
export function aroundText(months, l) {
  const ms = months || [];
  if (!ms.length) return "";
  if (ms.length === 1) return T[l].around(ms[0]);
  if (l === "zh") return `大約 ${ms.join("、")} 月`;
  const names = ms.map(m => T.en.around(m).replace(/^Around /, ""));
  return `Around ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
export function split(events) {
  const now = new Date(), yearAgo = new Date(now.getTime() - 365 * 86400000);
  const list = events || [];
  return {
    // 沒有日期的是「計畫」（只知道大概幾月，見 year/src/logic.js），它們排在「這一年」與「團隊」，不排進有日期的近期活動。
    upcoming: list.filter(e => !e.is_past && e.starts_at).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)),
    past: list.filter(e => e.is_past && new Date(e.ends_at || e.starts_at) >= yearAgo).sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at)),
  };
}
// ── 活動的卡片是一張機票（2026-11-24；2026-11-25 照 Marketing Director 的意見重排）─────────
// Paul 拿一張演唱會售票頁的截圖當參考：「I like the style, especially the airplane air ticket thing… I want each event boxes looking like this…
// obviously our colour」。隔天 Marketing Director 說這張卡看起來怪、字體不對，給了兩張登機證當參考，Paul：「change the font to inter or make it
// look aligned」。所以現在整張卡只有一種字（內文那一套 Inter，中文走系統的黑體，名字也是），每一塊的左邊對齊同一條線。
// 一張卡兩塊，中間是撕線：上面那一塊由上到下是一行抬頭（Beyond Taiwan 加主辦的 team，底下一條橘線；只寫 team 的名字，前面再加「Hosted by」手機上會被切掉）、封面（留邊，沒有封面就用日期當海報）、名字；
// 撕線下面是票根：日期、時間、地點、名額最多四格（小字是欄位名，大字是內容，像登機證上的 FLIGHT、GATE、SEAT；沒填地點或不限名額的那一格不畫），最下面一條條碼加一句話（現在報得了名是橘色的「立即報名」）。
// 整張卡是一條連結，點哪裡都到那一場活動的頁，報名的按鈕在那一頁。
// /events/ 的清單與 /apply/ 的近期活動用小張的；首頁只放一張大的（feat，見最下面的 homeCardsHTML），寬的時候票根在右邊。
// 樣式三頁各一份（.ev-card 那一段），要改三份一起改，test/events-public.test.mjs 守著三份一樣；大張多出來的樣式只有首頁有。
// 時間一律是台灣時間（跟一場活動那一頁同一個規則）。純函式。
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const valid = v => !!v && !isNaN(new Date(v));
// 票上的日期。中文「2027.01.03（日）」，英文「SUN JAN 3 · 2027」；跨天的印頭尾兩天；沒有日期照 whenText（大約幾月、日期還沒定）。
export function ticketDate(e, l) {
  if (!e || !valid(e.starts_at)) return whenText({ ...(e || {}), starts_at: null }, l);
  const a = tpe(new Date(e.starts_at)), b = valid(e.ends_at) ? tpe(new Date(e.ends_at)) : null;
  const multi = b && !(a.y === b.y && a.m === b.m && a.d === b.d);
  if (l === "zh") return multi ? `${a.y}.${a.m}.${a.d} – ${a.y === b.y ? "" : b.y + "."}${b.m}.${b.d}` : `${a.y}.${a.m}.${a.d}（${WD_ZH[a.wd]}）`;
  const md = p => `${MON[+p.m - 1]} ${+p.d}`;
  if (!multi) return `${a.wd.toUpperCase()} ${md(a)} · ${a.y}`;
  return `${md(a)} – ${a.m === b.m && a.y === b.y ? +b.d : md(b)} · ${b.y}`;
}
// 票根上的幾點開始（台灣時間）。只知道哪一天、還不知道幾點的回空字串。
export function ticketTime(e) {
  if (!e || !valid(e.starts_at) || dateOnly(e.starts_at, e.ends_at)) return "";
  const a = tpe(new Date(e.starts_at)); return `${a.hh}:${a.mm}`;
}
// 票根「時間」那一格：同一天有結束時間就印「09:00 – 17:00」，不然只印開始；不知道幾點回空字串。
export function ticketHours(e) {
  const t = ticketTime(e); if (!t || !valid(e.ends_at)) return t;
  const a = tpe(new Date(e.starts_at)), b = tpe(new Date(e.ends_at)), end = `${b.hh}:${b.mm}`;
  return a.y === b.y && a.m === b.m && a.d === b.d && end !== t ? `${t} – ${end}` : t;
}
// 最下面那一條寫什麼、什麼顏色。on：橘色（現在報得了名）；off：淡的（額滿、截止、結束）；其他是深藍。
export function ticketAction(e, l) {
  const s = T[l], st = signupState(e);
  if (st === "open") return { cls: "on", text: s.register };
  if (st === "full") return { cls: "off", text: s.full };
  if (st === "closed") return { cls: "off", text: s.closed };
  if (st === "ended") return { cls: "off", text: s.ended };
  if (st === "soon") { const o = tpe(new Date(e.signup_opens_at)); return { cls: "", text: s.opensShort(`${o.m}.${o.d}`) }; }
  return { cls: e.is_past ? "off" : "", text: s.view };
}
// 沒有封面的時候，海報那一塊是日期：小字是星期與年，大字是月與日。沒有日期就只有深藍的一塊。
function posterHTML(e, l) {
  if (!valid(e.starts_at)) return `<span class="ev-noimg"></span>`;
  const a = tpe(new Date(e.starts_at));
  const small = l === "zh" ? `${a.y}（${WD_ZH[a.wd]}）` : `${a.wd} · ${a.y}`, big = l === "zh" ? `${a.m}.${a.d}` : `${MON[+a.m - 1]} ${a.d}`;
  return `<span class="ev-noimg"><span class="tk-big"><i>${esc(small)}</i>${esc(big)}</span></span>`;
}
// 抬頭那一架飛機（機頭朝右）。只是裝飾，讀螢幕的人聽不到。
const PLANE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 12c0 .8-.7 1.5-1.5 1.5H15l-5 8H8l2.5-8H5l-1.5 2H2l1-3.5L2 8.5h1.5l1.5 2h5.5L8 2.5h2l5 8h5.5c.8 0 1.5.7 1.5 1.5z"/></svg>`;
// 封面連結壞掉（team 貼錯、Drive 權限沒開）：卡片換成跟「沒有封面」一樣的色塊，不留破圖的圖示；一場活動的頁把那一塊整個拿掉，不留空位。
const NOIMG = "this.outerHTML='<span class=&quot;ev-noimg&quot;></span>'";
// feat：首頁那一張大的。字與順序一模一樣，只多一個 class，樣子差在哪裡都寫在首頁的樣式裡。
export function cardHTML(e, l, base, feat) {
  const s = T[l], n = names(e, l), hours = ticketHours(e), act = ticketAction(e, l), sum = pick(e, "summary", l);
  const f = (label, value, note) => `<span class="tk-f"><i>${label}</i><b>${esc(value)}</b>${note ? `<em>${note}</em>` : ""}</span>`;
  return `<a class="ev-card${feat ? " feat" : ""}" href="${esc(base || "")}#${esc(e.slug)}" data-l="${l === "zh" ? "zh" : "en"}">
    <span class="tk-top">
      <span class="tk-head"><span class="tk-brand">${PLANE}Beyond Taiwan</span>${e.team ? `<span class="tk-by">${esc(e.team)}</span>` : ""}</span>
      ${e.cover_url ? `<img src="${esc(e.cover_url)}" alt="" loading="lazy" onerror="${NOIMG}">` : posterHTML(e, l)}
      <span class="ev-body"><b>${esc(n.main)}</b>${n.sub ? `<span class="ev-when">${esc(n.sub)}</span>` : ""}${sum ? `<span class="ev-sum">${esc(sum)}</span>` : ""}</span>
    </span>
    <span class="tk-stub">
      <span class="tk-fields">${f(s.tkDate, ticketDate(e, l))}${valid(e.starts_at) ? f(s.tkTime, hours || s.noTime, hours ? s.tw : "") : ""}${e.place ? f(s.place, e.place) : ""}${e.capacity > 0 ? f(s.seats, e.capacity) : ""}</span>
      <span class="tk-go${act.cls ? " " + act.cls : ""}"><span class="tk-bars" aria-hidden="true"></span><span class="tk-go-t">${esc(act.text)}</span><span class="tk-arrow" aria-hidden="true">→</span></span>
    </span>
  </a>`;
}
export function listHTML(events, l) {
  const s = T[l], { upcoming, past } = split(events);
  const sec = (title, es) => `<section class="sec sec-cards"><div class="sec-in"><h2>${title}</h2><div class="body">${es.length ? `<div class="ev-cards">${es.map(e => cardHTML(e, l, "./")).join("")}</div>` : `<p>${s.none}</p>`}</div></div></section>`;
  return sec(s.upcoming, upcoming) + (past.length ? sec(s.past, past) : "");
}
// ── 說明的排版 ─────────────────────────────────────────────────────────
// 後台打的是純文字，這裡認下面幾種寫法，其他都是純文字（沒有連結、沒有圖、沒有別的標籤）：
//   整行的：一行開頭「## 」是大標題（h3）、「### 」是小標題（h4）、「- 」是清單（連續幾行是同一份）、「> 」是引言（連續幾行是同一段）。
//           空一行是新的一段，單一個換行還是換行。
//   一行裡面的：**粗體**、==橘色螢光==、{{綠色螢光}}、[[藍底橘字]]。可以包在一起（例如 ==**重點**==），標題、清單、引言裡也都能用。
// 記號挑的是平常寫中文或英文不會連著打出來的：兩個等號、兩個大括號、兩個中括號。單一個的（a = b、[註]、{x}）不會被當成記號。
// 2026-11-23 Paul：「I need the text to be bold, highlight, or in different colors」。品牌色裡在米白底上讀得清楚的字色只有深藍（內文本來就是），
// 所以「不同顏色的字」做成深藍底配橘色字；橘色與綠色太淺，只拿來當螢光的底色，不當字色。
// **每一段字都先 esc() 再加標籤**，所以說明裡就算打了 <script> 或任何 HTML，印出來也只是字。純函式，test/event-page.test.mjs 有測。
// ⚠ 後台的預覽有一份一樣的（admin/src/ui.js 的 evRichText，資料夾之間不互相 import）。這裡改了那邊要跟著改，測試拿同一批字餵兩份、要一模一樣。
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

// ── 時間（台灣時間，帶星期）─────────────────────────────────────────────
// 一場活動那一頁右邊那張卡與行事曆用的。活動在台灣辦，所以不管看的人在哪裡，印的都是台灣時間，後面寫明是台灣時間。
const TPE = "Asia/Taipei";
const WD_ZH = { Sun: "日", Mon: "一", Tue: "二", Wed: "三", Thu: "四", Fri: "五", Sat: "六" };
function tpe(d) {
  const p = {};
  for (const x of new Intl.DateTimeFormat("en-GB", { timeZone: TPE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(d)) p[x.type] = x.value;
  return { y: p.year, m: p.month, d: p.day, hh: p.hour, mm: p.minute, wd: p.weekday };
}
// 只知道哪一天、還不知道幾點：後台存的是台灣的半夜十二點、沒有結束時間（跟 fmtWhen 同一條規則）。
export function dateOnly(starts, ends) {
  if (!starts || ends) return false;
  const p = tpe(new Date(starts));
  return p.hh === "00" && p.mm === "00";
}
// 一個時間點印成「2027.01.03（日）09:00」；noTime 只印日期。
export function stampText(v, l, noTime) {
  const d = new Date(v); if (!v || isNaN(d)) return "";
  const p = tpe(d), day = l === "zh" ? `${p.y}.${p.m}.${p.d}（${WD_ZH[p.wd]}）` : `${p.y}.${p.m}.${p.d} (${p.wd})`;
  return noTime ? day : `${day}${l === "zh" ? "" : " "}${p.hh}:${p.mm}`;
}
// 卡片上「時間」那一格：有日期印日期、星期、幾點到幾點（台灣時間）；只知道哪一天就只印日期與星期；沒有日期照 whenText（大約幾月、日期還沒定）。
export function whenLong(e, l) {
  if (!e || !e.starts_at || isNaN(new Date(e.starts_at))) return whenText({ ...(e || {}), starts_at: null }, l);
  if (dateOnly(e.starts_at, e.ends_at)) return stampText(e.starts_at, l, true);
  const tz = l === "zh" ? "（台灣時間）" : " (Taiwan time, GMT+8)";
  const a = tpe(new Date(e.starts_at)), b = e.ends_at && !isNaN(new Date(e.ends_at)) ? tpe(new Date(e.ends_at)) : null;
  if (!b) return stampText(e.starts_at, l) + tz;
  const same = a.y === b.y && a.m === b.m && a.d === b.d;
  return `${stampText(e.starts_at, l)} - ${same ? `${b.hh}:${b.mm}` : stampText(e.ends_at, l)}${tz}`;
}

// ── 專案介紹的區塊（2026-12-09，2027-02-25-project-blocks.sql）──
// Paul 給了合作提案簡報上探索營那兩頁：「這個是 College bootcamp 的介紹 可以做的這麼好看嗎？」「每一個 project 它的形式都不一樣」。
// 所以專案的介紹除了簡介與說明，還可以在後台排一排區塊，每個專案自己決定放哪幾種、排什麼順序。五種：
//   text 一段文字、cards 並排的小卡、stats 幾個大數字、features 特色（每一項一張圓形的照片）、quotes 引言。
// 有區塊的專案頁，說明以下那一段改成整頁寬（.ev-grid.wide）：右邊那張「什麼時候」的小卡只陪著標題與封面，小卡與數字才排得開。
// 每一格字都有中英兩份，這一種語言沒寫就用另一種。整個區塊沒有內容就不畫。內文吃跟說明一樣的寫法（richText：- 開頭是清單、**粗體**）。
// ⚠ 五種的名字跟資料庫的 project_blocks_problem() 與後台的 PJ_BLOCK_TYPES 是同一份，三邊要一起改，測試會比。
export const BLOCK_TYPES = ["text", "cards", "stats", "features", "quotes"];
export function blocksHTML(blocks, l) {
  const t = (o, k) => String(pick(o || {}, k, l) || "").trim();
  const items = b => (Array.isArray(b.items) ? b.items : []).filter(it => it && typeof it === "object");
  const out = [];
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b || typeof b !== "object" || !BLOCK_TYPES.includes(b.type)) continue;
    const title = t(b, "title"); let inner = "";
    if (b.type === "text") { const body = t(b, "body"); inner = body ? `<div class="ev-text">${richText(body)}</div>` : ""; }
    else if (b.type === "cards") {
      const li = items(b).map(it => { const h = t(it, "title"), body = t(it, "body");
        return h || body ? `<li>${h ? `<h4>${esc(h)}</h4>` : ""}${body ? `<div class="pb-body">${richText(body)}</div>` : ""}</li>` : ""; }).join("");
      inner = li ? `<ul class="pb-cards">${li}</ul>` : "";
    } else if (b.type === "stats") {
      const li = items(b).map(it => { const num = String(it.num == null ? "" : it.num).trim(), lab = t(it, "label");
        return num ? `<li><b>${esc(num)}</b>${lab ? `<span>${esc(lab)}</span>` : ""}</li>` : ""; }).join("");
      inner = li ? `<ul class="pb-stats">${li}</ul>` : "";
    } else if (b.type === "features") {
      const li = items(b).map(it => { const h = t(it, "title"), body = t(it, "body"), ph = /^https:\/\//.test(String(it.photo || "")) ? String(it.photo) : "";
        return h || body || ph ? `<li>${ph ? `<img src="${esc(ph)}" alt="" loading="lazy" onerror="this.remove()">` : ""}${h ? `<h4>${esc(h)}</h4>` : ""}${body ? `<div class="pb-body">${richText(body)}</div>` : ""}</li>` : ""; }).join("");
      inner = li ? `<ul class="pb-feats">${li}</ul>` : "";
    } else if (b.type === "quotes") {
      const li = items(b).map(it => { const q = t(it, "text"), by = t(it, "by");
        return q ? `<li><blockquote>${q.split(/\n+/).map(x => `<p>${esc(x.trim())}</p>`).join("")}</blockquote>${by ? `<cite>${esc(by)}</cite>` : ""}</li>` : ""; }).join("");
      inner = li ? `<ul class="pb-quotes">${li}</ul>` : "";
    }
    if (!inner && !(b.type === "text" && title)) continue;
    out.push(`<section class="pb is-${b.type}">${title ? `<h3>${esc(title)}</h3>` : ""}${inner}</section>`);
  }
  return out.join("");
}

// ── 加入行事曆 ─────────────────────────────────────────────────────────
// 只有有日期的活動才有（沒有日期的計畫，行事曆上沒有地方放）。兩條路：Google 日曆的連結，與在瀏覽器裡產生的 .ics 檔（Apple、Outlook 都收）。
// 都在瀏覽器裡做，不經過任何伺服器，也不知道誰按了。
// calData：一場活動 → 行事曆要的那幾樣。只知道哪一天的是整天的行程；有時間的用 UTC 的時間點（行事曆會照看的人的時區換算）。
// 沒有結束時間的不亂猜一個長度：結束等於開始（Google 那邊），.ics 不寫 DTEND。url 是這場活動那一頁的網址，放在說明的最後。
export function calData(e, l, url) {
  if (!e || !e.starts_at) return null;
  const start = new Date(e.starts_at); if (isNaN(start)) return null;
  const end = e.ends_at ? new Date(e.ends_at) : null;
  // uid 是這一筆行程在行事曆裡的身分（同一場再加一次會蓋掉舊的，不會變兩筆）。不寫成「代號@網域」：那個樣子像一個信箱，
  // check.sh 有一條在守「除了組織信箱，站上不出現別的信箱」，不要為了這個去放寬它。
  return { uid: `event-${e.slug || "x"}.beyondtaiwannpo.com`, title: names(e, l).main || "Beyond Taiwan", allDay: dateOnly(e.starts_at, e.ends_at), start,
    end: end && !isNaN(end) && end > start ? end : null, place: String(e.place || "").trim(),
    details: [pick(e, "summary", l), url].filter(Boolean).join("\n\n"), url: url || "" };
}
const z2 = n => String(n).padStart(2, "0");
const utcStamp = d => `${d.getUTCFullYear()}${z2(d.getUTCMonth() + 1)}${z2(d.getUTCDate())}T${z2(d.getUTCHours())}${z2(d.getUTCMinutes())}${z2(d.getUTCSeconds())}Z`;
const tpeDay = (d, plus) => { const p = tpe(new Date(d.getTime() + (plus || 0) * 86400000)); return `${p.y}${p.m}${p.d}`; };
// 開始與結束，行事曆的寫法。整天的：台灣那一天與隔天（結束那一天不算在內，行事曆的規矩）。有時間的：UTC。
export function calDates(c) { return c.allDay ? [tpeDay(c.start), tpeDay(c.start, 1)] : [utcStamp(c.start), utcStamp(c.end || c.start)]; }
// Google 日曆的連結。每一格都經過 URLSearchParams 編碼（中文、空白、&、換行都安全）。
export function gcalUrl(c) {
  if (!c) return "";
  const [a, b] = calDates(c), q = new URLSearchParams({ action: "TEMPLATE", text: c.title, dates: `${a}/${b}` });
  if (c.place) q.set("location", c.place);
  if (c.details) q.set("details", c.details);
  return "https://calendar.google.com/calendar/render?" + q.toString();
}
// .ics 的文字要逃脫四樣：反斜線、分號、逗號、換行（RFC 5545）。
export const icsEscape = s => String(s == null ? "" : s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// 一行最多 75 個位元組（中文一個字三個），超過就折行：下一行開頭一個空白。照字切，不會把一個中文字切成兩半。
function icsFold(line) {
  const enc = new TextEncoder(); let out = "", cur = "", n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 75) { out += cur + "\r\n "; cur = ""; n = 1; } cur += ch; n += b; }
  return out + cur;
}
// 整份 .ics。now 是產生的時間（測試會給固定的）。行尾是 CRLF。
export function icsText(c, now) {
  if (!c) return "";
  const [a, b] = calDates(c);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Beyond Taiwan//Events//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${icsEscape(c.uid)}`, `DTSTAMP:${utcStamp(now || new Date())}`,
    c.allDay ? `DTSTART;VALUE=DATE:${a}` : `DTSTART:${a}`,
    c.allDay ? `DTEND;VALUE=DATE:${b}` : (c.end ? `DTEND:${b}` : ""),
    `SUMMARY:${icsEscape(c.title)}`, c.place ? `LOCATION:${icsEscape(c.place)}` : "", c.details ? `DESCRIPTION:${icsEscape(c.details)}` : "",
    c.url ? `URL:${c.url}` : "", "END:VEVENT", "END:VCALENDAR"].filter(Boolean);
  return lines.map(icsFold).join("\r\n") + "\r\n";
}
// 卡片最下面那一段：三條路各一列，各有自己的圖案（2026-12-08 Paul 貼了一張別人的「Add to Calendar」選單：「這裡可以有自己的圖案嗎」）。
// Google 是連結（開新分頁）；Apple 與 Outlook 是按鈕（main.js 聽 data-act="ics"，在瀏覽器裡產生同一份 .ics 檔，兩邊都收）。沒有日期回空字串。
// 圖案是彩色的（2026-12-09 Paul：「這三個不能彩色的嗎？」）。
// 三個都是自己畫的簡化版（四色月曆、紅頂月曆、藍信封；12-09 還有一個四色圖釘，12-10 地圖改回嵌入之後拿掉了），讓人一眼認得是哪一家，不是從那幾家抓來的檔案。只是裝飾，讀螢幕的人聽不到。
// ⚠ 站上只准品牌七色，這一塊是例外：下面兩個哨兵之間的色碼寫死在 check.sh 的 APP_ICON_PALETTE，多一色少一色都會被擋；
// 這幾個顏色也不准出現在這一塊之外。要改圖案的顏色就同時改 check.sh 那一行。
// APP-ICON-PALETTE-BEGIN
const CAL_ICON = {
  g: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" fill="#4285F4"/><path fill="#FBBC04" d="M18 6h3v12h-3z"/><path fill="#34A853" d="M6 18h12v3H6z"/><path fill="#EA4335" d="M18 18h3v0a3 3 0 0 1-3 3z"/><path fill="#FFFFFF" d="M6 6h12v12H6z"/><text x="12" y="15.2" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="8" font-weight="700" fill="#4285F4">31</text></svg>`,
  a: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3.5" fill="#FFFFFF" stroke="#C6C6C6"/><path fill="#FF3B30" d="M7 3.5h10a3.5 3.5 0 0 1 3.5 3.5v2h-17V7A3.5 3.5 0 0 1 7 3.5z"/><text x="12" y="17.6" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="8" font-weight="700" fill="#102A86">17</text></svg>`,
  o: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2.2" fill="#0078D4"/><path d="M4.6 8l7.4 5.3L19.4 8" fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
// APP-ICON-PALETTE-END
export function calendarHTML(e, l, url) {
  const c = calData(e, l, url); if (!c) return "";
  const s = T[l], ics = (icon, label) => `<button type="button" class="ev-cal-a" data-act="ics" data-slug="${esc(e.slug)}" data-l="${l}">${icon}<span>${label}</span></button>`;
  return `<div class="ev-cal"><b>${s.cal}</b><span class="ev-cal-b"><a class="ev-cal-a" href="${esc(gcalUrl(c))}" target="_blank" rel="noopener">${CAL_ICON.g}<span>${s.gcal}</span></a>${ics(CAL_ICON.a, s.apple)}${ics(CAL_ICON.o, s.outlook)}</span></div>`;
}
// ── 一場活動那一頁 ─────────────────────────────────────────────────────
// 講者（2027-01-02-event-speakers-tickets.sql；2026-11-25 重做，2027-01-07-speaker-profiles.sql）。
// Paul：「it says speaker Emily, Yale University. It's not attractive at all. I want people to be able to click it and then see their experience. If they have one」。
// extras.speakers 是 [{ name, subject, school, photo_url, job?, story? }]：資料庫只回後台勾了「放在對外頁」的，照後台排的順序。
//   job   他現在的職稱與單位。只有他本人在個人連結上勾了「BT 可以公開我的名字、照片跟職稱」才有。
//   story 他寫的那六題故事 { highschool, turning, … }，只有他勾了「BT 可以引用我寫的故事」才有，而且只有他有寫的那幾題。
// 一位一張卡：左邊圓的照片，右邊名字、職稱、主題、學校。有故事的那一位整張卡可以點，點了開一格（<dialog>）：照片、名字、六題裡他寫的那幾題。
// （2026-12-08 起那顆「看他的經歷」看不到了：按鈕還在 HTML 裡，樣式把它變成蓋住整張卡的一層，所以鍵盤與螢幕報讀照舊。樣式在 events/index.html。）
// 沒有照片或照片連結壞掉，是一個品牌色的圓加名字的第一個字（照片疊在那個字上面，載不到就自己拿掉）。
// 只印這六樣，物件裡就算多了別的鍵也不會被印出來；故事只認那六題的代號，每一段字都先 esc()。沒有講者、載不到、函式還不在，回空字串。
// 六題的題目跟 profile/src/ui.js 的一樣（資料夾之間不互相 import，各一份；test/event-page.test.mjs 逐題比對）。
export const STORY_KEYS = ["highschool", "turning", "hardest", "decision", "wish17", "first_step"];
export const STORY_Q = {
  highschool: ["高中的你是什麼樣子？那時候想成為什麼樣的人？", "What were you like in high school, and what did you want to become then?"],
  turning:    ["是哪一個轉捩點，讓你走上現在這條路？", "What was the turning point that set you on your current path?"],
  hardest:    ["最難的一刻是什麼？你怎麼走過來的？", "What was the hardest moment, and how did you get through it?"],
  decision:   ["有哪一個決定你會再做一次？哪一個你會改？", "What's one decision you'd make again, and one you'd change?"],
  wish17:     ["你希望 17 歲的時候有人告訴你什麼？", "What do you wish someone had told you at 17?"],
  first_step: ["如果一個台灣學生想走你這條路，他第一步該做什麼？", "If a Taiwanese student wanted your path, what should they do first?"],
};
// 一位講者除了那四樣還有什麼可以給人看：{ job, story: [[代號, 他寫的字]…] }。
export function speakerMore(x) {
  const job = x && typeof x.job === "string" ? x.job.trim() : "";
  const st = x && x.story && typeof x.story === "object" && !Array.isArray(x.story) ? x.story : {};
  return { job, story: STORY_KEYS.filter(k => typeof st[k] === "string" && st[k].trim()).map(k => [k, st[k].trim()]) };
}
// 2027-02-09：講者那一套題目的答案（個人檔案的「講者的題目」分頁；public_event_extras 的 answers：[{ k, q, a }]，q 是他填的時候問的那一句）。
// Paul 2026-12-03：「his profile is going to have a tab that says, speaker questions. Whereas that questions can be shown up on our events page.」
// 那一套的答案排前面；內建六題裡那一套沒問過的接在後面（同一個代號不印兩次）。回 [[題目的 HTML, 答案]…]：資料庫來的題目先 esc()，答案畫的時候再 esc()。
export function speakerQA(x, li) {
  const str = v => (typeof v === "string" ? v.trim() : "");
  const ans = (x && Array.isArray(x.answers) ? x.answers : []).filter(a => a && str(a.q) && str(a.a)).slice(0, 30);
  const seen = new Set(ans.map(a => str(a.k)));
  return ans.map(a => [esc(str(a.q)), str(a.a)]).concat(speakerMore(x).story.filter(([k]) => !seen.has(k)).map(([k, v]) => [STORY_Q[k][li], v]));
}
// 講者的照片收兩種：https 的網址（講者卡、名單），或帳號上的大頭照（設定頁存成 data:image 的 jpeg、png、webp，2026-12-03 起資料庫會回）。
export const SPEAKER_PHOTO_RE = /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/;
export function speakersHTML(extras, l) {
  const sp = ((extras && Array.isArray(extras.speakers) && extras.speakers) || []).filter(x => x && String(x.name || "").trim());
  if (!sp.length) return "";
  const s = T[l === "en" ? "en" : "zh"], li = l === "en" ? 1 : 0;
  const ini = n => (Array.from(String(n).trim())[0] || "").toUpperCase();
  const face = x => `<span class="ev-sp-face"><span aria-hidden="true">${esc(ini(x.name))}</span>${SPEAKER_PHOTO_RE.test(String(x.photo_url || "")) ? `<img src="${esc(x.photo_url)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ""}</span>`;
  const lines = (x, m) => `<b>${esc(String(x.name).trim())}</b>${m.job ? `<span class="ev-sp-job">${esc(m.job)}</span>` : ""}${x.subject ? `<span>${esc(x.subject)}</span>` : ""}${x.school ? `<span class="ev-sp-school">${esc(x.school)}</span>` : ""}`;
  const dlgs = [];
  const card = (x, i) => {
    const m = speakerMore(x), qa = speakerQA(x, li), id = `ev-sp-${l === "en" ? "en" : "zh"}-${i}`;
    if (qa.length) dlgs.push(`<dialog class="ev-sp-dlg" id="${id}" aria-label="${esc(String(x.name).trim())}"><button type="button" class="ev-sp-x" data-act="sp-close" aria-label="${s.spClose}">×</button>
        <div class="ev-sp-dh">${face(x)}<span class="ev-sp-t">${lines(x, m)}</span></div>
        <b class="ev-sp-sh">${s.spStory}</b><dl class="ev-sp-story">${qa.map(([q, v]) => `<dt>${q}</dt><dd>${esc(v).replace(/\r?\n/g, "<br>")}</dd>`).join("")}</dl></dialog>`);
    return `<li${qa.length ? ` class="has-more"` : ""}>${face(x)}<span class="ev-sp-t">${lines(x, m)}${qa.length ? `<button type="button" class="ev-sp-more" data-act="sp-open" data-dlg="${id}">${s.spMore} →</button>` : ""}</span></li>`;
  };
  return `<h3>${s.speakers}</h3><ul class="ev-sp-grid">${sp.map(card).join("")}</ul>${dlgs.join("")}`;
}
// 報名類型（免費的，沒有價錢）。extras.tickets 是 [{ id, name_zh, name_en, note_zh, note_en, capacity, taken, full }]。
// 活動有分類型、而且現在報得了名（signupState 是 open）才畫：一種一列，有名額的寫還有幾個，一種一顆報名按鈕（連到 ../apply/?f=…&ticket=…）；
// 滿了的那一種寫「額滿」、沒有按鈕。其他情況（沒有分類型、還沒開放、活動整場額滿、已結束、載不到）回空字串，卡片上就是一顆「立即報名」或一句現況。
export function ticketsHTML(e, extras, l) {
  const ts = ((extras && Array.isArray(extras.tickets) && extras.tickets) || []).filter(t => t && /^[0-9a-f-]{36}$/i.test(String(t.id || "")) && (t.name_zh || t.name_en));
  if (!ts.length || !e || !e.form_id || signupState(e) !== "open") return "";
  const s = T[l];
  const row = t => {
    const cap = Number(t.capacity) || 0, left = Math.max(0, cap - (Number(t.taken) || 0)), full = t.full === true || (cap > 0 && left === 0);
    return `<li><span class="ev-type-t"><b>${esc(pick(t, "name", l))}</b>${pick(t, "note", l) ? `<span>${esc(pick(t, "note", l))}</span>` : ""}${cap && !full ? `<span class="ev-note">${s.left(left)}</span>` : ""}</span>${
      full ? `<span class="ev-tag">${s.full}</span>` : `<a class="cta" href="../apply/?f=${esc(e.form_id)}&amp;ticket=${esc(t.id)}">${s.signup}</a>`}</li>`;
  };
  return `<b class="ev-card-h">${s.types}</b><ul class="ev-types">${ts.map(row).join("")}</ul>`;
}
// 卡片上報名那一段。現在報得了名：一顆「立即報名」（活動有分類型就換成一種一列），下面一行還有幾個名額與報名到什麼時候，再一行「報名要先登入」。
// 報不了名：一句現況（額滿、已結束、哪一天開放、已截止）。沒有報名表回空字串。
export function signupHTML(e, extras, l) {
  const s = T[l], st = signupState(e);
  if (st === "none") return "";
  if (st !== "open") return `<p class="ev-note"><b>${st === "full" ? s.full : st === "ended" ? s.ended : st === "soon" ? s.opens(fmtWhen(e.signup_opens_at, null, l)) : s.closed}</b>${e.capacity ? `・${s.cap(e.signed_up, e.capacity)}` : ""}</p>`;
  const cap = Number(e.capacity) || 0;
  const facts = [cap > 0 ? s.left(Math.max(0, cap - (Number(e.signed_up) || 0))) : "", e.signup_closes_at ? s.deadline(stampText(e.signup_closes_at, l)) : ""].filter(Boolean);
  return (ticketsHTML(e, extras, l) || `<a class="cta ev-go" href="../apply/?f=${esc(e.form_id)}">${s.register}</a>`)
    + (facts.length ? `<p class="ev-note">${facts.join("・")}</p>` : "") + `<p class="ev-note">${s.login}</p>`;
}
// 活動照片（2027-01-01-event-photos.sql）：橫的一排，往左往右滑。extras.photos 是 [{ url }]，資料庫只回同意勾了的、照後台排的順序。
// 每一張固定 4:3（寬高在 CSS 裡定死，照片還沒載到版面也不會跳）、捲到才載（lazy）、沒有說明文字所以 alt 是空的；某一張連結壞掉就只拿掉那一張。
// 左右兩顆是真的按鈕（有名字、鍵盤按得到），桌機才出現；手機用手滑。那一排自己也能用鍵盤的左右鍵捲（tabindex）。
// 沒有照片、載不到、函式還不在，回空字串。
// /apply/「開放時程」的小卡（2026-12-09）：這個計畫這一屆排了活動的話，卡片上多兩樣。next 是這一屆最近的那一場（沒有就傳 null）。
// 回 { state, status, foot }：state 是報名狀態（open、soon、full，其他是空字串）；status 是右上角那顆的字（中英各一份，沒有就是空字串）；
// foot 是最下面那一行：有日期寫「下一場 日期・地點」，沒有就寫「看計畫介紹」。
export function whenCardBits(next) {
  const st = next ? signupState(next) : "", state = st === "open" || st === "soon" || st === "full" ? st : "";
  const word = { open: ["開放報名中", "Sign-up open"], soon: ["即將開放", "Opening soon"], full: ["額滿", "Full"] }[state];
  const two = (zh, en) => `<span class="zh">${zh}</span><span class="en">${en}</span>`;
  const day = l => (next && valid(next.starts_at) ? stampText(next.starts_at, l, true) : "");
  const place = next && next.place ? esc(next.place) : "";
  const foot = day("zh") ? two(`下一場 ${esc(day("zh"))}${place ? "・" + place : ""}`, `Next: ${esc(day("en"))}${place ? " · " + place : ""}`) : two("看計畫介紹", "About this programme");
  return { state, status: word ? two(word[0], word[1]) : "", foot };
}
// 同一張照片傳了兩次（例如專案的相簿一次、底下的活動一次），網址不一樣，但檔案一樣大。
// keys[i] 是第 i 張的檔案大小（main.js 問來的）；一樣的只留前面那一張，問不到的（空字串）照樣留著。
export function dropSame(photos, keys) {
  const seen = new Set();
  return (Array.isArray(photos) ? photos : []).filter((p, i) => { const k = keys && keys[i]; if (!k) return true; if (seen.has(k)) return false; seen.add(k); return true; });
}
// 一排照片（左右兩顆按鈕加那一排）。活動頁的「活動照片」與專案介紹頁介紹旁邊那一格用同一個。
const okPhotos = extras => ((extras && Array.isArray(extras.photos) && extras.photos) || []).filter(p => p && /^https:\/\//.test(String(p.url || "")));
function stripHTML(ps, l) {
  const s = T[l === "en" ? "en" : "zh"];
  return `<div class="ev-strip"><button type="button" class="ev-strip-b" data-act="strip" data-dir="-1" aria-label="${s.prev}">←</button><ul class="ev-strip-list" tabindex="0" aria-label="${s.photos}">${
    ps.map(p => `<li><img src="${esc(p.url)}" alt="" loading="lazy" decoding="async" onerror="this.closest('li').remove()"></li>`).join("")
  }</ul><button type="button" class="ev-strip-b" data-act="strip" data-dir="1" aria-label="${s.next}">→</button></div>`;
}
export function galleryHTML(extras, l) {
  const ps = okPhotos(extras);
  return ps.length ? `<h3>${T[l === "en" ? "en" : "zh"].photos}</h3>${stripHTML(ps, l)}` : "";
}
// 一場活動那一頁（2026-11-23 重排，Paul 拿 Accupass 的活動頁當樣子）：
//   - 最上面沒有「活動」那一大塊標題，只有一行「← 所有活動」。
//   - 桌機兩欄。左邊：封面、主辦、活動名稱、一句話、照片、說明、講者（2026-11-25 照片從最下面搬到說明上面，Paul：「it's sitting at the bottom of the pages, which is like not doing anything」）。右邊一張卡，往下捲的時候一直在畫面上：
//     主辦、活動名稱、時間（台灣時間、帶星期）、地點、報名（一顆「立即報名」，或一種一列的報名類型，或一句現況）、加入行事曆。
//   - 手機一欄：那張卡接在活動名稱下面；現在報得了名的話，螢幕最下面多一條細細的、固定的「立即報名」。
// x 是 public_event_extras() 回的（講者、報名類型、照片），沒有（null、還沒跑遷移檔）就是沒有那幾塊，其他照畫。
// main.js 會等 x 回來才畫這一頁，所以畫出來之後版面不會再跳。o.url 是這一頁的網址（行事曆的說明裡用）。
// 地點那一行：地點的字。下面一張嵌進來的 Google 地圖（mapEmbedHTML）。
// 2026-12-10 換回嵌入的地圖（幹部貼著 Overseas Unpacked 那一頁的截圖：「embed instead of the button」）。
// 之前的經過：12-08 做過一次「按了才載入」的嵌入地圖，12-09 Paul 改成一顆連出去的按鈕（「地圖拿掉 然後就 這個 icon 然後 Button google 地圖」），
// 12-10 又換成一打開就在的地圖。⚠ 這表示每一個打開活動頁的人都會向 Google 載入那張地圖（Google 看得到這一次造訪），
// 而頁尾寫的是「本網站不使用任何追蹤或廣告工具」：上線前那一句與隱私政策要不要改，是 Paul 的決定。
// 地圖畫哪裡，兩條路，第一條優先：
//   1. 後台「Google 地圖連結」那一格貼的是嵌入碼（Google 地圖「分享」→「嵌入地圖」那一串 <iframe>，後台只留下裡面的
//      https://www.google.com/maps/embed?pb=… 網址）：直接用它，圖釘在後台挑的那個地方，最準。不用 API 鑰匙。
//   2. 貼的是 Google 地圖網址列上那一條地點連結（https://www.google.com/maps/place/名字/@緯度,經度,…/data=…!3d緯度!4d經度…）：
//      從裡面拿名字與座標（!3d!4d 是圖釘本身，優先；沒有才用 /@ 後面那一組，那是畫面中心），用「名字＋座標」嵌，圖釘與資訊卡在那個地方。
//   3. 其他（貼的是分享出來的短網址 maps.app.goo.gl、或沒貼）：用「地點」那幾個字去 Google 地圖找。短網址裡面沒有座標，也嵌不進來。
//      地點寫得越清楚越準，寫「台北車站」出來的就是車站。2026-12-10 Overseas Unpacked 就是這樣，圖釘跑到車站。
// 兩樣都沒有就沒有地圖。連結從 public_event_extras() 來（x.map_url），資料庫只收 Google 地圖的連結（2027-01-05-map-links.sql），這裡印之前再對一次同一條規則。
export const MAP_RE = /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.com(\.tw)?\/maps[/?]|maps\.google\.com(\.tw)?\/)[^\s<>"'`\\]*$/;
export const mapUrl = x => { const u = x && typeof x.map_url === "string" ? x.map_url.trim() : ""; return u && u.length <= 600 && MAP_RE.test(u) ? u : ""; };
export const EMBED_RE = /^https:\/\/www\.google\.com\/maps\/embed\?pb=[^\s<>"'`\\&]+$/;
export function placeHTML(e, x, l) {
  const place = String((e && e.place) || "").trim();
  return place ? `<li><b>${T[l].place}</b><span>${esc(place)}</span></li>` : "";
}
// 從地點連結拿名字與座標；拿不到座標回 null。名字只是讓 Google 在那個座標附近找到同一個地方、秀出資訊卡，座標才是圖釘的位置。
export function mapPin(u) {
  const num = (a, b) => { const lat = Number(a), lng = Number(b); return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null; };
  const str = String(u || ""), d = str.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/), at = str.match(/\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  const c = (d && num(d[1], d[2])) || (at && num(at[1], at[2])); if (!c) return null;
  const nm = str.match(/\/maps\/place\/([^/?#@]+)/); let name = "";
  if (nm) { try { name = decodeURIComponent(nm[1].replace(/\+/g, " ")).trim(); } catch { name = ""; } }
  return { ...c, name: name.slice(0, 200) };
}
// 嵌入碼裡帶著產生它那個人的語言（例如 !1sen!2sus），換成這一頁的語言，地圖上的字才會跟頁面一致。
export function mapEmbedSrc(e, x, l) {
  const hl = l === "en" ? "en" : "zh-TW", u = mapUrl(x);
  if (u && EMBED_RE.test(u)) return u.replace(/!([35])m2!1s[A-Za-z-]+!2s[A-Za-z]+/g, `!$1m2!1s${hl}!2stw`);
  const pin = u ? mapPin(u) : null;
  if (pin) return `https://www.google.com/maps?${pin.name ? `q=${encodeURIComponent(pin.name)}&ll=` : "q="}${pin.lat},${pin.lng}&z=17&hl=${hl}&output=embed`;
  const place = String((e && e.place) || "").trim();
  return place ? `https://www.google.com/maps?q=${encodeURIComponent(place)}&hl=${hl}&output=embed` : "";
}
export function mapEmbedHTML(e, x, l) {
  const src = mapEmbedSrc(e, x, l);
  return src ? `<iframe class="ev-mapframe" src="${esc(src)}" title="${T[l].mapTitle}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>` : "";
}
export function detailHTML(e, l, x, o) {
  const s = T[l], n = names(e, l), st = signupState(e), opt = o || {};
  const speakers = speakersHTML(x, l), photos = galleryHTML(x, l), types = st === "open" && !!ticketsHTML(e, x, l);
  const body = pick(e, "body", l);
  const bar = st !== "open" ? "" : `<div class="ev-bar"><span class="ev-bar-t"><b>${esc(n.main)}</b><span>${esc(whenLong(e, l))}</span></span>${
    types ? `<button type="button" class="cta" data-act="to-signup">${s.register}</button>` : `<a class="cta" href="../apply/?f=${esc(e.form_id)}">${s.register}</a>`}</div>`;
  return `<article class="ev-page body${bar ? " has-bar" : ""}">
    <p class="ev-back"><a href="../apply/?lang=${l}">← ${s.back}</a></p>
    <div class="ev-grid">
      <header class="ev-head">
        ${e.cover_url ? `<img class="ev-cover" src="${esc(e.cover_url)}" alt="" onerror="this.remove()">` : ""}
        <p class="ev-by">${esc(s.by(e.team))}${n.sub ? "・" + esc(n.sub) : ""}</p><h1>${esc(n.main)}</h1>${pick(e, "summary", l) ? `<p class="lead">${esc(pick(e, "summary", l))}</p>` : ""}
        ${opt.programme ? `<p class="ev-part"><a href="./?lang=${l}#${esc(opt.programme.slug)}">${esc(s.partOf(pick(opt.programme, "title", l)))}</a></p>` : ""}
      </header>
      <aside class="ev-side"><div class="ev-card2" data-ev-card>
        <p class="ev-card-by">${esc(s.by(e.team))}</p><p class="ev-card-t">${esc(n.main)}</p>
        <ul class="rows"><li><b>${s.when}</b><span>${esc(whenLong(e, l))}</span></li>${placeHTML(e, x, l)}</ul>
        ${mapEmbedHTML(e, x, l)}
        <div class="ev-signup" data-ev-signup>${signupHTML(e, x, l)}</div>
        ${calendarHTML(e, l, opt.url)}
      </div></aside>
      <div class="ev-rest">
        ${photos ? `<div class="ev-photos">${photos}</div>` : ""}
        ${body ? `<div class="ev-text">${richText(body)}</div>` : ""}
        ${speakers ? `<div class="ev-speakers">${speakers}</div>` : ""}
        ${body || speakers || photos ? `<p class="ev-back"><a href="../apply/?lang=${l}">← ${s.back}</a></p>` : ""}
      </div>
    </div>
    ${bar}
  </article>`;
}
// ── 計畫介紹頁（2026-12-09，2027-02-18-programme-pages.sql）──────────────────────────────
// Paul：「开放时程是一个 in general 这些类型活动的介绍……它不是真正的 event pages，它是介绍的」。
// 後台勾了「多數年份都會辦」的那一筆（recurring）用這個版面，不用上面活動那一個：沒有「加入行事曆」、沒有地圖，講的是這一類活動，不是某一場。
// 2026-12-09 晚重排（Paul 看了連過來的頁：「right now, they still show up as the events… it should link to the project page that has
// a description of the general project we do, which can then have events that we decided to publish」）。原本這一頁最上面的大圖是底下那一場活動的海報、
// 右邊是那一場的報名卡，專案自己沒寫介紹的時候整頁看起來就是那一場活動。現在：
//   上面只放專案自己的東西：一行「計畫介紹・哪個 team」、名稱、簡介、專案自己的封面（借用底下活動海報的那一張不放）、說明、照片。
//   右邊一張小卡「什麼時候」：通常在哪幾個月（或這一屆的時間還沒定）。專案自己有報名表就放報名（有些計畫直接在這一筆收報名）。
//   下面「這一屆的活動」：掛在這個專案底下、還沒結束的活動，一場一張卡（跟活動清單同一種卡，點了到那一場的頁，報名在那裡）。
//   再下面「歷屆」：已經結束的，包括 Records 裡勾了對外顯示的舊活動；一行一場。
// o.editions 是 { current, past }（team/src/logic.js 的 editionsOf，main.js 算好傳進來）。內容都是後台專案頁「對外介紹」的欄位，這裡不寫任何介紹的字。
export function programmeHTML(e, l, x, o) {
  const s = T[l], opt = o || {}, ed = opt.editions || { current: [], past: [] };
  const title = pick(e, "title", l), sum = pick(e, "summary", l), body = pick(e, "body", l);
  const ms = usualMonths(e), by = [s.prog, e.team].filter(Boolean).join("・");
  // 簡介跟名稱一樣的時候不重複印一次（後台兩格填了同樣的字）。
  const lead = sum && sum.trim().toLowerCase() !== String(title || "").trim().toLowerCase() ? `<p class="lead">${esc(sum)}</p>` : "";
  // 橫幅上那顆按鈕：這一屆只有一場就直接連到那一場（報得了名寫「立即報名」）；不只一場就捲到下面「這一屆的活動」。
  const next = ed.current[0] || null;
  const cta = !next ? "" : ed.current.length === 1
    ? `<a class="cta pg-cta" href="./?lang=${l}#${esc(next.slug)}">${signupState(next) === "open" ? s.register : s.seeEdition}</a>`
    : `<button type="button" class="cta pg-cta" data-act="pg-run">${s.progNow}</button>`;
  // 橫幅下面那一排：後台有的才列（什麼時候、下一場、地點、名額）。這一屆還沒開成活動、但以前辦過，就寫辦過幾場。
  const when = ms.length ? s.usually(ms.join("、"), aroundText(ms, l)) : next ? "" : s.edTbc;
  const facts = [
    when ? [s.progWhen, when] : null,
    next ? [s.nextEd, stampText(next.starts_at, l, true) || whenText(next, l)] : null,
    next && next.place ? [s.place, next.place] : null,
    next && next.capacity > 0 ? [s.seats, String(next.capacity)] : null,
    !next && ed.past.length ? [s.held, s.heldN(ed.past.length)] : null,
  ].filter(Boolean);
  const factsHTML = facts.length ? `<ul class="pg-facts n${facts.length}">${facts.map(f => `<li><small>${esc(f[0])}</small><b>${esc(f[1])}</b></li>`).join("")}</ul>` : "";
  // 計畫自己掛著報名表（有些計畫直接在這一筆收報名）：報名那一塊放在那一排下面。
  const signup = signupHTML(e, x, l);
  // 介紹：後台「說明」那一格；沒有寫，而第一個區塊是文字，就拿那一段當介紹（它就不在下面的區塊裡再出現一次）。
  const all = x && Array.isArray(x.blocks) ? x.blocks : [];
  const first = !body && all[0] && all[0].type === "text" ? blocksHTML([all[0]], l) : "";
  const intro = body ? `<div class="ev-text">${richText(body)}</div>` : first ? `<div class="ev-blocks">${first}</div>` : "";
  const blocks = blocksHTML(first ? all.slice(1) : all, l);
  // 照片（2026-12-09 Paul：「活動照片就直接拉上來這邊可以嗎？就全部都這邊」）：全部的照片放在介紹旁邊那一格，一次看一張，左右兩顆按鈕換下一張；
  // 最下面不再有「活動照片」那一段。順序照資料庫給的，封面本來就是第一張。
  // 專案沒有自己的照片時，資料庫會借底下最新一場活動的封面給清單上的卡片用；那一張不另外補進來（那一場的照片本來就在相簿裡）。
  const borrowed = !!e.cover_url && ed.current.concat(ed.past).some(c => c.cover_url === e.cover_url);
  const album = okPhotos(x);
  if (e.cover_url && !borrowed && /^https:\/\//.test(e.cover_url) && !album.some(p => p.url === e.cover_url)) album.unshift({ url: e.cover_url });
  const strip = album.length ? stripHTML(album, l) : "";
  // 沒有介紹的字：照片自己一段（標題加一排），放在同一個位置。
  const photos = strip && !intro ? `<h3>${s.photos}</h3>${strip}` : "";
  const now = ed.current.length ? `<div class="ev-now"><h3>${s.progNow}</h3><div class="ev-cards">${ed.current.map(c => cardHTML(c, l, `./?lang=${l}`)).join("")}</div></div>` : "";
  const past = ed.past.length ? `<div class="ev-editions"><h3>${s.pastEd}</h3><ul class="ev-past">${ed.past.map(c => { const n = names(c, l);
    return `<li><a href="./?lang=${l}#${esc(c.slug)}"><small>${esc(stampText(c.starts_at, l, true) || whenText(c, l))}</small><b>${esc(n.main)}</b>${n.sub ? `<span>${esc(n.sub)}</span>` : ""}${c.place ? `<span>${esc(c.place)}</span>` : ""}</a></li>`; }).join("")}</ul></div>` : "";
  // 這一屆的活動只有一場、又有歷屆的時候才並排；不然一欄（.solo），活動卡自己排成一排。
  const run = now || past ? `<section class="pg-run${now && past && ed.current.length === 1 ? "" : " solo"}">${now}${past}</section>` : "";
  // 從上到下（2026-12-09 第三次重排，Paul 選的「版面 A」）：深藍橫幅（名稱、一句簡介、一顆按鈕）→ 一排重點（什麼時候、下一場、地點、名額）
  // → 介紹與照片並排（全部的照片都在這一格）→ 這一屆的活動與歷屆 → 區塊。
  return `<article class="ev-page ev-prog body">
    <p class="ev-back"><a href="../apply/?lang=${l}">← ${s.back}</a></p>
    <header class="pg-band">
      <p class="ev-by">${esc(by)}</p><h1>${esc(title)}</h1>${lead}
      ${cta}
    </header>
    ${factsHTML}
    ${signup ? `<div class="ev-card2 pg-signup">${signup}</div>` : ""}
    ${intro ? `<section class="pg-intro${strip ? "" : " solo"}"><div class="pg-intro-t">${intro}</div>${strip ? `<div class="pg-intro-p">${strip}</div>` : ""}</section>` : ""}
    ${photos ? `<div class="ev-photos">${photos}</div>` : ""}
    ${run}
    ${blocks ? `<div class="ev-blocks">${blocks}</div>` : ""}
    ${intro || run || blocks || photos ? `<p class="ev-back"><a href="../apply/?lang=${l}">← ${s.back}</a></p>` : ""}
  </article>`;
}
export function notFoundHTML(l) { return `<section class="sec"><div class="sec-in"><div class="body"><p>${T[l].notFound}</p><p><a href="./">← ${T[l].back}</a></p></div></div></section>`; }
// 首頁那一段：只放一張大的（2026-11-25 Paul：「the home page should only showcase 1 event and make it look super good. and events list can have multiple」）。
// 挑哪一張：現在報得了名的裡面最近的那一場；都還不能報就是最近的那一場。還有別場就在下面多一行連到 /events/。沒有就回空字串。
// 2026-12-08：首頁那一段拿掉了，現在用這個的是 /apply/ 最上面（apply/src/upcoming.js），所以多一個 base：/events/ 從那一頁看過去的路徑。
export function homeCardsHTML(events, l, base = "./events/") {
  const up = split(events).upcoming; if (!up.length) return "";
  const first = up.find(e => signupState(e) === "open") || up[0], more = up.length - 1;
  return cardHTML(first, l, base, true) + (more ? `<p class="tk-more"><a class="more" href="${esc(base)}">${T[l].more(more)}</a></p>` : "");
}
// 首頁「活動與計畫」那幾列（2026-11-25）：一個 team 一列，左邊是 team 的名字（連到 /team/ 那個 team），右邊是它固定在做的，一個計畫一條連結。
// groups 是 year/src/logic.js 的 homeProgrammes() 算好的（[{ key, label, items: [{ slug, title, line, state }] }]）；空的回空字串，首頁就維持 HTML 裡原本的字。
// 字跟 /team/ 那張清單同一套（team/src/programmes.js）：這一屆、開放報名中、已結束。
const HP = {
  zh: { this: "這一屆：", tbc: "這一屆的時間還沒定", open: "開放報名中", past: "已結束", team: g => `看 ${g} 這個 team` },
  en: { this: "This year: ", tbc: "This year's date is not set yet", open: "Open now", past: "Done", team: g => `About the ${g} team` },
};
export function homeProgrammesHTML(groups, l) {
  const s = HP[l === "en" ? "en" : "zh"];
  return (groups || []).filter(g => g && g.items && g.items.length).map((g, i) => {
    const rows = g.items.map(it => {
      const tag = it.state === "open" ? `<em>${s.open}</em>` : it.state === "past" ? `<em>${s.past}</em>` : "";
      return `<li><a href="./events/?lang=${l}#${esc(it.slug)}"><b>${esc(it.title)}</b><span>${it.line ? s.this + esc(it.line) : s.tbc}${tag}</span></a></li>`;
    }).join("");
    return `<div class="wrow wteam"><small>${String(i + 1).padStart(2, "0")}</small><h3><a href="./team/#${esc(g.key)}">${esc(g.label)}</a></h3><ul class="wlist">${rows}</ul><a class="arr" href="./team/#${esc(g.key)}" aria-label="${esc(s.team(g.label))}">→</a></div>`;
  }).join("");
}
