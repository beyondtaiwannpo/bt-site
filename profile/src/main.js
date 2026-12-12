// /profile/ 的邏輯（2027-01-03，人的名錄變成關係網）。畫面與純函式在 ./ui.js，資料庫那一半在 supabase/migrations/2027-01-03-people-network.sql。
// ⚠ 這一頁沒登入也要能填。讀用 rc_public_profile(token)、存用 rc_public_profile_save_all(token, p)，兩支是開給 anon 的。
//   門在資料庫：連結不對、過期、被撤銷就回 null；一條連結一小時最多存 40 次。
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
import * as R from "./record.js";
import * as Tour from "./tour.js";

// view：loading（HTML 裡那一句）、form、done、wrong（連結不對）、fail（載不進來）
// self：登入的人改自己的那一份（沒有網址上的 token）。tok：那時候跟資料庫要來的那一條。account：存完之後開帳號那一步的結果。
// 2027-02-09：step 是現在在第幾個分頁（UI.tabsOf，從 1 算）。ok 是存好之後那一句（留在表單上的時候才有）。
// 2026-12-12：me 是他的帳號（shared/auth.js 的 whoAmI：role、avatar、名字…），只有登入的人有。avatar 是這一次選的照片縮好的小張（{ path, url }），存的時候放上帳號。owe 是名單存好了、帳號還沒跟上的那一張，下一次存再試。
// 2027-03-08：up 是正在上傳的那幾格、names 是傳好的檔名（畫面上給他看，只在記憶體）、hash 是連結的 sha256（上傳的資料夾，算一次就記著）。
// 2027-03-09：thumbs 是照片那一格剛傳好的那幾張（路徑 → people bucket 的公開網址，只在記憶體，畫小圖用）。
let Staff = null;   // ./staff.js，只有幹部登入才載
const S = { view: "loading", data: null, form: UI.blank(), step: 1, errors: {}, msg: "", ok: "", busy: false, offline: false, base: "", self: false, tok: "", account: null, mine: "", uid: "", me: null, avatar: null, owe: null, up: {}, names: {}, hash: "", key: "", thumbs: {} };
const tabCount = () => UI.tabsOf(S.form).length;
const root = () => document.getElementById("pf-root");
const isEn = () => document.documentElement.getAttribute("data-lang") === "en";
const urlToken = () => new URLSearchParams(location.search).get("t") || "";
// 公開連結（S.join）借同一個位子記草稿的鑰匙；它打不開任何人的資料，叫資料庫的時候走另外兩支（rc_public_join_form、rc_public_join_step）。
const token = () => urlToken() || S.tok;
// 2026-12-11 公開連結（?j=…）：名單上還沒有的人自己加進名單。跟個人連結同一個畫面，差別是還沒有這個人：
// 存第一頁的時候才建（bootJoin、saveJoin）。存好之後的那一張畫面在 ./join.js。key 是接著存後面幾頁用的鑰匙。
// 網址上同時有 ?t= 的時候照個人連結走。
const joinToken = () => (urlToken() ? "" : new URLSearchParams(location.search).get("j") || "");
const meta = () => { const d = S.data || {}, pf = d.profile || {}; return { events: d.events, photo_url: pf.photo_url, expires_at: d.expires_at, done_at: pf.done_at, self: S.self, me: S.me, account: S.account }; };

