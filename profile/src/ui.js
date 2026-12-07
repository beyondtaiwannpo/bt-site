// /profile/ 的畫面與純函式（2027-01-03，人的名錄變成關係網；資料庫那一半在 supabase/migrations/2027-01-03-people-network.sql）。
// 這一頁不用登入：BT 管紀錄的人替一位成年的聯絡人（講者、教授、招生官、校友）開一條個人連結 /profile/?t=…，
// 他打開看得到 BT 手上關於他的資料，改對、補上、回答六題故事、選 BT 可以拿去做什麼。
// **esc 是自己的一份**，不從別的資料夾 import。2027-01-26 起 import shared/forms.js（表單引擎，純函式，node 底下照樣測得了，test/profile-page.test.mjs）：
// 這一條連結帶著一套故事題（BT 在紀錄的表單編輯器裡改的，rc_forms kind = profile）的時候，第 4 步用引擎畫那一套；沒有就是內建的六題。
//
// 三件一定要守的事（測試都守著）：
//   1. 存的時候**每一次都送整份**（toPayload）。資料庫的規矩是「有送的那一段整段換掉」：
//      學歷與經歷帶 id 的是改那一列、沒帶的是加一列、這次沒送回來的就是他拿掉的。所以載進來的每一列都要送回去，除非他自己按了拿掉。
//      五個勾每一次都照這次送的算，沒勾就是收回。聯絡方式送空字串是拿掉那一種（email 例外，空的不動）。
//   2. 「我已滿 18 歲」永遠不預先勾：fromServer 與草稿都不帶它，沒勾 validate 就不過、main.js 就不會叫資料庫。
//   3. 連結上的 token 只出現在兩個地方：main.js 叫資料庫的那兩句，以及換語言那顆的網址（langHref）。
//      草稿的鑰匙用 token 的雜湊（hashToken），不是 token 本身；這一支印出來的畫面裡沒有它。
// 畫面一次只印一種語言（en 旗標），換語言時 main.js 先把畫面上的字讀回來再重畫一次。
//
// 2027-02-09（Paul 2026-12-03：「a set of personal profile pages with labels… his profile is going to have a tab that says, speaker questions…
// I want it to be as simple as possible… Even I don't know where to fill out what and what's going to show up where.」）：
// 五步的精靈改成**一頁、幾個分頁**（tabsOf）：關於我、學經歷，後面是他的標籤對到的每一套題目各一個分頁（講者的題目、招生官的題目…），
// 一套都沒有的人是內建的六題。每一個分頁最上面一行寫「會出現在哪裡」，最下面都有儲存（每一次存照舊送整份）。

import * as F from "../../shared/forms.js";

export const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const MAIL = "main@beyondtaiwannpo.com";
// 句子裡的那個信箱變成點得下去的連結（先逃脫再換）。
const mail = text => esc(text).replace(MAIL, `<a href="mailto:${MAIL}">${MAIL}</a>`);

// 前兩個分頁是固定的；後面的看這個人有哪幾套題目（tabsOf）。
export const STEPS = ["about", "background"];
// 一套題目只給一種標籤的時候，分頁的名字照標籤（Paul：「a tab that says, speaker questions」）；給好幾種標籤的用那一套自己的名稱。
export const SET_TAB = {
  speaker: ["講者的題目", "Speaker questions"], mentor: ["Mentor 的題目", "Mentor questions"], professor: ["教授的題目", "Professor questions"],
  admission_officer: ["招生官的題目", "Admission officer questions"], mentee: ["Mentee 的題目", "Mentee questions"],
};
export const STORY_KEYS = ["highschool", "turning", "hardest", "decision", "wish17", "first_step"];
export const CONTACT_KEYS = ["email", "phone", "linkedin", "ig", "line", "website"];
// 五個勾：前兩個是同意（BT 可以公開、可以引用），第三個是可以再聯絡，後兩個是他自己舉的手。
export const FLAGS = ["share_profile", "share_story", "contact_ok", "offer_speak", "offer_mentor"];
// 2027-02-07（Paul 2026-12-02：「Take away the consent thing… Once they fill out their avatar, their information, they're willing to be public with it.」）：
// 前三個以前是畫面上的三個勾（BT 可以公開、可以引用、可以再聯絡），現在不問了：填了就是願意。
// 欄位還在，送的值照 shareOut() 算；畫面上只剩 OFFERS 那兩個勾（願意分享、願意當 mentor，那是意願不是同意）。
export const SHARE = ["share_profile", "share_story", "contact_ok"];
export const OFFERS = ["offer_speak", "offer_mentor"];
// 這一次要送的那三個值。pf 是資料庫現在那一份（rc_public_profile 的 profile）。
//   第一次存（done_at 是空的）：三個都是 true。
//   存過了：照資料庫現在的值，不會變。以前沒勾的人不會因為再存一次變成願意；BT 替他關掉的也不會自己開回來。
export function shareOut(pf) {
  const f = pf || {};
  return Object.fromEntries(SHARE.map(k => [k, f.done_at ? f[k] === true : true]));
}
const TEXT_KEYS = ["name_en", "name_zh", "school", "city", "country", "job_title", "job_org", "field", "bio"];
const PROFILE_KEYS = ["city", "country", "job_title", "job_org", "field", "bio"];
const ROW_KEYS = { education: ["institution", "country", "title", "major", "year"], career: ["institution", "title", "year"] };
// 2027-02-13（Paul 2026-12-07：「a general list of questions that basically gets every information out of them」）：
// 每個人都問的那幾格，存在 rc_profiles.more（一格一個鍵）。text 是文字與上限、choice 是單選與選項、topics 是多選。
// **跟資料庫的 rc_profile_more_norm 同一份**（supabase/migrations/2027-02-13-profile-general.sql）：要加一格或加一個選項，兩邊一起改，
// 再到下面的 LABEL 與 MORE_OPT 補中英文的字。資料庫不認得的鍵與選項會被丟掉，不會報錯。
export const MORE = {
  text: { nickname: 60, hometown: 80, middle_school: 120, hs_year: 4, languages: 160, met_bt: 300, aid_note: 300 },
  choice: {
    path: ["direct", "transfer", "cc", "gap", "other"],
    aid: ["yes", "no"],
    industry: ["tech", "engineering", "finance", "consulting", "healthcare", "research", "education", "law", "public", "media", "business", "student", "other"],
    time: ["none", "1", "2_3", "4_plus"],
    contact_pref: ["email", "phone", "line", "linkedin", "ig"],
  },
  topics: ["schools", "essays", "tests", "aid", "major", "interviews", "visa", "life", "internships", "career", "grad"],
};
const MORE_TEXT = Object.keys(MORE.text), MORE_CHOICE = Object.keys(MORE.choice);
// 這幾格在「學經歷」那一頁，其他的在「關於我」。
const MORE_BG = ["hometown", "middle_school", "hs_year", "path", "aid", "aid_note"];
const blankMore = () => Object.assign(Object.fromEntries(MORE_TEXT.concat(MORE_CHOICE).map(k => [k, ""])), { topics: [] });
// 不管從資料庫、草稿還是畫面來的，都倒成同一個形狀：文字是字串、單選只收清單裡的、多選只留清單裡的而且照清單的順序。
function cleanMore(m) {
  const o = blankMore(), x = m && typeof m === "object" ? m : {};
  for (const k of MORE_TEXT) o[k] = x[k] == null ? "" : String(x[k]);
  for (const k of MORE_CHOICE) o[k] = MORE.choice[k].includes(String(x[k])) ? String(x[k]) : "";
  const t = Array.isArray(x.topics) ? x.topics.map(String) : [];
  o.topics = MORE.topics.filter(k => t.includes(k));
  return o;
}
// 上限跟資料庫同一組數字（rc_public_profile_save 與 rc_contact_norm）。改資料庫就要回來改這裡。
export const LIMITS = { name_zh: 40, name_en: 80, school: 120, city: 80, country: 80, job_title: 120, job_org: 120, field: 120, bio: 600,
                        story: 3000, contact: 200, institution: 160, major: 120, title: 120, rows: 10 };

// 六題故事。**字是定稿，一個字都不要動**（測試逐字比對）。
export const STORY = {
  highschool: ["高中的你是什麼樣子？那時候想成為什麼樣的人？", "What were you like in high school, and what did you want to become then?"],
  turning:    ["是哪一個轉捩點，讓你走上現在這條路？", "What was the turning point that set you on your current path?"],
  hardest:    ["最難的一刻是什麼？你怎麼走過來的？", "What was the hardest moment, and how did you get through it?"],
  decision:   ["有哪一個決定你會再做一次？哪一個你會改？", "What's one decision you'd make again, and one you'd change?"],
  wish17:     ["你希望 17 歲的時候有人告訴你什麼？", "What do you wish someone had told you at 17?"],
  first_step: ["如果一個台灣學生想走你這條路，他第一步該做什麼？", "If a Taiwanese student wanted your path, what should they do first?"],
};

// 每一格的名字。表單的 label 與「寫太長了」那一句用同一份。
export const LABEL = {
  name_en: ["英文名字", "English name"], name_zh: ["中文名字", "Chinese name"],
  city: ["現在住的城市", "Current city"], country: ["國家", "Country"],
  "contacts.email": ["Email", "Email"], "contacts.phone": ["電話", "Phone"], "contacts.linkedin": ["LinkedIn", "LinkedIn"],
  "contacts.ig": ["Instagram", "Instagram"], "contacts.line": ["LINE ID", "LINE ID"], "contacts.website": ["個人網站", "Website"],
  school: ["高中", "High school"],
  "education.institution": ["學校", "University or school"], "education.title": ["學位（例如學士、碩士、博士）", "Degree (for example BSc, MA, PhD)"],
  "education.major": ["主修", "Major"], "education.year": ["畢業年", "Graduation year"], "education.country": ["學校在哪個國家", "Country"],
  // 2027-02-13：每個人都問的那幾格（MORE）
  "more.nickname": ["怎麼稱呼你", "What should we call you?"],
  "more.industry": ["產業", "Industry"],
  "more.languages": ["可以用哪些語言跟學生聊", "Languages you are comfortable helping students in"],
  "more.topics": ["學生可以問你什麼", "What are you happy to be asked about?"],
  "more.time": ["一個月大概可以給多少時間", "Roughly how much time could you give in a month?"],
  "more.contact_pref": ["最方便怎麼聯絡你", "Best way to reach you"],
  "more.met_bt": ["你是怎麼認識 BT 的", "How did you come to know BT?"],
  "more.hometown": ["在台灣哪裡長大", "Where in Taiwan did you grow up?"],
  "more.middle_school": ["國中", "Junior high school"],
  "more.hs_year": ["高中畢業年", "Year you finished high school"],
  "more.path": ["你是怎麼去念大學的", "How did you get to university?"],
  "more.aid": ["有沒有拿過獎學金或學費補助", "Did you receive a scholarship or financial aid?"],
  "more.aid_note": ["是哪一種", "Which one, if you would like to say"],
  job_title: ["現在的職稱", "Current job title"], job_org: ["現在的公司或單位", "Current organisation"],
  field: ["專長領域", "Field or area of expertise"], bio: ["簡短的自我介紹", "Short bio"],
  "career.institution": ["公司或單位", "Organisation"], "career.title": ["職稱", "Title"], "career.year": ["開始的年份", "Start year"],
};

