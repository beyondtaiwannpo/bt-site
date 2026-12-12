// 登入的人在 /profile/ 看到的「我的檔案」與第一次的導覽（2026-12-11，profile/src/record.js、tour.js、2027-03-16-my-record.sql）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";
import * as R from "../profile/src/record.js";
import * as T from "../profile/src/tour.js";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const SETS = [
  { id: "s1", title: "關於你", lang: "zh", for_labels: ["everyone"], questions: [
    { id: "q-n", type: "short", label: "名字", required: true, config: { to: "name_zh" } },
    { id: "q-c", type: "short", label: "在哪裡長大", config: {} }] },
  { id: "s2", title: "同意", lang: "zh", for_labels: ["everyone"], questions: [{ id: "q-f", type: "consent", key: "offer_speak", label: "願意分享", config: {} }] },
];
const DATA = { person: { name_zh: "測試朋友", name_en: "Test Friend" }, profile: { more_v: 2, city: "花蓮", offer_speak: true, contact_ok: true, updated_at: "x" }, contacts: { email: "a@example.com" }, sets: SETS };
const ROWS = { v: 1, schools: [{ name: "BT 記的大學", level: "university", from: 2024, to: null }, { name: "自己填的高中", level: "high", from: 2021, to: 2024 }], work: [] };
const INFO = { v: 1, labels: [{ label: "student", since: 2023, current: false, detail: "內部" }, { label: "nope" }], events: [{ title_zh: "探索營", title_en: "Bootcamp", starts_at: "2023-10-21T02:00:00Z", role: "student" }], kept: { schools: ["bt 記的大學"], work: [] } };
const mk = info => P.withRecord(P.fromServer(DATA, ROWS, { v: 1 }, { v: 1 }), ROWS, info === undefined ? INFO : info);
const page = (s, en, extra) => P.formHTML(s, Object.assign({ step: 1, en, meta: { self: true } }, extra));

test("★ 登入的人第一頁是「我的檔案」，五塊都在；拿連結的人照舊是問卷", () => {
  const s = mk();
  assert.deepEqual(P.tabsOf(s).map(x => x.k), ["record", "set"], "「更多關於你」那一套跟「我的檔案」問一樣的事，登入的人不再看到；同意那一頁留著");
  for (const en of [false, true]) {
    const h = page(s, en);
    for (const k of ["contacts", "schools", "work", "bt"]) assert.ok(h.includes(`aria-labelledby="pf-s-${k}"`), k);
    for (const n of ["name_zh", "name_en", "nickname", "how_known", "city", "country", "field", "bio", "contacts.email", "contacts.whatsapp", "rec.schools.0.name"]) assert.ok(h.includes(`name="${n}"`), n);
    for (const m of h.matchAll(/<(?:input|textarea|select)[^>]* id="([^"]+)"/g)) assert.ok(h.includes(`for="${m[1]}"`), m[1] + " 沒有 label");
    assert.doesNotMatch(h, /[—–]|undefined|NaN|\{\w+\}/);
  }
  assert.deepEqual(P.tabsOf(P.fromServer(DATA, ROWS, { v: 1 }, { v: 1 })).map(x => x.k), ["set", "set"]);
  assert.equal(P.withRecord(P.fromServer(DATA, null, null, null), null, null).rec, undefined, "資料庫少了哪一支就照舊是問卷");
});

test("標籤與活動：只畫認得的，不畫 BT 內部的補充；那一支還沒跑就少這一塊", () => {
  const h = page(mk(), true);
  assert.match(h, /Former student<\/b> <span>since 2023/); assert.match(h, /Bootcamp<\/b><span>2023-10-21 · Student/);
  assert.doesNotMatch(h, /內部|nope/);
  assert.doesNotMatch(page(mk(null), true), /pf-s-bt/);
  assert.match(page(mk({ v: 1, labels: [], events: [] }), true), /Nothing here yet/);
});

test("★ 存：沒改學校就不送學校；五個同意照現在的值送，不會因為存這一頁被取消", () => {
  const s = mk(), p = P.savePayload(s, DATA.profile);
  assert.equal(p.rows, null);
  assert.equal(p.profile.offer_speak, true); assert.equal(p.profile.contact_ok, true);
  assert.equal("education" in p.profile || "career" in p.profile, false);
  const t = { ...s, rec: R.addRow(s.rec, "work") };
  assert.equal(P.savePayload(t, DATA.profile).rows, null, "空白的一筆不算改");
  const f = [{ name: "rec.on", value: "1" }, { name: "rec.work.0.org", value: " Cafe " }, { name: "rec.work.0.from", value: "2023" }, { name: "name_zh", value: "新名字" }];
  const u = P.readRecord(f, t), q = P.savePayload(u, DATA.profile);
  assert.deepEqual(q.rows, { work: [{ org: "Cafe", title: "", from: "2023", to: "" }] });
  assert.equal(q.profile.name_zh, "新名字", "問卷裡同一格名字的舊答案不會蓋回來");
  assert.deepEqual(P.savePayload({ ...s, rec: R.delRow(s.rec, "schools", 1) }, DATA.profile).rows.schools.map(r => r.name), ["BT 記的大學"]);
});