function render() {
  const el = root(); if (!el) return;
  bar();
  document.body.classList.toggle("pf-wide-page", !!(S.form && S.form.rec));
  if (S.view === "closed") el.innerHTML = Join.closedHTML(isEn());
  else if (S.view === "sent") el.innerHTML = Join.sentHTML(S.form.contacts.email, isEn());
  else if (S.view === "wrong") el.innerHTML = UI.wrongLinkHTML(isEn());
  else if (S.view === "nomine") el.innerHTML = UI.noMineHTML(isEn());
  else if (S.view === "fail") el.innerHTML = UI.loadFailHTML(isEn(), S.offline);
  else if (S.view === "done") el.innerHTML = UI.doneHTML(S.form, meta(), isEn());
  else if (S.view === "form") {
    const v = { step: S.step, en: isEn(), errors: S.errors, msg: S.msg, ok: S.ok, busy: S.busy, meta: meta(), up: S.up, names: S.names, thumbs: S.thumbs };
    if (Staff) v.staff = Staff.view(S.form, v);
    el.innerHTML = UI.formHTML(S.form, v);
    if (Staff) Staff.help(isEn());
  }
}
// 幹部：檔案與設定是同一頁（./staff.js）。團隊頁與設定那兩個分頁在網址後面記 #team、#settings，重新整理、從別頁點進來都停在那一頁。
const tabAt = n => (UI.tabsOf(S.form)[n - 1] || {}).k || "", own = k => k === "team" || k === "settings";
const hashStep = () => { const k = location.hash.slice(1); return own(k) ? UI.tabsOf(S.form).findIndex(x => x.k === k) + 1 : 0; };
function markTab() { if (Staff) try { const k = tabAt(S.step); history.replaceState(null, "", location.pathname + location.search + (own(k) ? "#" + k : "")); } catch (e) { /* 換不了網址不影響填寫 */ } }
async function staff(email) {
  if (!S.me || S.me.role !== "cadre") return;
  try {
    // whoIs 要問資料庫現在的值（fresh）：核可了沒、team、時區都畫在這一頁，不能是快取裡的。
    const m = await import("./staff.js");
    const ready = m.start({ uid: S.uid, email: email || "", me: () => S.me, patch: p => { S.me = Object.assign({}, S.me, p); }, render, signOut, lang: l => { if ((l === "en") !== isEn()) document.getElementById("lang").click(); } });
    Staff = m; await ready;
  } catch (e) { console.error("/profile/ 幹部的團隊頁與設定載不進來，檔案照樣能改：", UI.parseError(e).code); }
}
// 登入的人：最上面換成站台的頂欄（shared/nav.js），不然點右上角的大頭照進來就回不去首頁與工作區。拿連結的人照舊只有 logo。
// 這一頁的連結都是 no-referrer，頂欄的連結也一樣；token 不會出現在頂欄（它只拿得到角色、名字、大頭照）。
let Nav = null;
function bar() {
  if (!Nav || !S.me) return;
  let el = document.getElementById("pf-bar");
  if (!el) { el = document.createElement("div"); el.id = "pf-bar"; document.querySelector(".topbar").before(el); document.body.classList.add("pf-in"); }
  el.innerHTML = Nav.navHTML({ current: "myprofile", lang: isEn() ? "en" : "zh", role: S.me.role, name: (isEn() ? [S.me.name_en, S.me.name_zh] : [S.me.name_zh, S.me.name_en]).find(Boolean) || "", board: S.me.board_role, rail: false, avatar: S.me.avatar || "", ws: S.me.ws });
}
// 他的帳號與頂欄。讀不到就沒有頂欄，檔案照樣看得到、改得動。
async function whoIs(uid, fresh) {
  try {
    const [A, N] = await Promise.all([import("../../shared/auth.js"), import("../../shared/nav.js")]);
    const w = await A.whoAmI(uid, fresh);
    if (w.row) { Nav = N; S.me = Object.assign({}, w.row, { ws: w.ws || {} }); }
  } catch (e) { console.warn("/profile/ 帳號讀不到，少了頂欄。"); }
}
// 2026-12-12：每一種帳號的名字與照片都在這一頁改（以前在設定頁）。名單存好之後，把同一份名字與照片也放上他的帳號（profiles 自己那一列），
// 頂欄、團隊頁、進度牆、會議信讀的是那一份。回 false 就是那一份沒跟上（名單已經存好了，不算沒存）。
// 寫成字面的 update：check.sh 靠讀原始碼對「前端寫得進哪幾欄」，包成變數它看不懂。
async function syncAccount(pic) {
  if (!S.self || !S.me) return true;
  const zh = String(S.form.name_zh || "").trim(), en = String(S.form.name_en || "").trim(), me = S.me;
  // 學員的帳號一定要有名字（報名表用的是它），中文那一格空著就用英文的。
  const name_zh = zh || (me.role === "student" ? en : "") || null, name_en = en || null;
  try {
    if (name_zh !== (me.name_zh || null) || name_en !== (me.name_en || null)) {
      const { error } = await supabase.from("profiles").update({ name_zh: name_zh, name_en: name_en }).eq("id", S.uid);
      if (error) throw error;
    }
    if (pic) {
      const avatar = S.avatar && S.avatar.path === pic.ph ? S.avatar.url : await small(await (await fetch(pic.url)).blob());
      // 幹部的照片會放上公開的團隊頁（照片那一格底下寫了），Co-President 核可之後才出現。
      const { error } = me.role === "cadre"
        ? await supabase.from("profiles").update({ avatar: avatar, public_profile: true }).eq("id", S.uid)
        : await supabase.from("profiles").update({ avatar: avatar }).eq("id", S.uid);
      if (error) throw error;
    }
    (await import("../../shared/auth.js")).forgetMe();
    await whoIs(S.uid, true);
    return true;
  } catch (e) { console.error("/profile/ 帳號上的名字或照片沒跟上：", UI.parseError(e).code); return false; }
}
const small = async file => (await import("./photo.js")).compress(file);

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
  if (S.view === "form" && f) S.form = UI.readSet(f, UI.readRecord(f.elements, UI.readForm(f.elements, S.form)));
}
// 填到一半的內容：停手 300 毫秒才寫一次；換步、離開分頁時馬上寫。
let draftTimer = 0;
function keep() { clearTimeout(draftTimer); draftTimer = 0; if (S.view === "form" && !S.left) UI.draftSave(token(), S.form, own(tabAt(S.step)) ? 1 : S.step, S.base); }
function keepSoon() { clearTimeout(draftTimer); draftTimer = setTimeout(keep, 300); }

