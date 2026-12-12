// 幹部的「我的檔案」：檔案與設定合成一頁（2026-12-12）。
// Paul：「right now it feels like 2 different things… I want it to be embedded into what we have, which is the setting, how that look,
// and there's gonna be different tab up there, and I only need one profile」。
// 一張卡，樣子照設定那一頁：最上面是照片、名字、email、語言，底下一排分頁。「我的檔案」與題目那幾頁還是 ui.js、record.js 畫的（跟別的帳號同一份），
// 這一支多兩個分頁：團隊頁（team、團隊頁的現況）、設定（時區、校友頁的小卡、離開、登出）。改了就存，不用按儲存。
//
// 這一支只有幹部登入的時候 main.js 才載（import()），拿連結的人與其他帳號不會載到。
// 畫面用設定那一頁的純函式（settings/src/ui.js），字與 team 的清單只有那一份；settings/src/main.js 不能 import，它一載就開始跑那一頁。
import { supabase } from "../../shared/supabase.js";
import { mountHelp } from "../../shared/rail.js";
import * as SET from "../../settings/src/ui.js";
import { facePic, nameOf } from "./record.js";

const X = { email: "", title: "", leadOnly: false, tz: {}, busy: false, api: null };
const dirty = SET.dirtyTracker();
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const me = () => Object.assign({}, X.api ? X.api.me() : {}, { email: X.email, title: X.title, leadOnly: X.leadOnly });

// ── 畫面 ── v 跟 UI.formHTML 的那一份一樣（en、meta、thumbs）。
export function headHTML(s, v, m) {
  SET.setLang(v.en ? "en" : "zh");
  const name = nameOf(s, v.en) || (v.en ? [m.name_en, m.name_zh] : [m.name_zh, m.name_en]).find(Boolean) || "";
  return `<header class="pf-me">${facePic(s, v, name)}<div class="pf-me-t"><h1>${esc(name)}</h1><p>${esc(m.email || "")}</p></div>${SET.langSwitchHTML()}</header>`;
}
export const teamHTML = (m, en) => { SET.setLang(en ? "en" : "zh"); return SET.staffTeamHTML(m); };
export const accountHTML = (m, tz, en) => { SET.setLang(en ? "en" : "zh"); return SET.staffAccountHTML(m, tz); };
export const view = (s, v) => ({ head: headHTML(s, v, me()), team: teamHTML(me(), v.en), settings: accountHTML(me(), X.tz, v.en) });
export const help = en => { if (X.api) mountHelp("profile", "me", me(), en ? "en" : "zh"); };

// ── 載入 ── 這一屆自己的職位（團隊頁印的頭銜）。只拿自己的：Co-President 讀得到每一個人的，不濾會看到別人的頭銜。讀不到就當沒有，不擋整頁。
export async function start(api) {
  X.api = api; X.email = api.email;
  if (!document.getElementById("pf-railcss")) document.head.append(Object.assign(document.createElement("link"), { id: "pf-railcss", rel: "stylesheet", href: new URL("../../shared/rail.css", import.meta.url).href }));
  document.body.classList.add("pf-one");
  SET.bindAutosave(document.getElementById("pf-root"), onAutosave);
  document.addEventListener("click", onClick);
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "tzq") return;
    X.tz.q = e.target.value; X.tz.results = SET.searchTz(X.tz.q);
    const list = document.querySelector(".tzlist"); if (list) list.innerHTML = SET.tzListHTML(X.tz.results, X.tz.q);
  });
  const [term, pos] = await Promise.all([
    Promise.resolve(supabase.from("terms").select("id").eq("status", "current").maybeSingle()).catch(() => ({ data: null })),
    Promise.resolve(supabase.from("positions").select("title_zh, title_en, term_id, team, people!inner(profile_id)").eq("people.profile_id", api.uid)).catch(() => ({ data: null })),
  ]);
  const id = term && term.data && term.data.id, rows = (pos && pos.data) || [];
  X.title = SET.myTitle(rows, id); X.leadOnly = SET.leadOnly(rows, id);
}

// ── 存 ── 寫成字面的 update：check.sh 靠讀原始碼對「前端寫得進哪幾欄」，包成變數它看不懂。
const fresh = async () => (await import("../../shared/auth.js")).forgetMe();   // team、時區改了，別的頁面（側欄、時間看板）要讀到新的
async function onAutosave(act, box) {
  if (act !== "profile") return;
  const m = me(), team = [...box.querySelectorAll('input[name="team"]:checked')].map(b => b.value.trim()).filter(Boolean).join(", ") || null;
  // 沒有「要不要公開」的勾：放了大頭照就是願意放上團隊頁；已經是 true 的不會被這裡改回 false（要下架是 Co-President 取消核可）。
  const shown = !!(m.public_profile || m.avatar), fp = JSON.stringify([team, shown]);
  if (!dirty.changed(X.api.uid, fp)) return;
  SET.autosaveState(box, "saving");
  try {
    const { error } = await supabase.from("profiles").update({ team: team, public_profile: shown }).eq("id", X.api.uid);
    if (error) throw error;
    dirty.mark(X.api.uid, fp); X.api.patch({ team, public_profile: shown }); await fresh();
    const note = box.querySelector("[data-pub-note]"); if (note) note.innerHTML = SET.pubNote(me());
    SET.autosaveState(box, "saved");
    SET.toast(SET.T("m.saved", { notes: shown && !m.public_approved ? SET.T("m.pendingTeam") : "" }).trim());
  } catch (err) {
    console.error("/profile/ team 沒存進去：", err);
    SET.autosaveState(box, "failed"); SET.toast(SET.saveFailMessage(false, err));
  }
}
// 瀏覽器猜到的時區。猜不到就 null，不退回一個預設值（猜錯的話他整週的時間會被畫到別的地方）。
function detectTz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { return null; } }
async function onClick(e) {
  const b = e.target && e.target.closest && e.target.closest("#pf-root [data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "lang") { X.api.lang(b.dataset.lang); return; }
  if (act === "signout") { X.api.signOut(); return; }
  if (act === "tz-change") { X.tz = { edit: true, q: "", results: [], guess: detectTz() }; X.api.render(); const q = document.getElementById("tzq"); if (q) q.focus(); return; }
  if (act === "tz-cancel") { X.tz = {}; X.api.render(); return; }
  if (act === "tz-pick" && !X.busy) {
    X.busy = true;
    try {
      const { error } = await supabase.from("profiles").update({ tz: b.dataset.tz }).eq("id", X.api.uid);
      if (error) throw error;
      X.api.patch({ tz: b.dataset.tz }); await fresh(); X.tz = {}; X.api.render();
      SET.toast(SET.T("tz.saved", { tz: SET.labelOf(b.dataset.tz) }));
    } catch (err) { console.error("時區沒存進去：", err); SET.toast(SET.T("tz.fail") + (err.message || err)); }
    X.busy = false;
  }
}
