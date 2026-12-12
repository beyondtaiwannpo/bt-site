// /app/ 的邏輯：登入、註冊、忘記密碼、角色升級，以及登入後的選單。
//
// 這個資料夾**不 import passport/ 底下的任何東西**（見 ui.js 檔頭）。
// 資料層直接用 shared/auth.js，不經過 passport/src/data.js ——
// 那一支是護照的資料層，裡面有 loadAll 那一整包護照專用的查詢。
import * as AUTH from "../../shared/auth.js";
// supabase 本體要從 supabase.js 拿，**auth.js 沒有把它轉出去**。
// 寫成 AUTH.supabase 會是 undefined，而且只有在「登入成功之後」那一步才會炸，
// 登入頁本身完全正常 —— 那種錯誤最容易活著上線。
import { supabase } from "../../shared/supabase.js";
import * as UI from "./ui.js";
import { T, lang, setLang, pickLang, STORE_KEY } from "./strings.js";

// view 只有在「學員」那條路上有意義：null 是 dashboard，
// "edit" 是補完／修改資料，"claim" 是輸入邀請碼，"delete" 是刪除確認。
// 幹部與未登入的人不看它。
// invite（2026-10-29 邀請信）：網址 ?invite=碼 收進 sessionStorage（跟 next 同一招，網址上的東西不當網址用），
// 登入或註冊成功後自動認領，他不用打碼。info 是 invite_peek() 回的 { grants, email_hint, status }，登入頁印給他看。
let S = { user: null, role: null, name: "", authMode: "in", authMsg: "", authEmail: "", down: false, invite: "", inviteInfo: null,
          profile: null, view: null, busy: false, apps: [], opens: [], after: null };

// 登入之後送他回原本要去的地方。白名單、為什麼要存起來、為什麼包 try/catch，
// 全部在 nav.js —— 抽出去是為了測得到（main.js 一 import 就會跑 boot()）。
import { stashNext, takeNext, peekNext, isPublicNext } from "./nav.js";
const store = () => { try { return window.sessionStorage; } catch (e) { return null; } };

const root = () => document.getElementById("bt-root");