// 換分頁：不檢查、不存，打到一半的留在狀態與草稿裡（存的時候每一次都送整份，別頁改過的也一起存）。
function go(step) {
  sync();
  // 第一頁還沒存好：後面的點不開，講為什麼（已經寫在分頁底下，這裡讓讀螢幕的人也聽得到）。
  if (UI.isLocked(S.form) && step > 1) { S.step = 1; S.ok = ""; S.msg = UI.lockText(S.form, isEn()); keep(); render(); window.scrollTo(0, 0); return; }
  S.step = Math.min(Math.max(step, 1), tabCount()); S.msg = ""; S.ok = "";
  keep(); markTab(); render(); land();
}

async function load() {
  // 2026-12-11：他的學校與工作（一筆一列）另外問一支。那一支還不在（2027-03-01-profile-rows.sql 沒跑）或這一趟失敗就是 null，
  // 那兩題照原本那幾段的資料畫、照原本的路存（UI.fromServer 的第二個參數）。
  // 同一天稍晚：Facebook、WeChat、WhatsApp 三種聯絡方式也另外問一支（2027-03-02-profile-more-contacts.sql），一樣是沒有就 null。
  // 2027-03-09：暱稱與「怎麼認識 BT」也另外問一支（2027-03-09-profile-photo-nickname.sql）。有它才算「照片那一格傳得到名單上」（UI.photoBox）。
  // 2026-12-11：登入的人多問一支 rc_my_record（標籤、參加過的活動，2027-03-16-my-record.sql），沒有就少那一塊。
  const [{ data, error }, rows, more, about, info] = await Promise.all([
    supabase.rpc("rc_public_profile", { p_token: token() }),
    supabase.rpc("rc_public_profile_rows", { p_token: token() }).then(r => (r.error ? null : r.data), () => null),
    supabase.rpc("rc_public_profile_contacts", { p_token: token() }).then(r => (r.error ? null : r.data), () => null),
    supabase.rpc("rc_public_profile_about", { p_token: token() }).then(r => (r.error ? null : r.data), () => null),
    S.self ? supabase.rpc("rc_my_record").then(r => (r.error ? null : r.data), () => null) : null,
  ]);
  if (error) throw error;
  S.rows = rows || null; S.more = more || null; S.about = about || null; S.info = info || null;
  return data && data.person ? data : null;
}
// 存這一頁。leave 是「儲存並登入」那一顆：存好就到登入頁。
async function save(leave) {
  if (S.busy) return;
  if (joinToken()) return saveJoin(leave);
  sync();
  // 整份看一遍（別的分頁還沒看到的題目先不擋，UI.validate 的第二個參數）。名字或 email 空的、格式不對的，都在這裡擋下來，不叫資料庫。
  if (UI.isLocked(S.form)) S.step = 1;   // 草稿記著第 2 頁、可是後面還沒開：畫面上是第 1 頁，存的也是第 1 頁
  const here = S.step, v = UI.validate(S.form, here, isEn());
  S.ok = "";
  if (!v.ok) { badForm(v); return; }
  S.errors = {}; S.msg = ""; S.busy = true; keep(); render();
  try {
    if (!supabase) throw new Error("no_client");
    // 2027-03-14：姓名與故事、學校與工作、多的聯絡方式、暱稱，一趟存完（以前分四支叫）。任何一段不對就整份不存。
    const { error } = await supabase.rpc("rc_public_profile_save_all", { p_token: token(), p: UI.savePayload(S.form, S.data && S.data.profile) });
    if (error) throw error;
    let same = true;   // 帳號上的名字與照片跟上了沒（syncAccount）
    // 照片那一格剛傳了一張：把它在 people bucket 的公開網址交給資料庫，資料庫驗過號碼與檔案才換掉名單上的照片。
    const ph = UI.photoAnswer(S.form), url = ph ? supabase.storage.from("people").getPublicUrl(ph).data.publicUrl : "";
    if (ph) {
      const r5 = await supabase.rpc("rc_public_profile_photo", { p_token: token(), p: { url } }); if (r5.error) { await syncAccount(null); throw r5.error; }   // 名字已經存進名單了，帳號上的名字照樣跟上
    }
    UI.draftClear(token());
    const pic = ph ? { ph, url } : S.owe; same = await syncAccount(pic); S.owe = same ? null : pic;
    // 存完重讀一次：新加的學歷與經歷這時候才有 id，下一次存才是「改那一列」而不是再加一列。
    // 讀不回來不算失敗（已經存進去了），留著畫面上那一份，照樣說存好了。
    try {
      const d = await load();
      if (d) { S.data = d; S.base = (d.profile && d.profile.updated_at) || ""; S.form = mineForm(UI.fromServer(d, S.rows, S.more, S.about)); }
    } catch (e) { /* 留著原本那一份 */ }
    if (S.form.ask) S.form.open = true;   // 第一頁存好了（有 email 才存得了），後面的分頁打開
    // 開帳號：登入的人本來就有帳號，不用問。這一步失敗不算沒存（檔案已經存進去了），那一塊講一句就好。
    // 2027-02-09：拿連結的人第一次存（不用等到最後一頁）就開；問過、有結果了就不再問（不然每存一頁寄一次）。換了 email 才再問一次。
    const mailNow = String(S.form.contacts.email || "").trim().toLowerCase(), a = S.account;
    if (S.self) S.account = { state: "self" };
    else if (!a || a.state === "error" || a.state === "no_email" || (a.email && a.email !== mailNow)) S.account = await accountFor();
    if (!S.self) mailForSignIn();
    if (leave && S.account.state !== "error") { S.left = true; location.assign(UI.accountHref(S.account, isEn())); return; }
    saved(here, same);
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
// 登入那一頁先幫他填好 email。只放在這個分頁裡，不進網址。
function mailForSignIn() { try { sessionStorage.setItem("bt-join-mail", String(S.form.contacts.email || "").trim()); } catch (e) { /* 沒有就自己打 */ } }
function badForm(v) { S.errors = v.errors; if (v.step) S.step = v.step; S.msg = UI.t("fix", isEn()); keep(); render(); land(); }
// 存好了。登入的人：留在這一頁，講一句存好了。拿連結的人：往下一頁；最後一頁存完才是「存好了」那一頁。
function saved(here, same) {
  S.busy = false;
  const tabs = UI.tabsOf(S.form);
  if (S.self) S.ok = UI.t(same === false ? "savedNoPic" : "saved", isEn());
  else if (here < tabs.length) { S.step = here + 1; S.ok = UI.t("savedNext", isEn(), { next: UI.tabLabel(tabs[here], isEn()) }); }
  else S.view = S.form.join ? "sent" : "done";
  render(); land();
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
// 從資料庫或草稿重建表單之後都要過這一支：登入的人放上學校、工作、標籤（UI.withRecord）；名單上沒有名字的，先填他帳號上的那一個。
// ask：拿連結的人（沒有登入）。open：第一頁以前就存過、有 email，後面的分頁一開始就是開的。
const opened = () => { const d = S.data || {}; return !!((d.profile || {}).done_at && (d.contacts || {}).email); };
function mineForm(f) {
  if (!S.self) return Object.assign(f, { ask: true, open: opened() });
  const s = Object.assign(UI.withRecord(f, S.rows, S.info), Staff ? { staff: true } : {}), me = S.me || {};
  if (!String(s.name_zh || "").trim() && !String(s.name_en || "").trim()) Object.assign(s, { name_zh: me.name_zh || "", name_en: me.name_en || "" });
  return s;
}
// 登入的人：跟資料庫要他自己的那一條。沒登入、名單上沒有他，都回空字串（S.mine 記為什麼）。
async function mine() {
  let session = null;
  try { session = ((await supabase.auth.getSession()).data || {}).session; } catch (e) { return ""; }
  if (!session) return "";
  S.uid = (session.user || {}).id || "";
  const email = (session.user || {}).email;
  const [{ data, error }] = await Promise.all([supabase.rpc("rc_my_profile_link"), whoIs(S.uid, true).then(() => staff(email))]);
  if (error) { S.mine = UI.parseError(error).code; return ""; }
  if (!data || !data.token) { S.mine = "no_record"; return ""; }
  return data.token;
}

async function boot() {
  try {
    // 網址上沒有 token，或短到不可能是真的（資料庫發的是 64 個字）：登入的人改自己的那一份；沒登入就說連結不對。
    if (urlToken().length < 32) {
      const mt = supabase ? await mine() : "";
      // 幹部的名單還沒接上：檔案那一頁說明怎麼辦，團隊頁與設定照樣能用。
      if (!mt && Staff) { S.self = true; S.form = Object.assign(UI.blank(), { staff: true }); S.step = hashStep() || 1; S.view = "form"; langLink(); render(); return; }
      if (!mt) { S.view = S.mine ? "nomine" : "wrong"; render(); return; }
      S.tok = mt; S.self = true; langLink();
    }
    if (token().length < 32) { S.view = "wrong"; render(); return; }
    if (!supabase) throw new Error("no_client");
    const d = await load();
    if (!d) { S.view = "wrong"; render(); return; }
    S.data = d; S.base = (d.profile && d.profile.updated_at) || ""; S.form = mineForm(UI.fromServer(d, S.rows, S.more, S.about));
    const draft = UI.draftLoad(token(), S.base);
    // 草稿裡沒有題目（每次照資料庫那一份）；答案疊在資料庫那一份上面，草稿比較舊的那幾題不會把存過的蓋成空的。
    // 滿 18 歲了沒、後面的分頁開了沒，也照資料庫那一份。
    const rec = draft ? UI.recDraft(S.form.rec, draft.state.rec) : null;
    if (draft) { S.form = mineForm(Object.assign(draft.state, { over18: S.form.over18, hasMore: S.form.hasMore, rowsV: S.form.rowsV, ctV: S.form.ctV, aboutV: S.form.aboutV, education: S.form.education, career: S.form.career, middle: draft.state.middle || S.form.middle, high: draft.state.high || S.form.high, sets: S.form.sets, answers: Object.assign({}, S.form.answers, draft.state.answers) })); if (rec) S.form.rec = rec; S.step = Math.min(draft.step, tabCount()); }
    // 草稿裡有剛傳好、還沒存的照片：小圖照它的公開網址畫回來（S.thumbs 只在記憶體，重新整理就沒了）。
    { const ph = UI.photoAnswer(S.form); if (ph) S.thumbs = { [ph]: supabase.storage.from("people").getPublicUrl(ph).data.publicUrl }; }
    S.step = hashStep() || S.step;
    S.view = "form"; render();
    if (S.form.rec && !Tour.seen(S.uid) && !own(tabAt(S.step))) tour();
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
    S.key = draft ? keyGet() : "";
    // 草稿只拿他打過的字；題目、資料庫認得哪幾格，照這一次問到的。
    if (draft) { const b = S.form; S.form = Object.assign({}, b, draft.state, { open: !!S.key, hasMore: b.hasMore, rowsV: b.rowsV, ctV: b.ctV, aboutV: b.aboutV, sets: b.sets, answers: Object.assign({}, b.answers, draft.state.answers), middle: [], high: [] }); S.step = Math.min(draft.step, tabCount()); }
    S.view = "form";
  } catch (e) {
    console.error("/profile/ 公開連結載入失敗：", UI.parseError(e).code);
    S.view = navigator.onLine === false || UI.parseError(e).code === "network" ? "fail" : "closed"; S.offline = navigator.onLine === false;
  }
  render();
}
// 鑰匙（rc_public_join_step 回的）：後面幾頁接著存同一個人用的，只能寫、讀不到任何東西，24 小時失效。跟草稿放一起，這個分頁關掉就沒了。
const keyAt = () => UI.draftKey(token()) + ".k";
function keyGet() { try { return sessionStorage.getItem(keyAt()) || ""; } catch (e) { return ""; } }
function keySet(k) { S.key = k; try { if (k) sessionStorage.setItem(keyAt(), k); } catch (e) { /* 存不了就只留在記憶體 */ } }
// 公開連結存這一頁。第一頁存好，資料庫建人、開登入，後面的分頁才打開。
async function saveJoin(leave) {
  sync();
  if (UI.isLocked(S.form)) S.step = 1;   // 草稿記著第 2 頁、可是後面還沒開：畫面上是第 1 頁，存的也是第 1 頁
  const here = S.step, v = UI.validate(S.form, here, isEn());
  S.ok = "";
  if (!v.ok) { badForm(v); return; }
  S.errors = {}; S.msg = ""; S.busy = true; keep(); render();
  try {
    const { data, error } = await supabase.rpc("rc_public_join_step", { p_token: joinToken(), p_key: S.key || "", p: UI.joinPayload(S.form, isEn()) });
    if (error) throw error;
    keySet((data && data.key) || ""); S.form.open = true; keep();
    if (leave || here >= tabCount()) { UI.draftClear(token()); try { sessionStorage.removeItem(keyAt()); } catch (e) { /* 同上 */ } }
    mailForSignIn();
    if (leave) { S.left = true; location.assign(Join.signInHref(isEn())); return; }
    saved(here);
  } catch (err) {
    const pe = Join.parseError(err);
    S.busy = false;
    if (pe.code === "closed_link") S.view = "closed";
    else if (pe.field) {
      // 那一格多半是題目裡的一格：照 validate 的同一套規矩掛上去。
      const l = UI.linkedBoxes(S.form).find(x => x.path === pe.field || (pe.field === "name_en" && x.path === "name_zh"));
      S.errors = { [l ? "ans." + l.q.id : pe.field]: l ? "fx:" + UI.errorText(pe.error, isEn()) : pe.error }; S.step = 1; S.msg = UI.t("fix", isEn());
    } else S.msg = Join.t("e_" + (navigator.onLine === false ? "network" : pe.code), isEn());
    console.error("/profile/ 公開連結沒存進去：", pe.code);
    render(); land();
  }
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
async function putPhoto(file) {
  const { data: slot, error: se } = await supabase.rpc("rc_public_photo_slot", { p_token: token() });
  if (se) throw se;
  const path = UI.photoPath(slot, file);
  if (!path) throw new Error("no_path");
  const { error } = await supabase.storage.from("people").upload(path, file, { upsert: false, contentType: file.type || undefined, cacheControl: "31536000" });
  if (error) throw error;
  S.thumbs = Object.assign({}, S.thumbs, { [path]: supabase.storage.from("people").getPublicUrl(path).data.publicUrl });
  return path;
}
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
      path = await putPhoto(file);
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
// 「我的檔案」換大頭照：跟問卷的照片那一格同一條路（先要號碼、傳進 people、按儲存才換掉名單上的）。
async function onRecPhoto(el) {
  const file = el.files && el.files[0]; if (!file) return;
  sync();
  const bad = R.photoProblem(file), fail = code => { S.errors = Object.assign({}, S.errors, { "rec.photo": code }); };
  delete S.errors["rec.photo"];
  if (bad) { fail(bad); render(); return; }
  S.up = Object.assign({}, S.up, { rec: true }); render();
  try {
    const path = await putPhoto(file);
    S.avatar = await small(file).then(url => ({ path, url }), () => null);   // 縮不了就等存的時候再從網址縮一次
    sync(); S.form = Object.assign({}, S.form, { rec: Object.assign({}, S.form.rec, { photo: path }) }); keep();
  } catch (e) {
    const code = UI.parseError(e).code; console.error("/profile/ 照片沒傳上去：", code);
    sync(); fail(code === "too_many" ? "photo_many" : "photo_fail");
  }
  S.up = Object.assign({}, S.up); delete S.up.rec; render();
}
// 加一筆、拿掉一筆。
function onRow(b) {
  sync(); S.ok = "";
  const [kind, i] = String(b.dataset.recAdd || b.dataset.recDel).split(":"), add = !!b.dataset.recAdd;
  S.form = Object.assign({}, S.form, { rec: add ? R.addRow(S.form.rec, kind) : R.delRow(S.form.rec, kind, Number(i)) });
  delete S.errors["rec." + kind]; keep(); render();
  const to = add ? document.getElementById(`pf-rec-${kind}-${S.form.rec[kind].length - 1}-${kind === "schools" ? "name" : "org"}`) : document.querySelector(`[data-rec-add="${kind}"]`);
  if (to) to.focus();
}
// 導覽（./tour.js）：第一次登入自己跳出來，之後按「怎麼用」。指的都是「我的檔案」那一頁的東西，所以先回到第一頁。
function tour() {
  if (S.step !== 1) go(1);
  const n = [S.form.name_zh, S.form.name_en], name = (isEn() ? n.reverse() : n).map(x => String(x || "").trim()).find(Boolean) || "";
  const steps = Tour.stepsFor(UI.consentAt(S.form));
  Tour.open({ steps: Staff ? Tour.staffSteps(steps) : steps, en: isEn(), name, onEnd: () => Tour.markSeen(S.uid) });
}
async function signOut() {
  S.left = true; UI.draftClear(token());
  try { await (await import("../../shared/auth.js")).signOut(); } catch (e) { /* 還是離開 */ }
  location.replace("../app/?lang=" + (isEn() ? "en" : "zh"));
}
// 打字或勾選：讀回狀態、把那一格的錯誤收起來、更新自我介紹的字數、稍後寫草稿。**不重畫**，不然打到一半的那一格會失去游標。
function onInput(e) {
  const el = e.target; if (!el || !el.closest || !el.closest("#pf-form")) return;
  if (el.type === "file" && "recPhoto" in el.dataset) { if (e.type === "change") onRecPhoto(el); return; }
  // 「我的檔案」的學校與工作：一筆好幾格，整頁讀回來。
  if (/^rec\./.test(el.name || "")) {
    sync(); const k = el.name.split(".").slice(0, 2).join("."), line = document.getElementById("pf-" + k.replace(".", "-") + "-e");
    if (S.errors[k]) { delete S.errors[k]; if (line) line.hidden = true; }
    keepSoon(); return;
  }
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
  // 「名字至少填一個」標在英文名字那一格，填了中文名字也要把它收掉。
  for (const name of el.name === "name_zh" ? ["name_zh", "name_en"] : [el.name]) clearError(name);
  const count = document.getElementById(UI.fieldId(el.name) + "-c");
  if (count) count.textContent = UI.countText(el.value, el.maxLength);
  keepSoon();
}
document.addEventListener("input", onInput);
document.addEventListener("change", onInput);
document.addEventListener("click", e => {
  if (e.target && e.target.closest && e.target.closest('#pf-bar [data-act="signout"]')) { signOut(); return; }
  const b = e.target && e.target.closest && e.target.closest("#pf-root [data-nav],#pf-root [data-go],#pf-root [data-rec-add],#pf-root [data-rec-del]");
  if (!b || b.disabled) return;
  if (b.dataset.recAdd || b.dataset.recDel) { onRow(b); return; }
  if (b.dataset.nav === "signout") { signOut(); return; }
  if (b.dataset.nav === "tour") { tour(); return; }
  if (b.dataset.nav === "lang") { document.getElementById("lang").click(); return; }
  if (b.dataset.nav === "save") save();
  else if (b.dataset.nav === "save-go") save(true);
  // 回去改：回到他剛才那一頁（最後一頁存完才會到「存好了」，所以是最後一頁）。
  else if (b.dataset.nav === "edit") { S.view = "form"; S.step = Math.min(S.step, tabCount()); S.errors = {}; S.msg = ""; S.ok = ""; render(); land(); }
  else if (b.dataset.go) go(Number(b.dataset.go));
});
// 表單裡按 Enter 不送出（這一頁沒有「送出表單」這件事，只有下一步與儲存兩顆按鈕）。
document.addEventListener("submit", e => { e.preventDefault(); });
// 離開或切到別的分頁：把還沒寫的草稿寫掉。
// 按了「儲存並登入」離開：草稿已經清掉，離開的那一刻不要再寫回去（S.left）。按上一頁回來就照常。
window.addEventListener("pageshow", e => { if (e.persisted && S.left) { S.left = false; S.busy = false; render(); } });
window.addEventListener("hashchange", () => { const n = Staff && S.view === "form" ? hashStep() : 0; if (n && n !== S.step) go(n); });
window.addEventListener("pagehide", () => { sync(); keep(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { sync(); keep(); } });

// 右上角換語言：index.html 那段小程式已經把 <html data-lang> 換好，這裡把畫面上的字讀回來、照新的語言重畫，
// 再把網址換成帶著 token 與新語言的那一條（重新整理、把連結存起來，語言都還在）。
function langLink() {
  const a = document.getElementById("lang"); if (!a) return;
  a.setAttribute("href", UI.langHref(urlToken(), isEn() ? "zh" : "en"));
}
document.addEventListener("bt-lang", () => {
  if (S.self) try { localStorage.setItem("bt-lang", isEn() ? "en" : "zh"); } catch (e) { /* 記不了就只換這一頁 */ }
  if (joinToken()) {
    sync(); S.msg = "";
    try { history.replaceState(null, "", Join.langHref(joinToken(), isEn() ? "en" : "zh")); } catch (e) { /* 換不了網址不影響填寫 */ }
    joinLang(); render(); return;
  }
  sync();
  if (S.msg) S.msg = "";
  S.ok = "";
  try { history.replaceState(null, "", UI.langHref(urlToken(), isEn() ? "en" : "zh")); } catch (e) { /* 換不了網址不影響填寫 */ }
  langLink(); markTab(); render();
});
UI.ensureFx(document);
if (joinToken()) bootJoin();
else { langLink(); boot(); }
