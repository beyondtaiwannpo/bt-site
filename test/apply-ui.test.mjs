// /apply/ 與 /admin/ 的畫面（批 3，2026-09-08）。
// 守的是決定，不是長相。
import { test } from "node:test";
import assert from "node:assert/strict";
import * as A from "../apply/src/ui.js";
import * as M from "../admin/src/ui.js";
// 信件文案 2026-10-15 搬到 admin/site/（後台拆成四個資料夾）。
import * as SITE from "../admin/site/src/ui.js";
// 後台 2026-10-19 起有中英切換，字典預設英文；這一支斷言的是中文，所以先切成中文。
M.setLang("zh"); SITE.setLang("zh");

const form = { id: "f1", kind: "program", title: "2027 暑期探索營", intro: "兩天，免費。",
               closes_at: "2026-12-01T00:00:00Z", notify_by: "2026-12-15", lang: "zh" };
const qs = [
  { id: "q1", label: "你為什麼想參加", help: "三五句就好", type: "long", required: true, options: [] },
  { id: "q2", label: "你想讀什麼", type: "single", required: false, options: ["理工", "人文", "還不知道"] },
];

// ── /apply/ ───────────────────────────────────────────────────────────
test("清單分成「給高中生」與「加入我們的團隊」兩區", () => {
  const h = A.listHTML([form, { ...form, id: "f2", kind: "board", title: "2027 幹部招募" }], false);
  assert.match(h, /給高中生的計畫/);
  assert.match(h, /加入我們的團隊/);
  assert.ok(h.indexOf("2027 暑期探索營") < h.indexOf("2027 幹部招募"), "計畫要排在招募前面");
});

test("什麼都沒開放的時候說一句話，不是留白", () => {
  assert.match(A.listHTML([], false), /現在沒有開放中的申請/);
  assert.match(A.listHTML([], true), /Nothing is open right now/);
});

// ⚠ 沒登入也要看得到題目。這一頁是對外的，路人要能先看過再決定要不要開帳號。
test("★ 沒登入：題目看得到，但填不了，而且有登入的路", () => {
  const h = A.formHTML(form, qs, "needIn", "", false, false);
  assert.match(h, /你為什麼想參加/, "沒登入就看不到題目的話，這一頁對路人沒有用");
  assert.match(h, /data-act="signin"/);
  assert.doesNotMatch(h, /data-act="submit"/, "沒登入不該畫出送出鈕");
  assert.ok((h.match(/disabled/g) || []).length >= 3, "每一格都要鎖住");
});

// 2026-11-13 起可以填的表單由 shared/forms.js 的引擎畫（main.js mount 在 #fx-run 上），第一頁可以用 F.pageHTML 先畫出來。
const F = await import("../shared/forms.js");
const runHTML = (questions, busy, en) => F.pageHTML(F.evaluate(questions, {}), { busy }, { en, bottomHTML: A.guardianHTML("", en), submitLabel: "送出申請" });

test("登入而且資料齊了：填得了、送得出、而且問得到家長信箱", () => {
  const h = A.formHTML(form, qs, "signedIn", "", false, false, runHTML(qs, false, false));
  assert.match(h, /id="fx-run"/);
  assert.match(h, /data-fxnav="submit"/);
  assert.match(h, /id="guard"/, "未成年的家長 email 是 2026-09-07 拍板的，不能漏");
  assert.doesNotMatch(h, /disabled/);
});

test("資料沒填齊：擋在前面，而且告訴他去哪裡填", () => {
  const h = A.formHTML(form, qs, "needProfile", "", false, false);
  assert.match(h, /姓名、學校、年級/);
  assert.doesNotMatch(h, /data-fxnav="submit"/);
});

test("已經送過了就說出來，不要讓他再填一次", () => {
  assert.match(A.formHTML(form, qs, "already", "", false, false), /已經送出過/);
});

test("收滿了、還沒開放：說出來，不畫題目也不畫按鈕", () => {
  const h = A.formHTML(form, qs, "closed", "", false, false, "", "full");
  assert.match(h, /收滿/);
  assert.doesNotMatch(h, /fx-q/);
  assert.match(A.formHTML(form, qs, "closed", "", false, true, "", "not_yet"), /not open yet/);
  assert.match(A.listHTML([{ ...form, is_full: true }], false), /已收滿/);
  assert.doesNotMatch(A.listHTML([{ ...form, is_full: true }], false), /我要申請/);
});

test("必填有星號，選項畫得出來", () => {
  const h = runHTML(qs, false, false);
  assert.match(h, /必填/);
  for (const o of qs[1].options) assert.match(h, new RegExp(o));
  assert.match(h, /type="radio"/, "單選要用 radio");
});

test("多選用 checkbox，長答用 textarea", () => {
  const h = runHTML([{ ...qs[1], type: "multi" }, qs[0]], false, false);
  assert.match(h, /type="checkbox"/);
  assert.match(h, /<textarea/);
});

test("送出中的時候鎖住按鈕", () => {
  assert.match(runHTML(qs, true, false), /data-fxnav="submit" disabled/);
});

