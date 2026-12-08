// 後台「對外」那一組的邏輯：資源、團隊頁、校友頁、信件文案。
// 2026-10-15 從 admin/src/main.js 原樣搬過來（後台拆成四個資料夾，見 README「後台的四個資料夾」）。
//
// 狀態只有一個 S，畫面只從 S 產生。**不在事件處理裡直接改 DOM**，一律改 S 再 render()。
import * as AUTH from "../../../shared/auth.js";
import { navHTML } from "../../../shared/nav.js";
import * as D from "./data.js";
import * as UI from "./ui.js";
import * as PAST from "./past.js";
import { T, lang, setLang, pickLang, STORE_KEY } from "./strings.js";

const HERE = "/admin/site/";

let S = {
  user: null, me: null, down: false, busy: false, msg: "",
  view: "res",             // res | res-edit | team | stories | mail | mail-edit | history | history-edit
  res: [], resEditing: null,
  resSecs: null,           // 資源的大標（2027-01-13）：{ rows, missing, canManage }，openRes() 載
  people: [],
  // 校友頁與信件文案**一定要有初始值**：少了它，載入失敗之後再 render 一次會整頁空白，
  // 而這個 repo 的規矩是「連不上資料庫也要畫得出東西」。
  stories: [],
  tpls: [], tplKind: null,
  // 歷史之路（2026-11-06）：hist 是 loadMilestones() 整形後的清單；hiSel 打開的那一站 id（"new" 是新的一站）；hiUp 上傳中 { pct, name }。
  hist: [], hiSel: null, hiUp: null,
  // BT 島上的貼文（2026-11-17）：ip 是清單；ipSel 打開的那一則 id（"new" 是新的）；ipPrograms 可以掛的那幾棟（讀 /island/teams.json）；ipUp 上傳中。
  ip: [], ipSel: null, ipPrograms: [], ipUp: null,
  // BT 島的島、在做的事、協作線（2026-11-17）：im 是 loadIslandMap() 的 { teams, programs, connections }；imSel 打開的那座島。
  im: null, imSel: null,
};

const root = () => document.getElementById("bt-root");
// Director 與 President 改得動資源，一般幹部唯讀。**這只是畫面，真正的門在資料庫的 RLS。**
// 2026-10-24 起看指派：對任何一個 res: 工作區是「改」或「管」的人才有「新增資源」；
// 團隊頁、校友頁、信件文案給 Co-President 與 Senior Adviser（senior）。門仍在資料庫。
const canEdit = () => UI.canEditAny(S.me, "res:");
const isPres = () => !!S.me && !!S.me.senior;
// 大標那一塊給畫面的資料。遷移檔還沒跑的那一句「要先跑哪一支」只給 Co-President 與 Senior Adviser 看，其他人看了也做不了什麼。
const resSecs = () => (S.resSecs && S.resSecs.missing && !isPres() ? null : S.resSecs);

function render() {
  const el = root();
  if (!el) return;
  // 頂欄畫在 #bt-root 裡面，不 insertAdjacentHTML 到 <body>（理由見 admin/src/main.js 同一段）。
  const nav = S.me ? navHTML({ current: "admin", role: S.me.role, name: S.me.name, board: S.me.board }) : "";

  if (S.down) { el.innerHTML = UI.shellHTML(nav, "", UI.downHTML(S.downErr)); return; }
  if (!S.user) { location.replace("../../app/?next=admin-site"); return; }
  if (!S.me || S.me.role !== "cadre") { el.innerHTML = UI.shellHTML(nav, "", UI.notCadreHTML()); return; }

  let body;
  if (S.view === "mail") {
    body = UI.mailListHTML(S.tpls, S.msg);
  } else if (S.view === "mail-edit") {
    // 英文版那一段打開著就保持打開（重畫不要把人正在改的那一段收起來）。
    const fold = document.querySelector("details.fold[data-fold=\"mail-en\"]");
    if (fold) S.mailEnOpen = fold.open;
    body = UI.mailEditHTML(S.tplKind, S.tplDraft || S.tpls.find(t => t.kind === S.tplKind), S.msg, S.busy, Object.assign({}, S.mailPrev, { enOpen: !!S.mailEnOpen }));
  } else if (S.view === "team") {
    body = UI.publicTeamHTML(S.people, S.msg, S.busy) + (S.past === undefined ? "" : PAST.pastTeamsHTML(S.past, !!S.me.pres, S.busy));
  } else if (S.view === "stories") {
    body = UI.alumniStoriesHTML(S.stories, S.msg, S.busy);
  } else if (S.view === "res-edit") {
    body = UI.resEditHTML(S.resEditing, S.msg, S.busy, resSecs()) + UI.resArticleHTML(S.resEditing, S.resArt, S.busy, S.raUp);
  } else if (S.view === "island-map") {
    body = UI.islandMapListHTML(S.im, S.me, S.msg, S.busy);
  } else if (S.view === "island-map-edit") {
    const t = S.im && S.im.teams.find(x => x.id === S.imSel);
    body = t ? UI.islandTeamEditHTML(t, S.im.programs.filter(p => p.team_id === t.id), S.me, S.msg, S.busy) : UI.emptyHTML(T("im.notFound"), "", { act: "im-back", label: T("im.back") });
  } else if (S.view === "island") {
    body = UI.islandListHTML(S.ip, S.me, S.msg, S.busy, S.ipPrograms);
  } else if (S.view === "island-edit") {
    const r = S.ipSel === "new" ? null : S.ip.find(x => x.id === S.ipSel);
    body = (S.ipSel === "new" || r) ? UI.islandEditHTML(r, S.me, S.msg, S.busy, S.ipPrograms, S.ipUp) : UI.emptyHTML(T("ip.notFound"), "", { act: "ip-back", label: T("ip.back") });
  } else if (S.view === "history") {
    body = UI.historyListHTML(S.hist, S.me, S.msg, S.busy);
  } else if (S.view === "history-edit") {
    const m = S.hiSel === "new" ? null : S.hist.find(x => x.id === S.hiSel);
    body = (S.hiSel === "new" || m) ? UI.historyEditHTML(m, S.me, S.msg, S.busy, S.hiUp)
      : UI.pageHead(T("hi.notFound"), "", [], { act: "hi-back", label: T("hi.back") }) + UI.msgHTML(S.msg);
  } else if (S.view === "events") {
    body = UI.siteEventsHTML(S.siteEvents || [], S.msg);
  } else if (S.view === "members" && S.mp) {
    body = UI.membersPanelHTML(S.mp, S.msg, S.busy);
  } else {
    body = UI.resListHTML(S.res, canEdit(), S.msg, isPres(), UI.mpItems(S.me, "res:", S.workspaces), resSecs(), S.busy);
  }
  // 側欄亮哪一行：編輯畫面算在它所屬的那個分頁底下。
  const tab = { "res-edit": "res", "mail-edit": "mail", "members": "res", "history-edit": "history", "island-edit": "island", "island-map-edit": "island-map" }[S.view] || S.view;
  UI.railBefore(el); el.innerHTML = UI.shellHTML(nav, UI.railHTML("site", tab, S.me), body); UI.railAfter(el);
  UI.afterRender(S, el);
}

