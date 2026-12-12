// 第一次登入看到的導覽（2026-12-11）。
// Paul：「whenever they first log in, I want them to have the animation of like how to use… that's going to be the first thing they see」。
// 做法：整頁蓋一層暗的，中間挖一個洞框住真的那一塊（照片、名字、聯絡方式、學校與工作、同意、儲存），旁邊一張小卡講一句，
// 小卡上有一小段動畫示範（點照片、打字、勾起來又取消…，都是 index.html 裡的 CSS）。按下一步，洞滑到下一塊。
// 看過（走完或跳過）就記在這台瀏覽器（localStorage，鑰匙是帳號 id 的雜湊），不會再自動跳出來；頁面上方「怎麼用」隨時可以再看。
// 換一台裝置會再看到一次，那是刻意的：為了這件事多開一格資料庫欄位不值得。
// 這一層放在 #pf-root 外面，所以 main.js 重畫表單不會把它洗掉。使用者設了「減少動態效果」就沒有滑動與示範動畫，字照樣有。
import * as UI from "./ui.js";

const str = v => (v == null ? "" : String(v));
export const TOUR = {
  hi: { sel: "", scene: "hi", h: ["歡迎，{name}", "Welcome, {name}"], p: ["這是你在 BT 的檔案。花 30 秒，帶你看哪裡可以改。", "This is your BT profile. Take 30 seconds to see what you can change."] },
  photo: { sel: ".pf-pic", scene: "photo", h: ["先放一張照片", "Add a profile photo"], p: ["點這裡上傳。之後你在 BT 的活動分享，活動頁會用這一張。", "Upload it here. If you speak at a BT event later, the event page will use this photo."] },
  name: { sel: "#pf-tour-name", scene: "type", h: ["名字和介紹都可以改", "Change your name and intro"], p: ["名字、暱稱、現在住哪裡、簡短的介紹，點進格子就能打字。", "Name, nickname, where you live, a short bio. Click a box and type."] },
  contacts: { sel: '[aria-labelledby="pf-s-contacts"]', scene: "type", h: ["聯絡方式換了就改這裡", "Keep your contact details current"], p: ["email、電話、LINE 都能改，不會放在對外的頁面。登入用的 email 不會跟著變。", "Email, phone and the rest can all be changed, and none of it goes on a public page. The email you sign in with stays the same."] },
  rows: { sel: '[aria-labelledby="pf-s-schools"]', scene: "rows", h: ["學校和工作，一筆一筆加", "Add schools and jobs one by one"], p: ["按「加一所學校」就多一筆，不要的按「拿掉」。下面的工作也一樣。", "Press “Add a school” for a new entry and “Remove” to take one out. Work, just below, is the same."] },
  consent: { sel: "", scene: "tick", h: ["同意的事，隨時可以改", "Tick or untick any time"], p: ["點開這一頁，裡面的勾想勾就勾，想取消就取消，例如願不願意在活動分享、BT 可不可以再聯絡你。", "Open this tab to tick or untick what you are OK with, such as speaking at an event or BT contacting you again."] },
  save: { sel: '#pf-form [data-nav="save"]', scene: "save", h: ["改完記得按儲存", "Press Save when you are done"], p: ["按了才算數。想再看一次，按最上面的「怎麼用」。", "Nothing changes until you do. To see this again, press “How it works” at the top."] },
};
const BTN = { start: ["開始", "Show me"], next: ["下一步", "Next"], back: ["上一步", "Back"], skip: ["跳過", "Skip"], done: ["開始使用", "Got it"], n: ["第 {i} 步，共 {n} 步", "Step {i} of {n}"] };
const say = (a, en, v) => a[en ? 1 : 0].replace(/\{(\w+)\}/g, (m, k) => str((v || {})[k]));

