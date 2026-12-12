// 「我的故事」（2026-09-11）。幹部與校友填，Co-President 核可，出現在 /alumni/ 上。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COUNTIES, BT_ROLES, storyMissing, storyStatus, storyHTML, settingsHTML,
         saveFailMessage , setLang as settingsLang, storyPageHTML, staffTeamHTML, staffAccountHTML } from "../settings/src/ui.js";
// 登入後的頁面 2026-10-19 起有中英切換，字典預設英文；這一支斷言的是中文，所以先切成中文。
settingsLang("zh");
import { alumniStoriesHTML, tabsHTML, railHTML, shellHTML, setLang } from "../admin/site/src/ui.js";
// 後台 2026-10-19 起有中英切換，字典預設英文；這一支斷言的是中文，所以先切成中文。
setLang("zh");
import { says } from "../admin/site/src/data.js";

const FULL = {
  display_name: "張 O 睿", school: "高雄中學", county: "高雄", city: "Vancouver",
  country: "加拿大", place: "UBC", quote: "現在換我回去講。", note: "第一次接觸 BT 是在高雄的一場講座。",
  bt_role: "speaker", bt_team: "Curriculum Team",
  public_story: false, story_approved: false,
};

// 縣市填錯的後果特別安靜：那個人只會不出現在圖上，沒有任何錯誤訊息。
// 所以選單的 16 個必須跟島上的點完全一樣。
test("★ 縣市清單跟 scripts/taiwan/cities.json 完全一致", () => {
  const cities = JSON.parse(readFileSync(new URL("../scripts/taiwan/cities.json", import.meta.url), "utf8"));
  assert.deepEqual([...COUNTIES].sort(), Object.keys(cities).sort());
});

test("必填缺了會被指出來，而且講的是人看得懂的名字", () => {
  assert.deepEqual(storyMissing(FULL), []);
  assert.deepEqual(storyMissing({ ...FULL, county: "" }), ["縣市"]);
  // 「在 BT 做過什麼」要公開就一定要填（島上靠它走路）；team 可以不填
  assert.deepEqual(storyMissing({ ...FULL, bt_role: "" }), ["在 BT 做過什麼"]);
  assert.deepEqual(storyMissing({ ...FULL, bt_team: "" }), []);
  assert.deepEqual(storyMissing({ ...FULL, quote: "", city: "" }), ["現在的城市", "一句話"]);
});

// 英文是選填的，沒有就顯示中文那一份（/alumni/ 本來就是這樣）。
test("英文欄位不填也算填齊了", () => {
  assert.deepEqual(storyMissing({ ...FULL, quote_en: "", note_en: "" }), []);
});

test("四種狀態各有一句話", () => {
  // 2027-02-07：沒有「我同意」的勾了，沒公開就是還沒填齊，而且講出缺哪幾格。
  assert.match(storyStatus({ ...FULL, public_story: false }), /還沒填齊/);
  assert.match(storyStatus({ ...FULL, quote: "", public_story: false }), /還沒填的：.*那一句話|還沒填的：/);
  assert.match(storyStatus({ ...FULL, public_story: true, story_approved: false }), /等 Co-President/);
  assert.match(storyStatus({ ...FULL, public_story: true, story_approved: true }), /已經在公開的校友頁上/);
});

test("畫得出每一格，而且值會填回去", () => {
  const h = storyHTML({ role: "alumni", name_zh: "張小睿" }, FULL);
  assert.match(h, /張 O 睿/);
  assert.match(h, /高雄中學/);
  assert.match(h, /UBC/);
  assert.match(h, /現在換我回去講/);
  // 16 個縣市都要在選單裡
  for (const c of COUNTIES) assert.match(h, new RegExp(">" + c + "<"));
  // 「在 BT 做過什麼」六選一，跟資料庫的 check 同一組；填過的值要選回去；team 六個都在
  for (const r of BT_ROLES) assert.match(h, new RegExp('value="' + r + '"'));
  assert.deepEqual(BT_ROLES, ["cadre", "speaker", "mentor", "intern", "ambassador", "student"]);
  assert.match(h, /value="speaker" selected/);
  assert.match(h, /<option selected>Curriculum Team</);
  assert.match(h, /BT 島/);
});

// 名字沒填就用 profiles 的中文姓名，不要逼他再打一次。
test("公開顯示的名字空著時，提示帶的是他的中文姓名", () => {
  const h = storyHTML({ role: "alumni", name_zh: "張小睿" }, { ...FULL, display_name: "" });
  assert.match(h, /張小睿/);
});

