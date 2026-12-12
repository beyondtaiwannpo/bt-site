// /apply/ 的邏輯。
//
// ⚠ **這一頁沒登入也要看得起來。** 它是對外頁面，路人從 IG 進來就該看到
// 現在開放什麼。登入只擋在「送出」那一步。
// 所以 boot() 裡任何跟登入有關的失敗都不能讓整頁停住。
import { supabase } from "../../shared/supabase.js";
import * as AUTH from "../../shared/auth.js";
import * as UI from "./ui.js";
import { split } from "../../events/src/ui.js";
// 表單引擎（2026-11-13）：題型、條件邏輯、分頁、驗證、草稿都在那一支，這一頁只管讀寫資料與外殼。
import * as F from "../../shared/forms.js";

let S = {
  forms: [], form: null, questions: [],
  user: null, profileOk: false, applied: false,
  view: "list", msg: "", busy: false, ready: false,
  // 填到哪：answers 是 { 題目 id: 答案 }，page 是第幾頁；guard 家長 email；meta 隱藏欄位的值；reason 關著的原因。
  answers: {}, page: 0, guard: "", meta: {}, reason: "", runner: null,
  // 報名類型（2027-01-02）：tickets 是這份表單的活動分的類型（沒有分就是空陣列）；ticket 是選好的那一種的 id（網址上的 ticket，或在這一頁按的）。
  tickets: [], ticket: null,
  // 請他補充（2027-03-19）：被請的人自己那一筆申請（status 是 changes），沒有就是 null。revised 是剛剛送出的是改過的那一份。
  rev: null, revised: false,
};

const root = () => document.getElementById("ap-root");
// 語言跟著整頁的 data-lang 走（那是 <head> 裡就決定好的，見對外頁的註解）。
// **不要在這裡再判斷一次瀏覽器語言** —— 判斷兩次就會有一個地方沒改到。
const isEn = () => document.documentElement.getAttribute("data-lang") === "en";

function state() {
  if (S.applied) return "already";
  if (S.reason && !S.rev) return "closed";
  if (!S.user) return "needIn";
  if (!S.profileOk) return "needProfile";
  return "signedIn";
}

// 畫完之後把語言補進新畫出來的連結（index.html 的 keepLang：只改 lang，f 與 ticket 都留著）。
function render() {
  paint();
  if (typeof window.btKeepLang === "function") window.btKeepLang();
}
function paint() {
  const el = root();
  if (!el) return;
  if (!S.ready) return;
  // 「申請」那一段（#ap-sec）：填一張表、送出之後、出錯的時候一定要在；只有清單是空的時候才整段收起來（見下面）。
  const sec = document.getElementById("ap-sec");
  if (sec) sec.hidden = false;
  if (S.view === "done") { el.innerHTML = UI.doneHTML(isEn(), S.revised); return; }
  if (S.view === "error") { el.innerHTML = UI.errorHTML(S.msg, S.signin, isEn()); return; }
  if (S.view === "form" && S.form) {
    const st = state();
    el.innerHTML = UI.formHTML(S.form, S.questions, st, S.msg, S.busy, isEn(), "", S.reason, { tickets: S.tickets, picked: S.ticket }, S.event, S.rev);
    // 活動有分報名類型、還沒選的時候沒有 #fx-run，mountRun 自己會跳過。
    if (st === "signedIn") mountRun();
    return;
  }
  // 清單（網址沒有 ?f=）：上面「近期活動」已經有卡片的表單不再列一次。剩下的一張都沒有就整段不出現，
  // 「想參加的還沒開放」那一段接著講下一步（Paul 2026-11-24）。活動那一支載不到的時候 S.upcoming 是空的，表單全部照列。
  const list = UI.notOnEventCards(S.forms, S.upcoming);
  if (sec) sec.hidden = !list.length;
  el.innerHTML = UI.listHTML(list, isEn());
}

