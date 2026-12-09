// 「團隊」（/team/）用的判斷（2026-12-09 從 year/src/logic.js 搬過來；/year/ 那一頁拿掉了，首頁那一段 2026-12-08 也拿掉了），全部是不碰畫面的小函式，test/whats-on.test.mjs 守著。
//
// 資料只有一份：後台「網站上的活動」那張表（events）。一筆可以是一場有日期的活動，也可以是一個「計畫」：
//   usual_month  通常在幾月（沒有確定日期的時候用）
//   usual_months 通常在哪幾個月，可以好幾個（2027-02-24-project-photos-months-delete.sql；專案才會有好幾個）。
//                資料庫還沒回這一格的時候，下面的 usualMonths() 會退回去看 usual_month，不會壞。
//   recurring    多數年份都會辦（會出現在團隊頁那個 team 的固定計畫裡）
//   edition_zh / edition_en  這一屆叫什麼（例如寒假探索營這一屆叫 Overseas Unpacked）
// 這四格是 2026-12-31-programmes.sql 加的。那支還沒跑的資料庫不會回這四格，下面每一支都當它們是空的，不會壞。
// Director 在後台改一筆，「現在開放」「這一年」「團隊」三頁一起變（Paul 2026-11-22）。

// ── 表單（首頁「現在開放」用）──
// 現在真的填得了的表單：給高中生的（kind = program）、已經過了開放時間、還沒過截止時間。幹部招募（kind = board）不算。
export function openForms(forms, now) {
  const t = (now || new Date()).getTime();
  return (forms || []).filter(f => f && f.kind === "program" && f.status === "open" &&
    (!f.opens_at || new Date(f.opens_at).getTime() <= t) &&
    (!f.closes_at || new Date(f.closes_at).getTime() >= t));
}
// 沒有掛在任何一場活動上的開放表單（掛在活動上的由那一場活動的卡片帶）。
export function looseForms(forms, events, now) {
  const taken = new Set((events || []).map(e => e && e.form_id).filter(Boolean));
  return openForms(forms, now).filter(f => !taken.has(f.id));
}

// ── 日期：一律用台灣的日期，活動的時間是台灣的人定的 ──
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function taipei(v) {
  const d = new Date(v); if (isNaN(d)) return null;
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(d);
  const g = t => Number(p.find(x => x.type === t).value);
  return { y: g("year"), m: g("month"), d: g("day"), hh: g("hour"), mm: g("minute") };
}
export const fmtDay = (v, en) => { const t = taipei(v); return !t ? "" : en ? `${t.d} ${MON[t.m - 1]}` : `${t.m} 月 ${t.d} 日`; };

// ── 一屆：八月到隔年七月 ──
export const TERM = [8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7];
export const termIndex = m => TERM.indexOf(Number(m));                       // 八月是 0，七月是 11，不是月份回 -1
export function termStart(now) { const t = taipei(now || new Date()); return t.m >= 8 ? t.y : t.y - 1; }   // 這一屆八月的那一年
export const monthName = (m, en) => en ? MON[m - 1] : `${m} 月`;

