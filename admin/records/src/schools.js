// 後台「紀錄」的「學校」那一頁（2026-12-01，supabase/migrations/2027-01-29-schools.sql）。
//
// Paul 2026-11-30：「build a school records that we can add different [departments] onto it. It keeps tracks of their contacts.
//   Second of all, find a way to make sure schools are the same to solve the problem with different names.」
//
// 這一支只有畫面與純函式（輸入資料、輸出 HTML 字串），不碰資料庫也不碰 DOM；按鈕背後的事在 main.js，門在資料庫。
// 三個畫面：
//   學校清單（#schools）：搜尋與篩選，每一所帶幾個人、幾個處室、幾位聯絡人。
//   還沒對到的寫法（#schools 的第二個分頁）：有人填過、但對不到任何一所學校的字。點一下是哪一所，之後都算那一所。
//   一所學校（#schools/<id>）：基本資料、其他寫法、處室與聯絡人、這所學校的人。
// **esc 是自己的一份**，不從別的檔 import（跟其他後台畫面同一條規矩）。
import { T } from "./strings.js";
import { pageHead, msgHTML, sectionHTML, emptyHTML, skeletonHTML, foldStart } from "./ui.js";
import { contactedHTML } from "./mailing.js";

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur == null ? "" : cur) ? " selected" : ""}>${esc(label)}</option>`;

export const KINDS = ["high_school", "university", "other"];
export const PAGE = 100;
// 處室名稱的建議（打字的時候跳出來，也可以自己打別的）。學校自己就是這樣叫的，所以中英文畫面都是這幾個字。
// 之後要「寄給每一所學校的輔導室」的時候，名稱一致才篩得出來。
export const DEPTS = ["校長室", "教務處", "學務處", "輔導室", "總務處", "圖書館", "國際教育", "升學輔導", "英文科", "秘書室"];

// ── 比對用的兩把鑰匙。**規則跟資料庫的 sc_norm()、sc_loose() 同一份**（test/schools.test.mjs 逐條對）。 ──
// 資料庫那一份決定存進去的字會不會被換成校名；這一份只用來在「還沒對到的寫法」上猜是哪一所，猜錯了不會改到任何資料。
export function norm(s) {
  return String(s == null ? "" : s).normalize("NFKC").toLowerCase().replace(/台/g, "臺").replace(/[\s.,'’"()[\]\-_/・·、，。:;]+/g, "");
}
const CITY = "臺北|新北|桃園|臺中|臺南|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|臺東|澎湖|金門|連江";
const HEAD = new RegExp(`^((${CITY})[市縣]立?)?(國立|市立|縣立|私立|財團法人|天主教)*`);
const TAIL = new RegExp(`(${CITY})[市縣]$`);   // 名冊上同名的學校後面補了縣市（「市立中山高中（高雄市）」），比的時候不算
export function loose(s) {
  const n = norm(s);
  return n.replace(HEAD, "").replace(TAIL, "").replace(/(高級中等學校|高級中學|高中|中學)$/, "高中") || n;
}
// 兩個字串像不像：相鄰兩個字一組，看重疊多少（0 到 1）。「北一女」與「北一女中」是 0.8。
function bigrams(s) { const out = []; for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2)); return out; }
export function alike(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a), B = bigrams(b);
  if (!A.length || !B.length) return 0;
  const left = B.slice(); let hit = 0;
  for (const g of A) { const i = left.indexOf(g); if (i >= 0) { hit++; left.splice(i, 1); } }
  return (2 * hit) / (A.length + B.length);
}
// 一種寫法最像哪幾所學校。校名、英文名、其他寫法都比；一邊包含另一邊的排最前面。回最多 n 所，太不像的不回。
// 英文的寫法另外算（2026-12-01）：照兩個字一組去比的話，university、school、high 這些每一所都有的字會把分數撐起來，
// 「The Ohio State University」會建議 Iowa State University、「Taipei American School」會建議奎山（Paul 貼的那張圖）。
// 所以只看有辨識度的字：那幾個通用的字拿掉之後，一邊的字要整個包在另一邊裡面，而且重疊超過六成，才算像。
const GENERIC = new Set(["university", "college", "school", "schools", "high", "senior", "junior", "institute", "national", "private", "public", "municipal"]);
const distinct = s => words(s).split(" ").filter(w => w && !GENERIC.has(w));
const LATIN = s => /[a-z]/i.test(s) && !/[\u3400-\u9fff]/.test(s);
function latinScore(raw, s) {
  const A = new Set(distinct(raw)); if (!A.size) return 0;
  let best = 0;
  for (const name of [s.name, s.name_en, ...(s.names || [])]) {
    if (!name || !LATIN(name)) continue;
    const B = new Set(distinct(name)); if (!B.size) continue;
    const shared = [...A].filter(w => B.has(w)).length;
    if (shared !== Math.min(A.size, B.size)) continue;   // 一邊要整個包在另一邊裡面
    best = Math.max(best, shared / Math.max(A.size, B.size));
  }
  return best >= 0.6 ? best : 0;
}
export function suggest(raw, schools, n) {
  const k = loose(raw), nn = norm(raw);
  if (!nn) return [];
  if (LATIN(String(raw))) return (schools || []).map(s => [latinScore(raw, s), s]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0] || String(a[1].name).localeCompare(String(b[1].name))).slice(0, n || 3).map(x => x[1]);
  const score = s => {
    let best = 0;
    for (const name of [s.name, s.name_en, ...(s.names || [])]) {
      if (!name) continue;
      const a = loose(name), b = norm(name);
      if (a === k || b === nn) return 1;
      const short = Math.min(a.length, k.length);
      if (short >= 2 && (a.includes(k) || k.includes(a))) best = Math.max(best, 0.7 + 0.3 * short / Math.max(a.length, k.length));
      best = Math.max(best, alike(a, k) * 0.9);
    }
    return best;
  };
  return (schools || []).map(s => [score(s), s]).filter(x => x[0] >= 0.5).sort((a, b) => b[0] - a[0] || String(a[1].name).localeCompare(String(b[1].name))).slice(0, n || 3).map(x => x[1]);
}
// 一種寫法看起來是不是大學（加成新學校的時候先幫忙選好種類）。
export const guessKind = raw => /大學|學院|university|college|institute|\bU\b/i.test(String(raw || "")) ? "university" : /高中|中學|女中|high|school|academy/i.test(String(raw || "")) ? "high_school" : "other";

// 下拉清單上一所學校的那一行（校名 · 縣市），選到之後用這一行反查是哪一所。
export const pickLabel = s => [s.name, s.city].filter(Boolean).join(" · ");
// 下拉清單上那一行旁邊的小字：英文名與其他寫法。瀏覽器拿打的字去比 value 與 label，所以打英文名、縮寫、「台北美國」都找得到（臺的寫法多放一份台的）。
export function pickHint(s) {
  const names = [s.name_en, ...(s.names || [])].filter(Boolean);
  const tai = [s.name, ...names].filter(n => /臺/.test(n)).map(n => n.replace(/臺/g, "台"));
  return [...new Set([...names, ...tai])].join(" · ");
}
export function pickMatch(schools, label) { const l = String(label || "").trim(); return l ? (schools || []).find(s => pickLabel(s) === l) || null : null; }

// 清單的搜尋與篩選。f：{ city, type: public|private, kind, contacts: bool, people: bool }
export function filterSchools(schools, q, f) {
  const qq = norm(q), x = f || {};
  return (Array.isArray(schools) ? schools : []).filter(s => {
    if (qq && !(norm(s.name).includes(qq) || norm(s.name_en).includes(qq) || norm(s.city).includes(qq) || String(s.code || "").includes(qq) || (s.names || []).some(a => norm(a).includes(qq)))) return false;
    if (x.country && (s.country || "") !== x.country) return false;
    if (x.city && s.city !== x.city) return false;
    if (x.type === "public" && s.is_public !== true) return false;
    if (x.type === "private" && s.is_public !== false) return false;
    if (x.kind && s.kind !== x.kind) return false;
    if (x.contacts && !(s.n_contacts || s.n_depts)) return false;
    if (x.people && !s.n_people) return false;
    return true;
  }).sort(byUse);
}
// 排法：紀錄裡有人的、有聯絡人或處室的排前面（人多的更前面），其他照校名。五百所裡真的在用的那幾十所不用翻就看得到。
const used = s => (s.n_people || 0) + (s.n_contacts || 0) + (s.n_depts || 0) > 0 ? 1 : 0;
function byUse(a, b) {
  return used(b) - used(a) || (b.n_people || 0) - (a.n_people || 0) || String(a.name || "").localeCompare(String(b.name || ""), "zh-Hant");
}
// 縣市的選項跟著國家走：選了國家就只列那個國家的城市（有了大學之後，縣市那一格不再只有台灣的縣市）。
export function cityOptions(schools, country) {
  const m = new Map();
  for (const s of schools || []) if (s.city && (!country || (s.country || "") === country)) m.set(s.city, (m.get(s.city) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
export function countryOptions(schools) {
  const m = new Map();
  for (const s of schools || []) if (s.country) m.set(s.country, (m.get(s.country) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
// 現在開著哪幾個篩選，各自印成什麼字（搜尋框底下那排可以按掉的 chip）。跟名錄同一個做法。
export const FILTERS = ["kind", "country", "city", "type", "contacts", "people"];
export function activeFilters(f) {
  const x = f || {};
  const text = k => k === "kind" ? T("sc.kind." + x.kind) : k === "type" ? T(x.type === "private" ? "sc.private" : "sc.public") : k === "contacts" ? T("sc.withContacts") : k === "people" ? T("sc.withPeople") : String(x[k]);
  return FILTERS.filter(k => x[k]).map(k => ({ k, text: text(k) }));
}
// 搜尋框右邊那顆「篩選」的圖示（三條由長到短的橫線），跟名錄那一顆同一個。
const FUNNEL = `<svg class="fbx-ic" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 5h14M6 10h8M8.5 15h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