test("BT 記的那一筆：名字鎖住、沒有「拿掉」；自己填的有", () => {
  const h = page(mk(), false), li = h.split('data-rec-row="').slice(1);
  assert.match(li[0], /readonly/); assert.doesNotMatch(li[0].split("</li>")[0], /data-rec-del/);
  assert.doesNotMatch(li[1].split("</li>")[0], /readonly/); assert.match(li[1], /data-rec-del="schools:1"/);
});

test("檢查：年份倒過來、學校沒名字掛在那一塊；問卷裡已經搬過來的必填題不擋", () => {
  const s = mk(); s.rec = { ...s.rec, schools: [{ name: "X", level: "", from: "2024", to: "2020" }] };
  assert.equal(P.validate(s, 1, true).errors["rec.schools"], "years_backwards");
  s.rec = { ...s.rec, schools: [{ name: "", level: "", from: "2020", to: "" }] };
  assert.equal(P.validate(s, 1, true).errors["rec.schools"], "row_need_school");
  const n = mk(); n.name_zh = ""; assert.equal(P.validate(n, 1, true).ok, true, "還有英文名字");
  n.name_en = ""; assert.equal(P.validate(n, 1, true).errors.name_en, "need_name");
  assert.equal(R.photoProblem({ type: "image/gif", size: 1 }), "photo_type"); assert.equal(R.photoProblem({ type: "image/png", size: 6e6 }), "photo_big"); assert.equal(R.photoProblem({ type: "image/png", size: 9 }), "");
});

test("★ 草稿只記改過的那一半：BT 在這中間加的學校，舊草稿不會蓋掉", () => {
  const s = mk(); assert.deepEqual(R.recKeep(s.rec), { photo: "" });
  const d = R.recKeep(R.delRow(s.rec, "schools", 1)); assert.deepEqual(Object.keys(d).sort(), ["photo", "schools"]);
  const back = R.recDraft(mk().rec, d); assert.equal(back.schools.length, 1); assert.deepEqual(R.recRows(back).schools.length, 1);
});

test("問卷那幾頁不再問第二次：沒有同意題的「給每個人」那一套整套不畫；給講者的那一套留著，裡面搬到「我的檔案」的題目不畫", () => {
  assert.deepEqual(mk().sets.map(x => x.id), ["s2"]);
  const sp = { ...SETS[0], id: "s3", title: "講者的題目", for_labels: ["speaker"] }, data = { ...DATA, sets: [...SETS, sp] };
  const s = P.withRecord(P.fromServer(data, ROWS, { v: 1 }, { v: 1 }), ROWS, INFO);
  assert.deepEqual(P.tabsOf(s).map(x => x.k), ["record", "set", "set"]);
  assert.deepEqual([...P.covered(s)], ["q-n"]);
  const h = page(s, false, { step: P.tabsOf(s).findIndex(x => x.set && x.set.id === "s3") + 1 }); assert.doesNotMatch(h, /data-fx="q-n"/); assert.match(h, /data-fx="q-c"/);
});

test("★ 滿 18 歲那一題要是在「給每個人」的那一套裡，搬到同意那一頁，不會跟著消失", () => {
  const adult = { id: "q-18", key: "over18", type: "consent", label: "我已經滿 18 歲", config: {} };
  const data = { ...DATA, sets: [{ ...SETS[0], questions: [...SETS[0].questions, adult] }, SETS[1]] };
  const s = P.withRecord(P.fromServer(data, ROWS, { v: 1 }, { v: 1 }), ROWS, INFO);
  assert.deepEqual(s.sets.map(x => x.id), ["s2"]); assert.ok(s.sets[0].questions.some(q => q.key === "over18"));
});

