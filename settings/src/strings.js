// 設定頁 的字典：畫面上每一句中文與英文並排（2026-10-19，登入後頁面的中英切換）。
// 做法與理由見 docs/2026-10-19-後台中英切換.md，怎麼加一句見 README「登入後頁面的中英切換」。
//
// **每一個登入後的資料夾各有一支 strings.js**，不互相 import（跟 esc() 同一條規矩）。
// COMMON 那一段六份一模一樣（test/lang.test.mjs 逐字比對），MINE 是這一頁自己的。機制那一段跟後台四份也一樣。
//
// 規矩：
//   - 鍵是英文、用點分段（畫面.用途）。中文與英文寫在同一行，加一句不用讀程式。
//   - 鍵以 err. 開頭的是「沒做成」的訊息。
//   - 帶數字用 {n}；英文單複數用 {n:form|forms}（1 的時候取前面，其他取後面）。中文沒有單複數，照常寫。
//   - 值裡面可以有 HTML（<b>、<a>），跟原本寫在樣板裡一樣。**使用者填的字要先 esc() 再餵進 {}**。

export const COMMON = {
  "loading":          { zh: "載入中…", en: "Loading…" },
  "common.save":      { zh: "儲存", en: "Save" },
  "common.saving":    { zh: "存檔中…", en: "Saving…" },
  "common.cancel":    { zh: "取消", en: "Cancel" },
  "common.retry":     { zh: "再試一次", en: "Try again" },
  "common.signout":   { zh: "登出", en: "Sign out" },
  "common.noName":    { zh: "（沒有名字）", en: "(no name)" },
  "common.back":      { zh: "回入口", en: "Back to the entrance" },
  "lang.label":       { zh: "語言", en: "Language" },
  "punct.list":       { zh: "、", en: ", " },
  // 版本提示與自動儲存（2026-11-06）。九份 strings.js 的 COMMON 要一模一樣（test/lang.test.mjs、test/admin-hub.test.mjs 逐字比對）。
  "ver.newer":        { zh: "網站有新版本了，重新整理一下就會換成新的。", en: "A newer version is live. Reload to get it." },
  "ver.reload":       { zh: "重新整理", en: "Reload" },
  "ver.tag":          { zh: "更新", en: "Update" },
  "auto.saving":      { zh: "存檔中…", en: "Saving…" },
  "auto.saved":       { zh: "存好了", en: "Saved" },
  "auto.failed":      { zh: "沒存進去，剛打的字還在，再試一次。", en: "Not saved. What you typed is still here; try again." },
};

