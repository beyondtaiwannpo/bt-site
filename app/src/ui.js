// /app/ 的畫面。登入、註冊、忘記密碼、以及「你還不是幹部」那一頁。
// 2026-09-07：卡片裡不再放 logo。頁面本身（app/index.html）在 #bt-root 外面
// 有一個 logo，那個同時是「回 Beyond Taiwan 首頁」的連結 ——
// 外人從對外頁按「登入」進來，得有辦法回去。
// 兩個一模一樣的 logo 上下相隔一百多 px，看起來像出錯，不像設計。
//
// 2026-09-02（階段 7 前置）：這幾支從 passport/src/ui.js 原樣搬過來。
// 搬的理由是規格 §2-1 的分工：`/app/` 是登入後的入口，`/passport/` 只剩護照本身。
// 登入表單留在護照裡的話，「護照」這個資料夾同時是登入頁、升級頁與護照，
// 而階段 7 要重做視覺的時候會分不清哪些樣式屬於哪一件事。
//
// **esc 是這裡自己的一份，不是從護照 import 的。** 兩行字的東西，
// 為了它讓 /app/ 去依賴 /passport/ 的模組，等於把「護照壞掉」變成
// 「連登入頁都打不開」。這兩個資料夾之間**不要有任何 import**。

// 選單卡片從 shared/nav.js 的 FEATURES 產生，跟頂欄同一份清單 —— 兩份清單的話
// 漏加的那一頁不會壞、只會少一個入口，而那種缺陷沒有人會回報。

// 2026-10-19 起畫面上的字全部從 ./strings.js 的字典來（T("鍵")），中英兩版並排在那一支裡。
import { T, lang, setLang } from "./strings.js";
export { T, lang, setLang };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 隱私政策更新的提醒（2026-11-24）。政策寫了改動會「於網站公告」，這一行就是公告在登入頁與學員頁上的那一半
// （另一半是 privacy/index.html 最上面的「最近的更新」）。
// **過了 until 那一天它自己消失**，不用有人記得回來刪：一條掛了一年的「最近更新」比沒有更糟。
// 下次改政策要做三件事：改 date 與 until（大約兩個月後）、改 strings.js 的 policy.notice、
// 在 privacy/index.html 的「最近的更新」最上面加一條。日期是 YYYY-MM-DD，照字串比大小。
export const POLICY_NOTICE = { date: "2026-12-11", until: "2027-03-11" };
export function policyNoticeHTML(today) {
  const d = today || new Date().toISOString().slice(0, 10);
  if (d > POLICY_NOTICE.until) return "";
  return `<div class="note policy-note">${T("policy.notice")}</div>`;
}

