// 帳號上的東西跟「人」那一列接起來（2027-02-07，supabase/migrations/2027-02-07-account-to-people.sql）。
// Paul 2026-12-02 貼著自己的設定頁與紀錄裡自己那一頁：「Why does my avatar not show in people databases?…
//   my detail, which is my setting, should be linked to my databases as well.」
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ST from "../settings/src/ui.js";
import * as RC from "../admin/records/src/ui.js";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const AV = "data:image/jpeg;base64,AAAA";
const MINE = { city: "Taipei", country: "Taiwan", job_title: "Student", job_org: "Example University", field: "Robotics", bio: "A short bio.", offer_speak: true, offer_mentor: false };
const cadre = (x = {}) => ({ id: "u1", role: "cadre", email: "a@b.c", name_en: "Demo Cadre", ...x });

test("★ 設定頁：幹部與校友多一塊「我的檔案」，八格、自己一個自動儲存的容器、沒有任何公開的勾", () => {
  ST.setLang("en");
  const h = ST.settingsHTML(cadre(), "", false, null, [], null, null, MINE);
  const box = h.slice(h.indexOf('<div data-autosave="mine">'), h.indexOf("data-for=\"mine\""));
  assert.ok(box.length > 100, "那一塊在");
  for (const [k, val] of [["job_title", "Student"], ["job_org", "Example University"], ["field", "Robotics"], ["city", "Taipei"], ["country", "Taiwan"]])
    assert.match(box, new RegExp(`name="${k}" maxlength="${ST.MINE_MAX[k]}" value="${val}"`), k);
  assert.match(box, /<textarea id="mbio" name="bio" rows="4" maxlength="600">A short bio\.<\/textarea>/);
  assert.match(box, /name="offer_speak" type="checkbox" checked>/); assert.match(box, /name="offer_mentor" type="checkbox">/);
  assert.equal((box.match(/type="checkbox"/g) || []).length, 2, "只有兩個意願，沒有同意的勾");
  assert.doesNotMatch(box, /share_profile|share_story|contact_ok|photo|rel_/);
  assert.doesNotMatch(box, /These are the same fields as your page in BT Records\./, "2026-12-07 Paul：這種說明句全部拿掉，留下「填了就可以公開」那兩句");
  assert.match(box, /Leave out anything you would rather keep private\./);
  assert.ok(h.indexOf('data-autosave="profile"') < h.indexOf('data-autosave="mine"'), "排在我的資料後面");
  assert.match(ST.settingsHTML({ ...cadre(), role: "alumni" }, "", false, null, [], null, null, MINE), /data-autosave="mine"/, "校友也有");
  // 沒有那一份（遷移檔還沒跑、名單上沒有他）：整塊不畫。學員、實習生、BT 的朋友就算有也不畫。
  assert.doesNotMatch(ST.settingsHTML(cadre(), "", false, null, [], null, null, null), /data-autosave="mine"/);
  assert.doesNotMatch(ST.settingsHTML(cadre(), "", false), /data-autosave="mine"/);
  for (const role of ["student", "intern", "connection"]) assert.doesNotMatch(ST.settingsHTML({ ...cadre(), role }, "", false, null, [], null, null, MINE), /data-autosave="mine"/, role);
  // 跳脫
  assert.match(ST.myProfileHTML({ ...MINE, bio: "<b>x</b>" }), /&lt;b&gt;x&lt;\/b&gt;<\/textarea>/);
  ST.setLang("zh");
});

