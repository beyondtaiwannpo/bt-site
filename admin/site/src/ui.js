// 後台「對外」那一組的畫面：資源、團隊頁、校友頁、信件文案。
// 2026-10-15 從 admin/src/ui.js 原樣搬過來（後台拆成四個資料夾）。
// **esc 與 namesOf 是自己的一份**，不從別的資料夾 import。
// 申請管理的畫面。**esc 是自己的一份**，不從別的資料夾 import
//（跟 app/ 與 availability/ 同一條規矩：資料夾之間不互相依賴）。
//
// 2026-10-19 起畫面上的字全部從 ./strings.js 的字典來（T("鍵")），中英兩版並排在那一支裡。
// 這一支只管拼 HTML，不再寫死任何一句給人看的字。怎麼加一句見 README「後台的中英切換」。
import { T, lang, setLang, withLang, isErr } from "./strings.js";
export { T, lang, setLang };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 一個人在畫面上要顯示的兩個名字（2026-09-10）。**同一份規則在
// passport/src/ui.js 與 availability/src/data.js 也各有一份**
// （資料夾之間不互相 import）。三份漂移的表現是「同一個人在三個地方顯示的名字
// 不一樣」，不會報錯。test/names.test.mjs 拿同一張輸入表逐項比對三份。
export function namesOf(p) {
  const zh = String(p.name_zh || "").trim();
  const en = String(p.name_en || "").trim();
  return {
    name: zh || en || T("common.noName"),
    alt: zh && en && zh !== en ? en : "",
  };
}

// ── 後台的側欄與外殼 ──────────────────────────────────────────────────
// 2026-11-13 起側欄只有一份：shared/rail.js（原本八個資料夾各抄一份）。
// 這裡只把這個資料夾的語言接上去，畫面函式照舊叫 railHTML / shellHTML。
import * as RAIL from "../../../shared/rail.js";
export const { GROUPS, ITEMS, AREAS, SECTIONS, wsLevel, canEditWs, canEditAny, canEnter, canSee, railBefore, railAfter } = RAIL;
const senior = RAIL.senior;
export const boardName = board => RAIL.boardName(board, lang());
// railHTML 先算好「這一區的分頁」那一排，shellHTML 把它放在內容最上面（兩支在同一次 render 裡先後被叫）。
let tabsNext = "";
export function railHTML(group, tab, me, counts) { tabsNext = RAIL.areaTabsHTML(group, tab, me, lang()); return RAIL.railHTML(group, tab, me, counts, lang()); }
export function shellHTML(nav, rail, body) { const t = rail ? tabsNext : ""; tabsNext = ""; return RAIL.shellHTML(nav, rail, body, t); }

