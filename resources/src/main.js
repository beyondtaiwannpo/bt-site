// /resources/ 的邏輯。
//
// ⚠ **沒登入也要看得起來。** 標題與介紹是公開的，那是這一頁能被 Google
// 找到的唯一途徑，也是 2026-09-07「全部要登入」那個決定的補償設計。
// 只有 url 那一欄要登入（欄位層級授權，見那支遷移檔）。
import { supabase } from "../../shared/supabase.js";
import * as AUTH from "../../shared/auth.js";
import * as UI from "./ui.js";

// 網址上有 ?r=<id> 就是看那一篇（2027-02-16），沒有就是清單。只收 uuid 的形狀，其他一律當成清單。
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function articleId(search) {
  const r = new URLSearchParams(search || "").get("r") || "";
  return UUID.test(r) ? r.toLowerCase() : "";
}
const RID = typeof location !== "undefined" ? articleId(location.search) : "";

let S = { items: [], sections: [], cards: {}, article: null, signedIn: false, ready: false, msg: "" };
const root = () => document.getElementById("rs-root");
const isEn = () => document.documentElement.getAttribute("data-lang") === "en";

function render() {
  let el = root();
  if (!el || !S.ready) return;
  // HTML 裡 #rs-root 在原本那個「資源」大標那一塊的裡面。第一次畫的時候把那一整塊換成 #rs-root 自己，
  // 之後每個大標各畫一塊。HTML 那一段刻意沒有改：瀏覽器的快取裡新舊 HTML 配新舊程式，四種配法都畫得對。
  const host = el.closest("section.sec");
  if (host) {
    const box = document.createElement("div");
    box.id = "rs-root";
    el.removeAttribute("id");
    host.replaceWith(box);
    el = box;
  }
  // 看一篇的時候，最上面那一塊「我們整理過的東西」跟最下面那一塊「為什麼要登入」收起來：那一頁的主角是那一篇。
  document.documentElement.classList.toggle("is-article", !!RID);
  el.innerHTML = S.msg ? UI.errorPageHTML(S.msg)
    : RID ? (S.article ? UI.articleHTML(S.article, S.signedIn, isEn(), S.items, S.cards) : UI.goneHTML(isEn()))
    : UI.pageHTML(S.items, S.sections, S.signedIn, isEn(), S.cards);
  if (RID && S.article && S.article.title) document.title = S.article.title + " | Beyond Taiwan";
  if (RID && S.article) watchToc(el);
  if (!RID) applyCat(el);
  // 捲動效果（shared/public.js）：新畫出來的那幾列也要浮上來。那一支沒載到就算了。
  if (window.btRise) window.btRise(el);
}

// 分類（2026-12-09）：格子上面那一排。點了只留那一類的卡，網址的 # 跟著換，舊的 /resources/#s-1a2b3c4d 打開就是那一類。
// 網址上的分類不在這一頁（大標改名或刪了）就當成「全部」。沒有 JavaScript 的時候這一排根本不會畫出來，卡片全部都在。
let CAT = typeof location !== "undefined" ? location.hash.slice(1) : "";
function applyCat(el) {
  const chips = [...el.querySelectorAll(".rs-chip")];
  if (!chips.some(c => c.dataset.cat === CAT)) CAT = "";
  for (const c of chips) c.setAttribute("aria-pressed", String(c.dataset.cat === CAT));
  const grid = el.querySelector(".rgrid");
  if (grid) grid.classList.toggle("is-filtered", !!CAT);
  for (const li of el.querySelectorAll(".rgrid > li")) li.hidden = !!CAT && li.dataset.cat !== CAT;
}

// 右邊那張卡的目錄：捲到哪一段，那一段的名字就亮起來。瀏覽器沒有 IntersectionObserver 就不亮，連結照樣能點。
let tocWatch = null;
function watchToc(el) {
  if (tocWatch) { tocWatch.disconnect(); tocWatch = null; }
  const links = new Map([...el.querySelectorAll(".a-toc a")].map(a => [a.getAttribute("href").slice(1), a]));
  if (!links.size || typeof IntersectionObserver === "undefined") return;
  tocWatch = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) for (const [id, a] of links) a.classList.toggle("on", id === e.target.id);
  }, { rootMargin: "-25% 0px -60% 0px" });
  for (const id of links.keys()) { const sec = el.querySelector("#" + id); if (sec) tocWatch.observe(sec); }
}

// 兩種身分兩種查詢，**欄位清單刻意不共用**。
// 共用一份的話，遲早有人為了「順手」把 url 加進去，
// 而那一刻整個資源庫就變成公開的，畫面上完全看不出來
//（anon 那一份會直接被資料庫拒絕，所以真正的後果是這一頁整個壞掉，
//  但那是在有人先改壞授權之後 —— 兩道門要各自成立）。
const PUBLIC_COLS = "id, title, blurb, kind, ord";
const MEMBER_COLS = "id, title, blurb, kind, ord, url";
// 大標（2027-01-13-resource-sections.sql）：每一筆多讀一欄 section_id，沒登入的人也讀得到這一欄。
// 那一支還沒在資料庫上跑的時候這一欄不存在，查詢會整個失敗，所以失敗了就退回上面那兩份再問一次，
// 這一頁照舊是一整排。**退回去的那一份一樣分兩種身分**，不會因為退路就多讀到 url。
const SECTION_COL = ", section_id";