const formId = () => new URLSearchParams(location.search).get("f");
// 報名類型（2027-01-02）：網址上的 ticket 是在活動頁按哪一種的報名按鈕帶過來的。
const ticketId = () => new URLSearchParams(location.search).get("ticket");
// 這份表單的活動有哪些報名類型。沒有分類型、問不到、函式還不在（遷移檔還沒跑）都是空陣列，那就跟原本一樣直接填表。
async function loadTickets(id) {
  try {
    const { data, error } = await supabase.rpc("public_form_tickets", { p_form: id });
    return !error && Array.isArray(data) ? data : [];
  } catch (e) { return []; }
}
// 把選的類型寫進網址（或拿掉），f 與 lang 都留著。這樣重新整理、把連結傳給別人，選的那一種還在。
function ticketToUrl(id) {
  const u = new URL(location.href);
  if (id) u.searchParams.set("ticket", id); else u.searchParams.delete("ticket");
  u.searchParams.set("lang", isEn() ? "en" : "zh");
  history.pushState({}, "", u.pathname + u.search);
}

// 2026-12-11 速度：開頁要的東西同一輪發出去（以前表單 → 收滿了沒 → 活動 → 我的資料 → 題目 → 報名類型 → 送過了沒，一個等一個，登入的人七輪）。
// 表單的 id 在網址上，所以題目、報名類型、送過了沒不用等表單清單回來就能問。收滿了沒要先知道哪幾張有設上限，排第二輪。
const pubEvents = () => (window.__btPubEv = window.__btPubEv || Promise.resolve(supabase.rpc("public_events")));
const QC = "id, label, help, type, required, options, ord";
function questionsOf(id) {
  const load = cols => supabase.from("form_questions").select(cols).eq("form_id", id).order("ord").order("id");
  return Promise.resolve(load(QC + ", config, logic, key")).then(r => (r.error && String(r.error.code) === "42703") ? load(QC) : r);
}
// 登入狀態是**加分項**，拿不到就當沒登入，不要讓整頁掛掉。
async function whoP() {
  try {
    const who = await AUTH.currentUserDetailed();
    const user = who.offline ? null : who.user;
    if (!user) return { user: null };
    const { data: p } = await supabase.from("profiles").select("role, name_zh, name_en, school, grade").eq("id", user.id).maybeSingle();
    return { user, ok: UI.profileOk(p) };
  } catch (e) { console.warn("讀不到登入狀態，當成沒登入。", e); return { user: null }; }
}
// 這個人在這份表單上已經送出的那一筆，沒有就 null。被請補充的人（status 是 changes）連原本的答案一起拿回來。
// 2027-03-19-ask-for-changes.sql 還沒跑的資料庫沒有 change_* 那兩欄（42703），退回只問有沒有送過。
async function mineOf(form, uid) {
  try {
    const q = cols => supabase.from("applications").select(cols).eq("form_id", form).eq("user_id", uid).maybeSingle();
    let r = await q("id, status, change_note, change_asked_at, guardian_email");
    if (r.error && String(r.error.code) === "42703") r = await q("id, status");
    if (r.error || !r.data) return null;
    if (r.data.status === "changes") {
      const an = await supabase.from("application_answers").select("question_id, value").eq("application_id", r.data.id);
      // 答案讀不到就不讓他改：打開一張空的表讓他送出去，會把原本的答案蓋掉。
      if (an.error) throw an.error;
      r.data.answers = an.data || [];
    }
    return r.data;
  } catch (e) { console.warn("讀不到自己送過的那一份。", e); return { id: null }; }
}
let pre = null;   // 網址上那一張表單先問的那幾樣（openForm 用一次就清掉）

