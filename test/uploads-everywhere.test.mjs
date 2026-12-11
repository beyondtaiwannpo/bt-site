// 每一種表單都可以上傳檔案（2027-03-08，supabase/migrations/2027-03-08-uploads-everywhere.sql）。
// 這裡守畫面與路徑那一半：編輯器給得出「上傳檔案」、三個填寫頁把檔案傳到對的 bucket 與對的資料夾、
// 結果頁只有路徑落在對的資料夾才給「打開檔案」、個人連結不再把上傳題濾掉。
// 誰讀得到、誰傳得進去那一半在資料庫，scripts/db/smoke.sh 的 2027-03-08 那一段守著。資料全是假的。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import * as F from "../shared/forms.js";
import * as RC from "../admin/records/src/ui.js";
import * as TF from "../admin/team-forms/src/ui.js";
import * as P from "../profile/src/ui.js";
import * as FB from "../feedback/src/ui.js";

const src = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const FORM = "11111111-0000-4000-8000-000000000001", Q = "22222222-0000-4000-8000-000000000002";
const UID = "33333333-0000-4000-8000-000000000003", OTHER = "44444444-0000-4000-8000-000000000004";
const HASH = "a".repeat(64);

test("★ shared/forms.js 照舊不 import 任何東西、不提 supabase；fileIn 只認三段、在這份表單、對的資料夾", () => {
  const s = src("shared/forms.js");
  assert.doesNotMatch(s, /^\s*import\s/m); assert.doesNotMatch(s, /supabase/i);
  const p = `${FORM}/${UID}/${Q}-abcdefgh.pdf`;
  assert.equal(F.fileIn(p, FORM, UID), true);
  assert.equal(F.fileIn(p, FORM, F.UUID_RE), true);
  assert.equal(F.fileIn(p, FORM, OTHER), false, "別人的資料夾");
  assert.equal(F.fileIn(p, OTHER, UID), false, "別的表單");
  assert.equal(F.fileIn(`${FORM}/${UID}/x/${Q}-a.pdf`, FORM, UID), false, "多一層");
  assert.equal(F.fileIn(`${FORM}/../${Q}-a.pdf`, FORM, ".."), false, "..");
  assert.equal(F.fileIn(`${FORM}/${UID}/`, FORM, UID), false, "沒有檔名");
  assert.equal(F.fileIn(`${FORM}/王小明/${Q}-a.pdf`, FORM, F.UUID_RE), false, "資料夾不是亂數");
  assert.equal(F.fileIn(`${FORM}/${HASH}/${Q}-a.pdf`, FORM, F.HASH_RE), true);
  assert.equal(F.fileIn("", FORM, UID), false); assert.equal(F.fileIn(null, FORM, UID), false);
});

test("★ 三個編輯器都給得出「上傳檔案」；內部表單匿名的時候不給", () => {
  assert.ok(RC.TYPES.includes("file"));
  assert.ok(TF.TYPES.includes("file"));
  assert.ok(!TF.typesFor({ anonymous: true }).includes("file"));
  assert.ok(TF.typesFor({ anonymous: false }).includes("file"));
  assert.ok(TF.typesFor(null).includes("file"));
});

