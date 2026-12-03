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
  "auto.hint":        { zh: "改了就存", en: "saves as you change it" },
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
  // 我的故事還缺什麼、狀態一句話
  "story.btRole":     { zh: "在 BT 做過什麼", en: "what you did in BT" },
  "story.school":     { zh: "高中", en: "high school" },
  "story.county":     { zh: "縣市", en: "county" },
  "story.city":       { zh: "現在的城市", en: "current city" },
  "story.country":    { zh: "國家", en: "country" },
  "story.place":      { zh: "學校或公司", en: "school or company" },
  "story.quote":      { zh: "一句話", en: "the line" },
  "story.note":       { zh: "介紹", en: "the intro" },
  "story.st.private": { zh: "還沒填齊，所以這一段只有你自己看得到。填齊了就會送去等 Co-President 核可。", en: "Not complete yet, so only you can see this part. Once it is complete it goes to a Co-President for approval." },
  "story.st.pending": { zh: "已經送出，等 Co-President 核可才會出現在公開的校友頁上。", en: "Submitted. It appears on the public alumni page once a Co-President approves it." },
  "story.st.live":    { zh: "已經在公開的校友頁上了。改了那一句話或介紹，會自動下架等重新核可。", en: "It is on the public alumni page. If you edit the line or the intro it is taken down until approved again." },
  // 設定頁
  "s.title":          { zh: "設定", en: "Settings" },
  "s.me":             { zh: "我的資料", en: "My details" },
  "s.nameZh":         { zh: "中文姓名", en: "Chinese name" },
  "s.nameEn":         { zh: "英文姓名", en: "English name" },
  "s.name":           { zh: "你的名字", en: "Your name" },
  "s.school":         { zh: "就讀學校", en: "School" },
  "s.schoolPh":       { zh: "打兩個字就會跳出來", en: "Type two characters to see suggestions" },
  "s.grade":          { zh: "年級", en: "Grade" },
  "s.pick":           { zh: "請選擇", en: "Choose" },
  "s.newsletter":     { zh: "我願意收 BT 的活動通知與資源更新。每一封都有取消訂閱的連結。", en: "I would like BT's event notices and resource updates. Every email has an unsubscribe link." },
  // 2026-11-06 自動儲存：整頁的「存起來」鈕拿掉了，改成每一格改了就存。
  "s.autoNote":       { zh: "改了哪一格就存哪一格，不用再按儲存。", en: "Each field saves as you change it. There is no Save button." },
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
  "s.internNote":     { zh: "這一期的任務、章、心得與照片都在實習護照裡面。", en: "This term's tasks, stamps, notes and photos are in the intern passport." },
  "s.goIntern":       { zh: "去實習護照", en: "Go to intern passport" },
  "s.myProfile":      { zh: "我的檔案", en: "My profile" },
  "s.myProfileNote":  { zh: "你的介紹、學歷、工作、故事，還有 BT 可以拿去做什麼，都在這一份裡面。改了就存，BT 看到的是同一份。", en: "Your intro, education, work, story, and what BT may do with them are all in one place. Changes save there, and BT sees the same profile." },
  "mp.note":         { zh: "這幾格跟 BT 紀錄裡你那一頁是同一份，改了就存，管紀錄的幹部看到的就是這裡寫的。你填的 BT 可以公開，例如你當講者的那一場活動頁上會印職稱與單位。不想公開的就不要填。", en: "These are the same fields as your page in BT Records. They save as you change them, and the cadres who keep the records see what you write here. BT may show what you fill in, for example your title and organisation on the page of an event you speak at. Leave out anything you would rather keep private." },
  "mp.jobTitle":     { zh: "職稱，或你現在在念什麼", en: "Title, or what you study" },
  "mp.jobOrg":       { zh: "公司、學校或單位", en: "Company, school or organisation" },
  "mp.field":        { zh: "專長領域", en: "Field" },
  "mp.city":         { zh: "現在住的城市", en: "City you live in" },
  "mp.country":      { zh: "國家", en: "Country" },
  "mp.bio":          { zh: "簡短的自我介紹", en: "Short bio" },
  "mp.speak":        { zh: "我願意在 BT 的活動分享", en: "I am open to speaking at a BT event" },
  "mp.mentor":       { zh: "我願意當學生的 mentor", en: "I am open to mentoring a student" },
  "mp.offerNote":    { zh: "勾了只代表你有意願。BT 會先問過你，才會安排。", en: "Ticking only says you are open to it. BT will ask you before arranging anything." },
  "mp.tooLong":      { zh: "有一格寫太長了，刪短一點再試。", en: "One of the boxes is too long. Shorten it and try again." },
  "s.goProfile":      { zh: "去我的檔案", en: "Go to my profile" },
  "s.leave":          { zh: "要離開 BT 的話，帳號的處理是換屆交接的一部分，\n             寄信到 <a href=\"mailto:main@beyondtaiwannpo.com\">main@beyondtaiwannpo.com</a>。", en: "If you are leaving BT, your account is handled as part of the handover. Email <a href=\"mailto:main@beyondtaiwannpo.com\">main@beyondtaiwannpo.com</a>." },
  "s.delete":         { zh: "刪除我的帳號與所有資料", en: "Delete my account and all my data" },
  // 大頭照
  "av.title":         { zh: "大頭照", en: "Avatar" },
  "av.change":        { zh: "換一張大頭照", en: "Change avatar" },
  "av.upload":        { zh: "點這裡<br>上傳", en: "Tap to<br>upload" },
  "av.intern":        { zh: "這張照片會出現在<b>實習生進度牆</b>上，Internship team 的幹部與同一期的 intern 看得到。<br>\n        不會出現在任何對外的頁面上。不上傳也沒有關係。", en: "This photo appears on the <b>intern progress wall</b>, visible to Internship team cadres and interns in the same term.<br>It never appears on a public page. You do not have to upload one." },
  "av.alumni":        { zh: "這張照片會跟著你下面那段故事一起出現在<b>任何人都看得到的\n        <a href=\"../alumni/\">公開校友頁</a></b>上，<b>故事被核可之後</b>才會出現。<br>\n        不上傳也沒有關係，那一頁會改用你名字的第一個字。", en: "This photo appears with your story below on the <b><a href=\"../alumni/\">public alumni page</a>, which anyone can see</b>, <b>once the story is approved</b>.<br>You do not have to upload one. The page uses the first letter of your name instead." },
  "av.titleCadre":    { zh: "大頭照與公開", en: "Avatar and public page" },
  "av.cadre":        { zh: "這張照片會出現在<b>全體幹部看得到的進度牆</b>上，也會跟你的名字、team 一起放上<b>任何人都看得到的<a href=\"../team/\">公開團隊頁</a></b>，那一頁會被搜尋引擎收錄。<br>不想出現在公開的頁面上，跟 Co-President 說一聲就好。", en: "This photo appears on the <b>progress wall all cadres can see</b>, and with your name and team on the <b><a href=\"../team/\">public team page</a>, which anyone can see</b> and search engines index.<br>If you would rather not be on the public page, tell a Co-President." },
  "av.titleIs":       { zh: "團隊頁上會印：{title}。要改請找 Co-President。", en: "The team page will show: {title}. Ask a Co-President to change it." },
  "av.noTitle":       { zh: "這一屆還沒有你的職位，團隊頁上不會出現。請 Co-President 到後台的幹部名單填。", en: "You have no position this term yet, so you will not appear on the team page. Ask a Co-President to set it under Roster in the admin." },
  "av.approved":     { zh: "已經在公開的團隊頁上了。", en: "You are on the public team page." },
  "av.pending":       { zh: "還要等 Co-President 核可才會真的出現在公開頁面上。", en: "A Co-President has to approve it before it actually appears on the public page." },
  // 創辦人（2026-11-24，supabase/migrations/2027-01-04-founders.sql）：Co-President 標了的人才看得到這一段。
  "fd.title":         { zh: "創辦人", en: "Founder" },
  "fd.note":         { zh: "Co-President 把你標成 BT 的創辦人。你的名字與大頭照會以創辦人的身分放上<a href=\"../team/#leadership\">公開的團隊頁</a>，那一頁任何人都看得到，也會被搜尋引擎收錄。不想出現，跟 Co-President 說一聲就好。", en: "A Co-President marked you as a BT founder. Your name and avatar go on the <a href=\"../team/#leadership\">public team page</a> as a Founder. Anyone can see that page and search engines index it. If you would rather not appear, tell a Co-President." },
  "fd.on":           { zh: "已經在公開的團隊頁上了。", en: "You are on the public team page as a Founder." },
  "fd.next":         { zh: "下一次你在設定頁改資料或換大頭照之後就會出現。", en: "You appear after the next time you change your details or avatar in Settings." },
  "fd.failed":        { zh: "沒存進去，再試一次。", en: "Not saved. Please try again." },
  // 我的故事
  "st.title":         { zh: "我的故事", en: "My story" },
  "st.pageSub":      { zh: "你在 BT 的故事、你現在在哪。故事填齊就是願意公開。去向誰看得到，每一筆自己選。", en: "Your BT story and where you are now. A complete story is one you are happy to make public. For each outcome, you choose who can see it." },
  "st.lede":         { zh: "填齊、Co-President 核可之後，\n      你會出現在<a href=\"../alumni/\">公開的校友頁</a>那張航線圖上：\n      從你的高中飛到你現在的城市。", en: "Once you fill this in and a Co-President approves it, you appear on the <a href=\"../alumni/\">public alumni page</a> route map: a flight from your high school to the city you are in now." },
  "st.publicNote":   { zh: "這一段填齊之後，你的<b>名字、大頭照、在 BT 做過什麼、高中、現在的城市與學校、上面那一句話與介紹</b>會放上<a href=\"../alumni/\">公開的校友頁</a>與 BT 島，Co-President 核可之後才會出現。那一頁任何人都看得到，也會被搜尋引擎收錄。要拿下來，把上面那一句話清空就好。", en: "Once this part is complete, your <b>name, avatar, what you did in BT, high school, current city and school, the line and the intro above</b> go on the <a href=\"../alumni/\">public alumni page</a> and BT Island after a Co-President approves it. Anyone can see that page and search engines index it. To take it down, clear the line above." },
  "st.name":          { zh: "公開顯示的名字", en: "Name shown publicly" },
  "st.nameNote":      { zh: "想遮字就寫成「張 O 睿」。空著的話用你上面填的姓名。", en: "To mask a character write it like \"張 O 睿\". Leave it blank to use the name above." },
  "st.btRole":        { zh: "你在 BT 做過什麼", en: "What you did in BT" },
  "st.btRole.cadre":  { zh: "幹部", en: "Organiser (cadre)" },
  "st.btRole.speaker":{ zh: "講者", en: "Speaker" },
  "st.btRole.mentor": { zh: "Mentor", en: "Mentor" },
  "st.btRole.intern": { zh: "實習生", en: "Intern" },
  "st.btRole.ambassador": { zh: "校園大使", en: "Campus ambassador" },
  "st.btRole.student":{ zh: "學員", en: "Student" },
  "st.btTeam":        { zh: "跟哪一個 team 最有關", en: "Closest team" },
  "st.btTeamAny":     { zh: "沒有特定的 team", en: "No particular team" },
  "st.btNote":        { zh: "BT 島（/island/）上，校友從機場走去他以前的那座島：講者去 Curriculum、mentor 去 Mentorship、實習生去 Internship。選了 team 就照你選的走。", en: "On BT Island (/island/) alumni walk from the airport to the team they were part of: speakers to Curriculum, mentors to Mentorship, interns to Internship. Pick a team to choose where you walk." },
  "st.school":        { zh: "高中", en: "High school" },
  "st.county":        { zh: "高中在哪個縣市", en: "County of the high school" },
  "st.countyNote":    { zh: "選了高中之後這一格會自己跳出來。\n      新北的高中選「台北」，圖上的起飛點畫在台北。\n      高中在澎湖、金門、馬祖的話先寫信給我們，那三個地方還不在圖上。", en: "This fills itself in after you pick a high school. For a school in New Taipei choose Taipei. The take-off point is drawn in Taipei. If your school was in Penghu, Kinmen or Matsu, email us first. Those are not on the map yet." },
  "st.city":          { zh: "現在的城市", en: "Current city" },
  "st.country":       { zh: "國家", en: "Country" },
  "st.countryPh":     { zh: "加拿大", en: "Canada" },
  "st.place":         { zh: "現在念哪間學校或在哪裡工作", en: "Where you study or work now" },
  "st.quote":         { zh: "你自己的一句話", en: "A line of your own" },
  "st.quotePh":       { zh: "現在換我回去講。台下坐的就是三年前的我。", en: "Now it is my turn to go back and speak. The students in the room are me three years ago." },
  "st.quoteNote":     { zh: "這一句在那一頁上用手寫體排出來，是整頁最重要的地方。", en: "This line is set in handwriting on that page. It is the most important part." },
  "st.note":          { zh: "一段介紹", en: "A short intro" },
  "st.notePh":        { zh: "兩三句：從哪裡出發、現在在做什麼。", en: "Two or three sentences: where you started, what you are doing now." },
  "st.en":            { zh: "英文版（選填）", en: "English version (optional)" },
  "st.enNote":        { zh: "那一頁有中英切換。沒填的話英文版就顯示中文這一份，畫面不會壞。", en: "That page has a Chinese/English switch. If you leave this blank the English version shows the Chinese text. Nothing breaks." },
  "st.schoolEn":      { zh: "高中（英文）", en: "High school (English)" },
  "st.countryEn":     { zh: "國家（英文）", en: "Country (English)" },
  "st.quoteEn":       { zh: "那一句話（英文）", en: "The line (English)" },
  "st.noteEn":        { zh: "介紹（英文）", en: "Intro (English)" },
  // 我的去向（2026-11-08，BT Records 計畫 Phase 4）：幹部與校友自己填現在在哪，存進 rc_outcomes，source 一律 self。
  "o.title":          { zh: "我的去向", en: "Where I am now" },
  "o.lede":           { zh: "BT 想知道走過這條路的人後來去了哪裡：念哪間學校、在哪個國家、做什麼。一年一筆就好，改了就存。\n      誰看得到由你決定：預設只有 BT 內部管紀錄的人看得到，對外只用五人以上的總數、不用名字，除非你勾「可以連名字公開」。", en: "BT wants to know where people who walked this road ended up: which school, which country, what you do. One entry per year is enough; each field saves as you change it.\n      You decide who sees it. By default only BT's records keepers can; publicly BT only uses totals of five or more, never names, unless you choose \"may be public with my name\"." },
  "o.kind":           { zh: "狀態", en: "Status" },
  "o.year":           { zh: "哪一年", en: "Year" },
  "o.institution":    { zh: "學校或公司", en: "School or employer" },
  "o.country":        { zh: "國家", en: "Country" },
  "o.major":          { zh: "科系或領域", en: "Major or field" },
  "o.note":           { zh: "想補一句", en: "Anything to add" },
  "o.visibility":     { zh: "誰看得到", en: "Who can see it" },
  "o.add":            { zh: "加一筆", en: "Add an entry" },
  "o.remove":         { zh: "刪掉這一筆", en: "Remove this entry" },
  "o.removeAsk":      { zh: "把這一筆去向刪掉？不能復原。", en: "Remove this entry? This cannot be undone." },
  "o.empty":          { zh: "還沒有填。按「加一筆」開始。", en: "Nothing here yet. Press \"Add an entry\" to start." },
  "o.byOthers":       { zh: "（這一筆是 Mentorship 幫你記的，你可以改或刪）", en: "(Mentorship recorded this one for you; you can edit or remove it)" },
  "o.addFail":        { zh: "加不了：", en: "Could not add: " },
  "o.removeFail":     { zh: "刪不掉：", en: "Could not remove: " },
  "okind.applied":    { zh: "申請中", en: "Applying" },
  "okind.admitted":   { zh: "錄取了", en: "Admitted" },
  "okind.enrolled":   { zh: "就讀中", en: "Enrolled" },
  "okind.transferred": { zh: "轉學了", en: "Transferred" },
  "okind.graduated":  { zh: "畢業了", en: "Graduated" },
  "okind.working":    { zh: "工作中", en: "Working" },
  "okind.gap":        { zh: "Gap year", en: "Gap year" },
  "okind.other":      { zh: "其他", en: "Other" },
  "ovis.private":     { zh: "只有我自己", en: "Only me" },
  "ovis.internal":    { zh: "BT 內部管紀錄的人", en: "BT's records keepers" },
  "ovis.aggregate":   { zh: "可以算進對外的總數（不出現名字）", en: "May count in public totals (no name)" },
  "ovis.public":      { zh: "可以連名字公開", en: "May be public with my name" },
  // 校友登入後的歡迎卡（2026-11-07，Paul 拍板的第四件）。故事還沒填或還沒勾同意的校友看得到，按掉就記在帳號上。
  "w.title":          { zh: "歡迎回來", en: "Welcome back" },
  "w.lede":           { zh: "你在這個網站上是 BT 的校友：你那幾屆的職位已經記在名單上，這裡是你自己的一頁。有三件事可以做：", en: "On this site you are a BT alumnus: your positions from your terms are already on the roster, and this page is yours. Three things you can do:" },
  "w.story":         { zh: "<b>寫下你的故事</b>，填齊、Co-President 核可之後，你會出現在<a href=\"../alumni/\">公開的校友頁</a>那張航線圖上。在<a href=\"#story\">我的故事</a>那一頁。", en: "<b>Write your story.</b> Once it is complete and a Co-President approves it, you appear on the route map of the <a href=\"../alumni/\">public alumni page</a>. It is on the <a href=\"#story\">My story</a> page." },
  "w.events":         { zh: "<b>看看最近開放的活動</b>，在<a href=\"../events/\">活動頁</a>。想回來講一場、帶一組，從那裡報名。", en: "<b>See what is coming up</b> on the <a href=\"../events/\">events page</a>. If you want to come back to speak or mentor, sign up there." },
  "w.contact":        { zh: "<b>把聯絡方式保持最新</b>：上面的名字、大頭照，還有你登入用的 email。我們只會用它寄活動通知。", en: "<b>Keep your details current</b>: your name and avatar above, and the email you sign in with. We only use it for event notices." },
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
  "sf.half":          { zh: "你的資料存起來了，但「我的故事」那一段沒有存進去：{why}。再改一下那一段就會再存一次。", en: "Your details were saved, but the \"My story\" part was not: {why}. Edit that part again and it will retry." },
  "err.save":         { zh: "存不起來：{why}", en: "Could not save: {why}" },
  "down.title":       { zh: "資料庫休眠中", en: "Database is asleep" },
  "down.lede":        { zh: "現在連不上資料庫。請寄信到 main@beyondtaiwannpo.com 請人恢復。", en: "We cannot reach the database right now. Email main@beyondtaiwannpo.com to have it woken up." },
  // main.js
  "m.avatarConfirm":  { zh: "你的大頭照會出現在全體進度牆上，其他 BT 幹部看得到{extra}。要繼續上傳嗎？", en: "Your avatar appears on the progress wall where other BT cadres can see it{extra}. Continue uploading?" },
  "m.avatarExtra":   { zh: "，也會放上任何人都看得到的公開團隊頁", en: ", and on the public team page anyone can see" },
  "m.imgFail":        { zh: "這張圖讀不到，換一張試試。", en: "Could not read this image. Try another one." },
  "m.avatarOk":       { zh: "換好了。", en: "Changed." },
  "m.avatarFail":     { zh: "大頭照沒有存起來：", en: "The avatar was not saved: " },
  "m.three":          { zh: "姓名、學校、年級三個都要填。", en: "Fill in all three: name, school and grade." },
  "m.storyMissing":   { zh: "還沒填的：", en: " Still empty: " },
  "m.pendingTeam":    { zh: "公開那一項還要等 Co-President 核可才會出現。", en: "The public team page entry still needs a Co-President's approval." },
  "m.pendingStory":   { zh: "你的故事還要等 Co-President 核可才會出現在校友頁上。", en: "Your story still needs a Co-President's approval before it appears on the alumni page." },
  "m.saved":          { zh: "存好了。{notes}", en: "Saved. {notes}" },
  "punct.sent":       { zh: "", en: " " },
  "m.typeDelete":     { zh: "要在那一格打「刪除」兩個字才會執行。", en: "Type delete in that box to proceed." },
  "m.delFail":        { zh: "刪不掉：", en: "Could not delete: " },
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