export const MINE = {
  // 年級。值存在資料庫裡是中文（高一、高二…），畫面上英文只是顯示，存的還是中文。
  "grade.高一":       { zh: "高一", en: "Grade 10" },
  "grade.高二":       { zh: "高二", en: "Grade 11" },
  "grade.高三":       { zh: "高三", en: "Grade 12" },
  "grade.已畢業":     { zh: "已畢業", en: "Graduated" },
  "grade.其他":       { zh: "其他", en: "Other" },
  // 所屬 team
  "team.legend":      { zh: "所屬 team", en: "Team" },
  "team.none":        { zh: "（還沒有）", en: "(none yet)" },
  "team.labelNote":   { zh: "只是標籤：時間看板篩選、團隊頁分組用，不決定你在後台管得到什麼。後台的權限由 Co-President 在工作區那一頁派。", en: "A label only: for the availability filter and team page grouping. It does not decide what you can reach in the admin; Co-Presidents assign that under Workspaces." },
  "team.legendMulti": { zh: "所屬 team（可以選好幾個）", en: "Teams (pick as many as apply)" },
  "team.original":    { zh: "（原本填的）", en: " (as previously entered)" },
  // 設定頁
  "s.title":          { zh: "設定", en: "Settings" },
  "s.school":         { zh: "就讀學校", en: "School" },
  "s.schoolPh":       { zh: "打兩個字就會跳出來", en: "Type two characters to see suggestions" },
  "s.grade":          { zh: "年級", en: "Grade" },
  "s.pick":           { zh: "請選擇", en: "Choose" },
  "s.newsletter":     { zh: "我願意收 BT 的活動通知與資源更新。每一封都有取消訂閱的連結。", en: "I would like BT's event notices and resource updates. Every email has an unsubscribe link." },
  // 2026-11-06 自動儲存：整頁的「存起來」鈕拿掉了，改成每一格改了就存。
  // 時區（2026-11-08 從看板搬過來）。
  "tz.title":         { zh: "時區", en: "Time zone" },
  "tz.current":       { zh: "你在：{tz}", en: "You are in: {tz}" },
  "tz.unset":         { zh: "還沒設定。沒有時區，時間看板沒辦法用。", en: "Not set yet. The availability board needs it." },
  "tz.set":           { zh: "設定", en: "Set" },
  "tz.change":        { zh: "改", en: "Change" },
  "tz.cancel":        { zh: "不改了", en: "Keep it" },
  "tz.note":          { zh: "時間看板上你填的時段、會議信裡的時間，都照這個時區。搬家的話記得回來改，改完你所有的時段都會照新的時區重新解讀。", en: "Your availability slots and the times in meeting emails follow this time zone. If you move, come back and change it. All your slots are then read in the new zone." },
  "tz.guess":         { zh: "看起來你在 <b>{place}</b>。", en: "It looks like you are in <b>{place}</b>." },
  "tz.here":          { zh: "就是這裡", en: "That is right" },
  "tz.search":        { zh: "搜尋城市（中英文都可以）", en: "Search for a city (Chinese or English)" },
  "tz.searchPh":      { zh: "密西根、Ann Arbor、台北…", en: "Michigan, Ann Arbor, Taipei…" },
  "tz.none":          { zh: "找不到「{q}」。換個講法試試，例如打州名或最近的大城市。", en: "Nothing found for \"{q}\". Try another wording, such as the state or the nearest big city." },
  "tz.saved":         { zh: "時區存好了：{tz}。", en: "Time zone saved: {tz}." },
  "tz.fail":          { zh: "時區沒存進去：", en: "Could not save the time zone: " },
  "s.internPassport": { zh: "實習護照", en: "Intern passport" },
  "s.goIntern":       { zh: "去實習護照", en: "Go to intern passport" },
  "s.myProfile":      { zh: "我的檔案", en: "My profile" },
  "s.profileNote": { zh: "名字、大頭照、聯絡方式、學校、工作，還有你同意的事，都在「我的檔案」改。", en: "Your name, photo, contact details, schools, work and consent are all on My profile." },
  "s.goProfile": { zh: "去我的檔案", en: "Open My profile" },
  "s.applyData": { zh: "報名用的資料", en: "Details for applications" },
  "s.applyNote": { zh: "報名 BT 的計畫與活動時會用到。", en: "BT uses these when you apply to a program or event." },
  "s.teamPage": { zh: "團隊頁", en: "Team page" },
  "s.leave":          { zh: "要離開 BT 的話，帳號的處理是換屆交接的一部分，\n             寄信到 <a href=\"mailto:main@beyondtaiwannpo.com\">main@beyondtaiwannpo.com</a>。", en: "If you are leaving BT, your account is handled as part of the handover. Email <a href=\"mailto:main@beyondtaiwannpo.com\">main@beyondtaiwannpo.com</a>." },
  "s.delete":         { zh: "刪除我的帳號與所有資料", en: "Delete my account and all my data" },
  // 大頭照
  "av.cadre": { zh: "你在「我的檔案」放的照片會出現在<b>全體幹部看得到的進度牆</b>，也會跟你的名字、team 一起放上<b>任何人都看得到的<a href=\"../team/\">公開團隊頁</a></b>，那一頁會被搜尋引擎收錄。<br>不想出現在公開的頁面上，跟 Co-President 說一聲就好。", en: "The photo on My profile appears on the <b>progress wall all cadres can see</b>, and with your name and team on the <b><a href=\"../team/\">public team page</a>, which anyone can see</b> and search engines index.<br>If you would rather not be on the public page, tell a Co-President." },
  "av.titleIs":       { zh: "團隊頁上會印：{title}。要改請找 Co-President。", en: "The team page will show: {title}. Ask a Co-President to change it." },
  "av.leadOnly":     { zh: "President 與 Senior Adviser 不列在公開的團隊頁上。你另外有一個 team 裡的職位，才會出現在那個 team 底下。", en: "President and Senior Adviser roles are not listed on the public team page. You appear there only if you also hold a role on one of the teams." },
  "av.noTitle":       { zh: "這一屆還沒有你的職位，團隊頁上不會出現。請 Co-President 到後台的幹部名單填。", en: "You have no position this term yet, so you will not appear on the team page. Ask a Co-President to set it under Roster in the admin." },
  "av.approved":     { zh: "已經在公開的團隊頁上了。", en: "You are on the public team page." },
  "av.pending":       { zh: "還要等 Co-President 核可才會真的出現在公開頁面上。", en: "A Co-President has to approve it before it actually appears on the public page." },
  // 校友登入後的歡迎卡（2026-11-07，Paul 拍板的第四件）。校友看得到，按掉就記在帳號上。
  "w.title":          { zh: "歡迎回來", en: "Welcome back" },
  "w.lede":           { zh: "你在這個網站上是 BT 的校友：你那幾屆的職位已經記在名單上，這裡是你自己的一頁。有兩件事可以做：", en: "On this site you are a BT alumnus: your positions from your terms are already on the roster, and this page is yours. Two things you can do:" },
  "w.events":         { zh: "<b>看看最近開放的活動</b>，在<a href=\"../events/\">活動頁</a>。想回來講一場、帶一組，從那裡報名。", en: "<b>See what is coming up</b> on the <a href=\"../events/\">events page</a>. If you want to come back to speak or mentor, sign up there." },
  "w.contact": { zh: "<b>把聯絡方式保持最新</b>：名字、照片、聯絡方式都在<a href=\"../profile/\">我的檔案</a>。", en: "<b>Keep your details current.</b> Your name, photo and contact details are on <a href=\"../profile/\">My profile</a>." },
  "w.dismiss":        { zh: "知道了，收起來", en: "Got it, hide this" },
  "w.dismissFail":    { zh: "收不起來，等一下再試。", en: "Could not hide it. Try again in a moment." },
  // 刪除帳號
  "del.title":        { zh: "刪除帳號", en: "Delete account" },
  "del.sub":          { zh: "這個動作沒有辦法復原。", en: "This cannot be undone." },
  "del.what":         { zh: "刪掉的東西包括：你的姓名、學校、年級、訂閱設定，\n      以及你送出過的每一份申請與裡面的答案。", en: "This deletes your name, school, grade, subscription setting, and every application you submitted with its answers." },
  "del.mail":         { zh: "已經寄給你的信不會消失，那些在你自己的信箱裡。\n      如果你已經報名了某一場活動，刪掉帳號等於退出那一場。", en: "Emails already sent to you stay in your own inbox. If you signed up for an event, deleting your account withdraws you from it." },
  "del.type":         { zh: "確定的話，在下面打「刪除」兩個字", en: "To confirm, type delete below" },
  "del.typePh":       { zh: "刪除", en: "delete" },
  "del.deleting":     { zh: "刪除中…", en: "Deleting…" },
  "del.do":           { zh: "永久刪除我的帳號", en: "Permanently delete my account" },
  "del.no":           { zh: "先不要", en: "Not now" },
  // 存檔失敗、連不上
  "err.save":         { zh: "存不起來：{why}", en: "Could not save: {why}" },
  "down.title":       { zh: "資料庫休眠中", en: "Database is asleep" },
  "down.lede":        { zh: "現在連不上資料庫。請寄信到 main@beyondtaiwannpo.com 請人恢復。", en: "We cannot reach the database right now. Email main@beyondtaiwannpo.com to have it woken up." },
  // main.js
  "m.pendingTeam":    { zh: "公開那一項還要等 Co-President 核可才會出現。", en: "The public team page entry still needs a Co-President's approval." },
  "m.saved":          { zh: "存好了。{notes}", en: "Saved. {notes}" },
  "m.two": { zh: "學校與年級兩個都要填。", en: "Fill in both school and grade." },
  "punct.sent":       { zh: "", en: " " },
  "m.typeDelete":     { zh: "要在那一格打「刪除」兩個字才會執行。", en: "Type delete in that box to proceed." },
  "m.delFail":        { zh: "刪不掉：", en: "Could not delete: " },
  "m.filesLeft":      { zh: "還有 {n} 個你傳過的檔沒刪掉，所以帳號先不刪。請再按一次，還是不行就寫信到 main@beyondtaiwannpo.com。",
                        en: "{n} {n:file|files} you uploaded could not be deleted, so your account has not been deleted yet. Please try again, or write to main@beyondtaiwannpo.com if it still does not work." },
};