test("★ 失敗一定要說話，伺服器的錯誤翻成人話", () => {
  assert.match(A.formHTML(form, qs, "signedIn", "這幾題還沒填：你為什麼想參加", false, false), /這幾題還沒填/);
  assert.match(A.says({ message: "missing:你為什麼想參加" }, false), /這幾題還沒填：你為什麼想參加/);
  assert.match(A.says({ message: "bad_answer:Email" }, false), /格式不對：Email/);
  assert.match(A.says({ message: "email_used" }, false), /這個 email 已經送過/);
  assert.match(A.says({ message: "full" }, true), /full/);
  assert.match(A.says({ message: "weird_thing" }, false), /weird_thing/, "沒對到的原樣顯示");
});

test("有換頁的表單：第一頁只畫第一頁的題，按鈕是下一頁，有進度條", () => {
  const paged = [qs[0], { id: "p2", type: "page", label: "關於你" }, qs[1]];
  const h = runHTML(paged, false, false);
  assert.match(h, /data-fxnav="next"/);
  assert.doesNotMatch(h, /你想讀什麼/);
  assert.match(h, /第 1 頁，共 2 頁/);
  assert.doesNotMatch(h, /id="guard"/, "家長 email 在最後一頁");
});

test("英文版走英文字串", () => {
  const h = A.formHTML(form, qs, "needIn", "", false, true);
  assert.match(h, /Sign in or create a free Beyond Taiwan account to sign up/);
  assert.doesNotMatch(h, /送出申請/);
});

test("跳脫：表單標題裡的角括號不會變成標籤", () => {
  const h = A.listHTML([{ ...form, title: '<img src=x onerror="alert(1)">' }], false);
  assert.ok(!h.includes("<img src=x"));
});

// ── /admin/ ───────────────────────────────────────────────────────────
const af = { id: "f1", team: "Curriculum", kind: "program", title: "探索營",
             status: "draft", lang: "zh", counts: { total: 3, received: 2 } };

test("清單顯示狀態與收到幾件", () => {
  const h = M.listHTML([af], true, "");
  assert.match(h, /還在寫/);
  assert.match(h, />3</, "收到幾件沒有顯示");
  assert.match(h, /2 件還沒處理/);
});

// ⚠ 2026-09-07 拍板的三層：一般幹部看得到自己 team 的申請，但改不動表單。
test("★ 一般幹部是唯讀的：沒有新增鈕，而且說清楚為什麼", () => {
  const h = M.listHTML([af], false, "");
  assert.doesNotMatch(h, /data-act="new-form"/);
  assert.match(h, /改不動/);
  assert.match(h, /看這份表單/, "按鈕的字要說實話");
});

test("表單頁：唯讀的時候每一格都鎖住，也沒有存檔與刪除", () => {
  const h = M.formHTML({ ...af, intro: "", opens_at: null, closes_at: null, notify_by: null,
                         interview_url: null }, [], false, [], "", false);
  assert.doesNotMatch(h, /data-act="save-form"/);
  assert.doesNotMatch(h, /data-act="del-form"/);
  assert.doesNotMatch(h, /data-act="q-new"/);
  assert.ok((h.match(/disabled/g) || []).length >= 6);
});

test("表單頁：畫布上每一塊的題型下拉列得出十五種，選項一顆一顆改", () => {
  const h = M.formHTML(af, [{ id: "a", label: "一", type: "single", required: false, options: ["x", "y"] }], true, [], "", false);
  for (const t of M.F.TYPES) assert.match(h, new RegExp(`value="${t.v}"`), t.v);
  // 2026-12-07 編輯器照 Tally 重做：選項不再是一行一個的文字框，是一顆一顆的格子，下面一顆「加一個選項」。
  assert.equal((h.match(/<input name="opt"/g) || []).length, 2); assert.match(h, /加一個選項/);
  assert.match(h, /條件邏輯/);
});

test("★ 日期格式：datetime-local 與 date 都不能塞整串 ISO 進去", () => {
  assert.equal(M.dtVal("2026-12-01T09:30:00+00:00"), "2026-12-01T09:30");
  assert.equal(M.dateVal("2026-12-15"), "2026-12-15");
  assert.equal(M.dtVal(null), "");
  assert.equal(M.dateVal(undefined), "");
});

test("題目列有上下移動，第一題不能上移、最後一題不能下移", () => {
  const h = M.formHTML(af, [{ id: "a", label: "一", type: "short", required: false, options: [] },
                            { id: "b", label: "二", type: "short", required: false, options: [] }],
                       true, [], "", false);
  const ups = h.match(/data-act="fx-up"[^>]*/g);
  assert.ok(ups[0].includes("disabled"), "第一題還能往上移");
  const downs = h.match(/data-act="fx-down"[^>]*/g);
  assert.ok(downs[1].includes("disabled"), "最後一題還能往下移");
});

test("學員走到 /admin/ 的時候不說「你沒有權限」", () => {
  const h = M.notCadreHTML();
  assert.doesNotMatch(h, /權限/, "他沒有做錯任何事，只是走錯地方");
  assert.match(h, /回我的帳號/);
});

