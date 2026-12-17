// 申請管理的資料層。直接用 shared/，**不 import 別的功能資料夾**
//（跟 app/ 與 availability/ 同一條規矩：一個功能壞掉不該讓別的功能打不開）。
import { supabase } from "../../shared/supabase.js";
import { authMessage, whoAmI } from "../../shared/auth.js";
import { T, lang } from "./strings.js";
import * as F from "../../shared/forms.js";

const need = () => { if (!supabase) throw new Error(authMessage(null)); };
// 題目範本（2026-12-11，資料表 form_question_templates，遷移檔 2027-03-05-question-templates.sql）：讀清單、存一個、拿掉一個。
// 三個編輯器的 data.js 各有這一段（功能資料夾不互相 import）；怎麼用在 shared/forms.js 的「題目範本」那一段。
F.tplUse({
  list: async () => { need(); const r = await supabase.from("form_question_templates").select("id,name,items").order("name"); if (r.error) throw r.error; return r.data || []; },
  save: async (name, items) => { need(); const r = await supabase.from("form_question_templates").insert({ name, items }).select("id,name,items").single(); if (r.error) throw r.error; return r.data; },
  del: async id => { need(); const r = await supabase.from("form_question_templates").delete().eq("id", id); if (r.error) throw r.error; },
});

// 我是誰。role 決定看不看得到這一頁，board_role 決定改不改得動，
// team 決定看得到哪一份表單。**三個都要**，少一個就得在別的地方猜。
export async function loadMe(userId) {
  need();
  // 2026-11-06 起從 shared/auth.js 的 whoAmI() 拿：profiles 與 my_access() 同時查、同一個分頁十分鐘內不重問
  //（理由與清除時機寫在那裡）。這裡只負責把那一列整理成這一組要的形狀。
  const { row: data, ws, info } = await whoAmI(userId);
  if (!data) return null;
  // id 一定要帶（2026-11-09 補）：之前沒帶，r.requester === me.id 那幾處永遠對不上，
  // 「我送過的」需求單、總覽的「你送的需求單」與「下一場會議」兩張卡都是空的，需求單的草稿也變成大家共用一格。
  return {
    id: userId,
    role: data.role,
    board: data.board_role || "member", rank: data.rank_real || data.board_role || "member",
    team: data.team || "",
    name: data.name_zh || data.name_en || "",
    senior: data.board_role === "president" || data.board_role === "senior_adviser",
    pres: data.board_role === "president",
    ws,
    // 每個工作區是哪個 team 的、叫什麼（2026-11-23）：側欄的「我的工作區」用。
    wsInfo: info || {},
  };
}

// 表單清單加每一份收到幾件。
//
// **兩個查詢，不是一句 join。** PostgREST 的巢狀 count 在 RLS 下的行為
// 不好預測（申請那張表的政策跟表單那張不一樣），而「數字少算了」
// 在畫面上看起來完全正常 —— 那是最糟的一種錯。
// 兩句各自誠實，然後在這裡對起來。
export async function loadForms() {
  need();
  const [fs, as] = await Promise.all([
    supabase.from("forms")
      .select("id, team, kind, title, status, lang, opens_at, closes_at, notify_by, updated_at")
      .order("updated_at", { ascending: false }),
    supabase.from("applications").select("form_id, status"),
  ]);
  if (fs.error) throw fs.error;
  if (as.error) throw as.error;
  const byForm = new Map();
  for (const a of as.data) {
    if (!byForm.has(a.form_id)) byForm.set(a.form_id, { total: 0, received: 0 });
    const c = byForm.get(a.form_id);
    c.total++;
    if (a.status === "received") c.received++;
  }
  return fs.data.map(f => ({ ...f, counts: byForm.get(f.id) || { total: 0, received: 0 } }));
}

export async function loadForm(id) {
  need();
  const [f, q] = await Promise.all([
    supabase.from("forms").select("*").eq("id", id).maybeSingle(),
    supabase.from("form_questions").select("*").eq("form_id", id).order("ord").order("id"),
  ]);
  if (f.error) throw f.error;
  if (q.error) throw q.error;
  if (!f.data) throw new Error(T("err.noForm"));
  // 引擎要的形狀（config、logic 補預設），ord 留著（排序要用）。
  return { form: f.data, questions: (q.data || []).map(x => Object.assign(F.normalize(x), { ord: x.ord })) };
}

// 新表單一律是 draft。**沒有「建立就開放」這條路**：
// 一份沒有題目的表單開放出去，路人看到的是一個空表單。
export async function createForm(team, title, kind) {
  need();
  const { data, error } = await supabase.from("forms")
    .insert({ team, title, kind, status: "draft" }).select("id").single();
  if (error) throw error;
  return data.id;
}

// 只送畫面上真的有那一格的欄位。**不要整個物件送回去** ——
// 送回一個我們沒有權限寫的欄位（created_at、updated_at）整句會被拒，
// 而那個拒絕長得像「存檔失敗」，看不出是哪一欄的問題（2026-09-01 的坑）。
const FORM_FIELDS = ["title", "intro", "kind", "lang", "status",
                     "opens_at", "closes_at", "notify_by", "interview_url", "team",
                     "max_responses", "hidden_fields", "confirm_mail"];
export async function saveForm(id, patch) {
  need();
  const clean = {};
  for (const k of FORM_FIELDS) if (k in patch) clean[k] = patch[k] === "" ? null : patch[k];
  // title 不准變成 null，那會讓清單上出現一份沒有名字的表單。
  if ("title" in clean && !clean.title) throw new Error(T("err.formName"));
  if ("hidden_fields" in clean) clean.hidden_fields = F.cleanHiddenNames(clean.hidden_fields || "");
  if ("max_responses" in clean) clean.max_responses = clean.max_responses ? Math.max(1, parseInt(clean.max_responses, 10) || 0) || null : null;
  const { error } = await supabase.from("forms").update(clean).eq("id", id);
  if (error) throw error;
}

export async function deleteForm(id) {
  need();
  const { error } = await supabase.from("forms").delete().eq("id", id);
  if (error) throw error;
}

// ── 題目（2026-11-13 起是畫布，shared/forms.js）────────────────────────
// 一題存回去的欄位。2026-12-20-form-engine.sql 多了 config、logic、key；還沒跑的資料庫（PGRST204 = 沒有這一欄）退回四個舊欄位。
// required 走 F.wireRequired：藏起來的題送 false，它的必填記在 config.req（2026-12-11，見 shared/forms.js 的 normalize）。
const qRow = q => ({ label: q.label, help: q.help || null, type: q.type, required: F.wireRequired(q), options: q.options || [],
                     config: q.config || {}, logic: q.logic || [], key: q.key || null });
const oldRow = q => ({ label: q.label, help: q.help || null, type: q.type, required: F.wireRequired(q), options: q.options || [] });
const colMissing = e => e && (String(e.code) === "PGRST204" || String(e.code) === "42703");
const typeRefused = e => e && String(e.code) === "23514" && /type/.test(String(e.message || ""));
function qErr(e) {
  if (e && String(e.code) === "23505") return new Error(T("err.qKey"));
  if (typeRefused(e)) return new Error(T("err.oldDb"));
  return e;
}

// 在第 at 個位置插一題（at = 題數就是放在最後）。後面的題 ord 往後推一格，只改真的變了的。回新的那一題的 id。
// id（選填，2026-12-11）：畫面先用瀏覽器配好的 id 把那一題畫出來，存的時候用同一個 id，之後那一題的自動存檔才對得到。
export async function insertQuestion(formId, q, at, existing, id) {
  need();
  const list = (existing || []).slice().sort((a, b) => a.ord - b.ord);
  const pos = Math.max(0, Math.min(at == null ? list.length : at, list.length));
  const withId = id ? { id } : {};
  let r = await supabase.from("form_questions").insert({ ...qRow(q), ...withId, form_id: formId, ord: pos + 1 }).select("id").single();
  if (colMissing(r.error)) r = await supabase.from("form_questions").insert({ ...oldRow(q), ...withId, form_id: formId, ord: pos + 1 }).select("id").single();
  if (r.error) throw qErr(r.error);
  const ids = list.map(x => x.id); ids.splice(pos, 0, r.data.id);
  await reorderQuestions(list.concat([{ id: r.data.id, ord: pos + 1 }]), ids);
  return r.data.id;
}
// 舊的「加這一題」（放在最後）留著給還在用的地方。
export async function addQuestion(formId, q, existing) { return insertQuestion(formId, q, (existing || []).length, existing); }

export async function saveQuestion(id, q) {
  need();
  let r = await supabase.from("form_questions").update(qRow(q)).eq("id", id);
  if (colMissing(r.error)) r = await supabase.from("form_questions").update(oldRow(q)).eq("id", id);
  if (r.error) throw qErr(r.error);
}

export async function deleteQuestion(id) {
  need();
  const { error } = await supabase.from("form_questions").delete().eq("id", id);
  if (error) throw error;
}

