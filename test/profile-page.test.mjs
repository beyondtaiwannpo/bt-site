// /profile/ 個人連結的填寫頁（2027-01-03，遷移檔 2027-01-03-people-network.sql）：profile/src/ui.js 的純函式與 HTML 外殼。
// 資料全是假的（public repo，不放真人的名字）。★ 是資料庫的規矩要前端配合的那幾條，壞了會刪到別人的資料或收回別人的同意。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";

const TOKEN = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ID1 = "11111111-1111-4111-8111-111111111111", ID2 = "22222222-2222-4222-8222-222222222222", ID3 = "33333333-3333-4333-8333-333333333333";
// rc_public_profile 回的形狀
const SERVER = {
  person: { name_zh: "測試講者", name_en: "Test Speaker", school: "Example Senior High School" },
  profile: { photo_url: null, city: "Madison", country: "USA", job_title: "Engineer", job_org: "Example Corp", field: "Robotics", bio: "A short bio.",
             story: { turning: "A fake turning point." }, offer_speak: true, offer_mentor: false, contact_ok: false, share_profile: false, share_story: true,
             consent_at: "2027-01-01T00:00:00Z", done_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:00Z" },
  contacts: { email: "speaker@example.com", phone: "+1 608 555 0100" },
  education: [{ id: ID1, kind: "graduated", institution: "Example University", major: "Physics", title: "BSc", year: 2019 },
              { id: ID2, kind: "enrolled", institution: "Example Institute", major: "Robotics", title: "PhD", year: 2028 }],
  career: [{ id: ID3, institution: "Old Example Ltd", title: "Intern", year: 2018 }],
  events: [{ title_zh: "寒假探索營（假）", title_en: "Winter Camp (fake)", starts_at: "2027-01-03T01:00:00Z" }],
  expires_at: "2027-04-03T00:00:00Z",
};
const NOW = "2026-12-20T00:00:00Z";
const metaOf = d => ({ events: d.events, photo_url: d.profile.photo_url, expires_at: d.expires_at, done_at: d.profile.done_at, now: NOW });
// 2026-12-11：「學經歷」那一頁拿掉了，SERVER 這個沒有題目的人只剩兩個分頁（關於我、你的故事）。
const allSteps = (state, en, extra) => [1, 2].map(step => P.formHTML(state, Object.assign({ step, en, meta: metaOf(SERVER) }, extra || {}))).join("\n");

test("★ 送出去的那一份：名字、現在、故事、聯絡方式、五個旗標每一次都在；學校、學歷、經歷那幾段不送", () => {
  // 2027-02-07：公開、引用、再聯絡那三個不看畫面，照資料庫現在那一份算（P.shareOut）：存過的人照舊。SERVER 是存過的。
  const p = P.toPayload(Object.assign(P.fromServer(SERVER), { adult: true }), SERVER.profile);
  assert.deepEqual(Object.keys(p).sort(), ["adult", "contact_ok", "contacts", "name_en", "name_zh", "offer_mentor", "offer_speak", "profile", "share_profile", "share_story", "story"]);
  // 2026-12-11：「學經歷」那一頁拿掉了。這幾段沒送，資料庫就不會動它們（有送的那一段才整段換掉）。
  for (const k of ["school", "education", "career", "more"]) assert.equal(k in p, false, k + " 不送");
  assert.deepEqual(p.profile, { city: "Madison", country: "USA", job_title: "Engineer", job_org: "Example Corp", field: "Robotics", bio: "A short bio." });
  assert.deepEqual(Object.keys(p.story), P.STORY_KEYS, "故事那一段六個鍵都送，資料庫才是整段換掉");
  assert.equal(p.story.turning, "A fake turning point.");
  for (const k of P.FLAGS) assert.equal(typeof p[k], "boolean", k + " 每一次都要送");
  assert.deepEqual(P.FLAGS.map(k => p[k]), [false, true, false, true, false]);
  assert.equal(p.adult, true); assert.equal(p.name_zh, "測試講者");
  // 完全空白的狀態也一樣：那幾段不送。
  const empty = P.toPayload(P.blank());
  for (const k of ["school", "education", "career", "more"]) assert.equal(k in empty, false, k + " 不送");
  // 2027-02-07：沒有資料庫那一份（第一次填）：公開、引用、再聯絡三個都是 true，兩個意願照畫面（沒勾）。
  assert.deepEqual(P.FLAGS.map(k => empty[k]), [true, true, true, false, false]);
});

test("★ 改別的格子不會動到載進來的學歷與經歷；以前那四串的格子不再認得，寫不進狀態", () => {
  let s = P.fromServer(SERVER);
  // 狀態裡還留著載進來的列（帶 id）：資料庫還沒有新函式的時候，學校與工作那兩題要靠它們對回原本那一列。
  const before = JSON.stringify([s.education, s.career]);
  s = P.readForm([{ name: "name_en", type: "text", value: "Test Speaker II" }, { name: "contacts.line", type: "text", value: "fake-line" }, { name: "share_profile", type: "checkbox", checked: true, value: "on" }], s);
  // 2026-12-11：education.0.major 這一種路徑（「學經歷」那一頁的格子）現在跟別的不認得的路徑一樣，不寫進狀態
  s = P.readForm([{ name: "education.0.major", type: "text", value: "Applied Physics" }, { name: "education.0.enrolled", type: "checkbox", checked: true }, { name: "career.0.title", type: "text", value: "x" }, { name: "", value: "x" }, { name: "nope.0.evil", value: "x" }, { name: "__proto__.x", value: "x" }], s);
  assert.equal(JSON.stringify([s.education, s.career]), before, "載進來的列一格都沒有變");
  assert.deepEqual(s.education.map(r => r.id), [ID1, ID2]); assert.deepEqual(s.career.map(r => r.id), [ID3]);
  const p = P.toPayload(s);
  assert.equal(p.name_en, "Test Speaker II"); assert.equal(p.contacts.line, "fake-line"); assert.equal(p.share_profile, true);
  assert.equal(({}).x, undefined, "不認得的路徑不會寫進任何地方");
  // 加一筆、拿掉一筆那兩支跟著那一頁拿掉了（學校與工作那兩題的加一筆是表單引擎自己的按鈕）
  for (const k of ["addRow", "removeRow", "schoolsDatalistHTML"]) assert.equal(k in P, false, k);
});

test("★ 聯絡方式六種都送；清空的那一格送空字串（資料庫才會拿掉），沒有的也是空字串", () => {
  let s = P.fromServer(SERVER);
  s = P.setField(s, "contacts.phone", "   ");
  const c = P.toPayload(s).contacts;
  assert.deepEqual(Object.keys(c), ["email", "phone", "linkedin", "ig", "line", "website"]);
  assert.equal(c.phone, ""); assert.equal(c.email, "speaker@example.com"); assert.equal(c.linkedin, ""); assert.equal(c.website, "");
  assert.equal(P.toPayload(P.setField(s, "contacts.email", "")).contacts.email, "", "email 清空也照送空字串（資料庫不會因此刪掉它）");
});

// 2027-02-07（Paul 2026-12-02：「Take away the consent thing… Once they fill out their avatar, their information, they're willing to be public with it.」）
test("★ 沒有同意的勾了：畫面上只剩兩個意願加滿 18 歲；第一次存三個都送 true，存過的照資料庫現在的值", () => {
  const fresh = P.fromServer({ person: { name_en: "Test Guest" }, profile: {}, contacts: {}, education: [], career: [], events: [] });
  const html = P.formHTML(fresh, { step: 1, en: true });
  assert.equal((html.match(/type="checkbox"/g) || []).length, 3, "兩個意願加一個滿 18 歲");
  assert.doesNotMatch(html, / checked/, "沒有任何一個預先勾好");
  assert.doesNotMatch(html, /name="(share_profile|share_story|contact_ok)"/, "那三格不在畫面上");
  for (const k of P.SHARE) assert.doesNotMatch(html, new RegExp(P.esc(P.CONSENT[k][1][0])), k + " 的那一句不印");
  // 換成一段話：會放在哪裡、會被引用、可能再聯絡、不想公開就不要填、怎麼收回。兩種語言都有。
  assert.match(html, /data-share-note>What you fill in on this page \(name, photo, title, story\) may be shown by BT on event pages and speaker lists/);
  assert.match(html, /Leave out anything you would rather keep private\. To take something back later, write to <a href="mailto:main@beyondtaiwannpo\.com">/);
  const zh = P.formHTML(fresh, { step: 1, en: false });
  assert.match(zh, /data-share-note>你在這一頁填的名字、照片、職稱跟故事，BT 可以放在活動頁與講者名單上/);
  assert.match(zh, /不想公開的就不要填。之後想收回，寫信到/);
  assert.doesNotMatch(zh + html, /沒勾就是不同意|取消勾選再按儲存|Leaving a box unticked/);
  // 第一次存（資料庫那一份沒有 done_at）：三個都是 true，不管畫面的狀態裡寫什麼
  assert.deepEqual(P.shareOut({}), { share_profile: true, share_story: true, contact_ok: true });
  assert.deepEqual(P.shareOut(null), { share_profile: true, share_story: true, contact_ok: true });
  const first = P.toPayload(Object.assign(fresh, { adult: true }), {});
  assert.deepEqual(P.SHARE.map(k => first[k]), [true, true, true]);
  // 存過的：照資料庫現在的值。以前沒勾的不會因為再存一次變成 true；BT 替他關掉的也不會自己開回來。
  assert.deepEqual(P.shareOut(SERVER.profile), { share_profile: false, share_story: true, contact_ok: false });
  assert.deepEqual(P.shareOut({ done_at: "2026-12-01T00:00:00Z", share_profile: "true", share_story: 1, contact_ok: null }), { share_profile: false, share_story: false, contact_ok: false }, "不是 true 就不算");
  const tampered = P.toPayload(Object.assign(P.fromServer(SERVER), { share_profile: true, contact_ok: true }), SERVER.profile);
  assert.deepEqual(P.SHARE.map(k => tampered[k]), [false, true, false], "畫面的狀態改不動那三個");
  // 兩個意願照舊：之前勾過的還勾著，取消就送 false
  const again = P.fromServer(SERVER), h2 = P.formHTML(again, { step: 1, en: false, meta: metaOf(SERVER) });
  assert.match(h2, /name="offer_speak" checked/); assert.doesNotMatch(h2, /name="offer_mentor" checked/);
  const off = P.toPayload(P.readForm([{ name: "offer_speak", type: "checkbox", checked: false }], again), SERVER.profile);
  assert.equal(off.offer_speak, false); assert.equal(off.share_story, true);
  for (const en of [false, true]) {
    const h = P.formHTML(again, { step: 1, en });
    for (const k of P.OFFERS) { const [title, help] = P.CONSENT[k][en ? 1 : 0]; assert.ok(h.includes(P.esc(title)) && h.includes(P.esc(help)), k); }
    assert.match(h, /mailto:main@beyondtaiwannpo\.com/); assert.match(h, /href="\.\.\/privacy\/"/);
  }
  // main.js 把資料庫那一份交給 toPayload
  assert.match(readFileSync("profile/src/main.js", "utf8"), /p: UI\.toPayload\(S\.form, S\.data && S\.data\.profile\) \}\)/);
});

