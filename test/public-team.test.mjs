// 對外團隊頁的兩把鑰匙（2026-09-08，補批 1 漏掉的一件）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { peopleHTML, initial, toPerson, teamKey, byTeam } from "../team/src/ui.js";
import { settingsHTML, staffTeamHTML, staffAccountHTML, setLang as settingsLang } from "../settings/src/ui.js";
// 2026-12-12：幹部的設定是 /profile/ 的「團隊頁」與「設定」兩個分頁（profile/src/staff.js）。
const staffHTML = me => staffTeamHTML(me) + staffAccountHTML(me, {});
// 登入後的頁面 2026-10-19 起有中英切換，字典預設英文；這一支斷言的是中文，所以先切成中文。
settingsLang("zh");
import { publicTeamHTML, tabsHTML, railHTML, shellHTML, setLang } from "../admin/site/src/ui.js";
// 後台 2026-10-19 起有中英切換，字典預設英文；這一支斷言的是中文，所以先切成中文。
setLang("zh");

const P = (o = {}) => toPerson({ name_zh: "王小明", name_en: "Ming Wang", team: "Curriculum", ...o });

// ⚠ 這是對外頁面，「我們有三十個人但沒有人願意露臉」是內部資訊。
test("★ 一個人都沒有的時候回空字串，不是「還沒有人公開」", () => {
  assert.equal(peopleHTML([], "zh"), "");
  assert.equal(peopleHTML(null, "zh"), "");
});

// 2026-10-24 Paul：對外頁面不放中文名。有英文名的人卡片上只有英文名。
test("★ 有英文名的人卡片上只印英文名與頭銜，中文名不印", () => {
  const h = peopleHTML([P({ title_en: "Director", term: "2026-27" })], "zh");
  assert.match(h, /Ming Wang/);
  assert.doesNotMatch(h, /王小明/);
  assert.match(h, /Director/);
});

test("沒有英文名的人才退回印中文名（不然卡片上沒有名字）", () => {
  const h = peopleHTML([P({ name_en: "" })], "zh");
  assert.match(h, /王小明/);
});

// ⚠ 分組是這一版的重點：Paul 要的是「分成 team」。
test("★ 照 team 分組，順序照 TEAM_ORDER，不是照字母", () => {
  const h = peopleHTML([
    P({ name_en: "A", team: "Marketing" }),
    P({ name_en: "B", team: "Sponsorship" }),
    P({ name_en: "C", team: "Curriculum" }),
  ], "zh");
  const order = [...h.matchAll(/<h3>([^<]+)<\/h3>/g)].map(m => m[1]);
  assert.deepEqual(order, ["Sponsorship", "Curriculum", "Marketing"]);
});

// profiles.team 是自由文字。三個只差一個字的分組看起來像資料壞掉。
test("★ 「Curriculum」「Curriculum Team」「curriculum team」是同一組", () => {
  assert.equal(teamKey("Curriculum"), "Curriculum");
  assert.equal(teamKey("Curriculum Team"), "Curriculum");
  assert.equal(teamKey(" curriculum   team "), "Curriculum");
  assert.equal(teamKey(""), "");
  assert.equal(teamKey(null), "");
  const g = byTeam([P({ team: "Curriculum" }), P({ team: "Curriculum Team" })]);
  assert.equal(g.length, 1, "同一個 team 被拆成兩組");
});

// 打錯字的人不能整個從頁面上消失。那比分錯組糟。
test("★ team 打錯字的人排在後面，但一定畫得出來；沒填 team 的排最後", () => {
  const g = byTeam([P({ name_en: "A", team: "" }), P({ name_en: "B", team: "Curiculum" }),
                    P({ name_en: "C", team: "Curriculum" })]);
  assert.deepEqual(g.map(x => x.key), ["Curriculum", "Curiculum", ""]);
  const h = peopleHTML([P({ name_en: "Typo Person", team: "Curiculum" })], "zh");
  assert.match(h, /Typo Person/);
});

test("沒有大頭照的人用名字第一個字，不是灰色剪影", () => {
  const h = peopleHTML([P({ name_zh: "王小明", name_en: "" })], "zh");
  assert.match(h, /class="noface"/);
  assert.match(h, />王</);
  assert.match(peopleHTML([P()], "zh"), />M</, "有英文名的人首字用英文");
  assert.doesNotMatch(h, /<img/);
});