// ── 每一頁共用的五個小零件。畫面函式只拼這些，不自己寫 class。 ──────────
// 頁首：標題、一句說明、右邊最多兩顆動作。actions = [{ act, label, primary, href, disabled, id }]
export function pageHead(title, lede, actions, back) {
  const btn = a => a.href
    ? `<a class="btn${a.primary ? "" : " ghost"}" href="${esc(a.href)}">${esc(a.label)}</a>`
    : `<button class="btn${a.primary ? "" : " ghost"}" data-act="${esc(a.act)}"${a.id ? ` data-id="${esc(a.id)}"` : ""}${a.disabled ? " disabled" : ""}>${esc(a.label)}</button>`;
  return `${back ? `<button class="back" data-act="${esc(back.act)}"${back.id ? ` data-id="${esc(back.id)}"` : ""}>← ${esc(back.label)}</button>` : ""}
  <header class="page-head"><div class="ph-text"><h1>${title}</h1>${lede ? `<div class="lede">${lede}</div>` : ""}</div>${
    actions && actions.length ? `<div class="actions">${actions.map(btn).join("")}</div>` : ""}</header>`;
}
// 訊息。做成了是綠的，沒做成是橘的。判斷看字典：含有任何一句 err. 開頭的句子就是沒做成（strings.js 的 isErr）。
export function msgKind(msg) {
  const s = String(msg || "");
  if (!s) return "";
  return isErr(s) ? "err" : "ok";
}
export function msgHTML(msg) {
  const k = msgKind(msg);
  // 做成了的訊息走 toast（afterRender），頁首只畫沒做成的：錯誤要留在表單旁邊看得到。
  if (!k || k === "ok") return "";
  return `<div class="msg ${k}" role="status"><span class="msg-k">${k === "err" ? T("msg.err") : T("msg.ok")}</span><span>${esc(msg)}</span></div>`;
}
// ── 回饋（2026-10-23，後台第三次重整批 1）────────────────────────────
// toast：畫面左下角一小條字。掛在 <body> 底下不在 #bt-root 裡，所以 render() 重畫不會把它洗掉。
// 做成了（ok）幾秒後自己消失，可以帶一顆「復原」；沒做成（err）留著，要自己關。
// 同一句話已經在畫面上就不再疊一條。四份一模一樣（test/admin-hub.test.mjs 逐字比對）。
export function toast(msg, undo, opts) {
  if (typeof document === "undefined") return null;
  const kind = msgKind(msg);
  if (!kind) return null;
  // undo 可以是一個函式（鈕上寫「復原」），或 { label, fn }（鈕上寫別的字，例如「同時給兩個工作區『管』」）。
  const u = typeof undo === "function" ? { label: T("toast.undo"), fn: undo } : (undo && undo.fn ? undo : null);
  let box = document.querySelector(".toasts");
  if (!box) { box = document.createElement("div"); box.className = "toasts"; box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
  for (const t of box.children) if (t.dataset.text === String(msg)) return t;
  const el = document.createElement("div");
  el.className = "toast " + kind; el.dataset.text = String(msg); el.setAttribute("role", kind === "err" ? "alert" : "status");
  el.innerHTML = `<span class="toast-k">${opts && opts.tag ? esc(opts.tag) : kind === "err" ? T("msg.err") : T("msg.ok")}</span><span class="toast-t">${esc(msg)}</span>${
    u ? `<button type="button" class="toast-undo">${esc(u.label)}</button>` : ""}<button type="button" class="toast-x" aria-label="${esc(T("toast.close"))}">×</button>`;
  const gone = () => { el.classList.add("out"); setTimeout(() => el.remove(), 200); };
  el.querySelector(".toast-x").addEventListener("click", gone);
  if (u) el.querySelector(".toast-undo").addEventListener("click", () => { gone(); u.fn(); });
  box.appendChild(el);
  if (kind === "ok" && !(opts && opts.sticky)) setTimeout(gone, u ? 9000 : 6000);
  return el;
}
// inline confirm：取代瀏覽器的 confirm()。按了會丟東西的按鈕，原地長出一行「真的要…？確定／取消」。
// needAsk(S, b, text)：第一次按回 true，並把那一行直接掛上去（**不重畫**，表單裡打到一半的字還在）；
// 按了「確定」再進來時 b.dataset.confirmed 是 "1"，回 false，動作照做。
export function needAsk(S, b, text) {
  if (b.dataset.confirmed === "1") { S.ask = null; return false; }
  // data 記住原按鈕全部的 data-*（2026-10-28）：只靠 act 加 id 的話，用 data-month 分的「刪這個月」會找到頁面上第一顆，
  // 按 10 月的刪除，確認框卻掛在 9 月底下，按「確定」刪的是 9 月。
  const data = {}; for (const [k, v] of Object.entries(b.dataset)) if (k !== "confirmed") data[k] = String(v);
  S.ask = { act: b.dataset.act, id: b.dataset.id || "", text: String(text || ""), data };
  if (typeof document !== "undefined") mountAsk(document, S.ask);
  return true;
}
export function mountAsk(root, ask) {
  if (!ask || !root) return;
  for (const old of root.querySelectorAll(".ask")) old.remove();
  const sel = `[data-act="${ask.act}"]` + (ask.id ? `[data-id="${ask.id}"]` : "");
  const same = x => Object.entries(ask.data || {}).every(([k, v]) => x.dataset[k] === v);
  const b = [...root.querySelectorAll(sel)].find(x => x.dataset.confirmed !== "1" && !x.closest(".ask") && same(x));
  if (!b) return;
  const row = document.createElement("span");
  row.className = "ask";
  row.innerHTML = `<span class="ask-t">${esc(ask.text).replace(/\n+/g, " ")}</span><button type="button" class="btn danger sm" data-act="${esc(ask.act)}"${
    ask.id ? ` data-id="${esc(ask.id)}"` : ""} data-confirmed="1">${esc(T("ask.yes"))}</button><button type="button" class="btn ghost sm" data-act="ask-cancel">${esc(T("common.cancel"))}</button>`;
  // 「確定」那顆要帶著原按鈕的其他 data-*（例如 data-term、data-team），動作才認得。
  const yes = row.querySelector('[data-confirmed="1"]');
  for (const [k, v] of Object.entries(b.dataset)) if (!["act", "id", "confirmed"].includes(k)) yes.dataset[k] = v;
  b.hidden = true;
  b.insertAdjacentElement("afterend", row);
}
export function cancelAsk(S, root) {
  S.ask = null;
  if (!root) return;
  for (const r of root.querySelectorAll(".ask")) { const prev = r.previousElementSibling; if (prev) prev.hidden = false; r.remove(); }
}
// 每次 render() 之後叫一次：ok 的訊息變 toast 並清掉（頁首不畫它），err 的訊息 toast 一次並留在頁首；
// 有待確認的那一行就掛回去；換了畫面就捲回最上面（從名單按「改」不會落在頁尾）。
export function afterRender(S, root) {
  if (S.msg) {
    if (msgKind(S.msg) === "ok") { toast(S.msg, S.undo); S.msg = ""; S.undo = null; S.toasted = ""; }
    else if (S.msg !== S.toasted) { toast(S.msg); S.toasted = S.msg; }
  } else S.toasted = "";
  if (S.ask) mountAsk(root, S.ask);
  if (S.view !== S.lastView) { if (S.lastView !== undefined && typeof window !== "undefined") window.scrollTo(0, 0); S.lastView = S.view; }
  bindPrefetch(root);
}
// ── 側欄預取與版本提示（2026-11-06，後台速度）。四份一模一樣（測試逐字比對）。 ──
// 滑過側欄上別的資料夾那一行，就先把那一頁的 HTML 與四支模組抓進快取（<link rel="prefetch">），
// 真的點下去的時候靜態檔已經在本機。#bt-root 不會被換掉（只有裡面的 innerHTML 會），所以監聽掛一次就好。
const PREFETCHED = new Set();
export function prefetchTargets(href) {
  const path = String(href || "").split("#")[0].split("?")[0];
  if (!path || !path.endsWith("/")) return [];
  const v = loadedVersion();
  const q = v ? `?v=${encodeURIComponent(v)}` : "";
  return [path, ...["main", "ui", "data", "strings"].map(m => `${path}src/${m}.js${q}`)];
}
export function bindPrefetch(root) {
  if (!root || typeof document === "undefined" || root.dataset.prefetch === "1") return;
  root.dataset.prefetch = "1";
  const go = e => {
    const a = e.target && e.target.closest ? e.target.closest("a.rail-item[href]") : null;
    if (!a) return;
    for (const u of prefetchTargets(a.getAttribute("href"))) {
      if (PREFETCHED.has(u)) continue;
      PREFETCHED.add(u);
      const l = document.createElement("link"); l.rel = "prefetch"; l.href = u; document.head.appendChild(l);
    }
  };
  root.addEventListener("mouseover", go);
  root.addEventListener("touchstart", go, { passive: true });
}
// ── 自動儲存（2026-11-06，Paul：「希望每一格都像 Workspaces 那一頁一樣，改了就存」）。四份一模一樣（測試逐字比對）。 ──
// 規矩：打字的欄位（text、textarea）停 800 毫秒或離開欄位就存；選的（select、checkbox、radio、date）改了馬上存。
// 存的時候左下角照樣是 toast（存好了／存不起來），欄位旁邊多一個小字「存檔中…／存好了」。
// 存失敗**不重畫**，剛打的字留在格子裡，再改一下就會再存一次。
// 還留著按鈕的只有會「送出去、丟東西、花錢」的動作：上架與下架、標成可以用、移出成員、結束這一屆、刪掉、寄邀請、排會議、上傳。
//
// 怎麼接（每一個表單三步）：
//   1. ui.js：表單的容器加 data-autosave="<act>"（加 data-id 之類的辨識），欄位要有 name；拿掉「存起來」那顆鈕，
//      放 <span class="autosave" data-for="<act>"></span>（autosaveHint()）。平常是空的（2026-12-06 Paul：「remove all saves as you change it」），存的時候才有字。
//   2. main.js：boot 時 UI.bindAutosave(root(), onAutosave) 一次；onAutosave(act, box, field) 讀 UI.formValues(box) 去存。
//   3. 存的時候 UI.autosaveState(box, "saving") → 成功 "saved" 加 toast → 失敗 "failed" 加錯誤 toast，**不 render()**。
export function debounce(fn, ms) {
  let t = null;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); };
  d.flush = (...a) => { clearTimeout(t); t = null; fn(...a); };
  d.cancel = () => { clearTimeout(t); t = null; };
  return d;
}
export const AUTOSAVE_MS = 800;
// 打字的欄位（2026-10-28 Paul：「我要打完一句才存，現在是邊打邊存」）：離開那一格就存，或停手 4 秒才存。
// 勾選、選單這種按了就算數的還是馬上存（flush）。
export const TYPED_MS = 4000;
// 這一格要怎麼存："now"（選的）、"typed"（打字的）、null（不在 data-autosave 容器裡、或標了 data-noauto）。
export function saveMode(el) {
  if (!el || !el.closest || !el.closest("[data-autosave]")) return null;
  if (el.dataset && el.dataset.noauto) return null;
  const tag = String(el.tagName || "").toUpperCase(), type = String(el.type || "").toLowerCase();
  if (tag === "SELECT") return "now";
  if (tag === "TEXTAREA") return "typed";
  if (tag !== "INPUT") return null;
  if (["checkbox", "radio", "date", "time", "datetime-local", "month", "week", "color", "range", "number"].includes(type)) return "now";
  if (["button", "submit", "file", "hidden", "reset", "image"].includes(type)) return null;
  return "typed";
}
// 記每一格最後存成功的值，一樣就不再送一次（離開欄位又停 800 毫秒會觸發兩次）。
export function dirtyTracker() {
  const last = new Map();
  return {
    changed: (key, value) => !last.has(key) || last.get(key) !== value,
    mark: (key, value) => { last.set(key, value); },
    forget: key => { last.delete(key); },
  };
}
// 容器裡每一格讀成 { name: value }：文字去頭尾空白、checkbox 是布林、radio 取選到的、沒有 name 的不讀。
export function formValues(box) {
  const out = {};
  for (const f of box.querySelectorAll("input, select, textarea")) {
    const name = f.name || (f.dataset && f.dataset.name) || "";
    if (!name) continue;
    const type = String(f.type || "").toLowerCase();
    if (type === "checkbox") out[name] = !!f.checked;
    else if (type === "radio") { if (f.checked) out[name] = f.value; else if (!(name in out)) out[name] = out[name]; }
    else out[name] = typeof f.value === "string" ? f.value.trim() : f.value;
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}
export function autosaveHint(act, extra) { return `<span class="autosave" data-for="${esc(act)}"${extra ? ` ${extra}` : ""}></span>`; }
// 欄位旁邊那個小字：saving → 「存檔中…」、saved → 「存好了」（兩秒後清空）、failed → 「沒存進去…」。
export function autosaveState(box, state) {
  if (!box || !box.querySelector) return;
  const el = box.querySelector(".autosave");
  if (!el) return;
  clearTimeout(el._t);
  el.classList.remove("saving", "saved", "failed");
  if (state === "saving") { el.classList.add("saving"); el.textContent = T("auto.saving"); }
  else if (state === "saved") { el.classList.add("saved"); el.textContent = T("auto.saved"); el._t = setTimeout(() => { el.classList.remove("saved"); el.textContent = ""; }, 2000); }
  else if (state === "failed") { el.classList.add("failed"); el.textContent = T("auto.failed"); }
  else el.textContent = "";
}
// 掛一次在 #bt-root 上（它不會被換掉，裡面的 innerHTML 才會）。onSave(act, box, field) 回 Promise。
// 同一個容器一次只跑一個存檔；跑的時候又改了，跑完再存一次（不丟掉後面那一次改動）。
export function bindAutosave(root, onSave) {
  if (!root || typeof document === "undefined" || root.dataset.autosave === "1") return;
  root.dataset.autosave = "1";
  // waiting：打了字、還在等那 4 秒的那一格。again：存的途中又改了的格子，跑完照順序一格一格補存。
  const timers = new Map(), running = new Map(), again = new Map(), waiting = new Map();
  const run = async (box, field) => {
    if (waiting.get(box) === field) waiting.delete(box);
    const act = box.dataset.autosave;
    if (running.get(box)) { const q = again.get(box) || []; if (!q.includes(field)) q.push(field); again.set(box, q); return; }
    running.set(box, true);
    try { await onSave(act, box, field); }
    finally {
      running.delete(box);
      const q = again.get(box);
      if (q && q.length) { const f = q.shift(); if (!q.length) again.delete(box); run(box, f); }
    }
  };
  const schedule = (field, now) => {
    const box = field.closest("[data-autosave]");
    if (!box || box === root) return;   // 不在任何存檔框裡（例如找名字的搜尋框）就不存；root 自己也掛著 data-autosave="1"
    let d = timers.get(box);
    if (!d) { d = debounce(f => run(box, f), TYPED_MS); timers.set(box, d); }
    if (!now) { waiting.set(box, field); d(field); return; }
    // 2026-10-28：同一個框裡另一格打的字還在等 4 秒，這時候選了下拉，先把打的那一格存掉，不然那幾個字會被下拉蓋過去。
    const w = waiting.get(box);
    if (w && w !== field) { waiting.delete(box); d.flush(w); run(box, field); }
    else d.flush(field);
  };
  // 打的字還在等、或還在存，人就要離開這一頁（點側欄去別頁、關分頁）：先送出去，再讓瀏覽器問一句「確定要離開嗎」。
  const flushAll = () => { for (const [box, f] of [...waiting]) { waiting.delete(box); const d = timers.get(box); if (d) d.flush(f); } };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });
  window.addEventListener("beforeunload", e => {
    const busy = waiting.size > 0 || running.size > 0;
    flushAll();
    if (busy) { e.preventDefault(); e.returnValue = ""; }
  });
  root.addEventListener("input", e => { const m = saveMode(e.target); if (m === "typed") schedule(e.target, false); });
  root.addEventListener("change", e => { const m = saveMode(e.target); if (m === "now") schedule(e.target, true); else if (m === "typed") schedule(e.target, true); });
  root.addEventListener("focusout", e => { const m = saveMode(e.target); if (m === "typed") { const box = e.target.closest("[data-autosave]"); const d = timers.get(box); if (d && waiting.get(box) === e.target) { waiting.delete(box); d.flush(e.target); } } });
}
// 這一頁載進來的版本：index.html 的 <meta name="bt-version">，scripts/bump-version.sh 會一起改。
export function loadedVersion() {
  const m = typeof document !== "undefined" ? document.querySelector('meta[name="bt-version"]') : null;
  return m ? String(m.content || "") : "";
}
export function versionDiffers(loaded, live) { return !!loaded && !!live && String(loaded) !== String(live); }
// 開頁問一次線上的 version.json（cache: no-store，繞過 GitHub Pages 的 10 分鐘快取）。
// 跟載進來的不一樣就在左下角掛一條「有新版本，重新整理」，不會自己消失。讀不到就不提，不是錯。
export async function checkVersion(rootUrl) {
  if (typeof fetch === "undefined") return false;
  try {
    const r = await fetch(`${rootUrl}version.json`, { cache: "no-store" });
    if (!r.ok) return false;
    const j = await r.json();
    if (!versionDiffers(loadedVersion(), j && j.v)) return false;
    toast(T("ver.newer"), { label: T("ver.reload"), fn: () => location.reload() }, { sticky: true, tag: T("ver.tag") });
    return true;
  } catch (e) { return false; }
}
// ── 成員分頁（2026-10-23，第三次重整批 3）────────────────────────────
// 對一個工作區是「管」的人（Director）在那個東西自己的頁面上（Forms、Resources、兩本護照後台）看到誰在裡面、加人、改等級、移出，
// 不用進 /admin/people/。讀 workspace_members()（where 裡有 can_manage）、寫 assign() / unassign()（第一句 can_manage），
// 沒有新的資料庫函式。找人的清單從 profiles 讀（幹部本來就讀得到所有幹部的名字），不讀 email。四份一模一樣（測試逐字比對）。
// mp = { ws, name, rows: workspace_members 回的, cadres: [{ id, name_zh, name_en, board_role, team }], meId, pk（多選加人的狀態，見 pickerHTML）}
// 兩行的名字（2026-10-24，Paul：名單上有的英文名在旁邊、有的在底下，列高不齊）：第一行中文、第二行英文淡字，
// 永遠是兩個元素（沒有英文名第二行是空的，高度照樣留著），都靠左。名單、成員區兩欄、結束這一屆的「誰留下」都用這一個。
export function nameBlock(p) {
  const zh = String(p && p.name_zh || "").trim(), en = String(p && p.name_en || "").trim();
  const main = zh || en || T("common.noName"), sub = zh && en && zh !== en ? en : "";
  return `<span class="nm"><b>${esc(main)}</b><span class="nm-en">${esc(sub)}</span></span>`;
}
export function mpName(r) {
  const zh = String(r && r.name_zh || "").trim(), en = String(r && r.name_en || "").trim();
  return zh ? (en ? `${zh} (${en})` : zh) : (en || T("common.noName"));
}
export function mpFind(people, q) {
  const s = String(q || "").trim().toLowerCase();
  if (!s) return null;
  const list = people || [];
  return list.find(p => mpName(p).toLowerCase() === s)
    || list.find(p => String(p.name_zh || "").toLowerCase() === s || String(p.name_en || "").toLowerCase() === s)
    || null;
}
// ── 一次加好幾個人（2026-10-24，Paul：「一次很難加好幾個人」）────────────────────────
// 這幾支純函式是底下 membersAreaHTML 的零件（候選人、篩選、勾選、一批復原）。四份一模一樣（測試逐字比對）。
// people：[{ id, name_zh, name_en, board_role, team }]。已經在工作區裡的人不列。
// pk = { q, teams: [team…], ticked: [id…], level }。ns 是這一塊在頁面上的前綴（同一頁可以有兩塊，例如 Workspaces 的右欄與新增表單）。
export const PK_TEAMS = ["Curriculum Team", "Mentorship Team", "Marketing Team", "Sponsorship Team", "Internship Team", "Community Relations Team"];
export function pkTeamsOf(p) { return String(p && p.team || "").split(/[,、;；]/).map(s => s.trim()).filter(Boolean); }
// 2027-01-28 起每個人都一樣（Senior 不再是萬能鑰匙），沒有「本來就有」所以不列的人。all 留著是舊的呼叫還會傳，不再有作用。
export function pkCandidates(people, inIds) {
  const inWs = new Set(inIds || []);
  return (people || []).filter(p => p && p.id && !inWs.has(p.id));
}
// 找名字是「包含」不是「等於」，中英都找；team chip 勾了幾個就是「其中任何一個」。
export function pkShown(cands, pk) {
  const q = String(pk && pk.q || "").trim().toLowerCase();
  const teams = (pk && pk.teams) || [];
  return (cands || []).filter(p => (!q || mpName(p).toLowerCase().includes(q))
    && (!teams.length || pkTeamsOf(p).some(t => teams.includes(t))));
}
// 「全勾看到的」= 原本勾的加上現在列出來的；篩掉的不動。「全部取消」= 空。
export function pkTickAll(pk, shown) { return [...new Set([...((pk && pk.ticked) || []), ...(shown || []).map(p => p.id)])]; }
export function pkToggle(pk, id, on) { const s = new Set((pk && pk.ticked) || []); if (on) s.add(id); else s.delete(id); return [...s]; }
// 真的會送出去的人：勾了、而且還列得出來（已經在裡面或已經不是幹部的就算勾過也不算）。
export function pkPicked(people, inIds, pk, all) { const ok = new Set(pkCandidates(people, inIds, all).map(p => p.id)); return ((pk && pk.ticked) || []).filter(id => ok.has(id)); }
// 一個事件（打字、勾、換等級、按 chip、全勾、全取消）之後 pk 變成什麼。純函式，四個 main.js 都只呼叫它。
export function pkReduce(pk, people, inIds, el, all) {
  const a = el && el.dataset ? el.dataset.act : "";
  const p0 = Object.assign({ q: "", mq: "", teams: [], ticked: [], level: "view", sel: [], blevel: "edit" }, pk || {});
  // 左欄「在裡面的」也能多選（2026-12-27，Paul：「I have to change everyone from view to edit, just one by one」）：勾、全選、清掉、一次改的等級。
  if (a === "pk-sel") { const v = el.value; return Object.assign(p0, { sel: el.checked ? [...new Set(p0.sel.concat(v))] : p0.sel.filter(x => x !== v) }); }
  if (a === "pk-selall") return Object.assign(p0, { sel: String(el.dataset.ids || "").split(",").filter(Boolean) });
  if (a === "pk-selnone") return Object.assign(p0, { sel: [] });
  if (a === "pk-blevel") return Object.assign(p0, { blevel: el.value });
  if (a === "pk-q") return Object.assign(p0, { q: el.value });
  if (a === "pk-mq") return Object.assign(p0, { mq: el.value });
  if (a === "pk-untick") return Object.assign(p0, { ticked: pkToggle(p0, el.dataset.id, false) });
  if (a === "pk-level") return Object.assign(p0, { level: el.value });
  if (a === "pk-tick") return Object.assign(p0, { ticked: pkToggle(p0, el.value, !!el.checked) });
  if (a === "pk-team") { const t = el.dataset.team; return Object.assign(p0, { teams: p0.teams.includes(t) ? p0.teams.filter(x => x !== t) : p0.teams.concat(t) }); }
  if (a === "pk-all") return Object.assign(p0, { ticked: pkTickAll(p0, pkShown(pkCandidates(people, inIds, all), p0)) });
  if (a === "pk-none") return Object.assign(p0, { ticked: [] });
  return p0;
}
// 復原一整批：把當時那 N 個人移出，之後畫面怎麼變都不影響（先抄一份 id）。回傳移出的人數。
export function batchUndo(ids, unassign) { const snap = [...(ids || [])]; return async () => { for (const id of snap) await unassign(id); return snap.length; }; }
// 重畫之後把游標放回找人的欄位，不然每打一個字就失焦。
export function pkRefocus(ns, which) {
  const el = typeof document !== "undefined" ? document.getElementById(ns + "-" + (which || "q")) : null;
  if (el) { el.focus(); const n = el.value.length; try { el.setSelectionRange(n, n); } catch (x) { /* 有的瀏覽器不給 */ } }
}
// ── 成員區：兩欄（2026-10-24，Paul：「UI 很醜，看不到全部」）────────────────────────────
// 左欄「在裡面的 (N)」、右欄「還沒在裡面的 (M)」，兩欄一樣高（桌機約 60vh、手機各 40vh 上下疊）、各自在裡面捲，
// 控制項（找名字、team chip、全勾／全取消、等級、「加 N 個人」）釘在右欄最上面；左欄也有一個找名字。
// 一列一行 36px：勾選（右欄）・名字・兩個字母的職級標（CP SA DR AD AS）・team 淡字。左欄的列是 名字・職級標・等級下拉・移出。
// 五個面都用這一塊（Workspaces 右欄、四個成員分頁、加一個專案或營隊）。四份一模一樣（測試逐字比對）。
// a = { rows（在裡面的，workspace_members 的形狀）, people（幹部名單，候選人從這裡算）, pk, busy, meId,
//       acts: { level, remove, cleanup }（左欄下拉、移出、清掉多餘指派的 data-act）, canCleanup（Co-President 或 Senior Adviser 才給那條連結）, go: { act, ...data }（右欄那顆按鈕；沒有就不畫）,
//       draft: true 的話是「還沒建立」的模式：左欄列的是勾起來的人（移出 = 取消勾），右欄是還沒勾的 }
export const RANK_TAG = { president: "CP", senior_adviser: "SA", director: "DR", adviser: "AD", member: "AS" };
export const rankTag = board => `<span class="rk" title="${esc(boardName(board))}">${RANK_TAG[board] || "AS"}</span>`;
// ── 一張名單（2026-11-28，Paul：「can we just make it into one page… when I press that people, it's gonna pop on in the middle」）──
// 取代左右兩欄（在裡面的／還沒在裡面的）、上面那排「下一次加人要開的」、下面那張「誰開了哪幾樣」。九份一模一樣（測試逐字比對）。
// 每一位幹部一行：在裡面的寫等級，不在裡面的字是灰的，一樣點得到。每個人都一樣能改，包括 Co-President（2027-01-28，Paul：「I want everyone to be the same」）。
// 每一行前面一個勾；勾好幾個人，上面那一排一次改。
//   mode "one"（一格，例如我的護照、某一個 team 的申請）：每一行一個下拉（沒有・看・改・管），改了就存。
//   mode "many"（整個工作區，好幾樣）：每一行寫「12 樣裡有 8 樣」，點名字或「改」，畫面中間跳出那個人每一樣的等級（wsDialogHTML）。
// a = { rows（workspace_members 的形狀；many 的時候每一列帶 has：{ 格子 id: 等級 }）, people（幹部名單 { id, name_zh, name_en, board_role, team }）,
//       pk = { q, teams, sel, blevel }, busy, meId, mode, n（many：這個工作區有幾樣）, acts: { level, bulk, open, cleanup }, canCleanup }
export const LEVELS4 = ["none", "view", "edit", "manage"];
// 回一個陣列：照職級排（President、Senior Adviser、Director、Adviser、Associate，Paul 2026-11-28），同一級在裡面的排前面，再照名字。
const WS_RANKS = ["president", "senior_adviser", "director", "adviser", "member"];
export function wsListRows(people, rows) {
  const by = new Map();
  for (const p of people || []) if (p && p.id) by.set(p.id, { id: p.id, name_zh: p.name_zh, name_en: p.name_en, board_role: p.board_role, team: p.team || "", level: null, has: null });
  for (const r of rows || []) {
    if (!r || !r.user_id) continue;
    const x = by.get(r.user_id) || { id: r.user_id, name_zh: r.name_zh, name_en: r.name_en, board_role: r.board_role, team: r.team || "", level: null, has: null };
    if (!x.level) { x.level = r.level || null; x.has = r.has || null; }
    by.set(r.user_id, x);
  }
  const byName = (x, y) => mpName(x).localeCompare(mpName(y));
  const rk = x => { const i = WS_RANKS.indexOf(x.board_role || "member"); return i < 0 ? WS_RANKS.length : i; };
  return [...by.values()].sort((x, y) => rk(x) - rk(y) || (x.level ? 0 : 1) - (y.level ? 0 : 1) || byName(x, y));
}
// 「全部改成」那一排與每一列的下拉共用：四顆（或 many 對話框裡多一顆「不動」）。
export const levelOptions = (cur, withKeep) => (withKeep ? [""] : []).concat(LEVELS4)
  .map(l => `<option value="${l}"${(cur || (withKeep ? "" : "none")) === l ? " selected" : ""}>${esc(T(l ? "rl.lv." + l : "rl.keep"))}</option>`).join("");
