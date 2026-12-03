// 後台「人與權限」那一組的邏輯：幹部名單（職級、名字、職位、team 標籤）、工作區與指派、屆別與結束這一屆、
// 邀請碼、變動紀錄。2026-10-24 權限重新設計批 2，設計在 docs/2026-10-23-權限重新設計.md。
//
// 狀態只有一個 S，畫面只從 S 產生。**不在事件處理裡直接改 DOM**，一律改 S 再 render()。
// 每一顆按鈕背後都是資料庫的一支函式，門在那裡（require_president / require_senior / can_manage）；
// 這裡少畫一顆按鈕不是安全機制。
import * as AUTH from "../../../shared/auth.js";
import { navHTML } from "../../../shared/nav.js";
import * as D from "./data.js";
import * as UI from "./ui.js";
import { T, lang, setLang, pickLang, STORE_KEY } from "./strings.js";

const HERE = "/admin/people/";

let S = {
  user: null, me: null, down: false, busy: false, msg: "",
  view: "roster",          // roster | person | person-new | workspaces | terms | invites | changes
  // 一定要有初始值：載入失敗之後再 render 一次不能整頁空白。
  people: [], terms: [], changes: [],
  filter: { term: null, team: "", q: "" }, // term 為 null 表示「這一屆」（rosterHTML 自己找 current）；q 是找名字
  afterEnd: null,                          // 結束這一屆之後名單最上面那一段 { term, kept: [profile_id…] }
  person: null, personDraft: null, remove: null, newDraft: null,
  workspaces: [], wsSel: null, members: [], wsDraft: null, grp: null,
  termDraft: null, end: null,
  invites: [], inviteDraft: null,
  // 把老幹部請回來（2026-11-07）：名單上勾起來要一起寄的人與每一列填的 email（bulk），邀請狀態 roster_invites() 合進 people 的 invite 欄。
  bulk: null,
  // 回報與許願的收件匣（2026-11-25）：全部的、圖的連結、看哪一種狀態、打到一半的備註、還沒處理的有幾則（側欄的數字）
  feedback: [], fbUrls: {}, fbF: { st: "new" }, fbDrafts: {}, fbNew: 0,
};

const root = () => document.getElementById("bt-root");
// **這只是畫面。真正的門在資料庫。** senior 是 Co-President 或 Senior Adviser（跟 is_senior() 同一條規則）；
// 發碼、改名、刪人、改職級、結束這一屆只有 Co-President（pres），函式第一句會擋。
const isSenior = () => !!S.me && !!S.me.senior;
const isPres = () => !!S.me && !!S.me.pres;
const val = id => { const el = document.getElementById(id); return el ? String(el.value || "").trim() : ""; };
const findPerson = id => S.people.find(p => p.person_id === id);
const pname = p => UI.namesOf({ name_zh: p.name_zh, name_en: p.name_en }).name;

function render() {
  const el = root();
  if (!el) return;
  const nav = S.me ? navHTML({ current: "people", role: S.me.role, name: S.me.name, board: S.me.board }) : "";

  if (S.down) { el.innerHTML = UI.shellHTML(nav, "", UI.downHTML(S.downErr)); return; }
  if (!S.user) { location.replace("../../app/?next=admin-people"); return; }
  if (!S.me || S.me.role !== "cadre") { el.innerHTML = UI.shellHTML(nav, "", UI.notCadreHTML()); return; }
  if (!isSenior()) { UI.railBefore(el); el.innerHTML = UI.shellHTML(nav, UI.railHTML("people", "", S.me), UI.noAccessHTML(S.me)); UI.railAfter(el); return; }

  const filter = { term: S.filter.term || (UI.currentTerm(S.terms) || {}).id || "all", team: S.filter.team, noacc: !!S.filter.noacc, open: !!S.filter.open };
  let body, tab = "roster";
  if (S.view === "invites") { body = UI.invitesPageHTML(S.inviteList, S.invites, S.terms, S.msg, S.busy, S.inviteNew, S.inviteDraft, isPres(), batchOpen(), S.people); tab = "invites"; }
  else if (S.view === "changes") { body = UI.changesHTML(S.changes, S.people, S.msg); tab = "changes"; }
  else if (S.view === "feedback") { body = UI.feedbackPageHTML(S.feedback, S.fbUrls, S.msg, S.busy, S.fbF, S.fbDrafts); tab = "feedback"; }
  else if (S.view === "workspaces") { body = UI.workspacesHTML(S.workspaces, S.wsSel, S.members, S.people, S.msg, S.busy, S.wsDraft, isSenior(), S.grp); tab = "workspaces"; }
  else if (S.view === "terms") { body = UI.termsHTML(S.terms, S.people, S.user.id, isPres(), S.msg, S.busy, S.termDraft, S.end); tab = "terms"; }
  else if (S.view === "person-new") body = UI.personNewHTML(S.terms, S.msg, S.busy, S.newDraft);
  else if (S.view === "person" && S.person) body = UI.personEditHTML(S.person, S.terms, S.user.id, isPres(), S.msg, S.busy, S.personDraft, S.people, S.remove, S.personEmail, S.workspaces, S.personFounder);
  else body = UI.rosterHTML(S.people, S.terms, S.user.id, isPres(), S.msg, S.busy, filter, S.workspaces, S.afterEnd, S.bulk);
  UI.railBefore(el); el.innerHTML = UI.shellHTML(nav, UI.railHTML("people", tab, S.me, { feedback: S.fbNew }), body); UI.railAfter(el);
  UI.afterRender(S, el);
}

// 側欄與頂欄先畫（2026-11-06，後台速度）：知道我是誰就先把外殼畫出來，內容那一格放骨架，資料回來 render() 整個換掉。
// S.me 從分頁快取拿幾乎不用等（shared/auth.js 的 whoAmI），所以外殼可以在第一趟資料回來之前就在。
function paintShell(tab) {
  const el = root();
  if (!el || !S.me) return;
  const nav = navHTML({ current: "people", role: S.me.role, name: S.me.name, board: S.me.board });
  UI.railBefore(el); el.innerHTML = UI.shellHTML(nav, UI.railHTML("people", tab || "", S.me), UI.skeletonHTML()); UI.railAfter(el);
  UI.afterRender(S, el);
  // 線上有沒有更新的版本（理由見 admin/src/main.js 同一段）。
  UI.checkVersion("../../");
}
// 開頁連不上先自己再試一次（兩秒後），第二次才顯示「資料庫休眠中」。
// 2026-10-23 盤點時 Settings 一次載入失敗就整頁變成那一句，重開就好；一次抖動不該讓人去寄信求救。
function retryBoot() { return new Promise(r => setTimeout(() => r(boot(true)), 2000)); }
async function boot(retried) {
  try {
    const who = await AUTH.currentUserDetailed();
    if (who.offline) { if (!retried) return retryBoot(); S.down = true; render(); return; }
    S.user = who.user;
    if (!S.user) { render(); return; }
    S.me = await D.loadMe(S.user.id);
    if (!S.me || S.me.role !== "cadre" || !isSenior()) { render(); return; }
    // ?tab= 或 #key 直接開某個分頁（README 的連結用得到）。
    const want = location.hash.slice(1) || new URLSearchParams(location.search).get("tab");
    paintShell(String(want || "").split("=")[0]);
    // 自動儲存（2026-11-06）掛在 #bt-root 上一次，之後 render() 只換裡面的 innerHTML，監聽還在。
    UI.bindAutosave(root(), onAutosave);
    await openTab(want);
    if (isSenior()) loadFeedbackCount();
  } catch (e) {
    if (AUTH.sessionGone(e)) { await AUTH.signOut(); location.replace("../../app/?next=admin-people"); return; }
    console.error(HERE + " 載入失敗：", e);
    if (!retried) return retryBoot();
    S.downErr = String(e && e.message || e); S.down = true; render();
  }
}

async function openTab(key, ws) {
  key = String(key || "");
  // #ws=<代號>：直接開某一個工作區；#person=<id>：直接開某一個人（屆別結束之後那一段、總覽都連這種網址）。
  if (key.startsWith("ws=")) return openWorkspaces(decodeURIComponent(key.slice(3)));
  if (key.startsWith("person=")) {
    await openRoster();
    const p = findPerson(decodeURIComponent(key.slice(7)));
    if (p) { S.person = p; S.personDraft = null; S.remove = null; S.view = "person"; render(); loadEmail(p); }
    return;
  }
  if (key === "invites") return openInvites();
  if (key === "changes") return openRoster(false, "changes");
  if (key === "feedback") return openFeedback();
  if (key === "workspaces") return openWorkspaces(ws);
  if (key === "terms") return openTerms();
  return openRoster();
}