// 這一筆「通常在哪幾個月」：只留 1 到 12、不重複，照一屆的順序排（八月到隔年七月）。
// 新的資料有 usual_months（可以好幾個）；沒有那一格就看舊的 usual_month。
export function usualMonths(e) {
  const raw = e && Array.isArray(e.usual_months) && e.usual_months.length ? e.usual_months : [e && e.usual_month];
  const out = [];
  for (const x of raw) { const m = Number(x); if (m >= 1 && m <= 12 && !out.includes(m)) out.push(m); }
  return out.sort((a, b) => termIndex(a) - termIndex(b));
}
// 這一筆排在哪個月：有日期看日期，沒有日期看「通常在幾月」（好幾個月的話是這一屆裡最早的那一個），都沒有回 0（日期還沒定）。
export function monthOf(e) {
  if (e && e.starts_at) { const t = taipei(e.starts_at); if (t) return t.m; }
  return usualMonths(e)[0] || 0;
}
// 這一筆算不算這一屆的：有日期的要落在這一屆的八月一日到隔年七月底；沒有日期的計畫每一屆都算。
export function inTerm(e, now) {
  if (!e || !e.starts_at) return true;
  const t = taipei(e.starts_at), y = termStart(now); if (!t) return true;
  return (t.y === y && t.m >= 8) || (t.y === y + 1 && t.m <= 7);
}
// 狀態：open 現在報得了名；past 已經過了；upcoming 還沒到。
// 沒有日期只有月份的，過了那個月才算過；連月份都沒有的一律算還沒到。
export function stateOf(e, now) {
  if (e && e.signup_open && !e.is_full) return "open";
  if (e && e.starts_at) return e.is_past ? "past" : "upcoming";
  // 好幾個月的：最後一個月也過了才算過。
  const ms = usualMonths(e); if (!ms.length) return "upcoming";
  return termIndex(ms[ms.length - 1]) < termIndex(taipei(now || new Date()).m) ? "past" : "upcoming";
}
// 什麼時候，寫給人看的：有日期寫日期，只有月份寫「大約幾月」，都沒有回空字串。
export function whenLabel(e, en) {
  if (e && e.starts_at) return fmtDay(e.starts_at, en);
  return aroundLabel(usualMonths(e), en);
}
// 「大約 1 月、6 月」。一個月的時候跟原本一樣（英文寫全名）；好幾個月英文用縮寫，一行才放得下。
export function aroundLabel(months, en) {
  const ms = months || [];
  if (!ms.length) return "";
  if (ms.length === 1) return en ? `Around ${MONTH[ms[0] - 1]}` : `大約 ${ms[0]} 月`;
  return en ? `Around ${ms.map(m => MON[m - 1]).join(", ")}` : `大約 ${ms.join("、")} 月`;
}
// 名字：這一屆有自己的名字就用它，計畫本來的名字放在後面當說明。
export function nameOf(e, l) {
  const pick = k => (l === "zh" ? (e[k + "_zh"] || e[k + "_en"]) : (e[k + "_en"] || e[k + "_zh"])) || "";
  const edition = pick("edition"), title = pick("title");
  return edition && edition !== title ? { main: edition, sub: title } : { main: title, sub: "" };
}

// ── 六個 team ──
export const TEAMS = ["sponsorship", "curriculum", "internship", "mentorship", "marketing", "cr"];
export const TEAM_LABEL = { sponsorship: "Sponsorship", curriculum: "Curriculum", internship: "Internship", mentorship: "Mentorship", marketing: "Marketing", cr: "Community Relations" };
// 後台那一格 team 是字（例如「Curriculum Team」「CR」），這裡認成六個代號之一；認不出來回空字串（那一筆只會出現在活動頁，不會排進六列裡）。
export function teamKey(text) {
  const s = String(text || "").toLowerCase();
  if (/sponsor/.test(s)) return "sponsorship";
  if (/curric/.test(s)) return "curriculum";
  if (/intern/.test(s)) return "internship";
  if (/mentor/.test(s)) return "mentorship";
  if (/market/.test(s)) return "marketing";
  if (/\bcr\b|community/.test(s)) return "cr";
  return "";
}

// ── 計畫底下的各屆（2026-12-09，2027-02-18-programme-pages.sql）──
// 勾了「多數年份都會辦」的那一筆是計畫的介紹頁；某一場活動的 programme 欄是它的代號，那一場就是這個計畫的其中一屆
// （例如 Overseas Unpacked 的 programme 是 bootcamp）。回 { current: 還沒結束的（最近的排前面）, past: 結束了的（最近的排前面） }。
export function editionsOf(events, slug) {
  const mine = (events || []).filter(e => e && slug && e.programme === slug && e.slug !== slug);
  const t = e => (e.starts_at ? new Date(e.starts_at).getTime() : Infinity);
  return { current: mine.filter(e => !e.is_past).sort((a, b) => t(a) - t(b)), past: mine.filter(e => e.is_past).sort((a, b) => String(b.starts_at || "").localeCompare(String(a.starts_at || ""))) };
}

