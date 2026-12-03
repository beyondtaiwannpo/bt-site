// 登入、目前使用者。整個平台共用這一份。
//
// 2026-08-31（階段 2）：原樣從 passport/src/data.js 搬過來，一行邏輯都沒改。
// 唯一的差別是 configMessage() 從看 `client` 改成看 `supabase` —— 那兩個是同一個東西
// （supabase.js 裡 `export const supabase = client`），改的是名字不是行為。
//
// 角色判斷（role）還不在這裡，那是階段 3+4 的事。等 profiles.role 存在之後，
// 「我是不是幹部」這個問題也只該有這一個答案來源，加在這個檔案裡。
//
// data.js 仍然把下面這些名字再匯出一次，所以 main.js 的 `import * as DATA` 照舊。
// **新功能不要繞道 data.js**，直接 import 這個檔案。

import { supabase } from "./supabase.js";

/* ---------- auth ---------- */

// 畫面文案逐字抄自 spec §6.1。這幾行是規格，不是文案建議，不要改寫、不要「潤飾」。
// 任何錯誤訊息都只能寄到組織信箱，不得出現任何人的名字或私人信箱（spec §11-20）。
// 2026-10-19 中英切換：每一句是 { zh, en } 兩句並排，MSG_* 與 authMessage() 照現在的語言挑
// （網址 ?lang=、再 localStorage 的 bt-lang、都沒有就英文，跟 shared/nav.js 的 navLang 同一套）。
// 中文那一句一個字都沒改。
const MSG_ZH_EN = {
  invite:   { zh: "這個邀請碼不對，或是已經被用完了。跟你的組長要一組新的。", en: "This invite code is wrong or has been used up. Ask your team lead for a new one." },
  dupEmail: { zh: "這個 email 已經有護照了，直接登入就好。", en: "This email already has an account. Just sign in." },
  // badEmail 是六句裡唯一**刻意不附組織信箱**的一句，spec §6.1 明文寫進去的決定：
  // 這是使用者自己就能修好的問題（打錯字），附上信箱等於把一個改一個字母的事
  // 升級成一封求助信。**不要為了跟其他五句一致而幫它加上信箱。**
  badEmail: { zh: "這個 email 看起來不太對，檢查一下有沒有打錯。", en: "This email does not look right. Check for typos." },
  shortPw:  { zh: "密碼至少要 6 個字。", en: "The password needs at least 6 characters." },
  offline:  { zh: "現在連不上資料庫。請寄信到 main@beyondtaiwannpo.com，資料都還在。", en: "We cannot reach the database right now. Email main@beyondtaiwannpo.com. Your data is still there." },
  // 2026-09-01：後半句從「寄信到組織信箱」改成指向自助那顆鍵。
  // 自助入口做好之後，叫人寫信給我們等於把一件他三十秒能自己做完的事
  // 變成一封信加上一次人工重設。組織信箱那條路沒有消失，它在忘記密碼頁上。
  badLogin: { zh: "email 或密碼不對。忘記密碼的話，按下面的「寄一封重設連結給我」。", en: "Wrong email or password. Forgot it? Press \"Send me a reset link\" below." },
  // 寄信被限流（2026-09-01 加，忘記密碼那條路上）。
  // **不可以用 other 那句「再試一次」頂著。** 限流的意思正是「現在再試一次一定失敗」，
  // 叫他馬上再按等於叫他去撞牆，而且他會以為是自己哪裡打錯了。
  // 這一句要講的是「等」跟「信可能已經在路上」。
  tooMany:  { zh: "剛剛已經寄過一封了，等一分鐘再按一次。信可能還在路上，先看一下垃圾郵件匣。", en: "We just sent one. Wait a minute before trying again. It may still be on its way, so check your spam folder first." },
  // 伺服器出狀況。**2026-09-01 之前這一句是「這個邀請碼不對」。**
  // 那時候唯一會回 500 的路是註冊 trigger 檢查邀請碼失敗，所以那樣講是對的。
  // 階段 5-7 把門搬去 claim_invite 之後，trigger 裡已經沒有邀請碼檢查了
  // （實測 pg_proc.prosrc：只剩 insert into profiles），
  // **於是那句話變成在任何情況下都是錯的** —— 而且它會出現在根本沒有邀請碼欄位的
  // 忘記密碼頁上，叫使用者去跟組長要一組新的碼。前提沒了，話要跟著改（README 第 11 項）。
  serverError: { zh: "伺服器出了狀況，等一下再試一次。還是不行的話寄信到 main@beyondtaiwannpo.com。", en: "The server had a problem. Try again in a moment. If it keeps failing, email main@beyondtaiwannpo.com." },
  other:    { zh: "出了點狀況，再試一次。還是不行的話寄信到 main@beyondtaiwannpo.com。", en: "Something went wrong. Try again. If it keeps failing, email main@beyondtaiwannpo.com." }
};
let forcedLang = null;
// 呼叫端（app/src/main.js）開頁時設一次，之後切換也設；沒設的時候自己看網址與 localStorage。
export function setAuthLang(l) { forcedLang = (l === "zh" || l === "en") ? l : null; }
function authLang() {
  if (forcedLang) return forcedLang;
  let q = null, stored = null;
  try { q = new URLSearchParams(location.search).get("lang"); } catch (e) {}
  try { stored = localStorage.getItem("bt-lang"); } catch (e) {}
  return q === "zh" || q === "en" ? q : (stored === "zh" || stored === "en" ? stored : "en");
}
// MSG 讀起來跟以前一樣是「鍵對一句話」，只是那句話照現在的語言挑。
const MSG = new Proxy({}, { get: (_, k) => MSG_ZH_EN[k] ? MSG_ZH_EN[k][authLang()] : undefined });
// 判斷「這個錯誤是不是重複 email」要兩種語言都認（app/src/main.js 用 === 比對）。
export const isDupEmail = err => !!err && Object.values(MSG_ZH_EN.dupEmail).includes(err.message || err);