test("★ 我的檔案：畫面讀成整份八格；跟資料庫那一份一樣就不送（點進去又離開不算一次存）", () => {
  const f = { job_title: { value: " Student " }, job_org: { value: "Example University" }, field: { value: "Robotics" }, city: { value: "Taipei" },
    country: { value: "Taiwan" }, bio: { value: "A short bio." }, offer_speak: { checked: true }, offer_mentor: { checked: false } };
  const box = { querySelector: sel => f[(sel.match(/name="([a-z_]+)"/) || [])[1]] || null };
  const v = ST.mineValues(box);
  assert.deepEqual(v, MINE);
  assert.equal(ST.mineSame(v, MINE), true);
  assert.equal(ST.mineSame({ ...v, bio: "Changed." }, MINE), false);
  assert.equal(ST.mineSame({ ...v, offer_mentor: true }, MINE), false);
  assert.equal(ST.mineSame(v, null), false);
  const m = read("settings/src/main.js");
  assert.match(m, /if \(UI\.mineSame\(patch, S\.mine\)\) return;\n    UI\.autosaveState\(box, "saving"\);\n    try \{\n      const \{ error \} = await supabase\.rpc\("rc_save_my_profile", \{ p: patch \}\);/);
  assert.match(m, /Promise\.resolve\(supabase\.rpc\("rc_my_profile"\)\)\.catch\(\(\) => \(\{ data: null \}\)\)/, "讀不到不擋整頁");
  assert.match(m, /if \(act === "mine" && \(cadre \|\| alumni\)\) \{/);
});

test("★ 頭銜只算自己的職位，這一屆每一個都接起來；Co-President 不再看到別人的頭銜", () => {
  const rows = [
    { term_id: "2026-27", title_en: "Associate", title_zh: "", team: "Curriculum Team" },
    { term_id: "2026-27", title_en: "Co-President", title_zh: "", team: null },
    { term_id: "2025-26", title_en: "Director", title_zh: "", team: "Mentorship Team" },
  ];
  // 2026-12-03：團隊頁的 Leadership 那一張拿掉了，President 與 Senior Adviser 那一頁不印，這裡也不接進去。
  assert.equal(ST.myTitle(rows, "2026-27"), "Associate · 2026-27", "President 那一筆團隊頁不印");
  assert.equal(ST.myTitle([...rows, { term_id: "2026-27", title_en: "Adviser", title_zh: "", team: "Marketing Team" }], "2026-27"), "Associate · Adviser · 2026-27", "這一屆每一個 team 裡的職位都接起來");
  assert.equal(ST.leadOnly(rows, "2026-27"), false, "另外有 team 裡的職位");
  const lead = [{ term_id: "2026-27", title_en: "Co-President", title_zh: "", team: null }, { term_id: "2026-27", title_en: "Senior Adviser", title_zh: "", team: null }];
  assert.equal(ST.myTitle(lead, "2026-27"), ""); assert.equal(ST.leadOnly(lead, "2026-27"), true);
  assert.equal(ST.leadOnly([], "2026-27"), false); assert.equal(ST.leadOnly(lead, "2025-26"), false); assert.equal(ST.leadOnly(lead, null), false);
  assert.match(ST.pubNote({ public_profile: true, title: "", leadOnly: true, public_approved: true }), /不列在公開的團隊頁上|not listed on the public team page/, "不講「已經在公開的團隊頁上了」");
  assert.doesNotMatch(ST.pubNote({ public_profile: true, title: "", leadOnly: true, public_approved: true }), /已經在公開的團隊頁上了|You are on the public team page/);
  assert.match(ST.pubNote({ public_profile: true, title: "Associate · 2026-27", leadOnly: false, public_approved: true }), /(團隊頁上會印：|The team page will show: )Associate · 2026-27/);
  assert.equal(ST.myTitle(rows, "2025-26"), "Director · 2025-26");
  assert.equal(ST.myTitle(rows, "2024-25"), "", "這一屆沒有職位");
  assert.equal(ST.myTitle([], "2026-27"), ""); assert.equal(ST.myTitle(rows, null), ""); assert.equal(ST.myTitle(null, "2026-27"), "");
  assert.equal(ST.myTitle([{ term_id: "2026-27", title_en: "", title_zh: "副會長", team: null }], "2026-27"), "副會長 · 2026-27", "沒有英文就用中文");
  // 查的那一句只拿自己的：people!inner 加 profile_id 的條件。以前沒有濾，Co-President 讀得到每一個人的職位，拿到的是第一列。
  const m = read("settings/src/main.js");
  assert.match(m, /supabase\.from\("positions"\)\.select\("title_zh, title_en, term_id, team, people!inner\(profile_id\)"\)\.eq\("people\.profile_id", S\.user\.id\)/);
  assert.match(m, /S\.me\.title = UI\.myTitle\(\(posRes && posRes\.data\) \|\| \[\], term && term\.id\);/);
  assert.doesNotMatch(m, /\.find\(p => p\.term_id === term\.id\)/);
});

test("★ 紀錄裡一個人的頁面：沒有另外放照片就畫他帳號的大頭照；BT 放了就用 BT 的；大頭照沒有「拿掉」那一顆", () => {
  RC.setLang("zh");
  const S = { busy: false };
  const d = { person: { id: "p1", name: "Demo Person" }, profile: {}, account_avatar: AV };
  const mgr = RC.personProfileHTML(d, S, true, "");
  assert.match(mgr, new RegExp(`<img class="rc-photo" src="${AV}"`));
  assert.match(mgr, /data-pf-own>這一張是他自己在設定頁放的大頭照。BT 在這裡放一張，就改用 BT 放的。/);
  assert.match(mgr, /放一張照片/); assert.doesNotMatch(mgr, /data-act="pf-photo-clear"/, "大頭照不在紀錄裡，這裡拿不掉");
  // 看的人也看得到
  assert.match(RC.personProfileHTML(d, S, false, ""), new RegExp(`<img class="rc-photo" src="${AV}"`));
  // BT 放的那一張優先，照舊有「換一張」「拿掉照片」，不印那一句
  const both = RC.personProfileHTML({ ...d, profile: { photo_url: "https://x.supabase.co/storage/v1/object/public/people/p1/1.jpg" } }, S, true, "");
  assert.match(both, /src="https:\/\/x\.supabase\.co\/storage\/v1\/object\/public\/people\/p1\/1\.jpg"/);
  assert.doesNotMatch(both, /data-pf-own|base64/); assert.match(both, /data-act="pf-photo-clear"/);
  // 都沒有：照舊是名字的第一個字
  assert.doesNotMatch(RC.personProfileHTML({ person: d.person, profile: {} }, S, true, ""), /<img class="rc-photo"|data-pf-own/);
  // 資料層：跟這個人一起問，只收圖片的 data URL，失敗就當沒有；不寫進紀錄
  const dj = read("admin/records/src/data.js");
  assert.match(dj, /rpc\("rc_person_avatar", \{ p_person: id \}\)\.catch\(\(\) => null\)/);
  assert.match(dj, /\/\^data:image\\\/\(\?:jpeg\|png\|webp\);base64,\/\.test\(av\)\) d\.account_avatar = av;/);
  assert.doesNotMatch(dj.replace(/\/\/[^\n]*/g, ""), /photo_url: [^\n]*account_avatar/);
  assert.doesNotMatch(read("admin/records/src/main.js").replace(/\/\/[^\n]*/g, ""), /account_avatar/, "main.js 不碰它，不會被存進去");
  // 照片底下那一句不再講「得本人勾同意」
  assert.doesNotMatch(mgr, /勾同意/);
});

test("★ 遷移檔：三支函式的門與那一句改資料的話", () => {
  const sql = read("supabase/migrations/2027-02-07-account-to-people.sql");
  const body = sql.replace(/--[^\n]*/g, "");
  assert.match(body, /create or replace function public\.rc_person_avatar\(p_person uuid\)[\s\S]*?if not public\.rc_can_view\(\) then raise exception 'not_records_viewer'/);
  assert.match(body, /pr\.role in \('cadre', 'alumni', 'connection'\)/, "學員與實習生的大頭照不回");
  assert.match(body, /create or replace function public\.rc_save_my_profile\(p jsonb\)[\s\S]*?where pe\.profile_id = auth\.uid\(\) and pe\.forgotten_at is null\s+and pr\.role in \('cadre', 'alumni'\)/);
  assert.match(body, /share_profile = case when consent_at is null and not coalesce\(v_minor, false\) then true else share_profile end,/, "第一次存才記；還在念高中的不記");
  const save = body.slice(body.indexOf("function public.rc_save_my_profile"), body.indexOf("revoke all on function public.rc_save_my_profile"));
  assert.doesNotMatch(save, /photo_url|rel_|share_story|contact_ok|public\.people set|public\.profiles set/);
  // 改資料的只有一句，而且只動有大頭照的幹部；核可那一欄沒有出現在任何 update 裡
  const ups = body.match(/update public\.profiles[\s\S]*?;/g) || [];
  assert.equal(ups.length, 1);
  assert.match(ups[0], /set public_profile = true\s+where role = 'cadre' and not public_profile and avatar is not null and avatar <> ''/);
  assert.doesNotMatch(body, /set[^;]*public_approved\s*=/);
  for (const f of ["rc_person_avatar(uuid)", "rc_my_profile()", "rc_save_my_profile(jsonb)"])
    assert.ok(body.includes(`revoke all on function public.${f} from public, anon;`) && body.includes(`grant execute on function public.${f} to authenticated;`), f);
});
