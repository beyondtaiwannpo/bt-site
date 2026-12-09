// /team/ 最上面那一張目錄：六個 team 的名字從上排到下，點哪一個，下面那一塊就換成哪一個 team。
// （2026-12-09 以前這裡是一排橫著滑的大照片，所以檔名還叫 reel。）
//
// 這支做四件事：
//   1. 點了名字，把 <html data-tm="那個 team"> 改掉。哪個名字是深藍、下面六塊介紹裡哪一塊出現，都是 CSS 照這個屬性決定的。
//   2. 鍵盤上下左右鍵：換到上一個、下一個。
//   3. 網址的 #代號（例如 /team/#mentorship）直接開那個 team，換了也寫回網址，連結傳給別人會開同一個。
//   4. 滑鼠在這一塊上移動的時候，把位置寫進 --mx、--my。那個 team 的照片是照這兩個數字浮在游標旁邊的（CSS 在 index.html）。
//      同時把每個名字的中心離照片多遠寫進那一列的 --ox、--oy：照片是從名字裡彈出來、再被吸回去的。
// 沒有 JavaScript 的時候：六個名字都在、六句介紹都在，六塊介紹全部排在下面，沒有東西會不見。
//
// 中英兩版各有一張目錄（兩版的字都在 HTML 裡），同一時間只看得到一張。

// 往前或往後一個，到頭就停，不繞回去。
export function step(i, d, n) { return Math.max(0, Math.min(n - 1, i + d)); }
// 照片浮在哪：游標右邊一點，但不超出右邊界，也盡量不蓋住左邊的名字（中心至少在畫面寬度的 76%）。
// x 是游標的位置，vw 是視窗寬度，w 是照片的寬度。回照片中心的 x。
export function shotX(x, vw, w) { return Math.round(Math.min(vw - w / 2 - 12, Math.max(x + w * 0.45 + 24, vw * 0.76))); }

if (typeof document !== "undefined") (() => {
  const html = document.documentElement;
  if (html.hasAttribute("data-past")) return;   // 前幾屆那一頁（?term=）沒有這一張目錄，見 past.js
  const stages = [...document.querySelectorAll(".stage")];
  if (!stages.length) return;
  const keys = [...stages[0].querySelectorAll(".row")].map(r => r.dataset.team);
  let cur = Math.max(0, keys.indexOf(html.dataset.tm || location.hash.slice(1)));

  function go(i) {
    cur = step(i, 0, keys.length);
    html.dataset.tm = keys[cur];
    for (const st of stages) st.querySelectorAll(".row a").forEach((a, n) => { if (n === cur) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
    try { history.replaceState(null, "", location.pathname + location.search + "#" + keys[cur]); } catch (e) { /* 改不了網址不影響畫面 */ }
  }

  for (const st of stages) {
    const links = [...st.querySelectorAll(".row a")];
    links.forEach((a, i) => a.addEventListener("click", e => { e.preventDefault(); go(i); }));
    st.addEventListener("keydown", e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      e.preventDefault(); go(cur + d); links[cur].focus();
    });
    let tick = 0, x = 0, y = 0;
    st.addEventListener("pointermove", e => {
      x = e.clientX; y = e.clientY;
      if (tick) return;
      tick = requestAnimationFrame(() => {
        tick = 0;
        const shot = st.querySelector(".shot");
        const mx = shotX(x, innerWidth, shot ? shot.offsetWidth || 320 : 320);
        st.style.setProperty("--mx", mx + "px");
        st.style.setProperty("--my", y + "px");
        // 每個名字的正中間離照片的位置多遠：照片平常縮在那裡，滑鼠移上去從那裡彈出來，移開被吸回去（CSS 在 index.html）。
        for (const row of st.querySelectorAll(".row")) {
          const r = row.querySelector("h2").getBoundingClientRect();
          row.style.setProperty("--ox", Math.round(r.left + r.width / 2 - mx) + "px");
          row.style.setProperty("--oy", Math.round(r.top + r.height / 2 - y) + "px");
        }
      });
    }, { passive: true });
  }
  addEventListener("hashchange", () => { const i = keys.indexOf(location.hash.slice(1)); if (i >= 0 && i !== cur) go(i); });
  go(cur);
})();