// ── 「這一年」的版面 ──
// 回 { teams: { 代號: { placed: [...], loose: [...] } }, months: { 月: [...] }, loose: [...], count }。
// placed 是排得進某一個月的，loose 是日期還沒定的。每一筆多三格：team 代號、month、state。
export function yearPlan(events, now) {
  const teams = {}; for (const k of TEAMS) teams[k] = { placed: [], loose: [] };
  const months = {}; for (const m of TERM) months[m] = [];
  const loose = []; let count = 0;
  const day = e => (e.starts_at ? new Date(e.starts_at).getTime() : 0);
  // 計畫的介紹頁自己沒有日期，而它這一屆已經排在年曆上了：介紹頁那一筆就不再排一次「日期還沒定」。
  const hasEdition = new Set((events || []).filter(e => e && e.programme && inTerm(e, now)).map(e => e.programme));
  for (const e of (events || []).filter(e => e && inTerm(e, now))) {
    const key = teamKey(e.team); if (!key) continue;
    if (e.recurring && !monthOf(e) && hasEdition.has(e.slug)) continue;
    count++;
    // 沒有日期、勾了好幾個月的計畫：每個月各排一筆（同一個計畫，連到同一頁），每一筆只帶自己那個月，過了沒有各算各的。
    const ms = e.starts_at ? [] : usualMonths(e);
    if (ms.length > 1) {
      for (const m of ms) { const one = { ...e, usual_month: m, usual_months: [m] }; const it = { ...one, team_key: key, month: m, state: stateOf(one, now) }; teams[key].placed.push(it); months[m].push(it); }
      continue;
    }
    const it = { ...e, team_key: key, month: monthOf(e), state: stateOf(e, now) };
    if (it.month) { teams[key].placed.push(it); months[it.month].push(it); } else { teams[key].loose.push(it); loose.push(it); }
  }
  const byWhen = (a, b) => termIndex(a.month) - termIndex(b.month) || day(a) - day(b);
  for (const k of TEAMS) teams[k].placed.sort(byWhen);
  for (const m of TERM) months[m].sort((a, b) => day(a) - day(b));
  return { teams, months, loose, count };
}

// ── 「團隊」頁每個 team 底下的固定計畫 ──
// 只拿勾了「多數年份都會辦」的。回 { 代號: [...] }，照月份排，沒有月份的排最後。
// 年曆的格子（2026-12-09 Paul：照合作提案簡報「2026 活動計畫」那一頁，一個專案一列、月份一格一顆點）。
// 回 { rows, count }。每一列是一個專案（勾了「多數年份都會辦」的），帶 team_key 與 dots；每一顆點是 { month, state, slug, item, dated }。
// - 專案勾的「通常在幾月」每個月一顆點，連到專案那一頁。
// - 這一屆有確定日期的場次排在它所屬專案那一列（那個月原本的點換成這一場，連到那一場）。沒有所屬專案的自己一列。
// - 一個月份都沒有的專案照樣一列，dots 是空的，畫的那一邊會寫「月份還沒定」。
// 列的順序：照 TEAMS 的順序，同一個 team 裡第一顆點早的排前面，沒有點的排最後。
export function projectRows(events, now) {
  const list = (events || []).filter(e => e && e.slug && teamKey(e.team));
  const bySlug = new Map(list.map(e => [e.slug, e]));
  const nowI = termIndex(taipei(now || new Date()).m);
  const rows = new Map();
  const row = e => { if (!rows.has(e.slug)) rows.set(e.slug, { ...e, team_key: teamKey(e.team), dots: [] }); return rows.get(e.slug); };
  const dated = e => !!e.starts_at && !e.recurring;
  for (const e of list) if (!dated(e)) row(e);
  for (const e of list) {
    if (!dated(e) || !inTerm(e, now)) continue;
    const host = e.programme && bySlug.get(e.programme) && !dated(bySlug.get(e.programme)) ? bySlug.get(e.programme) : e;
    row(host).dots.push({ month: monthOf(e), state: stateOf(e, now), slug: e.slug, item: e, dated: true });
  }
  for (const r of rows.values()) {
    const taken = new Set(r.dots.map(d => d.month));
    const usual = usualMonths(r).filter(m => !taken.has(m)).map(m => ({ month: m, state: termIndex(m) < nowI ? "past" : "upcoming", slug: r.slug, item: r, dated: false }));
    // 專案自己開放報名中：最近還沒過的那個月的點算「開放報名中」（不是每一顆都亮）。
    if (r.signup_open && !r.is_full) { const next = usual.find(d => d.state !== "past"); if (next) next.state = "open"; }
    const day = d => (d.dated ? new Date(d.item.starts_at).getTime() : 0);
    r.dots = r.dots.concat(usual).sort((a, b) => termIndex(a.month) - termIndex(b.month) || day(a) - day(b));
  }
  const first = r => (r.dots.length ? termIndex(r.dots[0].month) : 99);
  const out = [...rows.values()].sort((a, b) => TEAMS.indexOf(a.team_key) - TEAMS.indexOf(b.team_key) || first(a) - first(b));
  return { rows: out, count: out.length };
}