// 名單、屆別、變動紀錄三個查詢一起發。紀錄載不到不該讓名單打不開（遷移檔還沒跑的時候），各自接住。
async function loadCore(keepMsg) {
  if (!keepMsg) S.msg = "";
  const [people, terms, changes, workspaces, rosterInv] = await Promise.all([
    D.loadPeople(),
    D.loadTerms().catch(e => { S.msg = T("err.termsLoad") + D.says(e); return []; }),
    D.loadRoleChanges().catch(e => { S.msg = T("err.changesLoad") + D.says(e); return []; }),
    D.loadWorkspaces().catch(() => []),
    // 2026-11-07 沒有帳號的人的邀請狀態。遷移檔還沒跑的時候載不到，名單照畫、徽章不印。
    D.loadRosterInvites().catch(e => { S.msg = T("err.inviteStatus") + D.says(e); return null; }),
  ]);
  S.rosterInv = rosterInv;
  S.people = UI.mergeInvites(people || [], rosterInv); S.terms = terms; S.changes = changes; S.workspaces = workspaces || [];
  if (S.person) S.person = findPerson(S.person.person_id) || null;
}
// 回報與許願的收件匣（2026-11-25）。遷移檔還沒跑的時候函式不在，講要跑哪一支，不印資料庫的原話。
const fbSays = e => /Could not find the function|schema cache|PGRST202/i.test(String((e && e.message) || e)) ? T("err.fbSql") : D.says(e);
async function loadFeedback() {
  S.feedback = (await D.loadFeedback()) || [];
  S.fbNew = S.feedback.filter(x => x.status === "new").length;
  S.fbUrls = await D.feedbackPhotoUrls(S.feedback.flatMap(x => x.photos || []));
}
async function openFeedback(keepMsg) {
  S.busy = true; if (!keepMsg) S.msg = ""; S.view = "feedback"; render();
  try { await loadFeedback(); S.busy = false; }
  catch (e) { S.busy = false; S.feedback = []; S.msg = T("err.fbLoad") + fbSays(e); }
  render();
}
// 側欄那個數字：不在收件匣那一頁的時候也要有，所以進後台這一區就問一次（問不到就當 0，不擋別的頁）。
async function loadFeedbackCount() {
  try { const n = Number(await D.feedbackCount()) || 0; if (n !== S.fbNew) { S.fbNew = n; if (S.view !== "feedback") render(); } } catch (e) { /* 遷移檔還沒跑：沒有數字 */ }
}
async function openRoster(keepMsg, view) {
  S.busy = true; render();
  try { await loadCore(keepMsg); S.view = view || "roster"; S.busy = false; }
  catch (e) { S.busy = false; S.msg = T("err.rosterLoad") + D.says(e); S.view = "roster"; }
  render();
}
// 邀請頁（2026-10-29）：邀請清單（senior）加舊的批次碼（president 才讀得到，別人讀到空的就空的）。
async function openInvites(keepMsg) {
  S.busy = true; if (!keepMsg) S.msg = ""; render();
  try {
    if (!S.terms.length) await loadCore(true);
    S.inviteList = await D.loadInviteList();
    S.invites = isPres() ? await D.loadInvites().catch(() => []) : [];
    if (!S.inviteDraft) S.inviteDraft = { code: UI.suggestCode(), grants: "cadre", uses: 1, note: "" };
    S.view = "invites"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.inviteList") + D.says(e); S.view = "invites"; }
  render();
}
function readInviteForm() {
  const rank = val("in-rank"), team = UI.isOrgWide(rank) ? "" : val("in-team");
  const t = rank && rank !== "custom" ? UI.deriveTitle(rank, team) : { title_en: val("in-ten"), title_zh: val("in-tzh") };
  const picked = document.querySelector('input[name="in-attach"]:checked');
  return { email: val("in-email"), who: val("in-who") || "cadre:member", rank, team, term: val("in-term"),
           name_zh: val("in-zh"), name_en: val("in-en"), title_en: rank ? t.title_en : "", title_zh: rank ? t.title_zh : "",
           line: val("in-line"), note: val("in-note"),
           // 2026-11-07：掛到名單上哪一筆（某一筆的 id、"__new"、或空的表示還沒選）。candidates 是資料庫回的同名清單，留著重畫還在。
           attach: picked ? picked.value : "", candidates: (S.inviteNew && S.inviteNew.candidates) || null };
}
// 整個工作區（2026-12-27）：選中的那一塊有哪幾格、叫什麼。
const grpTeam = () => String(S.wsSel || "").slice(6);
const grpCells = () => UI.wsGroupCells(S.workspaces, grpTeam(), S.people);
const grpName = () => grpTeam() === UI.SENIOR ? T("ws.senior") : grpTeam() ? grpTeam().replace(/\s*Team$/i, "") : T("ws.board");
// 一批派與移出，每一筆記原本的等級（沒有 = null），復原就照原本的裝回去。
async function grpApply(ops) {
  const was = ops.map(o => ({ id: o.id, ws: o.ws, level: ((S.grp || {})[o.ws] || []).find(m => m.user_id === o.id)?.level || null }));
  const run1 = o => o.level ? D.assign(o.id, o.ws, o.level) : D.unassign(o.id, o.ws);
  const out = await Promise.all(ops.map(o => run1(o).then(() => null, e => ({ o, e }))));
  const failed = out.filter(Boolean);
  const done = was.filter((w, i) => !out[i]);
  if (done.length) S.undo = async () => { const r = await run("err.assign", () => Promise.all(done.map(run1))); if (r !== undefined) { S.msg = T("msg.grpUndone"); await openWorkspaces(null, true); } };
  return failed;
}
// 跳出來那一格（2026-11-28）：開著的時候游標放在裡面；按了某一顆重畫之後，游標放回那一顆。Esc 或點旁邊暗的地方關掉。
function focusDialog() {
  const box = document.querySelector(".ro-dlg"); if (!box) return;
  const f = S.dlgFocus, again = f ? box.querySelector(`[data-act="${f.act}"]${f.ws ? `[data-ws="${CSS.escape(f.ws)}"]` : ""}[data-lv="${f.lv}"]`) : null;
  (again || box).focus({ preventScroll: true });
}
function closeDialog() {
  if (!(S.wsDraft || {}).dlg) return;
  const back = S.wsDraft.dlg.ids.length === 1 ? S.wsDraft.dlg.ids[0] : "";
  S.wsDraft = Object.assign({}, S.wsDraft, { dlg: null }); S.ask = null; render();
  const btn = back && document.querySelector(`.ro-who[data-ids="${CSS.escape(back)}"]`); if (btn) btn.focus({ preventScroll: true });
}
document.addEventListener("click", e => { if (e.target && e.target.classList && e.target.classList.contains("ro-dlg-bg")) closeDialog(); });
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || !(S.wsDraft || {}).dlg) return;
  if (S.ask) return;  // 先關確認框（mountAsk 自己處理）
  e.preventDefault(); closeDialog();
});
const grpFailMsg = failed => { const p = S.people.find(x => x.profile_id === failed[0].o.id); return T("err.assignSome") + (p ? pname(p) : "") + T("punct.colon") + D.says(failed[0].e); };
async function openWorkspaces(ws, keepMsg) {
  S.busy = true; if (!keepMsg) S.msg = ""; render();
  try {
    if (!S.people.length) await loadCore(true);
    // 名單每次一起重讀（2027-01-27）：誰在 Senior 看的是名單上每個人的 workspaces，
    // 剛把人移進或移出 Senior，「全部（Senior）」那一列要跟著變。讀不到就留著舊的。
    const [wsl, ppl] = await Promise.all([D.loadWorkspaces(), D.loadPeople().catch(() => null)]);
    S.workspaces = wsl;
    if (Array.isArray(ppl)) S.people = UI.mergeInvites(ppl, S.rosterInv);
    if (ws) S.wsSel = ws;
    if (S.wsSel && !UI.isGroupSel(S.wsSel) && !S.workspaces.some(w => w.id === S.wsSel)) S.wsSel = null;
    S.grp = null;
    if (UI.isGroupSel(S.wsSel)) {
      // 整個工作區（2026-12-27）：那一塊裡每一格的成員都讀，併成一個人一列。
      const cells = grpCells(), out = {};
      await Promise.all(cells.map(c => D.loadMembers(c.id).then(r => { out[c.id] = r || []; }, e => { S.msg = T("err.membersLoad") + D.says(e); out[c.id] = []; })));
      S.grp = out; S.members = UI.grpUnion(cells, out);
    } else S.members = S.wsSel ? await D.loadMembers(S.wsSel).catch(e => { S.msg = T("err.membersLoad") + D.says(e); return []; }) : [];
    S.view = "workspaces"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.wsLoad") + D.says(e); S.view = "workspaces"; }
  render();
}
async function openTerms(keepMsg) {
  S.busy = true; render();
  try { await loadCore(keepMsg); S.view = "terms"; S.busy = false; }
  catch (e) { S.busy = false; S.msg = T("err.termsLoad") + D.says(e); S.view = "terms"; }
  render();
}
// ── 帳號跟著職位走（2027-02-11）──
const curId = () => (UI.currentTerm(S.terms) || {}).id || "";
// 要刪的這一筆是不是他這一屆最後一筆職位。自己的不算（不能把自己降下來）。
const isLast = (p, term) => UI.lastPosition(p, term, curId()) && p.profile_id !== (S.user || {}).id;
// 刪掉最後一筆之後把帳號對回去，回一句接在訊息後面的話。那一支還不在資料庫裡（遷移檔還沒跑）或沒成功：不擋，回空字串，
// 那個人的頁面最上面還有那一段與那一顆鈕。
async function followNote(p) {
  try { const r = await D.accountFollow(p.person_id); return r && r.changed ? (lang() === "en" ? " " : "") + T("msg.acctNow", { name: pname(p), role: T("role." + r.role) }) : ""; }
  catch (e) { return ""; }
}
// 做完一件事之後回到同一個人的頁面（名單重讀，人用 person_id 再找一次）。
async function reopenPerson(id, msg) {
  S.msg = msg || "";
  try { await loadCore(true); } catch (e) { S.msg += T("err.rosterLoad") + D.says(e); }
  S.person = findPerson(id) || null; S.personDraft = null; S.remove = null;
  S.view = S.person ? "person" : "roster"; S.busy = false; render();
  if (S.person && S.personEmail === undefined) loadEmail(S.person);
}
// 註冊用的 email（2026-10-26）：另外叫一次 person_email()，回來再重畫那一行。沒有帳號不叫。
// 載不到不擋整頁，只是那一行停在「載入中」。
async function loadEmail(p) {
  S.personEmail = undefined; S.personFounder = null;
  if (!p || !p.profile_id) { S.personEmail = null; return; }
  // 創辦人的狀態（2026-11-24）跟 email 一起問。載不到（那支遷移檔還沒跑）就是 null，那一段不出現，不擋別的。
  const fq = D.founderStatus(p.person_id).catch(() => null);
  try { S.personEmail = await D.personEmail(p.person_id); } catch (e) { S.personEmail = undefined; }
  S.personFounder = await fq;
  if (S.person && S.person.person_id === p.person_id) render();
}
// 批次面板上填的東西收進 S.bulk（重畫不會掉）：每一列的 email 與語言、全部套用的語言。
function readBulk() {
  if (!S.bulk) S.bulk = { ticked: [], emails: {}, langs: {}, lang: lang(), results: null };
  S.bulk.emails = S.bulk.emails || {}; S.bulk.langs = S.bulk.langs || {};
  const g = document.getElementById("bk-lang"); if (g) S.bulk.lang = g.value || lang();
  for (const id of S.bulk.ticked || []) {
    const e = document.getElementById("bk-email-" + id); if (e) S.bulk.emails[id] = e.value;
    const l = document.getElementById("bk-lang-" + id); if (l) S.bulk.langs[id] = l.value || "";
  }
}
async function run(label, fn) {
  S.busy = true; S.msg = ""; render();
  try { return await fn(); }
  catch (err) { S.busy = false; S.msg = T(label) + D.says(err); render(); return undefined; }
}

// 改一個人那一頁的表單值。只讀畫面上開著的欄位；關著的（自己的職級、Senior Adviser 看到的名字）照原值。
// 這一屆的職位是一張清單（2026-10-26）：每一列 { orig, title_zh, title_en, team }，orig 是原本的 team（新加的是 null）。
function readPosRows(p, termId) {
  const els = [...document.querySelectorAll("[data-posrow]")];
  if (!els.length && !document.getElementById("pk-term")) {
    return UI.positionsFor(p, termId).map(x => ({ orig: x.team || "", title_zh: x.title_zh || "", title_en: x.title_en || "", team: x.team || "" }));
  }
  return els.map(el => {
    const i = el.dataset.posrow;
    const rank = val(`pk-rank-${i}`), team = UI.isOrgWide(rank) ? "" : val(`pk-pteam-${i}`);
    const t = rank && rank !== "custom" ? UI.deriveTitle(rank, team) : { title_zh: val(`pk-tzh-${i}`), title_en: val(`pk-ten-${i}`) };
    return { orig: el.dataset.isnew === "1" ? null : (el.dataset.orig || ""), rank, title_zh: t.title_zh, title_en: t.title_en, team };
  });
}
function readPersonForm(p) {
  const termId = val("pk-term") || (S.personDraft && S.personDraft.term) || (UI.currentTerm(S.terms) || {}).id || "";
  return {
    name_zh: document.getElementById("pk-zh") && !document.getElementById("pk-zh").disabled ? val("pk-zh") : (p.name_zh || ""),
    name_en: document.getElementById("pk-en") && !document.getElementById("pk-en").disabled ? val("pk-en") : (p.name_en || ""),
    term: termId,
    rows: readPosRows(p, termId),
    team: document.querySelector('input[name="team"]')
      ? [...document.querySelectorAll('input[name="team"]:checked')].map(x => x.value.trim()).filter(Boolean).join(", ")
      : (p.team || ""),
    code: val("pk-code"),
  };
}

// ── 自動儲存（2026-11-06，Paul：「每一格都像 Workspaces 那一頁一樣，改了就存」）────────────────
// 這個資料夾只有一張表單走自動儲存：改一個人（person-save）。bindAutosave 在 boot 掛一次，欄位停下來就進這裡。
// 規矩在 ui.js 那一段：讀表單、叫原本那幾支 D.xxx（資料層一行沒改）、成功只改 S **不 render()**（人可能還在打字）、
// 小字變「存好了」加左下角 toast；失敗小字變「沒存進去」加錯誤 toast，欄位不清。
// 容器會在存的途中被 render() 換掉（職位下拉一換就重畫一次），所以回報狀態時用 act 再找一次現在畫面上那一個。
const dirty = UI.dirtyTracker();
function liveBox(box) {
  const el = root() ? root().querySelector(`[data-autosave="${box.dataset.autosave}"]` + (box.dataset.id ? `[data-id="${box.dataset.id}"]` : "")) : null;
  return el || box;
}
async function onAutosave(act, box) {
  if (act !== "person-save") return;
  const p = findPerson(box.dataset.id); if (!p) return;
  await savePerson(p, box);
}
// 改一個人那張表單要做的事，跟原本那顆鈕同樣幾步、同樣的訊息（職級、名字、職位、team 標籤，照順序，每一步記進變動紀錄）。
// 差別只有三件：沒改到東西就安靜地不送（不再印「沒有改到任何東西」）；一列職位選了「自訂」還沒打名稱先跳過，不當錯誤
// （打字打到一半是正常的）；做完**不 render()**，只把名單重讀進 S 並把表單列上的 data-orig 對上新值，下一次比對才不會再做一次。
async function savePerson(p, box) {
  const f = readPersonForm(p);
  S.personDraft = f;
  const key = "person-save:" + p.person_id, serial = JSON.stringify({ name_zh: f.name_zh, name_en: f.name_en, term: f.term, rows: f.rows, team: f.team });
  if (!dirty.changed(key, serial)) return;
  const fail = text => { UI.autosaveState(liveBox(box), "failed"); UI.toast(text); };
  const cadre = !!p.profile_id && p.role === "cadre";
  const nameChanged = f.name_zh !== (p.name_zh || "") || f.name_en !== (p.name_en || "");
  // 職位清單的差異：原本那一筆（orig）改了名稱或換了 team，或新加的一列有填。
  // 換了 team 等於「刪舊的那一筆、存一筆新的」，因為唯一鍵是 人 × 屆 × team。
  const posOps = [], savedRows = [];
  const seenTeams = new Set();
  for (let i = 0; i < f.rows.length; i++) {
    const r = f.rows[i];
    if (!r.title_zh && !r.title_en) continue;
    if (seenTeams.has(r.team)) { fail(T("err.posTeamDup")); return; }
    seenTeams.add(r.team);
    const before = r.orig == null ? null : UI.positionsFor(p, f.term).find(x => (x.team || "") === r.orig);
    const same = before && (before.title_zh || "") === r.title_zh && (before.title_en || "") === r.title_en && (before.team || "") === r.team;
    if (same) continue;
    if (before && (before.team || "") !== r.team) posOps.push({ del: r.orig });
    posOps.push({ set: r }); savedRows.push(i);
  }
  const teamChanged = cadre && UI.parseTeams(f.team).join("|") !== UI.parseTeams(p.team).join("|");
  if (!nameChanged && !posOps.length && !teamChanged) { dirty.mark(key, serial); return; }
  if (nameChanged && !f.name_zh && !f.name_en) { fail(T("err.nameRequired")); return; }
  UI.autosaveState(box, "saving");
  const done = [];
  try {
    if (nameChanged) { await D.renamePerson(p.person_id, f.name_zh, f.name_en); done.push(T("msg.nameTo", { name: f.name_zh || f.name_en })); }
    for (const op of posOps) {
      if (op.del != null) { await D.deletePosition(p.person_id, f.term, op.del); done.push(T("msg.positionGone", { term: f.term })); }
      else { await D.setPosition(p.person_id, f.term, op.set.title_zh, op.set.title_en, op.set.team); done.push(T("msg.positionTo", { term: f.term, title: op.set.title_en || op.set.title_zh })); }
    }
    if (teamChanged) { await D.setTeam(p.profile_id, f.team); done.push(T("msg.teamTo", { team: f.team || T("value.none") })); }
    await syncPerson(p.person_id, f, savedRows);
    dirty.mark(key, serial);
    // 2027-01-28：職級從這一屆的職位算，職位帶的預設工作區也是資料庫自己勾的（2027-01-28-positions-are-ranks.sql）。
    // 存了職位之後職級或存取變了，整頁重畫一次，存取那張格子才看得到剛勾上的。
    const accessOf = x => JSON.stringify([x.board_role || "", (x.workspaces || []).map(w => w.id + ":" + w.level).sort()]);
    if (posOps.length && S.person && accessOf(S.person) !== accessOf(p)) render();
    UI.autosaveState(liveBox(box), "saved");
    UI.toast(T("msg.personSaved", { name: f.name_zh || f.name_en || pname(p), done: done.join(T("punct.list")) }));
  } catch (err) {
    // 前面幾步做好了、後面那一步沒做到要講清楚，不然他會把做好的那一半再做一次。
    UI.autosaveState(liveBox(box), "failed");
    UI.toast((done.length ? T("msg.partial", { done: done.join(T("punct.list")) }) : "") + T("err.save") + D.says(err));
    if (done.length) { try { await syncPerson(p.person_id, f, []); } catch (x) { /* 名單重讀不到，下一次存會再比一次 */ } }
  }
}
// 存完把 S 跟上（名單、變動紀錄重讀，S.person 換成新的那一筆），不重畫。
// 表單上每一列職位的 data-orig 要對上剛存進去的 team，S.personDraft.rows 也是，不然下一次比對會以為又換了 team。
async function syncPerson(personId, f, savedRows) {
  await loadCore(true);
  if (!S.person || S.person.person_id !== personId) return;
  const live = root() ? root().querySelector('[data-autosave="person-save"]') : null;
  // 職位下拉一換，document 那邊的 change 會再讀一次表單換掉 S.personDraft，所以兩份都對：讀進來那一份 f，與現在的 S.personDraft。
  const draftRows = (S.personDraft && Array.isArray(S.personDraft.rows)) ? S.personDraft.rows : [];
  for (const i of savedRows) {
    const r = f.rows[i]; if (!r) continue;
    r.orig = r.team;
    if (draftRows[i] && draftRows[i] !== r) draftRows[i].orig = r.team;
    const el = live ? live.querySelector(`[data-posrow="${i}"]`) : null;
    if (el) { el.dataset.orig = r.team; el.dataset.isnew = "0"; }
  }
}

document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;
  // ── 回報與許願的收件匣（2026-11-25）──
  if (act === "fb-st") { S.fbF = { st: b.dataset.v || "new" }; S.msg = ""; render(); return; }
  if (act === "fb-note-save") {
    const id = b.dataset.id, row = S.feedback.find(x => x.id === id); if (!row) return;
    const inp = document.querySelector(`[data-fb-note="${id}"]`), note = inp ? inp.value : (row.note || "");
    S.busy = true; S.msg = ""; render();
    try { await D.setFeedback(id, row.status, note); delete S.fbDrafts[id]; await loadFeedback(); S.busy = false; S.msg = T("msg.fbSaved"); }
    catch (err) { S.busy = false; S.msg = T("err.fbSave") + fbSays(err); }
    render(); return;
  }

  if (act === "retry") { location.reload(); return; }
  if (act === "ask-cancel") {
    UI.cancelAsk(S, root()); return;
  }
  if (act === "lang") { switchLang(b.dataset.lang); return; }
  if (act === "signout") { await AUTH.signOut(); location.replace("../../app/"); return; }
  if (act === "tab") {
    e.preventDefault(); S.msg = "";
    history.pushState(null, "", "#" + b.dataset.t);
    await openTab(b.dataset.t, b.dataset.ws);
    return;
  }
  if (act === "roster-term") { S.filter.term = b.dataset.v || "all"; render(); return; }
  if (act === "roster-team") { S.filter.team = b.dataset.v || ""; render(); return; }
  if (act === "roster-filters") { S.filter.open = !S.filter.open; render(); return; }   // 篩選收在搜尋框右邊那一顆裡（2026-11-25）
  if (act === "roster-noacc") { S.filter.noacc = !S.filter.noacc; render(); return; }
  if (act === "roster-back") { S.person = null; S.personDraft = null; S.remove = null; S.newDraft = null; history.pushState(null, "", "#roster"); await openRoster(); return; }
  if (act === "after-dismiss") { S.afterEnd = null; render(); return; }

  // ── 一個人 ──────────────────────────────────────────────────────────
  if (act === "person-edit") {
    const p = findPerson(b.dataset.id);
    if (!p) { S.msg = T("err.noPerson"); render(); return; }
    S.person = p; S.personDraft = null; S.remove = null; S.view = "person"; S.msg = "";
    history.pushState(null, "", "#person=" + encodeURIComponent(p.person_id));
    render();
    loadEmail(p); return;
  }
  // person-save 那顆鈕 2026-11-06 拿掉了，改一個人那張表單改了就存（onAutosave → savePerson）。
  if (act === "position-delete") {
    const p = findPerson(b.dataset.id); if (!p) return;
    // 2027-02-11：這一屆最後一筆職位。刪之前講清楚他會不再是幹部；刪完叫 account_follow() 把帳號對回去。對自己不做（資料庫也擋）。
    const last = isLast(p, b.dataset.term);
    if (UI.needAsk(S, b, last ? T("confirm.deleteLast", { name: pname(p), term: b.dataset.term }) : T("confirm.deletePosition", { term: b.dataset.term, team: b.dataset.team || T("value.none") }))) return;
    const ok = await run("err.save", () => D.deletePosition(p.person_id, b.dataset.term, b.dataset.team || ""));
    if (ok !== undefined) await reopenPerson(p.person_id, T("msg.personSaved", { name: pname(p), done: T("msg.positionGone", { term: b.dataset.term }) }) + (last ? await followNote(p) : ""));
    return;
  }
  // 2027-02-11：那個人頁面最上面那一顆（「不再是幹部」或「照職位更新帳號」）。門在資料庫（Co-President 與 Senior Adviser），不能對自己。
  if (act === "account-follow") {
    const p = findPerson(b.dataset.id); if (!p || !p.profile_id) return;
    const plan = UI.accountPlan(p, curId()); if (!plan) return;
    const ws = Array.isArray(p.workspaces) ? p.workspaces : [];
    if (UI.needAsk(S, b, T(plan === "leave" ? "confirm.leave" : "confirm.join", { name: pname(p), n: ws.length }))) return;
    const r = await run("err.save", () => D.accountFollow(p.person_id));
    if (r !== undefined) await reopenPerson(p.person_id, r && r.changed ? T("msg.acctNow", { name: pname(p), role: T("role." + r.role) }) : T("msg.acctSame", { name: pname(p) }));
    return;
  }
  // 2026-12-04：這一屆沒有職位、帳號還在的人，Co-President 一顆收回存取：清掉帳號上的 team、拿掉每一個工作區。
  // 只叫既有的兩支（set_team、unassign），門在資料庫，每一筆照舊寫進變動紀錄。帳號與身分不動。
  if (act === "access-clear") {
    if (!isPres()) return;
    const p = findPerson(b.dataset.id); if (!p || !p.profile_id) return;
    const ws = Array.isArray(p.workspaces) ? p.workspaces : [];
    if (UI.needAsk(S, b, T("confirm.accessClear", { name: pname(p), n: ws.length }))) return;
    const ok = await run("err.save", async () => {
      if (UI.parseTeams(p.team).length) await D.setTeam(p.profile_id, "");
      for (const w of ws) await D.unassign(p.profile_id, w.id);
      return true;
    });
    if (ok !== undefined) await reopenPerson(p.person_id, T("msg.accessCleared", { name: pname(p) }));
    return;
  }
  // 職位清單加一列、拿掉還沒存的那一列：只動 S.personDraft.rows，重畫。
  if (act === "position-row-add" || act === "position-row-drop") {
    if (!S.person) return;
    const f = readPersonForm(S.person);
    if (act === "position-row-add") f.rows.push({ orig: null, title_zh: "", title_en: "", team: "" });
    else f.rows.splice(Number(b.dataset.i), 1);
    S.personDraft = f; render(); return;
  }
  if (act === "copy-email") {
    try { await navigator.clipboard.writeText(b.dataset.email); S.msg = T("msg.copied", { email: b.dataset.email }); }
    catch (e) { S.msg = T("err.copy"); }
    render(); return;
  }
  // 創辦人（2026-11-24）：標或取消。只有 Co-President（門在 set_founder() 裡）。標了不等於公開，要他本人在「設定」勾。
  if (act === "founder-set") {
    const p = findPerson(b.dataset.id); if (!p) return;
    const on = b.dataset.on === "1";
    const done = await run("err.founder", () => D.setFounder(p.person_id, on));
    // 新標的與重新標的都還沒同意（取消會把同意一起清掉），所以這裡直接知道狀態，不用再問一次。
    if (done !== undefined) { S.personFounder = { founder: on, consent: false }; await reopenPerson(p.person_id, T(on ? "msg.fdrMarked" : "msg.fdrUnmarked")); }
    return;
  }
  if (act === "person-code") {
    const p = findPerson(b.dataset.id); if (!p) return;
    const code = val("pk-code") || UI.suggestCode();
    const made = await run("err.issueCode", () => D.createInviteFor(p.person_id, code, pname(p)));
    if (made !== undefined) await reopenPerson(p.person_id, T("msg.codeIssued", { code: made }));
    return;
  }
  // ── 邀請回來（2026-11-07）：改一個人那一頁，沒有帳號的紀錄 ──────────
  if (act === "invite-back-send") {
    const p = findPerson(b.dataset.id); if (!p) return;
    const ib = { email: val("ib-email"), lang: val("ib-lang") || lang(), line: val("ib-line") };
    S.personDraft = Object.assign(readPersonForm(p), { ib });
    if (!ib.email) { S.msg = T("err.emailRequired"); render(); return; }
    const inv = p.invite, live = inv && ["queued", "sent", "failed", "opened"].includes(inv.status);
    // 還活著的邀請、email 沒改：等於重寄（換新碼、再排一封）。改了 email 資料庫會回 existing，叫人先撤銷。
    if (live && ib.email.toLowerCase() === String(inv.email || "").toLowerCase()) {
      const code = await run("err.resend", () => D.resendInvite(inv.code));
      if (code === undefined) return;
      let mailErr = ""; try { await D.sendMail(); } catch (e) { mailErr = D.says(e); }
      await reopenPerson(p.person_id, mailErr ? T("msg.invitedQueued", { code }) + mailErr : T("msg.resent", { email: ib.email, code }));
      return;
    }
    const r = await run("err.inviteBack", () => D.inviteBack(p.person_id, ib.email, ib.lang, ib.line));
    if (r === undefined) return;
    if (r && r.existing) { await reopenPerson(p.person_id, T("ib.existing", { code: r.code })); return; }
    let mailErr = ""; try { await D.sendMail(); } catch (e) { mailErr = D.says(e); }
    await reopenPerson(p.person_id, mailErr ? T("msg.invitedQueued", { code: r.code }) + mailErr : T("msg.invitedBack", { email: r.email || ib.email }));
    return;
  }
  if (act === "invite-back-resend") {
    const code = await run("err.resend", () => D.resendInvite(b.dataset.code));
    if (code === undefined) return;
    let mailErr = ""; try { await D.sendMail(); } catch (e) { mailErr = D.says(e); }
    await reopenPerson(b.dataset.id, mailErr ? T("msg.invitedQueued", { code }) + mailErr : T("msg.resent", { email: b.dataset.email, code }));
    return;
  }
  if (act === "invite-back-revoke") {
    if (UI.needAsk(S, b, T("confirm.revokeBack", { email: b.dataset.email }))) return;
    const ok = await run("err.revoke", () => D.revokeInvite(b.dataset.code));
    if (ok === undefined) return;
    await reopenPerson(b.dataset.id, T("msg.revoked", { email: b.dataset.email }));
    return;
  }
  // ── 一批（2026-11-07）：名單上勾起來的人，右邊那個面板 ─────────────
  if (act === "bulk-untick") { if (S.bulk) S.bulk.ticked = (S.bulk.ticked || []).filter(id => id !== b.dataset.id); render(); return; }
  if (act === "bulk-clear") { S.bulk = null; render(); return; }
  if (act === "bulk-send") {
    readBulk();
    const rows = UI.bulkRows(S.people, S.bulk);
    const { payload, missing } = UI.bulkPayload(rows);
    if (missing.length) { S.msg = T("bk.missing", { names: missing.map(id => { const p = findPerson(id); return p ? pname(p) : id; }).join(T("punct.list")) }); render(); return; }
    if (!payload.length) return;
    const res = await run("err.bulk", () => D.inviteBackMany(payload));
    if (res === undefined) return;
    let mailErr = ""; try { await D.sendMail(); } catch (e) { mailErr = D.says(e); }
    // 一列一個結果留在面板上；錯誤先過 says() 變成人看得懂的字。
    S.bulk.results = (res || []).map(r => Object.assign({}, r, { error: r.error ? D.says(new Error(r.error)) : "" }));
    S.msg = T("bk.summary", UI.bulkSummary(S.bulk.results)) + (mailErr ? " " + T("bk.mailNotSent") + mailErr : "");
    await openRoster(true);
    return;
  }
  if (act === "record-delete") {
    const p = findPerson(b.dataset.id); if (!p) return;
    if (UI.needAsk(S, b, T("confirm.deleteRecord", { name: pname(p) }))) return;
    const ok = await run("err.remove", () => D.deletePerson(p.person_id));
    if (ok !== undefined) { S.person = null; S.msg = T("msg.recordDeleted"); await openRoster(true); }
    return;
  }
  if (act === "member-remove") { S.remove = { typed: "" }; S.msg = ""; render(); return; }
  if (act === "member-remove-cancel") { S.remove = null; render(); return; }
  if (act === "member-remove-go") {
    const p = findPerson(b.dataset.id); if (!p) return;
    const typed = val("pk-confirm");
    S.remove = { typed };
    // 兩步確認：名字要打一模一樣。這是防手滑的，不是門；門在 remove_member() 第一句。
    if (typed !== b.dataset.name) { S.msg = T("err.nameMismatch"); render(); return; }
    const ok = await run("err.remove", () => D.removeMember(p.person_id));
    if (ok !== undefined) await reopenPerson(p.person_id, T("msg.removed", { name: pname(p) }));
    return;
  }
  if (act === "person-merge") {
    const keep = findPerson(b.dataset.keep), drop = findPerson(b.dataset.drop);
    if (!keep || !drop) return;
    if (UI.needAsk(S, b, T("confirm.merge", { keep: pname(keep), drop: pname(drop) }))) return;
    const ok = await run("err.merge", () => D.mergePeople(keep.person_id, drop.person_id));
    if (ok !== undefined) await reopenPerson(keep.person_id, T("msg.merged"));
    return;
  }
  if (act === "person-new") { S.newDraft = null; S.view = "person-new"; S.msg = ""; render(); return; }
  if (act === "person-create") {
    const rank = val("pn-rank"), pteam = UI.isOrgWide(rank) ? "" : val("pn-pteam");
    const t = rank && rank !== "custom" ? UI.deriveTitle(rank, pteam) : { title_en: val("pn-ten"), title_zh: val("pn-tzh") };
    const d = { name_zh: val("pn-zh"), name_en: val("pn-en"), term: val("pn-term"), rank, title_en: t.title_en, title_zh: t.title_zh, pteam, note: val("pn-note") };
    S.newDraft = d;
    if (!d.name_zh && !d.name_en) { S.msg = T("err.nameRequired"); render(); return; }
    if (!rank) { S.msg = T("err.rankRequired"); render(); return; }
    if (!d.title_zh && !d.title_en) { S.msg = T("err.titleRequired"); render(); return; }
    const id = await run("err.save", async () => {
      const pid = await D.addPerson(d.name_zh, d.name_en, d.note);
      await D.setPosition(pid, d.term, d.title_zh, d.title_en, d.pteam);
      return pid;
    });
    if (id !== undefined) { S.newDraft = null; S.msg = T("msg.personCreated", { name: d.name_zh || d.name_en }); await openRoster(true); S.filter.term = "all"; render(); }
    return;
  }

  // ── 工作區與指派 ───────────────────────────────────────────────────
  if (act === "ws-pick") {
    e.preventDefault(); S.wsDraft = null; history.pushState(null, "", "#ws=" + encodeURIComponent(b.dataset.ws)); await openWorkspaces(b.dataset.ws);
    // 2026-11-14：清單鋪滿整個寬度之後，成員在清單下面；點了直接捲到那裡。
    const pn = document.getElementById("ws-panel"); if (pn) pn.scrollIntoView({ block: "start" });
    return;
  }
  // 多選加人的 chip、全勾、全取消（2026-10-24）：右欄是 pk、新增表單是 npk。打字與勾選走 input / change。
  if (["pk-team", "pk-all", "pk-none", "pk-untick", "pk-selall", "pk-selnone"].includes(act) && S.view === "workspaces") { pkApply(b); render(); return; }
  // 一張名單（2026-11-28）：一格的頁面勾好幾個人，上面那一排一次改成同一級（「沒有」= 移出）。不在裡面的人也勾得到，改成看、改、管就是加進來。
  if (act === "ws-bulk") {
    const pk = (S.wsDraft || {}).pk || {}, level = pk.blevel || "edit", ws = S.wsSel;
    const now = Object.fromEntries(S.members.map(m => [m.user_id, m.level]));
    const ids = (pk.sel || []).filter(id => pkPeople().some(p => p.id === id) || now[id]);
    const to = level === "none" ? null : level;
    const ops = ids.filter(id => (now[id] || null) !== to).map(id => ({ id, ws, level: to }));
    if (!ops.length) { S.wsDraft = Object.assign({}, S.wsDraft, { pk: Object.assign({}, pk, { sel: [] }) }); S.msg = T("msg.maLevel", { n: ids.length, level: UI.levelLabel(level) }); render(); return; }
    const nOut = ops.filter(o => !o.level).length;
    if (nOut && UI.needAsk(S, b, T("confirm.maRemove", { n: nOut }))) return;
    S.grp = { [ws]: S.members };  // grpApply 從 S.grp 讀原本的等級，復原才裝得回去
    S.busy = true; S.msg = ""; render();
    const failed = await grpApply(ops);
    S.busy = false;
    S.wsDraft = Object.assign({}, S.wsDraft, { pk: Object.assign({}, pk, { sel: [] }) });
    S.msg = failed.length ? grpFailMsg(failed) : to ? T("msg.maLevel", { n: ids.length, level: UI.levelLabel(level) }) : T("msg.maRemoved", { n: nOut });
    await openWorkspaces(null, true);
    return;
  }
  // 整個工作區（2026-11-28）：點一個人或「一次改 N 個人」，畫面中間跳出一格（UI.wsDialogHTML）。狀態在 S.wsDraft.dlg = { ids, set: { 格子 id: 等級 } }。
  if (act === "grp-open") {
    const ids = String(b.dataset.ids || "").split(",").filter(Boolean); if (!ids.length) return;
    S.wsDraft = Object.assign({}, S.wsDraft, { dlg: { ids, set: {} } }); S.dlgFocus = null; render(); focusDialog(); return;
  }
  if (act === "dlg-close") { closeDialog(); return; }
  if ((act === "dlg-all" || act === "dlg-set") && (S.wsDraft || {}).dlg) {
    const dlg = S.wsDraft.dlg, lv = b.dataset.lv || "", set = Object.assign({}, dlg.set);
    // 好幾個人的時候，再點一次自己選的那一顆就是取消（這一樣不改）。沒有「不動」那一顆了（2026-11-28）。
    const undo = act === "dlg-set" && dlg.ids.length > 1 && set[b.dataset.ws] === lv;
    for (const c of act === "dlg-all" ? grpCells() : grpCells().filter(x => x.id === b.dataset.ws)) { if (lv && !undo) set[c.id] = lv; else delete set[c.id]; }
    S.wsDraft = Object.assign({}, S.wsDraft, { dlg: Object.assign({}, dlg, { set }) });
    S.dlgFocus = { act, ws: b.dataset.ws || "", lv }; render(); focusDialog(); return;
  }
  if (act === "dlg-save" && (S.wsDraft || {}).dlg) {
    const dlg = S.wsDraft.dlg, ops = UI.wsDialogOps(grpCells(), S.grp, dlg);
    if (!ops.length) return;
    const nOut = ops.filter(o => !o.level).length;
    if (nOut && dlg.ids.length > 1 && UI.needAsk(S, b, T("confirm.dlgRemove", { n: nOut }))) return;
    S.busy = true; S.msg = ""; render();
    const failed = await grpApply(ops);
    S.busy = false;
    const one = dlg.ids.length === 1, p = one ? S.people.find(x => x.profile_id === dlg.ids[0]) : null;
    S.wsDraft = Object.assign({}, S.wsDraft, { dlg: null, pk: Object.assign({}, (S.wsDraft || {}).pk, { sel: [] }) });
    S.msg = failed.length ? grpFailMsg(failed) : one ? T("msg.dlgSavedOne", { name: p ? pname(p) : "", n: ops.length, ws: grpName() }) : T("msg.dlgSavedN", { n: dlg.ids.length, m: ops.length, ws: grpName() });
    await openWorkspaces(null, true);
    return;
  }
  if (act === "ws-cleanup") {
    // 清掉靠職級就有一切的人身上多餘的指派（2026-10-24）。復原是照原本的等級派回去。
    const ws = S.wsSel, ids = String(b.dataset.ids || "").split(",").filter(Boolean);
    const was = ids.map(id => ({ id, level: (S.members.find(m => m.user_id === id) || {}).level || "view" }));
    if (!ids.length) return;
    const ok = await run("err.unassign", async () => { for (const id of ids) await D.unassign(id, ws); return true; });
    if (ok !== undefined) {
      S.msg = T("msg.cleaned", { n: ids.length });
      S.undo = async () => { const r = await run("err.assign", async () => { for (const w of was) await D.assign(w.id, ws, w.level); return true; }); if (r !== undefined) { S.msg = T("msg.uncleaned", { n: was.length }); await openWorkspaces(null, true); } };
      await openWorkspaces(null, true);
    }
    return;
  }
  if (act === "ws-create") {
    // 一開始就放進去的人（2026-10-24 改成多選那一塊）：勾起來的人都是同一個等級。
    const npk = (S.wsDraft || {}).npk || {};
    const members = UI.pkPicked(pkPeople(), [], npk).map(id => ({ id, level: npk.level || "view" }));
    const d = Object.assign({}, S.wsDraft, { slug: val("wsn-slug") || UI.slugify(val("wsn-en")), title_zh: val("wsn-zh"), title_en: val("wsn-en"), owner: val("wsn-owner"), members });
    S.wsDraft = d;
    // 2026-12-26：開的是專案（create_project 把它在哪個工作區存起來），不再靠擁有人的 team 推。擁有人另外派成「管」。
    const id = await run("err.createWs", () => D.createProject(d.team || null, d.slug, d.title_zh, d.title_en));
    if (id === undefined) return;
    if (d.owner && !members.some(m => m.id === d.owner)) members.unshift({ id: d.owner, level: "manage" });
    // 建好了再派人，一個一個送；中途有人派不進去，講清楚是誰，前面派好的留著。
    let n = 0;
    for (const m of members) {
      try { await D.assign(m.id, id, m.level); n++; }
      catch (err) {
        const p = S.people.find(x => x.profile_id === m.id);
        S.busy = false; S.wsDraft = Object.assign({}, d, { npk: Object.assign({}, npk, { ticked: members.slice(n).map(m => m.id) }) });
        S.msg = T("err.wsMembers") + (p ? pname(p) + T("punct.colon") : "") + D.says(err);
        await openWorkspaces(id, true); return;
      }
    }
    UI.setFoldOpen("ws-new", false); S.wsDraft = null; S.msg = T("msg.wsCreatedWith", { name: d.title_en || d.title_zh || id, n });
    await openWorkspaces(id, true);
    return;
  }

  // ── 屆別 ───────────────────────────────────────────────────────────
  if (act === "term-create") {
    const nw = { id: val("tm-id"), zh: val("tm-zh"), en: val("tm-en"), starts: val("tm-starts"), ends: val("tm-ends") };
    S.termDraft = Object.assign({}, S.termDraft, { new: nw });
    const id = await run("err.createTerm", () => D.createTerm(nw.id, nw.zh, nw.en, nw.starts || null, nw.ends || null));
    if (id !== undefined) { UI.setFoldOpen("tm-new", false); S.termDraft = Object.assign({}, S.termDraft, { new: null }); S.msg = T("msg.termCreated", { id }); await openTerms(true); }
    return;
  }
  // 每一屆打開：把名單上的一個人加進去、或從那一屆拿掉（2026-11-26）。門在資料庫（set_position／delete_position：Co-President 與 Senior Adviser）。
  if (act === "term-add-person") {
    const term = b.dataset.term, who = val("tma-who-" + term), season = val("tma-season-" + term), team = val("tma-team-" + term), t = UI.termAddTitles(val("tma-title-" + term));
    if (!who) { S.msg = T("err.addNoWho"); render(); return; }
    const p = findPerson(who), name = p ? pname(p) : "";
    const ok = await run("err.addPerson", () => D.setPosition(who, term, t.zh, t.en, team));
    if (ok === undefined) return;
    let msg = T("msg.termAdded", { name, term });
    // 哪一季是另一支函式；那一支遷移檔還沒跑的話人還是加得進去，只是那一季沒存到，講一聲。
    if (season) { try { await D.setPositionSeason(who, term, team, season); } catch (e) { msg = T("msg.seasonLater"); } }
    UI.setFoldOpen("tm-ppl-" + term, true); S.msg = msg; await openTerms(true); return;
  }
  if (act === "term-drop-person") {
    const term = b.dataset.term, who = b.dataset.person, p = findPerson(who), name = p ? pname(p) : "";
    const last = !!p && isLast(p, term);
    if (UI.needAsk(S, b, last ? T("confirm.deleteLast", { name, term }) : T("tm.dropAsk", { name, term }))) return;
    const ok = await run("err.dropPerson", () => D.deletePosition(who, term, b.dataset.team || ""));
    if (ok === undefined) return;
    const note = last ? await followNote(p) : "";
    UI.setFoldOpen("tm-ppl-" + term, true); S.msg = T("msg.termDropped", { name, term }) + note; await openTerms(true); return;
  }
  if (act === "paste-preview" || act === "paste-cancel") {
    const ps = { term: val("tp-term"), text: val("tp-text") };
    if (act === "paste-preview") {
      ps.preview = UI.pasteParse(ps.text);
      if (!ps.preview.rows.length) { S.msg = T("err.pasteEmpty"); ps.preview = null; } else S.msg = "";
    } else S.msg = "";
    S.termDraft = Object.assign({}, S.termDraft, { paste: ps }); render(); return;
  }
  if (act === "paste-go") {
    const ps = (S.termDraft && S.termDraft.paste) || {};
    if (!ps.preview || !ps.preview.rows.length) { S.msg = T("err.pasteEmpty"); render(); return; }
    const n = await run("err.paste", () => D.importPositions(ps.term, ps.preview.rows));
    if (n !== undefined) { UI.setFoldOpen("tm-paste", false); S.termDraft = Object.assign({}, S.termDraft, { paste: null }); S.msg = T("msg.pasted", { n, term: ps.term }); await openTerms(true); }
    return;
  }
  // 結束這一屆：三步。每一步都把填的東西收進 S.end，重畫不會掉。
  if (act === "end-start") { S.end = { step: 1, next: { id: UI.nextTermId((UI.currentTerm(S.terms) || {}).id) }, keep: [S.user.id], typed: "" }; S.msg = ""; render(); return; }
  if (act === "end-cancel") { S.end = null; render(); return; }
  if (act === "end-step2") {
    const n = { id: val("en-id"), zh: val("en-zh"), en: val("en-en"), starts: val("en-starts"), ends: val("en-ends") };
    S.end = Object.assign({}, S.end, { next: n });
    if (!n.id || !n.starts || !n.ends) { S.msg = T("err.endDates"); render(); return; }
    S.end.step = 2; S.msg = ""; render(); return;
  }
  const readKeep = () => [...document.querySelectorAll('input[name="keep"]:checked')].map(x => x.value).concat([S.user.id]);
  if (act === "end-keep-all") { S.end = Object.assign({}, S.end, { keep: S.people.filter(p => p.profile_id && p.role === "cadre").map(p => p.profile_id) }); render(); return; }
  if (act === "end-keep-none") { S.end = Object.assign({}, S.end, { keep: [S.user.id] }); render(); return; }
  if (act === "end-back1") { S.end = Object.assign({}, S.end, { keep: readKeep(), step: 1 }); render(); return; }
  if (act === "end-step3") { S.end = Object.assign({}, S.end, { keep: readKeep(), step: 3 }); S.msg = ""; render(); return; }
  if (act === "end-back2") { S.end = Object.assign({}, S.end, { typed: val("en-typed"), step: 2 }); render(); return; }
  if (act === "end-go") {
    const typed = val("en-typed");
    S.end = Object.assign({}, S.end, { typed });
    const n = S.end.next || {};
    if (typed !== n.id) { S.msg = T("err.typedWrong"); render(); return; }
    const cur = UI.currentTerm(S.terms) || {};
    const keep = [...new Set(S.end.keep.concat([S.user.id]))];
    const r = await run("err.endTerm", () => D.endTerm(n.id, n.zh, n.en, n.starts, n.ends, keep));
    if (r !== undefined) {
      S.end = null;
      S.msg = T("msg.ended", { term: cur.id, next: r.term || n.id, stay: r.kept, go: r.alumni });
      S.afterEnd = { term: cur.id, kept: keep.filter(id => id !== S.user.id) };
      S.filter.term = null;
      await openRoster(true);
    }
    return;
  }

  // ── 邀請信（2026-10-29）────────────────────────────────────────────
  if (act === "invite-send") {
    const d = readInviteForm(); S.inviteNew = d;
    if (!d.email) { S.msg = T("err.emailRequired"); render(); return; }
    const grants = d.who.startsWith("cadre:") ? "cadre" : d.who;
    const boardRank = grants === "cadre" ? d.who.slice(6) : "";
    if (grants === "cadre" && !boardRank) { S.msg = T("err.rankRequired2"); render(); return; }
    if ((d.title_en || d.title_zh) && !d.term) { S.msg = T("err.termRequired"); render(); return; }
    // 2026-11-07：名單上有同名、沒有帳號的人就要先選（掛上去或建新的）。沒有同名的就讓資料庫自己對（它也會對一次，剛好一筆就掛）。
    const matches = Array.isArray(d.candidates) && d.candidates.length ? S.people.filter(p => d.candidates.includes(p.person_id)) : UI.nameMatches(S.people, d.name_zh, d.name_en);
    if (grants !== "intern" && matches.length && !d.attach) { S.msg = T("err.attachPick"); render(); return; }
    const person = d.attach === "__new" ? UI.NIL_UUID : (d.attach || null);
    let code;
    try {
      S.busy = true; S.msg = ""; render();
      code = await D.invitePerson({ email: d.email, grants, rank: boardRank, name_zh: d.name_zh, name_en: d.name_en,
        title_en: d.title_en, title_zh: d.title_zh, team: d.team, term: d.term, line: d.line, note: d.note, person });
      S.busy = false;
    } catch (err) {
      S.busy = false;
      // 資料庫自己撞到同名好幾筆：帶 id 回來，畫面畫同一個選擇器讓人選。
      const ids = UI.ambiguousIds(err);
      if (ids.length) S.inviteNew = Object.assign({}, d, { candidates: ids, attach: "" });
      S.msg = T("err.invite") + D.says(err); render(); return;
    }
    if (code === undefined) return;
    // 排進去了就立刻寄。寄不出去不是邀請失敗：碼已經在，清單上會標「排隊中」，再按重寄或等下一次寄信。
    let mailErr = "";
    try { await D.sendMail(); } catch (e) { mailErr = D.says(e); }
    S.inviteNew = null;
    S.msg = mailErr ? T("msg.invitedQueued", { code }) + mailErr : T("msg.invited", { email: d.email, code });
    await openInvites(true);
    return;
  }
  if (act === "invite-resend") {
    const code = await run("err.resend", () => D.resendInvite(b.dataset.code));
    if (code === undefined) return;
    let mailErr = "";
    try { await D.sendMail(); } catch (e) { mailErr = D.says(e); }
    S.msg = mailErr ? T("msg.invitedQueued", { code }) + mailErr : T("msg.resent", { email: b.dataset.email, code });
    await openInvites(true);
    return;
  }
  if (act === "invite-revoke") {
    if (UI.needAsk(S, b, T("confirm.revokeInvite", { email: b.dataset.email }))) return;
    const ok = await run("err.revoke", () => D.revokeInvite(b.dataset.code));
    if (ok === undefined) return;
    S.msg = T("msg.revoked", { email: b.dataset.email });
    await openInvites(true);
    return;
  }

  // ── 邀請碼的新增與停用（2026-10-14）────────────────────────────────
  if (act === "invite-suggest" || act === "invite-new") {
    S.inviteDraft = { code: val("ic-code"), grants: val("ic-grants") || "cadre",
                      uses: val("ic-uses") || "1", note: val("ic-note") };
    if (act === "invite-suggest") { S.inviteDraft.code = UI.suggestCode(); render(); return; }
    if (!S.inviteDraft.code) { S.msg = T("err.codeRequired"); render(); return; }
    S.busy = true; S.msg = ""; render();
    try {
      const made = await D.createInvite(S.inviteDraft.code, S.inviteDraft.grants,
                                        S.inviteDraft.uses, S.inviteDraft.note);
      S.invites = await D.loadInvites();
      S.inviteDraft = { code: UI.suggestCode(), grants: S.inviteDraft.grants, uses: 1, note: "" };
      S.busy = false; S.msg = T("msg.codeCreated", { code: made });
    } catch (err) { S.busy = false; S.msg = T("err.createCode") + D.says(err); }
    render();
    return;
  }
  if (act === "invite-disable") {
    const code = b.dataset.code;
    if (UI.needAsk(S, b, T("confirm.disableCode", { code }))) return;
    S.busy = true; S.msg = ""; render();
    try {
      await D.disableInvite(code);
      S.invites = await D.loadInvites();
      S.busy = false; S.msg = T("msg.codeDisabled", { code });
    } catch (err) { S.busy = false; S.msg = T("err.disable") + D.says(err); }
    render();
    return;
  }
});