export function wsListHTML(ns, a) {
  const o = a || {}, acts = o.acts || {}, many = o.mode === "many";
  const pk = Object.assign({ q: "", teams: [], sel: [], blevel: "edit" }, o.pk || {});
  const dis = o.busy ? " disabled" : "";
  const L = wsListRows(o.people, o.rows);
  const shown = pkShown(L, pk);
  const sel = new Set(pk.sel || []), picked = L.filter(x => sel.has(x.id)).map(x => x.id);
  const nIn = L.filter(x => x.level).length, nAll = L.length;
  const short = t => t.replace(/\s*Team$/i, "");
  const teamsHTML = p => pkTeamsOf(p).map(t => `<span class="mini">${esc(short(t))}</span>`).join(" ");
  const teamsHere = PK_TEAMS.filter(t => L.some(p => pkTeamsOf(p).includes(t)));
  const chip = t => `<button type="button" class="chip sm${pk.teams.includes(t) ? " on" : ""}" data-act="pk-team" data-ns="${esc(ns)}" data-team="${esc(t)}" aria-pressed="${pk.teams.includes(t) ? "true" : "false"}"${dis}>${esc(short(t))}</button>`;
  const you = x => x.id === o.meId ? `<span class="mini">${T("mp.you")}</span>` : "";
  const box = x => `<input type="checkbox" class="ma-sel" data-act="pk-sel" data-ns="${esc(ns)}" value="${esc(x.id)}" aria-label="${esc(T("ma.selOne", { name: mpName(x) }))}"${sel.has(x.id) ? " checked" : ""}${dis}>`;
  const sum = x => !x.level ? T("rl.out") : T("rl.sum", { n: Object.keys(x.has || {}).length, m: o.n || 0, level: T("rl.lv." + x.level) });
  const row = x => many
    ? `<div class="ma-row ro-row${x.level ? "" : " out"}${sel.has(x.id) ? " on" : ""}">${box(x)}<button type="button" class="ro-who" data-act="${esc(acts.open)}" data-ids="${esc(x.id)}"${dis}>${nameBlock(x)}</button>${rankTag(x.board_role)}${you(x)}${teamsHTML(x)}<span class="sp"></span>
        <span class="mini ro-sum">${esc(sum(x))}</span><button type="button" class="btn ghost sm" data-act="${esc(acts.open)}" data-ids="${esc(x.id)}" aria-label="${esc(T("rl.editOne", { name: mpName(x) }))}"${dis}>${T("rl.edit")}</button></div>`
    : `<div class="ma-row ro-row${x.level ? "" : " out"}${sel.has(x.id) ? " on" : ""}">${box(x)}${nameBlock(x)}${rankTag(x.board_role)}${you(x)}${teamsHTML(x)}<span class="sp"></span>
        <select class="ro-lv" data-act="${esc(acts.level)}" data-id="${esc(x.id)}" aria-label="${esc(T("rl.levelOf", { name: mpName(x) }))}"${dis}>${levelOptions(x.level)}</select></div>`;
  const tools = `<div class="ma-tools"><button type="button" class="lnk" data-act="pk-selall" data-ns="${esc(ns)}" data-ids="${esc(shown.map(x => x.id).join(","))}"${o.busy || !shown.length ? " disabled" : ""}>${T("pk.tickAll")}</button>
      <button type="button" class="lnk" data-act="pk-selnone" data-ns="${esc(ns)}"${o.busy || !picked.length ? " disabled" : ""}>${T("pk.untick")}</button><span class="sp"></span>${many
      ? `<button type="button" class="btn sm" data-act="${esc(acts.open)}" data-ids="${esc(picked.join(","))}"${o.busy || !picked.length ? " disabled" : ""}>${T("rl.editN", { n: picked.length })}</button>`
      : `<select id="${esc(ns)}-blevel" data-act="pk-blevel" data-ns="${esc(ns)}" aria-label="${esc(T("rl.bulkLevel"))}"${dis}>${levelOptions(pk.blevel)}</select>
        <button type="button" class="btn sm" data-act="${esc(acts.bulk)}" data-op="level" data-ns="${esc(ns)}"${o.busy || !picked.length ? " disabled" : ""}>${T("rl.setN", { n: picked.length })}</button>`}</div>`;
  const items = shown.map(row);
  return `<div class="ro picker" data-ns="${esc(ns)}"><section class="ma-col"><div class="ma-head">
      <div class="ma-title">${T("rl.title", { n: nIn, m: nAll })}${items.length !== nAll ? `<span class="mini"> ${T("ma.shown", { n: items.length })}</span>` : ""}</div>
      <input id="${esc(ns)}-q" class="ma-find" value="${esc(pk.q || "")}" placeholder="${esc(T("pk.findPh"))}" autocomplete="off" data-act="pk-q" data-ns="${esc(ns)}"${dis}>
      ${teamsHere.length ? `<div class="ma-chips">${teamsHere.map(chip).join("")}</div>` : ""}${tools}</div>
    <div class="ma-list">${items.length ? items.join("") : `<div class="ma-empty mini">${T("pk.noneShown")}</div>`}</div></section></div>`;
}
export function membersAreaHTML(ns, a) {
  const o = a || {};
  const pk = Object.assign({ q: "", mq: "", teams: [], ticked: [], level: "view", sel: [], blevel: "edit" }, o.pk || {});
  const people = o.people || [], rows = o.rows || [];
  const dis = o.busy ? " disabled" : "";
  const short = t => t.replace(/\s*Team$/i, "");
  const teamsHTML = p => pkTeamsOf(p).map(t => `<span class="mini">${esc(short(t))}</span>`).join(" ");
  const byId = Object.fromEntries(people.map(p => [p.id, p]));
  const mq = String(pk.mq || "").trim().toLowerCase();
  const hit = p => !mq || mpName(p).toLowerCase().includes(mq);
  // 左欄
  let left;
  if (o.draft) {
    const picked = pkPicked(people, [], pk, o.all).map(id => byId[id]).filter(Boolean);
    left = { n: picked.length, title: o.titleLeft ? o.titleLeft(picked.length) : T("ma.willAdd", { n: picked.length }),
      items: picked.filter(hit).map(p => `<div class="ma-row">${nameBlock(p)}${rankTag(p.board_role)}${teamsHTML(p)}<span class="sp"></span><button type="button" class="lnk" data-act="pk-untick" data-ns="${esc(ns)}" data-id="${esc(p.id)}"${dis}>${T("ma.untick")}</button></div>`),
      empty: T("ma.willAddNone") };
  } else {
    // 一個人只畫一列（Paul 2026-10-24 看到同一級的人有的灰的有的有下拉）：同一個 id 只留第一筆。每個人都能改（2027-01-28）。
    const seen = new Set();
    const plain = rows.filter(r => !seen.has(r.user_id) && seen.add(r.user_id));
    // 左欄的列不印 team（Paul 定的形狀：名字・職級標・等級・移出），欄位窄的時候才放得下。
    // 2026-12-27：有 acts.bulk 的地方，每一列前面一個勾，勾起來的人可以一次改等級或一次移出。
    const selSet = new Set(pk.sel || []);
    const selBox = r => o.acts.bulk ? `<input type="checkbox" class="ma-sel" data-act="pk-sel" data-ns="${esc(ns)}" value="${esc(r.user_id)}" aria-label="${esc(T("ma.selOne", { name: mpName(r) }))}"${selSet.has(r.user_id) ? " checked" : ""}${dis}>` : "";
    const row = r => `<div class="ma-row${selSet.has(r.user_id) ? " on" : ""}">${selBox(r)}${nameBlock(r)}${rankTag(r.board_role)}${r.user_id === o.meId ? `<span class="mini">${T("mp.you")}</span>` : ""}<span class="sp"></span>
        <select data-act="${esc(o.acts.level)}" data-id="${esc(r.user_id)}"${dis}>${["view", "edit", "manage"].map(l => `<option value="${l}"${r.level === l ? " selected" : ""}>${esc(T("level." + l))}</option>`).join("")}</select>
        <button type="button" class="lnk" data-act="${esc(o.acts.remove)}" data-id="${esc(r.user_id)}"${dis}>${T("mp.remove")}</button></div>`;
    const nPeople = plain.length;
    const shownPlain = plain.filter(hit), nSel = plain.filter(r => selSet.has(r.user_id)).length;
    const bulk = o.acts.bulk && plain.length ? `<div class="ma-tools ma-bulk"><button type="button" class="lnk" data-act="pk-selall" data-ns="${esc(ns)}" data-ids="${esc(shownPlain.map(r => r.user_id).join(","))}"${o.busy || !shownPlain.length ? " disabled" : ""}>${T("pk.tickAll")}</button>
        <button type="button" class="lnk" data-act="pk-selnone" data-ns="${esc(ns)}"${o.busy || !nSel ? " disabled" : ""}>${T("pk.untick")}</button><span class="sp"></span>
        <select id="${esc(ns)}-blevel" data-act="pk-blevel" data-ns="${esc(ns)}" aria-label="${esc(T("pk.level"))}"${dis}>${["view", "edit", "manage"].map(l => `<option value="${l}"${pk.blevel === l ? " selected" : ""}>${esc(T("level." + l))}</option>`).join("")}</select>
        <button type="button" class="btn sm" data-act="${esc(o.acts.bulk)}" data-op="level" data-ns="${esc(ns)}"${o.busy || !nSel ? " disabled" : ""}>${T("ma.setN", { n: nSel })}</button>
        <button type="button" class="btn ghost sm" data-act="${esc(o.acts.bulk)}" data-op="remove" data-ns="${esc(ns)}"${o.busy || !nSel ? " disabled" : ""}>${T("ma.removeN", { n: nSel })}</button></div>` : "";
    left = { n: nPeople, title: T("ma.in", { n: nPeople }), tools: bulk,
      items: plain.filter(hit).map(row), empty: T("ma.inNone") };
  }
  // 右欄
  // o.extra（2027-01-25）：右欄每一列 team 那個位置改畫別的。整個工作區用它寫「少哪幾樣」（Paul 2026-11-28 看不懂為什麼大家都在右欄）。
  // 整個工作區（2027-01-24）：右欄列的是「勾起來的那幾樣還沒全部有」的人，不是「一樣都沒有」的人。
  // Paul：「I add everyone into whole BT and they should just have application, cadre, meeting and everything」——大家本來都有幹部護照，
  // 舊的算法把他們都算成「在裡面」，右欄空的，其他幾樣就加不進去。fullIds 是 wsGroupHTML 算好傳進來的。
  const inIds = o.draft ? pk.ticked : (o.fullIds || rows.map(r => r.user_id));
  const cands = pkCandidates(people, inIds, o.all);
  const shown = pkShown(cands, pk);
  const ticked = new Set(pk.ticked);
  const n = o.draft ? 0 : pkPicked(people, inIds, pk, o.all).length;
  const teamsHere = PK_TEAMS.filter(t => cands.some(p => pkTeamsOf(p).includes(t)));
  const chip = t => `<button type="button" class="chip sm${pk.teams.includes(t) ? " on" : ""}" data-act="pk-team" data-ns="${esc(ns)}" data-team="${esc(t)}"${dis}>${esc(short(t))}</button>`;
  const cand = p => `<label class="ma-row pick${ticked.has(p.id) && !o.draft ? " on" : ""}"><input type="checkbox" name="${esc(ns)}-member" value="${esc(p.id)}" data-act="pk-tick" data-ns="${esc(ns)}"${ticked.has(p.id) && !o.draft ? " checked" : ""}${dis}>${nameBlock(p)}${rankTag(p.board_role)}${o.extra ? o.extra(p) : teamsHTML(p)}</label>`;
  const goBtn = o.go ? `<button class="btn sm" data-act="${esc(o.go.act)}" data-ns="${esc(ns)}"${Object.keys(o.go).filter(k => k !== "act").map(k => ` data-${k}="${esc(String(o.go[k]))}"`).join("")}${o.busy || !n ? " disabled" : ""}>${o.busy ? T("common.saving") : T("pk.addN", { n })}</button>` : "";
  const levelSel = `<select id="${esc(ns)}-level" data-act="pk-level" data-ns="${esc(ns)}" aria-label="${esc(T("pk.level"))}"${dis}>${["view", "edit", "manage"].map(l => `<option value="${l}"${pk.level === l ? " selected" : ""}>${esc(T("level." + l))}</option>`).join("")}</select>`;
  return `<div class="ma picker" data-ns="${esc(ns)}">
    <section class="ma-col"><div class="ma-head"><div class="ma-title">${left.title}</div>
        <input id="${esc(ns)}-mq" class="ma-find" value="${esc(pk.mq || "")}" placeholder="${esc(T("pk.findPh"))}" autocomplete="off" data-act="pk-mq" data-ns="${esc(ns)}"${dis}>${left.tools || ""}</div>
      <div class="ma-list">${left.items.length ? left.items.join("") : `<div class="ma-empty mini">${left.n ? T("pk.noneShown") : left.empty}</div>`}</div>${left.foot || ""}</section>
    <section class="ma-col"><div class="ma-head"><div class="ma-title">${o.outTitle ? o.outTitle(cands.length) : T("ma.out", { n: cands.length })}${shown.length !== cands.length ? `<span class="mini"> ${T("ma.shown", { n: shown.length })}</span>` : ""}</div>
        <input id="${esc(ns)}-q" class="ma-find" value="${esc(pk.q || "")}" placeholder="${esc(T("pk.findPh"))}" autocomplete="off" data-act="pk-q" data-ns="${esc(ns)}"${dis}>
        ${teamsHere.length ? `<div class="ma-chips">${teamsHere.map(chip).join("")}</div>` : ""}
        <div class="ma-tools"><button type="button" class="lnk" data-act="pk-all" data-ns="${esc(ns)}"${o.busy || !shown.length ? " disabled" : ""}>${T("pk.tickAll")}</button>
          <button type="button" class="lnk" data-act="pk-none" data-ns="${esc(ns)}"${o.busy || !pk.ticked.length ? " disabled" : ""}>${T("pk.untick")}</button><span class="sp"></span>${levelSel}${goBtn}</div></div>
      <div class="ma-list">${shown.length ? shown.map(cand).join("") : `<div class="ma-empty mini">${cands.length ? T("pk.noneShown") : T("pk.noneLeft")}</div>`}</div></section>
  </div>`;
}
// 這一頁該列哪幾個「誰在做…」的入口：senior 看所有這一類的工作區，其他人只有自己是「管」的那幾個。
// workspaces 是 workspaces 表（id、kind、title_zh、title_en、active）；prefix 是 "apps:" 或 "res:"，或整個代號（"intern-passport"）。
// 一個工作區屬於哪一列（2026-10-24 照 team 分組）：apps:X / res:X 是 X；intern-passport 是 Internship Team；passport 是整個 BT（""）；
// 自訂的看它的 team 欄，沒有就看擁有人勾的第一個 team（people 給得到的時候），都沒有就放在整個 BT 那一列。
// 2027-01-24（Paul：「calendar, meeting, projects, forms, my passport, venues… all of those should be a project we can assign」）：
// 整個 BT 的每一樣工具都是一格，派人就是打勾。錢搬到 Sponsorship 那一列（「Money should be under sponsorship」）。
export const WHOLE_BT_TOOLS = ["custom:calendar", "custom:meetings", "custom:projects", "custom:forms", "custom:my-passport", "custom:venues"];
const ORG_WS = new Set(["records", "custom:records", "custom:meeting-templates", "custom:team-forms", "custom:website", ...WHOLE_BT_TOOLS]);
// Senior 那一列（2027-01-24）：Internal（人與權限）。放進去的人跟 Co-President 一樣（2027-01-24-whole-bt-tools.sql）。
export const SENIOR = "Senior";
export function wsTeamOf(w, people) {
  const id = String((w && w.id) || "");
  // 2026-10-30 起申請是整個 BT 一個工作區 apps（在「整個 BT」那一列）；apps:<team> 是停用的舊工作區，還認得出來就好。
  if (id === "apps") return "";
  if (id.startsWith("apps:")) return id.slice(5);
  if (id.startsWith("res:")) return id.slice(4);
  if (id === "intern-passport") return "Internship Team";
  if (id === "passport") return "";
  // 整個 BT 的工具不跟擁有人走（2026-11-14 Paul：「為什麼紀錄、會議範本、team 表單在 Sponsorship 底下」）。
  // 擁有人通常是 Co-President，他勾的第一個 team 是哪一個，這幾格就掉到哪一列，看起來像那個 team 的東西。
  if (ORG_WS.has(id)) return "";
  if (id === "finance" || id === "custom:money") return "Sponsorship Team";
  if (id === "custom:internal") return SENIOR;
  if (id === "custom:marketing-requests" || id === "custom:marketing-approve") return "Marketing Team";
  // 專案（2026-12-26）的工作區存在 team 欄，空的就是整個 BT，不看擁有人。
  if (w && w.kind === "project") return w.team || "";
  if (w && w.team) return w.team;
  const o = w && w.owner && (people || []).find(p => p.profile_id === w.owner || p.id === w.owner);
  const t = o ? String(o.team || "").split(/[,、;；]/).map(s => s.trim()).filter(Boolean)[0] : "";
  return t || "";
}
// 那一格叫什麼：兩本護照用長名稱（講清楚管的是格子不是能不能玩），申請與資源用短的，自訂的用它的標題。
export function wsCellLabel(w) {
  const id = String((w && w.id) || "");
  if (id === "passport") return T("ws.long.passport");
  if (id === "intern-passport") return T("ws.long.intern");
  if (id === "apps" || id.startsWith("apps:")) return T("ws.long.apps");
  if (id.startsWith("res:")) return T("ws.long.res");
  if (id === "finance") return T("ws.long.finance");
  if (id === "custom:money") return T("ws.long.money");
  if (id === "records" || id === "custom:records") return T("ws.long.records");
  return (w && ((lang() === "zh" ? (w.title_zh || w.title_en) : (w.title_en || w.title_zh)))) || id;
}
export function wsCellHref(w) {
  const id = String((w && w.id) || "");
  if (id === "passport") return "/admin/passports/#cadre";
  if (id === "intern-passport") return "/admin/passports/#interns";
  if (id === "apps" || id.startsWith("apps:")) return "/admin/#forms";
  if (id.startsWith("res:")) return "/admin/site/#res";
  if (id === "custom:marketing-requests") return "/admin/#requests";
  if (id === "custom:marketing-approve") return "/admin/marketing/#posts";
  if (id.startsWith("custom:event-")) return "/admin/#events/" + encodeURIComponent(id.slice(13));
  if (w && w.kind === "project") return "/admin/#projects/" + encodeURIComponent(id);
  if (id === "finance" || id === "custom:money") return "/admin/finance/#overview";
  if (id === "custom:team-forms") return "/admin/team-forms/#build";
  if (id === "records" || id === "custom:records") return "/admin/records/#overview";
  if (id === "custom:website") return "/admin/site/#history";
  if (id === "custom:calendar") return "/home/#calendar";
  if (id === "custom:meetings") return "/admin/#meetings";
  if (id === "custom:projects") return "/admin/#projects";
  if (id === "custom:forms") return "/admin/team-forms/#all";
  if (id === "custom:my-passport") return "/passport/";
  if (id === "custom:venues") return "/admin/#venues";
  if (id === "custom:internal") return "/admin/people/#roster";
  return "/admin/people/#ws=" + encodeURIComponent(id);
}
// 分組：[{ team: "" 或 team 名, label, cells: [workspace…] }]，整個 BT 那一列在最上面，然後照 teams 的順序，最後是清單外的 team。
export function wsRows(workspaces, teams, people) {
  // 一場一場的活動不列在這裡（2026-12-25）：在那一場自己的「人」分頁改，這張表才不會隨活動越來越長。
  const active = (workspaces || []).filter(w => w.active !== false && !String(w.id).startsWith("custom:event-"));
  // 整個 BT 那一列：每個人每天用的六樣在前面（跟側欄最上面同一個順序），再來是要特別派的。
  const order = { "custom:calendar": -6, "custom:meetings": -5, "custom:projects": -4, "custom:forms": -3, "custom:my-passport": -2, "custom:venues": -1,
    apps: 0, passport: 1, "intern-passport": 3 };
  // 專案排在每一列最後（2026-12-26），那個 team 自己的工具在前面。
  const rank = w => w.kind === "project" ? 10 : w.id.startsWith("apps:") ? 1 : w.id.startsWith("res:") ? 2 : (order[w.id] != null ? order[w.id] : 9);
  const groups = new Map([["", []], [SENIOR, []]]);
  for (const t of teams || []) groups.set(t, []);
  for (const w of active) { const t = wsTeamOf(w, people); if (!groups.has(t)) groups.set(t, []); groups.get(t).push(w); }
  return [...groups.entries()].map(([team, cells]) => ({ team, label: team === SENIOR ? T("ws.senior") : team ? team.replace(/\s*Team$/i, "") : T("ws.board"), cells: cells.sort((a, b) => rank(a) - rank(b)) }));
}
export function mpItems(me, prefix, workspaces) {
  const title = w => (lang() === "zh" ? (w.title_zh || w.title_en) : (w.title_en || w.title_zh)) || w.id;
  const all = (workspaces || []).filter(w => w.active !== false && (w.id === prefix || w.id.startsWith(prefix)));
  return all.filter(w => senior(me) || ((me && me.ws) || {})[w.id] === "manage").map(w => ({ ws: w.id, name: title(w) }));
}
export function mpLinksHTML(items) {
  if (!items || !items.length) return "";
  return `<div class="chips mp-links">${items.map(i => `<button class="chip" data-act="members-open" data-ws="${esc(i.ws)}" data-name="${esc(i.name)}">${esc(T("mp.open", { name: i.name }))}</button>`).join("")}</div>`;
}
export function membersPanelHTML(mp, msg, busy) {
  // 2026-11-28 起是一張名單（見 wsListHTML）：每一位幹部一行，一個下拉（沒有・看・改・管）；勾好幾個人一次改。
  return pageHead(T("mp.title", { name: esc(mp.name || mp.ws) }), "", [], { act: "members-back", label: T("mp.back") })
    + msgHTML(msg)
    + `<div class="note">${T("mp.levels")}</div>`
    + wsListHTML("mp", { rows: mp.rows || [], people: mp.cadres || [], pk: mp.pk, busy, meId: mp.meId, mode: "one",
        acts: { level: "members-level", bulk: "members-bulk", cleanup: "members-cleanup" }, canCleanup: !!mp.senior });
}
// 區塊：一個 h2 一塊。opts = { id, hint, actions: [{ act, label, ...data }] }
export function sectionHTML(title, body, opts) {
  const o = opts || {};
  const acts = (o.actions || []).map(a => `<button class="btn quiet sm" data-act="${esc(a.act)}"${
    Object.keys(a).filter(k => !["act", "label"].includes(k)).map(k => ` data-${k}="${esc(String(a[k]))}"`).join("")}${a.disabled ? " disabled" : ""}>${esc(a.label)}</button>`).join("");
  return `<section class="section"${o.id ? ` id="${esc(o.id)}"` : ""}>${
    title ? `<h2>${title}${o.hint ? `<span class="hint">${o.hint}</span>` : ""}${acts ? `<span class="sp"></span>${acts}` : ""}</h2>` : ""}${body}</section>`;
}
// 空狀態：一句講「這裡還沒有東西」，一句講「要怎麼開始」，一顆按鈕直接做。
export function emptyHTML(title, hint, action) {
  return `<div class="empty"><b>${esc(title)}</b>${hint ? `<div>${hint}</div>` : ""}${
    action ? `<div class="row"><button class="btn ghost sm" data-act="${esc(action.act)}"${action.id ? ` data-id="${esc(action.id)}"` : ""}>${esc(action.label)}</button></div>` : ""}</div>`;
}
// 載入中。
export function skeletonHTML() { return `<div class="skeleton" aria-label="${esc(T("loading"))}"><i></i><i></i><i></i></div>`; }

