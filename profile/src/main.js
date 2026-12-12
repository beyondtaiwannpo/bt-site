// /profile/ 的邏輯（2027-01-03，人的名錄變成關係網）。畫面與純函式在 ./ui.js，資料庫那一半在 supabase/migrations/2027-01-03-people-network.sql。
// ⚠ 這一頁沒登入也要能填。讀用 rc_public_profile(token)、存用 rc_public_profile_save(token, p)，兩支是開給 anon 的。
//   門在資料庫：連結不對、過期、被撤銷就回 null；一條連結一小時最多存 40 次；沒勾滿 18 歲不收。
// ⚠ 網址上的 token 等於那個人資料的鑰匙。它只出現在下面叫資料庫的那兩句與換語言的網址（UI.langHref），
//   **不要印到 console、不要放進 sessionStorage、不要接到任何別的網址後面**。草稿的鑰匙是它的雜湊（UI.draftKey）。
// 這裡管：載入、換分頁、存、存完重讀一次、語言、填到一半的內容（只留在這個分頁）。
// 2026-12-11：「學經歷」那一頁拿掉了（Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目），這裡跟著拿掉兩塊：
//   那四串「加一筆、拿掉這一筆」的按鈕，還有高中那一格要的全國高中名冊（app/schools.json）。那兩題加一筆拿一筆是表單引擎自己處理的。
// 2027-01-25（Paul：「once they fill out the form, they should get their account… their account should be linked to that databases」）：
//   1. 存完之後叫 rc_public_profile_account(token)：名單上這個人還沒有帳號，資料庫就用他的 email 開一組碼、寄一封信，
//      存好的那一頁多一塊「你的帳號」，一顆馬上開帳號的鈕（連到 /app/?invite=碼）。
//   2. 網址上沒有 token、但這台瀏覽器有登入：跟資料庫要他自己的那一條（rc_my_profile_link），之後讀寫照舊走那兩支，
//      改的是名單上同一個人。這一條**只放在記憶體**（S.tok），不進網址、不進儲存空間；換語言的網址只帶網址上本來的那一條（urlToken）。
// 2027-01-26（Paul：「not every link is gonna be the same questions, because the link goes to different person」）：
//   連結帶著一套故事題的時候，第 4 步是表單引擎畫的那一套（格子名字是 fx-題目 id），讀回來走 UI.readSet，條件邏輯走 UI.refreshSet。
import { supabase } from "../../shared/supabase.js";
import * as UI from "./ui.js";
import * as Join from "./join.js";

// view：loading（HTML 裡那一句）、form、done、wrong（連結不對）、fail（載不進來）
// self：登入的人改自己的那一份（沒有網址上的 token）。tok：那時候跟資料庫要來的那一條。account：存完之後開帳號那一步的結果。
// 2027-02-09：step 是現在在第幾個分頁（UI.tabsOf，從 1 算）。ok 是存好之後那一句（留在表單上的時候才有）。
// 2027-03-08：up 是正在上傳的那幾格、names 是傳好的檔名（畫面上給他看，只在記憶體）、hash 是連結的 sha256（上傳的資料夾，算一次就記著）。
// 2027-03-09：thumbs 是照片那一格剛傳好的那幾張（路徑 → people bucket 的公開網址，只在記憶體，畫小圖用）。
const S = { view: "loading", data: null, form: UI.blank(), step: 1, errors: {}, msg: "", ok: "", busy: false, offline: false, base: "", self: false, tok: "", account: null, mine: "", uid: "", alumni: null, member: null, up: {}, names: {}, hash: "", thumbs: {} };
const tabCount = () => UI.tabsOf(S.form).length;
const root = () => document.getElementById("pf-root");
const isEn = () => document.documentElement.getAttribute("data-lang") === "en";
const urlToken = () => new URLSearchParams(location.search).get("t") || "";
// 公開連結（S.join）借同一個位子記草稿的鑰匙；它打不開任何人的資料，叫資料庫的時候走另外兩支（rc_public_join_form、rc_public_join_full）。
const token = () => urlToken() || S.tok;
// 2026-12-11 公開連結（?j=…）：名單上還沒有的人自己加進名單。跟個人連結同一個畫面，差別是還沒有這個人：
// 前面幾頁不存，最後一頁一次送出（bootJoin、sendJoin）。送出之後的那兩張畫面在 ./join.js。
// 網址上同時有 ?t= 的時候照個人連結走。
const joinToken = () => (urlToken() ? "" : new URLSearchParams(location.search).get("j") || "");
const meta = () => { const d = S.data || {}, pf = d.profile || {}; return { events: d.events, photo_url: pf.photo_url, expires_at: d.expires_at, done_at: pf.done_at, self: S.self, account: S.account }; };