// ⚠ 這裡原本有一段註解寫著「不做自助重設、不做重設畫面、不呼叫
// resetPasswordForEmail（spec §6.3）」。**那段話 2026-09-01 起是錯的** ——
// 自助重設做了，重設畫面在 /reset/，resetPasswordForEmail 在 shared/auth.js。
// 那是規格早期的決定，被實作推翻之後沒有人回來改這段字，於是它變成一句
// 會擋住下一個人的指示。留這幾行是為了說明它被推翻過，不是要繼續守它。
// mode：in（登入）／up（註冊）／forgot（要重設連結）／sent（寄出去了）
// email 只有 sent 用得到，用來把使用者剛才打的字回顯 —— 打錯字的人才看得出來。
// invite（2026-10-29）：有邀請連結的時候，卡片最上面一條說這是寄給誰的，Google 那顆放第一顆（他只要選對帳號）。
export function inviteBannerHTML(inv) {
  if (!inv) return "";
  if (inv.mine) return `<div class="note" style="margin:0 0 16px">${T("inv.mine")}</div>`;
  const st = inv.status;
  if (st === "claimed") return `<div class="wnote" style="margin:0 0 16px">${T("inv.bannerClaimed")}</div>`;
  if (st === "expired" || st === "revoked") return `<div class="wnote" style="margin:0 0 16px">${T("inv.bannerDead")}</div>`;
  return `<div class="note" style="margin:0 0 16px">${inv.email_hint ? T("inv.banner", { email: esc(inv.email_hint) }) : T("inv.bannerNoHint")}</div>`;
}
export function authHTML(mode, msg, email, busy, invite, student) {
  // student：從申請、資源、活動頁被導來的（app/src/nav.js 的 isPublicNext）。副標與 Google 那句不講邀請碼。
  const up = mode === "up";

  // ── 忘記密碼：輸入 email ──
  if (mode === "forgot") return `<div class="card">
    <h2>${T("fp.title")}</h2>
    <div class="sub">${T("fp.sub")}</div>
    ${msg ? `<div class="wnote" style="margin:0 0 16px">${esc(msg)}</div>` : ""}
    <label><i>Email</i><input id="fpe" type="email" value="${esc(email || "")}" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="you@example.com"></label>
    <div class="stack">
      <button class="btn" data-act="do-forgot" ${busy ? "disabled" : ""}>${busy ? T("fp.sending") : T("fp.send")}</button>
    </div>
    <div class="nav"><button class="link" data-act="switch-auth" data-m="in">${T("fp.back")}</button></div>
    <div class="note">${T("fp.google")}</div>
    <div class="note">${T("fp.noEmail")}</div>
  </div>`;

  // ── 寄出之後 ──
  // ⚠ **這裡的文案不可以寫「已寄出」。**
  // Supabase 對「存在的信箱」與「不存在的信箱」回一模一樣的成功，那是刻意的：
  // 不然任何人都能拿這個表單一次一個 email 問「這個人是不是 BT 幹部」，
  // 而幹部名單本身就是我們不該外流的東西。
  // 前端的文案要跟那個事實一致 —— 寫「如果這個信箱有帳號」，不要寫「已寄出」。
  // test/ui-pages.test.mjs 有一條在守這件事。
  if (mode === "sent") return `<div class="card">
    <h2>${T("sent.title")}</h2>
    <div class="sub">${T("sent.sub", { email: esc(email || T("sent.thatEmail")) })}</div>
    <div class="note" style="margin-top:0">${T("sent.note")}</div>
    <div class="nav"><button class="link" data-act="switch-auth" data-m="in">${T("fp.back")}</button></div>
    <div class="note">${T("sent.help")}</div>
  </div>`;

  // ── 註冊完，等確認信 ──
  // 2026-09-08 Paul 實測回報：「註冊帳號及登入完沒有 UI 提示」。
  // 開了 email 確認之後，signUp 成功但**不會登入** —— 舊版在這裡什麼都不說，
  // 只是把同一張登入表單再畫一次，看起來就像按了沒反應。
  // 那正是這個 repo 反覆學到的同一件事：**沒有回應的送出，使用者只會再按一次。**
  if (mode === "check") return `<div class="card">
    <h2>${T("check.title")}</h2>
    <div class="sub">${T("check.sub", { email: esc(email || T("check.yourEmail")) })}</div>
    <div class="note" style="margin-top:0">${T("check.note")}</div>
    <div class="nav"><button class="link" data-act="switch-auth" data-m="in">${T("check.done")}</button></div>
    <div class="note">${T("check.help")}</div>
  </div>`;

  // 標題底下那一句：幹部自己登入的那一種沒有（2026-12-07 拿掉「用你註冊時的 email 登入。」），標題就自己留那一段空白。
  const sub = invite && invite.mine ? T("inv.mineSub") : invite ? T("inv.sub") : up ? T(student ? "auth.subUpStudent" : "auth.subUp") : student ? T("auth.subInStudent") : "";
  return `<div class="card">
    <h2${sub ? "" : ' style="margin-bottom:22px"'}>${up ? T("auth.signup") : T("auth.signin")}</h2>
    <!-- 註冊不再需要邀請碼（2026-09-01，階段 5-7 把門搬到角色升級）。
         **那格輸入已經移除，不是留著不讀。** 留著的話它是一句謊：使用者會以為
         自己填的東西有作用，打錯了還會以為是自己的問題，而實際上不管填什麼都會
         註冊成功、身分都是 student。**沒有作用的輸入框比沒有輸入框更糟。**
         邀請碼現在在登入之後那一頁輸入（notCadreHTML）。 -->
    ${sub ? `<div class="sub">${sub}</div>` : ""}
    ${inviteBannerHTML(invite)}
    ${msg ? `<div class="wnote" style="margin:0 0 16px">${esc(msg)}</div>` : ""}
    ${invite ? `<div class="stack" style="margin-bottom:14px"><button class="btn" data-act="do-google">${T(invite.mine ? "inv.mineGoogle" : "inv.google")}</button></div><div class="mini" style="margin:0 0 14px">${T("inv.orEmail")}</div>` : ""}
    <!-- 邀請碼那格的 autocapitalize/autocorrect/spellcheck 全部關掉。
         **大小寫那一半已經不再是理由**：trigger 現在是
         where upper(btrim(code)) = upper(btrim(v_code))，手機鍵盤把第一個字母變成大寫
         也對得到（見 supabase/migrations/2026-08-17-invite-code-case-insensitive.sql）。
         留著這幾個屬性是為了另外那一半，而那一半沒有變：autocorrect 與 spellcheck 會把
         它不認得的字串**換成別的字**，那是使用者看不見的竄改，資料庫救不了 ——
         學生只會看到「這個邀請碼不對」，然後把同一組碼再打十次。
         2026-08-17 那個把小寫碼轉成大寫的 bug 就是這一類，只是發生在程式裡
         （見 main.js 那段註解）。
         email 那格同樣關掉：GoTrue 自己會把 email 正規化成小寫，所以大小寫不致命，
         但 autocorrect 會把不認得的字串改掉，那是同一種「使用者看不見的竄改」。
         密碼那格不必：type="password" 本來就不會自動大寫或自動更正。 -->
    <!-- ⚠ **email 那格要把上次打的字帶回來。**（2026-09-08 Paul 實測回報。）
         密碼打錯就要重打一次 email，是在懲罰一個本來就已經有點挫折的人；
         而且他重打的時候可能會打錯，於是錯誤訊息從「密碼不對」變成「查無此人」，
         他就更找不到問題在哪。**密碼不帶回來**，那本來就該重打。 -->
    <label><i>Email</i><input id="ae" type="email" value="${esc(email || "")}" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="you@example.com"></label>
    <label><i>${T("auth.pw")}${up ? T("auth.pwMin") : ""}</i><input id="ap" type="password" autocomplete="${up ? "new-password" : "current-password"}"></label>
    <!-- 「會出現在進度牆上」那段告知從註冊頁搬到升級頁（notCadreHTML）。
         5-7 之後註冊出來的是 student —— 他不會上牆、也還沒有護照，
         在那個時間點講這段話是錯的時機，而且會讓人以為註冊就等於加入 BT。
         真正該講的時刻是**升級成幹部的那一下**，那才是資料開始被別人看得到的時刻。
         規格 §4-5 的原則：要在第一次進入之前明講。 -->
    <!-- 2026-09-02：註冊那顆按鈕的字改過。舊的那句以邀請碼當作註冊的前提，
         **而那個前提 5-7 之後就沒有了** —— 註冊不需要邀請碼，任何人都開得了帳號，
         邀請碼是登入之後升級成幹部才用的。
         錯的方向剛好是最糟的那一種：它讓一個還沒拿到碼的人以為自己不能註冊，
         而他不會來問，他會關掉頁面。
         （這段刻意不引用舊的那句字面 —— HTML 註解是會送到瀏覽器的，
           引用它等於把那句話留在頁面裡，守門也會抓到。） -->
    <!-- 送出中要看得出來。沒有這個狀態的話，網路慢的時候畫面完全不動，
         而使用者會再按一次（那是這個 repo 一路上最常見的失敗形狀）。 -->
    <div class="stack">
      <button class="btn${invite ? " ghost" : ""}" data-act="${up ? "do-signup" : "do-signin"}" ${busy ? "disabled" : ""}>${
        busy ? T("auth.busy") : (up ? T("auth.signup") : T("auth.signin"))}</button>
    <!-- Google 登入（規格 §3-4）。**email + 密碼那條路不要拿掉**：
         有人沒有 Google 帳號、有人在中國、有人的 Google 就是登不進去。
         兩條路並存是規格明寫的決定，不是過渡狀態。

         按鈕只有文字、沒有 Google 的彩色 logo：硬規則是一個畫面最多三種顏色
         （見 shared/brand.css），而那個 logo 自己就有四種。用文字是誠實的取捨，
         不是偷懶 —— 要放官方 logo 就得先改硬規則，那不是這一步的事。

         登入與註冊兩種模式都放，因為 Google 那條路沒有「註冊」與「登入」之分：
         第一次點就是註冊，第二次點就是登入，使用者不需要先決定自己是哪一種。 -->
      <!-- 標籤只有中文：雙語標籤正是它折成兩行的原因，而「Google」這個字不需要翻譯
           （使用者 2026-09-03 裁定）。 -->
      ${invite ? "" : `<button class="btn ghost" data-act="do-google">${T("auth.google")}</button>`}
    </div>
    <!-- 登入那一面也放：第一次用 Google 按「登入」的人，帳號就是在那一下建立的。 -->
    <div class="note">${T("auth.terms")}</div>
    <div class="nav"><button class="link" data-act="switch-auth" data-m="${up ? "in" : "up"}">${up ? T("auth.haveAccount") : T("auth.noAccount")}</button></div>
    <div class="note">${invite ? T("inv.googleNote") : T(student ? "auth.googleNoteStudent" : "auth.googleNote")}</div>
    <!-- 2026-09-01：寄信接好之後，忘記密碼改成自助為主、組織信箱為輔。
         **組織信箱那條不要刪** —— 自助那條路需要「還記得自己用哪個 email」，
         而連 email 都想不起來的人（換過信箱、當初用學校信箱註冊）沒有別的出口。
         一條自助路徑蓋不住所有情況，留著人工那條的成本只是一行字。 -->
    ${up ? "" : `<div class="note">${T("auth.forgot")}<button class="link" data-act="switch-auth" data-m="forgot">${T("auth.sendReset")}</button><br>${T("auth.noEmail")}</div>`}
    ${policyNoticeHTML()}
  </div>`;
}