test("★ 回饋表：傳到 rc-uploads，路徑是 <表單>/<這一頁的亂數>/<題目>-<亂數>，不放原本的檔名", () => {
  const m = src("feedback/src/main.js");
  assert.match(m, /onUpload: upload/);
  assert.match(m, /supabase\.storage\.from\("rc-uploads"\)\.upload\(path, file, \{ upsert: false/);
  assert.match(m, /F\.uploadPath\(formId\(\), FOLDER, q\.id, file\.name\)/);
  assert.match(m, /const FOLDER = UI\.newFolder\(\)/);
  const d = FB.newFolder(webcrypto);
  assert.match(d, F.UUID_RE);
  assert.notEqual(d, FB.newFolder(webcrypto), "每次都不一樣");
  assert.match(FB.newFolder({ getRandomValues: b => webcrypto.getRandomValues(b) }), F.UUID_RE, "沒有 randomUUID 的瀏覽器也是同樣的形狀");
  const p = F.uploadPath(FORM, d, Q, "王小明的成績單.pdf", "zz12ab34");
  assert.equal(p, `${FORM}/${d}/${Q}-zz12ab34.pdf`);
  assert.ok(!p.includes("王小明"));
  assert.ok(RC.rcFileOk(p, FORM, "post-event"));
});

test("★ 內部表單：傳到 team-form-uploads，資料夾是自己的帳號 id；讀者預覽不給傳", () => {
  const d = src("admin/team-forms/src/data.js"), m = src("admin/team-forms/src/main.js");
  assert.match(d, /supabase\.storage\.from\("team-form-uploads"\)\.upload\(path, file, \{ upsert: false/);
  assert.match(d, /F\.uploadPath\(formId, userId, q\.id, file\.name\)/);
  assert.match(d, /from\("team-form-uploads"\)\.createSignedUrl\(path, 60\)/);
  assert.match(m, /onUpload: d\.can_submit && S\.user \? \(q, file\) => D\.uploadFile\(d\.form\.id, S\.user\.id, q, file\) : null/);
  assert.match(d, /\["anon_file_q", "says\.anonFile"\]/);
});

test("★ 回饋表與個人連結的結果：只有管紀錄的人有「打開檔案」，路徑要在對的資料夾", () => {
  const fq = { id: Q, type: "file", label: "附件" };
  const good = `${FORM}/${UID}/${Q}-abcdefgh.pdf`;
  const r = rs => ({ form: { id: FORM, kind: "post-event", anonymous: false, title: "x" }, questions: [fq], responses: rs });
  const resp = v => [{ id: "r1", name: "假的人", created_at: "2027-03-08T00:00:00Z", answers: { [Q]: v } }];
  const on = RC.resultsHTML(r(resp(good)), "", {}, true);
  assert.match(on, new RegExp(`data-act="rc-file-open" data-path="${good}"`));
  const off = RC.resultsHTML(r(resp(good)), "", {}, false);
  assert.doesNotMatch(off, /rc-file-open/); assert.ok(off.includes(RC.T("file.locked")));
  const bad = `${OTHER}/${UID}/${Q}-abcdefgh.pdf`;
  assert.doesNotMatch(RC.resultsHTML(r(resp(bad)), "", {}, true), /rc-file-open/, "別的表單的路徑不給鈕");
  assert.doesNotMatch(RC.resultsHTML(r(resp(`${FORM}/王小明/${Q}-a.pdf`)), "", {}, true), /rc-file-open/, "資料夾不是亂數");
  // 個人連結那一套：資料夾是 64 位的雜湊，亂數不算
  assert.equal(RC.rcFileOk(`${FORM}/${HASH}/${Q}-a.pdf`, FORM, "profile"), true);
  assert.equal(RC.rcFileOk(good, FORM, "profile"), false);
  // 好幾格的題，一格是上傳：只有那一格是鈕
  const gq = { id: Q, type: "short", label: "學校與證明", config: { box: { kind: "short", placeholder: "學校" }, extra: [{ kind: "file", placeholder: "證明" }] } };
  const h = RC.fileAnsHTML(gq, `學校：某高中｜證明：${good}`, FORM, "post-event", true);
  assert.match(h, /data-act="rc-file-open"/); assert.match(h, /某高中/);
  assert.equal(RC.fileAnsHTML({ id: Q, type: "short" }, "隨便", FORM, "post-event", true), null, "沒有上傳格的題照原本的樣子");
});

test("★ 一個人的頁面「他填的答案」：上傳題給「打開檔案」，只給管紀錄的人、只認那一套與雜湊資料夾", () => {
  const p = `${FORM}/${HASH}/${Q}-abcdefgh.pdf`;
  const d = { profile: { story: { cv: p, talk: "講題" }, story_q: {
    cv: { label: "履歷", type: "file", ord: 2, set: "講者", form_id: FORM },
    talk: { label: "講了什麼", type: "short", ord: 1, set: "講者", form_id: FORM } } } };
  const sets = RC.answerSets(d.profile);
  assert.deepEqual(sets[0].rows.find(r => r.key === "cv"), { key: "cv", label: "履歷", answer: p, ord: 2, type: "file", form_id: FORM });
  assert.ok(!("type" in sets[0].rows.find(r => r.key === "talk")), "其他題的樣子不變");
  const on = RC.personStoryHTML(d, true);
  assert.match(on, new RegExp(`data-act="rc-file-open" data-path="${p}"`));
  assert.doesNotMatch(RC.personStoryHTML(d, false), /rc-file-open/);
  const other = { profile: { story: { cv: `${OTHER}/${HASH}/${Q}-a.pdf` }, story_q: { cv: { label: "履歷", type: "file", ord: 1, set: "講者", form_id: FORM } } } };
  assert.doesNotMatch(RC.personStoryHTML(other, true), /rc-file-open/, "路徑在別的一套底下不給鈕");
  const m = src("admin/records/src/main.js"), dj = src("admin/records/src/data.js");
  assert.match(m, /UI\.resultsHTML\(S\.results, S\.msg, S\.more, !!\(S\.boot && S\.boot\.can_manage\)\)/);
  assert.match(m, /act === "rc-file-open"[\s\S]{0,200}window\.open\("", "_blank"\)/, "先開空分頁再填網址");
  assert.match(dj, /from\("rc-uploads"\)\.createSignedUrl\(path, 60\)/);
  assert.match(src("admin/records/src/ui.js"), /personStoryHTML\(d, manage\)/);
});

test("★ 內部表單的結果：改得動的人才有「打開檔案」，路徑要在填的那個人自己的資料夾", () => {
  const fq = { id: Q, type: "file", label: "附件" };
  const good = `${FORM}/${UID}/${Q}-abcdefgh.pdf`;
  const mk = (v, canEdit, uid = UID) => ({ form: { id: FORM, title: "x", status: "open", anonymous: false }, can_edit: canEdit, questions: [fq],
    responses: [{ id: "r1", user_id: uid, name: "假的人", team: "", created_at: "2027-03-08T00:00:00Z", answers: { [Q]: v } }], pending: [] });
  assert.match(TF.resultsHTML(mk(good, true), "", {}), new RegExp(`data-act="tf-file-open" data-path="${good}"`));
  const ro = TF.resultsHTML(mk(good, false), "", {});
  assert.doesNotMatch(ro, /tf-file-open/); assert.ok(ro.includes(TF.T("file.locked")));
  assert.doesNotMatch(TF.resultsHTML(mk(good, true, OTHER), "", {}), /tf-file-open/, "放在別人資料夾的路徑不給鈕");
  assert.doesNotMatch(TF.resultsHTML(mk(good, true, ""), "", {}), /tf-file-open/, "沒有 user_id（匿名）就不給");
  assert.match(src("admin/team-forms/src/main.js"), /act === "tf-file-open"[\s\S]{0,200}window\.open\("", "_blank"\)/);
});

test("★ 個人連結：上傳題不再被濾掉；路徑用連結的雜湊，傳到排前面那一套；token 不進路徑", async () => {
  const A = "aaaaaaaa-0000-4000-8000-00000000000a", B = "bbbbbbbb-0000-4000-8000-00000000000b";
  const QA = "aaaaaaaa-0000-4000-8000-0000000000a1", QB = "bbbbbbbb-0000-4000-8000-0000000000b1", QG = "bbbbbbbb-0000-4000-8000-0000000000b2";
  const set = (id, qs) => ({ id, title: id.slice(0, 4), intro: "", lang: "zh", questions: qs });
  const SV = { person: { name_zh: "假", name_en: "", school: "" }, profile: { story: {} }, contacts: {}, education: [], career: [], events: [],
    sets: [set(A, [{ id: QA, ord: 1, key: "cv", type: "file", label: "履歷", required: false, options: [], config: {}, logic: [] }]),
           set(B, [{ id: QB, ord: 1, key: "cv", type: "file", label: "履歷", required: false, options: [], config: {}, logic: [] },
                   { id: QG, ord: 2, key: "proof", type: "short", label: "學校與證明", required: false, options: [],
                     config: { box: { kind: "short", placeholder: "學校" }, extra: [{ kind: "file", placeholder: "證明" }] }, logic: [] }])] };
  const s = P.fromServer(SV);
  assert.ok(P.setInputs(s).some(q => q.type === "file"), "上傳題留著");
  assert.match(P.formHTML(s, { step: 4, en: false, errors: {}, meta: {} }) + "", /type="file"|data-fxup/, "畫面上有上傳那一格");
  // 兩套用同一個代號：傳到排前面那一套那一題
  assert.deepEqual(P.uploadTarget(s, QB), { formId: A, qid: QA });
  assert.deepEqual(P.uploadTarget(s, QG), { formId: B, qid: QG });
  const TOKEN = "t".repeat(40);
  const h = await P.linkHash(TOKEN, webcrypto.subtle);
  assert.match(h, F.HASH_RE);
  assert.equal(h, (await import("node:crypto")).createHash("sha256").update(TOKEN).digest("hex"), "跟資料庫的 sha256 一樣");
  const path = P.filePath(s, QB, h, "我的履歷.pdf", "rand1234");
  assert.equal(path, `${A}/${h}/${QA}-rand1234.pdf`);
  assert.ok(!path.includes(TOKEN) && !path.includes("履歷"));
  assert.equal(P.filePath(s, QB, "not-a-hash", "a.pdf"), "", "沒有雜湊就沒有路徑");
  assert.ok(RC.rcFileOk(path, A, "profile"));
  // 傳好了：同一個代號的兩題一起記；好幾格的題記進那一筆那一格
  const s2 = P.putFile(s, QB, 0, null, path);
  assert.equal(s2.answers[QA], path); assert.equal(s2.answers[QB], path);
  const s3 = P.putFile(s2, QG, 0, 1, `${B}/${h}/${QG}-x.pdf`);
  assert.equal(s3.answers[QG][0][1], `${B}/${h}/${QG}-x.pdf`);
  // 送出去的 story 裡有那個路徑
  const pay = P.toPayload(s3);
  assert.equal(pay.story.cv, path);
  // main.js：change 事件才傳，傳到 rc-uploads，不用 upsert
  const m = src("profile/src/main.js");
  assert.match(m, /supabase\.storage\.from\("rc-uploads"\)\.upload\(path, file, \{ upsert: false/);
  assert.match(m, /S\.hash = await UI\.linkHash\(token\(\)\)/);
  assert.match(m, /if \(el\.type === "file"\) \{ if \(e\.type === "change" && el\.dataset\.fxup\) onFile\(el\); return; \}/);
  assert.doesNotMatch(src("profile/src/ui.js"), /q\.type !== "file"/, "不再濾掉上傳題");
});
