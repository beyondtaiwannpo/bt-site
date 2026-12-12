// /profile/ 的畫面與純函式（2027-01-03，人的名錄變成關係網；資料庫那一半在 supabase/migrations/2027-01-03-people-network.sql）。
// 這一頁不用登入：BT 管紀錄的人替一位成年的聯絡人（講者、教授、招生官、校友）開一條個人連結 /profile/?t=…，
// 他打開看得到 BT 手上關於他的資料，改對、補上、回答六題故事、選 BT 可以拿去做什麼。
// **esc 是自己的一份**，不從別的資料夾 import。2027-01-26 起 import shared/forms.js（表單引擎，純函式，node 底下照樣測得了，test/profile-page.test.mjs）：
// 這一條連結帶著一套故事題（BT 在紀錄的表單編輯器裡改的，rc_forms kind = profile）的時候，第 4 步用引擎畫那一套；沒有就是內建的六題。
//
// 三件一定要守的事（測試都守著）：
//   1. 存的時候**每一次都送整份**（toPayload）。資料庫的規矩是「有送的那一段整段換掉」：
//      學校、學歷、經歷那幾段 2026-12-11 起不再每一次都送（「學經歷」那一頁拿掉了）：沒送的那幾段資料庫不會動。
//      只有資料庫還沒有新函式的時候才照 legacyOut 送，那時候帶 id 的是改那一列、沒帶的是加一列、沒送回來的就是他拿掉的（見 toPayload）。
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
// 2026-12-11：「學經歷」那個分頁拿掉了（Paul 選「整頁拿掉」），學校與工作改成表單編輯器裡的題目。現在是「關於我」，後面一套題目一個分頁。

import * as F from "../../shared/forms.js";
import * as R from "./record.js";

export const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const MAIL = "main@beyondtaiwannpo.com";
// 句子裡的那個信箱變成點得下去的連結（先逃脫再換）。
const mail = text => esc(text).replace(MAIL, `<a href="mailto:${MAIL}">${MAIL}</a>`);

// 第一個分頁是固定的；後面的看這個人有哪幾套題目（tabsOf）。
export const STEPS = ["about"];   // 2026-12-11：「學經歷」那一頁拿掉了（Paul 選的），學校與工作改成表單編輯器裡的題目
// 一套題目只給一種標籤的時候，分頁的名字照標籤（Paul：「a tab that says, speaker questions」）；給好幾種標籤的用那一套自己的名稱。
export const SET_TAB = {
  speaker: ["講者的題目", "Speaker questions"], mentor: ["Mentor 的題目", "Mentor questions"], professor: ["教授的題目", "Professor questions"],
  admission_officer: ["招生官的題目", "Admission officer questions"], mentee: ["Mentee 的題目", "Mentee questions"],
  // 2027-02-14：給每一個人的那一套（for_labels 是 everyone），題目在「表單 → 個人連結」改。
  everyone: ["更多關於你", "More about you"],
};
export const STORY_KEYS = ["highschool", "turning", "hardest", "decision", "wish17", "first_step"];
export const CONTACT_KEYS = ["email", "phone", "linkedin", "ig", "line", "website"];
// 多的三種（2026-12-11 稍晚，Paul：「there's no Facebook… which I'm gonna ask in their personal link」）：「關於我」不畫這三格，
// 只有題目的格子「寫回名單」選了才有；讀與存各走另外一支小函式（2027-03-02-profile-more-contacts.sql）。
// 那一支還沒跑（state.ctV 是 false）的時候，連到這三種的格子當成一般的題目，答案照舊存在故事裡。
export const EXTRA_CONTACTS = ["facebook", "wechat", "whatsapp"];
const ALL_CONTACTS = CONTACT_KEYS.concat(EXTRA_CONTACTS);
// 五個勾：前兩個是同意（BT 可以公開、可以引用），第三個是可以再聯絡，後兩個是他自己舉的手。
export const FLAGS = ["share_profile", "share_story", "contact_ok", "offer_speak", "offer_mentor"];
// 2027-02-07 到 2026-12-11 這一段時間畫面上不問同意（填了就是願意，第一次存三個都送 true）。
// 2026-12-11 稍晚改回用勾的：五個勾是「同意與意願」那一套題目裡的五題，見下面的 flagQs、flagsOut。沒有那幾題的人，五個值照資料庫現在的送回去。
const TEXT_KEYS = ["name_en", "name_zh", "school", "city", "country", "job_title", "job_org", "field", "bio", "nickname", "how_known"];
// 暱稱與「怎麼認識 BT」（2027-03-09，Paul：「昵称, which is like how we call them… And how do you know BT?」）：名單上新的兩格。
// 「關於我」不畫，只有題目的格子「寫回名單」選了才有；讀與存各走另外一支小函式（2027-03-09-profile-photo-nickname.sql 的
// rc_public_profile_about、rc_public_profile_about_save）。那一支還沒跑（state.aboutV 是 false）的時候，連到這兩格的格子當成一般的題目。
export const ABOUT_KEYS = ["nickname", "how_known"];
const PROFILE_KEYS = ["city", "country", "job_title", "job_org", "field", "bio"];
// 2027-02-14（Paul 2026-12-07：「for high school, middle school, university… they can add one, they can delete one」）：
// 國中與高中也是可以加、可以拿掉的一串（middle、high），每一筆是學校的名字與畢業年，存在 rc_profiles.more。
// 大學（education）與以前的工作（career）照舊存在去向那張表。
// 2026-12-11：畫這四串、加一筆拿一筆的程式（ROW_KEYS、nameKey、blankRow）拿掉了。Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目。
// 狀態裡還留著 middle、high、education、career 這四串：資料庫還沒有新函式的時候，legacyRows 與 legacyOut 要讀它們。
const SCHOOL_LISTS = ["middle", "high"];
// 上限跟資料庫同一組數字（rc_public_profile_save、rc_contact_norm、rc_profile_more_norm）。改資料庫就要回來改這裡。
export const LIMITS = { name_zh: 40, name_en: 80, school: 120, city: 80, country: 80, job_title: 120, job_org: 120, field: 120, bio: 600, nickname: 60, how_known: 500,
                        story: 3000, contact: 200, institution: 160, major: 120, title: 120, name: 120, rows: 10 };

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
  "contacts.facebook": ["Facebook", "Facebook"], "contacts.wechat": ["WeChat", "WeChat"], "contacts.whatsapp": ["WhatsApp", "WhatsApp"],
  school: ["高中", "High school"],
  job_title: ["現在的職稱", "Current job title"], job_org: ["現在的公司或單位", "Current organisation"],
  field: ["專長領域", "Field or area of expertise"], bio: ["簡短的自我介紹", "Short bio"],
  nickname: ["暱稱", "Nickname"], how_known: ["怎麼認識 BT", "How you know BT"],
  // 2026-12-11：education.*、middle.*、high.*、career.* 那幾格的名字拿掉了（「學經歷」那一頁拿掉了，Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目）。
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
  s_record: ["我的檔案", "My profile"],   // 2026-12-11：登入的人的第一個分頁（./record.js）
  title: ["感謝您願意成為 BT 的一份子。", "Thank you for being part of BT."],
  s_about: ["關於我", "About me"], s_story: ["你的故事", "Your story"], s_empty: ["你在 BT 的資料", "Your details with BT"], s_consent: ["同意與意願", "Consent"],
  emptyNote: ["現在沒有要請你填的東西。有問題的話寫信到 main@beyondtaiwannpo.com。", "There is nothing for you to fill in right now. If you have a question, write to main@beyondtaiwannpo.com."], s_alumni: ["校友頁", "Alumni page"],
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
  memberNote: ["名字、team、大頭照、時區都在設定頁改。前面幾個分頁的題目寫的不會自動放上團隊頁。",
               "Your name, team, photo and time zone are changed in Settings. What you write in the question tabs does not go on the Team page by itself."],
  memberGo: ["到設定頁", "Open Settings"], memberStory: ["我的故事", "My story"],
  stepsNav: ["檔案的每一頁", "Profile sections"],
  showsH: ["會出現在哪裡：", "Where this shows:"],
  showsAbout: ["你在 BT 的活動分享的話，名字、照片與職稱會出現在那一場的活動頁上。這一頁其他的內容（所在地、自我介紹、聯絡方式）只有 BT 內部看得到。",
               "If you speak at a BT event, your name, photo and title appear on that event's page. Everything else on this page (where you live, your bio, contact details) stays inside BT."],
  showsSpeaker: ["你的答案會跟名字一起，出現在你分享的那一場活動頁上。不想公開的就不要寫。",
                 "Your answers appear with your name on the public page of the event you speak at. Leave out anything you would rather keep private."],
  showsStory: ["你在 BT 的活動分享的話，這幾題的答案會出現在那一場的活動頁上。其他時候只有 BT 內部看得到。",
               "If you speak at a BT event, these answers appear on that event's page. Otherwise only BT's team sees them."],
  saveNext: ["儲存，接著填「{next}」", "Save and continue to {next}"],
  saved: ["存好了。", "Saved."], savedNext: ["存好了。接著是「{next}」。", "Saved. Next: {next}."],
  // 2026-12-11 Paul 給的開頭（原本那段「你好、BT 是誰、為什麼問、要多久、每一頁都有儲存、上次什麼時候存的、你會在哪一場分享」整段換掉）。
  // 2026-12-11 晚上（Paul：「add one more question into about you… are you 18 or more? …we're not collecting your age for anything else. And then their email, which is used to sign in」）。
  mailQ: ["Email", "Email"],
  mailHelp: ["之後用這個 email 登入 BT 網站，請填你自己收得到的。", "You will use this email to sign in to the BT website, so use one you can open yourself."],
  photoLater: ["照片與檔案等你登入之後再放。", "You can add photos and files after you sign in."],
  lockHint: ["先填好「{first}」，按下面的「儲存」，才能填後面的。", "Fill in {first} and save it first. The next part opens after that."],
  keepNote: ["按了儲存，就是同意 Beyond Taiwan 保存你填的這些資料。", "By saving, you agree that Beyond Taiwan may keep what you filled in."],
  parentNote: ["還沒滿 18 歲的話，請先跟爸媽或照顧你的人說一聲再填。", "If you are under 18, please check with a parent or guardian before you fill this in."],
  under18Note: ["還沒勾「滿 18 歲」，所以「同意公開」那幾個勾不會算數，你填的內容只有 BT 內部看得到。", "You have not ticked that you are 18 or older, so the ticks about sharing publicly will not count. Only the BT team will see what you wrote."],
  loginH: ["登入 BT 網站", "Sign in to the BT website"],
  loginLead: ["你的登入用的是 {email}。填完這一頁，按「儲存並登入」就可以進 BT 網站，之後要改答案、看我們最新的活動都在那裡。", "Your sign-in uses {email}. When this page is done, press Save and sign in. You can change your answers and see our latest events there."],
  saveGo: ["儲存並登入", "Save and sign in"], saveOnly: ["只儲存", "Just save"],
  intro1: ["以下是一份簡短的問卷，目的是讓 BT 的成員更認識您。我們越了解您走過的歷程，越能為學生媒合走過相同道路的前輩。",
           "This is a short questionnaire to help the BT team get to know you. The more we know about the path you have taken, the better we can match students with people who have walked the same road."],
  intro3: ["再次感謝您願意花時間填寫此問卷，您的寶貴時間與分享對我們來說意義重大。",
           "Thank you again for taking the time to fill this in. Your time and your story mean a lot to us."],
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
  // 2026-12-11：「學經歷」那一頁的字（國中、高中、大學、以前的工作那四串的標題、提示、加一筆與拿掉的按鈕）拿掉了。
  // Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目，那兩題的字在 shared/forms.js。
  workLead: ["現在在做什麼，以前做過什麼。都可以跳過。", "What you do now and what you did before. All of it is optional."],
  nowH: ["現在", "Now"],
  fieldHint: ["寫一行就好，例如「半導體製程」或「公共衛生政策」。學生有這方面的問題時，BT 會靠這一格找到可以請教的人。",
              "One line is enough, for example “semiconductor process engineering” or “public health policy”. BT uses it to match you with students' questions."],
  bioHint: ["最多 600 個字。", "Up to 600 characters."],
  storyLead: ["這 6 題都可以不寫。不用寫得漂亮，短短幾句老實話就很好。",
              "All six questions are optional. Short, honest answers are better than polished ones."],
  // 2027-02-07：三個同意的勾拿掉之後，換成這一段話。填了就是願意公開；要收回寫信。
  shareNote: ["你在這一頁填的名字、照片、職稱跟故事，BT 可以放在活動頁與講者名單上，也可以引用在貼文與給學生看的材料裡。之後有活動想邀請你，或有學生的問題想請教你，BT 也可能再聯絡你。不想公開的就不要填。之後想收回，寫信到 main@beyondtaiwannpo.com。",
              "What you fill in on this page (name, photo, title, story) may be shown by BT on event pages and speaker lists, and quoted in posts and materials for students. BT may also contact you again to invite you to a later event or pass on a student's question. Leave out anything you would rather keep private. To take something back later, write to main@beyondtaiwannpo.com."],
  offerH: ["你願意的事", "What you are open to"],
  later: ["這些之後都可以改，也可以收回：再打開同一條連結改掉，或寫信到 main@beyondtaiwannpo.com。",
          "You can change or withdraw any of this later: open this same link again, or write to main@beyondtaiwannpo.com."],
  privacyPre: ["BT 怎麼保管資料，寫在", "How BT looks after your data is set out in the "], privacy: ["隱私政策", "Privacy Policy"], privacyPost: ["。", "."],
  back: ["上一步", "Back"], next: ["下一步", "Next"], save: ["儲存", "Save"], saving: ["儲存中…", "Saving…"],
  keep: ["你打的內容會先留在這個瀏覽器視窗裡，重新整理、換到別頁都不會不見。關掉就沒了，按了儲存才算數。",
         "What you type is kept in this browser tab only, so a refresh or switching sections does not lose it. Closing the browser tab clears it. Nothing counts until you press Save."],
  fix: ["有幾格要再看一下，已經標出來了。", "A few boxes need another look. They are marked below."],
  uploadFail: ["檔案沒傳上去，再選一次試試看。一直不行的話，寫信到 main@beyondtaiwannpo.com。", "The file did not upload. Please choose it again. If it keeps failing, write to main@beyondtaiwannpo.com."],
  // 2027-03-09：照片那一格。一天最多換 10 次（rc_public_photo_slot）。
  photoTooMany: ["今天換照片的次數已經到上限了，明天再傳一次就好。", "You have changed your photo too many times today. Please upload it again tomorrow."],
  photoNow: ["名單上現在的照片", "Your current photo on record"], photoNew: ["你剛選的照片", "The photo you just chose"],
  doneH: ["存好了，謝謝你。", "Saved. Thank you."], doneLead: ["BT 現在有的是這些：", "Here is what BT now has:"],
  doneName: ["名字：{v}", "Name: {v}"], doneEdu: ["學校：{n} 所", "Schools: {n}"], doneCareer: ["工作：{n} 筆", "Jobs: {n}"],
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
  accNoEmail: ["想要一個帳號的話，寫信到 main@beyondtaiwannpo.com 告訴我們你的 email，我們就會寄登入的信給你。", "If you would like an account, write to main@beyondtaiwannpo.com with your email and we will send you a sign-in email."],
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
  need_age: ["請選一個。", "Please choose one."],
  need_email: ["請填 email，登入要用。", "Please fill in your email. You will sign in with it."],
  need_name: ["中文名字或英文名字至少填一個。", "Please fill in at least one name, English or Chinese."],
  bad_email: ["email 的格式不對，再看一下。", "That email does not look right. Please check it."],
  too_long: ["「{label}」寫太長了，最多 {n} 個字。", "“{label}” is too long. The limit is {n} characters."],
  too_long_row: ["學校或工作那一題有一格寫太長了。學校跟公司的名稱最多 160 個字，職稱最多 120 個字。",
                 "One of the school or work entries is too long. School and organisation names can be up to 160 characters; job titles up to 120."],
  too_many: ["這條連結過去 1 個小時存了太多次。你打的內容都還在，過 1 個小時再按一次儲存。",
             "This link has been saved too many times in the past hour. Everything you typed is still here. Please press Save again in an hour."],
  too_many_rows: ["學校跟工作各最多 12 筆，拿掉幾筆再存。", "You can list at most 12 schools and 12 jobs. Please remove a few and save again."],
  bad_list: ["學校或工作那一題的格式怪怪的。重新整理再試一次，還是不行就寫信到 main@beyondtaiwannpo.com。",
             "Something is wrong with the school or work entries. Reload and try again. If it keeps happening, write to main@beyondtaiwannpo.com."],
  bad_year: ["年份要填 4 位數的西元年，1950 到 2100 之間。", "Use a four-digit year between 1950 and 2100."],
  row_need_school: ["這一筆少了學校的名字。補上去，或是把這一筆拿掉。", "This entry has no school name. Add one, or remove the entry."],
  row_need_org: ["這一筆少了公司或單位的名字。補上去，或是把這一筆拿掉。", "This entry has no organisation name. Add one, or remove the entry."],
  years_backwards: ["結束的年份不能比開始的早。", "The end year cannot be before the start year."],
  // 2027-03-09：照片沒有寫進名單（傳完太久才存、或那張不是這條連結傳的）。其他的在這之前已經存好了。
  photo_type: ["照片要是 JPG、PNG 或 WebP。", "The photo needs to be a JPG, PNG or WebP."],
  photo_big: ["照片太大了，最多 5 MB。", "That photo is too large. The limit is 5 MB."],
  photo_fail: ["照片沒傳上去，再選一次試試看。", "The photo did not upload. Please choose it again."],
  photo_many: ["今天換照片的次數已經到上限了，明天再傳一次就好。", "You have changed your photo too many times today. Please upload it again tomorrow."],
  bad_photo: ["其他的都存好了，只有照片沒有存進名單。再選一次照片，然後按儲存。",
              "Everything else was saved, but the photo did not reach your record. Please choose the photo again and press Save."],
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
  for (const c of ["photo_type", "photo_big", "photo_fail", "photo_many", "bad_link", "need_name", "bad_email", "too_many_rows", "too_many", "bad_list", "bad_year", "years_backwards", "row_need_school", "row_need_org", "bad_photo", "need_age", "under_18", "need_email", "need_school", "bad_grad_year", "need_agree"]) if (m.includes(c)) return { code: c, field: "" };
  if (m.includes("too_long")) return { code: "too_long", field: "" };
  if (/failed to fetch|networkerror|load failed|network request failed|fetch failed|no_client/i.test(m)) return { code: "network", field: "" };
  return { code: "unknown", field: "" };
}
// 「寫太長了」那一格在畫面上的路徑與上限。對不到的（row、沒帶名字的）回 null。
function longTarget(field) {
  const f = String(field || "");
  if (f === "name" || f === "name_en") return { path: "name_en", key: "name_en", n: LIMITS.name_en };
  if (f === "name_zh") return { path: "name_zh", key: "name_zh", n: LIMITS.name_zh };
  if (["school", "city", "country", "job_title", "job_org", "field", "bio", "nickname", "how_known"].includes(f)) return { path: f, key: f, n: LIMITS[f] };
  if (STORY_KEYS.includes(f)) return { path: "story." + f, key: "story." + f, n: LIMITS.story };
  if (f.startsWith("story.") && STORY_KEYS.includes(f.slice(6))) return { path: f, key: f, n: LIMITS.story };
  if (ALL_CONTACTS.includes(f)) return { path: "contacts." + f, key: "contacts." + f, n: LIMITS.contact };
  if (f.startsWith("contacts.") && ALL_CONTACTS.includes(f.slice(9))) return { path: f, key: f, n: LIMITS.contact };
  // 2026-12-11：education.2.major 這一種路徑不認了（那四串的格子跟著「學經歷」那一頁拿掉了）。學校與工作那兩題寫太長是 too_long:row，講一句整段的。
  return null;
}
// 這個錯誤該放在哪一格底下。回那一格的路徑，沒有對得到的格子回空字串（main.js 就放在最上面）。
export function errorField(err) {
  const e = parseError(err);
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
  return fill((ERR[e.code] || ERR.unknown)[i], { a: thisYear(), b: thisYear() + 7 });
}
const thisYear = () => new Date().getFullYear();