// 單選與多選的每一個選項：[中文, 英文]。鍵是「哪一格.選項」。
export const MORE_OPT = {
  "path.direct": ["高中畢業直接申請", "Applied straight from high school"],
  "path.transfer": ["先在台灣念大學，再轉學出去", "Transferred from a university in Taiwan"],
  "path.cc": ["先念社區大學再轉學", "Started at a community college, then transferred"],
  "path.gap": ["先休息或工作一段時間才申請", "Took time off or worked first"],
  "path.other": ["其他", "Something else"],
  "aid.yes": ["有", "Yes"], "aid.no": ["沒有", "No"],
  "industry.tech": ["科技與軟體", "Technology and software"], "industry.engineering": ["工程與製造", "Engineering and manufacturing"],
  "industry.finance": ["金融", "Finance"], "industry.consulting": ["顧問", "Consulting"],
  "industry.healthcare": ["醫療與生技", "Healthcare and biotech"], "industry.research": ["學術研究", "Academia and research"],
  "industry.education": ["教育", "Education"], "industry.law": ["法律", "Law"],
  "industry.public": ["政府與非營利", "Government and non-profit"], "industry.media": ["設計、藝術與媒體", "Design, arts and media"],
  "industry.business": ["行銷、業務與營運", "Marketing, sales and operations"], "industry.student": ["還在念書", "Still a student"],
  "industry.other": ["其他", "Other"],
  "time.none": ["現在沒辦法", "None right now"], "time.1": ["大概 1 小時", "About an hour"],
  "time.2_3": ["2 到 3 小時", "Two to three hours"], "time.4_plus": ["4 小時以上", "Four hours or more"],
  "contact_pref.email": ["Email", "Email"], "contact_pref.phone": ["電話", "Phone"], "contact_pref.line": ["LINE", "LINE"],
  "contact_pref.linkedin": ["LinkedIn", "LinkedIn"], "contact_pref.ig": ["Instagram", "Instagram"],
  "topics.schools": ["選校", "Choosing schools"], "topics.essays": ["申請文件與 essay", "Essays and application writing"],
  "topics.tests": ["英文檢定與標準化考試", "English tests and standardised tests"], "topics.aid": ["獎學金與學費補助", "Scholarships and financial aid"],
  "topics.major": ["選科系", "Choosing a major"], "topics.interviews": ["面試", "Interviews"],
  "topics.visa": ["簽證與出國準備", "Visas and getting ready to move"], "topics.life": ["國外的生活", "Life abroad"],
  "topics.internships": ["實習與研究機會", "Internships and research"], "topics.career": ["我這一行的工作", "Careers in my field"],
  "topics.grad": ["研究所", "Graduate school"],
};

// 勾各自的一句話：[名字, 這代表什麼]。畫面上只畫 offer_speak 與 offer_mentor（2027-02-07 起）；前三句留給存好之後那一頁以外沒有人用，別的檔也沒有讀。
export const CONSENT = {
  share_profile: [["BT 可以公開我的名字、照片跟職稱", "例如放在活動頁，或是歷屆講者的名單上。"],
                  ["BT may show my name, photo and title publicly", "For example on event pages and the list of past speakers."]],
  share_story:   [["BT 可以引用我寫的故事", "用在介紹你的文字、社群貼文，還有給學生看的材料裡。"],
                  ["BT may quote my story answers", "In introductions, posts and materials for students."]],
  contact_ok:    [["BT 之後可以再聯絡我", "例如有活動想邀請你，或是有學生的問題想請教你。"],
                  ["BT may contact me again", "For example to invite you to a later event, or to pass on a student's question."]],
  offer_speak:   [["我願意在 BT 的活動分享", "勾了只代表你有意願。有適合的場次，BT 會先問過你。"],
                  ["I am open to speaking at a BT event", "Ticking this only says you are open to it. BT will ask you first when a session fits."]],
  offer_mentor:  [["我願意當學生的 mentor", "勾了只代表你有意願。BT 會先問過你，才會安排。"],
                  ["I am open to mentoring a student", "Ticking this only says you are open to it. BT will ask you before arranging anything."]],
};