export const STRINGS = { ...COMMON, ...MINE };

// ── 下面是機制，四份一模一樣（test/admin-hub.test.mjs 逐字比對）。加句子不用動這裡。 ──
export const LANGS = ["zh", "en"];
export const STORE_KEY = "bt-lang";
let cur = "en";
export function lang() { return cur; }
export function setLang(l) { cur = l === "zh" ? "zh" : "en"; return cur; }

// 開頁時決定語言：網址 ?lang= 先（選擇要跟著人走），再 localStorage（上次選的），都沒有就英文（Paul 2026-10-19）。
// 純函式：search 是 location.search，stored 是 localStorage 裡存的值（讀不到就傳 null）。
export function pickLang(search, stored) {
  const q = new URLSearchParams(search || "").get("lang");
  if (LANGS.includes(q)) return q;
  if (LANGS.includes(stored)) return stored;
  return "en";
}

// 一條連結帶上 ?lang=，放在 # 前面。已經有 ?lang= 的不重複加。
export function withLang(href) {
  const s = String(href || "");
  if (/[?&]lang=/.test(s)) return s;
  const i = s.indexOf("#");
  const base = i < 0 ? s : s.slice(0, i);
  const hash = i < 0 ? "" : s.slice(i);
  return base + (base.includes("?") ? "&" : "?") + "lang=" + cur + hash;
}

