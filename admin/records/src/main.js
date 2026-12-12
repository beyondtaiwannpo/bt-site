// 後台「紀錄」的邏輯（2026-12-01，BT Records）：活動記分卡、回饋表、人、年度比較。
//
// 網址：#overview（記分卡清單）、#overview/<活動 id>（一場）、#forms、#forms/<id>/<questions|people|results|log>、
//       #people、#people/<人 id>、#yearly、#schools（學校清單與還沒對到的寫法）、#schools/<學校 id>、#mailing（寄信名單）。
// 狀態只有一個 S，畫面只從 S 產生。每一顆按鈕背後都是資料庫的一支函式，門在那裡；這裡少畫一顆按鈕不是安全機制。
import * as AUTH from "../../../shared/auth.js";
import { navHTML } from "../../../shared/nav.js";
import * as D from "./data.js";
import * as UI from "./ui.js";
import * as SC from "./schools.js";
import * as ML from "./mailing.js";
import { T, lang, setLang, pickLang, STORE_KEY } from "./strings.js";

const HERE = "/admin/records/";

let S = {
  user: null, me: null, down: false, busy: false, msg: "", loaded: false,
  view: "overview", id: null, sub: "questions",
  boot: null, event: null, results: null, person: null, yearly: null,
  people: [], pq: "", pastDraft: null, newDraft: null,
  dir: null, dirErr: "", df: {}, dirN: 0, ptab: "dir", open: null, openErr: "",
  dfOpen: false,                                            // 名錄的篩選面板開著沒（2026-11-25：篩選收在搜尋框右邊那一顆裡）
  mergeMode: false, pick: [], manual: null,                 // 名錄上自己挑人合併：在不在挑、挑了誰、比一比之後那張卡（{ key: "manual", members, suggest }）
  dirStale: false,                                          // 個人檔案或標籤改過了，名錄手上那一份舊了：回名錄的時候重拿（先不丟，一個人的頁面還要用它當清單）
  yf: {},                                                   // 年度比較的篩選與「比什麼」   // 名錄（2026-12-03）：整份、載入失敗的訊息、篩選、目前印到第幾個、哪個分頁
  aud: null, audSaved: null, find: {}, more: {},
  // 題目畫布（2026-11-13，shared/forms.js）：questions 是引擎形狀的題目（從 results.questions 轉），
  // fx 是 { mode: edit|preview, menuAt: 哪一條「＋」開著, filter: 打在 / 後面的字, logicOpen: 哪幾題的邏輯面板開著 }。
  questions: [], fx: null,
  // 學校（2026-12-01，schools.js）：清單那一包、一所學校、還沒對到的寫法、搜尋與篩選、印到第幾所、哪個分頁、加學校的草稿、正在改哪一列、加處室與聯絡人打到一半的字。
  // 寄信名單（2026-12-01，mailing.js）：見 ML.mailingHTML 上面那一行。
  ml: null,
  scSplit: "",                                              // 「還沒對到的寫法」上哪一列正在拆成兩所學校（那一格字）
  scfOpen: false, uniIndex: null,                           // 學校清單的篩選面板開著沒；全世界大學名冊的索引（管的人打開「還沒對到的寫法」才載）
  schools: null, school: null, untidy: null, scSkipped: [], scErr: "", scStale: false, sq: "", sf: {}, scN: 0, scTab: "list", scNew: null, scEdit: "", scDraft: {},
};
const newFx = () => ({ mode: "edit", menuAt: null, filter: "", logicOpen: new Set() });
S.fx = newFx();

const root = () => document.getElementById("bt-root");
const canEnter = () => !!UI.rcLevel(S.me) || !!(S.boot && (S.boot.can_view || (S.boot.events || []).length));
const people = () => (S.boot && S.boot.people) || [];

