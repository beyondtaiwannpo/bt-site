// shared/forms.js：三套表單共用的表單引擎（2026-11-13，Paul 要「每一個表單編輯器都像 Tally」）。
//
// 誰在用：/apply/（對外的申請與報名）、/admin/（申請表的編輯器）、/admin/team-forms/（內部表單）、
// /admin/records/ 與 /feedback/（回饋表）。每一個資料夾各自讀寫自己的資料表，**這一支不碰資料庫**，
// 也不 import 任何功能資料夾（check.sh 守著依賴方向只往下）。
//
// 這一支分三層，越上面越純：
//   1. 純函式：題型、把一題整理成同一個形狀、分頁、條件邏輯、驗證、把答案變成要送出的形狀、
//      從網址帶入答案、隱藏欄位、表單什麼時候自己關起來。test/forms-engine.test.mjs 逐條守著。
//   2. 畫 HTML 的函式：一題長什麼樣、進度條、編輯器的一塊。只回字串，不碰 DOM。
//   3. 跟 DOM 打交道的兩樣：runner（對外那一頁一頁填的表單）與編輯器的讀值、存草稿。
//
// 一題的形狀（三套資料表各自轉成這個形狀再交進來，見各資料夾的 data.js）：
//   { id, key, type, label, help, required, options: [], config: {}, logic: [] }
// config 放題型自己的設定（字數、數字範圍、分數的兩端、檔案大小…），logic 是這一題的規則：
//   { match: "all"|"any", when: [{ q, op, v }], do: "show"|"hide"|"require"|"jump", target }
// 規則存在「打開它的那一題」上，target 是被影響的那一題（或跳到哪一頁）。
// 為什麼是這樣存、條件邏輯在伺服器那一端怎麼處理，見 README「表單引擎」。

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export { esc };

// ── 字 ─────────────────────────────────────────────────────────────────
// 引擎自己畫的字（驗證訊息、按鈕、編輯器）中英兩版都在這裡。題目本身是單語的（一份表單一種語言，2026-09-07 拍板）。
const W = {
  required: ["這一題要填。", "This one is required."],
  boxReq: ["這一格要填。", "this box is required."],
  consent: ["要勾這一格才能送出。", "Please tick this box to continue."],
  email: ["email 的格式不對，像 name@example.com 這樣。", "That email does not look right. Try name@example.com."],
  phone: ["電話的格式不對，只寫數字，可以加 + 與空格。", "That phone number does not look right. Digits, spaces and + only."],
  number: ["這一格要填數字。", "Please enter a number."],
  numMin: ["最小是 {n}。", "The smallest allowed is {n}."],
  numMax: ["最大是 {n}。", "The largest allowed is {n}."],
  minLen: ["至少寫 {n} 個字。", "Please write at least {n} characters."],
  maxLen: ["最多 {n} 個字，現在是 {m} 個。", "At most {n} characters; this is {m}."],
  date: ["日期的格式不對。", "That date does not look right."],
  option: ["請從選項裡選。", "Please pick one of the options."],
  otherEmpty: ["選了「其他」就寫一下是什麼。", "You picked Other, please say what."],
  scale: ["請選一個分數。", "Please pick a number."],
  // 2026-12-11（Paul：「there's supposed to be an option that says this is my current school or this is my current job… if it's still going, then there's no end year」）。
  nowSchool: ["現在還在念", "I'm still studying here"], nowWork: ["現在還在做", "I still work here"],
  fileBig: ["檔案太大了，最大 {n} MB。", "That file is too big. The limit is {n} MB."],
  fileType: ["這種檔案收不了，請傳 {t}。", "That kind of file cannot be uploaded. Please use {t}."],
  next: ["下一頁", "Next"],
  back: ["上一頁", "Back"],
  submit: ["送出", "Submit"],
  sending: ["送出中…", "Sending…"],
  step: ["第 {i} 頁，共 {n} 頁", "Page {i} of {n}"],
  other: ["其他", "Other"],
  otherPh: ["寫一下是什麼", "Please specify"],
  pick: ["請選擇", "Choose…"],
  agree: ["我同意", "I agree"],
  fix: ["有 {n} 題要再看一下。", "{n} answers need another look."],
  upload: ["選一個檔案", "Choose a file"],
  uploading: ["上傳中…", "Uploading…"],
  uploaded: ["已經上傳：", "Uploaded: "],
  uploadedOne: ["檔案已經上傳了。", "Your file is uploaded."],
  replace: ["換一個", "Replace"],
  fileHint: ["最大 {n} MB，{t}。", "Up to {n} MB, {t}."],
  draftKept: ["這台裝置會先記住你填到哪，重新整理也不會不見；送出之後就清掉。", "This device remembers your answers so a refresh does not lose them. They are cleared once you submit."],
  draftClear: ["清掉這台裝置上的草稿", "Clear the draft on this device"],
  addRow: ["再加一筆", "Add another"],
  delRow: ["拿掉這一筆", "Remove this one"],
  boxN: ["第 {n} 格", "Box {n}"],
  lvPick: ["哪一種學校", "Kind of school"], lvMiddle: ["國中", "Middle school"], lvHigh: ["高中", "High school"], lvUniversity: ["大學或研究所", "University"], lvOther: ["其他", "Other"],
  previewSent: ["預覽不會送出。真的送出時要填的都填了。", "Preview does not send. Everything required is filled in."],
};
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? v[k] : ""));
export const say = (k, en, v) => fill((W[k] || [k, k])[en ? 1 : 0], v);

// ── 1. 題型 ───────────────────────────────────────────────────────────
// input：會收答案的題。不是 input 的是排版用的區塊（標題、一段說明、換頁），不會被驗證也不會被送出。
// choice：有選項。text：打字的。
export const TYPES = [
  { v: "short",    input: true,  text: true,  zh: "短答",        en: "Short answer" },
  { v: "long",     input: true,  text: true,  zh: "長答",        en: "Long answer" },
  { v: "email",    input: true,  text: true,  zh: "Email",       en: "Email" },
  { v: "phone",    input: true,  text: true,  zh: "電話",        en: "Phone" },
  { v: "number",   input: true,  text: true,  zh: "數字",        en: "Number" },
  { v: "date",     input: true,  text: true,  zh: "日期",        en: "Date" },
  { v: "single",   input: true,  choice: true, zh: "單選",       en: "Multiple choice" },
  { v: "multi",    input: true,  choice: true, zh: "多選",       en: "Checkboxes" },
  { v: "dropdown", input: true,  choice: true, zh: "下拉選單",   en: "Dropdown" },
  { v: "scale",    input: true,  zh: "1 到 N 的分數", en: "Linear scale" },
  { v: "consent",  input: true,  zh: "同意勾選",    en: "Consent checkbox" },
  { v: "file",     input: true,  zh: "上傳檔案",    en: "File upload" },
  { v: "heading",  input: false, zh: "小標題",      en: "Heading" },
  { v: "text",     input: false, zh: "一段說明",    en: "Text block" },
  { v: "page",     input: false, zh: "換頁",        en: "Page break" },
];
const TYPE = Object.fromEntries(TYPES.map(t => [t.v, t]));
export const typeOf = v => TYPE[v] || TYPE.short;
export const typeLabel = (v, en) => en ? typeOf(v).en : typeOf(v).zh;
export const isInput = q => !!q && !!typeOf(q.type).input && !!TYPE[q.type];
export const isChoice = q => !!q && !!typeOf(q.type).choice;
// 每一套表單收得了哪些題型（資料表的 check 不一樣）。沒列的題型不會出現在「加一題」的選單裡。
export const ALL_TYPES = TYPES.map(t => t.v);

// 檔案：收哪幾種。值是 accept 屬性與副檔名清單，伺服器那一端（storage bucket）另外有一份上限。
export const FILE_KINDS = {
  pdf:   { zh: "PDF", en: "PDF", mime: ["application/pdf"], ext: ["pdf"] },
  image: { zh: "圖片（JPG、PNG）", en: "images (JPG, PNG)", mime: ["image/jpeg", "image/png", "image/webp"], ext: ["jpg", "jpeg", "png", "webp"] },
  doc:   { zh: "PDF 或 Word", en: "PDF or Word", mime: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], ext: ["pdf", "doc", "docx"] },
  any:   { zh: "PDF、Word 或圖片", en: "PDF, Word or images", mime: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "image/jpeg", "image/png", "image/webp"], ext: ["pdf", "doc", "docx", "jpg", "jpeg", "png", "webp"] },
};
export const FILE_MAX_MB = 10;   // 跟 storage bucket 的 file_size_limit 一樣（2026-12-22-form-uploads.sql）

const num = v => (v === "" || v == null || !isFinite(Number(v))) ? null : Number(v);
// 已經整理過的就不再整理一次（normalize 會補 _n）。
const N = q => (q && q._n) ? q : normalize(q);

// ── 一題好幾格、可以加好幾筆（2026-12-11）──────────────────────────────
// Paul：「can I not have one question and then 2 answer boxes?… One is Chinese, one is English」「there's a plus button at the bottom…
// they can just add that set of question again」。做法是短答題的兩個設定，不是新題型，所以資料庫一行都不用改：
//   config.extra  第二格起的每一格 [{ placeholder, to }]（第一格還是 config.placeholder 與 config.to）
//   config.repeat 填的人可以加好幾筆（一筆就是一排格子）
// 這種題的答案在畫面上是「一筆一筆、一筆裡一格一格」的二維陣列；存進資料庫照舊是一段文字：一筆一行，
// 同一筆的格子用「｜」隔開，有提示字的格子前面帶「提示字：」（例如「中文：王小明｜English：Paul Wang」）。
// 資料庫短答最多 500 字，所以整題加起來也是 500 字；超過會請他精簡。
export const BOX_MAX = 5, ROW_MAX = 8;
// 個人連結的題目可以寫回名單的哪幾格（2026-12-11）。v 是 /profile/ 那一頁狀態裡的路徑（profile/src/ui.js 的 setField 認得的那幾個），
// 所以寫回名單走的是那一頁本來就有的存檔，資料庫沒有多一條路。編輯器的選單（紀錄後台）與 /profile/ 讀同一份。
// 學校與工作是一個人好幾筆，不在這裡：它們是下面 ROW_LINKS 那一組（一筆寫成名單上的一列）。
export const PERSON_LINKS = [
  { v: "name_zh", zh: "中文名字", en: "Chinese name" }, { v: "name_en", zh: "英文名字", en: "English name" },
  { v: "contacts.email", zh: "Email", en: "Email" }, { v: "contacts.phone", zh: "電話", en: "Phone" }, { v: "contacts.line", zh: "LINE", en: "LINE" },
  { v: "contacts.ig", zh: "Instagram", en: "Instagram" }, { v: "contacts.linkedin", zh: "LinkedIn", en: "LinkedIn" }, { v: "contacts.website", zh: "個人網站", en: "Website" },
  // 2026-12-11 稍晚（Paul：「there's no Facebook and short bio, which I'm gonna ask in their personal link」）：後台聯絡方式有的九種這裡都有了。
  // 這三種原本那兩支個人連結的函式不認得，另外兩支小的在 2027-03-02-profile-more-contacts.sql；還沒跑的時候 /profile/ 把這一格當一般的題目存。
  { v: "contacts.facebook", zh: "Facebook", en: "Facebook" }, { v: "contacts.wechat", zh: "WeChat", en: "WeChat" }, { v: "contacts.whatsapp", zh: "WhatsApp", en: "WhatsApp" },
  { v: "job_title", zh: "職稱", en: "Job title" }, { v: "job_org", zh: "公司或單位", en: "Company" }, { v: "field", zh: "領域", en: "Field" },
  { v: "city", zh: "現在住的城市", en: "City" }, { v: "country", zh: "現在住的國家", en: "Country" },
  // 一段簡短的介紹（名單上最多 600 字）：通常接在長答題上。
  { v: "bio", zh: "一段簡短的介紹", en: "Short bio" },
  // 2027-03-09（Paul：「昵称, which is like how we call them. It's kind of different than their names. And how do you know BT?」）：
  // 名單上新的兩格（rc_profiles.nickname 最多 60 字、how_known 最多 500 字）。讀與存走另外兩支小函式（2027-03-09-profile-photo-nickname.sql）；
  // 那一支還沒跑的時候 /profile/ 把連到這兩格的題目當一般的題目存（跟上面 Facebook 那三種一樣）。
  { v: "nickname", zh: "暱稱（怎麼稱呼他）", en: "Nickname" }, { v: "how_known", zh: "怎麼認識 BT", en: "How they know BT" },
];
// 上傳檔案的那一格只能寫回這一格：名單上的照片（2027-03-09，Paul：「the file that I choose needed to be saved to records as their avatar」）。
// 照片放進公開的 people bucket，所以只收圖、最多 5 MB（跟那個 bucket 的上限一樣，2027-01-03-people-network.sql）。
// 別種格子不能選它，上傳的格子也不能選上面那一串（normalize 會把對不上的拿掉）。傳與存的門見 profile/src/ui.js 的 photoBox。
export const PHOTO_LINK = { v: "photo", zh: "名單上的照片（頭像）", en: "Record photo (avatar)" };
export const PHOTO_MAX_MB = 5;
const toFits = (to, kind) => to === PHOTO_LINK.v ? kind === "file" : kind !== "file";
// ── 一筆寫成名單上的一列（2026-12-11）──
// Paul：「whenever they add a school, there's gonna be one row in their people databases… The same applies for work. I went to Google,
// I went to Microsoft. I can add as many as I want, and then it just automatically goes into our databases as different rows」。
// 跟上面那一串不一樣：上面是「這一格就是名單上那一格」，這裡是「這一題的每一筆是名單上的一列」，格子對到那一列的欄位。
// 一題裡只要有一格連到 school.* 就是學校題，連到 work.* 就是工作題（rowLinkOf）；兩種混在同一題的話照第一格算。
export const ROW_LINKS = [
  { v: "school.name", zh: "學校：校名", en: "School: name" }, { v: "school.level", zh: "學校：哪一種", en: "School: kind" },
  { v: "school.from", zh: "學校：入學年", en: "School: start year" }, { v: "school.to", zh: "學校：畢業年", en: "School: end year" },
  { v: "work.org", zh: "工作：公司或單位", en: "Work: company" }, { v: "work.title", zh: "工作：職稱", en: "Work: job title" },
  { v: "work.from", zh: "工作：開始年", en: "Work: start year" }, { v: "work.to", zh: "工作：結束年", en: "Work: end year" },
];
export const SCHOOL_LEVELS = ["middle", "high", "university", "other"];
// 「學校：哪一種」他自己多加的種類最多幾個（2026-12-11，Paul：「there's no way I can insert more choices or options into that」）。
// 名單上那一欄只收上面四個代號，所以多加的種類寫回名單時記成 other；填的人看到、選到的是他打的那個名字。
export const LVX_MAX = 10;
// 年份格旁邊「現在還在念／還在做」勾起來的時候，那一格的值（2026-12-11）。寫回名單時是「沒有結束年」，名單上本來就把那一筆當成還在念、還在做。
export const NOW = "now";
export const nowCell = to => to === "school.to" || to === "work.to";
// 這一題是不是「一筆一列」的題：回 { kind: "schools" | "work", cols: { name: 第幾格, level: …, from: …, to: … } }，不是就回 null。
export function rowLinkOf(rawQ) {
  if (!rawQ || !isGrid(rawQ)) return null;
  const bs = boxesOf(rawQ), first = bs.find(b => /^(school|work)\./.test(b.to)); if (!first) return null;
  const pre = first.to.split(".")[0], cols = {};
  bs.forEach((b, i) => { if (b.to.startsWith(pre + ".") && !(b.to.slice(pre.length + 1) in cols)) cols[b.to.slice(pre.length + 1)] = i; });
  return { kind: pre === "school" ? "schools" : "work", cols };
}
// 表單編輯器「加一題」選單裡現成的兩題（只有個人連結的題目有）：格子與連結都排好了，加進去改題目的字就能用。
export const ROW_PRESETS = [{ v: "schools", zh: "念過的學校（寫進名單）", en: "Schools attended (saved to record)" }, { v: "work", zh: "工作經歷（寫進名單）", en: "Work history (saved to record)" },
  // 2027-03-14：滿 18 歲的那一個勾。代號 over18 是這一題的身分（畫面上看不到、改題目的字不影響）：沒勾的人，同意公開的勾一律不算。一套只能有一題。
  { v: "over18", type: "consent", zh: "滿 18 歲的勾選（沒勾就不公開）", en: "18 or older tick (no tick, nothing public)" }];
export function presetBlock(preset, en) {
  const q = { id: "", type: "short", help: "", required: false, options: [], logic: [] };
  if (preset === "over18") return Object.assign(q, { type: "consent", key: "over18", label: en ? "I am 18 or older" : "我已經滿 18 歲", config: {},
    help: en ? "Leave it empty if you are under 18. You can still fill in the rest, and nothing will be shown publicly." : "還沒滿的話不用勾，其他照樣可以填，內容不會公開。" });
  if (preset === "work") return Object.assign(q, { label: en ? "Where have you worked?" : "你在哪些地方工作過？", help: en ? "One job per row. Leave the end year empty if you still work there." : "一份工作一筆，還在做的不用寫結束年。",
    config: { repeat: true, placeholder: en ? "Company or organisation" : "公司或單位", to: "work.org",
      extra: [{ placeholder: en ? "Job title" : "職稱", to: "work.title" }, { placeholder: en ? "From (year)" : "哪一年開始", to: "work.from" }, { placeholder: en ? "To (year)" : "哪一年結束", to: "work.to" }] } });
  return Object.assign(q, { label: en ? "Which schools did you go to?" : "你念過哪些學校？", help: en ? "One school per row: middle school, high school, university. Add as many as you like." : "一所學校一筆：國中、高中、大學都可以，想加幾所就加幾所。",
    config: { repeat: true, placeholder: en ? "School name" : "學校名稱", to: "school.name",
      extra: [{ placeholder: en ? "Kind of school" : "哪一種學校", to: "school.level" }, { placeholder: en ? "From (year)" : "哪一年入學", to: "school.from" }, { placeholder: en ? "To (year)" : "哪一年畢業", to: "school.to" }] } });
}
const SEP = "｜";
// ── 每一格自己的種類（2026-12-11 稍晚）──
// Paul：「the 6 dot thing shouldn't be on the text box. Instead, it should be on the answer boxes… We can change answer boxes to different type.
// It can be a short answer, it can be a multiple choices, it can be a drop down, it can be a scale, anything」，範圍他選「全部十五種」
// （會收答案的十二種都能當一格；小標題、一段說明、換頁不收答案，不是格子）。
// 存法還是不動資料庫：好幾格的題在資料庫裡是「短答」或「長答」（有長答、多選、上傳檔案那種格子就用長答，一萬字；其他用短答，五百字），
// 每一格的種類與它自己的設定放在 config 裡：
//   config.box            第一格的 { kind, options, other, scale_min, scale_max, min_label, max_label, accept, max_mb, min, max }（短答就不存）
//   config.extra[i]       第二格起，除了 placeholder 與 to，多同樣那幾樣
// 一格的答案在畫面上一律是一段字：多選是選到的用「；」接起來，同意勾選是 yes，上傳的檔案是路徑，長答的換行在存進資料庫的那一段文字裡寫成「↵」。
// 連到「學校：哪一種」與年份的格子照舊跟著「寫回名單」走（名單上那兩欄只收那種值），不看 kind。
export const BOX_KINDS = ["short", "long", "email", "phone", "number", "date", "single", "multi", "dropdown", "scale", "consent", "file"];
const BIG_KINDS = ["long", "multi", "file"], BLOCK_KINDS = ["long", "single", "multi", "scale", "consent", "file"];
export const MSEP = "；", NLS = "↵";
// 2026-12-11 稍晚（Paul：「answer boxes, I need to have them to be able to be required… maybe one answer is required and the other 3 isn't」）：
//   need 這一格必填；min_len、max_len 這一格的字數；lvl、lvoff「學校：哪一種」那四個選項各自的名字與不要的那幾個（見 lvChoices）；
//   lvx 他自己多加的種類（例如研究所，2026-12-11），名單上記成「其他」。
//   nowoff、nowl 結束年那一格旁邊「現在還在念／還在做」那個勾：關掉（nowoff），或換一句話（nowl）。預設是開著、用預設的那一句。
const BOX_KEYS = ["other", "scale_min", "scale_max", "min_label", "max_label", "accept", "max_mb", "min", "max", "need", "min_len", "max_len", "lvl", "lvoff", "lvx", "nowoff", "nowl"];
const cleanOpts = a => (Array.isArray(a) ? a : []).map(x => String(x == null ? "" : x).split(SEP).join(" ").split(MSEP).join(" ").trim()).filter(Boolean).slice(0, 60);
// 一格自己的設定整理成固定的樣子（只留那一種用得到的）。
function boxSet(b) {
  b = (b && typeof b === "object") ? b : {};
  const kind = BOX_KINDS.includes(b.kind) ? b.kind : "short", o = {};
  if (kind !== "short") o.kind = kind;
  if (TYPE[kind].choice) { o.options = cleanOpts(b.options); if (b.other) o.other = true; }
  if (kind === "scale") {
    o.scale_min = num(b.scale_min) == null ? 1 : Math.round(num(b.scale_min));
    o.scale_max = num(b.scale_max) == null ? 5 : Math.round(num(b.scale_max));
    if (o.scale_max <= o.scale_min) o.scale_max = o.scale_min + 1;
    if (o.scale_max - o.scale_min > 10) o.scale_max = o.scale_min + 10;
    for (const k of ["min_label", "max_label"]) if (b[k]) o[k] = String(b[k]).slice(0, 200);
  }
  if (kind === "number") for (const k of ["min", "max"]) if (num(b[k]) != null) o[k] = num(b[k]);
  if (kind === "short" || kind === "long") for (const k of ["min_len", "max_len"]) if (num(b[k]) != null && num(b[k]) > 0) o[k] = Math.round(num(b[k]));
  if (b.need) o.need = true;
  // 「學校：哪一種」那一格的四個選項：名字可以改、不要的可以關掉（名單上存的照舊是那四個代號）。
  if (Array.isArray(b.lvl) && b.lvl.some(x => String(x || "").trim())) o.lvl = SCHOOL_LEVELS.map((_, i) => String(b.lvl[i] || "").trim().slice(0, 60));
  const lvx = Array.isArray(b.lvx) ? [...new Set(b.lvx.map(x => String(x == null ? "" : x).split(SEP).join(" ").split(MSEP).join(" ").trim().slice(0, 60)).filter(x => x && !SCHOOL_LEVELS.includes(x)))].slice(0, LVX_MAX) : [];
  if (lvx.length) o.lvx = lvx;
  // 四個都關掉只有在他自己加了種類的時候可以（不然那一格沒得選）。
  if (Array.isArray(b.lvoff)) { const off = SCHOOL_LEVELS.filter(k => b.lvoff.includes(k)); if (off.length && (off.length < SCHOOL_LEVELS.length || lvx.length)) o.lvoff = off; }
  // 「現在還在念」那個勾（2026-12-11 稍晚，Paul：「where can I add and delete that at the backstage」）：只有連到學校畢業年、工作結束年的那一格有。
  if (b.nowoff) o.nowoff = true;
  if (b.nowl && !b.nowoff) { const l = String(b.nowl).split(SEP).join(" ").split(MSEP).join(" ").trim().slice(0, 40); if (l) o.nowl = l; }
  if (kind === "file") { o.accept = FILE_KINDS[b.accept] ? b.accept : "any"; o.max_mb = Math.min(FILE_MAX_MB, Math.max(1, num(b.max_mb) || FILE_MAX_MB)); }
  // 寫回名單照片的那一格：只收圖、最多 5 MB（2027-03-09）。b.to 是這一格寫回哪裡（第一格的由 normalize 帶進來）。
  if (kind === "file" && b.to === PHOTO_LINK.v) { o.accept = "image"; o.max_mb = Math.min(o.max_mb, PHOTO_MAX_MB); }
  return o;
}
export function boxesOf(rawQ) {
  const q = N(rawQ), c = q.config || {};
  if (!isGrid(q)) return [{ placeholder: c.placeholder || "", to: c.to || "", kind: BOX_KINDS.includes(q.type) ? q.type : "short" }];
  return [Object.assign({ placeholder: c.placeholder || "", to: c.to || "", kind: "short" }, c.box || {})]
    .concat((c.extra || []).map(b => Object.assign({ placeholder: "", to: "", kind: "short" }, b)));
}
// 「學校：哪一種」那一格填的人看到的選項：[{ v: 代號, label }]，關掉的不列（cur 是他現在的值，關掉了也留著，不然他存過的會看不到）。
// 他自己多加的種類（lvx）排在四個後面，值就是那個名字。
export function lvChoices(b, en, cur) {
  const lv = (b && b.lvl) || [], off = (b && b.lvoff) || [], x = Array.isArray(b && b.lvx) ? b.lvx.filter(Boolean) : [];
  return SCHOOL_LEVELS.map((v, i) => ({ v, label: String(lv[i] || "").trim() || say("lv" + v[0].toUpperCase() + v.slice(1), en) })).filter(x => !off.includes(x.v) || x.v === cur)
    .concat(x.map(v => ({ v, label: v })));
}
// 寫回名單時「學校：哪一種」那一格的代號：四個之一照舊，他自己加的種類記成 other，空的就是空的。
export const lvCode = v => { const s = String(v == null ? "" : v).trim(); return !s ? "" : SCHOOL_LEVELS.includes(s) ? s : "other"; };
// 好幾格的題裡有哪幾格是必填。題目的必填就是「至少一格必填」（normalize 算的）。
export const boxNeeds = rawQ => { if (!rawQ) return []; const q = N(rawQ); return isGrid(q) ? boxesOf(q).map(b => !!b.need) : []; };
export const isGrid = rawQ => { if (!rawQ) return false; const q = N(rawQ); return (q.type === "short" || q.type === "long") && (!!(q.config.extra && q.config.extra.length) || !!q.config.repeat); };
// 填的人在這一格看到的是什麼：名單要的兩種（lv 選單、yr 年份）優先，不然就是那一格自己的種類。
export const cellKind = b => boxKind(b && b.to) || (b && BOX_KINDS.includes(b.kind) ? b.kind : "short");
// 把一格當成一題來用（驗證、畫格子都走原本一題的那一套）。
const cellQ = (b, id) => ({ _n: true, id: id || "", key: "", type: cellKind(b), label: b.placeholder || "", help: "", required: false, options: b.options || [], config: Object.assign({}, b, { placeholder: "" }), logic: [] });
const cellStr = x => Array.isArray(x) ? x.map(v => String(v == null ? "" : v).trim()).filter(Boolean).join(MSEP) : String(x == null ? "" : x);
// 結果頁用：存起來的那一段文字拆回「一筆一筆、一格一格」，每一格帶它的名字與種類（空的格子不列）。不是好幾格的題回 null。
// 上傳的檔案那一格的值是路徑，要不要給人打開由結果頁自己決定（見 admin/src/ui.js 的 answerHTML）。
export function gridCells(rawQ, text) {
  if (!rawQ) return null; const q = N(rawQ); if (!isGrid(q)) return null;
  const bs = boxesOf(q);
  return gridRows(q, String(text == null ? "" : text)).filter(r => r.some(x => String(x).trim())).map(r => r.map((v, i) => ({ label: bs[i].placeholder, kind: cellKind(bs[i]), v: String(v).trim() })).filter(c => c.v));
}
// 任何形狀的值（文字、舊的一格答案、陣列）都整理成「至少一筆、每一筆剛好 N 格」。
export function gridRows(rawQ, value) {
  const q = N(rawQ), bs = boxesOf(q), n = bs.length;
  const pad = r => { const a = (Array.isArray(r) ? r : [r]).map(cellStr); while (a.length < n) a.push(""); return a.slice(0, n); };
  let rows;
  if (Array.isArray(value)) rows = value.some(Array.isArray) ? value.map(pad) : [pad(value)];
  else rows = String(value == null ? "" : value).split("\n").filter(l => l.trim()).map(line => {
    const out = Array(n).fill(null);
    for (const seg of line.split(SEP)) {
      const sg = seg.trim();
      let i = bs.findIndex((b, k) => out[k] == null && b.placeholder.trim() && sg.startsWith(b.placeholder.trim() + "："));
      if (i >= 0) { out[i] = sg.slice(bs[i].placeholder.trim().length + 1).trim(); continue; }
      i = bs.findIndex((b, k) => out[k] == null && !b.placeholder.trim()); if (i < 0) i = out.findIndex(x => x == null);
      if (i >= 0) out[i] = sg;
    }
    return out.map((x, k) => x == null ? "" : bs[k].kind === "long" ? x.split(NLS).join("\n") : x);
  });
  rows = rows.slice(0, q.config.repeat ? ROW_MAX : 1);
  return rows.length ? rows : [pad([])];
}
const rowBlank = r => !r.some(x => String(x).trim());
const gridText = (q, value) => {
  const bs = boxesOf(q);
  return gridRows(q, value).filter(r => !rowBlank(r)).map(r => {
    // 長答那種格子的換行寫成「↵」（一筆是一行，格子裡不能有真的換行）；別種格子的換行收成空白。
    const one = (x, i) => { const v = String(x).trim().split(SEP).join(" "); return bs[i].kind === "long" ? v.split(NLS).join(" ").replace(/\s*\r?\n\s*/g, NLS) : v.replace(/\s*\r?\n\s*/g, " "); };
    if (bs.length === 1) return one(r[0], 0);
    const segs = r.map((x, i) => { const lab = bs[i].placeholder.trim(), v = one(x, i); return lab ? (v ? lab + "：" + v : null) : v; }).filter(x => x != null);
    return segs.join(SEP).replace(new RegExp("(" + SEP + ")+$"), "");
  }).join("\n");
};

