// ⚠ 2026-12-10：這一整件還在討論，還沒定案（不用登入就收 email、隱私政策怎麼寫，要跟 Paul 談過）。見 README「開放時通知我」那一節。
//
// 「開放時通知我」的彈出視窗（2026-12-10：「when user click on notify me when it opens can a form component pop out
//   with the field Name (optional), email, and a list of all the event they can sign up for notifications」，
//   後來「use the same setup for notify me but show up in the mailing list tab」= 跟合作頁的聯絡表單同一個做法）。
//
// 不用登入。送出去的是資料庫的 notify_signup()（supabase/migrations/2027-02-27-notify-signups.sql），
//   真正的門在那一支（email 格式、至少一個活動、一小時 60 次、看不到的那一格）。這裡的檢查只是讓人早一點看到哪裡要改。
// 活動的勾選照「開放時程」那幾張卡片生（卡片上的中文名字就是存進去的值，寄信名單那個分頁照它篩）。
//   ⚠ 改了卡片上的中文名字，之前留的人存的是舊名字，寄信名單上會是兩個選項。
// 送不出去（還沒跑那一支遷移檔、斷線、太多次）一律請他改寄 email，寫的字留著。
import { supabase } from "../../shared/supabase.js";

export const MAIL = "main@beyondtaiwannpo.com";
export const SAY = {
  zh: { bad_email: "這個 email 看起來不對，請再看一次。", no_programme: "至少勾一個活動。", too_many: "現在送出的人太多了，請過一下再試，或寄信到 " + MAIL + "。",
        fail: "現在送不出去。請寄信到 " + MAIL + "，告訴我們你的 email 與想知道的活動。", sending: "送出中…",
        done_h: "收到了，謝謝。", done_p: "這幾個活動開放報名的時候，我們會寄信到 " },
  en: { bad_email: "That email does not look right. Please check it.", no_programme: "Tick at least one event.", too_many: "Too many people are sending right now. Please try again later, or email " + MAIL + ".",
        fail: "We could not send this right now. Please email " + MAIL + " with your email and the events you want to hear about.", sending: "Sending…",
        done_h: "Got it. Thank you.", done_p: "We will email you when these open: " },
};
export const isEmail = s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || "").trim());

// 「開放時程」的卡片 → 勾選的選項。value 是中文名字（存進資料庫的），label 是兩種語言。
export function cardOptions(root) {
  return [...root.querySelectorAll(".when > li")].map(li => {
    const zh = li.querySelector("small .zh"), en = li.querySelector("small .en");
    return { value: (zh ? zh.textContent : "").trim(), zh: (zh ? zh.textContent : "").trim(), en: (en ? en.textContent : "").trim() };
  }).filter(o => o.value);
}
// 送出去的內容。回 { body } 或 { err }（SAY 裡的代碼）。
export function payload(v, lang) {
  const body = { name: String(v.name || "").trim(), email: String(v.email || "").trim(), programmes: (v.programmes || []).filter(Boolean),
                 website: String(v.website || ""), lang: lang === "en" ? "en" : "zh" };
  if (!isEmail(body.email)) return { err: "bad_email" };
  if (!body.programmes.length) return { err: "no_programme" };
  return { body };
}
const escHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function setup() {
  const btn = document.getElementById("notify-btn"), dlg = document.getElementById("notify-dlg");
  if (!btn || !dlg || typeof dlg.showModal !== "function") return;   // 舊瀏覽器：照原本的連結去 /app/
  const form = dlg.querySelector(".nd-form"), opts = dlg.querySelector("#nd-opts"), msg = dlg.querySelector(".nd-msg");
  const lang = () => document.documentElement.getAttribute("data-lang") === "en" ? "en" : "zh";
  const say = (text, bad) => { msg.textContent = text || ""; msg.className = "nd-msg" + (bad ? " bad" : ""); };
  btn.addEventListener("click", e => {
    e.preventDefault();
    if (!opts.children.length) opts.innerHTML = cardOptions(document).map(o =>
      `<label><input type="checkbox" name="programmes" value="${escHTML(o.value)}"><span class="zh">${escHTML(o.zh)}</span><span class="en">${escHTML(o.en || o.zh)}</span></label>`).join("");
    say("");
    dlg.showModal();
  });
  dlg.querySelector(".nd-x").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });   // 點視窗外面的暗處也關
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const d = new FormData(form), L = lang(), T = SAY[L];
    const r = payload({ name: d.get("name"), email: d.get("email"), website: d.get("website"), programmes: d.getAll("programmes") }, L);
    if (r.err) { say(T[r.err], true); (r.err === "bad_email" ? form.elements.email : opts.querySelector("input") || form.elements.email).focus(); return; }
    const send = form.querySelector("button[type=submit]");
    send.disabled = true; say(T.sending);
    try {
      if (!supabase) throw new Error("no_client");
      const { error } = await supabase.rpc("notify_signup", { p: r.body });
      if (error) throw error;
      const names = r.body.programmes.map(v => { const o = cardOptions(document).find(x => x.value === v); return o ? (L === "en" ? o.en || o.zh : o.zh) : v; });
      const box = document.createElement("div"), h = document.createElement("b"), p = document.createElement("p");
      box.className = "nd-done"; box.setAttribute("role", "status");
      h.textContent = T.done_h;
      p.textContent = L === "en" ? T.done_p + names.join(", ") + ". We will write to " + r.body.email + "." : T.done_p + r.body.email + "：" + names.join("、") + "。";
      box.append(h, p);
      form.replaceChildren(box);
    } catch (err) {
      send.disabled = false;
      const code = String((err && err.message) || "");
      say(T[code] || T.fail, true);
    }
  });
}
if (typeof document !== "undefined") setup();
