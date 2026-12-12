// 後台「紀錄」的資料層（2026-12-01，BT Records）。直接用 shared/，**不 import 別的功能資料夾**，也不 import admin/src/。
// 讀和寫全部走資料庫的函式（rc_*），十二張表對登入的人沒有任何直接權限，門在每一支函式第一句。
// 設計與理由在 supabase/migrations/2026-12-01-records.sql 檔頭。
import { supabase } from "../../../shared/supabase.js";
import { authMessage, whoAmI } from "../../../shared/auth.js";
import { T, lang } from "./strings.js";
import { tplUse } from "../../../shared/forms.js";


const need = () => { if (!supabase) throw new Error(authMessage(null)); };
// 題目範本（2026-12-11，資料表 form_question_templates，遷移檔 2027-03-05-question-templates.sql）：讀清單、存一個、拿掉一個。
// 三個編輯器的 data.js 各有這一段（功能資料夾不互相 import）；怎麼用在 shared/forms.js 的「題目範本」那一段。
tplUse({
  list: async () => { need(); const r = await supabase.from("form_question_templates").select("id,name,items").order("name"); if (r.error) throw r.error; return r.data || []; },
  save: async (name, items) => { need(); const r = await supabase.from("form_question_templates").insert({ name, items }).select("id,name,items").single(); if (r.error) throw r.error; return r.data; },
  del: async id => { need(); const r = await supabase.from("form_question_templates").delete().eq("id", id); if (r.error) throw r.error; },
});
async function rpc(fn, args) {
  need();
  const { data, error } = await supabase.rpc(fn, args || {});
  if (error) throw error;
  return data;
}

// 我是誰。ws 裡 records 那一格是 my_access() 算的（edit 管得了、view 看得到）。
export async function loadMe(userId) {
  need();
  const { row: data, ws, info } = await whoAmI(userId);
  if (!data) return null;
  return {
    id: userId, role: data.role, board: data.board_role || "member", rank: data.rank_real || data.board_role || "member", team: data.team || "",
    name: data.name_zh || data.name_en || "",
    senior: data.board_role === "president" || data.board_role === "senior_adviser",
    pres: data.board_role === "president", ws, wsInfo: info || {},
  };
}