function render() {
  const el = root(); if (!el) return;
  if (S.view === "closed") el.innerHTML = Join.closedHTML(isEn());
  else if (S.view === "sent") el.innerHTML = Join.sentHTML(S.form.age === "yes", S.form.contacts.email, isEn());
  else if (S.view === "wrong") el.innerHTML = UI.wrongLinkHTML(isEn());
  else if (S.view === "nomine") el.innerHTML = UI.noMineHTML(isEn(), S.mine);
  else if (S.view === "fail") el.innerHTML = UI.loadFailHTML(isEn(), S.offline);
  else if (S.view === "done") el.innerHTML = UI.doneHTML(S.form, meta(), isEn());
  else if (S.view === "form") el.innerHTML = UI.formHTML(S.form, { step: S.step, en: isEn(), errors: S.errors, msg: S.msg, ok: S.ok, busy: S.busy, meta: meta(), up: S.up, names: S.names, thumbs: S.thumbs });
}
// 換步或存完之後：捲回最上面，焦點放到那一步的標題（讀螢幕的人聽得到換到哪一步）；有錯就放到第一個有錯的格子。
function land() {
  const bad = document.querySelector('#pf-root [aria-invalid="true"]'), h = document.getElementById("pf-h");
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (bad) { bad.focus({ preventScroll: true }); bad.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }); return; }
  window.scrollTo(0, 0);
  if (h) h.focus({ preventScroll: true });
}

// 畫面上的格子讀回 S.form（畫面上只有現在這一步的格子，別步的值留在 S.form 裡不動）。
function sync() {
  const f = document.getElementById("pf-form");
  if (S.view === "form" && f) S.form = UI.readSet(f, UI.readForm(f.elements, S.form));
}
// 填到一半的內容：停手 300 毫秒才寫一次；換步、離開分頁時馬上寫。
let draftTimer = 0;
function keep() { clearTimeout(draftTimer); draftTimer = 0; if (S.view === "form") UI.draftSave(token(), S.form, S.step, S.base); }
function keepSoon() { clearTimeout(draftTimer); draftTimer = setTimeout(keep, 300); }

// 換分頁：不檢查、不存，打到一半的留在狀態與草稿裡（存的時候每一次都送整份，別頁改過的也一起存）。
function go(step) {
  sync();
  S.step = Math.min(Math.max(step, 1), tabCount()); S.msg = ""; S.ok = "";
  keep(); render(); land();
}