// 側欄與頂欄先畫（2026-11-06，後台速度）：知道我是誰就先把外殼畫出來，內容那一格放骨架，資料回來 render() 整個換掉。
// S.me 從分頁快取拿幾乎不用等（shared/auth.js 的 whoAmI），所以外殼可以在第一趟資料回來之前就在。
function paintShell(tab) {
  const el = root();
  if (!el || !S.me) return;
  const nav = navHTML({ current: "admin", role: S.me.role, name: S.me.name, board: S.me.board });
  UI.railBefore(el); el.innerHTML = UI.shellHTML(nav, UI.railHTML("site", tab || "", S.me), UI.skeletonHTML()); UI.railAfter(el);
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
    // 2026-11-06：工作區清單不需要知道我是誰，跟「我是誰」同時發；我是誰一回來先畫側欄。
    const wsP = D.loadWorkspaces().catch(() => []);
    S.me = await D.loadMe(S.user.id);
    if (!S.me || S.me.role !== "cadre") { render(); return; }
    // ?tab=team 這種連結可以直接開到某一個分頁（README 裡的連結用得到）。
    // Co-President 專用的分頁對其他人回到資源，不報錯。
    const want = location.hash.slice(1) || new URLSearchParams(location.search).get("tab");
    paintShell(want);
    // 自動儲存（2026-11-06）掛在 #bt-root 上一次，之後 render() 只換裡面的 innerHTML，監聽還在。
    UI.bindAutosave(root(), onAutosave);
    S.workspaces = await wsP;
    await openTab(want);
  } catch (e) {
    // 票已經不能用了：先清掉本機那張壞票再去登入頁（理由見 admin/src/main.js 同一段）。
    if (AUTH.sessionGone(e)) { await AUTH.signOut(); location.replace("../../app/?next=admin-site"); return; }
    console.error(HERE + " 載入失敗：", e);
    if (!retried) return retryBoot();
    S.downErr = String(e && e.message || e); S.down = true; render();
  }
}