export const loadBootstrap = () => rpc("rc_bootstrap");
export const loadEvent     = id => rpc("rc_event", { p_event: id });
export const loadResults   = id => rpc("rc_results", { p_form: id });
// 2027-03-08：上傳的檔案放在私人的 rc-uploads（2027-03-08-uploads-everywhere.sql），按「打開檔案」才要一個 60 秒的簽名網址。
// 只有管紀錄的人要得到（storage 的政策擋），其他人會拿到錯誤。
export async function fileUrl(path) {
  need();
  const { data, error } = await supabase.storage.from("rc-uploads").createSignedUrl(path, 60);
  if (error) throw error;
  return data.signedUrl;
}
// 2027-02-07：他帳號上的大頭照（設定頁放的那一張）跟這個人一起問，掛在 account_avatar。
// 只拿來畫（他在紀錄裡沒有另外放照片的時候），不存進紀錄。那一支遷移檔還沒跑、或這一趟失敗，就是沒有，頁面照舊。
// 2027-02-28：工作的結束年、學校是哪一種，另外問一支（rc_person_extra）再併進去：rc_person 很長，那一支遷移檔沒有重寫它。
// 還沒跑那一支、或這一趟失敗，就是沒有那兩樣，頁面照舊（年份只有一個、學校種類照校名判斷）。
export const loadPerson    = async id => {
  // 2027-03-03：他學生帳號上自己填的年級（rc_person_grade，只回學生帳號的），掛在 account_grade，拿來印「現在還在念高中」旁邊那一句。一樣是沒有就沒有。
  // 2027-03-09：暱稱與「怎麼認識 BT」另外問一支（rc_person_about，2027-03-09-profile-photo-nickname.sql），沒有就沒有，那兩格不畫。
  const [d, av, ex, gr, ab] = await Promise.all([rpc("rc_person", { p_person: id }), rpc("rc_person_avatar", { p_person: id }).catch(() => null), rpc("rc_person_extra", { p_person: id }).catch(() => null),
    rpc("rc_person_grade", { p_person: id }).catch(() => null), rpc("rc_person_about", { p_person: id }).catch(() => null)]);
  if (d && typeof av === "string" && /^data:image\/(?:jpeg|png|webp);base64,/.test(av)) d.account_avatar = av;
  if (d && ["高一", "高二", "高三", "已畢業"].includes(gr)) d.account_grade = gr;
  return mergeAbout(mergeExtra(d, ex), ab);
};
// 暱稱與「怎麼認識 BT」併進 d.profile，d.aboutV 記資料庫有那一支（有才畫那兩格）。
export function mergeAbout(d, ab) {
  if (!d || !d.profile || !ab || typeof ab !== "object" || !ab.v) return d;
  d.profile.nickname = String(ab.nickname || ""); d.profile.how_known = String(ab.how_known || ""); d.aboutV = true;
  return d;
}
export function mergeExtra(d, ex) {
  if (!d || !ex || typeof ex !== "object") return d;
  const to = ex.outcome_to || {}, lv = ex.school_level || {};
  for (const o of d.outcomes || []) if (to[o.id] != null) o.year_to = to[o.id];
  for (const x of d.schools || []) if (lv[x.id]) x.level = lv[x.id];
  return d;
}
export const findPeople    = q => rpc("rc_find_people", { p_q: q || "" });
export const loadDirectory = () => rpc("rc_directory");
export const markNotSame   = (a, b) => rpc("rc_mark_not_same", { p_a: a, p_b: b });
export const loadYearly    = () => rpc("rc_yearly");
export const saveEventMeta = (id, p) => rpc("rc_save_event_meta", { p_event: id, p });
// 舊活動要不要對外顯示、屬於哪個計畫（2027-02-18-programme-pages.sql）。讀：那一場看得到的人；改：那一場「改」以上或 Records 的管理者。
// 那一支還沒跑的時候這幾支函式不在，呼叫的地方接住錯誤、那一塊改印「要先跑哪一支」。
export const eventPublic = id => rpc("rc_event_public", { p_event: id });
export const programmeOptions = () => rpc("event_programme_options", {});
export const setEventPublic = (id, show) => rpc("rc_set_event_public", { p_event: id, p_show: !!show });
export const setEventProgramme = (id, slug) => rpc("set_event_programme", { p_event: id, p_slug: slug || "" });
export const setSessions   = (id, sessions) => rpc("rc_set_sessions", { p_event: id, p_sessions: sessions || [] });
export const setParticipation = (id, p) => rpc("rc_set_participation", { p_event: id, p });
export const removeParticipation = id => rpc("rc_remove_participation", { p_id: id });
export const syncEvent     = id => rpc("rc_sync_event", { p_event: id });
export const addPastEvent  = p => rpc("rc_add_past_event", { p });
export const saveForm      = (id, data, questions) => rpc("rc_save_form", { p_form: id || null, p_data: data || {}, p_questions: questions == null ? null : questions });
export const setAudience   = (id, role, items) => rpc("rc_set_audience", { p_form: id, p_role: role, p_items: items || [] });
export const setStatus     = (id, status) => rpc("rc_set_status", { p_form: id, p_status: status });
// 要不要登入才能填（2027-02-15-form-signin.sql）。
export const setSignin     = (id, on) => rpc("rc_set_signin", { p_form: id, p_on: !!on });
export const deleteForm    = id => rpc("rc_delete_form", { p_form: id });
export const savePair      = (id, p) => rpc("rc_save_pair", { p_pair: id || null, p });
// 把一個人記成某一場的講者（2026-12-02，2027-02-06-speaker-one-record.sql）：記的是活動頁的那一筆講者，不另外記一筆出席。
// 那一支遷移檔還沒跑（PostgREST 回的句子裡有函式的名字）就照以前的做法記成一筆出席，回 { old: true } 讓畫面講一聲。
export async function setSpeaker(person, event, subject) {
  try { await rpc("rc_speaker_set", { p_person: person, p_event: event, p_subject: subject || "" }); return { old: false }; }
  catch (e) {
    if (!/rc_speaker_set/.test(String((e && e.message) || e))) throw e;
    await setParticipation(event, { person_id: person, role: "speaker", status: "attended" });
    return { old: true };
  }
}
// 拿掉：只拿得掉還沒放上對外頁、也沒有照片的那一筆（其他的要到活動頁拿）。
export const unsetSpeaker = (person, event) => rpc("rc_speaker_unset", { p_person: person, p_event: event });
export const deletePair    = id => rpc("rc_delete_pair", { p_pair: id });
export const saveOutcome   = (id, p) => rpc("rc_save_outcome", { p_outcome: id || null, p });
export const deleteOutcome = id => rpc("rc_delete_outcome", { p_outcome: id });
export const saveSchool    = (id, p) => rpc("rc_save_school", { p_school: id || null, p });
// 2027-02-28：加一所學校連「哪一種」一起存（高中有結束年，資料庫把它存成畢業年）；加一筆工作（公司、職稱、開始年、結束年）。
// 那一支遷移檔還沒跑的時候這兩支函式不在：退回原本的函式，學校照舊存（沒有種類），工作存成一筆去向（職稱先放在備註、沒有結束年）。
const fnMissing = e => /could not find the function/i.test(String((e && e.message) || ""));
export const saveSchoolAs  = (id, p) => rpc("rc_save_school_as", { p_school: id || null, p }).catch(e => { if (!fnMissing(e)) throw e; return saveSchool(id, p); });
export const saveWork      = (id, p) => rpc("rc_save_work", { p_work: id || null, p }).catch(e => {
  if (!fnMissing(e) || id) throw e;
  return rpc("rc_save_outcome", { p_outcome: null, p: { person_id: p.person_id, kind: "working", institution: p.institution || "", year: p.year || "", note: p.title || "" } });
});
export const deleteSchool  = id => rpc("rc_delete_school", { p_school: id });
export const addContact    = (person, kind, value) => rpc("rc_contact_add", { p_person: person, p_kind: kind, p_value: value });
export const deleteContact = id => rpc("rc_contact_del", { p_id: Number(id) });
export const saveReview    = (id, p) => rpc("rc_save_review", { p_event: id, p });
export const savePerson    = (id, p) => rpc("rc_save_person", { p_person: id || null, p });
export const mergePeople   = (keep, drop) => rpc("rc_merge_people", { p_keep: keep, p_drop: drop });
export const mergeAccounts = (keep, drop) => rpc("rc_merge_accounts", { p_keep: keep, p_drop: drop });
export const forgetPerson  = id => rpc("forget_person", { p_person: id });
// 一個人在哪幾屆做過事（2026-11-26，2027-01-17-term-seasons.sql）。那一支還沒跑就回 null，畫面照舊只印 rc_person 給的那幾行。
// 加、改、拿掉走的是「人與權限」原本那三支（set_position、delete_position）加一支改哪一季的，門都在資料庫（Co-President 與 Senior Adviser）。
export const loadPersonTerms = id => rpc("person_terms", { p_person: id }).catch(e => { if (/person_terms/.test(String(e && e.message || e))) return null; throw e; });
export const setPosition = (person, term, zh, en, team) => rpc("set_position", { p_person: person, p_term: term, p_title_zh: zh || null, p_title_en: en || null, p_team: team || null });
export const setPositionSeason = (person, term, team, season) => rpc("set_position_season", { p_person: person, p_term: term, p_team: team || null, p_season: season || null });
export const deletePosition = (person, term, team) => rpc("delete_position", { p_person: person, p_term: term, p_team: team || null });
// 把一個人的帳號對回他的職位（2027-02-11）。回 { changed, was, role, why }。門在資料庫（Co-President 與 Senior Adviser）。
export const accountFollow = person => rpc("account_follow", { p_person: person });
export const anonymiseOld  = doIt => rpc("rc_anonymise_old", { p_do: !!doIt });