// 登入了，但還不是幹部（規格 §3-5）。
//
// 這一頁在階段 5 之前不存在，因為在那之前「能登入」等於「是幹部」——
// 邀請碼擋在註冊那一關。門移到升級之後，就會有一種人是登入著卻什麼都看不到的：
// 用 Google 進來的新人、或還沒輸入邀請碼的人。**沒有這一頁的話他們會看到
// 一本沒有任何活動格子的空護照**，那是 RLS 正常運作的樣子，但對使用者來說像壞掉。
//
// ⚠ 這一頁的位置是暫時的。規格 §2-2 把升級入口放在 /app/，而 /app/ 是階段 7 才做。
//    階段 7 要把這一頁搬過去，護照就回到「只有幹部看得到」的單純狀態。
//
// 邀請碼那格的 autocapitalize / autocorrect / spellcheck 全部關掉，理由跟
// authHTML 那格一模一樣（見它上面那段註解）：**大小寫已經不是理由**，
// 資料庫兩邊都套 upper(btrim(...))；留著是為了擋 autocorrect 把使用者打的字
// 換成別的字 —— 那是使用者看不見的竄改，資料庫救不了。
export function notCadreHTML(msg) {
  return `<div class="card">
    <h2>${T("nc.title")}</h2>
    <div class="sub">${T("nc.sub")}</div>
    ${msg ? `<div class="wnote" style="margin:0 0 16px">${esc(msg)}</div>` : ""}
    <label><i>${T("nc.code")}</i><input id="ci" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${esc(T("nc.codePh"))}"></label>
    <div class="note" style="margin:0 0 14px">${T("nc.note")}</div>
    <div class="stack">
      <button class="btn" data-act="do-claim">${T("nc.claim")}</button>
    </div>
    <!-- 2026-09-08（批 2）：這一頁不再是學員的預設畫面，是他從自己的帳號頁
         點「我是幹部或校友，我有邀請碼」才會進來的。所以要有一條回得去的路 ——
         沒有的話，一個好奇點進來的學員只剩下登出這個出口。 -->
    <div class="nav"><button class="link" data-act="back-account">${T("nc.back")}</button></div>
    <div class="nav"><button class="link" data-act="signout">${T("common.signout")}</button></div>
    <div class="note">${T("nc.keep")}</div>
  </div>`;
}
// 2026-09-08：登入後的選單頁（menuHTML）整個刪掉。
// Paul 的原話：「後面那一頁其實不用有了，就直接登入進到第 1 張圖就好」。
//
// 那一頁的工作是「一個功能的樞紐」，而那件事現在由**登入後的頂欄**做，
// 而頂欄在每一頁都在 —— 一個只出現在某一頁的樞紐，本來就比頂欄少用。
// 幹部登入後直接被送到 /settings/（見 main.js），路上少一次點擊。
//
// ⚠ 它連同四條測試一起刪掉，其中一條是「/app/ 的選單卡片跟頂欄用同一份
// FEATURES 清單」。**那條保證沒有消失，是變成不必要了** ——
// FEATURES 現在只剩頂欄一個消費者，一份清單自然不會有兩份。
// 哪天又要做一個樞紐頁，那條測試要跟著回來。