// T("鍵") 或 T({ zh, en })，第二個參數是 {n} 這一類要代進去的值。
// 鍵不存在就回鍵本身：畫面上會看到 "forms.title" 這種字，一眼就抓得到漏翻，不會安靜地空白。
export function T(key, vars) {
  const row = typeof key === "object" && key ? key : STRINGS[key];
  if (!row) return String(key);
  let s = row[cur] != null ? row[cur] : (row.en != null ? row.en : row.zh);
  if (vars) {
    s = String(s).replace(/\{(\w+)(?::([^|}]*)\|([^}]*))?\}/g, (_, k, one, many) => {
      const v = vars[k];
      if (one !== undefined) return Number(v) === 1 ? one : many;
      return v == null ? "" : String(v);
    });
  }
  return s;
}

// 訊息是不是「沒做成」那一種：含有任何一句 err. 開頭的句子（中文或英文都算）。
// msgKind() 靠這個決定畫綠的還是橘的。加一句新的錯誤訊息，鍵取 err. 開頭就自動是橘的。
const ERRS = Object.keys(STRINGS).filter(k => k.startsWith("err.")).flatMap(k => [STRINGS[k].zh, STRINGS[k].en]).filter(Boolean);
export function isErr(msg) {
  const s = String(msg || "");
  return ERRS.some(e => s.includes(e));
}