// 舊名字：這一組底下的分頁。側欄用同一份 ITEMS 畫，這一支留給測試與 scripts/mobile-fixtures.mjs。
export function tabsHTML(tab, isPresident) {
  const me = { role: "cadre", board: isPresident ? "president" : "member", ws: { "intern-passport": "edit" } };
  return ITEMS.filter(i => i.group === "site" && i.key !== "home" && canSee(i, me))
    .map(i => `<a class="rail-item${i.key === tab ? " on" : ""}" href="#${i.key}" data-act="tab" data-t="${i.key}">${esc(T(i.label))}</a>`).join("");
}


// ═══════════════════════════════════════════════════════════════════════
// 批 5：資源
// ═══════════════════════════════════════════════════════════════════════
// label 是字典的鍵，畫的時候才 T()。
export const RES_KINDS = [
  { v: "pdf", label: "res.pdf" }, { v: "video", label: "res.video" },
  { v: "slides", label: "res.slides" }, { v: "sheet", label: "res.sheet" },
  { v: "book", label: "res.book" }, { v: "link", label: "res.link" },
];

// 團隊頁的核可。**只有 Co-President 看得到這個分頁**（核可是他們的鑰匙）。
//
// ⚠ 那兩句提醒不是裝飾。系統沒有生日欄位，「未滿 18 不放」技術上擋不住，
// 而大頭照對外是超出現行隱私政策告知範圍的新用途。
// 這一頁是這兩件事**唯一會被看到的地方**。
// ⚠ 這一頁只有 Co-President 看得到（呼叫端已經擋過），所以分頁列
// 直接把 isPresident 寫死成 true —— 少了這一列，核可完想回申請表
// 就只能重新整理整頁（小問題 7，總審查）。
export function publicTeamHTML(people, msg, busy) {
  const on = people.filter(p => p.public_approved).length;
  return pageHead(T("team.title"), T("team.lede", { n: on }))
    + msgHTML(msg)
    + sectionHTML("", `${people.length ? `<ul class="flist">${people.map(p => {
      const { name, alt } = namesOf(p);
      return `<li>
        <div class="arow">
          <label class="apick"><input type="checkbox" data-act="approve" data-id="${esc(p.id)}"
            ${p.public_approved ? "checked" : ""}${busy ? " disabled" : ""}
            aria-label="${T("team.approve", { name: esc(name) })}"></label>
          <div class="abody">
            <div class="fhead"><b>${esc(name)}${alt ? `<span class="alt">${esc(alt)}</span>` : ""}</b>
              ${p.public_approved ? `<span class="tag open">${T("team.onPage")}</span>`
                                  : `<span class="tag">${T("team.notYet")}</span>`}</div>
            <div class="fmeta">${esc([p.title, p.team].filter(Boolean).join("・") || T("team.noTeam"))}
              ${p.avatar ? T("team.avatar") : T("team.noAvatar")}</div>
          </div>
        </div>
      </li>`;
    }).join("")}</ul>` : emptyHTML(T("team.empty"), T("team.emptyHint"))}`);
}

// 校友頁的核可（2026-09-11）。**只有 Co-President 看得到這個分頁**（核可是他們的鑰匙）。
//
// ⚠ 這裡要看到的是**內容**，不是名字。核可的意思是
// 「這段文字可以用 BT 的名義公開」，看不到那段文字就沒辦法判斷 ——
// 所以那一句話與那段介紹一律整段畫出來，不收在「點開才看得到」裡面。
// ⚠ touch_updated_at() 是 before update 的 trigger，核可本身也是一句 update，
// 所以按下核可之後 updated_at 會變成核可時間。對已核可的人顯示「內容最後改過」
// 就是在說謊——那是人做安全判斷時看的資訊（總審查 I5）。不改共用的 trigger，
// 改成這裡分開顯示：未核可看 updated_at，已核可看 approved_at。
export function alumniStoriesHTML(rows, msg, busy) {
  // rows 可能是 undefined（載入失敗那一瞬間）。**這一頁寧可少東西也不能空白**，
  // 那是這個 repo 的規矩：連不上資料庫也要畫得出東西。
  const list = rows || [];
  const on = list.filter(r => r.story_approved).length;
  // 等核可的排最上面 —— 這一頁的工作就是處理那幾個。
  // 資料庫那一支 stories_for_review() 已經 order by 過同一件事，這裡再排一次是
  // **刻意的**：畫面的順序不該取決於呼叫端剛好給了什麼順序，而這一支是純函式，
  // 測試守得住它。用穩定排序，所以同一組裡面仍然照資料庫給的順序（最近改過的在前）。
  const sorted = list.slice()
    .sort((a, b) => Number(!!a.story_approved) - Number(!!b.story_approved));
  return pageHead(T("stories.title"), T("stories.lede", { n: on }))
    + msgHTML(msg)
    + sectionHTML("", `<div class="note">${T("stories.note")}</div>
    ${sorted.length ? `<ul class="flist">${sorted.map(r => `<li>
        <div class="arow">
          <label class="apick"><input type="checkbox" data-act="approve-story" data-id="${esc(r.id)}"
            ${r.story_approved ? "checked" : ""}${busy ? " disabled" : ""}
            aria-label="${T("team.approve", { name: esc(r.name) })}"></label>
          <div class="abody">
            <div class="fhead"><b>${esc(r.name)}</b>
              ${r.story_approved ? `<span class="tag open">${T("team.onPage")}</span>`
                                 : `<span class="tag">${T("stories.waiting")}</span>`}
              ${r.county ? "" : `<span class="tag">${T("stories.noCounty")}</span>`}
              ${r.bt_role ? `<span class="tag">${T("stories.role." + r.bt_role)}${r.bt_team ? "・" + esc(r.bt_team) : ""}</span>`
                          : `<span class="tag">${T("stories.noRole")}</span>`}</div>
            <div class="fmeta">${esc([r.school, r.county].filter(Boolean).join("・"))}
              → ${esc([r.country, r.city, r.place].filter(Boolean).join("・"))}</div>
            <p class="fquote">${esc(r.quote || "")}</p>
            <p class="fmeta">${esc(r.note || "")}</p>
            <div class="fmeta">${r.story_approved
              ? T("stories.approvedAt", { d: esc(String(r.approved_at || "").slice(0, 10)) })
              : T("stories.updatedAt", { d: esc(String(r.updated_at || "").slice(0, 10)) })}</div>
          </div>
        </div>
      </li>`).join("")}</ul>` : emptyHTML(T("stories.empty"), T("stories.emptyHint"))}`);
}

// 大標（2027-01-13-resource-sections.sql）：secs = { rows, missing, canManage }，由 data.js 的 loadResourceSections() 給。
// 沒給（舊的呼叫方式與測試）就整塊不畫，清單跟原本一樣。
const rsecName = s => (lang() === "en" ? (s.name_en || s.name_zh) : s.name_zh) || "";
export function resSectionsHTML(secs, items, busy) {
  if (!secs) return "";
  // 那一支遷移檔還沒跑：只印一句要先跑哪一支，上面的資源清單照舊。
  if (secs.missing) return sectionHTML(T("rsec.title"), `<div class="note">${T("rsec.missing")}</div>`);
  const rows = secs.rows || [], dis = busy ? " disabled" : "";
  const count = id => (items || []).filter(r => r.section_id === id).length;
  const lede = "";
  if (!secs.canManage) {
    return sectionHTML(T("rsec.title"), lede + (rows.length
      ? `<ul class="flist">${rows.map(x => `<li><div class="fhead"><b>${esc(x.name_zh)}</b>${x.name_en ? `<span class="tag">${esc(x.name_en)}</span>` : ""}</div>
          <div class="fmeta">${esc(T("rsec.count", { n: count(x.id) }))}</div></li>`).join("")}</ul>`
      : `<div class="note">${T("rsec.none")}</div>`) + `<div class="note">${T("rsec.readonly")}</div>`);
  }
  const row = x => `<li><div class="two" data-autosave="rsec-save" data-id="${esc(x.id)}">
      <label><i>${T("rsec.nameZh")}</i><input name="name_zh" maxlength="60" value="${esc(x.name_zh || "")}"${dis}></label>
      <label><i>${T("rsec.nameEn")}</i><input name="name_en" maxlength="60" value="${esc(x.name_en || "")}"${dis}></label>
      <label><i>${T("rsec.ord")}</i><input name="ord" type="number" value="${esc(String(x.ord == null ? 100 : x.ord))}"${dis}></label>
      <div class="row">${autosaveHint("rsec-save")}<span class="fmeta">${esc(T("rsec.count", { n: count(x.id) }))}</span>
        <button class="btn quiet danger sm" data-act="rsec-del" data-id="${esc(x.id)}"${dis}>${T("rsec.del")}</button></div>
    </div></li>`;
  const add = `<div class="two">
      <label><i>${T("rsec.nameZh")}</i><input id="rsec-new-zh" maxlength="60" placeholder="${esc(T("rsec.zhPh"))}" autocomplete="off"${dis}></label>
      <label><i>${T("rsec.nameEn")}</i><input id="rsec-new-en" maxlength="60" placeholder="${esc(T("rsec.enPh"))}" autocomplete="off"${dis}></label>
      <label><i>${T("rsec.ord")}</i><input id="rsec-new-ord" type="number" value="${esc(String(rsecNextOrd(rows)))}"${dis}></label>
      <div class="row"><button class="btn" data-act="rsec-add"${dis}>${T("rsec.add")}</button></div>
    </div>`;
  return sectionHTML(T("rsec.title"), lede
    + (rows.length ? `<ul class="flist">${rows.map(row).join("")}</ul>` : `<div class="note">${T("rsec.none")}</div>`) + add, { id: "rsec" });
}
// 新的大標預設排在最後面：現有最大的排序再加 10。
export function rsecNextOrd(rows) {
  const max = (rows || []).reduce((m, x) => Math.max(m, Number(x.ord) || 0), 0);
  return rows && rows.length ? max + 10 : 10;
}
export function resListHTML(items, canEdit, msg, isPresident, mpItems, secs, busy) {
  const secOf = r => (secs && !secs.missing && r.section_id ? (secs.rows || []).find(x => x.id === r.section_id) : null);
  const rows = items.map(r => `<li>
    <div class="fhead">
      <b>${esc(r.title)}</b>
      <span class="tag ${r.status === "published" ? "open" : "draft"}">${
        r.status === "published" ? T("res.published") : T("res.draft")}</span>
      <span class="tag">${esc(T((RES_KINDS.find(k => k.v === r.kind) || RES_KINDS[5]).label))}</span>
      ${secOf(r) ? `<span class="tag">${esc(rsecName(secOf(r)))}</span>` : ""}
    </div>
    <div class="fmeta">${esc(r.blurb || T("res.noBlurb"))}</div>
    ${r.url ? `<div class="fmeta"><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.url)}</a></div>` : ""}
    ${canEdit ? `<div class="row">
      <button class="btn ghost sm" data-act="res-edit" data-id="${esc(r.id)}">${T("common.edit")}</button>
    </div>` : ""}
  </li>`).join("");

  return pageHead(T("res.title"), "",
      canEdit ? [{ act: "res-new", label: T("res.new"), primary: true }] : [])
    + msgHTML(msg)
    + mpLinksHTML(mpItems)
    + (canEdit ? "" : `<div class="note">${T("res.readonly")}</div>`)
    + sectionHTML("", items.length ? `<ul class="flist">${rows}</ul>`
      : emptyHTML(T("res.empty"), T("res.emptyHint"),
                  canEdit ? { act: "res-new", label: T("res.new") } : null))
    + resSectionsHTML(secs, items, busy);
}