// 2026-09-08：「要不要出現在公開的團隊頁上」整塊搬到 /settings/ 了。
// Paul 的原話：「可不可以直接做成一個設定 page，把護照的照片上傳也放到這一頁」。
//
// **搬過去的理由不只是整齊：設定的地方要跟後果的地方在同一個畫面上。**
// 在 /settings/ 那一頁，勾「我同意公開」的時候旁邊就是那張大頭照，
// 他看得到自己正在公開什麼；留在這裡的話，那張照片在另一個資料夾裡。
//
// 這裡不留一個回傳空字串的殼 —— 那種函式下一個人會花時間找它為什麼沒有作用。
// 這段註解就是它的墓碑。

export function downHTML() {
  return `<div class="card">
    <h2>${T("down.title")}</h2>
    <div class="wnote" style="margin:16px 0 0">
      ${T("down.lede")}
    </div>
    <div class="row" style="margin-top:18px"><button class="btn ghost" data-act="retry">${T("common.retry")}</button></div>
  </div>`;
}

// ═══════════════════════════════════════════════════════════════════════
// 學員（批 2，2026-09-08）
// ═══════════════════════════════════════════════════════════════════════
// 在這一批之前，`role !== "cadre"` 的人一律看到 notCadreHTML（「你還不是幹部」）。
// 那一頁現在還在，但**不再是預設的畫面** —— 它變成學員頁上的一個小入口。
//
// 為什麼要換：學員不是「還沒升級的幹部」。他來這裡是為了拿資源、報名活動，
// 而「你還不是 BT 幹部」對他來說是一句沒有意義的拒絕。
// 同一個帳號，兩種人，兩個畫面。
//
// GOALS.md 目標 4 在 2026-09-07 拍板：這一屆要做 student。