// ── 關係網（2027-01-03，supabase/migrations/2027-01-03-people-network.sql）──
// 三支都是管紀錄的人才叫得動（門在函式第一句）。rc_person、rc_directory、rc_find_people 多回的東西不用另外叫。
// 給或拿掉「BT 給的標籤」（教授、招生官、聯絡人）。賺來的標籤沒有寫的函式：那些是從紀錄算的。
export const setLabel = (person, label, on, detail, since, until) => rpc("rc_label_set", { p_person: person, p_label: label, p_on: !!on, p_detail: detail || "", p_since: since == null ? null : since, p_until: until == null ? null : until });
// 改個人檔案與關係紀錄。p 只帶要改的鍵；故事不在這裡（那是他自己的話）。
// **兩個同意不走這一支**：share_profile、share_story 混在 p 裡會被拿掉，要取消走下面的 withdrawConsent()。
export function saveProfile(person, p) {
  const patch = Object.assign({}, p || {});
  delete patch.share_profile; delete patch.share_story;
  return rpc("rc_save_profile", { p_person: person, p: patch });
}
// 暱稱與「怎麼認識 BT」（2027-03-09）：p 只帶要改的那一格。只有管紀錄的人存得了（門在 rc_save_person_about 第一句）。
export const saveAbout = (person, p) => rpc("rc_save_person_about", { p_person: person, p: p || {} });
// 替他取消一個同意。寫死送 false：同意只有本人在個人連結上給得了（資料庫的 consent_needs_self 也擋 true），這一頁沒有任何一條路送得出 true。
export const withdrawConsent = (person, which) => rpc("rc_save_profile", { p_person: person, p: { [which === "share_story" ? "share_story" : "share_profile"]: false } });
// 個人連結：action 是 create（舊的撤掉、開一條新的，回 { token, expires_at }）或 revoke。
export const profileLink = (person, action) => rpc("rc_profile_link", { p_person: person, p_action: action === "revoke" ? "revoke" : "create" });
// 2027-01-26：開一條（挑一套故事題）或只換現在那一條的那一套。set：'' 照標籤挑、'builtin' 內建六題、或一套的 id。
// 2027-03-06：一條連結裡有哪幾套題目，用勾的（2027-03-06-profile-link-picks.sql）。action：get 回 { picked, shown }；create 開一條新的並記下勾的；set 只換現在那一條勾的。
// sets 是勾的那幾套的 id（每個人都有的那幾套不用送，一定在）。那一支還沒跑的時候 get 會丟例外，main.js 接住，畫面退回一次挑一套的下拉選單。
export const profileLinkPicks = (person, action, sets) => rpc("rc_profile_link_picks", { p_person: person, p_action: ["create", "set"].includes(action) ? action : "get", p_sets: sets || null });
// 2027-03-07 公開連結（supabase/migrations/2027-03-07-open-links.sql）：名單上還沒有的人自己加進名單用的連結。
// openLinks 回 { links, joined }（連結，與自己加進來的人）；openLinkSave(id, p)：id 是 null 就開一條新的，p.action 是 revoke 就撤銷；
// joinSeen 把一個自己加進來的人標成看過了（或改回沒看過）。三支都只有管紀錄的人叫得到。那一支還沒跑的時候 openLinks 會丟例外，main.js 接住。
export const openLinks = () => rpc("rc_open_links");
export const openLinkSave = (id, p) => rpc("rc_open_link_save", { p_id: id || null, p: p || {} });
export const joinForm = token => rpc("rc_public_join_form", { p_token: token });   // 那條連結打開會看到的題目
export const joinSeen = (person, seen) => rpc("rc_join_seen", { p_person: person, p_seen: seen !== false });
// 2027-03-13（supabase/migrations/2027-03-13-join-one-page.sql）：公開連結送來、email 已經在名單上的答案。heldDone(id, true) 寫進紀錄，false 丟掉。
export const heldList = () => rpc("rc_join_held_list").then(r => (Array.isArray(r) ? r : []));
export const heldDone = (id, apply) => rpc("rc_join_held_done", { p_id: id, p_apply: !!apply });
export const profileLinkSet = (person, action, set) => rpc("rc_profile_link_set", { p_person: person, p_action: action === "set" ? "set" : "create", p_set: set || "" });
// 照片傳到 Storage 的 people bucket（公開讀；上傳與刪除只給管紀錄的人；5 MB；只收圖）。做法跟活動照片同一套（admin/src/data.js 的 uploadEventImage），
// 這裡自己一份（後台資料夾之間不互相 import）。路徑 <人的 id>/<時間>-<亂數>.jpg，不用原檔名（原檔名可能有人名）。
// 傳進來的 blob 是 main.js 已經縮好的 JPEG。傳得上去不代表掛得上去：網址要再走 saveProfile({ photo_url })。
export async function uploadPersonPhoto(personId, blob) {
  need();
  const name = `${personId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from("people").upload(name, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  return supabase.storage.from("people").getPublicUrl(name).data.publicUrl;
}
// 把 bucket 裡的一個檔刪掉。path 是 UI.personStoragePath(網址) 算的；空的（不是我們的檔）就不做事。刪不掉只是多佔一點空間，不擋。
export async function removePersonFile(path) {
  if (!path || !supabase) return;
  try { await supabase.storage.from("people").remove([path]); } catch (e) { /* 檔留著，不擋 */ }
}
// 「忘記這個人」之後，把他在 people bucket 的整個資料夾（<人的 id>/…）刪掉（2026-12-11，隱私權保護政策 10.2）。
// forget_person 只清得掉資料庫裡的網址，公開 bucket 裡的檔要從這裡刪，不然舊網址還打得開。
// 管紀錄的人本來就有刪 people bucket 的權限（people_delete）。刪不掉不擋，資料庫那一半已經清了。
export async function removePersonFolder(personId) {
  if (!personId || !supabase) return;
  try {
    const { data } = await supabase.storage.from("people").list(personId, { limit: 1000 });
    const names = (data || []).filter(f => f && f.name).map(f => `${personId}/${f.name}`);
    if (names.length) await supabase.storage.from("people").remove(names);
  } catch (e) { /* 檔留著，不擋 */ }
}

// ── 學校（2026-12-01，supabase/migrations/2027-01-29-schools.sql）──
// 看：讀得到紀錄的人；改：管得了紀錄的人。門在每一支函式第一句。
export const scList        = () => rpc("sc_list");
export const scGet         = id => rpc("sc_get", { p_id: id });
export const scUntidy      = () => rpc("sc_untidy");
export const scSave        = (id, p) => rpc("sc_save", { p_id: id || null, p });
export const scDelete      = id => rpc("sc_delete", { p_id: id });
export const scLink        = (raw, school) => rpc("sc_link", { p_raw: raw, p_school: school });
export const scUnlink      = norm => rpc("sc_unlink", { p_norm: norm });
export const scImport      = schools => rpc("sc_import", { p: schools });
export const scDeptSave    = (id, p) => rpc("sc_dept_save", { p_id: id || null, p });
export const scDeptDelete  = id => rpc("sc_dept_delete", { p_id: id });
export const scContactSave = (id, p) => rpc("sc_contact_save", { p_id: id || null, p });
export const scContactDelete = id => rpc("sc_contact_delete", { p_id: id });
// 寄信名單（2026-12-01，2027-01-30-mailing.sql）。網站不寄信，這幾支只讀 email 與記「聯絡過哪些學校」。
// 人的 email 只有管得了紀錄的人叫得到，而且學員沒勾電子報的不會回來（門與同意都在資料庫）。
export const mlSchoolEmails = () => rpc("ml_school_emails");
export const mlPeopleEmails = () => rpc("ml_people_emails");
export const scOutreachList = () => rpc("sc_outreach_list");
export const scOutreachOf   = school => rpc("sc_outreach_of", { p_school: school });
export const scOutreachSave = p => rpc("sc_outreach_save", { p });
export const scOutreachDelete = id => rpc("sc_outreach_delete", { p_id: id });
// 一次加很多所學校（2027-01-31-universities.sql）：「還沒對到的寫法」上認得出來的大學。已經認得出來的資料庫會跳過。
export const scAddMany = schools => rpc("sc_add_many", { p: schools });
// 一格字拆成幾所學校（2027-02-02-split-and-names.sql）。schools 是學校的 id，照先後順序。
export const scSplit = (raw, schools) => rpc("sc_split", { p_raw: raw, p_schools: schools });
// 不是學校的字（2027-02-03-not-a-school.sql）：標起來、放回去、列出標過的。那一支還沒跑的時候清單回空的，按鈕按了會講要跑哪一支。
export const scSkip = raw => rpc("sc_skip", { p_raw: raw });
export const scUnskip = norm => rpc("sc_unskip", { p_norm: norm });
export const scSkippedList = () => rpc("sc_skipped_list").then(r => (Array.isArray(r) ? r : [])).catch(() => []);
// 手寫的那一份（admin/records/more-schools.json）：台灣的國際學校與 UWC。跟大學名冊一起，只有管的人打開「還沒對到的寫法」才載。
let extraFlight = null;
export function loadMoreSchools() {
  if (!extraFlight) extraFlight = fetch("more-schools.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error("more-schools.json " + r.status); return r.json(); }).then(d => (d && Array.isArray(d.schools) ? d.schools : [])).catch(e => { extraFlight = null; throw e; });
  return extraFlight;
}
// 全世界大學的名冊（scripts/schools/build-universities.mjs 產生的那一份，七百多 KB）。只有管的人打開「還沒對到的寫法」才載，載一次。
let uniFlight = null;
export function loadUniversities() {
  if (!uniFlight) uniFlight = fetch("universities.json").then(r => { if (!r.ok) throw new Error("universities.json " + r.status); return r.json(); }).then(d => (d && Array.isArray(d.list) ? d.list : [])).catch(e => { uniFlight = null; throw e; });
  return uniFlight;
}
// 教育部名冊（scripts/schools/build.mjs 產生的那一份，跟這一頁同一個資料夾）。按「從教育部名冊更新」的時候才載。
export async function loadSchoolDirectory() {
  const res = await fetch("schools-directory.json", { cache: "no-cache" });
  if (!res.ok) throw new Error("schools-directory.json " + res.status);
  const d = await res.json();
  if (!d || !Array.isArray(d.schools) || !d.schools.length) throw new Error("bad_school_list");
  return d.schools;
}

// 資料庫回的代碼翻成人話。先命中先贏。
const SAYS = [
  ["cannot_end_self", "acct.saysSelf"], ["president_only_promotion", "acct.saysPres"], ["public.account_follow", "acct.noSql"],
  // 學校：函式還不在（2027-01-29-schools.sql 沒跑）要排最前面，PostgREST 回的句子裡有函式的名字。
  ["sc_skip", "sc.noSkipSql"], ["sc_unskip", "sc.noSkipSql"],
  ["sc_split", "sc.noSplitSql"], ["need_two_schools", "says.needTwoSchools"],
  ["sc_add_many", "sc.noUniSql"],
  ["ml_school_emails", "ml.noSql"], ["ml_people_emails", "ml.noSql"], ["sc_outreach", "ml.noSql"], ["need_outreach_title", "says.needOutreachTitle"],
  ["sc_list", "sc.noSql"], ["sc_get", "sc.noSql"], ["sc_untidy", "sc.noSql"], ["sc_import", "sc.noSql"],
  ["school_exists", "says.schoolExists"], ["need_school_name", "says.needSchoolName"], ["name_is_school", "says.nameIsSchool"], ["need_dept_name", "says.needDeptName"],
  ["dept_exists", "says.deptExists"], ["need_contact", "says.needContact"], ["bad_school_list", "says.badSchoolList"], ["no_such_school_rec", "says.notFound"], ["no_such_dept", "says.notFound"], ["no_such_contact", "says.notFound"],
  ["not_records_manager", "says.notManager"], ["not_records_viewer", "says.notViewer"],
  // 2027-02-06 那一支還沒跑：要排在下面那些代碼前面（PostgREST 回的句子裡有函式的名字）。
  ["rc_speaker_unset", "says.noSpeakerSql"], ["speaker_on_event_page", "says.spkOnPage"], ["speaker_no_name", "says.spkNoName"], ["too_many_speakers", "says.spkTooMany"],
  ["not_event_editor", "says.notEventEditor"], ["not_event_viewer", "says.notEventViewer"],
  ["not_form_creator", "says.notCreator"], ["not_form_editor", "says.notEditor"], ["not_form_owner", "says.notOwner"], ["not_form_reader", "says.notReader"],
  ["not_senior", "says.notSenior"], ["empty_title", "says.needPosTitle"], ["no_such_position", "says.noPosition"], ["bad_season", "says.badSeason"],
  ["form_not_found", "says.notFound"], ["no_such_person", "says.noPerson"], ["no_such_school", "says.notFound"], ["need_school", "says.needSchool"], ["need_work", "says.needWork"], ["years_backwards", "says.yearsBackwards"], ["no_such_event", "says.noEvent"], ["no_such_term", "says.noTerm"], ["no_such_pair", "says.notFound"],
  ["bad_question_type", "says.badType"], ["bad_logic", "says.badLogic"], ["bad_config", "says.badLogic"], ["anon_contact_q", "says.anonContact"],
  ["need_title", "says.needTitle"], ["need_question_label", "says.needLabel"], ["need_options", "says.needOptions"], ["bad_scale", "says.badScaleDef"], ["bad_key", "says.badKey"],
  ["question_type_locked", "says.typeLocked"], ["question_has_answers", "says.hasAnswers"], ["anonymous_locked", "says.anonLocked"],
  ["need_questions", "says.needQuestions"], ["has_responses", "says.hasResponses"], ["bad_person", "says.badPerson"],
  ["mentor_cannot_read", "says.mentorRead"], ["pair_readers_by_person", "says.pairByPerson"],
  ["same_person", "says.samePerson"], ["both_have_accounts", "says.bothAccounts"], ["has_account", "says.hasAccount"], ["email_taken", "says.emailTaken"],
  ["slug_taken", "says.slugTaken"], ["bad_slug", "says.badSlug"], ["not_president", "says.notPresident"], ["both_have_accounts", "says.bothAccounts"], ["not_both_accounts", "says.notBothAccounts"], ["has_unused_invite", "says.unusedInvite"], ["cannot_remove_self", "says.cannotSelf"], ["cannot_retire_president", "says.cannotPresident"], ["need_name_or_email", "err.needName"],
  // 關係網（2027-01-03）。too_long:bio 這幾條要排在下面那句 too_long 前面（誰先被 includes 命中誰贏）。
  ["consent_needs_self", "says.consentSelf"], ["bad_label", "says.badLabel"], ["bad_years", "says.badYears"], ["bad_year", "says.badYear"], ["bad_rel_open", "says.badRelOpen"],
  ["photo_not_https", "says.photoNotHttps"], ["too_long:bio", "says.longBio"], ["too_long:rel_note", "says.longNote"], ["too_long:nickname", "says.longNickname"], ["too_long:how_known", "says.longHowKnown"], ["too_long:", "says.longField"],
  ["contact_taken", "says.contactTaken"], ["need_value", "says.needValue"], ["bad_email", "says.badEmail"], ["login_email", "says.loginEmail"], ["bad_contact_kind", "says.badContactKind"], ["too_long", "says.tooLong"],
  // 2027-02-18：要排在 rc_event 前面（後者是前者的開頭）。
  ["rc_set_event_public", "says.noPages"], ["rc_event_public", "says.noPages"], ["set_event_programme", "says.noPages"], ["event_programme_options", "says.noPages"],
  ["not_records_event", "says.notRecordsEvent"], ["no_such_programme", "says.noProgramme"], ["programme_cannot_join", "says.noProgramme"],
  ["rc_bootstrap", "says.noTables"], ["rc_event", "says.noTables"],
  // 函式還不在（2027-01-03-people-network.sql 沒跑）：PostgREST 回的句子裡有函式的名字。
  ["set_not_open", "says.setNotOpen"], ["no_link", "says.noLink"],
  // 2027-03-07 公開連結。那一支還沒跑：PostgREST 回的句子裡有函式的名字。
  ["bad_days", "says.badDays"], ["bad_max", "says.badMax"], ["no_such_link", "says.noLink"], ["no_such_held", "says.noHeld"], ["rc_open_link", "says.noOpen"], ["rc_join_seen", "says.noOpen"],
  // 2027-01-26 那一支還沒跑：要排在 rc_profile_link 前面（後者是前者的開頭）。
  ["rc_profile_link_set", "says.noSets"],
  ["rc_label_set", "says.noNetwork"], ["rc_save_profile", "says.noNetwork"], ["rc_profile_link", "says.noNetwork"],
];
export function says(err) {
  const m = String((err && err.message) || err || "");
  for (const [code, key] of SAYS) if (m.includes(code)) return T(key);
  if (m.includes("not_signed_in")) return lang() === "zh" ? "你的登入已經過期了，重新登入一次就好。" : "Your sign-in has expired. Sign in again.";
  // 資料庫的原文（duplicate key、violates…）不給人看：翻成一句人話（2026-12-11，Paul 看到 rc_identities_one 那串）
  if (/duplicate key|violates|constraint|syntax error|null value in column/i.test(m)) return T("says.dbClash");
  return m;
}
// 照片傳不上去的原因。Storage 回的句子跟資料庫函式的不一樣（沒有我們的代碼），先認這幾種，認不得的再交給 says()。
export function saysUpload(err) {
  const m = String((err && err.message) || err || "");
  if (/bucket not found/i.test(m)) return T("says.noBucket");
  if (/row-level security|unauthorized|not authorized/i.test(m)) return T("says.notManager");
  if (/exceeded the maximum|too large/i.test(m)) return T("says.photoBig");
  if (/mime type/i.test(m)) return T("says.photoType");
  return says(err);
}