function render() {
  const el = root();
  if (!el) return;
  // 連不上要排在最前面：那時候 S.user 是空的，掉到登入頁等於對一個
  // 明明登入著的人說「請登入」（跟護照那邊同一個道理，spec §8.1）。
  if (S.down) { el.innerHTML = UI.downHTML(); return; }
  // 從申請、資源、活動頁被導來的人多半是學生：登入頁不要跟他講邀請碼與幹部（2026-11-09 走一遍學生流程時撞到的）。
  if (!S.user) { el.innerHTML = UI.authHTML(S.authMode || "in", S.authMsg, S.authEmail, S.busy, S.invite ? S.inviteInfo || {} : null, isPublicNext(peekNext(location.search, store()))); return; }
  // 2026-09-08：幹部登入後**不再停在一頁選單**，直接送進 /settings/。
  // Paul 的原話：「後面那一頁其實不用有了，就直接登入進到第 1 張圖就好」。
  // 那一頁的工作（一個功能的樞紐）現在由登入後的頂欄做，
  // 而頂欄在每一頁都在 —— 一個只出現在某一頁的樞紐，本來就比頂欄少用。
  //
  // 用 replace 不用 href：留在歷史裡的話，他從設定按上一頁會回到這裡，
  // 而這裡又會立刻把他送回去，上一頁就變成按不動的。
  //
  // 2026-09-11：校友跟幹部一樣直接進設定。
  // **校友不走學員那條補資料的路** —— 就讀學校與年級是問高中生的，
  // 對一個已經出發的人沒有意義，而且那一頁沒填完會把他擋在外面。
  // 2026-10-23（後台第三次重整批 4，Paul 拍板第 3 題）：**幹部登入後直接進後台總覽**，名字兩格都空的才進設定。
  // 盤點時 Director、Associate、新人每一件事都多一下「點 Admin」。
  // 2026-12-12：校友與還沒有名字的幹部改進「我的檔案」（名字、照片、聯絡方式每一種帳號都在那一頁），以前是設定。
  if (S.role === "cadre") {
    el.innerHTML = `<div class="empty">${T("m.taking")}</div>`;
    // 2026-10-28 改：幹部先到首頁（等他回覆的會、接下來的會），不再直接進後台。
    location.replace(S.profile && S.profile.name ? "../home/" : "../profile/?lang=" + lang());   // 2026-12-12：名字改在「我的檔案」填，以前是設定
    return;
  }
  if (S.role === "alumni") {
    el.innerHTML = `<div class="empty">${T("m.taking")}</div>`;
    location.replace("../profile/?lang=" + lang());
    return;
  }
  // 2026-10-17：實習生直接進實習護照。他在這個站上唯一的事就是那本護照，
  // 設定頁從護照的頂欄進得去。不走學員那條補學校年級的路：那是問高中生的。
  if (S.role === "intern") {
    el.innerHTML = `<div class="empty">${T("m.taking")}</div>`;
    location.replace("../intern-passport/");
    return;
  }
  // 2027-01-25：BT 的朋友（個人連結開出來的帳號）直接進他的那一份個人檔案。
  // 不走學員那條補學校年級的路：那是問高中生的，而他在名單上本來就是一個人，檔案就是他在這個站上的東西。
  if (S.role === "connection") {
    el.innerHTML = `<div class="empty">${T("m.taking")}</div>`;
    // 2027-02-09：帶著現在的語言過去（那一頁不記語言，預設中文；用英文開帳號的人不該突然看到中文）。
    location.replace("../profile/?lang=" + lang());
    return;
  }

  // 學員（批 2）。**資料沒填齊就先擋在補完那一頁**，
  // 因為學校與年級是這個帳號唯一有用的東西，缺了等於這個人不存在。
  if (S.view === "claim") { el.innerHTML = UI.notCadreHTML(S.authMsg); return; }
  if (S.view === "delete") { el.innerHTML = UI.deleteHTML(S.authMsg, S.busy); return; }
  if (S.view === "edit" || !UI.profileComplete(S.profile)) {
    el.innerHTML = UI.completeHTML(S.profile, S.authMsg, S.busy);
    // datalist 是等到使用者真的要打字才去載的（fillSchools 只跑一次）。
    const sc = document.getElementById("ps");
    if (sc) sc.addEventListener("focus", fillSchools, { once: true });
    return;
  }
  el.innerHTML = UI.studentHTML(S.profile, S.authMsg, S.apps, S.opens, S.pairs, S.feedback);
}


// 學校自動完成。**只載一次，而且是等到使用者點進那一格才載。**
// 那份 JSON 是 47KB，五百多間學校 —— 每個進到 /app/ 的人都載一次的話，
// 大多數人根本走不到那一格（幹部、只是來登入的人）。
//
// 載不到就算了：datalist 空的時候那一格就是一個普通的文字欄位，
// 使用者照樣填得進去。**這件事不值得對他說任何話**，
// 因為對他來說本來就沒有壞掉，跳一個錯誤訊息只會嚇到人。
let schoolsLoaded = false;
async function fillSchools() {
  if (schoolsLoaded) return;
  schoolsLoaded = true;
  try {
    const res = await fetch("./schools.json");
    if (!res.ok) return;
    const data = await res.json();
    const dl = document.getElementById("schools");
    if (!dl || !data || !Array.isArray(data.schools)) return;
    // 一次組好字串再塞，不要在迴圈裡 appendChild 五百次。
    dl.innerHTML = data.schools
      .map(s => `<option value="${String(s.label).replace(/"/g, "&quot;")}"></option>`).join("");
  } catch (e) {
    console.warn("學校清單載不到，那一格照樣可以自己打字。", e);
  }
}

