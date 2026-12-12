// /team/ 上那幾張臉。
//
// ⚠ **這一頁沒有這一段也要讀得完。** 它是對外頁面，
// 資料庫連不上、或是一個人都還沒公開的時候，整段安靜地不出現，
// 而六個 team 的照片與介紹本來就自成一頁。
// 這一段是加分，不是骨幹。
//
// 2026-11-24 起六個 team 的人放在那個 team 自己那一塊底下的 .tm-people（中英各一格）
// （Paul：「under each team there's going to be their members」）。怎麼分只有一份，在 ui.js 的 splitGroups()。
//
// 2026-12-03：第七張 Leadership 拿掉了（Paul 貼著那一張：「take out leadership」；問他那些人放哪裡，回「Remove them from the page」）。
// 所以**不屬於六個 team 的人這一頁不畫**：Founder、President 與 Senior Adviser、填了別的 team 的、沒填 team 的。
// 一位 President 另外有一筆 team 裡的職位（例如兼 Sponsorship 的 Associate），那一筆照常出現在那個 team 底下。
// 創辦人那一支（public_founders()）這一頁不再問：沒有地方畫了。前幾屆的名單（past.js）沒有動，那裡照舊有 Leadership 那一組。
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../../shared/supabase-config.js";
import { splitGroups, crewHTML, teamSlug, toPerson, rankWeight } from "./ui.js";

// 中英兩版**畫同一批人**，只有標題不一樣。
// 2026-12-08 Paul 貼了名單下面那一句（「這裡列的是這一屆願意具名的幹部…」）：「拿掉」。中英兩版一起，所以名單下面不再有說明。
// 2026-12-11 速度：只為了叫一支公開的函式，不載整包 supabase-js（約 222 KB），跟同一頁的 programmes.js、extras.js 一樣直接 fetch。
// 回的形狀跟 supabase.rpc 一樣（{ data, error }），下面不用改。這支函式沒登入也叫得動（security definer），用公開的金鑰就夠。
const rpc = (name, args) => fetch(SUPABASE_URL + "/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(args || {}),
  headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY } })
  .then(async r => (r.ok ? { data: await r.json(), error: null } : { data: null, error: new Error(name + " " + r.status) }));

const T = {
  zh: { people: "當屆成員" },
  en: { people: "This year's team" },
};

(async () => {
  if (document.documentElement.hasAttribute("data-past")) return;   // 前幾屆那一頁（?term=）畫的是另一份名單，見 past.js
  try {
    // 2026-10-24 起走 public_team()（2026-10-24-ranks-and-workspaces.sql）：
    // 只回「本人同意、Co-President 核可、而且這一屆有職位」的幹部，頭銜從職位算（title_en · term），
    // 分組用職位上的 team（空的退回 profiles.team 第一個）。換屆之後沒留下的人自動消失。
    // 它是 security definer，沒登入也叫得動；不再直接讀 profiles 那幾欄。
    const { data, error } = await rpc("public_team");
    if (error) throw error;
    // ⚠ **排序要是固定的，而且要看得懂為什麼。**
    // 拍照那天的姿勢是照這個順序配的（往右看的人，右邊那個比「噠噠」），
    // 所以「誰在誰旁邊」不能每次載入都不一樣。
    // 用英文名的字母序：不用誰去維護一個順序欄位，加一個人也不會把別人的姿勢錯開太多。
    // 2026-10-28 Paul：同一組裡 Director 在前、Adviser 其次、其他（Associate）照英文名。看的是職位開頭那個字。
    const people = (data || []).map(toPerson).filter(p => p.name)
      .sort((a, b) => rankWeight(a.title) - rankWeight(b.title) || (a.en || a.zh).localeCompare(b.en || b.zh, "en"));
    if (!people.length) return;
    // 只畫六個 team 的那幾組；splitGroups() 的 rest（Leadership、別的 team、沒填 team）這一頁不畫。
    const { teams } = splitGroups(people);
    for (const lang of ["zh", "en"]) {
      const fill = (slug, html) => {
        const box = document.querySelector(`.${lang} .tm[data-team="${slug}"] .tm-people`);
        if (box && html) { box.innerHTML = html; box.hidden = false; }
      };
      for (const g of teams) fill(teamSlug(g.key), `<h4>${T[lang].people}</h4>${crewHTML(g.people)}`);
    }
  } catch (e) {
    // 安靜地不出現。**不要對讀者說任何話** —— 對他來說本來就沒有壞掉。
    console.warn("/team/ 的名單載不到，那一段不顯示。", e);
  }
})();