// 哪一個分頁：Co-President 專用的對其他人回到資源，不報錯。側欄、上一頁、網址列改 # 都走這裡。
async function openTab(want) {
  // 歷史之路（2026-11-06）：#history 清單，#history/<id> 一站，#history/new 新的一站。幹部都看得到清單。
  const hi = /^history(?:\/([a-z0-9-]+))?$/.exec(want || "");
  if (hi) { await openHistory(hi[1] || null); return; }
  // BT 島上的貼文（2026-11-17）：#island 清單，#island/<id> 一則，#island/new 新的一則。
  const im = /^island-map(?:\/([a-z0-9-]+))?$/.exec(want || "");
  if (im) { await openIslandMap(im[1] || null); return; }
  const ip = /^island(?:\/([a-z0-9-]+))?$/.exec(want || "");
  if (ip) { await openIsland(ip[1] || null); return; }
  if (want === "events" && isPres()) { S.busy = true; try { S.siteEvents = await D.loadSiteEvents(); S.view = "events"; S.msg = ""; } catch (e) { S.msg = T("err.seLoad") + D.says(e); } S.busy = false; render(); return; }
  if (want === "team" && isPres()) await openTeam();
  else if (want === "stories" && isPres()) await openStories();
  else if (want === "mail" && isPres()) await openMail();
  else await openRes();
}
// 信件文案那一頁的六格讀成一個物件（切換預覽重畫前先收起來，不然打到一半的字會不見）。
function readMailForm() {
  const val = id => { const el = document.getElementById(id); return el ? el.value : undefined; };
  if (val("msub") === undefined) return S.tplDraft || {};
  const cur = S.tpls.find(x => x.kind === S.tplKind);
  S.tplDraft = { kind: S.tplKind, subject: val("msub").trim(), body: val("mbody").trim(), subject_en: (val("msub-en") || "").trim(), body_en: (val("mbody-en") || "").trim(), button_label: (val("mbtn") || "").trim(), button_label_en: (val("mbtn-en") || "").trim(),
    lang_mode: val("mlang") || (S.tplDraft && S.tplDraft.lang_mode) || (cur && cur.lang_mode) || "auto", hero_url: cur ? cur.hero_url : null };
  return S.tplDraft;
}
async function openMail() {
  S.busy = true; render();
  try {
    S.tpls = await D.loadTemplates();
    S.view = "mail"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.tplLoad") + D.says(e); }
  render();
}

async function openTeam() {
  S.busy = true; render();
  try {
    S.people = await D.loadPublicCandidates();
    S.view = "team"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.rosterLoad") + D.says(e); }
  render();
  await loadPast();
}
// 前幾屆的名單（2026-11-25，past.js）。跟上面那一份分開讀：這一份讀不到（不是 Co-President 或 Senior Adviser、網路斷了）就不畫那一塊，上面那一份照常。
// S.past：undefined 不畫；null 遷移檔還沒跑，印一句要跑哪一支；陣列就是名單。
async function loadPast() {
  try { S.past = await PAST.loadPast(); } catch (e) { S.past = undefined; console.warn("前幾屆的名單讀不到，那一塊不畫。", e); }
  if (S.view === "team") render();
}

// 校友頁的核可清單。整份只有 Co-President 叫得動（門在資料庫那一支函式裡）。
async function openStories() {
  S.busy = true; render();
  try {
    S.stories = await D.loadStories();
    S.view = "stories"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.storiesLoad") + D.says(e); }
  render();
}

// ── BT 島的島、在做的事、協作線（2026-11-17）────────────────────────────
async function openIslandMap(sel) {
  S.busy = true; render();
  try { S.im = await D.loadIslandMap(); S.imSel = sel; S.view = sel ? "island-map-edit" : "island-map"; S.busy = false; }
  catch (e) { S.busy = false; S.msg = T("err.imLoad") + D.says(e); }
  render();
}
async function reloadIslandMap(msg) {
  S.msg = msg || "";
  try { S.im = await D.loadIslandMap(); } catch (e) { S.msg = T("err.imLoad") + D.says(e); }
  S.busy = false; render();
}

// ── BT 島上的貼文（2026-11-17）────────────────────────────────────────
async function openIsland(sel) {
  S.busy = true; render();
  try {
    const [rows, programs] = await Promise.all([D.loadIslandPosts(), S.ipPrograms.length ? S.ipPrograms : D.loadIslandPrograms()]);
    S.ip = rows; S.ipPrograms = programs; S.ipSel = sel; S.view = sel ? "island-edit" : "island"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.ipLoad") + D.says(e); }
  render();
}
async function reloadIsland(msg) {
  S.msg = msg || "";
  try { S.ip = await D.loadIslandPosts(); } catch (e) { S.msg = T("err.ipLoad") + D.says(e); }
  S.busy = false; render();
}
// 一則那張表單讀成 patch；哪一棟決定 team（選單上 data-team）。
function readIslandPost() {
  const g = id => document.getElementById(id); if (!g("ip-url")) return null;
  const sel = g("ip-program"), opt = sel && sel.selectedOptions && sel.selectedOptions[0];
  return { program: sel ? sel.value : "", team: opt ? (opt.dataset.team || "") : "", url: g("ip-url").value.trim(), kind: g("ip-kind") ? g("ip-kind").value : "post",
           caption_zh: g("ip-czh").value.trim(), caption_en: g("ip-cen").value.trim(), posted_on: g("ip-date").value || "" };
}
async function uploadIslandImage(postId, file) {
  if (!UI.hiFileOk(file)) { S.msg = T("err.hiFile"); render(); return; }
  S.busy = true; S.msg = ""; S.ipUp = { pct: 10, name: file.name }; render();
  try {
    const blob = await shrinkImage(file); S.ipUp = { pct: 45, name: file.name }; render();
    const cur = S.ip.find(x => x.id === postId); const old = cur ? cur.image_url : "";
    const url = await D.uploadIslandImage(postId, blob); S.ipUp = { pct: 85, name: file.name }; render();
    await D.upsertIslandPost({ id: postId, image_url: url });
    if (old) await D.removeIslandImage(old);
    S.ipUp = null; await reloadIsland(T("msg.ipImage"));
  } catch (e) { S.ipUp = null; S.busy = false; S.msg = T("err.ipImage") + D.says(e); render(); }
}

// ── 資源的每一篇（2027-02-16）：封面、開頭的說明、一段一段 ────────────────────────
// 進「改一個資源」那一頁就讀那一篇的內容。讀不到不擋上面那幾格。
async function openResEdit(r, msg) {
  S.resEditing = r || null; S.view = "res-edit"; S.msg = msg || ""; S.resArt = null; S.raUp = null; render();
  if (!r) return;
  try { S.resArt = await D.loadResourceArticle(r.id); }
  catch (e) { S.resArt = { missing: false, can_edit: false, body: "", cover_url: "", cover_ok: false, parts: [] }; S.msg = T("err.raLoad") + D.says(e); }
  if (S.view === "res-edit" && S.resEditing && S.resEditing.id === r.id) render();
}
const raPart = id => ((S.resArt && S.resArt.parts) || []).find(p => p.id === id);
const raPartPatch = v => ({ heading: v.heading || "", body: v.body || "", url: v.url || "" });
const raSame = (p, v) => (p.heading || "") === (v.heading || "") && (p.body || "") === (v.body || "") && (p.url || "") === (v.url || "");
// 要重畫之前（加一段、移動、刪、傳圖、勾同意）先把畫面上打到一半、還沒自動存的字存掉，不然一重畫就被洗掉。
// 存不進去的那一格（例如連結不是 https）字照樣留在畫面上（寫回 S），錯誤丟出去給呼叫的人印。
async function raFlush() {
  if (!S.resArt || S.resArt.missing || !S.resEditing || !root()) return;
  const now = UI.raRead(root()), rid = S.resEditing.id;
  let bad = null;
  if (now.body != null && now.body !== (S.resArt.body || "")) {
    const body = now.body; S.resArt.body = body;
    try { await D.saveResourceArticle(rid, { body }); dirty.mark("ra-save:" + rid, JSON.stringify({ body })); } catch (e) { bad = bad || e; }
  }
  for (const id of Object.keys(now.parts)) {
    const p = raPart(id), v = now.parts[id]; if (!p || raSame(p, v)) continue;
    Object.assign(p, raPartPatch(v));
    try { await D.saveResourcePart(null, id, raPartPatch(v)); dirty.mark("ra-part-save:" + id, JSON.stringify(v)); } catch (e) { bad = bad || e; }
  }
  if (bad) throw bad;
}
// 傳一張圖：封面（kind = cover，id 是資源）或某一段的圖（kind = part，id 是那一段）。
// 換了圖，資料庫會把同意變回沒勾；舊的那個檔從 Storage 刪掉。
async function raUpload(kind, id, file) {
  if (!S.resArt || !S.resEditing) return;
  if (!UI.hiFileOk(file)) { S.msg = T("err.hiFile"); render(); return; }
  const rid = S.resEditing.id;
  try { await raFlush(); } catch (e) { S.msg = T("err.save") + D.says(e); render(); return; }
  S.busy = true; S.msg = ""; S.raUp = { kind, id, pct: 10, name: file.name }; render();
  let url = "";
  try {
    const blob = await shrinkImage(file); S.raUp = { kind, id, pct: 45, name: file.name }; render();
    url = await D.uploadResourceImage(rid, blob); S.raUp = { kind, id, pct: 85, name: file.name }; render();
    if (kind === "cover") {
      const old = S.resArt.cover_url;
      const a = await D.saveResourceArticle(rid, { cover_url: url });
      S.resArt.cover_url = a.cover_url || url; S.resArt.cover_ok = !!a.cover_ok;
      if (old) await D.removeResourceImage(old);
    } else {
      const p = raPart(id), old = p ? p.image_url : "";
      const saved = await D.saveResourcePart(null, id, { image_url: url });
      if (p) { p.image_url = saved.image_url || url; p.image_ok = !!saved.image_ok; }
      if (old) await D.removeResourceImage(old);
    }
    S.msg = T("msg.raPic");
  } catch (e) {
    // 檔傳上去了但沒有記進那一篇：把剛傳的那個檔刪掉，不留一張沒有人指著的圖在 Storage 裡。
    if (url) await D.removeResourceImage(url);
    S.msg = T("err.save") + D.says(e);
  }
  S.raUp = null; S.busy = false; render();
}
// 封面與每一段的幾顆鈕。回 true 表示這個 act 是這裡的。
async function raClick(act, b, id) {
  if (!/^ra-/.test(act)) return false;
  if (!S.resArt || S.resArt.missing || !S.resEditing) return true;
  const rid = S.resEditing.id;
  if ((act === "ra-part-del") && UI.needAsk(S, b, T("confirm.raDelPart"))) return true;
  try { await raFlush(); } catch (e) { S.msg = T("err.save") + D.says(e); render(); return true; }
  S.busy = true; S.msg = ""; render();
  try {
    if (act === "ra-part-add") {
      const p = await D.saveResourcePart(rid, null, {});
      S.resArt.parts.push(p); S.msg = T("msg.raPartAdded");
    } else if (act === "ra-part-up" || act === "ra-part-down") {
      const ids = UI.raMove(S.resArt.parts, id, act === "ra-part-up" ? "up" : "down");
      if (ids) { await D.reorderResourceParts(rid, ids); S.resArt.parts = ids.map(x => raPart(x)); }
    } else if (act === "ra-part-del") {
      const p = raPart(id);
      await D.deleteResourcePart(id);
      if (p && p.image_url) await D.removeResourceImage(p.image_url);
      S.resArt.parts = S.resArt.parts.filter(x => x.id !== id); dirty.forget("ra-part-save:" + id); S.msg = T("msg.raPartGone");
    } else if (act === "ra-cover-del") {
      const old = S.resArt.cover_url;
      await D.saveResourceArticle(rid, { cover_url: "" });
      S.resArt.cover_url = ""; S.resArt.cover_ok = false;
      if (old) await D.removeResourceImage(old);
      S.msg = T("msg.raPicGone");
    } else if (act === "ra-img-del") {
      const p = raPart(id), old = p ? p.image_url : "";
      await D.saveResourcePart(null, id, { image_url: "" });
      if (p) { p.image_url = ""; p.image_ok = false; }
      if (old) await D.removeResourceImage(old);
      S.msg = T("msg.raPicGone");
    }
  } catch (e) { S.msg = T("err.save") + D.says(e); }
  S.busy = false; render();
  return true;
}
// 勾「這張圖可以公開」：勾了就送（這一格是對外的門，不等自動儲存）。
async function raConsent(el) {
  if (!S.resArt || !S.resEditing) return;
  const on = el.checked, cover = el.dataset.act === "ra-cover-ok", id = el.dataset.id;
  try { await raFlush(); } catch (e) { S.msg = T("err.save") + D.says(e); render(); return; }
  S.busy = true; S.msg = ""; render();
  try {
    if (cover) { const a = await D.saveResourceArticle(S.resEditing.id, { cover_ok: on }); S.resArt.cover_ok = !!a.cover_ok; }
    else { const saved = await D.saveResourcePart(null, id, { image_ok: on }); const p = raPart(id); if (p) p.image_ok = !!saved.image_ok; }
    S.msg = T(on ? "msg.raPicOn" : "msg.raPicOff");
  } catch (e) { S.msg = T("err.save") + D.says(e); }
  S.busy = false; render();
}

// ── 歷史之路（2026-11-06）────────────────────────────────────────────
async function openHistory(sel) {
  S.busy = true; render();
  try {
    S.hist = UI.hiRows(await D.loadMilestones());
    S.hiSel = sel; S.view = sel ? "history-edit" : "history"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.hiLoad") + D.says(e); }
  render();
}
async function reloadHistory(msg) {
  S.msg = msg || "";
  try { S.hist = UI.hiRows(await D.loadMilestones()); } catch (e) { S.msg = T("err.hiLoad") + D.says(e); }
  S.busy = false; render();
}
// 一站那張表單讀成一個 patch（只有能編的人看得到這幾格；沒有就回 null）。
function readMilestone() {
  const val = id => { const el = document.getElementById(id); return el ? el.value : undefined; };
  if (val("hi-tzh") === undefined) return null;
  return { title_zh: val("hi-tzh").trim(), title_en: val("hi-ten").trim(), summary_zh: val("hi-szh").trim(), summary_en: val("hi-sen").trim(),
    body_zh: val("hi-bzh"), body_en: val("hi-ben"), happened_on: val("hi-date"), slug: val("hi-slug").trim() };
}
// 瀏覽器端先縮圖再傳（計畫：最長邊 1600）。回一個 JPEG Blob。讀不出來就丟 err.hiResize。
// 用 canvas 不用任何函式庫；EXIF 方向交給瀏覽器（createImageBitmap 的 imageOrientation）。
async function shrinkImage(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) { throw new Error(T("err.hiResize")); }
  const { w, h } = UI.hiFit(bmp.width, bmp.height);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.86));
  if (!blob) throw new Error(T("err.hiResize"));
  return blob;
}
// 一次可以選好幾張（Paul 2026-11-07）。一張一張傳，壞掉的那幾張記下來，其他照傳；傳完重讀一次。
async function uploadFiles(milestoneId, files) {
  const bad = files.filter(f => !UI.hiFileOk(f)).map(f => f.name);
  const ok = files.filter(f => UI.hiFileOk(f));
  if (!ok.length) { S.msg = T("err.hiFile"); render(); return; }
  S.busy = true; S.msg = ""; S.hiUp = { pct: 0, name: ok[0].name, i: 1, n: ok.length }; render();
  const failed = [];
  for (let i = 0; i < ok.length; i++) {
    const file = ok[i];
    const base = Math.round(i / ok.length * 100), span = 100 / ok.length;
    const step = pct => { S.hiUp = { pct: Math.round(base + span * pct / 100), name: file.name, i: i + 1, n: ok.length }; render(); };
    try {
      step(10);
      const blob = await shrinkImage(file);
      step(45);
      const url = await D.uploadPhoto(milestoneId, blob);
      step(85);
      await D.addPhoto(milestoneId, url, "", "", false);
    } catch (e) { failed.push(file.name + "（" + D.says(e) + "）"); }
  }
  S.hiUp = null;
  const n = ok.length - failed.length;
  const parts = [];
  if (n) parts.push(T(n === 1 ? "msg.hiPhotoAdded" : "msg.hiPhotosAdded", { n }));
  if (failed.length) parts.push(T("err.hiUploadSome") + failed.join("、"));
  if (bad.length) parts.push(T("err.hiFileSome") + bad.join("、"));
  await reloadHistory(parts.join(" "));
}
async function openRes() {
  S.busy = true; render();
  try {
    // 大標載不到不擋資源清單：那一塊不畫，上面講一句。
    const [res, secs] = await Promise.all([
      D.loadResources(),
      D.loadResourceSections().catch(e => { console.warn(HERE + " 大標載不到：", e); S.msg = T("err.rsecLoad") + D.says(e); return null; }),
    ]);
    S.res = res; S.resSecs = secs;
    S.view = "res"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.resLoad") + D.says(e); }
  render();
}

// ── 成員分頁（2026-10-23，第三次重整批 3）────────────────────────────
// 對這個工作區是「管」的人在這裡加人、改等級、移出，不用進 /admin/people/。門在 workspace_members / assign / unassign 裡。
// backView：按「回上一頁」回到哪個畫面。
async function openMembers(ws, name, backView) {
  S.busy = true; S.msg = ""; render();
  try {
    const [rows, cadres] = await Promise.all([D.loadMembers(ws), D.loadCadres().catch(() => [])]);
    S.mp = { ws, name, rows: rows || [], cadres, meId: S.user.id, senior: !!S.me.senior, pk: null, backView: backView || (S.mp && S.mp.backView) || S.view };
    S.view = "members"; S.busy = false;
  } catch (e) { S.busy = false; S.msg = T("err.mpLoad") + D.says(e); }
  render();
}
async function reloadMembers(msg) {
  S.msg = msg || "";
  try { S.mp.rows = await D.loadMembers(S.mp.ws) || []; } catch (e) { S.msg = T("err.mpLoad") + D.says(e); }
  S.busy = false; render();
}

// ── 自動儲存（2026-11-06，Paul：「每一格都像 Workspaces 那一頁一樣，改了就存」）────────────────
// 四個表單共用這一個入口：資源（res-save）、三封信的文案（mail-save，data-k 是哪一封）、歷史之路的一站（hi-save）、
// 照片說明（hi-ph-save）。bindAutosave 在 boot 掛一次，欄位停下來就進這裡。
// 規矩在 ui.js 那一段：讀容器裡的值、叫原本那支 D.saveX（資料層一行沒改）、成功只改 S **不 render()**（人可能還在打字，
// 畫面上已經是他打的字）、小字變「存好了」加左下角 toast；失敗小字變「沒存進去」加錯誤 toast，欄位不清。
// 容器可能在存的途中被 render() 換掉（例如照片勾同意會重畫整頁），所以回報狀態時用 act 與 id 再找一次現在畫面上那一個。
// dirty 記每一個容器最後存成功的整組值，一樣就不再送（離開欄位又停 800 毫秒會觸發兩次）。
const dirty = UI.dirtyTracker();
function liveBox(box) {
  const d = box.dataset, sel = `[data-autosave="${d.autosave}"]` + (d.id ? `[data-id="${d.id}"]` : "") + (d.k ? `[data-k="${d.k}"]` : "");
  const el = root() ? root().querySelector(sel) : null;
  return el || box;
}
function autosaveFail(box, text) { UI.autosaveState(liveBox(box), "failed"); UI.toast(text); }
async function onAutosave(act, box, field) {
  const v = UI.formValues(box), id = box.dataset.id || "";
  const key = act + ":" + (id || box.dataset.k || ""), serial = JSON.stringify(v);
  if (!dirty.changed(key, serial)) return;
  const saved = (text) => { dirty.mark(key, serial); UI.autosaveState(liveBox(box), "saved"); UI.toast(text); };

  if (act === "im-team-save" || act === "im-prog-save" || act === "im-conn-save") {
    const patch = {};
    for (const k of Object.keys(v)) patch[k] = (k === "trees" || k === "sort") ? Number(v[k]) : v[k];
    if (act === "im-prog-save" && patch.link && !/^(\.\.\/|https:\/\/)/.test(patch.link)) { autosaveFail(box, D.says({ message: "bad_link" })); return; }
    UI.autosaveState(box, "saving");
    try {
      if (act === "im-team-save") { await D.upsertIslandTeam(Object.assign({ id }, patch)); const t = S.im.teams.find(x => x.id === id); if (t) Object.assign(t, patch); }
      else if (act === "im-prog-save") { await D.upsertIslandProgram(Object.assign({ id }, patch)); const p = S.im.programs.find(x => x.id === id); if (p) Object.assign(p, patch); }
      else { await D.upsertIslandConnection(Object.assign({ id }, patch)); const c = S.im.connections.find(x => x.id === id); if (c) Object.assign(c, patch); }
      saved(T("msg.imSaved"));
    } catch (err) { autosaveFail(box, T("err.imSave") + D.says(err)); }
    return;
  }
  if (act === "ip-save") {
    const patch = readIslandPost(); if (!patch) return;
    if (!patch.program) { autosaveFail(box, T("err.ipProgram")); return; }
    if (!/^https:\/\//.test(patch.url)) { autosaveFail(box, T("err.ipUrl")); return; }
    UI.autosaveState(box, "saving");
    try { await D.upsertIslandPost(Object.assign({ id }, patch)); const r = S.ip.find(x => x.id === id); if (r) Object.assign(r, patch); saved(T("msg.ipSaved")); }
    catch (err) { autosaveFail(box, T("err.ipSave") + D.says(err)); }
    return;
  }
  if (act === "res-save") {
    const patch = { title: v.title, blurb: v.blurb, kind: v.kind, url: v.url, team: v.team || null, ord: Number(v.ord) || 100 };
    // 放在哪一個大標底下：表單上有那一格才送（遷移檔還沒跑、或一個大標都還沒有的時候沒有那一格）。
    if ("section_id" in v) patch.section_id = v.section_id || null;
    UI.autosaveState(box, "saving");
    try {
      await D.saveResource(id, patch);   // 名稱與連結空的，資料層會丟 err.resName / err.resUrl
      const r = S.res.find(x => x.id === id); if (r) Object.assign(r, patch);
      if (S.resEditing && S.resEditing.id === id) Object.assign(S.resEditing, patch);
      saved(T("msg.saved"));
    } catch (err) { autosaveFail(box, T("err.save") + D.says(err)); }
    return;
  }
  // 每一篇的內容（2027-02-16）：開頭的說明（ra-save）與每一段的小標、字、連結（ra-part-save），改了就存。
  if (act === "ra-save") {
    UI.autosaveState(box, "saving");
    try { await D.saveResourceArticle(id, { body: v.body || "" }); if (S.resArt) S.resArt.body = v.body || ""; saved(T("msg.saved")); }
    catch (err) { autosaveFail(box, T("err.save") + D.says(err)); }
    return;
  }
  if (act === "ra-part-save") {
    if (v.url && !/^https:\/\//i.test(v.url)) { autosaveFail(box, T("err.raUrl")); return; }
    UI.autosaveState(box, "saving");
    try { await D.saveResourcePart(null, id, raPartPatch(v)); const p = raPart(id); if (p) Object.assign(p, raPartPatch(v)); saved(T("msg.saved")); }
    catch (err) { autosaveFail(box, T("err.save") + D.says(err)); }
    return;
  }
  // 大標的一列（2027-01-13）：中文名、英文名、排序，改了就存。對外頁的大標跟著換。
  if (act === "rsec-save") {
    if (!v.name_zh) { autosaveFail(box, T("err.rsecName")); return; }
    UI.autosaveState(box, "saving");
    try {
      await D.saveResourceSection(id, v);
      const row = S.resSecs && (S.resSecs.rows || []).find(x => x.id === id);
      if (row) Object.assign(row, { name_zh: v.name_zh, name_en: v.name_en || null, ord: Number(v.ord) || 100 });
      saved(T("msg.rsecSaved"));
    } catch (err) { autosaveFail(box, T("err.save") + D.says(err)); }
    return;
  }
  if (act === "mail-save") {
    // 2026-10-28 Paul：「內文與按鈕的字不會自己存」。原本選語言跟打字分兩條路，選語言那條只存語言、還把整頁重畫，
    // 同一個框裡還沒存的字就跟著不見了。現在不管哪一格觸發，都把這個框裡改過的東西一次存完：字有變存字，語言有變存語言。
    const kind = box.dataset.k;
    const was = S.tpls.find(x => x.kind === kind) || {};
    const t = { kind, subject: v.subject, body: v.body, subject_en: v.subject_en, body_en: v.body_en, button_label: v.button_label, button_label_en: v.button_label_en,
                lang_mode: v.lang_mode || was.lang_mode || "auto", hero_url: was.hero_url };
    S.tplDraft = t;   // 切預覽重畫時拿這一份，打到一半的字不會不見
    const same = k => (t[k] || "") === (was[k] || "");
    const textChanged = !["subject", "body", "subject_en", "body_en", "button_label", "button_label_en"].every(same);
    const langChanged = t.lang_mode !== (was.lang_mode || "auto");
    if (textChanged && (!t.subject || !t.body)) { autosaveFail(box, T("err.mailBoth")); return; }
    UI.autosaveState(box, "saving");
    try {
      if (textChanged) await D.saveTemplate(kind, t);
      if (langChanged) await D.setMailOptions(kind, t.lang_mode, was.hero_url || null);
      const cur = S.tpls.find(x => x.kind === kind);
      if (cur) Object.assign(cur, t); else S.tpls.push(Object.assign({}, t));
      saved(T("msg.tplSaved"));
      // 語言換了預覽要跟著換；重畫用的是 S.tplDraft（剛剛讀的值），畫面上打的字不會被蓋掉。
      if (langChanged) render();
    } catch (err) { autosaveFail(box, T("err.save") + D.says(err)); }
    return;
  }
  if (act === "hi-save") {
    const patch = { title_zh: v.title_zh, title_en: v.title_en, summary_zh: v.summary_zh, summary_en: v.summary_en,
      body_zh: v.body_zh, body_en: v.body_en, happened_on: v.happened_on, slug: v.slug };
    if (!patch.title_zh && !patch.title_en) { autosaveFail(box, T("err.hiTitle")); return; }
    if (!patch.happened_on) { autosaveFail(box, T("err.hiDate")); return; }
    if (!patch.slug) patch.slug = UI.hiSlug(patch.title_en, patch.happened_on);
    if (!UI.hiSlugOk(patch.slug)) { autosaveFail(box, T("err.hiSlug")); return; }
    UI.autosaveState(box, "saving");
    try {
      await D.upsertMilestone(Object.assign({ id }, patch));
      const m = S.hist.find(x => x.id === id); if (m) Object.assign(m, patch);
      saved(T("msg.hiSaved"));
    } catch (err) { autosaveFail(box, T("err.hiSave") + D.says(err)); }
    return;
  }
  if (act === "hi-ph-save") {
    const patch = { caption_zh: v.caption_zh, caption_en: v.caption_en };
    UI.autosaveState(box, "saving");
    try {
      await D.updatePhoto(id, patch);
      for (const m of S.hist) { const p = (m.photos || []).find(x => x.id === id); if (p) Object.assign(p, patch); }
      saved(T("msg.hiPhotoSaved"));
    } catch (err) { autosaveFail(box, T("err.hiPhoto") + D.says(err)); }
  }
}

document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;
  const id = b.dataset.id;

  if (act === "retry") { location.reload(); return; }
  if (act === "ask-cancel") { UI.cancelAsk(S, root()); return; }
  // ── 成員分頁（2026-10-23，第三次重整批 3）──
  if (act === "members-open") { await openMembers(b.dataset.ws, b.dataset.name); return; }
  if (act === "members-back") { S.view = (S.mp && S.mp.backView) || "res"; S.msg = ""; render(); return; }
  // 多選加人的 chip、全勾、全取消（2026-10-24）：改 pk 再重畫。打字與勾選走 input / change。
  if (["pk-team", "pk-all", "pk-none", "pk-untick", "pk-selall", "pk-selnone"].includes(act) && S.mp && S.view === "members") {
    S.mp.pk = UI.pkReduce(S.mp.pk, S.mp.cadres, S.mp.rows.map(r => r.user_id), b); render(); return;
  }
  if (act === "members-cleanup" && S.mp) {
    // 清掉靠職級就有一切的人身上多餘的指派（2026-10-24）。復原是照原本的等級派回去。
    const ws = S.mp.ws, ids = String(b.dataset.ids || "").split(",").filter(Boolean);
    const was = ids.map(id => ({ id, level: (S.mp.rows.find(r => r.user_id === id) || {}).level || "view" }));
    if (!ids.length) return;
    S.busy = true; S.msg = ""; render();
    try {
      for (const id of ids) await D.unassign(id, ws);
      S.undo = async () => { S.busy = true; render(); try { for (const w of was) await D.assign(w.id, ws, w.level); await reloadMembers(T("msg.uncleaned", { n: was.length })); } catch (e) { S.busy = false; S.msg = T("err.mpAssign") + D.says(e); render(); } };
      await reloadMembers(T("msg.cleaned", { n: ids.length }));
    } catch (e) { S.busy = false; S.msg = T("err.mpRemove") + D.says(e); render(); }
    return;
  }
  // 一張名單（2026-11-28，Paul：「can we just make it into one page」）：勾好幾個人，上面那一排一次改成同一級（「沒有」= 移出）。
  // 不在裡面的人也勾得到，改成看、改、管就是加進來。已經是那一級的人不重寫。
  if (act === "members-bulk" && S.mp) {
    const pk = S.mp.pk || {}, level = pk.blevel || "edit", ws = S.mp.ws, to = level === "none" ? null : level;
    const now = Object.fromEntries(S.mp.rows.map(r => [r.user_id, r.level]));
    const todo = (pk.sel || []).filter(id => (now[id] || S.mp.cadres.some(c => c.id === id)) && (now[id] || null) !== to);
    if (!todo.length) { S.mp.pk = Object.assign({}, pk, { sel: [] }); render(); return; }
    if (!to && UI.needAsk(S, b, T("confirm.maRemove", { n: todo.length }))) return;
    const go = (id, l) => l ? D.assign(id, ws, l) : D.unassign(id, ws);
    S.busy = true; S.msg = ""; render();
    try {
      await Promise.all(todo.map(id => go(id, to)));
      S.undo = async () => { S.busy = true; render(); try { await Promise.all(todo.map(id => go(id, now[id] || null))); await reloadMembers(T("msg.maUndone")); } catch (e) { S.busy = false; S.msg = T("err.mpAssign") + D.says(e); render(); } };
      S.mp.pk = Object.assign({}, pk, { sel: [] });
      await reloadMembers(to ? T("msg.maLevel", { n: todo.length, level: T("level." + level) }) : T("msg.maRemoved", { n: todo.length }));
    } catch (e) { S.busy = false; S.msg = T("err.mpAssign") + D.says(e); try { S.mp.rows = await D.loadMembers(ws) || []; } catch (x) { /* 上面那一句比較重要 */ } render(); }
    return;
  }

  if (act === "lang") { switchLang(b.dataset.lang); return; }
  if (act === "signout") { await AUTH.signOut(); location.replace("../../app/"); return; }

  if (act === "tab") {
    e.preventDefault(); S.msg = "";
    history.pushState(null, "", "#" + b.dataset.t);
    await openTab(b.dataset.t);
    return;
  }
  if (act === "mail-back") { await openMail(); return; }
  if (act === "mail-photo-del") {
    const cur = S.tpls.find(x => x.kind === b.dataset.k); if (!cur) return;
    S.busy = true; S.msg = ""; render();
    try {
      const old = cur.hero_url;
      await D.setMailOptions(cur.kind, cur.lang_mode || "auto", null);
      cur.hero_url = null; if (S.tplDraft) S.tplDraft.hero_url = null;
      await D.removeMailPhoto(old);
      S.busy = false; S.msg = T("msg.mailPhotoGone");
    } catch (err) { S.busy = false; S.msg = T("err.save") + D.says(err); }
    render(); return;
  }
  if (act === "mail-edit") { S.tplKind = b.dataset.k; S.tplDraft = null; S.mailEnOpen = false; S.view = "mail-edit"; S.msg = ""; render(); return; }
  if (act === "mail-prev-lang" || act === "mail-prev-w") { S.mailPrev = Object.assign({ lang: "zh", w: 600 }, S.mailPrev, act === "mail-prev-lang" ? { lang: b.dataset.v } : { w: +b.dataset.v }); readMailForm(); render(); return; }
  // mail-save 那顆鈕 2026-11-06 拿掉了，三封信的六格改了就存（onAutosave）。

  // 前幾屆的名單（past.js）：開或關一屆、藏或放回一個人。兩顆都是打勾的格子，資料庫只讓 Co-President 動。
  // 沒做成就把名單重讀一次，畫面上的勾才會跟資料庫一樣（不然那一格會停在他剛剛按的樣子）。
  if (act === "past-public" || act === "past-hide") {
    const on = b.checked, term = b.dataset.term;
    S.busy = true; S.msg = ""; render();
    try {
      if (act === "past-public") { await PAST.setPastPublic(term, on); S.msg = T(on ? "msg.pastOpened" : "msg.pastClosed", { term: String(term).replace(/[^\w-]/g, "") }); }
      else await PAST.setPastHidden(id, on);
    } catch (err) { S.msg = T("err.change") + D.says(err); }
    S.busy = false;
    await loadPast();
    return;
  }

  if (act === "approve") {
    const ok = b.checked;
    S.busy = true; render();
    try {
      await D.setApproved(id, ok);
      const p = S.people.find(x => x.id === id);
      if (p) p.public_approved = ok;
      S.busy = false; S.msg = "";
    } catch (err) { S.busy = false; S.msg = T("err.change") + D.says(err); }
    render();
    return;
  }

  // 第二把鑰匙轉下去（或轉回來）。跟上面那顆「approve」同一個形狀：
  // 只改記憶體裡那一筆，不重讀整份名單 —— 核可是一個一個看、一個一個按的。
  if (act === "approve-story") {
    const ok = b.checked;
    S.busy = true; render();
    try {
      await D.setStoryApproved(id, ok);
      const r = S.stories.find(x => x.id === id);
      if (r) r.story_approved = ok;
      S.busy = false; S.msg = "";
    } catch (err) { S.busy = false; S.msg = T("err.change") + D.says(err); }
    render();
    return;
  }

  // ── BT 島的島、在做的事、協作線（2026-11-17）──
  if (act === "im-open") { e.preventDefault(); history.pushState(null, "", "#island-map/" + id); await openIslandMap(id); return; }
  if (act === "im-back") { history.pushState(null, "", "#island-map"); await openIslandMap(null); return; }
  if (act === "im-prog-add") {
    const g = x => document.getElementById(x); const slug = (g("im-new-slug").value || "").trim().toLowerCase();
    if (!/^[a-z0-9-]{2,40}$/.test(slug)) { S.msg = T("err.imSlug"); render(); return; }
    const zh = g("im-new-zh").value.trim(), en = g("im-new-en").value.trim(); if (!zh && !en) { S.msg = T("err.imName"); render(); return; }
    S.busy = true; S.msg = ""; render();
    try { await D.upsertIslandProgram({ id: slug, team_id: id, kind: g("im-new-kind").value, name_zh: zh, name_en: en, sort: 100 + S.im.programs.filter(p => p.team_id === id).length * 10 }); await reloadIslandMap(T("msg.imBuilding")); }
    catch (err) { S.busy = false; S.msg = T("err.imSave") + D.says(err); render(); }
    return;
  }
  if (act === "im-prog-del") {
    if (UI.needAsk(S, b, T("confirm.imDelBuilding"))) return;
    S.busy = true; S.msg = ""; render();
    try { await D.deleteIslandProgram(id); await reloadIslandMap(T("msg.imBuildingDel")); }
    catch (err) { S.busy = false; S.msg = T("err.imSave") + D.says(err); render(); }
    return;
  }
  if (act === "im-conn-add") {
    const g = x => document.getElementById(x);
    S.busy = true; S.msg = ""; render();
    try { await D.upsertIslandConnection({ a: g("im-conn-a").value, b: g("im-conn-b").value, why_zh: g("im-conn-zh").value.trim(), why_en: g("im-conn-en").value.trim() }); await reloadIslandMap(T("msg.imConn")); }
    catch (err) { S.busy = false; S.msg = T("err.imSave") + D.says(err); render(); }
    return;
  }
  if (act === "im-conn-del") {
    if (UI.needAsk(S, b, T("confirm.imDelConn"))) return;
    S.busy = true; S.msg = ""; render();
    try { await D.deleteIslandConnection(id); await reloadIslandMap(T("msg.imConnDel")); }
    catch (err) { S.busy = false; S.msg = T("err.imSave") + D.says(err); render(); }
    return;
  }

  // ── BT 島上的貼文（2026-11-17）──
  if (act === "ip-open") { e.preventDefault(); history.pushState(null, "", "#island/" + id); await openIsland(id); return; }
  if (act === "ip-back") { history.pushState(null, "", "#island"); await openIsland(null); return; }
  if (act === "ip-new") { history.pushState(null, "", "#island/new"); S.ipSel = "new"; S.view = "island-edit"; S.msg = ""; render(); return; }
  if (act === "ip-save") {
    const patch = readIslandPost(); if (!patch) return;
    if (!patch.program) { S.msg = T("err.ipProgram"); render(); return; }
    if (!/^https:\/\//.test(patch.url)) { S.msg = T("err.ipUrl"); render(); return; }
    S.busy = true; S.msg = ""; render();
    try {
      const newId = await D.upsertIslandPost(id ? Object.assign({ id }, patch) : patch);
      if (!id) { history.replaceState(null, "", "#island/" + newId); S.ipSel = newId; }
      await reloadIsland(id ? T("msg.ipSaved") : T("msg.ipCreated"));
    } catch (err) { S.busy = false; S.msg = T("err.ipSave") + D.says(err); render(); }
    return;
  }
  if (act === "ip-publish" || act === "ip-unpublish") {
    if (act === "ip-unpublish" && UI.needAsk(S, b, T("confirm.ipUnpublish"))) return;
    S.busy = true; S.msg = ""; render();
    try {
      if (act === "ip-publish") { const patch = readIslandPost(); if (patch && patch.program && /^https:\/\//.test(patch.url)) await D.upsertIslandPost(Object.assign({ id }, patch)); }
      await D.setIslandPostStatus(id, act === "ip-publish" ? "published" : "archived");
      await reloadIsland(T(act === "ip-publish" ? "msg.ipPublished" : "msg.ipUnpublished"));
    } catch (err) { S.busy = false; S.msg = T("err.ipStatus") + D.says(err); render(); }
    return;
  }
  if (act === "ip-del") {
    if (UI.needAsk(S, b, T("confirm.ipDelete"))) return;
    S.busy = true; S.msg = ""; render();
    try { await D.deleteIslandPost(id); history.replaceState(null, "", "#island"); S.ipSel = null; S.view = "island"; await reloadIsland(T("msg.ipDeleted")); }
    catch (err) { S.busy = false; S.msg = T("err.ipSave") + D.says(err); render(); }
    return;
  }
  if (act === "ip-img-del") {
    S.busy = true; S.msg = ""; render();
    try { const cur = S.ip.find(x => x.id === id); await D.upsertIslandPost({ id, image_url: "" }); if (cur && cur.image_url) await D.removeIslandImage(cur.image_url); await reloadIsland(T("msg.ipImageDel")); }
    catch (err) { S.busy = false; S.msg = T("err.ipSave") + D.says(err); render(); }
    return;
  }

  // ── 歷史之路（2026-11-06）──
  if (act === "hi-open") { e.preventDefault(); history.pushState(null, "", "#history/" + id); await openHistory(id); return; }
  if (act === "hi-back") { history.pushState(null, "", "#history"); await openHistory(null); return; }
  if (act === "hi-new") { history.pushState(null, "", "#history/new"); S.hiSel = "new"; S.view = "history-edit"; S.msg = ""; render(); return; }
  // hi-save 這顆鈕 2026-11-06 起只有新的一站才有（要先存一次才有 id 掛照片）；既有的一站改了就存（onAutosave）。
  if (act === "hi-save") {
    const patch = readMilestone(); if (!patch) return;
    if (!patch.title_zh && !patch.title_en) { S.msg = T("err.hiTitle"); render(); return; }
    if (!patch.happened_on) { S.msg = T("err.hiDate"); render(); return; }
    if (!patch.slug) patch.slug = UI.hiSlug(patch.title_en, patch.happened_on);
    if (!UI.hiSlugOk(patch.slug)) { S.msg = T("err.hiSlug"); render(); return; }
    S.busy = true; S.msg = ""; render();
    try {
      const newId = await D.upsertMilestone(id ? Object.assign({ id }, patch) : patch);
      if (!id) { history.replaceState(null, "", "#history/" + newId); S.hiSel = newId; }
      await reloadHistory(id ? T("msg.hiSaved") : T("msg.hiCreated", { title: patch.title_zh || patch.title_en }));
    } catch (err) { S.busy = false; S.msg = T("err.hiSave") + D.says(err); render(); }
    return;
  }
  if (act === "hi-move") {
    const ids = UI.hiMove(S.hist, id, b.dataset.dir); if (!ids) return;
    S.busy = true; S.msg = ""; render();
    try { await D.reorderMilestones(ids); await reloadHistory(T("msg.hiMoved")); }
    catch (err) { S.busy = false; S.msg = T("err.hiMove") + D.says(err); render(); }
    return;
  }
  if (act === "hi-ready" || act === "hi-unready" || act === "hi-publish" || act === "hi-unpublish") {
    const m = S.hist.find(x => x.id === id); if (!m) return;
    const title = UI.hiTitle(m);
    if (act === "hi-publish" && UI.needAsk(S, b, T("confirm.hiPublish", { title }))) return;
    if (act === "hi-unpublish" && UI.needAsk(S, b, T("confirm.hiUnpublish", { title }))) return;
    S.busy = true; S.msg = ""; render();
    try {
      // 按「準備好了」之前先把表單上的字存一次，不然填了沒存就按會被擋「中英標題都要填」。
      if (act === "hi-ready") { const patch = readMilestone(); if (patch && UI.hiSlugOk(patch.slug) && patch.happened_on) await D.upsertMilestone(Object.assign({ id }, patch)); }
      await D.setMilestoneStatus(id, { "hi-ready": "ready", "hi-unready": "draft", "hi-publish": "published", "hi-unpublish": "archived" }[act]);
      await reloadHistory(T("msg." + act.replace("-", "."), { title }));
    } catch (err) { S.busy = false; S.msg = T("err.hiStatus") + D.says(err); render(); }
    return;
  }
  // hi-ph-save（存照片說明）那顆鈕 2026-11-06 拿掉了，兩格說明改了就存（onAutosave）。
  if (act === "hi-ph-del") {
    if (UI.needAsk(S, b, T("confirm.hiDelPhoto"))) return;
    S.busy = true; S.msg = ""; render();
    try { await D.deletePhoto(id); await reloadHistory(T("msg.hiPhotoDel")); }
    catch (err) { S.busy = false; S.msg = T("err.hiPhoto") + D.says(err); render(); }
    return;
  }

  if (act === "res-back") { await openRes(); return; }
  if (act === "res-new")  { await openResEdit(null); return; }
  if (act === "res-edit") { await openResEdit(S.res.find(r => r.id === id) || null); return; }
  if (await raClick(act, b, id)) return;
  // res-save 這顆鈕 2026-11-06 起只有新的一筆才有（還沒有 id）；建立之後留在編輯頁，接下來改了就存（onAutosave）。
  if (act === "res-save") {
    const val = i => { const el = document.getElementById(i); return el ? el.value.trim() : ""; };
    const patch = {
      title: val("rtitle"), blurb: val("rblurb"), kind: val("rkind"),
      url: val("rurl"), team: val("rteam") || null, status: val("rstatus"),
      ord: Number(val("rord")) || 100,
    };
    if (document.getElementById("rsection")) patch.section_id = val("rsection") || null;
    S.busy = true; S.msg = ""; render();
    try {
      const newId = await D.saveResource(null, patch);
      S.res = await D.loadResources();
      const made = S.res.find(r => r.id === newId) || null;
      S.busy = false;
      if (made) await openResEdit(made, T("msg.saved"));
      else { S.resEditing = null; S.msg = T("msg.saved"); S.view = "res"; render(); }
    } catch (err) { S.busy = false; S.msg = T("err.save") + D.says(err); render(); }
    return;
  }
  // 上架與下架（2026-11-06）留一顆鈕：它決定外面看不看得到。送的是整張表單加新狀態（資料層要有名稱與連結才收），
  // 所以打到一半還沒自動存的字也一起存進去。
  if (act === "res-status") {
    const box = b.closest("[data-autosave]"), v = box ? UI.formValues(box) : {}, to = b.dataset.to;
    const cur = S.res.find(r => r.id === id) || S.resEditing || {};
    const patch = { title: v.title || cur.title, blurb: v.blurb != null ? v.blurb : cur.blurb, kind: v.kind || cur.kind, url: v.url != null ? v.url : cur.url,
      team: (v.team != null ? v.team : cur.team) || null, ord: Number(v.ord != null ? v.ord : cur.ord) || 100, status: to };
    if ("section_id" in v) patch.section_id = v.section_id || null;
    // 下面那一塊（這一篇的內容）打到一半還沒存的字先存掉，等一下重畫才不會被洗掉。
    try { await raFlush(); } catch (err) { S.msg = T("err.save") + D.says(err); render(); return; }
    S.busy = true; S.msg = ""; render();
    try {
      await D.saveResource(id, patch);
      const r = S.res.find(x => x.id === id); if (r) Object.assign(r, patch);
      if (S.resEditing && S.resEditing.id === id) Object.assign(S.resEditing, patch);
      S.busy = false; S.msg = T(to === "published" ? "msg.resPublished" : "msg.resUnpublished"); render();
    } catch (err) { S.busy = false; S.msg = T("err.save") + D.says(err); render(); }
    return;
  }
  // ── 資源的大標（2027-01-13）：加一個、刪一個。改名字與排序是自動儲存（onAutosave 的 rsec-save）。
  if (act === "rsec-add") {
    const val = i => { const el = document.getElementById(i); return el ? el.value.trim() : ""; };
    const patch = { name_zh: val("rsec-new-zh"), name_en: val("rsec-new-en"), ord: val("rsec-new-ord") };
    if (!patch.name_zh) { S.msg = T("err.rsecName"); render(); return; }
    S.busy = true; S.msg = ""; render();
    try {
      await D.saveResourceSection(null, patch);
      S.resSecs = await D.loadResourceSections();
      S.busy = false; S.msg = T("msg.rsecAdded"); render();
    } catch (err) { S.busy = false; S.msg = T("err.save") + D.says(err); render(); }
    return;
  }
  if (act === "rsec-del") {
    if (UI.needAsk(S, b, T("confirm.delRsec"))) return;
    S.busy = true; S.msg = ""; render();
    try {
      const n = await D.deleteResourceSection(id);
      // 底下的資源變回沒有分，兩份都重讀。
      const [res, secs] = await Promise.all([D.loadResources(), D.loadResourceSections()]);
      S.res = res; S.resSecs = secs; dirty.forget("rsec-save:" + id);
      S.busy = false; S.msg = T("msg.rsecDeleted", { n }); render();
    } catch (err) { S.busy = false; S.msg = T("err.delete") + D.says(err); render(); }
    return;
  }
  if (act === "res-del") {
    if (UI.needAsk(S, b, T("confirm.delRes"))) return;
    S.busy = true; render();
    try {
      await D.deleteResource(id);
      S.busy = false; S.resEditing = null;
      await openRes();
    } catch (err) { S.busy = false; S.msg = T("err.delete") + D.says(err); render(); }
    return;
  }

});

// 語言（2026-10-19 中英切換，做法見 docs/2026-10-19-後台中英切換.md）。
// 開頁：網址 ?lang= 先、再上次存在 localStorage 的、都沒有就英文（Paul 拍板預設英文）。
// 切換：改字典的語言、存起來、把 ?lang= 寫進網址、重畫。**不重新載入頁面**，填到一半的東西都在 S 裡不會不見。
function readStored() { try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; } }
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

// 成員分頁的等級下拉（2026-10-23 批 3）：改了就送，toast 帶復原（送回原等級）。
document.addEventListener("change", async e => {
  // 信的照片（2026-11-16）：選了就縮圖、上傳、存進那一封信。
  const mph = e.target.closest("#mphoto");
  if (mph && S.view === "mail-edit") {
    const file = mph.files && mph.files[0]; if (!file) return;
    const kind = mph.dataset.k, cur = S.tpls.find(x => x.kind === kind); if (!cur) return;
    S.busy = true; S.msg = ""; render();
    try {
      const url = await D.uploadMailPhoto(kind, await shrinkImage(file));
      const old = cur.hero_url;
      await D.setMailOptions(kind, cur.lang_mode || "auto", url);
      cur.hero_url = url; if (S.tplDraft) S.tplDraft.hero_url = url;
      if (old) await D.removeMailPhoto(old);
      S.busy = false; S.msg = T("msg.mailPhotoSaved");
    } catch (err) { S.busy = false; S.msg = T("err.save") + D.says(err); }
    render(); return;
  }
  // 資源的每一篇（2027-02-16）：勾「這張圖可以公開」立刻送；選了檔就縮圖上傳。
  const raOk = e.target.closest('[data-act="ra-cover-ok"],[data-act="ra-img-ok"]');
  if (raOk && S.view === "res-edit") { await raConsent(raOk); return; }
  const raFile = e.target.closest(".ra-file");
  if (raFile && S.view === "res-edit") { const f = (raFile.files || [])[0]; if (f) await raUpload(raFile.dataset.kind, raFile.dataset.id, f); return; }
  // 歷史之路（2026-11-06）：勾同意立刻送（這一格是上架的門，不該等人按存）；選了檔就縮圖上傳。
  const consent = e.target.closest('[data-act="hi-ph-consent"]');
  if (consent && S.view === "history-edit") {
    const on = consent.checked;
    S.busy = true; S.msg = ""; render();
    try { await D.updatePhoto(consent.dataset.id, { consent: on }); await reloadHistory(T("msg.hiPhotoSaved")); }
    catch (err) { S.busy = false; S.msg = T("err.hiPhoto") + D.says(err); render(); }
    return;
  }
  // BT 島上的貼文（2026-11-17）：勾同意立刻送；選了圖就縮圖上傳。
  const ipConsent = e.target.closest('[data-act="ip-consent"]');
  if (ipConsent && S.view === "island-edit") {
    S.busy = true; S.msg = ""; render();
    try { await D.upsertIslandPost({ id: ipConsent.dataset.id, consent: ipConsent.checked }); await reloadIsland(T("msg.ipSaved")); }
    catch (err) { S.busy = false; S.msg = T("err.ipSave") + D.says(err); render(); }
    return;
  }
  const ipFile = e.target.closest("#ip-file");
  if (ipFile && S.view === "island-edit") { const f = (ipFile.files || [])[0]; if (f) await uploadIslandImage(ipFile.dataset.id, f); return; }
  const fileEl = e.target.closest("#hi-file");
  if (fileEl && S.view === "history-edit") { const fs = Array.from(fileEl.files || []); if (fs.length) await uploadFiles(fileEl.dataset.id, fs); return; }
  // 多選加人（2026-10-24）：勾一個人、換等級，改 pk 再重畫。
  const pkEl = e.target.closest('[data-act="pk-tick"],[data-act="pk-level"],[data-act="pk-sel"],[data-act="pk-blevel"]');
  if (pkEl && S.mp && S.view === "members") { S.mp.pk = UI.pkReduce(S.mp.pk, S.mp.cadres, S.mp.rows.map(r => r.user_id), pkEl); render(); return; }
  // 一張名單（2026-11-28）：每一行的下拉是沒有・看・改・管。不在裡面的人選看、改、管就是加進來；選「沒有」就是移出。
  const el = e.target.closest('[data-act="members-level"]');
  if (!el || !S.mp || S.view !== "members") return;
  const id = el.dataset.id, r = S.mp.rows.find(x => x.user_id === id) || S.mp.cadres.find(c => c.id === id); if (!r) return;
  const ws = S.mp.ws, was = (S.mp.rows.find(x => x.user_id === id) || {}).level || null, to = el.value === "none" ? null : el.value;
  if (was === to) return;
  const go = l => l ? D.assign(id, ws, l) : D.unassign(id, ws);
  const say = l => l ? T("msg.mpLevel", { name: UI.mpName(r), level: T("level." + l) }) : T("msg.mpRemoved", { name: UI.mpName(r) });
  S.busy = true; S.msg = ""; render();
  try {
    await go(to);
    S.undo = async () => { S.busy = true; render(); try { await go(was); await reloadMembers(say(was)); } catch (e) { S.busy = false; S.msg = T("err.mpAssign") + D.says(e); render(); } };
    await reloadMembers(say(to));
  } catch (e) { S.busy = false; S.msg = T(to ? "err.mpAssign" : "err.mpRemove") + D.says(e); render(); }
});

// 多選加人（2026-10-24）：找名字是邊打邊篩，重畫後把游標放回去；在那一塊裡按 Enter 就是按「加 N 個人」（空白鍵勾選是瀏覽器原生的）。
document.addEventListener("input", e => {
  // 歷史之路（2026-11-06）：新的一站打英文標題或日期時，代號跟著算；人自己改過代號就不再動它。
  if (S.view === "history-edit" && S.hiSel === "new" && (e.target.id === "hi-ten" || e.target.id === "hi-date")) {
    const slugEl = document.getElementById("hi-slug");
    if (slugEl && !slugEl.dataset.touched) slugEl.value = UI.hiSlug(document.getElementById("hi-ten").value, document.getElementById("hi-date").value);
    return;
  }
  if (S.view === "history-edit" && e.target.id === "hi-slug") { e.target.dataset.touched = "1"; return; }
  const el = e.target.closest('[data-act="pk-q"],[data-act="pk-mq"]');
  if (!el || !S.mp || S.view !== "members") return;
  S.mp.pk = UI.pkReduce(S.mp.pk, S.mp.cadres, S.mp.rows.map(r => r.user_id), el); render(); UI.pkRefocus(el.dataset.ns, el.dataset.act === "pk-mq" ? "mq" : "q");
});
document.addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  const box = e.target.closest(".picker"); if (!box) return;
  const go = box.querySelector('[data-act="members-assign"],[data-act="ws-assign"]'); if (!go || go.disabled) return;
  e.preventDefault(); go.click();
});