export function resEditHTML(r, msg, busy, secs) {
  const cur = r || { title: "", blurb: "", kind: "pdf", url: "", team: "", status: "draft", ord: 100 };
  const isNew = !r;
  // 2026-11-06 自動儲存：既有的資源改了就存（容器 data-autosave="res-save"，main.js 的 onAutosave 接）。
  // 新的那一筆還沒有 id，留一顆「新增」鈕，建立之後進編輯就自動存。
  // 上架與下架留一顆鈕，不放進自動存：它決定外面看不看得到，不該在打字停頓的那 0.8 秒就發生。新的一筆還是用下拉選。
  const statusCtl = isNew ? `<label><i>${T("res.status")}</i><select id="rstatus" name="status">
        <option value="draft"${cur.status === "draft" ? " selected" : ""}>${T("res.draftOpt")}</option>
        <option value="published"${cur.status === "published" ? " selected" : ""}>${T("res.publishedOpt")}</option>
      </select></label>`
    : `<label><i>${T("res.status")}</i><span class="tag${cur.status === "published" ? " open" : " draft"}">${cur.status === "published" ? T("res.published") : T("res.draft")}</span></label>`;
  const statusBtn = isNew ? "" : `<button class="btn ghost" data-act="res-status" data-id="${esc(r.id)}" data-to="${cur.status === "published" ? "draft" : "published"}"${busy ? " disabled" : ""}>${
          cur.status === "published" ? T("res.unpublish") : T("res.publish")}</button>`;
  // 放在哪一個大標底下（2027-01-13）。有大標才有這一格；遷移檔還沒跑、或一個大標都還沒加，表單跟原本一樣。
  // 這一筆指到的大標已經不在清單裡（剛被別人刪掉）就當作沒有分。
  const secRows = secs && !secs.missing ? (secs.rows || []) : [];
  const secSel = secRows.length ? `<label><i>${T("res.section")}</i><select id="rsection" name="section_id">
        <option value="">${esc(T("res.noSection"))}</option>
        ${secRows.map(x => `<option value="${esc(x.id)}"${cur.section_id === x.id ? " selected" : ""}>${esc(rsecName(x))}</option>`).join("")}
      </select></label>` : "";
  const form = `<label><i>${T("res.name")}</i><input id="rtitle" name="title" value="${esc(cur.title)}" placeholder="${esc(T("res.namePh"))}"></label>
    <!-- ⚠ 介紹是**搜尋引擎唯一看得到的東西**（連結那一欄要登入才讀得到）。
         所以這一格要寫得像一句對高中生講的話，不是一行檔名。 -->
    <label><i>${T("res.blurb")}</i>
      <textarea id="rblurb" name="blurb" placeholder="${esc(T("res.blurbPh"))}">${esc(cur.blurb || "")}</textarea></label>
    <!-- 2026-11-23：連結排在介紹底下。一筆資源就是名字、一句介紹、一條連結，種類、順序、team 是後面才分的。 -->
    <label><i>${T("res.url")}</i>
      <input id="rurl" name="url" value="${esc(cur.url || "")}" placeholder="https://..."></label>
    <!-- 這一句是人的流程，不是程式。Drive 的分享權限設錯，網站看不出來，
         而使用者看到的是一頁「你需要存取權」。 -->
    <div class="note">${T("res.urlNote")}</div>
    ${secSel}
    <div class="two">
      <label><i>${T("res.kind")}</i><select id="rkind" name="kind">
        ${RES_KINDS.map(k => `<option value="${k.v}"${cur.kind === k.v ? " selected" : ""}>${esc(T(k.label))}</option>`).join("")}
      </select></label>
      <label><i>${T("res.ord")}</i><input id="rord" name="ord" type="number" value="${esc(String(cur.ord))}"></label>
      <label><i>${T("res.team")}</i><input id="rteam" name="team" value="${esc(cur.team || "")}"></label>
      ${statusCtl}
    </div>
    <div class="form-foot">
      ${isNew ? `<button class="btn" data-act="res-save" ${busy ? "disabled" : ""}>${busy ? T("common.saving") : T("res.create")}</button>` : autosaveHint("res-save")}
      ${statusBtn}
      <button class="btn ghost" data-act="res-back">${isNew ? T("common.cancel") : T("res.back")}</button>
      ${r ? `<span class="sp"></span><button class="btn quiet danger" data-act="res-del" data-id="${esc(r.id)}">${T("common.delete")}</button>` : ""}
    </div>`;
  return pageHead(r ? T("res.editTitle") : T("res.newTitle"), "", [], { act: "res-back", label: T("res.back") })
    + msgHTML(msg)
    + sectionHTML("", isNew ? form : `<div data-autosave="res-save" data-id="${esc(r.id)}">${form}</div>`);
}

// ── 每一篇的內容：封面、開頭的說明、一段一段（2027-02-16）──────────────────────
// 畫在「改一個資源」那一頁的下面（新的一筆還沒有 id，建立之後才有這一塊）。
// art 是 data.js 的 loadResourceArticle 回的那一份；null 是還在讀，{ missing: true } 是那支遷移檔還沒跑。
// 三個自動儲存的容器：開頭的說明（ra-save，data-id 是資源）、每一段（ra-part-save，data-id 是那一段）。
// 圖與同意不走自動儲存（data-noauto）：選了檔就傳、勾了就送，main.js 的 change 接。
function raPicHTML(o) {
  const dis = o.dis;
  return `<div class="ra-pic">
      <i class="ra-lab">${esc(o.label)}</i>
      ${o.url ? `<img src="${esc(o.url)}" alt="" loading="lazy">
      <label class="check"><input type="checkbox" data-act="${o.okAct}" data-noauto="1" data-id="${esc(o.id)}"${o.ok ? " checked" : ""}${dis}><span>${T("ra.consent")}</span></label>` : ""}
      ${o.up ? `<div class="hi-up"><progress value="${esc(String(o.up.pct || 0))}" max="100"></progress> <span class="mini">${esc(T("ra.uploading", { name: o.up.name || "" }))}</span></div>`
        : `<label class="hi-upload"><i>${o.url ? T("ra.changePic") : T("ra.addPic")}</i><input type="file" class="ra-file" accept="image/*" data-noauto="1" data-kind="${o.kind}" data-id="${esc(o.id)}"${dis}></label>`}
      ${o.url ? `<button class="btn quiet danger sm" data-act="${o.delAct}" data-id="${esc(o.id)}"${dis}>${T("ra.delPic")}</button>` : ""}
    </div>`;
}
export function resArticleHTML(r, art, busy, up) {
  if (!r) return "";
  if (!art) return sectionHTML(T("ra.title"), `<div class="note">${T("ra.loading")}</div>`);
  if (art.missing) return sectionHTML(T("ra.title"), `<div class="note">${T("ra.missing")}</div>`);
  const dis = busy || !art.can_edit ? " disabled" : "", parts = art.parts || [];
  const upFor = (kind, id) => (up && up.kind === kind && up.id === id ? up : null);
  const view = `<div class="row ra-view"><a class="btn ghost sm" href="../../resources/?r=${esc(r.id)}" target="_blank" rel="noopener">${T("ra.view")}</a><span class="mini">${T("ra.viewNote")}</span></div>`;
  const cover = raPicHTML({ label: T("ra.cover"), url: art.cover_url, ok: art.cover_ok, okAct: "ra-cover-ok", delAct: "ra-cover-del", kind: "cover", id: r.id, dis, up: upFor("cover", r.id) });
  const intro = `<div data-autosave="ra-save" data-id="${esc(r.id)}">
      <label><i>${T("ra.body")}</i><textarea name="body" style="min-height:150px"${dis}>${esc(art.body || "")}</textarea><span class="mini">${T("ra.marks")}</span></label>
      <div class="form-foot">${autosaveHint("ra-save")}</div>
    </div>`;
  const part = (p, i) => `<li class="ra-part" data-autosave="ra-part-save" data-id="${esc(p.id)}">
      <div class="row ra-part-h"><b>${esc(T("ra.partN", { n: i + 1 }))}</b><span class="sp"></span>
        <button class="btn ghost sm" data-act="ra-part-up" data-id="${esc(p.id)}"${i === 0 ? " disabled" : dis}>${T("ra.up")}</button>
        <button class="btn ghost sm" data-act="ra-part-down" data-id="${esc(p.id)}"${i === parts.length - 1 ? " disabled" : dis}>${T("ra.down")}</button>
        <button class="btn quiet danger sm" data-act="ra-part-del" data-id="${esc(p.id)}"${dis}>${T("common.delete")}</button>
      </div>
      <label><i>${T("ra.heading")}</i><input name="heading" value="${esc(p.heading || "")}" placeholder="${esc(T("ra.headingPh"))}"${dis}></label>
      ${raPicHTML({ label: T("ra.pic"), url: p.image_url, ok: p.image_ok, okAct: "ra-img-ok", delAct: "ra-img-del", kind: "part", id: p.id, dis, up: upFor("part", p.id) })}
      <label><i>${T("ra.text")}</i><textarea name="body" style="min-height:110px"${dis}>${esc(p.body || "")}</textarea></label>
      <label><i>${T("ra.link")}</i><input name="url" value="${esc(p.url || "")}" placeholder="https://..."${dis}></label>
      <div class="form-foot">${autosaveHint("ra-part-save")}</div>
    </li>`;
  const list = `<div class="note">${T("ra.partsNote")}</div>
    ${parts.length ? `<ol class="ra-parts">${parts.map(part).join("")}</ol>` : `<p class="mini">${T("ra.noParts")}</p>`}
    <div class="row"><button class="btn" data-act="ra-part-add" data-id="${esc(r.id)}"${dis}>${T("ra.addPart")}</button></div>`;
  return sectionHTML(T("ra.title"), view + cover + `<div class="note">${T("ra.consentNote")}</div>` + intro)
    + sectionHTML(`${T("ra.parts")}<span class="hint">${parts.length}</span>`, list);
}
// 畫面上打到一半的字讀回來：{ body, parts: { 段的 id: { heading, body, url } } }。要重畫之前先叫，沒存的字才不會被洗掉。
export function raRead(root) {
  const out = { body: null, parts: {} };
  if (!root || !root.querySelector) return out;
  const b = root.querySelector('[data-autosave="ra-save"]');
  if (b) out.body = formValues(b).body;
  for (const box of root.querySelectorAll('[data-autosave="ra-part-save"]')) out.parts[box.dataset.id] = formValues(box);
  return out;
}
// 把一段往上或往下移一格，回新的順序（id 的陣列）；動不了回 null。
export function raMove(parts, id, dir) {
  const ids = (parts || []).map(p => p.id), i = ids.indexOf(id), j = i + (dir === "up" ? -1 : 1);
  if (i < 0 || j < 0 || j >= ids.length) return null;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return ids;
}

// ═══════════════════════════════════════════════════════════════════════
// 信件文案（2026-09-08）
// ═══════════════════════════════════════════════════════════════════════
// label 與 when 是字典的鍵。
export const MAIL_KINDS = [
  { v: "guardian",  label: "mail.guardian",  when: "mail.guardian.when" },
  { v: "interview", label: "mail.interview", when: "mail.interview.when" },
  { v: "accepted",  label: "mail.accepted",  when: "mail.accepted.when" },
  { v: "rejected",  label: "mail.rejected",  when: "mail.rejected.when" },
  // 2026-12-21 申請送出確認：表單設定勾了才寄，寄給申請人自己。代換符號跟錄取信一樣 {姓名} {活動名稱}，信裡不帶答案。
  { v: "received",  label: "mail.received",  when: "mail.received.when" },
  // 2026-10-29 邀請信：五個代換符號 {name} {position} {term} {link} {sender}，不是 {姓名} {活動名稱}。
  { v: "invite",    label: "mail.invite",    when: "mail.invite.when" },
  // 2027-01-25 個人連結填完開帳號：代換符號 {name} {link}（跟邀請信同一套，{position} {term} 是空的、{sender} 是 Beyond Taiwan）。
  { v: "profile_account", label: "mail.profile_account", when: "mail.profile_account.when" },
  // 2026-10-31 行銷需求單：兩封，代換符號 {requester} {title} {needed_by} {link} {reply}。
  // 2026-11-09 第二版：request_done 那封畫面上叫「已發布」（狀態改成 Sheet 的四個），代號不改名（舊的寄信紀錄、信件版型都認它）；{needed_by} 現在是預計發布日。
  { v: "request_new",  label: "mail.request_new",  when: "mail.request_new.when" },
  { v: "request_done", label: "mail.request_done", when: "mail.request_done.when" },
  // 2026-11-24 退件：Marketing 退件時寄給送單的人，{reply} 是退件原因。
  { v: "request_rejected", label: "mail.request_rejected", when: "mail.request_rejected.when" },
  // 2026-11-02 會議：兩封，代換符號 {name} {title} {when} {agenda} {doc} {link}。
  { v: "meeting_invite",   label: "mail.meeting_invite",   when: "mail.meeting_invite.when" },
  { v: "meeting_reminder", label: "mail.meeting_reminder", when: "mail.meeting_reminder.when" },
  // 2026-10-28 給排會的人的總表：代換符號 {name} {title} {when} {yes} {no} {pending} {link}。
  { v: "meeting_summary",  label: "mail.meeting_summary",  when: "mail.meeting_summary.when" },
  // 2026-11-18 日曆邀請：改了會寄更新、刪會或被拿掉寄取消，代換符號跟邀請一樣。取消信沒有按鈕（會可能已經刪了）。
  { v: "meeting_update",   label: "mail.meeting_update",   when: "mail.meeting_update.when" },
  { v: "meeting_cancel",   label: "mail.meeting_cancel",   when: "mail.meeting_cancel.when" },
];
export const MEETING_SAMPLE = { name: "Mei Wu", title: "Marketing 週會", when: "2027-03-01 10:00–11:00（Asia/Taipei）", agenda: "海報進度、嘖嘖頁分工", doc: "https://docs.google.com/document/d/…", link: "https://beyondtaiwannpo.com/home/?meeting=9f2c…",
  yes: "Mei Wu、小安", no: "Tina（那天要考試）", pending: "王平" };
export function fillMeeting(text, s) {
  const v = Object.assign({}, MEETING_SAMPLE, s || {});
  // 跟資料庫的 meeting_fill() 一樣（2026-11-25）：議程或會議紀錄沒填，有那個符號的那一行整行拿掉。
  let t = String(text == null ? "" : text);
  for (const k of ["agenda", "doc"]) if (!String(v[k] || "").trim()) t = t.replace(new RegExp(`[^\\n]*\\{${k}\\}[^\\n]*\\n?`, "g"), "");
  return t
    .split("{name}").join(v.name).split("{title}").join(v.title).split("{when}").join(v.when)
    .split("{agenda}").join(v.agenda).split("{doc}").join(v.doc).split("{link}").join(v.link)
    .split("{yes}").join(v.yes).split("{no}").join(v.no).split("{pending}").join(v.pending);
}
export const REQUEST_SAMPLE = { requester: "Mei Wu", title: "C-2 bootcamp 報名倒數", needed_by: "2026-12-01", link: "https://beyondtaiwannpo.com/admin/#requests/9f2c…", reply: "發了，連結在 IG 限動精選。" };
export function fillRequest(text, s) {
  const v = Object.assign({}, REQUEST_SAMPLE, s || {});
  return String(text == null ? "" : text)
    .split("{requester}").join(v.requester).split("{title}").join(v.title).split("{needed_by}").join(v.needed_by)
    .split("{link}").join(v.link).split("{reply}").join(v.reply);
}
// 邀請信預覽用的範例（信裡真的會出現的東西，不跟著後台的語言翻）。
export const INVITE_SAMPLE = { name: "Mei Wu", position: "Director, Curriculum Team", term: "2026-27", link: "https://beyondtaiwannpo.com/app/?invite=bt-a1b2c3d4", sender: "Paul Wang" };
export function fillInvite(text, s) {
  const v = Object.assign({}, INVITE_SAMPLE, s || {});
  return String(text == null ? "" : text)
    .split("{name}").join(v.name).split("{position}").join(v.position).split("{term}").join(v.term)
    .split("{link}").join(v.link).split("{sender}").join(v.sender);
}
const kindOf = v => MAIL_KINDS.find(k => k.v === v) || MAIL_KINDS[0];