// ⚠ s[0] 會把某些字切成半個字元，畫面上出現問號方塊。
test("★ 第一個字要用 [...s][0]，不是 s[0]", () => {
  assert.equal(initial("王小明"), "王");
  assert.equal(initial("🙂笑"), "🙂");
  assert.equal(initial(""), "?");
  assert.equal(initial(null), "?");
});

test("有大頭照就畫圖，而且 lazy", () => {
  const h = peopleHTML([P({ avatar: "data:image/jpeg;base64,x" })], "zh");
  assert.match(h, /loading="lazy"/);
});

// ⚠ 這是「頭超出卡片」那個效果的開關，而它沒有資料庫欄位 ——
// 判斷完全靠圖檔格式。jpeg 沒有透明，所以 jpeg 一定是一般大頭照（畫成圓的）；
// webp / png 才可能是去背照（畫成超出卡片的那張）。
// 這條壞掉的話，一般大頭照會被當成去背照拉長掛在卡片外面，很難看但不會報錯。
test("★ jpeg 是一般大頭照（圓的），webp / png 是去背照（超出卡片）", () => {
  assert.equal(toPerson({ avatar: "data:image/jpeg;base64,x" }).cut, false);
  assert.equal(toPerson({ avatar: "data:image/jpg;base64,x" }).cut, false);
  assert.equal(toPerson({ avatar: "data:image/webp;base64,x" }).cut, true);
  // 2026-12-09：名單裡的照片是一條 https 網址，後台傳的都是 .jpg，當一般照片
  assert.equal(toPerson({ avatar: "https://x.supabase.co/storage/v1/object/public/people/a/1-b.jpg" }).cut, false);
  assert.equal(toPerson({ avatar: "https://x.test/a.png" }).cut, true);
  assert.equal(toPerson({ avatar: "data:image/png;base64,x" }).cut, true);
  assert.equal(toPerson({ avatar: "" }).cut, false, "沒有照片不是去背照");
  assert.match(peopleHTML([P({ avatar: "data:image/webp;base64,x" })], "zh"), /class="cut"/);
  assert.match(peopleHTML([P({ avatar: "data:image/jpeg;base64,x" })], "zh"), /class="por"/);
});

// ⚠ 上傳那一端要留得住透明，不然去背照存下去會變成黑色方塊，
// 而上面那條「靠格式判斷」也會永遠判成 false。兩件事是同一個約定的兩半。
test("★ 我的檔案的壓縮（2026-12-12 從設定頁搬來）不准把有透明的照片存成 jpeg", () => {
  const src = readFileSync("profile/src/photo.js", "utf8");
  assert.match(src, /hasAlpha/, "沒有在看有沒有透明像素");
  assert.match(src, /image\/webp/, "有透明的時候沒有存成留得住透明的格式");
});

// 拍照那天的姿勢會互相連動（往右看的人，右邊那個比「噠噠」），
// auto-fill 的話「誰在誰右邊」會隨視窗寬度變，姿勢就對不起來。
test("★ /team/ 的欄數是寫死的，不是 auto-fill", () => {
  const css = readFileSync("team/index.html", "utf8");
  const m = css.match(/\.crew\{[^}]*\}/);
  assert.ok(m, "找不到 .crew 的規則");
  // 2026-12-08 起一排三張（Paul 的示意圖：橫的淡橘卡，左邊圓的照片）。在那之前是四張。
  assert.match(m[0], /grid-template-columns:repeat\(3,/);
  assert.doesNotMatch(m[0], /auto-fill|auto-fit/);
});

// 2026-12-08 Paul 的示意圖：頭銜第一行職位、第二行 team。拆在第一個逗號，逗號不印；沒有逗號的照舊一行；每一段都逃脫。
test("★ 卡片上的頭銜拆成兩行", () => {
  const h = peopleHTML([P({ title_en: "Director, Curriculum Team", term: "2026-27" })], "en");
  assert.match(h, /<span class="role">Director<br>Curriculum Team · 2026-27<\/span>/);
  assert.match(peopleHTML([P({ title_en: "Director", term: "2026-27" })], "en"), /<span class="role">Director · 2026-27<\/span>/);
  assert.match(peopleHTML([P({ title_en: "<i>A</i>, <b>B</b>", term: "" })], "en"), /<span class="role">&lt;i&gt;A&lt;\/i&gt;<br>&lt;b&gt;B&lt;\/b&gt;<\/span>/);
});