// ── 全世界大學的名冊（admin/records/universities.json）：認出「還沒對到的寫法」裡哪些是大學 ──
// list 是 [[校名, 國家, 州省, 網站], ...]。回 Map：比對用的鑰匙 → 叫這個名字的每一所（同名不同國家的會有好幾所）。
export function uniIndex(list) {
  const m = new Map();
  for (const r of Array.isArray(list) ? list : []) { const k = norm(r[0]); if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
}
// 一種寫法是不是名冊上的某一所大學。校名一樣（大小寫、空白、標點不算）而且名冊上只有一所叫這個名字才算；同名兩所的不猜。
export function recognise(raw, index) {
  const hit = index && index.get(norm(raw));
  if (!hit || hit.length !== 1) return null;
  const [name, country, state, url] = hit[0];
  return { raw, name, kind: "university", country: country || "", city: state || "", url: url || "" };
}
// ── 手寫的那一份（admin/records/more-schools.json）：教育部名冊與大學名冊都沒有的學校，台灣的國際學校與 UWC 的學院 ──
// Paul 2026-12-01：「Taipei American School… Hsinchu International School… Pacific American School… Taipei European School. How are these not in the system?」
// 回 Map：比對用的鑰匙（校名與每一種其他寫法）→ 那一所。
export function extraIndex(list) {
  const m = new Map();
  for (const s of Array.isArray(list) ? list : []) for (const n of [s.name, ...(s.names || [])]) { const k = norm(n); if (k && !m.has(k)) m.set(k, s); }
  return m;
}
// 一種寫法是不是那一份上的某一所。加進來的時候，那一所的每一種其他寫法（中文名、縮寫）連同這個寫法一起記。
export function recogniseExtra(raw, index) {
  const s = index && index.get(norm(raw));
  if (!s) return null;
  const names = [...new Set([...(s.names || []), raw].filter(n => norm(n) && norm(n) !== norm(s.name)))];
  return { raw, name: s.name, kind: s.kind || "high_school", country: s.country || "", city: s.city || "", url: s.url || "", names };
}
// 認得出來的全部：手寫那一份先（它有其他寫法），再來是大學名冊上校名一模一樣的。idx：{ uni, extra }，兩個都可以沒有。
export function recogniseAny(raw, idx) { return recogniseExtra(raw, idx && idx.extra) || recognise(raw, idx && idx.uni); }
export const recogniseAll = (untidy, idx) => (Array.isArray(untidy) ? untidy : []).map(r => recogniseAny(r.name, idx)).filter(Boolean);

// ── 差一點的大學（2026-12-01）：名冊上的校名跟人寫的差一個 The、一個校區、或同名的有兩個國家 ──
// Paul：「the Ohio State University… Northeastern is a school as well… how are these not in the system?」
// 名冊上是「Ohio State University - Columbus」「Northeastern University」（中國與美國各一所）「University College London, University of London」，
// 校名一模一樣又只有一所才算的規則把它們全擋在外面。這裡不自動加：列成最多三顆按鈕讓人點，點了就把那一所加進來、把人寫的這個字記成它的其他寫法。
// 比的時候只看字：小寫、& 當 and、標點當空白，the、of、at、in、and、for 這幾個字不算。
const STOP = new Set(["the", "of", "at", "in", "and", "for"]);
export function words(s) {
  return String(s == null ? "" : s).normalize("NFKC").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(w => w && !STOP.has(w)).join(" ");
}
export function nearIndex(list) { return (Array.isArray(list) ? list : []).map(r => ({ k: words(r[0]), r })).filter(x => x.k); }
const NEAR = new WeakMap();   // 每一份索引記著算過的寫法，重畫不用再掃一萬所
// 回最多 n 所：字一樣的排前面，再來是名冊上的校名比人寫的多一段（校區、所屬的大學）的。人寫的只有一個字（Brown、Purdue）不比，太容易對錯。
export function nearUnis(raw, near, n) {
  if (!Array.isArray(near) || !near.length) return [];
  let memo = NEAR.get(near); if (!memo) { memo = new Map(); NEAR.set(near, memo); }
  if (memo.has(raw)) return memo.get(raw);
  const k = words(raw);
  const out = k.split(" ").length < 2 ? [] : near.filter(x => x.k === k || x.k.startsWith(k + " "))
    .sort((a, b) => (a.k === k ? 0 : 1) - (b.k === k ? 0 : 1) || a.r[0].length - b.r[0].length || String(a.r[1]).localeCompare(String(b.r[1])))
    .slice(0, n || 3).map(x => ({ raw, name: x.r[0], kind: "university", country: x.r[1] || "", city: x.r[2] || "", url: x.r[3] || "", names: [raw] }));
  memo.set(raw, out);
  return out;
}

// 「人」那幾頁的學校那一格打字時跳出來的建議（Paul 2026-12-01：打「北一女中」要跳出「市立北一女中」可以選；清單上沒有的照樣可以自己打）。
// 瀏覽器會拿打的字去比 value 與 label，所以縣市、英文名、其他寫法放在 label，打 TFG 也找得到。
export function namesDatalistHTML(schools) {
  return `<datalist id="sc-names">${(schools || []).map(s => `<option value="${esc(s.name)}" label="${esc([s.city, s.country && s.country !== "Taiwan" ? s.country : "", s.name_en, ...(s.names || [])].filter(Boolean).join(" · "))}"></option>`).join("")}</datalist>`;
}
const typeTag = s => s.is_public === true ? `<span class="tag">${esc(T("sc.public"))}</span>` : s.is_public === false ? `<span class="tag">${esc(T("sc.private"))}</span>` : "";
// 地點那一個標籤：台灣的學校印縣市；海外的印國家（有城市就一起印）。
const placeTag = s => { const t = s.country && s.country !== "Taiwan" ? [s.city, s.country].filter(Boolean).join(", ") : s.city; return t ? `<span class="tag">${esc(t)}</span>` : ""; };
const kindTag = s => s.kind && s.kind !== "high_school" ? `<span class="tag">${esc(T("sc.kind." + s.kind))}</span>` : "";

// ── 加一所學校（清單上方那一塊；也是「加成一所新的學校」的落點）──
export function newFormHTML(draft, busy) {
  const d = draft || {};
  return `<div class="card" data-scnew>
    <p class="mini">${esc(T("sc.newHint"))}</p>
    <div class="two"><label><i>${esc(T("sc.f.name"))}</i><input name="name" maxlength="120" value="${esc(d.name || "")}"></label><label><i>${esc(T("sc.f.nameEn"))}</i><input name="name_en" maxlength="120" value="${esc(d.name_en || "")}"></label></div>
    <div class="two"><label><i>${esc(T("sc.f.kind"))}</i><select name="kind">${KINDS.map(k => opt(k, T("sc.kind." + k), d.kind || "high_school")).join("")}</select></label>
      <label><i>${esc(T("sc.f.public"))}</i><select name="is_public">${opt("", T("sc.f.unknown"), d.is_public || "")}${opt("true", T("sc.public"), d.is_public || "")}${opt("false", T("sc.private"), d.is_public || "")}</select></label></div>
    <div class="two"><label><i>${esc(T("sc.f.city"))}</i><input name="city" maxlength="60" value="${esc(d.city || "")}"></label><label><i>${esc(T("sc.f.country"))}</i><input name="country" maxlength="60" value="${esc(d.country == null ? "Taiwan" : d.country)}"></label></div>
    <div class="form-foot"><button class="btn sm" data-act="sc-new-save"${busy ? " disabled" : ""}>${esc(T("sc.new"))}</button><button class="btn quiet sm" data-act="sc-new">${esc(T("common.cancel"))}</button></div>
  </div>`;
}

// ── 學校清單 ──
export function listHTML(S) {
  const d = S.schools, list = (d && d.schools) || [], f = S.sf || {};
  if (!list.length) return emptyHTML(T("sc.empty"), esc(T("sc.emptyHint")), d && d.can_manage ? { act: "sc-import", label: T("sc.importFirst") } : null);
  const hits = filterSchools(list, S.sq, f), shown = hits.slice(0, S.scN || PAGE);
  const on = activeFilters(f), active = !!(S.sq || on.length);
  const box = (name, label, any, opts) => `<label><i>${esc(label)}</i><select name="${name}" class="sc-filter" data-noauto="1">${opt("", any, f[name] || "")}${opts.map(([v, l]) => opt(v, l, f[name] || "")).join("")}</select></label>`;
  const chip = (k, label) => `<button type="button" class="chip sm${f[k] ? " on" : ""}" aria-pressed="${f[k] ? "true" : "false"}" data-act="sc-quick" data-k="${k}">${esc(label)}</button>`;
  // 篩選收在搜尋框右邊那一顆裡，開著的篩選印成底下一排 chip，按一下就拿掉（Paul 2026-12-01：「just like any other records, the filter should be on the right」）。
  const panel = !S.scfOpen ? "" : `<div class="fbx-panel" id="sc-filters"><div class="fbx-grid">${
        box("kind", T("sc.kind"), T("sc.anyKind"), KINDS.map(k => [k, T("sc.kind." + k)]))}${
        box("country", T("sc.country"), T("sc.anyCountry"), countryOptions(list).map(([c, n]) => [c, `${c} (${n})`]))}${
        box("city", T("sc.city"), T("sc.anyCity"), cityOptions(list, f.country).map(([c, n]) => [c, `${c} (${n})`]))}${
        box("type", T("sc.type"), T("sc.anyType"), [["public", T("sc.public")], ["private", T("sc.private")]])}</div>
      <div class="fbx-toggles">${chip("contacts", T("sc.withContacts"))}${chip("people", T("sc.withPeople"))}</div>
      <div class="fbx-foot">${on.length ? `<button type="button" class="btn quiet sm" data-act="sc-clear">${esc(T("dir.clear"))}</button>` : ""}<button type="button" class="btn ghost sm" data-act="sc-filters">${esc(T("dir.filtersDone"))}</button></div></div>`;
  const chips = on.length ? `<div class="fbx-chips">${on.map(c => `<button type="button" class="chip sm on" data-act="sc-unset" data-k="${esc(c.k)}" aria-label="${esc(T("dir.unset", { what: c.text }))}">${esc(c.text)} ×</button>`).join("")}</div>` : "";
  // 其他寫法不印在清單上（Paul 2026-12-01：「this page dont have to show other names」；連了兩百多種之後一所學校一格會印四五行）。
  // 搜尋照舊比得到其他寫法（filterSchools），要看有哪些就點進那一所學校。
  const row = s => `<li><div class="fhead"><a href="#schools/${esc(s.id)}" data-act="open-school" data-id="${esc(s.id)}"><b>${esc(s.name)}</b></a> ${placeTag(s)} ${typeTag(s)} ${kindTag(s)}</div>
      <div class="fmeta">${[s.name_en, s.n_people ? T("sc.nPeople", { n: s.n_people }) : "", s.n_depts ? T("sc.nDepts", { n: s.n_depts }) : "", s.n_contacts ? T("sc.nContacts", { n: s.n_contacts }) : ""].filter(Boolean).map(v => esc(String(v))).join("・")}</div></li>`;
  return `<div class="card">
    <div class="fbx">
      <div class="fbx-row"><input type="search" id="sc-find" class="sc-find" value="${esc(S.sq || "")}" placeholder="${esc(T("sc.searchPh"))}" aria-label="${esc(T("sc.search"))}" autocomplete="off" data-noauto="1"><button type="button" class="fbx-btn${on.length ? " on" : ""}" data-act="sc-filters" aria-expanded="${S.scfOpen ? "true" : "false"}" aria-controls="sc-filters">${FUNNEL}<span>${esc(T("dir.filters"))}</span>${on.length ? `<b class="fbx-n">${on.length}</b>` : ""}</button></div>
      ${chips}${panel}
    </div>
    <div class="row rc-dirbar"><b>${esc(active ? T("sc.countOf", { n: hits.length, total: list.length }) : T("sc.count", { n: list.length }))}</b>${active ? ` <button class="btn quiet sm" data-act="sc-clear">${esc(T("dir.clear"))}</button>` : ""}</div>
    ${hits.length ? `<ul class="flist">${shown.map(row).join("")}</ul>${hits.length > shown.length ? `<div class="form-foot"><button class="btn ghost sm" data-act="sc-more">${esc(T("sc.more", { n: Math.min(PAGE, hits.length - shown.length) }))}</button></div>` : ""}` : `<div class="mini">${esc(T("sc.noHit"))}</div>`}
  </div>`;
}

// ── 還沒對到的寫法 ──
export function tidyHTML(S) {
  const d = S.schools || {}, list = d.schools || [], rows = S.untidy;
  if (!Array.isArray(rows)) return skeletonHTML();
  const manage = !!d.can_manage;
  // 標成「不是學校」的那些（無、自學、gap year）：收在最下面，點開看得到，管的人可以放回去。
  const skipped = Array.isArray(S.scSkipped) ? S.scSkipped : [];
  const skippedBox = !skipped.length ? "" : `<details class="sc-skipped"><summary>${esc(T("sc.skippedHead", { n: skipped.length }))}</summary><p class="mini">${esc(T("sc.skippedHint"))}</p>
      <ul class="flist">${skipped.map(k => `<li><div class="fhead"><b>${esc(k.name)}</b> <span class="tag">${esc(T("sc.nPeople", { n: k.n || 0 }))}</span>${
        manage ? ` <button type="button" class="btn quiet sm" data-act="sc-unskip" data-norm="${esc(k.norm)}" data-name="${esc(k.name)}"${S.busy ? " disabled" : ""}>${esc(T("sc.unskip"))}</button>` : ""}</div></li>`).join("")}</ul></details>`;
  if (!rows.length) return `<div class="card"><div class="mini">${esc(T("sc.tidyNone"))}</div>${skippedBox}</div>`;
  // 名冊認得出來的大學（管的人才有；名冊還沒載回來就先不印，載回來了 main.js 會再畫一次）
  const idx = manage ? S.uniIndex : null, hits = idx ? recogniseAll(rows, idx) : [];
  const have = new Set(list.map(s => norm(s.name)));
  const bulk = !hits.length ? "" : `<div class="note sc-uni" id="sc-uni"><p><b>${esc(T("sc.uniFound", { n: hits.length }))}</b> ${esc(T("sc.uniHint"))}</p>
      <div class="form-foot"><button type="button" class="btn sm" data-act="sc-uni-all"${S.busy ? " disabled" : ""}>${esc(T("sc.uniAll", { n: hits.length }))}</button></div></div>`;
  const row = (r, i) => {
    const sug = manage ? suggest(r.name, list, 3) : [];
    const uni = idx ? recogniseAny(r.name, idx) : null;
    // 差一點的大學：名冊上已經在清單裡的那幾所不列（上面「是這一所嗎」會有）
    const near = idx && !uni ? nearUnis(r.name, idx.near, 3).filter(x => !have.has(norm(x.name))) : [];
    const splitting = manage && S.scSplit === r.name;
    return `<li data-tidy="${i}"><div class="fhead"><b>${esc(r.name)}</b> <span class="tag">${esc(T("sc.nPeople", { n: r.n }))}</span></div>
      ${manage ? `<div class="sc-tidy">${uni ? `<button type="button" class="chip sm on" data-act="sc-uni-add" data-raw="${esc(r.name)}"${S.busy ? " disabled" : ""}>${esc(T(uni.kind === "university" ? "sc.uniAdd" : "sc.extraAdd", { where: uni.country, name: uni.name }))}</button>` : ""}${
        near.map((x, j) => `<button type="button" class="chip sm" data-act="sc-near-add" data-raw="${esc(r.name)}" data-j="${j}"${S.busy ? " disabled" : ""}>${esc(T("sc.nearAdd", { name: x.name, where: x.country }))}</button>`).join("")}${sug.length ? `<span class="mini">${esc(T("sc.tidyIs"))}</span>${sug.map(s => `<button type="button" class="chip sm" data-act="sc-link" data-raw="${esc(r.name)}" data-school="${esc(s.id)}"${S.busy ? " disabled" : ""}>${esc(pickLabel(s))}</button>`).join("")}` : ""}
        <span class="sc-pickrow"><input list="sc-all" class="sc-pick" placeholder="${esc(T("sc.tidyPickPh"))}" aria-label="${esc(T("sc.tidyPickPh"))}" data-noauto="1" autocomplete="off"><button type="button" class="btn ghost sm" data-act="sc-link-pick" data-raw="${esc(r.name)}"${S.busy ? " disabled" : ""}>${esc(T("sc.tidyPickBtn"))}</button>
        <button type="button" class="btn quiet sm" data-act="sc-new-from" data-raw="${esc(r.name)}">${esc(T("sc.tidyNew"))}</button>
        <button type="button" class="btn quiet sm" data-act="sc-split-open" data-raw="${esc(r.name)}" aria-expanded="${splitting ? "true" : "false"}">${esc(T("sc.split"))}</button>
        <button type="button" class="btn quiet sm" data-act="sc-skip" data-raw="${esc(r.name)}"${S.busy ? " disabled" : ""}>${esc(T("sc.skip"))}</button></span></div>
        ${splitting ? `<div class="sc-split" data-scsplit><p class="mini">${esc(T("sc.splitHint"))}</p>
          <div class="two"><label><i>${esc(T("sc.splitA"))}</i><input list="sc-all" name="a" data-noauto="1" autocomplete="off"></label><label><i>${esc(T("sc.splitB"))}</i><input list="sc-all" name="b" data-noauto="1" autocomplete="off"></label></div>
          <div class="form-foot"><button type="button" class="btn sm" data-act="sc-split" data-raw="${esc(r.name)}"${S.busy ? " disabled" : ""}>${esc(T("sc.splitBtn"))}</button><button type="button" class="btn quiet sm" data-act="sc-split-open" data-raw="">${esc(T("common.cancel"))}</button></div></div>` : ""}` : ""}</li>`;
  };
  return `<div class="card"><p class="mini">${esc(T("sc.tidyHint"))}</p>${bulk}
    <datalist id="sc-all">${list.map(s => { const h = pickHint(s); return `<option value="${esc(pickLabel(s))}"${h ? ` label="${esc(h)}"` : ""}></option>`; }).join("")}</datalist>
    <ul class="flist sc-tidylist">${rows.map(row).join("")}</ul>${skippedBox}</div>`;
}

// ── 「學校」那一頁：兩個分頁 ──
export function schoolsHTML(S) {
  const d = S.schools;
  if (S.scErr) return pageHead(T("sc.title"), "", []) + `<div class="msg err" role="status"><span class="msg-k">${esc(T("msg.err"))}</span><span>${esc(S.scErr)}</span></div>`;
  if (!d) return pageHead(T("sc.title"), "", []) + msgHTML(S.msg) + skeletonHTML();
  const list = d.schools || [], tab = S.scTab === "tidy" ? "tidy" : "list";
  const acts = d.can_manage && list.length ? [{ act: "sc-new", label: T("sc.new") }, { act: "sc-import", label: T("sc.import") }] : [];
  const tabs = [["list", T("sc.tabList", { n: list.length })], ["tidy", T("sc.tabTidy", { n: Array.isArray(S.untidy) ? S.untidy.length : (d.n_untidy || 0) })]];
  const tabHTML = !list.length ? "" : `<nav class="subtabs ptabs" aria-label="${esc(T("sc.title"))}">${tabs.map(([k, l]) => `<button type="button" class="subtab${k === tab ? " on" : ""}"${k === tab ? ' aria-current="page"' : ""} data-act="sc-tab" data-t="${k}">${esc(l)}</button>`).join("")}</nav>`;
  return pageHead(T("sc.title"), "", acts) + msgHTML(S.msg) + (S.scNew && d.can_manage ? newFormHTML(S.scNew, S.busy) : "") + tabHTML + (tab === "tidy" && list.length ? tidyHTML(S) : listHTML(S));
}

// ── 一所學校 ──
const mail = v => v ? `<a href="mailto:${esc(v)}">${esc(v)}</a>` : "";
const tel = v => v ? `<a href="tel:${esc(String(v).replace(/[^\d+#,]/g, ""))}">${esc(v)}</a>` : "";
const web = v => { const u = /^https?:\/\//i.test(v || "") ? v : (v ? "https://" + v : ""); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(String(v).replace(/^https?:\/\//i, "").replace(/\/$/, ""))}</a>` : ""; };

function deptFields(x) {
  return `<div class="two"><label><i>${esc(T("sc.d.name"))}</i><input name="name" maxlength="80" list="sc-depts" value="${esc(x.name || "")}"></label><label><i>${esc(T("sc.d.email"))}</i><input name="email" type="email" maxlength="120" value="${esc(x.email || "")}"></label></div>
    <div class="two"><label><i>${esc(T("sc.d.phone"))}</i><input name="phone" maxlength="60" value="${esc(x.phone || "")}"></label><label><i>${esc(T("sc.d.note"))}</i><input name="note" maxlength="500" value="${esc(x.note || "")}"></label></div>`;
}
function contactFields(x, depts) {
  return `<div class="two"><label><i>${esc(T("sc.c.name"))}</i><input name="name" maxlength="80" value="${esc(x.name || "")}"></label><label><i>${esc(T("sc.c.role"))}</i><input name="role" maxlength="80" value="${esc(x.role || "")}"></label></div>
    <div class="two"><label><i>${esc(T("sc.c.email"))}</i><input name="email" type="email" maxlength="120" value="${esc(x.email || "")}"></label><label><i>${esc(T("sc.c.phone"))}</i><input name="phone" maxlength="60" value="${esc(x.phone || "")}"></label></div>
    <div class="two"><label><i>${esc(T("sc.c.dept"))}</i><select name="department_id">${opt("", T("sc.c.none"), x.department_id || "")}${(depts || []).map(d => opt(d.id, d.name, x.department_id || "")).join("")}</select></label><label><i>${esc(T("sc.c.note"))}</i><input name="note" maxlength="500" value="${esc(x.note || "")}"></label></div>`;
}

export function schoolHTML(d, S) {
  const s = d.school || {}, manage = !!d.can_manage, busy = S.busy ? " disabled" : "";
  const depts = d.departments || [], contacts = d.contacts || [], names = d.names || [], people = d.people || [];
  const lede = [s.city, s.country && s.country !== "Taiwan" ? s.country : "", s.is_public === true ? T("sc.public") : s.is_public === false ? T("sc.private") : "", T("sc.kind." + (s.kind || "other"))].filter(Boolean).map(esc).join("・");
  // 基本資料：管的人是一張表單；看的人是幾行字
  const about = manage ? `<div data-scedit>
      <div class="two"><label><i>${esc(T("sc.f.name"))}</i><input name="name" maxlength="120" value="${esc(s.name || "")}"${s.code ? " disabled" : ""}></label><label><i>${esc(T("sc.f.nameEn"))}</i><input name="name_en" maxlength="120" value="${esc(s.name_en || "")}"></label></div>
      ${s.code ? `<p class="mini">${esc(T("sc.officialName"))}</p>` : ""}
      <div class="two"><label><i>${esc(T("sc.f.kind"))}</i><select name="kind">${KINDS.map(k => opt(k, T("sc.kind." + k), s.kind)).join("")}</select></label>
        <label><i>${esc(T("sc.f.public"))}</i><select name="is_public">${opt("", T("sc.f.unknown"), s.is_public == null ? "" : String(s.is_public))}${opt("true", T("sc.public"), String(s.is_public))}${opt("false", T("sc.private"), String(s.is_public))}</select></label></div>
      <div class="two"><label><i>${esc(T("sc.f.city"))}</i><input name="city" maxlength="60" value="${esc(s.city || "")}"></label><label><i>${esc(T("sc.f.country"))}</i><input name="country" maxlength="60" value="${esc(s.country || "")}"></label></div>
      <div class="two"><label><i>${esc(T("sc.f.address"))}</i><input name="address" maxlength="200" value="${esc(s.address || "")}"></label><label><i>${esc(T("sc.f.phone"))}</i><input name="phone" maxlength="60" value="${esc(s.phone || "")}"></label></div>
      <label><i>${esc(T("sc.f.url"))}</i><input name="url" maxlength="200" value="${esc(s.url || "")}"></label>
      <label><i>${esc(T("sc.f.notes"))}</i><textarea name="notes" rows="3" maxlength="4000">${esc(s.notes || "")}</textarea></label>
      <div class="form-foot"><button class="btn sm" data-act="sc-save"${busy}>${esc(T("common.save"))}</button>${s.url ? `<span class="mini">${web(s.url)}</span>` : ""}</div></div>`
    : `<ul class="flist">${[[T("sc.f.nameEn"), esc(s.name_en)], [T("sc.f.address"), esc(s.address)], [T("sc.f.phone"), tel(s.phone)], [T("sc.f.url"), web(s.url)], [T("sc.f.notes"), esc(s.notes)]].filter(x => x[1]).map(([k, v]) => `<li><div class="fmeta">${esc(k)}</div><div>${v}</div></li>`).join("")}</ul>`;
  // 其他寫法
  const nameChips = names.length ? `<div class="fbx-chips">${names.map(a => manage
      ? `<button type="button" class="chip sm on" data-act="sc-unlink" data-norm="${esc(a.norm)}" aria-label="${esc(T("sc.nameRemove", { name: a.name }))}"${busy}>${esc(a.name)} ×</button>`
      : `<span class="chip sm">${esc(a.name)}</span>`).join("")}</div>` : `<div class="mini">${esc(T("sc.noNames"))}</div>`;
  const nameAdd = manage ? `${foldStart("scname", "data-scname", T("sc.nameAdd"), S)}
      <label><i>${esc(T("sc.nameAdd"))}</i><input name="alias" maxlength="120"></label>
      <div class="form-foot"><button class="btn sm" data-act="sc-name-add"${busy}>${esc(T("sc.nameAddBtn"))}</button></div></div></details>` : "";
  // 處室與聯絡人
  const editing = S.scEdit || "";
  const contactRow = c => editing === "contact:" + c.id && manage
    ? `<li data-scc="${esc(c.id)}">${contactFields(c, depts)}<div class="form-foot"><button class="btn sm" data-act="sc-contact-save" data-id="${esc(c.id)}"${busy}>${esc(T("common.save"))}</button><button class="btn quiet sm" data-act="sc-edit" data-k="">${esc(T("common.cancel"))}</button></div></li>`
    : `<li><div class="fhead"><b>${esc(c.name || c.email || c.phone)}</b>${c.role ? ` <span class="tag">${esc(c.role)}</span>` : ""}</div>
        <div class="fmeta">${[mail(c.email), tel(c.phone), esc(c.note)].filter(Boolean).join("・")}${manage ? ` <button class="btn quiet sm" data-act="sc-edit" data-k="contact:${esc(c.id)}">${esc(T("common.edit"))}</button><button class="btn quiet sm" data-act="sc-contact-del" data-id="${esc(c.id)}"${busy}>${esc(T("common.delete"))}</button>` : ""}</div></li>`;
  const contactList = list => list.length ? `<ul class="flist sc-contacts">${list.map(contactRow).join("")}</ul>` : "";
  const deptCard = x => `<div class="card sc-dept">${editing === "dept:" + x.id && manage
      ? `<div data-scd="${esc(x.id)}">${deptFields(x)}<div class="form-foot"><button class="btn sm" data-act="sc-dept-save" data-id="${esc(x.id)}"${busy}>${esc(T("common.save"))}</button><button class="btn quiet sm" data-act="sc-edit" data-k="">${esc(T("common.cancel"))}</button></div></div>`
      : `<div class="fhead"><b>${esc(x.name)}</b></div><div class="fmeta">${[mail(x.email), tel(x.phone), esc(x.note)].filter(Boolean).join("・")}${manage ? ` <button class="btn quiet sm" data-act="sc-edit" data-k="dept:${esc(x.id)}">${esc(T("common.edit"))}</button><button class="btn quiet sm" data-act="sc-dept-del" data-id="${esc(x.id)}"${busy}>${esc(T("common.delete"))}</button>` : ""}</div>`}
      ${contactList(contacts.filter(c => c.department_id === x.id))}</div>`;
  const loose_ = contacts.filter(c => !c.department_id || !depts.some(x => x.id === c.department_id));
  const deptAdd = manage ? `${foldStart("scdept", "data-scdadd", T("sc.deptAdd"), S)}${deptFields((S.scDraft || {}).dept || {})}
      <div class="form-foot"><button class="btn sm" data-act="sc-dept-add"${busy}>${esc(T("sc.deptAdd"))}</button></div></div></details>
    ${foldStart("sccontact", "data-sccadd", T("sc.contactAdd"), S)}${contactFields((S.scDraft || {}).contact || {}, depts)}
      <div class="form-foot"><button class="btn sm" data-act="sc-contact-add"${busy}>${esc(T("sc.contactAdd"))}</button></div></div></details>` : "";
  const deptHTML = `<datalist id="sc-depts">${DEPTS.map(n => `<option value="${esc(n)}"></option>`).join("")}</datalist>
    ${depts.length || contacts.length ? "" : `<div class="mini">${esc(T("sc.noDepts"))}</div>`}${depts.map(deptCard).join("")}
    ${loose_.length ? `<div class="card sc-dept"><div class="fhead"><b>${esc(T("sc.general"))}</b></div>${contactList(loose_)}</div>` : ""}${deptAdd}`;
  // 這所學校的人
  const peopleHTML = people.length ? `<ul class="flist">${people.map(p => `<li><div class="fhead"><a href="#people/${esc(p.id)}" data-act="open-person" data-id="${esc(p.id)}"><b>${esc(p.name || T("common.noName"))}</b></a> <span class="tag${p.current ? " open" : ""}">${esc(T(p.current ? "sc.now" : "sc.past"))}</span></div><div class="fmeta">${esc(p.grad_year ? String(p.grad_year) : "")}</div></li>`).join("")}</ul>`
    : `<div class="mini">${esc(T("sc.noPeople"))}</div>`;
  return pageHead(esc(s.name || ""), lede, [], { act: "back-schools", label: T("sc.back") }) + msgHTML(S.msg)
    + sectionHTML(T("sc.depts"), deptHTML, { id: "sc-depts" })
    + sectionHTML(T("sc.about"), about, { id: "sc-about" })
    + sectionHTML(T("sc.names", { n: names.length }), `<p class="mini">${esc(T("sc.namesHint"))}</p>${nameChips}${nameAdd}`, { id: "sc-names" })
    + contactedHTML(d.contacted)
    + sectionHTML(T("sc.people", { n: people.length }), peopleHTML, { id: "sc-people" })
    + (manage ? `<div class="form-foot"><button class="btn quiet sm" data-act="sc-del" data-id="${esc(s.id)}"${busy}>${esc(T("sc.del"))}</button></div>` : "");
}