// ── 狀態 ────────────────────────────────────────────────────────────────
const str = v => (v == null ? "" : String(v));
const len = s => [...str(s).trim()].length;   // 照字數算（跟資料庫的 char_length 一樣），不是照 UTF-16 的長度
const clone = o => JSON.parse(JSON.stringify(o));
const obj = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));

export function blank() {
  return Object.assign(obj(TEXT_KEYS, () => ""), {
    story: obj(STORY_KEYS, () => ""), contacts: obj(ALL_CONTACTS, () => ""), education: [], career: [],
  }, obj(FLAGS, () => false), { sets: [], answers: {}, middle: [], high: [], hasMore: false });
}
// 給每一個人的那一套（2027-02-14，for_labels 有 everyone）不算「他有自己的題目」：
// 只有那一套、沒有照標籤來的別套的人，照舊有內建的六題（「你的故事」那一頁）。
const isEveryone = set => ((set && set.for_labels) || []).includes("everyone");
// 2026-12-11 稍晚（Paul：「delete 關於我… retire them completely」）：內建的六題整個退掉了，這裡永遠是 false（留著名字是因為別處還在問）。
export const showsStory = () => false;
// 這個人的檔案有哪幾個分頁：一套題目一個。「關於我」那一頁 2026-12-11 拿掉了（Paul：「Delete that」，名字、聯絡方式這些要問就放進題目裡、寫回名單）。
// 一套題目都沒有、也不是校友或幹部的人，剩一頁說「現在沒有要填的」。
export function tabsOf(state) {
  const own = state && state.rec ? setOrder(state).filter(x => inputsOf(x).some(q => !covered(state).has(q.id))) : setOrder(state);
  const tabs = (state && state.rec ? [{ k: "record" }] : []).concat(own.map(x => ({ k: "set", set: x })))
    .concat(state && state.alumni ? [{ k: "alumni" }] : [])    // 2027-02-10：校友多一頁，排最後（main.js 在登入的校友身上才放 state.alumni）
    .concat(state && state.member ? [{ k: "member" }] : []);   // 2027-02-12：幹部多一頁（main.js 在登入的幹部身上才放 state.member）
  return tabs.length ? tabs : [{ k: state && state.join ? "about" : "empty" }];
}
// 登入的人的「我的檔案」那一頁已經有的題目（名字、聯絡方式、學校、工作…）：問卷那幾頁不再畫第二次，也不擋必填。
// 一題的每一格都寫回名單才算；只有幾格寫回的照舊畫。
export function covered(state) {
  const lk = linkedBoxes(state), out = new Set();
  for (const q of setInputs(state)) if (F.rowLinkOf(q) || lk.filter(l => l.q.id === q.id).length >= F.boxesOf(q).length) out.add(q.id);
  return out;
}
// 登入的人：把名單上的學校、工作、標籤放進狀態（rows 是 rc_public_profile_rows、info 是 rc_my_record）。
// 資料庫少了哪一支存不了就不放，畫面照舊是問卷那幾頁。
export const withRecord = (s, rows, info) => (rows && rows.v && s.ctV && s.aboutV ? Object.assign(s, { rec: R.recFrom(rowsIn(rows), info) }) : s);
export const recDraft = R.recDraft;
// 「同意」那幾個勾在第幾個分頁（導覽要指給他看），沒有就 0。
export const consentAt = s => tabsOf(s).findIndex(x => x.k === "set" && hasFlags(x.set)) + 1;
// 「我的檔案」那一頁的格子讀回狀態，再把同一格名單的題目答案跟著換掉（不然下一頁會拿舊的蓋回來）。不在那一頁就原樣回。
export function readRecord(fields, state) {
  const all = Array.from(fields || []);
  if (!state.rec || !all.some(f => f && f.name === "rec.on")) return state;
  const s = clone(readForm(all, state)); s.rec = R.readRecRows(all, s.rec);
  for (const l of linkedBoxes(s)) if (l.path !== F.PHOTO_LINK.v) boxSet(s, l.q, l.box, pathGet(s, l.path));
  return s;
}
// ── 先填「關於你」，後面的才打開（2026-12-11 深夜）────────────────────────
// Paul：「in order for us to create a login link, they have to fill out the email… So create that order sequence as well」。
// 拿連結的人（state.ask，main.js 放的）：第一個分頁存過、而且有 email（登入用的就是它）之前，後面的分頁點不開（state.open）。
// 名字、email、滿 18 歲了沒都是後台表單編輯器裡的題目（「寫回名單」選 Email、名字；滿 18 歲是代號 over18 的勾選）。
// 題目裡沒有 email 那一格的話登入開不了，所以由固定的一格補問（asksMail）；公開連結沒有人問名字也一樣（asksName）。
// state.join 是公開連結（/profile/?j=…）：存第一頁的時候才建這個人，之後幾頁拿鑰匙接著存（rc_public_join_step）。
export const isLocked = s => !!(s && s.ask && !s.open);
function setOrder(state) {
  const sets = (state && state.sets) || [];
  if (sets.length < 2) return sets;   // 登入的人也是同一個順序，兩邊看到的一樣
  const lk = linkedBoxes(state), has = p => { const l = lk.find(x => p.includes(x.path)); return l && sets.find(x => inputsOf(x).some(q => q.id === l.q.id)); };
  const first = has(["contacts.email"]) || has(["name_zh", "name_en"]) || sets.find(x => isEveryone(x) && !hasFlags(x)) || sets.find(x => !hasFlags(x)) || sets[0];
  return [first].concat(sets.filter(x => x !== first));
}
const asksMail = s => !!(s && s.ask) && !isLinked(s, "contacts.email");
const asksName = s => !!(s && s.join) && !(isLinked(s, "name_zh") || isLinked(s, "name_en"));
// 這幾種分頁只講狀態、給一條路，沒有東西可以存（沒有儲存那一顆，也不會是「接著是哪一頁」的那一頁）。
const READ_ONLY = ["alumni", "member", "empty"];
// ── 同意與意願那五個勾（2026-12-11 稍晚）────────────────────────────────
// Paul：「I need another form that has the consent, which is gonna also be set up to everyone」，五個勾都要（他選「Five tick boxes」）。
// 做法：題目裡「同意勾選」那一種題，代號是 FLAGS 其中一個（share_profile、offer_speak…），那一題就是那個勾。
// 打開時照資料庫現在的值勾（BT 替他取消過的不會自己勾回來），存的時候照畫面上的送。沒有那一題的勾不動（照資料庫現在的值送回去）。
// 起手的那一套「同意與意願」在 2027-03-07-consent-set.sql；題目的字在後台的表單編輯器改，代號不要動。
function flagQs(s) {
  const out = {};
  for (const set of (s && s.sets) || []) for (const q of (set.questions || [])) if (q.type === "consent" && FLAGS.includes(str(q.key)) && !out[q.key]) out[q.key] = { q, set };
  return out;
}
// 「滿 18 歲」那一題：同意勾選、代號 over18（表單編輯器「現成的題目」有一顆）。勾了就是滿了；沒勾當成還沒滿。
export const OVER18 = "over18";
function overQ(s) { for (const set of (s && s.sets) || []) for (const q of (set.questions || [])) if (q.type === "consent" && str(q.key) === OVER18) return { q, set }; return null; }
// 要送的值：true、false，或 undefined（不送，資料庫那一格不動）。
// 不送的兩種：沒有這一題（或被條件藏起來），以及這一題加進來之前他就同意公開了、這次沒動它（原本的同意留著）。
export function over18Out(s) {
  const o = overQ(s); if (!o || setEval(s, o.set).hidden.has(o.q.id)) return undefined;
  if ((s.answers || {})[o.q.id] === "yes") return true;
  return s.over18 == null && (s.share_profile || s.share_story) ? undefined : false;
}
const under18Shown = s => { const fq = flagQs(s); return over18Out(s) === false && ["share_profile", "share_story"].some(k => fq[k] && (s.answers || {})[fq[k].q.id] === "yes"); };
const hasFlags = set => ((set && set.questions) || []).some(q => q.type === "consent" && FLAGS.includes(str(q.key)));
// 這一次要送的五個值。
export function flagsOut(state) {
  const s = state || {}, fq = flagQs(s);
  // 沒勾滿 18 歲的：公開的那兩個勾一律不算（資料庫的觸發器也擋）。
  const kid = over18Out(s) === false;
  return Object.fromEntries(FLAGS.map(k => [k, kid && k.startsWith("share_") ? false : fq[k] ? (!setEval(s, fq[k].set).hidden.has(fq[k].q.id) && (s.answers || {})[fq[k].q.id] === "yes") : s[k] === true]));
}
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
  // 有同意那幾個勾的那一套用它自己的名稱（後面括號裡給後台看的「每個人都有」不印）：它不是「更多關於你」。
  if (hasFlags(tab.set)) return str(tab.set.title).replace(/\s*[（(][^（()）]*[)）]\s*$/, "") || t("s_consent", en);
  return fl.length === 1 && SET_TAB[fl[0]] ? SET_TAB[fl[0]][en ? 1 : 0] : str(tab.set && tab.set.title) || t("s_story", en);
}
// 資料庫回的那一份（rc_public_profile）→ 表單的狀態。五個勾只有資料庫裡真的是 true 才勾。
export function fromServer(d, srvRows, srvCt, srvAbout) {
  const s = blank(), pe = (d && d.person) || {}, pf = (d && d.profile) || {}, st = pf.story || {}, ct = (d && d.contacts) || {};
  s.name_en = str(pe.name_en); s.name_zh = str(pe.name_zh); s.school = str(pe.school);
  for (const k of PROFILE_KEYS) s[k] = str(pf[k]);
  for (const k of STORY_KEYS) s.story[k] = str(st[k]);
  for (const k of CONTACT_KEYS) s.contacts[k] = str(ct[k]);
  // ctV：資料庫有沒有那一支（有才記，沒有就不留這個鍵）。
  if (srvCt && srvCt.v) { s.ctV = true; for (const k of EXTRA_CONTACTS) s.contacts[k] = str((srvCt.contacts || {})[k]); }
  // aboutV（2027-03-09）：資料庫有 rc_public_profile_about 那一支。有才讀暱稱與「怎麼認識 BT」、照片那一格才傳到名單上（photoBox）。
  if (srvAbout && srvAbout.v) { s.aboutV = true; for (const k of ABOUT_KEYS) s[k] = str(srvAbout[k]); }
  for (const k of FLAGS) s[k] = pf[k] === true;
  s.over18 = typeof pf.over18 === "boolean" ? pf.over18 : null;   // 2027-03-14
  // 2027-02-14：國中與高中那兩串。資料庫回 more_v = 2（跑過 2027-02-14 那一支）才畫、才送；還沒跑的資料庫存不了，畫了只會讓人白填。
  // 名單上那一格高中（BT 可能先填好了）不在那一串裡的話，放在第一筆，他看得到、改得了。
  s.hasMore = pf.more_v === 2;
  const rows = v => (Array.isArray(v) ? v : []).slice(0, LIMITS.rows).map(r => ({ name: str(r && r.name), year: str(r && r.year) }));
  s.middle = s.hasMore ? rows((pf.more || {}).middle) : [];
  s.high = s.hasMore ? rows((pf.more || {}).high) : [];
  if (s.hasMore && s.school.trim() && !s.high.some(r => r.name.trim() === s.school.trim())) s.high.unshift({ name: s.school, year: "" });
  s.education = ((d && d.education) || []).map(r => ({ id: str(r.id), institution: str(r.institution), country: str(r.country), title: str(r.title), major: str(r.major), year: str(r.year), enrolled: r.kind === "enrolled" }));
  s.career = ((d && d.career) || []).map(r => ({ id: str(r.id), institution: str(r.institution), title: str(r.title), year: str(r.year) }));
  // 2027-01-26：這一條連結的那一套故事題。答案照題目代號（沒有代號用題目 id）從 story 倒回來，多選倒回陣列。
  // 2027-02-09：資料庫回 sets（他的標籤對到的每一套，連結的那一套排第一）；還沒跑那一支遷移檔的資料庫只回 set，就當成只有那一套。
  const raw = Array.isArray(d && d.sets) ? d.sets : (d && d.set ? [d.set] : []);
  s.sets = raw.filter(x => x && Array.isArray(x.questions) && x.questions.length).map(x => ({
    id: str(x.id), title: str(x.title), intro: str(x.intro), lang: x.lang === "en" ? "en" : "zh", questions: x.questions,
    for_labels: Array.isArray(x.for_labels) ? x.for_labels.map(str) : [] }));
  for (const q of setInputs(s)) s.answers[q.id] = F.fromText(F.normalize(q), str(st[storyKey(q)]));
  // 2026-12-11：「念過的學校」「工作經歷」那兩題的每一筆是名單上的一列。資料庫有 rc_public_profile_rows（rows.v）就照它回的；
  // 還沒跑那一支遷移檔，就從原本那四串（國中、高中、學歷、經歷）排出來，存的時候也走原本的路（見 toPayload）。
  s.rowsV = !!(srvRows && srvRows.v);
  const from = s.rowsV ? rowsIn(srvRows) : legacyRows(s), rq = rowQs(s);
  for (const kind of ROW_KINDS) if (rq[kind]) s.answers[rq[kind].q.id] = rowsToGrid(rq[kind], from[kind], s.rowsV);
  { const fq = flagQs(s); for (const k of Object.keys(fq)) s.answers[fq[k].q.id] = s[k] === true ? "yes" : ""; }
  // 滿 18 歲那一題永遠不是必填：還沒滿的人不勾也要填得下去。
  { const o = overQ(s); if (o) { o.set.questions = o.set.questions.map(q => (q === o.q ? Object.assign({}, q, { required: false }) : q)); s.answers[o.q.id] = s.over18 === true ? "yes" : ""; } }
  return pullLinked(s);
}
// ── 一筆寫成名單上的一列：念過的學校、工作經歷（2026-12-11）──────────────────
// Paul：「whenever they add a school, there's gonna be one row in their people databases… The same applies for work」。
// 題目是表單編輯器裡現成的那兩題（shared/forms.js 的 ROW_PRESETS；哪一格是校名、種類、年份看格子的 config.to，rowLinkOf 讀得出來）。
// 這一頁的做法：畫面上那一題的答案（一筆一排）就是真的那一份。打開時把名單上的列排進去，存的時候照答案排成 schools、work 兩串，
// 交給 rc_public_profile_rows_save（main.js 在原本那一支存完之後叫）。這兩題不存進「他的故事」。
// 同一種題目一份表單只認排前面的那一題。被條件邏輯藏起來的那一題不送（沒送的那一半資料庫一列都不碰）。
const ROW_KINDS = ["schools", "work"];
const sameText = (a, b) => str(a).trim().toLowerCase() === str(b).trim().toLowerCase();
function rowQs(s) {
  const out = {};
  for (const set of (s && s.sets) || []) {
    let hidden = null;
    for (const q of inputsOf(set)) {
      const l = F.rowLinkOf(q); if (!l || out[l.kind]) continue;
      if (!hidden) hidden = setEval(s, set).hidden;
      out[l.kind] = { q, cols: l.cols, hidden: hidden.has(q.id) };
    }
  }
  return out;
}
// 「現在還在念／還在做」（2026-12-11，Paul：「there's supposed to be an option that says this is my current school or this is my current job」）：
// 名單上那一筆有開始年、沒有結束年，就是還在念、還在做（名單本來就這樣認）。打開的時候那一格勾起來（F.NOW），存的時候 F.NOW 寫回去是「沒有結束年」。
// 只在新的那一支函式（rowsV）回的資料上這樣認：舊的那幾段工作只有開始年，全部勾起來是錯的。
const rowsToGrid = (rq, rows, nowOk) => (rows || []).map(o => {
  const a = F.boxesOf(rq.q).map(() => "");
  for (const k of Object.keys(rq.cols)) a[rq.cols[k]] = str(o[k]);
  // 編輯器裡把那個勾關掉了（nowoff）就不勾：畫面上沒有那個勾。
  if (nowOk && "to" in rq.cols && !(F.boxesOf(rq.q)[rq.cols.to] || {}).nowoff && str(o.from).trim() && !str(o.to).trim()) a[rq.cols.to] = F.NOW;
  return a;
});
// 「學校：哪一種」他在表單編輯器自己加的種類（例如研究所）：名單上只收四個代號，記成 other（F.lvCode）。
const gridToRows = (rq, value) => F.gridRows(rq.q, value).map(r => { const o = {}; for (const k of Object.keys(rq.cols)) o[k] = str(r[rq.cols[k]]).trim();
  for (const k of ["from", "to"]) if (o[k] === F.NOW) o[k] = "";
  if ("level" in o) o.level = F.lvCode(o.level);
  return o; }).filter(o => Object.keys(o).some(k => o[k]));