// ⚠ 整站的語言切換是 html[data-lang="en"] .zh{display:none}。
// 中文名那一格如果取名叫 zh，英文版會把每個人的中文名整個藏起來，
// 而且不會報錯 —— 只是畫面上少了東西。2026-09-08 踩過一次。
test("★ 卡片裡不准用 zh / en 當 class 名（會被語言切換藏掉）", () => {
  const h = peopleHTML([P({ title_en: "Director", term: "2026-27" })], "en");
  assert.doesNotMatch(h, /class="(zh|en)"/);
  assert.match(h, /Ming Wang/, "英文版一樣要看得到名字");
});

test("toPerson 只收斂一次（英文名優先，沒有就用中文名；2026-10-24 對外不放中文）", () => {
  assert.equal(toPerson({ name_zh: "王小明", name_en: "Paul" }).name, "Paul");
  assert.equal(toPerson({ name_zh: null, name_en: "Paul" }).name, "Paul");
  assert.equal(toPerson({}).name, "");
});

test("跳脫：名字與大頭照的網址都掙不出標籤", () => {
  const h = peopleHTML([toPerson({ name_zh: '<img src=x>', name_en: "",
                                   avatar: 'x" onerror="alert(1)' })], "zh");
  assert.ok(!h.includes("<img src=x"), "名字沒有跳脫");
  // ⚠ 斷言要看的是**掙不掙得出屬性**，不是字串裡有沒有 onerror。
  // 跳脫過的值裡照樣看得到 onerror= 這幾個字，但它被關在 &quot; 裡面，
  // 那是安全的。斷言寫成 !includes("onerror=") 會誤判正確的程式。
  assert.ok(!h.includes('" onerror'), "引號沒有跳脫，掙得出屬性");
  assert.match(h, /&quot; onerror/);
});

// ── 第一把鑰匙：本人打勾（2026-09-08 搬到 /settings/）─────────────────
const cadre = (extra = {}) => ({ role: "cadre", name_zh: "王平", email: "a@b.c", ...extra });

// ⚠ 文案要把後果講在前面。一個高中生幹部按下去之前需要知道的是這個。
// 2027-02-07（Paul 2026-12-02：「If they fill out their avatar, they're fine showing them. So take away all the consent.」）：
// 勾拿掉了，後果照舊講在大頭照旁邊，而且講怎麼不出現。
test("★ 放大頭照之前就講清楚後果：公開網頁、任何人看得到、會被搜尋引擎收錄", () => {
  const h = staffHTML(cadre());
  assert.match(h, /任何人都看得到/);
  assert.match(h, /搜尋引擎/);
  assert.match(h, /不想出現在公開的頁面上，跟 Co-President 說一聲就好/);
  assert.doesNotMatch(h, /我同意|不打勾/);
});