// 系統會自己加在每一封信最後面的那一段。**這裡只是把它顯示出來，不能改。**
// 「不要回覆這封信」是必要資訊不是禮貌用語 —— noreply 沒有 MX，
// 按回覆會被退回，而那個人只會覺得沒有人理他。
// ⚠ 這是真的會寄出去的那一段，信是寄給台灣的學生與家長的，所以**不跟著後台的語言翻**。
export function mailTail(kind) {
  return kind === "guardian"
    ? "這封信是告知，不需要回覆或簽名。有任何問題請寄到 main@beyondtaiwannpo.com。\n\nBeyond Taiwan"
    : "不要回覆這封信，這個信箱沒有人看。有問題請寄到 main@beyondtaiwannpo.com。\n\nBeyond Taiwan";
}

// 代換。**跟資料庫那一支 mail_fill() 是同一套規則**，
// 兩邊不一致的話預覽就會騙人 —— 而預覽騙人比沒有預覽糟。
export function fillMail(text, name, title) {
  return String(text == null ? "" : text)
    .split("{姓名}").join(name)
    .split("{活動名稱}").join(title);
}

export function mailListHTML(items, msg) {
  return pageHead(T("mail.title"), "")
    + msgHTML(msg)
    + sectionHTML("", `<ul class="flist">${MAIL_KINDS.map(k => {
      const t = items.find(x => x.kind === k.v);
      return `<li>
        <div class="fhead"><b>${esc(T(k.label))}</b></div>
        <div class="fmeta">${esc(T("mail.whenList", { when: T(k.when) }))}</div>
        <div class="fmeta">${T("mail.subject", { s: esc((t && t.subject) || T("mail.noSubject")) })}</div>
        <div class="fmeta">${T("mail.listMode", { m: T("mail.mode." + ((t && t.lang_mode) || "auto")) })}・${t && t.hero_url ? T("mail.listPhoto") : T("mail.listLogo")}</div>
        <div class="row">
          <button class="btn ghost sm" data-act="mail-edit" data-k="${esc(k.v)}">${T("mail.editThis")}</button>
        </div>
      </li>`;
    }).join("")}</ul>`);
}

// 編輯一封信。**左邊改、右邊就是寄出去的樣子。**
// 這一頁的價值在預覽：代換符號打錯不會壞掉，只會空著，
// 而預覽是唯一會當場讓人看到「我把 {姓名} 打成 {名字} 了」的東西。
// 範例的名字與活動名稱、面試那一段加的連結文字，都是信裡真的會出現的中文，不跟著後台的語言翻。
// prev = { lang: "zh"|"en", w: 600|375 }（預覽看哪一種語言、多寬）。
export function mailEditHTML(kind, t, msg, busy, prev) {
  const k = kindOf(kind);
  const NAME = "陳小安", TITLE = "2027 暑期探索營";
  // 預覽預設照後台現在的語言看（切成英文的人先看英文版），可以再用 chip 換。
  const pv = Object.assign({ lang: lang() === "en" ? "en" : "zh", w: 600 }, prev || {});
  // 2026-11-16：這一封選了只寄一種語言，預覽就固定看那一種。
  const mode = (t && t.lang_mode) || "auto", hero = (t && t.hero_url) || "";
  if (mode === "zh" || mode === "en") pv.lang = mode;
  const subject = t ? t.subject : "";
  const body = t ? t.body : "";
  const subjectEn = (t && t.subject_en) || "", bodyEn = (t && t.body_en) || "";
  const btnZh = (t && t.button_label) || "", btnEn = (t && t.button_label_en) || "";
  const extra = kind === "interview" ? (pv.lang === "en" ? "\n\nPick a time that suits you:\nhttps://cal.com/..." : "\n\n請從這個連結挑一個你方便的時段：\nhttps://cal.com/...") : "";
  // 2027-01-25：個人連結開帳號的那封跟邀請信同一套代換符號（{name} {link}），預覽也用同一個範例。
  const isAccount = kind === "profile_account";
  const isInvite = kind === "invite" || isAccount, isRequest = kind.startsWith("request_"), isMeeting = kind.startsWith("meeting_");
  const fill = s => isInvite ? fillInvite(s) : isRequest ? fillRequest(s) : isMeeting ? fillMeeting(s) : fillMail(s, NAME, TITLE);
  return pageHead(esc(T(k.label)), esc(T("mail.editLede", { when: T(k.when) })), [], { act: "mail-back", label: T("mail.back") })
    + msgHTML(msg)
    // 2026-11-06 自動儲存：六格都在 data-autosave="mail-save" 的容器裡（data-k 是哪一封），停下來就存，沒有「存起來」鈕了。
    + `<div class="cols">` + sectionHTML("", `<div data-autosave="mail-save" data-k="${esc(kind)}"><label><i>${T("mail.subjectLabel")}</i><input id="msub" name="subject" value="${esc(subject)}"></label>
    <label><i>${T("mail.body")}</i><textarea id="mbody" name="body" style="min-height:230px">${esc(body)}</textarea></label>
    <!-- 代換符號的說明放在內文底下（2026-11-23）：以前在「按鈕上的字」那一格底下，可是它講的是主旨與內文。 -->
    <div class="mini" style="margin:-6px 0 14px">
      ${isAccount ? T("mail.varsAccount") : isInvite ? T("mail.varsInvite") : isRequest ? T("mail.varsRequest") : kind === "meeting_summary" ? T("mail.varsSummary") : isMeeting ? T("mail.varsMeeting") : T("mail.vars")}</div>
    <label><i>${T("mail.button")}</i><input id="mbtn" name="button_label" value="${esc(btnZh)}" placeholder="${esc(mailButtonLabel(kind, "zh"))}"></label>
    <details class="fold" data-fold="mail-en"${pv.enOpen ? " open" : ""}><summary><span class="chev" aria-hidden="true"></span><b>${T("mail.enTitle")}</b><span class="mini">${T("mail.enHint")}</span></summary><div class="fold-body">
    <label><i>${T("mail.subjectEn")}</i><input id="msub-en" name="subject_en" value="${esc(subjectEn)}"></label>
    <label><i>${T("mail.bodyEn")}</i><textarea id="mbody-en" name="body_en" style="min-height:180px">${esc(bodyEn)}</textarea></label>
    <label><i>${T("mail.buttonEn")}</i><input id="mbtn-en" name="button_label_en" value="${esc(btnEn)}" placeholder="${esc(mailButtonLabel(kind, "en"))}"></label></div></details>

    <label><i>${T("mail.langMode")}</i><select id="mlang" name="lang_mode">${["auto", "zh", "en", "both"].map(m => `<option value="${m}"${mode === m ? " selected" : ""}>${T("mail.mode." + m)}</option>`).join("")}</select></label>
    <div class="exbox"><i>${T("mail.photo")}</i>
      ${hero ? `<img src="${esc(hero)}" alt="" class="exprev"><button class="btn quiet danger sm" data-act="mail-photo-del" data-k="${esc(kind)}"${busy ? " disabled" : ""}>${T("mail.photoDel")}</button>` : `<span class="fmeta">${T("mail.photoNone")}</span>`}
      <input type="file" id="mphoto" accept="image/*" data-noauto="1" data-k="${esc(kind)}"${busy ? " disabled" : ""}>
    </div>
    <div class="form-foot">
      ${autosaveHint("mail-save")}
    </div></div>`)
    + sectionHTML(T("mail.previewTitle"), `<div class="chips" style="margin-bottom:8px">${mode === "zh" || mode === "en" ? "" : `<button class="chip${pv.lang === "zh" ? " on" : ""}" data-act="mail-prev-lang" data-v="zh">${T("mail.langZh")}</button><button class="chip${pv.lang === "en" ? " on" : ""}" data-act="mail-prev-lang" data-v="en">${T("mail.langEn")}</button><span class="sp"></span>`}<button class="chip${pv.w === 600 ? " on" : ""}" data-act="mail-prev-w" data-v="600">${T("mail.desktop")}</button><button class="chip${pv.w === 375 ? " on" : ""}" data-act="mail-prev-w" data-v="375">${T("mail.phone")}</button></div>
    <iframe class="mailframe" title="${esc(T("mail.previewTitle"))}" style="width:${pv.w}px" srcdoc="${esc(mailHtml({ kind, lang: pv.lang, subject: fill(pv.lang === "en" && subjectEn ? subjectEn : subject), body: fill(pv.lang === "en" && bodyEn ? bodyEn : body) + (pv.lang === "en" ? "" : extra), buttonLabel: pv.lang === "en" ? btnEn : btnZh, buttonUrl: kind in MAIL_SAMPLE_URL ? MAIL_SAMPLE_URL[kind] : "https://beyondtaiwannpo.com/apply/", hero }))}"></iframe>
    <div class="mini" style="margin:6px 0 0">
      ${T("mail.layoutNote")}</div>`) + `</div>`;
}

// 學員或還沒升級的人走到這裡。**不說「你沒有權限」**：他沒有做錯任何事，只是走錯地方。
export function notCadreHTML() {
  return pageHead(T("notCadre.title"), T("notCadre.lede"), [{ label: T("notCadre.back"), href: "../../app/" }]);
}

// err：資料庫真正回的那一句，印在底下小字。開頁會先自己重試一次（main.js 的 retryBoot），第二次才顯示這一頁。
export function downHTML(err) {
  return pageHead(T("down.title"), T("down.lede"), [{ act: "retry", label: T("common.retry") }])
    + (err ? `<div class="mini">${esc(T("down.detail"))}${esc(err)}</div>` : "");
}