// 年級。**值存在資料庫裡是中文**，英文只是畫面上的顯示（跟 settings/src/ui.js 同一份規則）。
export const GRADES = ["高一", "高二", "高三", "已畢業", "其他"];
export const gradeLabel = g => (GRADES.includes(g) ? T("grade." + g) : g);

// 資料齊了沒有。**姓名與學校是必要的，年級不是。**
// 年級可以是「其他」，但那也要他自己選過 —— 所以三個都要有值才算齊。
// 這一支是純函式，測得到；render 只問它，不要在別的地方再判斷一次。
export function profileComplete(p) {
  if (!p) return false;
  return !!(String(p.name || "").trim() && String(p.school || "").trim() && String(p.grade || "").trim());
}

// ── 補完資料 ──────────────────────────────────────────────────────────
// **這一頁擋在學員頁前面。**
//
// 為什麼不在註冊表單上問這四件事：
//   1. 用 Google 進來的人根本沒有經過註冊表單。兩條路各問一次，
//      就會有兩份要維護的欄位與兩種漏掉的方式。
//   2. email + 密碼註冊之後要先收確認信才登得進來，那個時間點還寫不進 profiles。
//      硬要的話得把資料塞進 auth 的 metadata 再讓 trigger 抄過去，
//      那是一條只為了省一個畫面而多出來的路。
//   3. 這一頁看得到脈絡：**電子報那個勾在這裡才有意義**，
//      因為旁邊就寫著我們會拿它做什麼。夾在註冊表單的密碼欄下面沒有人會讀。
//
// ⚠ 電子報那個勾**預設不打**。預設打勾等於沒有同意。
export function completeHTML(p, msg, busy) {
  const v = k => esc(p && p[k] ? p[k] : "");
  return `<div class="card">
    <h2 style="margin-bottom:22px">${T("cp.title")}</h2>
    ${msg ? `<div class="wnote" style="margin:0 0 16px">${esc(msg)}</div>` : ""}
    <label><i>${T("cp.name")}</i><input id="pn" value="${v("name")}" autocomplete="name" placeholder="${esc(T("cp.namePh"))}"></label>
    <!-- list 指到一份 506 間學校的自動完成清單，資料在 app/schools.json，
         由 scripts/schools/build.mjs 從教育部的名錄產生。
         **datalist 不是下拉選單，它只是建議** —— 清單外的學校照樣打得進去，
         那是刻意的：高職、海外、實驗教育的學生也要填得進來。
         清單是等到第一次點這一格才去載的（見 main.js），
         所以沒有 JavaScript 或還沒載完的時候，它就是一個普通的文字欄位。 -->
    <label><i>${T("cp.school")}</i><input id="ps" list="schools" value="${v("school")}"
      autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
      placeholder="${esc(T("cp.schoolPh"))}"></label>
    <datalist id="schools"></datalist>
    <label><i>${T("cp.grade")}</i><select id="pg">
      <option value="">${T("cp.pick")}</option>
      ${GRADES.map(g => `<option value="${esc(g)}"${p && p.grade === g ? " selected" : ""}>${esc(gradeLabel(g))}</option>`).join("")}
    </select></label>
    <label class="check">
      <input id="pnl" type="checkbox"${p && p.newsletter ? " checked" : ""}>
      <span>${T("cp.newsletter")}</span>
    </label>
    <div class="stack">
      <button class="btn" data-act="save-profile" ${busy ? "disabled" : ""}>${busy ? T("cp.saving") : T("cp.save")}</button>
    </div>
    <div class="note">${T("cp.why")}</div>
    <!-- 2026-10-18：端對端測試設計到這一步才發現 —— 新註冊的幹部、校友、實習生
         會先被擋在這一頁，而這一頁原本沒有「我有邀請碼」的入口，
         他得先填一間高中才走得到學員頁上那顆按鈕。拿到邀請碼的人不該被問學校。 -->
    <div class="note"><button class="link" data-act="show-claim">${T("nc.claim")}</button></div>
    <div class="nav"><button class="link" data-act="signout">${T("common.signout")}</button></div>
  </div>`;
}