// 這個人要看哪幾步。consentAt 是「同意」那個分頁排第幾（沒有就 0，那一步不講）。
export function stepsFor(consentAt) {
  return Object.keys(TOUR).filter(k => k !== "consent" || consentAt > 0).map(k => Object.assign({ k }, TOUR[k], k === "consent" ? { sel: `.pf-tabs [data-go="${consentAt}"]` } : {}));
}
const SCENES = {
  hi: '<i class="t-ring"></i><i class="t-face"></i>',
  photo: '<i class="t-ring"></i><i class="t-face"></i><i class="t-hand"></i>',
  type: '<i class="t-box"><b></b></i><i class="t-hand"></i>',
  rows: '<i class="t-row"></i><i class="t-row t-new"></i><i class="t-plus"></i><i class="t-hand"></i>',
  tick: '<i class="t-tick"></i><i class="t-line"></i><i class="t-hand"></i>',
  save: '<i class="t-btn"></i><i class="t-hand"></i>',
};
// 幹部最上面沒有「怎麼用」那一顆，再看一次是右下角的那一顆。
const STAFF_SAVE = ["按了才算數。「團隊頁」和「設定」那兩個分頁改了就存。想知道更多，按右下角的「怎麼用」。", "Nothing on these pages changes until you do. Team page and Settings save as you change them. For more help, press “How to use” at the bottom right."];
export const staffSteps = steps => steps.map(s => (s.k === "save" ? Object.assign({}, s, { p: STAFF_SAVE }) : s));
export function cardHTML(steps, i, en, name) {
  const s = steps[i], last = i === steps.length - 1, e = UI.esc;
  const h = s.k === "hi" && !name ? (en ? "Welcome" : "歡迎") : say(s.h, en, { name });
  return `<div class="t-scene ts-${s.scene}" aria-hidden="true">${SCENES[s.scene]}</div>
    <h2 id="pf-tour-h" tabindex="-1">${e(h)}</h2><p id="pf-tour-p">${e(say(s.p, en))}</p>
    <div class="t-dots" role="img" aria-label="${e(say(BTN.n, en, { i: i + 1, n: steps.length }))}">${steps.map((_, n) => `<i${n === i ? ' class="on"' : ""}></i>`).join("")}</div>
    <div class="t-nav">${last ? "" : `<button type="button" class="t-skip" data-tour="end">${e(say(BTN.skip, en))}</button>`}<span></span>${i ? `<button type="button" class="btn ghost" data-tour="back">${e(say(BTN.back, en))}</button>` : ""}<button type="button" class="btn" data-tour="${last ? "end" : "next"}">${e(say(i === 0 ? BTN.start : last ? BTN.done : BTN.next, en))}</button></div>`;
}

// ── 看過了沒 ──
const key = uid => "bt.pf.tour." + UI.hashToken(uid);
const ls = store => store || (typeof localStorage !== "undefined" ? localStorage : null);
export function seen(uid, store) { try { return !!ls(store).getItem(key(uid)); } catch (e) { return false; } }
export function markSeen(uid, store) { try { ls(store).setItem(key(uid), "1"); } catch (e) { /* 記不了，下次再看一次 */ } }

// ── 洞和小卡放哪裡 ──
// r：目標在視窗裡的位置。回 { hole, card }。洞最多留到小卡放得下的高度；小卡先試下面，再試上面，都不行就貼著視窗底。
export function place(r, vw, vh, cw, ch) {
  const gap = 14, pad = 8, edge = 12, cx = Math.max(edge, Math.min((vw - cw) / 2, vw - cw - edge));
  if (!r) return { hole: null, card: { x: cx, y: Math.max(edge, (vh - ch) / 2) } };
  const top = Math.max(r.top - pad, 4), left = Math.max(r.left - pad, 4), right = Math.min(r.left + r.width + pad, vw - 4);
  let bottom = Math.max(Math.min(r.top + r.height + pad, vh - 4), top);
  const below = () => bottom + gap + ch + edge <= vh, above = top - gap - ch >= edge;
  if (!below() && !above) bottom = Math.max(top + 56, vh - ch - gap - edge);
  const x = Math.max(edge, Math.min(left, vw - cw - edge));
  const y = Math.max(edge, Math.min(below() ? bottom + gap : above ? top - gap - ch : vh, vh - ch - edge));   // 目標捲到畫面外的時候，小卡也留在畫面裡
  return { hole: { x: left, y: top, w: right - left, h: Math.max(bottom - top, 0) }, card: { x, y } };
}