const listResources = cols => supabase.from("resources").select(cols).eq("status", "published").order("ord");
export async function loadResources(signedIn, ask = listResources) {
  const base = signedIn ? MEMBER_COLS : PUBLIC_COLS;
  const first = await ask(base + SECTION_COL);
  if (!first.error) return first.data || [];
  const again = await ask(base);
  if (again.error) throw again.error;
  return again.data || [];
}
// 大標讀不到（那張表還不在、或一時連不上）就當作沒有大標：資源照樣一整排畫出來。
const listSections = () => supabase.from("resource_sections").select("id, name_zh, name_en, ord").order("ord");
export async function loadSections(ask = listSections) {
  try {
    const { data, error } = await ask();
    if (error) throw error;
    return data || [];
  } catch (e) {
    console.warn("/resources/ 讀不到大標，資源照一整排畫。", e);
    return [];
  }
}

// 清單上每張卡的封面（2027-02-16-resource-articles.sql 的 public_resource_cards）。
// 讀不到（那一支還沒在資料庫上跑、或一時連不上）就是沒有封面，卡片照畫。
const askCards = () => supabase.rpc("public_resource_cards");
export async function loadCards(ask = askCards) {
  try {
    const { data, error } = await ask();
    if (error) throw error;
    const out = {};
    for (const c of (Array.isArray(data) ? data : [])) if (c && c.id) out[c.id] = c;
    return out;
  } catch (e) {
    console.warn("/resources/ 讀不到封面，卡片照畫。", e);
    return {};
  }
}

// 一篇。先問 public_resource(id)：它回標題、介紹、內文、封面與一段一段；**連結只回給登入的人**，沒勾同意的圖不回。
// 那一支還沒在資料庫上跑的時候（函式不存在）退回去直接讀那一列，這一頁就只有標題、介紹與（登入的人的）連結，
// 跟 2027-02-16 之前拿得到的東西一樣多。**退回去的那一份一樣分兩種身分**，不會因為退路就多讀到 url。
const askArticle = id => supabase.rpc("public_resource", { p_id: id });
const askRow = (id, cols) => supabase.from("resources").select(cols).eq("id", id).eq("status", "published").maybeSingle();
export async function loadArticle(id, signedIn, ask = askArticle, row = askRow) {
  const first = await ask(id);
  if (!first.error) return first.data || null;
  const again = await row(id, signedIn ? MEMBER_COLS : PUBLIC_COLS);
  if (again.error) throw again.error;
  const r = again.data;
  if (!r) return null;
  // 沒登入的那一份沒有 url 這一欄，所以不知道有沒有連結：當成有，畫「登入就拿得到」（跟以前的清單一樣）。
  return { id: r.id, title: r.title, blurb: r.blurb, kind: r.kind, status: "published",
    has_link: signedIn ? !!r.url : true, url: signedIn ? (r.url || null) : null, body: "", cover_url: null, parts: [] };
}

async function boot() {
  try {
    try {
      const who = await AUTH.currentUserDetailed();
      S.signedIn = !who.offline && !!who.user;
    } catch (e) { console.warn("讀不到登入狀態，當成沒登入。", e); }

    if (RID) {
      S.article = await loadArticle(RID, S.signedIn);
      // 文章最下面那一排「其他資源」：讀不到就不畫，不擋那一篇。
      try { [S.items, S.cards] = await Promise.all([loadResources(S.signedIn), loadCards()]); } catch (e) { S.items = []; S.cards = {}; }
    } else {
      const [items, sections, cards] = await Promise.all([loadResources(S.signedIn), loadSections(), loadCards()]);
      S.items = items; S.sections = sections; S.cards = cards;
    }
  } catch (e) {
    console.error("/resources/ 載入失敗：", e);
    S.msg = isEn()
      ? "We cannot reach the database right now. Please try again later."
      : "現在連不上資料庫，等一下再試一次。";
  }
  S.ready = true;
  render();
}

if (typeof document !== "undefined") {
document.addEventListener("click", e => {
  const chip = e.target.closest(".rs-chip");
  if (chip && root()) {
    CAT = chip.dataset.cat || "";
    history.replaceState(null, "", location.pathname + location.search + (CAT ? "#" + CAT : ""));
    applyCat(root());
    return;
  }
  const b = e.target.closest('[data-act="signin"]');
  if (!b) return;
  // 2026-11-09：鑰匙「resources」（app/src/nav.js），不送整條路徑（對不到表，登入完會停在 dashboard）。
  // 2027-02-16：在某一篇裡面按的，登入完回到那一篇（鑰匙「resource:<id>」）。
  location.href = "../app/?next=" + (RID ? "resource:" + RID : "resources") + (isEn() ? "&lang=en" : "");
});

// 語言按鈕改 data-lang，這一區的字是 JavaScript 畫的，要自己跟著換。
new MutationObserver(() => render())
  .observe(document.documentElement, { attributes: true, attributeFilter: ["data-lang"] });

boot();
}