// ┌───────────────────────────────────────────────────────────────────────────┐
// │ 判斷條件：signUp 路徑上的五種形狀全部已對正式專案實測（2026-08-17 兩輪    │
// │ probe），只剩 badLogin（signIn 路徑）沒量過。改的時候只改這張表。         │
// └───────────────────────────────────────────────────────────────────────────┘
// 實測值（spec §6.1 有同一張表，兩邊要一致）：
//   邀請碼無效     AuthRetryableFetchError / 500 / code null / "Database error saving new user"
//   邀請碼已用完   AuthRetryableFetchError / 500 / code null / "Database error saving new user"
//   email 已註冊   AuthApiError            / 422 / user_already_exists / "User already registered"
//   密碼太短       AuthWeakPasswordError   / 422 / weak_password      / "Password should be at least 6 characters."
//   email 格式不對 AuthApiError            / 400 / validation_failed  / "Unable to validate email address: invalid format"
//
// ★ 兩個一定要記住的碰撞 ★
//   1. status 422 同時是「email 已註冊」與「密碼太短」的 status。
//      **任何想用 status 區分這兩者的寫法都是錯的**，一律以 code 為準。
//      下面沒有任何一條認得出 422 —— 認 status 的只有 offline（0）與 invite（>= 500），
//      兩者都碰不到 422，所以這兩種情況不可能互相搶走對方的案例。測試兩個方向都釘住了。
//   2. name AuthRetryableFetchError 同時是「真的連不上」與「伺服器 500」的 name。
//      分辨兩者的只有 status（0 vs 500），見 offline 那條的註解。
//
// **只准改 when()。** MSG 的文案是 spec §6.1 逐字抄來的，改文案要先改 spec。
//
// 參數：e = 原始錯誤物件、m = 小寫後的 message、c = 小寫後的 code、s = 數字化的 status。
// 由上往下比，第一條命中就用它，所以順序本身也是判斷的一部分：
// 連不上要排在最前面（連不上的時候其他欄位都不可信），籠統的 500 要排在最後面
// （它是「剩下的都算邀請碼問題」，會吃掉所有排在它後面的情況）。
// ── 順序有意義：find() 取第一個命中的，所以 exact match 一律排最前面 ──
//
// 2026-09-01 出過事：invalid_invite 那條被放在 offline 後面，於是打錯邀請碼的人
// 看到的是「現在連不上資料庫」。一個學生打錯一個字母，畫面告訴他系統壞了 ——
// 他不會再試、也不會回報，他會以為網站壞掉然後安靜地放棄，而沒有人會知道。
// 順帶還把一個「打錯字」的問題升級成一封要組長回的信。
const RULES = [
  // claim_invite 那支 RPC 驗不過時丟的。**實測（2026-09-01，正式專案，真實使用者 token）：**
  //   HTTP 400，body {"code":"P0001","details":null,"hint":null,"message":"invalid_invite"}
  //   supabase-js 交過來的物件只有 {code, details, hint, message} 四個 key ——
  //   **沒有 status、沒有 name，也不是 Error 的實例。**
  // 那個形狀正是下面 offline 那條會誤判它的原因，所以這條要排在它前面。
  { key: "invite", when: (e, m) => m === "invalid_invite" },

  // 連不上：判斷的是 status 0 **而且沒有錯誤碼**，不是 name。
  // **不要改成用 name 判斷。** 本機拿 vendored supabase-js 實測過兩件事：
  //   真的連不上 → name "AuthRetryableFetchError"、status 0、message "fetch failed"
  //                （瀏覽器是 "Failed to fetch"）
  //   伺服器回 500 → name 也是 "AuthRetryableFetchError"，但 status 是 500
  // 兩者共用同一個 name，所以只認 name 會把「邀請碼錯」誤報成「連不上」——
  // 這正是 trigger raise 之後最可能走到的那條路。分辨兩者的是 status。
  //
  // ⚠ **`s === 0` 不能單獨成立，一定要加上 `&& !c`。**（2026-09-01 修）
  // PostgREST 的錯誤物件**根本沒有 status 這個欄位**，所以 Number(err.status || 0)
  // 一律是 0 —— 那不代表「這次請求沒拿到回應」，只代表「這個物件不長那樣」。
  // 少了 `&& !c` 的話，**任何**經由 .rpc() 回來的錯誤都會被說成「連不上資料庫」，
  // 而資料庫其實好端端地回答了。這不只影響邀請碼，是所有 RPC 共通的。
  //
  // 為什麼 `!c` 分得開 —— 三條路都實測過（2026-09-01）：
  //   auth 網路失敗       status 0        code undefined  → !c 為真，仍判離線 ✓
  //   postgrest 網路失敗  status undefined code ""        → !c 為真，仍判離線 ✓
  //   postgrest P0001     status undefined code "P0001"   → !c 為偽，不再誤判 ✓
  { key: "offline", when: (e, m, s, c) => (s === 0 && !c) || e.name === "TypeError"
      || m.includes("failed to fetch") || m.includes("fetch failed")
      || m.includes("networkerror") || m.includes("load failed") },

  // 密碼太短。**已實測（2026-08-17，probe 情境 4，密碼 "12345"）**：
  //   name "AuthWeakPasswordError"、status 422、code "weak_password"、
  //   message "Password should be at least 6 characters."、rest.reasons ["length"]
  // 比預期好：有一個機器可讀而且穩定的 code，所以主判斷就用 code，不必去讀英文句子。
  // name 是同一次實測到的第二個訊號，留著當備援。
  // 最後那段字串比對只是給舊版 GoTrue 的退路（舊版不一定給 code），不是主判斷 ——
  // 它比較鬆，所以永遠排在 code 後面。
  { key: "shortPw", when: (e, m, s, c) => c === "weak_password" || e.name === "AuthWeakPasswordError"
      || (m.includes("password") && (m.includes("6") || m.includes("short") || m.includes("weak"))) },

  // email 已註冊。**已實測（2026-08-17，第二輪 probe 情境 B）**：
  //   name "AuthApiError"、status 422、code "user_already_exists"、
  //   message "User already registered"、rest.__isAuthError true，而且 data.user 是 null。
  // 跟 weak_password 同一個處理方式：主判斷用機器可讀的 code，字串比對降成舊版 GoTrue
  // 的退路（舊版不一定給 code），所以排在 code 後面。
  // status 是 422，跟「密碼太短」同一個 —— 見檔案上方的碰撞說明，不要用 status 分辨。
  //
  // ★ 下面那條「200 + identities 空陣列」的路徑（在 signUp() 裡，不在這張表上）
  //   **不是死程式碼，不要刪。** 這次量到 4xx，只是因為這個專案的
  //   「防止帳號列舉」(Prevent account enumeration / Confirm email) 目前是**關**的。
  //   那是 Supabase 後台一個開關，任何人任何時候都可以打開；打開之後同一個情況會變成
  //   回 200 加上 data.user.identities === []，一個字的程式都不用改，形狀就翻面了，
  //   而且那條路上根本沒有 error 物件可以看（所以這張表看不到它）。
  //   看到這裡的 422 已實測就把那條當多餘而刪掉的話，設定一被打開，重複註冊會變成
  //   「看起來成功了」——學生以為註冊好了，其實沒有。兩種形狀都要繼續留著。
  { key: "dupEmail", when: (e, m, s, c) => c === "user_already_exists" || c.includes("email_exists")
      || m.includes("already registered") || m.includes("already been registered") || m.includes("user already") },

  // email 格式不對（spec §6.1 第六列，2026-08-17 加）。**已實測**：
  //   name "AuthApiError"、status 400、code "validation_failed"、
  //   message "Unable to validate email address: invalid format"、rest.__isAuthError true
  // 這筆資料是真的量到的，但**是意外量到的**：第一輪 probe 的情境 3 本來要測「重複 email」，
  // 那一格卻是空的，送出去的空字串先被 GoTrue 的 email 格式檢查擋下來，才照出這個形狀。
  // 也就是說：形狀本身可信（真專案、真回應），但它只涵蓋「空字串」這一種格式錯誤，
  // 沒有涵蓋「漏了 @」「多了空白」那些；那些回的**應該**是同一個 code，但沒有量過。
  //
  // 兩個條件都要：code 是機器可讀的主判斷，但 validation_failed 是個比「email 格式」
  // 更大的桶子（GoTrue 用同一個 code 回報別種欄位驗證失敗），所以再用 message 收窄。
  //
  // 位置：排在 dupEmail 後面。當初這樣排是因為重複 email 還沒量過，怕兩者字眼撞在一起；
  // 第二輪已經量到了，兩邊的 code 各自明確且不同（user_already_exists / validation_failed），
  // **確定沒有重疊，順序現在只是歷史，不再承擔任何風險**。維持原樣是因為改順序沒有好處，
  // 而每次動順序都要重新想一遍會不會被誰吃掉。
  //
  // 這條也不會被上面任何一條吃掉：offline 認 status 0（這裡是 400）、
  // shortPw 認 weak_password 或含 password 的訊息（這裡兩者皆非）、
  // dupEmail 認 user_already_exists / email_exists / already registered（都不是）。
  //
  // 完全空白的 email 走不到這裡 —— main.js 在送出前就擋掉了，根本不會發請求。
  // 所以這條實際服務的是「有填、但格式不對」的人，例如 wang@gmail（漏了 .com）。
  { key: "badEmail", when: (e, m, s, c) => c === "validation_failed" && m.includes("validate email") },

  // 登入時 email 或密碼錯。**這是唯一一條還沒實測的規則。**
  // 兩輪 probe 都碰不到它：probe 只打 signUp，這條在 signIn 的路徑上。
  // 所以下面的 code 與字串都還是照 GoTrue 文件寫的，沒有量過（spec §6.1 末段也這樣記著）。
  // 補這一刀的方式不需要再寫一頁工具：brief Step 8 的手動情境裡有「用錯的密碼登入一次」，
  // 做那一步的時候順手把 console 裡的原始錯誤記下來，回來校對這一條。
  { key: "badLogin", when: (e, m, s, c) => c.includes("invalid_credentials")
      || m.includes("invalid login credentials") },

  // 寄信限流。GoTrue 對「同一個 email 短時間內重複要重設信」回
  //   status 429 / code "over_email_send_rate_limit"
  //   message "For security purposes, you can only request this after 51 seconds."
  // （形狀照 GoTrue 文件寫的，**還沒實測** —— 走過一次忘記密碼流程、連按兩下
  //   就會撞到，那時候把 console 裡的原始錯誤記下來回頭校對這一條。）
  // 位置：一定要排在最後那條 serverError 前面。429 不是 5xx，所以其實吃不到，
  // 但下一個人把 serverError 放寬成 s >= 400 的話順序就會開始有意義。
  { key: "tooMany", when: (e, m, s, c) => s === 429 || c.includes("rate_limit")
      || m.includes("only request this after") },

  // 邀請碼：trigger raise 之後 GoTrue 回通用 500「Database error saving new user」。
  // **兩種邀請碼問題都已實測，而且回的東西逐字相同（2026-08-17）**：
  //   第一輪情境 1，無效的碼 "WRONG-CODE" →
  //     name "AuthRetryableFetchError"、status 500、code null、
  //     message "Database error saving new user"、rest.__isAuthError true
  //   第二輪情境 A，已用完的碼（uses_left = 0，送出前確認過）→
  //     **一個字元都不差，跟上面完全一樣。**
  // 也就是說：前端**真的無法分辨**「這組碼不存在」與「這組碼被用完了」。
  // 這就是 spec §6.1 把兩者寫成同一句「這個邀請碼不對，或是已經被用完了」的原因 ——
  // 那是被迫的結果，不是偷懶。想在畫面上分開講這兩件事，需要的是後端多給一個訊號，
  // 不是在這裡多寫一個 if；沒有那個訊號之前，任何「猜哪一種」的程式都是在騙人。
  //
  // 注意 code 是 null，所以能用的訊號只有 status —— 這就是為什麼這條認的是 s >= 500
  // 而不是某個 code。也因為 name 跟「真的連不上」一模一樣，分辨兩者的只有 status，
  // 上面那條 s === 0 一定要排在前面（見該條的註解）。
  // 這條最寬，會吃掉所有排在它後面的東西，所以一定要留在最後。
  // （資料庫層的旁證仍然成立：supabase/rls-test.sql 第 65 條，spec §11-5，
  //   trigger 對兩者丟同一個 P0001。現在它是佐證，不再是唯一的依據。）
  // ⚠ **2026-09-01：這條規則換了意思，不要照舊註解讀它。**
  // 它原本是 `{ key: "invite" }`，因為當時唯一會回 500 的路就是註冊 trigger
  // 檢查邀請碼失敗。階段 5-7 把門搬到 claim_invite 之後，那個前提消失了：
  // 現在 trigger 裡只剩 `insert into profiles`，不可能因為邀請碼而 raise。
  // 也就是說「邀請碼不對」那句從那一刻起就**沒有任何情況是對的**，而它照樣
  // 會蓋住每一個真正的伺服器故障，還會出現在沒有邀請碼欄位的忘記密碼頁上。
  // 上面那幾段講「兩種邀請碼問題實測逐字相同」的註解記錄的是 5-7 之前的世界，
  // 留著是因為那是真的量到的東西（README 第 11 項：歷史不改寫），
  // **但它們已經不再是這條規則的理由**。
  //
  // 邀請碼現在唯一的錯誤路徑是最上面那條 invalid_invite（400 / P0001）。
  // 這條剩下的工作是誠實地說「伺服器出狀況」——最寬，所以留在最後。
  { key: "serverError", when: (e, m, s) => s >= 500 || m.includes("database error") }
];