// ⚠ 高中生還沒出發，這一區對他沒有意義。
test("★ 學員看不到「我的故事」這一區", () => {
  const h = settingsHTML({ role: "student", email: "a@b.c" }, "", false, null);
  assert.equal(/#story|校友頁/.test(h), false);
});

// 2026-11-27 從設定搬到自己一頁（/settings/#story，storyPageHTML）；2026-12-12 改叫「公開校友頁的小卡」，從設定點進去。
test("★ 幹部與校友都看得到", () => {
  for (const role of ["cadre", "alumni"]) {
    const me = { role, email: "a@b.c" };
    assert.match(storyPageHTML(me, "", FULL, [], null), /公開校友頁的小卡/);
    const way = role === "cadre" ? staffAccountHTML(me, {}) : settingsHTML(me, "", false, FULL);
    assert.match(way, /<a class="btn ghost sm" href="[^"]*#story">/, `${role}：設定有一條路進去`);
    assert.match(storyPageHTML(me, "", FULL, [], null), role === "cadre" ? /href="\.\.\/profile\/#settings"/ : /href="#"/, `${role}：回得去`);
    assert.match(storyPageHTML(me, "", FULL, [], null), /data-autosave="story"/);
    assert.doesNotMatch(settingsHTML(me, "", false, FULL), /data-autosave="story"/, `${role}：設定那一頁不再有故事那一塊`);
  }
});

// 同意的時候要看得到自己正在公開什麼，逐項列出來，不是一句「公開個人資料」。
test("★ 同意那一句逐項列出會公開的東西", () => {
  const h = storyHTML({ role: "alumni", name_zh: "張小睿" }, FULL);
  for (const w of ["名字", "大頭照", "在 BT 做過什麼", "高中", "城市", "一句話", "介紹"]) assert.match(h, new RegExp(w));
});

// 離島現在不在島的資料裡。選不到就要說為什麼，不然那個人會以為是壞掉。
test("★ 離島的人看得到一句說明", () => {
  const h = storyHTML({ role: "alumni", name_zh: "張小睿" }, FULL);
  assert.match(h, /澎湖|金門|馬祖/);
});

// ⚠ alumni_stories 是欄位層級授權，id 只有 INSERT 權限、沒有 UPDATE 權限。
// .upsert() 展開後會把 id 塞進 UPDATE 的 SET 清單，整句被資料庫拒絕
//（症狀是「按了存起來，畫面什麼都沒發生」，2026-09-02 已經被同一件事咬過一次）。
// 所以這裡**不准出現 .upsert()**，要分成 insert / update 兩條路，
// 而且兩句都要是字面物件——check.sh 那條欄位對帳守門是用比對式讀原始碼的，
// `.update(patch)` 這種寫法它看不懂，會靜靜地跳過那個寫入點。
test("★ settings/src/main.js 寫 alumni_stories 分 insert / update 兩條路，都用字面物件，不用 upsert", () => {
  const src = readFileSync(new URL("../settings/src/main.js", import.meta.url), "utf8");
  assert.equal(/\.from\("alumni_stories"\)[\s\S]{0,80}?\.upsert\(/.test(src), false);
  assert.match(src, /\.from\("alumni_stories"\)[\s\S]{0,80}?\.insert\(\{/);
  assert.match(src, /\.from\("alumni_stories"\)[\s\S]{0,80}?\.update\(\{/);
  assert.equal(/\.from\("alumni_stories"\)[\s\S]{0,80}?\.(?:insert|update|upsert)\(\s*[^{\s]/.test(src), false);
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
  const h = settingsHTML(ALUM, "", false, FULL);
  assert.equal(/id="grade"/.test(h), false, "校友看到了年級那一格");
  assert.equal(/id="school"/.test(h), false, "校友看到了「就讀學校」那一格");
  assert.equal(/年級/.test(h), false);
  assert.equal(/就讀學校/.test(h), false);
  // 電子報同意是註冊時問高中生的事，校友那一頁沒有。
  assert.equal(/id="nl"/.test(h), false);
});

// 2026-12-12：名字與大頭照搬到 /profile/（每一種帳號同一頁），設定這裡只指路。照片會出現在哪裡，寫在那一頁的照片底下。
test("★ 校友的設定頁不問名字與大頭照；照片會放上校友頁這件事寫在「我的檔案」", () => {
  const h = settingsHTML(ALUM, "", false, FULL);
  assert.doesNotMatch(h, /id="nzh"|id="nen"|data-act="avatar"|id="pub"/);
  assert.match(h, /href="\.\.\/profile\//);
  const rec = readFileSync(new URL("../profile/src/record.js", import.meta.url), "utf8");
  for (const k of ["photoTeam", "photoIntern", "photoAlumni"]) assert.match(rec, new RegExp(k), k);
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

  const s = settingsHTML(STUDENT, "", false, null);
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

// ⚠ 失敗一定要說話，而且要說實話。profiles 存好了、故事那一句才失敗的時候，
// 只說「存不起來」會讓他以為整頁都沒存到，於是把已經存好的東西再改一次。
test("★ 只有後半失敗的時候，訊息說得出是哪一半", () => {
  const both = saveFailMessage(false, new Error("網路斷了"));
  assert.match(both, /存不起來/);
  assert.match(both, /網路斷了/);
  assert.equal(/小卡/.test(both), false);

  const half = saveFailMessage(true, new Error("permission denied"));
  assert.match(half, /你的資料存起來了/);
  assert.match(half, /校友頁的小卡/);
  assert.match(half, /permission denied/);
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
  assert.match(h, /設定的「公開校友頁的小卡」/, "2026-12-12 起從設定點進去");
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
