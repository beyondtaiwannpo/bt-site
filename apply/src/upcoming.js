// /apply/（現正開放）最上面那一塊：強調一場活動（2026-12-08）。
//
// Paul 2026-12-08 貼了首頁原本「現正開放」那一段的畫面：「現正開放改成跟剛剛home」「一樣 強調一個活動」。
// 所以這裡只放一張大的票卡：現在報得了名的裡面最近的那一場；都還不能報就是最近的那一場。還有別場就多一行連到 /events/。
// 之前（2026-11-20）這裡是一排小張的票卡，每一場一張。
// 活動的資料跟 /events/ 是同一個來源：後台「網站上的活動」發布的，經 public_events() 回來的那幾筆。
// 挑哪一張、怎麼畫都在 events/src/ui.js 的 homeCardsHTML（名字是首頁還有這一段的時候取的），這裡不另寫一份。
//
// ⚠ 這一段是加分，不是骨幹：讀不到，那一塊就是空的；確定沒有活動，是 HTML 裡那一句「現在沒有開放報名的活動」。下面的申請照樣看得到。
// 2026-12-09 多做一件事：把下面「開放時程」的卡片連到對應計畫的介紹，見最下面。
// 點票卡到 /events/#<代號> 看那一場的細節與報名按鈕（那顆按鈕再回到這一頁的 ?f=<表單>）。
import { supabase } from "../../shared/supabase.js";
import { homeCardsHTML, whenCardBits } from "../../events/src/ui.js";
import { programmeFor, editionsOf } from "../../team/src/logic.js";
import { yearHTML } from "./year.js";

(async () => {
  if (!document.getElementById("upcoming")) return;
  try {
    // 同一頁的 main.js 也要這一份：兩邊共用同一趟（window.__btPubEv，2026-12-11），不問兩次。
    const { data, error } = await (window.__btPubEv = window.__btPubEv || Promise.resolve(supabase.rpc("public_events")));
    if (error) throw error;
    let any = false;
    for (const l of ["zh", "en"]) {
      const el = document.getElementById("up-" + l), card = homeCardsHTML(data || [], l, `../events/?lang=${l}`);
      if (el) el.innerHTML = card;
      any = any || !!card;
    }
    // 確定一場都沒有，才把「現在沒有開放報名的活動」那一句打開（平常藏著，免得資料還沒回來就先閃一下）。
    const none = document.getElementById("up-none"); if (none) none.hidden = any;

    // 「開放時程」下面的年曆（2026-12-09 從 /year/ 搬過來，畫法在 ./year.js）。這一屆一筆都沒有就是空的，不佔位置。
    for (const l of ["zh", "en"]) { const y = document.getElementById("yr-" + l); if (y) y.innerHTML = yearHTML(data || [], l, new Date()); }

    // 下面「開放時程」的卡片：後台有對應的固定計畫，整張卡就變成連結，連到那個計畫的介紹（/events/#<代號>），
    // 2026-12-09 晚：連過去的是那個計畫的介紹頁（講這一類活動，底下列這一屆與歷屆），不是今年那一場。
    // 跟團隊頁「固定在做的」連的是同一頁。哪張卡對哪個計畫看卡片上的 data-team 與 data-name，規則在 team/src/logic.js 的 programmeFor。
    const lang = document.documentElement.getAttribute("data-lang") === "zh" ? "zh" : "en";   // 之後切語言，頁面那段程式會把所有連結的 ?lang= 一起換掉
    for (const li of document.querySelectorAll(".when li[data-team]")) {
      const e = programmeFor(data || [], new Date(), li.dataset.team, li.dataset.name);
      if (!e || !e.slug || li.querySelector("a")) continue;
      const a = document.createElement("a"); a.href = `../events/?lang=${lang}#${encodeURIComponent(e.slug)}`;
      a.append(...li.childNodes); li.append(a);
      // 2026-12-09：卡片上多兩樣，都是後台的資料，開放報名的時候卡片自己會變，不用改網頁。
      // 右上角一顆狀態（開放報名中、即將開放、額滿）；最下面一行寫下一場的日期與地點，這一屆還沒排活動就寫「看計畫介紹」。
      const bits = whenCardBits(editionsOf(data || [], e.slug).current[0] || null), tag = a.querySelector(".tag");
      if (bits.status && tag) tag.insertAdjacentHTML("beforeend", `<span class="when-st" lang="">${bits.status}</span>`);
      if (bits.state) li.classList.add("is-" + bits.state);
      a.insertAdjacentHTML("beforeend", `<span class="when-next">${bits.foot}</span>`);
    }
  } catch (e) {
    console.warn("/apply/ 最上面那一場活動載不到，那一塊只顯示原本的字。", e);
  }
})();