// ⚠ 這一條是實測抓到的。只有日期的字串交給 new Date() 會被當成 UTC 午夜，
// 再用本地的 getDate() 讀出來，在台灣以西的時區就少一天 ——
// 而畫面上那是一個看起來完全正常的日期。
// 2026-09-08 在 headless Chrome（美西時區）上把 12/15 畫成 12/14。
test("★ 只有日期的字串不可以少一天，不管跑在哪個時區", () => {
  assert.equal(A.fmtDate("2026-12-15", false), "2026 年 12 月 15 日");
  assert.equal(A.fmtDate("2026-12-15", true), "15 Dec 2026");
  assert.equal(A.fmtDate("2027-01-01", false), "2027 年 1 月 1 日");
  assert.equal(A.fmtDate("", false), "");
  assert.equal(A.fmtDate(null, true), "");
});

test("學員頁的日期用同一套規則（兩邊各寫一份會分岔）", async () => {
  const S = await import("../app/src/ui.js"); S.setLang("zh");
  assert.equal(S.fmtDay("2026-12-15"), "2026 年 12 月 15 日");
  assert.equal(S.statusLine({ status: "received", notify_by: "2026-12-15" }),
    "已收到，2026 年 12 月 15 日 前會通知你");
  assert.equal(S.statusLine({ status: "received" }), "已收到",
    "沒有預計通知日就不要編一個出來");
  assert.equal(S.statusLine({ status: "interview" }), "邀請你面試");
  assert.equal(S.statusLine({ status: "accepted" }), "錄取了");
  assert.equal(S.statusLine({ status: "rejected" }), "這次沒有錄取");
});

test("學員頁畫得出我的申請與現在開放的，而且已經申請過的不再列一次", async () => {
  const S = await import("../app/src/ui.js"); S.setLang("zh");
  const p = { name: "王小明", school: "建中", grade: "高二", newsletter: true };
  const apps = [{ id: "a1", form_id: "f1", status: "interview", title: "探索營",
                  interview_url: "https://cal.com/bt" }];
  const opens = [{ id: "f1", title: "探索營" }, { id: "f2", title: "導生配對" }];
  const h = S.studentHTML(p, "", apps, opens);
  assert.match(h, /邀請你面試/);
  assert.match(h, /cal\.com\/bt/, "面試那張卡要放得到 Cal 連結");
  assert.match(h, /你還沒約時間/);
  assert.match(h, /導生配對/);
  // 2026-11-13 起最上面多了「下一步」（約面試那一件會講名字），所以只數「現在開放」那一段。
  const openPart = h.slice(h.indexOf('id="sd-open"'));
  assert.equal((openPart.match(/探索營/g) || []).length, 0, "已經申請過的又出現在「現在開放」裡");
  assert.match(h.slice(0, h.indexOf('id="sd-open"')), /class="next"[\s\S]*探索營/, "下一步講的是約面試那一件");
});

// ── /admin/ 審核（批 4）───────────────────────────────────────────────
const apps = [
  { id: "a1", applicant_name: "陳小安", applicant_school: "建中", applicant_grade: "高二",
    applicant_email: "a@example.com", guardian_email: "mom@example.com",
    status: "received", submitted_at: "2026-11-01T02:00:00Z", answers: new Map([["q1", "因為我想出國"]]) },
  { id: "a2", applicant_name: "林大維", applicant_school: "北一女", applicant_grade: "高三",
    applicant_email: "b@example.com", guardian_email: null,
    status: "accepted", submitted_at: "2026-11-02T02:00:00Z", answers: new Map() },
];
const aq = [{ id: "q1", label: "你為什麼想參加", type: "long", required: true, options: [] }];
const aform = { id: "f1", title: "探索營" };

test("審核頁：每一件都看得到名字、學校、送出日期與狀態", () => {
  const h = M.appsHTML(aform, apps, aq, true, new Set(), "all", [], "", false);
  assert.match(h, /陳小安/);
  assert.match(h, /建中/);
  assert.match(h, /還沒處理/);
  assert.match(h, /錄取/);
  assert.match(h, /mom@example\.com/, "家長信箱要看得到，那是要寄告知信的地方");
});

test("答案是收起來的，但已經在頁面上（點開不打網路）", () => {
  const h = M.appsHTML(aform, apps, aq, true, new Set(), "all", [], "", false);
  assert.match(h, /<details class="ans">/);
  assert.match(h, /因為我想出國/, "答案沒有畫進頁面，那就會變成點開才查");
  assert.match(h, /（沒填）/, "沒填的題目要說出來，不是留白");
});

// ⚠ 這三顆按鈕會寄信給未成年人，而且收不回來。
test("★ 沒有選人的時候，三顆會寄信的按鈕是鎖住的", () => {
  const h = M.appsHTML(aform, apps, aq, true, new Set(), "all", [], "", false);
  for (const s of ["interview", "accepted", "rejected"])
    assert.match(h, new RegExp(`data-act="decide" data-s="${s}"[^>]*disabled`), s + " 沒有鎖住");
});