// ═══════════════════════════════════════════════════════════════════════
// 信長什麼樣（2026-11-05）：純文字包成 HTML 的版型。**跟資料庫的 mail_html() 同一個形狀**（test/mail-layout.test.mjs 比對記號），
// 這一份只給後台的即時預覽；真的寄出去的是資料庫那一份。
// ═══════════════════════════════════════════════════════════════════════
export const MAIL_BUTTON = {
  invite: { zh: "接受邀請", en: "Accept invitation" }, meeting_invite: { zh: "回覆出席", en: "Reply" }, meeting_reminder: { zh: "回覆出席", en: "Reply" }, meeting_summary: { zh: "看這場會", en: "Open meeting" }, meeting_update: { zh: "回覆出席", en: "Reply" },
  request_new: { zh: "打開需求單", en: "Open request" }, request_done: { zh: "看回覆", en: "Open request" }, request_rejected: { zh: "看說明", en: "Read the note" }, interview: { zh: "挑一個時段", en: "Pick a time" },
  received: { zh: "看我的申請", en: "See my application" },
  profile_account: { zh: "開我的帳號", en: "Set up my account" },
};
export const MAIL_SAMPLE_URL = {
  invite: "https://beyondtaiwannpo.com/app/?invite=bt-a1b2c3d4", meeting_invite: "https://beyondtaiwannpo.com/home/?meeting=9f2c…", meeting_reminder: "https://beyondtaiwannpo.com/home/?meeting=9f2c…", meeting_summary: "https://beyondtaiwannpo.com/home/?meeting=9f2c…", meeting_update: "https://beyondtaiwannpo.com/home/?meeting=9f2c…", meeting_cancel: "",
  request_new: "https://beyondtaiwannpo.com/admin/#requests/9f2c…", request_done: "https://beyondtaiwannpo.com/admin/#request/9f2c…", request_rejected: "https://beyondtaiwannpo.com/admin/#request/9f2c…", interview: "https://cal.com/beyondtaiwan/interview",
  received: "https://beyondtaiwannpo.com/app/",
  profile_account: "https://beyondtaiwannpo.com/app/?invite=bt-a1b2c3d4",
};
export function mailButtonLabel(kind, lang, custom) {
  if (custom && String(custom).trim()) return String(custom).trim();
  const d = MAIL_BUTTON[kind];
  return d ? d[lang === "en" ? "en" : "zh"] : (lang === "en" ? "Open Beyond Taiwan" : "打開 Beyond Taiwan");
}
export function mailHtml(o) {
  const lang = o.lang === "en" ? "en" : "zh", kind = o.kind || "", url = o.buttonUrl || "";
  // 2026-11-16：照片預設沒有（只有 logo），那一封信放了照片才印（o.hero）。
  const hero = String(o.hero || "").trim();
  const label = mailButtonLabel(kind, lang, o.buttonLabel);
  const paras = String(o.body || "").split(/\n\s*\n/).map(p => p.trim()).filter(p => p && !(url && p === url))
    .map(p => `<p style="margin:0 0 14px;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.7;color:#102A86;">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const contact = kind === "guardian"
    ? (lang === "en" ? "This email is for your information; no reply or signature is needed. Questions: main@beyondtaiwannpo.com" : "這封信是告知，不需要回覆或簽名。有任何問題請寄到 main@beyondtaiwannpo.com。")
    : (lang === "en" ? "Please do not reply to this email; nobody reads this mailbox. Questions: main@beyondtaiwannpo.com" : "不要回覆這封信，這個信箱沒有人看。有問題請寄到 main@beyondtaiwannpo.com。");
  return `<!doctype html><html lang="${lang === "en" ? "en" : "zh-Hant"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.subject)}</title>`
    + `<style>@media only screen and (max-width:620px){.bt-wrap{width:100%!important}.bt-pad{padding:20px!important}.bt-btn{display:block!important;width:100%!important;box-sizing:border-box!important}}</style>`
    + `</head><body style="margin:0;padding:0;background:#EDE5D8;">`
    + `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#EDE5D8;"><tr><td align="center" style="padding:24px 12px;">`
    + `<table role="presentation" class="bt-wrap" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;background:#FFFFFF;border-radius:16px;overflow:hidden;">`
    + `<tr><td align="left" style="padding:24px 32px 8px;"><img src="https://beyondtaiwannpo.com/shared/logo.png" width="140" alt="Beyond Taiwan" style="display:block;width:140px;height:auto;border:0;"></td></tr>`
    + (hero ? `<tr><td style="padding:0;"><img src="${esc(hero)}" width="600" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>` : "")
    + `<tr><td class="bt-pad" style="padding:28px 32px 8px;"><h1 style="margin:0 0 16px;font-family:'Barlow Condensed','Arial Narrow',Arial,sans-serif;font-size:30px;line-height:1.15;font-weight:700;color:#102A86;">${esc(o.subject)}</h1>${paras}</td></tr>`
    + (url ? `<tr><td class="bt-pad" align="left" style="padding:8px 32px 28px;"><a class="bt-btn" href="${esc(url)}" style="display:inline-block;background:#FFC46C;color:#102A86;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-size:17px;font-weight:700;line-height:48px;height:48px;padding:0 32px;border-radius:999px;">${esc(label)}</a>`
      + `<p style="margin:12px 0 0;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#6B6B6B;word-break:break-all;">${esc(url)}</p></td></tr>` : "")
    + `<tr><td class="bt-pad" style="padding:20px 32px 28px;border-top:1px solid #C6C6C6;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#6B6B6B;">${contact}<br>Beyond Taiwan · beyondtaiwannpo.com</td></tr>`
    + `</table></td></tr></table></body></html>`;
}

// ═══════════════════════════════════════════════════════════════════════
// 歷史之路（2026-11-06，docs/2026-11-05-BT-歷史之路計畫.md 批 1）
// ═══════════════════════════════════════════════════════════════════════
// 清單加一頁一站。一站 = history_milestones 一列加它底下的照片（history_photos）。
// 這一頁填的是內容（中英標題、一句話、說明、日期、代號）與照片（說明、同意）；狀態三顆按鈕跟 Events 同一套。
// 誰能編只是畫面上藏按鈕，**真正的門在資料庫的 can_edit_history()**。
export const HI_WS = "res:Marketing Team";
// 對外網站（2026-11-27 第二版）：被派進這一格「改」以上的人改得動歷史之路與 BT 島（資料庫 2027-01-23-website-and-forms.sql 同一條）。
export const SITE_WS = "custom:website";
export const HI_MAX = 1600;
export function hiCanEdit(me) { return ["edit", "manage"].includes(wsLevel(me, HI_WS)) || ["edit", "manage"].includes(wsLevel(me, SITE_WS)); }
// 代號：年份加英文標題，小寫、連字號、最多 40 字。中文拼不出東西就回空（畫面會要人自己打）。
export function hiSlug(titleEn, happenedOn) {
  const y = /^(\d{4})/.exec(String(happenedOn || ""));
  const t = String(titleEn || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return [y ? y[1] : "", t].filter(Boolean).join("-").slice(0, 40).replace(/-+$/g, "");
}
export const hiSlugOk = s => /^[a-z0-9-]{2,40}$/.test(String(s || ""));
// 縮圖：最長邊縮到 1600，小的不放大，邊長最少 1。
export function hiFit(w, h, max) {
  const m = max || HI_MAX, big = Math.max(w, h);
  if (big <= m) return { w, h };
  const r = m / big;
  return { w: Math.max(1, Math.round(w * r)), h: Math.max(1, Math.round(h * r)) };
}
// 選檔先擋一次：只收圖、原檔 25 MB 以內（更大的手機瀏覽器解碼會卡死）。縮完一定在 5 MB 以內（bucket 的上限）。
export const hiFileOk = f => !!f && /^image\//.test(String(f.type || "")) && Number(f.size || 0) <= 25 * 1024 * 1024;
export const hiTitle = m => (lang() === "zh" ? (m.title_zh || m.title_en) : (m.title_en || m.title_zh)) || m.slug || "";
// 上下移：回一整串新順序的 id（交給 reorder_milestones）；動不了回 null。
export function hiMove(rows, id, dir) {
  const ids = (rows || []).map(r => r.id);
  const i = ids.indexOf(id); if (i < 0) return null;
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= ids.length) return null;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return ids;
}
// 資料庫回的巢狀欄位 history_photos 整成 photos，站照 sort 排、照片照 sort 排。
export function hiRows(data) {
  return (data || []).map(r => { const { history_photos, ...m } = r; m.photos = [...(history_photos || [])].sort((a, b) => (a.sort || 0) - (b.sort || 0)); return m; })
    .sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.happened_on || "").localeCompare(String(b.happened_on || "")));
}
export const hiNoConsent = m => ((m && m.photos) || []).filter(p => !p.consent).length;
export const hiConsentOk = m => hiNoConsent(m) === 0;
const hiTag = st => `<span class="tag${st === "published" ? " open" : st === "ready" ? " warn" : st === "archived" ? "" : " draft"}">${esc(T("hi.st." + st))}</span>`;
// 清單：每一站一列（日期、標題、狀態、幾張照片、幾張沒勾同意）；能編的人有上下移與「加一站」。
export function historyListHTML(rows, me, msg, busy) {
  const can = hiCanEdit(me);
  const list = rows || [];
  const row = (m, i) => { const n = (m.photos || []).length, nc = hiNoConsent(m);
    return `<li><div class="fhead"><b><a href="#history/${esc(m.id)}" data-act="hi-open" data-id="${esc(m.id)}">${esc(hiTitle(m))}</a></b> ${hiTag(m.status)}</div>
      <div class="fmeta">${esc(m.happened_on || "")}・${n ? esc(T("hi.photos", { n })) : T("hi.noPhotos")}${nc ? `・<span class="hi-warn">${esc(T("hi.noConsentN", { n: nc }))}</span>` : ""}</div>
      ${can ? `<div class="row"><button class="btn ghost sm" data-act="hi-move" data-id="${esc(m.id)}" data-dir="up"${i === 0 || busy ? " disabled" : ""}>↑ ${T("hi.up")}</button><button class="btn ghost sm" data-act="hi-move" data-id="${esc(m.id)}" data-dir="down"${i === list.length - 1 || busy ? " disabled" : ""}>↓ ${T("hi.down")}</button></div>` : ""}</li>`; };
  return pageHead(T("hi.title"), "", can ? [{ act: "hi-new", label: T("hi.new"), primary: true }] : [])
    + msgHTML(msg)
    + (can ? "" : `<div class="note">${T("hi.readonly")}</div>`)
    + sectionHTML("", list.length ? `<ol class="flist hi-list">${list.map(row).join("")}</ol>` : emptyHTML(T("hi.none"), T("hi.noneHint"), can ? { act: "hi-new", label: T("hi.new") } : null));
}
// 一站：m 是那一列（null 是新的一站）；up 是上傳中的 { pct, name }。
// 順序（2026-11-23，跟活動編輯頁同一次重排；Paul：「It doesn't make sense to have going live... in that order」）：
// 這一站的內容 → 照片 → 上線。以前「上線」在最上面，可是「準備好了」要每一張照片都勾了同意才按得下去，而照片在最下面。
// 現在是先填、再放照片勾同意、最後才是上線那幾顆。現在是什麼狀態寫在標題旁邊的標籤，不用捲到最下面才知道。
export function historyEditHTML(m, me, msg, busy, up) {
  const can = hiCanEdit(me), sen = senior(me), dis = busy ? " disabled" : "", ro = can ? "" : " readonly";
  const v = Object.assign({ id: "", slug: "", happened_on: "", title_zh: "", title_en: "", summary_zh: "", summary_en: "", body_zh: "", body_en: "", status: "draft", photos: [] }, m || {});
  const isNew = !v.id, st = v.status, nc = hiNoConsent(v);
  const statusLine = st === "published" ? T("hi.stLine.published") : st === "ready" ? T("hi.stLine.ready") : st === "archived" ? T("hi.stLine.archived") : T("hi.stLine.draft");
  const keys = isNew ? "" : sectionHTML(T("hi.status"), `<div class="note">${statusLine}</div>
      ${nc ? `<div class="msg err" role="status"><span class="msg-k">${T("msg.err")}</span><span>${esc(T("hi.consentBlock", { n: nc }))}</span></div>` : ""}
      <div class="row">
      ${(st === "draft" || st === "archived") && can ? `<button class="btn" data-act="hi-ready" data-id="${esc(v.id)}"${nc || busy ? " disabled" : ""}>${T("hi.ready")}</button>` : ""}
      ${st === "ready" && can ? `<button class="btn ghost" data-act="hi-unready" data-id="${esc(v.id)}"${dis}>${T("hi.unready")}</button>` : ""}
      ${st === "ready" && sen ? `<button class="btn" data-act="hi-publish" data-id="${esc(v.id)}"${dis}>${T("hi.publish")}</button>` : ""}
      ${st === "ready" && !sen ? `<span class="mini">${T("hi.waitSenior")}</span>` : ""}
      ${st === "published" && sen ? `<button class="btn ghost" data-act="hi-unpublish" data-id="${esc(v.id)}"${dis}>${T("hi.unpublish")}</button>` : ""}
      ${st === "published" ? `<a class="btn ghost sm" href="/history/#${esc(v.slug)}" target="_blank" rel="noopener">${T("hi.seePublic")}</a>` : ""}
    </div>`);
  // 2026-11-06 自動儲存：既有的一站八格在 data-autosave="hi-save" 的容器裡，改了就存；新的一站還沒有 id，
  // 留一顆「存起來」鈕（存過才有 id 可以掛照片，那句提示只在這裡）。不能編的人看到的是唯讀，沒有容器。
  const fields = `<div class="two">
      <label><i>${T("hi.titleZh")}</i><input id="hi-tzh" name="title_zh" value="${esc(v.title_zh)}"${ro}${dis}></label>
      <label><i>${T("hi.titleEn")}</i><input id="hi-ten" name="title_en" value="${esc(v.title_en)}"${ro}${dis}></label>
      <label><i>${T("hi.sumZh")}</i><input id="hi-szh" name="summary_zh" value="${esc(v.summary_zh)}"${ro}${dis}></label>
      <label><i>${T("hi.sumEn")}</i><input id="hi-sen" name="summary_en" value="${esc(v.summary_en)}"${ro}${dis}></label>
      <label class="wide"><i>${T("hi.bodyZh")}</i><textarea id="hi-bzh" name="body_zh" style="min-height:120px"${ro}${dis}>${esc(v.body_zh)}</textarea></label>
      <label class="wide"><i>${T("hi.bodyEn")}</i><textarea id="hi-ben" name="body_en" style="min-height:120px"${ro}${dis}>${esc(v.body_en)}</textarea></label>
      <label><i>${T("hi.date")}</i><input id="hi-date" name="happened_on" type="date" value="${esc(v.happened_on)}"${ro}${dis}><span class="mini">${T("hi.dateNote")}</span></label>
      <label><i>${T("hi.slug")}</i><input id="hi-slug" name="slug" value="${esc(v.slug)}" placeholder="2023-first-bootcamp" autocomplete="off"${ro}${dis}><span class="mini">${T("hi.slugNote")}</span></label>
    </div>
    ${can ? `<div class="form-foot">${isNew ? `<button class="btn" data-act="hi-save" data-id=""${dis}>${busy ? T("common.saving") : T("common.save")}</button><span class="mini">${T("hi.saveFirst")}</span>` : autosaveHint("hi-save")}</div>` : ""}`;
  const content = sectionHTML(T("hi.content"), can && !isNew ? `<div data-autosave="hi-save" data-id="${esc(v.id)}">${fields}</div>` : fields);
  // 照片說明兩格也是改了就存（data-autosave="hi-ph-save"，data-id 是那張照片）。同意勾選本來就是勾了就送（main.js 接 change），
  // 標 data-noauto 讓自動儲存不再送第二次。刪掉這張留鈕。
  const photoCard = p => `<li class="hi-photo">
      <img src="${esc(p.url)}" alt="" loading="lazy">
      <div class="hi-photo-f"${can ? ` data-autosave="hi-ph-save" data-id="${esc(p.id)}"` : ""}>
        <label><i>${T("hi.capZh")}</i><input id="hi-ph-czh-${esc(p.id)}" name="caption_zh" value="${esc(p.caption_zh || "")}"${ro}${dis}></label>
        <label><i>${T("hi.capEn")}</i><input id="hi-ph-cen-${esc(p.id)}" name="caption_en" value="${esc(p.caption_en || "")}"${ro}${dis}></label>
        <label class="check"><input type="checkbox" data-act="hi-ph-consent" data-noauto="1" data-id="${esc(p.id)}"${p.consent ? " checked" : ""}${can ? "" : " disabled"}${dis}><span>${T("hi.consent")}</span></label>
        ${can ? `<div class="row">${autosaveHint("hi-ph-save")}<button class="btn quiet danger sm" data-act="hi-ph-del" data-id="${esc(p.id)}"${dis}>${T("hi.delPhoto")}</button></div>` : ""}
      </div></li>`;
  const photos = isNew ? "" : sectionHTML(`${T("hi.photosSec")}<span class="hint">${(v.photos || []).length}</span>`, `<div class="note">${T("hi.photoNote")}</div>
      ${(v.photos || []).length ? `<ul class="hi-photos">${v.photos.map(photoCard).join("")}</ul>` : ""}
      ${can ? (up ? `<div class="hi-up"><progress value="${esc(String(up.pct || 0))}" max="100"></progress> <span class="mini">${esc(up.n > 1 ? T("hi.uploadingN", { name: up.name || "", i: up.i || 1, n: up.n }) : T("hi.uploading", { name: up.name || "" }))}</span></div>`
        : `<label class="hi-upload"><i>${T("hi.upload")}</i><input type="file" id="hi-file" accept="image/*" multiple data-id="${esc(v.id)}"${dis}></label>`) : ""}`);
  return pageHead(isNew ? T("hi.newTitle") : `${esc(hiTitle(v))} ${hiTag(st)}`, isNew ? "" : `${esc(v.happened_on || "")}・${esc(v.slug)}`, [], { act: "hi-back", label: T("hi.back") })
    + msgHTML(msg) + content + photos + keys;
}

// ── BT 島上的貼文（2026-11-17）──────────────────────────────────────
// 誰貼得了哪座島：那個 team 的工作區「改」以上、Marketing「管」、senior；聚會所（team 空）只有後兩種。跟資料庫 can_edit_island_post(team) 同一條。
export function ipCanEdit(me, team) { return wsLevel(me, HI_WS) === "manage" || ["edit", "manage"].includes(wsLevel(me, SITE_WS)) || (!!team && ["edit", "manage"].includes(wsLevel(me, "res:" + team))); }
export const ipCanEditAny = (me, programs) => wsLevel(me, HI_WS) === "manage" || ["edit", "manage"].includes(wsLevel(me, SITE_WS)) || (programs || []).some(p => p.team && ipCanEdit(me, p.team));
export const ipProgram = (programs, id) => (programs || []).find(p => p.id === id) || null;
export const ipProgramLabel = (pr) => pr ? (lang() === "en" ? `${pr.island_en} · ${pr.name_en}` : `${pr.island_zh} · ${pr.name_zh}`) : "";
const ipTag = st => `<span class="tag${st === "published" ? " open" : st === "archived" ? "" : " draft"}">${esc(T("ip.st." + st))}</span>`;
export const ipTitle = r => (lang() === "en" ? (r.caption_en || r.caption_zh) : (r.caption_zh || r.caption_en)) || r.url || "";
// 清單：照哪一棟分段，每一則一列（一句話、狀態、日期、有沒有圖）。
export function islandListHTML(rows, me, msg, busy, programs) {
  const can = ipCanEditAny(me, programs); const list = rows || [];
  const groups = []; for (const r of list) { let g = groups.find(x => x.program === r.program); if (!g) { g = { program: r.program, pr: ipProgram(programs, r.program), rows: [] }; groups.push(g); } g.rows.push(r); }
  const row = r => `<li><div class="fhead"><b><a href="#island/${esc(r.id)}" data-act="ip-open" data-id="${esc(r.id)}">${esc(ipTitle(r))}</a></b> ${ipTag(r.status)}${r.image_url ? `<img class="ip-thumb" src="${esc(r.image_url)}" alt="" loading="lazy">` : ""}</div>
      <div class="fmeta">${esc(r.posted_on || "")}・${esc(T("ip.kind." + (r.kind || "post")))}${r.image_url && !r.consent ? `・<span class="hi-warn">${esc(T("ip.consentBlock"))}</span>` : ""}</div></li>`;
  return pageHead(T("ip.title"), "", can ? [{ act: "ip-new", label: T("ip.new"), primary: true }] : [])
    + msgHTML(msg)
    + (can ? "" : `<div class="note">${T("ip.readonly")}</div>`)
    + (list.length ? groups.map(g => sectionHTML(esc(ipProgramLabel(g.pr) || g.program), `<ol class="flist">${g.rows.map(row).join("")}</ol>`)).join("")
                   : sectionHTML("", emptyHTML(T("ip.none"), T("ip.noneHint"), can ? { act: "ip-new", label: T("ip.new") } : null)));
}
// 一則：r 是那一列（null 是新的）；programs 是可以掛的那幾棟；up 是上傳中的 { pct, name }。
// 順序（2026-11-23，跟活動編輯頁同一次重排）：這一則的內容 → 圖 → 放上島。以前「放上島」在最上面，
// 可是有圖的話要先勾同意才按得下去，而圖在最下面。狀態寫在標題旁邊的標籤。
export function islandEditHTML(r, me, msg, busy, programs, up) {
  const v = Object.assign({ id: "", program: "", team: "", url: "", kind: "post", caption_zh: "", caption_en: "", posted_on: "", image_url: "", consent: false, status: "draft" }, r || {});
  const isNew = !v.id, st = v.status;
  const can = isNew ? ipCanEditAny(me, programs) : ipCanEdit(me, v.team);
  const dis = busy ? " disabled" : "", ro = can ? "" : " readonly";
  const needConsent = !!v.image_url && !v.consent;
  const statusLine = st === "published" ? T("ip.stLine.published") : st === "archived" ? T("ip.stLine.archived") : T("ip.stLine.draft");
  const keys = isNew ? "" : sectionHTML(T("ip.status"), `<div class="note">${statusLine}</div>
      ${needConsent ? `<div class="msg err" role="status"><span class="msg-k">${T("msg.err")}</span><span>${esc(T("ip.consentBlock"))}</span></div>` : ""}
      <div class="row">
      ${st !== "published" && can ? `<button class="btn" data-act="ip-publish" data-id="${esc(v.id)}"${needConsent || busy ? " disabled" : ""}>${T("ip.publish")}</button>` : ""}
      ${st === "published" && can ? `<button class="btn ghost" data-act="ip-unpublish" data-id="${esc(v.id)}"${dis}>${T("ip.unpublish")}</button>` : ""}
      ${st === "published" ? `<a class="btn ghost sm" href="/island/#${esc((ipProgram(programs, v.program) || {}).teamId || "")}" target="_blank" rel="noopener">${T("ip.seePublic")}</a>` : ""}
      ${can ? `<button class="btn quiet danger sm" data-act="ip-del" data-id="${esc(v.id)}"${dis}>${T("ip.delete")}</button>` : ""}
    </div>`);
  // 只列他貼得了的那幾棟（新的一則）；既有的一則列全部但換到貼不了的那一棟資料庫會擋。
  const opts = (programs || []).filter(pr => isNew ? ipCanEdit(me, pr.team) : true)
    .map(pr => `<option value="${esc(pr.id)}" data-team="${esc(pr.team)}"${pr.id === v.program ? " selected" : ""}>${esc(ipProgramLabel(pr))}</option>`).join("");
  const fields = `<div class="two">
      <label class="wide"><i>${T("ip.program")}</i><select id="ip-program" name="program"${can ? "" : " disabled"}${dis}><option value="">${T("ip.programPick")}</option>${opts}</select></label>
      <label class="wide"><i>${T("ip.url")}</i><input id="ip-url" name="url" value="${esc(v.url)}" placeholder="https://www.instagram.com/beyondtaiwan/p/…/" autocomplete="off"${ro}${dis}></label>
      <label><i>${T("ip.kind")}</i><select id="ip-kind" name="kind"${can ? "" : " disabled"}${dis}>${["post", "reel", "link"].map(k => `<option value="${k}"${k === v.kind ? " selected" : ""}>${esc(T("ip.kind." + k))}</option>`).join("")}</select></label>
      <label><i>${T("ip.date")}</i><input id="ip-date" name="posted_on" type="date" value="${esc(v.posted_on || "")}"${ro}${dis}></label>
      <label><i>${T("ip.capZh")}</i><input id="ip-czh" name="caption_zh" value="${esc(v.caption_zh)}"${ro}${dis}></label>
      <label><i>${T("ip.capEn")}</i><input id="ip-cen" name="caption_en" value="${esc(v.caption_en)}"${ro}${dis}></label>
    </div>
    ${can ? `<div class="form-foot">${isNew ? `<button class="btn" data-act="ip-save" data-id=""${dis}>${busy ? T("common.saving") : T("common.save")}</button><span class="mini">${T("ip.saveFirst")}</span>` : autosaveHint("ip-save")}</div>` : ""}`;
  const content = sectionHTML(T("ip.content"), can && !isNew ? `<div data-autosave="ip-save" data-id="${esc(v.id)}">${fields}</div>` : fields);
  const image = isNew ? "" : sectionHTML(T("ip.imageSec"), `<div class="note">${T("ip.imageNote")}</div>
      ${v.image_url ? `<ul class="hi-photos"><li class="hi-photo"><img src="${esc(v.image_url)}" alt="" loading="lazy"><div class="hi-photo-f">
        <label class="check"><input type="checkbox" data-act="ip-consent" data-noauto="1" data-id="${esc(v.id)}"${v.consent ? " checked" : ""}${can ? "" : " disabled"}${dis}><span>${T("ip.consent")}</span></label>
        ${can ? `<div class="row"><button class="btn quiet danger sm" data-act="ip-img-del" data-id="${esc(v.id)}"${dis}>${T("ip.delImage")}</button></div>` : ""}</div></li></ul>` : ""}
      ${can ? (up ? `<div class="hi-up"><progress value="${esc(String(up.pct || 0))}" max="100"></progress> <span class="mini">${esc(T("ip.uploading", { name: up.name || "" }))}</span></div>`
        : `<label class="hi-upload"><i>${T("ip.upload")}</i><input type="file" id="ip-file" accept="image/*" data-id="${esc(v.id)}"${dis}></label>`) : ""}`);
  return pageHead(isNew ? T("ip.newTitle") : `${esc(ipTitle(v))} ${ipTag(st)}`, isNew ? "" : esc(ipProgramLabel(ipProgram(programs, v.program)) || v.program), [], { act: "ip-back", label: T("ip.back") })
    + msgHTML(msg) + content + image + keys;
}