// 畫面上其他的字：[中文, 英文]。{x} 是要代入的值。
export const TX = {
  title: ["你在 Beyond Taiwan 的資料", "Your details with Beyond Taiwan"],
  s_about: ["關於我", "About me"], s_background: ["學經歷", "Background"], s_story: ["你的故事", "Your story"], s_alumni: ["校友頁", "Alumni page"],
  // 2027-02-10：校友才有的最後一個分頁。故事本身照舊在 /settings/#story 寫（另一張表、要 Co-President 核可），這一頁講它會出現在哪裡、現在的狀態。
  showsAlumni: ["BT 官網的校友頁。你寫的故事要 Co-President 看過、核可之後才會放上去。",
                "The alumni page on the BT website. Your story goes up only after a Co-President has read and approved it."],
  al_none: ["你還沒寫校友頁的故事。", "You have not written your alumni page story yet."],
  al_draft: ["你的故事還有幾格沒填，現在不在校友頁上。", "Your story still has empty boxes, so it is not on the alumni page yet."],
  al_pending: ["你的故事填好了，在等 Co-President 核可。核可之後才會出現在校友頁上。", "Your story is complete and waiting for a Co-President to approve it. It shows on the alumni page after that."],
  al_live: ["你的故事現在在校友頁上。改了那一句話或介紹，要再等一次核可。", "Your story is on the alumni page now. If you change the quote or the note, it waits for approval again."],
  alumniNote: ["校友頁的故事是另外一份：你念的學校、現在在哪裡、想對學弟妹說的一句話。跟前面幾個分頁分開存。",
               "The alumni page story is a separate piece: your school, where you are now, and one line for the students after you. It saves separately from the other tabs."],
  alumniGo: ["寫或修改校友頁的故事", "Write or edit my alumni page story"],
  // 2027-02-12：登入的幹部才有的最後一個分頁。大頭照、team、團隊頁都照舊在 /settings/ 改，這一頁講團隊頁現在的狀態、給兩條路過去。
  s_member: ["幹部", "Team member"],
  showsMember: ["BT 官網的團隊頁：名字、頭銜、team、大頭照。在設定頁放了大頭照、Co-President 核可之後才會放上去。",
                "The Team page on the BT website: your name, title, team and photo. You go up after you add a photo in Settings and a Co-President approves."],
  mb_off: ["你現在不在團隊頁上（還沒放大頭照，或請 Co-President 拿下來了）。", "You are not on the Team page right now (no photo yet, or you asked a Co-President to take you off)."],
  mb_pending: ["你的大頭照放好了，在等 Co-President 核可。核可之後才會出現在團隊頁上。", "Your photo is in and waiting for a Co-President to approve. You show on the Team page after that."],
  mb_live: ["你現在在團隊頁上。", "You are on the Team page now."],
  memberNote: ["名字、team、大頭照、時區都在設定頁改。前面幾個分頁寫的（關於我、學經歷）不會自動放上團隊頁。",
               "Your name, team, photo and time zone are changed in Settings. What you write in the other tabs (About me, Background) does not go on the Team page by itself."],
  memberGo: ["到設定頁", "Open Settings"], memberStory: ["我的故事", "My story"],
  stepsNav: ["檔案的每一頁", "Profile sections"],
  showsH: ["會出現在哪裡：", "Where this shows:"],
  showsAbout: ["你在 BT 的活動分享的話，名字、照片與職稱會出現在那一場的活動頁上。這一頁其他的內容（所在地、自我介紹、聯絡方式）只有 BT 內部看得到。",
               "If you speak at a BT event, your name, photo and title appear on that event's page. Everything else on this page (where you live, your bio, contact details) stays inside BT."],
  showsBackground: ["只有 BT 內部看得到。學生有問題的時候，BT 靠這些找到可以請教的人。", "BT's team only. We use it to find the right person when a student has a question."],
  showsSpeaker: ["你的答案會跟名字一起，出現在你分享的那一場活動頁上。不想公開的就不要寫。",
                 "Your answers appear with your name on the public page of the event you speak at. Leave out anything you would rather keep private."],
  showsInternal: ["只有 BT 內部看得到，不會自動放上任何對外的頁面。BT 可能引用在貼文與給學生看的材料裡，不想被引用的就不要寫。",
                  "BT's team only. Nothing here is put on a public page automatically. BT may quote it in posts and materials for students, so leave out anything you would rather not see quoted."],
  showsStory: ["你在 BT 的活動分享的話，這幾題的答案會出現在那一場的活動頁上。其他時候只有 BT 內部看得到。",
               "If you speak at a BT event, these answers appear on that event's page. Otherwise only BT's team sees them."],
  saveNext: ["儲存，接著填「{next}」", "Save and continue to {next}"],
  saved: ["存好了。", "Saved."], savedNext: ["存好了。接著是「{next}」。", "Saved. Next: {next}."],
  hello: ["{name}，你好。", "Hello {name},"], helloPlain: ["你好。", "Hello,"],
  who: ["Beyond Taiwan（BT）是學生自己在經營的非營利組織，幫台灣的公立高中生申請國外的大學。",
        "Beyond Taiwan (BT) is a student-run non-profit that helps students from Taiwan's public high schools apply to universities abroad."],
  why: ["BT 想把每一位幫過忙的人記清楚：介紹你的時候才不會講錯，學生有問題的時候，也知道可以請教誰。所以想請你看一下 BT 手上的資料對不對，再補幾件事。",
        "We want to keep an accurate record of the people who help us, so that we introduce you correctly and know who to ask when a student has a question. Please check what we have about you and add a few things."],
  time: ["大概花 10 分鐘。只有名字一定要填，其他的都可以跳過。", "It takes about ten minutes. Only your name is required. Everything else is optional."],
  how: ["每一頁最下面都有「儲存」，按了才會送出。之後再打開同一條連結，看得到你存過的內容，隨時可以回來改。",
        "Each section has a Save button at the bottom, and nothing is sent until you press it. Open this same link again later to see what you saved and change it."],
  again: ["你上次是 {date}存的，下面是當時的內容，可以直接改。", "You last saved on {date}. What you saved is below, and you can change any of it."],
  evNext: ["你會在「{title}」分享，日期是台灣時間 {date}。", "You are speaking at {title} on {date} (Taiwan time)."],
  evNextNoDate: ["你會在「{title}」分享。", "You are speaking at {title}."],
  evPast: ["你在「{title}」分享過，那一天是 {date}。", "You spoke at {title} on {date}."],
  photoHas: ["這張照片是 BT 放的。想換一張或拿掉，寫信到 main@beyondtaiwannpo.com 跟 BT 說一聲就好。",
             "BT added this photo. To change or remove it, write to main@beyondtaiwannpo.com."],
  photoNone: ["這一頁沒辦法上傳照片。需要照片的時候，BT 會另外跟你要。", "This page cannot take photo uploads. If BT needs a photo, we will ask you separately."],
  photoAlt: ["BT 放的照片", "Photo added by BT"],
  nameH: ["名字", "Name"], nameLead: ["名字一定要填，中文或英文至少一個。", "A name is required: English, Chinese, or both."],
  whereH: ["現在在哪裡", "Where you are now"],
  contactsH: ["聯絡方式", "Contact details"],
  contactsLead: ["這些是讓 BT 聯絡你用的，不會放在任何對外的頁面。每一格都可以空著。", "These are for BT to reach you and are never shown on any public page. Leave any of them blank."],
  emailHint: ["這一格清空不會刪掉 BT 原本有的 email。想請 BT 刪掉，寫信到 main@beyondtaiwannpo.com。",
              "Clearing this box does not delete the email BT already has. To have it removed, write to main@beyondtaiwannpo.com."],
  phoneHint: ["記得加國碼，例如 +886。", "Include the country code, for example +1."],
  eduLead: ["念過哪裡、做過什麼。先看高中對不對，再列大學、研究所跟以前的工作。都可以跳過。", "Where you studied and what you have done. Check your high school, then list universities and past roles. All of it is optional."],
  eduH: ["大學與研究所", "Universities"], eduRow: ["第 {i} 所", "School {i}"], eduEmpty: ["還沒有列任何學校。", "No schools listed yet."],
  eduYearHint: ["西元年，4 位數。還沒畢業就填預計畢業的那一年。", "Four digits. If you have not graduated yet, give the year you expect to."],
  enrolled: ["我還在這裡念書", "I am still studying here"],
  // 2027-02-13：每個人都問的那幾格旁邊的小字
  pick: ["請選擇", "Choose one"],
  helpH: ["你可以幫上什麼", "How you could help"],
  helpLead: ["學生有問題的時候，BT 靠這幾格知道可以請教誰。都可以不填。", "These tell BT who to ask when a student has a question. All of it is optional."],
  industryHint: ["挑最接近的就好。", "Pick the closest one."],
  languagesHint: ["例如中文、英文、台語。", "For example Mandarin, English, Taiwanese."],
  topicsHint: ["可以選好幾個，都不選也可以。", "Tick as many as you like, or none."],
  timeHint: ["選「現在沒辦法」也完全沒關係。", "“None right now” is a perfectly good answer."],
  growH: ["高中以前", "Before university"],
  hometownHint: ["寫縣市就好，例如花蓮、台南。不是在台灣長大的，就寫你長大的地方。", "A city or county is enough, for example Hualien or Tainan. If you grew up somewhere else, tell us where."],
  majorHint: ["有雙主修或輔系就一起寫。", "Include a second major or minor if you have one."],
  pathH: ["怎麼走到那裡的", "How you got there"],
  pathLead: ["學生最常問的兩件事：怎麼申請上的、錢從哪裡來。不想說的可以跳過。", "The two things students ask most: how you got in, and how you paid for it. Skip anything you would rather not share."],
  aidNoteHint: ["例如學校給的全額獎學金、教育部的公費。", "For example a full scholarship from the university, or a government grant."],
  eduAdd: ["加一所學校", "Add a school"], eduDel: ["拿掉第 {i} 所學校", "Remove school {i}"],
  workLead: ["現在在做什麼，以前做過什麼。都可以跳過。", "What you do now and what you did before. All of it is optional."],
  nowH: ["現在", "Now"],
  fieldHint: ["寫一行就好，例如「半導體製程」或「公共衛生政策」。學生有這方面的問題時，BT 會靠這一格找到可以請教的人。",
              "One line is enough, for example “semiconductor process engineering” or “public health policy”. BT uses it to match you with students' questions."],
  bioHint: ["最多 600 個字。", "Up to 600 characters."],
  careerH: ["以前的工作", "Past roles"], careerRow: ["第 {i} 份", "Role {i}"], careerEmpty: ["還沒有列任何工作。", "No past roles listed yet."],
  careerYearHint: ["西元年，4 位數。", "Four digits."],
  careerAdd: ["加一份工作", "Add a role"], careerDel: ["拿掉第 {i} 份工作", "Remove role {i}"],
  del: ["拿掉這一筆", "Remove"], rowsMax: ["最多列 10 筆。", "You can list up to 10."],
  storyLead: ["這 6 題都可以不寫。不用寫得漂亮，短短幾句老實話就很好。",
              "All six questions are optional. Short, honest answers are better than polished ones."],
  // 2027-02-07：三個同意的勾拿掉之後，換成這一段話。填了就是願意公開；要收回寫信。
  shareNote: ["你在這一頁填的名字、照片、職稱跟故事，BT 可以放在活動頁與講者名單上，也可以引用在貼文與給學生看的材料裡。之後有活動想邀請你，或有學生的問題想請教你，BT 也可能再聯絡你。不想公開的就不要填。之後想收回，寫信到 main@beyondtaiwannpo.com。",
              "What you fill in on this page (name, photo, title, story) may be shown by BT on event pages and speaker lists, and quoted in posts and materials for students. BT may also contact you again to invite you to a later event or pass on a student's question. Leave out anything you would rather keep private. To take something back later, write to main@beyondtaiwannpo.com."],
  offerH: ["你願意的事", "What you are open to"],
  adult: ["我已滿 18 歲", "I am 18 or older"], adultHelp: ["必填。這一頁只給成年人填。", "Required. This page is for adults only."],
  later: ["這些之後都可以改，也可以收回：再打開同一條連結改掉，或寫信到 main@beyondtaiwannpo.com。",
          "You can change or withdraw any of this later: open this same link again, or write to main@beyondtaiwannpo.com."],
  privacyPre: ["BT 怎麼保管資料，寫在", "How BT looks after your data is set out in the "], privacy: ["隱私政策", "Privacy Policy"], privacyPost: ["。", "."],
  back: ["上一步", "Back"], next: ["下一步", "Next"], save: ["儲存", "Save"], saving: ["儲存中…", "Saving…"],
  keep: ["你打的內容會先留在這個瀏覽器視窗裡，重新整理、換到別頁都不會不見。關掉就沒了，按了儲存才算數。",
         "What you type is kept in this browser tab only, so a refresh or switching sections does not lose it. Closing the browser tab clears it. Nothing counts until you press Save."],
  fix: ["有幾格要再看一下，已經標出來了。", "A few boxes need another look. They are marked below."],
  doneH: ["存好了，謝謝你。", "Saved. Thank you."], doneLead: ["BT 現在有的是這些：", "Here is what BT now has:"],
  doneName: ["名字：{v}", "Name: {v}"], doneEdu: ["學歷：{n} 筆", "Education entries: {n}"], doneCareer: ["以前的工作：{n} 筆", "Past roles: {n}"],
  doneStory: ["故事：{of} 題裡寫了 {n} 題", "Story questions answered: {n} of {of}"],
  storyLeadSet: ["每一題都可以不寫。不用寫得漂亮，短短幾句老實話就很好。",
                 "Every question is optional. Short, honest answers are better than polished ones."],
  doneYes: ["你勾了這幾項：", "You ticked:"],
  doneUntil: ["這條連結到台灣時間 {date}之前都打得開，想改隨時回來。", "This link keeps working until {date} (Taiwan time), so you can come back and edit."],
  doneLater: ["想改的時候，再打開同一條連結就好。", "To change anything, just open this same link again."],
  doneEdit: ["回去修改", "Go back and edit"], home: ["回 Beyond Taiwan 首頁", "Back to Beyond Taiwan"],
  wrong: ["這條連結打不開，可能是過期了，或是已經換成新的。寫信到 main@beyondtaiwannpo.com，BT 會再給你一條。",
          "This link does not work. It may have expired or been replaced. Write to main@beyondtaiwannpo.com and BT will send you a new one."],
  loadFail: ["現在連不上資料庫。等一下重新整理再試，或是寫信到 main@beyondtaiwannpo.com。",
             "We cannot reach the database right now. Please reload in a moment, or write to main@beyondtaiwannpo.com."],
  loadOffline: ["你現在好像沒有連上網路。連上之後重新整理就好。", "You seem to be offline. Reconnect, then reload this page."],
  // 2027-01-25：帳號。存好之後那一塊、登入之後的那一行、連結打不開時多的那一句。
  wrongLogin: ["已經有 BT 的帳號了？", "Already have a BT account?"], signIn: ["登入", "Sign in"],
  laterSelf: ["這些之後都可以改，也可以收回：登入之後回到這一頁改掉，或寫信到 main@beyondtaiwannpo.com。",
              "You can change or withdraw any of this later: sign in and come back to this page, or write to main@beyondtaiwannpo.com."],
  selfBar: ["你已經登入，這是你在 BT 的檔案，改完按儲存。", "You are signed in. This is your BT profile; press Save when you are done."],
  settings: ["設定", "Settings"], events: ["活動", "Events"],
  accH: ["你的帳號", "Your account"],
  accInvited: ["我們寄了一封信到 {email}。按信裡的按鈕，用這個 email 登入，之後想改檔案、補故事、看 BT 在做什麼，登入就好。",
               "We sent an email to {email}. Use the button in it to sign in with that email; after that you can sign in any time to update your profile, add to your story and see what BT is up to."],
  accInvitedBefore: ["我們之前寄過一封信到 {email}，用信裡的按鈕登入就好。", "We already sent an email to {email}. Use the button in it to sign in."],
  accNow: ["也可以現在就開：", "Or set it up now:"], accGo: ["現在開我的帳號", "Set up my account now"],
  accHow: ["用 {email} 登入或註冊，用 Google 也可以（選同一個 email）。開好之後登入，看到的就是這一份檔案。",
           "Sign in or sign up with {email}. Google works too (pick the same email). Once it is set up, signing in brings you back to this profile."],
  accHas: ["你已經有 BT 的帳號了。之後想改，登入就好，不用再找這條連結。", "You already have a BT account. To change anything later, just sign in; you will not need this link."],
  accLogin: ["{email} 已經有一個 BT 的帳號，用它登入就好。BT 會把兩邊的資料合成一份。", "{email} already has a BT account, so just sign in with it. BT will merge the two records into one."],
  accPending: ["BT 已經寄過一封邀請信給你，用那封信裡的連結開帳號就好。找不到那封信的話，寫信到 main@beyondtaiwannpo.com。",
               "BT has already emailed you an invitation. Use the link in that email to set up your account. If you cannot find it, write to main@beyondtaiwannpo.com."],
  accNoEmail: ["想要一個帳號的話，回到「關於我」留一個 email 再存一次，我們就會寄登入的信給你。", "If you would like an account, go back to About me, add an email and save again. We will send you a sign-in email."],
  accFail: ["檔案已經存好了，但帳號這一步現在沒成功。等一下再按一次儲存，或寫信到 main@beyondtaiwannpo.com。",
            "Your profile is saved, but setting up your account did not work just now. Press Save again in a moment, or write to main@beyondtaiwannpo.com."],
  noMine: ["你的帳號還沒有連到 BT 名單上的檔案。寫信到 main@beyondtaiwannpo.com，BT 會幫你接上。",
           "Your account is not linked to a profile in BT's list yet. Write to main@beyondtaiwannpo.com and BT will connect it."],
  noMineCadre: ["幹部的資料在設定那一頁。", "As a BT cadre, your details are on the Settings page."],
};
const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : ""));
export const t = (key, en, vars) => fill((TX[key] || ["", ""])[en ? 1 : 0], vars);
const lab = (key, en) => (LABEL[key] || ["", ""])[en ? 1 : 0];