// 絕對不能把原始錯誤丟給高中生看（spec §6.1）。一律翻譯。
// 把「這個 email 已經有帳號」那一句轉出去。
// **前端要認得出這一種失敗**，才能把人直接帶回登入畫面而不是丟一句話給他
//（2026-09-08）。比對字串是難看的，但比在 main.js 再抄一份那句文案好 ——
// 抄一份的話，改文案的人不會知道有第二個地方在對這句話。
export const MSG_DUP_EMAIL = MSG.dupEmail;

export function authMessage(err) {
  if (!err) return MSG.other;
  const m = String(err.message || "").toLowerCase();
  const c = String(err.code || "").toLowerCase();
  const s = Number(err.status || 0);
  const hit = RULES.find(r => r.when(err, m, s, c));
  // 「邀請碼」那條是 s >= 500，也就是**所有**伺服器錯誤都會落到它 —— 邀請碼真的不對、
  // 邀請碼用完了、資料庫當機、trigger 壞掉，畫面上都是同一句。這是沒辦法的事：
  // GoTrue 對這幾種情況回的東西逐字相同（500 / code null / "Database error saving new user"，
  // 2026-08-17 實測），前端沒有任何訊號可以分辨，spec §6.1 因此讓它們共用一句。
  // 但「使用者看到同一句」不代表「除錯的人也只能看到同一句」。原始錯誤留在 console，
  // 免得下一個人為了知道是哪一種而去讀原始碼（2026-08-17 真的發生過）。
  // console 是給部署／維護的人看的，畫面上永遠不會出現原始錯誤（spec §6.1）。
  // 兩條路都歸到 MSG.invite，但**除錯時該看的東西完全不同**，所以分開印。
  //
  // 2026-09-01：這段原本只為註冊那條路寫的，升級那條路加進來之後它就開始說謊 ——
  // 對著一個 claim_invite 的錯誤印「註冊失敗」、還教人去查 trigger。
  // 更要緊的是它描述的那個模糊性（「這一句同時涵蓋伺服器出狀況」）
  // **在 RPC 這條路上不存在**：invalid_invite 是明確的答案。
  // 前提沒了，話就要跟著改（README 第 11 項）。
  if (hit && hit.key === "invite" && m === "invalid_invite") {
    console.error(
      "升級失敗：claim_invite 回 invalid_invite —— 這組碼不存在，或 uses_left 已經是 0。\n" +
      "**這一句是明確的**，不像註冊那條路那樣同時涵蓋「伺服器出狀況」：\n" +
      "資料庫確實回答了，答案就是「這組碼不能用」。\n" +
      "要確認是哪一種，用跟函式同一套正規化去查：\n" +
      "  select code, uses_left from invite_codes\n" +
      "   where upper(btrim(code)) = upper(btrim('使用者實際輸入的碼'));\n" +
      "直接用 code = '...' 會查不到而誤判。\n" +
      "原始錯誤：",
      { name: err.name, status: err.status, code: err.code, message: err.message });
  } else if (hit && hit.key === "serverError") {
    console.error(
      "伺服器回了 5xx。**這裡不再是邀請碼的問題**（2026-09-01 起）：\n" +
      "註冊 trigger 已經不檢查邀請碼了，它只做 insert into profiles，\n" +
      "所以走到這裡代表資料庫或 GoTrue 真的出了狀況。\n" +
      "去看 Supabase 後台的 Logs（Auth 與 Postgres 兩邊都看），\n" +
      "不要再去查 invite_codes —— 那條線索在這條路上已經不存在。\n" +
      "原始錯誤：",
      { name: err.name, status: err.status, code: err.code, message: err.message });
  }
  return hit ? MSG[hit.key] : MSG.other;
}