test("★「我已滿 18 歲」永遠不預先勾，沒勾就存不了", () => {
  const s = P.fromServer(Object.assign({}, SERVER, { adult: true, profile: Object.assign({}, SERVER.profile, { adult: true }) }));
  assert.equal(s.adult, false);
  assert.doesNotMatch(P.formHTML(s, { step: 1, en: false }), /name="adult" checked/);
  const v = P.validate(s);
  assert.equal(v.ok, false); assert.equal(v.errors.adult, "adult_only"); assert.equal(v.step, 0, "每一頁最下面都有那個勾，不用跳到別頁");
  for (let step = 1; step <= 3; step++) assert.match(P.formHTML(s, { step, en: false }), /name="adult"/, "每一頁都有");
  assert.match(P.formHTML(s, { step: 1, en: false, errors: v.errors }), /id="pf-adult-e" role="alert">要先勾「我已滿 18 歲」才能儲存。/);
  assert.match(P.formHTML(s, { step: 1, en: true, errors: v.errors }), /name="adult"[^>]*aria-invalid="true"/);
  // 只有真的 true 才算（"on"、1 都不算）
  for (const x of ["on", 1, "true", null]) assert.equal(P.setField(s, "adult", x).adult, false);
  const ok = P.setField(s, "adult", true);
  assert.equal(P.validate(ok).ok, true); assert.equal(P.toPayload(ok).adult, true);
  // 2027-02-09：每一頁都有儲存，所以在哪一頁存都要求它
  for (let step = 1; step <= 3; step++) assert.equal(P.validate(s, step).errors.adult, "adult_only");
  // 草稿不帶它
  const mem = new Map(), store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v2) => mem.set(k, v2), removeItem: k => mem.delete(k) };
  P.draftSave(TOKEN, ok, 5, "b", store);
  assert.doesNotMatch(mem.get(P.draftKey(TOKEN)), /adult/);
  assert.equal(P.draftLoad(TOKEN, "b", store).state.adult, false);
  // main.js：先 validate、沒過就 return，之後才叫資料庫
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  const save = main.slice(main.indexOf("async function save()"), main.indexOf("async function boot()"));
  assert.match(save, /v = UI\.validate\(S\.form, here, isEn\(\)\);\n[^\n]*\n\s*if \(!v\.ok\) \{[^\n]*return; \}\n[\s\S]*rc_public_profile_save/, "沒過 validate 就 return，之後才叫資料庫");
  assert.equal((save.match(/rc_public_profile_save/g) || []).length, 1);
});

