// 登入的人看到的「我的檔案」（2026-12-11）。
// Paul：「right now, it goes back to the link when they log in, but they should see… this profile thing, and they should be able to edit that」。
// 以前登入之後看到的是同一份問卷；現在第一個分頁是他在 BT 名單上的那一份，排法跟後台「紀錄 → 人」的一個人一樣：
// 個人資料、你和 BT（標籤、參加過的活動，只能看）、聯絡方式、學校、工作。問卷裡不在名單上的題目與同意照舊各一個分頁。
//
// state.rec 有東西就是這一種畫面（main.js 只在登入的人身上放，拿連結的人沒有）：
//   schools、work：畫面上現在的每一筆。was：載進來那一刻的樣子，沒改過的那一半存的時候不送（資料庫一列都不碰）。
//   photo：剛傳好、還沒存的那一張（people bucket 的路徑）。info：rc_my_record() 回的（標籤、活動、哪幾筆是 BT 記的），沒有就是那一支還沒跑。
// 名字、所在地、聯絡方式這些一格一個的，直接用 state 原本那幾格，存檔走原本那一支（rc_public_profile_save_all），沒有第二條路。
import * as UI from "./ui.js";
import { SCHOOL_LEVELS, PHOTO_MAX_MB } from "../../shared/forms.js";

const str = v => (v == null ? "" : String(v));
const esc = s => UI.esc(s);
export const ROWS_MAX = 12;   // 跟資料庫同一個數字（rc_public_profile_rows_save）
const COLS = { schools: ["name", "level", "from", "to"], work: ["org", "title", "from", "to"] };
const KINDS = ["schools", "work"];

export const RTX = {
  hello: ["這是你在 BT 的檔案。直接改，改完按最下面的「儲存」。", "This is your record with BT. Change anything you like, then press Save at the bottom."],
  helloStaff: ["改完按最下面的「儲存」。", "Press Save at the bottom when you are done."],
  events: ["看活動", "Events"], settings: ["設定", "Settings"], how: ["怎麼用", "How it works"], out: ["登出", "Sign out"],
  h_profile: ["個人資料", "Profile"], h_bt: ["你和 BT", "You and BT"], h_contacts: ["聯絡方式", "Contact"], h_schools: ["學校", "Schools"], h_work: ["工作", "Work"],
  photo: ["大頭照", "Photo"], photoPick: ["換照片", "Change photo"], photoAdd: ["放照片", "Add a photo"], photoUp: ["上傳中…", "Uploading…"],
  photoNote: ["JPG、PNG 或 WebP，最多 {n} MB。", "JPG, PNG or WebP, up to {n} MB."], photoNew: ["新的照片還沒存，按「儲存」才會換。", "Your new photo is not saved yet. Press Save to keep it."],
  // 2026-12-12：每一種帳號都在這裡放照片（以前幹部、校友、實習生在設定頁）。幹部的會上公開的團隊頁，上傳之前要講清楚。
  photoTeam: ["這張照片會放上任何人都看得到的團隊頁，也會出現在幹部的進度牆。", "This photo goes on the public Team page, which anyone can see, and on the cadre progress wall."],
  photoIntern: ["這張照片會出現在實習生的進度牆，不會放上公開的頁面。", "This photo shows on the intern progress wall, not on a public page."],
  photoAlumni: ["你填了校友頁的話，這張照片會跟著出現在公開的校友頁。", "If you fill in your alumni page card, this photo shows with it on the public alumni page."],
  lang: ["English", "中文"],
  btNote: ["這一塊是 BT 記的，這裡不能改。有不對的地方，寫信到 main@beyondtaiwannpo.com。", "BT keeps this part, so it cannot be changed here. If something is wrong, write to main@beyondtaiwannpo.com."],
  btNone: ["現在還沒有紀錄。之後你參加 BT 的活動，會出現在這裡。", "Nothing here yet. BT events you take part in will show up here."],
  since: ["{y} 年起", "since {y}"],
  contactsNote: ["BT 聯絡你用的，不會放在對外的頁面。改這裡的 email 不會改到登入用的 email。", "BT uses these to reach you. They are never shown on a public page. Changing the email here does not change the one you sign in with."],
  name: ["學校名稱", "School"], level: ["哪一種", "Type"], org: ["公司或單位", "Organisation"], title: ["職稱", "Job title"], from: ["開始年", "From"], to: ["結束年", "To"],
  now: ["結束年空著，就是現在還在。", "Leave To empty if it is current."],
  lvNone: ["請選", "Choose"], lv_middle: ["國中", "Middle school"], lv_high: ["高中", "High school"], lv_university: ["大學或研究所", "University"], lv_other: ["其他", "Other"],
  add_schools: ["加一所學校", "Add a school"], add_work: ["加一份工作", "Add a job"], del: ["拿掉", "Remove"],
  delAria: ["拿掉「{v}」", "Remove {v}"], rowN: ["第 {n} 筆", "Entry {n}"],
  none_schools: ["還沒有學校。", "No schools yet."], none_work: ["還沒有工作。", "No work yet."],
  byBT: ["BT 記的。年份可以補，要拿掉請寫信給 BT。", "Added by BT. You can fill in the years; to remove it, write to BT."],
};
const LABELS = { member: ["幹部", "Member"], intern: ["實習生", "Intern"], student: ["學員", "Student"], mentee: ["Mentee", "Mentee"], mentor: ["Mentor", "Mentor"], speaker: ["講者", "Speaker"],
  volunteer: ["志工", "Volunteer"], organizer: ["工作人員", "Organizer"], professor: ["教授", "Professor"], admission_officer: ["招生官", "Admission officer"], connection: ["BT 的朋友", "BT friend"], alumni: ["校友", "Alumni"] };