// shared/supabase.js 的網址或金鑰填錯、client 根本建不出來時，畫面該顯示哪一句。
// 跟 MSG 放在一起是為了讓文案的真相來源只有一處；沒問題時回空字串，呼叫端不必判斷。
export function configMessage() { return supabase ? "" : MSG.offline; }

// invite 進來之前呼叫端（main.js 讀輸入框的那一行）只做了 trim，而且那個 trim 只是順手。
// 邀請碼的正規化（前後空白、大小寫）全部由資料庫的註冊 trigger 負責，
// 前端不改使用者打進來的值 —— 見 main.js 那一行上面的說明。
export async function signUp(email, pw, invite) {
  if (!supabase) throw new Error(MSG.offline);
  const { data, error } = await supabase.auth.signUp({
    email, password: pw,
    options: { data: { invite: invite } }
  });
  if (error) throw new Error(authMessage(error));
  // 重複 email 的第二種形狀（spec §6.1 有寫）：Supabase 的「防止帳號列舉」設定開啟時，
  // 重複 email 不會回錯誤，而是回一個 identities 為空陣列的 user。
  // 2026-08-17 第二輪 probe 實測本專案走的是 4xx 那條（422 user_already_exists，
  // data.user 為 null），代表那個設定目前是關的 —— 所以下面這段**這次沒有跑到**。
  // **它不是死程式碼，不要刪。** 那是後台一個開關，打開之後形狀就翻面，而且翻面之後
  // 沒有 error 物件可看，沒有這段的話重複註冊會變成「看起來成功了」。
  if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error(MSG.dupEmail);
  }
  return data;
}