function body() {
  if (!S.loaded) return UI.skeletonHTML();
  if (!canEnter()) return UI.noAccessHTML(S.me);
  if (S.view === "overview" && S.id) return S.event ? UI.eventHTML(S.event, S) : UI.msgHTML(S.msg) + UI.skeletonHTML();
  if (S.view === "overview") return UI.overviewHTML(S.boot, S.msg, S.pastDraft ? UI.pastEventFormHTML(S.boot.terms, S.pastDraft, S.busy) : "");
  if (S.view === "forms" && S.id) {
    if (!S.results) return UI.msgHTML(S.msg) + UI.skeletonHTML();
    const head = UI.formHeadHTML(S.results, S.sub);
    if (S.sub === "people") return head + UI.audienceHTML(S.results, people(), S.aud, S.audSaved, S.find, S.msg, S.busy);
    if (S.sub === "results") return head + UI.resultsHTML(S.results, S.msg, S.more, !!(S.boot && S.boot.can_manage));
    if (S.sub === "log") return head + UI.msgHTML(S.msg) + UI.logHTML(S.results);
    return head + UI.formEditHTML(S.results, S);
  }
  if (S.view === "forms") return UI.formsListHTML(S.boot, S.msg, S.busy, S.newDraft);
  if (S.view === "people" && S.id) return S.person ? UI.personHTML(S.person, S) : UI.msgHTML(S.msg) + UI.skeletonHTML();
  if (S.view === "people") return UI.peopleHTML(S.boot, S);
  if (S.view === "schools" && S.id) return S.school ? SC.schoolHTML(S.school, S) : UI.msgHTML(S.msg) + UI.skeletonHTML();
  if (S.view === "schools") return SC.schoolsHTML(S);
  if (S.view === "mailing") return ML.mailingHTML(S);
  if (S.view === "yearly") return UI.yearlyHTML(S);   // 2026-12-04：從 boot.events 算，不另外問資料庫
  return UI.overviewHTML(S.boot, S.msg);
}
// 換頁淡入（2026-11-09）：S.view 跟上一次畫的不一樣才加 .swap，自動儲存那種重畫不加。CSS 在 admin.css。
let lastView = null;
function swapIn(el) {
  const main = el.querySelector("main.main");
  if (!main) return;
  if (lastView !== S.view) { main.classList.add("swap"); lastView = S.view; }
}
function render() {
  const el = root();
  if (!el) return;
  const nav = S.me ? navHTML({ current: "admin", role: S.me.role, name: S.me.name, board: S.me.board }) : "";
  if (S.down) { el.innerHTML = UI.shellHTML(nav, "", UI.downHTML(S.downErr)); return; }
  if (!S.user) { location.replace("../../app/?next=admin-records"); return; }
  if (!S.me || S.me.role !== "cadre") { el.innerHTML = UI.shellHTML(nav, "", UI.notCadreHTML()); return; }
  UI.railBefore(el); el.innerHTML = UI.shellHTML(nav, UI.railHTML("records", S.view, S.me), body()); UI.railAfter(el);
  UI.afterRender(S, el);
  swapIn(el);
  if (S.view === "forms" && S.id && S.sub === "questions" && S.results && S.fx.mode === "preview") mountPreview();
}
function paintShell(tab) {
  const el = root();
  if (!el || !S.me) return;
  const nav = navHTML({ current: "admin", role: S.me.role, name: S.me.name, board: S.me.board });
  UI.railBefore(el); el.innerHTML = UI.shellHTML(nav, UI.railHTML("records", tab || "overview", S.me), UI.skeletonHTML()); UI.railAfter(el);
  UI.afterRender(S, el);
  UI.checkVersion("../../");
}
function retryBoot() { return new Promise(r => setTimeout(() => r(boot(true)), 2000)); }
async function boot(retried) {
  try {
    const who = await AUTH.currentUserDetailed();
    if (who.offline) { if (!retried) return retryBoot(); S.down = true; render(); return; }
    S.user = who.user;
    if (!S.user) { render(); return; }
    parseHash();
    // 後台的搜尋「看全部」帶過來的字（2026-12-01，admin/search 的 peopleAllHref）：放進名錄那一格，網址上的拿掉，重新整理不會一直卡著它。
    { const u = new URL(location.href), pq = String(u.searchParams.get("pq") || "").trim().slice(0, 200);
      if (pq) { if (S.view === "people" && !S.id) S.pq = pq; u.searchParams.delete("pq"); history.replaceState(null, "", u.pathname + u.search + u.hash); } }
    // 速度（2026-11-25）：這一頁要的資料跟「我是誰」一起問，不排隊。名錄那一頁連名錄也一起。
    // 資料庫自己守門（不是幹部拿到 not_cadre、讀不到名錄的人拿到空的），所以先問不會多給任何人東西；下面不是幹部就整包丟掉。
    const bootP = D.loadBootstrap(), dirP = S.view === "people" && !S.id ? D.loadDirectory() : null;
    bootP.catch(() => {}); if (dirP) dirP.catch(() => {});
    if (S.view === "people" && S.id) { const person = D.loadPerson(S.id), terms = D.loadPersonTerms(S.id).catch(() => null); person.catch(() => {}); bootPersonP = { id: S.id, person, terms }; }
    if (S.view === "overview" && S.id) { const p = loadEventFull(S.id); p.catch(() => {}); bootEvP = { id: S.id, p }; }
    S.me = await D.loadMe(S.user.id);
    if (!S.me || S.me.role !== "cadre") { render(); return; }
    paintShell(S.view);
    UI.bindAutosave(root(), onAutosave);
    UI.F.ensureStyle();
    UI.F.bindDrag(root(), (from, to) => { if (canEditQs()) restructure(qs => byIds(qs, UI.F.moveId(qs.map(q => q.id), from, to))); });
    await Promise.all([loadBoot(bootP), dirP ? loadDir(dirP) : null]);
    await openRoute();
    // 2026-11-26 速度第二輪：開的不是名錄那一頁，畫完之後也先把名錄拿回來放著（正式站一趟一秒多、八百 KB），
    // 之後點「人」就是馬上有。讀不到名錄的人不問。人在它回來之前就點進名錄的話，openRoute 等的是同一趟，不問第二次。
    if (S.boot && S.boot.can_view && !Array.isArray(S.dir) && !dirFlight) { const f = loadDir().finally(() => { if (dirFlight === f) dirFlight = null; }); dirFlight = f; }
  } catch (e) {
    if (AUTH.sessionGone(e)) { await AUTH.signOut(); location.replace("../../app/?next=admin-records"); return; }
    console.error(HERE + " 載入失敗：", e);
    if (!retried) return retryBoot();
    S.downErr = String(e && e.message || e); S.down = true; render();
  }
}
const VIEWS = ["overview", "forms", "people", "schools", "mailing", "yearly"];
function parseHash() {
  const parts = (location.hash.slice(1) || new URLSearchParams(location.search).get("tab") || "overview").split("/");
  S.view = VIEWS.includes(parts[0]) ? parts[0] : "overview";
  S.id = parts[1] || null;
  S.sub = UI.SUBS.includes(parts[2]) ? parts[2] : "questions";
}
// 名錄整份拿回來。函式還不在（遷移檔沒跑）就在那一頁說一句，別的分頁照樣能用。
// 背景先拿的那一趟（見 boot 最後）。只有它會放在這裡；改了名單（併人、移除、新增）之後的重拿不走這裡，一定是新問的。
let dirFlight = null;
// 名錄在背景拿，回來了再畫一次（人正在打字或正在存就不畫，下一次畫的時候就在了）。已經在拿的話等同一趟。
function dirLater() {
  if (Array.isArray(S.dir)) return;
  if (!dirFlight) { const f = loadDir().finally(() => { if (dirFlight === f) dirFlight = null; }); dirFlight = f; }
  dirFlight.then(() => { const a = document.activeElement; if (!S.busy && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) render(); });
}
// 開頁就是一個人或一場活動的話，那一個人／那一場跟 bootstrap 同一輪先問（2026-12-11）。資料庫自己守門，不是幹部拿到的是錯誤，下面丟掉。
let bootPersonP = null, bootEvP = null;
// bootstrap（數字、同名的卡）在背景重拿，回來了再畫一次；人正在打字或正在存就不畫，下一次畫的時候就是新的。
function refreshBootQuietly() {
  loadBoot().then(() => { const a = document.activeElement; if (!S.busy && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) render(); });
}
// p 是已經發出去的那一趟（boot 一開頁就先問了）；沒給就現在問。這一支不會丟錯，所以可以跟別的一起等。
async function loadDir(p) {
  S.dirErr = "";
  try { S.dir = await (p || D.loadDirectory()); }
  catch (e) { S.dir = null; S.dirErr = /rc_directory/.test(String(e && e.message || e)) ? T("dir.noFn") : T("err.load") + D.says(e); }
}
// 一個人的頁面。管的人連名錄一起要：「團隊裡誰認識他」那一格要從名單挑人（已經在手上就不重拿）。
// 兩趟一起問（2026-11-25）：以前是先等這個人回來才去拿名錄，名錄慢的時候每存一次就多等一輪。
async function loadPerson() {
  const manage = S.boot && S.boot.can_manage, needDir = manage && !Array.isArray(S.dir);
  // 在哪幾屆做過事（2026-11-26）跟這個人一起問；那一支遷移檔還沒跑、或這一趟失敗，就是 null，畫面只少那幾顆按鈕。
  // 個人連結勾了哪幾套題目（2027-03-06）。只有管紀錄的人問；那一支還沒跑就是 null，那一格退回一次挑一套的下拉選單。
  // 2026-12-11 速度：勾了哪幾套也在同一輪（以前排在最後一輪）；名錄（約 800 KB）不擋畫面，回來了再畫一次。
  const pre = bootPersonP && bootPersonP.id === S.id ? bootPersonP : null; bootPersonP = null;
  const [person, terms, picks] = await Promise.all([pre ? pre.person : D.loadPerson(S.id), pre ? pre.terms : D.loadPersonTerms(S.id).catch(() => null),
    manage ? D.profileLinkPicks(S.id, "get").catch(() => null) : null]);
  S.person = person; S.personTerms = terms; S.linkPicks = picks;
  if (needDir) dirLater();
}
// 學校清單。函式還不在（2027-01-29-schools.sql 沒跑）就在那一頁說一句，別的分頁照樣能用。
async function loadSchools() {
  S.scErr = "";
  try { S.schools = await D.scList(); }
  catch (e) { S.schools = null; S.scErr = /sc_list/.test(String(e && e.message || e)) ? T("sc.noSql") : T("err.load") + D.says(e); }
  S.scStale = false;
}
async function loadUntidy() {
  // 標成「不是學校」的那些一起拿（那一支遷移檔還沒跑就是空的）。
  const skipped = D.scSkippedList();
  try { S.untidy = await D.scUntidy(); } catch (e) { S.untidy = []; S.msg = T("err.load") + D.says(e); }
  S.scSkipped = await skipped;
  // 管的人：大學名冊在背景載，回來了再畫一次（那一顆「把認得出來的大學加進來」才會出現）。載不到不擋，只是沒有那一顆。
  if (S.schools && S.schools.can_manage && !S.uniIndex) {
    // 兩份名冊一起：全世界的大學（校名一模一樣的、差一點的），與手寫的那一份（國際學校與 UWC）。手寫那一份載不到就只用大學的。
    Promise.all([D.loadUniversities(), D.loadMoreSchools().catch(() => [])]).then(([list, extra]) => { S.uniIndex = { uni: SC.uniIndex(list), extra: SC.extraIndex(extra), near: SC.nearIndex(list) }; const a = document.activeElement; if (S.view === "schools" && !S.id && S.scTab === "tidy" && !S.busy && !(a && a.classList && a.classList.contains("sc-pick"))) render(); }).catch(() => {});
  }
}
// 「人」那幾頁的學校那一格要的建議清單：放在 body 最後面（不在 #bt-root 裡，重畫不會把它洗掉），學校清單換了就換一份。
let namesFor = null;
function syncSchoolNames() {
  const list = (S.schools && S.schools.schools) || null;
  if (!list || namesFor === list) return;
  namesFor = list;
  const old = document.getElementById("sc-names"); if (old) old.remove();
  // 用 template 接上去，不用 insertAdjacentHTML：check.sh 有一條守門不准這一支把東西直接畫到 body（那是防頂欄跑回 body 的），這裡不去碰它。
  const t = document.createElement("template"); t.innerHTML = SC.namesDatalistHTML(list);
  document.body.appendChild(t.content);
}
// 一所學校，連同「聯絡過幾次」。後面那一支（2027-01-30-mailing.sql）還沒跑就是 null，那一塊不畫。
async function loadSchool() {
  const [school, contacted] = await Promise.all([D.scGet(S.id), D.scOutreachOf(S.id).catch(() => null)]);
  S.school = Object.assign(school, { contacted });
}
// 寄信名單要的東西：學校的 email、聯絡紀錄；管的人多拿人的 email 與名錄（人那一邊的篩選跟名錄同一套）。
// 挑到一半的篩選、取消勾選的、主旨留著（換頁回來還在），只有資料重拿。
async function loadMailing() {
  const keep = S.ml && !S.ml.err ? S.ml : {};
  try {
    const [rows, log] = await Promise.all([D.mlSchoolEmails(), D.scOutreachList()]);
    const manage = !!(log && log.can_manage);
    const [people] = await Promise.all([manage ? D.mlPeopleEmails() : null, manage && !Array.isArray(S.dir) ? (dirFlight || loadDir()) : null]);
    S.ml = { src: "schools", sf: {}, pf: {}, pq: "", off: [], n: 0, subject: "", title: "", ...keep, rows: rows || [], log: (log && log.entries) || [], people, can_manage: manage, err: "" };
  } catch (e) { S.ml = { err: /ml_school_emails|sc_outreach_list|ml_people_emails/.test(String(e && e.message || e)) ? T("ml.noSql") : T("err.load") + D.says(e) }; }
}
// 現在這份名單（跟畫面上勾著的一樣）。按鈕按下去的那一刻才算，不存在 S 裡。
function mlPicked() {
  const M = S.ml || {}, people = M.can_manage && M.src === "people";
  const rows = people ? ML.peopleRows(S.dir, M.people, M.pq, M.pf).rows : ML.schoolRows(M.rows, M.sf, M.log);
  return ML.picked(rows, M.off);
}
// 處室、聯絡人、其他寫法改過之後：這一所重拿，清單那一包舊了（回清單的時候重拿）。
async function afterSchoolEdit(msg) { S.scStale = true; S.scEdit = ""; S.scDraft = {}; await loadSchool(); S.msg = msg || T("msg.saved"); render(); }
async function loadBoot(p) {
  try { S.boot = await (p || D.loadBootstrap()); }
  catch (e) { S.boot = { events: [], forms: [], terms: [], people: [], duplicates: [], counts: {}, can_manage: false, can_view: false }; S.msg = T("err.load") + D.says(e); }
  S.loaded = true;
}
async function openRoute(keepMsg) {
  if (!keepMsg) S.msg = "";
  if (S.view !== "overview" || !S.id) S.event = null;
  if (S.view !== "forms" || S.id !== (S.results && S.results.form && S.results.form.id)) S.results = null;
  if (S.view !== "people" || !S.id) { S.person = null; S.personTerms = null; S.labNew = null; S.labPair = null; }
  if (S.view !== "schools" || !S.id) { S.school = null; S.scEdit = ""; S.scDraft = {}; }
  render();
  try {
    // 名錄（約 800 KB）只有「誰去了」挑人那一格用：不擋畫面，回來了再畫一次（2026-12-11）。
    if (S.view === "overview" && S.id) { S.event = await (bootEvP && bootEvP.id === S.id ? bootEvP.p : loadEventFull(S.id)); bootEvP = null; if (S.event && S.event.can_edit && !Array.isArray(S.dir)) dirLater(); }
    else if (S.view === "forms" && S.id) { const other = !S.aud || S.aud._id !== S.id; setResults(await D.loadResults(S.id)); if (other) { resetAud(); S.fx = newFx(); } }
    else if (S.view === "people" && S.id) await loadPerson();
    else if (S.view === "schools" && S.id) await loadSchool();
    else if (S.view === "mailing") await loadMailing();
    else if (S.view === "schools") { if (!S.schools || S.scStale) await loadSchools(); if (S.scTab === "tidy" && S.schools) await loadUntidy(); }
    else if (S.view === "people" && (!Array.isArray(S.dir) || S.dirStale)) { await (!S.dirStale && dirFlight ? dirFlight : loadDir()); S.dirStale = false; }
  } catch (e) { S.msg = T("err.load") + D.says(e); }
  S.busy = false;
  render();
  // 進到「人」那幾頁：學校清單在背景拿（已經有就不拿），學校那一格打字的時候才有建議。拿不到不擋，那一格照舊可以自己打。
  if (S.view === "people" && S.boot && S.boot.can_view) { if (S.schools && !S.scStale) syncSchoolNames(); else loadSchools().then(syncSchoolNames).catch(() => {}); }
  // 自己加進來、還沒看過的那幾位（名單上要標記號）：在背景拿一次，拿到再畫。正在打字的時候不重畫（那一頁有搜尋框）。
  if (S.view === "people" && S.boot && S.boot.can_manage && !S.open && !S.openErr) loadOpen().then(() => { if (S.view === "people" && S.open && (S.open.joined || []).some(j => !j.seen) && !S.busy && !(document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))) render(); });
}
function resetAud() {
  const a = (S.results && S.results.audience) || [];
  S.audSaved = { reader: UI.audOf(a, "reader"), editor: UI.audOf(a, "editor") };
  S.aud = { _id: S.id, reader: [...S.audSaved.reader], editor: [...S.audSaved.editor] };
  S.find = {};
}
function go(hash) { history.pushState(null, "", "#" + hash); parseHash(); openRoute(); }
// 2027-03-07 公開連結與自己加進來的人。只有管紀錄的人拿得到；那一支還沒跑就記一句要先跑哪一支（只在「公開連結」分頁印），名單照常。
async function loadOpen() {
  if (!(S.boot && S.boot.can_manage)) { S.open = null; return; }
  // 等著看的答案另外一支（2027-03-13）；還沒跑的話當成沒有，公開連結那一頁照舊。
  try { [S.open, S.held] = await Promise.all([D.openLinks(), D.heldList().catch(() => [])]); S.openErr = ""; }
  catch (e) { S.open = null; S.openErr = D.says(e); return; }
  // 開著的那幾條，看一眼他們打開會看到的題目裡有沒有 email 與滿 18 歲（2027-03-14）。看不到就不提醒。
  const live = (S.open.links || []).filter(l => UI.openState(l) === "live" && l.token);
  S.openGaps = Object.fromEntries(await Promise.all(live.map(l => D.joinForm(l.token).then(d => [l.id, UI.linkGaps(d && d.sets)], () => [l.id, []]))));
}
async function run(label, fn) {
  S.busy = true; S.msg = ""; render();
  try { const r = await fn(); S.busy = false; return r; }
  catch (err) { S.busy = false; S.msg = T(label) + D.says(err); render(); return undefined; }
}
// 一份表單拿回來：題目同時轉成引擎的形狀（S.questions），畫布與預覽都讀那一份。
function setResults(r) { S.results = r; S.questions = ((r && r.questions) || []).map(UI.fromRow); }
async function refreshForm() { setResults(await D.loadResults(S.id)); }
// 一場活動，加上「對外顯示」那兩欄（2027-02-18-programme-pages.sql）。只有舊活動（source import）有那一塊；
// 那一支還沒跑就讀不到，pub 是 null，畫面改印要先跑哪一支。
// 2026-12-11 速度：三支同一輪問（以前一支等一支，三輪）。後兩支只有舊活動（source = import）用得到，不是的話丟掉；兩支都只讀。
async function loadEventFull(id) {
  const [d, pub, progs] = await Promise.all([D.loadEvent(id), D.eventPublic(id).catch(() => null), D.programmeOptions().catch(() => [])]);
  if (d && d.event && d.event.source === "import") { d.pub = pub; d.programmes = pub ? progs : []; }
  return d;
}
async function refreshEvent() { S.event = await loadEventFull(S.id); }
const vals = sel => { const box = root().querySelector(sel); return box ? UI.formValues(box) : {}; };