let live = null;
export const isOpen = () => !!live;
// o：{ steps, en, name, onEnd }
export function open(o) {
  if (live) return;
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches, box = document.createElement("div"), back = document.activeElement;
  box.id = "pf-tour"; box.innerHTML = `<div class="t-hole"></div><section class="t-card" role="dialog" aria-modal="true" aria-labelledby="pf-tour-h" aria-describedby="pf-tour-p" lang="${o.en ? "en" : "zh-Hant"}"></section>`;
  document.body.appendChild(box);
  const hole = box.firstChild, card = box.lastChild, rest = [...document.body.children].filter(n => n !== box && !n.inert && n.tagName !== "SCRIPT");
  rest.forEach(n => { n.inert = true; });   // 導覽開著的時候，後面那一頁點不到、tab 不到、讀螢幕也唸不到
  let i = 0, raf = 0, hold = 0;   // hold：自己在捲的那一下，洞已經先放到捲完的位置，捲動途中不重算
  const target = () => (o.steps[i].sel ? document.querySelector(o.steps[i].sel) : null);
  const put = (dy = 0) => {
    const el = target(), r = el && el.getBoundingClientRect(), p = place(r ? { left: r.left, top: r.top - dy, width: r.width, height: r.height } : null, document.documentElement.clientWidth, innerHeight, card.offsetWidth, card.offsetHeight);
    box.classList.toggle("t-none", !p.hole);
    if (p.hole) Object.assign(hole.style, { transform: `translate(${p.hole.x}px,${p.hole.y}px)`, width: p.hole.w + "px", height: p.hole.h + "px" });
    card.style.transform = `translate(${p.card.x}px,${p.card.y}px)`;
  };
  const soon = () => { if (!raf && !hold) raf = requestAnimationFrame(() => { raf = 0; put(); }); };
  const show = () => {
    card.innerHTML = cardHTML(o.steps, i, o.en, o.name);
    const el = target(); let dy = 0;
    if (el) { const r = el.getBoundingClientRect(), room = innerHeight - card.offsetHeight - 60; const most = document.documentElement.scrollHeight - innerHeight;
      const to = Math.max(0, Math.min(most, Math.round(scrollY + r.top - Math.max(24, (room - r.height) / 2)))); dy = to - scrollY;
      if (dy) { clearTimeout(hold); hold = setTimeout(() => { hold = 0; soon(); }, calm ? 50 : 1400); scrollTo({ top: to, behavior: calm ? "auto" : "smooth" }); if (calm) dy = 0; } }
    put(dy); card.querySelector("h2").focus({ preventScroll: true });
  };
  const end = () => {
    if (!live) return; live = null;
    cancelAnimationFrame(raf); clearTimeout(hold); removeEventListener("scroll", soon); removeEventListener("resize", soon); removeEventListener("keydown", onKey, true);
    rest.forEach(n => { n.inert = false; }); box.remove(); scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
    if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true });
    if (o.onEnd) o.onEnd();
  };
  const move = d => { const n = i + d; if (n >= 0 && n < o.steps.length) { i = n; show(); } };
  const onKey = e => {
    if (e.key === "Escape") { e.preventDefault(); end(); } else if (e.key === "ArrowRight") move(1); else if (e.key === "ArrowLeft") move(-1);
    else if (e.key === "Tab") {
      const b = [...card.querySelectorAll("button")], at = b.indexOf(document.activeElement);
      e.preventDefault(); b[at < 0 ? (e.shiftKey ? b.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus();
    }
  };
  box.addEventListener("click", e => { const b = e.target.closest("[data-tour]"); if (b) (b.dataset.tour === "end" ? end : () => move(b.dataset.tour === "next" ? 1 : -1))(); });
  addEventListener("scroll", soon, { passive: true }); addEventListener("resize", soon); addEventListener("keydown", onKey, true);
  live = { end }; show();
  requestAnimationFrame(() => box.classList.add("t-on"));
}