export async function signIn(email, pw) {
  if (!supabase) throw new Error(MSG.offline);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: pw });
  if (error) throw new Error(authMessage(error));
  return data;
}

// 登出的時候順手把「我是誰」的分頁快取清掉（見下面 whoAmI）。不清的話下一個在同一個分頁登入的人
// 會先看到上一個人的側欄，直到十分鐘後過期。
export async function signOut() { forgetMe(); if (supabase) await supabase.auth.signOut(); }

/* ---------- 「我是誰」的分頁快取（2026-11-06，後台速度）---------- */
// 登入後每一頁開頁都要先問兩件事才能畫側欄：profiles 那一列（角色、職級、team、名字）
// 與 my_access()（我被派進哪幾個工作區）。改之前每頁都重問、而且兩趟串著問，
// 從台北到 Supabase 一趟約 300 毫秒，所以每一次換頁固定先等 600 毫秒畫面才動。
// 這個答案十秒前在上一頁才剛問過，換頁不該再問一次。
//
// 做法：兩個查詢**同時**發，結果存進 sessionStorage（**只有這個分頁、關掉就沒有**），
// 十分鐘內同一個人開任何一頁直接用。十分鐘是上限不是精準值：職級被 Co-President 改掉的人
// 最慢十分鐘後側欄才會跟著變，而真正的門在資料庫的 RLS，側欄只是畫面。
// 會主動清掉的時候：登出（上面 signOut）、自己在 /settings/ 改了資料（那一頁存完會叫 forgetMe）、
// 換了一個人登入（快取的 key 帶著 user id，對不上就不用）。
//
// 為什麼放在這個檔案而不是每個資料夾各一份：檔頭那段寫的，「我是不是幹部」只該有一個答案來源。
// 四個後台資料夾各自快取的話，四份 TTL 與清除時機一定會漸漸不一樣。
// 這是 shared/ 在 2026-11-06 唯一的改動，shared/ 沒有新檔案。
const ME_KEY = "bt-me";
const ME_TTL = 10 * 60 * 1000;
// profiles 讀的欄位是登入後所有頁面會用到的聯集，每一頁從裡面挑自己要的。
// **不讀 email、不讀任何別人的列**，只讀自己那一列（RLS 本來就只給自己）。
const ME_COLS = "role, board_role, team, name_zh, name_en, tz, avatar, school, grade, newsletter_opt_in, public_profile, public_approved";
function meStore() { try { return typeof sessionStorage !== "undefined" ? sessionStorage : null; } catch (e) { return null; } }
export function forgetMe() { const st = meStore(); if (st) try { st.removeItem(ME_KEY); } catch (e) { /* 隱私模式 */ } }
// 純函式，測試用：快取項對這個人、而且還沒過期才算數。
export function meCacheValid(item, userId, now) {
  return !!item && item.id === userId && typeof item.at === "number" && (now - item.at) >= 0 && (now - item.at) < ME_TTL && !!item.row;
}
export function rememberMe(userId, row, ws, info) {
  const st = meStore(); if (!st) return;
  try { st.setItem(ME_KEY, JSON.stringify({ id: userId, at: Date.now(), row, ws: ws || {}, info: info || {} })); } catch (e) { /* 存不進去就每次問 */ }
}
export function recallMe(userId) {
  const st = meStore(); if (!st) return null;
  try { const item = JSON.parse(st.getItem(ME_KEY) || "null"); return meCacheValid(item, userId, Date.now()) ? item : null; } catch (e) { return null; }
}
// 上一次問到的那一份，**過期了也回**（換了一個人就不回）。只給「這一趟 my_access() 沒問到」的時候墊著用，見 accessFrom()。
export function lastMe(userId) {
  const st = meStore(); if (!st) return null;
  try { const item = JSON.parse(st.getItem(ME_KEY) || "null"); return item && item.id === userId && item.row ? item : null; } catch (e) { return null; }
}
// ── my_access() 沒問到，跟「他什麼都沒被派」是兩回事（2026-12-03）──
// Paul 貼著紀錄的「人」那一頁問「why?」：側欄只剩首頁、需求、Sponsorship（看），頭銜印「President · Sponsorship Team」。
// 原因在這裡：那一趟 my_access() 沒問到（出錯或逾時，supabase 不會丟例外，是回 { data: null, error }），
// 舊的寫法把它當成空的清單，internalRow() 看不到 custom:internal 就把在 Senior 裡的 President 當成一般成員，
// 而且這個答案被存進分頁快取，十分鐘內每一頁的側欄都是縮起來的。門在資料庫，資料沒有多給也沒有少給，壞的是畫面。
// 現在：沒問到就再問一次；還是沒問到，沿用上一次問到的那一份（沒有就是空的），**而且不存**，下一頁會再問。
// accessOk、accessFrom 是純函式，測試在 test/access-cache.test.mjs。
export const accessOk = ac => !!ac && !ac.error && !!ac.data && Array.isArray(ac.data.workspaces);
export function accessFrom(ac, old) {
  if (!accessOk(ac)) return { ok: false, ws: (old && old.ws) || {}, info: (old && old.info) || {} };
  const ws = {}, info = {};
  for (const w of ac.data.workspaces) {
    ws[w.id] = w.level;
    info[w.id] = { kind: w.kind || "", team: w.team || "", title_zh: w.title_zh || "", title_en: w.title_en || "" };
  }
  return { ok: true, ws, info };
}
// 回 { row, ws, info }：row 是 profiles 自己那一列（沒有就是 null），ws 是 { "apps:Curriculum Team": "manage", … }。
// info（2026-11-23）是同一批工作區的 { 種類、哪個 team、中英文名字 }，側欄的「我的工作區」要靠它知道一個專案是哪個 team 的
//（專案的代號是 project:winter-2027，看不出 team）。my_access() 本來就回這幾欄，這裡只是不丟掉。
// fresh = true 跳過快取（/settings/ 這種要改自己資料的頁面用）。my_access() 問到了才寫回快取。
export async function whoAmI(userId, fresh) {
  if (!supabase) throw new Error(MSG.offline);
  if (!fresh) { const c = recallMe(userId); if (c) return { row: c.row, ws: c.ws || {}, info: c.info || {}, cached: true }; }
  // my_access() 叫不到不擋整頁（不丟例外）；沒問到的時候怎麼辦見上面 accessFrom()。
  const askAccess = () => Promise.resolve(supabase.rpc("my_access")).catch(e => ({ data: null, error: e || true }));
  // 兩個查詢照舊同時發（supabase 的查詢要有人等它才會送出去，所以包一層讓它現在就送）。
  const prP = Promise.resolve(supabase.from("profiles").select(ME_COLS).eq("id", userId).maybeSingle());
  let ac = await askAccess();
  if (!accessOk(ac)) ac = await askAccess();
  const pr = await prP;
  if (pr.error) throw pr.error;
  const a = accessFrom(ac, lastMe(userId));
  if (!a.ok) console.warn("my_access() 兩次都沒問到，這一頁沿用上一次的指派，不存進快取。", ac && ac.error);
  const row = internalRow(pr.data, a.ws);
  if (row && a.ok) rememberMe(userId, row, a.ws, a.info);
  return { row: row || null, ws: a.ws, info: a.info, cached: false };
}
// Senior（custom:internal）是唯一的鑰匙。
// 2027-01-24（Paul：「Exactly what I have」）：被放進 Senior 的幹部跟 Co-President 一樣。
// 2027-01-27（Paul：「I am taking all rank out… senior advisers are just gonna get senior workspaces by default」）：
// 職級只是頭銜，不在 Senior 裡的 Co-President、Senior Adviser 什麼都不多。資料庫那一邊是 is_president()、is_senior()
// 只看 Senior（2027-01-27-rank-is-title.sql）；畫面這一邊在這裡把職級換成「權限上的職級」：在 Senior 是 president，
// 不在 Senior 的 Co-President、Senior Adviser 當成 member。每一頁讀 board_role 的地方（側欄、頂欄的「人與權限」、錢、
// 職級才看得到的按鈕）就都跟著，不用一頁一頁改。他真正的職級（頭銜）留在 rank_real。純函式，測試用。
export function internalRow(row, ws) {
  if (!row || row.role !== "cadre") return row;
  const real = row.board_role || "member";
  // 2027-01-28：Senior 要「改」以上才算（「看」是給外人的，跟資料庫的 in_internal() 同一條）。
  if (["edit", "manage"].includes((ws || {})["custom:internal"])) return real === "president" ? row : { ...row, rank_real: real, board_role: "president" };
  if (real === "president" || real === "senior_adviser") return { ...row, rank_real: real, board_role: "member" };
  return row;
}