const PAST = { member: ["校友", "Alumni"], student: ["以前的學員", "Former student"] };
const rt = (k, en, vars) => str((RTX[k] || ["", ""])[en ? 1 : 0]).replace(/\{(\w+)\}/g, (m, x) => (vars && vars[x] != null ? String(vars[x]) : ""));
const mail = s => esc(s).replace(UI.MAIL, `<a href="mailto:${UI.MAIL}">${UI.MAIL}</a>`);

// ── 狀態 ──
const cleanRow = (kind, r) => Object.fromEntries(COLS[kind].map(k => [k, str(r && r[k]).trim()]));
export const cleanRows = (kind, rows) => (rows || []).map(r => cleanRow(kind, r)).filter(r => COLS[kind].some(k => k !== "level" && r[k]));
// rows：rc_public_profile_rows 回的。info：rc_my_record 回的（沒有就 null）。
export function recFrom(rows, info) {
  const rec = { photo: "", info: info && info.v ? info : null, was: {} };
  for (const k of KINDS) { rec[k] = (Array.isArray(rows && rows[k]) ? rows[k] : []).map(r => cleanRow(k, r)); rec.was[k] = JSON.stringify(cleanRows(k, rec[k])); }
  return rec;
}
// 進草稿的那一份：**只放改過的那一半**。沒改過的也放的話，BT 在這中間幫他加了一所學校，舊草稿會把它蓋掉，存的時候還會當成是他拿掉的。
export function recKeep(rec) {
  const ch = recRows(rec) || {};
  return Object.assign({ photo: rec.photo }, ...KINDS.filter(k => ch[k]).map(k => ({ [k]: rec[k] })));
}
// 草稿裡打到一半的那幾筆放回來；was 與 info 一律照資料庫這一次回的。
export function recDraft(rec, d) {
  if (!rec || !d || typeof d !== "object") return rec;
  const out = Object.assign({}, rec);
  for (const k of KINDS) if (Array.isArray(d[k])) out[k] = d[k].slice(0, 50).map(r => cleanRow(k, r));
  if (UI.PHOTO_PATH_RE.test(str(d.photo))) out.photo = d.photo;
  return out;
}
// 改過的那一半才送。兩半都沒改回 null。
export function recRows(rec) {
  const out = {};
  for (const k of KINDS) { const now = cleanRows(k, rec[k]); if (JSON.stringify(now) !== rec.was[k]) out[k] = now; }
  return Object.keys(out).length ? out : null;
}
export function readRecRows(fields, rec) {
  const out = Object.assign({}, rec, { schools: rec.schools.map(r => Object.assign({}, r)), work: rec.work.map(r => Object.assign({}, r)) });
  for (const f of Array.from(fields || [])) {
    const m = /^rec\.(schools|work)\.(\d+)\.(name|level|org|title|from|to)$/.exec(str(f && f.name));
    if (m && COLS[m[1]].includes(m[3]) && out[m[1]][Number(m[2])]) out[m[1]][Number(m[2])][m[3]] = str(f.value);
  }
  return out;
}
export const addRow = (rec, kind) => (KINDS.includes(kind) && rec[kind].length < ROWS_MAX ? Object.assign({}, rec, { [kind]: rec[kind].concat([cleanRow(kind, {})]) }) : rec);
export const delRow = (rec, kind, i) => (KINDS.includes(kind) ? Object.assign({}, rec, { [kind]: rec[kind].filter((_, n) => n !== i) }) : rec);
// 一筆是不是 BT 記的（拿不掉、名字改了會變成兩筆，所以名字那兩格鎖起來）。只看載進來的那幾筆。
export function isKept(rec, kind, r) {
  const kept = ((rec.info || {}).kept || {})[kind];
  const key = kind === "schools" ? str(r.name).trim().toLowerCase() : `${str(r.org).trim().toLowerCase()}|${str(r.title).trim().toLowerCase()}`;
  return Array.isArray(kept) && kept.includes(key) && JSON.parse(rec.was[kind]).some(w => JSON.stringify(kind === "schools" ? [w.name.toLowerCase()] : [w.org.toLowerCase(), w.title.toLowerCase()]) === JSON.stringify(key.split("|")));
}
export function photoProblem(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(str(file && file.type))) return "photo_type";
  return file.size > PHOTO_MAX_MB * 1024 * 1024 ? "photo_big" : "";
}