// 資料庫回的那一份整理成每一格都是字串。
function rowsIn(rows) {
  const yr = v => (v == null ? "" : str(v));
  return { schools: (Array.isArray(rows.schools) ? rows.schools : []).map(r => ({ name: str(r && r.name), level: F.SCHOOL_LEVELS.includes(r && r.level) ? r.level : "", from: yr(r && r.from), to: yr(r && r.to) })),
           work: (Array.isArray(rows.work) ? rows.work : []).map(r => ({ org: str(r && r.org), title: str(r && r.title), from: yr(r && r.from), to: yr(r && r.to) })) };
}
// 還沒有新函式的資料庫：從原本那四串排出來（國中、高中各一筆一所，學歷當大學，經歷的年份是開始年）。
function legacyRows(s) {
  const schools = [];
  for (const r of s.middle || []) if (str(r.name).trim()) schools.push({ name: str(r.name).trim(), level: "middle", from: "", to: str(r.year) });
  for (const r of s.high || []) if (str(r.name).trim()) schools.push({ name: str(r.name).trim(), level: "high", from: "", to: str(r.year) });
  for (const r of s.education || []) if (str(r.institution).trim() && !schools.some(x => sameText(x.name, r.institution)))
    schools.push({ name: str(r.institution).trim(), level: "university", from: r.enrolled ? str(r.year) : "", to: r.enrolled ? "" : str(r.year) });
  return { schools, work: (s.career || []).filter(r => str(r.institution).trim() || str(r.title).trim()).map(r => ({ org: str(r.institution).trim(), title: str(r.title).trim(), from: str(r.year), to: "" })) };
}
// 要送給 rc_public_profile_rows_save 的那一份。表單裡沒有這兩種題目（或都被藏起來）就回 null，不用叫。
export function rowsPayload(state) {
  if (state && state.rec) return R.recRows(state.rec);
  const rq = rowQs(state), out = {};
  for (const kind of ROW_KINDS) if (rq[kind] && !rq[kind].hidden) out[kind] = gridToRows(rq[kind], (state.answers || {})[rq[kind].q.id]);
  return Object.keys(out).length ? out : null;
}
// 還沒有新函式的資料庫：同一份答案排回原本那幾段（more 的國中高中、education、career），跟著原本那一支一起存。
// 舊的那幾段每一筆只有一個年份（學校收畢業年，沒有就收入學年；工作收開始年），種類只有國中、高中分得出來，其他都當大學。
// 原本那一筆的主修、學位、國家照校名對回去帶著，不會因為換了畫面就被洗掉。
function legacyOut(s, rp) {
  const out = {}, y = v => (Number(v) >= 2000 ? yearOut(v) : null);   // 舊欄位的下限是 2000，更早的年份送了會整份存不進去
  if (rp.schools) {
    const split = s.hasMore, pre = rp.schools.filter(r => split && (r.level === "middle" || r.level === "high"));
    if (split) out.more = { middle: pre.filter(r => r.level === "middle").map(r => ({ name: r.name, year: r.to || r.from })).filter(r => r.name),
                            high: pre.filter(r => r.level === "high").map(r => ({ name: r.name, year: r.to || r.from })).filter(r => r.name) };
    out.education = rp.schools.filter(r => r.name && !pre.includes(r)).map(r => {
      const old = (s.education || []).find(e => sameText(e.institution, r.name)) || {};
      return Object.assign(old.id ? { id: old.id } : {}, { kind: r.to ? "graduated" : r.from ? "enrolled" : old.enrolled ? "enrolled" : "graduated", institution: r.name,
        major: str(old.major).trim(), title: str(old.title).trim(), year: y(r.to || r.from) }, s.hasMore ? { country: str(old.country).trim() } : {});
    });
  }
  if (rp.work) out.career = rp.work.filter(r => r.org).map(r => {
    const old = (s.career || []).find(c => sameText(c.institution, r.org) && sameText(c.title, r.title)) || {};
    return Object.assign(old.id ? { id: old.id } : {}, { institution: r.org, title: r.title, year: y(r.from) });
  });
  return out;
}
// 這兩題的檢查：一筆有寫東西就要有名字（學校要校名，工作要公司或職稱）、年份要是 1950 到 2100 的四位數、結束年不能比開始年早。
function rowErrors(s, en) {
  const rq = s.rec ? {} : rowQs(s), out = {};
  for (const kind of ROW_KINDS) {
    if (!s.rec && (!rq[kind] || rq[kind].hidden)) continue;
    let code = "";
    for (const r of s.rec ? R.cleanRows(kind, s.rec[kind]) : gridToRows(rq[kind], (s.answers || {})[rq[kind].q.id])) {
      if (kind === "schools" ? !r.name : !(r.org || r.title)) code = code || (kind === "schools" ? "row_need_school" : "row_need_org");
      else if (len(r.name || r.org) > LIMITS.institution || len(r.title) > LIMITS.title) code = code || "too_long:row";
      else if (!yearOk(r.from) || !yearOk(r.to)) code = code || "bad_year";
      else if (r.from && r.to && Number(r.from) > Number(r.to)) code = code || "years_backwards";
    }
    if (code && s.rec) out["rec." + kind] = code;
    else if (code) out["ans." + rq[kind].q.id] = "fx:" + errorText(code, !!en);
  }
  return out;
}
// ── 題目的格子寫回名單（2026-12-11）────────────────────────────────────
// Paul：「Can they like just automatically link to our records?… the Chinese name and the English name, they just automatically update it in the people records」。
// 表單編輯器裡每一格可以選「寫回名單的哪一格」（題目的 config.to、config.extra[i].to，清單在 shared/forms.js 的 PERSON_LINKS）。
// 這一頁的做法：那一格就是名單上那一格的另一個入口。打開時顯示名單上現在的值（pullLinked），他改了就寫進這一頁的狀態（pushLinked），
// 存的時候跟「關於我」的格子走同一條路（toPayload 的 name_zh、contacts…），所以資料庫不用知道哪一題連到哪。
// 同一格名單被兩格連到的話只認排前面的那一格。連到名單的格子不另外存進「他的故事」（真的那一份在名單上，存兩份會對不起來）。
const LINK_OK = new Set(F.PERSON_LINKS.map(l => l.v));
export function linkedBoxes(state) {
  const seen = new Set(), out = [];
  const extra = to => to.startsWith("contacts.") && EXTRA_CONTACTS.includes(to.slice(9));
  // 2027-03-09：暱稱、「怎麼認識 BT」、照片要資料庫有新的那幾支（aboutV）。上傳的格子只能連到照片，照片只能接在上傳的格子（跟 shared/forms.js 的 normalize 同一條）。
  const about = to => ABOUT_KEYS.includes(to) || to === F.PHOTO_LINK.v;
  const fits = (to, b) => (to === F.PHOTO_LINK.v ? F.cellKind(b) === "file" : LINK_OK.has(to) && F.cellKind(b) !== "file");
  const ok = (to, b) => fits(to, b) && (!extra(to) || !!(state && state.ctV)) && (!about(to) || !!(state && state.aboutV));
  for (const q of setInputs(state)) F.boxesOf(q).forEach((b, box) => { if (b.to && ok(b.to, b) && !seen.has(b.to)) { seen.add(b.to); out.push({ q, box, path: b.to }); } });
  return out;
}
// 暱稱與「怎麼認識 BT」要另外存的那一包：只送有題目連過去的那幾格（沒連的不動名單上的值）。資料庫還沒有那一支、或沒有題目連過去就回 null。
export function aboutPayload(state) {
  const s = state || {};
  if (!s.aboutV) return null;
  const ks = ABOUT_KEYS.filter(k => s.rec || isLinked(s, k));
  return ks.length ? Object.assign({}, obj(ks, k => str(s[k]).trim())) : null;
}
// ── 照片那一格（2027-03-09，Paul：「the file that I choose needed to be saved to records as their avatar」）──
// 表單編輯器裡上傳的格子「寫回名單」選了「名單上的照片」（config.to 或 extra[i].to 是 photo）。
// 這一格傳的檔**不進私人的 rc-uploads**，進公開的 people bucket（名單上的照片本來就放那裡），路徑 <名單上這個人的 id>/self-<一次性的號碼>.<副檔名>：
//   1. 選了檔案，先跟資料庫要一個號碼（rc_public_photo_slot，連結有效才給，一個人一天最多 10 個）。
//   2. 用那個號碼傳。storage 的門（rc_photo_slot_ok）看號碼是不是發給這個人的、30 分鐘內、沒用過。**原本的檔名不進路徑。**
//   3. 按儲存，那張的公開網址交給 rc_public_profile_photo，資料庫再驗一次號碼與檔案，才換掉名單上的 photo_url。
// 號碼是一次性的：照片公開之後，看得到網址的人拿同一個號碼傳不了第二張。
// 資料庫還沒有那幾支（aboutV 是 false）：這一格照舊是一般的上傳題（私人的 rc-uploads、答案存進故事），名單上的照片不動。
const PHOTO_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const PHOTO_PATH_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/self-[0-9a-f]{32,64}\.(jpg|jpeg|png|webp)$/;
// 連到照片的那一格：{ q, box }（整題的 box 是 null）。沒有、或資料庫還沒有那幾支就回 null。
export function photoBox(state) {
  if (state && state.join) return null;   // 公開連結還沒有這個人，照片等他登入之後再放
  const l = linkedBoxes(state).find(x => x.path === F.PHOTO_LINK.v);
  return l ? { q: l.q, box: F.isGrid(l.q) ? l.box : null } : null;
}
// 這一次選的檔是不是要傳到名單的照片：那一題、那一格；好幾格的題只認第一筆（跟寫回名單的其他格子一樣）。
export function isPhotoAt(state, qid, box, row) {
  const p = photoBox(state);
  return !!p && String(p.q.id) === String(qid) && (p.box == null ? box == null : Number(box) === p.box && !row);
}
// 傳到 people 的路徑。slot 是 rc_public_photo_slot 回的 { person, nonce }。副檔名照檔案的種類（不認得就照檔名），兩個都對不上回 ""。
export function photoPath(slot, file) {
  const person = str(slot && slot.person), nonce = str(slot && slot.nonce);
  const byName = { jpg: "jpg", jpeg: "jpg", png: "png", webp: "webp" }[str(file && file.name).split(".").pop().toLowerCase()];
  const ext = PHOTO_EXT[str(file && file.type)] || byName || "";
  const p = `${person}/self-${nonce}.${ext}`;
  return ext && PHOTO_PATH_RE.test(p) ? p : "";
}
// 存的時候要寫進名單的那一張：照片那一格現在的值是剛傳好的路徑才回它（沒換照片、或那一題被條件邏輯藏起來就回 ""）。
export function photoAnswer(state) {
  if (state && state.rec && state.rec.photo) return PHOTO_PATH_RE.test(state.rec.photo) ? state.rec.photo : "";
  const p = photoBox(state); if (!p) return "";
  const set = (state.sets || []).find(x => inputsOf(x).some(q => String(q.id) === String(p.q.id)));
  if (set && setEval(state, set).hidden.has(p.q.id)) return "";
  const v = boxGet(state, p.q, p.box == null ? 0 : p.box).trim();
  return PHOTO_PATH_RE.test(v) ? v : "";
}
// 多的那三種聯絡方式要另外存的那一包：只送有題目連過去的那幾種（沒連的不動名單上的值）。沒有就回 null。
export function contactsPayload(state) {
  const s = state || {};
  if (!s.ctV) return null;
  const ks = EXTRA_CONTACTS.filter(k => s.rec || isLinked(s, "contacts." + k));
  return ks.length ? { contacts: obj(ks, k => str((s.contacts || {})[k]).trim()) } : null;
}
export const isLinked = (state, path) => linkedBoxes(state).some(l => l.path === path);
const pathGet = (s, path) => str(path.split(".").reduce((a, k) => (a == null ? "" : a[k]), s));
const boxGet = (s, q, i) => F.isGrid(q) ? str(F.gridRows(q, s.answers[q.id])[0][i]) : F.toText(F.normalize(q), s.answers[q.id]);
function boxSet(s, q, i, val) {
  if (F.isGrid(q)) { const rows = F.gridRows(q, s.answers[q.id]); rows[0][i] = val; s.answers[q.id] = rows; }
  else s.answers[q.id] = F.fromText(F.normalize(q), val);
}
// 名單 → 題目的格子（改的是傳進來的那一份，回同一份）。
// 多的那三種聯絡方式：名單上還是空的、而這一格以前當一般的題目答過（那一支遷移檔還沒跑的時候），就留著他答過的字，下一次存才寫進名單。
// 暱稱與「怎麼認識 BT」同一個規矩（2027-03-09）。照片那一格打開時是空的：名單上存的是網址，不是這一格的路徑，現在的照片另外畫一張小圖（setHTML）。
function pullLinked(s) {
  for (const l of linkedBoxes(s)) {
    const v = l.path === F.PHOTO_LINK.v ? "" : pathGet(s, l.path);
    if (!v && ((l.path.startsWith("contacts.") && EXTRA_CONTACTS.includes(l.path.slice(9))) || ABOUT_KEYS.includes(l.path)) && boxGet(s, l.q, l.box)) continue;
    boxSet(s, l.q, l.box, v);
  }
  return s;
}
// 題目的格子 → 名單那一格（setField 只認得它認得的路徑，回新的一份）。
// only：只寫這幾題（登入的人：畫面上真的有的那幾題。沒畫出來的，名單那一份才是對的）。
function pushLinked(state, only) {
  let s = state;
  for (const l of linkedBoxes(state)) if (!only || only.has(l.q.id)) s = setField(s, l.path, boxGet(s, l.q, l.box).trim());
  return s;
}
// ── 一套故事題（2027-01-26）────────────────────────────────────────────
// 存在 story 裡的鍵：題目代號，沒有代號用題目 id（跟 rc_public_profile_save 同一條規矩）。
export const storyKey = q => str(q && q.key) || str(q && q.id);
// 一套裡收答案的那幾題（排版區塊、換頁不算）。setInputs(s) 是每一套的；給了 set 就只算那一套。
// 2027-03-08 起上傳檔案也算（Paul：「I need every form to be able to do that」）：答案是檔案在私人 bucket 裡的路徑，見下面「上傳檔案」那一段。
const inputsOf = set => ((set && set.questions) || []).filter(q => F.isInput(q) && q.type !== "page");
export const setInputs = (s, set) => (set ? [set] : (s && s.sets) || []).flatMap(inputsOf);
const hasSets = s => !!(s && s.sets && s.sets.length);
// 條件邏輯一套算一套（題目只看得到同一套的別題）。
const setEval = (s, set) => F.evaluate((set && set.questions) || [], s.answers || {});
// 畫面上那一套的答案讀回狀態（引擎的 readValue；格子的名字是 fx-題目 id，readForm 不認得，所以另外讀）。
// 兩套用同一個代號的題目是同一題（資料庫只存一份）：在這一套改了，另一套那一題跟著改，不然存的時候排前面的那一套會把它蓋回去。
export function readSet(root, state) {
  if (!hasSets(state) || !root) return state;
  const s = clone(state), all = setInputs(s), seen = new Set();
  for (const q of all) if (root.querySelector(`[data-fx="${String(q.id).replace(/"/g, "")}"]`)) {
    // 整題上傳的題：畫面上沒有值可讀（引擎的 readValue 回 null），答案是傳完記下來的路徑（putFile），這裡不動。
    if (q.type === "file") continue;
    const v = F.readValue(root, q); seen.add(q.id);
    s.answers[q.id] = v;
    for (const o of all) if (o.id !== q.id && o.type === q.type && storyKey(o) === storyKey(q)) s.answers[o.id] = Array.isArray(v) ? clone(v) : v;
  }
  return pushLinked(s, s.rec ? seen : null);
}
// ── 上傳檔案（2027-03-08，supabase/migrations/2027-03-08-uploads-everywhere.sql）──────────────
// 檔案放在私人的 rc-uploads，路徑是 <那一套>/<這條連結的雜湊>/<題目>-<亂數>.<副檔名>。
// **連結本身是祕密，不能出現在路徑裡**，所以資料夾是它的 sha256（算不回連結）；**也不放原本的檔名**（常常就是本人的全名）。
// 只有 BT 管紀錄的人讀得到，連上傳的人自己都讀不回來。
export const fileQ = (state, qid) => setInputs(state).find(q => String(q.id) === String(qid)) || null;
// 兩套用同一個代號的題目是同一題，資料庫照排前面的那一套收（rc_public_profile_save），所以檔案也傳到排前面那一套、那一題的名下。
export function uploadTarget(state, qid) {
  const me = fileQ(state, qid); if (!me) return null;
  for (const set of (state && state.sets) || []) for (const q of inputsOf(set)) if (q.type === me.type && storyKey(q) === storyKey(me)) return { formId: str(set.id), qid: str(q.id) };
  return null;
}
export function filePath(state, qid, hash, fileName, rand) {
  const t = uploadTarget(state, qid);
  return t && /^[0-9a-f]{64}$/.test(str(hash)) ? F.uploadPath(t.formId, hash, t.qid, fileName, rand) : "";
}
// 連結的 sha256（十六進位）。subtle 是給測試換掉用的；瀏覽器用 crypto.subtle（只有 https 與 localhost 有）。
export async function linkHash(token, subtle) {
  const s = subtle || (typeof crypto !== "undefined" ? crypto.subtle : null);
  if (!s) throw new Error("no_crypto");
  const buf = await s.digest("SHA-256", new TextEncoder().encode(str(token)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
// 傳之前先擋一次大小與種類（資料庫那一端的 bucket 也有上限，這裡是讓他當下就知道）。box 是好幾格的題裡第幾格（整題的傳 null）。
export function fileProblemAt(state, qid, box, file, en) {
  const q = fileQ(state, qid); if (!q) return "";
  return box == null ? F.fileProblem(q, file, !!en) : F.fileProblem({ _n: true, config: F.boxesOf(q)[box] || {} }, file, !!en);
}
// 傳好了：路徑記進答案（好幾格的題放進那一筆那一格），同一個代號的其他題跟著改。回一份新的狀態。
export function putFile(state, qid, row, box, path) {
  const s = clone(state || blank()), q = fileQ(s, qid); if (!q) return s;
  let v = str(path);
  if (box != null) { const rows = F.gridRows(q, (s.answers || {})[q.id]); if (!rows[row]) return s; rows[row][box] = str(path); v = rows; }
  for (const o of setInputs(s)) if (String(o.id) === String(q.id) || (o.type === q.type && storyKey(o) === storyKey(q))) s.answers[o.id] = clone(v);
  return s;
}
// 打字或勾選之後：條件邏輯讓哪幾題藏起來、哪幾題變必填，只動那幾塊的 hidden 與必填記號（不整頁重畫，打到一半的那一格不會失去游標）。
export function refreshSet(root, state, en) {
  if (!hasSets(state) || !root) return;
  for (const n of root.querySelectorAll("[data-under18]")) n.hidden = !under18Shown(state);
  for (const set of state.sets) {
    const e = setEval(state, set);
    for (const it of e.items) {
      const node = root.querySelector(`[data-fx="${String(it.id).replace(/"/g, "")}"]`); if (!node) continue;
      node.hidden = e.hidden.has(it.id);
      const tag = node.querySelector(".fx-req"), req = e.required.has(it.id);
      // 好幾格、格子自己標必填的題：星號在格子上，題目後面不加「必填」（跟 shared/forms.js 的 questionHTML 同一條）。
      if (req && !tag && F.isInput(it) && it.type !== "consent" && !(F.boxNeeds(it).some(Boolean) && F.boxesOf(it).length > 1)) { const l = node.querySelector(".fx-label"); if (l) l.insertAdjacentHTML("beforeend", ` <span class="fx-req">*${en ? "required" : "必填"}</span>`); }
      if (!req && tag) tag.remove();
    }
  }
}
export const ensureFx = doc => F.ensureStyle(doc);
// 改一格。path 是那一格的 name：name_en、contacts.email、story.turning、share_story。
// 不認得的路徑不動（不讓畫面上多出來的格子寫進狀態）。回一份新的狀態，原本那份不改。
// 2026-12-11：education.2.year 這一種（那四串裡的一格）不認了，畫面上沒有那些格子了（Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目）。
export function setField(state, path, value) {
  const s = clone(state), p = String(path || "").split(".");
  if (p.length === 1) {
    if (FLAGS.includes(p[0])) s[p[0]] = value === true;
    else if (TEXT_KEYS.includes(p[0])) s[p[0]] = str(value);
  } else if (p.length === 2 && p[0] === "story" && STORY_KEYS.includes(p[1])) s.story[p[1]] = str(value);
  else if (p.length === 2 && p[0] === "contacts" && ALL_CONTACTS.includes(p[1])) s.contacts[p[1]] = str(value);
  return s;
}
// 把畫面上的格子讀回狀態。fields 是一串像 input 的東西（{ name, type, value, checked }），main.js 丟 form.elements 進來，測試丟普通物件。
// 畫面上一次只有一步的格子，其他步的值留在狀態裡不動。
export function readForm(fields, state) {
  let s = state;
  for (const f of Array.from(fields || [])) {
    if (!f || !f.name || (f.type === "radio" && !f.checked)) continue;
    s = setField(s, f.name, f.type === "checkbox" ? f.checked === true : f.value);
  }
  return s;
}
// 2026-12-11：addRow、removeRow（那四串加一筆、拿掉一筆）拿掉了。Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目，加一筆拿一筆是表單引擎自己的按鈕。

// ── 送出去的那一份 ──────────────────────────────────────────────────────
const yearOut = v => (/^\d{4}$/.test(str(v).trim()) ? Number(str(v).trim()) : null);
// rc_public_profile_save 的 p。**每一次都是整份**：每一段都在、六種聯絡方式都在（空的送空字串）、五個旗標都在。
// 五個旗標照 flagsOut（「同意與意願」那幾題）。第二個參數以前用來算同意，現在不讀了，留著是因為 main.js 還在傳。
export function toPayload(state, pf) {
  const s = state || blank(), tr = v => str(v).trim();
  return Object.assign({
    // 2026-12-11：school、education、career、more 不再每一次都送（「學經歷」那一頁拿掉了，沒送的那幾段資料庫不會動）。
    // 只有一種情況還送：表單裡有「學校」「工作」題、而資料庫還沒有新函式（rowsV 是 false），就照 legacyOut 排回這幾段。
    name_zh: tr(s.name_zh), name_en: tr(s.name_en),
    profile: obj(PROFILE_KEYS, k => tr(s[k])),
    // 內建的六題（有那一頁的人才送）加上每一套的答案；同一個代號照那一套算。
    story: hasSets(s) ? setStory(s) : {},
    contacts: obj(CONTACT_KEYS, k => tr((s.contacts || {})[k])),
    // 2026-12-11 稍晚：五個勾照「同意與意願」那幾題（flagsOut）；沒有那一題的照資料庫現在的值，不會因為存一次就變。
  }, !s.rowsV && rowsPayload(s) ? legacyOut(s, rowsPayload(s)) : {}, flagsOut(s));
}

// 故事題送出去的那一份：每一套的每一題都在（藏起來的送空字串，就是拿掉），多選用換行接起來。
// 兩套用同一個代號的題目只送一次，照排前面的那一套（資料庫也是這樣收）。
function setStory(s) {
  const out = {}, skip = new Set(), lk = linkedBoxes(s);
  for (const set of s.sets) {
    const e = setEval(s, set);
    for (const q of inputsOf(set)) {
      const k = storyKey(q); if (k in out || skip.has(k)) continue;
      if (F.rowLinkOf(q)) { skip.add(k); continue; }   // 一筆一列的題（學校、工作）：存在名單上，不存進故事
      if (q.type === "consent" && (FLAGS.includes(k) || k === OVER18)) { skip.add(k); continue; }   // 同意那五個勾：真的那一份是那五格，不另外存一份（BT 取消之後才不會留著舊的）
      // 連到名單的格子不存進故事：整題的格子都連出去了就連這個鍵都不送（資料庫看到沒送的鍵不動，以前寫過的答案留著）；
      // 只有幾格連出去的，送的是剩下那幾格。
      const mine = lk.filter(l => l.q.id === q.id).map(l => l.box);
      if (mine.length >= F.boxesOf(q).length) { skip.add(k); continue; }
      let v = (s.answers || {})[q.id];
      if (mine.length) v = F.gridRows(q, v).map(r => r.map((x, i) => mine.includes(i) ? "" : x));
      out[k] = e.hidden.has(q.id) ? "" : F.toText(F.normalize(q), v);
    }
  }
  return out;
}

// ── 檢查 ────────────────────────────────────────────────────────────────
export const isEmail = v => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str(v).trim());
const yearOk = v => { const y = str(v).trim(); return y === "" || (/^\d{4}$/.test(y) && Number(y) >= 1950 && Number(y) <= 2100); };
// 一格的路徑在第幾個分頁（從 1 算）。2027-02-09：1 關於我（名字、現在、所在地、介紹、聯絡方式、意願）、2 之後是題目（2026-12-11 以前第 2 頁是「學經歷」，拿掉了）。
// 題目的路徑是 ans.題目 id，要看它在哪一套，所以要傳狀態進來。
export function stepOf(path, state) {
  const p = String(path || "").split(".");
  // 內建的六題那一頁排在每一套題目後面（沒有題目的人就是第 2 頁）。
  if (p[0] === "ans") {
    const id = p.slice(1).join("."), i = tabsOf(state).findIndex(x => x.k === "set" && inputsOf(x.set).some(q => String(q.id) === id));
    return 1 + Math.max(i, 0);
  }
  return 1;
}
// 按儲存前看一遍。回 { ok, errors: { 路徑: 代碼 }, step: 第一個有錯的分頁（都對是 0） }。
// 每一次存都是整份，所以整份都看。給了 step（現在在哪一個分頁）的時候，**別的分頁的題目**先不擋：
// 拿連結的人是一頁一頁往下存的，後面那一套還沒看到的必填題不該擋住前面這一頁。
export function validate(state, step, en) {
  const s = state || blank(), errors = {};
  // 名字只在有題目連到名單上的名字那一格的時候才查（「關於我」拿掉之後，沒有那一題的人改不了名字，擋了他也沒地方填）。
  if (len(s.name_en) === 0 && len(s.name_zh) === 0 && (s.rec || asksName(s) || isLinked(s, "name_en") || isLinked(s, "name_zh"))) errors.name_en = "need_name";
  for (const k of TEXT_KEYS) if (len(s[k]) > LIMITS[k]) errors[k] = "too_long:" + k;
  for (const k of ALL_CONTACTS) if (len(s.contacts[k]) > LIMITS.contact) errors["contacts." + k] = "too_long:contacts." + k;
  if (len(s.contacts.email) > 0 && !isEmail(s.contacts.email)) errors["contacts.email"] = "bad_email";
  if (hasSets(s)) for (const set of s.sets) { const fx = F.validateAll(setEval(s, set), s.answers || {}, !!en, null); for (const id of Object.keys(fx)) errors["ans." + id] = "fx:" + fx[id]; }
  // 登入的人：已經在「我的檔案」那一頁的題目不照題目的規矩擋（必填、格式），那幾格照名單的規矩查。
  if (s.rec) for (const id of covered(s)) delete errors["ans." + id];
  // 2026-12-11：原本那四串（國中、高中、學歷、經歷）畫面上沒有了，不再檢查（查出來他也看不到、改不了）。換成「學校」「工作」那兩題。
  { const re = rowErrors(s, en); for (const k of Object.keys(re)) if (!errors[k]) errors[k] = re[k]; }
  if (s.ask && !str(s.contacts.email).trim()) errors["contacts.email"] = "need_email";
  // 名單那一格搬進題目之後（「關於我」不再畫那一格），它的錯要掛在那一題上，不然他看不到是哪裡不對。
  // 名字至少要一個：中英兩格只要有一格連出去，就掛在那一題。
  const lk = s.rec ? [] : linkedBoxes(s), nameQ = lk.find(l => l.path === "name_en") || lk.find(l => l.path === "name_zh");
  for (const l of lk.concat(nameQ && errors.name_en === "need_name" ? [Object.assign({}, nameQ, { path: "name_en" })] : [])) {
    if (!errors[l.path]) continue;
    if (!errors["ans." + l.q.id]) errors["ans." + l.q.id] = "fx:" + errorText(errors[l.path], !!en);
    delete errors[l.path];
  }
  const kept = step == null ? errors : Object.fromEntries(Object.entries(errors).filter(([p]) => !p.startsWith("ans.") || stepOf(p, s) === Number(step)));
  const steps = Object.keys(kept).map(p => stepOf(p, s)).filter(Boolean).sort((a, b) => a - b);
  return { ok: Object.keys(kept).length === 0, errors: kept, step: steps.length ? steps[0] : 0 };
}

// ── 公開連結（2027-03-13-join-one-page.sql、2027-03-14-link-order-and-age.sql）──────────────────────────────
// 這條連結的題目（rc_public_join_form 回的）→ 一份空白的表單。上傳檔案的題與格子拿掉：還沒有這個人，檔案沒有地方放。
export function joinState(d) {
  const noFile = q => {
    if (q.type === "file") return null;
    const c = clone(q.config || {}), fix = b => { if (b && F.cellKind(b) === "file") delete b.need; };
    fix(c.box); (c.extra || []).forEach(fix);
    const out = Object.assign({}, q, { config: c });
    // 每一格都是上傳的題，整題拿掉。
    return F.isGrid(out) && F.boxesOf(out).every(b => F.cellKind(b) === "file") ? null : out;
  };
  const sets = ((d && d.sets) || []).map(x => Object.assign({}, x, { questions: (x.questions || []).map(noFile).filter(Boolean) }));
  const s = fromServer({ person: {}, profile: { more_v: 2 }, contacts: {}, sets }, { v: 1 }, { v: 1 }, { v: 1 });
  return Object.assign(s, { join: true, ask: true, open: false,
    files: ((d && d.sets) || []).some(x => (x.questions || []).some(q => q.type === "file" || (F.isGrid(q) && F.boxesOf(q).some(b => F.cellKind(b) === "file")))) });
}
// 一次存完的那一包（rc_public_profile_save_all）：四段各是原本那四支的 p，沒有的那一段送 null（不叫）。over18 沒有就不帶。
export function savePayload(s, pf) {
  const o = over18Out(s);
  return Object.assign({ profile: toPayload(s, pf), rows: s.rowsV ? rowsPayload(s) : null, contacts: contactsPayload(s), about: aboutPayload(s) }, o === undefined ? {} : { over18: o });
}
// 送給 rc_public_join_step 的那一包。
export function joinPayload(s, en) {
  const tr = v => str(v).trim(), { over18, ...answers } = savePayload(s);
  return { name_zh: tr(s.name_zh), name_en: tr(s.name_en), email: tr(s.contacts.email), lang: en ? "en" : "zh", over18: over18 === true, answers };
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
// 台灣那一天，印成 2023-10-21。
export function dayText(v) { const d = new Date(v); return !v || isNaN(d) ? "" : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(d); }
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
// store 是給測試換掉用的；每一句都包 try，無痕視窗或擋了網站資料的瀏覽器照樣能填，只是不留。
export const draftKey = token => "bt.pf.draft." + hashToken(token);
const ss = store => store || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
export function draftSave(token, state, step, base, store) {
  try {
    // 題目、校友頁與幹部那一頁的狀態、後面的分頁打開了沒，都不進草稿，每次都照資料庫那一份
    const s = clone(state || blank()); for (const k of ["ask", "join", "open", "files", "over18", "sets", "alumni", "member", "hasMore"]) delete s[k];
    if (s.rec) s.rec = R.recKeep(s.rec);
    if (ss(store)) ss(store).setItem(draftKey(token), JSON.stringify({ state: s, step: Number(step) || 1, base: str(base) }));
  } catch (e) { /* 存不了就算了 */ }
}
export function draftLoad(token, base, store) {
  try {
    const raw = ss(store) && ss(store).getItem(draftKey(token)); if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !d.state || str(d.base) !== str(base)) return null;
    // 用 readForm 那一套白名單把草稿倒回一份乾淨的狀態：儲存空間裡多出來的鍵不會進來。
    const s = blank();
    for (const k of TEXT_KEYS) s[k] = str(d.state[k]);
    for (const k of STORY_KEYS) s.story[k] = str((d.state.story || {})[k]);
    for (const k of ALL_CONTACTS) s.contacts[k] = str((d.state.contacts || {})[k]);
    for (const k of FLAGS) s[k] = d.state[k] === true;
    // 國中與高中那兩串：草稿裡有才用（舊版留下的草稿沒有，main.js 就照資料庫那一份）。資料庫認不認得（hasMore）不從草稿拿。
    for (const list of SCHOOL_LISTS) { if (Array.isArray(d.state[list])) s[list] = d.state[list].slice(0, LIMITS.rows).map(r => ({ name: str(r && r.name), year: str(r && r.year) })); else delete s[list]; }
    s.education = (Array.isArray(d.state.education) ? d.state.education : []).slice(0, LIMITS.rows).map(r => ({ id: str(r && r.id), institution: str(r && r.institution), country: str(r && r.country), title: str(r && r.title), major: str(r && r.major), year: str(r && r.year), enrolled: !!(r && r.enrolled === true) }));
    s.career = (Array.isArray(d.state.career) ? d.state.career : []).slice(0, LIMITS.rows).map(r => ({ id: str(r && r.id), institution: str(r && r.institution), title: str(r && r.title), year: str(r && r.year) }));
    // 一套故事題的答案：只收字、一串字、好幾格的一列一列（main.js 再對回這一條連結現在那一套的題目，對不到的不用）。題目本身不從草稿拿。
    const a = d.state.answers && typeof d.state.answers === "object" ? d.state.answers : {};
    for (const [k, v] of Object.entries(a).slice(0, 200)) if (typeof v === "string" || (Array.isArray(v) && v.every(x => typeof x === "string" || (Array.isArray(x) && x.every(y => typeof y === "string"))))) s.answers[k] = v;   // 好幾格的題是「一筆一列、一列好幾格」（2026-12-11 以前漏收，重新整理那幾格就空了）
    if (d.state.rec && typeof d.state.rec === "object") s.rec = d.state.rec;   // main.js 用 recDraft 一格一格收
    const step = Number(d.step);
    // 有幾個分頁要看這個人有幾套題目，這裡不知道；main.js 載進來的時候再照實際的分頁數收。
    return { state: s, step: step >= 1 && step <= 40 ? Math.floor(step) : 1 };
  } catch (e) { return null; }
}
export function draftClear(token, store) { try { if (ss(store)) ss(store).removeItem(draftKey(token)); } catch (e) { /* 同上 */ } }

// ── 畫面 ────────────────────────────────────────────────────────────────
// 2026-12-11：schoolsDatalistHTML（高中那一格打字時跳出來的全國高中名冊）拿掉了，那一格在「學經歷」那一頁，整頁拿掉了。
export const fieldId = path => "pf-" + String(path).replace(/\./g, "-");
export const countText = (value, max) => `${[...str(value)].length} / ${max}`;
const errLine = (path, code, en) => `<p class="pf-err" id="${fieldId(path)}-e" role="alert"${code ? "" : " hidden"}>${code ? mail(errorText(code, en)) : ""}</p>`;
const describedBy = (path, hasHint, code) => { const ids = [hasHint ? fieldId(path) + "-h" : "", code ? fieldId(path) + "-e" : ""].filter(Boolean).join(" "); return ids ? ` aria-describedby="${ids}"` : ""; };

// 一格文字。o：{ label, hint, type, max, auto, mode, area, rows, counter, lang, required }
function field(path, value, errors, en, o) {
  const id = fieldId(path), code = (errors || {})[path], hint = o.hint || "";
  const common = `id="${id}" name="${esc(path)}" maxlength="${o.max}"${o.auto ? ` autocomplete="${o.auto}"` : ' autocomplete="off"'}${o.mode ? ` inputmode="${o.mode}"` : ""}${o.plain ? ' spellcheck="false" autocapitalize="off" autocorrect="off"' : ""}${o.lang ? ` lang="${o.lang}"` : ""}${o.required ? ' aria-required="true"' : ""}${code ? ' aria-invalid="true"' : ""}${describedBy(path, !!hint || !!o.counter, code)}`;
  const control = o.area
    ? `<textarea ${common} rows="${o.rows || 4}">${esc(value)}</textarea>`
    : `<input type="${o.type || "text"}" ${common} value="${esc(value)}">`;
  const help = hint || o.counter
    ? `<p class="pf-h" id="${id}-h">${hint ? mail(hint) : ""}${o.counter ? `${hint ? " " : ""}<span class="pf-n" id="${id}-c">${esc(countText(value, o.max))}</span>` : ""}</p>` : "";
  return `<div class="pf-f${code ? " pf-bad" : ""}${o.wide ? " pf-wide" : ""}" data-f="${esc(path)}"><label class="pf-l" for="${id}">${esc(o.label)}</label>${help}${control}${errLine(path, code, en)}</div>`;
}
// 這一格已經搬進某一套題目（linkedBoxes）就不在這裡再畫一次：同一格資料只留一個地方填。
const text = (path, state, errors, en, o) => isLinked(state, path) ? "" : field(path, path.split(".").reduce((a, k) => (a == null ? "" : a[k]), state), errors, en, Object.assign({ label: lab(path, en), max: LIMITS[path] }, o || {}));

// 「我的檔案」那一頁的一格：不管題目有沒有問，一律畫。
export const fieldHTML = (path, state, errors, en, o) => field(path, pathGet(state, path), errors, en, Object.assign({ label: lab(path, en), max: LIMITS[path] }, o || {}));

// 一個勾。o：{ title, help }
function tick(path, on, errors, en, o) {
  const id = fieldId(path), code = (errors || {})[path];
  return `<div class="pf-f${code ? " pf-bad" : ""}" data-f="${esc(path)}"><label class="pf-opt" for="${id}"><input type="checkbox" id="${id}" name="${esc(path)}"${on ? " checked" : ""}${o.required ? ' aria-required="true"' : ""}${code ? ' aria-invalid="true"' : ""}${describedBy(path, !!o.help, code)}><span><b>${esc(o.title)}</b>${o.help ? `<span class="pf-oh" id="${id}-h">${esc(o.help)}</span>` : ""}</span></label>${errLine(path, code, en)}</div>`;
}

// 題目裡沒有問的那幾格（第一個分頁最上面）：email（登入要用），公開連結還有名字。題目都問了就什麼都不畫。
function askHTML(s, v) {
  const en = v.en, er = v.errors || {};
  const name = k => field(k, s[k], er, en, { label: lab(k, en), max: LIMITS[k], lang: k === "name_zh" ? "zh-Hant" : "en" });
  const h = `${asksName(s) ? `<div class="pf-grid">${name("name_zh")}${name("name_en")}</div>` : ""}${asksMail(s) ? field("contacts.email", s.contacts.email, er, en, { label: t("mailQ", en), hint: t("mailHelp", en), type: "email", mode: "email", max: LIMITS.contact, auto: "email", plain: true, required: true }) : ""}`;
  return h && `<div class="pf-ask">${h}</div>`;
}
// 每一個分頁最上面那一行：這一頁填的東西會出現在哪裡（Paul：「Even I don't know… what's going to show up where」）。
const showsHTML = (key, en) => `<p class="pf-shows" data-shows="${key}"><b>${esc(t("showsH", en))}</b> ${esc(t(key, en))}</p>`;
// 最上面那一塊：標題與感謝的兩段（2026-12-11 深夜 Paul：登入那一塊拿掉，登入改到最後一頁最下面，見 loginHTML）。
// 登入的人（改自己的那一份）只看標題，最上面那一行 selfBarHTML 已經說他登入了。
function heroHTML(v) {
  const en = v.en, m = v.meta || {};
  return `<header class="pf-hero">
      <p class="pf-eyebrow">Beyond Taiwan</p>
      <h1>${esc(t("title", en))}</h1>
      ${m.self ? "" : `<p>${esc(t("intro1", en))}</p>
      <p class="pf-thanks">${esc(t("intro3", en))}</p>`}
    </header>`;
}

// 2026-12-11：「學經歷」那一頁的畫面（backgroundHTML，還有它用的 rowsHTML、schoolListHTML）拿掉了。
// Paul 選「整頁拿掉」，學校與工作改成表單編輯器裡的題目（shared/forms.js 的 ROW_PRESETS），在那一套題目的分頁裡畫（setHTML）。
// 一套題目的分頁（2027-01-26 的那一套引擎；2027-02-09 起一套一個分頁）。題目是那一套的語言（一套只有一種），所以包一層 lang，讀螢幕的人念得對。
// 給講者的那幾套（for_labels 有 speaker）答案會出現在對外的活動頁（public_event_extras 的 answers），其他的只在 BT 內部。
function setHTML(set, s, v) {
  const e = setEval(s, set), en = v.en;
  // 2027-03-08：上傳檔案的題也畫。v.up 是正在傳的那幾格（整題用題目 id，好幾格的用「題目~第幾筆~第幾格」），v.names 是傳好的檔名（只在這一頁記著，不存）。
  const up = v.up || {}, names = v.names || {};
  // 2027-03-09：照片那一格多一張小圖。v.thumbs 是剛傳好的那幾張（路徑 → 公開網址，只在這一頁記著）；還沒換的時候畫名單上現在那一張。
  const ph = photoBox(s), thumbs = v.thumbs || {}, nowPhoto = str((v.meta || {}).photo_url);
  const photoOpts = it => {
    if (!ph || String(ph.q.id) !== String(it.id)) return {};
    if (ph.box != null) return { thumbMap: thumbs };
    const a = str((s.answers || {})[it.id]);
    return a ? { thumb: thumbs[a] || "", thumbAlt: t("photoNew", en) } : { thumb: nowPhoto, thumbAlt: t("photoNow", en) };
  };
  // 公開連結不收檔案，上傳的格子不畫。整題都不畫的話那一題就不印。
  const hideOf = it => (F.isGrid(it) ? F.boxesOf(it) : [{}]).map((b, i) => (s.join && F.isGrid(it) && F.cellKind(b) === "file" ? i : -1)).filter(i => i >= 0);
  // 登入的人：「我的檔案」已經有的題目不畫；底下一題都沒剩的標題與說明也不畫。
  const cov = s.rec ? covered(s) : null, gone = new Set(cov || []);
  if (cov) e.items.forEach((it, i) => {
    if (F.isInput(it)) return;
    const rest = e.items.slice(i + 1), stop = rest.findIndex(x => x.type === "heading" || x.type === "page");
    if (!rest.slice(0, stop < 0 ? rest.length : stop).some(x => F.isInput(x) && !cov.has(x.id))) gone.add(it.id);
  });
  const items = e.items.filter(it => it.type !== "page" && !gone.has(it.id) && !(F.isInput(it) && hideOf(it).length >= F.boxesOf(it).length)).map(it => {
    const code = (v.errors || {})["ans." + it.id];
    const h = F.questionHTML(it, (s.answers || {})[it.id], Object.assign({ en, err: code ? errorText(code, en) : "", required: e.required.has(it.id),
      uploading: !!up[it.id], fileName: names[it.id] || "", hideBox: hideOf(it), upMap: up, nameMap: names }, photoOpts(it)));
    return e.hidden.has(it.id) ? h.replace(/^<div class="fx-q/, '<div hidden class="fx-q') : h;
  }).join("");
  // 2026-12-11 晚上：一般那一句「只有 BT 內部看得到…」拿掉（Paul：「全部刪掉」）。給講者的那幾套照舊有，那一句講的是答案會公開在活動頁上。
  return `${hasFlags(set) || !(set.for_labels || []).includes("speaker") ? "" : showsHTML("showsSpeaker", en)}
    <p class="pf-lead">${esc(set.intro || t("storyLeadSet", en))}</p>
    <div class="fx-form pf-set" lang="${set.lang === "en" ? "en" : "zh-Hant"}">${items}</div>
    ${hasFlags(set) ? `<p class="pf-note" data-under18${under18Shown(s) ? "" : " hidden"}>${esc(t("under18Note", en))}</p>` : ""}`;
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
const tabHTML = (tab, s, v) => (tab.k === "about" ? "" : tab.k === "record" ? R.recordHTML(s, v) : tab.k === "set" ? setHTML(tab.set, s, v)
  : tab.k === "alumni" ? alumniHTML(s, v) : tab.k === "member" ? memberHTML(s, v) : `<p class="pf-lead">${mail(t("emptyNote", v.en))}</p>`);
// 最後一頁最下面的登入：先存這一頁，再到登入頁（main.js 的 save(true)）。個人連結與公開連結同一塊，email 就是第一頁填的那一個。
function loginHTML(s, v) {
  const en = v.en, d = v.busy ? " disabled" : "";
  return `<section class="pf-acc" aria-labelledby="pf-login-h"><h2 id="pf-login-h">${esc(t("loginH", en))}</h2>
      <p>${esc(t("loginLead", en, { email: str(s.contacts.email).trim() }))}</p>
      <div class="pf-nav pf-accnav"><button type="button" class="btn" data-nav="save-go"${d}>${esc(t(v.busy ? "saving" : "saveGo", en))}</button><button type="button" class="btn ghost" data-nav="save"${d}>${esc(t("saveOnly", en))}</button></div></section>`;
}
// 每一個分頁最下面：之後怎麼改、隱私政策、儲存。
// 拿連結的人一頁一頁往下存（那顆鈕寫著接著是哪一頁，最後一頁是登入那一塊）；登入的人改哪一頁存哪一頁，留在原地。
// 只有一頁的連結：第一次存之前還沒有登入，先畫一般的儲存，存好那一頁再給登入。
function saveBarHTML(s, v, nextLabel) {
  const en = v.en, m = v.meta || {}, login = s.ask && !nextLabel && s.open;
  const label = v.busy ? t("saving", en) : nextLabel ? t("saveNext", en, { next: nextLabel }) : t("save", en);
  return `<div class="pf-save">
      ${s.join && s.files ? `<p class="pf-h">${esc(t("photoLater", en))}</p>` : ""}
      ${s.join ? "" : `<p class="pf-h">${mail(t(m.self ? "laterSelf" : "later", en))}</p>`}
      <p class="pf-h">${s.ask ? `${esc(t("keepNote", en))} ` : ""}${esc(t("privacyPre", en))}<a href="../privacy/" target="_blank" rel="noopener">${esc(t("privacy", en))}</a>${esc(t("privacyPost", en))}${s.ask && !s.open ? ` ${esc(t("parentNote", en))}` : ""}</p>
    </div>
    ${login ? loginHTML(s, v) : `<div class="pf-nav"><button type="button" class="btn" data-nav="save"${v.busy ? " disabled" : ""}>${esc(label)}</button></div>`}`;
}

// 上面那一排分頁：每一顆都可以直接點，現在這一頁標 aria-current。手機上也印名字（看數字不知道哪一頁是哪一頁）。
// 第一頁存好之前，後面的點不開（isLocked）：aria-disabled 而不是 disabled，點了會講為什麼。
export function stepsHTML(step, en, state) {
  const tabs = tabsOf(state), lock = isLocked(state) && tabs.length > 1;
  return `<nav class="pf-tabs" aria-label="${esc(t("stepsNav", en))}"><ol>${tabs.map((tab, i) =>
    `<li><button type="button" data-go="${i + 1}" data-tab="${tab.k}"${i + 1 === step ? ' aria-current="page"' : ""}${lock && i ? ' aria-disabled="true" aria-describedby="pf-lock"' : ""}>${esc(tabLabel(tab, en))}</button></li>`).join("")}</ol>${lock ? `<p class="pf-h" id="pf-lock">${esc(lockText(state, en))}</p>` : ""}</nav>`;
}
export const lockText = (state, en) => t("lockHint", en, { first: tabLabel(tabsOf(state)[0], en) });
// 整張表單（現在這一個分頁）。v：{ step, en, errors, msg, ok, busy, meta: { events, photo_url, expires_at, done_at, now, self } }
export function formHTML(state, view) {
  const v = Object.assign({ step: 1, en: false, errors: {}, msg: "", ok: "", busy: false, meta: {} }, view || {});
  const s = state || blank(), tabs = tabsOf(s), step = isLocked(s) ? 1 : Math.min(Math.max(Number(v.step) || 1, 1), tabs.length), en = v.en;
  const tab = tabs[step - 1], next = !(v.meta && v.meta.self) && tabs[step] && !READ_ONLY.includes(tabs[step].k) ? tabLabel(tabs[step], en) : "";
  const noSave = READ_ONLY.includes(tab.k), ask = s.ask && step === 1 && !noSave;
  return `${s.rec ? R.recHeadHTML(s, v) : `${selfBarHTML(v.meta, en)}
    ${heroHTML(v)}`}
    ${stepsHTML(step, en, s)}
    <div id="pf-msg">${v.msg ? `<div class="warn" role="alert">${mail(v.msg)}</div>` : v.ok ? `<div class="pf-ok" role="status">${esc(v.ok)}</div>` : ""}</div>
    <form id="pf-form" class="pf-card" novalidate>
      ${tab.k === "record" ? "" : `<h2 id="pf-h" tabindex="-1">${esc(tabLabel(tab, en))}</h2>`}
      ${ask ? askHTML(s, v) : ""}${tabHTML(tab, s, v)}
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
// 「儲存並登入」存好之後去哪裡：有一組自己的邀請就帶著它（登入之後接上這一份紀錄），不然到登入頁。
export function accountHref(acc, en) {
  const c = str((acc || {}).code), l = `lang=${en ? "en" : "zh"}`;
  return /^bt-[0-9a-f]{8}$/.test(c) ? `../app/?invite=${c}&${l}` : `../app/?next=profile&${l}`;
}
// 登入了，但拿不到自己的那一條：名單上沒有他（no_record）、他是幹部（not_for_cadre）、或別的原因。沒有表單。
export function noMineHTML(en, code) {
  if (code === "not_for_cadre") return `<div class="warn pf-wrong" role="alert">${esc(t("noMineCadre", en))} <a href="../settings/">${esc(t("settings", en))}</a></div>`;
  return `<div class="warn pf-wrong" role="alert">${mail(t("noMine", en))}</div>`;
}
// 存好之後：存了什麼、連結到哪一天、一顆回去改的按鈕。2027-01-25 起多「你的帳號」那一塊。
export function doneHTML(state, meta, en) {
  const s = state || blank(), m = meta || {}, name = [s.name_zh, s.name_en].map(x => str(x).trim()).filter(Boolean).join(" / ");
  const fo = flagsOut(s), yes = FLAGS.filter(k => fo[k] === true).map(k => CONSENT[k][en ? 1 : 0][0]);
  const until = dateText(m.expires_at, en);
  return `<div class="pf-card pf-done">
      <h1 id="pf-h" tabindex="-1">${esc(t("doneH", en))}</h1>
      ${/* 帳號放最上面：Paul 說這是這條連結最重要的一件事。 */ ""}${accountHTML(m.account, en)}
      <p>${esc(t("doneLead", en))}</p>
      <ul class="pf-sum">
        <li>${esc(t("doneName", en, { v: name }))}</li>
        ${(rp => (rp && rp.schools ? `<li>${esc(t("doneEdu", en, { n: rp.schools.length }))}</li>` : "") + (rp && rp.work ? `<li>${esc(t("doneCareer", en, { n: rp.work.length }))}</li>` : ""))(rowsPayload(s))}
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
  const own = showsStory(s) ? { of: STORY_KEYS.length, n: STORY_KEYS.filter(k => len(s.story[k]) > 0).length } : { of: 0, n: 0 };
  if (!hasSets(s)) return own;
  // 每一套都算；兩套用同一個代號的題目算一題。
  const seen = new Set(), qs = [];
  for (const set of s.sets) { const e = setEval(s, set); for (const q of inputsOf(set)) if (!e.hidden.has(q.id) && !seen.has(storyKey(q)) && !(q.type === "consent" && (FLAGS.includes(storyKey(q)) || storyKey(q) === OVER18))) { seen.add(storyKey(q)); qs.push(q); } }
  return { of: own.of + qs.length, n: own.n + qs.filter(q => len(F.toText(F.normalize(q), (s.answers || {})[q.id])) > 0).length };
}
// 連結不對、過期、被撤銷，或網址上根本沒有 token：一句話加 BT 的信箱，**沒有表單**。
export function wrongLinkHTML(en) { return `<div class="warn pf-wrong" role="alert">${mail(t("wrong", en))} ${esc(t("wrongLogin", en))} <a href="../app/">${esc(t("signIn", en))}</a></div>`; }
// 載不進來（資料庫連不上、沒有網路）：也沒有表單。
export function loadFailHTML(en, offline) { return `<div class="warn" role="alert">${mail(t(offline ? "loadOffline" : "loadFail", en))}</div>`; }