export function teamProgrammes(events, now) {
  const out = {}; for (const k of TEAMS) out[k] = [];
  for (const e of events || []) {
    if (!e || !e.recurring) continue;
    const key = teamKey(e.team); if (!key || !inTerm(e, now)) continue;
    // 2026-12-09：計畫底下有還沒結束的一屆，「這一屆」那一行就用那一場的名字、日期與報名狀態；代號還是計畫自己的（連到介紹頁）。
    const curs = editionsOf(events, e.slug).current, cur = curs[0];
    const v = cur ? { ...e, edition_zh: cur.edition_zh || cur.title_zh || "", edition_en: cur.edition_en || cur.title_en || "", starts_at: cur.starts_at, ends_at: cur.ends_at,
                      usual_month: cur.usual_month, usual_months: cur.usual_months, form_id: cur.form_id, signup_open: cur.signup_open, is_past: cur.is_past, is_full: cur.is_full, edition_slug: cur.slug } : e;
    // 2026-12-09 晚：底下還沒結束的活動整串帶著（editions），團隊頁一場一行列出來、各自連到那一場的頁
    // （Paul：「these events… should be shown on their team pages as well」）。最早的排前面，每一場各算自己的狀態。
    out[key].push({ ...v, team_key: key, month: monthOf(v), state: stateOf(v, now), editions: curs.map(c => ({ ...c, state: stateOf(c, now) })) });
  }
  const pos = x => (x.month ? termIndex(x.month) : 99);
  for (const k of TEAMS) out[k].sort((a, b) => pos(a) - pos(b));
  return out;
}

// ── /apply/「開放時程」的卡片要連到哪一個計畫（2026-12-09）──
// Paul：「這跟 team pages 固定在做的應該是要 Link 出一樣的」。所以用同一份 teamProgrammes：那個 team 的固定計畫裡，
// 名字（計畫的名字或這一屆的名字，中英都看）有 name 這幾個字的那一個；name 沒給就拿第一個。找不到回 null，那張卡就不變成連結。
export function programmeFor(events, now, team, name) {
  const list = teamProgrammes(events, now)[team] || [];
  const n = String(name || "").trim().toLowerCase(); if (!n) return list[0] || null;
  // 只看計畫自己的名字與代號：計畫底下掛了這一屆之後，edition 那兩格是那一場的名字，不拿來認計畫。
  return list.find(e => [e.title_zh, e.title_en, e.slug].some(t => String(t || "").toLowerCase().includes(n))) || null;
}

// ── 首頁「活動與計畫」（2026-11-25）：全部 team 的固定計畫，一個 team 一組 ──
// Paul：「at homepage, there's going to be programs from all the teams」。資料跟團隊頁同一份（teamProgrammes），只是六個 team 排在一起。
// 回 [{ key, label, items: [{ slug, title, line, state }] }]，沒有計畫的 team 不在裡面；line 是「這一屆叫什麼，哪一天或大約幾月」，兩樣都沒有就是空字串。
export function homeProgrammes(events, now, l) {
  const by = teamProgrammes(events, now), en = l === "en";
  const pick = (e, k) => (en ? (e[k + "_en"] || e[k + "_zh"]) : (e[k + "_zh"] || e[k + "_en"])) || "";
  return TEAMS.filter(k => by[k].length).map(k => ({
    key: k, label: TEAM_LABEL[k],
    items: by[k].map(e => ({ slug: e.slug, title: pick(e, "title"), state: e.state,
      line: [pick(e, "edition"), whenLabel(e, en)].filter(Boolean).join(en ? ", " : "，") })),
  }));
}