async function load() {
  // 2026-12-11：他的學校與工作（一筆一列）另外問一支。那一支還不在（2027-03-01-profile-rows.sql 沒跑）或這一趟失敗就是 null，
  // 那兩題照原本那幾段的資料畫、照原本的路存（UI.fromServer 的第二個參數）。
  // 同一天稍晚：Facebook、WeChat、WhatsApp 三種聯絡方式也另外問一支（2027-03-02-profile-more-contacts.sql），一樣是沒有就 null。
  // 2027-03-09：暱稱與「怎麼認識 BT」也另外問一支（2027-03-09-profile-photo-nickname.sql）。有它才算「照片那一格傳得到名單上」（UI.photoBox）。
  const [{ data, error }, rows, more, about] = await Promise.all([
    supabase.rpc("rc_public_profile", { p_token: token() }),
    supabase.rpc("rc_public_profile_rows", { p_token: token() }).then(r => (r.error ? null : r.data), () => null),
    supabase.rpc("rc_public_profile_contacts", { p_token: token() }).then(r => (r.error ? null : r.data), () => null),
    supabase.rpc("rc_public_profile_about", { p_token: token() }).then(r => (r.error ? null : r.data), () => null),
  ]);
  if (error) throw error;
  S.rows = rows || null; S.more = more || null; S.about = about || null;
  return data && data.person ? data : null;
}
async function save() {
  if (S.busy) return;
  sync();
  // 整份看一遍（別的分頁還沒看到的題目先不擋，UI.validate 的第二個參數）。沒勾「我已滿 18 歲」、名字空的、格式不對的，都在這裡擋下來，不叫資料庫。
  const here = S.step, v = UI.validate(S.form, here, isEn());
  S.ok = "";
  if (!v.ok) { S.errors = v.errors; if (v.step) S.step = v.step; S.msg = Object.keys(v.errors).length === 1 && v.errors.adult ? "" : UI.t("fix", isEn()); keep(); render(); land(); return; }
  S.errors = {}; S.msg = ""; S.busy = true; keep(); render();
  try {
    if (!supabase) throw new Error("no_client");
    const { error } = await supabase.rpc("rc_public_profile_save", { p_token: token(), p: UI.toPayload(S.form, S.data && S.data.profile) });
    if (error) throw error;
    // 學校與工作那兩題：一筆寫成名單上的一列，另外一支存（資料庫有那一支、表單裡有那兩題才叫）。
    const rp = S.form.rowsV ? UI.rowsPayload(S.form) : null;
    if (rp) { const r2 = await supabase.rpc("rc_public_profile_rows_save", { p_token: token(), p: rp }); if (r2.error) throw r2.error; }
    // 題目的格子連到 Facebook、WeChat、WhatsApp 的：另外一支存（一樣是資料庫有那一支、表單裡有連過去的格子才叫）。
    const cp = UI.contactsPayload(S.form);
    if (cp) { const r3 = await supabase.rpc("rc_public_profile_contacts_save", { p_token: token(), p: cp }); if (r3.error) throw r3.error; }
    // 2027-03-09：題目的格子連到暱稱、「怎麼認識 BT」的，另外一支存（資料庫有那一支、表單裡有連過去的格子才叫）。
    const ap = UI.aboutPayload(S.form);
    if (ap) { const r4 = await supabase.rpc("rc_public_profile_about_save", { p_token: token(), p: ap }); if (r4.error) throw r4.error; }
    // 照片那一格剛傳了一張：把它在 people bucket 的公開網址交給資料庫，資料庫驗過號碼與檔案才換掉名單上的照片。
    const ph = UI.photoAnswer(S.form);
    if (ph) {
      const url = supabase.storage.from("people").getPublicUrl(ph).data.publicUrl;
      const r5 = await supabase.rpc("rc_public_profile_photo", { p_token: token(), p: { url, adult: S.form.adult === true } }); if (r5.error) throw r5.error;
    }
    UI.draftClear(token());
    // 存完重讀一次：新加的學歷與經歷這時候才有 id，下一次存才是「改那一列」而不是再加一列。
    // 讀不回來不算失敗（已經存進去了），留著畫面上那一份，照樣說存好了。
    try {
      const d = await load();
      if (d) { S.data = d; S.base = (d.profile && d.profile.updated_at) || ""; S.form = withAlumni(Object.assign(UI.fromServer(d, S.rows, S.more, S.about), { adult: S.form.adult, age: S.form.age })); }
    } catch (e) { /* 留著原本那一份 */ }
    // 開帳號：登入的人本來就有帳號，不用問。這一步失敗不算沒存（檔案已經存進去了），那一塊講一句就好。
    // 2027-02-09：拿連結的人第一次存（不用等到最後一頁）就開；問過、有結果了就不再問（不然每存一頁寄一次）。
    if (S.self) S.account = { state: "self" };
    else if (!S.account || S.account.state === "error" || S.account.state === "no_email") S.account = await accountFor();
    S.busy = false;
    // 登入的人：留在這一頁，講一句存好了。拿連結的人：往下一頁；最後一頁存完才是「存好了」那一頁（帳號那一塊在那裡）。
    const tabs = UI.tabsOf(S.form);
    if (S.self) S.ok = UI.t("saved", isEn());
    else if (here < tabs.length) { S.step = here + 1; S.ok = UI.t("savedNext", isEn(), { next: UI.tabLabel(tabs[here], isEn()) }); }
    else S.view = "done";
    render(); land();
  } catch (err) {
    // 沒存進去：他打的每一個字都留在 S.form 與草稿裡，畫面回到有錯的那一步，講原因。
    const at = UI.errorField(err);
    S.busy = false;
    const pe = UI.parseError(err);
    // 對得到格子的錯誤放在那一格底下（存的是代碼，換語言重畫時句子跟著換）；對不到的放最上面。
    if (at) { S.errors = { [at]: pe.code === "too_long" ? "too_long:" + pe.field : pe.code }; S.step = UI.stepOf(at, S.form) || S.step; S.msg = ""; }
    else S.msg = UI.errorText(navigator.onLine === false ? "network" : err, isEn());
    console.error("/profile/ 沒存進去：", pe.code);
    keep(); render(); land();
  }
}