// 我的申請 + 現在開放的。
//
// ⚠ **這兩句失敗不可以讓整頁掛掉。** 它們是 dashboard 上的兩區，
// 而 dashboard 最重要的是「我的資料」與「刪除帳號」那兩件事。
// 送回對外頁面時把語言帶著（對外頁看 ?lang=），不然英文畫面登入完回去變中文。
function withLang(url) { return url + (url.includes("?") ? "&" : "?") + "lang=" + lang(); }
// 英文畫面：表單 id → 那場活動的英文標題。中文畫面或讀不到就回空物件（畫面照舊用表單的 title）。
async function englishTitles() {
  if (lang() !== "en") return {};
  try {
    const { data } = await supabase.rpc("public_events");
    const out = {};
    for (const e of data || []) if (e.form_id && e.title_en) out[e.form_id] = e.title_en;
    return out;
  } catch (e) { return {}; }
}
// 讀不到申請就少畫兩區，不要讓一個人因為這個而連自己的資料都看不到。
async function loadStudentBits() {
  try {
    const [ap, op, pr, fb] = await Promise.all([
      // forms 那一段是 PostgREST 的關聯查詢：applications 有 form_id 外鍵，
      // 所以拿得到那一份表單的標題與預計通知日，不用再打一次。
      supabase.from("applications")
        .select("id, form_id, status, submitted_at, forms(title, notify_by, interview_url)")
        .order("submitted_at", { ascending: false }),
      supabase.from("forms").select("id, title, opens_at, closes_at").eq("status", "open"),
      // 我的 mentor（2026-12-07）：rc_my_pairs() 只回本人的配對；函式還不在就當沒有。
      Promise.resolve(supabase.rpc("rc_my_pairs")).catch(() => ({ data: [] })),
      Promise.resolve(supabase.rpc("rc_my_feedback")).catch(() => ({ data: [] })),
    ]);
    S.pairs = Array.isArray(pr && pr.data) ? pr.data : [];
    S.feedback = Array.isArray(fb && fb.data) ? fb.data : [];
    if (ap.error) throw ap.error;
    if (op.error) throw op.error;
    // 表單只有一個 title（多半是中文）；英文畫面用那場活動的 title_en（public_events() 誰都叫得到）。沒有對到就照舊。
    const en = await englishTitles();
    S.apps = (ap.data || []).map(a => ({
      id: a.id, form_id: a.form_id,
      // 被請補充、可是表單關了又過了七天：他已經讀不到那份表單（forms 是空的），也送不了了，就當一般的「已收到」，不要一直叫他去改。
      status: a.status === "changes" && !a.forms ? "received" : a.status,
      title: en[a.form_id] || (a.forms && a.forms.title) || T("m.formGone"),
      notify_by: a.forms && a.forms.notify_by,
      // 只收 https:// 開頭的（2026-12-11 安全）：別的（例如 javascript:）放進連結，點了會在這一頁跑程式。資料庫那一邊也加了同一道檢查。
      interview_url: a.forms && /^https:\/\//i.test(String(a.forms.interview_url || "")) ? a.forms.interview_url : null,
    }));
    const now = Date.now();
    S.opens = (op.data || []).filter(f =>
      (!f.opens_at || new Date(f.opens_at).getTime() <= now) &&
      (!f.closes_at || new Date(f.closes_at).getTime() >= now)).map(f => ({ ...f, title: en[f.id] || f.title }));
  } catch (e) {
    console.warn("讀不到申請，dashboard 少畫兩區。", e);
    S.apps = []; S.opens = [];
  }
}

// 邀請連結（2026-10-29）：先看網址，再看口袋裡（Google 繞一圈回來網址上就沒有了）。
const INVITE_KEY = "bt-invite";
// 2027-03-14：從 /profile/ 的問卷按「登入」來的人帶的是 ?invite=mine，沒有碼。登入之後資料庫照他登入用的 email
// 找寄給他的那一組邀請、接上他的紀錄（rc_claim_by_email）。問卷那一頁不能把碼給他，給了就看得出那個 email 在不在名單上。
const MINE = "mine";
function pickInvite() {
  const st = store();
  let q = null; try { q = new URLSearchParams(location.search).get("invite"); } catch (e) {}
  if (q && /^[A-Za-z0-9-]{2,64}$/.test(q)) { try { st && st.setItem(INVITE_KEY, q); } catch (e) {} return q; }
  try { return (st && st.getItem(INVITE_KEY)) || ""; } catch (e) { return ""; }
}
function dropInvite() { try { const st = store(); st && st.removeItem(INVITE_KEY); } catch (e) {} S.invite = ""; S.inviteInfo = null; }
// 認領的錯誤翻成人話（這幾個只有邀請信那條路會丟，shared/auth.js 的表不認得）。
function inviteError(err) {
  const m = String((err && err.message) || err || "");
  const we = m.match(/invite_wrong_email:(\S+)/);
  if (we) return T("inv.wrongEmail", { email: we[1] });
  if (m.includes("invite_expired")) return T("inv.expired");
  if (m.includes("invite_revoked")) return T("inv.revoked");
  if (m.includes("record_claimed")) return T("inv.recordClaimed");
  if (m.includes("invalid_invite")) return T("inv.used");
  return AUTH.authMessage(err);
}
async function claimFromInvite() {
  const code = S.invite; if (!code) return false;
  try {
    const { data, error } = code === MINE ? await supabase.rpc("rc_claim_by_email") : await supabase.rpc("claim_invite", { p_code: code });
    if (error) throw error;
    // linked：本來就接好了。空的：這個 email 沒有填過問卷（多半是登入了另一個 email）。兩種都照他現在的身分往下走。
    if (code === MINE && (!data || data === "linked")) { dropInvite(); if (!data) S.authMsg = T("inv.mineNone"); return false; }
    // 2027-01-25：個人連結的碼，帳號已經是名單上另一個人。碼沒燒、什麼都沒接，資料庫記了一筆給管紀錄的人合併。
    // 碼留在口袋裡沒有用（再登入一次還是一樣），所以收掉，照他現在的身分往下走，最上面講一句。
    if (data === "record_conflict") { dropInvite(); S.authMsg = T("inv.recordConflict"); return false; }
    dropInvite();
    return true;
  } catch (err) {
    // 碼留在口袋裡：他換對帳號登入再來，不用重新點信裡的連結。
    S.authMsg = inviteError(err);
    return false;
  }
}

