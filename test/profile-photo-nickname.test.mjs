// 名單多兩格（暱稱、怎麼認識 BT），個人連結上傳的照片可以變成名單上的照片（2027-03-09）。
// Paul 2026-12-11：「For the personal link about you form, the file that I choose needed to be saved to records as their avatar…
//   昵称, which is like how we call them… And how do you know BT?… people records… do that.」
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../shared/forms.js";
import * as P from "../profile/src/ui.js";
import * as UI from "../admin/records/src/ui.js";
import * as D from "../admin/records/src/data.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const PID = "0f0e0d0c-0b0a-4000-8000-000000000001";
const NONCE = "ab".repeat(32);
const NICK = { id: "q-nick", key: "nick", type: "short", label: "大家怎麼叫你？", config: { to: "nickname" } };
const HOW = { id: "q-how", key: "how", type: "long", label: "你是怎麼認識 BT 的？", config: { to: "how_known" } };
const PHOTO = { id: "q-ph", key: "ph", type: "file", label: "放一張你的照片", config: { to: "photo", accept: "any", max_mb: 10 } };
const SET = { id: "set-1", title: "關於你", intro: "", lang: "zh", questions: [NICK, HOW, PHOTO], for_labels: [] };
// rc_public_profile 回的形狀（全部是假資料）
const SERVER = { person: { name_zh: "測試來賓", name_en: "Test Guest", school: "" },
  profile: { bio: "", photo_url: "", story: {}, offer_speak: false, offer_mentor: false, contact_ok: true, share_profile: true, share_story: true, updated_at: "2027-01-01T00:00:00Z" },
  contacts: { email: "guest@example.com" }, need_adult: false, sets: [SET], events: [] };
const ABOUT = { v: 1, nickname: "小測", how_known: "朋友介紹" };

test("★ 寫回名單的清單多兩格：暱稱、怎麼認識 BT；照片是另外一個選項，不在一般的清單裡", () => {
  const vs = F.PERSON_LINKS.map(l => l.v);
  assert.ok(vs.includes("nickname") && vs.includes("how_known"));
  assert.equal(new Set(vs).size, vs.length, "沒有重複的");
  assert.ok(!vs.includes("photo"), "照片不會出現在文字格子的選單裡");
  assert.deepEqual(F.PHOTO_LINK, { v: "photo", zh: "名單上的照片（頭像）", en: "Record photo (avatar)" });
  assert.equal(P.LIMITS.nickname, 60); assert.equal(P.LIMITS.how_known, 500);
  const sql = read("supabase/migrations/2027-03-09-profile-photo-nickname.sql");
  assert.match(sql, /char_length\(nickname\) <= 60/); assert.match(sql, /char_length\(how_known\) <= 500/);
});

test("★ 編輯器：「名單上的照片」只出現在上傳檔案的題目與格子，而且只在個人連結那幾套（有 links 才畫）", () => {
  const o = { canEdit: true, links: F.PERSON_LINKS };
  const file = F.blockHTML({ id: "q", type: "file", label: "x" }, [], o);
  assert.match(file, /<select name="to"[^>]*><option value="">[^<]*<\/option><option value="photo">名單上的照片（頭像）<\/option><\/select>/, "上傳題只有一個選項");
  assert.doesNotMatch(file, /value="bio"|value="nickname"/, "上傳題不能連到文字格子");
  const short = F.blockHTML({ id: "q", type: "short", label: "x" }, [], o);
  assert.match(short, /value="nickname"/); assert.doesNotMatch(short, /value="photo"/, "文字格子不能連到照片");
  // 好幾格的題，上傳那一格
  const grid = F.blockHTML({ id: "q", type: "short", label: "x", config: { extra: [{ kind: "file", placeholder: "Photo", to: "photo" }] } }, [], o);
  assert.match(grid, /<select name="xto"[^>]*>(?:(?!<\/select>)[\s\S])*<option value="photo" selected>/, "上傳那一格選得到照片，選了就是選了");
  assert.match(grid, /只收圖片（JPG、PNG 或 WebP，5 MB 以內）/, "選了照片，下面多一句只收圖");
  // 回饋表、內部表單沒有 links：照舊沒有「寫回名單」，上傳題長得跟以前一樣
  const plain = F.blockHTML({ id: "q", type: "file", label: "x" }, [], { canEdit: true });
  assert.doesNotMatch(plain, /fx-to|value="photo"|只收圖片/);
  assert.match(plain, /^[\s\S]*<div class="fx-afile" aria-hidden="true">/);
});

