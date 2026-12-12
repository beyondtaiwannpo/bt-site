// 設定頁的邏輯。
//
// **不 import passport/ 的任何東西**（跟 app/、admin/、availability/ 同一條規矩）。
// 圖片壓縮那一支是自己的一份 —— 護照壞掉不該讓人連改名字都改不了。
import { supabase } from "../../shared/supabase.js";
import * as AUTH from "../../shared/auth.js";
import { navHTML } from "../../shared/nav.js";
import * as UI from "./ui.js";
import { T, lang, setLang, pickLang, STORE_KEY } from "./strings.js";

let S = { user: null, me: null, down: false, busy: false, msg: "", view: "main" };
const root = () => document.getElementById("bt-root");

function render() {
  const el = root();
  if (!el) return;
  // ⚠ **頂欄要畫在 #bt-root 裡面**（見 admin/src/main.js 同一段註解）。
  // 畫在 <body> 上的話它吃不到 #bt-root 的左右內距，
  // 跟底下的內容就差 12px，Paul 2026-09-10 一眼看出來。
  const nav = navHTML({ current: "settings", lang: lang(),
    role: S.me && S.me.role, name: (S.me && (S.me.name_zh || S.me.name_en)) || "", board: S.me && S.me.board_role, rail: false,
    avatar: S.me ? S.me.avatar || "" : undefined });  // 剛換的大頭照馬上出現在右上角，不等快取

  if (S.down) { el.innerHTML = UI.downHTML(); return; }
  if (!S.user) { location.replace("../app/?next=" + encodeURIComponent("/settings/")); return; }
  if (!S.me) { el.innerHTML = UI.downHTML(); return; }
  // 2026-12-12：幹部的設定是 /profile/ 的一個分頁（profile/src/staff.js）。舊書籤、舊連結帶過去。
  if (S.me.role === "cadre") { location.replace(`../profile/?lang=${lang()}#settings`); return; }

  if (S.view === "delete") { el.innerHTML = nav + UI.deleteHTML(S.msg, S.busy); return; }
  el.innerHTML = nav + UI.settingsHTML(S.me, S.msg);
  // 學員的學校自動完成：點進那一格才載清單。
  const school = document.getElementById("school");
  if (school) school.addEventListener("focus", fillSchools, { once: true });
}

let schoolsLoaded = false;
async function fillSchools() {
  if (schoolsLoaded) return;
  schoolsLoaded = true;
  try {
    const res = await fetch("../app/schools.json");
    if (!res.ok) return;
    const data = await res.json();
    const dl = document.getElementById("schools");
    if (!dl || !data || !Array.isArray(data.schools)) return;
    dl.innerHTML = data.schools
      .map(s => `<option value="${String(s.label).replace(/"/g, "&quot;")}"></option>`).join("");
  } catch (e) {
    // 載不到就是一個普通的文字欄位，**不要對他說任何話** —— 對他來說沒有壞掉。
    console.warn("學校清單載不到，那一格照樣可以自己打字。", e);
  }
}

// 版本提示（2026-11-06，後台速度）：開頁問一次線上的 version.json（cache: no-store，繞過 GitHub Pages 的 10 分鐘快取），
// 跟這一頁載進來的 <meta name="bt-version"> 不一樣就在左下角掛一條「有新版本，重新整理」，不會自己消失。
// 讀不到就不提。後台那四份在 ui.js（checkVersion），這幾個資料夾各自一份一樣的。
export function versionDiffers(loaded, live) { return !!loaded && !!live && String(loaded) !== String(live); }
async function checkVersion(rootUrl) {
  if (typeof fetch === "undefined" || typeof document === "undefined") return false;
  try {
    const meta = document.querySelector('meta[name="bt-version"]');
    const r = await fetch(`${rootUrl}version.json`, { cache: "no-store" });
    if (!r.ok) return false;
    const j = await r.json();
    if (!versionDiffers(meta ? meta.content : "", j && j.v)) return false;
    document.querySelectorAll(".verbar").forEach(n => n.remove());
    const d = document.createElement("div");
    d.className = "verbar"; d.setAttribute("role", "status");
    d.innerHTML = `<span></span><button type="button" class="btn"></button>`;
    d.querySelector("span").textContent = T("ver.newer");
    const b = d.querySelector("button"); b.textContent = T("ver.reload"); b.addEventListener("click", () => location.reload());
    document.body.appendChild(d);
    return true;
  } catch (e) { return false; }
}