test("送出前的檢查：名字至少一個、email 的格式、寫太長；以前那四串（國中、高中、學歷、經歷）不再檢查", () => {
  let s = Object.assign(P.blank(), { adult: true });
  assert.equal(P.validate(s).errors.name_en, "need_name"); assert.equal(P.validate(s, 1).step, 1);
  s = P.setField(s, "name_zh", "測試講者");
  assert.equal(P.validate(s).ok, true, "只有名字就存得了，其他都選填");
  assert.equal(P.validate(P.setField(s, "contacts.email", "nope")).errors["contacts.email"], "bad_email");
  assert.equal(P.validate(P.setField(s, "contacts.email", " a@example.com ")).ok, true);
  // 2026-12-11：那四串畫面上沒有了，裡面有不對的也不擋（查出來他也看不到、改不了）。學校與工作那兩題的檢查在 test/profile-rows.test.mjs。
  const odd = Object.assign(P.fromServer(SERVER), { adult: true });
  odd.career[0].institution = ""; odd.career[0].year = "19"; odd.education[0].institution = ""; odd.middle = [{ name: "", year: "2012" }]; odd.high = [{ name: "x".repeat(121), year: "15" }];
  assert.deepEqual(P.validate(odd), { ok: true, errors: {}, step: 0 });
  // 上限跟資料庫同一組數字
  assert.deepEqual([P.LIMITS.name_zh, P.LIMITS.name_en, P.LIMITS.school, P.LIMITS.city, P.LIMITS.country, P.LIMITS.job_title, P.LIMITS.job_org, P.LIMITS.field, P.LIMITS.bio, P.LIMITS.story, P.LIMITS.institution, P.LIMITS.major, P.LIMITS.title, P.LIMITS.rows],
                   [40, 80, 120, 80, 80, 120, 120, 120, 600, 3000, 160, 120, 120, 10]);
  assert.equal(P.validate(P.setField(s, "bio", "字".repeat(601))).errors.bio, "too_long:bio");
  assert.equal(P.validate(P.setField(s, "bio", "字".repeat(600))).ok, true);
  assert.equal(P.validate(P.setField(s, "story.wish17", "x".repeat(3001))).step, 2);
  // 分頁：1 關於我（名字、現在、所在地、介紹、聯絡方式、意願）、2 之後是題目，沒有題目的人第 2 頁是內建的六題。滿 18 歲每一頁都有，不屬於哪一頁。
  assert.deepEqual([P.stepOf("name_en"), P.stepOf("contacts.ig"), P.stepOf("job_title"), P.stepOf("bio"), P.stepOf("offer_speak"), P.stepOf("story.turning"), P.stepOf("adult")],
                   [1, 1, 1, 1, 1, 2, 0]);
  // 以前在第 2 頁（學經歷）的那幾種路徑，現在不對到任何一個題目的分頁
  for (const path of ["school", "education.0.year", "career.2.title", "middle.0.name", "high.3.year"]) assert.equal(P.stepOf(path), 1, path);
  // 每一次存都看整份的格子，有錯就跳回那一頁
  const bad = P.validate(P.setField(s, "contacts.email", "nope"), 2);
  assert.equal(bad.errors["contacts.email"], "bad_email"); assert.equal(bad.step, 1);
  assert.equal(P.validate(P.setField(s, "bio", "字".repeat(601)), 2).step, 1);
});

test("每一種錯誤代碼兩種語言各有一句人話，放得到格子的放在那一格", () => {
  const CODES = ["bad_link", "adult_only", "need_name", "bad_email", "too_long:city", "too_long:bio", "too_long:name", "too_long:school", "too_long:wish17", "too_long:phone", "too_long:row", "too_many", "too_many_rows", "bad_list"];
  const seen = { zh: new Set(), en: new Set() };
  for (const code of CODES) {
    const err = { message: code, code: "P0001" };
    const zh = P.errorText(err, false), en = P.errorText(err, true);
    assert.ok(zh && en && zh !== en, code);
    assert.match(zh, /[一-鿿]/, code + " 的中文"); assert.doesNotMatch(en, /[一-鿿]/, code + " 的英文裡沒有中文");
    assert.notEqual(zh, P.ERR.unknown[0], code + " 不是落到「不知道」那一句"); assert.notEqual(en, P.ERR.unknown[1], code);
    assert.doesNotMatch(zh + en, /too_|bad_|adult_only|need_name|P0001/, code + "：代碼本身不印給人看");
    seen.zh.add(zh); seen.en.add(en);
  }
  assert.equal(seen.zh.size, CODES.length, "每一種各自一句，沒有兩種共用同一句"); assert.equal(seen.en.size, CODES.length);
  // too_many_rows 不會被當成 too_many
  assert.match(P.errorText({ message: "too_many_rows" }, true), /at most 12/); assert.match(P.errorText({ message: "too_many" }, true), /hour/);
  // 寫太長了：講得出是哪一格、上限多少
  assert.equal(P.errorText({ message: "too_long:city" }, false), "「現在住的城市」寫太長了，最多 80 個字。");
  assert.equal(P.errorText({ message: "too_long:bio" }, true), "“Short bio” is too long. The limit is 600 characters.");
  assert.match(P.errorText({ message: "too_long:wish17" }, false), /你希望 17 歲的時候有人告訴你什麼？.*3000/);
  // 放在哪一格
  assert.deepEqual(["adult_only", "need_name", "bad_email", "too_long:city", "too_long:name", "too_long:school", "too_long:wish17", "too_long:phone", "too_long:bio"].map(c => P.errorField({ message: c })),
                   ["adult", "name_en", "contacts.email", "city", "name_en", "school", "story.wish17", "contacts.phone", "bio"]);
  for (const c of ["bad_link", "too_many", "too_many_rows", "bad_list", "too_long:row", "something else"]) assert.equal(P.errorField({ message: c }), "", c + " 對不到格子，放最上面");
  // 那一格底下真的印得出那一句
  const s = P.fromServer(SERVER);
  assert.match(P.formHTML(s, { step: 1, en: false, errors: { "contacts.email": "bad_email" } }), /id="pf-contacts-email"[^>]*aria-invalid="true"[^>]*aria-describedby="pf-contacts-email-h pf-contacts-email-e"[\s\S]*id="pf-contacts-email-e" role="alert">email 的格式不對/);
  assert.match(P.formHTML(s, { step: 1, en: true, errors: { city: "too_long:city" } }), /id="pf-city-e" role="alert">“Current city” is too long/);
  // 網路斷掉與不認得的錯誤：也各有一句，而且說他打的字還在
  for (const m of ["TypeError: Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed"]) {
    assert.match(P.errorText({ message: m }, false), /連不上.*都還在/); assert.match(P.errorText({ message: m }, true), /could not reach.*still here/);
  }
  assert.match(P.errorText({ message: "weird" }, false), /沒有存進去.*都還在/); assert.match(P.errorText(null, true), /did not save/);
  // 這一頁自己先擋的三種也有兩種語言
  for (const c of ["bad_year", "row_need_school", "row_need_org"]) { assert.notEqual(P.errorText(c, false), P.ERR.unknown[0]); assert.notEqual(P.errorText(c, true), P.ERR.unknown[1]); }
  for (const [code, pair] of Object.entries(P.ERR)) { assert.equal(pair.length, 2, code); assert.ok(pair[0] && pair[1], code); }
});