// ── 錯誤 ────────────────────────────────────────────────────────────────
// 資料庫丟回來的代碼（rc_public_profile_save）加上這一頁自己先擋的幾種。每一種兩個語言各一句。
export const ERR = {
  bad_link: ["這條連結已經失效，所以沒有存進去。先把你寫的內容複製起來，再寫信到 main@beyondtaiwannpo.com 跟 BT 要一條新的。",
             "This link is no longer valid, so nothing was saved. Copy what you wrote somewhere safe, then write to main@beyondtaiwannpo.com for a new link."],
  adult_only: ["要先勾「我已滿 18 歲」才能儲存。", "Please confirm that you are 18 or older before saving."],
  need_name: ["中文名字或英文名字至少填一個。", "Please fill in at least one name, English or Chinese."],
  bad_email: ["email 的格式不對，再看一下。", "That email does not look right. Please check it."],
  too_long: ["「{label}」寫太長了，最多 {n} 個字。", "“{label}” is too long. The limit is {n} characters."],
  too_long_row: ["學歷或工作經歷裡有一格寫太長了。學校跟公司的名稱最多 160 個字，學位、主修、職稱最多 120 個字。",
                 "One of the education or work entries is too long. School and organisation names can be up to 160 characters; degree, major and title up to 120."],
  too_many: ["這條連結過去 1 個小時存了太多次。你打的內容都還在，過 1 個小時再按一次儲存。",
             "This link has been saved too many times in the past hour. Everything you typed is still here. Please press Save again in an hour."],
  too_many_rows: ["學歷跟以前的工作各最多 10 筆，拿掉幾筆再存。", "You can list at most 10 schools and 10 past roles. Please remove a few and save again."],
  bad_list: ["學歷或工作經歷那一段的格式怪怪的。重新整理再試一次，還是不行就寫信到 main@beyondtaiwannpo.com。",
             "Something is wrong with the education or work list. Reload and try again. If it keeps happening, write to main@beyondtaiwannpo.com."],
  bad_year: ["年份要填 4 位數的西元年，1950 到 2100 之間。", "Use a four-digit year between 1950 and 2100."],
  row_need_school: ["這一筆少了學校的名字。補上去，或是把這一筆拿掉。", "This entry has no school name. Add one, or remove the entry."],
  row_need_org: ["這一筆少了公司或單位的名字。補上去，或是把這一筆拿掉。", "This entry has no organisation name. Add one, or remove the entry."],
  network: ["連不上 BT 的資料庫，所以還沒存進去。你打的內容都還在，確認網路之後再按一次儲存。",
            "We could not reach BT's database, so nothing has been saved yet. Everything you typed is still here. Check your connection and press Save again."],
  unknown: ["沒有存進去。你打的內容都還在，再按一次儲存；還是不行就寫信到 main@beyondtaiwannpo.com。",
            "That did not save. Everything you typed is still here. Press Save again, and if it keeps failing write to main@beyondtaiwannpo.com."],
};
// 錯誤（資料庫回的物件、Error、或這一頁自己的代碼字串）→ { code, field }。field 是「寫太長了」後面接的那一格。
export function parseError(err) {
  const m = String((err && err.message) || err || "");
  const tl = m.match(/too_long:([a-z0-9_.]+)/);
  if (tl) return { code: "too_long", field: tl[1] };
  // too_many_rows 要排在 too_many 前面：後者是前者的開頭。
  for (const c of ["bad_link", "adult_only", "need_name", "bad_email", "too_many_rows", "too_many", "bad_list", "bad_year", "row_need_school", "row_need_org"]) if (m.includes(c)) return { code: c, field: "" };
  if (m.includes("too_long")) return { code: "too_long", field: "" };
  if (/failed to fetch|networkerror|load failed|network request failed|fetch failed|no_client/i.test(m)) return { code: "network", field: "" };
  return { code: "unknown", field: "" };
}
// 「寫太長了」那一格在畫面上的路徑與上限。對不到的（row、沒帶名字的）回 null。
function longTarget(field) {
  const f = String(field || "");
  if (f === "name" || f === "name_en") return { path: "name_en", key: "name_en", n: LIMITS.name_en };
  if (f === "name_zh") return { path: "name_zh", key: "name_zh", n: LIMITS.name_zh };
  if (["school", "city", "country", "job_title", "job_org", "field", "bio"].includes(f)) return { path: f, key: f, n: LIMITS[f] };
  if (STORY_KEYS.includes(f)) return { path: "story." + f, key: "story." + f, n: LIMITS.story };
  if (f.startsWith("story.") && STORY_KEYS.includes(f.slice(6))) return { path: f, key: f, n: LIMITS.story };
  if (CONTACT_KEYS.includes(f)) return { path: "contacts." + f, key: "contacts." + f, n: LIMITS.contact };
  if (f.startsWith("contacts.") && CONTACT_KEYS.includes(f.slice(9))) return { path: f, key: f, n: LIMITS.contact };
  if (f.startsWith("more.") && MORE_TEXT.includes(f.slice(5))) return { path: f, key: f, n: MORE.text[f.slice(5)] };
  const row = f.match(/^(education|career)\.(\d+)\.(institution|major|title|country)$/);
  if (row) return { path: f, key: row[1] + "." + row[3], n: LIMITS[row[3]] };
  return null;
}
// 這個錯誤該放在哪一格底下。回那一格的路徑，沒有對得到的格子回空字串（main.js 就放在最上面）。
export function errorField(err) {
  const e = parseError(err);
  if (e.code === "adult_only") return "adult";
  if (e.code === "need_name") return "name_en";
  if (e.code === "bad_email") return "contacts.email";
  if (e.code === "too_long") { const g = longTarget(e.field); return g ? g.path : ""; }
  return "";
}
// 錯誤 → 一句人話。
export function errorText(err, en) {
  // 一套故事題的錯誤：引擎已經用他看的語言寫好那一句（validate 存成 fx:那一句）。
  if (typeof err === "string" && err.startsWith("fx:")) return err.slice(3);
  const e = parseError(err), i = en ? 1 : 0;
  if (e.code === "too_long") {
    const g = longTarget(e.field);
    if (!g) return ERR.too_long_row[i];
    const label = g.key.startsWith("story.") ? STORY[g.key.slice(6)][i] : lab(g.key, en);
    return fill(ERR.too_long[i], { label, n: g.n });
  }
  return (ERR[e.code] || ERR.unknown)[i];
}

// ── 狀態 ────────────────────────────────────────────────────────────────
const str = v => (v == null ? "" : String(v));
const len = s => [...str(s).trim()].length;   // 照字數算（跟資料庫的 char_length 一樣），不是照 UTF-16 的長度
const clone = o => JSON.parse(JSON.stringify(o));
const obj = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));