async function accountFor() {
  try {
    const { data, error } = await supabase.rpc("rc_public_profile_account", { p_token: token(), p_lang: isEn() ? "en" : "zh" });
    if (error) throw error;
    return data || { state: "error" };
  } catch (e) {
    const code = UI.parseError(e).code;
    console.error("/profile/ 開帳號那一步沒成功：", code);
    return { state: "error", code };
  }
}
// 2027-02-10：登入的校友多一個分頁「校友頁」。只讀自己那一列的兩格（RLS 本來就只給自己的），這一頁不寫校友故事。
// 2027-02-12：登入的幹部多一個分頁「幹部」。只讀自己那一列的兩格（團隊頁現在的狀態），這一頁不寫 profiles（大頭照與 team 照舊在 /settings/ 改）。
// 不是校友／幹部、讀不到，都當成沒有那一頁（S.alumni、S.member 留 null）。
// 2026-12-11 速度：自己那一列只讀一次（以前校友、幹部各讀一次，加上校友故事，三輪），而且跟個人連結的資料同一輪問。
async function selfTabs(uid) {
  try {
    const { data: me, error } = await supabase.from("profiles").select("role, public_profile, public_approved").eq("id", uid).maybeSingle();
    if (error || !me) return;
    if (me.role === "cadre") S.member = { team: UI.memberState(me) };
    if (me.role !== "alumni") return;
    const { data: row, error: e2 } = await supabase.from("alumni_stories").select("public_story, story_approved").eq("id", uid).maybeSingle();
    if (!e2) S.alumni = { state: UI.alumniState(row) };
  } catch (e) { /* 沒有那一頁就是了 */ }
}
// 把校友頁、幹部那兩格放回表單的狀態（從資料庫或草稿重建之後都要放一次）。
// ask：拿連結的人（沒有登入）第一頁多問滿 18 歲了沒、登入用的 email；登入的人已經有帳號，不問。
const withAlumni = f => Object.assign(f, S.self ? {} : { ask: true }, S.alumni ? { alumni: S.alumni } : {}, S.member ? { member: S.member } : {});
// 登入的人：跟資料庫要他自己的那一條。沒登入、名單上沒有他、他是幹部，都回空字串（S.mine 記為什麼）。
async function mine() {
  let session = null;
  try { session = ((await supabase.auth.getSession()).data || {}).session; } catch (e) { return ""; }
  if (!session) return "";
  const { data, error } = await supabase.rpc("rc_my_profile_link");
  if (error) { S.mine = UI.parseError(error).code; return ""; }
  if (!data || !data.token) { S.mine = "no_record"; return ""; }
  S.uid = (session.user || {}).id || "";
  return data.token;
}