// ── BT 島：島、在做的事、協作線（2026-11-17）──────────────────────────
export const IM_GROUNDS = ["grass", "lawn", "patch", "tiles", "grid", "paving", "checker", "brick"];
export const IM_SCENERIES = ["", "playground", "plaza", "classroom", "school", "garden", "studio", "square"];
export const IM_KINDS = ["hall", "tent", "booth", "desk", "home", "post", "pier", "tower", "airport", "camp", "school", "studio", "stage"];
export const IM_COLOURS = ["orange", "teal", "navy", "yellow", "sand", "cream", "grey"];
export const imName = t => (lang() === "en" ? (t.name_en || t.name_zh) : (t.name_zh || t.name_en)) || t.id;
export const imCanEdit = (me, team) => ipCanEdit(me, team.workspace || "");
const imOpts = (list, cur, label) => list.map(v => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label ? label(v) : (v || "—"))}</option>`).join("");
// 清單：八座島一列（名字、一句話、幾棟）；底下一段協作線（只有 Marketing 管與 senior 改得了）。
export function islandMapListHTML(map, me, msg, busy) {
  const teams = (map && map.teams) || [], programs = (map && map.programs) || [], conns = (map && map.connections) || [];
  const canConn = ipCanEdit(me, ""), dis = busy ? " disabled" : "";
  const row = t => `<li><div class="fhead"><b><a href="#island-map/${esc(t.id)}" data-act="im-open" data-id="${esc(t.id)}">${esc(imName(t))}</a></b> <span class="tag">${esc(T("im.programs", { n: programs.filter(p => p.team_id === t.id).length }))}</span></div>
      <div class="fmeta">${esc(lang() === "en" ? (t.tagline_en || t.tagline_zh) : (t.tagline_zh || t.tagline_en))}</div></li>`;
  const byId = id => teams.find(t => t.id === id);
  const connRow = c => `<li><div class="fhead"><b>${esc(byId(c.a) ? imName(byId(c.a)) : c.a)} ↔ ${esc(byId(c.b) ? imName(byId(c.b)) : c.b)}</b></div>
      ${canConn ? `<div class="two" data-autosave="im-conn-save" data-id="${esc(c.id)}">
        <label><i>${T("im.whyZh")}</i><input name="why_zh" value="${esc(c.why_zh || "")}"${dis}></label>
        <label><i>${T("im.whyEn")}</i><input name="why_en" value="${esc(c.why_en || "")}"${dis}></label>
        <div class="row">${autosaveHint("im-conn-save")}<button class="btn quiet danger sm" data-act="im-conn-del" data-id="${esc(c.id)}"${dis}>${T("im.delConn")}</button></div></div>`
      : `<div class="fmeta">${esc(lang() === "en" ? (c.why_en || c.why_zh) : (c.why_zh || c.why_en))}</div>`}</li>`;
  const addConn = canConn ? `<div class="two"><label><i>${T("im.a")}</i><select id="im-conn-a"${dis}>${imOpts(teams.map(t => t.id), "", id => imName(byId(id)))}</select></label>
      <label><i>${T("im.b")}</i><select id="im-conn-b"${dis}>${imOpts(teams.map(t => t.id), teams[1] ? teams[1].id : "", id => imName(byId(id)))}</select></label>
      <label><i>${T("im.whyZh")}</i><input id="im-conn-zh"${dis}></label><label><i>${T("im.whyEn")}</i><input id="im-conn-en"${dis}></label>
      <div class="row"><button class="btn" data-act="im-conn-add"${dis}>${T("im.addConn")}</button></div></div>` : "";
  return pageHead(T("im.title"), "", [{ href: "#island", label: T("ip.title") }])
    + msgHTML(msg)
    + sectionHTML("", teams.length ? `<ol class="flist">${teams.map(row).join("")}</ol>` : emptyHTML(T("im.notFound"), ""))
    + sectionHTML(T("im.connections"), `${conns.length ? `<ul class="flist">${conns.map(connRow).join("")}</ul>` : ""}${addConn}`);
}
// 一座島：字與樣子（自動儲存）、島上每一棟（每一棟一個自動儲存的框）、加一棟。
export function islandTeamEditHTML(t, programs, me, msg, busy) {
  const can = imCanEdit(me, t), dis = busy ? " disabled" : "", ro = can ? "" : " readonly", sel = can ? "" : " disabled";
  const f = (k) => esc(t[k] || "");
  const island = `<div class="two">
      <label><i>${T("im.nameZh")}</i><input name="name_zh" value="${f("name_zh")}"${ro}${dis}></label>
      <label><i>${T("im.nameEn")}</i><input name="name_en" value="${f("name_en")}"${ro}${dis}></label>
      <label><i>${T("im.tagZh")}</i><input name="tagline_zh" value="${f("tagline_zh")}"${ro}${dis}></label>
      <label><i>${T("im.tagEn")}</i><input name="tagline_en" value="${f("tagline_en")}"${ro}${dis}></label>
      <label class="wide"><i>${T("im.aboutZh")}</i><textarea name="about_zh" style="min-height:90px"${ro}${dis}>${f("about_zh")}</textarea></label>
      <label class="wide"><i>${T("im.aboutEn")}</i><textarea name="about_en" style="min-height:90px"${ro}${dis}>${f("about_en")}</textarea></label>
    </div>`;
  const look = t.sea ? "" : `<div class="two">
      <label><i>${T("im.colour")}</i><select name="colour"${sel}${dis}>${imOpts(IM_COLOURS, t.colour)}</select></label>
      <label><i>${T("im.ground")}</i><select name="ground"${sel}${dis}>${imOpts(IM_GROUNDS, t.ground)}</select></label>
      <label><i>${T("im.scenery")}</i><select name="scenery"${sel}${dis}>${imOpts(IM_SCENERIES, t.scenery || "")}</select></label>
      <label><i>${T("im.trees")}</i><input name="trees" type="number" min="0" max="20" value="${esc(String(t.trees == null ? 10 : t.trees))}"${ro}${dis}></label>
    </div>`;
  const prog = p => `<li><div class="two"${can ? ` data-autosave="im-prog-save" data-id="${esc(p.id)}"` : ""}>
      <label><i>${T("im.slug")}</i><input value="${esc(p.id)}" readonly disabled></label>
      <label><i>${T("im.kind")}</i><select name="kind"${sel}${dis}>${imOpts(IM_KINDS, p.kind)}</select></label>
      <label><i>${T("im.nameZh")}</i><input name="name_zh" value="${esc(p.name_zh || "")}"${ro}${dis}></label>
      <label><i>${T("im.nameEn")}</i><input name="name_en" value="${esc(p.name_en || "")}"${ro}${dis}></label>
      <label><i>${T("im.lineZh")}</i><input name="line_zh" value="${esc(p.line_zh || "")}"${ro}${dis}></label>
      <label><i>${T("im.lineEn")}</i><input name="line_en" value="${esc(p.line_en || "")}"${ro}${dis}></label>
      <label class="wide"><i>${T("im.detailZh")}</i><textarea name="detail_zh"${ro}${dis}>${esc(p.detail_zh || "")}</textarea></label>
      <label class="wide"><i>${T("im.detailEn")}</i><textarea name="detail_en"${ro}${dis}>${esc(p.detail_en || "")}</textarea></label>
      <label><i>${T("im.link")}</i><input name="link" value="${esc(p.link || "")}" placeholder="../programs/"${ro}${dis}></label>
      <label><i>${T("im.sort")}</i><input name="sort" type="number" value="${esc(String(p.sort == null ? 100 : p.sort))}"${ro}${dis}></label>
      ${can ? `<div class="row">${autosaveHint("im-prog-save")}<button class="btn quiet danger sm" data-act="im-prog-del" data-id="${esc(p.id)}"${programs.length <= 1 || busy ? " disabled" : ""}>${T("im.delBuilding")}</button></div>` : ""}
    </div></li>`;
  const add = can ? `<div class="two"><label><i>${T("im.slug")}</i><input id="im-new-slug" placeholder="mock-interview" autocomplete="off"${dis}></label>
      <label><i>${T("im.kind")}</i><select id="im-new-kind"${dis}>${imOpts(IM_KINDS, "hall")}</select></label>
      <label><i>${T("im.nameZh")}</i><input id="im-new-zh"${dis}></label><label><i>${T("im.nameEn")}</i><input id="im-new-en"${dis}></label>
      <div class="row"><button class="btn" data-act="im-prog-add" data-id="${esc(t.id)}"${dis}>${T("im.addBuilding")}</button></div></div>` : "";
  return pageHead(esc(imName(t)), esc(lang() === "en" ? (t.tagline_en || t.tagline_zh) : (t.tagline_zh || t.tagline_en)), [], { act: "im-back", label: T("im.back") })
    + msgHTML(msg) + (can ? "" : `<div class="note">${T("im.readonly")}</div>`)
    + sectionHTML(T("im.island"), can ? `<div data-autosave="im-team-save" data-id="${esc(t.id)}">${island}${look}<div class="form-foot">${autosaveHint("im-team-save")}</div></div>` : island + look)
    + sectionHTML(T("im.buildings"), `<div class="note">${T("im.buildingNote")}</div><ul class="flist">${programs.map(prog).join("")}</ul>${add}`)
    + `<div class="row"><a class="btn ghost sm" href="/island/#${esc(t.id)}" target="_blank" rel="noopener">${T("im.seePublic")}</a></div>`;
}

// ── 網站上的活動（2026-11-13，Paul：「website 應該有一頁看現在有哪些活動在跑」）──────────────
// 三段：正在網站上的（published，還沒結束）、等上架的（ready）、草稿。每一列兩顆：看對外那一頁、到活動頁改。
// 純函式分段（test/site-events.test.mjs）：結束了的 published 不算「在網站上跑」，放最後一段。
export function siteEventGroups(rows, now) {
  const t = (now || new Date()).getTime();
  const over = e => !!(e.ends_at || e.starts_at) && new Date(e.ends_at || e.starts_at).getTime() < t;
  const g = { live: [], ready: [], draft: [], past: [] };
  for (const e of rows || []) {
    if (e.status === "published") (over(e) ? g.past : g.live).push(e);
    else if (e.status === "ready") g.ready.push(e);
    else g.draft.push(e);
  }
  g.past.reverse();
  return g;
}
// 一筆活動「什麼時候」那一句（純函式，test/programmes-admin.test.mjs）：有日期印日期；沒有日期但填了通常在幾月印「通常 8 月」；
// 只勾了多數年份都會辦印那幾個字；三樣都沒有才是「還沒定日期」。2026-12-31-programmes.sql 之後計畫可以沒有日期。
const SE_MONTH_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function siteEventWhen(e) {
  if (e && e.starts_at) {
    try { return new Date(e.starts_at).toLocaleDateString(lang() === "zh" ? "zh-TW" : "en-GB", { day: "numeric", month: "short", year: "numeric" }); }
    catch (x) { return String(e.starts_at).slice(0, 10); }
  }
  const m = e ? Number(e.usual_month) : NaN;
  if (e && e.usual_month != null && e.usual_month !== "" && Number.isInteger(m) && m >= 1 && m <= 12) return T("se.usualIn", { m, name: SE_MONTH_EN[m - 1] });
  return e && e.recurring === true ? T("se.recurring") : T("se.noDate");
}
export function siteEventsHTML(rows, msg) {
  const g = siteEventGroups(rows);
  const name = e => (lang() === "zh" ? (e.title_zh || e.title_en) : (e.title_en || e.title_zh)) || e.slug;
  const when = siteEventWhen;
  const row = e => `<li><div class="fhead"><b>${esc(name(e))}</b>${e.team ? `<span class="tag">${esc(String(e.team).replace(/\s*Team$/i, ""))}</span>` : ""}</div>
    <div class="fmeta">${esc(when(e))}${e.place ? "・" + esc(e.place) : ""}</div>
    <div class="row">${e.status === "published" ? `<a class="btn quiet sm" href="${esc(withLang("/events/#" + e.slug))}" target="_blank" rel="noopener">${esc(T("se.view"))}</a>` : ""}
      <a class="btn quiet sm" href="${esc(withLang("/admin/#events/" + encodeURIComponent(e.slug)))}">${esc(T("se.edit"))}</a></div></li>`;
  const block = (k, list) => sectionHTML(T("se." + k) + ` <span class="mini">${list.length}</span>`,
    list.length ? `<ul class="flist">${list.map(row).join("")}</ul>` : `<div class="mini">${esc(T("se." + k + "None"))}</div>`);
  return pageHead(T("se.title"), "", [{ href: withLang("/events/"), label: T("se.open") }])
    + msgHTML(msg) + block("live", g.live) + block("ready", g.ready) + block("draft", g.draft) + (g.past.length ? block("past", g.past) : "");
}