export function blank() {
  return Object.assign(obj(TEXT_KEYS, () => ""), {
    story: obj(STORY_KEYS, () => ""), contacts: obj(CONTACT_KEYS, () => ""), education: [], career: [],
  }, obj(FLAGS, () => false), { adult: false, needAdult: true, sets: [], answers: {}, more: blankMore(), hasMore: false });
}
// 這個人的檔案有哪幾個分頁：關於我、學經歷，再來一套題目一個；一套都沒有就是內建的六題。
export function tabsOf(state) {
  const sets = (state && state.sets) || [];
  return [{ k: "about" }, { k: "background" }].concat(sets.length ? sets.map(x => ({ k: "set", set: x })) : [{ k: "story" }])
    .concat(state && state.alumni ? [{ k: "alumni" }] : [])    // 2027-02-10：校友多一頁，排最後（main.js 在登入的校友身上才放 state.alumni）
    .concat(state && state.member ? [{ k: "member" }] : []);   // 2027-02-12：幹部多一頁（main.js 在登入的幹部身上才放 state.member）
}
// 這兩種分頁只講狀態、給一條路，沒有東西可以存（沒有儲存那一顆，也不會是「接著是哪一頁」的那一頁）。
const READ_ONLY = ["alumni", "member"];
// 幹部在團隊頁上的狀態（profiles 的 public_profile、public_approved）：沒放、等核可、已經在頁面上。跟設定頁的 pubNote 同一個判斷。
export function memberState(row) {
  if (!row || row.public_profile !== true) return "off";
  return row.public_approved === true ? "live" : "pending";
}
// 校友故事那一列（alumni_stories 的 public_story、story_approved）→ 四種狀態。跟設定頁的 storyStatus 同一個判斷。
export function alumniState(row) {
  if (!row) return "none";
  if (!row.public_story) return "draft";
  return row.story_approved ? "live" : "pending";
}
export function tabLabel(tab, en) {
  if (!tab) return "";
  if (tab.k !== "set") return t("s_" + tab.k, en);
  const fl = (tab.set && tab.set.for_labels) || [];
  return fl.length === 1 && SET_TAB[fl[0]] ? SET_TAB[fl[0]][en ? 1 : 0] : str(tab.set && tab.set.title) || t("s_story", en);
}
// 資料庫回的那一份（rc_public_profile）→ 表單的狀態。五個勾只有資料庫裡真的是 true 才勾；adult 永遠是 false。
export function fromServer(d) {
  const s = blank(), pe = (d && d.person) || {}, pf = (d && d.profile) || {}, st = pf.story || {}, ct = (d && d.contacts) || {};
  s.name_en = str(pe.name_en); s.name_zh = str(pe.name_zh); s.school = str(pe.school);
  for (const k of PROFILE_KEYS) s[k] = str(pf[k]);
  for (const k of STORY_KEYS) s.story[k] = str(st[k]);
  for (const k of CONTACT_KEYS) s.contacts[k] = str(ct[k]);
  for (const k of FLAGS) s[k] = pf[k] === true;
  // 2027-02-12（Paul：「only students need that」）：這個人存的時候要不要勾「我已滿 18 歲」，照資料庫講的（rc_needs_adult）。
  // 資料庫沒講（還沒跑那一支遷移檔）就照舊要勾：那時候資料庫也還是每一個人都擋。
  s.needAdult = !(d && d.need_adult === false);
  // 2027-02-13：每個人都問的那幾格。資料庫有回 more（跑過那一支遷移檔）才畫、才送；還沒跑的資料庫存不了，畫了只會讓人白填。
  s.hasMore = !!(pf.more && typeof pf.more === "object");
  s.more = cleanMore(pf.more);
  s.education = ((d && d.education) || []).map(r => ({ id: str(r.id), institution: str(r.institution), country: str(r.country), title: str(r.title), major: str(r.major), year: str(r.year), enrolled: r.kind === "enrolled" }));
  s.career = ((d && d.career) || []).map(r => ({ id: str(r.id), institution: str(r.institution), title: str(r.title), year: str(r.year) }));
  // 2027-01-26：這一條連結的那一套故事題。答案照題目代號（沒有代號用題目 id）從 story 倒回來，多選倒回陣列。
  // 2027-02-09：資料庫回 sets（他的標籤對到的每一套，連結的那一套排第一）；還沒跑那一支遷移檔的資料庫只回 set，就當成只有那一套。
  const raw = Array.isArray(d && d.sets) ? d.sets : (d && d.set ? [d.set] : []);
  s.sets = raw.filter(x => x && Array.isArray(x.questions) && x.questions.length).map(x => ({
    id: str(x.id), title: str(x.title), intro: str(x.intro), lang: x.lang === "en" ? "en" : "zh", questions: x.questions,
    for_labels: Array.isArray(x.for_labels) ? x.for_labels.map(str) : [] }));
  for (const q of setInputs(s)) s.answers[q.id] = F.fromText(F.normalize(q), str(st[storyKey(q)]));
  return s;
}
// ── 一套故事題（2027-01-26）────────────────────────────────────────────
// 存在 story 裡的鍵：題目代號，沒有代號用題目 id（跟 rc_public_profile_save 同一條規矩）。
export const storyKey = q => str(q && q.key) || str(q && q.id);
// 一套裡收答案的那幾題（排版區塊、換頁、檔案不算）。setInputs(s) 是每一套的；給了 set 就只算那一套。
const inputsOf = set => ((set && set.questions) || []).filter(q => F.isInput(q) && q.type !== "file" && q.type !== "page");
export const setInputs = (s, set) => (set ? [set] : (s && s.sets) || []).flatMap(inputsOf);
const hasSets = s => !!(s && s.sets && s.sets.length);
// 條件邏輯一套算一套（題目只看得到同一套的別題）。
const setEval = (s, set) => F.evaluate((set && set.questions) || [], s.answers || {});
// 畫面上那一套的答案讀回狀態（引擎的 readValue；格子的名字是 fx-題目 id，readForm 不認得，所以另外讀）。
// 兩套用同一個代號的題目是同一題（資料庫只存一份）：在這一套改了，另一套那一題跟著改，不然存的時候排前面的那一套會把它蓋回去。
export function readSet(root, state) {
  if (!hasSets(state) || !root) return state;
  const s = clone(state), all = setInputs(s);
  for (const q of all) if (root.querySelector(`[data-fx="${String(q.id).replace(/"/g, "")}"]`)) {
    const v = F.readValue(root, q);
    s.answers[q.id] = v;
    for (const o of all) if (o.id !== q.id && o.type === q.type && storyKey(o) === storyKey(q)) s.answers[o.id] = Array.isArray(v) ? v.slice() : v;
  }
  return s;
}
// 打字或勾選之後：條件邏輯讓哪幾題藏起來、哪幾題變必填，只動那幾塊的 hidden 與必填記號（不整頁重畫，打到一半的那一格不會失去游標）。
export function refreshSet(root, state, en) {
  if (!hasSets(state) || !root) return;
  for (const set of state.sets) {
    const e = setEval(state, set);
    for (const it of e.items) {
      const node = root.querySelector(`[data-fx="${String(it.id).replace(/"/g, "")}"]`); if (!node) continue;
      node.hidden = e.hidden.has(it.id);
      const tag = node.querySelector(".fx-req"), req = e.required.has(it.id);
      if (req && !tag && F.isInput(it) && it.type !== "consent") { const l = node.querySelector(".fx-label"); if (l) l.insertAdjacentHTML("beforeend", ` <span class="fx-req">*${en ? "required" : "必填"}</span>`); }
      if (!req && tag) tag.remove();
    }
  }
}
export const ensureFx = doc => F.ensureStyle(doc);
// 改一格。path 是那一格的 name：name_en、contacts.email、story.turning、education.2.year、education.2.enrolled、share_story、adult。
// 不認得的路徑不動（不讓畫面上多出來的格子寫進狀態）。回一份新的狀態，原本那份不改。
export function setField(state, path, value) {
  const s = clone(state), p = String(path || "").split(".");
  if (p.length === 1) {
    if (FLAGS.includes(p[0]) || p[0] === "adult") s[p[0]] = value === true;
    else if (TEXT_KEYS.includes(p[0])) s[p[0]] = str(value);
  } else if (p[0] === "more") {
    // more.nickname（文字）、more.industry（單選）、more.topics.essays（多選裡的一個勾）
    const m = Object.assign(blankMore(), s.more || {});
    if (p.length === 2 && (MORE_TEXT.includes(p[1]) || MORE_CHOICE.includes(p[1]))) m[p[1]] = str(value);
    else if (p.length === 3 && p[1] === "topics" && MORE.topics.includes(p[2])) m.topics = (m.topics || []).filter(k => k !== p[2]).concat(value === true ? [p[2]] : []);
    s.more = cleanMore(m);
  } else if (p.length === 2 && p[0] === "story" && STORY_KEYS.includes(p[1])) s.story[p[1]] = str(value);
  else if (p.length === 2 && p[0] === "contacts" && CONTACT_KEYS.includes(p[1])) s.contacts[p[1]] = str(value);
  else if (p.length === 3 && ROW_KEYS[p[0]] && /^\d+$/.test(p[1]) && s[p[0]][Number(p[1])]) {
    const row = s[p[0]][Number(p[1])];
    if (p[0] === "education" && p[2] === "enrolled") row.enrolled = value === true;
    else if (ROW_KEYS[p[0]].includes(p[2])) row[p[2]] = str(value);
  }
  return s;
}
// 把畫面上的格子讀回狀態。fields 是一串像 input 的東西（{ name, type, value, checked }），main.js 丟 form.elements 進來，測試丟普通物件。
// 畫面上一次只有一步的格子，其他步的值留在狀態裡不動。
export function readForm(fields, state) {
  let s = state;
  for (const f of Array.from(fields || [])) {
    if (!f || !f.name) continue;
    s = setField(s, f.name, f.type === "checkbox" ? f.checked === true : f.value);
  }
  return s;
}
export function addRow(state, list) {
  const s = clone(state);
  if (!ROW_KEYS[list] || s[list].length >= LIMITS.rows) return s;
  s[list].push(list === "education" ? { id: "", institution: "", country: "", title: "", major: "", year: "", enrolled: false } : { id: "", institution: "", title: "", year: "" });
  return s;
}
// 拿掉一列。帶 id 的那一列從此不在狀態裡，toPayload 就不會送它，資料庫就把它刪掉。
export function removeRow(state, list, index) {
  const s = clone(state);
  if (ROW_KEYS[list] && s[list][Number(index)]) s[list].splice(Number(index), 1);
  return s;
}

// ── 送出去的那一份 ──────────────────────────────────────────────────────
const yearOut = v => (/^\d{4}$/.test(str(v).trim()) ? Number(str(v).trim()) : null);
const rowHasText = (r, list) => ROW_KEYS[list].some(k => str(r[k]).trim() !== "");
// 載進來的列（有 id）一律留著送回去；新加的列整列空白才不送。
const rowsOut = (state, list) => (state[list] || []).filter(r => r.id || rowHasText(r, list));
// rc_public_profile_save 的 p。**每一次都是整份**：每一段都在、六種聯絡方式都在（空的送空字串）、五個旗標都在。
// pf 是資料庫現在那一份 profile：公開、引用、再聯絡那三個不看畫面（畫面上沒有那三格了），照 shareOut(pf) 算。
export function toPayload(state, pf) {
  const s = state || blank(), tr = v => str(v).trim();
  return Object.assign({
    adult: s.adult === true,
    name_zh: tr(s.name_zh), name_en: tr(s.name_en), school: tr(s.school),
    profile: obj(PROFILE_KEYS, k => tr(s[k])),
    story: hasSets(s) ? setStory(s) : obj(STORY_KEYS, k => tr((s.story || {})[k])),
    contacts: obj(CONTACT_KEYS, k => tr((s.contacts || {})[k])),
    education: rowsOut(s, "education").map(r => Object.assign(r.id ? { id: r.id } : {}, {
      kind: r.enrolled ? "enrolled" : "graduated", institution: tr(r.institution), major: tr(r.major), title: tr(r.title), year: yearOut(r.year) },
      // 學校的國家：資料庫認得（hasMore）才送。那一列有送這個鍵，資料庫才會換它。
      s.hasMore ? { country: tr(r.country) } : {})),
    career: rowsOut(s, "career").map(r => Object.assign(r.id ? { id: r.id } : {}, { institution: tr(r.institution), title: tr(r.title), year: yearOut(r.year) })),
  }, s.hasMore ? { more: moreOut(s.more) } : {}, obj(OFFERS, k => s[k] === true), shareOut(pf));
}
// 每個人都問的那幾格送出去的那一份：每一次都是整段（空的也送，就是拿掉）。
function moreOut(m) {
  const c = cleanMore(m);
  for (const k of MORE_TEXT) c[k] = c[k].trim();
  return c;
}

// 故事題送出去的那一份：每一套的每一題都在（藏起來的送空字串，就是拿掉），多選用換行接起來。
// 兩套用同一個代號的題目只送一次，照排前面的那一套（資料庫也是這樣收）。
function setStory(s) {
  const out = {};
  for (const set of s.sets) {
    const e = setEval(s, set);
    for (const q of inputsOf(set)) { const k = storyKey(q); if (!(k in out)) out[k] = e.hidden.has(q.id) ? "" : F.toText(F.normalize(q), (s.answers || {})[q.id]); }
  }
  return out;
}

// ── 檢查 ────────────────────────────────────────────────────────────────
export const isEmail = v => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str(v).trim());
const yearOk = v => { const y = str(v).trim(); return y === "" || (/^\d{4}$/.test(y) && Number(y) >= 1950 && Number(y) <= 2100); };
// 一格的路徑在第幾個分頁（從 1 算）。2027-02-09：1 關於我（名字、現在、所在地、介紹、聯絡方式、意願）、2 學經歷、3 之後是題目。
// 「我已滿 18 歲」每一個分頁最下面都有，回 0（不屬於哪一頁）。題目的路徑是 ans.題目 id，要看它在哪一套，所以要傳狀態進來。
export function stepOf(path, state) {
  const p = String(path || "").split(".");
  if (p[0] === "adult") return 0;
  if (p[0] === "education" || p[0] === "school" || p[0] === "career") return 2;
  if (p[0] === "story") return 3;
  if (p[0] === "more") return MORE_BG.includes(p[1]) ? 2 : 1;
  if (p[0] === "ans") {
    const id = p.slice(1).join("."), i = ((state && state.sets) || []).findIndex(x => inputsOf(x).some(q => String(q.id) === id));
    return 3 + Math.max(i, 0);
  }
  return 1;
}
// 按儲存前看一遍。回 { ok, errors: { 路徑: 代碼 }, step: 第一個有錯的分頁（只差沒勾滿 18 歲的時候是 0） }。
// 每一次存都是整份，所以整份都看。給了 step（現在在哪一個分頁）的時候，**別的分頁的題目**先不擋：
// 拿連結的人是一頁一頁往下存的，後面那一套還沒看到的必填題不該擋住前面這一頁。
export function validate(state, step, en) {
  const s = state || blank(), errors = {};
  if (len(s.name_en) === 0 && len(s.name_zh) === 0) errors.name_en = "need_name";
  for (const k of TEXT_KEYS) if (len(s[k]) > LIMITS[k]) errors[k] = "too_long:" + k;
  for (const k of CONTACT_KEYS) if (len(s.contacts[k]) > LIMITS.contact) errors["contacts." + k] = "too_long:contacts." + k;
  if (len(s.contacts.email) > 0 && !isEmail(s.contacts.email)) errors["contacts.email"] = "bad_email";
  if (s.hasMore) {
    const m = s.more || {};
    for (const k of MORE_TEXT) if (k !== "hs_year" && len(m[k]) > MORE.text[k]) errors["more." + k] = "too_long:more." + k;
    if (!yearOk(m.hs_year)) errors["more.hs_year"] = "bad_year";
  }
  if (hasSets(s)) for (const set of s.sets) { const fx = F.validateAll(setEval(s, set), s.answers || {}, !!en, null); for (const id of Object.keys(fx)) errors["ans." + id] = "fx:" + fx[id]; }
  else for (const k of STORY_KEYS) if (len(s.story[k]) > LIMITS.story) errors["story." + k] = "too_long:story." + k;
  for (const list of ["education", "career"]) {
    if (s[list].length > LIMITS.rows) errors[list] = "too_many_rows";
    s[list].forEach((r, i) => {
      const at = k => `${list}.${i}.${k}`;
      if (rowHasText(r, list) && len(r.institution) === 0) errors[at("institution")] = list === "education" ? "row_need_school" : "row_need_org";
      for (const k of ["institution", "title", "major", "country"]) if (k in r && len(r[k]) > LIMITS[k]) errors[at(k)] = "too_long:" + at(k);
      if (!yearOk(r.year)) errors[at("year")] = "bad_year";
    });
  }
  if (s.needAdult !== false && s.adult !== true) errors.adult = "adult_only";
  const kept = step == null ? errors : Object.fromEntries(Object.entries(errors).filter(([p]) => !p.startsWith("ans.") || stepOf(p, s) === Number(step)));
  const steps = Object.keys(kept).map(p => stepOf(p, s)).filter(Boolean).sort((a, b) => a - b);
  return { ok: Object.keys(kept).length === 0, errors: kept, step: steps.length ? steps[0] : 0 };
}