test("★ 每一種帳號的「我的檔案」是同一頁：一樣的分頁、一樣的格子，只有照片底下那一句與登出鈕不同（2026-12-12 Paul）", () => {
  const names = h => [...h.matchAll(/ name="([^"]+)"/g)].map(m => m[1]);
  const want = names(page(mk(), true, { meta: { self: true, me: { role: "connection" } } }));
  assert.ok(want.length > 10);
  for (const role of ["cadre", "alumni", "intern", "student"]) {
    const h = page(mk(), true, { meta: { self: true, me: { role } } });
    assert.deepEqual(names(h), want, role); assert.equal((h.match(/data-go="/g) || []).length, 2, role);
    assert.equal(/data-nav="signout"/.test(h), role === "cadre", role + "：幹部的頂欄沒有登出，所以這一頁有");
    assert.match(h, /href="\.\.\/settings\//, role);
  }
});

test("★ 名字與照片存好之後也放上他的帳號（頂欄、團隊頁讀的是那一份）；沒跟上就講一句，不說沒存", () => {
  const m = read("profile/src/main.js"), fn = m.slice(m.indexOf("async function syncAccount"), m.indexOf("const small ="));
  assert.match(fn, /if \(!S\.self \|\| !S\.me\) return true;/, "拿連結的人不碰任何帳號");
  assert.equal((fn.match(/\.from\("profiles"\)\.update\(\{/g) || []).length, 3); assert.equal((fn.match(/\.eq\("id", S\.uid\)/g) || []).length, 3, "只寫自己那一列");
  assert.match(fn, /me\.role === "cadre"\s*\? await supabase\.from\("profiles"\)\.update\(\{ avatar: avatar, public_profile: true \}\)/);
  assert.match(m, /S\.owe = same \? null : pic;/, "下一次存再試一次");
  for (const en of [false, true]) assert.notEqual(P.t("savedNoPic", en), P.t("saved", en));
});

test("★ 導覽：每一步都有中英兩句，指的東西頁面上真的有；沒有同意那一頁就少一步", () => {
  const s = mk(), h = page(s, true), at = P.consentAt(s); assert.equal(at, 2);
  const steps = T.stepsFor(at); assert.deepEqual(steps.map(x => x.k), ["hi", "photo", "name", "contacts", "rows", "consent", "save"]);
  assert.deepEqual(T.stepsFor(0).map(x => x.k).includes("consent"), false);
  for (const need of ['class="pf-pic"', 'id="pf-tour-name"', 'aria-labelledby="pf-s-contacts"', 'aria-labelledby="pf-s-schools"', 'data-go="2"', 'data-nav="save"', 'data-nav="tour"']) assert.ok(h.includes(need), need);
  for (const en of [false, true]) steps.forEach((x, i) => {
    const c = T.cardHTML(steps, i, en, "<b>A</b>"); assert.doesNotMatch(c, /[—–]|undefined|\{\w+\}|<b>A/);
    if (en) assert.doesNotMatch(c, /[一-鿿]/);
    assert.equal(/data-tour="back"/.test(c), i > 0); assert.equal(/data-tour="next"/.test(c), i < steps.length - 1); assert.match(c, /data-tour="end"/);
  });
});

test("導覽：看過就記住（鑰匙裡沒有帳號 id）；小卡永遠留在畫面裡、不蓋到框起來的那一塊", () => {
  const m = new Map(), st = { getItem: k => m.get(k) || null, setItem: (k, v) => m.set(k, v) }, uid = "11111111-2222-3333-4444-555555555555";
  assert.equal(T.seen(uid, st), false); T.markSeen(uid, st); assert.equal(T.seen(uid, st), true); assert.equal(T.seen("別人", st), false);
  assert.ok(![...m.keys()].join().includes(uid.slice(0, 8)));
  assert.equal(T.seen(uid, { getItem() { throw new Error("擋了"); } }), false);
  for (const [vw, vh] of [[375, 667], [768, 1024], [1180, 800]]) for (const r of [{ left: 20, top: 100, width: 300, height: 60 }, { left: 20, top: 24, width: 300, height: 2000 }, { left: 20, top: vh - 70, width: 90, height: 50 }, { left: 20, top: vh + 900, width: 90, height: 50 }]) {
    const p = T.place(r, vw, vh, 351, 310); assert.ok(p.card.y >= 12 && p.card.y + 310 <= vh && p.card.x >= 0 && p.card.x + 351 <= vw, JSON.stringify([vw, vh, r, p]));
    if (r.top < vh) assert.ok(p.card.y >= p.hole.y + p.hole.h || p.card.y + 310 <= p.hole.y, "蓋到了 " + JSON.stringify([vw, vh, r, p]));
  }
});

test("遷移檔：只給登入的人、只回自己那一列、不回補充說明", () => {
  const q = read("supabase/migrations/2027-03-16-my-record.sql");
  assert.match(q, /revoke all on function public\.rc_my_record\(\) from public, anon;/);
  assert.match(q, /where profile_id = v_uid and forgotten_at is null/);
  assert.doesNotMatch(q, /\n\s*(insert|update|delete|create policy|drop policy)\b/i);
  assert.match(read("profile/src/main.js"), /S\.self \? supabase\.rpc\("rc_my_record"\)/);
});