async function claimQuietly() {
  try {
    const { data, error } = await supabase.rpc("rc_claim_by_email");
    if (error || !data || data === "linked" || data === "record_conflict") return false;
    AUTH.forgetMe();
    return true;
  } catch (e) { return false; }
}

async function boot() {
  try {
    S.authMsg = AUTH.configMessage();
    S.invite = pickInvite();
    const who = await AUTH.currentUserDetailed();
    if (who.offline) { S.down = true; render(); return; }
    S.down = false;
    S.user = who.user;
    if (!S.user) {
      // 剛填完問卷的人（/profile/ 兩條連結都是）：email 幫他帶好（只放在這個分頁裡，不進網址）。
      // 帶著邀請來的多半還沒有帳號，先開註冊那一張；已經有帳號的按了會自己跳回登入。
      let mail = ""; try { mail = sessionStorage.getItem("bt-join-mail") || ""; } catch (e) { /* 沒有就自己打 */ }
      if (mail && !S.authEmail) S.authEmail = mail;
      if (S.invite === MINE) { S.inviteInfo = { mine: true }; S.authMode = "up"; }
      else if (S.invite) {
        // 登入頁要印「這組碼是寄給 n***@ 的」，而且記一次「開過信」。兩支都沒登入也叫得動，叫不到就當沒有。
        try { const { data } = await supabase.rpc("invite_peek", { p_code: S.invite }); S.inviteInfo = (data && data[0]) || {}; } catch (e) { S.inviteInfo = {}; }
        try { await supabase.rpc("invite_opened", { p_code: S.invite }); } catch (e) { /* 只是統計 */ }
        S.authMode = mail ? "up" : "in";
      }
      render(); return;
    }
    try { sessionStorage.removeItem("bt-join-mail"); } catch (e) { /* 沒有就算了 */ }
    // 口袋裡有邀請碼：登入成功的這一刻自動認領，然後照新身分走（底下 role 會重讀）。
    if (S.invite) {
      const ok = await claimFromInvite();
      if (ok) { root().innerHTML = `<div class="empty">${T("m.taking")}</div>`; location.replace(location.pathname); return; }
    }

    // 只查自己那一列。**不要在這裡查護照的東西** —— 學員讀不到，
    // 而且這一頁不需要知道他蓋了幾個章。
    // 2026-11-06 後台速度：走 shared/auth.js 的 whoAmI（分頁快取）。幹部從後台繞回來這一頁再被送走的時候，
    // 這一步不用再問一次資料庫。這一頁存了資料（下面那句 update）會 forgetMe()。
    const { row: data } = await AUTH.whoAmI(S.user.id);
    S.role = data ? data.role : null;
    // 2027-03-14：填過問卷的人從別的地方登入（確認信開在新的分頁、隔天才來），網址上沒有 invite=mine，也照他確認過的 email 接上。
    // 只有學生身分會問，接不到就照舊往下走。
    if (!S.invite && S.role === "student" && await claimQuietly()) { location.replace(location.pathname + location.search); return; }
    S.name = data ? (data.name_zh || data.name_en || "") : "";
    // 學員頁只認一個 name。名字在資料庫裡是中英兩欄（幹部的護照要用），
    // 但學員只填一次，寫進 name_zh。這裡把兩欄收斂成一個值，
    // **收斂只做這一次**，畫面與存檔都用同一個。
    S.profile = data ? {
      name: data.name_zh || data.name_en || "",
      school: data.school || "",
      grade: data.grade || "",
      newsletter: !!data.newsletter_opt_in,
    } : null;

    // 學員的申請與現在開放的表單。**幹部不必查**，那一頁用不到，
    // 而且多兩個查詢會讓每一次登入都慢一點。
    if (S.role !== "cadre" && S.role !== "intern") await loadStudentBits();

    // 是幹部而且他本來就是要去某個地方 → 直接送過去，不要讓他多按一次。
    // takeNext 會同時看網址與存起來的鑰匙，而且拿完就丟掉。
    // 兩條路（原地登入 / 繞完 Google 回來）走的是同一行，所以行為一致是構造上的，
    // 不是碰巧的。
    // 2026-11-09：學員也會被送回去，但只有對外的頁面（申請、資源、活動）；登入後的頁面仍然只送幹部。
    // 資料還沒填齊的學員先補資料，存好再送（S.after）。
    const dest = takeNext(location.search, store());
    const n = dest && (S.role === "cadre" || isPublicNext(dest)) ? dest : null;
    if (n && S.role !== "cadre" && S.role !== "intern" && !UI.profileComplete(S.profile)) { S.after = n; }
    else if (n) {
      root().innerHTML = `<div class="empty">${T("m.takingOver")}</div>`;
      // replace 不留下歷史紀錄。用 href 的話，他從護照按上一頁會回到這裡，
      // 而這裡又會立刻把他送回護照 —— 上一頁就變成按不動的。
      location.replace(isPublicNext(n) ? withLang(n) : n);
      return;
    }
    render();
  } catch (e) {
    // 票已經不能用了（帳號被停用、或伺服器換過簽章金鑰）。開機改用本機 session
    // 之後就沒有人在開機時問伺服器「這個帳號還有效嗎」了，所以這種人會一路走到
    // 這裡才被擋下來（理由與取捨見 shared/auth.js 的 currentUserDetailed）。
    // **不能讓他看到「資料庫休眠中」**：資料庫是好的，是他的票沒了，
    // 而那個畫面不會叫他重新登入，他會一直重整。
    // 先清掉本機那張壞票再走，不清的話下一頁讀出來的還是它。
    // 這一頁**自己就是登入頁**，沒有地方可以導，所以是清掉票之後原地畫登入畫面。
    if (AUTH.sessionGone(e)) { await AUTH.signOut(); S.user = null; S.profile = null; S.role = null; render(); return; }
    console.error("/app/ 載入失敗，畫面顯示的是「資料庫休眠中」那一頁。真正的原因：", e);
    S.down = true;
    render();
  }
}

