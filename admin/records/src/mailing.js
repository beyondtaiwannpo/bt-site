// 後台「紀錄」的「寄信名單」那一頁（2026-12-01，supabase/migrations/2027-01-30-mailing.sql）。
//
// Paul 2026-11-30：「we wanted to have a mail system where we can just pull out from all the schools, all the records, all the people,
//   and then from that system that can go to BT [email]… right now we have to search up 400 different schools and then put them into emails.」
//
// **網站不寄信。** 這一頁只做三件事：挑出名單、讓人檢查一遍、把 email 複製走或帶到 BT 的 Gmail（收件人放密件副本）。
// 寄出去的那一下是在 Gmail 裡按的，不是這裡（GOALS「不自己做電子報群發」）。
// 誰拿得到誰的 email 是資料庫決定的：學校的信箱是讀得到紀錄的人；人的 email 只有管得了紀錄的人，而且學員要自己勾過電子報才會回來。
// 這一支只有畫面與純函式，不碰資料庫也不碰 DOM。**esc 是自己的一份。**
import { T } from "./strings.js";
import { pageHead, msgHTML, sectionHTML, skeletonHTML, filterDirectory, dirOptions, labelName, parseLabel } from "./ui.js";

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur == null ? "" : cur) ? " selected" : ""}>${esc(label)}</option>`;

// BT 的 Gmail。寄信用這個帳號開（網址帶 authuser，瀏覽器登了好幾個 Google 帳號的時候才不會開錯）。這個信箱本來就印在官網頁尾。
export const BT_GMAIL = "main@beyondtaiwannpo.com";
// 一批幾個收件人。Gmail 的寫信網址把收件人放在網址裡，太長會開不起來；五十個大約兩千個字元，安全。
// 免費的 Gmail 一天大約寄得出 500 個收件人，所以四百所學校是八批，一天寄得完，再多就要分兩天。
export const BATCH = 50;
export const GMAIL_DAILY = 500;
export const PAGE = 100;
export const NO_DEPT = "__none";

// ── 學校那一邊 ──
// rows 是 ml_school_emails() 回的（一列一個 email）。f：{ city, type, kind, dept, noDept: bool, noContact: bool, skip: 聯絡紀錄的 id }
export function schoolRows(rows, f, log) {
  const x = f || {};
  const skip = x.skip ? new Set((((log || []).find(o => o.id === x.skip) || {}).schools) || []) : null;
  return (Array.isArray(rows) ? rows : []).filter(r => {
    if (x.country && (r.country || "") !== x.country) return false;
    if (x.city && r.city !== x.city) return false;
    if (x.type === "public" && r.is_public !== true) return false;
    if (x.type === "private" && r.is_public !== false) return false;
    if (x.kind && r.kind !== x.kind) return false;
    if (x.dept === NO_DEPT ? !!r.dept : (x.dept && r.dept !== x.dept)) return false;
    if (x.noDept && r.src === "dept") return false;
    if (x.noContact && r.src === "contact") return false;
    if (skip && skip.has(r.school_id)) return false;
    return true;
  }).map(r => ({ key: "s:" + r.school_id + ":" + r.email, email: r.email, name: r.who || r.dept || r.school, sub: [r.school, r.dept, r.role].filter(Boolean).join(" · "), school_id: r.school_id, school: r.school, dept: r.dept, role: r.role }));
}
// 縣市的選項跟著國家走（選了國家就只列那個國家的城市）。country 那一欄要 2027-01-31-universities.sql 跑過才有，沒有就沒有那個下拉。
export function schoolOptions(rows, country) {
  const count = pick => { const m = new Map(); for (const r of rows || []) { const v = pick(r); if (v) m.set(v, (m.get(v) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "zh-Hant")); };
  return { country: count(r => r.country), city: count(r => !country || (r.country || "") === country ? r.city : ""), dept: count(r => r.dept), kind: count(r => r.kind) };
}

// ── 人那一邊 ──
// dir 是名錄（rc_directory，篩選跟「人」那一頁同一套）；emails 是 ml_people_emails() 回的。
// 回 { rows, noEmail, noConsent }：資料庫沒給 email 的人不會進 rows，只算進後面兩個數字。
export function peopleRows(dir, emails, q, f) {
  const by = new Map((Array.isArray(emails) ? emails : []).map(e => [e.id, e]));
  const out = { rows: [], noEmail: 0, noConsent: 0 };
  for (const p of filterDirectory(dir, q, f)) {
    const e = by.get(p.id);
    if (!e || !e.email) { if (e && e.why === "no_consent") out.noConsent++; else out.noEmail++; continue; }
    out.rows.push({ key: "p:" + p.id, email: e.email, name: p.name || "", sub: [p.school, p.grad_year, p.team].filter(Boolean).join(" · "), person_id: p.id, school: p.school || "", dept: "", role: "" });
  }
  return out;
}

// ── 「開放時通知我」那一邊（2026-12-10，⚠ 還在討論，還沒定案）──
// /apply/ 那顆按鈕跳出來的視窗（apply/src/notify.js），不用登入，存進 notify_signups（2027-02-27-notify-signups.sql）。
// 這裡讀的是 ml_notify_emails()：**只有管得了紀錄的人叫得到**，跟「人」那個分頁同一道門。一個 email 一列。
// list 是那一支回的；pick 是「想知道哪一個活動」挑的那一個。回 { rows, options: [[活動, 幾個人]] }。
export function notifyRows(list, pick) {
  const out = { rows: [], options: [] }, count = new Map();
  for (const r of Array.isArray(list) ? list : []) {
    const email = String(r.email || "").trim(), evs = Array.isArray(r.programmes) ? r.programmes.map(String) : [];
    if (!email) continue;
    for (const e of evs) count.set(e, (count.get(e) || 0) + 1);
    if (pick && !evs.includes(pick)) continue;
    out.rows.push({ key: "n:" + r.id, id: r.id, email, name: String(r.name || "").trim(), sub: evs.join("、"), events: evs, school: "", dept: "", role: "" });
  }
  out.options = [...count].sort((x, y) => y[1] - x[1] || String(x[0]).localeCompare(String(y[0]), "zh-Hant"));
  return out;
}

// ── 名單：同一個 email 只留一個、拿掉被取消勾選的 ──
export function dedupe(rows) {
  const seen = new Set(), out = [];
  for (const r of rows || []) { const k = String(r.email || "").trim().toLowerCase(); if (!k || seen.has(k)) continue; seen.add(k); out.push({ ...r, email: k }); }
  return out;
}
export const picked = (rows, off) => dedupe(rows).filter(r => !(off || []).includes(r.email));
export function batches(list, size) {
  const n = Math.max(1, size || BATCH), out = [];
  for (let i = 0; i < (list || []).length; i += n) out.push(list.slice(i, i + n));
  return out;
}
// Gmail 的寫信頁：收件人是 BT 自己，其他人全部放密件副本（收到的人看不到彼此）。主旨可以先帶進去，內文在 Gmail 裡寫。
export function gmailURL(emails, subject) {
  const q = [["authuser", BT_GMAIL], ["view", "cm"], ["fs", "1"], ["to", BT_GMAIL], ["bcc", (emails || []).join(",")]];
  if (String(subject || "").trim()) q.push(["su", String(subject).trim()]);
  return "https://mail.google.com/mail/?" + q.map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
}
const cell = v => { const s = String(v == null ? "" : v); return /[",\n\r]/.test(s) || /^[=+\-@\t]/.test(s) ? `"${(/^[=+\-@\t]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };
// 下載用的 CSV（給合併列印、或別的寄信工具）。開頭是 = + - @ 的字前面補一個單引號，試算表才不會把它當公式跑。
export function listCSV(rows) {
  return "﻿" + [["name", "school", "department", "title", "email"]].concat((rows || []).map(r => [r.name, r.school, r.dept, r.role, r.email])).map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
export const schoolIds = rows => [...new Set((rows || []).map(r => r.school_id).filter(Boolean))];

// ── 畫面 ──
function schoolFilters(M, rows, log) {
  const f = M.sf || {}, o = schoolOptions(rows, f.country);
  const box = (name, label, any, opts) => `<label><i>${esc(label)}</i><select name="${name}" class="ml-sf" data-noauto="1">${opt("", any, f[name] || "")}${opts.map(([v, l]) => opt(v, l, f[name] || "")).join("")}</select></label>`;
  const chip = (k, label) => `<button type="button" class="chip sm${f[k] ? "" : " on"}" aria-pressed="${f[k] ? "false" : "true"}" data-act="ml-quick" data-k="${k}">${esc(label)}</button>`;
  return `<div class="fbx-panel"><div class="fbx-grid">${o.country.length ? box("country", T("sc.country"), T("sc.anyCountry"), o.country.map(([c, n]) => [c, `${c} (${n})`])) : ""}${box("city", T("sc.city"), T("sc.anyCity"), o.city.map(([c, n]) => [c, `${c} (${n})`]))}${
      box("type", T("sc.type"), T("sc.anyType"), [["public", T("sc.public")], ["private", T("sc.private")]])}${
      box("kind", T("sc.kind"), T("sc.anyKind"), o.kind.map(([k]) => [k, T("sc.kind." + k)]))}${
      box("dept", T("ml.dept"), T("ml.anyDept"), o.dept.map(([d, n]) => [d, `${d} (${n})`]).concat([[NO_DEPT, T("ml.noDept")]]))}${
      (log || []).length ? box("skip", T("ml.skip"), T("ml.skipNone"), log.filter(x => (x.schools || []).length).map(x => [x.id, `${x.title} (${x.sent_on})`])) : ""}</div>
    <div class="fbx-toggles" role="group" aria-label="${esc(T("ml.include"))}"><span class="mini">${esc(T("ml.include"))}</span>${chip("noDept", T("ml.incDept"))}${chip("noContact", T("ml.incContact"))}</div></div>`;
}
function peopleFilters(M, dir, events) {
  const f = M.pf || {}, o = dirOptions(dir, events);
  const lab = v => labelName(parseLabel(v).label, parseLabel(v).current);
  const box = (name, label, any, opts) => `<label><i>${esc(label)}</i><select name="${name}" class="ml-pf" data-noauto="1">${opt("", any, f[name] || "")}${opts.map(([v, l]) => opt(v, l, f[name] || "")).join("")}</select></label>`;
  return `<div class="fbx-row"><input type="search" id="ml-find" class="ml-find" value="${esc(M.pq || "")}" placeholder="${esc(T("ml.peoplePh"))}" aria-label="${esc(T("ml.peoplePh"))}" autocomplete="off" data-noauto="1"></div>
    <div class="fbx-panel"><div class="fbx-grid">${box("label", T("dir.label"), T("dir.anyLabel"), o.label.map(([v, n]) => [v, `${lab(v)} (${n})`]))}${
      box("event", T("dir.event"), T("dir.anyEvent"), o.event.map(([v, n, t]) => [v, `${t} (${n})`]))}${
      box("term", T("dir.term"), T("dir.anyTerm"), o.term.map(([v, n]) => [v, `${v} (${n})`]))}${
      box("team", T("dir.team"), T("dir.anyTeam"), o.team.map(([v, n]) => [v, `${v} (${n})`]))}${
      box("school", T("dir.school"), T("dir.anySchool"), o.school.map(([v, n]) => [v, `${v} (${n})`]))}${
      box("grad", T("dir.grad"), T("dir.anyGrad"), o.grad.filter(x => x[0]).map(([v, n]) => [v, `${v} (${n})`]))}</div></div>`;
}

// 「開放時通知我」的第 1 步：還在拿、那一支遷移檔還沒跑、或是一個「想知道哪一個活動」的下拉。
function notifyWho(M, nfy) {
  if (M.notify === undefined) return skeletonHTML();
  if (!nfy) return `<div class="mini">${esc(T("ml.notifyNoSql"))}</div>`;
  return `<p class="mini">${esc(T("ml.notifyRule"))}</p>${nfy.options.length ? `<div class="fbx-panel"><div class="fbx-grid"><label><i>${esc(T("ml.notifyEvent"))}</i><select name="nf" class="ml-nf" data-noauto="1">${opt("", T("ml.anyNotify"), M.nf || "")}${nfy.options.map(([v, n]) => opt(v, `${v} (${n})`, M.nf || "")).join("")}</select></label></div></div>` : ""}`;
}

// S.ml：{ src: schools|people|notify, notify（ml_notify_emails 回的；null 是那一支還沒跑）, nf（挑的活動）, rows（學校的 email）, people（人的 email，管的人才有）, log, can_manage, sf, pf, pq, off: [取消勾選的 email], n: 印到第幾列, subject, title, err }
export function mailingHTML(S) {
  const M = S.ml;
  if (M && M.err) return pageHead(T("ml.title"), "", []) + `<div class="msg err" role="status"><span class="msg-k">${esc(T("msg.err"))}</span><span>${esc(M.err)}</span></div>`;
  if (!M || !Array.isArray(M.rows)) return pageHead(T("ml.title"), "", []) + msgHTML(S.msg) + skeletonHTML();
  const manage = !!M.can_manage, src = manage && (M.src === "people" || M.src === "notify") ? M.src : "schools", log = M.log || [];
  const nfy = src === "notify" && Array.isArray(M.notify) ? notifyRows(M.notify, M.nf) : null;
  const busy = S.busy ? " disabled" : "";
  const dir = Array.isArray(S.dir) ? S.dir : null;
  const ppl = src === "people" ? (dir ? peopleRows(dir, M.people, M.pq, M.pf) : null) : null;
  const all = src === "notify" ? (nfy ? dedupe(nfy.rows) : []) : src === "people" ? (ppl ? dedupe(ppl.rows) : []) : dedupe(schoolRows(M.rows, M.sf, log));
  const list = all.filter(r => !(M.off || []).includes(r.email));
  const shown = all.slice(0, M.n || PAGE), groups = batches(list, BATCH);
  const tabs = manage ? `<nav class="subtabs ptabs" aria-label="${esc(T("ml.who"))}">${[["schools", T("ml.srcSchools")], ["people", T("ml.srcPeople")], ["notify", T("ml.srcNotify")]].map(([k, l]) => `<button type="button" class="subtab${k === src ? " on" : ""}"${k === src ? ' aria-current="page"' : ""} data-act="ml-src" data-t="${k}">${esc(l)}</button>`).join("")}</nav>` : "";
  // 1. 挑誰
  const who = `<div class="card fbx" id="ml-who">${src === "notify" ? notifyWho(M, nfy) : src === "people"
      ? (dir ? `<p class="mini">${esc(T("ml.peopleRule"))}</p>` + peopleFilters(M, dir, (S.boot || {}).events || []) : skeletonHTML())
      : (M.rows.length ? schoolFilters(M, M.rows, log) : `<div class="mini">${esc(T("ml.noSchoolEmails"))}</div>`)}</div>`;
  // 2. 檢查名單
  const nSchools = schoolIds(list).length;
  const sum = src !== "schools" ? T("ml.sumPeople", { n: list.length }) : T("ml.sumSchools", { n: list.length, s: nSchools });
  const skipped = src === "people" && ppl ? [ppl.noConsent ? T("ml.noConsent", { n: ppl.noConsent }) : "", ppl.noEmail ? T("ml.noEmail", { n: ppl.noEmail }) : ""].filter(Boolean) : [];
  const row = r => `<li><label class="pick ml-pick"><input type="checkbox" class="ml-row" value="${esc(r.email)}" data-noauto="1"${(M.off || []).includes(r.email) ? "" : " checked"} aria-label="${esc(r.email)}"></label><div><div class="fhead"><b>${esc(r.name || r.email)}</b></div><div class="fmeta">${[r.sub, r.email].filter(Boolean).map(esc).join("・")}${src === "notify" && r.id ? ` <button type="button" class="btn quiet sm" data-act="ml-notify-rm" data-id="${esc(r.id)}" data-email="${esc(r.email)}"${busy}>${esc(T("ml.notifyRemove"))}</button>` : ""}</div></div></li>`;
  const check = `<div class="card" id="ml-list"><div class="row rc-dirbar"><b>${esc(sum)}</b>${(M.off || []).length ? ` <button class="btn quiet sm" data-act="ml-all">${esc(T("ml.tickAll"))}</button>` : ""}</div>
      ${skipped.length ? `<p class="mini">${skipped.map(esc).join(" ")}</p>` : ""}
      ${all.length ? `<ul class="flist ml-rows">${shown.map(row).join("")}</ul>${all.length > shown.length ? `<div class="form-foot"><button class="btn ghost sm" data-act="ml-more">${esc(T("dir.more", { n: Math.min(PAGE, all.length - shown.length) }))}</button></div>` : ""}` : `<div class="mini">${esc(T("ml.empty"))}</div>`}</div>`;
  // 3. 帶到 Gmail
  const send = !list.length ? "" : `<div class="card" id="ml-send">
      <label><i>${esc(T("ml.subject"))}</i><input name="subject" id="ml-subject" maxlength="200" value="${esc(M.subject || "")}" data-noauto="1" placeholder="${esc(T("ml.subjectPh"))}"></label>
      <p class="mini">${esc(T("ml.how", { gmail: BT_GMAIL, n: BATCH }))}${list.length > GMAIL_DAILY ? " " + esc(T("ml.overDaily", { n: GMAIL_DAILY })) : ""}</p>
      <ul class="flist ml-batches">${groups.map((g, i) => `<li><div class="fhead"><b>${esc(groups.length > 1 ? T("ml.batch", { i: i + 1, n: g.length }) : T("ml.batchOnly", { n: g.length }))}</b></div>
        <div class="fmeta"><button type="button" class="btn sm" data-act="ml-open" data-i="${i}">${esc(T("ml.open"))}</button><button type="button" class="btn ghost sm" data-act="ml-copy" data-i="${i}">${esc(T("ml.copy"))}</button></div></li>`).join("")}</ul>
      <div class="form-foot">${groups.length > 1 ? `<button type="button" class="btn ghost sm" data-act="ml-copy" data-i="all">${esc(T("ml.copyAll", { n: list.length }))}</button>` : ""}<button type="button" class="btn ghost sm" data-act="ml-csv">${esc(T("ml.csv"))}</button></div>
      ${manage && src === "schools" ? `<div class="ml-record" data-mlrec>
        <div class="two"><label><i>${esc(T("ml.recTitle"))}</i><input name="title" maxlength="160" value="${esc(M.title || "")}" data-noauto="1" placeholder="${esc(T("ml.recTitlePh"))}"></label><label><i>${esc(T("ml.recNote"))}</i><input name="note" maxlength="500" data-noauto="1"></label></div>
        <div class="form-foot"><button type="button" class="btn ghost sm" data-act="ml-record"${busy}>${esc(T("ml.record", { s: nSchools }))}</button></div></div>` : ""}</div>`;
  // 聯絡紀錄
  const logHTML = !log.length ? "" : sectionHTML(T("ml.log"), `<ul class="flist">${log.slice(0, 30).map(o => `<li><div class="fhead"><b>${esc(o.title)}</b> <span class="tag">${esc(String(o.sent_on || ""))}</span></div>
      <div class="fmeta">${[T("ml.logSchools", { n: (o.schools || []).length }), o.n_emails ? T("ml.logEmails", { n: o.n_emails }) : "", o.note].filter(Boolean).map(v => esc(String(v))).join("・")}${manage ? ` <button class="btn quiet sm" data-act="ml-log-del" data-id="${esc(o.id)}"${busy}>${esc(T("common.delete"))}</button>` : ""}</div></li>`).join("")}</ul>`, { id: "ml-log" });
  return pageHead(T("ml.title"), "", []) + msgHTML(S.msg)
    + sectionHTML(T("ml.step1"), tabs + who) + sectionHTML(T("ml.step2"), check) + (send ? sectionHTML(T("ml.step3"), send) : "") + logHTML;
}

// 一所學校的頁面上那一塊「聯絡過」。entries 是 sc_outreach_of() 回的；null（那一支遷移檔還沒跑）就不畫。
export function contactedHTML(entries) {
  if (!Array.isArray(entries)) return "";
  return sectionHTML(T("ml.contacted", { n: entries.length }), entries.length
    ? `<ul class="flist">${entries.map(o => `<li><div class="fhead"><b>${esc(o.title)}</b> <span class="tag">${esc(String(o.sent_on || ""))}</span></div>${o.note ? `<div class="fmeta">${esc(o.note)}</div>` : ""}</li>`).join("")}</ul>`
    : `<div class="mini">${esc(T("ml.notContacted"))}</div>`, { id: "sc-contacted" });
}