test("選了人之後按鈕開得動，而且說出選了幾個", () => {
  const h = M.appsHTML(aform, apps, aq, true, new Set(["a1"]), "all", [], "", false);
  assert.match(h, /選了 1 個人/);
  assert.doesNotMatch(h, /data-act="decide" data-s="accepted"[^>]*disabled/);
});

test("★ 一般幹部看得到申請，但沒有任何會寄信的按鈕", () => {
  const h = M.appsHTML(aform, apps, aq, false, new Set(), "all", [], "", false);
  assert.match(h, /陳小安/, "看不到申請的話這一頁對他沒有用");
  assert.doesNotMatch(h, /data-act="decide"/);
  assert.doesNotMatch(h, /data-act="pick"/);
});

test("篩選：每一格都顯示數量，選到的那一格有標記", () => {
  const h = M.appsHTML(aform, apps, aq, true, new Set(), "accepted", [], "", false);
  assert.match(h, /全部 2/);
  assert.match(h, /還沒處理 1/);
  assert.match(h, /data-f="accepted"[^>]*>/);
  assert.doesNotMatch(h, /陳小安/, "篩選成「錄取」之後不該看到還沒處理的人");
});

// ⚠ 這是「用資料庫寄信」那個取捨成立的前提：看不見的東西壞掉沒有人會發現。
test("★ 有信沒寄出去就一定要說，而且給得出重試的路", () => {
  const h = M.appsHTML(aform, apps, aq, true, new Set(), "all",
    [{ id: "m1", kind: "accepted", tries: 2, error: "mail_not_configured" }], "", false);
  assert.match(h, /還有 <b>1<\/b> 封信沒有寄出去/);
  assert.match(h, /mail_not_configured/, "失敗原因要顯示出來");
  assert.match(h, /data-act="send-mail"/);
});

test("沒有待寄的信就完全不畫那一塊（永遠顯示 0 的區塊是雜訊）", () => {
  const h = M.appsHTML(aform, apps, aq, true, new Set(), "all", [], "", false);
  assert.doesNotMatch(h, /沒有寄出去/);
  assert.doesNotMatch(h, /data-act="send-mail"/);
});

test("跳脫：申請人的名字裡有角括號也不會變成標籤", () => {
  const evil = [{ ...apps[0], applicant_name: '<img src=x onerror="alert(1)">' }];
  const h = M.appsHTML(aform, evil, aq, true, new Set(), "all", [], "", false);
  assert.ok(!h.includes("<img src=x"));
});

test("★ 錯誤代碼要翻成人話（看到它的多半是沒設定過 Vault 的學生）", async () => {
  const D = await import("../admin/src/data.js");
  assert.match(D.says(new Error("mail_not_configured")), /Vault/);
  assert.match(D.says(new Error("mail_not_configured")), /pg_net/);
  // ⚠ 2026-09-08：資料庫會說「缺哪一個、Vault 裡實際有什麼」，
  // **那段細節一定要傳到畫面上**。罐頭訊息蓋掉它的話，
  // 看的人就少了唯一能看出「我名字打錯了」的線索。
  const detailed = D.says(new Error(
    "mail_not_configured：缺 RESEND_API_KEY。Vault 裡現在有：Resend API、BT_MAIL_FROM"));
  assert.match(detailed, /Vault 裡現在有：Resend API、BT_MAIL_FROM/, "資料庫講的細節被蓋掉了");
  assert.match(detailed, /修法/, "細節之外也要說怎麼修");
  assert.doesNotMatch(detailed, /mail_not_configured/, "代碼本身不該留在畫面上");
  assert.match(D.says({ message: "not_director_of:Marketing" }), /不是你這個 team/);
  assert.match(D.says(new Error("form_closed")), /已經關閉/);
  assert.equal(D.says(new Error("某個沒見過的錯")), "某個沒見過的錯",
    "沒對到的錯誤要原樣顯示，不要吞掉");
});

// ── 信件文案（2026-09-08；2026-10-15 搬到 admin/site/，所以這一段用 SITE）────────────────────────────────────────────
const tpl = { kind: "accepted", subject: "Beyond Taiwan：「{活動名稱}」錄取通知",
              body: "{姓名} 你好，\n\n你申請的「{活動名稱}」錄取了。" };

test("四封信都列得出來，而且說得出什麼時候會寄", () => {
  const h = SITE.mailListHTML([tpl], "");
  for (const k of SITE.MAIL_KINDS) {
    assert.match(h, new RegExp(SITE.T(k.label)));
    assert.match(h, new RegExp(SITE.T(k.when).slice(0, 6)));
  }
});

// ⚠ 這一頁的價值全在預覽：代換符號打錯不會壞掉、只會空著。
test("★ 預覽要把代換符號換成範例，而且跟資料庫同一套規則", () => {
  assert.equal(SITE.fillMail("{姓名} 你好，{活動名稱}", "陳小安", "探索營"), "陳小安 你好，探索營");
  assert.equal(SITE.fillMail("{姓名}{姓名}", "A", "B"), "AA", "同一個符號出現兩次都要換");
  assert.equal(SITE.fillMail(null, "A", "B"), "");
  const h = SITE.mailEditHTML("accepted", tpl, "", false);
  assert.match(h, /陳小安 你好/, "預覽沒有把 {姓名} 換掉");
  assert.doesNotMatch(h.split("寄出去會長這樣")[1], /\{姓名\}/, "預覽裡還留著沒換的符號");
});