// Google 登入（規格 §3-4）。Supabase 內建的供應商，前端只有這一顆按鈕。
//
// **email + 密碼那條路保留當備援，不要拿掉**：有人沒有 Google 帳號、有人在中國、
// 有人的 Google 就是登不進去。兩條路並存是規格明寫的。
//
// redirectTo 預設回到「現在這一頁」。這一輪護照與登入頁還在同一個位置，
// 階段 7 有了 /app/ 之後，呼叫端可以傳別的值進來，這個函式不用改。
// **那個網址必須先加進 Supabase 後台的 Redirect URLs**，否則 OAuth 轉回來會被拒。
export async function signInWithGoogle(redirectTo) {
  if (!supabase) throw new Error(MSG.offline);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: redirectTo || (location.origin + location.pathname) }
  });
  // 成功的話瀏覽器已經在跳轉了，下面這行不會執行到。
  if (error) throw new Error(authMessage(error));
}

// 寄出重設密碼信（規格 §3-6）。
//
// **只有 email + 密碼那條路需要這個。** Google 進來的人沒有密碼可以重設 ——
// 他們忘記的是 Google 帳號的密碼，那不歸我們管，畫面上也不該叫他們來這裡。
//
// redirectTo 是使用者點信裡的連結之後會被送到的位址，**必須在 Supabase 後台的
// Redirect URLs 允許清單裡**（我們設的是 https://beyondtaiwannpo.com/**，涵蓋 /reset/）。
//
// 這個函式**不會**告訴呼叫端「這個 email 存不存在」，Supabase 對存在與不存在的
// 信箱回一樣的成功。那是刻意的：不然任何人都能拿它當帳號列舉的工具，
// 一次一個 email 問「這個人是不是 BT 幹部」。呼叫端的文案要跟著這個事實寫 ——
// 講「如果這個信箱有帳號，我們寄了一封信」，不要講「已寄出」。
export async function sendPasswordReset(email, redirectTo) {
  if (!supabase) throw new Error(MSG.offline);
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw new Error(authMessage(error));
}