async function boot() {
  try {
    const id0 = formId(), meP = whoP(), evP = pubEvents();
    if (id0) {
      const qs = questionsOf(id0), tickets = loadTickets(id0);
      // 已經送過了嗎。RLS 讓他只讀得到自己那一筆，所以這一句對別人是空的。currentUserDetailed 是本機的，不多一輪。
      const applied = AUTH.currentUserDetailed().then(w => (w.user && !w.offline) ? mineOf(id0, w.user.id) : null, () => null);
      qs.catch(() => {});
      pre = { id: id0, qs, tickets, applied };
    }
    // 誰進來都讀得到開放中的表單（RLS 只放行 status = 'open'）。
    // 這一句不需要登入，也不該因為沒登入而失敗。
    // 2026-12-20-form-engine.sql 多了收滿與隱藏欄位兩欄；還沒跑那一支的資料庫退回舊的欄位（42703 = 沒有這一欄）。
    const COLS = "id, kind, title, intro, closes_at, notify_by, lang, opens_at, status";
    const q = cols => supabase.from("forms").select(cols).eq("status", "open").order("closes_at", { ascending: true, nullsFirst: false });
    let { data, error } = await q(COLS + ", max_responses, hidden_fields");
    if (error && String(error.code) === "42703") ({ data, error } = await q(COLS));
    if (error) throw error;
    const now = Date.now();
    // 開放時間還沒到的先不顯示。**資料庫那邊也擋著**（submit_application 會拒），
    // 這裡擋是為了不要畫出一顆按了會失敗的按鈕。
    S.forms = (data || []).filter(f =>
      (!f.opens_at || new Date(f.opens_at).getTime() <= now) &&
      (!f.closes_at || new Date(f.closes_at).getTime() >= now));
    // 有設「收幾份就關」的，問一次收滿了沒（只回是或否，不回幾份）。問不到就當沒滿，伺服器送出時還會再擋一次。
    await Promise.all(S.forms.filter(f => f.max_responses).map(async f => {
      try { const { data: full } = await supabase.rpc("form_is_full", { p_form: f.id }); f.is_full = !!full; } catch (e) { /* 照舊 */ }
    }));
    // 英文畫面：表單只有一個 title（多半是中文），改用那場活動的 title_en 與 summary_en（public_events() 誰都叫得到）。沒對到就照舊。
    // 只填一張表的時候（網址帶 ?f=）也要知道它是哪一場活動的：表單上面印那一場的名字與時間，「回去」那顆按鈕回那一場。
    // 2026-11-24 起中文的清單也要問：要知道哪幾張表單已經掛在上面「近期活動」的卡片上（S.upcoming），那幾張不再列一次。
    {
      try {
        const { data: evs } = await evP;
        const byForm = {}; for (const e of evs || []) if (e.form_id) byForm[e.form_id] = e;
        S.byForm = byForm;
        S.upcoming = split(evs || []).upcoming;
        if (isEn()) S.forms = S.forms.map(f => byForm[f.id] ? { ...f, title: byForm[f.id].title_en || f.title, intro: byForm[f.id].summary_en || f.intro } : f);
      } catch (e) { /* 對不到就用表單自己的標題 */ }
    }

    { const me = await meP; S.user = me.user; if (me.user) S.profileOk = me.ok; }

    const id = formId();
    if (id) await openForm(id);
    S.ready = true;
    render();
  } catch (e) {
    console.error("/apply/ 載入失敗：", e);
    S.ready = true;
    S.view = "error";
    S.msg = isEn()
      ? "We cannot reach the database right now. Please try again later, or write to main@beyondtaiwannpo.com."
      : "現在連不上資料庫，等一下再試一次，或是寄信到 main@beyondtaiwannpo.com。";
    render();
  }
}

async function openForm(id) {
  const p = pre && pre.id === id ? pre : null; pre = null;
  const mineP = p ? p.applied : (S.user ? mineOf(id, S.user.id) : Promise.resolve(null));
  let f = S.forms.find(x => x.id === id);
  if (!f) {
    // 關了的表單：被請補充的人在七天內讀得到、也送得了（資料庫的 forms_read_revising）。其他人這裡讀不到，照舊說不開放了。
    const m = await mineP;
    if (m && m.status === "changes") {
      const { data } = await supabase.from("forms").select("id, kind, title, intro, closes_at, notify_by, lang, opens_at, status, hidden_fields").eq("id", id).maybeSingle();
      const ev = data && isEn() && S.byForm && S.byForm[id];
      f = ev ? { ...data, title: ev.title_en || data.title, intro: ev.summary_en || data.intro } : data || null;
    }
  }
  if (!f) {
    S.view = "error";
    // 從「請你補充」那封信點進來、還沒登入的人：表單關了他讀不到，講清楚要先登入，不要只說關了。
    S.msg = (isEn() ? "That application is not open any more." : "這一份申請已經不開放了。") + (S.user ? "" : " " + UI.reviseSignin(isEn()));
    S.signin = !S.user;
    return;
  }
  const [{ data: qs, error }, tickets, applied] = await Promise.all([p ? p.qs : questionsOf(id), p ? p.tickets : loadTickets(id), mineP]);
  if (error) throw error;
  S.form = f; S.questions = (qs || []).map(F.normalize); S.view = "form"; S.msg = "";
  S.event = (S.byForm && S.byForm[id]) || null;
  S.reason = F.closedReason(f, Date.now());
  // 活動有分報名類型：網址上帶的那一種對得上、還沒滿就用它；沒帶或對不上，畫面先請他選一種。
  S.tickets = tickets;
  S.ticket = UI.ticketFromUrl(S.tickets, ticketId());
  S.rev = S.user && applied && applied.status === "changes" && UI.revisable(applied, f, Date.now()) ? applied : null;
  S.revised = false;
  S.applied = !!(S.user && applied) && !S.rev;
  if (S.rev) S.guard = S.rev.guardian_email || "";
  restoreDraft();
}