async function boot() {
  checkVersion("../");
  // 自動儲存掛一次在 #bt-root 上（它不會被換掉，裡面的 innerHTML 才會）。
  UI.bindAutosave(root(), onAutosave);
  try {
    const who = await AUTH.currentUserDetailed();
    if (who.offline) { S.down = true; render(); return; }
    S.user = who.user;
    if (!S.user) { render(); return; }
    // 兩個查詢同時發。「我是誰」走 shared/auth.js 的 whoAmI(…, true)：fresh，**這一頁不吃分頁快取**，因為它就是改自己資料的地方，
    //     要看到的是資料庫現在的值；查完它會把新值寫回快取，別的頁面接著用。
    const [whoRes, welRes] = await Promise.all([
      AUTH.whoAmI(S.user.id, true),
      // 2026-11-07 校友的歡迎卡按掉了沒。欄位不在 whoAmI 那一份裡（那一份是六個頁面共用的分頁快取），這裡自己多問一欄；讀不到就當沒按過。
      Promise.resolve(supabase.from("profiles").select("alumni_welcome_dismissed_at").eq("id", S.user.id).maybeSingle()).catch(() => ({ data: null })),
    ]);
    S.me = { ...(whoRes.row || {}), email: S.user.email, alumni_welcome_dismissed_at: (welRes && welRes.data && welRes.data.alumni_welcome_dismissed_at) || null };
    render();
  } catch (e) {
    // 票已經不能用了（帳號被停用、或伺服器換過簽章金鑰）。開機改用本機 session
    // 之後就沒有人在開機時問伺服器「這個帳號還有效嗎」了，所以這種人會一路走到
    // 這裡才被擋下來（理由與取捨見 shared/auth.js 的 currentUserDetailed）。
    // **不能讓他看到「資料庫休眠中」**：資料庫是好的，是他的票沒了，
    // 而那個畫面不會叫他重新登入，他會一直重整。
    // 先清掉本機那張壞票再走，不清的話下一頁讀出來的還是它。
    if (AUTH.sessionGone(e)) { await AUTH.signOut(); location.replace("../app/?next=" + encodeURIComponent("/settings/")); return; }
    console.error("/settings/ 載入失敗：", e);
    S.down = true; render();
  }
}

const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : null; };

document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;

  if (act === "retry") { location.reload(); return; }
  if (act === "lang") { switchLang(b.dataset.lang); return; }
  if (act === "signout") { await AUTH.signOut(); location.replace("../app/"); return; }
  if (act === "back") { S.view = "main"; S.msg = ""; render(); return; }
  if (act === "ask-delete") { S.view = "delete"; S.msg = ""; render(); return; }
  // 校友的歡迎卡（2026-11-07）：按掉就記在帳號上（dismiss_alumni_welcome()，只寫自己那一列），換裝置也不會再跳出來。
  if (act === "welcome-dismiss") {
    try {
      const { data, error } = await supabase.rpc("dismiss_alumni_welcome");
      if (error) throw error;
      S.me = { ...S.me, alumni_welcome_dismissed_at: data || new Date().toISOString() };
    } catch (err) { console.warn("歡迎卡收不起來：", err); UI.toast(T("w.dismissFail")); }
    render(); return;
  }

  // 2026-11-06：「存起來」那顆鈕沒有了，存檔走下面的 onAutosave（每一格改了就存）。

  if (act === "do-delete") {
    if (!UI.typedDelete(val("dc"))) { S.msg = T("m.typeDelete"); render(); return; }
    S.busy = true; S.msg = ""; render();
    try {
      await removeMyFiles();
      const { error } = await supabase.rpc("delete_my_account");
      if (error) throw error;
      // 帳號沒了，本機的 session 也要清掉，不然下一次載入會拿著一張
      // 指向不存在的人的票。
      await AUTH.signOut();
      location.replace("../");
    } catch (err) {
      S.busy = false; S.msg = T("m.delFail") + (err.message || err); render();
    }
    return;
  }
});