// 一題整理成同一個形狀。缺的欄位補預設值，型別不對的修掉。**交進引擎的每一題都先過這一支。**
export function normalize(q) {
  const t = TYPE[q && q.type] ? q.type : "short";
  const c = Object.assign({}, (q && q.config && typeof q.config === "object") ? q.config : {});
  // 回饋表與內部表單的分數題把兩端放在自己的欄位（scale_min、scale_max、min_label、max_label），收進 config。
  for (const k of ["scale_min", "scale_max", "min_label", "max_label"]) if (q && q[k] != null && c[k] == null) c[k] = q[k];
  if (t === "scale") {
    c.scale_min = num(c.scale_min) == null ? 1 : Math.round(num(c.scale_min));
    c.scale_max = num(c.scale_max) == null ? 5 : Math.round(num(c.scale_max));
    if (c.scale_max <= c.scale_min) c.scale_max = c.scale_min + 1;
    if (c.scale_max - c.scale_min > 10) c.scale_max = c.scale_min + 10;
  }
  if (t === "file") {
    c.accept = FILE_KINDS[c.accept] ? c.accept : "any";
    c.max_mb = Math.min(FILE_MAX_MB, Math.max(1, num(c.max_mb) || FILE_MAX_MB));
  }
  // 2026-12-11 短答可以不只一格（extra：第二格起，每一格有自己的提示字），也可以讓填的人加好幾筆（repeat）。別的題型沒有這兩樣。
  // to：這一格的答案寫回名單的哪一格（只有個人連結的題目會用，見 profile/src/ui.js 的 LINKS）。只留看起來像代號的字。
  const slug = v => /^[a-z][a-z_.]{0,39}$/.test(String(v || "")) ? String(v) : "";
  if (slug(c.to)) c.to = slug(c.to); else delete c.to;
  if (t === "file" && c.to === PHOTO_LINK.v) { c.accept = "image"; c.max_mb = Math.min(c.max_mb, PHOTO_MAX_MB); }
  // 2026-12-11 稍晚：每一格有自己的種類（boxSet）。好幾格的題在資料庫裡是短答或長答：有一格要放很多字（長答、多選、檔案）就用長答。
  let t2 = t, gridReq = null;
  if (t === "short" || t === "long") {
    const ex = (Array.isArray(c.extra) ? c.extra : []).filter(b => b && typeof b === "object").slice(0, BOX_MAX - 1)
      .map(b => { const bs = boxSet(b), to = slug(b.to); return Object.assign({ placeholder: String(b.placeholder || "").slice(0, 200) }, to && toFits(to, bs.kind || "short") ? { to } : {}, bs); });
    if (ex.length) c.extra = ex; else delete c.extra;
    if (c.repeat) c.repeat = true; else delete c.repeat;
    if (ex.length || c.repeat) {
      const b1 = boxSet(Object.assign({}, c.box, c.to ? { to: c.to } : {})); if (Object.keys(b1).length) c.box = b1; else delete c.box;
      t2 = [b1].concat(ex).some(b => BIG_KINDS.includes(b.kind)) ? "long" : "short";
      // 必填在每一格上（need）。以前整題必填、還沒有任何一格標必填的（2026-12-11 稍晚以前存的），第一格算必填，填的人遇到的跟以前一樣。
      if (![c.box || {}].concat(ex).some(b => b.need) && (!!(q && q.required) || !!c.req)) c.box = Object.assign({}, c.box || {}, { need: true });
      gridReq = [c.box || {}].concat(ex).some(b => b.need);
    } else delete c.box;
  } else { delete c.extra; delete c.repeat; delete c.box; }
  // 2027-03-09：上傳的格子只能寫回照片，照片只能接在上傳的格子（toFits）。第一格對不上就拿掉（例如上傳題改成短答之後還留著 photo）。
  { const k1 = (c.extra || c.repeat) ? ((c.box && c.box.kind) || "short") : t; if (c.to && !toFits(c.to, k1)) delete c.to; }
  // 2026-12-11 藏起來的題也可以必填（Paul：「once it show up, it should be required. But if it's hide, then it's not required」）。
  // 資料庫那一端會擋「必填、而且沒有規則影響」的空題，藏起來又沒有規則的題永遠看不到，所以這種題的必填不存在 required 那一欄，
  // 存在 config.req（readBlock 寫的）。讀進來在這裡併回 required：出現了才必填（evaluate 本來就不要求藏著的題）。
  if (!c.hidden) delete c.req; else if (c.req) c.req = true; else delete c.req;
  const logic = Array.isArray(q && q.logic) ? q.logic.filter(r => r && typeof r === "object").map(r => ({
    match: r.match === "any" ? "any" : "all",
    when: (Array.isArray(r.when) ? r.when : []).filter(w => w && w.q).map(w => ({ q: String(w.q), op: OPS_BY[w.op] ? w.op : "is", v: w.v == null ? "" : w.v })),
    do: ["show", "hide", "require", "jump"].includes(r.do) ? r.do : "show",
    target: r.target == null ? "" : String(r.target),
  })) : [];
  return {
    _n: true,
    id: String(q && q.id != null ? q.id : ""),
    key: (q && q.key) ? String(q.key) : "",
    type: t2,
    label: (q && q.label) || "",
    help: (q && q.help) || "",
    required: gridReq != null ? gridReq : (!!(q && q.required) || !!c.req) && !!TYPE[t].input,
    options: Array.isArray(q && q.options) ? q.options.map(String).filter(s => s.trim()) : [],
    config: c,
    logic,
  };
}

// 送給資料庫的「必填」那一欄：藏起來的題一律 false（它的必填在 config.req，見 normalize）。三個編輯器存題目的地方都走這一支：
// admin/src/data.js 的 qRow、admin/records/src/ui.js 的 toRow、admin/team-forms/src/data.js 的 qPayload。
export function wireRequired(q) { const n = N(q); return !!n.required && !n.config.hidden; }

// ── 2. 分頁 ───────────────────────────────────────────────────────────
// 「換頁」那一塊把題目切成好幾頁。第一頁的 id 是 "p0"；表單第一塊就是換頁的話，它變成第一頁的標題。
// 每一頁：{ id, title, items: [題目] }。跳頁的目標用換頁那一塊的 id，"end" 是直接到送出。
export function pages(items) {
  const out = [{ id: "p0", title: "", items: [] }];
  for (const it of items) {
    if (it.type === "page") {
      const cur = out[out.length - 1];
      if (out.length === 1 && !cur.items.length && cur.id === "p0") { cur.id = it.id; cur.title = it.label; continue; }
      out.push({ id: it.id, title: it.label, items: [] });
    } else out[out.length - 1].items.push(it);
  }
  return out;
}

// ── 3. 條件邏輯 ───────────────────────────────────────────────────────
// 運算子跟 Tally 那一份一樣。value 是那一題現在的答案：文字題是字串，多選是陣列。
export const OPS = [
  { v: "is",        zh: "是",        en: "is",              needs: true },
  { v: "is_not",    zh: "不是",      en: "is not",          needs: true },
  { v: "any_of",    zh: "是其中之一", en: "is any of",       needs: true, many: true },
  { v: "contains",  zh: "包含",      en: "contains",        needs: true },
  { v: "empty",     zh: "沒填",      en: "is empty",        needs: false },
  { v: "not_empty", zh: "有填",      en: "is not empty",    needs: false },
  { v: "gt",        zh: "大於",      en: "is greater than", needs: true, numeric: true },
  { v: "lt",        zh: "小於",      en: "is less than",    needs: true, numeric: true },
];
const OPS_BY = Object.fromEntries(OPS.map(o => [o.v, o]));
export const OTHER = "__other__";   // 「其他」那個選項在條件裡的代號：答案不在選項裡就算
const low = s => String(s == null ? "" : s).trim().toLowerCase();
const isEmpty = v => Array.isArray(v) ? v.length === 0 : String(v == null ? "" : v).trim() === "";
const asList = v => Array.isArray(v) ? v : (isEmpty(v) ? [] : [String(v)]);

// 一個條件成不成立。q 是被問的那一題（要知道它的選項才能判斷「其他」）。
export function condHolds(c, value, q) {
  const op = c.op, want = c.v;
  if (isGrid(q)) value = gridRows(q, value).flat().map(x => String(x).trim()).filter(Boolean);
  const vals = asList(value);
  const opts = (q && q.options) || [];
  const match1 = (have, w) => w === OTHER ? (have !== "" && !opts.includes(have)) : low(have) === low(w);
  switch (op) {
    case "empty": return isEmpty(value);
    case "not_empty": return !isEmpty(value);
    case "is": return vals.some(h => match1(h, want));
    case "is_not": return !vals.some(h => match1(h, want));
    case "any_of": { const ws = Array.isArray(want) ? want : String(want).split(/[,，、\n]/).map(s => s.trim()).filter(Boolean); return vals.some(h => ws.some(w => match1(h, w))); }
    case "contains": return !isEmpty(want) && vals.some(h => low(h).includes(low(want)));
    case "gt": case "lt": {
      const a = num(Array.isArray(value) ? value[0] : value), b = num(want);
      if (a == null || b == null) return false;
      return op === "gt" ? a > b : a < b;
    }
    default: return false;
  }
}
export function ruleFires(r, answers, byId) {
  const when = r.when || [];
  if (!when.length) return false;   // 沒有條件的規則不算數，免得一條半成品的規則把題目藏掉
  const one = c => condHolds(c, answers[c.q], byId[c.q]);
  return r.match === "any" ? when.some(one) : when.every(one);
}

// 算整份表單現在的狀態：哪些題看得到、哪些必填、會走過哪幾頁。
// **藏起來的題不必填，答案也不送出**（Paul 2026-11-13 的規格）。一題藏起來之後，靠它當條件的規則也要跟著重算，
// 所以反覆算到不再變為止（最多題數加一輪，規則互相打架的時候停在最後一輪的結果，不會卡住）。
export function evaluate(rawItems, answers) {
  const items = rawItems.map(N);
  const byId = Object.fromEntries(items.map(it => [it.id, it]));
  const pg = pages(items);
  const pageOf = {};
  pg.forEach((p, i) => { for (const it of p.items) pageOf[it.id] = i; });
  const pageIdx = Object.fromEntries(pg.map((p, i) => [p.id, i]));
  const rules = [];
  for (const it of items) for (const r of it.logic) rules.push(Object.assign({ owner: it.id }, r));
  let hidden = new Set(), path = [0], req = new Set();
  for (let round = 0; round <= items.length + 1; round++) {
    const eff = {};
    for (const it of items) if (!hidden.has(it.id) && answers && answers[it.id] != null) eff[it.id] = answers[it.id];
    // 走過哪幾頁：每一頁看它裡面看得到的題有沒有「跳到」的規則成立，第一條成立的贏；只准往後跳，免得繞圈。
    const p2 = [];
    let i = 0, guard = 0;
    while (i < pg.length && guard++ < pg.length + 1) {
      p2.push(i);
      let next = i + 1;
      for (const r of rules) {
        if (r.do !== "jump" || pageOf[r.owner] !== i || hidden.has(r.owner) || !ruleFires(r, eff, byId)) continue;
        if (r.target === "end") { next = pg.length; break; }
        const j = pageIdx[r.target];
        if (j != null && j > i) { next = j; break; }
      }
      i = next;
    }
    const onPath = new Set(p2);
    const h2 = new Set();
    for (const it of items) {
      if (it.type === "page") continue;
      if (!onPath.has(pageOf[it.id])) { h2.add(it.id); continue; }
      const mine = rules.filter(r => r.target === it.id);
      const shows = mine.filter(r => r.do === "show");
      // 選單裡勾了「藏起來」的題（config.hidden）：跟「有一條顯示的規則指到它」一樣，規則成立才出現；沒有規則就一直藏著。
      if ((shows.length || it.config.hidden) && !shows.some(r => ruleFires(r, eff, byId))) { h2.add(it.id); continue; }
      if (mine.some(r => r.do === "hide" && ruleFires(r, eff, byId))) h2.add(it.id);
    }
    const r2 = new Set();
    for (const it of items) {
      if (!isInput(it) || h2.has(it.id)) continue;
      if (it.required || rules.some(r => r.do === "require" && r.target === it.id && ruleFires(r, eff, byId))) r2.add(it.id);
    }
    const same = h2.size === hidden.size && [...h2].every(x => hidden.has(x)) && p2.join() === path.join();
    hidden = h2; path = p2; req = r2;
    if (same) break;
  }
  return { items, pages: pg, path, hidden, required: req, pageOf,
    visible: id => !hidden.has(id), isRequired: id => req.has(id) };
}

// 一題被不被規則影響（有規則會藏它、叫它必填，或它在一個可能被跳過的頁上）。
// 伺服器那一端只檢查**不被影響**的必填題，被影響的交給前端（理由見 README「條件邏輯在伺服器那一端」）。
export function conditional(rawItems, id) {
  const items = rawItems.map(N);
  const rules = []; items.forEach((it, i) => it.logic.forEach(r => rules.push(Object.assign({ ownerIdx: i }, r))));
  const idx = items.findIndex(it => it.id === id);
  if (idx >= 0 && items[idx].config.hidden) return true;
  if (rules.some(r => r.target === id && r.do !== "jump")) return true;
  return rules.some(r => r.do === "jump" && r.ownerIdx < idx);
}

// 規則裡指到不存在的題、或跳到不存在的頁，編輯器要講出來（不然那條規則安靜地失效）。
export function brokenRules(rawItems) {
  const items = rawItems.map(normalize);
  const ids = new Set(items.map(i => i.id)), pageIds = new Set(pages(items).map(p => p.id));
  const out = [];
  for (const it of items) it.logic.forEach((r, i) => {
    const badCond = (r.when || []).some(w => !ids.has(w.q));
    const badTarget = r.do === "jump" ? !(r.target === "end" || pageIds.has(r.target)) : !ids.has(r.target);
    if (badCond || badTarget || !(r.when || []).length) out.push({ owner: it.id, rule: i });
  });
  return out;
}

// ── 4. 驗證 ───────────────────────────────────────────────────────────
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[\d\s\-().]{7,22}$/;
export const isEmail = s => EMAIL_RE.test(String(s || "").trim());
export const isPhone = s => PHONE_RE.test(String(s || "").trim()) && String(s).replace(/\D/g, "").length >= 7;
export const DEFAULT_MAX = { short: 500, long: 10000, email: 200, phone: 40, number: 40, date: 10 };
// 日期只吃 yyyy-mm-dd，而且要是真的有那一天（2 月 30 日不算）。
const isDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };

// 一題的答案對不對。回空字串是沒問題，否則回一句給人看的話。required 是「現在」必不必填（規則算過的）。
export function validate(rawQ, value, en, required) {
  const q = N(rawQ);
  if (!isInput(q)) return "";
  const c = q.config || {};
  const req = required == null ? q.required : !!required;
  if (q.type === "consent") return req && value !== "yes" ? say("consent", en) : "";
  // 好幾格的題：整題存成一段文字，長度照短答的上限。錯的那一句前面帶那一格的名字（boxName）。
  // 2026-12-11 稍晚：必填在每一格上。第一筆的必填格要填；他自己多加、而且開始填了的那一筆，必填格也要填；加了沒填的那一筆不算（存的時候本來就丟掉）。
  // 規則把整題變成必填、可是沒有任何一格標必填的時候，照以前的意思：至少填一格。
  if (isGrid(q)) {
    const txt = gridText(q, value), len = [...txt].length, max = DEFAULT_MAX[q.type] || DEFAULT_MAX.short;
    const bs = boxesOf(q), rows = gridRows(q, value), name = i => boxName(bs[i], i, en) + (en ? ": " : "：");
    if (req) {
      if (!bs.some(b => b.need)) { if (!txt) return say("required", en); }
      if (bs.some(b => b.need)) for (let ri = 0; ri < rows.length; ri++) {
        const r = rows[ri]; if (ri > 0 && !r.some(x => String(x == null ? "" : x).trim())) continue;
        for (let i = 0; i < bs.length; i++) if (bs[i].need && !String(r[i] == null ? "" : r[i]).trim()) return name(i) + say("boxReq", en);
      }
    }
    if (!txt) return "";
    // 每一格照它自己的種類驗（email 要像 email、選的要在選項裡、字數…）。
    for (const r of rows) for (let i = 0; i < bs.length; i++) {
      const m = cellProblem(bs[i], r[i], en);
      if (m) return name(i) + m;
    }
    return len > max ? say("maxLen", en, { n: max, m: len }) : "";
  }
  if (isEmpty(value)) return req ? say("required", en) : "";
  if (q.type === "multi") {
    const list = asList(value);
    const bad = list.find(v => !q.options.includes(v) && !c.other);
    if (bad != null) return say("option", en);
    if (list.some(v => !q.options.includes(v) && !String(v).trim())) return say("otherEmpty", en);
    return "";
  }
  const s = String(value).trim();
  if ((q.type === "single" || q.type === "dropdown") && s === OTHER) return say("otherEmpty", en);
  if (q.type === "single" || q.type === "dropdown") return (q.options.includes(s) || c.other) ? "" : say("option", en);
  if (q.type === "scale") { const n = num(s); return (n == null || n !== Math.round(n) || n < c.scale_min || n > c.scale_max) ? say("scale", en) : ""; }
  if (q.type === "email" && !isEmail(s)) return say("email", en);
  if (q.type === "phone" && !isPhone(s)) return say("phone", en);
  if (q.type === "date" && !isDate(s)) return say("date", en);
  if (q.type === "number") {
    const n = num(s);
    if (n == null) return say("number", en);
    if (num(c.min) != null && n < num(c.min)) return say("numMin", en, { n: num(c.min) });
    if (num(c.max) != null && n > num(c.max)) return say("numMax", en, { n: num(c.max) });
    return "";
  }
  if (q.type === "short" || q.type === "long") {
    const len = [...s].length;
    const max = Math.min(num(c.max_len) || DEFAULT_MAX[q.type], DEFAULT_MAX[q.type]);
    if (num(c.min_len) && len < num(c.min_len)) return say("minLen", en, { n: num(c.min_len) });
    if (len > max) return say("maxLen", en, { n: max, m: len });
  }
  return "";
}
// 一格在錯誤訊息裡叫什麼：那一格的名字（提示字），太長的截短；沒有名字就叫「第 n 格」。
function boxName(b, i, en) {
  const n = String((b && b.placeholder) || "").trim();
  return n ? ([...n].length > 24 ? [...n].slice(0, 24).join("") + "…" : n) : say("boxN", en, { n: i + 1 });
}
// 好幾格的題裡的一格：空的不管（必填另外看），有填就照那一格的種類驗。年份那一種這裡不驗（個人連結那一頁自己有一句更清楚的）。
// 短答、長答照那一格自己的字數（2026-12-11 稍晚起每一格可以設）。
function cellProblem(b, s, en) {
  const v = String(s == null ? "" : s).trim(), k = cellKind(b);
  if (!v || k === "yr" || k === "file") return "";
  // 選「其他」再自己寫的（2026-12-11 稍晚）：寫的字照收，寫回名單時記成 other（lvCode）。
  if (k === "lv") return "";
  if (k === "consent") return v === "yes" ? "" : say("option", en);
  if (k === "multi") { const list = v.split(MSEP); return list.includes(OTHER) ? say("otherEmpty", en) : validate(cellQ(b), list, en, false); }
  return validate(cellQ(b), k === "long" ? s : v, en, false);
}
// 一頁（或整份，pageIdx 是 null）裡看得到的題逐題驗。回 { 題目 id: 那一句 }。
export function validateAll(ev, answers, en, pageIdx) {
  const out = {};
  for (const it of ev.items) {
    if (!isInput(it) || ev.hidden.has(it.id)) continue;
    if (pageIdx != null && ev.pageOf[it.id] !== pageIdx) continue;
    const m = validate(it, answers[it.id], en, ev.required.has(it.id));
    if (m) out[it.id] = m;
  }
  return out;
}

// 檔案在上傳前先擋一次（大小、種類）。伺服器那一端的 bucket 也有上限，這裡是讓人當下就知道。
export function fileProblem(rawQ, file, en) {
  const q = N(rawQ);
  if (!file) return "";
  const k = FILE_KINDS[q.config.accept] || FILE_KINDS.any;
  if (file.size > q.config.max_mb * 1024 * 1024) return say("fileBig", en, { n: q.config.max_mb });
  const ext = String(file.name || "").split(".").pop().toLowerCase();
  if (!k.mime.includes(file.type) && !k.ext.includes(ext)) return say("fileType", en, { t: en ? k.en : k.zh });
  return "";
}
// 上傳的檔案放在哪：<表單>/<本人>/<題目>-<亂數>.<副檔名>。**不放原本的檔名**：檔名常常就是學生的全名。
export function uploadPath(formId, userId, qid, fileName, rand) {
  const ext = String(fileName || "").split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  const r = rand || Math.random().toString(36).slice(2, 10);
  return `${formId}/${userId}/${qid}-${r}.${ext}`;
}
// 2027-03-08：一條上傳檔案的路徑是不是落在 <表單>/<資料夾>/ 底下（剛好三段、沒有 ..）。dir 是那一個資料夾（字串），
// 或是資料夾該長的樣子（RegExp）。結果頁用它決定要不要給「打開檔案」那顆鈕：好幾格的題資料庫只看得到一段文字，所以在畫面這裡再擋一次。
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const HASH_RE = /^[0-9a-f]{64}$/;
export function fileIn(path, formId, dir) {
  const s = String(path == null ? "" : path).trim(), p = s.split("/");
  if (p.length !== 3 || s.includes("..") || !formId || p[0] !== String(formId) || !p[2]) return false;
  return dir instanceof RegExp ? dir.test(p[1]) : !!dir && p[1] === String(dir);
}

// ── 5. 送出 ───────────────────────────────────────────────────────────
// 存進資料庫一律是文字：多選用換行接起來（application_answers.value 的欄位註解）。
export const toText = (q, v) => isGrid(q) ? gridText(q, v) : Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean).join("\n") : String(v == null ? "" : v).trim();
export const fromText = (q, s) => isGrid(q) ? gridRows(q, String(s == null ? "" : s)) : (q && q.type === "multi") ? String(s || "").split("\n").map(x => x.trim()).filter(Boolean) : String(s == null ? "" : s);
// 只送看得到、會收答案的題。藏起來的題連那一格都不送（Paul 的規格：藏起來的答案不送出）。
export function collect(ev, answers) {
  return ev.items.filter(it => isInput(it) && !ev.hidden.has(it.id))
    .map(it => ({ q: it.id, v: toText(it, answers[it.id]) }));
}

// ── 6. 從網址帶入、隱藏欄位 ───────────────────────────────────────────
// ?q_<代號>=值 帶入那一題（代號是編輯器「進階」裡那一格）。多選用逗號隔開。帶不進去的值（不在選項裡）就不帶。
export function prefill(rawItems, search) {
  const p = new URLSearchParams(search || "");
  const out = {};
  for (const it of rawItems.map(normalize)) {
    if (!it.key || !isInput(it) || it.type === "file") continue;
    const v = p.get("q_" + it.key);
    if (v == null) continue;
    const s = v.slice(0, 500);
    if (it.type === "multi") { const list = s.split(",").map(x => x.trim()).filter(x => it.options.includes(x)); if (list.length) out[it.id] = list; continue; }
    if ((it.type === "single" || it.type === "dropdown") && !it.options.includes(s)) continue;
    if (it.type === "consent") continue;   // 同意要本人勾，網址不能幫他勾
    out[it.id] = s;
  }
  return out;
}
// 隱藏欄位：表單設定裡列的名字（例如 from、utm_source），從網址讀，跟著這一份存起來。值限 200 字。
// 名字只准英文、數字、底線與減號，免得有人在網址上塞奇怪的東西進 jsonb。
export const cleanHiddenNames = list => [...new Set((Array.isArray(list) ? list : String(list || "").split(/[\s,，、]+/))
  .map(s => String(s).trim()).filter(s => /^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(s)))].slice(0, 10);
export function hiddenFrom(names, search) {
  const p = new URLSearchParams(search || "");
  const out = {};
  for (const n of cleanHiddenNames(names)) { const v = p.get(n); if (v != null && v !== "") out[n] = v.slice(0, 200); }
  return out;
}

// ── 7. 表單什麼時候自己關起來 ─────────────────────────────────────────
// 回 "" 是開著；"closed" 狀態不是開放或過了截止時間；"not_yet" 還沒到開放時間；"full" 收滿了。
export function closedReason(form, now, count) {
  const t = now == null ? Date.now() : (now instanceof Date ? now.getTime() : now);
  if (!form || form.status !== "open") return "closed";
  if (form.opens_at && new Date(form.opens_at).getTime() > t) return "not_yet";
  if (form.closes_at && new Date(form.closes_at).getTime() < t) return "closed";
  if (form.max_responses && count != null && count >= form.max_responses) return "full";
  if (form.is_full) return "full";
  return "";
}

// ── 8. 草稿（重新整理不會不見）─────────────────────────────────────────
// localStorage，每一句都包 try：無痕視窗或擋了網站資料的瀏覽器會丟例外，那時候照樣能填，只是不留。
// 十四天沒動就當作沒有（共用電腦上不要留太久）。送出成功就清掉。
export const DRAFT_DAYS = 14;
export const draftKey = (formId, userId) => `bt.form.draft.${formId}.${userId || "anon"}`;
export function draftLoad(key, now) {
  try {
    const raw = typeof localStorage !== "undefined" && localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object" || !d.answers) return null;
    if ((now || Date.now()) - (d.t || 0) > DRAFT_DAYS * 86400000) { draftClear(key); return null; }
    return d;
  } catch (e) { return null; }
}
// meta 是隱藏欄位的值（例如 ?from=ig）：登入要離開這一頁，回來的時候網址上已經沒有那些參數了，所以跟著草稿存。
export function draftSave(key, answers, page, meta) {
  if (!key) return false;
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), page: page || 0, answers: answers || {}, meta: meta || {} })); return true; } catch (e) { return false; }
}
export function draftClear(key) { if (!key) return; try { localStorage.removeItem(key); } catch (e) { /* 無痕視窗就算了 */ } }