// 照新的 id 順序把 ord 改成 1、2、3…（只改真的變了的）。拖曳、上下移動、插在中間都走這一支。
// **一句一句改，中間會有一瞬間兩題同號**，那是可以接受的：form_questions 刻意沒有 unique(form_id, ord)（見那張表的註解）。
export async function reorderQuestions(items, ids) {
  need();
  for (const p of F.reorderPatch(items, ids)) {
    const { error } = await supabase.from("form_questions").update({ ord: p.ord }).eq("id", p.id);
    if (error) throw error;
  }
}
// 上下移動：跟旁邊那一題交換 ord（留著給舊的測試與呼叫的地方）。
export async function swapOrd(a, b) {
  need();
  const r1 = await supabase.from("form_questions").update({ ord: b.ord }).eq("id", a.id);
  if (r1.error) throw r1.error;
  const r2 = await supabase.from("form_questions").update({ ord: a.ord }).eq("id", b.id);
  if (r2.error) throw r2.error;
}

// president 開表單的時候要選 team。清單就是現有幹部填過的 team。
// **不寫死六個 team 的名字**：BT 每年換屆，team 會改名也會增減，
// 寫死的那一份會在某一年變成錯的，而且沒有人會想到要來改這裡。
export async function loadTeams() {
  need();
  const { data, error } = await supabase.from("profiles").select("team").eq("role", "cadre");
  if (error) throw error;
  return [...new Set((data || []).map(r => (r.team || "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "zh-Hant"));
}

// ── 批 4：申請與寄信 ──────────────────────────────────────────────────

// 一份表單收到的申請，連同答案。
//
// **答案一次全部拿回來，不是點開才查。** 一份表單一百多件、每件十題，
// 是一千多列 —— 對 Postgres 是小事，但「點開才查」會讓審核的人每看一個人
// 就等一次網路，而審核就是一個一個看。
// meta（隱藏欄位的值）是 2026-12-20-form-engine.sql 才有的欄。還沒跑那一支的資料庫回 42703，退回不帶它。
const APP_COLS = "id, user_id, applicant_name, applicant_school, applicant_grade, " +
                 "applicant_email, guardian_email, status, submitted_at, decided_at, checked_in_at";
async function appRows(formId) {
  const q = cols => supabase.from("applications").select(cols).eq("form_id", formId).order("submitted_at", { ascending: true });
  // ticket_id（報名的是哪一種類型）是 2027-01-02-event-speakers-tickets.sql 加的，meta 是 2026-12-20 加的；哪一支還沒跑就少讀那一欄。
  // change_* 與 revised_at（請他補充）是 2027-03-19-ask-for-changes.sql 加的。
  let r = await q(APP_COLS + ", meta, ticket_id, change_note, change_asked_at, revised_at");
  if (r.error && r.error.code === "42703") r = await q(APP_COLS + ", meta, ticket_id");
  if (r.error && r.error.code === "42703") r = await q(APP_COLS + ", meta");
  return r.error && r.error.code === "42703" ? q(APP_COLS) : r;
}
// 上傳的檔案：60 秒的簽名網址。Storage 的政策只讓改得動那份表單的人拿得到（2026-12-22-form-uploads.sql）。
export async function fileUrl(path) {
  need();
  const { data, error } = await supabase.storage.from("form-uploads").createSignedUrl(path, 60);
  if (error) throw error;
  return data.signedUrl;
}
export async function loadApplications(formId) {
  need();
  // 2026-12-11：答案只拿這一份表單的（以前沒有篩，RLS 放行的每一份表單的答案整包拿回來，Co-President 拿到的是全部）。
  // 報名類型的名字跟著同一輪問（以前等報名回來才問）。
  const [ap, an, tk] = await Promise.all([
    appRows(formId),
    supabase.from("application_answers").select("application_id, question_id, value, applications!inner(form_id)").eq("applications.form_id", formId),
    loadTicketNames(formId),
  ]);
  if (ap.error) throw ap.error;
  if (an.error) throw an.error;
  const byApp = new Map();
  for (const a of an.data || []) {
    if (!byApp.has(a.application_id)) byApp.set(a.application_id, new Map());
    byApp.get(a.application_id).set(a.question_id, a.value);
  }
  // 報名類型的名字（2027-01-02）：有人帶著 ticket_id 才問。看得到這份報名的人才拿得到（form_ticket_names 的門是 form_can_view）；問不到就不印那個標籤。
  const names = new Map();
  for (const t of tk) names.set(t.id, t);
  return (ap.data || []).map(a => ({ ...a, answers: byApp.get(a.id) || new Map(), ticket: (a.ticket_id && names.get(a.ticket_id)) || null }));
}
export const loadTicketNames = formId => supabase.rpc("form_ticket_names", { p_form: formId }).then(r => (r.error || !Array.isArray(r.data) ? [] : r.data), () => []);

// 一次改很多筆。**回傳真的改了幾筆** —— 狀態本來就一樣的不算，
// 那正是「按兩次錄取不會寄兩封信」的地方。
export async function decide(ids, status) {
  need();
  const { data, error } = await supabase.rpc("decide_applications",
    { p_ids: ids, p_status: status });
  if (error) throw error;
  return data;
}

// 請他補充（2027-03-19）：回傳寄了幾封。十分鐘內同一段話不會寄第二封，資料庫擋的。
export async function askChanges(ids, note) {
  need();
  const { data, error } = await supabase.rpc("ask_for_changes", { p_ids: ids, p_note: note });
  if (error) throw error;
  return data;
}
// 刪掉申請。先刪資料庫那一邊，再把那幾個人上傳的檔案清掉（政策是申請不在了才刪得掉檔案，順序不能反）。
// 檔案沒刪乾淨不算整件事失敗，回傳 fileErr 讓畫面講清楚。
export async function deleteApplications(apps) {
  need();
  const { data, error } = await supabase.rpc("delete_applications", { p_ids: apps.map(a => a.id) });
  if (error) throw error;
  let fileErr = null;
  for (const a of apps) {
    if (!a.form_id || !a.user_id) continue;
    const dir = a.form_id + "/" + a.user_id, box = supabase.storage.from("form-uploads");
    const ls = await box.list(dir, { limit: 100 });
    if (ls.error) { fileErr = ls.error; continue; }
    const paths = (ls.data || []).filter(f => f.name).map(f => dir + "/" + f.name);
    if (!paths.length) continue;
    const rm = await box.remove(paths);
    // 政策擋下來的時候 Storage 不會報錯，只是回一個比較短的清單。
    if (rm.error || (rm.data || []).length < paths.length) fileErr = rm.error || new Error(dir);
  }
  return { n: data, fileErr };
}

export async function sendMail() {
  need();
  const { data, error } = await supabase.rpc("send_pending_mail", { p_limit: 100 });
  if (error) throw error;
  // 這支函式回的是一列 (sent, failed)。PostgREST 把它包成陣列。
  const row = Array.isArray(data) ? data[0] : data;
  return { sent: (row && row.sent) || 0, failed: (row && row.failed) || 0 };
}

// 還沒寄出去的信。**這一句是用資料庫寄信那個取捨成立的前提** ——
// 看不見的東西壞掉沒有人會發現。
export async function loadPending(formId) {
  need();
  const { data, error } = await supabase.from("mail_outbox")
    .select("id, to_email, kind, created_at, tries, error")
    .eq("form_id", formId).is("sent_at", null)
    .order("created_at");
  if (error) throw error;
  return data || [];
}
// 全部還沒寄出去的信，不分表單（2026-10-15，後台首頁那一句「還有 N 封信沒寄出去」）。
// RLS 決定看得到哪幾封：自己 team 的表單那幾封，Co-President 全部。
// 只拿數字要用的欄位，不拿 to_email 與 body：首頁不需要知道寄給誰。
export async function loadPendingAll() {
  need();
  const { data, error } = await supabase.from("mail_outbox")
    .select("id, form_id, tries, error").is("sent_at", null);
  if (error) throw error;
  return data || [];
}

// 首頁「今天要處理的事」與「你的 team」（2026-10-19，後台第二次重整批 2）。**只讀，沒有寫入。**
// Paul 2026-10-19 拍板加這一支。規矩兩條（設計文件第 3 段第三輪）：
//   1. **只查 canEnter 說進得去的那幾項，其他連問都不問。** 一般幹部不該看到「等你核可 0 人」，
//      那等於告訴他有一個他進不去的功能；而 stories_for_review() 對非 president 回空清單不報錯，光靠結果分不出來。
//   2. intern 的進度**只數筆數，不拿人名**；完全不讀 entries（test/admin-hub.test.mjs 守著）。
// 每一項各自接住：載不到是 null，不是 0。0 跟載不到是兩回事，首頁要分開畫。
export async function loadTodo(me) {
  need();
  // 2026-10-24：pres 這裡的意思是 senior（Co-President 或 Senior Adviser）；istaff 是被派進實習護照工作區的人。
  const pres = !!me && !!me.senior;
  const istaff = pres || !!((me && me.ws) || {})["intern-passport"];
  const q = {
    // 所有幹部讀得到：資源（算每個 team 有幾條）、幹部名單（找每個 team 的 Director；進度牆本來就看得到名字）。
    resources: supabase.from("resources").select("id, team, status"),
    roster: supabase.from("profiles").select("id, name_zh, name_en, team, board_role").eq("role", "cadre"),
    // 2026-10-23 批 4：「你的 team」從工作區算；「你的存取」印工作區的名字；Director 讀不到名單時從公開團隊頁算（公開資料）。
    workspaces: supabase.from("workspaces").select("id, kind, team, title_zh, title_en, active"),
    directors: supabase.rpc("public_team"),
  };
  if (pres) {
    q.team = supabase.from("profiles").select("id").eq("role", "cadre").eq("public_profile", true).eq("public_approved", false);
    q.stories = supabase.rpc("stories_for_review");
  }
  if (istaff) {
    q.interns = supabase.from("profiles").select("id").eq("role", "intern");
    q.stamps = supabase.from("intern_stamps").select("task_id");
  }
  const keys = Object.keys(q);
  const rs = await Promise.allSettled(keys.map(k => q[k]));
  const out = {};
  keys.forEach((k, i) => {
    const r = rs[i];
    out[k] = r.status === "fulfilled" && !r.value.error ? (r.value.data || []) : null;
  });
  return out;
}

// ── 批 6：活動營運 ────────────────────────────────────────────────────
export async function setCheckIn(ids, present) {
  need();
  const { data, error } = await supabase.rpc("set_check_in",
    { p_ids: ids, p_present: present });
  if (error) throw error;
  return data;
}

export async function sendNotice(formId, statuses, subject, body) {
  need();
  const { data, error } = await supabase.rpc("send_notice",
    { p_form_id: formId, p_statuses: statuses, p_subject: subject, p_body: body });
  if (error) throw error;
  return data;
}

// 資料庫丟出來的錯誤代碼翻成人話。
//
// **看到這幾句話的人多半是一個沒有設定過 Vault 的學生。**
// 「mail_not_configured」對他來說跟一段亂碼沒有兩樣，
// 而他需要知道的是「去哪裡做什麼」，不是那個代碼長什麼樣。

// ── 成員分頁（2026-10-23，第三次重整批 3）：讀誰在工作區裡、找人的名單、派與移出。門都在資料庫那三支函式裡。 ──
export async function loadWorkspaces() {
  need();
  const { data, error } = await supabase.from("workspaces").select("id, kind, team, title_zh, title_en, owner, active").order("id");
  if (error) throw error;
  return data || [];
}
export async function loadMembers(ws) {
  need();
  const { data, error } = await supabase.rpc("workspace_members", { p_ws: ws });
  if (error) throw error;
  return data || [];
}
// 找人用：幹部的名字與職級。幹部本來就讀得到所有幹部的這幾欄（profiles_read），**不讀 email**。
export async function loadCadres() {
  need();
  const { data, error } = await supabase.from("profiles").select("id, name_zh, name_en, board_role, team").eq("role", "cadre").order("name_en");
  if (error) throw error;
  return data || [];
}
export async function assign(id, ws, level) {
  need();
  const { data, error } = await supabase.rpc("assign", { p_target: id, p_ws: ws, p_level: level });
  if (error) throw error;
  return data;
}
export async function unassign(id, ws) {
  need();
  const { data, error } = await supabase.rpc("unassign", { p_target: id, p_ws: ws });
  if (error) throw error;
  return data;
}

// 每一列是 [代碼, 中文, 英文]（2026-10-19 中英切換），says() 看現在的語言挑一句。代碼本身不動。
const SAYS = [
  // 場地（2026-11-10）
  ["not_venue_editor", "場地只有 Co-President 與紀錄工作區的人改得動。", "Only Co-Presidents and Records members can change venues."],
  ["venue_exists", "同一個城市已經有這個名字的場地了，去清單裡找它。", "A venue with this name is already listed in this city. Find it in the list."],
  ["no_such_venue", "找不到這個場地，可能剛被刪掉了。", "This venue no longer exists. It may have just been deleted."],
  ["need_contact", "聯絡人至少要有名字、email、電話、LINE 其中一樣。", "A contact needs at least a name, email, phone or LINE."],
  ["bad_capacity", "容納人數要是數字。", "Capacity must be a number."],
  ["need_venue_name", "場地要有名字。", "A venue needs a name."],
  ["not_event_venue_editor", "這場活動要「改」以上才換得了場地。", "You need Edit on this event to change its venue."],
  ["bad_email", "這看起來不像 email。", "That does not look like an email."],
  ["venues_list", "場地資料表還沒建，請 Paul 跑 2026-12-14-venues.sql。", "The venue tables are not set up yet. Ask Paul to run 2026-12-14-venues.sql."],
  // 會議範本與紀錄（2026-11-13）
  ["no_sections", "範本至少要有一段（一個小標題）。", "A template needs at least one section (a heading)."],
  ["no_such_template", "找不到這份範本，可能剛被封存或刪掉了。", "This template no longer exists. It may have just been archived."],
  ["save_meeting_minutes", "記會議紀錄要等資料庫更新（2026-12-18-meeting-templates.sql）跑完。", "Typing minutes needs the 2026-12-18-meeting-templates.sql database update to be run first."],
  ["save_meeting_template", "會議範本要等資料庫更新（2026-12-18-meeting-templates.sql）跑完。", "Meeting templates need the 2026-12-18-meeting-templates.sql database update to be run first."],
  // 請他補充、刪申請（2027-03-19）
  ["need_change_note", "先寫一句想請他補充什麼。", "Write what you would like them to add first."],
  ["change_note_too_long", "這一段太長了，最多 2000 個字。", "That note is too long. The limit is 2,000 characters."],
  ["already_accepted", "選起來的人裡有已經錄取的，請他補充會把錄取收回去。先取消勾選那幾個人。", "Some of the people you selected are already accepted. Asking for changes would take that back, so clear them first."],
  ["ask_for_changes", "請人補充要等資料庫更新（2027-03-19-ask-for-changes.sql）跑完。", "Asking for changes needs the 2027-03-19-ask-for-changes.sql database update to be run first."],
  ["delete_applications", "刪申請要等資料庫更新（2027-03-19-ask-for-changes.sql）跑完。", "Deleting applications needs the 2027-03-19-ask-for-changes.sql database update to be run first."],
  // 會議（2026-11-02）
  ["not_invited", "這場會的名單上沒有你。", "You are not on this meeting's list."],
  ["bad_doc_url", "會議紀錄的連結要是 Google Docs 或 Drive 的。", "The notes link must be a Google Docs or Drive link."],
  ["bad_time", "結束要在開始之後。", "The end must be after the start."],
  ["no_such_meeting", "找不到這場會，可能已經刪了。", "Meeting not found; it may have been deleted."],
  ["gcal_no_event", "這場會沒有在 Google 日曆上（排的時候 Google 連不上，邀請是用信裡的日曆檔寄的），不能再送一次。", "This meeting isn't on Google Calendar (Google was unreachable when it was scheduled, so invites went out as calendar files). It can't be resent."],
  ["gcal_not_ready", "Google 日曆還沒設定好（Vault 少了值，或 http 擴充沒開），見 docs/2026-10-29-google-calendar-setup.md。", "Google Calendar isn't set up (Vault values or the http extension are missing). See docs/2026-10-29-google-calendar-setup.md."],
  ["gcal_retry", "再送一次要等資料庫更新（2026-11-23 那支遷移檔）跑完。", "Resending needs the 2026-11-23 database update to be run first."],
  // 活動上架（2026-11-01）
  ["not_team_manager", "開活動要在那個 team 是「改」以上，或是 Senior 裡的人。請那個 team 的 Director 把你加進去。", "Creating an event needs Edit or higher on that team, or someone in Senior. Ask that team's Director to add you."],
  ["slug_taken", "這個代號已經有人用了，換一個。", "That slug is already taken. Pick another."],
  ["slug_in_use", "這個專案的代號跟一場對外的活動（或另一個對外的專案）一樣，兩個會搶同一個網址，所以不能對外。", "This project's slug is the same as a public event (or another public project). They would share one link, so it cannot go public."],
  ["p_blocks", "區塊還不在資料庫裡，要先跑 2027-02-25-project-blocks.sql。", "Blocks are not in the database yet. Run 2027-02-25-project-blocks.sql first."],
  ["too_many_blocks", "一個專案最多 12 個區塊。", "A project can have up to 12 blocks."],
  ["too_many_items", "一個區塊最多 12 項。", "A block can have up to 12 items."],
  ["blocks_too_long", "區塊裡的字太多了，刪掉一些再存。", "There is too much text in the blocks. Trim some and save again."],
  ["bad_block", "區塊的資料不對，重新整理這一頁再試一次。", "The block data is not valid. Reload the page and try again."],
  ["p_usual_months", "照片與好幾個月份還不在資料庫裡，要先跑 2027-02-24-project-photos-months-delete.sql。", "Photos and several months are not in the database yet. Run 2027-02-24-project-photos-months-delete.sql first."],
  ["set_project_page", "專案的對外介紹還不在資料庫裡，要先跑 2027-02-21-projects-are-programmes.sql。", "Project pages are not in the database yet. Run 2027-02-21-projects-are-programmes.sql first."],
  ["no_such_programme", "找不到那個專案，或它已經收起來了。", "That project was not found, or it is archived."],
  ["project_has_events", "這個專案裡還有活動（放進來的或列在這裡的），所以不能刪。先把它們拿出專案。", "This project still has events in it or listed under it, so it cannot be deleted. Remove them first."],
  ["project_has_forms", "這個專案還有報名表，所以不能刪。", "This project still has sign-up forms, so it cannot be deleted."],
  ["too_many_photos", "一個專案最多 24 張照片。", "A project can have up to 24 photos."],
  ["bad_photo", "照片的網址不對。", "That photo link is not valid."],
  ["delete_project", "刪專案的功能還不在資料庫裡，要先跑 2027-02-24-project-photos-months-delete.sql。", "Deleting projects is not in the database yet. Run 2027-02-24-project-photos-months-delete.sql first."],
  // 專案（2026-12-26）
  ["not_team_editor", "開專案要在那個 team 是「改」以上，或是 Senior 裡的人。請那個 team 的 Director 把你加進去。", "Creating a project needs Edit or higher on that team, or someone in Senior. Ask that team's Director to add you."],
  ["not_senior", "整個 BT 的專案只有 Senior 裡的人開得了。", "Only people in Senior can create a Whole BT project."],
  ["no_such_team", "找不到這個 team，重新整理再試一次。", "Team not found. Refresh and try again."],
  ["no_such_project", "找不到這個專案，可能已經收起來了。重新整理再試一次。", "Project not found. It may have been archived. Refresh and try again."],
  ["other_team", "活動只能放進同一個 team 或整個 BT 的專案。", "An event can only go into a project of the same team or Whole BT."],
  ["not_site_event", "從紀錄倒進來的舊活動不能放進專案。", "Old events imported into Records cannot go into a project."],
  ["not_ws_edit", "這裡你只看得到、改不了。請這裡的 Director 把你改成「改」。", "You can view this but not edit it. Ask the Director to give you Edit."],
  ["bad_slug", "代號只能用小寫英文、數字和連字號，2 到 40 個字。", "The slug can only use lowercase letters, digits and hyphens, 2 to 40 characters."],
  ["cover_not_https", "封面網址要是 https:// 開頭。", "The cover URL must start with https://."],
  ["consent_required", "封面現在是「對外看不到」。到「照片」那個分頁，在封面那一塊按「放上對外頁」，或是把封面拿掉。", "The cover is marked Hidden. Open the Photos tab and press Show publicly on the cover, or remove the cover."],
  ["need_both_titles", "中英標題都要填才能準備好。", "Both titles are needed before it can be marked ready."],
  ["need_start", "要有開始時間才能準備好。沒有確定日期的話，填「通常在幾月」或勾「多數年份都會辦」也可以。", "A start time is needed before it can be marked ready. With no fixed date, set a usual month or tick Runs most years instead."],
  ["bad_month", "「通常在幾月」只能選 1 到 12 月，或不填。", "Usual month must be January to December, or left unset."],
  ["already_published", "已經在對外頁上了，要改先請 Co-President 撤下來。", "Already published; ask a Co-President to unpublish first."],
  ["not_relistable", "這是只在紀錄裡的舊活動，沒有上過對外頁，上不去。", "This is a records-only past event; it was never published and cannot be."],
  ["not_ready", "要先按「準備好了」。", "Mark it ready first."],
  ["not_published", "這場活動不在對外頁上。", "This event is not published."],
  ["not_event_editor", "你對這場活動只有「看」，改不動。", "You can only view this event, so you can't change it."],
  // 活動的照片與回饋表（2026-11-23）
  ["photo_not_https", "照片網址要 https 開頭。", "The photo URL must start with https."],
  ["too_many_photos", "一場活動最多放 30 張照片，先拿掉幾張再加。", "An event holds up to 30 photos. Remove some before adding more."],
  ["no_such_photo", "找不到這張照片，重新整理再試一次。", "Photo not found. Refresh and try again."],
  ["Bucket not found", "Storage 的 events bucket 還不在，要先跑 2027-01-01-event-photos.sql。還沒跑之前，封面可以先用貼連結的。", "The events storage bucket does not exist yet. Run 2027-01-01-event-photos.sql first. Until then, paste a link for the cover."],
  ["event_photos_list", "活動照片的函式還不在資料庫裡，要先跑 2027-01-01-event-photos.sql。", "The event photo functions are not in the database yet. Run 2027-01-01-event-photos.sql first."],
  ["add_event_photo", "活動照片的函式還不在資料庫裡，要先跑 2027-01-01-event-photos.sql。", "The event photo functions are not in the database yet. Run 2027-01-01-event-photos.sql first."],
  // 講者與報名類型（2026-11-23，2027-01-02-event-speakers-tickets.sql）。ticket_full 要排在下面那句 full 前面（誰先被 includes 命中誰贏）。
  ["bad_speaker_set", "那一套題目不是給講者的，或已經不在了。重新整理再選一次。", "That question set is not for speakers, or no longer exists. Refresh and choose again."],
  ["too_many_speaker_sets", "一場最多選 20 套。", "An event can show up to 20 sets."],
  ["set_event_speaker_sets", "選題目的函式還不在資料庫裡，要先跑 2027-03-20-event-speaker-sets.sql。", "The function for choosing question sets is not in the database yet. Run 2027-03-20-event-speaker-sets.sql first."],
  ["speaker_no_name", "講者要有名字。", "A speaker needs a name."],
  ["speaker_name_long", "名字太長了，最多 60 個字。對外只放名字，不放姓。", "That name is too long (60 characters at most). Only the first name goes public."],
  ["too_many_speakers", "一場活動最多放 40 位講者，先拿掉幾位再加。", "An event holds up to 40 speakers. Remove some before adding more."],
  ["no_such_speaker", "找不到這位講者，重新整理再試一次。", "Speaker not found. Refresh and try again."],
  ["no_such_person", "紀錄裡找不到這個人，可能已經被移除了。直接打名字也可以。", "That person is not in Records any more. You can type the name instead."],
  ["not_records_manager", "這一步要管得了紀錄的人才能做（Senior 裡的人，或被派進紀錄工作區的人）。", "This step needs someone who manages Records (someone in Senior or someone assigned to the Records workspace)."],
  ["ticket_no_name", "報名類型要有名字，中文或英文至少填一個。", "A sign-up type needs a name in Chinese or English."],
  ["bad_capacity", "名額要填 0 以上的整數，0 是不限。", "The limit must be a whole number, 0 or more. 0 means no limit."],
  ["too_many_tickets", "一場活動最多分 12 種報名類型。", "An event can have up to 12 sign-up types."],
  ["no_such_ticket", "找不到這個報名類型，重新整理再試一次。", "Sign-up type not found. Refresh and try again."],
  ["ticket_in_use", "已經有人報這一種了，刪不掉。不想再收的話，把名額改成現在的人數。", "People have already signed up for this type, so it cannot be removed. To stop taking more, set the limit to the current number."],
  ["ticket_full", "這一種額滿了。", "This type is full."],
  ["bad_map_url", "這不是 Google 地圖的連結。到 Google 地圖按「分享」，把那一條連結貼進來。", "That is not a Google Maps link. In Google Maps press Share and paste that link here."],
  ["set_event_map_url", "地圖連結的函式還不在資料庫裡，要先跑 2027-01-05-map-links.sql。", "The map link function is not in the database yet. Run 2027-01-05-map-links.sql first."],
  ["event_speakers_list", "講者的函式還不在資料庫裡，要先跑 2027-01-02-event-speakers-tickets.sql。", "The speaker functions are not in the database yet. Run 2027-01-02-event-speakers-tickets.sql first."],
  ["save_event_speaker", "講者的函式還不在資料庫裡，要先跑 2027-01-02-event-speakers-tickets.sql。", "The speaker functions are not in the database yet. Run 2027-01-02-event-speakers-tickets.sql first."],
  ["event_tickets_list", "報名類型的函式還不在資料庫裡，要先跑 2027-01-02-event-speakers-tickets.sql。", "The sign-up type functions are not in the database yet. Run 2027-01-02-event-speakers-tickets.sql first."],
  ["save_event_ticket", "報名類型的函式還不在資料庫裡，要先跑 2027-01-02-event-speakers-tickets.sql。", "The sign-up type functions are not in the database yet. Run 2027-01-02-event-speakers-tickets.sql first."],
  ["not_form_creator", "建回饋表要是這場活動「改」以上的人，或紀錄工作區的人。", "Creating a feedback form needs Edit on this event, or membership of the Records workspace."],
  ["rc_save_form", "回饋表的函式還不在資料庫裡，要先跑 Records 那一批遷移檔（2026-12-01-records.sql 到 2026-12-24-feedback-engine.sql）。", "The feedback form functions are not in the database yet. Run the Records migrations first (2026-12-01-records.sql through 2026-12-24-feedback-engine.sql)."],
  ["no_such_event", "找不到這場活動，重新整理再試一次。", "Event not found. Refresh and try again."],
  ["full", "額滿了。", "Full."],
  // 行銷需求單（2026-10-31）
  ["not_allowed", "你對行銷需求單是「看」，改狀態要「改」以上，找 Marketing 的 Director。", "You have View on Marketing requests; changing status needs Edit. Ask the Marketing Director."],
  ["already_started", "Marketing 已經在做了，收不回；直接跟他們講。", "Marketing has already started; it cannot be withdrawn. Talk to them directly."],
  ["not_yours", "這不是你送的單。", "This is not your request."],
  ["withdrawn", "這張單已經收回了。", "This request was withdrawn."],
  ["no_such_request", "找不到這張單，重新整理再試一次。", "Request not found. Refresh and try again."],
  // 接下與退件（2026-11-24）
  ["not_submitted", "這張單已經有人接下或處理過了，重新整理看看。", "Someone already accepted or handled this one. Refresh to see."],
  ["empty_reply", "退件要先寫原因。", "Write a reason before rejecting."],
  ["not_open", "這張單已經發布、收回或退件了，不能再退。", "This request is already published, withdrawn or rejected."],
  // 第二版（2026-11-09）
  ["not_in_workspace", "接的人只能選需求工作區裡的人，要先在 People 的 Workspaces 把他加進來。", "The assignee must be in the Marketing requests workspace. Add them under Internal, Workspaces first."],
  ["bad_platform", "平台只能勾表單上那五個。", "Pick platforms from the five on the form."],
  ["bad_owner", "需求負責人要是幹部，重新選一次。", "The request owner must be a cadre. Pick again."],
  ["bad_date", "預計發布日的格式不對。", "The publish date is not a valid date."],
  ["bad_status", "狀態只能是已送出、進行中、待審核、已發布。", "Status must be Submitted, In progress, In review or Published."],
  // ⚠ mail_not_configured **不在這張表裡，它走下面的特例**。
  // 2026-09-08：Paul 照步驟設定了，但名字打成「Resend API」，
  // 而畫面上顯示的是這裡寫死的一句話 —— 看起來像他什麼都沒做。
  // 資料庫那一端已經改成會說「缺哪一個、Vault 裡實際有什麼」，
  // **那句話一定要傳到畫面上**，不能被這裡的罐頭訊息蓋掉。
  ["not_director_of:",
   "這裡面有一份不是你這個 team 的申請，所以整批都沒有動。",
   "One of these applications belongs to another team, so nothing was changed."],
  ["not_president", "只有當屆 Co-President 可以做這件事。", "Only this term's Co-Presidents can do this."],
  // set_story_approved() 的第二條失敗路徑（那一列不存在也走這裡）。
  // ⚠ 排在 not_a_cadre / not_cadre **前面**：這張表是「誰先被 includes 命中誰贏」，
  // 而這幾個代碼長得很像，哪天有人加一個含有它們的新代碼就會被前面那條吃掉。
  ["not_alumni_or_cadre", "這個人不是幹部也不是校友，不能放上校友頁。", "This person is neither a cadre nor an alumnus, so they cannot go on the alumni page."],
  ["not_a_cadre", "這個人不是幹部，不能放上團隊頁。", "This person is not a cadre, so they cannot go on the team page."],
  ["not_cadre", "這個動作只有幹部做得了。", "Only cadres can do this."],
  ["not_signed_in", "你的登入已經過期了，重新登入一次就好。", "Your sign-in has expired. Sign in again."],
  ["form_closed", "這份表單已經關閉了。", "This form is closed."],
  ["bad_invite_code", "碼只能用英文字母、數字和連字號，2 到 64 個字，不能有空白或中文。", "A code can only use letters, digits and hyphens, 2 to 64 characters, no spaces or Chinese."],
  ["bad_uses", "可以用幾次要填 1 到 100 之間的數字。", "Uses must be a number from 1 to 100."],
  ["bad_grants", "要選幹部碼、校友碼或實習生碼。", "Choose a cadre, alumni or intern code."],
  ["no_such_invite", "找不到這組碼，重新整理再試一次。", "Code not found. Refresh and try again."],
  ["empty_mail", "主旨與內容都要寫，不能只寫一個。", "Fill in both subject and body."],
  ["no_such_form", "找不到這份表單，可能已經被刪掉了。", "Form not found. It may have been deleted."],
  ["no_such_template", "找不到這一種信的文案，可能是遷移檔還沒跑完。", "Email copy for this kind not found. The migration may not have run yet."],
  // 實習護照的後台（2026-10-18）
  ["not_internship_team", "只有 Internship team 的幹部與 Co-President 改得動實習護照。", "Only Internship team cadres and Co-Presidents can edit the intern passport."],
  ["bad_term_id", "屆別的代號只能用英文字母、數字和連字號，例如 2027-28。", "A term id can only use letters, digits and hyphens, for example 2027-28."],
  ["bad_task_id", "格子的代號只能用英文字母、數字和連字號，例如 T2728-01。", "A box id can only use letters, digits and hyphens, for example T2728-01."],
  ["bad_dates", "結束日要在開始日之後。", "The end date must be after the start date."],
  ["empty_title", "中文標題與英文標題都要填。", "Fill in both the Chinese and English titles."],
  ["bad_category", "分類要選入門、任務或反思。", "Category must be onboarding, project or reflection."],
  ["no_such_term", "找不到這一屆，重新整理再試一次。", "Term not found. Refresh and try again."],
  ["not_recruitment", "這不是幹部招募的表單，不會寄邀請。", "This is not a recruitment form, so no invite is sent."],
  ["term_required", "有填職稱就要選屆別。", "Pick a year when you fill in a position."],
  ["too_many", "一次最多 100 位。", "At most 100 at a time."],
  ["no_such_task", "找不到這一格，重新整理再試一次。", "Box not found. Refresh and try again."],
  ["term_locked", "已經建好的格子不能換屆。要搬到別屆就另外建一格，這一格停用。", "An existing box cannot move to another term. Create a new box there and disable this one."],
  ["has_stamps", "已經有人蓋過這一格，不能刪，只能停用。停用之後他的章還在，新的人不會再看到這一格。", "Someone has already stamped this box, so it can only be disabled, not deleted. Their stamp stays. New people will not see the box."],
  ["projects_list", "專案的函式還不在資料庫裡，要先跑 2026-12-26-projects.sql。", "The project functions are not in the database yet. Run 2026-12-26-projects.sql first."],
  ["create_project", "專案的函式還不在資料庫裡，要先跑 2026-12-26-projects.sql。", "The project functions are not in the database yet. Run 2026-12-26-projects.sql first."],
  ["set_event_project", "專案的函式還不在資料庫裡，要先跑 2026-12-26-projects.sql。", "The project functions are not in the database yet. Run 2026-12-26-projects.sql first."],
  ["Could not find the function", "後台的函式還不在資料庫裡，要先跑 2026-10-18-intern-admin.sql。", "The admin functions are not in the database yet. Run 2026-10-18-intern-admin.sql first."],
];
export function says(err) {
  const m = String((err && err.message) || err || "");
  const col = lang() === "zh" ? 1 : 2;
  // 信件設定的錯誤是特例：**保留資料庫講的細節**（缺哪一個、實際有什麼），
  // 後面才補上怎麼修。罐頭訊息蓋掉細節的話，看的人就少了唯一的線索。
  if (m.includes("mail_not_configured")) {
    return m.replace("mail_not_configured：", T("says.mailNotConfigured") + "：").replace("mail_not_configured", T("says.mailNotConfigured")) +
      T("says.mailFix");
  }
  // 撞碼也是特例：資料庫會說撞到的是哪一組，那一組的名字要留在畫面上。
  const clash = m.match(/invite_exists:\s*(\S+)/);
  if (clash) return T("says.inviteExists", { code: clash[1] });
  for (const row of SAYS) if (m.includes(row[0])) return row[col];
  return m;
}

// ── 行銷需求單（2026-10-31，第二版 2026-11-09）──────────────────────────
// 讀 requests（RLS：送單的人自己的、需求工作區「看」以上全部）；寫一律走函式。
// 第二版的欄要等 2026-11-09 那支遷移檔跑過才有。網站比資料庫先上線的那段時間，讀新欄會整句失敗（欄位不存在），
// 所以失敗時退回第一版的欄再讀一次，舊的清單至少看得到。
const RQ_V1 = "id, kind, title, purpose, needed_by, brief, asset_links, contact, requester, status, reply, created_at, updated_at";
const RQ_V2 = RQ_V1 + ", owner_id, owner_team, goal_cta, platforms, platform_other, key_line, must_have, draft, draft_doc_url, visual_refs, publish_on, other_notes, assignee, shots, published_at";
export async function loadRequests() {
  need();
  let r = await supabase.from("requests").select(RQ_V2).order("created_at", { ascending: false });
  if (r.error && /column|42703/.test(String(r.error.code || "") + String(r.error.message || ""))) {
    r = await supabase.from("requests").select(RQ_V1).order("created_at", { ascending: false });
  }
  if (r.error) throw r.error;
  return r.data || [];
}
// p 是 UI.rqPayload() 整理好的那一包（沒有 assignee，資料庫也不收）。
export async function submitRequest(p) {
  need();
  const { data, error } = await supabase.rpc("submit_request", { p_req: p });
  if (error) throw error;
  return data;
}
// 接的人：只有需求工作區「改」以上叫得動，只能指定工作區裡的人（null 是清空）。
export async function setRequestAssignee(id, uid) {
  need();
  const { data, error } = await supabase.rpc("set_request_assignee", { p_id: id, p_assignee: uid || null });
  if (error) throw error;
  return data;
}
// 「接的人」下拉的名單：需求工作區的成員。「看」以上拿得到，拿不到回空的（下拉只剩「還沒有人接」）。
export async function loadAssignees() {
  need();
  const { data, error } = await supabase.rpc("request_assignees");
  if (error) throw error;
  return data || [];
}
export async function setRequestStatus(id, status, reply) {
  need();
  const { data, error } = await supabase.rpc("set_request_status", { p_id: id, p_status: status, p_reply: reply == null ? null : reply });
  if (error) throw error;
  return data;
}
// 接下與退件（2026-11-24-request-accept-reject.sql）。退件一定要帶回覆，資料庫會寄給送單的人。
export async function acceptRequest(id) {
  need();
  const { data, error } = await supabase.rpc("accept_request", { p_id: id });
  if (error) throw error;
  return data;
}
export async function rejectRequest(id, reply) {
  need();
  const { data, error } = await supabase.rpc("reject_request", { p_id: id, p_reply: reply });
  if (error) throw error;
  return data;
}
export async function withdrawRequest(id) {
  need();
  const { data, error } = await supabase.rpc("withdraw_request", { p_id: id });
  if (error) throw error;
  return data;
}

// ── 活動上架（2026-11-01）──────────────────────────────────────────────
// 讀 events（RLS：工作區「看」以上自己那場，senior 全部）；寫一律走函式。報名數從 applications 算（RLS 決定看不看得到）。
// 2026-12-31：多讀計畫的四欄（usual_month、recurring、edition_zh、edition_en，2026-12-31-programmes.sql）。
// 那一支還沒跑的時候這四欄不存在，整句會被拒（42703）；退回只讀原本那幾欄，活動清單照樣打得開，
// 回來的列沒有 recurring 這個鍵，畫面看到就不畫那幾格，改說要先跑哪一支（UI.evHasProgramme）。
const EV_COLS = "id, slug, team, workspace_id, form_id, title_zh, title_en, summary_zh, summary_en, body_zh, body_en, cover_url, cover_consent, starts_at, ends_at, place, capacity, status, published_by, published_at, created_by, created_at, source, kind, venue_id, term_id";
export const EV_PROGRAMME_COLS = "usual_month, recurring, edition_zh, edition_en";
// 地點的 Google 地圖連結（2027-01-05-map-links.sql）。那一支還沒跑就沒有這一欄，一樣退一步不帶它讀；
// 回來的列沒有 map_url 這個鍵，畫面看到就不畫那一格（UI.evHasMap）。
export const EV_MAP_COLS = "map_url";
// 屬於哪個計畫、舊活動要不要對外顯示（2027-02-18-programme-pages.sql）。那一支還沒跑一樣退一步不帶它讀；
// 回來的列沒有 programme_id 這個鍵，畫面看到就不畫那一格（UI.evHasPages）。
export const EV_PAGES_COLS = "programme_id, show_public";
// 列在哪個專案底下（2027-02-21-projects-are-programmes.sql，只管顯示、不給權限）。那一支還沒跑一樣退一步不帶它讀；
// 回來的列沒有 shown_in_project 這個鍵，專案頁看到就不畫「把紀錄裡的舊活動列進來」（UI.evHasShown）。
export const EV_SHOWN_COLS = "shown_in_project";
export async function loadEvents() {
  need();
  const q = cols => supabase.from("events").select(cols).order("starts_at", { ascending: true, nullsFirst: false });
  let { data, error } = await q(EV_COLS + ", " + EV_PROGRAMME_COLS + ", " + EV_MAP_COLS + ", " + EV_PAGES_COLS + ", " + EV_SHOWN_COLS);
  if (error && String(error.code) === "42703") ({ data, error } = await q(EV_COLS + ", " + EV_PROGRAMME_COLS + ", " + EV_MAP_COLS + ", " + EV_PAGES_COLS));
  if (error && String(error.code) === "42703") ({ data, error } = await q(EV_COLS + ", " + EV_PROGRAMME_COLS + ", " + EV_MAP_COLS));
  if (error && String(error.code) === "42703") ({ data, error } = await q(EV_COLS + ", " + EV_PROGRAMME_COLS));
  if (error && String(error.code) === "42703") ({ data, error } = await q(EV_COLS));
  if (error) throw error;
  return data || [];
}
// ── 場地（2026-11-10）────────────────────────────────────────────────
// 兩張表不開給前端，一律走函式：每一位幹部讀得到，改只有 Co-President 與紀錄工作區的人（2026-12-14-venues.sql）。
export const attachEventForm = id => rpcV("attach_event_form", { p_event: id });
// 幹部招募（2026-11-26，2027-01-15-recruitment-invites.sql）。兩支都只有 Co-President 與 Senior Adviser 叫得動。
// recruitStatus 回 { 申請 id: 狀態 }；資料庫那一支還沒跑就回 null（畫面講要跑哪一支，錄取照舊能按）。
export const recruitStatus = formId => rpcV("recruit_status", { p_form: formId })
  .then(rows => { const m = {}; for (const r of rows || []) m[r.id] = r.state; return m; })
  .catch(e => { if (/recruit_status|Could not find|does not exist/.test(String(e && e.message))) return null; throw e; });
// 回 { sent, skipped: [{ id, why }] }。
export const recruitInvite = (ids, set) => rpcV("recruit_invite", { p_ids: ids, p: set });
// 2026-11-10：活動頁也能標種類與屆別（年度比較靠這兩個），報名的人自動抄進 Records（rc_sync_event，那場看得到就叫得動）。
export const saveEventMeta = (id, p) => rpcV("rc_save_event_meta", { p_event: id, p });
export const syncEvent = id => rpcV("rc_sync_event", { p_event: id });
// 活動頁底下的「行銷與錢」：掛在這場的需求單（看得到這場的人）、這場的收支加總（只有看得到財務的人，其他人是 null）。2026-12-16-event-links.sql。
// 活動頁上 Records 那一塊（2026-11-13）：rc_event() 回這一場的記分卡數字、回饋表、檢討。看不到（not_event_viewer）就回 null，那一塊只剩連結。
export const loadRecordsCard = id => rpcV("rc_event", { p_event: id }).catch(() => null);
export const loadEventLinks = id => rpcV("event_links", { p_event: id });
export async function loadTerms() {
  need();
  const { data, error } = await supabase.from("terms").select("id, title_zh, title_en, status, starts_on").order("starts_on", { ascending: false });
  if (error) throw error;
  return data || [];
}
async function rpcV(name, args) { need(); const { data, error } = await supabase.rpc(name, args); if (error) throw error; return data; }
export const loadVenues        = () => rpcV("venues_list", {});
export const loadVenue         = id => rpcV("venue_get", { p_id: id });
export const saveVenue         = (id, p) => rpcV("venue_save", { p_id: id || null, p });
export const deleteVenue       = id => rpcV("venue_delete", { p_id: id });
export const saveVenueContact  = (id, p) => rpcV("venue_contact_save", { p_id: id || null, p });
export const deleteVenueContact = id => rpcV("venue_contact_delete", { p_id: id });
export const setEventVenue     = (eventId, venueId) => rpcV("set_event_venue", { p_event: eventId, p_venue: venueId || null });
// 活動地點的 Google 地圖連結（2027-01-05-map-links.sql）。空的就是拿掉。門是這場活動「改」以上；只收 Google 地圖的連結（資料庫再擋一次）。回存進去的值。
export const setEventMapUrl    = (eventId, url) => rpcV("set_event_map_url", { p_event: eventId, p_url: url || null });
// 這一場屬於哪個計畫（2027-02-18-programme-pages.sql）。slug 是那個計畫的代號，空的就是拿掉。門是這場活動「改」以上或 Records 的管理者。
export const setEventProgramme = (eventId, slug) => rpcV("set_event_programme", { p_event: eventId, p_slug: slug || "" });
// ── 專案（2026-12-26）──────────────────────────────────────────────────
// 工作區（team 或整個 BT）→ 專案 → 活動與報名表。專案是 workspaces 的一列（kind = project），所以成員與三級權限跟別的地方一樣。
// 清單一律走 projects_list()：每一位幹部看得到有哪些專案，表單只回看得到的。遷移檔還沒跑的時候回 null（畫面說要先跑）。
// 2026-12-09 深夜（Paul：「project and program they're basically the same thing」）：每個專案多帶一個 page，是它對外的介紹
// （2027-02-21-projects-are-programmes.sql 的 project_pages_list）。那一支還沒跑，page 是 null，專案頁印一句要先跑哪一支，其他照舊。
const missingFn = (e, name) => new RegExp(name + "|Could not find|does not exist").test(String(e && e.message));
export const loadProjectPages = () => rpcV("project_pages_list", {}).catch(e => { if (missingFn(e, "project_pages_list")) return null; throw e; });
export const pjWithPages = (projects, pages) => !projects ? projects : projects.map(p => Object.assign({}, p, {
  page: pages === null || pages === undefined ? null : (pages.find(x => x.id === p.id) || { id: p.id, slug: String(p.id).split(":")[1] || "", is_public: false }) }));
export const loadProjects     = async () => {
  const [ps, pg] = await Promise.all([
    rpcV("projects_list", {}).catch(e => { if (missingFn(e, "projects_list")) return null; throw e; }),
    loadProjectPages().catch(() => null)]);
  return pjWithPages(ps, pg);
};
// 存一個專案的對外介紹。d = { is_public, summary_zh, summary_en, body_zh, body_en, usual_months, photos }。
// d.usual_months 是陣列就走新的那一支（2027-02-24-project-photos-months-delete.sql：好幾個月、照片）；d.photos 沒給（undefined）= 照片不動。
// 那一支還沒跑的時候（畫面看 UI.pjHasExtras），呼叫的人給 d.usual_month，走原本只收一個月的那一支。
// d.blocks 是陣列就多帶區塊，走九個參數的那一支（2027-02-25-project-blocks.sql）；沒給（畫面看 UI.pjHasBlocks，那一支還沒跑）就不帶，走原本八個參數的，區塊不動。
export const setProjectPage = (id, d) => Array.isArray(d.usual_months)
  ? rpcV("set_project_page", Object.assign({ p_id: id, p_public: d.is_public === true, p_summary_zh: d.summary_zh || "", p_summary_en: d.summary_en || "",
      p_body_zh: d.body_zh || "", p_body_en: d.body_en || "", p_usual_months: d.usual_months, p_photos: Array.isArray(d.photos) ? d.photos : null },
      Array.isArray(d.blocks) ? { p_blocks: d.blocks } : {}))
  : rpcV("set_project_page", { p_id: id, p_public: d.is_public === true, p_summary_zh: d.summary_zh || "", p_summary_en: d.summary_en || "",
      p_body_zh: d.body_zh || "", p_body_en: d.body_en || "", p_usual_month: d.usual_month || null });
// 刪一個專案。資料庫只讓空的刪（沒有活動、沒有報名表），而且要「管」或 Co-President。
export const deleteProject    = id => rpcV("delete_project", { p_id: id });
// 專案的照片傳到跟活動同一個 Storage bucket（events），放在 project-<代號>/ 底下；網址存進 project_pages.photos（上面那一支）。
export const uploadProjectImage = (projectId, blob) => uploadEventImage("project-" + (String(projectId).split(":")[1] || "x"), blob);
export const createProject    = (team, slug, zh, en) => rpcV("create_project", { p_team: team || null, p_slug: slug, p_title_zh: zh, p_title_en: en });
export const updateProject    = (id, zh, en, active) => rpcV("update_project", { p_id: id, p_title_zh: zh, p_title_en: en, p_active: active });
export const setEventProject  = (eventId, projectId) => rpcV("set_event_project", { p_event: eventId, p_project: projectId || null });
export const createProjectForm = (projectId, title) => rpcV("create_project_form", { p_project: projectId, p_title: title });
export async function loadSignedUp(formId) {
  need();
  const { count, error } = await supabase.from("applications").select("id", { count: "exact", head: true }).eq("form_id", formId).neq("status", "rejected");
  if (error) throw error;
  return count || 0;
}
export async function createEvent(team, slug, titleZh, titleEn, withForm) {
  need();
  const { data, error } = await supabase.rpc("create_event", { p_team: team, p_slug: slug, p_title_zh: titleZh, p_title_en: titleEn, p_with_form: !!withForm });
  if (error) throw error;
  return data;
}
export async function saveEvent(id, patch) {
  need();
  const { data, error } = await supabase.rpc("save_event", { p_id: id, p_patch: patch });
  if (error) throw error;
  return data;
}
export async function setEventReady(id, ready) {
  need();
  const { data, error } = await supabase.rpc("set_event_ready", { p_id: id, p_ready: !!ready });
  if (error) throw error;
  return data;
}
export async function publishEvent(id, on) {
  need();
  const { data, error } = await supabase.rpc(on ? "publish_event" : "unpublish_event", { p_id: id });
  if (error) throw error;
  return data;
}
// ── 活動的照片（2026-11-23，2027-01-01-event-photos.sql）──────────────────
// 封面與活動照片都傳到 Storage 的 events bucket（公開讀；上傳與刪除給幹部），做法跟歷史之路、BT 島同一套（admin/site/src/data.js）。
// 檔案傳得上去不代表掛得上去：封面的網址走 save_event()，活動照片走 add_event_photo()，門都是這場活動「改」以上。
// 路徑 <活動 id>/<時間>-<亂數>.jpg，不用原檔名（原檔名可能有人名）。傳進來的 blob 是 main.js 已經縮好的 JPEG。
export async function uploadEventImage(eventId, blob) {
  need();
  const name = `${eventId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from("events").upload(name, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  return supabase.storage.from("events").getPublicUrl(name).data.publicUrl;
}
// 把 bucket 裡的一個檔刪掉。path 是 UI.evStoragePath(網址) 算的；空的（貼的連結，不是我們的檔）就不做事。
// 刪不掉只是多佔一點空間，不擋。
export async function removeEventFile(path) {
  if (!path || !supabase) return;
  try { await supabase.storage.from("events").remove([path]); } catch (e) { /* 檔留著，不擋 */ }
}
// 這一場的照片（含還沒勾同意的）。遷移檔還沒跑（函式不存在）回 null，畫面說要先跑哪一支。
export const loadEventPhotos = id => rpcV("event_photos_list", { p_event: id })
  .catch(e => { if (/event_photos_list|Could not find|does not exist/.test(String(e && e.message))) return null; throw e; });
export const addEventPhoto = (eventId, url) => rpcV("add_event_photo", { p_event: eventId, p_url: url });
export const setEventPhotoConsent = (id, on) => rpcV("set_event_photo_consent", { p_id: id, p_consent: !!on });
export const reorderEventPhotos = (eventId, ids) => rpcV("reorder_event_photos", { p_event: eventId, p_ids: ids });
// 拿掉一張，回它的網址（main.js 拿去把 Storage 的檔也刪掉）。
export const deleteEventPhoto = id => rpcV("delete_event_photo", { p_id: id });
// ── 講者與報名類型（2026-11-23，2027-01-02-event-speakers-tickets.sql）────
// 兩張表都不開給前端，讀寫一律走函式，門是這場活動「改」以上（跟活動照片同一條）。遷移檔還沒跑（函式不存在）回 null，畫面說要先跑哪一支。
// 講者的照片傳到同一個 events bucket（上面的 uploadEventImage），網址存在 event_speakers.photo_url。
const notYet = name => e => { if (new RegExp(name + "|Could not find|does not exist").test(String(e && e.message))) return null; throw e; };
export const loadEventSpeakers = id => rpcV("event_speakers_list", { p_event: id }).catch(notYet("event_speakers_list"));
// 加一位（id 給 null）或改一位。p 的鍵：display_name、subject、school、photo_url、person_id，沒帶的不動。回那一位的 id。
export const saveEventSpeaker = (eventId, id, p) => rpcV("save_event_speaker", { p_event: eventId, p_id: id || null, p });
export const setEventSpeakerConsent = (id, on) => rpcV("set_event_speaker_consent", { p_id: id, p_consent: !!on });
export const reorderEventSpeakers = (eventId, ids) => rpcV("reorder_event_speakers", { p_event: eventId, p_ids: ids });
// 拿掉一位，回他的照片網址（main.js 拿去把 Storage 的檔也刪掉；沒有照片是 null）。
export const deleteEventSpeaker = id => rpcV("delete_event_speaker", { p_id: id });
// 從紀錄（Records）找人：叫的是 Records 原本那一支 rc_find_people()，沒有新的讀取權限。
// 讀不到名錄的人（不是 Co-President、Senior Adviser，也不在紀錄工作區）資料庫回空陣列。
// 2026-12-02：出錯的時候回 null，不再當成空的。以前兩種都回空陣列，正式站那一支逾時（資料庫跑太久被取消）畫面上寫的是「紀錄裡沒有找到」，
// Paul 以為名單裡沒有這個人（「I can't find anyone in add a speaker right now」）。沒找到與沒找成是兩件事，後面那一種還會讓人去按「加成新的人」加出重複的。
export const findPeople = q => rpcV("rc_find_people", { p_q: q || "" }).then(r => (Array.isArray(r) ? r : []), () => null);
// 講者與紀錄接起來（2026-11-25）：在活動的「講者」分頁就把一個新的人加進名單、開他的個人連結、照他填的更新講者卡。
// 三支都是 Records 原本的函式（rc_save_person、rc_person、rc_profile_link），門沒有變：管得了紀錄的人才叫得動，其他人資料庫會回 not_records_manager。
// 沒有新的讀取或寫入權限，沒有遷移檔。Records 那一邊自己也有一份（admin/records/src/data.js，資料夾之間不互相 import）。
export const addRecordsPerson = p => rpcV("rc_save_person", { p_person: null, p });
export const loadRecordsPerson = id => rpcV("rc_person", { p_person: id });
export const makeProfileLink = id => rpcV("rc_profile_link", { p_person: id, p_action: "create" });
// 這一場的講者卡顯示哪幾套題目（2027-03-20-event-speaker-sets.sql，Paul 2026-12-17：「different event I might have different set of things I wanna show」）。
// 回 { picked, sets }：picked 是 null（沒選，全部顯示）或選了的那幾格（一套題目的 id，或 "builtin" 是內建六題）；
// sets 是每一套給講者的題目 [{ id, title, lang, status, n }]（n 是短答與長答幾題）。那一支還沒跑回 null。門是這場活動「改」以上。
export const loadEventSpeakerSets = id => rpcV("event_speaker_sets", { p_event: id }).catch(notYet("event_speaker_sets"));
// 存。sets 給 null 就是回到全部顯示。回存進去的值（null 或陣列）。
export const setEventSpeakerSets = (id, sets) => rpcV("set_event_speaker_sets", { p_event: id, p_sets: sets });
export const loadEventTickets = id => rpcV("event_tickets_list", { p_event: id }).catch(notYet("event_tickets_list"));
// 加一種（id 給 null）或改一種。p 的鍵：name_zh、name_en、note_zh、note_en、capacity，沒帶的不動。
export const saveEventTicket = (eventId, id, p) => rpcV("save_event_ticket", { p_event: eventId, p_id: id || null, p });
export const reorderEventTickets = (eventId, ids) => rpcV("reorder_event_tickets", { p_event: eventId, p_ids: ids });
// 已經有人報的那一種刪不掉（ticket_in_use）。
export const deleteEventTicket = id => rpcV("delete_event_ticket", { p_id: id });
// ── 活動頁上的「建立回饋表」（2026-11-23）────────────────────────────────
// 叫的是 Records 那邊開回饋表同一支 rc_save_form()（admin/records/src/data.js 的 saveForm），沒有新的資料庫函式：
// p_form 給 null 是新建，event_id 帶著就掛在這場活動上。誰建得了由那一支決定（這場活動「改」以上，或紀錄工作區的人）。回新表的 id。
// 後台的資料夾之間不互相 import，所以這一句抄一份。
export const createFeedbackForm = (eventId, title, l, questions) =>
  rpcV("rc_save_form", { p_form: null, p_data: { title, kind: "post-event", event_id: eventId, lang: l }, p_questions: questions || [] });
// 一份報名表有幾題。開放報名之前先看一次：沒有題目的表單開出去，報名的人看到的是空的。
export async function countQuestions(formId) {
  need();
  const { count, error } = await supabase.from("form_questions").select("id", { count: "exact", head: true }).eq("form_id", formId);
  if (error) throw error;
  return count || 0;
}

// ── 會議紀錄（2026-11-02）──────────────────────────────────────────────
// 讀兩張表（幹部都讀得到）；寫走 save_meeting / delete_meeting。tick_mail() 開頁叫一次：排 24 小時內的提醒信並把 outbox 寄出去（pg_cron 沒開的退路）。
export async function loadMeetings() {
  need();
  // 2026-10-28：多讀 required（必到）與不能到的理由（meeting_rsvp_notes，RLS 只給本人與排會的人）。
  // 還沒跑 2026-11-17-meetings-home.sql 的資料庫沒有那一欄與那張表，退回舊的查法。
  const COLS = "id, scope, title, starts_at, ends_at, agenda, doc_url, reminded_at, created_by";
  let [m, a, n] = await Promise.all([
    supabase.from("meetings").select(COLS + ", required, meet_url, gcal_event_id, gcal_error, gcal_pulled_at, template_id, minutes").order("starts_at", { ascending: false }),
    supabase.from("meeting_attendees").select("meeting_id, user_id, status, replied_at"),
    supabase.from("meeting_rsvp_notes").select("meeting_id, user_id, note"),
  ]);
  // 2026-12-18 的會議紀錄兩欄（template_id、minutes）還沒跑就先少那兩欄；2026-11-22／11-23 的 Google 日曆欄位還沒跑就再少那幾欄，再不行才連 required 一起少。
  if (m.error && String(m.error.code) === "42703") m = await supabase.from("meetings").select(COLS + ", required, meet_url, gcal_event_id, gcal_error, gcal_pulled_at").order("starts_at", { ascending: false });
  if (m.error && String(m.error.code) === "42703") m = await supabase.from("meetings").select(COLS + ", required").order("starts_at", { ascending: false });
  if (m.error && String(m.error.code) === "42703") m = await supabase.from("meetings").select(COLS).order("starts_at", { ascending: false });
  if (m.error) throw m.error;
  if (a.error) throw a.error;
  const by = new Map(), notes = new Map();
  for (const x of a.data || []) { if (!by.has(x.meeting_id)) by.set(x.meeting_id, []); by.get(x.meeting_id).push(x); }
  for (const x of (n && !n.error && n.data) || []) { if (!notes.has(x.meeting_id)) notes.set(x.meeting_id, []); notes.get(x.meeting_id).push(x); }
  return (m.data || []).map(x => Object.assign({}, x, { attendees: by.get(x.id) || [], notes: notes.get(x.id) || [] }));
}
export async function saveMeeting(id, d) {
  need();
  const { data, error } = await supabase.rpc("save_meeting", { p_id: id || null, p_scope: d.scope, p_title: d.title, p_starts: d.starts_at, p_ends: d.ends_at, p_agenda: d.agenda || "", p_doc_url: d.doc_url || null, p_attendees: d.attendees || [], p_required: d.required == null ? null : !!d.required });
  if (error) throw error;
  return data;
}
// ── 會議範本與會議紀錄（2026-11-13，supabase/migrations/2026-12-18-meeting-templates.sql）──
// 範本幹部都讀得到；改範本只有 Co-President、Senior Adviser 與被派進「會議範本」工作區的人（門在資料庫）。
// 表還沒建（遷移檔還沒跑）回 null，畫面就不畫範本那一塊。
export async function loadMeetingTemplates() {
  need();
  const { data, error } = await supabase.from("meeting_templates").select("id, title, scope, sections, archived, updated_at").order("title");
  if (error) { if (["42P01", "PGRST205"].includes(String(error.code))) return null; throw error; }
  return data || [];
}
export async function saveMeetingTemplate(id, d) {
  need();
  const { data, error } = await supabase.rpc("save_meeting_template", { p_id: id || null, p_title: d.title, p_scope: d.scope || null, p_sections: d.sections || [] });
  if (error) throw error;
  return data;
}
export async function archiveMeetingTemplate(id, archived) {
  need();
  const { error } = await supabase.rpc("archive_meeting_template", { p_id: id, p_archived: archived !== false });
  if (error) throw error;
}
// 會議紀錄：minutes 是 [{ h, text }]，template 是用哪一份範本開的（可以是 null）。
export async function saveMeetingMinutes(id, template, minutes) {
  need();
  const { error } = await supabase.rpc("save_meeting_minutes", { p_id: id, p_template: template || null, p_minutes: minutes || [] });
  if (error) throw error;
}
export async function deleteMeeting(id) {
  need();
  const { data, error } = await supabase.rpc("delete_meeting", { p_id: id });
  if (error) throw error;
  return data;
}
// Google 日曆（2026-11-23）：開頁拉一次大家在 Google 的回覆（同一場 2 分鐘內不重拉），回改了幾個人。
export async function gcalRefresh() {
  need();
  const { data, error } = await supabase.rpc("gcal_refresh");
  if (error) throw error;
  return Number(data) || 0;
}
// 後台「再送一次」：把這場會重新送到 Google（上次失敗才通知大家，不然只同步回覆）。
export async function gcalRetry(id) {
  need();
  const { data, error } = await supabase.rpc("gcal_retry", { p_meeting: id });
  if (error) throw error;
  return data;
}
export async function tickMail() {
  need();
  const { data, error } = await supabase.rpc("tick_mail");
  if (error) throw error;
  return data;
}