// ── 我的申請（批 3，2026-09-08）────────────────────────────────────────
// 申請人最想知道的只有一件事：**我到哪一關了。**
// 這一支就是那句話，而且是純函式，測得到。
//
// ⚠ 「已收到」後面那個日期是**表單上填的預計通知日**，沒填就只有「已收到」。
// 不要編一個日期出來 —— 一個沒有根據的日期比沒有日期傷得更重，
// 因為他會照那個日期來問。
export function statusLine(app) {
  const by = app.notify_by ? fmtDay(app.notify_by) : "";
  switch (app.status) {
    case "interview": return T("st.interview");
    case "accepted":  return T("st.accepted");
    case "rejected":  return T("st.rejected");
    case "changes":   return T("st.changes");
    default:          return by ? T("st.receivedBy", { by }) : T("st.received");
  }
}

// yyyy 年 m 月 d 日（英文 yyyy-mm-dd）。**不要用 toLocaleDateString** ——
// 它會跟著使用者的系統語言變，同一個畫面上會出現兩種寫法。
//
// ⚠ **只有日期的字串不可以交給 new Date()。**
// "2026-12-15" 會被當成 UTC 午夜，再用本地的 getDate() 讀出來，
// 在台灣以西的時區就會少一天 —— 而畫面上那是一個看起來完全正常的日期。
// 2026-09-08 實測：headless Chrome（美西時區）把 12/15 畫成 12/14。
// 帶時間的字串（timestamptz）就該用本地時間讀，那是對的，所以只有日期要特判。
export function fmtDay(v) {
  if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) {
    const [y, m, d] = String(v).split("-").map(Number);
    return T("date.ymd", { y, m, d, mm: String(m).padStart(2, "0"), dd: String(d).padStart(2, "0") });
  }
  const d = new Date(v);
  if (isNaN(d)) return "";
  const m = d.getMonth() + 1, dd = d.getDate();
  return T("date.ymd", { y: d.getFullYear(), m, d: dd, mm: String(m).padStart(2, "0"), dd: String(dd).padStart(2, "0") });
}