// ⚠ 這是搬到設定頁的**理由本身**：設定的地方要跟後果的地方在同一個畫面上。
// 2026-12-12：換照片搬到 /profile/ 了，那一句跟著照片一起搬過去（photoTeam）；設定頁留著 team 與團隊頁的現況。
test("★ 大頭照與「會放在哪裡」在同一個畫面上，沒有另外的勾", () => {
  const h = staffHTML(cadre({ avatar: "data:image/jpeg;base64,x" }));
  const rec = readFileSync(new URL("../profile/src/record.js", import.meta.url), "utf8");
  assert.match(rec, /photoTeam: \[[^\n]*團隊頁/, "照片底下就講它會放上公開的團隊頁");
  assert.doesNotMatch(h, /id="pub"|name="public_profile"/, "公開的勾拿掉了");
  assert.match(h, /公開團隊頁/);
  // main.js：有大頭照就記 public_profile，而且不會把已經是 true 的改回 false；幹部傳大頭照那一句一起記。
  const m = readFileSync(new URL("../profile/src/staff.js", import.meta.url), "utf8");
  assert.match(m, /shown = !!\(m\.public_profile \|\| m\.avatar\)/);
  assert.match(readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8"), /\.update\(\{ avatar: avatar, public_profile: true \}\)\.eq\("id", S\.uid\)/);
  assert.doesNotMatch(m, /getElementById\("pub"\)/);
});

test("打勾之後才印頭銜（從後台的職位算，這裡不給改），而且說出還要等核可", () => {
  assert.doesNotMatch(staffHTML(cadre()), /團隊頁上會印/);
  assert.doesNotMatch(staffHTML(cadre({ public_profile: true })), /id="ptitle"/, "自由文字的頭銜那一格拿掉了（2026-10-24）");
  const on = staffHTML(cadre({ public_profile: true, title: "Director, Curriculum Team · 2026-27" }));
  assert.match(on, /團隊頁上會印：Director, Curriculum Team · 2026-27/);
  assert.match(staffHTML(cadre({ public_profile: true })), /這一屆還沒有你的職位/);
  assert.match(on, /還要等 Co-President 核可/);
  assert.match(staffHTML(cadre({ public_profile: true, public_approved: true })),
    /已經在公開的團隊頁上了/);
});

test("★ 學員的設定頁沒有公開那一塊，也沒有大頭照", () => {
  const h = settingsHTML({ role: "student", name_zh: "小明", email: "a@b.c" }, "", false);
  assert.doesNotMatch(h, /id="pub"/, "學員不會出現在團隊頁上，不該看到那個勾");
  assert.doesNotMatch(h, /data-act="avatar"/);
  assert.match(h, /id="school"/, "學員要改得了學校");
  assert.match(h, /id="grade"/);
});

// ⚠ 資料不設保存期限（2026-09-07 拍板）的對價：當事人隨時拿得回控制權。
test("★ 學員的設定頁上找得到刪除帳號；幹部那一頁沒有（換屆交接的事）", () => {
  assert.match(settingsHTML({ role: "student", name_zh: "小明" }, "", false),
    /data-act="ask-delete"/);
  const c = staffHTML(cadre());
  assert.doesNotMatch(c, /data-act="ask-delete"/);
  assert.match(c, /換屆交接/, "幹部要知道為什麼自己刪不了，而不是找不到按鈕");
});

// ── 第二把鑰匙：P/VP 核可 ─────────────────────────────────────────────
// ⚠ 系統沒有生日欄位，「未滿 18 不放」技術上擋不住。
// 這一頁是那件事唯一會被看到的地方。
// 2026-10-25 Paul 決定拿掉核可頁上那兩句提醒框（「Take this out」）。
// 未成年不放的規矩沒有變，寫在 CLAUDE.md 與 README，不再印在畫面上。
test("核可那一頁不再印那兩句提醒框", () => {
  const h = publicTeamHTML([], "", false);
  assert.doesNotMatch(h, /滿 18 歲|隱私政策改了嗎/);
});

// 2027-02-07：沒有勾了，放了大頭照的幹部才會出現在這一張（public_profile 由設定頁在有大頭照的時候記）。
test("只列已經放了大頭照的人；一個都沒有的時候說明為什麼", () => {
  const h = publicTeamHTML([], "", false);
  assert.match(h, /還沒有人放大頭照/);
  assert.match(h, /在「我的檔案」放了大頭照，就會出現在這裡等核可/);
});

test("核可清單顯示狀態", () => {
  const h = publicTeamHTML([
    { id: "1", name_zh: "王小明", team: "Curriculum", title: "Director · 2026-27",
      avatar: "x", public_approved: true },
    { id: "2", name_zh: "陳小安", team: "", title: "", avatar: null, public_approved: false },
  ], "", false);
  assert.match(h, /在公開頁面上/);
  assert.match(h, /還沒核可/);
  assert.match(h, /有大頭照/);
  assert.match(h, /沒有大頭照/);
  assert.match(h, /沒有填 team/);
});

test("★ 只有 Co-President 看得到「團隊頁」這個分頁", () => {
  assert.doesNotMatch(tabsHTML("forms", false), /data-t="team"/);
  assert.match(tabsHTML("forms", true), /data-t="team"/);
});

// 核可完要回得了同一組的其他分頁。2026-10-19 起分頁在側欄（railHTML），頁面本身不再畫分頁列；
// 這裡量的是「整頁」：外殼加側欄加團隊頁，側欄上要有回資源的那一行。
test("★ 團隊頁整頁畫得出側欄（核可完回得去資源）", () => {
  // 2026-11-28：Senior 不再是萬能鑰匙，資源庫那一頁要某個 team「改」以上；團隊頁照舊只看 senior。
  const me = { role: "cadre", board: "president", team: "", name: "王平" };
  const h = shellHTML("", railHTML("site", "team", { ...me, ws: { "res:Curriculum Team": "edit" } }), publicTeamHTML([], "", false));
  assert.match(h, /data-act="tab" data-t="res"/);
  assert.doesNotMatch(shellHTML("", railHTML("site", "team", me), publicTeamHTML([], "", false)), /data-t="res"/, "沒被派進任何 team 的 Co-President 沒有資源庫");
  assert.match(h, /class="area-tab on" href="#team"/);
  assert.doesNotMatch(publicTeamHTML([], "", false), /data-act="tab"/, "頁面本身不再畫分頁列，分頁只在側欄");
});

// ── 一個人可以在好幾個 team（Paul 2026-09-10）──────────────────────
// profiles.team 存的是「A Team, B Team」這種逗號字串（沒有為此開新欄位）。
test("★ 在兩個 team 的人，兩組都會出現", () => {
  const h = peopleHTML([P({ name_en: "Both", team: "Curriculum Team, Marketing Team" })], "zh");
  const groups = [...h.matchAll(/<h3>([^<]+)<\/h3>/g)].map(m => m[1]);
  assert.deepEqual(groups, ["Curriculum", "Marketing"]);
  assert.equal((h.match(/Both/g) || []).length, 2, "兩組各出現一次");
});

// ⚠ 兩個寫法收斂完撞在一起的時候只能算一次，不然那個人會在同一組裡出現兩次。
test("★ 「CR, Community Relations Team」收斂完是同一組，只出現一次", () => {
  const h = peopleHTML([P({ name_en: "Solo", team: "CR, Community Relations Team" })], "zh");
  assert.deepEqual([...h.matchAll(/<h3>([^<]+)<\/h3>/g)].map(m => m[1]), ["CR"]);
  assert.equal((h.match(/Solo/g) || []).length, 1);
});

test("一個 team 都沒填的人歸到最後那一組，不會消失", () => {
  const h = peopleHTML([P({ name_en: "Nobody", team: "" })], "zh");
  assert.match(h, /Nobody/);
  assert.match(h, /還有這些人/);
});

// Paul 2026-10-24：Co-President 與 Senior Adviser 的職位不綁 team。/team/ 把他們排在最前面「領導」那一組，不進 team 組；
// 另外一筆帶 team 的職位會以另一列進來、照常分組。public_team() 對沒 team 的職位會退回標籤上的 team，所以這裡看職位不看 team。
test("★ 領導那一組在最前面，Co-President 不進 team 組", async () => {
  const { isLeadership } = await import("../team/src/ui.js");
  assert.equal(isLeadership("Co-President"), true); assert.equal(isLeadership("Senior Adviser"), true);
  assert.equal(isLeadership("Director, Curriculum Team"), false); assert.equal(isLeadership("Adviser, Sponsorship Team"), false);
  const h = peopleHTML([
    P({ name_en: "A", team: "Marketing", title_en: "Director, Marketing Team", term: "2026-27" }),
    P({ name_en: "Paul", team: "Sponsorship", title_en: "Co-President", term: "2026-27" }),
    P({ name_en: "Paul", team: "Curriculum", title_en: "Associate, Curriculum Team", term: "2026-27" }),
  ], "en");
  const order = [...h.matchAll(/<h3>([^<]+)<\/h3>/g)].map(m => m[1]);
  assert.deepEqual(order, ["Leadership", "Curriculum", "Marketing"], "領導在最前面，Sponsorship 組不出現（Paul 不進去）");
  const lead = h.slice(h.indexOf("<h3>Leadership"), h.indexOf("<h3>Curriculum"));
  assert.match(lead, /Paul/); assert.doesNotMatch(lead, /Director/);
  assert.match(peopleHTML([P({ name_en: "Paul", team: "Sponsorship", title_en: "Co-President", term: "2026-27" })], "zh"), /<h3>領導<\/h3>/);
});