// ⚠ 「不要回覆這封信」是必要資訊不是禮貌用語：noreply 沒有 MX。
test("★ 信尾是系統加的，預覽看得到但改不掉", () => {
  const h = SITE.mailEditHTML("accepted", tpl, "", false);
  // 2026-11-05：預覽是包好的 HTML（iframe srcdoc），信尾在版型的 footer 裡，跟可編輯的內文分開。
  assert.match(h, /不要回覆這封信/);
  assert.match(h, /<iframe class="mailframe"[^>]*srcdoc="/, "預覽是包好的版型");
  assert.match(h, /border-top:1px solid #C6C6C6;[^"]*&quot;&gt;不要回覆這封信/, "信尾在 footer 那一格，不在內文裡");
  assert.match(h, /寫死的程式/, "要說出來版型改不掉，改的是字");
  // 家長那封的結尾不一樣（它不是「不要回覆」，是「不需要回覆或簽名」）
  assert.match(SITE.mailTail("guardian"), /不需要回覆或簽名/);
  assert.match(SITE.mailTail("accepted"), /不要回覆這封信/);
});

test("邀請面試那封的預覽要帶出 Cal 連結那一段（那是系統加的）", () => {
  assert.match(SITE.mailEditHTML("interview", { kind: "interview", subject: "x", body: "y" }, "", false),
    /cal\.com/);
});

test("信件文案那個分頁只有 Co-President 看得到", () => {
  assert.doesNotMatch(SITE.tabsHTML("res", false), /data-t="mail"/);
  assert.match(SITE.tabsHTML("res", true), /data-t="mail"/);
});

// 2026-11-06 自動儲存：信件文案沒有「存起來」鈕了，六格在 data-autosave="mail-save" 容器裡（data-k 是哪一封），改了就存。
test("信件文案：六格在自動儲存的容器裡，沒有存起來鈕", () => {
  const h = SITE.mailEditHTML("accepted", tpl, "", false);
  assert.match(h, /<div data-autosave="mail-save" data-k="accepted">/);
  assert.doesNotMatch(h, /data-act="mail-save"/);
  assert.match(h, /<span class="autosave" data-for="mail-save">/);
  for (const n of ["subject", "body", "button_label", "subject_en", "body_en", "button_label_en"]) assert.match(h, new RegExp(`name="${n}"`), n);
});

// 2026-10-29 邀請信在信件文案裡是第五種，五個代換符號，預覽用範例填。
test("★ 信件文案第五種：邀請信，五個代換符號、預覽有連結、{link} 一定要在的提醒", () => {
  assert.ok(SITE.MAIL_KINDS.some(k => k.v === "invite"));
  assert.equal(SITE.fillInvite("{name}/{position}/{term}/{link}/{sender}", { name: "A", position: "B", term: "C", link: "D", sender: "E" }), "A/B/C/D/E");
  assert.equal(SITE.fillInvite("{name}{name}"), "Mei WuMei Wu", "沒給範例就用內建的");
  const h = SITE.mailEditHTML("invite", { kind: "invite", subject: "Hi {name}", body: "{sender} invites you: {link}" }, "", false);
  assert.match(h, /&lt;h1 [\s\S]*?&gt;Hi Mei Wu&lt;\/h1&gt;/, "主旨變成版型的標題（srcdoc 裡是跳脫過的）");
  assert.match(h, /Paul Wang invites you: https:\/\/beyondtaiwannpo\.com\/app\/\?invite=bt-a1b2c3d4/);
  assert.match(h, /href=&quot;https:\/\/beyondtaiwannpo\.com\/app\/\?invite=bt-a1b2c3d4&quot;[\s\S]*?&gt;接受邀請&lt;\/a&gt;/, "按鈕連到邀請、字是預設的「接受邀請」");
  assert.match(h, /\{link\}/, "提醒裡講 {link} 一定要在");
  assert.doesNotMatch(h, /\{姓名\}/, "邀請信不用舊的兩個符號");
});

// ── 送出確認信（2026-12-21-form-received-mail.sql）──
test("確認信：表單設定有開關（資料庫有那一欄才畫），信件文案多一封、按鈕連到 /app/", () => {
  const base = { id: "f1", team: "Curriculum", title: "探索營", status: "draft", lang: "zh" };
  assert.doesNotMatch(M.formHTML(base, [], true, [], "", false), /id="fconfirm"/, "舊資料庫沒有那一欄就不畫");
  const on = M.formHTML({ ...base, max_responses: null, hidden_fields: [], confirm_mail: true }, [], true, [], "", false);
  assert.match(on, /id="fconfirm"[^>]*checked/);
  assert.match(on, /不帶答案/);
  assert.match(M.formHTML({ ...base, confirm_mail: false }, [], false, [], "", false), /id="fconfirm"[^>]* disabled/);
  assert.ok(SITE.MAIL_KINDS.some(k => k.v === "received"));
  assert.equal(SITE.mailButtonLabel("received", "zh"), "看我的申請");
  assert.equal(SITE.MAIL_SAMPLE_URL.received, "https://beyondtaiwannpo.com/app/");
});

// ── 上傳檔案（2026-12-22-form-uploads.sql）──
test("審核那一頁：排版區塊不列、檔案題只有改得動的人有按鈕、隱藏欄位列出來", () => {
  const qs = [{ id: "h", type: "heading", label: "小標題" }, { id: "f", type: "file", label: "成績單" }, { id: "c", type: "consent", label: "同意" }].map(q => M.F.normalize(q));
  const app = { id: "a1", applicant_name: "測試", applicant_email: "t@example.com", status: "received", submitted_at: "2026-11-13T00:00:00Z",
                meta: { from: "ig" }, answers: new Map([["f", "form/user/f-x.pdf"], ["c", "yes"]]) };
  const h = M.appsHTML({ id: "form", title: "x" }, [app], qs, true, new Set(), "all", [], "", false);
  assert.doesNotMatch(h, /<dt>小標題<\/dt>/);
  assert.match(h, /data-act="file-open" data-path="form\/user\/f-x.pdf"/);
  assert.match(h, /from = ig/);
  assert.match(h, /<dd>同意<\/dd>/);
  const ro = M.appsHTML({ id: "form", title: "x" }, [app], qs, false, new Set(), "all", [], "", false);
  assert.doesNotMatch(ro, /file-open/);
  assert.match(ro, /只有改得動這份表單的人打得開/);
});

// 2026-11-24（Paul：「we can delete apply」）：已經掛在上面「近期活動」卡片上的表單，下面「申請」不再列一次。
test("★ /apply/：活動卡片上已經有的表單不再列一次；沒掛在活動上的照舊列；清單空了整段收起來", async () => {
  const { readFileSync } = await import("node:fs");
  const board = { ...form, id: "f2", kind: "board", title: "2027 幹部招募" };
  const up = [{ slug: "camp", form_id: "f1", starts_at: "2027-01-03T01:00:00Z" }, { slug: "talk", form_id: null }];
  assert.deepEqual(A.notOnEventCards([form, board], up).map(f => f.id), ["f2"], "幹部招募沒有活動卡，這裡是它唯一會被看到的地方");
  assert.deepEqual(A.notOnEventCards([form], up), []);
  assert.deepEqual(A.notOnEventCards([form, board], []).map(f => f.id), ["f1", "f2"], "活動那一支載不到：表單全部照列，不能讓人沒地方報名");
  assert.deepEqual(A.notOnEventCards([form], null).map(f => f.id), ["f1"]); assert.deepEqual(A.notOnEventCards(null, up), []);
  const main = readFileSync("apply/src/main.js", "utf8"), page = readFileSync("apply/index.html", "utf8");
  assert.match(main, /const list = UI\.notOnEventCards\(S\.forms, S\.upcoming\);\s+if \(sec\) sec\.hidden = !list\.length;/);
  assert.match(main, /if \(sec\) sec\.hidden = false;\s+if \(S\.view === "done"\)/, "填表、送出、出錯的時候那一段一定要在");
  assert.match(main, /S\.upcoming = split\(evs \|\| \[\]\)\.upcoming;/, "跟上面那一段用同一條規則挑近期活動");
  assert.match(page, /<section class="sec" id="ap-sec">/);
  // 2026-12-09 Paul：/year/ 與 /alumni/「全站的連結都拿掉」，「更多資源」只剩免費資源與認識團隊，上面「看這一年的行程」那顆也拿掉。
  assert.doesNotMatch(page, /href="\.\.\/(year|alumni)\//, "/apply/ 不該再連到活動與計畫或校友航線圖");
  assert.match(page, /<h2><span class="zh">開放時程<\/span><span class="en">When things open<\/span><\/h2>/);
  // 2026-12-08 Paul 的示意圖：報名流程是三個圓加虛線（第一步連到註冊）。
  assert.equal((page.match(/<span class="flow-c c[123]"><svg /g) || []).length, 3, "三個圓各一個圖示");
  // 2026-12-09 Paul：「報名流程可以搬到常見問題裡面的一題嗎？就是如何報名呢？」。不再自己一段，是常見問題的第一題。
  assert.doesNotMatch(page, /id="ap-how"|<h2><span class="zh">報名流程<\/span>/, "報名流程不再自己一段");
  assert.match(page, /<div class="body faq">\s+<!--[\s\S]*?-->\s+<details><summary><span class="zh">如何報名呢？<\/span><span class="en">How do I sign up\?<\/span><\/summary>\s+<ol class="flow">/, "三個圓在常見問題第一題裡面");
  assert.match(page, /<li><a class="flow-s" href="\.\.\/app\/"><span class="flow-c c1">/, "第一步點了去註冊");
  assert.match(page, /\.flow li:not\(:last-child\)::after\{[^}]*border-top:2px dashed var\(--bt-navy\)\}/, "圓跟圓中間是虛線");
  assert.match(page, /\.flow\{--c:clamp\(68px,9vw,112px\);[^}]*max-width:680px\}/, "2026-12-08 Paul：「這個是不是要小一點」，圓最大 112");
  // 開放時程：一排五張扁的白卡，各有一條橘色的帶子，沒有日曆圖示（同一天 Paul：「Caldender icon 拿掉 扁一點 然後一排可以放五個」）。
  const when = page.slice(page.indexOf('<ul class="when">'), page.indexOf("</ul>", page.indexOf('<ul class="when">')));
  assert.deepEqual([...when.matchAll(/<li[^>]*><span class="tag" lang="en">([^<]+)<\/span><small>/g)].map(m => m[1]), ["bootcamp", "mentorship", "internship", "community relations", "recruitment"],
    "2026-12-10：Coffee chat 與 Essay ecosystem 拿掉（「take out coffee chat and essay ecosystem」），七張變五張");
  assert.match(page, /\.when\{grid-template-columns:repeat\(5,minmax\(0,1fr\)\);/, "寬螢幕一排五張");
  assert.deepEqual([...when.matchAll(/<li data-team="mentorship" data-name="([^"]+)">/g)].map(m => m[1]), ["配對"]);
  // 2026-12-09 Paul：「可以點進去有介紹嗎？這跟 team pages 固定在做的應該是要 Link 出一樣的」。HTML 裡不是連結，卡片上寫的是「哪個 team、名字裡有哪幾個字」，
  // upcoming.js 問到後台的固定計畫才包成連結（判斷是 team/src/logic.js 的 programmeFor，test/whats-on.test.mjs 守著）。幹部招募不是活動，沒有。
  assert.deepEqual([...when.matchAll(/<li( data-team="([a-z]+)" data-name="([^"]+)")?>/g)].map(m => m[1] ? m[2] + ":" + m[3] : ""), ["curriculum:探索營", "mentorship:配對", "internship:實習", "cr:講座", ""]);
  assert.doesNotMatch(when, /<a /, "HTML 裡的卡片不是連結，連到哪裡由後台的資料決定");
  const upSrc = readFileSync("apply/src/upcoming.js", "utf8");
  assert.match(upSrc, /programmeFor\(data \|\| \[\], new Date\(\), li\.dataset\.team, li\.dataset\.name\)/);
  assert.match(upSrc, /a\.href = `\.\.\/events\/\?lang=\$\{lang\}#\$\{encodeURIComponent\(e\.slug\)\}`/, "連到活動頁那個計畫，跟團隊頁「固定在做的」同一頁");
  // 2026-12-09 再改（Paul：「can you make these boxes look better? Maybe with better information」）：計畫名稱是卡片上最大的字，哪一種變成左上角一行小字，
  // 後台有這一屆的活動時，卡片上多一顆狀態與最下面一行「下一場」（字在 events/src/ui.js 的 whenCardBits，test/programme-pages.test.mjs 守著）。
  assert.match(upSrc, /const bits = whenCardBits\(editionsOf\(data \|\| \[\], e\.slug\)\.current\[0\] \|\| null\), tag = a\.querySelector\("\.tag"\);/);
  assert.match(upSrc, /a\.insertAdjacentHTML\("beforeend", `<span class="when-next">\$\{bits\.foot\}<\/span>`\);/);
  assert.match(page, /\.when small\{[^}]*font-family:var\(--han\);font-weight:900;font-size:clamp\(20px,2vw,27px\)/, "計畫名稱最大");
  assert.match(page, /\.when b\{[^}]*font-size:15px/, "什麼時候是一行中等大小的字，「日期還沒定」不再是卡片上最大的字");
  assert.doesNotMatch(page, /\.when \.tag\{[^}]*background:var\(--bt-orange\)/, "橘色的帶子拿掉了，哪一種是一行小字");
  assert.match(page, /\.when li\.is-open\{box-shadow:inset 0 0 0 2px var\(--bt-orange\)/, "開放報名中的那一張外面一圈橘色");
  // 同一天：最上面那一句「探索營、導生配對…每學期開始的時候開新的一輪」拿掉；免費資源在這一頁只剩「更多資源」那一格。
  assert.doesNotMatch(page.replace(/<!--[\s\S]*?-->/g, ""), /now-note|每學期開始的時候開新的一輪|還沒開放？先看免費資源|now-more/, "註解以外不該再有這幾樣");
  // 2026-12-10：「更多資源」（Explore more）整段拿掉，常見問題下面改放「追蹤我們」（社群媒體）。
  assert.doesNotMatch(page, /id="ap-any"|Explore more|更多資源<\/span>/, "更多資源那一段拿掉了");
  assert.ok(page.indexOf('id="ap-faq"') < page.indexOf('id="ap-social"') && page.indexOf('id="ap-social"') < page.indexOf("</main>"), "社群媒體在常見問題下面");
  const social = page.slice(page.indexOf('id="ap-social"'), page.indexOf("</main>"));
  assert.equal((social.match(/<a class="soc" href=[^>]+><span class="soc-i"><svg viewBox="0 0 24 24" aria-hidden="true">/g) || []).length, 3, "三張卡各一個圖示（2026-12-10「add icons」）");
  assert.match(social, /<a class="soc" href="https:\/\/www\.instagram\.com\/beyondtaiwan\/" target="_blank" rel="noopener">/);
  assert.match(social, /<a class="soc" href="mailto:main@beyondtaiwannpo\.com">/);
  assert.match(social, /<a class="soc" href="https:\/\/line\.me\/ti\/g2\/D2K2Bwzi2rU1GpPf9LVndlP8fdlivzkbV6UOCQ" target="_blank" rel="noopener">/, "LINE 社群，網址後面的 utm 追蹤參數拿掉了");
  assert.doesNotMatch(when, /<svg/, "日曆圖示拿掉了");
  for (const t of ["探索營", "寒假、暑假", "導生配對計畫", "高中生實習", "每學期一次", "職涯圓桌", "不定期", "幹部招募", "八月、二月"]) assert.ok(when.includes(`<span class="zh">${t}</span>`), "開放時程少了 " + t);
  assert.match(page, /\.when\{grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/, "寬螢幕一排五張（2026-12-10 拿掉兩張，卡片變五張）");
});

// 2026-12-03：Paul 開了一張表、用自己的帳號（幹部）點進去，看到「現在還不能填」加一顆「填我的資料」，按了又回到同一頁。
// 幹部與實習生的帳號沒有學校與年級那兩格（設定頁只給學員），/app/ 也不問他們，直接把人送回這張表，所以那一顆是個迴圈。
// 資料庫送出的時候只要求有名字（submit_application 的 profile_incomplete），學校與年級是這一頁自己多要的。
test("★ 誰可以開始填：學員要姓名、學校、年級；幹部與實習生沒有那兩格，有名字就可以", async () => {
  const ok = A.profileOk;
  assert.equal(ok({ role: "student", name_zh: "王小明", school: "市立建國中學", grade: "g11" }), true);
  assert.equal(ok({ role: "student", name_zh: "王小明", school: "", grade: "g11" }), false, "學員少一格就先補資料");
  assert.equal(ok({ role: "student", name_zh: "王小明", school: "市立建國中學", grade: "" }), false);
  assert.equal(ok({ role: "cadre", name_en: "Paul", school: null, grade: null }), true, "幹部沒有學校與年級可以填，有名字就放行");
  assert.equal(ok({ role: "intern", name_zh: "實習生", school: null, grade: null }), true);
  assert.equal(ok({ role: "cadre", name_zh: "", name_en: "", school: null, grade: null }), false, "沒有名字誰都不行（資料庫也會擋）");
  assert.equal(ok({ role: "alumni", name_en: "Ann", school: null, grade: null }), false, "校友照舊先補資料：/app/ 會問他");
  assert.equal(ok({ role: null, name_zh: "王小明", school: null, grade: null }), false);
  assert.equal(ok(null), false); assert.equal(ok(undefined), false);
  const { readFileSync } = await import("node:fs");
  const main = readFileSync("apply/src/main.js", "utf8");
  // 2026-12-11 速度：「我是誰」跟表單清單同一輪問（whoP），問完的結果放進 S.profileOk。
  assert.match(main, /\.select\("role, name_zh, name_en, school, grade"\)\.eq\("id", user\.id\)\.maybeSingle\(\);\s*\n\s*return \{ user, ok: UI\.profileOk\(p\) \};/);
  assert.match(main, /S\.profileOk = /);
});

test("★ 開放時程與追蹤我們在小螢幕不會剩一張落單（2026-12-12）", async () => {
  const { readFileSync } = await import("node:fs");
  const page = readFileSync("apply/index.html", "utf8");
  // 開放時程：寬螢幕一排五張；1000px 以下一列一張的清單（不再有一排三張、一排兩張）。
  assert.match(page, /\.when\{grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  const mq = page.slice(page.indexOf("@media (max-width:1000px){\n  .when{"));
  assert.match(mq, /^@media \(max-width:1000px\)\{\n  \.when\{grid-template-columns:minmax\(0,1fr\)/, "1000px 以下一列一張");
  assert.doesNotMatch(page, /\.when\{grid-template-columns:repeat\([23],/, "不再有一排三張或兩張");
  // 追蹤我們：夠寬一排三張，不然一列一張；不再用 auto-fit 放得下幾張排幾張。
  assert.match(page, /#ap-social \.tiles\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(page, /@container \(min-width:820px\)\{\n  #ap-social \.tiles\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}/);
  assert.match(page, /#ap-social \.tiles li\{display:flex\}/, "三張一樣高");
  // email 只會在 @ 後面換行，不會從中間斷。
  assert.match(page, /<small>main@<wbr>beyondtaiwannpo\.com<\/small>/);
  assert.match(page, /#ap-social \.tiles a small\{overflow-wrap:normal;word-break:keep-all\}/);
});