document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;

  if (act === "retry") { location.reload(); return; }
  // ⚠ 切換登入／註冊的時候**不要清掉 email**。
  // 一個人打完 email 才發現自己按錯邊，切過去又要重打一次。
  if (act === "switch-auth") { S.authMode = b.dataset.m; S.authMsg = ""; render(); return; }

  if (act === "do-signin" || act === "do-signup") {
    const email = document.getElementById("ae").value.trim();
    const pw = document.getElementById("ap").value;
    // ⚠ **先把 email 存起來，成功失敗都留著。**（2026-09-08 Paul 實測回報。）
    // 密碼打錯就要重打一次 email，是在懲罰一個本來就已經有點挫折的人。
    S.authEmail = email;
    // 空的就不要打網路 —— 空不空前端自己看得到，跑一趟只為了讓伺服器
    // 告訴我們這一格是空的（理由與實測見 passport/src/main.js 同一段）。
    if (!email || !pw) { S.authMsg = AUTH.authMessage(null); render(); return; }
    S.busy = true; S.authMsg = ""; render();
    try {
      if (act === "do-signup") {
        const data = await AUTH.signUp(email, pw);
        S.busy = false;
        // 開了 email 確認之後，註冊成功但**不會登入**（data.session 是 null）。
        // 舊版在這裡直接 boot()，而 boot() 找不到使用者就把同一張登入表單再畫一次 ——
        // 看起來就像按了沒反應。**沒有回應的送出，使用者只會再按一次。**
        if (!data || !data.session) { S.authMode = "check"; render(); return; }
      } else {
        await AUTH.signIn(email, pw);
        S.busy = false;
      }
      await boot();
    } catch (err) {
      S.busy = false;
      // 這個 email 已經有帳號 → **直接帶他回登入畫面**，email 留著。
      //（2026-09-08 Paul 實測回報。）叫他自己按「我已經有帳號了」再重打一次 email，
      // 是把一件我們已經知道答案的事丟回去給他做。
      if (AUTH.isDupEmail(err)) {
        S.authMode = "in";
        S.authMsg = T("m.dup");
      } else {
        S.authMsg = err.message;
      }
      render();
    }
    return;
  }

  if (act === "do-google") {
    S.authMsg = "";
    // 邀請碼已經在 sessionStorage（pickInvite），繞完 Google 回來 boot() 會撿起來自動認領。
    // 離開之前先把鑰匙收起來。**這一行才是真正讓 Google 那條路回得到護照的東西**
    // —— 下面 redirectTo 帶著 location.search 是第二層保險，不是主要機制
    //（實測過我們確實有送出去，但那一串要活過 GoTrue 的 callback，而那一步驗不到）。
    stashNext(location.search, store());
    try { await AUTH.signInWithGoogle(location.origin + location.pathname + location.search); }
    catch (err) { S.authMsg = err.message; render(); }
    // 成功的話瀏覽器已經在往 Google 跳，這裡不要 render()，那會在跳轉前閃一下。
    return;
  }

  if (act === "do-forgot") {
    const email = document.getElementById("fpe").value.trim();
    S.authEmail = email;
    if (!email) { S.authMsg = AUTH.authMessage(null); render(); return; }
    S.busy = true; S.authMsg = ""; render();
    // 相對路徑算出來，不要寫死線上網址 —— 寫死的話本機測不了。
    const redirectTo = new URL("../reset/", location.href).href;
    try { await AUTH.sendPasswordReset(email, redirectTo); }
    catch (err) { S.busy = false; S.authMsg = err.message; render(); return; }
    S.busy = false;
    // 這裡**不分辨**這個 email 有沒有帳號，理由見 ui.js 的 sent 那一段。
    S.authEmail = email; S.authMsg = ""; S.authMode = "sent"; render();
    return;
  }

  // 角色升級。**前端唯一碰得到角色的地方就是這裡，而它只是呼叫那支 RPC**
  //（規格 §3-5 第 4 點：前端不准有任何「設定角色」的路徑）。
  if (act === "do-claim") {
    const code = document.getElementById("ci").value.trim();
    if (!code) { S.authMsg = AUTH.authMessage(null); render(); return; }
    try { await AUTH.claimInvite(code); await boot(); }
    catch (err) { S.authMsg = err.message; render(); }
    return;
  }

  // ── 學員（批 2）─────────────────────────────────────────────────────
  if (act === "edit-profile") { S.view = "edit"; S.authMsg = ""; render(); return; }
  if (act === "show-claim")   { S.view = "claim"; S.authMsg = ""; render(); return; }
  if (act === "ask-delete")   { S.view = "delete"; S.authMsg = ""; render(); return; }
  if (act === "back-account"){ S.view = null; S.authMsg = ""; render(); return; }

  if (act === "save-profile") {
    const name = document.getElementById("pn").value.trim();
    const school = document.getElementById("ps").value.trim();
    const grade = document.getElementById("pg").value;
    const newsletter = document.getElementById("pnl").checked;
    if (!name || !school || !grade) {
      S.authMsg = T("m.three"); render(); return;
    }
    S.busy = true; S.authMsg = ""; render();
    try {
      // **只送這四欄。** updated_at 與 newsletter_opt_in_at 由資料庫蓋，
      // 送了也會被覆蓋，而且 newsletter_opt_in_at 根本沒有發權限給前端 ——
      // 多送一欄會讓整句 update 被拒（2026-09-01 profiles.team 那個坑）。
      const { error } = await supabase.from("profiles").update({
        name_zh: name, school, grade, newsletter_opt_in: newsletter,
      }).eq("id", S.user.id);
      if (error) throw error;
      AUTH.forgetMe();
      S.profile = { name, school, grade, newsletter };
      S.name = name;
      S.busy = false; S.view = null;
      // 他本來是要去某份申請表或資源頁的：補完資料就送過去，不要讓他再找一次。
      if (S.after && isPublicNext(S.after)) { const to = withLang(S.after); S.after = null; root().innerHTML = `<div class="empty">${T("m.takingOver")}</div>`; location.replace(to); return; }
      render();
    } catch (err) {
      // ⚠ 失敗一定要說話。存檔失敗卻畫出一模一樣的畫面，使用者會再按一次、
      // 按五次、然後關掉（看板那一輪學到的同一件事）。
      S.busy = false; S.authMsg = T("err.save") + (err.message || err); render();
    }
    return;
  }

  if (act === "do-delete") {
    const typed = document.getElementById("dc").value.trim();
    if (!UI.typedDelete(typed)) { S.authMsg = T("m.typeDelete"); render(); return; }
    S.busy = true; S.authMsg = ""; render();
    try {
      await removeMyFiles();
      const { error } = await supabase.rpc("delete_my_account");
      if (error) throw error;
      // 帳號沒了，本機的 session 也要清掉，不然下一次載入會拿著一張
      // 指向不存在的人的票，畫面會變成「登入著但什麼都查不到」。
      await AUTH.signOut();
      S = { user: null, role: null, name: "", authMode: "in",
            authMsg: T("m.deleted"), authEmail: "", down: false,
            profile: null, view: null, busy: false, apps: [], opens: [], after: null };
      render();
    } catch (err) {
      S.busy = false; S.authMsg = T("m.delFail") + (err.message || err); render();
    }
    return;
  }

  if (act === "signout") {
    await AUTH.signOut();
    S = { user: null, role: null, name: "", authMode: "in", authMsg: "", authEmail: "", down: false,
          profile: null, view: null, busy: false, apps: [], opens: [], after: null };
    render();
    return;
  }
});