test("★ 照片那一格只收圖、最多 5 MB；連錯的（文字格子連照片、上傳格子連文字）存的時候拿掉", () => {
  const q = F.normalize(PHOTO);
  assert.equal(q.config.to, "photo"); assert.equal(q.config.accept, "image"); assert.equal(q.config.max_mb, 5);
  assert.equal(F.normalize({ id: "a", type: "short", label: "x", config: { to: "photo" } }).config.to, undefined);
  assert.equal(F.normalize({ id: "b", type: "file", label: "x", config: { to: "bio" } }).config.to, undefined);
  const g = F.normalize({ id: "c", type: "short", label: "x", config: { extra: [{ kind: "file", to: "photo", max_mb: 10 }, { kind: "short", to: "photo" }] } });
  assert.equal(g.config.extra[0].to, "photo"); assert.equal(g.config.extra[0].accept, "image"); assert.equal(g.config.extra[0].max_mb, 5);
  assert.equal(g.config.extra[1].to, undefined);
  // 填的那一頁：選了一個 PDF 或太大的圖，傳之前就說
  const s = P.fromServer(SERVER, null, null, ABOUT);
  assert.ok(P.fileProblemAt(s, "q-ph", null, { name: "cv.pdf", type: "application/pdf", size: 1000 }, false));
  assert.ok(P.fileProblemAt(s, "q-ph", null, { name: "big.jpg", type: "image/jpeg", size: 6 * 1024 * 1024 }, false));
  assert.equal(P.fileProblemAt(s, "q-ph", null, { name: "me.jpg", type: "image/jpeg", size: 1024 }, false), "");
});

test("★ 個人連結：暱稱與「怎麼認識 BT」帶進題目、另外一包存；原本那一包不帶", () => {
  const s = P.fromServer(SERVER, null, null, ABOUT);
  assert.equal(s.aboutV, true);
  assert.equal(s.answers["q-nick"], "小測"); assert.equal(s.answers["q-how"], "朋友介紹");
  const s2 = P.setField(s, "nickname", " 阿測 ");
  assert.deepEqual(P.aboutPayload(s2), { adult: false, nickname: "阿測", how_known: "朋友介紹" });
  const pl = P.toPayload(s2, SERVER.profile);
  assert.equal("nickname" in pl || "how_known" in pl, false, "rc_public_profile_save 那一包不帶（它不認得）");
  assert.equal("nick" in pl.story || "how" in pl.story || "ph" in pl.story, false, "連到名單的格子不存進故事");
  // 只有暱稱那一題：只送暱稱，名單上的「怎麼認識 BT」不動
  const only = P.fromServer({ ...SERVER, sets: [{ ...SET, questions: [NICK] }] }, null, null, ABOUT);
  assert.deepEqual(P.aboutPayload(only), { adult: false, nickname: "小測" });
  const m = read("profile/src/main.js");
  assert.match(m, /supabase\.rpc\("rc_public_profile_about", \{ p_token: token\(\) \}\)\.then\(r => \(r\.error \? null : r\.data\), \(\) => null\)/, "讀不到（還沒跑）就是 null，頁面照樣開");
  assert.match(m, /const ap = UI\.aboutPayload\(S\.form\);\s*if \(ap\) \{ const r4 = await supabase\.rpc\("rc_public_profile_about_save", \{ p_token: token\(\), p: ap \}\); if \(r4\.error\) throw r4\.error; \}/);
});