// ── 學員的 dashboard ──────────────────────────────────────────────────
// ⚠ **這一頁不放還不存在的東西。** 灰掉的入口看起來像壞掉的功能，
// 而且會有人來問什麼時候好。對外首頁的那條規矩在這裡一樣成立。
// 批 3 會在這裡長出「我的申請」與「現在開放的申請」，批 5 會長出資源。
// 在那之前不放灰掉的入口 —— 點不下去的東西看起來像壞掉，而且會有人來問。
// 下一步（2026-11-13 Paul：「我要 member 跟 student 用起來是同一種感覺」，後台最上面是「待辦」，學員這一頁最上面也是一件事）。
// 只挑一件，照急的程度：約面試 → 填回饋 → 填 mentor check-in → 去看開放的申請。都沒有就回 null，不畫。
// 錄取與沒上不算「下一步」：狀態已經寫在「我的申請」那一列，這裡再講一次只是重複。
export function nextStep(apps, opens, pairs, feedback) {
  // 請他補充的有期限（2027-03-19），排最前面。
  const rv = (apps || []).find(a => a.status === "changes");
  if (rv) return { text: T("sd.nextRevise", { title: rv.title }), href: `../apply/?f=${encodeURIComponent(rv.form_id)}&lang=${lang()}`, label: T("sd.revise") };
  const iv = (apps || []).find(a => a.status === "interview" && a.interview_url);
  if (iv) return { text: T("sd.nextBook", { title: iv.title }), href: iv.interview_url, label: T("sd.book") };
  const fb = (feedback || []).find(f => !f.done && f.token);
  if (fb) return { text: T("sd.nextFb", { title: fb.title }), href: `../feedback/?t=${encodeURIComponent(fb.token)}&lang=${lang()}`, label: T("sd.fill", { title: fb.title }) };
  for (const x of (pairs || []).filter(y => y.as === "mentee")) {
    const f = (x.forms || []).find(y => !y.done && y.token);
    if (f) return { text: T("sd.nextPair", { title: f.title }), href: `../feedback/?t=${encodeURIComponent(f.token)}&lang=${lang()}`, label: T("sd.fill", { title: f.title }) };
  }
  const applied = new Set((apps || []).map(a => a.form_id));
  const left = (opens || []).filter(f => !applied.has(f.id));
  if (left.length === 1) return { text: T("sd.nextOpen1", { title: left[0].title }), href: `../apply/?f=${encodeURIComponent(left[0].id)}`, label: T("sd.look") };
  if (left.length > 1) return { text: T("sd.nextOpenN", { n: left.length }), href: "#sd-open", label: T("sd.nextSee") };
  return null;
}
export function studentHTML(p, msg, apps, opens, pairs, feedback) {
  const row = (k, val) => `<li><b>${esc(k)}</b>${
    val ? `<span>${esc(val)}</span>` : `<span class="empty-v">${T("sd.empty")}</span>`}</li>`;

  // 我的申請。有申請才畫這一區 —— 沒有的時候畫一個空的區塊，
  // 只是在告訴他「這裡本來應該有東西」。
  const mine = (apps || []).length ? `
    <h3 class="sec-h">${T("sd.mine")}</h3>
    <ul class="applist">${apps.map(a => `<li>
      <b>${esc(a.title)}</b>
      <span class="st st-${esc(a.status)}">${esc(statusLine(a))}</span>
      ${a.status === "interview" && a.interview_url
        ? `<div class="st-more"><a href="${esc(a.interview_url)}">${T("sd.book")}</a>
             <span class="empty-v">${T("sd.notBooked")}</span></div>` : ""}
      ${a.status === "changes" ? `<div class="st-more"><a href="../apply/?f=${esc(encodeURIComponent(a.form_id))}&lang=${lang()}">${T("sd.revise")}</a></div>` : ""}
    </li>`).join("")}</ul>` : "";

  // 現在開放的。已經申請過的不再列出來（列出來他會以為可以再申請一次）。
  const applied = new Set((apps || []).map(a => a.form_id));
  const left = (opens || []).filter(f => !applied.has(f.id));
  const now = left.length ? `
    <h3 class="sec-h" id="sd-open">${T("sd.open")}</h3>
    <ul class="applist">${left.map(f => `<li>
      <b>${esc(f.title)}</b>
      <div class="st-more"><a href="../apply/?f=${encodeURIComponent(f.id)}">${T("sd.look")}</a></div>
    </li>`).join("")}</ul>` : "";

  // 我的 mentor（2026-12-07）：有配對才畫。check-in 連結指到 /feedback/?t=，填過的打勾。
  const myPairs = (pairs || []).filter(x => x.as === "mentee");
  const mentor = myPairs.length ? `
    <h3 class="sec-h">${T("sd.mentor")}</h3>
    <ul class="applist">${myPairs.map(x => `<li>
      <b>${esc(x.with || "")}</b>
      <span class="st">${esc(T("sd.pairTerm", { event: lang() === "zh" ? (x.event_zh || x.event) : x.event, term: x.term_id || "" }))}</span>
      ${(x.forms || []).length ? `<div class="st-more">${x.forms.map(f => f.done ? `<span class="empty-v">✓ ${esc(T("sd.filled", { title: f.title }))}</span>` : `<a href="../feedback/?t=${encodeURIComponent(f.token)}&lang=${lang()}">${esc(T("sd.fill", { title: f.title }))}</a>`).join(" ")}</div>` : ""}
    </li>`).join("")}</ul>
    <p class="note">${T("sd.pairHint")}</p>` : "";

  // 該填的回饋（2026-12-07）：rc_my_feedback() 回的，參加過的活動還開著的回饋表。有才畫。
  const fb = (feedback || []).length ? `
    <h3 class="sec-h">${T("sd.feedback")}</h3>
    <ul class="applist">${feedback.map(f => `<li>
      <b>${esc(f.title)}</b>
      <span class="st">${esc(T("sd.fbFor", { event: lang() === "zh" ? (f.event_zh || f.event) : f.event }))}</span>
      <div class="st-more">${f.done ? `<span class="empty-v">✓ ${esc(T("sd.filled", { title: f.title }))}</span>` : `<a href="../feedback/?t=${encodeURIComponent(f.token)}&lang=${lang()}">${esc(T("sd.fill", { title: f.title }))}</a>`}</div>
    </li>`).join("")}</ul>
    <p class="note">${T("sd.fbHint")}</p>` : "";

  const next = nextStep(apps, opens, pairs, feedback);
  return `<div class="card">
    <h2>${esc((p && p.name) || T("sd.account"))}</h2>
    <div class="sub">Beyond Taiwan</div>
    ${msg ? `<div class="wnote" style="margin:0 0 16px">${esc(msg)}</div>` : ""}
    ${next ? `<div class="next"><i>${T("sd.next")}</i><p>${esc(next.text)}</p><a class="btn sm" href="${esc(next.href)}">${esc(next.label)}</a></div>` : ""}
    ${mine}
    ${fb}
    ${now}
    ${mentor}
    <h3 class="sec-h">${T("sd.me")}</h3>
    <ul class="kv">
      ${row(T("sd.school"), p && p.school)}
      ${row(T("sd.grade"), p && gradeLabel(p.grade))}
      ${row(T("sd.news"), p && p.newsletter ? T("sd.subscribed") : T("sd.unsubscribed"))}
    </ul>
    <div class="row">
      <button class="btn ghost sm" data-act="edit-profile">${T("sd.edit")}</button>
      <a class="btn ghost sm" href="../profile/?lang=${lang()}" style="text-decoration:none">${T("sd.profile")}</a>
      <a class="btn ghost sm" href="../settings/" style="text-decoration:none">${T("sd.settings")}</a>
    </div>
    ${mine || now ? "" : `<div class="note">${T("sd.ig")}</div>`}
    <div class="note"><button class="link" data-act="show-claim">${T("sd.claim")}</button></div>
    <div class="nav"><button class="link" data-act="signout">${T("common.signout")}</button></div>
    <!-- 刪除帳號放在最後、用最輕的樣式，但**一定要在這一頁上找得到**。
         2026-09-07 Paul 決定申請資料不設保存期限（一直留著），
         那個決定的對價就是當事人隨時拿得回控制權。
         寫在隱私政策裡叫人來信不算數 —— 那是把成本轉嫁給他。 -->
    <!-- 刪除帳號搬到 /settings/ 了（2026-09-08）。**這裡留一條路過去**，
         不是留一顆一模一樣的按鈕 —— 兩個地方各有一顆會刪帳號的按鈕，
         哪天其中一顆改了行為，另一顆不會跟著改。 -->
    <div class="note" style="margin-top:26px;border-top:1px solid rgba(16,42,134,.13);padding-top:16px">
      ${T("sd.toSettings")}
    </div>
    ${policyNoticeHTML()}
  </div>`;
}