// 設定新密碼。呼叫這個之前必須已經有 session ——
// 使用者點了信裡的連結、supabase-js 從網址把 recovery token 換成 session 之後才行。
//
// 這個 client 是 implicit flow（實測 flowType === "implicit"），所以 token 走網址的
// hash，detectSessionInUrl 會自己接住並觸發 PASSWORD_RECOVERY 事件。
// **不要在這裡自己解析網址** —— 那是 supabase-js 的工作，自己解會有兩份邏輯。
export async function updatePassword(newPassword) {
  if (!supabase) throw new Error(MSG.offline);
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(authMessage(error));
}

// 角色升級（規格 §3-5）。**前端唯一能改動角色的路徑就是這一個函式**，
// 而它只是呼叫資料庫那支 security definer 的 RPC —— 驗碼、扣碼、升級、
// 建 passports 那一列，全部在資料庫裡一次做完。
//
// **不要在這裡對 code 做任何正規化。** 大小寫與前後空白由資料庫處理
// （claim_invite 兩邊都套 upper(btrim(...))）。2026-08-17 出過事：前端偷偷轉大寫，
// 而資料庫是嚴格比對，管理員建的小寫碼讓所有人都失敗，畫面卻只說「這個邀請碼不對」。
// 病根是「同一件事在兩個地方各做一半」。呼叫端的 .trim() 只是順手，正確性不靠它。
//
// 回傳 'upgraded'（升成幹部）、'upgraded_alumni'（變成校友）、
// 'already_cadre'、'already_alumni'。後兩者不是錯誤，也不會扣掉一組碼。
// **身分由碼決定**（invite_codes.grants），前端說不出自己想變成什麼。
// 使用者手滑連點兩下不該燒掉一組（claim_invite 裡那個 for update 就是為了這個）。
export async function claimInvite(code) {
  if (!supabase) throw new Error(MSG.offline);
  const { data, error } = await supabase.rpc("claim_invite", { p_code: code });
  if (error) throw new Error(authMessage(error));
  return data;
}

