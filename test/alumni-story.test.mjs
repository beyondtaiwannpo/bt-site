// 校友頁 /alumni/ 與後台的核可（2026-09-11）。設定裡填小卡的地方 2026-12-12 拿掉了（Paul：「we are not using that anymore」），
// 所以這裡守的是：沒有任何入口回得去、以前送來的照舊只有 Co-President 核可得了。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { settingsHTML, saveFailMessage, setLang as settingsLang, staffTeamHTML, staffAccountHTML } from "../settings/src/ui.js";
// 登入後的頁面 2026-10-19 起有中英切換，字典預設英文；這一支斷言的是中文，所以先切成中文。
settingsLang("zh");
import { alumniStoriesHTML, tabsHTML, railHTML, shellHTML, setLang } from "../admin/site/src/ui.js";
// 後台 2026-10-19 起有中英切換，字典預設英文；這一支斷言的是中文，所以先切成中文。
setLang("zh");
import { says } from "../admin/site/src/data.js";

// 2026-12-12：公開校友頁的小卡整個拿掉。每一種帳號的設定都沒有，舊網址 #story 也沒有東西可以開。
test("★ 小卡拿掉了：每一種帳號的設定都沒有，程式裡也沒有任何地方寫那張表", () => {
  for (const l of ["zh", "en"]) {
    settingsLang(l);
    const all = ["alumni", "intern", "student", "connection"].map(role => settingsHTML({ role, email: "a@b.c" }, ""));
    all.push(staffTeamHTML({ role: "cadre" }) + staffAccountHTML({ role: "cadre" }, {}));
    for (const h of all) assert.doesNotMatch(h, /#story|\.\.\/alumni\/|校友頁|[Aa]lumni page|小卡|data-autosave="(story|outcome)"/);
  }
  settingsLang("zh");
  for (const f of ["settings/src/main.js", "settings/src/ui.js", "settings/src/strings.js", "profile/src/staff.js", "profile/src/record.js"])
    assert.doesNotMatch(readFileSync(new URL("../" + f, import.meta.url), "utf8"), /alumni_stories|#story|storyPageHTML|photoAlumni|rc_save_outcome/, f);
});

// ── 校友的設定頁：整條路在中段斷掉（2026-09-11 總審查的 C1 與 I2）──────
//
// 症狀：校友填完故事按「存起來」，看到的是「姓名、學校、年級三個都要填」，
// 故事一個字都沒有被送出。成因是設定頁只有「幹部 / 不是幹部」兩分法，
// 校友掉進學員那一條，而那條路在任何故事程式碼之前就 return。
//
// **375 條測試全綠，因為沒有一條斷言「校友不該看到年級」。**
// 下面這幾條就是那個缺口：它們看的是校友那一份畫面本身。
const ALUM = { role: "alumni", name_zh: "張小睿", name_en: "Rui Chang", email: "a@b.c" };
const STUDENT = { role: "student", name_zh: "小明", email: "a@b.c" };
const CADRE = { role: "cadre", name_zh: "王平", email: "a@b.c" };

test("★ 校友的設定頁不可以出現「年級」與「就讀學校」（那是問高中生的）", () => {
  const h = settingsHTML(ALUM, "");
  assert.equal(/id="grade"/.test(h), false, "校友看到了年級那一格");
  assert.equal(/id="school"/.test(h), false, "校友看到了「就讀學校」那一格");
  assert.equal(/年級/.test(h), false);
  assert.equal(/就讀學校/.test(h), false);
  // 電子報同意是註冊時問高中生的事，校友那一頁沒有。
  assert.equal(/id="nl"/.test(h), false);
});

// 2026-12-12：名字與大頭照搬到 /profile/（每一種帳號同一頁），設定這裡只指路。照片會出現在哪裡，寫在那一頁的照片底下。
test("★ 校友的設定頁不問名字與大頭照；照片會出現在哪裡寫在「我的檔案」", () => {
  const h = settingsHTML(ALUM, "");
  assert.doesNotMatch(h, /id="nzh"|id="nen"|data-act="avatar"|id="pub"/);
  assert.match(h, /href="\.\.\/profile\//);
  const rec = readFileSync(new URL("../profile/src/record.js", import.meta.url), "utf8");
  for (const k of ["photoTeam", "photoIntern"]) assert.match(rec, new RegExp(k), k);
});

// 三分法的另外兩份**一個字都不可以變**。這一條是上面那些改動的安全網。
test("★ 幹部與學員各自的畫面沒有變", () => {
  const c = staffTeamHTML(CADRE) + staffAccountHTML(CADRE, {});   // 2026-12-12 起是 /profile/ 的兩個分頁
  assert.doesNotMatch(c, /id="nzh"|id="nen"/, "名字在「我的檔案」");
  assert.match(c, /所屬 team/);
  // 2027-02-07：公開的勾拿掉了（Paul：「Take away the consent thing」），大頭照那一段直接講會放上公開的團隊頁。
  assert.doesNotMatch(c, /data-act="avatar"/); assert.doesNotMatch(c, /id="pub"|type="checkbox"[^>]*name="public_profile"/);
  assert.match(c, /公開團隊頁/);
  // 2026-11-27：護照那一段（含實習生進度牆那一顆）拿掉了，進度牆在側欄的「護照」底下；故事搬到 #story。
  assert.doesNotMatch(c, /href="\.\.\/intern-passport\/"/, "實習生進度牆那一顆不在設定了");
  assert.doesNotMatch(c, /href="\.\.\/passport\/"/);
  assert.doesNotMatch(c, /data-autosave="story"/);

  const s = settingsHTML(STUDENT, "");
  assert.match(s, /id="school"/); assert.match(s, /id="grade"/); assert.match(s, /id="nl"/);
  assert.equal(/data-act="avatar"/.test(s), false);
  assert.equal(/#story/.test(s), false);
  assert.match(s, /data-act="ask-delete"/);
});

// ⚠ 存檔那條路也要認得三種人，不然畫面對了、按下去還是被擋。
// 這一條的形狀跟 check.sh 那條欄位對帳守門一樣（讀原始碼），理由也一樣：
// 每一句 update 都寫成字面物件，看得懂才守得到。
// 2026-12-12：幹部的 team 與時區兩句搬到 profile/src/staff.js（幹部的設定併進 /profile/）。
test("★ 設定頁寫 profiles 只剩學員的學校年級那一句；幹部的 team 與時區在 /profile/；誰都不在這兩個地方改名字", () => {
  const st = readFileSync(new URL("../profile/src/staff.js", import.meta.url), "utf8").match(/\.from\("profiles"\)\.update\(\{[^}]*\}\)\.eq\("id", X\.api\.uid\)/g) || [];
  assert.equal(st.length, 2); for (const x of st) assert.doesNotMatch(x, /name_zh|name_en|avatar:/, x);
  const src = readFileSync(new URL("../settings/src/main.js", import.meta.url), "utf8")
    .split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
  const sites = src.match(/\.from\("profiles"\)[\s\S]{0,80}?\.update\(\{[\s\S]*?\}\)/g) || [];
  assert.equal(sites.length, 1);
  for (const x of sites) assert.doesNotMatch(x, /name_zh|name_en|avatar:/, x);
  assert.ok(sites.some(x => /school: patch\.school, grade: patch\.grade/.test(x) && !/public_profile/.test(x)));
});

test("★ 存不起來的時候講得出原因", () => {
  assert.match(saveFailMessage(new Error("網路斷了")), /存不起來：網路斷了/);
  assert.match(saveFailMessage({ code: "42501" }), /42501/);
});

// ── 第三把鑰匙：Co-President 在 /admin/ 核可（2026-09-11）─────────────
// 這一頁是「兩把鑰匙」裡的第二把唯一會被按下去的地方。
const ROW = { id: "u1", name: "張 O 睿", school: "高雄中學", city: "Vancouver",
  country: "加拿大", place: "UBC", quote: "現在換我回去講。", note: "第一次接觸 BT 是在高雄。",
  public_story: true, story_approved: false, updated_at: "2026-09-11T02:00:00Z" };

// 核可的是內容不是名字。看不到那段文字就沒辦法判斷能不能用 BT 的名義公開。
test("★ 核可清單上看得到完整內容", () => {
  const h = alumniStoriesHTML([ROW], "", false);
  for (const w of ["張 O 睿", "高雄中學", "Vancouver", "現在換我回去講", "第一次接觸 BT"])
    assert.match(h, new RegExp(w));
});

// 系統沒有生日欄位，「未滿 18 不放」只有人擋得住，而這裡是唯一會被看到的地方。
//
// ⚠ 三條斷言各自錨定**那一件事獨有的後半句**，不是一個籠統的詞。
// 第一版寫的是 /校友/ 與 /BT 的名義|公開/，那兩條是恆真的：
// 前者被 <h2>校友頁</h2> 餵飽、後者被「已經公開 N 人」餵飽 ——
// 三件事整段刪掉，那條測試照樣全綠，而它的名字宣稱守著三件。
// 這跟破壞測試時改到 publicTeamHTML() 那句一模一樣的字面是同一個教訓：
// **錨點要挑這一頁獨有的片段。**
test("★ 核可前要確認的三件事都寫在頁面上", () => {
  const h = alumniStoriesHTML([ROW], "", false);
  assert.doesNotMatch(h, /滿 18 歲/, "2026-11-28 Paul：18 歲那一條拿掉了");
  assert.match(h, /邀請碼可能被轉給別人/);
  assert.match(h, /可以用 BT 的名義公開嗎/);
});

// ⚠ 縣市是空的人，核可了也**不會出現在航線圖上** ——
// public_alumni() 有一句 s.county is not null，理由是「與其讓他半出現，
// 不如整列不回，這樣後台看得到他還沒填縣市」。
// **後台就是這一頁**，所以那句話要在這裡成立，不然兩邊都看不出哪裡不對：
// Co-President 按了核可，那個人安靜地沒出現，沒有任何錯誤訊息。
test("★ 沒填縣市的人看得出來（核可了也不會出現在航線圖上）", () => {
  assert.match(alumniStoriesHTML([{ ...ROW, county: "" }], "", false), /沒填縣市/);
  assert.equal(/沒填縣市/.test(alumniStoriesHTML([{ ...ROW, county: "高雄" }], "", false)), false,
    "填了縣市的人不該掛這顆標籤");
});

test("等核可的排在已經公開的前面", () => {
  const h = alumniStoriesHTML([
    { ...ROW, id: "a", name: "已公開的人", story_approved: true },
    { ...ROW, id: "b", name: "等核可的人", story_approved: false },
  ], "", false);
  assert.ok(h.indexOf("等核可的人") < h.indexOf("已公開的人"), "等核可的沒有排在最上面");
});

// 沒有人勾的時候不要畫一份「還沒有人問過」的名單，那會讓人很想直接核可。
test("★ 一個人都沒勾的時候說清楚下一步在哪", () => {
  const h = alumniStoriesHTML([], "", false);
  assert.match(h, /還沒有人/);
  assert.match(h, /拿掉了，不會再有新的送來/, "填的地方 2026-12-12 拿掉了，不要叫人去設定找");
});

test("★ 校友頁分頁只有 Co-President 看得到", () => {
  assert.match(tabsHTML("stories", true), /data-t="stories"/);
  assert.equal(/data-t="stories"/.test(tabsHTML("forms", false)), false);
});

// 核可完要回得了申請表。少了分頁列就只能重新載入整頁，
// 而 Paul 就是要一個一個按核可的人。
test("★ 校友頁整頁畫得出側欄（核可完回得去資源）", () => {
  // 2026-11-28：Senior 不再是萬能鑰匙，資源庫那一頁要某個 team「改」以上才有；校友故事照舊只看 senior。
  const me = { role: "cadre", board: "president", team: "", name: "王平" };
  const h = shellHTML("", railHTML("site", "stories", { ...me, ws: { "res:Curriculum Team": "edit" } }), alumniStoriesHTML([ROW], "", false));
  assert.match(h, /data-act="tab" data-t="res"/);
  assert.doesNotMatch(shellHTML("", railHTML("site", "stories", me), alumniStoriesHTML([ROW], "", false)), /data-t="res"/, "沒被派進任何 team 的 Co-President 沒有資源庫那一頁");
  assert.match(h, /class="area-tab on" href="#stories"/);
});

// ⚠ touch_updated_at() 是 before update 的 trigger，而核可本身也是一句 update，
// 所以按下核可之後 updated_at 就變成核可時間。
// 「內容最後改過」對**已核可**的人會說謊，而那是人在做安全判斷時看的資訊。
test("★ 已核可的顯示「核可於」，等核可的才顯示「內容最後改過」", () => {
  const waiting = alumniStoriesHTML([{ ...ROW, story_approved: false }], "", false);
  assert.match(waiting, /內容最後改過：2026-09-11/);
  assert.equal(/核可於/.test(waiting), false);

  const done = alumniStoriesHTML([{ ...ROW, story_approved: true,
    updated_at: "2026-09-12T05:00:00Z", approved_at: "2026-09-12T05:00:00Z" }], "", false);
  assert.match(done, /核可於：2026-09-12/);
  assert.equal(/內容最後改過/.test(done), false,
    "核可這個動作自己蓋掉了 updated_at，那一行對已核可的人是假的");
});

// 上面那一行要成立，資料庫那一支就得多回一欄。
test("★ stories_for_review() 回傳的欄位含 approved_at", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/2026-09-19-stories-for-review.sql", import.meta.url), "utf8");
  assert.match(sql, /approved_at timestamptz/);
  assert.match(sql, /s\.approved_at/);
  // 驗收表比對的那一串欄位名也要跟著改，不然畫面少一欄而且不會報錯。
  const want = "id,name,school,county,city,country,place,quote,note," +
               "public_story,story_approved,updated_at,approved_at";
  assert.ok((sql.match(new RegExp(want, "g")) || []).length >= 2,
    "驗收表裡的欄位名清單沒有跟著加 approved_at");
});

// ⚠ profiles 的讀取政策**不涵蓋校友那幾列**（2026-09-13-public-team.sql）。
// 後台直接查 profiles 補名字，對校友永遠是空的 —— 畫面會顯示「（沒有名字）」，
// 而那正是核可時最該看到的東西。名字要在 stories_for_review() 裡就解析好。
// 這條守的是那個決定本身：有人「順手」把查 profiles 那段加回來就會紅。
test("★ loadStories 只呼叫 stories_for_review()，不自己去查 profiles 補名字", () => {
  const src = readFileSync(new URL("../admin/site/src/data.js", import.meta.url), "utf8");
  const m = src.match(/export async function loadStories\(\)[\s\S]*?\n\}/);
  assert.ok(m, "找不到 loadStories()");
  assert.match(m[0], /supabase\.rpc\("stories_for_review"\)/);
  assert.equal(/\.from\(/.test(m[0]), false, "loadStories 又自己去查表了");
});

// 失敗一定要說話，而且要說實話：set_story_approved() 丟得出兩種錯誤碼，
// 兩種都要對得上人看得懂的中文，不然按按鈕的人會往錯的方向找。
test("★ 核可失敗時看得到真正的原因（兩種錯誤碼都翻成中文）", () => {
  assert.match(says(new Error("not_president")), /Co-President/);
  const m = says(new Error("not_alumni_or_cadre"));
  assert.match(m, /不是幹部|不是校友|校友/);
  assert.equal(/not_alumni_or_cadre/.test(m), false, "把資料庫的代碼原封不動丟給人看");
});

// story_approved 由資料庫管。前端送它的話整句會被拒，而且那是在偷轉另一把鑰匙。
test("★ 前端不送 story_approved 與 approved_at", () => {
  const src = readFileSync(new URL("../settings/src/main.js", import.meta.url), "utf8")
    .split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
  assert.equal(/story_approved\s*:/.test(src), false);
  assert.equal(/approved_at\s*:/.test(src), false);
});

// ── 第四步：/alumni/ 先讀資料庫，沒有真人才退回示範資料（2026-09-11）──────
const page = readFileSync(new URL("../alumni/index.html", import.meta.url), "utf8");

// 這一頁是對外頁面，載整包 supabase-js 會讓每個路人多下載一份他用不到的東西。
test("★ /alumni/ 仍然不載 supabase 套件", () => {
  assert.equal(/vendor\/supabase-js/.test(page), false);
  assert.equal(/from "\.\.\/shared\/supabase\.js"/.test(page), false);
});

// 金鑰只有一份。這一頁用動態 import 去拿那支只有常數的小檔。
test("★ 金鑰是 import 來的，不是又寫死一份", () => {
  assert.match(page, /import\("\.\.\/shared\/supabase-config\.js"\)/);
  assert.equal(/sb_publishable_/.test(page), false);
});

// 資料庫空的或連不上的時候，對外頁面不能空著，也不該講內部狀態。
test("★ 讀不到資料庫就退回 community.json", () => {
  assert.match(page, /public_alumni/);
  assert.match(page, /community\.json/);
});