async function boot() {
  try {
    // 網址上沒有 token，或短到不可能是真的（資料庫發的是 64 個字）：登入的人改自己的那一份；沒登入就說連結不對。
    if (urlToken().length < 32) {
      const mt = supabase ? await mine() : "";
      if (!mt) { S.view = S.mine ? "nomine" : "wrong"; render(); return; }
      S.tok = mt; S.self = true; langLink();
    }
    if (token().length < 32) { S.view = "wrong"; render(); return; }
    if (!supabase) throw new Error("no_client");
    const selfP = S.self ? selfTabs(S.uid) : null;
    const d = await load();
    if (!d) { S.view = "wrong"; render(); return; }
    if (selfP) await selfP;
    S.data = d; S.base = (d.profile && d.profile.updated_at) || ""; S.form = withAlumni(UI.fromServer(d, S.rows, S.more, S.about));
    const draft = UI.draftLoad(token(), S.base);
    // 草稿裡沒有題目（每次照資料庫那一份）；答案疊在資料庫那一份上面，草稿比較舊的那幾題不會把存過的蓋成空的。
    // 要不要勾滿 18 歲也照資料庫那一份（草稿裡沒有，倒回來是「要勾」）。
    if (draft) { S.form = withAlumni(Object.assign(draft.state, { needAdult: S.form.needAdult, hasMore: S.form.hasMore, rowsV: S.form.rowsV, ctV: S.form.ctV, aboutV: S.form.aboutV, education: S.form.education, career: S.form.career, middle: draft.state.middle || S.form.middle, high: draft.state.high || S.form.high, sets: S.form.sets, answers: Object.assign({}, S.form.answers, draft.state.answers) })); S.step = Math.min(draft.step, tabCount()); }
    // 草稿裡有剛傳好、還沒存的照片：小圖照它的公開網址畫回來（S.thumbs 只在記憶體，重新整理就沒了）。
    { const ph = UI.photoAnswer(S.form); if (ph) S.thumbs = { [ph]: supabase.storage.from("people").getPublicUrl(ph).data.publicUrl }; }
    S.view = "form"; render();
  } catch (e) {
    console.error("/profile/ 載入失敗：", UI.parseError(e).code);
    S.view = "fail"; S.offline = navigator.onLine === false; render();
  }
}

// ── 公開連結 ────────────────────────────────────────────────────────────
async function bootJoin() {
  joinLang();
  try {
    if (!Join.looksLikeToken(joinToken())) { S.view = "closed"; render(); return; }
    if (!supabase) throw new Error("no_client");
    const { data, error } = await supabase.rpc("rc_public_join_form", { p_token: joinToken() });
    if (error) throw error;
    if (!data || data.state !== "open") { S.view = "closed"; render(); return; }
    S.tok = "join:" + joinToken();
    S.form = UI.joinState(data);
    const draft = UI.draftLoad(token(), "");
    // 草稿只拿他打過的字；題目、資料庫認得哪幾格，照這一次問到的。
    if (draft) { const b = S.form; S.form = Object.assign({}, b, draft.state, { adult: false, needAdult: b.needAdult, hasMore: b.hasMore, rowsV: b.rowsV, ctV: b.ctV, aboutV: b.aboutV, sets: b.sets, answers: Object.assign({}, b.answers, draft.state.answers), middle: [], high: [] }); S.step = Math.min(draft.step, tabCount()); }
    S.view = "form";
  } catch (e) {
    console.error("/profile/ 公開連結載入失敗：", UI.parseError(e).code);
    S.view = navigator.onLine === false || UI.parseError(e).code === "network" ? "fail" : "closed"; S.offline = navigator.onLine === false;
  }
  render();
}
// 往下一頁：只看這一頁，不存。
function nextJoin() {
  sync();
  const v = UI.validate(S.form, S.step, isEn());
  if (!v.ok) { S.errors = v.errors; if (v.step) S.step = v.step; S.msg = UI.t("fix", isEn()); keep(); render(); land(); return; }
  S.errors = {}; go(S.step + 1);
}
async function sendJoin() {
  if (S.busy) return;
  sync();
  const v = UI.validate(S.form, null, isEn());   // 送出的時候每一頁都看
  if (!v.ok) { S.errors = v.errors; if (v.step) S.step = v.step; S.msg = UI.t("fix", isEn()); keep(); render(); land(); return; }
  S.errors = {}; S.msg = ""; S.busy = true; keep(); render();
  try {
    const { error } = await supabase.rpc("rc_public_join_full", { p_token: joinToken(), p: UI.joinPayload(S.form, isEn()) });
    if (error) throw error;
    UI.draftClear(token()); S.view = "sent";
  } catch (err) {
    const pe = Join.parseError(err);
    if (pe.code === "closed_link") S.view = "closed";
    else if (pe.field) { S.errors = { [pe.field]: pe.error }; S.step = pe.field === "agree" ? S.step : 1; S.msg = UI.t("fix", isEn()); }
    else S.msg = Join.t("e_" + (navigator.onLine === false ? "network" : pe.code), isEn());
    console.error("/profile/ 公開連結沒送出去：", pe.code);
  }
  S.busy = false; render(); land();
}
function joinLang() { const a = document.getElementById("lang"); if (a) a.setAttribute("href", Join.langHref(joinToken(), isEn() ? "zh" : "en")); }