// ── 畫面 ──
export const nameOf = (s, en) => (en ? [s.name_en, s.name_zh] : [s.name_zh, s.name_en]).map(x => str(x).trim()).find(Boolean) || "";
// 大頭照：剛傳的先，再來是名單上的，都沒有就用帳號上原本那一張（以前在設定頁傳的，存成 data URL）。
const AV_OK = /^(https?:|blob:)|^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const photoNow = m => [m.photo_url, (m.me || {}).avatar].map(str).find(x => AV_OK.test(x)) || "";
export function facePic(s, v, name) {
  const src = (v.thumbs || {})[(s.rec || {}).photo] || photoNow(v.meta || {});
  return `<div class="pf-me-pic">${AV_OK.test(src) ? `<img src="${esc(src)}" alt="">` : `<span aria-hidden="true">${esc([...str(name)][0] || "?")}</span>`}</div>`;
}
// 幹部的最上面不是這一段，是 ./staff.js 的 headHTML（檔案與設定合成一頁）。
// m.me 是他的帳號（main.js 放的）。有站台頂欄的時候，幹部的頂欄沒有登出，所以這裡留著；其他人的頂欄本來就有，不畫第二顆。
export function recHeadHTML(s, v) {
  const en = v.en, name = nameOf(s, en), m = v.meta || {}, L = `?lang=${en ? "en" : "zh"}`;
  const out = !m.me || m.me.role === "cadre" ? `<button type="button" data-nav="signout">${esc(rt("out", en))}</button>` : "";
  return `<header class="pf-me">${facePic(s, v, name)}<div class="pf-me-t"><h1>${esc(name)}</h1><p>${esc(rt("hello", en))}</p></div>
    <nav class="pf-me-nav"><button type="button" data-nav="tour">${esc(rt("how", en))}</button><a href="../events/${L}">${esc(rt("events", en))}</a><a href="../settings/${L}">${esc(rt("settings", en))}</a>${m.me ? `<button type="button" data-nav="lang" lang="${en ? "zh-Hant" : "en"}">${esc(rt("lang", en))}</button>` : ""}${out}</nav></header>`;
}
const sec = (k, en, body, note) => `<section class="pf-sec" aria-labelledby="pf-s-${k}"><h2 id="${k === "profile" ? "pf-h" : "pf-s-" + k}"${k === "profile" ? ' tabindex="-1"' : ""}>${esc(rt("h_" + k, en))}</h2>${note ? `<p class="pf-h">${mail(note)}</p>` : ""}${body}</section>`.replace(`aria-labelledby="pf-s-profile"`, 'aria-labelledby="pf-h"');
function labelsHTML(rec, en) {
  if (!rec.info) return "";
  const i = en ? 1 : 0, labs = (rec.info.labels || []).filter(l => LABELS[l.label]), evs = rec.info.events || [];
  const chips = labs.map(l => `<li><b>${esc(((l.current === false && PAST[l.label]) || LABELS[l.label])[i])}</b>${l.since ? ` <span>${esc(rt("since", en, { y: l.since }))}</span>` : ""}</li>`).join("");
  const rows = evs.map(e => ({ t: str(en ? e.title_en || e.title_zh : e.title_zh || e.title_en).trim(), d: UI.dayText(e.starts_at), r: (LABELS[e.role] || ["", ""])[i] })).filter(e => e.t)
    .map(e => `<li><b>${esc(e.t)}</b><span>${esc([e.d, e.r].filter(Boolean).join(" · "))}</span></li>`).join("");
  return sec("bt", en, chips || rows ? `${chips ? `<ul class="pf-tags">${chips}</ul>` : ""}${rows ? `<ul class="pf-evs">${rows}</ul>` : ""}` : `<p class="pf-none">${esc(rt("btNone", en))}</p>`, rt("btNote", en));
}
function rowsHTML(kind, s, v) {
  const en = v.en, rec = s.rec, rows = rec[kind], bad = (v.errors || {})["rec." + kind], d = v.busy ? " disabled" : "";
  const one = (r, i) => {
    const keep = isKept(rec, kind, r), id = k => `pf-rec-${kind}-${i}-${k}`, nm = k => `rec.${kind}.${i}.${k}`;
    const box = (k, o = {}) => `<div class="pf-f pf-c-${k}"><label class="pf-l" for="${id(k)}">${esc(rt(k, en))}</label><input type="text" id="${id(k)}" name="${nm(k)}" value="${esc(r[k])}" maxlength="${o.max || 160}"${o.year ? ' inputmode="numeric" placeholder="YYYY"' : ""}${o.lock ? " readonly" : ""} autocomplete="off"></div>`;
    const lv = `<div class="pf-f pf-c-level"><label class="pf-l" for="${id("level")}">${esc(rt("level", en))}</label><select id="${id("level")}" name="${nm("level")}"><option value="">${esc(rt("lvNone", en))}</option>${SCHOOL_LEVELS.map(l => `<option value="${l}"${r.level === l ? " selected" : ""}>${esc(rt("lv_" + l, en))}</option>`).join("")}</select></div>`;
    const first = kind === "schools" ? box("name", { lock: keep }) + lv : box("org", { lock: keep }) + box("title", { max: 120, lock: keep });
    const label = (kind === "schools" ? r.name : r.org || r.title) || rt("rowN", en, { n: i + 1 });
    return `<li class="pf-rrow" data-rec-row="${kind}:${i}"><div class="pf-rgrid">${first}${box("from", { max: 4, year: true })}${box("to", { max: 4, year: true })}</div>${keep ? `<p class="pf-h">${esc(rt("byBT", en))}</p>` : `<button type="button" class="pf-rm" data-rec-del="${kind}:${i}" aria-label="${esc(rt("delAria", en, { v: label }))}"${d}>${esc(rt("del", en))}</button>`}</li>`;
  };
  return sec(kind, en, `${rows.length ? `<p class="pf-h">${esc(rt("now", en))}</p><ul class="pf-rrows">${rows.map(one).join("")}</ul>` : `<p class="pf-none">${esc(rt("none_" + kind, en))}</p>`}
    <p class="pf-err" id="pf-rec-${kind}-e" role="alert"${bad ? "" : " hidden"}>${bad ? esc(UI.errorText(bad, en)) : ""}</p>
    ${rows.length < ROWS_MAX ? `<button type="button" class="btn ghost pf-add" data-rec-add="${kind}"${d}>${esc(rt("add_" + kind, en))}</button>` : ""}`);
}
export function recordHTML(s, v) {
  const en = v.en, er = v.errors || {}, rec = s.rec, up = (v.up || {}).rec, nu = rec.photo;
  const f = (p, o) => UI.fieldHTML(p, s, er, en, o);
  const m = v.meta || {}, where = { cadre: "photoTeam", intern: "photoIntern", alumni: "photoAlumni" }[(m.me || {}).role];
  const photo = `<div class="pf-pic"><span class="pf-l">${esc(rt("photo", en))}</span><label class="btn ghost pf-file">${esc(rt(up ? "photoUp" : photoNow(m) || nu ? "photoPick" : "photoAdd", en))}<input type="file" data-rec-photo accept="image/jpeg,image/png,image/webp"${up || v.busy ? " disabled" : ""}></label>
    <p class="pf-h">${esc(rt(nu ? "photoNew" : "photoNote", en, { n: PHOTO_MAX_MB }))}${where ? ` ${esc(rt(where, en))}` : ""}</p><p class="pf-err" role="alert"${er["rec.photo"] ? "" : " hidden"}>${er["rec.photo"] ? esc(UI.errorText(er["rec.photo"], en)) : ""}</p></div>`;
  const job = ["job_title", "job_org"].some(k => str(s[k]).trim() || UI.isLinked(s, k)) ? f("job_title") + f("job_org") : "";
  const mails = ["email", "phone", "line", "ig", "linkedin", "website", "facebook", "wechat", "whatsapp"];
  const plain = { email: { type: "email", mode: "email", plain: true }, phone: { type: "tel", mode: "tel" }, website: { plain: true, mode: "url" } };
  return `<input type="hidden" name="rec.on" value="1">${v.staff ? `<p class="pf-h">${esc(rt("helloStaff", en))}</p>` : ""}
    ${sec("profile", en, `${photo}<div class="pf-grid" id="pf-tour-name">${f("name_zh", { lang: "zh-Hant" })}${f("name_en", { lang: "en" })}${f("nickname")}${f("how_known")}${f("city")}${f("country")}${job}${f("field", { wide: true })}${f("bio", { wide: true, area: true, rows: 4, counter: true })}</div>`)}
    ${labelsHTML(rec, en)}
    ${sec("contacts", en, `<div class="pf-grid">${mails.map(k => f("contacts." + k, Object.assign({ max: UI.LIMITS.contact }, plain[k] || { plain: true }))).join("")}</div>`, rt("contactsNote", en))}
    ${rowsHTML("schools", s, v)}
    ${rowsHTML("work", s, v)}`;
}