// 兩個下拉選單是「選了就動」的：改一個人那一頁換屆別（表單換成那一屆的職位）、工作區裡改等級（直接存）。
document.addEventListener("change", async e => {
  // 收件匣：換了「處理到哪」就存（備註那一格打到一半的字一起存，不然一換狀態就不見）。
  if (e.target && e.target.dataset && e.target.dataset.act === "fb-set") {
    const id = e.target.dataset.id, row = S.feedback.find(x => x.id === id); if (!row) return;
    const inp = document.querySelector(`[data-fb-note="${id}"]`), note = inp ? inp.value : (row.note || ""), st = e.target.value;
    S.busy = true; S.msg = ""; render();
    try { await D.setFeedback(id, st, note); delete S.fbDrafts[id]; await loadFeedback(); S.busy = false; S.msg = T("msg.fbSaved"); }
    catch (err) { S.busy = false; S.msg = T("err.fbSave") + fbSays(err); }
    render(); return;
  }
  // 2026-11-07：這兩種欄位沒有 data-act，要在下面那一句 closest 之前接。
  //   邀請頁打完名字（離開欄位）：重畫一次，名單上有同名的人就跳出「掛到哪一筆」。
  //   批次面板的語言下拉：收進 S.bulk，重畫不會掉。
  const t = e.target;
  if (t && (t.id === "in-zh" || t.id === "in-en") && S.view === "invites") { S.inviteNew = Object.assign(readInviteForm(), { candidates: null }); render(); return; }
  if (t && (t.id === "bk-lang" || String(t.id || "").startsWith("bk-lang-"))) { readBulk(); return; }
  const el = e.target.closest("[data-act]");
  if (!el) return;
  // 職位下拉換了（2026-10-24）：重畫一次，選「自訂」才露出文字框。加一筆過去的紀錄那一頁也用同一個 data-act。
  // 名單上的勾（2026-11-07 批次邀請）：改 S.bulk 再重畫，右邊的面板跟著出現。
  if (el.dataset.act === "bulk-tick") {
    readBulk();
    const set = new Set((S.bulk && S.bulk.ticked) || []);
    if (el.checked) set.add(el.dataset.id); else set.delete(el.dataset.id);
    S.bulk = Object.assign({ emails: {}, langs: {}, lang: lang() }, S.bulk || {}, { ticked: [...set], results: null });
    render(); return;
  }
  if (el.dataset.act === "pos-rank") {
    if (S.view === "invites") { S.inviteNew = Object.assign(readInviteForm(), { rank: el.value }); render(); return; }
    if (S.view === "person-new") {
      const val2 = i => { const x = document.getElementById(i); return x ? String(x.value || "").trim() : ""; };
      S.newDraft = Object.assign({}, S.newDraft, { name_zh: val2("pn-zh"), name_en: val2("pn-en"), term: val2("pn-term"), rank: el.value, title_en: val2("pn-ten"), title_zh: val2("pn-tzh"), pteam: val2("pn-pteam"), note: val2("pn-note") });
      render(); return;
    }
    if (S.person) { S.personDraft = readPersonForm(S.person); render(); }
    return;
  }
  if (el.dataset.act === "person-term" && S.person) {
    const f = readPersonForm(S.person);
    // 換屆別：清單換成那一屆的職位，改到一半的不帶過去。
    f.rows = UI.positionsFor(S.person, f.term).map(x => ({ orig: x.team || "", title_zh: x.title_zh || "", title_en: x.title_en || "", team: x.team || "" }));
    S.personDraft = f;
    render(); return;
  }
  // 存取格（2026-10-23 批 2）：一格改了就送。選「無」是移出，其他是派進去或改等級；toast 帶復原（送回原值）。
  if (el.dataset.act === "grid-level" && S.person) {
    const id = el.dataset.id, ws = el.dataset.ws, level = el.value;
    const p = S.person, personId = p.person_id, who = pname(p);
    const was = ((p.workspaces || []).find(w => w.id === ws) || {}).level || "";
    if (was === level) return;
    const send = lv => lv ? D.assign(id, ws, lv) : D.unassign(id, ws);
    const ok = await run(level ? "err.assign" : "err.unassign", () => send(level));
    if (ok === undefined) { await reopenPerson(personId, S.msg); return; }
    const wsn = UI.wsName(ws, S.workspaces);
    S.undo = async () => {
      const r = await run(was ? "err.assign" : "err.unassign", () => send(was));
      if (r !== undefined) await reopenPerson(personId, was ? T("msg.cell", { name: who, ws: wsn, level: UI.levelLabel(was) }) : T("msg.cellNone", { name: who, ws: wsn }));
    };
    await reopenPerson(personId, level ? T("msg.cell", { name: who, ws: wsn, level: UI.levelLabel(level) }) : T("msg.cellNone", { name: who, ws: wsn }));
    return;
  }
  // 名單列上直接填 team（還沒填的人才有這個下拉）。toast 帶復原（清回空的）。
  if (el.dataset.act === "row-team" && el.value) {
    const id = el.dataset.id, team = el.value;
    const p = S.people.find(x => x.profile_id === id);
    const ok = await run("err.save", () => D.setTeam(id, team));
    if (ok === undefined) { render(); return; }
    S.undo = async () => { const r = await run("err.save", () => D.setTeam(id, "")); if (r !== undefined) { S.msg = T("msg.teamSet", { name: p ? pname(p) : "", team: T("value.none") }); await openRoster(true); } };
    S.msg = T("msg.teamSet", { name: p ? pname(p) : "", team });
    await openRoster(true);
    return;
  }
  if (el.dataset.act === "wsn-team") {
    S.wsDraft = Object.assign({}, S.wsDraft, { team: el.value, owner: "", slug: val("wsn-slug"), title_zh: val("wsn-zh"), title_en: val("wsn-en") });
    render(); return;
  }
  // 多選加人（2026-10-24）：勾一個人、換等級。
  if (["pk-tick", "pk-level", "pk-sel", "pk-blevel"].includes(el.dataset.act)) { if (S.view === "workspaces") { pkApply(el); render(); } return; }
  // 一格的頁面每一行那個下拉（2026-11-28）：沒有・看・改・管。不在裡面的人選看、改、管就是加進來；選「沒有」就是移出。
  if (el.dataset.act === "ws-level" && S.wsSel) {
    const p = S.people.find(x => x.profile_id === el.dataset.id);
    const level = el.value, ws = S.wsSel, id = el.dataset.id, to = level === "none" ? null : level;
    const was = (S.members.find(m => m.user_id === id) || {}).level || null;
    if (was === to) return;
    const go = l => l ? D.assign(id, ws, l) : D.unassign(id, ws);
    const say = l => l ? T("msg.assigned", { name: p ? pname(p) : "", ws, level: UI.levelLabel(l) }) : T("msg.unassigned", { name: p ? pname(p) : "", ws });
    const ok = await run(to ? "err.assign" : "err.unassign", () => go(to));
    if (ok !== undefined) {
      S.msg = say(to);
      S.undo = async () => { const r = await run("err.assign", () => go(was)); if (r !== undefined) { S.msg = say(was); await openWorkspaces(null, true); } };
      await openWorkspaces(null, true);
    } else render();
  }
});