// 刪除帳號的確認。**打字確認，不是按兩次。**
// 按兩次擋不住誤按，因為誤按的人第二次也會按。要他打字才會停下來讀。
// 打「刪除」或「delete」都算（2026-10-19 英文版加的，中文那條不變）。
export const DELETE_WORDS = ["刪除", "delete"];
export const typedDelete = v => DELETE_WORDS.includes(String(v || "").trim().toLowerCase());
export function deleteHTML(msg, busy) {
  return `<div class="card">
    <h2>${T("del.title")}</h2>
    <div class="sub">${T("del.sub")}</div>
    ${msg ? `<div class="wnote" style="margin:0 0 16px">${esc(msg)}</div>` : ""}
    <div class="wnote">${T("del.what")}</div>
    <p style="font-size:14px;line-height:1.65;margin:0 0 16px">
      ${T("del.mail")}</p>
    <label><i>${T("del.type")}</i><input id="dc" autocomplete="off"
      autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${esc(T("del.typePh"))}"></label>
    <div class="stack">
      <button class="btn" data-act="do-delete" ${busy ? "disabled" : ""}>${busy ? T("del.deleting") : T("del.do")}</button>
    </div>
    <div class="nav"><button class="link" data-act="back-account">${T("del.no")}</button></div>
  </div>`;
}

// ── 刪帳號的時候，自己傳過的檔一起刪掉（2027-03-08-leave-files.sql，2026-12-11）──
// start_leaving 回 { uploads, photos }：申請時上傳的檔（form-uploads）與名單上的照片（people）。
// 這裡排成一批一批給 Storage API 刪：[bucket, [路徑…]]，一批最多 100 個。
// /app/ 與 /settings/ 各一份（資料夾之間不互相 import），改一邊要改另一邊。
export function leaveBatches(r) {
  const out = [];
  for (const [bucket, key] of [["form-uploads", "uploads"], ["people", "photos"]]) {
    const names = Array.isArray(r && r[key]) ? r[key].filter(n => typeof n === "string" && n) : [];
    for (let i = 0; i < names.length; i += 100) out.push([bucket, names.slice(i, i + 100)]);
  }
  return out;
}
export const leaveCount = r => leaveBatches(r).reduce((n, b) => n + b[1].length, 0);
// 那一支還沒在正式資料庫跑：叫不到 start_leaving。這時照舊直接刪帳號（檔留著，跟以前一樣）。
export const leaveNotInstalled = e => !!e && (String(e.code) === "PGRST202" || /could not find the function/i.test(String(e.message || "")));
