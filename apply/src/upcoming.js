// /apply/（現正開放）最上面那一塊：強調一場活動（2026-12-08）。
//
// Paul 2026-12-08 貼了首頁原本「現正開放」那一段的畫面：「現正開放改成跟剛剛home」「一樣 強調一個活動」。
// 所以這裡只放一張大的票卡：現在報得了名的裡面最近的那一場；都還不能報就是最近的那一場。還有別場就多一行連到 /events/。
// 之前（2026-11-20）這裡是一排小張的票卡，每一場一張。
// 活動的資料跟 /events/ 是同一個來源：後台「網站上的活動」發布的，經 public_events() 回來的那幾筆。
// 挑哪一張、怎麼畫都在 events/src/ui.js 的 homeCardsHTML（名字是首頁還有這一段的時候取的），這裡不另寫一份。
//
// ⚠ 這一段是加分，不是骨幹：讀不到或沒有活動，那一塊就只有 HTML 裡原本的那一句與兩個連結，下面的申請照樣看得到。
// 點票卡到 /events/#<代號> 看那一場的細節與報名按鈕（那顆按鈕再回到這一頁的 ?f=<表單>）。
import { supabase } from "../../shared/supabase.js";
import { homeCardsHTML } from "../../events/src/ui.js";

(async () => {
  if (!document.getElementById("upcoming")) return;
  try {
    const { data, error } = await supabase.rpc("public_events");
    if (error) throw error;
    for (const l of ["zh", "en"]) {
      const el = document.getElementById("up-" + l);
      if (el) el.innerHTML = homeCardsHTML(data || [], l, `../events/?lang=${l}`);
    }
  } catch (e) {
    console.warn("/apply/ 最上面那一場活動載不到，那一塊只顯示原本的字。", e);
  }
})();