// 打字的即時反應（2026-10-23 批 2）。找名字：改 S 再 render()，然後把游標放回搜尋框，不然每打一個字就失焦。
// 自訂工作區的代號：英文名稱打到哪，代號跟到哪（使用者自己改過代號之後就不跟了）。這一條直接改那一格，不重畫。
document.addEventListener("input", e => {
  const el = e.target;
  // 收件匣的備註：打到一半先記著，別的動作重畫的時候才不會不見。
  if (el && el.dataset && el.dataset.fbNote) { S.fbDrafts[el.dataset.fbNote] = el.value; return; }
  if (!el || !el.id) return;
  if (el.id === "ro-search") {
    S.filter.q = el.value; render();
    const again = document.getElementById("ro-search");
    if (again) { again.focus(); const n = again.value.length; try { again.setSelectionRange(n, n); } catch (x) { /* search 型的欄位有的瀏覽器不給 */ } }
    return;
  }
  if ((el.dataset.act === "pk-q" || el.dataset.act === "pk-mq") && S.view === "workspaces") { pkApply(el); render(); UI.pkRefocus(el.dataset.ns, el.dataset.act === "pk-mq" ? "mq" : "q"); return; }
  if (String(el.id || "").startsWith("bk-email-") && S.bulk) { (S.bulk.emails = S.bulk.emails || {})[el.id.slice(9)] = el.value; return; }
  if (el.id === "wsn-en") {
    const slug = document.getElementById("wsn-slug");
    if (slug && (!slug.value || slug.dataset.auto === "1")) { slug.value = UI.slugify(el.value); slug.dataset.auto = "1"; }
    return;
  }
  if (el.id === "wsn-slug") el.dataset.auto = "0";
});