test("連結不對：一句話加 BT 的信箱，沒有表單、沒有任何格子", () => {
  for (const en of [false, true]) {
    const h = P.wrongLinkHTML(en);
    assert.doesNotMatch(h, /<form|<input|<textarea|<button|<select|data-nav/);
    assert.match(h, /mailto:main@beyondtaiwannpo\.com/);
    assert.match(h, en ? /This link does not work/ : /這條連結打不開/);
    const f = P.loadFailHTML(en, false), off = P.loadFailHTML(en, true);
    assert.doesNotMatch(f + off, /<form|<input|<textarea|<button/);
    assert.match(off, en ? /offline/ : /沒有連上網路/);
  }
  // main.js：網址上沒有 token 或太短，不問資料庫；資料庫回 null 也是同一句
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.match(main, /if \(token\(\)\.length < 32\) \{ S\.view = "wrong"; render\(\); return; \}/);
  assert.match(main, /if \(!d\) \{ S\.view = "wrong"; render\(\); return; \}/);
});

test("★ 六題故事的字跟定稿一字不差，兩種語言都是；每一題一個自己的 textarea", () => {
  const WANT = {
    highschool: ["高中的你是什麼樣子？那時候想成為什麼樣的人？", "What were you like in high school, and what did you want to become then?"],
    turning: ["是哪一個轉捩點，讓你走上現在這條路？", "What was the turning point that set you on your current path?"],
    hardest: ["最難的一刻是什麼？你怎麼走過來的？", "What was the hardest moment, and how did you get through it?"],
    decision: ["有哪一個決定你會再做一次？哪一個你會改？", "What's one decision you'd make again, and one you'd change?"],
    wish17: ["你希望 17 歲的時候有人告訴你什麼？", "What do you wish someone had told you at 17?"],
    first_step: ["如果一個台灣學生想走你這條路，他第一步該做什麼？", "If a Taiwanese student wanted your path, what should they do first?"],
  };
  assert.deepEqual(P.STORY_KEYS, Object.keys(WANT));
  assert.deepEqual(P.STORY, WANT);
  for (const en of [false, true]) {
    const h = P.formHTML(P.fromServer(SERVER), { step: 3, en });
    for (const k of P.STORY_KEYS) {
      const q = P.esc(WANT[k][en ? 1 : 0]);
      assert.ok(h.includes(`<label class="pf-l" for="pf-story-${k}">${q}</label>`), `${k} ${en ? "en" : "zh"}`);
      assert.ok(h.includes(`<textarea id="pf-story-${k}" name="story.${k}" maxlength="3000"`), k);
      assert.ok(!h.includes(WANT[k][en ? 0 : 1]) || WANT[k][0] === WANT[k][1], "一次只印一種語言");
    }
    assert.equal((h.match(/<textarea/g) || []).length, 6, "六題各一格（自我介紹 2027-02-09 搬到「關於我」）");
    assert.match(h, en ? /Short, honest answers are better than polished ones/ : /短短幾句老實話就很好/);
    // 最上面一行寫這幾題的答案會出現在哪裡
    assert.match(h, en ? /data-shows="showsStory"><b>Where this shows:<\/b> If you speak at a BT event, these answers appear on that event&#39;s page/ : /data-shows="showsStory"><b>會出現在哪裡：<\/b> 你在 BT 的活動分享的話，這幾題的答案會出現在那一場的活動頁上/);
  }
  assert.match(P.formHTML(P.fromServer(SERVER), { step: 3, en: false }), /name="story\.turning"[^>]*>A fake turning point\.<\/textarea>/, "之前寫過的答案帶回來");
});

test("★ token 不出現在畫面、草稿與送出去的那一份裡，只在換語言的網址上", () => {
  const s = P.fromServer(SERVER);
  const out = [allSteps(s, false), allSteps(s, true), allSteps(s, true, { errors: P.validate(P.blank()).errors, msg: "x", busy: true }),
               P.doneHTML(s, metaOf(SERVER), false), P.doneHTML(s, metaOf(SERVER), true), P.wrongLinkHTML(false), P.wrongLinkHTML(true), P.loadFailHTML(false, true),
               JSON.stringify(P.toPayload(s)), P.stepsHTML(2, true), P.draftKey(TOKEN), P.hashToken(TOKEN)].join("\n");
  assert.ok(!out.includes(TOKEN)); assert.ok(!out.includes(TOKEN.slice(0, 16)), "連一半都沒有");
  assert.doesNotMatch(out, /[?&]t=/, "畫面上沒有任何帶著 t= 的網址");
  // 換語言的網址：token 留著，只換 lang
  assert.equal(P.langHref(TOKEN, "en"), `?t=${TOKEN}&lang=en`); assert.equal(P.langHref(TOKEN, "zh"), `?t=${TOKEN}&lang=zh`);
  assert.equal(P.langHref(TOKEN, "whatever"), `?t=${TOKEN}&lang=zh`); assert.equal(P.langHref("", "en"), "?lang=en");
  assert.equal(P.langHref("a b&c", "en"), "?t=a%20b%26c&lang=en");
  // 草稿：鑰匙是雜湊，內容裡沒有 token
  const mem = new Map(), store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  P.draftSave(TOKEN, s, 3, "2027-01-01T00:00:00Z", store);
  assert.equal(mem.size, 1);
  for (const [k, v] of mem) { assert.ok(!k.includes(TOKEN) && !v.includes(TOKEN)); assert.match(k, /^bt\.pf\.draft\.[a-z0-9]+$/); }
  assert.notEqual(P.hashToken(TOKEN), P.hashToken(TOKEN.replace("0", "1"))); assert.equal(P.hashToken(TOKEN), P.hashToken(TOKEN));
  // main.js：token 只餵給兩支 rpc 與 langHref、草稿那三支；不印到 console、不碰 localStorage
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  const uses = main.match(/token\(\)/g).length;
  const okUses = (main.match(/p_token: token\(\)/g) || []).length + (main.match(/UI\.langHref\(token\(\)/g) || []).length + (main.match(/UI\.draft(Save|Load|Clear)\(token\(\)/g) || []).length + (main.match(/token\(\)\.length < 32/g) || []).length;
  assert.equal(uses, okUses, "main.js 裡每一個 token() 都是 rpc、langHref、草稿或長度檢查");
  // 七支，逐支點名：讀、存、存完開帳號（2027-01-25），加上 2026-12-11 學校與工作那兩題的讀與存、Facebook 那三種聯絡方式的讀與存。多一支、少一支、換一支都要回來改這裡。
  assert.deepEqual([...main.matchAll(/supabase\.rpc\("([a-z_]+)", \{ p_token: token\(\)/g)].map(m => m[1]),
    ["rc_public_profile", "rc_public_profile_rows", "rc_public_profile_contacts", "rc_public_profile_save", "rc_public_profile_rows_save", "rc_public_profile_contacts_save", "rc_public_profile_account"]);
  assert.equal((main.match(/p_token: token\(\)/g) || []).length, 7);
  // 換語言的網址只帶網址上本來就有的那一條：登入的人跟資料庫要來的那一條（S.tok）不進網址。
  assert.equal((main.match(/UI\.langHref\(token\(\)/g) || []).length, 0);
  assert.equal((main.match(/UI\.langHref\(urlToken\(\)/g) || []).length, 2);
  assert.doesNotMatch(main, /S\.tok[^=]*(location|history|href|Storage|console)/);
  assert.doesNotMatch(main, /localStorage|console\.[a-z]+\([^)]*token|location\.href\s*=/);
  for (const line of main.split("\n").filter(l => /console\./.test(l))) assert.doesNotMatch(line, /token|err\)|, e\)|err\.message/, "console 只印錯誤代碼：" + line.trim());
});

test("草稿只放這個分頁（sessionStorage 的位置），存成功就清；別處存過新的就不拿舊草稿；壞掉的儲存空間不會讓頁面掛掉", () => {
  const mem = new Map(), store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  let s = P.setField(P.fromServer(SERVER), "story.hardest", "A fake hard moment.");
  P.draftSave(TOKEN, s, 4, "base-1", store);
  const d = P.draftLoad(TOKEN, "base-1", store);
  // rowsV（資料庫有沒有學校與工作那兩支新函式）不從草稿拿，main.js 載進來的時候照資料庫那一份補，跟 hasMore 一樣。
  const want = Object.assign({}, s, { adult: false }); delete want.rowsV;
  assert.equal(d.step, 4); assert.deepEqual(d.state, want);
  assert.deepEqual([d.state.education.map(r => r.id), d.state.career.map(r => r.id)], [[ID1, ID2], [ID3]], "草稿倒回來，載進來的列還帶著 id");
  assert.equal(P.draftLoad(TOKEN, "base-2", store), null, "資料庫那一份比草稿新");
  assert.equal(P.draftLoad("another-token-another-token-another", "base-1", store), null, "別條連結讀不到");
  P.draftClear(TOKEN, store);
  assert.equal(P.draftLoad(TOKEN, "base-1", store), null); assert.equal(mem.size, 0);
  // 草稿被亂改過：多出來的鍵不進狀態、步數不對回第一步
  mem.set(P.draftKey(TOKEN), JSON.stringify({ state: { name_en: "X", evil: "y", adult: true, share_story: "yes", education: "nope", career: [null] }, step: 99, base: "b" }));
  const odd = P.draftLoad(TOKEN, "b", store);
  assert.equal(odd.step, 1); assert.equal(odd.state.evil, undefined); assert.equal(odd.state.adult, false); assert.equal(odd.state.share_story, false);
  assert.deepEqual(odd.state.education, []); assert.equal(odd.state.career.length, 1);
  mem.set(P.draftKey(TOKEN), "{not json");
  assert.equal(P.draftLoad(TOKEN, "b", store), null);
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.equal(P.draftLoad(TOKEN, "b", broken), null);
  assert.doesNotThrow(() => P.draftSave(TOKEN, s, 1, "b", broken)); assert.doesNotThrow(() => P.draftClear(TOKEN, broken));
  assert.doesNotThrow(() => P.draftSave(TOKEN, s, 1, "b"), "node 底下沒有 sessionStorage 也不會掛");
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.match(main, /UI\.draftClear\(token\(\)\)/); assert.ok(main.indexOf("UI.draftClear(token())") > main.indexOf("rc_public_profile_save"), "存成功之後才清");
});

test("第一步：用名字打招呼、說 BT 是誰、為什麼問、大概多久、只有名字必填；有活動就說哪一場哪一天（台灣時間，帶星期）", () => {
  const s = P.fromServer(SERVER);
  const zh = P.formHTML(s, { step: 1, en: false, meta: metaOf(SERVER) }), en = P.formHTML(s, { step: 1, en: true, meta: metaOf(SERVER) });
  assert.match(zh, /測試講者，你好。/); assert.match(en, /Hello Test Speaker,/);
  assert.match(zh, /學生自己在經營的非營利組織/); assert.match(en, /student-run non-profit/);
  assert.match(zh, /大概花 10 分鐘。只有名字一定要填/); assert.match(en, /about ten minutes\. Only your name is required/);
  assert.match(zh, /看得到你存過的內容，隨時可以回來改/); assert.match(en, /see what you saved and change it/);
  // 2027-01-03T01:00Z 是台灣的 1 月 3 日星期日
  assert.match(zh, /你會在「寒假探索營（假）」分享，日期是台灣時間 2027 年 1 月 3 日（日）。/);
  assert.match(en, /You are speaking at Winter Camp \(fake\) on Sunday, 3 January 2027 \(Taiwan time\)\./);
  // 台灣已經是隔天、UTC 還在前一天的時間，印的是台灣那一天
  assert.equal(P.dateText("2027-01-02T16:30:00Z", false), "2027 年 1 月 3 日（日）"); assert.equal(P.dateText("2027-01-02T16:30:00Z", true), "Sunday, 3 January 2027");
  assert.equal(P.dateText(null, true), ""); assert.equal(P.dateText("nope", false), "");
  // 過去的場次不說「會」；沒有日期就不印日期；沒有活動就沒有那一句
  assert.deepEqual(P.eventLines(SERVER.events, true, "2027-02-01T00:00:00Z"), ["You spoke at Winter Camp (fake) on Sunday, 3 January 2027."]);
  assert.deepEqual(P.eventLines([{ title_zh: "", title_en: "Info Session (fake)", starts_at: null }], false, NOW), ["你會在「Info Session (fake)」分享。"]);
  assert.deepEqual(P.eventLines([], true, NOW), []); assert.deepEqual(P.eventLines(undefined, true, NOW), []);
  assert.doesNotMatch(P.formHTML(s, { step: 1, en: true, meta: { events: [] } }), /You are speaking at/);
  // 沒有名字就不硬叫
  assert.match(P.formHTML(P.blank(), { step: 1, en: false }), /<p class="pf-hi">你好。<\/p>/);
  // 2027-02-09：「關於我」一頁收齊他這個人：名字、現在在做什麼與在哪裡、自我介紹、聯絡方式、願意的事。
  // 每一格都有 label、帶著原本的值；input 沒有 type=file
  const last = P.formHTML(s, { step: 1, en: false, meta: {} });
  const has = (h, name, val) => {
    const id = P.fieldId(name);
    assert.ok(h.includes(`<label class="pf-l" for="${id}">`), name + " 有 label");
    assert.match(h, new RegExp(`id="${id}" name="${name.replace(".", "\\.")}"[^>]* value="${val.replace(/[+]/g, "\\+")}"`), name);
  };
  for (const [name, val] of [["name_en", "Test Speaker"], ["name_zh", "測試講者"], ["city", "Madison"], ["country", "USA"]]) has(zh, name, val);
  for (const [name, val] of [["contacts.email", "speaker@example.com"], ["contacts.phone", "+1 608 555 0100"], ["contacts.linkedin", ""], ["contacts.ig", ""], ["contacts.line", ""], ["contacts.website", ""]]) has(last, name, val);
  for (const [name, val] of [["job_title", "Engineer"], ["job_org", "Example Corp"], ["field", "Robotics"]]) has(zh, name, val);
  const at = n => last.indexOf(n);
  assert.ok(at('name="name_en"') < at('name="job_title"') && at('name="job_title"') < at('name="bio"') && at('name="bio"') < at('name="contacts.email"')
    && at('name="contacts.email"') < at('name="offer_speak"') && at('name="offer_speak"') < at("data-share-note") && at("data-share-note") < at('name="adult"'),
    "順序：名字、現在、自我介紹、聯絡方式、願意的事、那一段話、滿 18 歲");
  assert.match(last, /<h2 id="pf-h" tabindex="-1">關於我<\/h2>/); assert.match(P.formHTML(s, { step: 1, en: true, meta: {} }), /<h2 id="pf-h" tabindex="-1">About me<\/h2>/);
  assert.match(last, /data-shows="showsAbout"><b>會出現在哪裡：<\/b> 你在 BT 的活動分享的話，名字、照片與職稱會出現在那一場的活動頁上。/);
  // 登入的人不用再看一次 BT 是誰
  assert.doesNotMatch(P.formHTML(s, { step: 1, en: false, meta: { self: true } }), /學生自己在經營的非營利組織/);
  assert.doesNotMatch(allSteps(s, false) + allSteps(s, true), /type="file"/, "這一頁不收檔案");
  // 照片：有就小小一張加一句，沒有就一句
  assert.match(zh, /這一頁沒辦法上傳照片。需要照片的時候，BT 會另外跟你要。/); assert.doesNotMatch(zh, /<img/);
  const withPhoto = P.formHTML(s, { step: 1, en: true, meta: { photo_url: "https://example.com/p.jpg" } });
  assert.match(withPhoto, /<img src="https:\/\/example\.com\/p\.jpg" alt="Photo added by BT" width="72" height="72"/); assert.match(withPhoto, /BT added this photo/);
  assert.doesNotMatch(P.formHTML(s, { step: 1, en: true, meta: { photo_url: "javascript:alert(1)" } }), /<img/, "不是 https 的不畫");
  // 資料庫裡的字先逃脫再印
  const evil = P.fromServer({ person: { name_en: '<img src=x onerror="1">' }, profile: { bio: "</textarea><script>", job_org: '"><i>evil' }, contacts: {}, education: [{ id: ID1, kind: "graduated", institution: '"><i>evil', major: "", title: "", year: null }], career: [] });
  const eh = allSteps(evil, true);
  assert.doesNotMatch(eh, /<img src=x|<script>|"><i>evil/); assert.match(eh, /&lt;img src=x/); assert.match(eh, /&quot;&gt;&lt;i&gt;evil/); assert.match(eh, /&lt;\/textarea&gt;&lt;script&gt;/);
});

test("分頁：關於我、故事，每一頁都有儲存，沒有上一步下一步；「學經歷」那一頁拿掉了；自我介紹有字數", () => {
  const s = P.fromServer(SERVER);
  assert.deepEqual(P.tabsOf(s).map(x => x.k), ["about", "story"], "沒有題目的人：最後一頁是內建的六題");
  for (const en of [false, true]) {
    for (let step = 1; step <= 2; step++) {
      const h = P.formHTML(s, { step, en, meta: metaOf(SERVER) });
      assert.equal((h.match(/aria-current="page"/g) || []).length, 1); assert.match(h, new RegExp(`data-go="${step}" data-tab="[a-z]+" aria-current="page"`));
      assert.equal((h.match(/data-go="/g) || []).length, 2, "兩個分頁都點得到");
      assert.equal((h.match(/<h2 /g) || []).length, 1, "一次只有一頁");
      assert.doesNotMatch(h, /data-nav="back"|data-nav="next"|Step \d of|第 \d 步/); assert.equal((h.match(/data-nav="save"/g) || []).length, 1, "每一頁都有儲存");
      assert.equal((h.match(/data-shows="/g) || []).length, 1, "每一頁最上面一行寫會出現在哪裡");
      // 拿連結的人一頁一頁往下存：不是最後一頁的那顆鈕寫著接著是哪一頁
      assert.equal(/Save and continue to |儲存，接著填「/.test(h), step < 2);
      // 每一個 input 與 textarea 都有對得上的 label
      for (const m of h.matchAll(/<(?:input|textarea)[^>]* id="([^"]+)"|<(?:input|textarea) id="([^"]+)"/g)) { const id = m[1] || m[2]; assert.ok(h.includes(`for="${id}"`), `${id} 沒有 label`); }
      assert.doesNotMatch(h, /[—–]/, "不用破折號"); assert.doesNotMatch(h, /undefined|\{\w+\}|NaN/);
      if (en) assert.doesNotMatch(h.replace(/測試講者|寒假探索營（假）/g, ""), /[一-鿿]/, `英文版第 ${step} 頁沒有漏翻的中文`);
    }
  }
  assert.match(P.formHTML(s, { step: 1, en: true }), /data-nav="save">Save and continue to Your story</);
  assert.match(P.formHTML(s, { step: 1, en: false }), /data-nav="save">儲存，接著填「你的故事」</);
  // 登入的人改哪一頁存哪一頁：每一頁都是單純的「儲存」，存完留在原地、講一句
  for (let step = 1; step <= 2; step++) assert.match(P.formHTML(s, { step, en: true, meta: { self: true } }), /data-nav="save">Save</);
  assert.match(P.formHTML(s, { step: 1, en: true, ok: "Saved." }), /<div class="pf-ok" role="status">Saved\.<\/div>/);
  assert.match(P.formHTML(s, { step: 2, en: true, busy: true }), /data-nav="save" disabled>Saving…/);
  // 2026-12-11：「學經歷」那一頁拿掉了（Paul 選「整頁拿掉」）。SERVER 帶著一所高中、兩筆學歷、一筆經歷，哪一頁都不畫它們：
  // 沒有那個分頁、沒有那四串的格子、沒有「加一筆」「拿掉這一筆」、沒有高中的建議清單，載進來的學校與公司的名字也不印。
  const pages = allSteps(s, false) + allSteps(s, true);
  assert.doesNotMatch(pages, /data-tab="background"|學經歷|Background|showsBackground/);
  assert.doesNotMatch(pages, /name="(school|education|career|middle|high)[".]|data-add=|data-del=|pf-row|pf-del|list="pf-schools"|<fieldset/);
  assert.doesNotMatch(pages, /Example Senior High School|Example University|Example Institute|Old Example Ltd/);
  assert.doesNotMatch(pages, new RegExp(ID1 + "|" + ID2 + "|" + ID3), "列的 id 不印在畫面上，留在狀態裡");
  for (const k of ["s_background", "showsBackground"]) assert.equal(k in P.TX, false, k);
  assert.deepEqual(P.STEPS, ["about"]);
  // 職稱、單位、專長、自我介紹（600 字、有字數）在「關於我」，不在故事那一頁
  const about = P.formHTML(s, { step: 1, en: true }), story = P.formHTML(s, { step: 2, en: true });
  assert.doesNotMatch(story, /name="bio"|name="job_title"/);
  assert.match(about, /<textarea id="pf-bio" name="bio" maxlength="600"[^>]*aria-describedby="pf-bio-h"/); assert.match(about, /id="pf-bio-c">12 \/ 600</);
  assert.match(about, /BT uses it to match you with students&#39; questions/);
  assert.equal(P.countText("字字字", 600), "3 / 600");
  // 頁數亂給也不會壞
  assert.match(P.formHTML(s, { step: 99, en: false }), /data-go="2" data-tab="story" aria-current="page"/); assert.match(P.formHTML(s, {}), /data-go="1" data-tab="about" aria-current="page"/);
  // main.js：沒有上一步下一步了；換分頁不檢查也不存。那四串的按鈕與高中名冊也不在了
  const main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(main, /function next\(|dataset\.nav === "(back|next)"/);
  assert.doesNotMatch(main.replace(/^\s*\/\/.*$/gm, ""), /dataset\.add|dataset\.del|data-add|data-del|UI\.addRow|UI\.removeRow|schools\.json|pf-schools/);
  // 樣式也跟著拿掉了（留著的那一句是註解）
  assert.doesNotMatch(readFileSync(new URL("../profile/index.html", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""), /\.pf-rows?\b|\.pf-del\b|\.pf-empty\b/);
});

test("存好之後：說存了什麼、連結到哪一天、一顆回去改的按鈕", () => {
  const s = P.fromServer(SERVER);
  const zh = P.doneHTML(s, metaOf(SERVER), false), en = P.doneHTML(s, metaOf(SERVER), true);
  assert.match(zh, /存好了，謝謝你。/); assert.match(en, /Saved\. Thank you\./);
  assert.match(zh, /名字：測試講者 \/ Test Speaker/); assert.match(zh, /故事：6 題裡寫了 1 題/);
  assert.match(en, /Story questions answered: 1 of 6/);
  // 2026-12-11：學校幾所、工作幾筆那兩行，表單裡有那兩題才印（test/profile-rows.test.mjs）。SERVER 沒有題目，載進來的兩筆學歷、一筆經歷不算進去。
  assert.doesNotMatch(zh + en, /學歷：|以前的工作：|學校：|工作：|Education entries|Past roles|Schools:|Jobs:/);
  assert.match(zh, /我願意在 BT 的活動分享/); assert.doesNotMatch(zh, /BT 可以公開我的名字|BT 可以引用我寫的故事|BT 之後可以再聯絡我/);
  assert.match(zh, /這條連結到台灣時間 2027 年 4 月 3 日（六）之前都打得開/); assert.match(en, /keeps working until Saturday, 3 April 2027 \(Taiwan time\)/);
  assert.match(zh, /data-nav="edit">回去修改/); assert.match(en, /data-nav="edit">Go back and edit/);
  assert.doesNotMatch(zh + en, /<input|<textarea|[—–]|undefined/);
  const none = P.doneHTML(Object.assign(P.blank(), { name_en: "Test Guest" }), {}, true);
  assert.doesNotMatch(none, /You ticked|five boxes/); assert.match(none, /just open this same link again/);
});

test("每一句都有中英兩版，沒有破折號與 emoji；用「你」不用「您」", () => {
  const pairs = [...Object.entries(P.TX), ...Object.entries(P.ERR), ...Object.entries(P.LABEL), ...Object.entries(P.STORY)];
  for (const [k, pair] of pairs) {
    assert.equal(pair.length, 2, k); assert.ok(pair[0] !== "" && pair[1] !== "", k + " 兩版都要有字");
    assert.doesNotMatch(pair[0] + pair[1], /[—–]|\p{Extended_Pictographic}/u, k);
    assert.doesNotMatch(pair[1], /[一-鿿]/, k + " 的英文版裡有中文"); assert.doesNotMatch(pair[0], /您/, k);
  }
  for (const [k, [zh, en]] of Object.entries(P.CONSENT)) { assert.equal(zh.length, 2, k); assert.equal(en.length, 2, k); assert.doesNotMatch(zh.join("") + en.join(""), /[—–]|您|\p{Extended_Pictographic}/u, k); }
  assert.deepEqual(Object.keys(P.CONSENT), P.FLAGS);
  // 用到的每一個字串鍵都真的存在（t() 對不到會印空字串，畫面上就少一句）
  const src = readFileSync(new URL("../profile/src/ui.js", import.meta.url), "utf8"), main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  for (const m of (src + main).matchAll(/\bt\("([a-zA-Z_]+)",/g)) assert.ok(P.TX[m[1]], "TX 裡沒有 " + m[1]);
  for (const k of P.STEPS) assert.ok(P.TX["s_" + k], k);
  for (const k of ["saving", "save", "loadOffline", "loadFail", "evPast", "evNext"]) assert.ok(P.TX[k], k);
  // 2026-12-11：「學經歷」那一頁的字跟著那一頁拿掉了，不留沒人用的句子
  for (const k of ["eduLead", "eduLead2", "eduH", "middleH", "highH", "careerH", "eduRow", "careerRow", "eduDel", "careerDel", "eduAdd", "careerAdd", "eduEmpty", "middleEmpty", "highEmpty", "careerEmpty", "eduYearHint", "careerYearHint", "enrolled", "majorHint", "del", "rowsMax"]) assert.equal(k in P.TX, false, k);
  assert.deepEqual(Object.keys(P.LABEL).filter(k => /^(education|career|middle|high)\./.test(k)), []);
});

test("HTML 外殼：noindex、no-referrer、預設中文、不載 nav.js、沒有上傳、有點擊回饋與 reduced-motion", () => {
  const html = readFileSync(new URL("../profile/index.html", import.meta.url), "utf8"), live = html.replace(/<!--[\s\S]*?-->/g, "");
  assert.match(live, /<meta name="robots" content="noindex">/);
  assert.match(live, /<meta name="referrer" content="no-referrer">/);
  assert.match(live, /<html lang="zh-Hant">/);
  assert.match(live, /setAttribute\("data-lang", q === "en" \? "en" : "zh"\)/, "預設中文，只有 ?lang=en 才是英文（不看瀏覽器語言）");
  assert.match(live, /<a class="lang" id="lang" href="\?lang=en"/, "看得到的換語言按鈕");
  assert.match(live, /<script type="module" src="\.\/src\/main\.js"><\/script>/);
  assert.match(live, /<a class="home" href="\.\.\/" aria-label="Beyond Taiwan 首頁">/);
  assert.match(live, /href="\.\.\/privacy\/"/); assert.match(live, /main@beyondtaiwannpo\.com/);
  assert.doesNotMatch(live, /nav\.js|rail\.js|auth\.js|forms\.js/, "不載站內選單、不碰登入");
  assert.doesNotMatch(live, /type="file"|<form|localStorage/);
  assert.match(live, /點下去要有回饋/); assert.match(live, /@media \(prefers-reduced-motion:reduce\)/);
  assert.match(live, /\.pf-f input\[type=text\][^{]*\{[^}]*font-size:16px/, "格子的字 16px，iOS 才不會放大畫面");
  assert.match(live, /overflow-x:clip/);
  // 外部資源只有 Google Fonts（跟回饋表同一行）；沒有別的 CDN
  const ext = [...live.matchAll(/(?:href|src)="(https?:\/\/[^"]+)"/g)].map(m => new URL(m[1]).host);
  assert.deepEqual([...new Set(ext)].sort(), ["fonts.googleapis.com", "fonts.gstatic.com"]);
  const fb = readFileSync(new URL("../feedback/index.html", import.meta.url), "utf8");
  const fonts = h => h.match(/https:\/\/fonts\.googleapis\.com\/css2[^"]+/)[0];
  assert.equal(fonts(live), fonts(fb), "字體跟回饋表要的一模一樣");
  // ui.js 只 import 表單引擎（2027-01-26，一套故事題用它畫；純函式，node 底下照樣測得了）；main.js 只 import 共用的連線與 ui.js
  const ui = readFileSync(new URL("../profile/src/ui.js", import.meta.url), "utf8"), main = readFileSync(new URL("../profile/src/main.js", import.meta.url), "utf8");
  assert.deepEqual([...ui.matchAll(/^\s*import .* from "([^"]+)";$/gm)].map(m => m[1]), ["../../shared/forms.js"]);
  assert.deepEqual([...main.matchAll(/^import .* from "([^"]+)";$/gm)].map(m => m[1]), ["../../shared/supabase.js", "./ui.js", "./join.js"]);   // 2026-12-11：公開連結那一步（?j=）在 join.js，同一個資料夾
  assert.match(main, /supabase\.rpc\("rc_public_profile", \{ p_token: token\(\) \}\)/);
  assert.match(main, /supabase\.rpc\("rc_public_profile_save", \{ p_token: token\(\), p: UI\.toPayload\(S\.form, S\.data && S\.data\.profile\) \}\)/);
});