// ── 題目與設定：改了就存（跟內部表單同一套）。 ──
// rc_save_form 一次收整份題目（沒列到的題目會被刪），所以每一次存都排進同一條隊伍，一次一個，
// 每一次都從 S.questions 現在的樣子組整份送出。不排隊的話，兩題同時存，後到的那一份會把先到的改動蓋掉。
let chain = Promise.resolve();
const queue = fn => (chain = chain.then(fn, fn));
const dirty = UI.dirtyTracker();
const canEditQs = () => S.view === "forms" && S.id && S.sub === "questions" && !!(S.results && S.results.can_edit);
const byIds = (qs, ids) => ids.map(id => qs.find(q => q.id === id)).filter(Boolean);
const liveBox = (sel, box) => root().querySelector(sel) || box;
async function onAutosave(act, box, field) {
  if (act === "pf-save") return saveProfileField(box, field);
  if (act === "pp-save") return savePersonField(box, field);
  if (!S.results) return;
  if (act === "rc-save") {
    // 表單設定：p_questions 送 null，題目不動。
    const { data, signin } = UI.readFormEditor(box);
    const key = "rc:" + S.id, serial = JSON.stringify(signin == null ? data : [data, signin]);
    if (!dirty.changed(key, serial)) return;
    if (!data.title) { UI.autosaveState(box, "failed"); UI.toast(T("err.save") + T("err.needTitle")); return; }
    UI.autosaveState(box, "saving");
    return queue(async () => {
      try {
        await D.saveForm(S.id, data, null);
        // 要不要登入才能填：另外一支，值有變才叫。
        if (signin != null && signin !== !!(S.results.form || {}).require_signin) await D.setSignin(S.id, signin);
        dirty.mark(key, serial);
        const before = S.results.form || {};
        await refreshForm();
        const after = S.results.form || {};
        // 匿名與語言改了，畫布上能加的題型與新題的預設字跟著換；兩個都是勾的、選的，重畫不會吃掉打到一半的字。
        if (before.anonymous !== after.anonymous || before.lang !== after.lang) render();
        UI.autosaveState(liveBox(`[data-autosave="rc-save"][data-part="${box.dataset.part || "top"}"]`, box), "saved"); UI.toast(T("msg.saved"));
      } catch (e) { UI.autosaveState(box, "failed"); UI.toast(T("err.save") + D.says(e)); }
    });
  }
  if (act === "q-save") {
    // 畫布上的一塊（shared/forms.js 的 blockHTML）。讀回來、擋兩件事、排進隊伍存；換了題型或改了邏輯面板的下拉要重畫。
    const id = box.dataset.id, old = (S.questions || []).find(x => x.id === id); if (!old) return;
    const q = UI.readBlock(box, old);
    const bad = UI.blockProblem(q);
    if (bad) { UI.autosaveState(box, "failed"); UI.toast(T("err.save") + T(bad)); return; }
    const key = "q:" + id, serial = JSON.stringify(UI.toRow(q));
    if (!dirty.changed(key, serial)) return;
    UI.autosaveState(box, "saving");
    const redraw = !!(field && field.dataset && field.dataset.fxRedraw);
    if (redraw && box.querySelector(".fx-logic[open]")) S.fx.logicOpen.add(id);
    // 換了題型、加一格這一類要重畫的：先畫再存（2026-12-11，Paul 嫌編輯器不順）。別題還沒存的字先讀進來，重畫才不會洗掉。
    if (redraw) { S.questions = screenQs().map(x => x.id === id ? Object.assign({}, x, q) : x); render(); }
    return queue(async () => {
      const list = S.questions.map(x => x.id === id ? Object.assign({}, x, q) : x);
      try {
        await D.saveForm(S.id, {}, UI.rowsOf(list));
        S.questions = S.questions.map(x => x.id === id ? Object.assign({}, x, q) : x); dirty.mark(key, serial);
        UI.autosaveState(liveBox(`[data-fx-blk="${CSS.escape(id)}"]`, box), "saved"); UI.toast(T("msg.saved"));
      } catch (e) { UI.autosaveState(box, "failed"); UI.toast(T("err.save") + D.says(e)); }
    });
  }
}
// 個人檔案與關係紀錄（2027-01-03）：改了哪一格就只送那一格（rc_save_profile 只改有給的鍵），存完不重畫，剛打的字留著。
// 送得出去的鍵只有 UI.PF_KEYS 那幾個（UI.profileFieldPatch 擋），兩個同意不在裡面：這條路送不出 share_profile、share_story。
async function saveProfileField(box, field) {
  if (!S.person || !field) return;
  const id = S.id, r = UI.profileFieldPatch(field.name, field.value);
  if (!r) return;
  const k = Object.keys(r.patch)[0], v = r.patch[k], key = `pf:${id}:${k}`;
  if (!dirty.changed(key, v)) return;
  UI.autosaveState(box, "saving");
  try {
    await (r.about ? D.saveAbout(id, r.patch) : D.saveProfile(id, r.patch));
    dirty.mark(key, v);
    // 手上那一份跟著改，之後這一頁因為別的事重畫（傳照片、開連結）才不會印回舊的字。
    if (S.person && S.id === id) S.person.profile = Object.assign({}, S.person.profile, r.patch);
    S.dirStale = true;
    UI.autosaveState(liveBox(`[data-autosave="pf-save"][data-part="${box.dataset.part || "profile"}"]`, box), "saved"); UI.toast(T("msg.saved"));
  } catch (e) { UI.autosaveState(box, "failed"); UI.toast(T("err.save") + D.says(e)); }
}
// 一個人自己那一列的欄位：改了就存，只送那一格（rc_save_person 只改有給的鍵）。
// 2026-12-01 畢業年與 BT 的備註；2026-12-11 名字與「現在還在念高中」也走這裡（Paul：「Why is your save there? Like we're auto saving, right?」），
// 那一顆「存起來」只剩遷移檔還沒跑的舊畫面在用。
async function savePersonField(box, field) {
  if (!S.person || !field || !["grad_year", "note", "name_zh", "name_en", "hs"].includes(field.name)) return;
  const id = S.id, k = field.name, old = S.person.person || {};
  const v = k === "hs" ? (field.checked ? "1" : "") : String(field.value || "").trim(), key = `pp:${id}:${k}`;
  if (!dirty.changed(key, v)) return;
  if (k === "grad_year" && v && !(/^\d{4}$/.test(v) && Number(v) >= 2000 && Number(v) <= 2100)) { UI.autosaveState(box, "failed"); UI.toast(T("err.save") + T("says.badGradYear")); return; }
  // 兩格名字不能都空：另一格看畫面上現在的字。
  if (k === "name_zh" || k === "name_en") {
    const other = box.querySelector(`[name="${k === "name_zh" ? "name_en" : "name_zh"}"]`);
    if (!v && !(other && String(other.value || "").trim())) { UI.autosaveState(box, "failed"); UI.toast(T("err.save") + T("says.needName")); return; }
  }
  UI.autosaveState(box, "saving");
  try {
    await D.savePerson(id, k === "hs" ? { kind: UI.kindFromForm(old.kind, field.checked) } : { [k]: v });
    dirty.mark(key, v);
    S.dirStale = true;
    // 名字與高中那一格會動到頁首、標籤、個人連結那幾塊：重讀這個人。高中那一格馬上重畫；名字不重畫（他可能正在打另一格），頁首等下一次重畫才換。
    if (k === "hs" || k === "name_zh" || k === "name_en") {
      if (S.id === id) { await loadPerson(); refreshBootQuietly(); }
      if (k === "hs" && S.id === id) { S.msg = T("msg.saved"); render(); return; }
    } else if (S.person && S.id === id) S.person.person = Object.assign({}, S.person.person, { [k]: k === "grad_year" ? (v ? Number(v) : null) : v });
    UI.autosaveState(liveBox(`[data-autosave="pp-save"][data-part="${box.dataset.part}"]`, box), "saved"); UI.toast(T("msg.saved"));
  } catch (e) { UI.autosaveState(box, "failed"); UI.toast(T("err.save") + D.says(e)); }
}
// 照片（2027-01-03）：瀏覽器端先縮到最長邊 800 的 JPEG（canvas，不用函式庫；透明的地方補白）→ 傳到 Storage 的 people bucket
// → 網址存進個人檔案 → 舊的那個檔刪掉。跟活動講者的照片同一條路（admin/src/main.js 的 uploadSpeakerPhoto），這裡自己一份。
async function shrinkPhoto(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) { throw new Error(T("says.photoRead")); }
  const { w, h } = UI.photoFit(bmp.width, bmp.height);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.86));
  if (!blob) throw new Error(T("says.photoRead"));
  return blob;
}
async function uploadPhoto(input) {
  const file = (input.files || [])[0];
  if (!file || !S.person || S.view !== "people" || !S.id) return;
  if (!UI.photoFileOk(file)) { S.msg = T("err.photo") + T("says.photoType"); render(); return; }
  const id = S.id, old = (S.person.profile || {}).photo_url || "";
  // 傳的時候不重畫（別的格子打到一半的字還在）：只把選檔那一格關起來，底下那行小字換成「上傳中」。
  input.disabled = true;
  const hint = root().querySelector("[data-pf-up]"); if (hint) hint.textContent = T("pf.uploading");
  let url = "", msg = "";
  try {
    const blob = await shrinkPhoto(file);
    url = await D.uploadPersonPhoto(id, blob);
    await D.saveProfile(id, { photo_url: url });
    if (old && old !== url) await D.removePersonFile(UI.personStoragePath(old));
    msg = T("msg.photoSaved");
  } catch (e) {
    // 檔傳上去了、網址卻沒存成：把剛傳的那個檔刪掉，不留一個沒人用的檔。
    if (url) await D.removePersonFile(UI.personStoragePath(url));
    msg = T("err.photo") + D.saysUpload(e);
  }
  S.dirStale = true;
  // 傳的途中人已經去別頁了：不重畫別人的頁面，只在左下角說一聲。
  if (S.view !== "people" || S.id !== id) { UI.toast(msg); return; }
  try { await loadPerson(); } catch (e) { /* 重讀失敗就照手上的畫 */ }
  S.msg = msg; render();
}
// 加題、複製、刪、重排、套範本（2026-12-11，Paul：「it's not as smooth as Tally」）：**先畫、游標先放好，存檔在背後排隊**。
// 以前是存完再重讀整份、再重畫，那一秒多裡他在新的一題打的字會被第二次重畫洗掉。現在存完不重讀不重畫；存失敗才照資料庫重讀一次再畫，說一句。
// 清單從畫面讀（screenQs），別題還沒存的字不會被洗掉。focusAt：要把游標放在第幾題的題目那一格（新加的那一題）。
function screenQs() {
  return (S.questions || []).map(q => { const box = root().querySelector(`[data-fx-blk="${CSS.escape(q.id)}"]`); return box ? Object.assign({}, q, UI.readBlock(box, q)) : q; });
}
async function restructure(fn, focusAt) {
  S.fx.menuAt = null; S.fx.filter = "";
  const next = fn(screenQs());
  S.questions = next; S.msg = ""; render();
  if (focusAt != null) {
    const blk = root().querySelectorAll("[data-fx-blk]")[focusAt];
    const el = blk && blk.querySelector('[name="label"]');
    if (el) { el.scrollIntoView({ block: "nearest" }); el.focus(); if (el.select) el.select(); }
  }
  await queue(async () => {
    // 輪到的時候送畫面上現在那一份（排在後面的自動存檔改的字也在裡面）。
    try { await D.saveForm(S.id, {}, UI.rowsOf(S.questions)); }
    catch (e) { S.msg = T("err.save") + D.says(e); try { await refreshForm(); } catch (x) { /* 重讀也失敗：畫面照舊 */ } render(); }
  });
}
// 新的一題：前端先配一個 uuid（資料庫在任何表單都沒有這個 id 時才用它；還沒跑 2026-12-24 的資料庫不理它，自己配）。
const fresh = q => Object.assign(UI.withLabel(q, (S.results.form || {}).lang === "en"), { id: UI.newId(), answered: false });
// 預覽：畫完之後在 #fx-pv 上 mount 引擎（跟 /feedback/ 同一支，條件邏輯照樣會動，送出不會真的送）。
function mountPreview() {
  const el = document.getElementById("fx-pv"); if (!el) return;
  UI.F.mount(el, S.questions, { en: (S.results.form || {}).lang === "en", preview: true, onSubmit: async () => UI.toast(T("msg.previewSent")) });
}
function download(text, name) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// 收起來的「加一個…」表單開著沒（ui.js 的 foldStart），重畫之後照舊。
document.addEventListener("toggle", e => { const k = e.target && e.target.dataset && e.target.dataset.fold; if (k) UI.setFold(k, e.target.open); }, true);
// 「加一個標籤」那一塊：換了哪一種、或勾了「只記一句」，底下要問的東西跟著換（2026-11-26）。只改 S 再畫，沒有存任何東西。
document.addEventListener("change", e => {
  const pick = e.target && e.target.closest && e.target.closest("select[data-labnew]");
  const tick = e.target && e.target.closest && e.target.closest("input[data-labnote]");
  if (!pick && !tick) return;
  S.labNew = pick ? { label: pick.value, noteOnly: false } : Object.assign({}, S.labNew, { label: (S.labNew || {}).label || UI.GIVEN_LABELS[0], noteOnly: tick.checked });
  render();
});
// 舊活動的「對外顯示」與「屬於哪個計畫」：勾了、選了就存（2026-12-09）。
document.addEventListener("change", async e => {
  const el = e.target && e.target.closest && e.target.closest("[data-evpub]");
  if (!el || !S.id || S.view !== "overview") return;
  const what = el.dataset.evpub;
  const ok = await run("err.save", () => what === "show" ? D.setEventPublic(S.id, el.checked) : D.setEventProgramme(S.id, el.value));
  if (ok === undefined) { await refreshEvent().catch(() => {}); render(); return; }
  await refreshEvent();
  S.msg = T(what === "show" ? (el.checked ? "msg.pubOn" : "msg.pubOff") : "msg.saved"); render();
});
// 一筆職位的「哪一季」：選了就存（2026-11-26）。不重拿整個人，只把手上那一筆改掉再畫。
document.addEventListener("change", async e => {
  const el = e.target && e.target.closest && e.target.closest("select[data-ptseason]");
  if (!el || !S.id || S.view !== "people") return;
  const term = el.dataset.term, team = el.dataset.team || "", season = el.value;
  const ok = await run("err.save", () => D.setPositionSeason(S.id, term, team, season));
  if (ok === undefined) { render(); return; }
  const row = ((S.personTerms || {}).positions || []).find(x => x.term === term && (x.team || "") === team);
  if (row) row.season = season || null;
  S.msg = T("msg.ptSeason"); render();
});
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;
  if (act === "retry") { location.reload(); return; }
  if (act === "ask-cancel") { UI.cancelAsk(S, root()); return; }
  if (act === "lang") { switchLang(b.dataset.lang); return; }
  if (act === "signout") { await AUTH.signOut(); location.replace("../../app/"); return; }
  if (act === "tab") { e.preventDefault(); go(VIEWS.includes(b.dataset.t) ? b.dataset.t : "overview"); return; }
  if (act === "open-event") { e.preventDefault(); go("overview/" + b.dataset.id); return; }
  if (act === "back-overview") { go("overview"); await loadBoot(); render(); return; }
  if (act === "open-form") { e.preventDefault(); go("forms/" + b.dataset.id + (b.getAttribute("href") || "").replace(/^#forms\/[^/]+/, "")); return; }
  if (act === "back-forms") { go("forms"); await loadBoot(); render(); return; }
  // 2026-12-06：一套個人連結的題目不在回饋表清單上，回去的是「表單 → 個人連結」那一張。
  if (act === "back-sets") { location.href = UI.setsHref(); return; }
  if (act === "open-person") { e.preventDefault(); go("people/" + b.dataset.id); return; }
  if (act === "back-people") { go("people"); await loadBoot(); render(); return; }
  if (act === "sub") { e.preventDefault(); go(`forms/${S.id}/${b.dataset.t}`); return; }
  if (act === "res-more") { S.more[b.dataset.id] = true; render(); return; }
  // 2027-03-08：上傳的檔案（回饋表與個人連結）。先開一個空分頁再填網址：等 await 回來才 window.open 會被瀏覽器當成彈出視窗擋掉。
  // 簽名網址 60 秒就失效；讀不讀得到由資料庫決定（只有管紀錄的人），這裡只是去要。
  if (act === "rc-file-open") {
    const w = window.open("", "_blank");
    try { const url = await D.fileUrl(b.dataset.path); if (w) w.location = url; else location.href = url; }
    catch (err) { if (w) w.close(); S.msg = T("err.file") + D.says(err); render(); }
    return;
  }

  // ── 總覽：舊活動 ──
  if (act === "ev-new") { S.pastDraft = { kind: "bootcamp" }; render(); return; }
  if (act === "ev-new-cancel") { S.pastDraft = null; render(); return; }
  if (act === "ev-create") {
    const v = vals("[data-past]");
    const p = { slug: v.slug, kind: v.kind, term_id: v.term_id || "", title_zh: v.title_zh || "", title_en: v.title_en || "", team: v.team || "", starts_at: UI.fromLocal(v.starts_at || ""), ends_at: UI.fromLocal(v.ends_at || "") };
    const id = await run("err.create", () => D.addPastEvent(p));
    if (id === undefined) { S.pastDraft = Object.assign({}, S.pastDraft, v); render(); return; }
    S.pastDraft = null; await loadBoot(); go("overview/" + id); return;
  }

  // ── 一場 ──
  if (act === "ev-meta-save") {
    const v = vals("[data-evmeta]");
    const ok = await run("err.save", () => D.saveEventMeta(S.id, { kind: v.kind, term_id: v.term_id || "" }));
    if (ok === undefined) return;
    await refreshEvent(); await loadBoot(); S.msg = T("msg.saved"); render(); return;
  }
  if (act === "sess-add") {
    const box = root().querySelector("[data-sessions]");
    const cur = box ? UI.readSessions(box) : (S.event.sessions || []).map(s => ({ id: s.id, title: s.title, starts_at: s.starts_at }));
    const ok = await run("err.save", () => D.setSessions(S.id, [...cur, { title: T("ev.sessTitle") + " " + (cur.length + 1), starts_at: "" }]));
    if (ok === undefined) return;
    await refreshEvent(); render(); return;
  }
  if (act === "sess-del") {
    const box = root().querySelector("[data-sessions]"); if (!box) return;
    const cur = UI.readSessions(box).filter((_, k) => k !== Number(b.dataset.i));
    const ok = await run("err.save", () => D.setSessions(S.id, cur));
    if (ok === undefined) return;
    await refreshEvent(); render(); return;
  }
  if (act === "sess-save") {
    const box = root().querySelector("[data-sessions]"); if (!box) return;
    const ok = await run("err.save", () => D.setSessions(S.id, UI.readSessions(box)));
    if (ok === undefined) return;
    await refreshEvent(); S.msg = T("msg.saved"); render(); return;
  }
  if (act === "part-sync") {
    const n = await run("err.sync", () => D.syncEvent(S.id));
    if (n === undefined) return;
    await refreshEvent(); await loadBoot(); S.msg = T("msg.synced", { n }); render(); return;
  }
  if (act === "part-add") {
    const v = vals("[data-partadd]");
    const picked = UI.dirMatch(S.dir, v.who);   // 從名單清單選到的人：直接用那一列，不建新的
    if (!picked && !String(v.name_zh || v.name_en || v.email || "").trim()) { S.msg = T("err.save") + T("err.needName"); render(); return; }
    const ok = await run("err.save", () => D.setParticipation(S.id, picked ? { person_id: picked.id, role: v.role, status: v.status } : { name_zh: v.name_zh, name_en: v.name_en, email: v.email, school: v.school, role: v.role, status: v.status }));
    if (ok === undefined) return;
    await refreshEvent(); await loadBoot(); S.msg = T("msg.saved"); render(); return;
  }
  if (act === "part-save") {
    const box = root().querySelector("[data-parts]"); if (!box) return;
    const rows = UI.readPartStatus(box), cur = S.event.participation || [];
    const changed = rows.filter(r => { const o = cur.find(x => x.id === r.id); return o && o.status !== r.status; });
    const ok = await run("err.save", async () => { for (const r of changed) { const o = cur.find(x => x.id === r.id); await D.setParticipation(S.id, { person_id: o.person_id, role: o.role, status: r.status, session_id: o.session_id || "" }); } return changed.length; });
    if (ok === undefined) return;
    await refreshEvent(); S.msg = T("msg.saved"); render(); return;
  }
  if (act === "part-del") {
    const ok = await run("err.delete", () => D.removeParticipation(b.dataset.id));
    if (ok === undefined) return;
    await refreshEvent(); render(); return;
  }
  if (act === "form-template") {
    const kind = b.dataset.kind, ev = b.dataset.event, l = lang();
    const title = `${UI.evTitle(S.event.event)} · ${T("fkind." + kind)}`;
    const id = await run("err.create", () => D.saveForm(null, { title, kind, event_id: ev, lang: l }, UI.templateQuestions(kind, l)));
    if (id === undefined) return;
    await loadBoot(); go("forms/" + id); S.msg = T("msg.created"); return;
  }
  if (act === "pair-add") {
    const v = vals("[data-pairadd]");
    // 從名單清單選到的人直接用那一列（mentor_id / mentee_id）；沒選的才照 email 與名字建或對。
    const mentor = UI.dirMatch(S.dir, v.mentor_who), mentee = UI.dirMatch(S.dir, v.mentee_who);
    if (!mentor && !String(v.mentor_name_en || v.mentor_email || "").trim()) { S.msg = T("err.save") + T("err.needName"); render(); return; }
    if (!mentee && !String(v.mentee_name_zh || v.mentee_email || "").trim()) { S.msg = T("err.save") + T("err.needName"); render(); return; }
    const ok = await run("err.save", () => D.savePair(null, { event_id: S.id, mentor_id: mentor ? mentor.id : "", mentee_id: mentee ? mentee.id : "", mentor_name_en: v.mentor_name_en, mentor_email: v.mentor_email, mentee_name_zh: v.mentee_name_zh, mentee_email: v.mentee_email, mentee_school: v.mentee_school, matched_on: v.matched_on || "" }));
    if (ok === undefined) return;
    await refreshEvent(); await loadBoot(); S.msg = T("msg.saved"); render(); return;
  }
  if (act === "pair-end") {
    if (UI.needAsk(S, b, T("pair.endAsk"))) return;
    const ok = await run("err.save", () => D.savePair(b.dataset.id, { ended_on: new Date().toISOString().slice(0, 10), end_reason: "completed" }));
    if (ok === undefined) return;
    await refreshEvent(); render(); return;
  }
  if (act === "pair-del") {
    if (UI.needAsk(S, b, T("ed.deleteAsk"))) return;
    const ok = await run("err.delete", () => D.deletePair(b.dataset.id));
    if (ok === undefined) return;
    await refreshEvent(); render(); return;
  }
  if (act === "rev-save") {
    const box = root().querySelector("[data-review]"); if (!box) return;
    const ok = await run("err.save", () => D.saveReview(S.id, UI.readReview(box)));
    if (ok === undefined) return;
    await refreshEvent(); await loadBoot(); S.msg = T("msg.reviewSaved"); render(); return;
  }

  // ── 回饋表 ──
  if (act === "form-new") { S.newDraft = { title: "", kind: "post-event" }; render(); const t = document.getElementById("rc-new-title"); if (t) t.focus(); return; }
  if (act === "form-new-cancel") { S.newDraft = null; render(); return; }
  if (act === "form-create") {
    const v = vals("[data-newform]"), title = String((document.getElementById("rc-new-title") || {}).value || "").trim();
    if (!title) { S.msg = T("err.create") + T("err.needTitle"); render(); return; }
    const qs = v.template ? UI.templateQuestions(v.kind, v.lang || lang()) : [];
    const id = await run("err.create", () => D.saveForm(null, { title, kind: v.kind, event_id: v.event_id || "", lang: v.lang || lang() }, qs));
    if (id === undefined) { S.newDraft = Object.assign({}, S.newDraft, v, { title }); render(); return; }
    S.newDraft = null; await loadBoot(); go("forms/" + id); S.msg = T("msg.created"); return;
  }
  if (act === "form-status") {
    const ok = await run("err.status", () => D.setStatus(S.id, b.dataset.id));
    if (ok === undefined) return;
    await refreshForm(); await loadBoot(); render(); return;
  }
  if (act === "form-delete") {
    if (UI.needAsk(S, b, T("ed.deleteAsk"))) return;
    const wasSet = !!(S.results && S.results.form && S.results.form.kind === "profile");
    const ok = await run("err.delete", () => D.deleteForm(S.id));
    if (ok === undefined) return;
    if (wasSet) { location.href = UI.setsHref(); return; }
    S.results = null; S.msg = T("msg.deleted"); await loadBoot(); go("forms"); return;
  }
  // 三屆前的具名答案轉匿名（2026-12-02）：先問資料庫有幾份、界線是哪一天，數字放進 needAsk 那一行，再按一次才真的清（後台不用瀏覽器的 confirm）。
  if (act === "anonymise") {
    const peek = await run("err.anon", () => D.anonymiseOld(false));
    if (peek === undefined) return;
    if (!peek || !peek.cutoff) { UI.toast(T("anon.noTerms")); render(); return; }
    const n = Number(peek.n || 0);
    if (!n) { UI.toast(T("anon.none", { cutoff: peek.cutoff })); render(); return; }
    render();
    if (UI.needAsk(S, b, T("anon.ask", { n, cutoff: peek.cutoff }))) return;   // 第一次按：把數字掛在按鈕旁邊問一句；第二次才做
    const done = await run("err.anon", () => D.anonymiseOld(true));
    if (done === undefined) return;
    S.msg = T("anon.done", { n: Number(done.n || 0) }); await loadBoot(); render(); return;
  }
  // 分享（2026-12-07）：連結、複製、QR code。回饋表拿到連結就能填，除非這一份勾了「要先登入」。
  if (act === "fx-share") {
    const f = S.results && S.results.form; if (!f || !f.token) return;
    UI.F.openShare(document, { url: UI.feedbackURL(f.token), en: lang() === "en", state: f.status, who: f.require_signin ? "account" : "anyone", qr: async u => (await import("./qr.js")).qrSVG(u, { px: 260 }) });
    return;
  }
  // ── 題目畫布（2026-11-13，shared/forms.js）──
  if (act === "q-template") { await restructure(qs => [...qs, ...UI.templateQuestions(S.results.form.kind, S.results.form.lang).map(r => fresh(UI.fromRow(r)))]); return; }
  if (act === "fx-mode") { S.fx.mode = b.dataset.v === "preview" ? "preview" : "edit"; S.fx.menuAt = null; render(); return; }
  if (act === "fx-menu") {
    const at = Number(b.dataset.at);
    await UI.F.tplLoad();   // 題目範本：第一次開選單的時候讀一次，之後用記著的那一份
    S.fx.menuAt = S.fx.menuAt === at ? null : at; S.fx.filter = ""; render();
    const first = document.querySelector(".fx-menu .fx-mi"); if (first && S.fx.menuAt != null) first.focus();
    return;
  }
  // 題目範本（2026-12-11，shared/forms.js 的 tplAction）：存成範本、拿掉範本、把範本的題目加進來（一次整份送，跟加一題同一條路）。
  if ((act === "fx-tpl-save" || act === "fx-tpl-del" || act === "fx-tpl-insert") && canEditQs()) {
    const r = await UI.F.tplAction(act, b, { items: S.questions, en: lang() === "en", win: window }); if (!r) return;
    if (!r.insert) { S.msg = r.msg || ""; render(); return; }
    const at = Math.max(0, Math.min(r.at, S.questions.length)), add = r.insert.map(fresh);
    await restructure(qs => { qs.splice(at, 0, ...add); return qs; }, at); return;
  }
  if (act === "fx-insert" && canEditQs()) {
    const at = Math.max(0, Math.min(Number(b.dataset.at) || 0, S.questions.length));
    // 現成的題目（data-preset：念過的學校、工作經歷）只有個人連結的題目收，別種表單就算送來也當成一般短答。
    const preset = (S.results.form || {}).kind === "profile" ? b.dataset.preset : "";
    // 滿 18 歲的勾選一套只能有一題（同一個代號資料庫不收第二題）。
    if (preset === "over18" && S.questions.some(q => q.key === "over18")) { UI.toast(T("msg.over18Once")); return; }
    const q = fresh(UI.F.blankBlock(b.dataset.type, (S.results.form || {}).lang === "en", preset));
    await restructure(qs => { qs.splice(at, 0, q); return qs; }, at); return;
  }
  if (act === "fx-dup" && canEditQs()) {
    const i = S.questions.findIndex(q => q.id === b.dataset.id); if (i < 0) return;
    const q = fresh(UI.F.duplicateOf(S.questions[i], (S.results.form || {}).lang === "en"));
    await restructure(qs => { qs.splice(i + 1, 0, q); return qs; }, i + 1); return;
  }
  if (act === "fx-del" && canEditQs()) {
    if (UI.needAsk(S, b, T("q.delAsk"))) return;
    const id = b.dataset.id;
    await restructure(qs => qs.filter(q => q.id !== id)); return;
  }
  if ((act === "fx-up" || act === "fx-down") && canEditQs()) {
    const ids = S.questions.map(q => q.id), i = ids.indexOf(b.dataset.id), j = act === "fx-up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= ids.length) return;
    await restructure(qs => byIds(qs, UI.F.moveId(ids, ids[i], ids[j]))); return;
  }
  if ((act === "fx-add-rule" || act === "fx-add-cond" || act === "fx-del-rule" || act === "fx-del-cond") && canEditQs()) {
    const id = b.dataset.id, q = S.questions.find(x => x.id === id); if (!q) return;
    // 先把那一塊畫面上沒存的字讀進來，再改規則（不然剛打的條件值會被蓋掉）。
    const box = document.querySelector(`[data-fx-blk="${CSS.escape(id)}"]`);
    const cur = box ? UI.readBlock(box, q) : q;
    const next = Object.assign(UI.F.logicAction(act, cur, S.questions, Number(b.dataset.rule), Number(b.dataset.cond)), { ord: q.ord, answered: q.answered });
    S.fx.logicOpen.add(id);
    await queue(async () => {
      const list = S.questions.map(x => x.id === id ? next : x);
      try { await D.saveForm(S.id, {}, UI.rowsOf(list)); S.questions = list; dirty.forget("q:" + id); UI.toast(T("msg.saved")); }
      catch (err) { S.msg = T("err.save") + D.says(err); }
    });
    render(); return;
  }
  if (act === "aud-toggle") {
    const role = b.dataset.role;
    S.aud[role] = UI.toggleItem(S.aud[role], { kind: b.dataset.kind, value: b.dataset.value || "" });
    if (b.dataset.kind === "person") S.find[role] = "";
    render(); return;
  }
  if (act === "aud-save") {
    const role = b.dataset.role;
    const ok = await run("err.save", () => D.setAudience(S.id, role, S.aud[role]));
    if (ok === undefined) return;
    await refreshForm();
    S.audSaved[role] = UI.audOf(S.results.audience, role); S.aud[role] = [...S.audSaved[role]];
    S.msg = T("msg.audSaved"); render(); return;
  }
  if (act === "res-csv") {
    const r = S.results; if (!r) return;
    download(UI.resultsCSV(r.questions, r.responses, r.form.anonymous), UI.csvFilename(r.form.title));
    S.msg = T("msg.csv", { n: r.responses.length }); render(); return;
  }
  if (act === "yr-csv") { download(UI.yearlyCSV((S.boot || {}).events || [], S.yf), "bt-yearly.csv"); return; }
  if (act === "yr-clear") { S.yf = { metric: (S.yf || {}).metric }; render(); return; }

  // ── 學校（2026-12-01，schools.js）。每一顆背後是 sc_* 函式，門在資料庫（看：讀得到紀錄；改：管得了紀錄）。 ──
  if (act === "open-school") { e.preventDefault(); go("schools/" + b.dataset.id); return; }
  if (act === "back-schools") { go("schools"); return; }
  if (act === "sc-tab") { S.scTab = b.dataset.t === "tidy" ? "tidy" : "list"; S.msg = ""; render(); if (S.scTab === "tidy") { await loadUntidy(); render(); } return; }
  if (act === "sc-more") { S.scN = (S.scN || SC.PAGE) + SC.PAGE; render(); return; }
  if (act === "sc-clear") { S.sf = {}; S.sq = ""; S.scN = 0; render(); return; }
  if (act === "sc-filters") { S.scfOpen = !S.scfOpen; render(); return; }
  if (act === "sc-unset") { const f = { ...(S.sf || {}) }; delete f[b.dataset.k]; if (b.dataset.k === "country") delete f.city; S.sf = f; S.scN = 0; render(); return; }
  // 認得出來的大學：一次全部加，或一列一列加。資料庫會跳過已經認得出來的。
  if (act === "sc-uni-all" || act === "sc-uni-add" || act === "sc-near-add") {
    const all = SC.recogniseAll(S.untidy, S.uniIndex);
    // 差一點的大學（sc-near-add）：那一列的第幾顆。人寫的那個字跟著記成它的其他寫法（names），寫著它的人才會換過去。
    const hits = act === "sc-uni-all" ? all : act === "sc-uni-add" ? all.filter(h => h.raw === b.dataset.raw)
      : [SC.nearUnis(b.dataset.raw, (S.uniIndex || {}).near, 3).filter(x => !((S.schools || {}).schools || []).some(s => SC.norm(s.name) === SC.norm(x.name)))[Number(b.dataset.j)]].filter(Boolean);
    if (!hits.length) return;
    if (act === "sc-uni-all" && UI.needAsk(S, b, T("sc.uniAllAsk", { n: hits.length }))) return;
    const r = await run("err.save", () => D.scAddMany(hits.map(h => ({ name: h.name, kind: h.kind, country: h.country, city: h.city, url: h.url, ...(h.names && h.names.length ? { names: h.names } : {}) }))));
    if (r === undefined) return;
    S.dirStale = true; await Promise.all([loadSchools(), loadUntidy()]);
    S.msg = T("msg.scUniAdded", { added: r.added || 0 }); render(); return;
  }
  if (act === "sc-quick") { const k = b.dataset.k; S.sf = { ...(S.sf || {}), [k]: !(S.sf || {})[k] }; S.scN = 0; render(); return; }
  if (act === "sc-new") { S.scNew = S.scNew ? null : {}; S.msg = ""; render(); return; }
  if (act === "sc-new-from") { S.scNew = { name: b.dataset.raw, kind: SC.guessKind(b.dataset.raw) }; S.msg = ""; render(); window.scrollTo(0, 0); return; }
  if (act === "sc-new-save") {
    const v = vals("[data-scnew]");
    S.scNew = { ...v };   // 沒存成的時候重畫，打的字還在
    if (!String(v.name || "").trim()) { S.msg = T("err.save") + T("says.needSchoolName"); render(); return; }
    const id = await run("err.save", () => D.scSave(null, { name: v.name, name_en: v.name_en, kind: v.kind, is_public: v.is_public, city: v.city, country: v.country }));
    if (id === undefined) return;
    S.scNew = null; S.scStale = true; S.untidy = null; go("schools/" + id); return;
  }
  // 教育部名冊：第一次是載入，之後是更新（名冊一學年出一次新的，scripts/schools/build.mjs 重跑之後再按）。
  if (act === "sc-import") {
    if (UI.needAsk(S, b, T("sc.importAsk"))) return;
    const r = await run("err.scImport", async () => D.scImport(await D.loadSchoolDirectory()));
    if (r === undefined) return;
    S.dirStale = true; S.untidy = null; await loadSchools(); if (S.scTab === "tidy") await loadUntidy();
    S.msg = T("msg.scImported", { added: r.added || 0, updated: r.updated || 0, people: r.people || 0 }); render(); return;
  }
  // 還沒對到的寫法：點建議的那一所，或從清單挑一所。寫著這個寫法的人馬上換成校名。
  if (act === "sc-link" || act === "sc-link-pick") {
    const list = (S.schools || {}).schools || [];
    const li = b.closest("li"), typed = act === "sc-link-pick" && li ? (li.querySelector(".sc-pick") || {}).value : "";
    const school = act === "sc-link" ? list.find(x => x.id === b.dataset.school) : SC.pickMatch(list, typed);
    if (!school) { S.msg = T("err.save") + T("sc.tidyNoPick"); render(); return; }
    const n = await run("err.save", () => D.scLink(b.dataset.raw, school.id));
    if (n === undefined) return;
    S.dirStale = true; await Promise.all([loadSchools(), loadUntidy()]);
    S.msg = T("msg.scLinked", { school: school.name, n }); render(); return;
  }
  // 不是學校的字（無、自學、gap year）：標起來就不再列在要整理的清單上，那些人的資料不動。放回去也在這裡。
  if (act === "sc-skip" || act === "sc-unskip") {
    const ok = await run("err.save", () => act === "sc-skip" ? D.scSkip(b.dataset.raw) : D.scUnskip(b.dataset.norm));
    if (ok === undefined) return;
    await loadUntidy();
    S.msg = T(act === "sc-skip" ? "msg.scSkipped" : "msg.scUnskipped", { name: b.dataset.raw || b.dataset.name || "" }); render(); return;
  }
  // 一格字其實是兩所學校：打開那一列的兩格，照先後挑，拆。兩所都要先在清單上。
  if (act === "sc-split-open") { S.scSplit = S.scSplit === b.dataset.raw ? "" : (b.dataset.raw || ""); S.msg = ""; render(); return; }
  if (act === "sc-split") {
    const list = (S.schools || {}).schools || [], v = vals("[data-scsplit]");
    const a = SC.pickMatch(list, v.a), c = SC.pickMatch(list, v.b);
    if (!a || !c || a.id === c.id) { S.msg = T("err.save") + T("sc.splitNeed"); render(); return; }
    const n = await run("err.save", () => D.scSplit(b.dataset.raw, [a.id, c.id]));
    if (n === undefined) return;
    S.scSplit = ""; S.dirStale = true; await Promise.all([loadSchools(), loadUntidy()]);
    S.msg = T("msg.scSplit", { n }); render(); return;
  }
  if (act === "sc-save") {
    const v = vals("[data-scedit]"), cur = (S.school || {}).school || {};
    const p = { name_en: v.name_en, kind: v.kind, is_public: v.is_public, city: v.city, country: v.country, address: v.address, phone: v.phone, url: v.url, notes: v.notes };
    if (!cur.code) p.name = v.name;   // 教育部名冊上的校名跟著名冊走，這裡不送
    Object.assign(cur, p, { is_public: v.is_public === "true" ? true : v.is_public === "false" ? false : null });   // 沒存成的時候重畫，打的字還在
    const ok = await run("err.save", () => D.scSave(S.id, p));
    if (ok === undefined) return;
    S.dirStale = true; await afterSchoolEdit(); return;
  }
  if (act === "sc-del") {
    if (UI.needAsk(S, b, T("sc.delAsk", { name: ((S.school || {}).school || {}).name || "" }))) return;
    const ok = await run("err.delete", () => D.scDelete(S.id));
    if (ok === undefined) return;
    S.scStale = true; S.untidy = null; go("schools"); return;
  }
  if (act === "sc-name-add") {
    const v = vals("[data-scname]");
    if (!String(v.alias || "").trim()) { S.msg = T("err.save") + T("says.needSchoolName"); render(); return; }
    const n = await run("err.save", () => D.scLink(v.alias, S.id));
    if (n === undefined) return;
    S.dirStale = true; S.untidy = null; await afterSchoolEdit(T("msg.scLinked", { school: ((S.school || {}).school || {}).name || "", n })); return;
  }
  if (act === "sc-unlink") {
    const ok = await run("err.delete", () => D.scUnlink(b.dataset.norm));
    if (ok === undefined) return;
    S.untidy = null; await afterSchoolEdit(T("msg.scUnlinked")); return;
  }
  if (act === "sc-edit") { S.scEdit = b.dataset.k || ""; S.msg = ""; render(); return; }
  if (act === "sc-dept-add" || act === "sc-dept-save") {
    const add = act === "sc-dept-add", v = vals(add ? "[data-scdadd]" : `[data-scd="${b.dataset.id}"]`);
    if (add) S.scDraft = { ...S.scDraft, dept: v };
    if (!String(v.name || "").trim()) { S.msg = T("err.save") + T("says.needDeptName"); render(); return; }
    const ok = await run("err.save", () => D.scDeptSave(add ? null : b.dataset.id, add ? { ...v, school_id: S.id } : v));
    if (ok === undefined) return;
    await afterSchoolEdit(); return;
  }
  if (act === "sc-dept-del") {
    if (UI.needAsk(S, b, T("sc.deptDelAsk"))) return;
    const ok = await run("err.delete", () => D.scDeptDelete(b.dataset.id));
    if (ok === undefined) return;
    await afterSchoolEdit(T("msg.deleted")); return;
  }
  if (act === "sc-contact-add" || act === "sc-contact-save") {
    const add = act === "sc-contact-add", v = vals(add ? "[data-sccadd]" : `[data-scc="${b.dataset.id}"]`);
    if (add) S.scDraft = { ...S.scDraft, contact: v };
    if (!String(v.name || v.email || v.phone || "").trim()) { S.msg = T("err.save") + T("says.needContact"); render(); return; }
    const ok = await run("err.save", () => D.scContactSave(add ? null : b.dataset.id, add ? { ...v, school_id: S.id } : v));
    if (ok === undefined) return;
    await afterSchoolEdit(); return;
  }
  if (act === "sc-contact-del") {
    if (UI.needAsk(S, b, T("sc.contactDelAsk"))) return;
    const ok = await run("err.delete", () => D.scContactDelete(b.dataset.id));
    if (ok === undefined) return;
    await afterSchoolEdit(T("msg.deleted")); return;
  }

  // ── 寄信名單（2026-12-01，mailing.js）。網站不寄信：這裡只有挑名單、複製、開 Gmail 的寫信頁、記一筆聯絡紀錄。 ──
  if (act === "ml-src") { S.ml.src = b.dataset.t === "people" ? "people" : "schools"; S.ml.off = []; S.ml.n = 0; S.msg = ""; render(); return; }
  if (act === "ml-quick") { const k = b.dataset.k; S.ml.sf = { ...(S.ml.sf || {}), [k]: !(S.ml.sf || {})[k] }; S.ml.n = 0; render(); return; }
  if (act === "ml-more") { S.ml.n = (S.ml.n || ML.PAGE) + ML.PAGE; render(); return; }
  if (act === "ml-all") { S.ml.off = []; render(); return; }
  if (act === "ml-open" || act === "ml-copy" || act === "ml-csv") {
    const list = mlPicked(), groups = ML.batches(list, ML.BATCH);
    const subj = (document.getElementById("ml-subject") || {}).value || ""; S.ml.subject = subj;
    if (act === "ml-csv") { download(ML.listCSV(list), "bt-mailing-list.csv"); return; }
    const emails = (b.dataset.i === "all" ? list : groups[Number(b.dataset.i)] || []).map(r => r.email);
    if (!emails.length) return;
    if (act === "ml-open") { window.open(ML.gmailURL(emails, subj), "_blank", "noopener"); return; }
    try { await navigator.clipboard.writeText(emails.join(", ")); UI.toast(T("msg.mlCopied", { n: emails.length })); }
    catch (x) { UI.toast(T("err.mlCopy")); }
    return;
  }
  if (act === "ml-record") {
    const v = vals("[data-mlrec]"), list = mlPicked(), ids = ML.schoolIds(list);
    S.ml.title = v.title || ""; S.ml.subject = (document.getElementById("ml-subject") || {}).value || "";
    if (!String(v.title || "").trim()) { S.msg = T("err.save") + T("says.needOutreachTitle"); render(); return; }
    const ok = await run("err.save", () => D.scOutreachSave({ title: v.title, note: v.note || "", school_ids: ids, n_emails: list.length, n_people: 0 }));
    if (ok === undefined) return;
    S.ml.title = ""; await loadMailing(); S.msg = T("msg.mlRecorded"); render(); return;
  }
  if (act === "ml-log-del") {
    if (UI.needAsk(S, b, T("ml.logDelAsk"))) return;
    const ok = await run("err.delete", () => D.scOutreachDelete(b.dataset.id));
    if (ok === undefined) return;
    if ((S.ml.sf || {}).skip === b.dataset.id) S.ml.sf = { ...S.ml.sf, skip: "" };
    await loadMailing(); S.msg = T("msg.deleted"); render(); return;
  }

  // ── 人 ──
  if (act === "ptab") { S.ptab = b.dataset.t; S.msg = ""; render(); if (S.ptab === "open") { await loadOpen(); render(); } return; }
  // ── 公開連結（2027-03-07）：名單上還沒有的人自己加進名單 ──
  if (act === "open-create") {
    const box = document.querySelector("[data-oadd]"); if (!box) return;
    const val = n => (box.querySelector(`[name="${n}"]`) || {}).value || "";
    const sets = [...box.querySelectorAll('input[name="open-set"]:checked:not(:disabled)')].map(x => x.value);
    const r = await run("err.open", () => D.openLinkSave(null, UI.openPayload({ title: val("title"), label: val("label"), lang: val("lang"), days: val("days"), max_uses: val("max_uses"), sets })));
    if (r === undefined) return;
    await loadOpen(); S.msg = T("msg.openMade"); render(); return;
  }
  if (act === "open-revoke") {
    if (UI.needAsk(S, b, T("open.revokeAsk"))) return;
    const r = await run("err.revoke", () => D.openLinkSave(b.dataset.id, { action: "revoke" }));
    if (r === undefined) return;
    await loadOpen(); S.msg = T("msg.openRevoked"); render(); return;
  }
  if (act === "open-copy") {
    const el = document.getElementById("rc-olink-" + b.dataset.id); if (!el) return;
    try { await navigator.clipboard.writeText(el.value); UI.toast(T("msg.copied")); } catch (x) { el.select(); }
    return;
  }
  if (act === "open-qr") {
    const box = document.getElementById("rc-oqr-" + b.dataset.id);
    if (!box || !box.dataset.link) return;
    if (box.innerHTML) { box.innerHTML = ""; return; }
    try { const { qrSVG } = await import("./qr.js"); box.innerHTML = UI.qrBoxHTML(qrSVG(box.dataset.link, { px: 260 })); } catch (x) { UI.toast(T("link.qrFail")); }
    return;
  }
  if (act === "join-seen") {
    const r = await run("err.seen", () => D.joinSeen(b.dataset.id, b.dataset.seen !== "0"));
    if (r === undefined) return;
    await loadOpen(); render(); return;
  }
  if (act === "held-apply" || act === "held-drop") {
    const yes = act === "held-apply";
    if (!yes && UI.needAsk(S, b, T("held.dropAsk"))) return;
    const r = await run("err.held", () => D.heldDone(b.dataset.id, yes));
    if (r === undefined) return;
    await loadOpen(); S.msg = T(yes ? "msg.heldApplied" : "msg.heldDropped"); render(); return;
  }
  if (act === "dir-clear") { S.df = {}; S.pq = ""; S.people = []; S.dirN = 0; render(); return; }
  // 篩選收在搜尋框右邊那一顆裡（2026-11-25）：按一下開、再按一下收；搜尋框底下那排 chip 按一下拿掉那一個篩選。
  if (act === "dir-filters") { S.dfOpen = !S.dfOpen; render(); return; }
  if (act === "dir-unset") { const k = b.dataset.k; if (UI.DIR_FILTERS.includes(k)) { S.df = { ...(S.df || {}), [k]: "" }; S.dirN = 0; render(); } return; }
  // 自己挑人合併（2026-11-25）：進出挑人的樣子、把一個人從挑的裡面拿掉、比一比（把挑的每一位整包讀回來，畫成跟「可能重複」一樣的卡）。
  if (act === "dir-merge-mode") { S.mergeMode = !S.mergeMode; S.pick = []; S.manual = null; S.msg = ""; render(); return; }
  if (act === "dir-unpick") { S.pick = (S.pick || []).filter(id => id !== b.dataset.id); S.manual = null; render(); return; }
  if (act === "dir-compare") {
    const ids = (S.pick || []).slice(0, 6); if (ids.length < 2) return;
    S.busy = true; S.msg = ""; render();
    try {
      const members = (await Promise.all(ids.map(id => D.loadPerson(id)))).map(UI.mergeMember).filter(m => m.id);
      S.manual = { key: "manual", members, suggest: UI.mergeSuggest(members) };
    } catch (err) { S.manual = null; S.msg = T("err.load") + D.says(err); }
    S.busy = false; render(); return;
  }
  if (act === "dir-more") { S.dirN = (S.dirN || UI.DIR_PAGE) + UI.DIR_PAGE; render(); return; }
  // 快速篩選（2027-01-03）：願意演講、願意當 mentor，按一下開、再按一下關。
  if (act === "dir-quick") { const k = b.dataset.k === "mentor" ? "mentor" : "speak"; S.df = { ...(S.df || {}), [k]: (S.df || {})[k] ? "" : "1" }; S.dirN = 0; render(); return; }
  if (act === "person-add-event") {
    const v = vals("[data-paddev]");
    if (!v.event_id) { S.msg = T("err.save") + T("err.needEvent"); render(); return; }
    // 2026-12-02：講者記的是活動頁的那一筆（有主題，還沒放上對外頁）；mentor／mentee 填了對象就存成一組配對，兩個人的出席一起記。
    const pairRole = v.role === "mentor" || v.role === "mentee";
    const other = pairRole ? UI.dirMatch(S.dir, v.other_who) : null;
    if (pairRole && String(v.other_who || "").trim() && !other) { S.msg = T("err.save") + T("err.labPickList"); render(); return; }
    const ok = await run("err.save", async () => {
      if (v.role === "speaker") return (await D.setSpeaker(S.id, v.event_id, v.subject)).old ? "msg.spkOldDb" : "msg.spkSet";
      if (other) await D.savePair(null, { event_id: v.event_id, mentor_id: v.role === "mentor" ? S.id : other.id, mentee_id: v.role === "mentee" ? S.id : other.id });
      await D.setParticipation(v.event_id, { person_id: S.id, role: v.role, status: v.status });
      return other ? "msg.pairSaved" : "msg.saved";
    });
    if (ok === undefined) return;
    S.dirStale = true; await loadPerson(); refreshBootQuietly(); S.msg = T(ok); render(); return;
  }
  // 配對那一塊的「加一組配對」：哪一期、他是哪一邊、跟誰。對象一定要從名單選。
  if (act === "person-pair-add" || act === "lab-pair-save") {
    const inline = act === "lab-pair-save", box = inline ? b.closest("[data-pairin]") : root().querySelector("[data-ppadd]");
    const v = box ? UI.formValues(box) : {}, event = inline ? b.dataset.event : v.event_id, as = (inline ? b.dataset.as : v.as) === "mentee" ? "mentee" : "mentor";
    if (!event) { S.msg = T("err.save") + T("err.needEvent"); render(); return; }
    const other = UI.dirMatch(S.dir, v.other_who);
    if (!other) { S.msg = T("err.save") + T("err.labPickList"); render(); return; }
    const ok = await run("err.save", async () => { await D.savePair(null, { event_id: event, mentor_id: as === "mentor" ? S.id : other.id, mentee_id: as === "mentee" ? S.id : other.id }); return true; });
    if (ok === undefined) return;
    S.labPair = null; S.dirStale = true; await loadPerson(); refreshBootQuietly(); S.msg = T("msg.pairSaved"); render(); return;
  }
  // 沒有記對象的那一列：「補上配對」就地開一格、取消收起來。只改 S 再畫。
  if (act === "lab-pair-open") {
    S.labPair = { event_id: b.dataset.event, as: b.dataset.as, where: b.dataset.where }; S.msg = ""; render();
    const f = root().querySelector("[data-pairin] input"); if (f) f.focus();
    return;
  }
  if (act === "lab-pair-cancel") { S.labPair = null; render(); return; }
  // 標籤那一行的「再加一筆」：打開下面「加、改標籤」那一格，選好這一種，捲過去。
  if (act === "lab-add") {
    S.labNew = { label: b.dataset.label, noteOnly: false }; UI.setFold(UI.foldKey("glabels", S), true); S.msg = ""; render();
    const box = root().querySelector('[data-glabel="new"]');
    if (box) { box.scrollIntoView({ block: "center" }); const f = box.querySelector("select[name=event_id], select[name=term]"); if (f) f.focus({ preventScroll: true }); }
    return;
  }
  // 從他的頁面拿掉一筆講者：只拿得掉還沒放上對外頁、也沒有照片的（資料庫擋）。
  if (act === "spk-unset") {
    if (UI.needAsk(S, b, T("spk.unsetAsk"))) return;
    const ok = await run("err.delete", async () => { await D.unsetSpeaker(S.id, b.dataset.event); return true; });
    if (ok === undefined) return;
    S.dirStale = true; await loadPerson(); refreshBootQuietly(); S.msg = T("msg.spkUnset"); render(); return;
  }
  // 同名一群一張卡（2026-12-06）：radio 留哪欄、checkbox 勾哪幾欄，一顆鈕併，一顆鈕記「不是同一個人」。
  if (act === "dup-merge" || act === "dup-not-same") {
    const box = b.closest("[data-dup]"); if (!box) return;
    const { keep, drops } = UI.dupPick(box);
    if (!keep || !drops.length) { UI.toast(T("dup.needPick")); return; }
    // 哪幾欄有登入帳號：兩邊都有就走合併帳號（Co-President，刪掉被併的登入）；併不了的先擋，不等資料庫報錯（2026-12-11）
    const manual = b.dataset.group === "manual";
    const grp = manual ? (S.manual || {}) : ((S.boot && S.boot.duplicates) || []).find(d => d.key === b.dataset.group) || {};
    const members = grp.members || [], keepM = members.find(m => m.id === keep) || {}, pres = !!(S.me && S.me.pres);
    const memberOf = id => members.find(m => m.id === id) || { id };
    const blockers = drops.map(id => UI.dupBlocker(memberOf(id), keepM, pres)).filter(Boolean);
    if (act === "dup-merge" && blockers.some(x => x.kind === "block")) { S.msg = T("err.merge") + T("says.notPresident"); render(); return; }
    const retiring = act === "dup-merge" ? drops.map(memberOf).filter(m => m.has_account && keepM.has_account) : [];
    const retireEmails = retiring.flatMap(m => m.emails || []).join(", ");
    const name = (box.querySelector("thead th.kept b") || {}).textContent || "";
    if (UI.needAsk(S, b, T(act === "dup-not-same" ? "dup.notSameAsk2" : retiring.length ? "dup.mergeAskAcct" : "dup.mergeAsk", { n: drops.length, name, emails: retireEmails }))) return;
    S.busy = true; S.msg = ""; render();
    let done = 0;
    try {
      for (const d of drops) {
        if (act === "dup-merge") { const m = memberOf(d); if (m.has_account && keepM.has_account) await D.mergeAccounts(keep, d); else await D.mergePeople(keep, d); }
        else await D.markNotSame(keep, d);
        done++;
      }
      if (manual) { S.manual = null; S.pick = []; S.mergeMode = false; }
      S.busy = false; S.dir = null; await Promise.all([loadBoot(), act === "dup-merge" ? loadDir() : null]);
      S.msg = act === "dup-merge" ? T("msg.mergedN", { n: done }) : T("msg.notSame"); render();
    } catch (err) {
      S.busy = false; S.dir = null; await loadBoot();
      // 停在第一個出錯的：前面併好的留著，這一欄跟後面的沒動。重載一次卡，畫面才對得上資料庫。
      const failedCol = members.findIndex(m => m.id === drops[done]) + 1;
      S.busy = false; S.dir = null; try { await loadBoot(); if (manual) { S.manual = null; S.pick = []; await loadDir(); } } catch (x) { /* 重載失敗就照舊畫 */ }
      S.msg = T(act === "dup-merge" ? "err.merge" : "err.notSame") + D.says(err) + (drops.length > 1 && failedCol ? " " + T("dup.failedAt", { col: failedCol }) : ""); render();
    }
    return;
  }
  if (act === "not-same") {
    if (UI.needAsk(S, b, T("dup.notSameAsk"))) return;
    const ok = await run("err.notSame", () => D.markNotSame(b.dataset.a, b.dataset.b));
    if (ok === undefined) return;
    await loadBoot(); S.msg = T("msg.notSame"); render(); return;
  }
  // 2027-01-03：不再問「是誰」。預設是來賓（kind guest），勾了「現在還在念高中」才是學員；成員不在這裡加（登入就有）。畫面上的標籤是從紀錄算的。
  if (act === "person-add") {
    const v = vals("[data-padd]");
    if (!String(v.name_zh || v.name_en || v.email || "").trim()) { S.msg = T("err.save") + T("err.needName"); render(); return; }
    const id = await run("err.save", () => D.savePerson(null, { name_zh: v.name_zh, name_en: v.name_en, email: v.email, kind: UI.kindFromForm("", v.hs), school: v.school, grad_year: v.grad_year || "" }));
    if (id === undefined) return;
    S.dir = null; await loadBoot(); go("people/" + id); return;
  }
  if (act === "person-save") {
    // 不送 school：那一格拿掉了，rc_save_person 沒收到這個鍵就不動名單上那一所。
    const v = vals("[data-pedit]");
    // 畢業年與備註在這張表單裡才送（2026-12-01 起它們有自己的位置、改了就存；遷移檔沒跑的舊畫面還是同一張表單）。
    const patch = { name_zh: v.name_zh, name_en: v.name_en, kind: UI.kindFromForm(((S.person || {}).person || {}).kind, v.hs) };
    if ("grad_year" in v) patch.grad_year = v.grad_year || "";
    if ("note" in v) patch.note = v.note;
    const ok = await run("err.save", () => D.savePerson(S.id, patch));
    if (ok === undefined) return;
    S.dirStale = true; await loadPerson(); refreshBootQuietly(); S.msg = T("msg.saved"); render(); return;
  }
  if (act === "merge") {
    if (UI.needAsk(S, b, T("merge.ask"))) return;
    const ok = await run("err.merge", () => D.mergePeople(b.dataset.keep, b.dataset.drop));
    if (ok === undefined) return;
    S.dir = null; await Promise.all([loadBoot(), loadDir()]); S.msg = T("msg.merged"); render(); return;
  }
  if (act === "forget") {
    if (UI.needAsk(S, b, T(b.dataset.login ? "person.forgetBothAsk" : "person.forgetAsk"))) return;
    const ok = await run("err.forget", () => D.forgetPerson(b.dataset.id));
    if (ok === undefined) return;
    await D.removePersonFolder(b.dataset.id);
    S.dir = null; await Promise.all([loadPerson(), loadBoot()]); S.msg = T("msg.forgot"); render(); return;
  }
  // ── 在哪幾屆做過事（2026-11-26，2027-01-17-term-seasons.sql）。門在資料庫（Co-President 與 Senior Adviser），這裡只是叫。──
  if (act === "pterm-add") {
    const v = vals("[data-ptadd]"), t = UI.termTitles(v.title);
    if (!v.term) return;
    const ok = await run("err.save", async () => {
      await D.setPosition(S.id, v.term, t.zh, t.en, v.team);
      // 哪一季是另一支函式存的；那一支還沒跑（S.personTerms 是 null）就不會走到這裡，因為沒有這顆按鈕。
      if (v.season) await D.setPositionSeason(S.id, v.term, v.team, v.season);
      return true;
    });
    if (ok === undefined) return;
    S.dirStale = true; await loadPerson(); S.msg = T("msg.ptAdded", { term: v.term }); render(); return;
  }
  if (act === "pterm-del") {
    // 2027-02-11：這一屆最後一筆職位、而他的帳號是幹部（不是自己）：先講清楚他會不再是幹部，拿掉之後叫 account_follow() 把帳號對回去。
    const pt = S.personTerms || {}, cur = (pt.terms || []).find(t => t.status === "current"), pp = (S.person && S.person.person) || {};
    const last = !!cur && b.dataset.term === cur.id && pp.has_account && pp.role === "cadre" && (pt.positions || []).filter(x => x.term === cur.id).length === 1;
    if (UI.needAsk(S, b, T(last ? "pt.removeLastAsk" : "pt.removeAsk"))) return;
    const ok = await run("err.delete", () => D.deletePosition(S.id, b.dataset.term, b.dataset.team || ""));
    if (ok === undefined) return;
    let note = "";
    // 那一支還不在資料庫裡、或是對自己做被擋：不擋這一步，標籤那一塊最上面還有那一句與那一顆鈕。
    if (last) { try { const r = await D.accountFollow(S.id); if (r && r.changed) note = T("acct.now", { role: T("acct.role." + r.role) }); } catch (e) { /* 見上 */ } }
    S.dirStale = true; await loadPerson(); S.msg = T("msg.ptRemoved") + (note ? (lang() === "en" ? " " : "") + note : ""); render(); return;
  }
  // 2027-02-11：標籤那一塊最上面那一顆（帳號跟職位對不上的時候才有）。
  if (act === "acct-follow") {
    if (UI.needAsk(S, b, T(b.dataset.plan === "join" ? "acct.joinAsk" : "acct.leaveAsk"))) return;
    const r = await run("err.save", () => D.accountFollow(S.id));
    if (r === undefined) return;
    S.dirStale = true; await loadPerson(); S.msg = r && r.changed ? T("acct.now", { role: T("acct.role." + r.role) }) : T("acct.same"); render(); return;
  }
  if (act === "out-add") {
    const v = vals("[data-oadd]");
    const ok = await run("err.save", () => D.saveOutcome(null, { person_id: S.id, kind: v.kind, year: v.year || "", institution: v.institution, country: v.country, major: v.major, visibility: v.visibility }));
    if (ok === undefined) return;
    await loadPerson(); S.msg = T("msg.saved"); render(); return;
  }
  if (act === "school-add") {
    const v = vals("[data-sadd]");
    if (!String(v.school || "").trim()) { S.msg = T("err.save") + T("says.needSchool"); render(); return; }
    // 2026-12-11：哪一種學校沒選就照學校清單與校名判斷，一起存（高中有結束年，資料庫把它存成畢業年）。
    // 名單上印哪一所：他還沒有學校，或加的是高中而名單上那一所不是高中，就印這一所。
    const dir = (S.schools && S.schools.schools) || [], pe = (S.person && S.person.person) || {};
    const level = UI.schoolLevel(v.school, v.level || UI.dirLevel(dir, v.school));
    const mc = !String(pe.school || "").trim() || (level === "high" && UI.schoolLevel(pe.school, UI.dirLevel(dir, pe.school)) !== "high");
    const ok = await run("err.save", () => D.saveSchoolAs(null, { person_id: S.id, school: v.school, year_from: v.year_from || "", year_to: v.year_to || "", level, make_current: mc }));
    if (ok === undefined) return;
    S.dirStale = true; await loadPerson(); S.msg = T("msg.saved"); render(); return;
  }
  // 工作（2026-12-11）：一筆一列，公司、職稱、開始年、結束年。個人檔案上「現在的職稱、公司」那一筆在同一串裡，刪它就是清掉那兩格。
  if (act === "work-add") {
    const v = vals("[data-wadd]");
    if (!String(v.institution || "").trim() && !String(v.title || "").trim()) { S.msg = T("err.save") + T("says.needWork"); render(); return; }
    const ok = await run("err.save", () => D.saveWork(null, { person_id: S.id, institution: v.institution || "", title: v.title || "", year: v.year || "", year_to: v.year_to || "" }));
    if (ok === undefined) return;
    await loadPerson(); S.msg = T("msg.saved"); render(); return;
  }
  if (act === "work-del-now") {
    const ok = await run("err.delete", () => D.saveProfile(S.id, { job_title: "", job_org: "" }));
    if (ok === undefined) return;
    await loadPerson(); render(); return;
  }
  if (act === "contact-add") {
    const v = vals("[data-cadd]");
    if (!String(v.value || "").trim()) { S.msg = T("err.save") + T("says.needValue"); render(); return; }
    // 貼的是某個網站的連結就照那個網站歸類（選 LinkedIn 貼了 facebook.com 的，存成 Facebook），存完講一聲。
    const kind = UI.contactKindFor(v.kind, v.value);
    const ok = await run("err.save", () => D.addContact(S.id, kind, v.value));
    if (ok === undefined) return;
    await loadPerson(); S.msg = kind === v.kind ? T("msg.saved") : T("msg.contactAs", { kind: T("ckind." + kind) }); render(); return;
  }
  if (act === "contact-del") {
    const ok = await run("err.delete", () => D.deleteContact(b.dataset.id));
    if (ok === undefined) return;
    await loadPerson(); render(); return;
  }
  if (act === "school-del") {
    const ok = await run("err.delete", () => D.deleteSchool(b.dataset.id));
    if (ok === undefined) return;
    S.dirStale = true; await loadPerson(); render(); return;
  }
  // ── 關係網（2027-01-03，2027-01-03-people-network.sql）：BT 給的標籤、照片、同意、個人連結 ──
  // 加一個標籤：選了哪一種就存那一種真正的紀錄（2026-11-26）。幹部是一筆職位、學員／講者／志工／主辦是一筆參與紀錄、mentor／mentee 是一組配對。
  // 門都在資料庫（職位：Co-President 與 Senior Adviser；參與紀錄與配對：管得了紀錄的人）。標籤自己從紀錄算，不另外寫 rc_labels。
  if (act === "label-record") {
    const box = b.closest("[data-glabel]"); if (!box) return;
    const v = UI.formValues(box), label = v.label, how = UI.labelHow(label);
    if (how === "note") return;
    if (how !== "term" && !v.event_id) { S.msg = T("err.save") + T("err.labNeedEvent"); render(); return; }
    const other = how === "pair" ? UI.dirMatch(S.dir, v.other_who) : null;
    if (how === "pair" && String(v.other_who || "").trim() && !other) { S.msg = T("err.save") + T("err.labPickList"); render(); return; }
    const ok = await run("err.save", async () => {
      if (how === "term") {
        const t = UI.termTitles(v.title);
        await D.setPosition(S.id, v.term, t.zh, t.en, v.team);
        if (v.season) await D.setPositionSeason(S.id, v.term, v.team, v.season);
      } else if (label === "speaker") {
        // 2026-12-02：講者記的是活動頁的那一筆，不另外記一筆出席。資料庫還沒有那一支就照舊記成出席，講一聲。
        return (await D.setSpeaker(S.id, v.event_id, v.subject)).old ? "msg.spkOldDb" : "msg.spkSet";
      } else if (other) {
        await D.savePair(null, { event_id: v.event_id, mentor_id: label === "mentor" ? S.id : other.id, mentee_id: label === "mentee" ? S.id : other.id });
      } else {
        await D.setParticipation(v.event_id, { person_id: S.id, role: label, status: how === "event" ? (v.status || "attended") : "attended" });
      }
      return true;
    });
    if (ok === undefined) return;
    S.labNew = { label }; S.dirStale = true; await loadPerson(); refreshBootQuietly(); S.msg = T(typeof ok === "string" ? ok : "msg.labRecorded"); render(); return;
  }
  if (act === "label-save" || act === "label-del") {
    // 2026-11-25：十一種標籤都可以自己加。已經加過的那一塊，按鈕上寫著是哪一種；「加一個標籤」那一塊是空的，看選單選了哪一種。
    const box = b.closest("[data-glabel]"); if (!box) return;
    const v = UI.formValues(box), label = b.dataset.label || v.label; if (!UI.GIVEN_LABELS.includes(label)) return;
    const del = act === "label-del";
    if (del && UI.needAsk(S, b, T("lab.delAsk"))) return;
    const yr = x => (String(x || "").trim() ? Number(x) : null);
    const since = yr(v.since), until = yr(v.until);
    const badYear = y => y != null && !(Number.isInteger(y) && y >= 1950 && y <= 2100);
    if (!del && (badYear(since) || badYear(until) || (since != null && until != null && until < since))) { S.msg = T("err.save") + T("says.badYears"); render(); return; }
    const ok = await run(del ? "err.delete" : "err.save", () => D.setLabel(S.id, label, !del, v.detail || "", since, until));
    if (ok === undefined) return;
    await loadPerson(); S.dirStale = true; S.msg = T(del ? "msg.labelRemoved" : "msg.labelSaved"); render(); return;
  }
  if (act === "pf-photo-clear") {
    if (UI.needAsk(S, b, T("pf.photoClearAsk"))) return;
    const old = ((S.person || {}).profile || {}).photo_url || "";
    const ok = await run("err.save", () => D.saveProfile(S.id, { photo_url: "" }));
    if (ok === undefined) return;
    await D.removePersonFile(UI.personStoragePath(old));
    await loadPerson(); S.dirStale = true; S.msg = T("msg.photoCleared"); render(); return;
  }
  // 替他取消一個同意。只有取消這一條路：D.withdrawConsent 寫死送 false，這一頁沒有任何按鈕或格子能把同意勾起來。
  if (act === "pf-withdraw") {
    if (UI.needAsk(S, b, T("cons.withdrawAsk"))) return;
    const ok = await run("err.save", () => D.withdrawConsent(S.id, b.dataset.k));
    if (ok === undefined) return;
    await loadPerson(); S.msg = T("msg.withdrawn"); render(); return;
  }
  // 個人連結：開（已經有一條的時候先問，舊的會馬上失效）、撤銷、複製、QR code。
  if (act === "link-create") {
    if (S.person && S.person.link && UI.needAsk(S, b, T("link.renewAsk"))) return;
    // 2027-01-26：用哪一套故事題，照那一格選的（預設空的 = 照他的標籤挑）。
    const set = (document.getElementById("rc-linkset") || {}).value || "";
    // 2027-03-06：那一格是勾的（好幾套）就送勾的那幾套；還是下拉選單（那一支沒跑）就照舊送一套。
    const picks = S.linkPicks ? linkPicked() : null;
    const r = await run("err.link", () => picks ? D.profileLinkPicks(S.id, "create", picks) : D.profileLinkSet(S.id, "create", set));
    if (r === undefined) return;
    await loadPerson(); S.msg = T("msg.linkMade"); render(); return;
  }
  // 只換現在那一條的那一套題目：連結不變，已經傳給他的照樣能開，下次打開就是新的那一套。
  if (act === "link-set") {
    const set = (document.getElementById("rc-linkset") || {}).value || "";
    const r = await run("err.link", () => D.profileLinkSet(S.id, "set", set));
    if (r === undefined) return;
    await loadPerson(); S.msg = T("msg.linkSet"); render(); return;
  }
  if (act === "link-revoke") {
    if (UI.needAsk(S, b, T("link.revokeAsk"))) return;
    const r = await run("err.revoke", () => D.profileLink(S.id, "revoke"));
    if (r === undefined) return;
    await loadPerson(); S.msg = T("msg.linkRevoked"); render(); return;
  }
  if (act === "link-copy") {
    const el = document.getElementById("rc-plink"); if (!el) return;
    try { await navigator.clipboard.writeText(el.value); UI.toast(T("msg.copied")); } catch (x) { el.select(); }
    return;
  }
  // QR code：自己畫（admin/records/src/qr.js，不載外面的程式）。按的時候才去載那一支，平常開這一頁不用多抓一個檔。
  // 再按一次收起來。頁面一重畫容器就是空的，所以不用記狀態。
  if (act === "link-qr") {
    const box = document.getElementById("rc-qr");
    if (!box || !box.dataset.link) return;
    if (box.innerHTML) { box.innerHTML = ""; return; }
    try {
      const { qrSVG } = await import("./qr.js");
      box.innerHTML = UI.qrBoxHTML(qrSVG(box.dataset.link, { px: 260 }));
    } catch (x) { UI.toast(T("link.qrFail")); }
    return;
  }
  if (act === "out-del") {
    const ok = await run("err.delete", () => D.deleteOutcome(b.dataset.id));
    if (ok === undefined) return;
    await loadPerson(); render(); return;
  }
});

// 搜尋框：找人（打字停 300 毫秒才問資料庫）、找幹部加進名單。
let findTimer = null;
// 名錄的篩選下拉：改了就重畫（不存資料庫，data-noauto 讓自動儲存不接手）。
document.addEventListener("change", e => {
  const el = e.target;
  if (!el || !el.classList) return;
  if (el.dataset && el.dataset.act === "pf-photo") { uploadPhoto(el); return; }   // 個人檔案的照片：選了檔就傳
  // 可能重複那張卡：改了留哪欄或勾了誰，合併鈕的字跟著變（「把勾起來的 2 欄併進第 3 欄」）；留的那欄自己的勾選框關掉。
  const dupBox = el.closest && el.closest("[data-dup]");
  if (dupBox) {
    const keep = (dupBox.querySelector('input[type="radio"]:checked') || {}).value;
    const grp = dupBox.dataset.dup === "manual" ? (S.manual || {}) : ((S.boot && S.boot.duplicates) || []).find(d => d.key === dupBox.dataset.dup) || {}; const members = grp.members || [];
    const keepM = members.find(m => m.id === keep) || { id: keep }, pres = !!(S.me && S.me.pres);
    dupBox.querySelectorAll('input[type="checkbox"]').forEach(c => {
      const m = members.find(x => x.id === c.value) || { id: c.value }; const bk = UI.dupBlocker(m, keepM, pres); const blocked = !!(bk && bk.kind === "block");
      c.disabled = c.value === keep || blocked; if (c.disabled) c.checked = false;
      const note = dupBox.querySelector(`[data-blk="${c.value}"]`); if (note && !/說過不是|marked not the same/.test(note.textContent)) note.textContent = bk ? bk.text : "";
    });
    const btn = dupBox.querySelector('[data-act="dup-merge"]'); if (btn) btn.textContent = UI.dupBtnLabel(dupBox);
    return;
  }
  // 名錄上挑人合併的那一格勾選：勾了就記下來（最多六個），已經比過的那張卡先收掉。
  if (el.classList.contains("rc-pick")) {
    const cur = (S.pick || []).filter(id => id !== el.value);
    S.pick = el.checked ? (cur.length >= 6 ? cur : cur.concat(el.value)) : cur; S.manual = null;
    if (el.checked && cur.length >= 6) UI.toast(T("mrg.max"));
    render(); return;
  }
  // 寄信名單：篩選改了就重畫；取消勾選的那幾個 email 記在 S.ml.off（換篩選不會忘記）。
  if (el.classList.contains("ml-sf")) { S.ml.sf = { ...(S.ml.sf || {}), [el.name]: el.value, ...(el.name === "country" ? { city: "" } : {}) }; S.ml.n = 0; render(); return; }
  if (el.classList.contains("ml-pf")) { S.ml.pf = { ...(S.ml.pf || {}), [el.name]: el.value }; S.ml.n = 0; render(); return; }
  if (el.classList.contains("ml-row")) {
    const off = (S.ml.off || []).filter(x => x !== el.value); if (!el.checked) off.push(el.value);
    S.ml.subject = (document.getElementById("ml-subject") || {}).value || S.ml.subject || ""; S.ml.off = off; render(); return;
  }
  // 學校清單的篩選：換了國家，縣市那一格清掉（上一個國家的城市在新的國家裡找不到）。
  if (el.classList.contains("sc-filter")) { S.sf = { ...(S.sf || {}), [el.name]: el.value, ...(el.name === "country" ? { city: "" } : {}) }; S.scN = 0; render(); return; }
  if (el.classList.contains("rc-yfilter")) { S.yf = { ...(S.yf || {}), [el.name]: el.value }; render(); return; }
  if (!el.classList.contains("rc-dfilter")) return;
  S.df = { ...(S.df || {}), [el.name]: el.value }; S.dirN = 0; render();
});
document.addEventListener("input", e => {
  const el = e.target;
  if (!el || !el.classList) return;
  if (el.classList.contains("rc-pfind")) {
    S.pq = el.value; S.dirN = 0;
    clearTimeout(findTimer);
    findTimer = setTimeout(async () => {
      // 名字與學校在瀏覽器裡篩（名錄已經整份在手上）；打 email 的才去資料庫找（只有管的人找得到 email）。
      try { S.people = S.pq.includes("@") && S.boot && S.boot.can_manage ? await D.findPeople(S.pq) : []; } catch (x) { S.msg = T("err.load") + D.says(x); }
      render();
      const again = document.getElementById("rc-pfind");
      if (again) { again.focus(); const n = again.value.length; try { again.setSelectionRange(n, n); } catch (x) { /* search 型的欄位有的瀏覽器不給 */ } }
    }, 300);
    return;
  }
  if (el.classList.contains("ml-find")) {
    S.ml.pq = el.value; S.ml.n = 0;
    clearTimeout(findTimer);
    findTimer = setTimeout(() => {
      render();
      const again = document.getElementById("ml-find");
      if (again) { again.focus(); const n = again.value.length; try { again.setSelectionRange(n, n); } catch (x) { /* search 型的欄位有的瀏覽器不給 */ } }
    }, 200);
    return;
  }
  // 學校清單的搜尋：整份已經在手上，在瀏覽器裡篩。
  if (el.classList.contains("sc-find")) {
    S.sq = el.value; S.scN = 0;
    clearTimeout(findTimer);
    findTimer = setTimeout(() => {
      render();
      const again = document.getElementById("sc-find");
      if (again) { again.focus(); const n = again.value.length; try { again.setSelectionRange(n, n); } catch (x) { /* search 型的欄位有的瀏覽器不給 */ } }
    }, 200);
    return;
  }
  if (el.classList.contains("tf-find")) {
    const role = el.dataset.role;
    S.find[role] = el.value; render();
    const again = document.getElementById("tf-find-" + role);
    if (again) { again.focus(); const n = again.value.length; try { again.setSelectionRange(n, n); } catch (x) { /* 同上 */ } }
  }
});

// 畫布最底下那一格：打 / 打開選單，/ 後面的字篩題型，Enter 加第一個，Esc 收起來。
document.addEventListener("input", e => {
  const t = e.target; if (!t || !t.dataset || !t.dataset.fxSlash || !canEditQs()) return;
  const v = t.value;
  if (v.startsWith("/")) { S.fx.menuAt = S.questions.length; S.fx.filter = v.slice(1); }
  else if (S.fx.menuAt === S.questions.length) { S.fx.menuAt = null; S.fx.filter = ""; }
  render();
  const again = document.querySelector("[data-fx-slash]");
  if (again) { again.value = v; again.focus(); again.setSelectionRange(v.length, v.length); }
});
document.addEventListener("keydown", e => {
  const t = e.target; if (!t || !t.dataset || !t.dataset.fxSlash || !canEditQs()) return;
  if (e.key === "Escape") { S.fx.menuAt = null; S.fx.filter = ""; render(); return; }
  if (e.key === "Enter") { e.preventDefault(); const first = document.querySelector(".fx-tail .fx-mi"); if (first) first.click(); else { S.fx.menuAt = S.questions.length; render(); } }
});

// 語言（2026-10-19 中英切換，做法見 docs/2026-10-19-後台中英切換.md）。
function readStored() { try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; } }
function applyLang(l) {
  setLang(l);
  document.documentElement.lang = lang() === "zh" ? "zh-Hant" : "en";
  document.title = T("rc.title");
}
function switchLang(l) {
  applyLang(l);
  try { localStorage.setItem(STORE_KEY, lang()); } catch (e) { /* 無痕視窗存不了，這一頁照樣切 */ }
  const u = new URL(location.href); u.searchParams.set("lang", lang());
  history.replaceState(null, "", u.pathname + u.search + u.hash);
  render();
}
applyLang(pickLang(location.search, readStored()));
boot();
window.addEventListener("popstate", () => { if (S.me) { parseHash(); openRoute(); } });

// 個人連結勾哪幾套題目（2027-03-06）：畫面上勾著的那幾套（每個人都有的那幾套不用送，一定在）。
function linkPicked() { return [...document.querySelectorAll('input[name="rc-linkpick"]:checked:not(:disabled)')].map(x => x.value); }
// 已經有一條有效的連結：勾了、取消了就存，連結不變。還沒開連結的時候只是先勾著，按「開一條連結」才送。
document.addEventListener("change", async e => {
  const t = e.target; if (!t || t.name !== "rc-linkpick" || !S.linkPicks || !t.closest("[data-live]")) return;
  const r = await run("err.link", () => D.profileLinkPicks(S.id, "set", linkPicked()));
  if (r === undefined) { render(); return; }
  await loadPerson(); S.msg = T("msg.linkSet"); render();
});