// 語言（2026-10-19 中英切換，做法見 docs/2026-10-19-後台中英切換.md）。
// 開頁：網址 ?lang= 先、再上次存在 localStorage 的、都沒有就英文（Paul 拍板預設英文）。
// 切換：改字典的語言、存起來、把 ?lang= 寫進網址、重畫。**不重新載入頁面**，填到一半的東西都在 S 裡不會不見。
function readStored() { try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; } }
// 邀請頁「批次碼」那一塊上次開著沒（2026-11-03）。
function batchOpen() { try { return localStorage.getItem("bt-batch-open") === "1"; } catch (e) { return false; } }
document.addEventListener("toggle", e => {
  if (e.target && e.target.id === "invite-fold") UI.setInviteFold(e.target.open);
  if (e.target && ["ws-new", "tm-new", "tm-paste"].includes(e.target.id)) UI.setFoldOpen(e.target.id, e.target.open);
  if (e.target && e.target.id === "batch") { try { localStorage.setItem("bt-batch-open", e.target.open ? "1" : "0"); } catch (x) { /* 無痕視窗存不了 */ } }
}, true);
function applyLang(l) {
  setLang(l);
  document.documentElement.lang = lang() === "zh" ? "zh-Hant" : "en";
  document.title = T("title");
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
// 瀏覽器上一頁、或自己在網址列改 #分頁：跟著換分頁（2026-10-23 盤點 F3）。側欄點分頁是 pushState，所以上一頁回得去。
window.addEventListener("popstate", () => { if (S.me) { S.msg = ""; openTab(location.hash.slice(1)); } });

// 多選加人（2026-10-24）：Workspaces 這一頁有兩塊，右欄（ns "ws"，已經在裡面的人不列）與新增表單（ns "wsn"，全部幹部）。
// 事件丟給 UI.pkReduce 算出新狀態，存回 S.wsDraft.pk / .npk。pkPeople() 是幹部名單換成那一塊要的形狀。
function pkPeople() { return UI.pkPeopleOf(S.people.filter(p => p.profile_id && p.role === "cadre")); }
function pkApply(el) {
  const ns = el.dataset.ns, d = S.wsDraft || {};
  if (ns === "wsn") S.wsDraft = Object.assign({}, d, { npk: UI.pkReduce(d.npk, pkPeople(), [], el), slug: val("wsn-slug"), title_zh: val("wsn-zh"), title_en: val("wsn-en"), owner: val("wsn-owner") });
  else S.wsDraft = Object.assign({}, d, { pk: UI.pkReduce(d.pk, pkPeople(), S.members.map(m => m.user_id), el) });
}
// 在多選那一塊裡按 Enter 就是按底下那顆「加 N 個人」（新增表單那一塊沒有那顆，Enter 不做事；空白鍵勾選是瀏覽器原生的）。
document.addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  const box = e.target.closest(".picker"); if (!box) return;
  const go = box.querySelector('[data-act="members-assign"]'); if (!go || go.disabled) return;
  e.preventDefault(); go.click();
});