test("★ 新的那一支還沒跑：暱稱、怎麼認識 BT、照片那一格都當成一般的題目，照片傳進私人的 rc-uploads", () => {
  const s = P.fromServer({ ...SERVER, profile: { ...SERVER.profile, story: { nick: "舊的答案" } } }, null, null, null);
  assert.equal("aboutV" in s, false);
  assert.equal(P.isLinked(s, "nickname"), false); assert.equal(P.isLinked(s, "photo"), false);
  assert.equal(P.aboutPayload(s), null, "不叫不存在的函式");
  assert.equal(P.photoBox(s), null); assert.equal(P.isPhotoAt(s, "q-ph", null, 0), false);
  assert.equal(P.photoAnswer(s), "");
  assert.equal(s.answers["q-nick"], "舊的答案");
  assert.equal(P.toPayload(s, SERVER.profile).story.nick, "舊的答案", "答案照舊在故事裡");
  const m = read("profile/src/main.js");
  assert.match(m, /if \(UI\.isPhotoAt\(S\.form, qid, box, row\)\) \{[\s\S]*?storage\.from\("people"\)\.upload\(path, file, \{ upsert: false[\s\S]*?\} else \{[\s\S]*?storage\.from\("rc-uploads"\)\.upload\(path, file, \{ upsert: false/,
    "照片那一格進 people（不覆蓋），其他的照舊進 rc-uploads");
});

test("★ 照片的路徑：<這個人>/self-<號碼>.<副檔名>，原本的檔名不進路徑；形狀不對就不傳", () => {
  const slot = { person: PID, nonce: NONCE };
  assert.equal(P.photoPath(slot, { name: "王小明 的大頭照.JPG", type: "image/jpeg" }), `${PID}/self-${NONCE}.jpg`);
  assert.equal(P.photoPath(slot, { name: "x", type: "image/png" }), `${PID}/self-${NONCE}.png`);
  assert.equal(P.photoPath(slot, { name: "me.webp", type: "" }), `${PID}/self-${NONCE}.webp`, "沒有種類就照檔名");
  assert.equal(P.photoPath(slot, { name: "me.gif", type: "image/gif" }), "", "不是 JPG、PNG、WebP");
  assert.equal(P.photoPath({ person: "../x", nonce: NONCE }, { type: "image/jpeg" }), "");
  assert.equal(P.photoPath({ person: PID, nonce: "abc" }, { type: "image/jpeg" }), "", "號碼太短");
  assert.equal(P.photoPath(null, { type: "image/jpeg" }), "");
  // 存的時候：那一格的值是剛傳好的路徑才送；打開頁面時那一格是空的（名單上存的是網址）
  const s = P.fromServer({ ...SERVER, profile: { ...SERVER.profile, photo_url: "https://x.supabase.co/storage/v1/object/public/people/old.jpg" } }, null, null, ABOUT);
  assert.equal(s.answers["q-ph"] || "", "");
  assert.equal(P.photoAnswer(s), "");
  assert.deepEqual(P.photoBox(s), { q: s.sets[0].questions[2], box: null });
  assert.equal(P.isPhotoAt(s, "q-ph", null, 0), true); assert.equal(P.isPhotoAt(s, "q-nick", null, 0), false);
  const up = { ...s, answers: { ...s.answers, "q-ph": `${PID}/self-${NONCE}.jpg` } };
  assert.equal(P.photoAnswer(up), `${PID}/self-${NONCE}.jpg`);
  assert.equal(P.photoAnswer({ ...s, answers: { ...s.answers, "q-ph": "set-1/abc/q-ph-x.jpg" } }), "", "rc-uploads 的路徑不算");
  // 小圖：還沒換畫名單上現在那一張，換了畫剛傳的那一張
  const h0 = P.formHTML(s, { step: 1, en: false, meta: { events: [], now: Date.now(), photo_url: "https://x.supabase.co/storage/v1/object/public/people/old.jpg" } });
  assert.match(h0, /<img class="fx-thumb" src="https:\/\/x\.supabase\.co\/storage\/v1\/object\/public\/people\/old\.jpg" alt="名單上現在的照片">/);
  const h1 = P.formHTML(up, { step: 1, en: false, meta: { events: [], now: Date.now() }, thumbs: { [`${PID}/self-${NONCE}.jpg`]: "https://x.supabase.co/new.jpg" } });
  assert.match(h1, /<img class="fx-thumb" src="https:\/\/x\.supabase\.co\/new\.jpg" alt="你剛選的照片">/);
  const m = read("profile/src/main.js");
  assert.match(m, /const ph = UI\.photoAnswer\(S\.form\);\s*if \(ph\) \{\s*const url = supabase\.storage\.from\("people"\)\.getPublicUrl\(ph\)\.data\.publicUrl;\s*const r5 = await supabase\.rpc\("rc_public_profile_photo", \{ p_token: token\(\), p: \{ url, adult: S\.form\.adult === true \} \}\)/);
  assert.match(m, /cacheControl: "31536000"/);
});

test("★ 錯誤代碼：照片沒存進名單、今天換太多次，各有一句人話", () => {
  assert.equal(P.parseError({ message: "bad_photo" }).code, "bad_photo");
  for (const en of [false, true]) {
    assert.ok(P.errorText("bad_photo", en)); assert.ok(P.t("photoTooMany", en));
    assert.doesNotMatch(P.errorText("bad_photo", en) + P.t("photoTooMany", en), /[–—]/);
  }
});

test("★ 後台：一個人的頁面多兩格，管紀錄的人改得了，走另一支存；資料庫沒有那一支就不畫", () => {
  assert.deepEqual(UI.profileFieldPatch("nickname", " 阿測 "), { patch: { nickname: "阿測" }, about: true });
  assert.deepEqual(UI.profileFieldPatch("how_known", ""), { patch: { how_known: "" }, about: true });
  assert.deepEqual(UI.profileFieldPatch("city", "Taipei"), { patch: { city: "Taipei" } });
  const d = D.mergeAbout({ profile: { city: "" } }, { v: 1, nickname: "阿測", how_known: "IG" });
  assert.equal(d.aboutV, true); assert.equal(d.profile.nickname, "阿測"); assert.equal(d.profile.how_known, "IG");
  assert.equal(D.mergeAbout({ profile: {} }, null).aboutV, undefined, "讀不到就不畫");
  const data = read("admin/records/src/data.js");
  assert.match(data, /rpc\("rc_person_about", \{ p_person: id \}\)\.catch\(\(\) => null\)/);
  assert.match(data, /export const saveAbout = \(person, p\) => rpc\("rc_save_person_about", \{ p_person: person, p: p \|\| \{\} \}\);/);
  const ui = read("admin/records/src/ui.js");
  assert.match(ui, /const about = d\.aboutV \? `<div class="two">\$\{inp\("nickname", "pf\.nickname", 60\)\}\$\{inp\("how_known", "pf\.howKnown", 500\)\}<\/div>` : "";/);
  // 刪一個人（忘記）會刪掉 people 裡他整個資料夾，self- 開頭的也在裡面
  assert.match(data, /removePersonFolder/);
});

test("★ 遷移檔：號碼那張表沒有人讀得到、傳的門與存的門逐條在、只多一條 storage 政策、沒改原本的", () => {
  const sql = read("supabase/migrations/2027-03-09-profile-photo-nickname.sql").replace(/--[^\n]*/g, "");
  assert.match(sql, /alter table public\.rc_photo_slots enable row level security;\s*revoke all on public\.rc_photo_slots from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create policy [a-z_]+ on public\.rc_photo_slots/);
  assert.equal((sql.match(/create policy/g) || []).length, 1, "只有一條新政策");
  assert.match(sql, /create policy people_self_insert on storage\.objects for insert to anon, authenticated with check \(bucket_id = ''people'' and public\.rc_photo_slot_ok\(name\)\)/);
  assert.doesNotMatch(sql, /drop policy if exists people_(read|insert|update|delete|leaving_delete)\b/, "原本的政策沒有動");
  assert.doesNotMatch(sql, /update storage\.buckets|insert into storage\.buckets/, "bucket 的上限沒有動");
  assert.match(sql, /\/self-\[0-9a-f\]\{32,64\}\\\.\(jpg\|jpeg\|png\|webp\)\$/);
  assert.match(sql, /s\.person_id::text = v_dir and s\.created_at > now\(\) - interval '30 minutes'/);
  assert.match(sql, /o\.bucket_id = 'people' and o\.name like v_dir \|\| '\/self-' \|\| v_nonce \|\| '\.%'/, "用過就不能再用");
  assert.match(sql, />= 10 then raise exception 'too_many'/);
  assert.match(sql, /'\^https:\/\/\[a-z0-9\]\+\\\.supabase\\\.co\/storage\/v1\/object\/public\/people\/' \|\| v_person::text/);
  assert.match(sql, /revoke all on function public\.rc_person_about\(uuid\), public\.rc_save_person_about\(uuid, jsonb\) from public, anon;/);
  assert.doesNotMatch(sql, /create or replace function public\.(rc_public_profile_save|rc_person|rc_public_profile)\(/, "沒有重寫既有的函式");
  assert.match(read("scripts/db/smoke.sh"), /2027-03-09-profile-photo-nickname\.sql/);
});

test("shared/forms.js 照舊不 import 任何東西、不提 supabase", () => {
  const f = read("shared/forms.js");
  assert.doesNotMatch(f, /^\s*import\s/m); assert.doesNotMatch(f, /supabase/i);
});