// ── 填到哪 ─────────────────────────────────────────────────────────────
// 草稿一個人一份表單一格（shared/forms.js 的 draftKey）。還沒登入的人帶著 ?from=ig 或 ?q_… 進來、按「登入」離開這一頁，
// 回來的時候網址上已經沒有那些參數了，所以登入前先存一份「anon」的，登入後接過來再刪掉。
// 改申請的草稿另外放一格，鑰匙帶著被請的時間：上一次沒送完的舊草稿、上一輪的修改都不會蓋過來。
const dk = () => S.form ? F.draftKey(S.form.id, S.user ? S.user.id : "anon") + (S.rev ? ":" + S.rev.change_asked_at : "") : "";
function restoreDraft() {
  const search = location.search;
  const fromUrl = F.prefill(S.questions, search);
  const anon = S.user ? F.draftLoad(F.draftKey(S.form.id, "anon")) : null;
  const mine = F.draftLoad(dk()) || anon;
  if (anon && S.user) F.draftClear(F.draftKey(S.form.id, "anon"));
  if (S.rev) {
    const old = {}, byId = new Map(S.rev.answers.map(a => [a.question_id, a.value]));
    for (const q of S.questions) if (byId.get(q.id)) old[q.id] = F.fromText(q, byId.get(q.id));
    const d = F.draftLoad(dk());
    S.answers = Object.assign({}, old, (d && d.answers) || {}); S.page = (d && d.page) || 0; S.meta = {};
    return;
  }
  // 網址帶入的只補還沒填的格子，不蓋掉他自己打過的字。
  S.answers = Object.assign({}, fromUrl, (mine && mine.answers) || {});
  S.page = (mine && mine.page) || 0;
  S.meta = Object.assign({}, (mine && mine.meta) || {}, F.hiddenFrom(S.form.hidden_fields || [], search));
  if (!S.user && (Object.keys(fromUrl).length || Object.keys(S.meta).length)) F.draftSave(dk(), S.answers, 0, S.meta);
}

function mountRun() {
  const host = document.getElementById("fx-run");
  if (!host) return;
  S.runner = F.mount(host, S.questions, {
    en: isEn(), answers: S.answers, page: S.page, busy: S.busy, meta: S.meta,
    draftKey: dk(), showDraftNote: true, submitLabel: S.rev ? UI.resubmitLabel(isEn()) : isEn() ? "Submit" : "送出申請",
    bottomHTML: () => UI.guardianHTML(S.guard, isEn()),
    onChange: (a, p) => { S.answers = a; S.page = p; },
    onUpload: upload, onSubmit: submit,
  });
}

// 上傳：放進私人的 form-uploads（2026-12-22-form-uploads.sql）。路徑是 <表單>/<本人>/<題目>-<亂數>.<副檔名>，
// 不放原本的檔名（常常就是學生的全名）。**只有那份表單改得動的人讀得到**，連上傳的人自己都讀不回來。
async function upload(q, file) {
  const path = F.uploadPath(S.form.id, S.user.id, q.id, file.name);
  const { error } = await supabase.storage.from("form-uploads").upload(path, file, { upsert: false, contentType: file.type || undefined });
  if (error) throw new Error((isEn() ? "Upload failed: " : "上傳失敗：") + (error.message || error));
  return path;
}