// ── 日期（台灣時間）─────────────────────────────────────────────────────
const WD_ZH = { Sunday: "日", Monday: "一", Tuesday: "二", Wednesday: "三", Thursday: "四", Friday: "五", Saturday: "六" };
// 「2027 年 1 月 3 日（日）」或 "Sunday, 3 January 2027"。活動在台灣辦，所以不管看的人在哪裡，印的都是台灣的那一天。
export function dateText(v, en) {
  const d = new Date(v); if (!v || isNaN(d)) return "";
  const p = {};
  for (const x of new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", year: "numeric", month: "long", day: "numeric", weekday: "long" }).formatToParts(d)) p[x.type] = x.value;
  if (en) return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
  const m = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Taipei", month: "numeric" }).format(d);
  return `${p.year} 年 ${m} 月 ${p.day} 日（${WD_ZH[p.weekday] || ""}）`;
}
// 「你會在某一場分享」那幾句。過去的場次換成「分享過」；now 是給測試固定時間用的。
export function eventLines(events, en, now) {
  const at = now == null ? Date.now() : new Date(now).getTime();
  return (events || []).map(e => {
    const title = str(en ? (e.title_en || e.title_zh) : (e.title_zh || e.title_en)).trim();
    if (!title) return "";
    const date = dateText(e.starts_at, en);
    if (!date) return t("evNextNoDate", en, { title });
    // 當天還算「會分享」：活動開始後一天內都不改口。
    return t(new Date(e.starts_at).getTime() < at - 86400000 ? "evPast" : "evNext", en, { title, date });
  }).filter(Boolean);
}

// ── 換語言的網址、草稿 ──────────────────────────────────────────────────
// 換語言那顆的網址：token 留著，只換 lang。**token 只准出現在這裡與 main.js 叫資料庫的那兩句。**
export function langHref(token, lang) {
  const l = lang === "en" ? "en" : "zh";
  return token ? `?t=${encodeURIComponent(token)}&lang=${l}` : `?lang=${l}`;
}
// token 的雜湊（cyrb53，53 個 bit）。草稿的鑰匙用它，瀏覽器的儲存空間裡就不會躺著一條能打開那個人資料的連結。
export function hashToken(token) {
  const s = String(token || "");
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
// 填到一半的內容：只放 sessionStorage（這個分頁關掉就沒了），存成功就清掉。
// base 是載進來那一刻資料庫那一份的 updated_at：他在別的地方存過新的，舊草稿就不拿來蓋。
// 「我已滿 18 歲」不進草稿。store 是給測試換掉用的；每一句都包 try，無痕視窗或擋了網站資料的瀏覽器照樣能填，只是不留。
export const draftKey = token => "bt.pf.draft." + hashToken(token);
const ss = store => store || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
export function draftSave(token, state, step, base, store) {
  try {
    // 題目、校友頁與幹部那一頁的狀態、要不要勾滿 18 歲，都不進草稿，每次都照資料庫那一份
    const s = clone(state || blank()); delete s.adult; delete s.needAdult; delete s.sets; delete s.alumni; delete s.member; delete s.hasMore;
    if (ss(store)) ss(store).setItem(draftKey(token), JSON.stringify({ state: s, step: Number(step) || 1, base: str(base) }));
  } catch (e) { /* 存不了就算了 */ }
}
export function draftLoad(token, base, store) {
  try {
    const raw = ss(store) && ss(store).getItem(draftKey(token)); if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !d.state || str(d.base) !== str(base)) return null;
    // 用 readForm 那一套白名單把草稿倒回一份乾淨的狀態：儲存空間裡多出來的鍵不會進來，adult 一定是 false。
    const s = blank();
    for (const k of TEXT_KEYS) s[k] = str(d.state[k]);
    for (const k of STORY_KEYS) s.story[k] = str((d.state.story || {})[k]);
    for (const k of CONTACT_KEYS) s.contacts[k] = str((d.state.contacts || {})[k]);
    for (const k of FLAGS) s[k] = d.state[k] === true;
    // 每個人都問的那幾格：草稿裡有才用（舊版留下的草稿沒有這一段，main.js 就照資料庫那一份）。資料庫認不認得（hasMore）不從草稿拿。
    if (d.state.more && typeof d.state.more === "object") s.more = cleanMore(d.state.more); else delete s.more;
    s.education = (Array.isArray(d.state.education) ? d.state.education : []).slice(0, LIMITS.rows).map(r => ({ id: str(r && r.id), institution: str(r && r.institution), country: str(r && r.country), title: str(r && r.title), major: str(r && r.major), year: str(r && r.year), enrolled: !!(r && r.enrolled === true) }));
    s.career = (Array.isArray(d.state.career) ? d.state.career : []).slice(0, LIMITS.rows).map(r => ({ id: str(r && r.id), institution: str(r && r.institution), title: str(r && r.title), year: str(r && r.year) }));
    // 一套故事題的答案：只收字或一串字（main.js 再對回這一條連結現在那一套的題目，對不到的不用）。題目本身不從草稿拿。
    const a = d.state.answers && typeof d.state.answers === "object" ? d.state.answers : {};
    for (const [k, v] of Object.entries(a).slice(0, 200)) if (typeof v === "string" || (Array.isArray(v) && v.every(x => typeof x === "string"))) s.answers[k] = v;
    const step = Number(d.step);
    // 有幾個分頁要看這個人有幾套題目，這裡不知道；main.js 載進來的時候再照實際的分頁數收。
    return { state: s, step: step >= 1 && step <= 40 ? Math.floor(step) : 1 };
  } catch (e) { return null; }
}
export function draftClear(token, store) { try { if (ss(store)) ss(store).removeItem(draftKey(token)); } catch (e) { /* 同上 */ } }

// ── 畫面 ────────────────────────────────────────────────────────────────
// 高中那一格打字時跳出來的建議：全國高中的名冊（app/schools.json，註冊表單用的同一份，本來就是公開的）。
// 只是建議，清單上沒有的學校照樣打得進去。main.js 走到「學歷」那一步才去拿，拿不到就沒有建議。
export function schoolsDatalistHTML(list) {
  return `<datalist id="pf-schools">${(Array.isArray(list) ? list : []).map(x => `<option value="${esc(x.label || x.name || "")}"${x.county ? ` label="${esc(x.county)}"` : ""}></option>`).join("")}</datalist>`;
}
export const fieldId = path => "pf-" + String(path).replace(/\./g, "-");
export const countText = (value, max) => `${[...str(value)].length} / ${max}`;
const errLine = (path, code, en) => `<p class="pf-err" id="${fieldId(path)}-e" role="alert"${code ? "" : " hidden"}>${code ? mail(errorText(code, en)) : ""}</p>`;
const describedBy = (path, hasHint, code) => { const ids = [hasHint ? fieldId(path) + "-h" : "", code ? fieldId(path) + "-e" : ""].filter(Boolean).join(" "); return ids ? ` aria-describedby="${ids}"` : ""; };

// 一格文字。o：{ label, hint, type, max, auto, mode, area, rows, counter, lang, required }
function field(path, value, errors, en, o) {
  const id = fieldId(path), code = (errors || {})[path], hint = o.hint || "";
  const common = `id="${id}" name="${esc(path)}" maxlength="${o.max}"${o.auto ? ` autocomplete="${o.auto}"` : ' autocomplete="off"'}${o.mode ? ` inputmode="${o.mode}"` : ""}${o.plain ? ' spellcheck="false" autocapitalize="off" autocorrect="off"' : ""}${o.lang ? ` lang="${o.lang}"` : ""}${o.list ? ` list="${o.list}"` : ""}${o.required ? ' aria-required="true"' : ""}${code ? ' aria-invalid="true"' : ""}${describedBy(path, !!hint || !!o.counter, code)}`;
  const control = o.area
    ? `<textarea ${common} rows="${o.rows || 4}">${esc(value)}</textarea>`
    : `<input type="${o.type || "text"}" ${common} value="${esc(value)}">`;
  const help = hint || o.counter
    ? `<p class="pf-h" id="${id}-h">${hint ? mail(hint) : ""}${o.counter ? `${hint ? " " : ""}<span class="pf-n" id="${id}-c">${esc(countText(value, o.max))}</span>` : ""}</p>` : "";
  return `<div class="pf-f${code ? " pf-bad" : ""}${o.wide ? " pf-wide" : ""}" data-f="${esc(path)}"><label class="pf-l" for="${id}">${esc(o.label)}</label>${help}${control}${errLine(path, code, en)}</div>`;
}
const text = (path, state, errors, en, o) => field(path, path.split(".").reduce((a, k) => (a == null ? "" : a[k]), state), errors, en, Object.assign({ label: lab(path, en), max: LIMITS[path] }, o || {}));

// 一個勾。o：{ title, help }
function tick(path, on, errors, en, o) {
  const id = fieldId(path), code = (errors || {})[path];
  return `<div class="pf-f${code ? " pf-bad" : ""}" data-f="${esc(path)}"><label class="pf-opt" for="${id}"><input type="checkbox" id="${id}" name="${esc(path)}"${on ? " checked" : ""}${o.required ? ' aria-required="true"' : ""}${code ? ' aria-invalid="true"' : ""}${describedBy(path, !!o.help, code)}><span><b>${esc(o.title)}</b>${o.help ? `<span class="pf-oh" id="${id}-h">${esc(o.help)}</span>` : ""}</span></label>${errLine(path, code, en)}</div>`;
}

// 一格單選（下拉）。第一個選項是空的「請選擇」，選回它就是拿掉。key 是 MORE.choice 裡的那一格。
function pick(key, s, errors, en, o) {
  const path = "more." + key, id = fieldId(path), cur = str((s.more || {})[key]), hint = (o && o.hint) || "";
  const opts = [`<option value="">${esc(t("pick", en))}</option>`].concat(MORE.choice[key].map(v =>
    `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc((MORE_OPT[key + "." + v] || ["", ""])[en ? 1 : 0])}</option>`)).join("");
  return `<div class="pf-f${o && o.wide ? " pf-wide" : ""}" data-f="${esc(path)}"><label class="pf-l" for="${id}">${esc(lab(path, en))}</label>${hint ? `<p class="pf-h" id="${id}-h">${esc(hint)}</p>` : ""}<select id="${id}" name="${esc(path)}"${describedBy(path, !!hint, "")}>${opts}</select></div>`;
}
// 「學生可以問你什麼」：一排可以勾好幾個的選項。每一個勾的 name 是 more.topics.那一個。
function topicsHTML(s, en) {
  const on = (s.more || {}).topics || [];
  return `<fieldset class="pf-f pf-wide pf-checks" data-f="more.topics"><legend class="pf-l">${esc(lab("more.topics", en))}</legend><p class="pf-h">${esc(t("topicsHint", en))}</p>
    <div class="pf-chips">${MORE.topics.map(k => `<label class="pf-chip"><input type="checkbox" name="more.topics.${k}"${on.includes(k) ? " checked" : ""}><span>${esc(MORE_OPT["topics." + k][en ? 1 : 0])}</span></label>`).join("")}</div></fieldset>`;
}
const more = (key, s, errors, en, o) => field("more." + key, str((s.more || {})[key]), errors, en, Object.assign({ label: lab("more." + key, en), max: MORE.text[key] }, o || {}));

// 每一個分頁最上面那一行：這一頁填的東西會出現在哪裡（Paul：「Even I don't know… what's going to show up where」）。
const showsHTML = (key, en) => `<p class="pf-shows" data-shows="${key}"><b>${esc(t("showsH", en))}</b> ${esc(t(key, en))}</p>`;
// 關於我：他是誰、現在在做什麼、怎麼找到他、他願意的事。2027-02-09 把原本散在第一、三、四、五步的這幾塊收成一頁。
// 登入的人（改自己的那一份）不用再看一次「BT 是誰、為什麼問」。
function aboutHTML(s, v) {
  const en = v.en, m = v.meta || {}, name = str(en ? (s.name_en || s.name_zh) : (s.name_zh || s.name_en)).trim();
  const photo = /^https:\/\//.test(str(m.photo_url))
    ? `<div class="pf-photo"><img src="${esc(m.photo_url)}" alt="${esc(t("photoAlt", en))}" width="72" height="72" loading="lazy" decoding="async"><p class="pf-h">${mail(t("photoHas", en))}</p></div>`
    : `<p class="pf-h pf-nophoto">${esc(t("photoNone", en))}</p>`;
  const saved = dateText(m.done_at, en);
  const one = k => tick(k, s[k] === true, v.errors, en, { title: CONSENT[k][en ? 1 : 0][0], help: CONSENT[k][en ? 1 : 0][1] });
  return `<div class="pf-hello">
      <p class="pf-hi">${esc(name ? t("hello", en, { name }) : t("helloPlain", en))}</p>
      ${m.self ? "" : `<p>${esc(t("who", en))}</p><p>${esc(t("why", en))}</p><p>${esc(t("time", en))}</p><p>${esc(t("how", en))}</p>`}
      ${eventLines(m.events, en, m.now).map(x => `<p class="pf-ev">${esc(x)}</p>`).join("")}
      ${saved ? `<p class="pf-again">${esc(t("again", en, { date: saved }))}</p>` : ""}
    </div>
    ${showsHTML("showsAbout", en)}
    <h3 class="pf-sub">${esc(t("nameH", en))}</h3>
    <p class="pf-h">${esc(t("nameLead", en))}</p>
    <div class="pf-grid">
      ${text("name_en", s, v.errors, en, { auto: "name", lang: "en", required: true })}
      ${text("name_zh", s, v.errors, en, { lang: "zh-Hant" })}
      ${s.hasMore ? more("nickname", s, v.errors, en, { auto: "nickname", wide: true }) : ""}
    </div>
    ${photo}
    <h3 class="pf-sub">${esc(t("nowH", en))}</h3>
    <div class="pf-grid">
      ${text("job_title", s, v.errors, en, { auto: "organization-title" })}
      ${text("job_org", s, v.errors, en, { auto: "organization" })}
      ${s.hasMore ? pick("industry", s, v.errors, en, { hint: t("industryHint", en), wide: true }) : ""}
      ${text("field", s, v.errors, en, { hint: t("fieldHint", en), wide: true })}
      ${text("city", s, v.errors, en, { auto: "address-level2" })}
      ${text("country", s, v.errors, en, { auto: "country-name" })}
    </div>
    ${bioHTML(s, v)}
    ${contactsHTML(s, v)}
    <h3 class="pf-sub">${esc(t("offerH", en))}</h3>
    ${one("offer_speak")}${one("offer_mentor")}
    ${s.hasMore ? `<h3 class="pf-sub">${esc(t("helpH", en))}</h3>
    <p class="pf-h">${esc(t("helpLead", en))}</p>
    <div class="pf-grid">
      ${topicsHTML(s, en)}
      ${more("languages", s, v.errors, en, { hint: t("languagesHint", en), wide: true })}
      ${pick("time", s, v.errors, en, { hint: t("timeHint", en), wide: true })}
      ${more("met_bt", s, v.errors, en, { wide: true })}
    </div>` : ""}
    <p class="pf-h" data-share-note>${mail(t("shareNote", en))}</p>`;
}
// 聯絡方式那六格。2026-12-01 從第一步搬到最後一步（Paul：「consider like when they're filling out their own profile, what's the best sequence」）：
// 一打開就先問電話與 LINE 的話，人還沒開始寫就走了；跟「BT 可以拿你的資料做什麼」放同一步，是同一件事的兩半（怎麼找到你、可以做什麼）。
function contactsHTML(s, v) {
  const en = v.en;
  return `<h3 class="pf-sub">${esc(t("contactsH", en))}</h3>
    <p class="pf-h">${esc(t("contactsLead", en))}</p>
    <div class="pf-grid">
      ${text("contacts.email", s, v.errors, en, { type: "email", max: LIMITS.contact, auto: "email", mode: "email", plain: true, hint: t("emailHint", en), wide: true })}
      ${text("contacts.phone", s, v.errors, en, { type: "tel", max: LIMITS.contact, auto: "tel", mode: "tel", hint: t("phoneHint", en) })}
      ${text("contacts.linkedin", s, v.errors, en, { max: LIMITS.contact, mode: "url", plain: true })}
      ${text("contacts.ig", s, v.errors, en, { max: LIMITS.contact, plain: true })}
      ${text("contacts.line", s, v.errors, en, { max: LIMITS.contact, plain: true })}
      ${text("contacts.website", s, v.errors, en, { max: LIMITS.contact, auto: "url", mode: "url", plain: true, wide: true })}
      ${s.hasMore ? pick("contact_pref", s, v.errors, en, { wide: true }) : ""}
    </div>`;
}

// 學歷或經歷的那一串。每一列一個 fieldset，底下一顆「拿掉這一筆」；整串底下一顆「加一筆」，滿十筆就換成一句話。
function rowsHTML(list, s, v) {
  const en = v.en, edu = list === "education", rows = s[list] || [];
  const body = rows.map((r, i) => {
    const at = k => `${list}.${i}.${k}`, n = i + 1;
    const f = (k, o) => field(at(k), r[k], v.errors, en, Object.assign({ label: lab(list + "." + k, en), max: LIMITS[k] || 4 }, o || {}));
    return `<fieldset class="pf-row"><legend>${esc(t(edu ? "eduRow" : "careerRow", en, { i: n }))}</legend>
      <div class="pf-grid">
        ${f("institution", { auto: "organization", wide: !(edu && s.hasMore) })}
        ${edu && s.hasMore ? f("country", { auto: "country-name" }) : ""}
        ${edu ? f("title") + f("major", s.hasMore ? { hint: t("majorHint", en) } : {}) : f("title", { auto: "organization-title" })}
        ${f("year", { max: 4, mode: "numeric", hint: t(edu ? "eduYearHint" : "careerYearHint", en) })}
      </div>
      ${edu ? tick(at("enrolled"), r.enrolled === true, v.errors, en, { title: t("enrolled", en) }) : ""}
      <button type="button" class="pf-del" data-del="${list}.${i}" aria-label="${esc(t(edu ? "eduDel" : "careerDel", en, { i: n }))}">${esc(t("del", en))}</button>
    </fieldset>`;
  }).join("");
  const over = (v.errors || {})[list];
  return `<div class="pf-rows" id="pf-${list}">${body || `<p class="pf-h pf-empty">${esc(t(edu ? "eduEmpty" : "careerEmpty", en))}</p>`}</div>
    ${over ? `<p class="pf-err" role="alert">${mail(errorText(over, en))}</p>` : ""}
    ${rows.length >= LIMITS.rows ? `<p class="pf-h">${esc(t("rowsMax", en))}</p>` : `<button type="button" class="btn ghost pf-add" data-add="${list}">${esc(t(edu ? "eduAdd" : "careerAdd", en))}</button>`}`;
}
// 學經歷：高中、大學與研究所、以前的工作。只有 BT 內部看得到。
function backgroundHTML(s, v) {
  const en = v.en;
  return `${showsHTML("showsBackground", en)}
    <p class="pf-lead">${esc(t("eduLead", en))}</p>
    ${s.hasMore ? `<div class="pf-grid">
      ${more("hometown", s, v.errors, en, { hint: t("hometownHint", en), wide: true })}
      ${more("middle_school", s, v.errors, en, {})}
      ${text("school", s, v.errors, en, { list: "pf-schools" })}
      ${more("hs_year", s, v.errors, en, { mode: "numeric", hint: t("careerYearHint", en) })}
    </div>` : text("school", s, v.errors, en, { list: "pf-schools" })}
    <h3 class="pf-sub">${esc(t("eduH", en))}</h3>
    ${rowsHTML("education", s, v)}
    ${s.hasMore ? `<h3 class="pf-sub">${esc(t("pathH", en))}</h3>
    <p class="pf-h">${esc(t("pathLead", en))}</p>
    <div class="pf-grid">
      ${pick("path", s, v.errors, en, { wide: true })}
      ${pick("aid", s, v.errors, en, {})}
      ${more("aid_note", s, v.errors, en, { hint: t("aidNoteHint", en) })}
    </div>` : ""}
    <h3 class="pf-sub">${esc(t("careerH", en))}</h3>
    ${rowsHTML("career", s, v)}`;
}
// 簡短的自我介紹。2027-02-09 起在「關於我」（它講的是他這個人，跟哪一套題目無關）。
const bioHTML = (s, v) => text("bio", s, v.errors, v.en, { area: true, rows: 5, hint: t("bioHint", v.en), counter: true, wide: true });
// 一套題目的分頁（2027-01-26 的那一套引擎；2027-02-09 起一套一個分頁）。題目是那一套的語言（一套只有一種），所以包一層 lang，讀螢幕的人念得對。
// 給講者的那幾套（for_labels 有 speaker）答案會出現在對外的活動頁（public_event_extras 的 answers），其他的只在 BT 內部。
function setHTML(set, s, v) {
  const e = setEval(s, set), en = v.en;
  const items = e.items.filter(it => it.type !== "page" && it.type !== "file").map(it => {
    const code = (v.errors || {})["ans." + it.id];
    const h = F.questionHTML(it, (s.answers || {})[it.id], { en, err: code ? errorText(code, en) : "", required: e.required.has(it.id) });
    return e.hidden.has(it.id) ? h.replace(/^<div class="fx-q/, '<div hidden class="fx-q') : h;
  }).join("");
  return `${showsHTML((set.for_labels || []).includes("speaker") ? "showsSpeaker" : "showsInternal", en)}
    <p class="pf-lead">${esc(set.intro || t("storyLeadSet", en))}</p>
    <div class="fx-form pf-set" lang="${set.lang === "en" ? "en" : "zh-Hant"}">${items}</div>`;
}
// 內建的六題：一套題目都沒有的人才有這個分頁。
function storyHTML(s, v) {
  return `${showsHTML("showsStory", v.en)}
    <p class="pf-lead">${esc(t("storyLead", v.en))}</p>
    ${STORY_KEYS.map(k => field("story." + k, s.story[k], v.errors, v.en, { label: STORY[k][v.en ? 1 : 0], max: LIMITS.story, area: true, rows: 5 })).join("")}`;
}
// 校友頁那一頁（2027-02-10）：這一頁不存東西。講會出現在哪裡、現在的狀態，一顆鈕到寫故事的地方（設定頁的 #story）。
function alumniHTML(s, v) {
  const en = v.en, st = ["none", "draft", "pending", "live"].includes((s.alumni || {}).state) ? s.alumni.state : "none";
  return `${showsHTML("showsAlumni", en)}
    <p class="pf-h">${esc(t("alumniNote", en))}</p>
    <p class="pf-alumni" data-alumni="${st}">${esc(t("al_" + st, en))}</p>
    <div class="pf-nav"><a class="btn" href="../settings/#story">${esc(t("alumniGo", en))}</a></div>`;
}
// 幹部那一頁（2027-02-12）：團隊頁現在的狀態，兩條到設定頁的路。跟校友頁那一頁一樣不存東西。
function memberHTML(s, v) {
  const en = v.en, st = ["off", "pending", "live"].includes((s.member || {}).team) ? s.member.team : "off";
  return `${showsHTML("showsMember", en)}
    <p class="pf-alumni" data-member="${st}">${esc(t("mb_" + st, en))}</p>
    <p class="pf-h">${esc(t("memberNote", en))}</p>
    <div class="pf-nav"><a class="btn" href="../settings/">${esc(t("memberGo", en))}</a> <a class="btn ghost" href="../settings/#story">${esc(t("memberStory", en))}</a></div>`;
}
const tabHTML = (tab, s, v) => (tab.k === "about" ? aboutHTML(s, v) : tab.k === "background" ? backgroundHTML(s, v) : tab.k === "set" ? setHTML(tab.set, s, v)
  : tab.k === "alumni" ? alumniHTML(s, v) : tab.k === "member" ? memberHTML(s, v) : storyHTML(s, v));
// 每一個分頁最下面：滿 18 歲那個勾、之後怎麼改、隱私政策、儲存。
// 拿連結的人一頁一頁往下存（那顆鈕寫著接著是哪一頁，最後一頁才是單純的「儲存」）；登入的人改哪一頁存哪一頁，留在原地。
function saveBarHTML(s, v, nextLabel) {
  const en = v.en, m = v.meta || {};
  const label = v.busy ? t("saving", en) : nextLabel ? t("saveNext", en, { next: nextLabel }) : t("save", en);
  // 2027-02-12：那個勾只有學員要（s.needAdult，資料庫講的）。幹部、BT 的朋友、校友不畫。
  return `<div class="pf-adult">
      ${s.needAdult !== false ? tick("adult", s.adult === true, v.errors, en, { title: t("adult", en), help: t("adultHelp", en), required: true }) : ""}
      <p class="pf-h">${mail(t(m.self ? "laterSelf" : "later", en))}</p>
      <p class="pf-h">${esc(t("privacyPre", en))}<a href="../privacy/" target="_blank" rel="noopener">${esc(t("privacy", en))}</a>${esc(t("privacyPost", en))}</p>
    </div>
    <div class="pf-nav"><button type="button" class="btn" data-nav="save"${v.busy ? " disabled" : ""}>${esc(label)}</button></div>`;
}

// 上面那一排分頁：每一顆都可以直接點，現在這一頁標 aria-current。手機上也印名字（看數字不知道哪一頁是哪一頁）。
export function stepsHTML(step, en, state) {
  return `<nav class="pf-tabs" aria-label="${esc(t("stepsNav", en))}"><ol>${tabsOf(state).map((tab, i) =>
    `<li><button type="button" data-go="${i + 1}" data-tab="${tab.k}"${i + 1 === step ? ' aria-current="page"' : ""}>${esc(tabLabel(tab, en))}</button></li>`).join("")}</ol></nav>`;
}
// 整張表單（現在這一個分頁）。v：{ step, en, errors, msg, ok, busy, meta: { events, photo_url, expires_at, done_at, now, self } }
export function formHTML(state, view) {
  const v = Object.assign({ step: 1, en: false, errors: {}, msg: "", ok: "", busy: false, meta: {} }, view || {});
  const s = state || blank(), tabs = tabsOf(s), step = Math.min(Math.max(Number(v.step) || 1, 1), tabs.length), en = v.en;
  const tab = tabs[step - 1], next = !(v.meta && v.meta.self) && tabs[step] && !READ_ONLY.includes(tabs[step].k) ? tabLabel(tabs[step], en) : "";
  const noSave = READ_ONLY.includes(tab.k);
  return `<h1>${esc(t("title", en))}</h1>
    ${selfBarHTML(v.meta, en)}
    ${stepsHTML(step, en, s)}
    <div id="pf-msg">${v.msg ? `<div class="warn" role="alert">${mail(v.msg)}</div>` : v.ok ? `<div class="pf-ok" role="status">${esc(v.ok)}</div>` : ""}</div>
    <form id="pf-form" class="pf-card" novalidate>
      <h2 id="pf-h" tabindex="-1">${esc(tabLabel(tab, en))}</h2>
      ${tabHTML(tab, s, v)}
      ${noSave ? "" : saveBarHTML(s, v, next)}
    </form>
    ${noSave ? "" : `<p class="mini pf-keep">${esc(t("keep", en))}</p>`}`;
}

// 登入的人改自己的那一份（2027-01-25）：最上面一行說他登入了，兩條路回設定與活動。這一頁不載站內頂欄，所以路放在這裡。
export function selfBarHTML(meta, en) {
  if (!(meta && meta.self)) return "";
  return `<p class="pf-h pf-self">${esc(t("selfBar", en))} <a href="../settings/">${esc(t("settings", en))}</a> · <a href="../events/">${esc(t("events", en))}</a></p>`;
}
// 存好之後「你的帳號」那一塊（2027-01-25）。acc 是 rc_public_profile_account 回的 { state, email, code, sent }；登入的人是 { state: "self" }，不畫。
// code 只收資料庫發的那種形狀（bt- 加 8 個十六進位字元），其他一律不畫那顆鈕。
export function accountHTML(acc, en) {
  const a = acc || {}, st = a.state, email = str(a.email);
  if (!st || st === "self") return "";
  let body = "";
  if (st === "invited") {
    const go = /^bt-[0-9a-f]{8}$/.test(str(a.code)) ? `<p>${esc(t("accNow", en))}</p>
      <div class="pf-nav pf-accnav"><a class="btn" href="../app/?invite=${encodeURIComponent(a.code)}&amp;lang=${en ? "en" : "zh"}">${esc(t("accGo", en))}</a></div>
      <p class="pf-h">${esc(t("accHow", en, { email }))}</p>` : "";
    body = `<p>${esc(t(a.sent === false ? "accInvitedBefore" : "accInvited", en, { email }))}</p>${go}`;
  } else if (st === "has_account") body = `<p>${esc(t("accHas", en))}</p><div class="pf-nav pf-accnav"><a class="btn ghost" href="../app/">${esc(t("signIn", en))}</a></div>`;
  else if (st === "login") body = `<p>${esc(t("accLogin", en, { email }))}</p><div class="pf-nav pf-accnav"><a class="btn ghost" href="../app/">${esc(t("signIn", en))}</a></div>`;
  else if (st === "pending") body = `<p>${mail(t("accPending", en))}</p>`;
  else if (st === "no_email") body = `<p>${esc(t("accNoEmail", en))}</p>`;
  else body = `<p>${mail(t("accFail", en))}</p>`;
  return `<section class="pf-acc" aria-labelledby="pf-acc-h"><h2 id="pf-acc-h">${esc(t("accH", en))}</h2>${body}</section>`;
}
// 登入了，但拿不到自己的那一條：名單上沒有他（no_record）、他是幹部（not_for_cadre）、或別的原因。沒有表單。
export function noMineHTML(en, code) {
  if (code === "not_for_cadre") return `<div class="warn pf-wrong" role="alert">${esc(t("noMineCadre", en))} <a href="../settings/">${esc(t("settings", en))}</a></div>`;
  return `<div class="warn pf-wrong" role="alert">${mail(t("noMine", en))}</div>`;
}
// 存好之後：存了什麼、連結到哪一天、一顆回去改的按鈕。2027-01-25 起多「你的帳號」那一塊。
export function doneHTML(state, meta, en) {
  const s = state || blank(), m = meta || {}, name = [s.name_zh, s.name_en].map(x => str(x).trim()).filter(Boolean).join(" / ");
  const yes = OFFERS.filter(k => s[k] === true).map(k => CONSENT[k][en ? 1 : 0][0]);
  const until = dateText(m.expires_at, en);
  return `<div class="pf-card pf-done">
      <h1 id="pf-h" tabindex="-1">${esc(t("doneH", en))}</h1>
      ${/* 帳號放最上面：Paul 說這是這條連結最重要的一件事。 */ ""}${accountHTML(m.account, en)}
      <p>${esc(t("doneLead", en))}</p>
      <ul class="pf-sum">
        <li>${esc(t("doneName", en, { v: name }))}</li>
        <li>${esc(t("doneEdu", en, { n: rowsOut(s, "education").length }))}</li>
        <li>${esc(t("doneCareer", en, { n: rowsOut(s, "career").length }))}</li>
        <li>${esc(t("doneStory", en, storyCount(s)))}</li>
      </ul>
      ${yes.length ? `<p>${esc(t("doneYes", en))}</p><ul class="pf-sum">${yes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${m.self ? "" : `<p>${esc(until ? t("doneUntil", en, { date: until }) : t("doneLater", en))}</p>`}
      <p class="pf-h">${mail(t(m.self ? "laterSelf" : "later", en))}</p>
      <div class="pf-nav"><button type="button" class="btn" data-nav="edit">${esc(t("doneEdit", en))}</button><a class="btn ghost" href="../">${esc(t("home", en))}</a></div>
    </div>`;
}
// 故事寫了幾題：一套題目照那一套算（藏起來的不算在題數裡），內建的照六題算。
export function storyCount(state) {
  const s = state || blank();
  if (!hasSets(s)) return { of: STORY_KEYS.length, n: STORY_KEYS.filter(k => len(s.story[k]) > 0).length };
  // 每一套都算；兩套用同一個代號的題目算一題。
  const seen = new Set(), qs = [];
  for (const set of s.sets) { const e = setEval(s, set); for (const q of inputsOf(set)) if (!e.hidden.has(q.id) && !seen.has(storyKey(q))) { seen.add(storyKey(q)); qs.push(q); } }
  return { of: qs.length, n: qs.filter(q => len(F.toText(F.normalize(q), (s.answers || {})[q.id])) > 0).length };
}
// 連結不對、過期、被撤銷，或網址上根本沒有 token：一句話加 BT 的信箱，**沒有表單**。
export function wrongLinkHTML(en) { return `<div class="warn pf-wrong" role="alert">${mail(t("wrong", en))} ${esc(t("wrongLogin", en))} <a href="../app/">${esc(t("signIn", en))}</a></div>`; }
// 載不進來（資料庫連不上、沒有網路）：也沒有表單。
export function loadFailHTML(en, offline) { return `<div class="warn" role="alert">${mail(t(offline ? "loadOffline" : "loadFail", en))}</div>`; }
