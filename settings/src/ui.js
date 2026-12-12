// 設定頁的畫面。**esc 是自己的一份**（資料夾之間不互相依賴）。
//
// 這一頁只管帳號的事：語言、學員報名要用的學校年級、公開校友頁的小卡、刪帳號、登出。幹部沒有這一頁，見下面「幹部的兩個分頁」。
// 2026-12-12 起名字、大頭照、聯絡方式、學校、工作都在 /profile/（我的檔案），每一種帳號同一頁。**不要在這裡再問一次**，
// 兩個地方都能改的東西遲早會不一樣。
//
// 2026-10-19 起畫面上的字全部從 ./strings.js 的字典來（T("鍵")），中英兩版並排在那一支裡。
// 這一頁也是中英切換鈕的家（langSwitchHTML，在最上面），其他登入後的頁面跟著這裡選的走。
import { T, lang, setLang } from "./strings.js";
import { labelOf, searchTz } from "./tz-alias.js";
export { T, lang, setLang };
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 年級。**值存在資料庫裡是中文**（高一、高二…），英文只是畫面上的顯示，存的還是這幾個字。
export const GRADES = ["高一", "高二", "高三", "已畢業", "其他"];
export const gradeLabel = g => (GRADES.includes(g) ? T("grade." + g) : g);

// 幹部與學員看到的東西不一樣，但**是同一頁**。
// 分成兩頁的話，「刪除帳號」「改名字」這種兩邊都有的東西就會有兩份。
// BT 的六個 team。**這份清單在 passport/src/ui.js 也有一模一樣的一份**
// （資料夾之間不互相 import，那是這個 repo 的依賴規矩）。
// 兩份漂移的表現是「同一個人在兩個地方屬於不同的 team」——不會報錯，
// 只會讓時間看板的 team 篩選漏掉他。test/teams.test.mjs 逐字比對兩份。
export const TEAMS = ["Curriculum Team", "Mentorship Team", "Marketing Team",
                      "Sponsorship Team", "Internship Team", "Community Relations Team"];