// 「查不出是誰」有兩種完全不同的原因，而畫面上該顯示的東西正好相反：
//   沒登入 / session 過期 → 登入頁
//   連不上伺服器           → 休眠頁（spec §8.1）
// getUser() 對這兩種都是回 error 而不是 throw，currentUser() 也都回 null，
// 所以 boot() 光看 null 是分不出來的 —— 分不出來的後果是：資料庫一休眠，
// 所有登入中的人都會看到登入頁，以為自己被登出、資料沒了。
//
// 判斷「是不是連不上」直接借用 RULES 裡 offline 那一條，不另外寫一份 ——
// 那條是實測校準過的（status 0 vs 500 的差別見它的註解），複製一份出來
// 就會有兩個真相來源，而且只有其中一個會被後續的實測更新到。
export function isOfflineError(err) {
  if (!err) return false;
  const r = RULES.find(x => x.key === "offline");
  return !!r.when(err, String(err.message || "").toLowerCase(),
                  Number(err.status || 0), String(err.code || "").toLowerCase());
}

// ★ 2026-09-13：這兩支從 getUser() 換成 getSession()，理由是速度，代價寫在下面。
//
// 五個登入後的頁面開機都是「三趟接力」的網路往返：驗身分 → 查 profiles →
// 載這一頁的資料，每一趟都要等上一趟。實測到 Supabase 一趟熱的約 100 到 240
// 毫秒、第一趟要建連線約 650 毫秒，所以第一趟省下來就是使用者看到的
// 「載入中…」直接短掉一截。
//
// getUser() 為什麼慢：**它沒有走本機的分支**。從我們自己釘住的那份
// vendor/supabase-js.js 讀出來的實作是 `GET ${url}/user`，每次都發。
// getSession() 則是從瀏覽器本機儲存讀出來、在本機檢查形狀，
// **只有在 token 已經過期時才會發一趟網路**去換新的。常見情況是零網路。
//
// ⚠ 換來的代價，下一個維護的人一定要知道：
// getUser() 順便在做「這個帳號現在還有效嗎」的把關（它問的是伺服器）。
// getSession() 只看本機那張票還沒過期，所以**帳號被停用、或 token 被撤銷的人，
// 會帶著一張本機還沒過期的票走進來**，然後第一個資料查詢才被伺服器擋下來。
// 下面那支 sessionGone() 就是為了接住這種人，它不是附帶的小工具 ——
// 少了它，那些人看到的會是「資料庫休眠中」，一個跟真實原因毫無關係的畫面。
//
// ⚠ 安全性上為什麼可以這樣做：這裡拿到的 id 只用來組查詢與顯示。
// 真正的把關是伺服器端的 RLS，它每次都獨立驗那張簽過名的 token。
// 有人去改自己瀏覽器裡存的 id，送出去的還是他本人那張票，
// RLS 看的是票上的身分，所以他只會查到空的，不會查到別人的。
// 換句話說：改本機資料只傷得到自己那一頁，碰不到別人的資料。
export async function currentUserDetailed() {
  if (!supabase) return { user: null, offline: true };
  const { data, error } = await supabase.auth.getSession();
  const session = data && data.session;
  return { user: (session && session.user) || null, offline: isOfflineError(error) };
}

export async function currentUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return (data && data.session && data.session.user) || null;
}

// 「這個錯誤代表那張票已經不能用了」。開機改用 getSession() 之後才需要這支，
// 理由見上面那段。用途只有一個：boot() 的 catch 裡先問這句，是的話回登入頁，
// 不是的話才當成「連不上」。
//
// ★ 形狀是**實測**來的，不是照文件寫的（2026-09-13，正式專案
//   norjaglyaotzewxavmhv，拿三種壞掉的 token 各打一次真的 API）：
//     亂寫的 token      → {"code":"PGRST301", "message":"Expected 3 parts in JWT; got 1"}
//     簽章錯的 token    → {"code":"PGRST301", "message":"No suitable key or wrong key type"}
//     已經過期的 token  → {"code":"PGRST301", "message":"No suitable key or wrong key type"}
//   三種都是 HTTP 401，但 **PostgREST 的錯誤物件沒有 status 欄位**
//   （這正是 test/auth-message.test.mjs 檔頭那個 2026-09-01 事故的病根），
//   所以這裡只能靠 code，不准去讀 status，也不要去比對上面那些英文句子 ——
//   訊息會隨 PostgREST 版本改，code 不會。
//
// 為什麼不順便判 GoTrue 那條路（實測是 error_code "bad_jwt" 與 "validation_failed"）：
// 用不到。session 過期的話 getSession() 自己會去換新的，換不成就回 null session，
// 上面那支直接回 user: null，頁面本來就會導去登入頁。而那兩個形狀我只量到
// **原始的 HTTP 回應**，沒有量過 supabase-js 包成錯誤物件之後長什麼樣 ——
// 沒量過的東西不寫進判斷式，那是這個檔案的規矩。
export function sessionGone(err) {
  if (!err) return false;
  return String(err.code || "").toLowerCase() === "pgrst301";
}