// ── 9. 畫一題 ─────────────────────────────────────────────────────────
// opts：{ en, err, required, disabled, n }。n 是題號（不給就不印）。值是那一題現在的答案。
export function questionHTML(rawQ, value, opts) {
  const q = N(rawQ);
  const o = opts || {}, en = !!o.en;
  if (q.type === "page") return "";
  if (q.type === "heading") return `<div class="fx-q fx-head" data-fx="${esc(q.id)}"><h3 class="fx-h">${esc(q.label)}</h3>${q.help ? `<p class="fx-help">${esc(q.help)}</p>` : ""}</div>`;
  if (q.type === "text") return `<div class="fx-q fx-txt" data-fx="${esc(q.id)}">${q.label ? `<p class="fx-lead">${esc(q.label).replace(/\n/g, "<br>")}</p>` : ""}${q.help ? `<p class="fx-help">${esc(q.help).replace(/\n/g, "<br>")}</p>` : ""}</div>`;
  const id = "fx-" + q.id, req = o.required == null ? q.required : o.required;
  // 好幾格、而且有格子自己標必填的題：星號在那幾格上，題目後面不再寫「必填」（不然看起來每一格都要填）。
  const reqTag = req && !(boxNeeds(q).some(Boolean) && boxesOf(q).length > 1) ? ` <span class="fx-req">*${en ? "required" : "必填"}</span>` : "";
  const errId = id + "-err";
  const lab = q.type === "consent" ? "" : (isChoice(q) && q.type !== "dropdown") || q.type === "scale"
    ? `<p class="fx-label" id="${id}-l">${o.n ? `<span class="fx-n">${o.n}.</span> ` : ""}${esc(q.label)}${reqTag}</p>`
    : `<label class="fx-label" for="${id}">${o.n ? `<span class="fx-n">${o.n}.</span> ` : ""}${esc(q.label)}${reqTag}</label>`;
  return `<div class="fx-q${o.err ? " fx-bad" : ""}" data-fx="${esc(q.id)}">
    ${lab}
    ${q.help && q.type !== "consent" ? `<p class="fx-help">${esc(q.help).replace(/\n/g, "<br>")}</p>` : ""}
    ${fieldHTML(q, value, o, id, errId, reqTag)}
    <p class="fx-err" id="${errId}" role="alert"${o.err ? "" : " hidden"}>${esc(o.err || "")}</p>
  </div>`;
}
function fieldHTML(q, value, o, id, errId, reqTag) {
  const en = !!o.en, dis = o.disabled ? " disabled" : "", c = q.config || {};
  const desc = ` aria-describedby="${errId}"${o.err ? ' aria-invalid="true"' : ""}`;
  const v = value == null ? "" : value;
  if (isGrid(q)) return gridHTML(q, value, o, id, errId);
  // o.nm、o.otherAttr、o.upAttr：好幾格的題把其中一格交給這一支畫的時候給的（名字要每一筆每一格不一樣，見 gridHTML）。
  const nm = o.nm || ` name="${esc(id)}" data-fxq="${esc(q.id)}"`;
  const otherAttr = o.otherAttr || `data-fxother="${esc(q.id)}"`;
  const ph = c.placeholder ? ` placeholder="${esc(c.placeholder)}"` : "";
  switch (q.type) {
    case "long": return `<textarea id="${id}"${nm}${desc}${ph}${dis} maxlength="${Math.min(num(c.max_len) || DEFAULT_MAX.long, DEFAULT_MAX.long)}">${esc(v)}</textarea>`;
    case "email": return `<input id="${id}"${nm}${desc}${ph}${dis} type="email" inputmode="email" autocomplete="email" spellcheck="false" value="${esc(v)}">`;
    case "phone": return `<input id="${id}"${nm}${desc}${ph}${dis} type="tel" inputmode="tel" autocomplete="tel" value="${esc(v)}">`;
    case "number": return `<input id="${id}"${nm}${desc}${ph}${dis} type="text" inputmode="decimal" value="${esc(v)}">`;
    case "date": return `<input id="${id}"${nm}${desc}${dis} type="date" value="${esc(v)}">`;
    case "dropdown": { const so = c.other ? selOther(OTHER, v, q.options, otherAttr, en, dis) : { pick: v, after: "" };
      return `<select id="${id}"${nm}${desc}${dis}${c.other ? ` data-fxsother="${OTHER}"` : ""}><option value="">${esc(say("pick", en))}</option>${q.options.map(x => `<option${x === so.pick ? " selected" : ""}>${esc(x)}</option>`).join("")}${
        c.other ? `<option value="${OTHER}"${so.pick === OTHER ? " selected" : ""}>${esc(say("other", en))}</option>` : ""}</select>${so.after}`; }
    case "single": case "multi": {
      const t = q.type === "single" ? "radio" : "checkbox";
      const have = asList(v);
      const otherVal = have.find(h => !q.options.includes(h));
      const opts = q.options.map((x, i) => `<label class="fx-opt"><input type="${t}"${nm} value="${esc(x)}"${have.includes(x) ? " checked" : ""}${dis}><span>${esc(x)}</span></label>`).join("");
      const other = c.other ? `<label class="fx-opt fx-other"><input type="${t}"${nm} value="${OTHER}"${otherVal != null ? " checked" : ""}${dis}><span>${esc(say("other", en))}</span>
        <input type="text" class="fx-other-in" ${otherAttr} aria-label="${esc(say("otherPh", en))}" placeholder="${esc(say("otherPh", en))}" value="${esc(otherVal && otherVal !== OTHER ? otherVal : "")}"${dis} maxlength="200"></label>` : "";
      return `<div class="fx-opts" role="${q.type === "single" ? "radiogroup" : "group"}" aria-labelledby="${id}-l"${desc}>${opts}${other}</div>`;
    }
    case "scale": {
      const nums = []; for (let n = c.scale_min; n <= c.scale_max; n++) nums.push(n);
      return `<div class="fx-scale" role="radiogroup" aria-labelledby="${id}-l"${desc}>
        <div class="fx-nums">${nums.map(n => `<label class="fx-num"><input type="radio"${nm} value="${n}"${String(v) === String(n) ? " checked" : ""}${dis}><span>${n}</span></label>`).join("")}</div>
        ${c.min_label || c.max_label ? `<div class="fx-ends"><span>${esc(c.min_label || "")}</span><span>${esc(c.max_label || "")}</span></div>` : ""}</div>`;
    }
    case "consent": return `<label class="fx-opt fx-consent"><input type="checkbox" id="${id}"${nm}${desc} value="yes"${v === "yes" ? " checked" : ""}${dis}><span><b>${esc(q.label || say("agree", en))}</b>${reqTag}${q.help ? `<span class="fx-help fx-chelp">${esc(q.help).replace(/\n/g, "<br>")}</span>` : ""}</span></label>`;
    case "file": {
      const k = FILE_KINDS[c.accept] || FILE_KINDS.any;
      const accept = k.mime.concat(k.ext.map(e => "." + e)).join(",");
      // 2027-03-09：寫回名單照片的那一格多一張小圖（o.thumb，只收 https 的網址：people bucket 的公開網址）。
      const th = /^https:\/\//.test(String(o.thumb || "")) ? `<img class="fx-thumb" src="${esc(o.thumb)}" alt="${esc(o.thumbAlt || "")}">` : "";
      return `<div class="fx-file" data-fxfile="${esc(q.id)}">${th}
        ${v ? `<p class="fx-done">${o.fileName ? `${esc(say("uploaded", en))}<b>${esc(o.fileName)}</b>` : esc(say("uploadedOne", en))}</p>` : ""}
        <label class="fx-pick${o.uploading ? " busy" : ""}"><input type="file" id="${id}" data-fxup="${esc(q.id)}"${o.upAttr || ""} accept="${esc(accept)}"${desc}${dis || (o.uploading ? " disabled" : "")}><span>${esc(o.uploading ? say("uploading", en) : v ? say("replace", en) : say("upload", en))}</span></label>
        <p class="fx-help">${esc(say("fileHint", en, { n: c.max_mb, t: en ? k.en : k.zh }))}</p></div>`;
    }
    default: return `<input id="${id}"${nm}${desc}${ph}${dis} type="text" value="${esc(v)}" maxlength="${Math.min(num(c.max_len) || DEFAULT_MAX.short, DEFAULT_MAX.short)}">`;
  }
}
// 下拉選單的「其他」（2026-12-11 稍晚，Paul：「for others, can there be a like actual others where people can fill out their own… added to all my form editor」）：
// 選到那一個（data-fxsother 記著是哪一個值：一般下拉是 OTHER，「學校：哪一種」是 other），緊接著的那一格打開讓人自己寫（bindGrid 那一支切 hidden）。
// cur 是存著的值：不在選項裡的字就是當初自己寫的，選單停在「其他」、那一格放回那些字。
function selOther(trig, cur, known, attr, en, dis) {
  const s = String(cur == null ? "" : cur), mine = s !== "" && s !== trig && s !== OTHER && !known.includes(s), on = mine || s === trig || s === OTHER;
  return { pick: on ? trig : s, after: `<input type="text" class="fx-selo" ${attr} aria-label="${esc(say("otherPh", en))}" placeholder="${esc(say("otherPh", en))}" value="${esc(mine ? s : "")}" maxlength="200"${dis}${on ? "" : " hidden"}>` };
}
// 好幾格的題：一筆一排。可以加好幾筆的題最下面有一顆「再加一筆」，每一筆右邊有一顆拿掉（只剩一筆的時候不畫）。按鈕在 bindGrid。
// 打字的格子（短答、Email、電話、數字）、下拉與年份排在同一行；長答、單選、多選、分數、同意、上傳檔案那幾種自己佔一行，上面印那一格的名字。
function gridHTML(q, value, o, id, errId) {
  const en = !!o.en, dis = o.disabled ? " disabled" : "", c = q.config || {};
  const desc = ` aria-describedby="${errId}"${o.err ? ' aria-invalid="true"' : ""}`;
  const nm = ` name="${esc(id)}" data-fxq="${esc(q.id)}"`;
  const bs = boxesOf(q), rows = gridRows(q, value), rep = !!c.repeat, kinds = bs.map(cellKind);
  const firstYr = kinds.indexOf("yr"), blocky = kinds.some(k => BLOCK_KINDS.includes(k));
  const TEXTY = { email: ' type="email" inputmode="email" autocomplete="email" spellcheck="false"', phone: ' type="tel" inputmode="tel" autocomplete="tel"', number: ' type="text" inputmode="decimal"', short: ' type="text"' };
  // 第一個年份格前面放一個看不到的斷點（fx-brk）：位子不夠的時候從這裡折成兩行，名字一行、兩個年份一行（樣式用 container query 決定要不要折）。
  // 必填的格子（2026-12-11 稍晚）：提示字後面一個「*」，讀螢幕的人聽到「必填」。他自己多加的那幾筆照樣標（開始填了就要填完）。
  const star = bi => bs[bi].need ? " *" : "", reqA = bi => bs[bi].need ? ' aria-required="true"' : "";
  // o.hideBox（2026-12-11）：這幾格不畫，值照舊帶著（個人連結那一頁：登入用的 email 搬到最上面，題目裡連到同一格的就不再問一次）。
  const off = o.hideBox || [];
  const row = (r, ri) => `<div class="fx-grow${blocky ? " fx-gblk" : ""}" data-fxrow>${bs.map((b, bi) => { if (off.includes(bi)) return `<input type="hidden" data-fxbox="${bi}" value="${esc(r[bi])}">`; const k = kinds[bi], lab = (b.placeholder || say("boxN", en, { n: bi + 1 })) + (b.need ? (en ? " (required)" : "（必填）") : ""), brk = bi === firstYr && bi > 0 ? '<i class="fx-brk" aria-hidden="true"></i>' : "";
    const idAt = (ri === 0 && bi === 0 ? ` id="${id}"` : "") + reqA(bi), bx = ` data-fxbox="${bi}"`, phs = esc((b.placeholder || "") + (b.placeholder ? star(bi) : ""));
    // 連到「學校：哪一種」的那一格是下拉（值是 middle、high、university、other，名單上存的就是這個）；連到年份的是四位數的窄格。
    // 選「其他」的人多一格自己寫（「其他」那一種沒關掉才有）。
    if (k === "lv") { const ch = lvChoices(b, en, r[bi]), ot = ch.some(x => x.v === "other"), so = ot ? selOther("other", r[bi], ch.map(x => x.v), `data-fxbother="${bi}"`, en, dis) : { pick: r[bi], after: "" };
      return `<select${idAt}${nm}${bx} class="fx-lv"${desc}${dis} aria-label="${esc(lab)}"${ot ? ' data-fxsother="other"' : ""}><option value="">${esc((b.placeholder || say("lvPick", en)) + star(bi))}</option>${
      ch.map(x => `<option value="${x.v}"${so.pick === x.v ? " selected" : ""}>${esc(x.label)}</option>`).join("")}</select>${so.after}`; }
    // 結束年那一格（學校的畢業年、工作的結束年）旁邊一個「現在還在念／還在做」：勾起來年份格就收起來，值是 NOW（2026-12-11）。收起來是樣式做的（:has），新加的一筆不用另外處理。
    if (k === "yr" && nowCell(b.to) && !b.nowoff) { const now = r[bi] === NOW;
      return `${brk}<span class="fx-yrw"><input${idAt}${nm}${bx} class="fx-yr" inputmode="numeric"${desc}${dis} type="text" value="${now ? "" : esc(r[bi])}" placeholder="${phs}" aria-label="${esc(lab)}" maxlength="4"><label class="fx-now"><input type="checkbox" data-fxnow="${bi}"${now ? " checked" : ""}${dis}><span>${esc(b.nowl || say(b.to === "work.to" ? "nowWork" : "nowSchool", en))}</span></label></span>`; }
    if (k === "yr") return `${brk}<input${idAt}${nm}${bx} class="fx-yr" inputmode="numeric"${desc}${dis} type="text" value="${esc(r[bi])}" placeholder="${phs}" aria-label="${esc(lab)}" maxlength="4">`;
    if (k === "short") return `<input${idAt}${nm}${bx}${desc}${dis} type="text" value="${esc(r[bi])}" placeholder="${phs}" aria-label="${esc(lab)}" maxlength="200">`;
    if (TEXTY[k]) return `<input${idAt}${nm}${bx} class="fx-gin"${desc}${dis}${TEXTY[k]} value="${esc(r[bi])}" placeholder="${phs}" aria-label="${esc(lab)}" maxlength="200">`;
    if (k === "dropdown") { const so = b.other ? selOther(OTHER, r[bi], b.options || [], `data-fxbother="${bi}"`, en, dis) : { pick: r[bi], after: "" };
      return `<select${idAt}${nm}${bx} class="fx-gsel"${desc}${dis} aria-label="${esc(lab)}"${b.other ? ` data-fxsother="${OTHER}"` : ""}><option value="">${esc((b.placeholder || say("pick", en)) + star(bi))}</option>${(b.options || []).map(x => `<option${x === so.pick ? " selected" : ""}>${esc(x)}</option>`).join("")}${
        b.other ? `<option value="${OTHER}"${so.pick === OTHER ? " selected" : ""}>${esc(say("other", en))}</option>` : ""}</select>${so.after}`; }
    if (k === "date") return `<label class="fx-cell fx-cell-i">${b.placeholder ? `<span class="fx-clab">${esc(b.placeholder)}${b.need ? ' <span class="fx-bstar" aria-hidden="true">*</span>' : ""}</span>` : ""}<input${idAt}${nm}${bx}${desc}${dis} type="date" value="${esc(r[bi])}" aria-label="${esc(lab)}"></label>`;
    // 自己佔一行的那幾種：借一題的畫法（fieldHTML），名字每一筆每一格不一樣（單選的圓點是靠名字分組的）。
    const cid = `${id}-r${ri}-b${bi}`, cv = k === "multi" ? String(r[bi] || "").split(MSEP).filter(Boolean) : r[bi];
    const inner = fieldHTML(cellQ(b, q.id), cv, { en, disabled: o.disabled, nm: ` name="${esc(cid)}" data-fxq="${esc(q.id)}"${bx}`, otherAttr: `data-fxother="${esc(q.id)}" data-fxbother="${bi}"`, upAttr: ` data-fxupbox="${bi}"`,
      uploading: !!(o.upMap && o.upMap[q.id + "~" + ri + "~" + bi]), fileName: (o.nameMap && r[bi] && o.nameMap[r[bi]]) || "", thumb: (o.thumbMap && r[bi] && o.thumbMap[r[bi]]) || "" }, cid, errId, "");
    return `<div class="fx-cell fx-cell-${k}" data-fxcell="${bi}">${b.placeholder && k !== "consent" ? `<span class="fx-clab" id="${esc(cid)}-l">${esc(b.placeholder)}${b.need ? ' <span class="fx-bstar" aria-hidden="true">*</span>' : ""}</span>` : ""}${inner}${k === "file" ? `<input type="hidden"${bx} value="${esc(r[bi])}">` : ""}</div>`; }).join("")}${
    rep ? `<button type="button" class="fx-delrow" data-fxdelrow aria-label="${esc(say("delRow", en))}" title="${esc(say("delRow", en))}"${dis}${rows.length < 2 ? " hidden" : ""}>×</button>` : ""}</div>`;
  return `<div class="fx-grid fx-g${Math.max(1, bs.length - off.length)}" data-fxgrid="${esc(q.id)}" data-max="${ROW_MAX}">${rows.map(row).join("")}${
    rep ? `<button type="button" class="fx-addrow" data-fxaddrow${dis}${rows.length >= ROW_MAX ? " hidden" : ""}>＋ ${esc(say("addRow", en))}</button>` : ""}</div>`;
}

// 進度條：只有一頁以上才畫。數字是「這一頁在這條路上排第幾」，路徑會跟著答案變（有跳頁的時候總頁數會變）。
export function progressHTML(step, total, en) {
  if (!total || total < 2) return "";
  const pct = Math.round(step / total * 100);
  return `<div class="fx-prog" role="progressbar" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${step}" aria-label="${esc(say("step", en, { i: step, n: total }))}">
    <div class="fx-bar"><i style="width:${pct}%"></i></div><span>${esc(say("step", en, { i: step, n: total }))}</span></div>`;
}