// profiles.team 存的是一串用逗號隔開的 team 名字，例如
// 「Curriculum Team, Marketing Team」。一個人可以在好幾個 team（Paul 2026-09-10）。
//
// **沒有為了這件事開新欄位或跑 migration。** 一個逗號字串在這個規模底下夠用，
// 而多開一欄要動的是：資料表結構、給 anon 的欄位授權、check.sh 的可寫欄位清單、
// 以及每一個讀 team 的地方 —— 換來的好處在三十個人的名單上是零。
//
// **同一份規則在 team/src/ui.js 與 availability/src/ui.js 也各有一份**
// （資料夾之間不互相 import）。test/teams.test.mjs 拿同一張輸入表比對三份。
// 全形逗號與頓號也吃：那是中文輸入法打出來的，而使用者不會知道差別。
export function parseTeams(raw) {
  const out = [];
  for (const part of String(raw || "").split(/[,、;；]/)) {
    const t = part.trim().replace(/\s+/g, " ");
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

export function formatTeams(list) {
  return parseTeams((list || []).join(",")).join(", ");
}

// 所屬 team 從自由文字改成勾選（2026-09-10）。
// 自由文字**篩不動**：有人打「Curriculum」、有人打「Curriculum Team」、
// 有人打小寫，時間看板的 team 篩選就會變成三個只差一個字的選項，
// 看起來像資料壞掉。
//
// ⚠ **本來就存在、但不在清單裡的值要原樣留著，而且是勾起來的。**
// 直接換成固定的六個勾的話，那個人一按儲存，他填的東西就消失了，
// 而他不會發現 —— 畫面上本來就沒有那一格。
//
// 2026-10-24（權限重新設計，Paul 10-23 第 3 題）：team 從此**只是標籤**（時間看板篩選、團隊頁分組），
// 不長出任何權限，所以每個人又自己勾得了任何 team，10-21 那條鎖住 Director 的 trigger 拆掉了。
// 後台的權限看「指派」（/admin/people/ 的工作區那一頁），跟這裡勾什麼無關。
export function teamPickHTML(cur) {
  const picked = parseTeams(cur);
  const extra = picked.filter(t => !TEAMS.includes(t));
  const box = (t, label) => `<label class="check tpick">
    <input type="checkbox" name="team" value="${esc(t)}"${picked.includes(t) ? " checked" : ""}>
    <span>${esc(label)}</span></label>`;
  return `<fieldset class="teams">
    <legend>${T("team.legendMulti")}</legend>
    <div class="tgrid">
      ${TEAMS.map(t => box(t, t.replace(/\s*Team$/i, ""))).join("")}
      ${extra.map(t => box(t, t + T("team.original"))).join("")}
    </div>
    <div class="mini">${T("team.labelNote")}</div>
  </fieldset>`;
}

// 島上的 16 個起飛點。**這 16 個縣市跟 scripts/taiwan/cities.json 是同一組**
// （test/alumni-story.test.mjs 比對的是兩邊排序後的集合，所以守的是
//  「有沒有多一個或少一個」，**不是順序**。下面這個順序是給人看的，
//  由北到南再繞回東部，改順序不會有任何測試變紅）。
// 填錯或填了表上沒有的縣市，那個人只會**安靜地不出現**在航線圖上，
// 所以這裡是選單不是文字框，資料庫那邊還有一條 check constraint。
// 縣市名是資料（存進資料庫、畫在圖上），不翻。
export const COUNTIES = ["台北", "桃園", "新竹", "苗栗", "台中", "彰化", "南投",
                         "雲林", "嘉義", "台南", "高雄", "屏東", "宜蘭", "花蓮",
                         "台東", "基隆"];

// 必填的六格加一句話。**英文是選填的** —— /alumni/ 沒有英文就顯示中文那一份。
const STORY_NEED = [
  ["bt_role", "story.btRole"],
  ["school", "story.school"], ["county", "story.county"], ["city", "story.city"],
  ["country", "story.country"], ["place", "story.place"], ["quote", "story.quote"], ["note", "story.note"],
];

export function storyMissing(story) {
  const s = story || {};
  return STORY_NEED.filter(([k]) => !String(s[k] || "").trim()).map(([, key]) => T(key));
}

// 狀態一句話。**「勾了但還沒核可」跟「已經公開」要看得出差別** ——
// 看不出來的話，那個人會以為自己已經在網站上了。
export function storyStatus(story) {
  const s = story || {};
  // 2027-02-07：沒有勾了，沒公開就是還沒填齊。把還缺哪幾格講出來，不然他不知道差什麼。
  if (!s.public_story) { const miss = storyMissing(s); return T("story.st.private") + (miss.length ? T("m.storyMissing") + miss.join(T("punct.list")) : ""); }
  if (!s.story_approved) return T("story.st.pending");
  return T("story.st.live");
}

// 中英切換（2026-10-19）：兩顆小按鈕，現在的那一顆亮著。字面「中文」「English」刻意不翻。
// main.js 接 data-act="lang"。
export function langSwitchHTML() {
  const b = l => `<button class="lang${lang() === l ? " on" : ""}" data-act="lang" data-lang="${l}" aria-pressed="${lang() === l}">${l === "zh" ? "中文" : "English"}</button>`;
  return `<div class="langrow" role="group" aria-label="${esc(T("lang.label"))}"><span class="langlbl">${T("lang.label")}</span>${b("zh")}${b("en")}</div>`;
}

// ⚠ **這一頁有三種人，不是兩種**（2026-09-11 修）。
// 原本只有 cadre / 不是 cadre 兩分法，校友於是掉進學員那一條，
// 看到的是「你的名字 / 就讀學校 / 年級」—— 那是問高中生的 ——
// 而存檔那條路在任何故事程式碼之前就被「姓名、學校、年級三個都要填」擋住，
// **校友的故事一個字都存不進去**。畫面對不對跟存不存得起來是同一件事的兩半，
// 所以 ui.js 與 main.js 的分法必須一致：幹部 / 校友 / 學員。
// 校友的歡迎卡（2026-11-07）。只給校友；故事還沒填或還沒勾同意才出現；按掉過（profiles.alumni_welcome_dismissed_at 有值）就不再出現。
// 故事一勾同意，卡就自己不見，不用按。
export function showWelcome(me, story) {
  if (!me || me.role !== "alumni") return false;
  if (me.alumni_welcome_dismissed_at) return false;
  return !(story && story.public_story);
}
export function welcomeHTML(me, story) {
  if (!showWelcome(me, story)) return "";
  return `<div class="welcome" role="region" aria-label="${esc(T("w.title"))}">
    <h3>${T("w.title")}</h3>
    <p>${T("w.lede")}</p>
    <ol>
      <li>${T("w.story")}</li>
      <li>${T("w.events")}</li>
      <li>${T("w.contact")}</li>
    </ol>
    <div class="row"><button class="btn ghost sm" data-act="welcome-dismiss">${T("w.dismiss")}</button></div>
  </div>`;
}
// 時區（2026-11-08，Paul：時區從看板搬到設定）。幹部才有：看板、會議信的「你的時區」都讀 profiles.tz。
// 選了就存（不走 autosave 容器，它是自己一個請求）。tz = { edit, q, results, guess }。
// **不給預設值**：猜錯的話他整週的時間會被安靜地畫到別的地方（看板那邊同一句話）。
export function tzHTML(me, tz) {
  const t = Object.assign({ edit: false, q: "", results: [], guess: null }, tz || {});
  const cur = me.tz || "";
  if (!t.edit) {
    return `<h3 class="sec-h">${T("tz.title")}</h3>
    <div class="tzrow"><span>${cur ? T("tz.current", { tz: esc(labelOf(cur)) }) : T("tz.unset")}</span>
      <button class="btn ghost sm" data-act="tz-change">${T(cur ? "tz.change" : "tz.set")}</button></div>
    <p class="sec-note">${T("tz.note")}</p>`;
  }
  return `<h3 class="sec-h">${T("tz.title")}</h3>
    ${t.guess && t.guess !== cur ? `<div class="wnote">${T("tz.guess", { place: esc(labelOf(t.guess)) })}
      <button class="btn sm" data-act="tz-pick" data-tz="${esc(t.guess)}">${T("tz.here")}</button></div>` : ""}
    <label><i>${T("tz.search")}</i>
      <input id="tzq" value="${esc(t.q || "")}" autocomplete="off" autocapitalize="off"
             autocorrect="off" spellcheck="false" placeholder="${esc(T("tz.searchPh"))}"></label>
    <div class="tzlist">${tzListHTML(t.results, t.q)}</div>
    ${cur ? `<div class="row"><button class="btn quiet sm" data-act="tz-cancel">${T("tz.cancel")}</button></div>` : ""}`;
}
export function tzListHTML(results, q) {
  return (results || []).map(r => `<button class="tzitem" data-act="tz-pick" data-tz="${esc(r.tz)}"><b>${esc(r.label)}</b><span>${esc(r.tz)}</span></button>`).join("")
    || (q ? `<div class="empty sm">${T("tz.none", { q: esc(q) })}</div>` : "");
}
export { searchTz, labelOf };

// ── 幹部的兩個分頁（2026-12-12）──
// Paul：「right now it feels like 2 different things… I only need one profile」。幹部的檔案與設定合成 /profile/ 一頁，
// 團隊頁與設定是那一頁的兩個分頁，由 profile/src/staff.js 叫這兩支畫、存。幹部打開 /settings/ 會被帶過去（main.js），只有小卡那一頁（#story）還在這裡。
const storyLinkHTML = href => `<h3 class="sec-h">${T("st.title")}</h3>
    <p class="sec-note">${T("st.cardNote")}</p>
    <div class="row"><a class="btn ghost sm" href="${href}">${T("st.open")}</a></div>`;
export const staffTeamHTML = me => `<div data-autosave="profile" data-id="${esc(me.id || "")}">
    ${teamPickHTML(me.team)}
    <p class="sec-note">${T("av.cadre")}</p>
    <p class="sec-note" data-pub-note>${pubNote(me)}</p>
    <div class="autorow solo">${autosaveHint("profile")}</div>
  </div>`;
export const staffAccountHTML = (me, tz) => `${tzHTML(me, tz)}
    ${storyLinkHTML("../settings/#story")}
    <div class="danger"><p class="sec-note">${T("s.leave")}</p></div>
    <div class="signout-row"><button class="btn ghost" data-act="signout">${T("common.signout")}</button></div>`;

// 這一頁給學員、校友、實習生、BT 的朋友。幹部的在上面那兩支。
export function settingsHTML(me, msg, busy, story, outcomes, tz, founder, mine) {
  const alumni = me.role === "alumni";
  const intern = me.role === "intern";
  const student = !alumni && !intern && !["connection", "cadre"].includes(me.role);
  const v = k => esc(me[k] || "");
  // data-autosave="profile"：學員的學校年級，改了就存進 profiles。刪帳號是不可逆的，所以是按鈕。
  // busy、outcomes、tz、founder、mine 這幾個參數留著不用，呼叫的地方與測試都還傳它們。
  return `<div class="card">
    <h2>${T("s.title")}</h2>
    <div class="sub">${esc(me.email || "")}</div>
    ${msg ? `<div class="wnote big">${esc(msg)}</div>` : ""}
    ${welcomeHTML(me, story)}

    ${langSwitchHTML()}
    ${/* 2026-12-12 Paul：「Everybody's profile should look the same… my detail, Chinese name, English name, and then avatar」那幾格搬到「我的檔案」，
         每一種帳號都是同一頁。這裡只剩跟帳號有關的事。 */ ""}
    <h3 class="sec-h">${T("s.myProfile")}</h3>
    <p class="sec-note">${T("s.profileNote")}</p>
    <div class="row"><a class="btn ghost sm" href="../profile/?lang=${lang()}">${T("s.goProfile")}</a></div>
    ${student ? `<div data-autosave="profile" data-id="${esc(me.id || "")}">
    <h3 class="sec-h">${T("s.applyData")}</h3>
    <p class="sec-note">${T("s.applyNote")}</p>
    <div class="two">
      <label><i>${T("s.school")}</i><input id="school" name="school" list="schools" value="${v("school")}"
        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
        placeholder="${esc(T("s.schoolPh"))}"></label>
      <label><i>${T("s.grade")}</i><select id="grade" name="grade">
        <option value="">${T("s.pick")}</option>
        ${GRADES.map(g => `<option value="${esc(g)}"${me.grade === g ? " selected" : ""}>${esc(gradeLabel(g))}</option>`).join("")}
      </select></label>
    </div>
    <datalist id="schools"></datalist>
    <label class="check">
      <input id="nl" name="newsletter_opt_in" type="checkbox"${me.newsletter_opt_in ? " checked" : ""}>
      <span>${T("s.newsletter")}</span>
    </label>
    <div class="autorow solo">${autosaveHint("profile")}</div>
    </div>` : ""}
    ${alumni ? storyLinkHTML("#story") : ""}
    ${/* 2026-11-27 Paul：設定只留我的資料、語言、大頭照與公開頁、時區。
         創辦人、我的故事、我現在在哪搬到「我的故事」（同一個資料夾的 #story，storyPageHTML，頂欄有一項）。
         護照那一段拿掉（Paul：「there's a passport. I don't need that to be there」）：幹部護照在側欄「我的護照」；
         Internship 的幹部那一顆「實習生進度牆」搬到側欄的「護照」那一行底下（shared/rail.js 的 internwall）。實習生自己的那一段留著，他沒有側欄。 */ ""}
    ${intern ? `<h3 class="sec-h">${T("s.internPassport")}</h3>
    <div class="row"><a class="btn ghost sm" href="../intern-passport/">${T("s.goIntern")}</a></div>` : ""}

    <div class="danger">
      <button class="btn quiet" data-act="ask-delete">${T("s.delete")}</button>
    </div>
    ${/* 2026-11-27 Paul：「click Paul and then goes directly into settings, and then sign out will be like on the bottom of the page」。
         幹部頂欄右上角的名字直接連到這一頁，登出放在這一頁最下面（每一種人都畫，學員、校友、實習生的頂欄照舊也有一顆）。 */ ""}
    <div class="signout-row"><button class="btn ghost" data-act="signout">${T("common.signout")}</button></div>
  </div>`;
}

// 公開校友頁的小卡（/settings/#story）：2026-11-27 到 2026-12-12 叫「我的故事」，在頂欄有一項；現在從設定點進來，想出現在校友頁的人才填。
// 只有幹部與校友（學員沒有故事，main.js 不讓他進這一頁）。
export function storyPageHTML(me, msg, story, outcomes, founder, mine) {
  const fd = founderHTML(founder);
  return `<div class="card">
    <h2>${T("st.title")}</h2>
    <div class="sub">${T("st.pageSub")}</div>
    <p class="sec-note"><a href="${me.role === "cadre" ? "../profile/#settings" : "#"}">${T("st.back")}</a></p>
    ${msg ? `<div class="wnote big">${esc(msg)}</div>` : ""}
    ${fd}
    <div data-autosave="story" data-id="${esc(me.id || "")}">${storyHTML(me, story || startStory(mine), !!fd)}
    <div class="autorow solo">${autosaveHint("story")}</div>
    </div>
    ${outcomesHTML(outcomes)}
    <datalist id="schools"></datalist>
  </div>`;
}

// 誰看得到實習生進度牆（2026-10-24 起看指派）：被派進 intern-passport 工作區的幹部，
// 以及 Co-President 與 Senior Adviser。me.ws 是 my_access() 回的 { 工作區: 等級 }，跟資料庫的 is_internship_team() 同一條規則。
export function internshipStaff(me) {
  return me.role === "cadre" &&
    (me.board_role === "president" || me.board_role === "senior_adviser" || !!((me.ws || {})["intern-passport"]));
}

// 創辦人（2026-11-24，supabase/migrations/2027-01-04-founders.sql）。f 是 my_founder() 回的 { founder, consent }。
// **沒被標成創辦人的人完全看不到這一段**（回空字串），遷移檔還沒跑的時候 f 是 null，也一樣不出現。
// 2027-02-07（Paul 2026-12-02：「Take away the consent thing… take away all the consent. People don't know what that's for.」）：
// 那個「我同意」的勾拿掉了，換成一段話講清楚會放在哪裡。資料庫的 founders.consent 還在：main.js 在本人下一次存資料或換大頭照的時候
// 替他叫 set_founder_consent(true)（那一支只有本人叫得動），所以底下那一行分「已經在了」與「下一次存了就會出現」。
export function founderHTML(f) {
  if (!f || !f.founder) return "";
  return `<h3 class="sec-h">${T("fd.title")}</h3>
    <p class="sec-note" data-fdr-note>${T("fd.note")}</p>`;
}

// 還沒寫過小卡的人：城市、國家、現在念哪裡或在哪裡工作，先用「我的檔案」的那一份填好（rc_my_profile），不用再打一次。
// 只是畫面上先填好，他改了哪一格才存。
export function startStory(m) {
  const p = m || {};
  return { city: p.city || "", country: p.country || "", place: p.job_org || "" };
}

// 團隊頁上印的頭銜（2027-02-07 修）：這一屆**自己的**每一個職位用「 · 」接起來，後面接屆別，跟對外團隊頁同一個接法。
// rows 是 positions 查回來的列（要已經只剩自己的），沒掛 team 的排前面。以前只拿查回來的第一列，
// 而 Co-President 讀得到每一個人的職位，所以他看到的是別人的頭銜（Paul 的設定頁印「Associate, Curriculum Team」）。
// 2026-12-03：團隊頁的 Leadership 那一張拿掉了，President、Senior Adviser、Founder 這幾種職位那一頁不印。
// 所以這裡也不接進去；這一屆只有這幾種職位的人，pubNote() 另外講一句（leadOnly()）。認法跟 team/src/ui.js 的 leadRank() 同一份字。
const LEAD_TITLE = /^\s*((co-)?president|senior adviser|(co-)?founder)\s*$/i;
const isLeadRow = r => LEAD_TITLE.test(String((r && (r.title_en || r.title_zh)) || ""));
export function leadOnly(rows, termId) {
  const mine = (rows || []).filter(r => r && termId && r.term_id === termId);
  return mine.length > 0 && mine.every(isLeadRow);
}
export function myTitle(rows, termId, en) {
  if (!termId) return "";
  const mine = (rows || []).filter(r => r && r.term_id === termId && !isLeadRow(r))
    .sort((a, b) => (a.team ? 1 : 0) - (b.team ? 1 : 0) || String(a.team || "").localeCompare(String(b.team || "")));
  const names = mine.map(r => String((en === false ? (r.title_zh || r.title_en) : (r.title_en || r.title_zh)) || "").trim()).filter(Boolean);
  return names.length ? `${names.join(" · ")} · ${termId}` : "";
}

// 大頭照底下那兩句（頭銜、核可了沒）。存好之後 main.js 只換這一段的字（data-pub-note）。
// public_profile 還不是 true（還沒放大頭照的人）就是空字串。
export function pubNote(me) {
  if (!me.public_profile) return "";
  if (!me.title && me.leadOnly) return T("av.leadOnly");
  return `${me.title ? T("av.titleIs", { title: esc(me.title) }) : T("av.noTitle")}<br>${me.public_approved ? T("av.approved") : T("av.pending")}`;
}

// 「我的故事」。幹部與校友都有，學員沒有（高中生還沒出發）。
//
// 欄位順序**照 /alumni/ 卡片上的順序**：名字、從哪裡、到哪裡、那一句話、介紹。
// 填的時候就看得出成品長什麼樣，不用另外做預覽。
// 「在 BT 做過什麼」（2026-11-16，BT 島）：六選一，跟資料庫的 check constraint 一模一樣
// （supabase/migrations/2026-12-28-alumni-bt-role.sql）。/island/ 用它讓校友走去他以前的那座島。
export const BT_ROLES = ["cadre", "speaker", "mentor", "intern", "ambassador", "student"];

// head = false：「我的故事」那一頁上面已經有同一個大標，這一塊就不再畫一次（上面有創辦人那一塊的時候才畫，分得出兩段）。
export function storyHTML(me, story, head = true) {
  const s = story || {};
  const v = k => esc(s[k] || "");
  return `${head ? `<h3 class="sec-h">${T("st.title")}</h3>` : ""}
    <p class="sec-note">${T("st.lede")}</p>
    <label><i>${T("st.name")}</i><input id="sname" name="display_name" value="${v("display_name")}"
      placeholder="${esc(me.name_zh || me.name_en || "")}">
      </label>
    <p class="sec-note">${T("st.nameNote")}</p>
    <div class="two">
      <label><i>${T("st.btRole")}</i><select id="sbtrole" name="bt_role">
        <option value="">${T("s.pick")}</option>
        ${BT_ROLES.map(r => `<option value="${r}"${s.bt_role === r ? " selected" : ""}>${T("st.btRole." + r)}</option>`).join("")}
      </select></label>
      <label><i>${T("st.btTeam")}</i><select id="sbtteam" name="bt_team">
        <option value="">${T("st.btTeamAny")}</option>
        ${TEAMS.map(tm => `<option${s.bt_team === tm ? " selected" : ""}>${esc(tm)}</option>`).join("")}
      </select></label>
    </div>
    <p class="sec-note">${T("st.btNote")}</p>
    <div class="two">
      <label><i>${T("st.school")}</i><input id="sschool" name="school" list="schools" value="${v("school")}"
        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
        placeholder="${esc(T("s.schoolPh"))}"></label>
      <label><i>${T("st.county")}</i><select id="scounty" name="county">
        <option value="">${T("s.pick")}</option>
        ${COUNTIES.map(c => `<option${s.county === c ? " selected" : ""}>${esc(c)}</option>`).join("")}
      </select></label>
    </div>
    <p class="sec-note">${T("st.countyNote")}</p>
    <div class="two">
      <label><i>${T("st.city")}</i><input id="scity" name="city" value="${v("city")}" placeholder="Vancouver"></label>
      <label><i>${T("st.country")}</i><input id="scountry" name="country" value="${v("country")}" placeholder="${esc(T("st.countryPh"))}"></label>
    </div>
    <label><i>${T("st.place")}</i><input id="splace" name="place" value="${v("place")}" placeholder="UBC"></label>
    <label><i>${T("st.quote")}</i><input id="squote" name="quote" value="${v("quote")}"
      placeholder="${esc(T("st.quotePh"))}"></label>
    <p class="sec-note">${T("st.quoteNote")}</p>
    <label><i>${T("st.note")}</i><input id="snote" name="note" value="${v("note")}"
      placeholder="${esc(T("st.notePh"))}"></label>
    <details class="enfold"><summary>${T("st.en")}</summary>
      <p class="sec-note">${T("st.enNote")}</p>
      <div class="two">
        <label><i>${T("st.schoolEn")}</i><input id="sschoolen" name="school_en" value="${v("school_en")}"></label>
        <label><i>${T("st.countryEn")}</i><input id="scountryen" name="country_en" value="${v("country_en")}"></label>
      </div>
      <label><i>${T("st.quoteEn")}</i><input id="squoteen" name="quote_en" value="${v("quote_en")}"></label>
      <label><i>${T("st.noteEn")}</i><input id="snoteen" name="note_en" value="${v("note_en")}"></label>
    </details>
    ${/* 2027-02-07：「我同意」的勾拿掉了。填齊就是願意公開（main.js 填齊了才送 public_story = true），這一段話講會放在哪裡、怎麼拿下來。 */ ""}
    <p class="sec-note" data-story-public>${T("st.publicNote")}</p>
    <p class="sec-note" data-story-status>${esc(storyStatus(s))}</p>`;
}

// ── 我的去向（2026-11-08，BT Records 計畫 Phase 4）──
// 幹部與校友自己填「現在在哪」。一筆一個 data-autosave="outcome" 容器（data-id 是 rc_outcomes.id），
// 改了哪一格就 rc_save_outcome(那一筆, {那一格}) 存哪一格；「加一筆」先在資料庫建一列空的再畫出來，
// 「刪掉這一筆」是不可逆的，所以留按鈕加 confirm。學員沒有這一區：高中生還沒出發，他的去向由 Mentorship 記。
// 八種狀態與四種可見範圍跟資料庫的 check constraint 一模一樣（supabase/migrations/2026-12-01-records.sql 的 rc_outcomes）。
export const OUTCOME_KINDS = ["applied", "admitted", "enrolled", "transferred", "graduated", "working", "gap", "other"];
export const OUTCOME_VIS = ["private", "internal", "aggregate", "public"];
// 存進去之前把一格的值整理好：year 要是 2000 到 2100 的整數，不然存 null；文字去頭尾空白；選單只收清單裡的值。
export function cleanOutcome(fields) {
  const f = fields || {};
  const out = {};
  if ("kind" in f) out.kind = OUTCOME_KINDS.includes(f.kind) ? f.kind : "other";
  if ("visibility" in f) out.visibility = OUTCOME_VIS.includes(f.visibility) ? f.visibility : "internal";
  for (const k of ["institution", "country", "major", "note"]) if (k in f) out[k] = String(f[k] || "").trim();
  if ("year" in f) {
    const y = parseInt(String(f.year || "").trim(), 10);
    out.year = Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null;
  }
  return out;
}
export function outcomeRowHTML(o) {
  const v = k => esc(o[k] == null ? "" : o[k]);
  const sel = (name, list, cur, pre) => `<select name="${name}">${list.map(x => `<option value="${esc(x)}"${cur === x ? " selected" : ""}>${esc(T(pre + x))}</option>`).join("")}</select>`;
  return `<div class="outcome" data-autosave="outcome" data-id="${v("id")}">
    <div class="two">
      <label><i>${T("o.kind")}</i>${sel("kind", OUTCOME_KINDS, o.kind || "enrolled", "okind.")}</label>
      <label><i>${T("o.year")}</i><input name="year" type="number" inputmode="numeric" min="2000" max="2100" value="${v("year")}" placeholder="${esc(String(new Date().getFullYear()))}"></label>
    </div>
    <div class="two">
      <label><i>${T("o.institution")}</i><input name="institution" maxlength="120" value="${v("institution")}" placeholder="UBC"></label>
      <label><i>${T("o.country")}</i><input name="country" maxlength="60" value="${v("country")}" placeholder="Canada"></label>
    </div>
    <div class="two">
      <label><i>${T("o.major")}</i><input name="major" maxlength="80" value="${v("major")}" placeholder="Economics"></label>
      <label><i>${T("o.visibility")}</i>${sel("visibility", OUTCOME_VIS, o.visibility || "internal", "ovis.")}</label>
    </div>
    <label><i>${T("o.note")}</i><input name="note" maxlength="300" value="${v("note")}"></label>
    ${o.source && o.source !== "self" ? `<p class="mini">${T("o.byOthers")}</p>` : ""}
    <div class="autorow">${autosaveHint("outcome")}<span class="sp"></span><button class="btn quiet" data-act="outcome-del" data-id="${v("id")}">${T("o.remove")}</button></div>
  </div>`;
}
// 2026-12-12：學校與工作改在「我的檔案」填，這裡不再加新的。
// 只剩那一頁放不下的：申請過、錄取、gap year、其他這幾種，還有他自己設成「只有我看得到」或「可以連名字公開」的。
// 這幾筆拿掉的話，他就收不回自己設過的公開，也刪不掉自己寫的，所以有才畫，沒有整塊不見。
export const oldOutcomes = list => (Array.isArray(list) ? list : []).filter(o => ["applied", "admitted", "gap", "other"].includes(o.kind) || ["private", "public"].includes(o.visibility));
export function outcomesHTML(outcomes) {
  const list = oldOutcomes(outcomes);
  if (!list.length) return "";
  return `<h3 class="sec-h">${T("o.title")}</h3>
    <p class="sec-note">${T("o.lede")}</p>
    <div data-outcomes>${list.map(outcomeRowHTML).join("")}</div>`;
}

// 刪除帳號的確認。**打字確認，不是按兩次。**
// 按兩次擋不住誤按，因為誤按的人第二次也會按。
// 打「刪除」或「delete」都算（2026-10-19 英文版加的，中文那條不變）。
export const DELETE_WORDS = ["刪除", "delete"];
export const typedDelete = v => DELETE_WORDS.includes(String(v || "").trim().toLowerCase());
export function deleteHTML(msg, busy) {
  return `<div class="card">
    <h2>${T("del.title")}</h2>
    <div class="sub">${T("del.sub")}</div>
    ${msg ? `<div class="wnote big">${esc(msg)}</div>` : ""}
    <div class="wnote big">${T("del.what")}</div>
    <p class="sec-note">${T("del.mail")}</p>
    <label><i>${T("del.type")}</i><input id="dc" autocomplete="off"
      autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${esc(T("del.typePh"))}"></label>
    <div class="row">
      <button class="btn" data-act="do-delete" ${busy ? "disabled" : ""}>${busy ? T("del.deleting") : T("del.do")}</button>
      <button class="btn quiet" data-act="back">${T("del.no")}</button>
    </div>
  </div>`;
}

// 存檔失敗的那一句話。**要說得出是哪一半沒存到。**
//
// 「我的資料」與「我的故事」是兩張表、兩句話。前一句成功、後一句失敗的時候，
// 只說「存不起來」是假的：他會以為整頁都沒存到，於是把已經存好的東西再改一次，
// 而真正失敗的那一半他完全不知道。
const SAYS = [
];
export function saveFailMessage(profileSaved, err) {
  let why = (err && (err.message || err.code)) || String(err || "");
  for (const [code, key] of SAYS) if (why.includes(code)) { why = T(key); break; }
  return profileSaved ? T("sf.half", { why }) : T("err.save", { why });
}

export function downHTML() {
  return `<div class="card">
    <h2>${T("down.title")}</h2>
    <div class="wnote big" style="margin-top:16px">${T("down.lede")}</div>
    <div class="row"><button class="btn ghost" data-act="retry">${T("common.retry")}</button></div>
  </div>`;
}

// toast（2026-11-06 自動儲存）：畫面底下一小條字，掛在 <body> 上不在 #bt-root 裡，所以重畫不會洗掉它。
// 自動存的結果走這裡而不是卡片最上面那條 wnote：那條要 render() 才看得到，
// 而自動存的時候**不重畫**（使用者可能還在打字，重畫會把他的游標與剛打的字洗掉）。
// 跟 passport/src/main.js 的 toast 同一個形狀，CSS 在 index.html 的 .toast。
let toastT;
export function toast(msg) {
  if (typeof document === "undefined") return;
  document.querySelectorAll(".toast").forEach(n => n.remove());
  const d = document.createElement("div");
  d.className = "toast"; d.textContent = msg; d.setAttribute("role", "status");
  document.body.appendChild(d);
  clearTimeout(toastT);
  toastT = setTimeout(() => d.remove(), 4000);
}

// ── 自動儲存（2026-11-06，Paul：「希望每一格都像 Workspaces 那一頁一樣，改了就存」）。四份一模一樣（測試逐字比對）。 ──
// 規矩：打字的欄位（text、textarea）停 800 毫秒或離開欄位就存；選的（select、checkbox、radio、date）改了馬上存。
// 存的時候左下角照樣是 toast（存好了／存不起來），欄位旁邊多一個小字「存檔中…／存好了」。
// 存失敗**不重畫**，剛打的字留在格子裡，再改一下就會再存一次。
// 還留著按鈕的只有會「送出去、丟東西、花錢」的動作：上架與下架、標成可以用、移出成員、結束這一屆、刪掉、寄邀請、排會議、上傳。
//
// 怎麼接（每一個表單三步）：
//   1. ui.js：表單的容器加 data-autosave="<act>"（加 data-id 之類的辨識），欄位要有 name；拿掉「存起來」那顆鈕，
//      放 <span class="autosave" data-for="<act>"></span>（autosaveHint()）。平常是空的（2026-12-06 Paul：「remove all saves as you change it」），存的時候才有字。
//   2. main.js：boot 時 UI.bindAutosave(root(), onAutosave) 一次；onAutosave(act, box, field) 讀 UI.formValues(box) 去存。
//   3. 存的時候 UI.autosaveState(box, "saving") → 成功 "saved" 加 toast → 失敗 "failed" 加錯誤 toast，**不 render()**。
export function debounce(fn, ms) {
  let t = null;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); };
  d.flush = (...a) => { clearTimeout(t); t = null; fn(...a); };
  d.cancel = () => { clearTimeout(t); t = null; };
  return d;
}
export const AUTOSAVE_MS = 800;
// 打字的欄位（2026-10-28 Paul：「我要打完一句才存，現在是邊打邊存」）：離開那一格就存，或停手 4 秒才存。
// 勾選、選單這種按了就算數的還是馬上存（flush）。
export const TYPED_MS = 4000;
// 這一格要怎麼存："now"（選的）、"typed"（打字的）、null（不在 data-autosave 容器裡、或標了 data-noauto）。
export function saveMode(el) {
  if (!el || !el.closest || !el.closest("[data-autosave]")) return null;
  if (el.dataset && el.dataset.noauto) return null;
  const tag = String(el.tagName || "").toUpperCase(), type = String(el.type || "").toLowerCase();
  if (tag === "SELECT") return "now";
  if (tag === "TEXTAREA") return "typed";
  if (tag !== "INPUT") return null;
  if (["checkbox", "radio", "date", "time", "datetime-local", "month", "week", "color", "range", "number"].includes(type)) return "now";
  if (["button", "submit", "file", "hidden", "reset", "image"].includes(type)) return null;
  return "typed";
}
// 記每一格最後存成功的值，一樣就不再送一次（離開欄位又停 800 毫秒會觸發兩次）。
export function dirtyTracker() {
  const last = new Map();
  return {
    changed: (key, value) => !last.has(key) || last.get(key) !== value,
    mark: (key, value) => { last.set(key, value); },
    forget: key => { last.delete(key); },
  };
}
// 容器裡每一格讀成 { name: value }：文字去頭尾空白、checkbox 是布林、radio 取選到的、沒有 name 的不讀。
export function formValues(box) {
  const out = {};
  for (const f of box.querySelectorAll("input, select, textarea")) {
    const name = f.name || (f.dataset && f.dataset.name) || "";
    if (!name) continue;
    const type = String(f.type || "").toLowerCase();
    if (type === "checkbox") out[name] = !!f.checked;
    else if (type === "radio") { if (f.checked) out[name] = f.value; else if (!(name in out)) out[name] = out[name]; }
    else out[name] = typeof f.value === "string" ? f.value.trim() : f.value;
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}
export function autosaveHint(act, extra) { return `<span class="autosave" data-for="${esc(act)}"${extra ? ` ${extra}` : ""}></span>`; }
// 欄位旁邊那個小字：saving → 「存檔中…」、saved → 「存好了」（兩秒後清空）、failed → 「沒存進去…」。
export function autosaveState(box, state) {
  if (!box || !box.querySelector) return;
  const el = box.querySelector(".autosave");
  if (!el) return;
  clearTimeout(el._t);
  el.classList.remove("saving", "saved", "failed");
  if (state === "saving") { el.classList.add("saving"); el.textContent = T("auto.saving"); }
  else if (state === "saved") { el.classList.add("saved"); el.textContent = T("auto.saved"); el._t = setTimeout(() => { el.classList.remove("saved"); el.textContent = ""; }, 2000); }
  else if (state === "failed") { el.classList.add("failed"); el.textContent = T("auto.failed"); }
  else el.textContent = "";
}
// 掛一次在 #bt-root 上（它不會被換掉，裡面的 innerHTML 才會）。onSave(act, box, field) 回 Promise。
// 同一個容器一次只跑一個存檔；跑的時候又改了，跑完再存一次（不丟掉後面那一次改動）。
export function bindAutosave(root, onSave) {
  if (!root || typeof document === "undefined" || root.dataset.autosave === "1") return;
  root.dataset.autosave = "1";
  // waiting：打了字、還在等那 4 秒的那一格。again：存的途中又改了的格子，跑完照順序一格一格補存。
  const timers = new Map(), running = new Map(), again = new Map(), waiting = new Map();
  const run = async (box, field) => {
    if (waiting.get(box) === field) waiting.delete(box);
    const act = box.dataset.autosave;
    if (running.get(box)) { const q = again.get(box) || []; if (!q.includes(field)) q.push(field); again.set(box, q); return; }
    running.set(box, true);
    try { await onSave(act, box, field); }
    finally {
      running.delete(box);
      const q = again.get(box);
      if (q && q.length) { const f = q.shift(); if (!q.length) again.delete(box); run(box, f); }
    }
  };
  const schedule = (field, now) => {
    const box = field.closest("[data-autosave]");
    if (!box || box === root) return;   // 不在任何存檔框裡（例如找名字的搜尋框）就不存；root 自己也掛著 data-autosave="1"
    let d = timers.get(box);
    if (!d) { d = debounce(f => run(box, f), TYPED_MS); timers.set(box, d); }
    if (!now) { waiting.set(box, field); d(field); return; }
    // 2026-10-28：同一個框裡另一格打的字還在等 4 秒，這時候選了下拉，先把打的那一格存掉，不然那幾個字會被下拉蓋過去。
    const w = waiting.get(box);
    if (w && w !== field) { waiting.delete(box); d.flush(w); run(box, field); }
    else d.flush(field);
  };
  // 打的字還在等、或還在存，人就要離開這一頁（點側欄去別頁、關分頁）：先送出去，再讓瀏覽器問一句「確定要離開嗎」。
  const flushAll = () => { for (const [box, f] of [...waiting]) { waiting.delete(box); const d = timers.get(box); if (d) d.flush(f); } };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });
  window.addEventListener("beforeunload", e => {
    const busy = waiting.size > 0 || running.size > 0;
    flushAll();
    if (busy) { e.preventDefault(); e.returnValue = ""; }
  });
  root.addEventListener("input", e => { const m = saveMode(e.target); if (m === "typed") schedule(e.target, false); });
  root.addEventListener("change", e => { const m = saveMode(e.target); if (m === "now") schedule(e.target, true); else if (m === "typed") schedule(e.target, true); });
  root.addEventListener("focusout", e => { const m = saveMode(e.target); if (m === "typed") { const box = e.target.closest("[data-autosave]"); const d = timers.get(box); if (d && waiting.get(box) === e.target) { waiting.delete(box); d.flush(e.target); } } });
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