async function submit(payload) {
  const g = document.getElementById("guard");
  if (g) S.guard = g.value.trim();
  S.busy = true; S.msg = ""; if (S.runner) S.runner.setBusy(true);
  try {
    const args = { p_form_id: S.form.id, p_answers: payload, p_guardian_email: S.guard || null, p_meta: S.meta };
    // 有選報名類型才帶 p_ticket：活動沒有分類型的時候不帶，還沒跑 2027-01-02 那一支的資料庫也照樣收得到。
    if (S.ticket) args.p_ticket = S.ticket;
    let { error } = await supabase.rpc("submit_application", args);
    // 還沒跑 2026-12-20-form-engine.sql 的資料庫沒有 p_meta 這個參數（PostgREST 說找不到函式），拿掉再送一次。
    if (error && (String(error.code) === "PGRST202" || /p_meta/.test(error.message || ""))) {
      delete args.p_meta; ({ error } = await supabase.rpc("submit_application", args));
    }
    if (error) throw error;
    F.draftClear(dk());
    S.busy = false; S.view = "done"; S.revised = !!S.rev; S.rev = null; S.answers = {}; S.page = 0; render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    // ⚠ 失敗一定要說話。送出失敗卻畫出一模一樣的畫面，他會再按一次、按五次、然後關掉。
    S.busy = false;
    S.msg = UI.says(err, isEn());
    if (/form_closed|\bfull\b/.test(String(err && err.message))) { S.reason = /full/.test(String(err.message)) ? "full" : "closed"; S.rev = null; }
    // 報名類型出了問題（那一種剛滿、類型對不上、後台剛加了類型）：重讀一次類型，回到「先選一種」。填的答案留在 S.answers 與草稿裡，選好還在。
    if (/ticket_full|bad_ticket|ticket_required/.test(String(err && err.message))) {
      if (S.runner && typeof S.runner.answers === "function") { try { S.answers = S.runner.answers(); } catch (e) { /* 草稿裡還有一份 */ } }
      S.tickets = await loadTickets(S.form.id); S.ticket = null; ticketToUrl(null);
    }
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;

  if (act === "back") {
    // 這張表是某一場活動的報名表：回那一場的頁（學生是從那裡按「立即報名」進來的）。
    if (S.event && S.event.slug) { location.href = "../events/?lang=" + (isEn() ? "en" : "zh") + "#" + encodeURIComponent(S.event.slug); return; }
    // 其他的回清單。**用 pushState 不用 location** —— 整頁重載會再打一次資料庫，
    // 而清單已經在手上了。清單要看得到大標題與近期活動，所以把「只填一張表」的樣子拿掉。
    history.pushState({}, "", location.pathname + (isEn() ? "?lang=en" : "?lang=zh"));
    document.documentElement.classList.remove("ap-one");
    S.view = "list"; S.form = null; S.event = null; S.msg = ""; render();
    return;
  }

  // 報名類型：選一種、換一種。不重新載入，只改網址（f 與 lang 留著）再重畫。
  if (act === "ticket-pick" || act === "ticket-clear") {
    S.ticket = act === "ticket-pick" ? UI.ticketFromUrl(S.tickets, b.dataset.id) : null;
    S.msg = ""; ticketToUrl(S.ticket); render();
    return;
  }

  if (act === "signin" ) {
    // 登入完帶他回這一份表單。next 的白名單與存放方式在 app/src/nav.js，
    // 這裡只負責把去處寫進網址。
    // 2026-11-09：鑰匙是「apply:<表單 id>」（app/src/nav.js 的 resolveKey 只收 uuid 的形狀），不再送整條路徑（那對不到表，登入完會停在 dashboard）。
    const id = formId();
    if (S.form && !S.user) F.draftSave(dk(), S.answers, 0, S.meta);
    location.href = "../app/?next=" + encodeURIComponent(id ? "apply:" + id : "apply") + (isEn() ? "&lang=en" : "");
    return;
  }

});

// 家長 email 那一格不在引擎裡（它不是題目），打的字記在 S，換頁或重畫不會不見。
document.addEventListener("input", e => { if (e.target && e.target.id === "guard") S.guard = e.target.value; });

// 語言按鈕會改 data-lang，但這一區的字是 JavaScript 畫的，不會自己跟著換。
// 監看那個屬性，改了就重畫。
// 換了語言，網址上的 lang 也跟著換（只改這一個參數，f 與 ticket 都留著），這樣重新整理不會跳回原本的語言。
new MutationObserver(() => {
  const u = new URL(location.href), l = isEn() ? "en" : "zh";
  if (u.searchParams.get("lang") !== l) { u.searchParams.set("lang", l); history.replaceState(history.state, "", u.pathname + u.search + u.hash); }
  render();
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-lang"] });

window.addEventListener("popstate", () => {
  const id = formId();
  if (!id) { S.view = "list"; S.form = null; render(); }
  // 在同一份表單裡按上一頁（選了類型又退回去）：照網址上的 ticket 重畫。
  else if (S.form && S.form.id === id) { S.ticket = UI.ticketFromUrl(S.tickets, ticketId()); render(); }
});

boot();