// 從畫面上讀一題的答案。root 是包著整份表單的那一個元素。
export function readValue(root, rawQ) {
  const q = N(rawQ);
  const sel = `[data-fxq="${cssq(q.id)}"]`;
  if (q.type === "multi" || q.type === "single") {
    const picked = [...root.querySelectorAll(sel + ":checked")].map(i => i.value);
    const oi = root.querySelector(`[data-fxother="${cssq(q.id)}"]`);
    const list = picked.map(p => p === OTHER ? (oi ? oi.value.trim() : "") : p).filter(x => x !== "" || picked.includes(OTHER));
    // 選了「其他」卻還沒寫字：記成 OTHER，畫面才留得住那個圓點，驗證也說得出「寫一下是什麼」。
    if (q.type === "single") return picked[0] === OTHER && !list[0] ? OTHER : (list.length ? list[0] : "");
    return list;
  }
  if (q.type === "scale") { const el = root.querySelector(sel + ":checked"); return el ? el.value : ""; }
  if (q.type === "consent") { const el = root.querySelector(sel); return el && el.checked ? "yes" : ""; }
  if (q.type === "file") return null;   // 檔案的值是上傳完的路徑，由 runner 記著，不從畫面讀
  if (isGrid(q)) {
    const g = root.querySelector(`[data-fxgrid="${cssq(q.id)}"]`);
    const kinds = boxesOf(q).map(cellKind);
    return g ? [...g.querySelectorAll("[data-fxrow]")].map(r => kinds.map((k, bi) => readCell(r, bi, k))) : gridRows(q, "");
  }
  const el = root.querySelector(sel);
  if (el && el.dataset && el.dataset.fxsother === OTHER && el.value === OTHER) { const oi = root.querySelector(`[data-fxother="${cssq(q.id)}"]`); return (oi && oi.value.trim()) || OTHER; }
  return el ? el.value : "";
}
// 好幾格的題裡的一格：一律讀成一段字（多選是選到的用「；」接起來；選了「其他」還沒寫字記成 OTHER，驗證才說得出「寫一下是什麼」）。
function readCell(row, bi, kind) {
  const els = [...row.querySelectorAll(`[data-fxbox="${bi}"]`)];
  if (kind === "single" || kind === "multi") {
    const oi = row.querySelector(`[data-fxbother="${bi}"]`);
    const list = els.filter(e => e.checked).map(e => e.value === OTHER ? ((oi && oi.value.trim().split(MSEP).join(" ")) || OTHER) : e.value);
    return kind === "single" ? (list[0] || "") : list.join(MSEP);
  }
  if (kind === "scale") { const el = els.find(e => e.checked); return el ? el.value : ""; }
  if (kind === "consent") return els[0] && els[0].checked ? "yes" : "";
  const now = row.querySelector && row.querySelector(`[data-fxnow="${bi}"]`); if (now && now.checked) return NOW;
  // 下拉選了「其他」：讀自己寫的那一格（一般下拉沒寫字記成 OTHER，驗證說得出「寫一下是什麼」；「學校：哪一種」沒寫字就是 other）。
  const so = els[0] && els[0].dataset && els[0].dataset.fxsother;
  if (so && els[0].value === so) { const oi = row.querySelector(`[data-fxbother="${bi}"]`), w = oi ? oi.value.trim().split(MSEP).join(" ") : ""; return w || so; }
  return els[0] ? els[0].value : "";
}
const cssq = s => String(s).replace(/["\\]/g, "\\$&");
// 「再加一筆」與拿掉一筆：整份文件只掛一次（ensureStyle 順手掛）。加完、拿掉之後丟一個 input 事件，
// 畫這一題的那一頁（報名表、回饋表、個人連結）本來就在聽 input，會照舊把值讀回去，不用各自再接。
function bindGrid(doc) {
  if (!doc || !doc.addEventListener || doc.__fxGrid) return;
  doc.__fxGrid = true;
  doc.addEventListener("click", e => {
    const t = e.target && e.target.closest ? e.target.closest("[data-fxaddrow],[data-fxdelrow]") : null; if (!t) return;
    const g = t.closest("[data-fxgrid]"); if (!g) return;
    const rows = () => [...g.querySelectorAll("[data-fxrow]")];
    let focus = null;
    if (t.hasAttribute("data-fxaddrow")) {
      const last = rows().pop(); if (!last || rows().length >= Number(g.dataset.max || ROW_MAX)) return;
      const nu = last.cloneNode(true);
      // 新的一筆：格子清空（單選、多選的圓點是取消勾選，不能把它的值清掉）；單選靠名字分組，所以名字換一個這一題裡沒用過的。
      const seq = g.dataset.seq = String(Number(g.dataset.seq || rows().length) + 1);
      for (const x of nu.querySelectorAll("[id]")) x.removeAttribute("id");
      for (const x of nu.querySelectorAll(".fx-done, .fx-phs")) x.remove();
      for (const i of nu.querySelectorAll("input,select,textarea")) {
        if (i.type === "radio" || i.type === "checkbox") { i.checked = false; i.removeAttribute("checked"); } else i.value = "";
        if (i.classList.contains("fx-selo")) i.hidden = true;   // 下拉清空了，自己寫的那一格跟著收起來
        i.classList.remove("fx-phon");
        if (i.name) i.name = i.name.replace(/-r\d+-b(\d+)$/, "-r" + seq + "-b$1");
        i.removeAttribute("aria-invalid");
      }
      g.insertBefore(nu, t); focus = nu.querySelector("input:not([type=hidden]),select,textarea");
    } else if (rows().length > 1) {
      const r = t.closest("[data-fxrow]"), keepId = r.querySelector("[data-fxbox][id]");
      r.remove();
      if (keepId) { const f = g.querySelector("[data-fxrow] [data-fxbox]"); if (f) f.id = keepId.id; }   // <label for> 要一直指得到第一格
    }
    const n = rows().length;
    for (const d of g.querySelectorAll("[data-fxdelrow]")) d.hidden = n < 2;
    const add = g.querySelector("[data-fxaddrow]"); if (add) add.hidden = n >= Number(g.dataset.max || ROW_MAX);
    const W = doc.defaultView || {}, first = g.querySelector("[data-fxbox]") || g;   // 事件從一格 input 發出去：聽的人是看 target 上的題目代號
    if (W.Event) first.dispatchEvent(new W.Event("input", { bubbles: true }));
    if (focus) focus.focus();
  });
  // 下拉選了「其他」：緊接著那一格打開、游標放過去；換成別的就收起來（寫過的字留著，換回來還在）。
  doc.addEventListener("change", e => {
    const s = e.target; if (!s || s.tagName !== "SELECT" || !s.dataset || !s.dataset.fxsother) return;
    const w = s.nextElementSibling; if (!w || !w.classList || !w.classList.contains("fx-selo")) return;
    const on = s.value === s.dataset.fxsother; w.hidden = !on; if (on) w.focus();
  });
  bindPh(doc);
}
// 提示字太長、格子放不下（2026-12-11 稍晚，Paul：「can there be a animation of like sliding… just shift it to the left and then people can see」）：
// 滑鼠移上去或點進去、格子還空著的時候，提示字慢慢往左滑到看得到結尾，停一下再滑回來，一直重複到離開或開始打字。
// 做法：原生的提示字變透明（fx-phon），上面疊一層一樣字型、一樣位置的字（fx-phs）在動。放得下的提示字什麼都不做。
// 開了「減少動態效果」就不滑，改成滑鼠停著跳出完整的那一句（title）。
const PH_SEL = ".fx-q input[placeholder], .fx-grid input[placeholder]";
function bindPh(doc) {
  const W = doc.defaultView; if (!W || !W.getComputedStyle) return;
  const ok = i => i && i.tagName === "INPUT" && i.matches && i.matches(PH_SEL) && !/^(checkbox|radio|file|hidden)$/.test(i.type);
  const off = i => { if (i.__fxPh) { i.__fxPh.remove(); i.__fxPh = null; } i.classList.remove("fx-phon"); };
  const on = i => {
    if (i.__fxPh || i.value || i.hidden || !i.placeholder || !i.offsetParent) return;
    const cs = W.getComputedStyle(i), px = n => parseFloat(cs[n]) || 0;
    const room = i.clientWidth - px("paddingLeft") - px("paddingRight"); if (room <= 0) return;
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const ctx = (on.cv || (on.cv = doc.createElement("canvas"))).getContext("2d"); if (!ctx) return;
    ctx.font = font; const need = ctx.measureText(i.placeholder).width; if (need <= room + 1) return;
    if (W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches) { if (!i.title) i.title = i.placeholder; return; }
    const d = Math.ceil(need - room + 6);
    let pc = ""; try { pc = W.getComputedStyle(i, "::placeholder").color; } catch (_) { /* 舊瀏覽器 */ }
    const box = doc.createElement("span"); box.className = "fx-phs"; box.setAttribute("aria-hidden", "true");
    Object.assign(box.style, { left: (i.offsetLeft + px("borderLeftWidth") + px("paddingLeft")) + "px", top: (i.offsetTop + px("borderTopWidth")) + "px",
      width: room + "px", height: i.clientHeight + "px", font, letterSpacing: cs.letterSpacing, color: pc && pc !== cs.color ? pc : "GrayText" });
    const tx = doc.createElement("span"); tx.textContent = i.placeholder;
    tx.style.setProperty("--d", -d + "px"); tx.style.animationDuration = Math.max(6, d / 16).toFixed(1) + "s";
    box.appendChild(tx); i.after(box); i.__fxPh = box; i.classList.add("fx-phon");
  };
  doc.addEventListener("focusin", e => { if (ok(e.target)) on(e.target); });
  doc.addEventListener("mouseover", e => { if (ok(e.target)) on(e.target); });
  doc.addEventListener("focusout", e => { const i = e.target; if (ok(i) && !i.matches(":hover")) off(i); });
  doc.addEventListener("mouseout", e => { const i = e.target; if (ok(i) && doc.activeElement !== i) off(i); });
  doc.addEventListener("input", e => { const i = e.target; if (!ok(i)) return; if (i.value) off(i); else if (doc.activeElement === i) on(i); });
}

// ── 10. 樣式 ──────────────────────────────────────────────────────────
// 引擎畫的東西自己帶樣式（shared/ 只多這一支，不另開 css 檔）。只用 shared/brand.css 的 token。
// 每一頁第一次畫表單時叫 ensureStyle() 塞一次 <style id="fx-style">。
export const CSS = `
/* 同上：後台預覽裡的表單也吃到 admin.css 那個 14px，對外的頁面沒有，預覽才會跟填的人看到的一樣。 */
:where(.fx-q) label{margin-bottom:0}
.fx-form{max-width:40em}
.fx-q{margin:0 0 28px}
.fx-q[hidden]{display:none}
.fx-label{display:block;font-weight:600;font-size:16.5px;line-height:1.5;margin:0 0 4px;color:var(--ink)}
.fx-n{color:rgba(16,42,134,.6);font-weight:600}
.fx-req{color:rgba(16,42,134,.72);font-weight:600;font-size:13.5px;white-space:nowrap}
.fx-help{font-size:13.5px;line-height:1.6;color:rgba(16,42,134,.8);margin:0 0 9px}
.fx-h{font-family:var(--display);font-weight:700;font-size:clamp(20px,2vw,26px);margin:8px 0 4px;color:var(--ink)}
.fx-lead{font-size:16px;line-height:1.7;margin:0 0 6px}
.fx-q input[type=text],.fx-q input[type=email],.fx-q input[type=tel],.fx-q input[type=date],.fx-q textarea,.fx-q select{
  width:100%;font-family:var(--body);font-size:16px;color:var(--ink);padding:12px 14px;
  border:1px solid rgba(16,42,134,.28);border-radius:12px;background:rgba(255,255,255,.75);
  transition:border-color var(--dur-2) var(--ease),background var(--dur-2) var(--ease)}
.fx-q select{appearance:auto}
.fx-q textarea{min-height:130px;line-height:1.65;resize:vertical}
/* 一題好幾格（2026-12-11）：一筆一排，格子平分寬度；手機上一格一行。可以加好幾筆的題，每一筆右邊一顆拿掉、最下面一顆再加一筆。 */
.fx-grid{display:grid;gap:10px}
.fx-grow{display:flex;gap:10px;align-items:center}
.fx-grow>input[type=text],.fx-grow>.fx-gin{flex:1 1 0;min-width:0}
.fx-grow>select.fx-gsel{flex:1 1 160px;min-width:0;width:auto}
/* 每一格有自己的種類（2026-12-11 稍晚）：長答、單選、多選、分數、同意、上傳檔案自己佔一行，上面印那一格的名字；日期是一小格帶名字。 */
.fx-gblk{flex-wrap:wrap;align-items:flex-start}
.fx-cell{flex:1 0 100%;min-width:0}
.fx-cell-i{flex:0 1 200px;display:block}
.fx-clab{display:block;font-weight:600;font-size:14.5px;line-height:1.5;margin:0 0 5px;color:var(--ink)}
.fx-bstar{color:var(--bt-orange);font-weight:700}
.fx-cell textarea{min-height:96px}
.fx-grid:has(.fx-addrow) .fx-gblk{padding:14px;border:1px solid rgba(16,42,134,.16);border-radius:14px;background:rgba(255,255,255,.35)}
.fx-gblk .fx-delrow{margin-left:auto}
.fx-grow input.fx-yr{flex:0 1 128px}
.fx-grow select.fx-lv{flex:0 1 160px;min-width:0;width:auto}
/* 有年份格的那幾排（學校、工作）：一律折成兩行（2026-12-11 稍晚，Paul 傳截圖說排得亂）：第一行名字與「哪一種」，第二行兩個年份加「現在還在念」，
   兩個年份一樣寬、跟那一句排在同一條線上，寬到提示字（例如「哪一年入學 ex. 2018」）放得下。 */
.fx-grow:has(.fx-yr){flex-wrap:wrap;row-gap:12px}
.fx-grow:has(.fx-yr)>input[type=text]:not(.fx-yr),.fx-grow:has(.fx-yr)>.fx-gin{flex:1 1 200px}
.fx-grow:has(.fx-yr) select.fx-lv{flex:0 1 240px}
.fx-brk{display:block;flex:0 0 100%;height:0;margin-top:-12px}
.fx-grow:has(.fx-yr) input.fx-yr{flex:0 1 200px;width:200px;min-width:120px}
/* 結束年那一格與「現在還在念／還在做」（2026-12-11）：勾起來年份格收起來，只留那一句。 */
.fx-grow .fx-yrw{flex:0 1 auto;display:inline-flex;align-items:center;gap:14px;min-width:0;flex-wrap:nowrap}
.fx-yrw:has([data-fxnow]:checked) .fx-yr{display:none}
.fx-q .fx-now{display:inline-flex;align-items:center;gap:8px;margin:0;font:500 15px var(--body);color:var(--ink);white-space:nowrap;cursor:pointer}
/* 可以加好幾筆的學校、工作：一筆一張淡淡的卡，兩筆不會黏在一起；拿掉這一筆的 × 排在第一行的最右邊（order），第二行留給兩個年份與那個勾。 */
.fx-grid:has(.fx-addrow) .fx-grow:has(.fx-yr){padding:14px;border:1px solid rgba(16,42,134,.16);border-radius:14px;background:rgba(255,255,255,.35)}
.fx-grow:has(.fx-yr) .fx-delrow{order:1}
.fx-grow:has(.fx-yr)>:is(.fx-brk,.fx-yr,.fx-yrw){order:3}
.fx-q .fx-now input[type=checkbox]{width:18px;height:18px;margin:0;padding:0;flex:none;accent-color:var(--bt-navy)}
/* 手機：兩個年份平分一行，那個勾自己一行（.fx-yrw 拆開，裡面兩個直接排進這一排）。 */
@media (max-width:560px){.fx-grow .fx-yrw{display:contents}.fx-grow:has(.fx-yr) input.fx-yr{flex:1 1 40%;width:auto;min-width:0;order:3}.fx-grow:has(.fx-yr) .fx-now{order:4;flex:1 1 100%}.fx-grow:has(.fx-yr)>input[type=text]:not(.fx-yr){flex:1 1 100%}.fx-grow:has(.fx-yr) select.fx-lv{flex:1 1 0}}
.fx-delrow{flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:1px solid rgba(16,42,134,.3);background:none;color:var(--ink);font:400 19px/1 var(--body);cursor:pointer;display:grid;place-items:center;padding:0 0 2px}
.fx-delrow:hover,.fx-delrow:focus-visible{background:var(--bt-navy);border-color:var(--bt-navy);color:var(--bt-cream)}
.fx-delrow[hidden],.fx-addrow[hidden]{display:none}
.fx-addrow{justify-self:start;border:1px dashed rgba(16,42,134,.4);background:none;border-radius:999px;padding:8px 16px;font:600 14.5px var(--body);color:var(--ink);cursor:pointer}
.fx-addrow:hover,.fx-addrow:focus-visible{border-style:solid;border-color:var(--bt-navy);background:rgba(255,255,255,.7)}
@media (max-width:560px){.fx-grow{flex-wrap:wrap}.fx-grow>input[type=text],.fx-grow>.fx-gin,.fx-grow>select.fx-lv,.fx-grow>select.fx-gsel,.fx-grow>.fx-cell-i{flex:1 1 100%}.fx-grow input.fx-yr{flex:1 1 40%}.fx-grid[data-fxgrid] .fx-grow{padding-bottom:6px}}
.fx-q input:hover,.fx-q textarea:hover,.fx-q select:hover{border-color:rgba(16,42,134,.5)}
.fx-q input:focus-visible,.fx-q textarea:focus-visible,.fx-q select:focus-visible{outline:var(--ring);outline-offset:var(--ring-gap);background:rgba(255,255,255,.95)}
.fx-bad input[type=text],.fx-bad input[type=email],.fx-bad input[type=tel],.fx-bad input[type=date],.fx-bad textarea,.fx-bad select{border-color:var(--bt-navy);border-width:2px}
.fx-err{font-size:14px;font-weight:600;color:var(--ink);margin:8px 0 0;padding:6px 10px;border-left:3px solid var(--bt-orange);background:rgba(255,196,108,.22);border-radius:0 8px 8px 0}
.fx-err[hidden]{display:none}
.fx-opts{display:flex;flex-direction:column;gap:6px}
.fx-opt{display:flex;gap:11px;align-items:flex-start;padding:10px 12px;cursor:pointer;font-size:16px;line-height:1.5;
  border:1px solid rgba(16,42,134,.16);border-radius:12px;background:rgba(255,255,255,.5);transition:border-color var(--dur-2) var(--ease),background var(--dur-2) var(--ease)}
.fx-opt:hover{border-color:rgba(16,42,134,.42)}
.fx-opt:has(input:checked){border-color:var(--bt-navy);background:rgba(255,255,255,.92)}
.fx-opt input[type=radio],.fx-opt input[type=checkbox]{width:19px;height:19px;flex:none;margin:2px 0 0;accent-color:var(--bt-navy);cursor:pointer}
.fx-opt:active{background:rgba(255,196,108,.26)}
.fx-other{flex-wrap:wrap;align-items:center}
.fx-other .fx-other-in{flex:1 1 12em;min-width:0;width:auto;padding:6px 10px;font-size:15px;margin:0}
/* 下拉選了「其他」之後自己寫的那一格（selOther）：一般的下拉在選單下面；好幾格的題排在同一排，有年份的那幾排（學校、工作）自己一行，排在年份上面。 */
.fx-q .fx-selo{margin-top:8px}
.fx-q .fx-selo[hidden]{display:none}
.fx-grow>.fx-selo{margin-top:0;flex:1 1 160px;min-width:0}
.fx-grow:has(.fx-yr)>.fx-selo{flex:1 1 100%;order:2}
/* 太長的提示字慢慢往左滑（bindPh）：原生的提示字透明，上面疊一層在動。 */
.fx-phs{position:absolute;overflow:hidden;pointer-events:none;display:flex;align-items:center;white-space:nowrap;z-index:1}
.fx-phs>span{display:block;flex:none;animation:fx-phslide 8s ease-in-out infinite}
@keyframes fx-phslide{0%,15%{transform:translateX(0)}55%,80%{transform:translateX(var(--d))}100%{transform:translateX(0)}}
input.fx-phon::placeholder{color:transparent}
.fx-consent{align-items:flex-start}
.fx-consent b{font-weight:600}
.fx-chelp{display:block;margin:4px 0 0}
.fx-scale{max-width:34em}
.fx-nums{display:flex;flex-wrap:wrap;gap:6px}
.fx-num{position:relative;flex:1 1 40px;min-width:40px;max-width:64px}
.fx-num input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.fx-num span{display:flex;align-items:center;justify-content:center;height:44px;border:1px solid rgba(16,42,134,.28);border-radius:10px;
  font-family:var(--display);font-weight:700;font-size:17px;background:rgba(255,255,255,.6);transition:background var(--dur-2) var(--ease),color var(--dur-2) var(--ease)}
.fx-num:hover span{border-color:var(--bt-navy)}
.fx-num input:checked+span{background:var(--bt-navy);color:var(--bt-cream);border-color:var(--bt-navy)}
.fx-num input:focus-visible+span{outline:var(--ring);outline-offset:var(--ring-gap)}
.fx-ends{display:flex;justify-content:space-between;gap:12px;font-size:13px;color:rgba(16,42,134,.75);margin-top:6px}
.fx-file .fx-pick{display:inline-flex;align-items:center;position:relative;border:1px dashed rgba(16,42,134,.45);border-radius:12px;padding:12px 18px;cursor:pointer;font-weight:600;background:rgba(255,255,255,.6)}
.fx-file .fx-pick:hover{border-color:var(--bt-navy);background:rgba(255,255,255,.9)}
.fx-file .fx-pick input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
.fx-file .fx-pick.busy{opacity:.6}
.fx-file .fx-done{margin:0 0 8px;font-size:15px}
.fx-file .fx-thumb{display:block;width:88px;height:88px;object-fit:cover;border-radius:50%;margin:0 0 10px;background:rgba(16,42,134,.08)}
.fx-file .fx-help{margin-top:8px}
.fx-prog{display:flex;align-items:center;gap:12px;margin:0 0 22px;font-size:13px;color:rgba(16,42,134,.8)}
.fx-bar{flex:1;height:6px;border-radius:999px;background:rgba(16,42,134,.12);overflow:hidden}
.fx-bar i{display:block;height:100%;background:var(--bt-navy);border-radius:999px}
.fx-ptitle{font-family:var(--display);font-weight:700;font-size:clamp(21px,2.2vw,28px);margin:0 0 14px}
.fx-nav{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:8px}
.fx-sum{font-size:15px;font-weight:600;padding:12px 14px;border-radius:12px;background:rgba(255,196,108,.3);margin:0 0 18px}
.fx-draft{font-size:13px;color:rgba(16,42,134,.75);margin:18px 0 0}
.fx-draft button{background:none;border:0;padding:0;font:inherit;font-weight:600;color:var(--ink);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
@media (prefers-reduced-motion:reduce){.fx-q *,.fx-opt,.fx-num span{transition:none!important}}
`;
export function ensureStyle(doc) {
  const d = doc || (typeof document !== "undefined" ? document : null);
  bindGrid(d);
  if (!d || d.getElementById("fx-style")) return;
  const s = d.createElement("style"); s.id = "fx-style"; s.textContent = CSS + EDITOR_CSS; d.head.appendChild(s);
}

// 一頁表單的 HTML（runner 每次重畫都叫這一支；對外那一頁第一次畫也可以直接叫，測試也是）。
// ev 是 evaluate() 的結果；st：{ answers, page, errs, busy, summary, uploading }；o 是 mount 的 opts。
// o.bottomHTML 只畫在最後一頁送出鈕上面（例如家長 email），可以是字串或回字串的函式。
export function pageHTML(e, st, o) {
  o = o || {}; st = Object.assign({ answers: {}, page: 0, errs: {}, uploading: {}, names: {} }, st || {});
  const pg = e.pages[st.page] || e.pages[0];
  const step = Math.max(1, e.path.indexOf(st.page) + 1), total = e.path.length;
  const last = step >= total;
  const body = pg.items.map(it => {
    const h = questionHTML(it, st.answers[it.id], { en: o.en, err: st.errs[it.id], required: e.required.has(it.id), disabled: o.disabled, uploading: st.uploading[it.id], fileName: st.names[it.id], upMap: st.uploading, nameMap: st.names });
    return e.hidden.has(it.id) ? h.replace(/^<div class="fx-q/, '<div hidden class="fx-q') : h;
  }).join("");
  const bottom = typeof o.bottomHTML === "function" ? o.bottomHTML() : (o.bottomHTML || "");
  return `<div class="fx-form" data-fxform>
      ${o.topHTML || ""}
      ${progressHTML(step, total, o.en)}
      ${pg.title && (st.page > 0 || total > 1) ? `<h3 class="fx-ptitle">${esc(pg.title)}</h3>` : ""}
      ${st.summary ? `<p class="fx-sum" role="alert">${esc(st.summary)}</p>` : ""}
      ${body}
      ${last && !o.disabled ? bottom : ""}
      ${o.disabled ? "" : `<div class="fx-nav">
        ${step > 1 ? `<button type="button" class="btn ghost" data-fxnav="back">${esc(say("back", o.en))}</button>` : ""}
        ${last ? `<button type="button" class="btn" data-fxnav="submit"${st.busy ? " disabled" : ""}>${esc(st.busy ? say("sending", o.en) : (o.submitLabel || say("submit", o.en)))}</button>`
               : `<button type="button" class="btn" data-fxnav="next">${esc(say("next", o.en))}</button>`}
      </div>`}
      ${o.showDraftNote && o.draftKey && !o.disabled ? `<p class="fx-draft">${esc(say("draftKept", o.en))} <button type="button" data-fxnav="clear">${esc(say("draftClear", o.en))}</button></p>` : ""}
    </div>`;
}
// 不能填的時候（沒登入、資料沒填齊、送過了）：整份攤開給人看過，每一格鎖住。換頁的標題當小標題印。
export function flatHTML(rawItems, en) {
  const e = evaluate(rawItems, {});
  return `<div class="fx-form">${e.pages.map((p, i) => (p.title && (i > 0 || e.pages.length > 1) ? `<h3 class="fx-ptitle">${esc(p.title)}</h3>` : "")
    + p.items.map(it => questionHTML(it, "", { en, disabled: true, required: it.required })).join("")).join("")}</div>`;
}

// ── 11. runner：一頁一頁填的表單 ──────────────────────────────────────
// mount(el, items, opts) 在 el 裡畫出整份表單，自己管答案、頁數、驗證、條件邏輯。
// opts：{ en, answers, page, disabled, preview, draftKey, onSubmit(payload, ev, answers), onUpload(q, file) → 路徑,
//         submitLabel, busy, topHTML, showDraftNote }
// 回一個物件：{ answers(), render(), setBusy(b), setError(id, msg), clearDraft() }。
// **重畫外面那一頁的時候再 mount 一次就好**：答案跟頁數在傳進來的 opts.answers / page，外面那一頁自己記著。
export function mount(el, rawItems, opts) {
  const o = Object.assign({}, opts || {});
  const items = rawItems.map(normalize);
  // names：學生自己選的檔名，只留在這個畫面上給他看（上傳的路徑不帶原本的檔名，那常常是全名）。
  const st = { answers: Object.assign({}, o.answers || {}), page: o.page || 0, errs: {}, busy: !!o.busy, uploading: {}, names: {}, summary: "" };
  if (st.page && !pages(items)[st.page]) st.page = 0;
  ensureStyle(el.ownerDocument);
  const ev = () => evaluate(items, st.answers);
  const keep = () => { if (o.draftKey) draftSave(o.draftKey, st.answers, st.page, o.meta); if (o.onChange) o.onChange(st.answers, st.page); };

  function render() {
    const e = ev();
    if (!e.path.includes(st.page)) st.page = e.path.filter(i => i <= st.page).pop() || 0;
    el.innerHTML = pageHTML(e, st, o);
  }
  // 打字或勾選：答案存起來，重算哪些題看得到，只動 hidden 與必填記號（**不整頁重畫**，不然打到一半的那一格會失去游標）。
  function refresh() {
    const e = ev();
    for (const it of e.items) {
      const node = el.querySelector(`[data-fx="${cssq(it.id)}"]`);
      if (!node) continue;
      node.hidden = e.hidden.has(it.id);
      const tag = node.querySelector(".fx-req"), req = e.required.has(it.id);
      if (req && !tag && isInput(it) && it.type !== "consent" && !(boxNeeds(it).some(Boolean) && boxesOf(it).length > 1)) { const l = node.querySelector(".fx-label"); if (l) l.insertAdjacentHTML("beforeend", ` <span class="fx-req">*${o.en ? "required" : "必填"}</span>`); }
      if (!req && tag && !it.required) tag.remove();
    }
    const step = e.path.indexOf(st.page) + 1, total = e.path.length;
    const prog = el.querySelector(".fx-prog");
    if (prog) prog.outerHTML = progressHTML(step, total, o.en);
    // 跳頁規則讓「下一頁」變成「送出」（或反過來）的時候，按鈕要跟著換。
    const nav = el.querySelector('[data-fxnav="next"],[data-fxnav="submit"]');
    if (nav && (nav.dataset.fxnav === "submit") !== (step >= total)) render();
  }
  function readPage() {
    const e = ev();
    for (const it of (e.pages[st.page] || { items: [] }).items) {
      if (!isInput(it) || it.type === "file") continue;
      st.answers[it.id] = readValue(el, it);
    }
  }
  function onInput(evt) {
    const t = evt.target;
    const qid = t.dataset.fxq || t.dataset.fxother;
    if (!qid) return;
    const it = items.find(x => x.id === qid);
    if (!it) return;
    if (t.dataset.fxother && t.value && (it.type === "single" || it.type === "multi")) {
      const r = el.querySelector(`[data-fxq="${cssq(qid)}"][value="${OTHER}"]`); if (r) r.checked = true;
    }
    // 好幾格的題裡的單選、多選：在「其他」那一格打字，同一筆同一格的「其他」跟著勾起來。
    if (t.dataset.fxbother != null && t.value) { const rw = t.closest("[data-fxrow]"), r = rw && rw.querySelector(`[data-fxbox="${t.dataset.fxbother}"][value="${OTHER}"]`); if (r) r.checked = true; }
    st.answers[qid] = readValue(el, it);
    if (st.errs[qid]) { const m = validate(it, st.answers[qid], o.en, ev().required.has(qid)); if (!m) { delete st.errs[qid]; const node = el.querySelector(`[data-fx="${cssq(qid)}"]`); if (node) { node.classList.remove("fx-bad"); const er = node.querySelector(".fx-err"); if (er) er.hidden = true; } } }
    // 錯的題都改好了，上面那句「有 N 題要再看一下」也跟著拿掉，不用等到再按一次下一頁。
    if (st.summary && !Object.keys(st.errs).length) { st.summary = ""; const sm = el.querySelector(".fx-sum"); if (sm) sm.remove(); }
    keep(); refresh();
  }
  async function onFile(evt) {
    const t = evt.target; const qid = t.dataset.fxup; if (!qid) return;
    const it = items.find(x => x.id === qid); const f = t.files && t.files[0]; if (!it || !f) return;
    // 好幾格的題裡的上傳格：路徑放回那一筆那一格（畫面上是一個看不到的欄位，readValue 讀得到）。檔名照路徑記，拿掉一筆也不會對錯。
    if (isGrid(it)) {
      const g = t.closest("[data-fxgrid]"), rw = t.closest("[data-fxrow]"); if (!g || !rw) return;
      const ri = [...g.querySelectorAll("[data-fxrow]")].indexOf(rw), bi = Number(t.dataset.fxupbox), b = boxesOf(it)[bi]; if (ri < 0 || !b) return;
      const badG = fileProblem({ _n: true, config: b }, f, o.en);
      if (badG) { readPage(); st.errs[qid] = badG; render(); return; }
      if (!o.onUpload) return;
      readPage();
      const key = qid + "~" + ri + "~" + bi;
      st.uploading[key] = true; delete st.errs[qid]; render();
      try { const path = await o.onUpload(it, f); const rows = gridRows(it, st.answers[qid]); if (rows[ri]) rows[ri][bi] = path; st.answers[qid] = rows; st.names[path] = f.name; keep(); }
      catch (err) { st.errs[qid] = String((err && err.message) || err); }
      delete st.uploading[key]; render();
      return;
    }
    const bad = fileProblem(it, f, o.en);
    if (bad) { st.errs[qid] = bad; render(); return; }
    if (!o.onUpload) return;
    readPage();
    st.uploading[qid] = true; delete st.errs[qid]; render();
    try { st.answers[qid] = await o.onUpload(it, f); st.names[qid] = f.name; keep(); }
    catch (err) { st.errs[qid] = String((err && err.message) || err); }
    delete st.uploading[qid]; render();
  }
  async function onClick(evt) {
    const b = evt.target.closest("[data-fxnav]"); if (!b || !el.contains(b)) return;
    const act = b.dataset.fxnav;
    if (act === "clear") { draftClear(o.draftKey); st.answers = {}; st.page = 0; st.errs = {}; render(); if (o.onChange) o.onChange(st.answers, 0); return; }
    readPage();
    const e = ev();
    if (act === "back") { const i = e.path.indexOf(st.page); st.page = i > 0 ? e.path[i - 1] : 0; st.errs = {}; st.summary = ""; keep(); render(); top(); return; }
    const errs = validateAll(e, st.answers, o.en, act === "submit" ? null : st.page);
    st.errs = errs;
    const nErr = Object.keys(errs).length;
    if (nErr) {
      // 送出時錯的題可能在前面幾頁：跳回第一個有錯的那一頁。
      const firstPage = Math.min(...Object.keys(errs).map(id => e.pageOf[id]));
      if (firstPage !== st.page) st.page = firstPage;
      st.summary = nErr > 1 ? say("fix", o.en, { n: nErr }) : "";
      render();
      const bad = el.querySelector(".fx-bad input, .fx-bad textarea, .fx-bad select");
      if (bad && bad.focus) bad.focus();
      return;
    }
    st.summary = "";
    if (act === "next") { const i = e.path.indexOf(st.page); st.page = e.path[i + 1] != null ? e.path[i + 1] : st.page; keep(); render(); top(); return; }
    if (act === "submit" && o.onSubmit) await o.onSubmit(collect(e, st.answers), e, st.answers);
  }
  const top = () => { try { el.scrollIntoView({ block: "start", behavior: "smooth" }); } catch (x) { /* 舊瀏覽器 */ } };
  if (el._fxOff) el._fxOff();
  el.addEventListener("input", onInput); el.addEventListener("change", onInput); el.addEventListener("change", onFile); el.addEventListener("click", onClick);
  el._fxOff = () => { el.removeEventListener("input", onInput); el.removeEventListener("change", onInput); el.removeEventListener("change", onFile); el.removeEventListener("click", onClick); };
  render();
  return {
    answers: () => st.answers, page: () => st.page, render,
    setBusy(b) { st.busy = !!b; render(); },
    setErrors(map, summary) { st.errs = map || {}; st.summary = summary || ""; render(); },
    clearDraft() { draftClear(o.draftKey); },
  };
}

// ── 12. 編輯器：一塊一題，像 Tally 那樣直接在畫布上改（2026-12-06 整個照 Tally 的版面重做，見 README「表單編輯器照 Tally 重做」）──
// 三個後台各自把這一塊包進自己的 data-autosave 容器裡（存的方法各自不同）。這裡只負責畫與讀。
// opts：{ en, canEdit, types（這一套收得了的題型）, index, count, locked（有人填過，不能換題型、不能刪）, act（存檔那一顆的代號，預設 q-save）}
const E = {
  label: ["題目", "Question"], labelPh: ["打題目，例如：你為什麼想參加？", "Type a question, e.g. Why do you want to join?"],
  headPh: ["小標題", "Heading"], textPh: ["一段給申請人看的說明", "Some text for the applicant"], pagePh: ["這一頁的標題（選填）", "Page title (optional)"],
  help: ["說明（選填）", "Description (optional)"], type: ["題型", "Type"], req: ["必填", "Required"],
  optsTitle: ["選項", "Options"], optsDrop: ["下拉選單的選項", "Dropdown options"], optNone: ["還沒有選項", "No options yet"], optCount: ["{n} 個", "{n}"],
  lvTitle: ["填的人可以選", "Choices"], lgCount: ["{n} 條規則", "{n} rules"],
  optPh: ["選項", "Option"], addOpt: ["＋ 加一個選項", "+ Add option"], delOpt: ["拿掉這個選項", "Remove option"], otherSw: ["多一個「其他」可以自己寫", "“Other” option"],
  up: ["往上移", "Move up"], down: ["往下移", "Move down"], dup: ["複製", "Duplicate"], del: ["刪掉", "Delete"], drag: ["拖曳換位置，點一下開選單", "Drag to move, click for options"],
  menuAria: ["這一題的設定", "Question options"], addBelow: ["在下面加一題", "Add a block below"], turn: ["換成", "Turn into"],
  hideIt: ["藏起來", "Hide"], hiddenOn: ["藏起來了，點一下顯示", "Hidden. Click to show"], hiddenTag: ["藏起來了", "Hidden"],
  hideNote: ["填的人看不到這一題，除非有一條「顯示」的規則成立。打開「必填」的話，它出現了才必填，藏著的時候不擋送出。", "People filling the form do not see this unless a “show” rule applies. If Required is on, it only counts once the question shows; while hidden it never blocks sending."],
  addLogic: ["加條件邏輯", "Add conditional logic"], lgTitle: ["條件邏輯", "Conditional logic"],
  key: ["網址帶入的代號", "Prefill key"],
  keyHint: ["填了之後，連結加上 ?q_{k}=值 就會先幫人填好這一題。", "With a key, a link ending in ?q_{k}=value fills this answer in."],
  // 2026-12-11 稍晚：六個點搬到每一個答案格旁邊，每一格有自己的種類。
  whole: ["整題", "Whole question"], boxHead: ["第 {n} 格", "Box {n}"], boxAria: ["這一格的設定", "Box options"],
  boxName: ["這一格的名字", "Name of this box"],
  boxUp: ["往前移一格", "Move this box up"], boxDown: ["往後移一格", "Move this box down"],
  lvHead: ["填的人可以選這幾個（勾著的才看得到，名字可以改）：", "People can pick these (only ticked ones show; you can rename them):"],
  lvOn: ["填的人看得到「{x}」", "Show “{x}”"], lvName: ["「{x}」要叫什麼", "Name for “{x}”"],
  lvNote: ["空著就用預設的名字。選「其他」的人會多一格自己寫。自己加的種類與自己寫的，寫回名單時都記成「其他」（名單上只收這四種）。", "Leave a name empty to use the default. People who pick Other get a box to write their own. Kinds you add and what people write in are saved on the record as “Other”, because the record only stores these four."],
  lvAdd: ["＋ 加一種", "+ Add a kind"],
  nowOn: ["給一個「現在還在」的勾", "Offer an “I'm still here” tick"], info: ["這是什麼？", "What's this?"],
  nowNote: ["打開之後，填的人在結束年旁邊多一個勾。勾了就不用填結束年，寫回名單時記成「沒有結束年」。關掉就沒有這個勾。", "When on, the person filling this in gets a tick next to the end year. Ticked means they are still there: no end year needed, and the record saves it without one. Turn off to hide the tick."], nowLab: ["旁邊寫", "labelled"], nowName: ["勾旁邊的字", "Text next to the tick"], lvxPh: ["新的種類，例如研究所", "New kind, e.g. Graduate school"], lvxDel: ["拿掉這一種", "Remove this kind"],
  kindLocked: ["這一格連到名單上的「學校：哪一種」或年份。名單那一欄只收那一種值，所以這一格的種類跟著它走。要換種類，先把「寫回名單」改成別的。", "This box saves to the record's school kind or a year. That column only takes that kind of value, so the box type follows it. To change the type, change “Save to record” first."],
  addBox: ["再加一格答案", "Add another answer box"], delBox: ["拿掉這一格", "Remove this box"], repeatSw: ["填的人可以加好幾筆", "Let them answer several times"],
  repeatNote: ["打開之後，填的人在這一題下面有一顆「＋ 再加一筆」，同一組格子可以填好幾次。例如一所學校一筆。", "When on, the person filling this in gets a “+ Add another” button under the question and can fill the same boxes again, for example one row per school."],
  // 2026-12-11（Paul：「in editor, how do I know which answers box is multiple choices… in preview it shows up as multiple choices… but in the form editor, I couldn't really see」）：
  // 連到「學校：哪一種」的格子填的人看到的是選單，連到年份的是四位數的窄格。編輯器裡那一格右邊的小字與格子後面那一句講出來。
  gLv: ["選單 ▾", "Dropdown ▾"], gYr: ["年份", "Year"], kindLv: ["填的人用選的：{list}", "People pick one: {list}"], kindYr: ["只收四位數的年份", "4-digit year only"],
  // 題目範本（2026-12-11，說明在下面「題目範本」那一段）。
  tplHead: ["範本", "Templates"], tplSave: ["存成範本", "Save as template"], tplSaveSec: ["這一段存成範本", "Save this section as a template"],
  tplName: ["這個範本叫什麼？（之後在「＋ 加一題」的選單裡用這個名字找）", "Name this template (you will find it by this name in the + Add a block menu)"],
  tplSaved: ["範本「{name}」存好了，在「＋ 加一題」的選單最下面。", "Template \"{name}\" saved. It is at the bottom of the + Add a block menu."],
  tplDel: ["拿掉範本", "Remove template"], tplDelAsk: ["要拿掉範本「{name}」嗎？已經用它加進表單的題目不會動。", "Remove the template \"{name}\"? Questions already added from it stay as they are."],
  tplN: ["{n} 題", "{n} blocks"], tplNone: ["這個範本裡的題型這一種表單都不能用。", "None of the block types in this template can be used in this kind of form."],
  tplNoDb: ["範本還不能用：資料庫要先跑 2027-03-05-question-templates.sql。", "Templates are not available yet: run 2027-03-05-question-templates.sql on the database first."],
  tplErr: ["範本沒有存成：", "The template was not saved: "],
  toLab: ["寫回名單", "Save to record"], toNone: ["不寫回", "Don't save"],
  photoNote: ["只收圖片（JPG、PNG 或 WebP，5 MB 以內）。他傳了之後，名單上他的照片就換成這一張。",
              "Images only (JPG, PNG or WebP, up to 5 MB). What they upload replaces their photo on the record."],
  noteEmail: ["只收 email：填的字裡沒有 @ 就送不出去，手機上會跳出打 email 用的鍵盤。", "Email only: it will not submit without an @, and phones show the email keyboard."],
  notePhone: ["只收電話號碼：至少要有 7 個數字，手機上會跳出數字鍵盤。", "Phone numbers only: at least 7 digits, and phones show the number pad."],
  noteNumber: ["只收數字。", "Numbers only."],
  ph: ["格子裡的提示字", "Placeholder"], phPh: ["點這裡打格子裡的提示字", "Type placeholder text"], datePh: ["年 / 月 / 日", "YYYY / MM / DD"], minLen: ["最少幾個字", "Min characters"], maxLen: ["最多幾個字", "Max characters"],
  minNum: ["最小的數字", "Min number"], maxNum: ["最大的數字", "Max number"], smin: ["從", "From"], smax: ["到", "To"], lmin: ["最小那一端的字", "Label at the low end"], lmax: ["最大那一端的字", "Label at the high end"],
  accept: ["收哪種檔案", "File types"], maxMb: ["最大幾 MB", "Max size (MB)"],
  when: ["當", "When"], all: ["全部成立", "all"], any: ["任一個成立", "any"], of: ["下面這些條件", "of these are true"],
  then: ["就", "Then"], show: ["顯示", "show"], hide: ["藏起來", "hide"], require: ["變成必填", "require"], jump: ["跳到", "jump to"],
  addCond: ["＋ 再加一個條件", "+ Add condition"], addRule: ["＋ 加一條規則", "+ Add a rule"], delRule: ["拿掉這條", "Remove rule"], delCond: ["拿掉", "Remove"],
  end: ["直接到最後送出", "the end (submit)"], pageN: ["第 {n} 頁", "Page {n}"],
  broken: ["這條規則指到的題目或頁已經不在了，它現在不會作用。", "This rule points at a question or page that is gone, so it does nothing."],
  thisQ: ["（這一題）", "(this question)"], value: ["值", "value"], self: ["這一題", "this question"],
  insert: ["＋ 加一題", "+ Add a block"], find: ["打字找要加哪一種，例如：短答、選項、標題", "Type to find a block, e.g. short, choice, heading"],
  findNone: ["沒有這一種。換個字試試。", "No block matches. Try another word."], slash: ["打 / 選題型，或按這裡", "Type / to pick a block, or click"], menu: ["要加哪一種？", "Which block?"],
  locked: ["有人填過了，題型不能換、這一題不能刪（改字可以）。", "Someone has answered, so the type is fixed and it cannot be deleted (wording can change)."],
  edit: ["編輯", "Edit"], preview: ["預覽", "Preview"], backEdit: ["← 回去編輯", "← Back to editing"],
  share: ["分享", "Share"], shareLink: ["這份表單的連結", "Link to this form"], shareCopy: ["複製連結", "Copy link"], shareCopied: ["複製好了", "Copied"], shareClose: ["關掉", "Close"],
  shareAnyone: ["拿到連結的人都可以填，不用登入。", "Anyone with the link can fill it in. No sign-in."],
  shareAccount: ["要先登入 BT 帳號才能填，沒有帳號的人可以當場註冊。", "They sign in with a BT account first. People without one can sign up on the spot."],
  shareTeam: ["只有這份表單名單上的幹部填得到，要先登入。", "Only teammates on this form's list can fill it in, and they sign in first."],
  shareDraft: ["這份表單還沒開放，現在拿到連結的人還不能填。先按「開放」。", "This form isn't open yet, so nobody with the link can fill it in. Open it first."],
  shareClosed: ["這份表單已經關閉，現在拿到連結的人不能填。", "This form is closed, so the link won't take answers now."],
  shareQrFail: ["QR code 畫不出來，請直接複製連結。", "The QR code could not be drawn. Copy the link instead."],
  untitled: ["沒有題目的題", "Untitled"],
};
const t = (k, en, v) => fill((E[k] || [k, k])[en ? 1 : 0], v);
export const ed = t;

// 新加的一題在三個後台的預設題目（資料庫要每一題有字，所以存的是這幾個字）。編輯器把它畫成空的格子加提示字，
// 他直接打就好，不用先刪掉「新的題目」（2026-12-11，Paul：Tally 新的一題是空的）。
export const NEW_LABELS = ["新的題目", "新的一題", "New question"];
// 「加一題」那一排選單。filter 是打在 / 後面的字（中英都比對）。
export function insertMenuHTML(types, at, en, filter, presets, templates) {
  const f = low(filter || "");
  // 範本（templates 沒給就用記著的那一份，見 tplLoad）：排在最下面自己一行。只列這一種表單至少有一題用得上的。
  const okTypes = types || ALL_TYPES;
  const tps = (templates === undefined ? TPL.list : templates) || [];
  const tpl = tps.filter(x => x && (!f || low(x.name).includes(f)) && (x.items || []).some(q => okTypes.includes(q && q.type)))
    .map(x => { const n = (x.items || []).filter(q => okTypes.includes(q && q.type)).length;
      return `<span class="fx-tpl"><button type="button" role="menuitem" class="fx-mi fx-mi-tpl" data-act="fx-tpl-insert" data-tpl="${esc(x.id)}" data-at="${at}">${esc(x.name)}${n > 1 ? `<i>${esc(t("tplN", en, { n }))}</i>` : ""}</button><button type="button" class="fx-tpl-x" data-act="fx-tpl-del" data-tpl="${esc(x.id)}" aria-label="${esc(t("tplDel", en))}" title="${esc(t("tplDel", en))}">×</button></span>`; }).join("");
  const tplRow = tpl ? `<p class="fx-menu-h">${esc(t("tplHead", en))}</p>${tpl}` : "";
  // 現成的題目（presets，個人連結的題目才給）：排在最後，按了就是一題短答，格子與「寫回名單」都排好了。
  const pre = (presets || []).filter(x => !f || low(x.zh).includes(f) || low(x.en).includes(f) || x.v.includes(f))
    .map(x => `<button type="button" role="menuitem" class="fx-mi fx-mi-pre" data-act="fx-insert" data-type="${x.type || "short"}" data-preset="${x.v}" data-at="${at}">${esc(en ? x.en : x.zh)}</button>`).join("");
  const list = TYPES.filter(x => (types || ALL_TYPES).includes(x.v)).filter(x => !f || low(x.zh).includes(f) || low(x.en).includes(f) || x.v.includes(f));
  return `<div class="fx-menu" role="menu" aria-label="${esc(t("menu", en))}">${list.map(x => `<button type="button" role="menuitem" class="fx-mi" data-act="fx-insert" data-type="${x.v}" data-at="${at}">${esc(en ? x.en : x.zh)}</button>`).join("") + pre + tplRow || `<span class="mini">—</span>`}</div>`;
}
// 每兩塊之間那一條：選單開著的時候畫在這裡。「＋」現在在每一題左邊（加在它下面），只有最上面那一條自己留一顆（加在最前面）。
export function gapHTML(at, en, open, types, filter, presets) {
  return `<div class="fx-gap${open ? " open" : ""}">${at === 0 ? `<button type="button" class="fx-plus" data-fx-local="ins" data-at="0" aria-label="${esc(t("insert", en))}" aria-expanded="false">＋</button>` : ""}${open ? insertMenuHTML(types, at, en, filter, presets) : ""}</div>`;
}
// 一條規則的條件那一格要用什麼：有選項的題用下拉（是其中之一用勾選），其他用打字。
function condValueHTML(w, src, en, name, dis) {
  const op = OPS_BY[w.op] || OPS[0];
  if (!op.needs) return "";
  const opts = src ? src.options.concat(src.config.other ? [OTHER] : []) : [];
  const show = v => v === OTHER ? say("other", en) : v;
  if (src && opts.length && op.many) {
    const have = Array.isArray(w.v) ? w.v : String(w.v || "").split(/[,，、\n]/).map(s => s.trim()).filter(Boolean);
    return `<span class="fx-cvs">${opts.map(x => `<label class="fx-cv"><input type="checkbox" name="${name}" value="${esc(x)}"${have.includes(x) ? " checked" : ""}${dis}><span>${esc(show(x))}</span></label>`).join("")}</span>`;
  }
  if (src && opts.length && !op.numeric && op.v !== "contains") return `<select name="${name}"${dis}><option value=""></option>${opts.map(x => `<option value="${esc(x)}"${String(w.v) === x ? " selected" : ""}>${esc(show(x))}</option>`).join("")}</select>`;
  if (src && src.type === "scale" && op.numeric) { const nums = []; for (let n = src.config.scale_min; n <= src.config.scale_max; n++) nums.push(n); return `<select name="${name}"${dis}>${nums.map(n => `<option${String(w.v) === String(n) ? " selected" : ""}>${n}</option>`).join("")}</select>`; }
  return `<input name="${name}" value="${esc(Array.isArray(w.v) ? w.v.join(", ") : w.v)}" placeholder="${esc(t("value", en))}"${op.numeric ? ' inputmode="decimal"' : ""}${dis}>`;
}
// 條件邏輯：題目底下自己的一塊（2026-12-06 照 Tally 重做）。有規則才畫；第一條從六個點的選單「加條件邏輯」加。
// 一條規則讀成一句話：當 [哪一題] [怎麼比] [值]，就 [做什麼] [對哪一題]。兩個以上的條件才問「全部成立／任一個成立」。
// 2026-12-11 又可以收起來了（Paul：「there's no way for me to hide them… unfold them into the question that was attached to it」，意思是收進那一題裡）：
// 收著的時候只剩一行「條件邏輯」加每一條規則讀成的一句話，點一下展開來改。預設收著；剛加規則、正在改的那一題是開的（open，呼叫的人給）；
// 他自己點開或收起來過的照他的（FOLD_OPEN，bindDrag 在記）。2026-12-11 稍晚起跟選項那幾塊是同一張小卡（foldHTML）。有一條規則壞掉（指到不存在的題）就一定開著，不讓它藏著沒人看到。
function ruleSay(r, items, en) {
  const name = id => { const it = items.find(i => i.id === id); return (en ? "“" : "「") + (it ? short(it.label) || t("untitled", en) : "?") + (en ? "”" : "」"); };
  const conds = r.when.map(w => { const op = OPS_BY[w.op] || OPS_BY.is, v = Array.isArray(w.v) ? w.v.join(en ? ", " : "、") : String(w.v == null ? "" : w.v);
    return name(w.q) + " " + (en ? op.en : op.zh) + (v ? " " + v : ""); }).join(r.match === "any" ? (en ? " or " : " 或 ") : (en ? " and " : " 而且 "));
  const pg = r.do === "jump" ? pages(items) : null, pi = pg ? pg.findIndex(p => p.id === r.target) : -1;
  const tgt = r.do !== "jump" ? name(r.target) : r.target === "end" ? t("end", en) : t("pageN", en, { n: pi + 1 });
  return `${t("when", en)} ${conds}${en ? ", " : "，"}${t("then", en).toLowerCase()} ${t(r.do, en)} ${tgt}`;
}
export function logicHTML(rawQ, rawItems, en, canEdit, open) {
  const q = N(rawQ), items = rawItems.map(N);
  if (!q.logic.length) return "";
  const dis = canEdit ? "" : " disabled";
  const inputs = items.filter(isInput);
  const pg = pages(items);
  const myPage = pg.findIndex(p => p.items.some(i => i.id === q.id));
  const broken = new Set(brokenRules(items).filter(b => b.owner === q.id).map(b => b.rule));
  const targets = items.filter(i => i.type !== "page" && i.id !== q.id);
  const rules = q.logic.map((r, ri) => `<div class="fx-rule" data-rule="${ri}">
    ${broken.has(ri) ? `<p class="fx-warn">${esc(t("broken", en))}</p>` : ""}
    <b class="fx-rlab">${esc(t("when", en))}</b>
      ${r.when.length > 1
        ? `<div class="fx-rmatch"><select name="lg-${ri}-match"${dis}><option value="all"${r.match === "all" ? " selected" : ""}>${esc(t("all", en))}</option><option value="any"${r.match === "any" ? " selected" : ""}>${esc(t("any", en))}</option></select><span>${esc(t("of", en))}</span></div>`
        : `<input type="hidden" name="lg-${ri}-match" value="${r.match === "any" ? "any" : "all"}" data-noauto="1"${dis}>`}
    ${r.when.map((w, ci) => { const src = items.find(i => i.id === w.q); return `<div class="fx-cond" data-cond="${ci}">
      <select name="lg-${ri}-c${ci}-q" data-fx-redraw="1"${dis}>${inputs.map(i => `<option value="${esc(i.id)}"${i.id === w.q ? " selected" : ""}>${esc(short(i.label) || t("untitled", en))}${i.id === q.id ? " " + esc(t("thisQ", en)) : ""}</option>`).join("")}</select>
      <select name="lg-${ri}-c${ci}-op" data-fx-redraw="1"${dis}>${OPS.filter(o => !o.numeric || !src || ["number", "scale"].includes(src.type)).map(o => `<option value="${o.v}"${o.v === w.op ? " selected" : ""}>${esc(en ? o.en : o.zh)}</option>`).join("")}</select>
      ${condValueHTML(w, src, en, `lg-${ri}-c${ci}-v`, dis)}
      ${canEdit && r.when.length > 1 ? `<button type="button" class="fx-x fx-xi" data-act="fx-del-cond" data-id="${esc(q.id)}" data-rule="${ri}" data-cond="${ci}" aria-label="${esc(t("delCond", en))}" title="${esc(t("delCond", en))}">×</button>` : ""}
    </div>`; }).join("")}
    ${canEdit ? `<button type="button" class="fx-link" data-act="fx-add-cond" data-id="${esc(q.id)}" data-rule="${ri}">${esc(t("addCond", en))}</button>` : ""}
    <b class="fx-rlab">${esc(t("then", en))}</b><div class="fx-rrow">
      <select name="lg-${ri}-do" data-fx-redraw="1"${dis}>${["show", "hide", "require", "jump"].map(d => `<option value="${d}"${r.do === d ? " selected" : ""}>${esc(t(d, en))}</option>`).join("")}</select>
      ${r.do === "jump"
        ? `<select name="lg-${ri}-target"${dis}>${pg.map((p, i) => i > myPage ? `<option value="${esc(p.id)}"${p.id === r.target ? " selected" : ""}>${esc(t("pageN", en, { n: i + 1 }))}${p.title ? "：" + esc(short(p.title)) : ""}</option>` : "").join("")}<option value="end"${r.target === "end" ? " selected" : ""}>${esc(t("end", en))}</option></select>`
        : `<select name="lg-${ri}-target"${dis}>${targets.map(i => `<option value="${esc(i.id)}"${i.id === r.target ? " selected" : ""}>${esc(short(i.label) || t("untitled", en))}</option>`).join("")}</select>`}
      ${canEdit ? `<button type="button" class="fx-x" data-act="fx-del-rule" data-id="${esc(q.id)}" data-rule="${ri}">${esc(t("delRule", en))}</button>` : ""}
    </div></div>`).join("");
  const say = q.logic.length === 1 ? esc(ruleSay(q.logic[0], items, en)) : esc(t("lgCount", en, { n: q.logic.length }) + (en ? " · " : "：") + ruleSay(q.logic[0], items, en));
  const body = rules + (canEdit ? `<button type="button" class="fx-link fx-fadd" data-act="fx-add-rule" data-id="${esc(q.id)}">${esc(t("addRule", en))}</button>` : "");
  // 有一條規則壞掉（指到不存在的題）就一定開著，不讓它藏著沒人看到。
  return foldHTML("lg:" + q.id, IC.logic, t("lgTitle", en), say, body, open, { cls: "fx-logic", attr: `data-fx-lg="${esc(q.id)}"`, force: broken.size > 0 });
}
const short = s => { const a = [...String(s || "").replace(/\s+/g, " ").trim()]; return a.length > 36 ? a.slice(0, 35).join("") + "…" : a.join(""); };

// ── 一塊（2026-12-07 照 Tally 重做，Paul：「a box and placeholder just live on it… there's 6 dots on the side」）──
// 長相：左邊一條窄窄的溝（「＋」加在下面、六個點拖曳或開選單），右邊就是填的人會看到的那一題：
//   題目直接打、答案那一格畫出來、提示字直接打在格子裡、選項一顆一顆改。設定都收在六個點的選單。
// 不變的：外框還是 data-autosave + data-fx-blk，每一格還是有 name，動作還是 data-act="fx-…"，
//   所以三個後台存檔與按鈕那幾段不用改。選單是 <details>，開關不用後台記；點外面與 Esc 收起來在 bindDrag 裡。
// opts 多兩個：menu（後台自己要放進選單的 HTML，或 q => HTML）、index（知道才畫「＋」）。
const DOTS = `<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><circle cx="2" cy="2" r="1.5"/><circle cx="8" cy="2" r="1.5"/><circle cx="2" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="2" cy="14" r="1.5"/><circle cx="8" cy="14" r="1.5"/></svg>`;
const ic = d => `<svg class="fx-ic" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  box: ic('<rect x="2.5" y="4" width="11" height="8" rx="2"/><path d="M8 6.2v3.6M6.2 8h3.6"/>'),
  del: ic('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M6.8 7v4M9.2 7v4"/>'),
  dup: ic('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/>'),
  hide: ic('<path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z"/><circle cx="8" cy="8" r="1.8"/><path d="M2.5 2.5l11 11"/>'),
  logic: ic('<circle cx="4" cy="3.5" r="1.5"/><circle cx="12" cy="12.5" r="1.5"/><circle cx="4" cy="12.5" r="1.5"/><path d="M4 5v6M4 8h5a3 3 0 0 1 3 3"/>'),
  turn: ic('<path d="M3 6h9L9.5 3.5M13 10H4l2.5 2.5"/>'),
  tpl: ic('<path d="M4 2.5h8a1 1 0 0 1 1 1v10L8 11l-5 2.5v-10a1 1 0 0 1 1-1z"/>'),
  up: ic('<path d="M8 13V3M4 7l4-4 4 4"/>'),
  down: ic('<path d="M8 3v10M4 9l4 4 4-4"/>'),
  list: ic('<path d="M6.5 4h7M6.5 8h7M6.5 12h7"/><circle cx="3.2" cy="4" r=".9"/><circle cx="3.2" cy="8" r=".9"/><circle cx="3.2" cy="12" r=".9"/>'),
};
// 收得起來的那幾塊（2026-12-11 稍晚，Paul：「everything that requires folding, I want them to be the same style, same layout… not look clumsy and taking up so much space」）：
// 選擇題與下拉的選項、條件邏輯、「學校：哪一種」的四個選項，都是同一張小卡：收著的時候一行（圖示、名字、一句摘要、右邊一個箭頭），
// 點開在同一張卡裡改。他自己開過或收過的記在 FOLD_OPEN（key 是 data-fx-fold），重畫之後照舊；沒動過的照 open（呼叫的人決定預設）。
const FOLD_OPEN = new Map();
const CHEV = '<svg class="fx-fchev" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
function foldHTML(key, icon, title, say, body, open, o = {}) {
  const isOpen = o.force || (FOLD_OPEN.has(key) ? FOLD_OPEN.get(key) : !!open);
  return `<details class="fx-fold${o.cls ? " " + o.cls : ""}" data-fx-fold="${esc(key)}"${o.attr ? " " + o.attr : ""}${isOpen ? " open" : ""}>`
    + `<summary class="fx-fsum">${icon}<b>${esc(title)}</b><span class="fx-fsay">${say}</span>${CHEV}</summary><div class="fx-fbody">${body}</div></details>`;
}
// 選項那一張收著時的那一句：幾個，再列前面幾個。
function optSay(list, en) {
  const v = (list || []).map(x => String(x || "").trim()).filter(Boolean);
  if (!v.length) return esc(t("optNone", en));
  const head = v.slice(0, 4).join(en ? ", " : "、");
  return esc(t("optCount", en, { n: v.length }) + (en ? " · " : "：") + head + (v.length > 4 ? (en ? ", …" : "…") : ""));
}
// 分數題那一排數字（編輯器裡只是示意）。兩端照 normalize 的規矩收：最小預設 1、最大預設 5、最多十一格。
export function pipsHTML(min, max) {
  let a = num(min) == null ? 1 : Math.round(num(min)), b = num(max) == null ? 5 : Math.round(num(max));
  if (b <= a) b = a + 1;
  if (b - a > 10) b = a + 10;
  const out = []; for (let n = a; n <= b; n++) out.push(`<span class="fx-pip">${n}</span>`);
  return out.join("");
}
// 「學校：哪一種」他自己加的一種（2026-12-11）：一格名字加一顆 ×。Enter 再加一種、空的那一格按 Backspace 拿掉（bindLocal）。
const lvxRowHTML = (value, pre, en, canEdit) => `<div class="fx-lvxrow"><span class="fx-lvdot" aria-hidden="true"></span><input name="${pre}lvx" class="fx-lvin" value="${esc(value)}" placeholder="${esc(t("lvxPh", en))}" aria-label="${esc(t("lvxPh", en))}" maxlength="60"${canEdit ? "" : " disabled"}>${canEdit ? `<button type="button" class="fx-ox" data-fx-local="lvx-del" aria-label="${esc(t("lvxDel", en))}" title="${esc(t("lvxDel", en))}">×</button>` : ""}</div>`;
// 選項的一顆。字母（A、B、C）是樣式自己數的，加一顆、拿掉一顆不用重編。
const optRowHTML = (value, ph, del, canEdit, name) => `<div class="fx-oed"><span class="fx-oltr" aria-hidden="true"></span><input name="${name || "opt"}" value="${esc(value)}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" maxlength="200"${canEdit ? "" : " disabled"}>${canEdit ? `<button type="button" class="fx-ox" data-fx-local="opt-del" aria-label="${esc(del)}" title="${esc(del)}">×</button>` : ""}</div>`;
const GLYPH = { short: "Aa", email: "@", phone: ic('<path d="M5.3 2.5H3.6c-.6 0-1.1.5-1.1 1.1 0 5.4 4.5 9.9 9.9 9.9.6 0 1.1-.5 1.1-1.1v-1.7l-2.7-1-1.1 1.2a7 7 0 0 1-3.6-3.6l1.2-1.1z"/>'), number: "#" };

// 一格連到名單的哪一欄，決定填的人看到的是什麼："lv" 選單（學校：哪一種）、"yr" 四位數的年份、"" 一般的字。fieldHTML 畫格子用的是同一條。
export const boxKind = to => to === "school.level" ? "lv" : /^(school|work)\.(from|to)$/.test(to || "") ? "yr" : "";
// 好幾格的題在編輯器裡：第一格當成「這一題的題型」來畫（它的種類、選項、設定攤回題目那幾欄），存的時候 readBlock 再收回 config.box。
const viewOf = q => { const b = q.config.box || {}, c = Object.assign({}, q.config, b); delete c.kind; delete c.options; return Object.assign({}, q, { type: b.kind || "short", options: b.options || [], config: c }); };
export function blockHTML(rawQ, rawItems, opts) {
  const q0 = normalize(rawQ), o = opts || {}, en = !!o.en;
  const grid = isGrid(q0), q = grid ? viewOf(q0) : q0, c = q.config;
  const extras = grid ? (q0.config.extra || []) : [], multi = extras.length > 0;
  const can = !!o.canEdit, dis = can ? "" : " disabled";
  const act = o.act || "q-save";
  const types = (o.types || ALL_TYPES).filter(v => TYPE[v]);
  const head = q.type === "heading", txt = q.type === "text", pgb = q.type === "page", input = isInput(q);
  const lockType = o.locked ? " disabled" : dis;
  const id = esc(q.id);

  // 這一格填的人看到的是什麼：選單（學校：哪一種）、年份、或一般的字。換了「寫回名單」那一格，bindLocal 會跟著換這兩個小字（不用重畫）。
  // 2026-12-11 稍晚：「學校：哪一種」那一格不再只印一句「填的人用選的：…」，四個選項攤在格子下面改得動（lvEd），所以這裡那一句是空的。
  const kindSay = { lv: [t("gLv", en), ""], yr: [t("gYr", en), t("kindYr", en)], "": ["Aa", ""] };
  // ── 六個點的選單 ──
  // 2026-12-11 稍晚（Paul：「the 6 dot thing shouldn't be on the text box. Instead, it should be on the answer boxes」）：
  // 六個點在答案那一格的左邊。只有一格的題：一張選單，題型與整題的設定都在裡面（跟以前同一張，只是換了位置）。
  // 好幾格的題：每一格自己一張（換種類、這一種的設定、往前往後移、拿掉），整題的設定（必填、藏起來、條件邏輯、複製、刪掉…）在題目左邊那一張。
  // 小標題、一段說明、換頁沒有答案格，六個點照舊在左邊那一欄。
  // after 是接在字後面的 HTML（那顆 i）：跟最後一個字黏在一起，不會自己掉到下一行。
  const swLab = (label, after) => { if (!after) return esc(label); const L = String(label), sp = L.lastIndexOf(" "), k = sp < 0 ? Math.max(0, L.length - 1) : sp + 1; return `${esc(L.slice(0, k))}<span class="fx-nw">${esc(L.slice(k))}${after}</span>`; };
  const sw = (label, attrs, on, cls, after) => `<label class="fx-sw${cls ? " " + cls : ""}"><span>${swLab(label, after)}</span><input type="checkbox" ${attrs}${on ? " checked" : ""}${dis}><i aria-hidden="true"></i></label>`;
  const swNum = (name, label, val, ph) => sw(label, `data-fx-sw="${name}" data-noauto="1"`, val != null && val !== "")
    + `<div class="fx-swv"><input name="${name}" inputmode="numeric" value="${esc(val == null ? "" : val)}"${ph ? ` placeholder="${esc(ph)}"` : ""} aria-label="${esc(label)}"${dis}></div>`;
  // 說明預設收起來，標題旁邊一顆小小的 i，按了才打開（2026-12-11 稍晚，Paul：「can you fold that? Maybe put a little info sign」）。按的處理在 bindLocal（data-fx-local="info"）。
  const inf = k => `<button type="button" class="fx-info" data-fx-local="info" data-k="${k}" aria-expanded="false" aria-label="${esc(t("info", en))}" title="${esc(t("info", en))}">i</button>`;
  const infNote = (k, s2) => `<p class="fx-pop-note fx-infonote" data-fx-note="${k}" hidden>${esc(s2)}</p>`;
  // 「現在還在念／還在做」那個勾（2026-12-11 稍晚，Paul：「that tick should be in the question's 6 dots… lower than the let them answer several times」）：
  // 這一題有連到學校畢業年或工作結束年的格子才有，排在「可以加好幾筆」下面。開著的時候下面一格改勾旁邊那一句（空的用預設）。存在那一格自己的設定（nowoff、nowl）。
  const nowB = [c].concat(extras).find(b => nowCell((b && b.to) || ""));
  const nowSet = nowB ? sw(t("nowOn", en), 'name="nowon"', !nowB.nowoff, "", inf("now"))
    + `<div class="fx-swv fx-nowv"><span>${esc(t("nowLab", en))}</span><input name="nowl" value="${esc(nowB.nowl || "")}" placeholder="${esc(say(nowB.to === "work.to" ? "nowWork" : "nowSchool", en))}" maxlength="40" aria-label="${esc(t("nowName", en))}"${dis}></div>`
    + infNote("now", t("nowNote", en)) : "";
  // 整題的：必填、再加一格（每一種會收答案的題都可以）、可以加好幾筆（下面一句講那是什麼）。
  // 2026-12-11 稍晚（Paul：「if there's multiple boxes in a question, then that needs to be on the boxes」）：好幾格的題，必填在每一格自己的選單裡，整題那一張沒有。
  const reqSw = input && !multi ? sw(t("req", en), 'name="required"', q.required, "fx-sw-req") : "";
  const qSet = input ? reqSw
    + `<button type="button" class="fx-pi fx-pi-box" data-fx-local="box-add" data-op="add"${dis}${extras.length >= BOX_MAX - 1 ? " disabled" : ""}>${IC.box}<span>${esc(t("addBox", en))}</span></button>`
    + sw(t("repeatSw", en), 'name="repeat"', c.repeat, "", inf("repeat")) + infNote("repeat", t("repeatNote", en)) + nowSet : "";
  // 這一格（第一格）這一種才有的設定。
  const fileSet = (c2, nAccept, nMax) => `<label class="fx-prow"><span>${esc(t("accept", en))}</span><select name="${nAccept}"${dis}>${Object.entries(FILE_KINDS).map(([k, v]) => `<option value="${k}"${c2.accept === k ? " selected" : ""}>${esc(en ? v.en : v.zh)}</option>`).join("")}</select></label>
      <label class="fx-prow"><span>${esc(t("maxMb", en))}</span><input name="${nMax}" inputmode="numeric" value="${esc(c2.max_mb == null ? "" : c2.max_mb)}" placeholder="${FILE_MAX_MB}"${dis}></label>`;
  let bSet = "";
  if (q.type === "short" || q.type === "long") bSet += swNum("min_len", t("minLen", en), c.min_len) + swNum("max_len", t("maxLen", en), c.max_len, DEFAULT_MAX[q.type]);
  else if (q.type === "number") bSet += swNum("min", t("minNum", en), c.min) + swNum("max", t("maxNum", en), c.max);
  else if (q.type === "single" || q.type === "multi" || q.type === "dropdown") bSet += sw(t("otherSw", en), 'name="other"', c.other);
  else if (q.type === "file") bSet += fileSet(c, "accept", "max_mb");
  const pi = (a, icon, label, extra) => `<button type="button" class="fx-pi" data-act="${a}" data-id="${id}"${extra || ""}>${icon}<span>${esc(label)}</span></button>`;
  const op = (v, icon, label, extra) => `<button type="button" class="fx-pi" data-fx-local="box-op" data-op="${v}"${extra || ""}${dis}>${icon}<span>${esc(label)}</span></button>`;
  const menuExtra = typeof o.menu === "function" ? o.menu(q) : (o.menu || "");
  const keyRow = input && q.type !== "consent" && q.type !== "file" && o.prefill !== false
    ? `<label class="fx-prow"><span>${swLab(t("key", en), inf("key"))}</span><input name="key" value="${esc(q.key)}" spellcheck="false" autocomplete="off" maxlength="40"${dis}></label>
       ${infNote("key", t("keyHint", en, { k: q.key || "school" }))}` : "";
  const sep = `<div class="fx-pop-sep"></div>`, popH = s2 => `<p class="fx-pop-h">${esc(s2)}</p>`;
  const qItems = `${o.locked ? "" : pi("fx-del", IC.del, t("del", en))}
          ${pi("fx-dup", IC.dup, t("dup", en))}
          ${TPL.list === null || pgb ? "" : pi("fx-tpl-save", IC.tpl, t(head ? "tplSaveSec" : "tplSave", en))}
          ${pgb ? "" : `<label class="fx-pi fx-hide">${IC.hide}<input type="checkbox" name="hidden"${c.hidden ? " checked" : ""}${dis}><span class="a">${esc(t("hideIt", en))}</span><span class="b">${esc(t("hiddenOn", en))}</span></label>
          <p class="fx-pop-note fx-hnote">${esc(t("hideNote", en))}</p>`}
          ${input ? pi("fx-add-rule", IC.logic, t("addLogic", en)) : ""}
          ${pi("fx-up", IC.up, t("up", en), o.index === 0 ? " disabled" : "")}
          ${pi("fx-down", IC.down, t("down", en), o.index != null && o.index === (o.count || 1) - 1 ? " disabled" : "")}`;
  // 連到「學校：哪一種」或年份的格子，種類跟著名單走，換不了（選單裡講一句為什麼）。
  const tied = to => !!boxKind(to || ""), tiedNote = `<p class="fx-pop-note">${esc(t("kindLocked", en))}</p>`;
  const tiedName = to => kindSay[boxKind(to || "")][0].replace(/\s*▾$/, ""), kindName = (k, to) => tied(to) ? tiedName(to) : typeLabel(k, en);
  // 跟著名單走的格子：那一顆選單只印它現在是什麼，不能選、也沒有名字（讀回來的時候種類不動）。
  const tiedSel = to => `<label class="fx-pi fx-turn">${IC.turn}<span>${esc(t("turn", en))}</span><select class="fx-type" aria-label="${esc(t("type", en))}" disabled><option>${esc(tiedName(to))}</option></select></label>${tiedNote}`;
  const turnRow = grid && tied(c.to) ? tiedSel(c.to) : `<label class="fx-pi fx-turn">${IC.turn}<span>${esc(t("turn", en))}</span><select name="type" class="fx-type" aria-label="${esc(t("type", en))}" data-fx-redraw="1"${lockType}>${types.map(v => `<option value="${v}"${v === q.type ? " selected" : ""}>${esc(typeLabel(v, en))}</option>`).join("")}</select></label>`;
  const tail = `${keyRow || menuExtra ? `${sep}${keyRow}${menuExtra}` : ""}
          ${o.locked ? `<p class="fx-pop-note">${esc(t("locked", en))}</p>` : ""}`;
  const dots = (cls, drag, aria, inner) => `<details class="fx-dots${cls}">
        <summary class="fx-grip"${drag ? ` draggable="true" data-fx-drag="${id}"` : ""} aria-label="${esc(aria)}" title="${esc(drag ? t("drag", en) : aria)}">${DOTS}</summary>
        <div class="fx-pop" role="group" aria-label="${esc(aria)}">
          ${inner}
        </div>
      </details>`;
  const boxHead = (n, k, to) => t("boxHead", en, { n }) + (en ? ": " : "：") + kindName(k, to);
  const fullMenu = cls => dots(cls, true, t("menuAria", en), `${popH(typeLabel(q.type, en))}
          ${qSet}${bSet}
          ${qSet || bSet ? sep : ""}
          ${qItems}
          ${turnRow}
          ${tail}`);
  const wholeMenu = () => dots("", true, t("menuAria", en), `${popH(t("whole", en))}
          ${qSet}
          ${sep}
          ${qItems}
          ${tail}`);
  const boxMenu1 = () => dots(" fx-idots fx-bdots", false, t("boxAria", en), `${popH(boxHead(1, q.type, c.to))}
          ${turnRow}
          ${sw(t("req", en), 'name="need"', c.need, "fx-sw-req")}
          ${bSet}
          ${sep}
          ${op("down:0", IC.down, t("boxDown", en))}
          ${op("del:0", IC.del, t("delBox", en))}`);
  const gut = can ? `<div class="fx-gut">
      ${o.index == null ? "" : `<button type="button" class="fx-add" data-fx-local="ins" data-at="${o.index + 1}" aria-label="${esc(t("addBelow", en))}" title="${esc(t("addBelow", en))}" aria-expanded="false">＋</button>`}
      ${!input ? fullMenu("") : multi ? wholeMenu() : `<span class="fx-gsp" aria-hidden="true"></span>`}
    </div>` : "";

  // ── 題目那一行 ──
  const grow = ' data-fx-grow="1" rows="1"';
  const tags = `<span class="fx-star" title="${esc(t("req", en))}" aria-hidden="true">*</span><span class="fx-hidtag">${esc(t("hiddenTag", en))}</span>`;
  let title;
  if (txt) title = `<textarea name="label" class="fx-ltxt" data-fx-grow="1" rows="2" placeholder="${esc(t("textPh", en))}" aria-label="${esc(t("textPh", en))}"${dis}>${esc(q.label)}</textarea><span class="fx-hidtag">${esc(t("hiddenTag", en))}</span>`;
  else if (pgb) title = `<div class="fx-pgline" aria-hidden="true">${esc(t("pageN", en, { n: o.pageNo || 2 }))}</div>
    <textarea name="label" class="fx-ltitle fx-lhead"${grow} placeholder="${esc(t("pagePh", en))}" aria-label="${esc(t("pagePh", en))}"${dis}>${esc(q.label)}</textarea>`;
  else title = `<div class="fx-trow">${q.type === "consent" && !grid ? `<span class="fx-cbox" aria-hidden="true"></span>` : ""}<textarea name="label" class="fx-ltitle${head ? " fx-lhead" : ""}"${grow} placeholder="${esc(head ? t("headPh", en) : t("labelPh", en))}" aria-label="${esc(t("label", en))}"${dis}>${esc(NEW_LABELS.includes(q.label) ? "" : q.label)}</textarea>${tags}</div>`;
  const help = pgb ? "" : `<textarea name="help" class="fx-lhelp"${grow} placeholder="${esc(t("help", en))}" aria-label="${esc(t("help", en))}"${dis}>${esc(q.help)}</textarea>`;

  // ── 答案那一格：畫成填的人看到的樣子 ──
  const ph = `placeholder="${esc(t("phPh", en))}" aria-label="${esc(t("ph", en))}" maxlength="200"`;
  const nameph = `placeholder="${esc(t("boxName", en))}" aria-label="${esc(t("boxName", en))}" maxlength="200"`;
  let field = "";
  // 寫回名單的哪一格（2026-12-11）：呼叫的人給了 o.links（個人連結的題目才給）才畫。一格一顆。
  // 2027-03-09：上傳檔案的格子只有一個選項「名單上的照片」（PHOTO_LINK），選了下面多一句只收圖、會換掉他的照片（photoNote）。
  const linkSel = (name, cur, kind) => (o.links && o.links.length) ? `<label class="fx-to"><span>${esc(t("toLab", en))}</span><select name="${name}" data-fx-redraw="1"${dis}><option value="">${esc(t("toNone", en))}</option>${
    (kind === "file" ? [PHOTO_LINK] : o.links.concat(ROW_LINKS)).map(l => `<option value="${esc(l.v)}"${l.v === cur ? " selected" : ""}>${esc(en ? l.en : l.zh)}</option>`).join("")}</select></label>` : "";
  const photoNote = to => o.links && o.links.length && to === PHOTO_LINK.v ? `<p class="fx-anote" data-fx-photo="1">${esc(t("photoNote", en))}</p>` : "";
  const afile = `<div class="fx-afile" aria-hidden="true">${esc(say("upload", en))}</div>`;
  const glyphOf = to => `<span class="fx-aglyph" data-fx-glyph="1" aria-hidden="true">${esc(kindSay[boxKind(to)][0])}</span>`;
  const kindOf = to => `<span class="fx-akind" data-fx-kind="1"${kindSay[boxKind(to)][1] ? "" : " hidden"}>${esc(kindSay[boxKind(to)][1])}</span>`;
  const kindData = ` data-k-lv="${esc(kindSay.lv[0])}" data-k-yr="${esc(kindSay.yr[0])}" data-n-lv="${esc(kindSay.lv[1])}" data-n-yr="${esc(kindSay.yr[1])}"`;
  const optsEd = (list, kind, name, attr) => `<div class="fx-oeds${kind === "multi" ? " fx-omulti" : ""}" ${attr} data-name="${name}" data-ph="${esc(t("optPh", en))}" data-del="${esc(t("delOpt", en))}">
      ${list.map(x => optRowHTML(x, t("optPh", en), t("delOpt", en), can, name)).join("")}
      <div class="fx-oed fx-oother"><span class="fx-oltr" aria-hidden="true"></span><span>${esc(say("other", en))}</span></div>`;
  // 選項收在一張小卡裡：收著一行「選項：幾個，前面幾個」，點開才是一排可以改的選項加「加一個選項」。
  // 預設收著；還沒有選項或有一個是空的（剛加的題、剛按了加一個）就開著，不然他看不到要打字的地方。
  const optFold = (key, list, kind, name, attr) => foldHTML(key, IC.list, t(kind === "dropdown" ? "optsDrop" : "optsTitle", en), optSay(list, en),
    optsEd(list, kind, name, attr) + `<div class="fx-ofoot">${can ? `<button type="button" class="fx-oadd" data-fx-local="opt-add">${esc(t("addOpt", en))}</button>` : ""}</div></div>`,
    !(list || []).length || (list || []).some(x => !String(x || "").trim()), { cls: "fx-ofold", attr: `data-fx-say="opts" data-fx-en="${en ? 1 : 0}"` });
  const scaleEd = (c2, n) => `<div class="fx-sced"><div class="fx-pips" data-fx-pips="1" aria-hidden="true">${pipsHTML(c2.scale_min, c2.scale_max)}</div>
      <div class="fx-row">
        <label class="fx-f fx-fnum"><i>${esc(t("smin", en))}</i><input name="${n[0]}" inputmode="numeric" value="${esc(c2.scale_min == null ? 1 : c2.scale_min)}"${dis}></label>
        <label class="fx-f fx-fnum"><i>${esc(t("smax", en))}</i><input name="${n[1]}" inputmode="numeric" value="${esc(c2.scale_max == null ? 5 : c2.scale_max)}"${dis}></label>
        <label class="fx-f"><i>${esc(t("lmin", en))}</i><input name="${n[2]}" value="${esc(c2.min_label || "")}"${dis}></label>
        <label class="fx-f"><i>${esc(t("lmax", en))}</i><input name="${n[3]}" value="${esc(c2.max_label || "")}"${dis}></label>
      </div></div>`;
  // 第二格起的每一格：左邊自己的六個點（換種類、這一種的設定、往前往後移、拿掉），格子裡打提示字（選的、分數、檔案那幾種打的是這一格的名字），右邊寫回哪一格。
  // 「學校：哪一種」那一格的四個選項（2026-12-11 稍晚，Paul：「I gotta be able to edit that dropdown」）：每一個一行，勾著就是填的人看得到，
  // 格子裡是那一個的名字（空的就用預設的名字）。名單上只收這四種代號，所以不能多加一個，只能改名字與關掉。pre 分開第一格（""）與後面的格子（"x"）。
  const lvEd = (b, pre, key) => foldHTML(key, IC.list, t("lvTitle", en), esc(lvChoices(b, en, "").map(x => x.label).join(en ? ", " : "、")), lvBody(b, pre), false, { cls: "fx-lvfold", attr: `data-fx-say="lv" data-fx-en="${en ? 1 : 0}"` });
  const lvBody = (b, pre) => `<div class="fx-lved" data-fx-lved="${pre}"><p class="fx-lvh">${esc(t("lvHead", en))}</p>${SCHOOL_LEVELS.map((v, i) => {
      const def = say("lv" + v[0].toUpperCase() + v.slice(1), en);
      return `<label class="fx-lvrow"><input type="checkbox" name="${pre}lvon" value="${v}"${((b && b.lvoff) || []).includes(v) ? "" : " checked"} aria-label="${esc(t("lvOn", en, { x: def }))}"${dis}><input name="${pre}lvl" class="fx-lvin" value="${esc(((b && b.lvl) || [])[i] || "")}" placeholder="${esc(def)}" maxlength="60" aria-label="${esc(t("lvName", en, { x: def }))}"${dis}></label>`; }).join("")}
      ${((b && b.lvx) || []).map(x => lvxRowHTML(x, pre, en, can)).join("")}
      ${can ? `<button type="button" class="fx-oadd fx-lvadd" data-fx-local="lvx-add" data-pre="${pre}"${((b && b.lvx) || []).length >= LVX_MAX ? " hidden" : ""}>${esc(t("lvAdd", en))}</button>` : ""}
      <p class="fx-pop-note">${esc(t("lvNote", en))}</p></div>`;
  const xGlyph = { email: "@", phone: GLYPH.phone, number: "#", long: "AB" };
  const xbox = (b, i) => { const k = tied(b.to) ? "short" : BOX_KINDS.includes(b.kind) ? b.kind : "short", n = i + 2, lockK = o.locked ? " disabled" : dis;
    const texty = ["short", "long", "email", "phone", "number"].includes(k), ch = !!TYPE[k].choice;
    // 換種類在最上面，必填緊接著，再來是這一種的設定（字數、數字範圍、「其他」、檔案），最後是移動與拿掉。跟第一格那一張同一個順序。
    const menu = can ? dots(" fx-idots fx-bdots", false, t("boxAria", en), `${popH(boxHead(n, k, b.to))}
          ${tied(b.to) ? tiedSel(b.to) : `<label class="fx-pi fx-turn">${IC.turn}<span>${esc(t("turn", en))}</span><select name="xkind" class="fx-type" aria-label="${esc(t("type", en))}" data-fx-redraw="1"${lockK}>${types.filter(v => BOX_KINDS.includes(v)).map(v => `<option value="${v}"${v === k ? " selected" : ""}>${esc(typeLabel(v, en))}</option>`).join("")}</select></label>`}
          ${k === "consent" ? "" : sw(t("req", en), 'name="xneed"', b.need, "fx-sw-req")}
          ${(k === "short" || k === "long") && !tied(b.to) ? swNum("xminlen", t("minLen", en), b.min_len) + swNum("xmaxlen", t("maxLen", en), b.max_len, DEFAULT_MAX[k]) : ""}
          ${k === "number" ? swNum("xmin", t("minNum", en), b.min) + swNum("xmax", t("maxNum", en), b.max) : ""}
          ${k === "single" || k === "multi" || k === "dropdown" ? sw(t("otherSw", en), 'name="xother"', b.other) : ""}${k === "file" ? fileSet(b, "xaccept", "xmaxmb") : ""}
          ${sep}
          ${op("up:" + (i + 1), IC.up, t("boxUp", en))}
          ${op("down:" + (i + 1), IC.down, t("boxDown", en), i === extras.length - 1 ? " disabled" : "")}
          ${op("del:" + (i + 1), IC.del, t("delBox", en))}`) : "";
    const first = k === "long"
      ? `<div class="fx-afield fx-awide"><textarea name="xph" class="fx-abox fx-along" rows="2" ${ph}${dis}>${esc(b.placeholder || "")}</textarea><span class="fx-aglyph" aria-hidden="true">AB</span></div>`
      : `<div class="fx-afield"><input name="xph" class="fx-abox${texty ? "" : " fx-aname"}" value="${esc(b.placeholder || "")}" ${texty ? ph : nameph}${dis}>${k === "short" ? glyphOf(b.to || "") : `<span class="fx-aglyph" aria-hidden="true">${xGlyph[k] || esc(typeLabel(k, en))}</span>`}</div>`;
    const sub = boxKind(b.to || "") === "lv" ? lvEd(b, "x", q.id + ":lv" + n) : ch ? optFold(q.id + ":o" + n, b.options || [], k, "xopt", 'data-fx-xopts="1"')
      : k === "scale" ? scaleEd(b, ["xsmin", "xsmax", "xlmin", "xlmax"]) : k === "file" ? afile + photoNote(b.to) : "";
    return `<div class="fx-brow fx-axtra fx-xk-${k}${b.other ? " fx-xother" : ""}" data-fx-xbox="1">${menu}${first}${linkSel("xto", b.to || "", k)}${kindOf(b.to || "")}${
      can ? `<button type="button" class="fx-xdel" data-fx-local="box-op" data-op="del:${i + 1}" aria-label="${esc(t("delBox", en))}" title="${esc(t("delBox", en))}">×</button>` : ""}${sub}</div>`; };
  // Email、電話、數字在編輯器裡長得跟短答一樣（Paul 2026-12-11：「I don't get email and phone. Like they came up as the same thing」）：格子下面講一句差在哪。
  const NOTE = { email: "noteEmail", phone: "notePhone", number: "noteNumber" };
  // 2026-12-11 稍晚（Paul：「make save to records… the same line. Like a couple of these, they're just one extra lining… it's adding more spaces into the editor」）：
  // 長答的「寫回名單」排在格子右邊，選擇題的排在「加一個選項」那一行，不再自己佔一行。
  if (q.type === "long") field = `<div class="fx-brow fx-brow1 fx-browl"><div class="fx-afield fx-awide"><textarea name="placeholder" class="fx-abox fx-along" rows="3" ${ph}${dis}>${esc(c.placeholder || "")}</textarea><span class="fx-aglyph" aria-hidden="true">AB</span></div>${linkSel("to", c.to || "")}</div>`;
  else if (q.type === "short") field = `<div class="fx-brow"><div class="fx-afield"><input name="placeholder" class="fx-abox" value="${esc(c.placeholder || "")}" ${ph}${dis}>${glyphOf(c.to || "")}</div>${linkSel("to", c.to || "")}${kindOf(c.to || "")}</div>`;
  // 2026-12-11（Paul：「Why is that not in a line… it just goes down and down」）：格子與「寫回名單」排同一行（跟短答一樣），說明在下面一行、不折。
  else if (GLYPH[q.type]) field = `<div class="fx-brow fx-brow1"><div class="fx-afield"><input name="placeholder" class="fx-abox" value="${esc(c.placeholder || "")}" ${ph}${dis}><span class="fx-aglyph" aria-hidden="true">${GLYPH[q.type]}</span></div>${linkSel("to", c.to || "")}</div><p class="fx-anote">${esc(t(NOTE[q.type], en))}</p>`;
  else if (q.type === "date") field = `<div class="fx-brow fx-brow1"><div class="fx-afield"><span class="fx-abox fx-afake">${esc(t("datePh", en))}</span></div>${linkSel("to", c.to || "")}</div>`;
  else if (isChoice(q)) { const ls = linkSel("to", c.to || ""); field = ls ? `<div class="fx-brow fx-orow">${optFold(q.id + ":o1", q.options, q.type, "opt", 'data-fx-opts="1"')}${ls}</div>` : optFold(q.id + ":o1", q.options, q.type, "opt", 'data-fx-opts="1"'); }
  else if (q.type === "scale") field = scaleEd(c, ["scale_min", "scale_max", "min_label", "max_label"]);
  else if (q.type === "file") { const ls = linkSel("to", c.to || "", "file"); field = ls ? `<div class="fx-brow fx-brow1">${afile}${ls}</div>${photoNote(c.to)}` : afile; }
  // 好幾格的題裡，選的、分數、日期、同意、檔案那幾種的第一格也要有名字（填的人靠它分得出哪一格是什麼）。打字的那幾種名字就是格子裡的提示字。
  const nameRow = grid && input && !["short", "long", "email", "phone", "number"].includes(q.type)
    ? `<div class="fx-afield fx-alab"><input name="placeholder" class="fx-abox fx-aname" value="${esc(c.placeholder || "")}" ${nameph}${dis}><span class="fx-aglyph" aria-hidden="true">${esc(typeLabel(q.type, en))}</span></div>` : "";
  // 會收答案的題：第一格與後面的每一格包在同一塊裡。六個點在每一格左邊；boxop 是「加一格、拿掉、往前往後移」交給 readBlock 的那一格（bindLocal 填、readBlock 讀完就清）。
  if (input) field = `<div class="fx-boxes${multi ? " fx-many" : ""}" data-fx-boxes="1"${kindData}>
      <div class="fx-main">${can ? (multi ? boxMenu1() : fullMenu(" fx-idots")) : ""}${nameRow}${field}${grid && boxKind(c.to || "") === "lv" ? lvEd(c, "", q.id + ":lv1") : ""}</div>
      ${extras.map(xbox).join("")}
      ${can ? `<input type="checkbox" name="boxop" class="fx-op" value="" hidden tabindex="-1" aria-hidden="true" data-fx-redraw="1">` : ""}
      <p class="fx-repnote" aria-hidden="true">＋ ${esc(say("addRow", en))}</p></div>`;

  const cls = ["fx-blk", "fx-t-" + q.type, pgb ? "fx-pgb" : "", head || txt ? "fx-deco" : "", can ? "" : "fx-ro", grid ? "fx-isgrid" : "",
    q.required ? "fx-isreq" : "", c.hidden ? "fx-ishid" : "", c.other ? "fx-isother" : "", c.repeat ? "fx-isrep" : ""].filter(Boolean).join(" ");
  return `<div class="${cls}" data-autosave="${esc(act)}" data-id="${id}" data-fx-blk="${id}">
    ${gut}
    <div class="fx-body">
      ${o.saveHint ? `<span class="fx-save">${o.saveHint}</span>` : ""}
      ${title}
      ${help}
      ${field}
      ${input || q.logic.length ? logicHTML(q, rawItems, en, can, o.logicOpen) : ""}
    </div>
  </div>`;
}

// 整塊畫布：一題一塊，最底下一行「打 / 選題型」。「＋」在每一題左邊（加在它下面），最上面那一條留著一顆（加在最前面）。
// opts 同上，再多：{ menuAt（哪一條「＋」開著）, filter（/ 後面打的字）, lockedIds（Set，有人填過的題）, logicOpen（Set，留著不壞舊呼叫） }
export function canvasHTML(rawItems, opts) {
  const o = opts || {}, en = !!o.en;
  const items = rawItems.map(normalize);
  const n = items.length;
  // 換頁那一塊寫「第幾頁」：它是那一頁的開頭。表單第一塊就是換頁的話，它是第一頁的標題（見 pages()）。
  let page = 1;
  const pageNo = items.map((q, i) => q.type === "page" ? (i === 0 ? 1 : ++page) : 0);
  const blocks = items.map((q, i) => (o.canEdit ? gapHTML(i, en, o.menuAt === i && i === 0, o.types, o.filter, o.links ? ROW_PRESETS : null) : "")
    + blockHTML(q, items, Object.assign({}, o, { index: i, count: n, pageNo: pageNo[i], locked: o.lockedIds && o.lockedIds.has(q.id), logicOpen: o.logicOpen && o.logicOpen.has(q.id) ? true : undefined, saveHint: o.hint ? o.hint(q) : "" }))).join("");
  const tail = o.canEdit ? `<div class="fx-tail">
      <input class="fx-slash" data-fx-slash="1" data-noauto="1" placeholder="${esc(t("slash", en))}" aria-label="${esc(t("insert", en))}" value="${esc(o.menuAt === n ? "/" + (o.filter || "") : "")}">
      <button type="button" class="btn ghost sm" data-act="fx-menu" data-at="${n}">${esc(t("insert", en))}</button>
      ${o.menuAt === n ? insertMenuHTML(o.types, n, en, o.filter, o.links ? ROW_PRESETS : null) : ""}</div>` : "";
  return `<div class="fx-canvas${o.canEdit ? "" : " fx-cro"}" data-fx-canvas="1" data-fx-types="${esc((o.types || ALL_TYPES).join(","))}"${o.links ? ' data-fx-links="1"' : ""}${en ? ' data-fx-en="1"' : ""}>${blocks}${tail}</div>`;
}

// 從一塊讀回一題（存檔用）。只讀這一塊畫出來的那幾格；沒畫的設定維持原樣（old）。
export function readBlock(box, old) {
  // 好幾格的題：畫面上第一格是攤開成「這一題的題型」畫的（viewOf），所以從攤開的樣子讀起，最後再收回 config.box。
  const q0 = normalize(old || {}), wasGrid = isGrid(q0), q = wasGrid ? viewOf(q0) : q0;
  const v = name => { const el = box.querySelector(`[name="${name}"]`); return el ? (el.type === "checkbox" ? el.checked : String(el.value).trim()) : undefined; };
  const type = v("type") || q.type;
  // 換成選擇題而還沒有選項：先放兩個，免得存不進去（選擇題至少要有選項）。語言看畫布。
  const seed = () => (box.closest && box.closest("[data-fx-en]")) ? ["Option 1", "Option 2"] : ["選項一", "選項二"];
  // 題目是一格會長高的 textarea：除了「一段說明」，換行都收成一個空白（貼進來的字常帶換行）。
  // 還是預設那幾個字（「新的題目」）的題：畫面上是空的格子加提示字，空著讀回來照舊是預設的字（資料庫要題目有字）。
  const lab0 = v("label"), lab = lab0 === "" && NEW_LABELS.includes(q.label) ? q.label : lab0;
  const out = { id: q.id, key: q.key, type, label: lab != null ? (type === "text" ? lab : lab.replace(/\s*\n\s*/g, " ")) : q.label, help: v("help") != null ? (v("help") || "") : q.help,
    required: v("required") != null ? !!v("required") && !!TYPE[type].input : q.required, options: q.options, config: Object.assign({}, q.config), logic: q.logic };
  // 選項是一顆一顆的 <input name="opt">，照畫面上的順序讀，空的不算。這一題沒有選項那一塊（[data-fx-opts]）就不動。
  if (box.querySelector("[data-fx-opts]")) out.options = [...box.querySelectorAll('[name="opt"]')].map(e => String(e.value).trim()).filter(Boolean);
  for (const k of ["placeholder", "min_label", "max_label", "accept"]) { const x = v(k); if (x != null) { if (x === "") delete out.config[k]; else out.config[k] = x; } }
  for (const k of ["min_len", "max_len", "min", "max", "scale_min", "scale_max", "max_mb"]) { const x = v(k); if (x != null) { if (x === "" || num(x) == null) delete out.config[k]; else out.config[k] = num(x); } }
  // 第一格的必填（2026-12-11 稍晚）：好幾格的題在第一格自己的選單（need）；只有一格的題就是題目的必填。放在 config.need，下面收進 config.box。
  const hasBoxes = !!box.querySelector("[data-fx-boxes]"), nd = v("need");
  if (nd != null) { if (nd) out.config.need = true; else delete out.config.need; }
  else if (hasBoxes) { if (out.required) out.config.need = true; else delete out.config.need; }
  // 「學校：哪一種」那四個選項（lvEd 畫的）：名字一格一格照順序，沒勾的就是不要的。
  const readLv = (root, pre) => { const w = root && root.querySelector(`[data-fx-lved="${pre}"]`); if (!w) return null;
    return { lvl: [...w.querySelectorAll(`[name="${pre}lvl"]`)].map(e => String(e.value).trim()), lvoff: [...w.querySelectorAll(`[name="${pre}lvon"]`)].filter(e => !e.checked).map(e => e.value),
      lvx: [...w.querySelectorAll(`[name="${pre}lvx"]`)].map(e => String(e.value).trim()).filter(Boolean) }; };
  { const lv = readLv(box.querySelector(".fx-main"), ""); if (lv) { out.config.lvl = lv.lvl; out.config.lvoff = lv.lvoff; out.config.lvx = lv.lvx; } }
  // 第二格起的每一格（[data-fx-boxes] 那一塊有畫才讀）：提示字、寫回哪一格、種類，與那一種自己的設定（選項、「其他」、分數兩端、檔案）。
  let ex = wasGrid ? (q0.config.extra || []) : [];
  if (box.querySelector("[data-fx-boxes]")) ex = [...box.querySelectorAll("[data-fx-xbox]")].map((el, i) => {
    const g = n => { const e = el.querySelector(`[name="${n}"]`); return e ? (e.type === "checkbox" ? e.checked : String(e.value).trim()) : undefined; };
    const b = { placeholder: g("xph") || "" }, to = g("xto"), kind = g("xkind");
    if (to) b.to = to;
    if (kind && kind !== "short") b.kind = kind;
    if (el.querySelector("[data-fx-xopts]")) b.options = [...el.querySelectorAll('[name="xopt"]')].map(e => String(e.value).trim()).filter(Boolean);
    else if (TYPE[kind] && TYPE[kind].choice) b.options = seed();
    if (g("xother")) b.other = true;
    if (g("xneed")) b.need = true;
    for (const [n, k] of [["xminlen", "min_len"], ["xmaxlen", "max_len"], ["xmin", "min"], ["xmax", "max"]]) { const x = g(n); if (x != null && x !== "" && num(x) != null) b[k] = num(x); }
    const lv = readLv(el, "x"); if (lv) { b.lvl = lv.lvl; b.lvoff = lv.lvoff; b.lvx = lv.lvx; }
    const o0 = (wasGrid ? (q0.config.extra || []) : [])[i] || {}; if (o0.nowoff) b.nowoff = true; if (o0.nowl) b.nowl = o0.nowl;
    for (const [n, k] of [["xsmin", "scale_min"], ["xsmax", "scale_max"], ["xmaxmb", "max_mb"]]) { const x = g(n); if (x != null && x !== "" && num(x) != null) b[k] = num(x); }
    for (const [n, k] of [["xlmin", "min_label"], ["xlmax", "max_label"], ["xaccept", "accept"]]) { const x = g(n); if (x) b[k] = x; }
    return b;
  });
  const to = v("to"); if (to != null) { if (to) out.config.to = to; else delete out.config.to; }
  // 「現在還在」那個勾在整題的選單裡（nowon、nowl），寫進連到結束年的那一格（第一格就是 out.config，下面收進 config.box）。
  { const nw = box.querySelector('[name="nowon"]');
    if (nw) { const nl = v("nowl") || "", setNow = b => { if (nw.checked) { delete b.nowoff; if (nl) b.nowl = nl; else delete b.nowl; } else { b.nowoff = true; delete b.nowl; } };
      for (const b of ex) if (nowCell(b.to || "")) setNow(b);
      if (nowCell(out.config.to || "")) setNow(out.config); } }
  const rp = v("repeat"); if (rp != null) { if (rp) out.config.repeat = true; else delete out.config.repeat; }
  const ot = v("other"); if (ot != null) { if (ot) out.config.other = true; else delete out.config.other; }
  const hd = v("hidden"); if (hd != null) { if (hd) out.config.hidden = true; else delete out.config.hidden; }
  const key = v("key"); if (key != null) out.key = key.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  // 換了題型：選項只留給有選項的題，題型專屬的設定清掉（留著的話換回來會冒出沒人記得的舊設定）。
  let kind = type;
  if (type !== q.type) {
    if (!TYPE[type].choice) out.options = [];
    // 藏起來不是題型的設定，換題型不會把它放出來（必填在下面補回去）。好幾格的題換的只是第一格的種類：這一格的名字、寫回哪一格、可以加好幾筆都留著。
    const keep = out.config.hidden ? { hidden: true } : {};
    if (TYPE[type].input && (ex.length || out.config.repeat)) for (const k of ["placeholder", "to", "repeat", "need"]) if (out.config[k]) keep[k] = out.config[k];
    else if (TYPE[type].input && out.config.need) keep.need = true;
    out.config = keep;
    if (TYPE[type].choice && !out.options.length) out.options = seed();
  }
  // 加一格、拿掉一格、往前往後移（六個點裡那幾顆按了，bindLocal 把要做的事寫在 boxop 那一格）：全部的格子排成一列動完，再拆回「第一格與後面的」。
  const opEl = box.querySelector('[name="boxop"]'), op = opEl && opEl.checked ? String(opEl.value || "") : "";
  if (opEl) opEl.checked = false;
  if (op && TYPE[kind].input) {
    const first = Object.assign({ placeholder: out.config.placeholder || "", kind, options: out.options }, out.config.to ? { to: out.config.to } : {});
    for (const k of BOX_KEYS) if (out.config[k] != null) first[k] = out.config[k];
    const boxes = [first].concat(ex), a = op.split(":")[0], i = Number(op.split(":")[1]);
    if (a === "add" && boxes.length < BOX_MAX) boxes.push({ placeholder: "" });
    else if (a === "del" && boxes.length > 1 && boxes[i]) boxes.splice(i, 1);
    else if ((a === "up" || a === "down") && boxes[i]) { const j = a === "up" ? i - 1 : i + 1; if (boxes[j]) { const x = boxes[i]; boxes[i] = boxes[j]; boxes[j] = x; } }
    const f = boxes[0]; ex = boxes.slice(1);
    kind = BOX_KINDS.includes(f.kind) ? f.kind : "short";
    out.options = TYPE[kind].choice ? (f.options || []) : [];
    for (const k of BOX_KEYS.concat(["placeholder", "to"])) { if (f[k] != null && f[k] !== "") out.config[k] = f[k]; else delete out.config[k]; }
  }
  // 好幾格（或可以加好幾筆）的題：第一格的種類與設定收進 config.box，題型交給 normalize 決定是短答還是長答。只有一格的題，題型就是那一格的種類。
  if (TYPE[kind].input && (ex.length || out.config.repeat)) {
    const b = { kind, options: out.options };
    for (const k of BOX_KEYS) if (out.config[k] != null) { b[k] = out.config[k]; delete out.config[k]; }
    out.config.box = b; if (ex.length) out.config.extra = ex; else delete out.config.extra;
    out.options = []; out.type = "short";
    // 題目的必填就是「至少一格必填」。
    out.required = [b].concat(ex).some(x => x && x.need);
  } else {
    delete out.config.box; delete out.config.extra; if (!TYPE[kind].input) delete out.config.repeat; out.type = kind;
    // 只剩一格（或本來就一格）：那一格的必填就是題目的必填。lvl、lvoff 只有好幾格的題用得到。
    if (hasBoxes) out.required = !!out.config.need && !!TYPE[kind].input;
    delete out.config.need; delete out.config.lvl; delete out.config.lvoff; delete out.config.lvx;
  }
  // 藏起來的題的必填記在 config.req（理由見 normalize；送給資料庫的 required 那一欄由 wireRequired 算）。放出來的時候 config.req 不留。
  if (out.config.hidden) { if (out.required) out.config.req = true; else delete out.config.req; }
  else delete out.config.req;
  const rules = [...box.querySelectorAll(".fx-rule[data-rule]")];
  if (rules.length || box.querySelector(".fx-logic")) {
    out.logic = rules.map((r, ri) => {
      const g = name => { const el = r.querySelector(`[name="${name}"]`); return el ? el.value : ""; };
      const when = [...r.querySelectorAll(".fx-cond[data-cond]")].map((cEl, ci) => {
        const multi = [...cEl.querySelectorAll(`[name="lg-${ri}-c${ci}-v"][type=checkbox]`)];
        const vEl = cEl.querySelector(`[name="lg-${ri}-c${ci}-v"]`);
        return { q: g(`lg-${ri}-c${ci}-q`), op: g(`lg-${ri}-c${ci}-op`) || "is", v: multi.length ? multi.filter(m => m.checked).map(m => m.value) : (vEl ? vEl.value.trim() : "") };
      });
      return { match: g(`lg-${ri}-match`) || "all", when, do: g(`lg-${ri}-do`) || "show", target: g(`lg-${ri}-target`) };
    });
  }
  return normalize(out);
}

// 邏輯面板上的按鈕（加一條規則、加一個條件、拿掉）：改的是那一題的 logic，回改好的那一題，存檔與重畫交給呼叫的人。
// 新規則預設「當這一題有填，就顯示下一題」，比一條全空的規則好懂。
export function logicAction(act, rawQ, rawItems, ruleIdx, condIdx) {
  const q = normalize(rawQ), items = rawItems.map(normalize);
  const logic = q.logic.map(r => Object.assign({}, r, { when: r.when.map(w => Object.assign({}, w)) }));
  const i = items.findIndex(x => x.id === q.id);
  const next = items.slice(i + 1).find(x => x.type !== "page") || items.find(x => x.id !== q.id && x.type !== "page");
  if (act === "fx-add-rule") logic.push({ match: "all", when: [{ q: isInput(q) ? q.id : (items.find(isInput) || q).id, op: "not_empty", v: "" }], do: "show", target: next ? next.id : "" });
  else if (act === "fx-add-cond" && logic[ruleIdx]) logic[ruleIdx].when.push({ q: q.id, op: "is", v: "" });
  else if (act === "fx-del-rule") logic.splice(ruleIdx, 1);
  else if (act === "fx-del-cond" && logic[ruleIdx]) logic[ruleIdx].when.splice(condIdx, 1);
  return Object.assign({}, q, { logic });
}
// 新的一塊預設長什麼樣。
// ═══════════════════════════════════════════════════════════════════════
// 題目範本（2026-12-11，資料表在遷移檔 2027-03-05-question-templates.sql）
// ═══════════════════════════════════════════════════════════════════════
// Paul：「I will have multiple events that's going to need a event registration… there's several questions that's gonna be the same for every event.
//        I mean, obviously we can make a form template, but also for these questions, can we make a question template as well?」
// 一個範本是「一個名字加一題或好幾題」。六個點的選單裡「存成範本」存那一題；標題的六個點是「這一段存成範本」，存標題與它下面的題目（到下一個標題或換頁為止）。
// 存好的範本列在每一個「＋」選單的最下面，按了就把那幾題抄一份加進去。抄進去之後跟範本沒有關係，之後改範本不會動到已經加進表單的題目。
// 三個編輯器共用：範本是所有幹部一起用的一份清單。規則（條件邏輯）不存進範本，因為規則指的是那一份表單裡的別題。
// 各個編輯器的 main.js 只接兩件事：按「＋」之前叫一次 tplLoad()，以及把 fx-tpl-* 那三個按鈕交給 tplAction()，回來的題目照它自己加題的方式加進去。
export const TPL_MAX = 40;
// 記著的那一份清單：undefined 還沒讀、null 讀不到（資料表還沒建，那時候選單沒有範本、六個點也沒有「存成範本」）、陣列是讀到的。
const TPL = { list: undefined, store: null };
// 這一支不碰資料庫：每個編輯器的 data.js 叫一次 tplUse，把「讀清單、存一個、拿掉一個」三支函式交進來（它們自己去讀寫 form_question_templates）。
//   store：{ list(): [{ id, name, items }], save(name, items): { id, name, items }, del(id) }，出錯就丟例外。
export function tplUse(store) { TPL.store = store || null; }
export const tplList = () => TPL.list;
export const tplSet = list => { TPL.list = list; };   // 測試用
export async function tplLoad(force) {
  if (!TPL.store || (TPL.list !== undefined && !force)) return TPL.list;
  try { TPL.list = await TPL.store.list(); } catch (e) { TPL.list = null; }
  return TPL.list;
}
// 要存的是哪幾題：標題 → 它與下面的題目，到下一個標題或換頁為止；別的 → 就那一題。
export function tplPick(rawItems, id) {
  const items = (rawItems || []).map(N), i = items.findIndex(q => q.id === id); if (i < 0) return [];
  if (items[i].type !== "heading") return [items[i]];
  let j = i + 1; while (j < items.length && items[j].type !== "heading" && items[j].type !== "page") j++;
  return items.slice(i, j).slice(0, TPL_MAX);
}
// 存進範本的樣子：只留題目本身（題型、字、選項、設定）。id、網址代號、規則、藏起來都不帶。
export function tplClean(rawItems) {
  return (rawItems || []).map(N).filter(q => q.type !== "page").map(q => {
    const c = Object.assign({}, q.config); delete c.hidden; delete c.req;
    return { type: q.type, label: q.label, help: q.help, required: !!q.required, options: q.options.slice(), config: c };
  });
}
// 從範本抄出來要加進表單的題目：只留這一種表單收的題型；不是個人連結的題目就把「寫回名單」拿掉（別種表單沒有那一格）。
export function tplBlocks(tpl, types, withLinks) {
  const ok = types && types.length ? types : ALL_TYPES;
  return ((tpl && tpl.items) || []).filter(q => q && ok.includes(q.type)).map(q => {
    const n = normalize(Object.assign({}, q, { id: "", key: "", logic: [] })), c = Object.assign({}, n.config);
    if (!withLinks) { delete c.to; if (c.extra) c.extra = c.extra.map(b => { const x = Object.assign({}, b); delete x.to; return x; }); }
    // 格子的種類也一樣：這一種表單不收的（名單與團隊表單沒有檔案上傳），那一格當短答加進來。
    // 必填（need）留著：那是這一題的意思，不是那一種格子的設定。
    const plain = b => { if (b && b.kind && !ok.includes(b.kind)) { const x = { placeholder: b.placeholder || "" }; if (b.to) x.to = b.to; if (b.need) x.need = true; return x; } return b; };
    if (c.extra) c.extra = c.extra.map(plain);
    // 第一格沒寫種類就是短答（每一種表單都收），不能因為「沒有種類」就整個丟掉（以前會連必填一起丟）。
    if (c.box && c.box.kind && !ok.includes(c.box.kind)) { if (c.box.need) c.box = { need: true }; else delete c.box; }
    return { id: "", key: "", type: n.type, label: n.label, help: n.help, required: n.required, options: n.options, config: c, logic: [] };
  });
}
// 三個按鈕的事都在這裡做完，回給編輯器「接下來要做什麼」：
//   { insert: [題目…], at }  把這幾題加在第 at 個位置（編輯器照自己加題的方式加，id 它自己配）
//   { msg }                  印一句話（存好了、出錯了）；回 null 是什麼都不用做（他按了取消）。
// ctx：{ items: 現在畫面上的題目, en, win: window（問名字與確認用） }
export async function tplAction(act, btn, ctx) {
  const c = ctx || {}, en = !!c.en, win = c.win, d = (btn && btn.dataset) || {};
  const cv = btn && btn.closest ? btn.closest("[data-fx-canvas]") : null;
  const types = cv && cv.dataset.fxTypes ? cv.dataset.fxTypes.split(",") : ALL_TYPES, withLinks = !!(cv && cv.dataset.fxLinks);
  if (!TPL.store) return null;
  if (act === "fx-tpl-save") {
    const items = tplClean(tplPick(c.items, d.id)); if (!items.length) return null;
    const first = String(items[0].label || "").trim().slice(0, 60);
    const name = win ? win.prompt(t("tplName", en), first) : first;
    if (name == null || !String(name).trim()) return null;
    try { const row = await TPL.store.save(String(name).trim().slice(0, 80), items); await tplLoad(true); return { msg: t("tplSaved", en, { name: row.name }) }; }
    catch (e) { await tplLoad(true); return { msg: TPL.list === null ? t("tplNoDb", en) : t("tplErr", en) + ((e && e.message) || "") }; }
  }
  const tpl = (TPL.list || []).find(x => x.id === d.tpl); if (!tpl) return null;
  if (act === "fx-tpl-del") {
    if (win && !win.confirm(t("tplDelAsk", en, { name: tpl.name }))) return null;
    try { await TPL.store.del(tpl.id); } catch (e) { return { msg: t("tplErr", en) + ((e && e.message) || "") }; }
    await tplLoad(true); return { msg: "" };
  }
  if (act === "fx-tpl-insert") {
    const blocks = tplBlocks(tpl, types, withLinks);
    return blocks.length ? { insert: blocks, at: Number(d.at) || 0 } : { msg: t("tplNone", en) };
  }
  return null;
}

export function blankBlock(type, en, preset) {
  if (preset && ROW_PRESETS.some(x => x.v === preset)) return presetBlock(preset, en);
  const label = type === "page" ? "" : type === "heading" ? (en ? "Section" : "一個段落") : type === "text" ? "" : type === "consent" ? (en ? "I agree to the terms above." : "我同意上面的說明。") : "";
  const q = { id: "", type, label, help: "", required: false, options: [], config: {}, logic: [] };
  if (isChoice({ type })) q.options = en ? ["Option 1", "Option 2"] : ["選項一", "選項二"];
  if (type === "scale") q.config = { scale_min: 1, scale_max: 5 };
  if (type === "file") q.config = { accept: "any", max_mb: FILE_MAX_MB };
  return q;
}
// 複製一題：題目後面加「（複本）」，規則不帶過去（帶過去會指到同一題，多半不是人要的）。
export const duplicateOf = (rawQ, en) => { const q = normalize(rawQ); return Object.assign({}, q, { id: "", key: "", label: q.label ? q.label + (en ? " (copy)" : "（複本）") : "", logic: [] }); };
// 拖曳之後的新順序：把 from 那一題放到 to 那一題的位置。回新的 id 順序。
export function moveId(ids, from, to) {
  const a = ids.slice(), i = a.indexOf(from), j = a.indexOf(to);
  if (i < 0 || j < 0 || i === j) return a;
  a.splice(i, 1); a.splice(j, 0, from);
  return a;
}
// 依新順序算出要改 ord 的那幾題（只改真的變了的）。ord 從 1 開始。
export function reorderPatch(items, ids) {
  const out = [];
  ids.forEach((id, i) => { const it = items.find(x => String(x.id) === String(id)); if (it && it.ord !== i + 1) out.push({ id, ord: i + 1 }); });
  return out;
}

// 編輯器的樣式（後台用 admin/admin.css 的外殼，這裡只管畫布本身）。2026-12-07 照 Tally 重做：
// 一題不是一張卡，是一列：左邊 54px 的溝放「＋」與六個點（滑過或點進那一題才出現，觸控螢幕一直看得到），右邊是題目本身。
// 必填的星、「藏起來了」的標籤、「其他」那一顆，都是看選單裡那個勾選框的狀態（:has），勾了馬上變，不用重畫。
export const EDITOR_CSS = `
/* 後台的 admin.css 給每一個 label 一個 14px 的下邊距（給一般的表單用）。編輯器裡的 label 都是排在一行裡的勾與開關，那個邊距會把它往上推、跟旁邊的字對不齊
   （2026-12-11 Paul 傳了兩次截圖）。:where 讓這一條的權重最低，各自有寫邊距的（例如 .fx-lvrow）照舊。 */
:where(.fx-canvas) label{margin-bottom:0}
/* admin.css 的 label i 也有 5px 下邊距（給欄位上面的小標題）；開關的軌道（.fx-sw i）不要。 */
.fx-canvas{max-width:800px}
.fx-blk{position:relative;display:grid;grid-template-columns:54px minmax(0,1fr);padding:16px 18px 18px 0;border:1px solid rgba(16,42,134,.13);border-radius:14px;background:rgba(255,255,255,.4);transition:border-color var(--dur-2) var(--ease)}
/* 一題一個框（2026-12-12，Paul 貼著 Accupass 的表單：「one question with their boxes, there's like a slightly not really obvious line to circle them」）。
   線平常很淡，滑過或點進去深一點，看得出現在在改哪一題。換頁是一條分隔線，不加框。 */
.fx-blk:hover{border-color:rgba(16,42,134,.24)}
.fx-blk:focus-within{border-color:rgba(16,42,134,.42)}
.fx-blk:has(.fx-pgline){border-color:transparent;background:none}
.fx-blk.fx-ro{grid-template-columns:minmax(0,1fr);padding-left:18px}
.fx-cro .fx-blk+.fx-blk{margin-top:12px}   /* 只能看的畫布沒有兩題之間那條插題的縫 */
.fx-blk.fx-drop{box-shadow:inset 0 3px 0 var(--bt-navy)}
.fx-gut{display:flex;align-items:flex-start;justify-content:flex-end;gap:1px;padding:2px 6px 0 0;opacity:0;transition:opacity var(--dur-2) var(--ease)}
.fx-blk:hover .fx-gut,.fx-blk:focus-within .fx-gut,.fx-gut:has(.fx-dots[open]){opacity:1}
@media (hover:none){.fx-gut{opacity:.75}}
.fx-add,.fx-grip{display:inline-flex;align-items:center;justify-content:center;width:22px;height:28px;border:0;background:none;border-radius:7px;color:rgba(16,42,134,.5);cursor:pointer;padding:0;font:400 18px/1 var(--body)}
.fx-add:hover,.fx-grip:hover,.fx-add:focus-visible,.fx-grip:focus-visible,.fx-dots[open] .fx-grip{background:rgba(16,42,134,.1);color:var(--ink)}
.fx-grip{cursor:grab;list-style:none;user-select:none}
.fx-grip::-webkit-details-marker{display:none}
.fx-grip svg{fill:currentColor}
.fx-dots{position:relative}
/* 六個點在答案格旁邊（2026-12-11 稍晚）：浮在那一格左邊的溝裡，跟左邊那一欄一樣滑過或點進那一題才出現。fx-gsp 是替它在左邊那一欄留的空位，「＋」才不會跑位。 */
.fx-gsp{display:inline-block;width:22px;height:28px}
.fx-main,.fx-axtra{position:relative}
.fx-main{width:100%}
.fx-idots{position:absolute;left:-29px;top:8px;opacity:0;transition:opacity var(--dur-2) var(--ease)}
.fx-blk:hover .fx-idots,.fx-blk:focus-within .fx-idots,.fx-idots[open]{opacity:1}
@media (hover:none){.fx-idots{opacity:.75}}
.fx-idots[open]{z-index:6}
.fx-bdots .fx-grip{cursor:pointer}
.fx-main>.fx-brow1,.fx-main>.fx-oeds,.fx-main>.fx-afile,.fx-main>.fx-afield{margin-top:0}
.fx-main>.fx-sced>.fx-pips{margin-top:0}
.fx-main>.fx-alab{margin:0 0 10px}
.fx-axtra>.fx-oeds,.fx-axtra>.fx-sced,.fx-axtra>.fx-afile{flex:1 0 100%;margin-top:0}
.fx-axtra>.fx-afile{max-width:max-content}
.fx-axtra>.fx-sced>.fx-pips{margin-top:0}
.fx-axtra>.fx-afield.fx-awide{flex:1 1 320px;max-width:none}
.fx-axtra.fx-xother .fx-oother,.fx-axtra:has(input[name=xother]:checked) .fx-oother{display:flex}
.fx-many{gap:16px}
.fx-op{display:none}
/* 題目左邊的「＋」開的選單：浮在那一顆下面（跟六個點的選單同一個樣子），開著的時候那一欄不藏。 */
.fx-gut{position:relative}
/* 加一題那一行（2026-12-11）：開在那一題下面，跟題目對齊。 */
.fx-ins{margin:2px 0 10px 54px;padding:8px 10px 6px;border:1px solid rgba(16,42,134,.16);border-radius:14px;background:var(--paper);box-shadow:0 12px 32px rgba(16,42,134,.14)}
.fx-ins .fx-find{display:block;width:100%;box-sizing:border-box;border:0;border-bottom:1px solid rgba(16,42,134,.14);background:none;padding:6px 4px 9px;font:400 15.5px var(--body);color:var(--ink);outline:none}
.fx-ins .fx-find::placeholder{color:rgba(16,42,134,.45)}
.fx-ins .fx-menu{margin:0;padding:8px 2px 4px;border:0;box-shadow:none;background:none;max-width:none}
.fx-ins [hidden]{display:none!important}
.fx-ins .fx-mi:focus-visible{outline:var(--ring);outline-offset:1px;background:rgba(16,42,134,.08)}
.fx-insnone{margin:6px 4px;font:400 13.5px var(--body);color:rgba(16,42,134,.6)}
@media (max-width:560px){.fx-ins{margin-left:46px}}
.fx-akind{font:500 13px/1.4 var(--body);color:rgba(16,42,134,.66)}
.fx-lvh{margin:0 0 6px;font:400 13px/1.4 var(--body);color:rgba(16,42,134,.7)}
/* 收得起來的那幾塊：選項、條件邏輯、「學校：哪一種」都是這一張小卡（foldHTML）。 */
.fx-fold{margin-top:12px;width:100%;max-width:560px;border:1px solid rgba(16,42,134,.14);border-radius:12px;background:rgba(255,255,255,.62)}
.fx-fsum{display:flex;align-items:center;gap:8px;min-height:38px;padding:7px 12px;list-style:none;cursor:pointer;border-radius:11px;font:400 13.5px/1.4 var(--body);color:rgba(16,42,134,.7)}
.fx-fsum::-webkit-details-marker{display:none}
.fx-fsum:hover{background:rgba(16,42,134,.04)}
.fx-fsum:focus-visible{outline:2px solid var(--bt-navy);outline-offset:2px}
.fx-fsum>.fx-ic{flex:none;opacity:.7}
.fx-fsum>b{flex:none;font-weight:600;color:var(--ink)}
.fx-fsay{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fx-fchev{flex:none;margin-left:auto;opacity:.55;transition:transform .15s ease}
.fx-fold[open]>.fx-fsum{border-radius:11px 11px 0 0;border-bottom:1px solid rgba(16,42,134,.1)}
.fx-fold[open]>.fx-fsum .fx-fsay{visibility:hidden}
.fx-fold[open]>.fx-fsum .fx-fchev{transform:rotate(180deg)}
.fx-fbody{padding:10px 12px 12px;font:400 14px/1.45 var(--body);color:var(--ink)}
.fx-fold .fx-oeds{margin-top:0;gap:6px;align-items:stretch}
.fx-fold .fx-oed{padding:4px 8px;border-radius:9px;box-shadow:none}
.fx-fold .fx-oed input{font-size:14.5px}
.fx-fold .fx-ofoot{margin-top:2px;align-self:flex-start}
.fx-fold .fx-oadd{padding:4px 10px;border-radius:9px;font-size:13.5px}
.fx-fadd{margin-top:6px}
.fx-orow{align-items:flex-start}
.fx-orow>.fx-fold{flex:1 1 320px;min-width:0;margin-top:0}   /* min-width：手機上選項的摘要很長，沒有這個會把卡撐出那一題的框 */
.fx-orow>.fx-to{margin-top:6px}
.fx-axtra>.fx-fold{flex:1 0 100%}
@media (prefers-reduced-motion:reduce){.fx-fchev{transition:none}}
.fx-lvrow{display:flex;align-items:center;gap:10px;margin:4px 0}
.fx-lvrow input[type=checkbox]{width:17px;height:17px;flex:none;accent-color:var(--bt-navy)}
.fx-info{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin:0 0 0 7px;padding:0;border:1px solid rgba(16,42,134,.35);border-radius:50%;background:none;font:700 10.5px/1 var(--body);color:rgba(16,42,134,.7);flex:none;cursor:pointer}
.fx-info:hover,.fx-info[aria-expanded=true]{background:var(--bt-navy);border-color:var(--bt-navy);color:var(--bt-cream)}
.fx-info:focus-visible{outline:var(--ring);outline-offset:2px}
.fx-infonote[hidden]{display:none}
.fx-nw{white-space:nowrap;display:inline-flex;align-items:center}
.fx-nowv{display:flex;align-items:center;gap:8px}
.fx-nowv span{flex:none;font-size:13px;color:rgba(16,42,134,.72)}
.fx-lvxrow{display:flex;align-items:center;gap:10px;margin:4px 0}
.fx-lvdot{width:17px;height:17px;flex:none;border-radius:3px;background:var(--bt-navy) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 8.5l2.5 2.5L12 5.5' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/13px no-repeat}
.fx-lvxrow:hover .fx-ox,.fx-lvxrow:focus-within .fx-ox{opacity:1}
.fx-lvadd{margin:6px 0 2px 27px}
.fx-lvin{flex:1;min-width:0;padding:6px 10px;border:1px solid rgba(16,42,134,.2);border-radius:8px;background:var(--paper);font:inherit;font-size:14px}
/* 範本：選單最下面自己一行，名字後面一顆小的「×」拿掉。 */
.fx-menu-h{flex-basis:100%;margin:6px 2px 0;padding-top:8px;border-top:1px solid rgba(16,42,134,.12);font:600 12px var(--body);letter-spacing:.08em;text-transform:uppercase;color:rgba(16,42,134,.66)}
.fx-tpl{display:inline-flex;align-items:center}
.fx-mi.fx-mi-tpl{border-color:var(--bt-orange);border-radius:999px 0 0 999px;border-right:0}
.fx-mi-tpl i{font-style:normal;font-weight:500;margin-left:6px;opacity:.7}
.fx-tpl-x{border:1px solid var(--bt-orange);border-left:1px solid rgba(16,42,134,.14);background:rgba(255,255,255,.9);border-radius:0 999px 999px 0;padding:6px 9px 6px 7px;font:600 13px/1.25 var(--body);color:rgba(16,42,134,.6);cursor:pointer}
.fx-tpl-x:hover,.fx-tpl-x:focus-visible{background:var(--bt-navy);color:var(--bt-cream)}
.fx-pop{position:absolute;z-index:40;top:32px;left:0;width:min(304px,calc(100vw - 40px));padding:6px;border:1px solid rgba(16,42,134,.16);border-radius:14px;background:var(--paper);box-shadow:0 16px 44px rgba(16,42,134,.2);font:400 14.5px var(--body);color:var(--ink);cursor:default}
.fx-pop-h{margin:0 0 4px;padding:8px 10px 8px;font-weight:600;font-size:13px;color:rgba(16,42,134,.72);border-bottom:1px solid rgba(16,42,134,.1)}
.fx-pop-sep{height:1px;background:rgba(16,42,134,.1);margin:5px 0}
/* 選單裡的「刪掉這一題？」（後台的 .ask，樣式在 admin.css）：在這麼窄的選單裡原本會折成兩行、按鈕一上一下（Paul 2026-12-11：「fix this layout as well」）。
   這裡排成一句話一行、下面兩顆按鈕一樣寬。 */
.fx-pop label{margin-bottom:0}   /* 後台的 label 預設下面留 14px，在選單裡會多出一條空白 */
.fx-pop .ask{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;box-sizing:border-box;margin:2px 0;padding:10px;box-shadow:none}
.fx-pop .ask-t{grid-column:1 / -1;max-width:none}
.fx-pop .ask .btn{width:100%;justify-content:center;text-align:center;margin:0}
.fx-pop-note{font-size:12.5px;line-height:1.55;color:rgba(16,42,134,.78);margin:2px 10px 6px}
.fx-sw{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 10px;border-radius:8px;cursor:pointer;position:relative}
.fx-sw:hover,.fx-pi:hover,.fx-pi:focus-visible{background:rgba(16,42,134,.06)}
.fx-sw input,.fx-hide input{position:absolute;opacity:0;width:1px;height:1px;margin:0}
.fx-sw i{flex:none;margin:0;width:36px;height:21px;border-radius:999px;background:rgba(16,42,134,.26);position:relative;transition:background var(--dur-2) var(--ease)}
.fx-sw i::after{content:"";position:absolute;top:2px;left:2px;width:17px;height:17px;border-radius:50%;background:var(--bt-cream);transition:transform var(--dur-2) var(--ease)}
.fx-sw input:checked+i{background:var(--bt-navy)}
.fx-sw input:checked+i::after{transform:translateX(15px)}
.fx-sw input:focus-visible+i{outline:var(--ring);outline-offset:2px}
.fx-sw input:disabled+i{opacity:.4}
.fx-swv{padding:0 10px 7px}
.fx-sw:has(input:not(:checked))+.fx-swv{display:none}
.fx-swv input,.fx-prow input,.fx-prow select,.fx-turn select{font:400 14px var(--body);border:1px solid rgba(16,42,134,.24);border-radius:8px;padding:6px 8px;background:rgba(255,255,255,.9);color:var(--ink);width:100%;min-width:0}
.fx-prow{display:flex;align-items:center;gap:10px;padding:5px 10px}
.fx-prow span{flex:0 0 auto;max-width:55%}
.fx-pi{display:flex;align-items:center;gap:10px;width:100%;padding:7px 10px;border:0;background:none;border-radius:8px;font:400 14.5px var(--body);color:var(--ink);text-align:left;cursor:pointer;position:relative}
.fx-pi[disabled]{opacity:.32;cursor:default;background:none}
.fx-ic{flex:none;opacity:.72}
.fx-hide .b{display:none}
.fx-hide:has(input:checked) .a{display:none}
.fx-hide:has(input:checked) .b{display:inline;font-weight:600}
.fx-hide:has(input:focus-visible){outline:var(--ring)}
.fx-hnote{display:none}
.fx-pop:has(input[name=hidden]:checked) .fx-hnote{display:block}
.fx-turn span{flex:1}
.fx-turn select{width:auto;max-width:56%}
.fx-pop .rc-key{display:flex;align-items:center;gap:10px;padding:5px 10px;font:400 14.5px var(--body)}
.fx-pop .rc-key input{flex:1;width:auto;min-width:0;font:400 14px var(--body);padding:6px 8px}
.fx-body{min-width:0;position:relative}
.fx-save{position:absolute;top:-8px;right:0;z-index:1;pointer-events:none}
.fx-save .autosave:not(:empty){display:inline-block;padding:1px 8px;border-radius:999px;background:var(--paper)}
.fx-trow{display:flex;align-items:flex-start;gap:7px}
.fx-blk textarea.fx-ltitle,.fx-blk textarea.fx-ltxt,.fx-blk textarea.fx-lhelp{display:block;border:0;background:none;resize:none;overflow:hidden;color:var(--ink);padding:2px 0;margin:0;border-radius:4px;min-height:0;width:auto;max-width:100%;field-sizing:content}
.fx-blk textarea.fx-ltitle{flex:0 1 auto;min-width:9ch;font:700 19px/1.45 var(--body)}
.fx-blk textarea.fx-lhead{font-family:var(--display);font-size:24px;line-height:1.3}
.fx-blk textarea.fx-ltxt{width:100%;min-height:3.2em;font:400 15.5px/1.7 var(--body)}
.fx-blk textarea.fx-lhelp{width:100%;font:400 14px/1.6 var(--body);color:rgba(16,42,134,.82);padding:0}
/* 2026-12-11 稍晚（Paul：「these boxes, it feels a little tight… move them apart a little bit more」）：題目跟說明之間 6px，說明跟答案格之間 9px 變 16px。 */
.fx-blk textarea.fx-lhelp{margin-top:6px}
.fx-blk textarea.fx-lhelp:placeholder-shown{height:0;min-height:0;opacity:0;padding:0;margin-top:0}
.fx-blk:focus-within textarea.fx-lhelp:placeholder-shown{height:auto;opacity:1;padding:0;margin-top:6px}
.fx-blk textarea.fx-ltitle:focus,.fx-blk textarea.fx-ltxt:focus,.fx-blk textarea.fx-lhelp:focus{outline:none;background:rgba(255,255,255,.55)}
.fx-blk textarea::placeholder,.fx-blk .fx-oed input::placeholder{color:rgba(16,42,134,.36)}
@supports not (field-sizing:content){.fx-blk textarea.fx-ltitle{flex:1 1 auto;width:100%}.fx-oed input{width:14em}}
.fx-star{display:none;flex:none;align-items:center;justify-content:center;width:20px;height:20px;margin-top:5px;border-radius:50%;background:rgba(16,42,134,.1);font:700 14px/1 var(--body);color:var(--ink);padding-top:5px}
.fx-blk.fx-ro.fx-isreq .fx-star,.fx-blk:has(input[name=required]:checked) .fx-star{display:inline-flex}
.fx-hidtag{display:none;flex:none;align-self:flex-start;margin-top:5px;padding:2px 9px;border-radius:999px;background:rgba(16,42,134,.1);font:600 12px/1.5 var(--body);color:var(--ink);white-space:nowrap}
.fx-blk.fx-ro.fx-ishid .fx-hidtag,.fx-blk:has(input[name=hidden]:checked) .fx-hidtag{display:inline-flex}
.fx-blk.fx-ro.fx-ishid .fx-afield,.fx-blk.fx-ro.fx-ishid .fx-oeds,.fx-blk.fx-ro.fx-ishid .fx-sced,.fx-blk.fx-ro.fx-ishid textarea,
.fx-blk:has(input[name=hidden]:checked) .fx-afield,.fx-blk:has(input[name=hidden]:checked) .fx-oeds,.fx-blk:has(input[name=hidden]:checked) .fx-sced,.fx-blk:has(input[name=hidden]:checked) .fx-body>textarea,.fx-blk:has(input[name=hidden]:checked) .fx-trow textarea{opacity:.5}
.fx-cbox{flex:none;width:19px;height:19px;margin-top:6px;border:1.5px solid rgba(16,42,134,.45);border-radius:5px;background:rgba(255,255,255,.8)}
.fx-afield{position:relative;max-width:440px;margin-top:16px}
.fx-afield.fx-awide{max-width:none}
/* 短答的好幾格（2026-12-11）：一格一排，右邊是「寫回名單哪一格」與拿掉。勾了「可以加好幾筆」才看得到最下面那一行示意。 */
.fx-boxes{display:grid;gap:9px;margin-top:16px;justify-items:start;grid-template-columns:minmax(0,1fr)}
.fx-brow{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;width:100%}
.fx-brow .fx-afield{flex:1 1 240px;max-width:440px;margin-top:0}
.fx-xdel{flex:0 0 auto;width:30px;height:30px;border-radius:50%;border:1px solid rgba(16,42,134,.26);background:none;color:rgba(16,42,134,.62);font:400 17px/1 var(--body);cursor:pointer;display:grid;place-items:center;padding:0 0 2px}
.fx-xdel:hover,.fx-xdel:focus-visible{background:var(--bt-navy);border-color:var(--bt-navy);color:var(--bt-cream)}
.fx-repnote{display:none;margin:0;font:600 14px var(--body);color:rgba(16,42,134,.5);border:1px dashed rgba(16,42,134,.3);border-radius:999px;padding:6px 14px}
.fx-isrep .fx-repnote,[data-fx-blk]:has(input[name=repeat]:checked) .fx-repnote{display:block}
[data-fx-blk]:has(input[name=repeat]:not(:checked)) .fx-repnote{display:none}
.fx-to{display:inline-flex;align-items:center;gap:7px;font:500 13px var(--body);color:rgba(16,42,134,.72);margin:0}
.fx-body > .fx-to{margin-top:9px}
.fx-to select{font:500 13px var(--body);color:var(--ink);padding:6px 26px 6px 10px;border:1px solid rgba(16,42,134,.26);border-radius:9px;background-color:rgba(255,255,255,.82);max-width:190px}
.fx-anote{margin:7px 0 0;font:400 13px/1.55 var(--body);color:rgba(16,42,134,.66);max-width:none}
.fx-brow1{margin-top:16px}
.fx-browl{align-items:flex-start}
.fx-browl .fx-afield.fx-awide{flex:1 1 320px;max-width:none}
.fx-browl .fx-to{margin-top:9px}
.fx-ofoot{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}
.fx-ofoot:empty{display:none}
.fx-abox{display:block;width:100%;font:400 16px/1.5 var(--body);color:rgba(16,42,134,.58);padding:11px 44px 11px 14px;border:1px solid rgba(16,42,134,.26);border-radius:12px;background:rgba(255,255,255,.82);box-shadow:0 1px 2px rgba(16,42,134,.07)}
.fx-abox::placeholder{color:rgba(16,42,134,.3)}
.fx-abox:hover{border-color:rgba(16,42,134,.45)}
.fx-abox:focus{outline:none;border-color:var(--bt-navy);color:var(--ink)}
.fx-blk textarea.fx-along{min-height:112px;resize:none;line-height:1.65;overflow:auto;field-sizing:fixed;width:100%}
.fx-aglyph{position:absolute;right:13px;top:13px;font:600 12px/1.5 var(--body);color:rgba(16,42,134,.42);pointer-events:none}
.fx-afake{color:rgba(16,42,134,.36)}
.fx-afile{display:inline-flex;margin-top:16px;border:1px dashed rgba(16,42,134,.42);border-radius:12px;padding:12px 18px;font-weight:600;color:rgba(16,42,134,.6);background:rgba(255,255,255,.55)}
.fx-oeds{display:flex;flex-direction:column;align-items:flex-start;gap:8px;margin-top:16px;counter-reset:fxo}
.fx-oed{display:flex;align-items:center;gap:10px;max-width:100%;padding:7px 10px;border:1px solid rgba(16,42,134,.24);border-radius:11px;background:rgba(255,255,255,.82);box-shadow:0 1px 2px rgba(16,42,134,.07);counter-increment:fxo}
.fx-oed:focus-within{border-color:var(--bt-navy)}
.fx-oltr{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:5px;background:var(--bt-navy);color:var(--bt-cream);font:700 12px/1 var(--body)}
.fx-oltr::before{content:counter(fxo,upper-alpha)}
.fx-omulti .fx-oltr{border-radius:50%}
.fx-oed input{flex:1 1 auto;min-width:7ch;max-width:100%;border:0;background:none;font:400 16px/1.5 var(--body);color:var(--ink);padding:1px 0;field-sizing:content}
.fx-oed input:focus{outline:none}
.fx-ox{flex:none;border:0;background:none;color:rgba(16,42,134,.5);font:400 18px/1 var(--body);padding:0 3px;border-radius:6px;cursor:pointer;opacity:0}
.fx-oed:hover .fx-ox,.fx-oed:focus-within .fx-ox{opacity:1}
.fx-ox:hover,.fx-ox:focus-visible{background:rgba(16,42,134,.1);color:var(--ink)}
@media (hover:none){.fx-ox{opacity:.7}}
.fx-oother{display:none;border-style:dashed;color:rgba(16,42,134,.72);font-size:16px}
.fx-blk.fx-ro.fx-isother .fx-oother,.fx-blk:has(input[name=other]:checked) .fx-oother{display:flex}
.fx-oadd{border:1px dashed rgba(16,42,134,.32);background:none;border-radius:11px;padding:7px 14px;font:400 15px var(--body);color:rgba(16,42,134,.62);cursor:pointer}
.fx-oadd:hover,.fx-oadd:focus-visible{border-color:var(--bt-navy);color:var(--ink)}
.fx-pips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.fx-pip{display:flex;align-items:center;justify-content:center;min-width:42px;height:42px;padding:0 6px;border:1px solid rgba(16,42,134,.26);border-radius:10px;background:rgba(255,255,255,.7);font:700 16px var(--display);color:rgba(16,42,134,.7)}
.fx-f{display:flex;flex-direction:column;gap:3px;margin:8px 0 0;font-size:13px;min-width:0}
.fx-f i{font-style:normal;color:rgba(16,42,134,.75)}
.fx-f input{font:400 14.5px var(--body);border:1px solid rgba(16,42,134,.22);border-radius:9px;padding:7px 9px;background:rgba(255,255,255,.85);color:var(--ink);width:100%}
.fx-row{display:flex;flex-wrap:wrap;gap:10px}.fx-row .fx-f{flex:1 1 150px}.fx-row .fx-fnum{flex:0 1 84px}
.fx-pgline{display:flex;align-items:center;gap:12px;margin:6px 0 2px;font:600 12.5px var(--body);letter-spacing:.04em;color:rgba(16,42,134,.62)}
.fx-pgline::before,.fx-pgline::after{content:"";flex:1;height:1px;background:rgba(16,42,134,.24)}
.fx-pgline::before{flex:0 0 18px}
/* 一條規則兩欄：左邊「當／就」，右邊條件與要做的事。多一個條件就在右邊多一行。 */
.fx-rule{display:grid;grid-template-columns:max-content minmax(0,1fr);column-gap:12px;row-gap:6px;align-items:center;padding:4px 0}
.fx-rule+.fx-rule{border-top:1px solid rgba(16,42,134,.1);margin-top:8px;padding-top:12px}
.fx-rule>.fx-warn{grid-column:1/-1}
.fx-rlab{grid-column:1;font:600 12.5px/1 var(--body);letter-spacing:.02em;color:rgba(16,42,134,.6);text-transform:uppercase}
.fx-rmatch,.fx-cond,.fx-rrow,.fx-rule>.fx-link{grid-column:2}
.fx-rule>.fx-link{justify-self:start}
.fx-xi{width:26px;height:26px;padding:0;border:1px solid rgba(16,42,134,.2);border-radius:50%;background:none;text-decoration:none;font:400 15px/1 var(--body);color:rgba(16,42,134,.6);cursor:pointer}
.fx-xi:hover{color:var(--ink);border-color:rgba(16,42,134,.45)}
.fx-rmatch+.fx-cond{grid-column:2}
.fx-rmatch,.fx-rrow,.fx-cond{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:14px}
.fx-rule select,.fx-rule input:not([type=checkbox]){font:600 13.5px var(--body);border:1px solid rgba(16,42,134,.18);border-radius:9px;padding:6px 8px;background:rgba(16,42,134,.05);color:var(--ink);max-width:100%}
.fx-cond select:first-child{max-width:16em}
.fx-cvs{display:flex;flex-wrap:wrap;gap:4px 10px}
.fx-cv{display:inline-flex;gap:4px;align-items:center;font-size:13px}
.fx-x,.fx-link{border:0;background:none;padding:2px 4px;font:600 12.5px var(--body);color:var(--ink);text-decoration:underline;text-underline-offset:3px;cursor:pointer;opacity:.75}
.fx-x:hover,.fx-link:hover{opacity:1}
.fx-warn{font-size:13px;font-weight:600;margin:0 0 6px;padding:4px 8px;border-left:3px solid var(--bt-orange);background:rgba(255,196,108,.22)}
.fx-gap{position:relative;height:12px;display:flex;align-items:center;justify-content:center}
.fx-gap:first-child{height:18px}
.fx-gap.open{height:auto;flex-direction:column;align-items:flex-start;padding:6px 0 6px 54px}
.fx-plus{border:1px solid rgba(16,42,134,.22);background:var(--paper);color:var(--ink);width:24px;height:24px;border-radius:999px;font-size:14px;line-height:1;padding:0;cursor:pointer;opacity:0;transition:opacity var(--dur-2) var(--ease)}
.fx-gap:hover .fx-plus,.fx-plus:focus-visible,.fx-gap.open .fx-plus{opacity:1}
.fx-mi.fx-mi-pre{border-style:dashed}
.fx-menu{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;padding:10px;border:1px solid rgba(16,42,134,.18);border-radius:12px;background:var(--paper);box-shadow:0 10px 28px rgba(16,42,134,.12);max-width:740px}
.fx-mi{border:1px solid rgba(16,42,134,.2);background:rgba(255,255,255,.9);border-radius:999px;padding:6px 12px;font:600 13px var(--body);color:var(--ink);cursor:pointer}
.fx-mi:hover,.fx-mi:focus-visible{background:var(--bt-navy);color:var(--bt-cream)}
.fx-tail{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0 0 54px}
.fx-slash{flex:1 1 220px;border:0;border-bottom:1px dashed rgba(16,42,134,.26);border-radius:0;padding:10px 2px;background:none;font:400 15.5px var(--body);color:var(--ink)}
.fx-slash:focus{outline:none;border-bottom-color:var(--bt-navy)}
.fx-tail .fx-menu{flex-basis:100%}
.fx-share{border:0;border-radius:18px;padding:0;background:var(--paper);color:var(--ink);font-family:var(--body);width:min(440px,calc(100vw - 32px));box-shadow:0 20px 60px rgba(16,42,134,.28)}
.fx-share::backdrop{background:rgba(16,42,134,.38)}
.fx-share-in{position:relative;padding:22px 22px 24px}
.fx-share h2{margin:0 0 14px;font-family:var(--display);font-size:20px;line-height:1.3}
.fx-share-x{position:absolute;top:10px;right:10px;margin:0}
.fx-share-x button{background:none;border:0;font-size:24px;line-height:1;color:var(--ink);cursor:pointer;padding:6px 10px;border-radius:8px}
.fx-share-row{display:flex;gap:8px}
.fx-share-row input{flex:1;min-width:0;font:inherit;font-size:14px;padding:10px 12px;border:1px solid rgba(16,42,134,.25);border-radius:10px;background:rgba(255,255,255,.55);color:var(--ink)}
.fx-share-copy{font:inherit;font-weight:600;font-size:14px;padding:10px 16px;border-radius:999px;border:0;background:var(--bt-navy);color:var(--bt-cream);cursor:pointer;white-space:nowrap}
.fx-share-who,.fx-share-warn,.fx-share-note{font-size:13.5px;line-height:1.6;margin:10px 0 0}
.fx-share-warn{margin:0 0 12px;padding:10px 12px;border-radius:10px;background:rgba(255,196,108,.35)}
.fx-share-qr{margin-top:16px;display:flex;justify-content:center}
.fx-share-qr svg{width:200px;height:200px;display:block;border-radius:8px}
.fx-mode{display:inline-flex;border:1px solid rgba(16,42,134,.25);border-radius:999px;padding:2px;margin:0 0 12px}
.fx-mode button{border:0;background:none;padding:6px 14px;border-radius:999px;font:600 13px var(--body);color:var(--ink);cursor:pointer}
.fx-mode button[aria-pressed=true]{background:var(--bt-navy);color:var(--bt-cream)}
#bt-root:has(.fx-pvpage){z-index:100}
body:has(.fx-pvpage){overflow:hidden}
#bt-root:has(.fx-pvpage) .toasts{z-index:70}
.fx-pvpage{position:fixed;inset:0;z-index:55;overflow:auto;overscroll-behavior:contain;background:var(--paper);padding:0 16px 72px}
.fx-pvbar{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:720px;margin:0 auto;padding:14px 0 12px;background:var(--paper);border-bottom:1px solid rgba(16,42,134,.14)}
.fx-pvback{border:1px solid rgba(16,42,134,.3);background:none;border-radius:999px;padding:8px 16px;font:600 14px var(--body);color:var(--ink);cursor:pointer}
.fx-pvback:hover,.fx-pvback:focus-visible{background:var(--bt-navy);color:var(--bt-cream)}
.fx-pvtag{font:600 12px/1 var(--body);letter-spacing:.1em;text-transform:uppercase;color:rgba(16,42,134,.6)}
.fx-pvbox{max-width:720px;margin:0 auto;padding:26px 0 0}
.fx-pvbox .btn{display:inline-block;background:var(--bt-navy);color:var(--bt-cream);border:0;border-radius:999px;padding:11px 22px;font:600 15px var(--body);cursor:pointer}
.fx-pvbox .btn.ghost{background:none;color:var(--ink);border:1px solid rgba(16,42,134,.3)}
@media (max-width:560px){.fx-gut{opacity:.75}.fx-blk{grid-template-columns:46px minmax(0,1fr);padding-right:12px}.fx-gap.open{padding-left:0}.fx-tail{margin-left:46px}.fx-blk textarea.fx-ltitle{font-size:17.5px}}
@media (prefers-reduced-motion:reduce){.fx-blk,.fx-plus,.fx-gut,.fx-idots,.fx-sw i,.fx-sw i::after{transition:none!important}}
`;

// 編輯器上方「編輯／預覽」那一對按鈕。
// 預覽是蓋滿整個視窗的一頁（Paul 2026-12-07：「預覽可以整頁嗎」）：上面一條只有「回去編輯」，下面就是填的人看到的表單。
// 三個後台在預覽的時候畫這一塊，再在 #fx-pv 上 mount 引擎。lang 是那一份表單的語言（給瀏覽器斷字用），en 是後台介面的語言。
export function previewHTML(en, lang) {
  return `<div class="fx-pvpage" data-fx-preview="1"><div class="fx-pvbar"><button type="button" class="fx-pvback" data-act="fx-mode" data-v="edit">${esc(t("backEdit", en))}</button><span class="fx-pvtag">${esc(t("preview", en))}</span></div><div class="fx-pvbox" id="fx-pv"${lang ? ` lang="${esc(lang)}"` : ""}></div></div>`;
}
export function modeHTML(mode, en) {
  return `<div class="fx-mode" role="group"><button type="button" data-act="fx-mode" data-v="edit" aria-pressed="${mode !== "preview"}">${esc(t("edit", en))}</button><button type="button" data-act="fx-mode" data-v="preview" aria-pressed="${mode === "preview"}">${esc(t("preview", en))}</button></div>`;
}

// ── 分享（2026-12-07）──────────────────────────────────────────────
// Paul：「every form should have a share button where we can share outside of our organization」。
// 三個後台的表單頁首各有一顆「分享」（data-act="fx-share"），按了叫 openShare()：跳出一格，裡面是連結、複製、QR code，
// 再加一句「誰填得到」。o：{ url, en, state: "open"|"draft"|"closed", who: "anyone"|"account"|"team", qr: async url => svg 字串 }。
// QR code 由後台自己畫（各資料夾的 src/qr.js，按了才載），這一支不帶產生器，對外的填寫頁不用多抓那一段。
export const shareLabel = en => t("share", en);
export function shareHTML(o) {
  const en = !!o.en, warn = o.state === "open" ? "" : o.state === "closed" ? "shareClosed" : "shareDraft";
  const who = { anyone: "shareAnyone", account: "shareAccount", team: "shareTeam" }[o.who];
  return `<div class="fx-share-in"><form method="dialog" class="fx-share-x"><button aria-label="${esc(t("shareClose", en))}">×</button></form><h2>${esc(t("share", en))}</h2>`
    + (warn ? `<p class="fx-share-warn">${esc(t(warn, en))}</p>` : "")
    + `<div class="fx-share-row"><input readonly id="fx-share-url" value="${esc(o.url)}" aria-label="${esc(t("shareLink", en))}"><button type="button" class="fx-share-copy" data-fx-share="copy">${esc(t("shareCopy", en))}</button></div>`
    + (who ? `<p class="fx-share-who">${esc(t(who, en))}</p>` : "")
    + `<div class="fx-share-qr" id="fx-share-qr"></div></div>`;
}
export function openShare(doc, o) {
  const d = doc || document, w = d.defaultView;
  ensureStyle(d);
  const old = d.getElementById("fx-share"); if (old) old.remove();
  const dlg = d.createElement("dialog"); dlg.id = "fx-share"; dlg.className = "fx-share"; dlg.innerHTML = shareHTML(o);
  d.body.appendChild(dlg);
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", async e => {
    if (e.target === dlg) { dlg.close(); return; }   // 點旁邊暗的地方就關
    const b = e.target.closest && e.target.closest('[data-fx-share="copy"]'); if (!b) return;
    try { await w.navigator.clipboard.writeText(o.url); b.textContent = t("shareCopied", o.en); w.setTimeout(() => { if (b.isConnected) b.textContent = t("shareCopy", o.en); }, 1600); }
    catch (x) { const i = dlg.querySelector("#fx-share-url"); i.focus(); i.select(); }   // 瀏覽器不給複製：把連結選起來，讓他自己按複製
  });
  dlg.showModal();
  const box = dlg.querySelector("#fx-share-qr"), fail = () => { if (box.isConnected) box.innerHTML = `<p class="fx-share-note">${esc(t("shareQrFail", o.en))}</p>`; };
  if (o.qr) Promise.resolve().then(() => o.qr(o.url)).then(svg => { if (!svg) return fail(); if (box.isConnected) box.innerHTML = svg; }).catch(fail);
  return dlg;
}

// 拖曳排序：掛在畫布外面那一個不會被換掉的元素上一次。onMove(fromId, toId)。
function foldResay(el) {
  const f = el && el.closest && el.closest("details.fx-fold[data-fx-say]"); if (!f) return;
  const sayEl = f.querySelector(":scope > summary .fx-fsay"), en = f.dataset.fxEn === "1"; if (!sayEl) return;
  if (f.dataset.fxSay === "opts") sayEl.innerHTML = optSay([...f.querySelectorAll('input[name="opt"],input[name="xopt"]')].map(x => x.value), en);
  else if (f.dataset.fxSay === "lv") sayEl.innerHTML = esc([...f.querySelectorAll(".fx-lvrow")].filter(r => r.querySelector("input[type=checkbox]").checked).map(r => { const i = r.querySelector(".fx-lvin"); return i.value.trim() || i.placeholder; })
    .concat([...f.querySelectorAll(".fx-lvxrow .fx-lvin")].map(i => i.value.trim()).filter(Boolean)).join(en ? ", " : "、"));
}
export function bindDrag(root, onMove) {
  if (!root || root.dataset.fxDrag === "1") return;
  root.dataset.fxDrag = "1";
  let from = null;
  root.addEventListener("dragstart", e => { const g = e.target.closest && e.target.closest("[data-fx-drag]"); if (!g) return; from = g.dataset.fxDrag; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", from); const blk = g.closest("[data-fx-blk]"); if (blk) e.dataTransfer.setDragImage(blk, 20, 20); } catch (x) { /* 舊瀏覽器 */ } });
  root.addEventListener("dragover", e => { if (!from) return; const b = e.target.closest && e.target.closest("[data-fx-blk]"); if (!b) return; e.preventDefault(); for (const x of root.querySelectorAll(".fx-drop")) if (x !== b) x.classList.remove("fx-drop"); b.classList.add("fx-drop"); });
  root.addEventListener("dragleave", e => { const b = e.target.closest && e.target.closest("[data-fx-blk]"); if (b && !b.contains(e.relatedTarget)) b.classList.remove("fx-drop"); });
  root.addEventListener("drop", e => { const b = e.target.closest && e.target.closest("[data-fx-blk]"); if (!from || !b) return; e.preventDefault(); b.classList.remove("fx-drop"); const to = b.dataset.fxBlk; const f = from; from = null; if (to && to !== f) onMove(f, to); });
  root.addEventListener("dragend", () => { from = null; for (const x of root.querySelectorAll(".fx-drop")) x.classList.remove("fx-drop"); });
  bindLocal(root);
}

// 編輯器自己在畫面上處理的小動作（不用後台記狀態、不用重畫），bindDrag 掛的時候一起掛：
//   六個點的選單：點外面、按 Esc、開另一題的選單就收起來。
//   選項：按「加一個選項」或在一顆裡按 Enter 多一顆；按 × 或在空的那一顆按 Backspace 拿掉一顆。拿掉之後叫那一題存一次。
//   選單裡的開關（最少幾個字…）：關掉就把數字清掉並存，打開就把游標放進去。
//   分數題改了兩端，上面那一排數字跟著變。題目按 Enter 不換行（一段說明那一種可以）。
//   題目的高度：新的瀏覽器用樣式的 field-sizing 自己長，舊的在這裡算。
function bindLocal(root) {
  const doc = root.ownerDocument;
  if (!doc) return;
  const win = doc.defaultView || {};
  const fire = el => { if (el) el.dispatchEvent(new win.Event("change", { bubbles: true })); };
  const blkOf = el => el.closest("[data-fx-blk]");
  const saveBlk = blk => fire(blk && blk.querySelector('[name="label"]'));
  const closeMenus = keep => { for (const d of root.querySelectorAll(".fx-dots[open]")) if (d !== keep) d.open = false; };
  const addOpt = (box, afterRow) => {
    const tmp = doc.createElement("div");
    tmp.innerHTML = optRowHTML("", box.dataset.ph || "", box.dataset.del || "", true, box.dataset.name || "opt");
    const row = tmp.firstElementChild;
    box.insertBefore(row, afterRow ? afterRow.nextSibling : box.querySelector(".fx-oother, .fx-ofoot, .fx-oadd"));
    row.querySelector("input").focus();
  };
  const delOpt = row => {
    const box = row.parentNode, blk = blkOf(row), prev = row.previousElementSibling;
    row.remove();
    const f = (prev && prev.querySelector && prev.querySelector('input[name="opt"],input[name="xopt"]')) || box.querySelector('input[name="opt"],input[name="xopt"]');
    if (f) f.focus();
    saveBlk(blk);
  };
  // ── 加一題那一行（2026-12-11，Paul：「in Tally… when I try to insert a block it has that type to insert blocks in it」）──
  // 「＋」或在題目裡按 Enter：那一題下面開一行，打字就篩題型（前面打不打 / 都可以），Enter 加第一個，↓ 進選單，
  // Esc 或空著按 Backspace 收起來。整個在畫面上做，不經過後台、不重畫，所以題目裡還沒存的字不會被洗掉。
  // 按了選單裡的一種才交給後台（data-act="fx-insert"，跟以前同一條路）。
  const enOf = el => { const x = el && el.closest && el.closest("[data-fx-en]"); return !!x && x.dataset.fxEn === "1"; };
  const closeIns = back => {
    for (const x of root.querySelectorAll(".fx-ins")) x.remove();
    for (const b of root.querySelectorAll('[data-fx-local="ins"][aria-expanded="true"]')) b.setAttribute("aria-expanded", "false");
    if (back && back.isConnected) back.focus();
  };
  const insItems = row => [...row.querySelectorAll(".fx-mi")].filter(b => !(b.closest(".fx-tpl") || b).hidden);
  const filterIns = row => {
    const f = low(row.querySelector(".fx-find").value.replace(/^\s*\//, "").trim());
    for (const b of row.querySelectorAll(".fx-mi")) (b.closest(".fx-tpl") || b).hidden = !!f && !low(b.textContent).includes(f) && !String(b.dataset.type || "").includes(f);
    const h = row.querySelector(".fx-menu-h"); if (h) h.hidden = !row.querySelector(".fx-tpl:not([hidden])");
    const none = row.querySelector(".fx-insnone"); if (none) none.hidden = insItems(row).length > 0;
  };
  const openIns = (at, back, btn) => {
    const cv = root.querySelector("[data-fx-canvas]"); if (!cv || !Number.isFinite(at)) return;
    closeIns(null);
    const en = cv.dataset.fxEn === "1", types = String(cv.dataset.fxTypes || "").split(",").filter(Boolean);
    const menu = () => insertMenuHTML(types.length ? types : null, at, en, "", cv.dataset.fxLinks ? ROW_PRESETS : null);
    const row = doc.createElement("div");
    row.className = "fx-ins"; row.dataset.at = String(at);
    row.innerHTML = `<input class="fx-find" data-noauto="1" autocomplete="off" spellcheck="false" placeholder="${esc(t("find", en))}" aria-label="${esc(t("insert", en))}">`
      + menu() + `<p class="fx-insnone" hidden>${esc(t("findNone", en))}</p>`;
    // 題目範本還沒讀過（第一次開）：這一行先開、游標先放好，範本讀到了再把選單換上去，打到一半的字留著（網路慢的時候不用等）。
    if (TPL.store && TPL.list === undefined) tplLoad().then(() => {
      const old = row.isConnected && row.querySelector(".fx-menu"); if (!old) return;
      const tmp = doc.createElement("div"); tmp.innerHTML = menu();
      if (tmp.firstElementChild) { old.replaceWith(tmp.firstElementChild); filterIns(row); }
    }, () => {});
    row._back = back || btn || null;
    const blks = [...cv.children].filter(x => x.matches("[data-fx-blk]"));
    const after = at > 0 ? blks[at - 1] : null;
    if (after) after.after(row); else cv.insertBefore(row, cv.firstChild);
    filterIns(row);
    if (btn) btn.setAttribute("aria-expanded", "true");
    // 題目很高（好幾格）的時候這一行離「＋」比較遠：捲到看得到它（2026-12-11 稍早 Paul 嫌開在下面看不到）。
    if (row.scrollIntoView) row.scrollIntoView({ block: "nearest" });
    row.querySelector(".fx-find").focus({ preventScroll: true });
  };
  // 「學校：哪一種」他自己加的種類（2026-12-11）：加一種、拿掉一種都在畫面上做，拿掉之後那一題存一次。
  const addLvx = (w, afterRow) => {
    if (!w || w.querySelectorAll(".fx-lvxrow").length >= LVX_MAX) return;
    const tmp = doc.createElement("div"); tmp.innerHTML = lvxRowHTML("", w.dataset.fxLved || "", enOf(w), true);
    const row = tmp.firstElementChild, add = w.querySelector(".fx-lvadd");
    w.insertBefore(row, afterRow ? afterRow.nextSibling : add || w.querySelector(".fx-pop-note"));
    if (add) add.hidden = w.querySelectorAll(".fx-lvxrow").length >= LVX_MAX;
    row.querySelector("input").focus();
  };
  const delLvx = row => {
    const w = row.closest("[data-fx-lved]"), blk = blkOf(row), prev = row.previousElementSibling;
    row.remove();
    const add = w && w.querySelector(".fx-lvadd"); if (add) add.hidden = false;
    const f = prev && prev.querySelector && prev.querySelector(".fx-lvin"); if (f) f.focus();
    if (w) foldResay(w);
    saveBlk(blk);
  };
  root.addEventListener("click", e => {
    const tgt = e.target;
    if (!tgt || !tgt.closest) return;
    closeMenus(tgt.closest(".fx-dots"));
    if (!tgt.closest(".fx-ins") && !tgt.closest('[data-fx-local="ins"]')) closeIns(null);
    const loc = tgt.closest("[data-fx-local]");
    if (!loc) return;
    if (loc.dataset.fxLocal === "ins") {
      const at = Number(loc.dataset.at), open = root.querySelector(".fx-ins");
      if (open && open.dataset.at === String(at)) closeIns(loc); else openIns(at, null, loc);
      return;
    }
    // 選單裡說明旁邊那顆 i：打開、收起那一段說明。它在 label 裡面，所以擋掉預設（不然會順便切換開關）。
    if (loc.dataset.fxLocal === "info") {
      e.preventDefault();
      const n = (loc.closest(".fx-pop") || loc.closest("[data-fx-blk]") || root).querySelector(`[data-fx-note="${loc.dataset.k}"]`);
      if (n) { n.hidden = !n.hidden; loc.setAttribute("aria-expanded", n.hidden ? "false" : "true"); }
      return;
    }
    if (loc.dataset.fxLocal === "lvx-add") { addLvx(loc.closest("[data-fx-lved]"), null); return; }
    if (loc.dataset.fxLocal === "lvx-del") { delLvx(loc.closest(".fx-lvxrow")); return; }
    // 「加一個選項」在最下面那一行裡，選項那一塊是它外面那一層（第一格的 data-fx-opts、後面每一格的 data-fx-xopts）。
    if (loc.dataset.fxLocal === "opt-add") { const ob = loc.closest("[data-fx-opts],[data-fx-xopts]"); if (ob) addOpt(ob, null); }
    else if (loc.dataset.fxLocal === "opt-del") delOpt(loc.closest(".fx-oed"));
    // 格子的事（再加一格、拿掉、往前往後移）：把要做的事寫進這一題的 boxop，交給後台照平常存一次、重畫一次（readBlock 會照著動）。
    else if (loc.dataset.fxLocal === "box-add" || loc.dataset.fxLocal === "box-op") {
      const blk0 = blkOf(loc), opEl = blk0 && blk0.querySelector('[name="boxop"]'); if (!opEl || loc.disabled) return;
      opEl.value = loc.dataset.op || "add"; opEl.checked = true;
      closeMenus(null);
      fire(opEl);
    }
  });
  doc.addEventListener("click", e => { if (!root.contains(e.target)) { closeMenus(null); closeIns(null); } });
  doc.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    const d = root.querySelector(".fx-dots[open]");
    if (d) { d.open = false; const s = d.querySelector("summary"); if (s) s.focus(); }
  });
  root.addEventListener("keydown", e => {
    const el = e.target;
    if (!el || !el.matches || e.isComposing || e.keyCode === 229) return;   // 注音、倉頡選字時的 Enter 不算
    // 加一題那一行：Enter 加第一個、↓ 進選單、Esc 或空著按 Backspace 收起來回到原本那裡；選單裡上下左右換一顆。
    if (el.matches(".fx-ins .fx-find")) {
      const row = el.closest(".fx-ins"), items = insItems(row);
      if (e.key === "Enter") { e.preventDefault(); if (items[0]) items[0].click(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); if (items[0]) items[0].focus(); }
      else if (e.key === "Escape" || (e.key === "Backspace" && el.value === "")) { e.preventDefault(); e.stopPropagation(); closeIns(row._back); }
      return;
    }
    if (el.matches(".fx-ins .fx-mi")) {
      const row = el.closest(".fx-ins"), items = insItems(row), i = items.indexOf(el);
      if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); (items[i + 1] || items[i]).focus(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); (items[i - 1] || row.querySelector(".fx-find")).focus(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeIns(row._back); }
      return;
    }
    if (el.matches(".fx-lvxrow .fx-lvin")) {
      const row = el.closest(".fx-lvxrow");
      if (e.key === "Enter") { e.preventDefault(); if (el.value.trim()) addLvx(row.closest("[data-fx-lved]"), row); }
      else if (e.key === "Backspace" && el.value === "") { e.preventDefault(); delLvx(row); }
      return;
    }
    if (el.matches('.fx-oed input[name="opt"], .fx-oed input[name="xopt"]')) {
      const row = el.closest(".fx-oed"), box = row.parentNode;
      if (e.key === "Enter") { e.preventDefault(); addOpt(box, row); }
      else if (e.key === "Backspace" && el.value === "" && box.querySelectorAll('input[name="opt"],input[name="xopt"]').length > 1) { e.preventDefault(); delOpt(row); }
    } else if (e.key === "Enter" && !e.shiftKey && el.matches("textarea.fx-ltitle")) {
      // 題目裡按 Enter：像 Tally 一樣在這一題下面開一行加下一題（2026-12-11）。游標離開題目，題目照常存。
      e.preventDefault();
      const b = blkOf(el), plus = b && b.querySelector('[data-fx-local="ins"]');
      if (plus) openIns(Number(plus.dataset.at), el, plus); else el.blur();
    } else if (e.key === "Enter" && !e.shiftKey && el.matches("textarea.fx-lhelp")) { e.preventDefault(); el.blur(); }
  });
  // 條件邏輯那一塊：他自己點開或收起來的記著（重畫之後照舊）；按了加規則、加條件的那一題一定開著。toggle 不會冒泡，所以用 capture。
  root.addEventListener("toggle", e => { const d = e.target; if (d && d.matches && d.matches("details.fx-fold[data-fx-fold]")) FOLD_OPEN.set(d.dataset.fxFold, d.open); }, true);
  root.addEventListener("click", e => { const b = e.target && e.target.closest && e.target.closest('[data-act="fx-add-rule"],[data-act="fx-add-cond"]'); if (b && b.dataset.id) FOLD_OPEN.set("lg:" + b.dataset.id, true); }, true);
  // 改了選項或「學校：哪一種」的名字：那一張收著時的那一句跟著換，不用等重畫。
  root.addEventListener("input", e => foldResay(e.target), true);
  root.addEventListener("change", e => foldResay(e.target), true);
  // 短答的格子換了「寫回名單」：那一格右邊的小字與後面那一句跟著換（選單、年份、一般的字）。
  root.addEventListener("change", e => {
    const s = e.target;
    if (!s || !s.matches || !s.matches('.fx-boxes select[name="to"], .fx-boxes select[name="xto"]')) return;
    const row = s.closest(".fx-brow"), wrap = s.closest(".fx-boxes"), k = boxKind(s.value);
    const g = row && row.querySelector("[data-fx-glyph]"), n = row && row.querySelector("[data-fx-kind]");
    if (g) g.textContent = k === "lv" ? wrap.dataset.kLv : k === "yr" ? wrap.dataset.kYr : "Aa";
    if (n) { n.textContent = k === "lv" ? wrap.dataset.nLv : k === "yr" ? wrap.dataset.nYr : ""; n.hidden = !k; }
  });
  root.addEventListener("change", e => {
    const s = e.target;
    if (!s || !s.dataset || !s.dataset.fxSw) return;
    const blk = blkOf(s), f = blk && blk.querySelector(`[name="${s.dataset.fxSw}"]`);
    if (!f) return;
    if (s.checked) f.focus();
    else if (f.value !== "") { f.value = ""; fire(f); }
  });
  const fixed = !!(win.CSS && win.CSS.supports && win.CSS.supports("field-sizing", "content"));
  const grow = el => { if (fixed) return; el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; };
  root.addEventListener("input", e => {
    const el = e.target;
    if (!el || !el.closest) return;
    if (el.matches && el.matches(".fx-ins .fx-find")) { filterIns(el.closest(".fx-ins")); return; }
    if (["scale_min", "scale_max", "xsmin", "xsmax"].includes(el.name)) {
      const sc = el.closest(".fx-sced"), p = sc && sc.querySelector("[data-fx-pips]");
      if (p) p.innerHTML = pipsHTML(sc.querySelector('[name="scale_min"],[name="xsmin"]').value, sc.querySelector('[name="scale_max"],[name="xsmax"]').value);
    }
    if (el.dataset && el.dataset.fxGrow) grow(el);
  });
  if (!fixed && win.MutationObserver && win.setTimeout) {
    let queued = false;
    new win.MutationObserver(() => {
      if (queued) return; queued = true;
      win.setTimeout(() => { queued = false; for (const el of root.querySelectorAll("textarea[data-fx-grow]")) grow(el); }, 0);
    }).observe(root, { childList: true, subtree: true });
  }
}