// ── 自動儲存（2026-11-06，Paul：「希望每一格都像 Workspaces 那一頁一樣，改了就存」）──
// 這一頁只有一個自動存的容器：data-autosave="profile"，學員的學校、年級、電子報。
//
// **只送這一頁真的有那一格的欄位。** 多送一個沒有權限的欄位，
// 整句 update 都會被拒（2026-09-01 profiles.team 那個坑）。
//
// ⚠ **寫一句字面的 update，不要組一個 patch 物件再送。**
// check.sh 有一條守門在對「前端寫進 profiles 的欄位」與資料庫發出去的
// 欄位權限，而它是用比對式讀原始碼的 —— `.update(patch)` 它看不懂，
// 會靜靜地漏掉這條寫入路徑。**寫成看得懂的樣子，是為了讓守門守得到。**
//
// 存成功**不 render()**：使用者可能還在打字，畫面上已經是他打的字。只有左下角一條 toast。
// 存失敗也不重畫、不清欄位，小字變「沒存進去」，再改一下就會再存一次。
const dirty = UI.dirtyTracker();
async function onAutosave(act, box) {
  if (!S.user || !S.me) return;
  // 2026-12-12：名字與大頭照搬到 /profile/ 了，幹部的 team 與時區在 profile/src/staff.js，所以這裡只剩學員的學校、年級。其他人沒有 profile 這個容器。
  const key = act + ":" + S.user.id;

  if (act === "profile") {
    const school = val("school"), grade = val("grade");
    // 學員這兩格必填（報名表要用），少一格就不存。小字變「沒存進去」加一句說哪兩格，他填齊下一格就會再存。
    if (!school || !grade) { UI.autosaveState(box, "failed"); UI.toast(T("m.two")); return; }
    const patch = {
      school: school,
      grade: grade,
      newsletter_opt_in: !!(document.getElementById("nl") || {}).checked,
    };
    const fp = JSON.stringify(patch);
    if (!dirty.changed(key, fp)) return;          // 值沒變就不送（離開欄位又停 800 毫秒會觸發兩次）
    UI.autosaveState(box, "saving");
    try {
      const { error } = await supabase.from("profiles").update({
        school: patch.school, grade: patch.grade,
        newsletter_opt_in: patch.newsletter_opt_in,
      }).eq("id", S.user.id);
      if (error) throw error;
      dirty.mark(key, fp);
      S.me = { ...S.me, ...patch };
      AUTH.forgetMe(); // 名字、team 改了，別的頁面的側欄要跟著變
      UI.autosaveState(box, "saved");
      UI.toast(T("m.saved", { notes: "" }).trim());
    } catch (err) {
      // ⚠ 失敗一定要說話。存檔失敗卻畫出一模一樣的畫面，使用者會再改一次。
      console.error("設定頁自動存檔失敗（我的資料）：", err);
      UI.autosaveState(box, "failed");
      UI.toast(UI.saveFailMessage(err));
    }
    return;
  }

}

// 語言（2026-10-19 中英切換，做法見 docs/2026-10-19-後台中英切換.md）。
// 開頁：網址 ?lang= 先、再上次存在 localStorage 的、都沒有就英文（Paul 拍板預設英文）。
// 切換：改字典的語言、存起來、把 ?lang= 寫進網址、重畫。**不重新載入頁面**。
function readStored() { try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; } }
function applyLang(l) {
  setLang(l);
  document.documentElement.lang = lang() === "zh" ? "zh-Hant" : "en";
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