// ── 事件 ────────────────────────────────────────────────────────────────
// 把一格底下的錯誤收起來（他正在改那一格）。
function clearError(name) {
  if (!S.errors[name]) return;
  delete S.errors[name];
  const el = document.getElementById(UI.fieldId(name)), line = document.getElementById(UI.fieldId(name) + "-e");
  if (el) { el.removeAttribute("aria-invalid"); const box = el.closest(".pf-f"); if (box) box.classList.remove("pf-bad"); }
  if (line) { line.hidden = true; line.textContent = ""; }
}
// 2027-03-08：選了一個檔案就傳。傳進私人的 rc-uploads（2027-03-08-uploads-everywhere.sql），路徑用連結的雜湊當資料夾（UI.filePath），
// 連結本身不出現在路徑裡。傳好了路徑記進答案，按儲存才跟其他答案一起存。只有 BT 管紀錄的人讀得到這個檔。
// 2027-03-09：「寫回名單」選了照片的那一格（UI.isPhotoAt）不一樣：先跟資料庫要一個一次性的號碼，傳進公開的 people bucket
// （<名單上這個人>/self-<號碼>.<副檔名>，UI.photoPath），畫一張小圖；按儲存才換掉名單上的照片（save 裡的 rc_public_profile_photo）。
async function onFile(el) {
  const qid = el.dataset.fxup, file = el.files && el.files[0]; if (!qid || !file) return;
  const box = el.dataset.fxupbox != null && el.dataset.fxupbox !== "" ? Number(el.dataset.fxupbox) : null;
  const g = el.closest("[data-fxgrid]"), rw = el.closest("[data-fxrow]");
  const row = box == null ? 0 : (g && rw ? [...g.querySelectorAll("[data-fxrow]")].indexOf(rw) : -1);
  if (row < 0) return;
  sync();
  const id = "ans." + qid, key = box == null ? qid : `${qid}~${row}~${box}`;
  const bad = UI.fileProblemAt(S.form, qid, box, file, isEn());
  if (bad) { S.errors = Object.assign({}, S.errors, { [id]: "fx:" + bad }); render(); return; }
  if (S.errors[id]) { S.errors = Object.assign({}, S.errors); delete S.errors[id]; }
  S.up = Object.assign({}, S.up, { [key]: true }); render();
  try {
    let path = "";
    if (UI.isPhotoAt(S.form, qid, box, row)) {
      const { data: slot, error: se } = await supabase.rpc("rc_public_photo_slot", { p_token: token() });
      if (se) throw se;
      path = UI.photoPath(slot, file);
      if (!path) throw new Error("no_path");
      const { error } = await supabase.storage.from("people").upload(path, file, { upsert: false, contentType: file.type || undefined, cacheControl: "31536000" });
      if (error) throw error;
      S.thumbs = Object.assign({}, S.thumbs, { [path]: supabase.storage.from("people").getPublicUrl(path).data.publicUrl });
    } else {
      if (!S.hash) S.hash = await UI.linkHash(token());
      path = UI.filePath(S.form, qid, S.hash, file.name);
      if (!path) throw new Error("no_path");
      const { error } = await supabase.storage.from("rc-uploads").upload(path, file, { upsert: false, contentType: file.type || undefined });
      if (error) throw error;
    }
    sync();
    S.form = UI.putFile(S.form, qid, row, box, path);
    S.names = Object.assign({}, S.names, { [box == null ? qid : path]: file.name });
    keep();
  } catch (e) {
    const code = UI.parseError(e).code;
    console.error("/profile/ 檔案沒傳上去：", code);
    S.errors = Object.assign({}, S.errors, { [id]: "fx:" + UI.t(code === "too_many" ? "photoTooMany" : "uploadFail", isEn()) });
  }
  S.up = Object.assign({}, S.up); delete S.up[key];
  render();
}
// 打字或勾選：讀回狀態、把那一格的錯誤收起來、更新自我介紹的字數、稍後寫草稿。**不重畫**，不然打到一半的那一格會失去游標。
function onInput(e) {
  const el = e.target; if (!el || !el.closest || !el.closest("#pf-form")) return;
  // 上傳檔案那一格：選好檔案（change）才傳，打字的 input 事件不會從這裡來。
  if (el.type === "file") { if (e.type === "change" && el.dataset.fxup) onFile(el); return; }
  // 一套故事題裡的格子（引擎畫的）：整套讀回來、重算哪幾題藏起來，那一題的錯誤收起來。
  const fx = el.closest("[data-fx]");
  if (fx) {
    const f = document.getElementById("pf-form");
    S.form = UI.readSet(f, S.form); UI.refreshSet(f, S.form, isEn());
    const id = "ans." + fx.dataset.fx;
    if (S.errors[id]) { delete S.errors[id]; fx.classList.remove("fx-bad"); const er = fx.querySelector(".fx-err"); if (er) { er.hidden = true; er.textContent = ""; } }
    keepSoon(); return;
  }
  if (!el.name) return;
  S.form = UI.setField(S.form, el.name, el.type === "checkbox" ? el.checked : el.value);
  // 滿 18 歲了沒：公開連結選了「還沒」要換成短的那一張，所以重畫一次，焦點留在他剛選的那一個。
  if (el.name === "age") {
    if (e.type !== "change") return;
    const id = el.id; sync(); delete S.errors.age; S.msg = ""; keep();
    if (!S.form.join) { const box = el.closest(".pf-f"), er = document.getElementById("pf-age-e"); if (box) box.classList.remove("pf-bad"); if (er) { er.hidden = true; er.textContent = ""; } return; }
    render(); const r = document.getElementById(id); if (r) r.focus({ preventScroll: true }); return;
  }
  // 「名字至少填一個」標在英文名字那一格，填了中文名字也要把它收掉。
  for (const name of el.name === "name_zh" ? ["name_zh", "name_en"] : [el.name]) clearError(name);
  const count = document.getElementById(UI.fieldId(el.name) + "-c");
  if (count) count.textContent = UI.countText(el.value, el.maxLength);
  keepSoon();
}
document.addEventListener("input", onInput);
document.addEventListener("change", onInput);
document.addEventListener("click", e => {
  const b = e.target && e.target.closest && e.target.closest("#pf-root [data-nav],#pf-root [data-go]");
  if (!b || b.disabled) return;
  if (b.dataset.nav === "save") save();
  else if (b.dataset.nav === "next") nextJoin();
  else if (b.dataset.nav === "send") sendJoin();
  // 回去改：回到他剛才那一頁（最後一頁存完才會到「存好了」，所以是最後一頁）。
  else if (b.dataset.nav === "edit") { S.view = "form"; S.step = Math.min(S.step, tabCount()); S.errors = {}; S.msg = ""; S.ok = ""; render(); land(); }
  else if (b.dataset.go) go(Number(b.dataset.go));
});
// 表單裡按 Enter 不送出（這一頁沒有「送出表單」這件事，只有下一步與儲存兩顆按鈕）。
document.addEventListener("submit", e => { e.preventDefault(); });
// 離開或切到別的分頁：把還沒寫的草稿寫掉。
window.addEventListener("pagehide", () => { sync(); keep(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { sync(); keep(); } });

// 右上角換語言：index.html 那段小程式已經把 <html data-lang> 換好，這裡把畫面上的字讀回來、照新的語言重畫，
// 再把網址換成帶著 token 與新語言的那一條（重新整理、把連結存起來，語言都還在）。
function langLink() {
  const a = document.getElementById("lang"); if (!a) return;
  a.setAttribute("href", UI.langHref(urlToken(), isEn() ? "zh" : "en"));
}
document.addEventListener("bt-lang", () => {
  if (joinToken()) {
    sync(); S.msg = "";
    try { history.replaceState(null, "", Join.langHref(joinToken(), isEn() ? "en" : "zh")); } catch (e) { /* 換不了網址不影響填寫 */ }
    joinLang(); render(); return;
  }
  sync();
  if (S.msg) S.msg = "";
  S.ok = "";
  try { history.replaceState(null, "", UI.langHref(urlToken(), isEn() ? "en" : "zh")); } catch (e) { /* 換不了網址不影響填寫 */ }
  langLink(); render();
});
UI.ensureFx(document);
if (joinToken()) bootJoin();
else { langLink(); boot(); }