// 語言（2026-10-19 中英切換，做法見 docs/2026-10-19-後台中英切換.md）。
// 開頁：網址 ?lang= 先、再上次存在 localStorage 的、都沒有就英文。切換鈕在 /settings/，這一頁跟著走。
// shared/auth.js 的六句錯誤訊息也要知道語言（setAuthLang），不然登入失敗那一句會跟畫面不同語言。
function readStored() { try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; } }
setLang(pickLang(location.search, readStored()));
// 2027-02-09：從個人連結那一頁（或那一封信）帶著 ?invite= 與 ?lang= 進來的人，把語言記下來。
// 不記的話，他用中文填完檔案、開好帳號，之後每一個登入後的頁面都是英文（預設），因為那一頁自己不記語言。
try { const q = new URLSearchParams(location.search); if (q.get("invite") && (q.get("lang") === "zh" || q.get("lang") === "en")) localStorage.setItem(STORE_KEY, lang()); } catch (e) { /* 記不了就算了 */ }
AUTH.setAuthLang(lang());
document.documentElement.lang = lang() === "zh" ? "zh-Hant" : "en";
boot();

// 刪帳號之前，先用 Storage API 刪掉自己傳過的申請檔與照片（2027-03-08-leave-files.sql）。
// 檔案本體只有 Storage API 刪得掉，資料庫那一邊只負責「刪帳號的那幾分鐘，本人刪得掉自己的資料夾」。
// 刪完再問一次還剩幾個；刪不光就丟錯，帳號先不刪（不然檔就永遠留著，而政策寫了會刪）。
async function removeMyFiles() {
  const first = await supabase.rpc("start_leaving");
  if (first.error) { if (UI.leaveNotInstalled(first.error)) return; throw first.error; }
  for (const [bucket, names] of UI.leaveBatches(first.data)) {
    const { error } = await supabase.storage.from(bucket).remove(names);
    if (error) throw error;
  }
  const again = await supabase.rpc("start_leaving");
  if (again.error) throw again.error;
  const left = UI.leaveCount(again.data);
  if (left) throw new Error(T("m.filesLeft", { n: left }));
}
