// 純渲染層：只吃 state（S）與活動/月份資料，吐 HTML 字串。不碰儲存，不碰 DOM 事件。
// passportNo 從 data.js import（data.js 不可以反向依賴這裡，見該檔案的註解）。
import { passportNo } from "./data.js";
// 2026-10-19 起畫面上的字全部從 ./strings.js 的字典來（T("鍵")），中英兩版並排在那一支裡。
// 格子、章、月份時刻的文案來自資料庫，維持原樣，不翻。
import { T, lang, setLang } from "./strings.js";
export { T, lang, setLang };

// BT 的六個組。**這裡只放團隊，不放職位。**
// 原本第七項是 "President's Office"，2026-08-22 拿掉 —— 那不是 BT 的正式團隊，
// 是原型階段自己加的。
//
// 常見的下一個問題：President 與 Vice President 不屬於任何一組，他們選什麼？
// 答案是**選自己原本出身的那一組**（一進來就是 P/VP、沒有出身組的話，
// 選最常一起做事的那一組）。要讓頭銜看得見的話寫在「護照上的一句話」，
// 那是自由文字，例如「President 2026-27」。
//
// **不要為了他們在這個清單裡加一個選項。** 那正是剛剛拿掉 President's Office 的原因：
// 清單裡一旦混進一個職位，它就不再是「一種東西的清單」，
// 而下一個問題馬上會來 —— 秘書呢？顧問呢？同時在兩個組的人呢？
// 而那一欄顯示在進度牆上，它要回答的是「這個人跟哪一組做事」，不是「他的頭銜是什麼」。
//
// 順帶一提，機讀碼的 teamCode 取團隊名的前六個字母，六個組各自對到
// CURRIC / MENTOR / MARKET / SPONSO / INTERN / COMMUN，互不重複。加東西進來前先確認不會撞。
// 2026-09-10 加上 export：/settings/ 也要一份一模一樣的清單（資料夾之間不互相 import），
// 而兩份清單漂移的表現是「同一個人在兩個地方屬於不同的 team」——
// 不會報錯，只會讓時間看板的 team 篩選漏掉他。test/teams.test.mjs 逐字比對兩份。
export const TEAMS = ["Curriculum Team", "Mentorship Team", "Marketing Team",
               "Sponsorship Team", "Internship Team", "Community Relations Team"];

// 三個分類的**唯一定義點**。label / short / define 三個欄位分別餵給
// 月份格子的分類標籤、說明頁卡片的標題、說明頁卡片的定義句。
//
// 2026-08-28：這裡以前跟 activities.json 的 categories[].desc 各存一份相同的
// 定義句，靠「改一邊要同步另一邊」維持。那個約定漂移了（文案改英文，JSON 沒跟上），
// 所以 **JSON 那一份連同解釋它的 categoriesNote 一起刪掉了**，不是改成「以這裡為準」——
// 留一份確定是錯的中文在 seed 原稿裡，下一個重建資料庫的人就會拿到它。
// 刪掉之後問題從「哪一份對」變成「只有一份」。
//
// 刪之前確認過沒有消費者：categories 這個鍵在全 repo 的程式、SQL、守門裡
// 一次都沒被讀，schema.sql 也沒有 categories 表（分類是 activities.category
// 的字串，不是獨立的表）。**不要因為 JSON 看起來少了東西就把 desc 加回去。**
// label 與 short 是字典的鍵（2026-10-19 中英切換），畫的時候 T()。
export const CATEGORY = {
  gather: { label: "cat.gather", short: "cat.gather.short", define: "What the whole team does", body: "Once a month, all of BT does one thing together. Games, playlists, guessing whose photo that is. By the end of the year you'll know what twenty nine people's camera rolls look like, what they listen to, what they were like in high school." },
  prompt: { label: "cat.prompt", short: "cat.prompt.short", define: "A question only you can see", body: "Once a month, one question, written to yourself in July. In September you write down what you want, and in July the passport pulls it back out for you. Nobody else can open what you write here, so you can be honest." },
  frame:  { label: "cat.frame",  short: "cat.frame.short", define: "A photo prompt", body: "Once a month, one photo. The moon, a manhole cover, a bus stop. Things you walk past every day and have never once looked at. Thirty of us shoot the same thing and the difference between six countries shows up on its own." }
};

// CATNAME 從 CATEGORY 衍生，不要各寫一份 —— 那就又變回兩個真相來源了。
// 保留這個匯出名稱是因為 slotHTML、main.js 的 modal、以及
// test/ui-order.test.mjs 的「SLOT_ORDER 的鍵必須等於 CATNAME 的鍵」都在用它。
export const CATNAME = Object.fromEntries(
  Object.entries(CATEGORY).map(([k, v]) => [k, v.label]));

// 三格的順序：聚會 → 題目 → 鏡頭。**這是設計決定，不是資料庫的字母序。**
// 理由是難度遞增：聚會最輕鬆、題目最花心思、鏡頭最快，收尾在最輕的一格。
//
// 為什麼要寫在前端：data.js 的查詢是 .order("month").order("seq")，而 seed 裡
// **同一個月三格的 seq 是同一個值**（09A/09B/09C 全是 1），等於同月內完全沒有
// 排序鍵，順序由 Postgres 當下決定、不保證、今天對明天可能就跑掉，而且不報錯。
// 依 category 的字母序排也不行 —— 那會變成 frame/gather/prompt，鏡頭跑到最前面。
//
// 改動這個陣列會讓 test/ui-order.test.mjs 紅掉，那是刻意的。
export const SLOT_ORDER = ["gather", "prompt", "frame"];

// 認不得的 category **排到最後，不丟掉**。這條比順序本身更重要：
// 若哪天有人把 category 改名而忘了同步上面那張表，錯誤的表現必須是「順序不對」
// 而不是「那一格從畫面上消失」——  消失沒有任何東西會報錯，而學生會以為
// 自己的章不見了。Array.prototype.sort 自 ES2019 起保證穩定，所以兩個都認不得的
// 格子會維持它們進來時的相對順序。
function orderSlots(acts) {
  const rank = c => {
    const i = SLOT_ORDER.indexOf(c);
    return i === -1 ? SLOT_ORDER.length : i;
  };
  return acts.slice().sort((a, b) => rank(a.category) - rank(b.category));
}

// 蓋了幾個章。**整個 src/ui.js 只准在這裡數一次** ——
// barHTML 的「N / 33」與 idPageHTML 的 FULL 疊印都吃它的結果。
// check.sh 用 grep 守住這件事（見該檔案「章的數量」那條）。
//
// 這條守的是架構不是行為，**測試碰不到**：兩邊各自用同一條公式算一次的話，
// 算出來永遠一樣，任何比對結果的測試都會是綠的（2026-08-25 實測）。
// 真正會出事的是有人只改了其中一處的定義 —— 那時候畫面上兩個數字會不一致，
// 而沒有任何東西會報錯。
//
// 2026-08-27：這個職責原本在 milestoneState 裡。里程碑拿掉之後它會跟著消失，
// 而計數這件事還在，所以先搬出來（見 docs/superpowers/plans/2026-08-27-remove-milestones.md）。
export function stampCount(S) {
  return Object.keys(S.stamps).length;
}

// 每個月一枚入境章的城市（spec §三 分配規則、§9.9）。**唯一的定義點** ——
// 跟 SLOT_ORDER、pagesOf、stampCount 同一條原則。
//
// 兩個來源，存下來的贏：
//   S.visas 有紀錄  → 用它。蓋滿的月份城市從此不動，那是這張表存在的全部理由。
//   沒有紀錄        → 用種子洗牌即時算（還沒蓋滿的月份是預覽；已蓋滿但沒紀錄的
//                     是修復路徑，main.js 的 syncVisas 會補寫進去）
//
// **即時算的部分要避開已經存下來的城市。** 池子變動之後洗牌結果會變，一個已經
// 發出去的城市可能被算給另一個月 —— 同一本護照出現兩個 TOKYO 就不像護照了。
//
// 九月固定 TPE：每本護照都從台灣出發（spec §三）。
// 種子是 passports.id（就是 auth.uid()），不是 Math.random()：同一個人重整幾次
// 都要一樣。這個系統已經有一模一樣的機制 —— 章的旋轉角度用 act.id 算（見 stampHTML）。
const HOME_CODE = "TPE";

// FNV-1a 32-bit + 一段 avalanche。要的是「同一個字串永遠得到同一個數字」，
// 不是密碼學強度。自己寫是因為零相依，而且 JS 沒有內建的穩定雜湊。
//
// Math.imul 不可省：一般的 * 超過 2^53 會失去精度，結果就不再穩定。
//
// **結尾那段 avalanche 也不可省，而且它不是「保險」。** 2026-08-26 實測：
// 只有 FNV-1a 的話，3000 個 uuid 只產生 1149 種城市組合（1826 個重複），
// 而 23 選 10 有 4.1×10¹² 種排列；第二格的分布卡方 91.5（df=22，
// p<0.001 的臨界值是 48.3）。
//
// 原因在 FNV-1a 的結構：h = (h ^ c) * p，而字元只有 7 bit，XOR 只動低位。
// 三個字元的 code 跑完之後，各城市雜湊值的差異主要由 code 決定，種子的影響
// 被壓住 —— 於是**每個人的順序幾乎一樣**。加上 avalanche 之後同一組測試是
// 3000/3000 種組合、卡方 26.5。
// test/ui-visa.test.mjs 的「兩百個種子要產生接近兩百種組合」釘住這件事。
function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

// 入境章的角度。**跟活動章同一套機制**：由 id 算出來、不是隨機，所以重整不會跳
// （活動章見 stampHTML 的 rot）。種子多帶一個月份，讓同一本護照的十一枚章
// 各有各的角度 —— 整本同一個角度看起來像印刷，不像一枚一枚蓋上去的。
//
// 範圍 -15° 到 +8°（使用者 2026-08-26 指定）。不對稱是刻意的：
// 逆時針多一點、順時針少一點，跟大多數人右手蓋章的手腕角度一致。
//
// 用 hash32 而不是活動章那個 charCodeAt 公式：那個公式的輸入是 act.id 的
// 第三個字元，這裡的輸入是 uuid + 月份，字元數差太多。**不要順手把 stampHTML
// 也改成 hash32** —— 那會讓每一枚已經蓋出去的活動章換角度。
const ANGLE_MIN = -15, ANGLE_SPAN = 24;   // -15..+8，含兩端共 24 個整數
export function angleOf(seed, month) {
  return ANGLE_MIN + (hash32(String(seed) + ":" + month) % ANGLE_SPAN);
}

export function visasOf(S) {
  const months = S.months || [];
  const pool = S.destinations || [];
  // 停用的不再被抽到，但**已經發出去的章不能因為城市停用就消失**，
  // 所以查表用完整的池子，抽籤才過濾 active。
  const byCode = new Map(pool.map(d => [d.code, d]));
  const stored = S.visas || {};
  const out = {}, taken = new Set();
  months.forEach(m => {
    const d = byCode.get(stored[m.month]);
    if (d) { out[m.month] = d; taken.add(d.code); }
  });

  const seed = (S.profile && S.profile.id) || "";
  const free = pool.filter(d => d.active !== false && !taken.has(d.code));
  // 排序而不是 Fisher-Yates：一樣是決定性的，但少一個可變狀態，也好測。
  // 平手時用 code 收尾，讓雜湊碰撞時結果仍然唯一。
  const rest = free.filter(d => d.code !== HOME_CODE).slice().sort((a, b) =>
    (hash32(seed + a.code) - hash32(seed + b.code)) || (a.code < b.code ? -1 : 1));

  const home = free.find(d => d.code === HOME_CODE);
  const blanks = months.filter(m => !out[m.month]);
  let queue = rest;
  if (home) {
    // TPE 還沒被用掉。九月也還空著的話就留給九月，否則 TPE 回到池子最前面。
    if (blanks.length && blanks[0].month === months[0].month) {
      out[blanks[0].month] = home;
      blanks.shift();
    } else {
      queue = [home, ...rest];
    }
  }
  blanks.forEach((m, i) => { if (queue[i]) out[m.month] = queue[i]; });
  return out;
}

// 哪些月份已經蓋滿、但還沒發出入境章。回 [{month, code}]，餵給 data.js 的 issueVisas。
//
// **為什麼在 ui.js 而不是 main.js**：這裡面有空集合的守衛，而 main.js 沒有測試。
// 守衛放在測不到的地方等於沒有守衛（2026-08-26 對計畫的修訂）。
//
// acts.length > 0 不可省：.every() 對空集合無條件成立，這個 repo 被同一個
// bug class 咬過三次 —— dotOn 的圓點、idPageHTML 的 FULL 疊印、
// monthPageHTML 的 MONTH CLEARED。少了它，一個活動還沒建好的月份會憑空
// 發出一枚入境章，而那一枚是寫進資料庫、之後改不掉的（visas 沒有 update 權限）。
export function pendingVisasOf(S) {
  const want = visasOf(S);
  return (S.months || []).filter(m => {
    if ((S.visas || {})[m.month]) return false;
    const acts = (S.activities || []).filter(a => a.month === m.month);
    return acts.length > 0 && acts.every(a => S.stamps[a.id]);
  }).map(m => want[m.month] && { month: m.month, code: want[m.month].code })
    .filter(Boolean);
}

// 月名是語言常數，不是活動內容，可以留在程式裡（spec §5 只禁止活動內容寫死）。
// 2026-10-19 起在 strings.js 的 month.1 到 month.12，這裡只留一支取用的函式。
export const monthName = m => (m >= 1 && m <= 12 ? T("month." + m) : String(m));

export const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const today = () => new Date().toISOString().slice(0, 10);

export function mrz(p) {
  const clean = s => String(s || "").toUpperCase().replace(/[^A-Z ]/g, "").trim().replace(/ +/g, "<");
  const parts = clean(p.name_en).split("<").filter(Boolean);
  const sur = parts.length > 1 ? parts[parts.length - 1] : (parts[0] || "MEMBER");
  const giv = parts.length > 1 ? parts.slice(0, -1).join("<") : "";
  const l1 = ("P<TWN" + sur + "<<" + giv).padEnd(44, "<").slice(0, 44);

  const iso = p.issued || today();
  const yy = iso.slice(2, 4), mm = iso.slice(5, 7), dd = iso.slice(8, 10);
  const expYY = String((Number(yy) + 1) % 100).padStart(2, "0");
  const teamCode = (p.team || "BT").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 6);
  const l2 = (passportNo(p.id) + "7TWN" + yy + mm + dd + "1M" + expYY + mm + dd + "4" + teamCode)
    .padEnd(44, "<").slice(0, 44);
  return [l1, l2];
}

export function barHTML(S) {
  const done = stampCount(S);
  // 2026-09-04：logo 與登出搬到 shared 的頂欄（navHTML），這裡只剩護照內部的分頁
  // 與蓋章進度。這一條是子欄，不是站台導覽 —— 之前它長得像導覽，使用者會以為
  // 「我的護照／進度牆」就是整個站的全部。
  return `<div class="bar">
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="${S.view === "passport"}" data-act="tab" data-v="passport">${T("bar.mine")}</button>
      <button role="tab" aria-selected="${S.view === "wall"}" data-act="tab" data-v="wall">${T("bar.wall")}</button>
    </div>
    <div class="sp"></div>
    <div class="prog"><small>${T("bar.stamps")}</small><b class="pcount${S.justStamped ? " bump" : ""}">${done}</b> <span style="opacity:.4">/ ${S.activities.length}</span></div>
  </div>`;
}

// 書本的頁序。**頁碼只有這裡一個定義點** —— dots、上一頁／下一頁、鍵盤左右、
// bookHTML 的內容分派全部問它，不准任何地方再自己算 page - 1 或 months.length。
//
// 這個函式存在之前，頁碼算術散在六個地方（ui.js 三處、main.js 三處）。
// 在中間插一頁要同時改對六處，漏一處的表現是「翻到某一頁顯示的是別的月份」，
// 不會報錯。之後要再插頁（例如年度回顧），只改這個函式。
//
// S.page 的語意是這個陣列的 0 起算索引。它沒有被持久化到任何地方
// （不進 localStorage、不進備份檔、不進網址），所以改變頁序沒有相容性問題。
// 藏起來的月份（months.hidden，2026-11-10，Paul：這一屆從十一月開始）。
// 藏的月份：沒有那一頁、那個月的格子不算進總數、全體進度沒有那一格、不發入境章、
// TPE 給第一個沒藏的月份（visasOf 看的是 months[0]，所以濾完再傳進去就對了）。
// 只濾畫面，不刪資料：打開就回來。main.js 載完資料呼叫一次。
export function visibleOf(months, activities) {
  const ms = (months || []).filter(m => !m.hidden);
  // 還沒揭曉的月份（2026-11-12）：那一頁留著（蓋起來），但格子拿掉，不算進總數、不發入境章。
  const keep = new Set(ms.filter(m => !isCovered(m)).map(m => m.month));
  return { months: ms, activities: (activities || []).filter(a => keep.has(a.month)) };
}
// 藏起來那幾個月蓋過的章，不進 S.stamps（stampCount 數的是 S.stamps，不濾的話「N / 總數」會超過總數）。
// 回一份新的物件，資料庫裡的章不動。allActs 是濾之前的全部格子，用來知道每一個章屬於哪個月。
export function stampsShown(stamps, allActs, months) {
  const hiddenM = new Set((months || []).filter(m => m.hidden || isCovered(m)).map(m => m.month));
  const hiddenIds = new Set((allActs || []).filter(a => hiddenM.has(a.month)).map(a => a.id));
  const out = {};
  for (const k of Object.keys(stamps || {})) if (!hiddenIds.has(k)) out[k] = stamps[k];
  return out;
}

// 這個月還沒揭曉（2026-11-12）。revealed 沒有這一欄（遷移檔還沒跑）的時候當作已揭曉，畫面跟以前一樣。
export const isCovered = m => !!m && m.revealed === false;

// 「怎麼用這本護照」那一頁 2026-10-28 Paul 說拿掉，書裡只剩資料頁加月份。
// 第一次打開的說明彈窗（introHTML）還在，內容是同一份 guideCardsHTML。
export function pagesOf(S) {
  return [
    { kind: "id", label: T("page.id") },
    ...S.months.map(m => ({
      kind: "month", month: m, label: monthName(m.month)
    }))
  ];
}

// ?month=N 對到 pagesOf 的哪一頁（2026-10-16，給後台的預覽用）。
// 不是整數、或那個月不存在，就回 0（資料頁），跟沒帶參數一樣。
export function pageForMonth(S, raw) {
  const m = Number(raw);
  if (raw == null || raw === "" || !Number.isInteger(m)) return 0;
  const i = pagesOf(S).findIndex(pg => pg.kind === "month" && pg.month.month === m);
  return i < 0 ? 0 : i;
}

// 這個月的圓點要不要塗橘色。**acts.length > 0 那一半不可以省**：
// [].every(...) 回 true，少了它的話，一個還沒有任何活動的月份會顯示成「已蓋滿」。
function dotOn(S, m) {
  const acts = S.activities.filter(a => a.month === m.month);
  return acts.length > 0 && acts.every(a => S.stamps[a.id]) ? 1 : 0;
}

export function bookHTML(S) {
  const pages = pagesOf(S);
  // S.page 落在範圍外時退回第一頁而不是畫出 undefined。正常情況走不到這裡，
  // 但月份資料變少（有人停用了一整個月）時 S.page 可能指向已經不存在的頁。
  const cur = pages[S.page] || pages[0];
  // 2026-09-08：書外面多包一層 .cover（深藍硬殼）。**書裡面一行都沒有動** ——
  // 書脊、針孔、guilloche、MRZ、入境章那組量出來的幾何全都在原地。
  // 理由見 index.html 的 .cover：Paul 選了「一本真的護照」那個方向，
  // 而這本最大的問題是形狀不是配色。
  return `<div class="cover"><div class="book">
    <div class="page turn">${pageBodyHTML(S, cur)}
      <div class="pageno">PAGE ${String(S.page + 1).padStart(2, "0")} / ${pages.length}</div>
    </div>
    <div class="nav">
      <button class="arrow" data-act="prev" ${S.page === 0 ? "disabled" : ""}>${T("nav.prev")}</button>
      <div class="dots">
        ${pages.map((p, i) => {
          const on = p.kind === "month" ? ` data-on="${dotOn(S, p.month)}"` : "";
          return `<button data-act="go" data-p="${i}"${on} aria-current="${S.page === i}" aria-label="${esc(p.label)}" title="${esc(p.label)}"></button>`;
        }).join("")}
      </div>
      <button class="arrow" data-act="next" ${S.page === pages.length - 1 ? "disabled" : ""}>${T("nav.next")}</button>
    </div>
  </div></div>`;
}

// 一頁的內容由 kind 決定。新增頁型只要在 pagesOf 加一種 kind、在這裡加一條分支。
function pageBodyHTML(S, page) {
  if (page.kind === "id") return idPageHTML(S);
  if (page.kind === "guide") return guidePageHTML();
  return monthPageHTML(S, page.month);
}

// total > 0 不可省（見下面 FULL 疊印那一行）：activities 空的時候 done === total
// 會是 0 === 0，一個章都沒蓋的人會被蓋一個「0 / 0 · FULL」。跟 dotOn 的
// acts.length > 0 是同一條理由 —— 沒有東西可以完成的時候，不算完成。
export function idPageHTML(S) {
  const p = S.profile;
  const [l1, l2] = mrz(p);
  const av = S.profile.avatar ? `<img src="${esc(S.profile.avatar)}" alt="">` : `<span>${T("id.upload")}</span>`;
  const done = stampCount(S);
  const total = S.activities.length;
  return `<div class="mhead">
      <div class="mnum">00</div>
      <div class="mzh">${T("id.title")}</div>
      <div class="mtheme"><b>BEYOND TAIWAN</b><span>Passport · ${new Date(p.issued).getFullYear()}</span></div>
    </div>
    <div class="idgrid">
      <!-- 2026-09-08：上傳搬到 /settings/。這裡保留那張照片（它是這一頁的一部分），
           但按下去是**過去換**，不是在這裡開檔案選擇器。
           搬走的理由：大頭照會出現在公開的團隊頁上，而「要不要公開」那個勾在設定頁 ——
           **設定的地方要跟後果的地方在同一個畫面上。** -->
      <a class="photo" href="../settings/" title="${esc(T("id.changeAvatar"))}">${av}</a>
      <div>
        <div class="fields">
          <div class="f"><i>${T("id.type")}</i><b>BT</b></div>
          <div class="f"><i>${T("id.code")}</i><b>TWN</b></div>
          <div class="f"><i>${T("id.no")}</i><b>${passportNo(p.id)}</b></div>
          <div class="f"><i>${T("id.issue")}</i><b>${esc(p.issued)}</b></div>
          <div class="f wide"><i>${T("id.name")}</i><b>${esc(p.name_zh)} · ${esc(p.name_en).toUpperCase()}</b></div>
          <div class="f wide"><i>${T("id.team")}</i><b>${esc(p.team)}</b></div>
        </div>
        ${p.motto ? `<div class="motto">「${esc(p.motto)}」</div>` : ""}
      </div>
    </div>
    ${total > 0 && done === total ? `<div class="overprint" style="position:static;display:inline-block;margin-top:22px;transform:rotate(-3deg)">${total} / ${total} · FULL</div>` : ""}
    <div class="mrz">${esc(l1)}<br>${esc(l2)}</div>
    <div class="row" style="margin-top:18px">
      <button class="btn ghost sm" data-act="edit">${T("id.edit")}</button>
      <button class="btn ghost sm" data-act="export">${T("id.export")}</button>
      <button class="btn ghost sm" data-act="import">${T("id.import")}</button>
      <button class="btn sm quiet" data-act="reset">${T("id.reset")}</button>
    </div>`;
}

function stampInner(act, st, extraClass) {
  const ink = act.category === "gather" ? "ink-fill" : "ink-navy";
  const rot = ((act.id.charCodeAt(2) * 7) % 11) - 5;   // 角度由 id 決定，固定不變（spec §7.1）
  return `<div class="stampwrap"><div class="tilt" style="transform:rotate(${rot}deg)">
    <div class="stamp ${ink}${extraClass ? " " + extraClass : ""}">
      <div class="s1">Beyond Taiwan</div>
      <div class="s2">${esc(act.title_en)}</div>
      <div class="s3">${esc(st.date).replace(/-/g, ".")}</div>
    </div>
  </div></div>`;
}

// tearing 為真時（S.tearing === 這一格的 id，撕掉這格的動畫正在播）：
// 章裂成左右兩半各自往下掉，不是直接消失（Task 7，spec §9.7）。
// 兩半是**同一份章渲染兩次**，各自套一個 clip-path（鋸齒裂口，兩個互補）
// 與一個方向相反的動畫，.tearwrap 用 grid 把兩半疊在同一格 ——
// 跟上面 .slot .flip 疊放正反面同一個手法（見 index.html 對應的註解）。
// reduce 開啟時 main.js 根本不會把 tearing 設起來，這個分支走不到。
export function stampHTML(act, st, animate, tearing) {
  if (tearing) {
    return `<div class="tearwrap">
      <div class="tearhalf l">${stampInner(act, st)}</div>
      <div class="tearhalf r">${stampInner(act, st)}</div>
    </div>`;
  }
  return stampInner(act, st, animate ? "land" : "");
}

// 入境章。spec §三 —— MONTH CLEARED 說的是「你完成了」，這個說的是「你到過那裡」。
//
// 這是新的視覺元件，是原規格 §3.4 的**第二個明確例外**（第一個是 2026-08-25 的
// 翻面卡），使用者 2026-08-26 授權。不沿用 .overprint 是因為 .overprint 還在
// 資料頁被 FULL 用，而它是一行文字、這個是四行的框 —— 改它會連帶改到 FULL。
// 但位置、斜角、filter:url(#bt-ink)、pointer-events 全部沿用 .overprint 的值，
// 視覺語彙不新增。
//
// 日期取三格 stamped_on 的**最大值**（spec §9.6）：使用者可以自己改日期，
// 而「插入順序」既沒有進前端也不是使用者看得懂的東西。
// class="estamp mNN" 的 mNN 只用來讓 CSS 挑色（見 index.html 的
// ESTAMP-PALETTE 區塊）——這裡不准出現任何色碼，色碼只住在那個區塊。
function entryStampHTML(dest, date, angle, month) {
  return `<div class="estamp m${String(month).padStart(2, "0")}" style="--rot:${angle}deg;transform:rotate(${angle}deg)">
    <span class="e1">IMMIGRATION</span>
    <span class="e2">${esc(dest.city)}</span>
    <span class="e3">${esc(dest.code)}</span>
    <span class="e4">${esc(date).replace(/-/g, ".")}</span>
  </div>`;
}

// theme_zh 現在放的是時間數字（07:00），theme_en 是空字串。
// 空的時候**不產生**那個 span。
// 這條規則跟版面無關：2026-08-22 實測 <span></span>、<span> </span>、
// <span>\n</span> 與完全不渲染的 .mtheme 高度都是 42.50，一模一樣 ——
// 空的 inline 元素不產生行框。理由是不要在 DOM 裡留一個永遠是空的元素，
// 下一個人看到會以為渲染壞了然後去「修」它。見 spec 2026-08-22 §5.2。
//
// 2026-08-26：months 的 theme_zh 也全部清空了（spec §二），所以整個 .mtheme
// 跟著不渲染。**這不是版面修正** —— 實測 1280px（dpr 2）三種情況下 .mhead
// 都是 71.27：有主題 42.50、空字串 0、完全不渲染。.mhead 是 flex row，
// 高度由 .mzh 決定，.mtheme 從來沒有參與過，而空的 <b> 是空的 inline 元素、
// 不產生行框。理由跟上面那段一樣：不要在 DOM 裡留一個永遠是空的元素，
// 下一個人看到會以為渲染壞了然後去「修」它。
//
// ── 以下這段講的是 full，跟上面的 .mtheme 無關 ──
// full 判斷「這個月是不是蓋滿了」。**acts.length > 0 不可省**：空集合讓
// .every() 無條件成立，這個 repo 已經被同一個 bug class 咬過三次——dotOn 的圓點
// （2026-08-22 修）、idPageHTML 的 FULL 疊印（2026-08-25 修）、以及這裡。
// 這一處還跟 dotOn 互相矛盾過：dotOn 先加了守衛，這裡沒加，於是同一個沒有
// 活動的月份，圓點說未蓋滿、頁面卻蓋著 MONTH CLEARED。
// 判斷「全部完成」的時候，先問「有沒有東西可以完成」。
export function monthPageHTML(S, m) {
  if (isCovered(m)) return coveredPageHTML(m);
  const acts = orderSlots(S.activities.filter(a => a.month === m.month));
  const full = acts.length > 0 && acts.every(a => S.stamps[a.id]);
  const dest = full ? visasOf(S)[m.month] : null;
  const dated = full ? acts.map(a => S.stamps[a.id].date).sort().slice(-1)[0] : "";
  const angle = angleOf((S.profile && S.profile.id) || "", m.month);
  const zh = monthName(m.month);
  return `${dest ? entryStampHTML(dest, dated, angle, m.month) : ""}
    <div class="mhead">
      <div class="mnum">${String(m.month).padStart(2, "0")}</div>
      <div class="mzh">${esc(zh)}</div>
      ${m.theme_zh ? `<div class="mtheme clock"><b>${esc(m.theme_zh)}</b>${m.theme_en ? `<span>${esc(m.theme_en)}</span>` : ""}</div>` : ""}
    </div>
    <div class="slots" data-n="${Math.min(acts.length, 6)}">${acts.map(a => slotHTML(S, a)).join("")}</div>`;
}

// 還沒揭曉的月份：只有月份的數字與名字，主題與格子都不給（那是驚喜的部分）。
export function coveredPageHTML(m) {
  return `<div class="mhead">
      <div class="mnum">${String(m.month).padStart(2, "0")}</div>
      <div class="mzh">${esc(monthName(m.month))}</div>
    </div>
    <div class="veil">
      <div class="seal">${T("veil.seal")}</div>
      <b>${T("veil.title")}</b>
      <span>${T("veil.note")}</span>
    </div>`;
}

// 07B 的回望（spec §7.3）。由 activities.callback_to 驅動，**不寫死 07B** ——
// 未來任何一格在資料庫設了 callback_to，打開時就自動有這個行為，一行程式都不用改。
//
// 兩句文案逐字抄自 spec §7.3（「你在九月寫的」／「你九月沒有寫這格」），改文案要先改 spec。
// 這裡刻意不用「先組一句再 replace 成另一句」的寫法：那種接龍看起來省事，
// 但只要有人動了其中一句的措辭，另一句就會靜靜地產出半句不通的中文，而且沒有東西會報錯。
//
// 日期取自 stamps 不是 entries —— entries 沒有日期欄位（spec §7.3 明說）。
export function callbackHTML(S, act) {
  if (!act.callback_to) return "";
  const src = S.activities.find(a => a.id === act.callback_to);
  // 來源那格可能被停用（boot 會濾掉 active === false），這時候講不出是哪個月，
  // 退成不提月份的說法。不能因此整塊不顯示：那個人的心得還在，還是該給他看。
  const when = src ? monthName(src.month) : "";
  const e = S.entries[act.callback_to];
  const st = S.stamps[act.callback_to];

  if (!e || !e.note) {
    // spec §7.3：沒寫過時照樣可作答，**不阻擋**。所以這裡只是一段說明，
    // 不是警告，也不會關掉下面的輸入框。
    const none = when ? T("cb.noneWhen", { when }) : T("cb.none");
    return `<div class="wnote" style="margin:0 0 16px">${esc(none)}${T("cb.noneTail")}</div>`;
  }
  const label = when ? T("cb.wroteWhen", { when }) : T("cb.wrote");
  return `<div class="wnote" style="margin:0 0 16px">
    <b>${esc(label)}</b>${st ? `　<span style="opacity:.7">${esc(st.date)}</span>` : ""}
    <div style="margin-top:6px;font-size:13px;opacity:.9">「${esc(e.note)}」</div>
  </div>`;
}

// 格子的時間照看的人自己電腦的時區印：「11/22（六）20:00」。tz 只給測試用。
export function whenText(iso, tz) {
  if (!iso) return "";
  const d = new Date(iso); if (isNaN(d)) return "";
  const o = { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false };
  if (tz) o.timeZone = tz;
  return new Intl.DateTimeFormat(lang() === "en" ? "en-US" : "zh-TW", o).format(d);
}
// 範例照片最多兩張：第一張、第二張，空的跳過。
export function exampleUrls(a) { return [a && a.example_url, a && a.example_url_2].filter(Boolean); }

// ── 格子（2026-10-28 改版，Paul 定的設計稿 ~/Anson/outputs/beyond-taiwan/website/web/2026-10-28-passport-redesign/）──
// 一格是一張卡：範例照片當封面（16:7，兩張就對開）→ 分類、標題 → 場次 → 說明 → 底下一個虛線圈「蓋在這裡」。
// 蓋過章之後**不再翻面**（Paul 2026-10-28 同意拿掉）：自己的照片換成封面、章蓋上去、心得前三行直接印在卡片上。
// 沒放照片的話，章就是主角，大大蓋在卡片中間。
//
// 整張卡是 data-act="open" 的 div（章是 <div>，不能放進按鈕裡），裡面的 .faceopen 是真的按鈕，
// 鍵盤 tab 得到、按 Enter 開得了。CATNAME 取不到就印空字串，不要在畫面上出現 undefined。

// 場次（2026-11-21 那支遷移檔的 activities.sessions）。還沒跑那支的話，用舊的 happens_at 當唯一一場。
export function sessionsOf(a) {
  const list = a && Array.isArray(a.sessions) && a.sessions.length ? a.sessions : (a && a.happens_at ? [a.happens_at] : []);
  return list.filter(x => x && !isNaN(new Date(x))).sort();
}
// 一場拆成日曆撕頁要的幾塊：日、月、星期、時間。照看的人自己的時區（tz 只給測試用）。
export function sessParts(iso, tz) {
  const d = new Date(iso), loc = lang() === "en" ? "en-US" : "zh-TW";
  const f = o => new Intl.DateTimeFormat(loc, tz ? { ...o, timeZone: tz } : o).format(d);
  return { day: f({ day: "numeric" }).replace(/\D/g, ""), mon: new Intl.DateTimeFormat("en-US", tz ? { month: "short", timeZone: tz } : { month: "short" }).format(d),
           wd: f({ weekday: "short" }), time: f({ hour: "2-digit", minute: "2-digit", hour12: false }) };
}
// 場次清單。過去的劃掉淡掉；好幾場的時候，最近要到的那一場標「下一場」。now 只給測試用。
export function sessionsHTML(a, opts) {
  const list = sessionsOf(a); if (!list.length) return "";
  const now = (opts && opts.now) || Date.now(), tz = opts && opts.tz;
  const next = list.find(x => new Date(x).getTime() > now);
  return `<span class="sess">${list.map((iso, i) => {
    const p = sessParts(iso, tz), past = new Date(iso).getTime() <= now;
    const n = list.length > 1 ? ` · ${esc(T("slot.sessN", { n: i + 1 }))}` : "";
    const cal = opts && opts.cal && !past ? `<a class="cal" href="${esc(sessionCalUrl(a, iso))}" target="_blank" rel="noopener">${esc(T("slot.addCal"))}</a>` : "";
    return `<span class="s${past ? " past" : ""}"><span class="d"><b>${esc(p.day)}</b><small>${esc(p.mon)}</small></span><span class="sw"><span class="t">${esc(p.time)}</span> <span class="w">${esc(p.wd)}${n}</span></span>${
      list.length > 1 && iso === next ? `<span class="tag">${esc(T("slot.next"))}</span>` : ""}${cal}</span>`;
  }).join("")}</span>`;
}
// 一場加進 Google 日曆：預設一小時（格子只有開始時間）。跟首頁會議那顆同一種連結。
const calStamp = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
export function sessionCalUrl(a, iso) {
  const s = new Date(iso), e = new Date(s.getTime() + 3600000);
  const title = a.title_en && a.title_zh !== a.title_en ? `${a.title_zh} ${a.title_en}` : (a.title_zh || "BT");
  const p = ["action=TEMPLATE", "text=" + encodeURIComponent("BT · " + title), "dates=" + calStamp(s) + "/" + calStamp(e)];
  if (a.description) p.push("details=" + encodeURIComponent(a.description));
  return "https://calendar.google.com/calendar/render?" + p.join("&");
}
// 範例照片放大（按了「看範例」）：畫面中間一張大圖，兩張就並排；點背景或 × 關掉。
export function exampleLightboxHTML(a) {
  const urls = exampleUrls(a); if (!urls.length) return "";
  return `<div class="lightbox" role="dialog" aria-modal="true" aria-label="${esc(T("slot.example"))}" data-act="lb-close">
    <div class="lb-inner${urls.length > 1 ? " two" : ""}">
      <div class="lb-head"><span class="lbl">${esc(T("slot.example"))}</span><b>${esc(a.title_zh)}</b><button type="button" class="lb-x" data-act="lb-close" aria-label="${esc(T("common.close"))}">×</button></div>
      <div class="lb-imgs">${urls.map(u => `<img src="${esc(u)}" alt="">`).join("")}</div>
      ${a.description ? `<p class="lb-desc">${esc(a.description)}</p>` : ""}
    </div>
  </div>`;
}
function headHTML(a) {
  return `<span class="tagrow"><span class="cat">${esc(CATNAME[a.category] ? T(CATNAME[a.category]) : "")}</span><span class="aid">${esc(a.id)}</span></span>
        <span class="ttl">${esc(a.title_zh)}</span><span class="en">${esc(a.title_en)}</span>`;
}
export function slotHTML(S, a) {
  const st = S.stamps[a.id];
  const entry = S.entries[a.id] || {};
  const anim = st && S.justStamped === a.id;
  if (anim) S.justStamped = null;
  // 撕掉這格的動畫：S.tearing 要撐過好幾次 render()，這裡只讀不消耗（見 main.js 的 doUnstamp）。
  const tearing = !!st && S.tearing === a.id;
  const cat = SLOT_ORDER.includes(a.category) ? ` c-${a.category}` : "";
  if (!st) {
    // 範例照片（2026-10-29 Paul：「封面太大很難看」）：卡片維持原本大小，只放一顆醒目的「看範例」，
    // 按了照片跳到畫面中間放大（main.js 的 showExample）。按鈕不能放進 .faceopen 裡（按鈕不能巢狀）。
    const ex = exampleUrls(a).length ? `<div class="exrow"><button type="button" class="exbtn" data-act="example" data-id="${a.id}">${esc(T("slot.seeExample"))}</button></div>` : "";
    return `<div class="slot${cat}" data-act="open" data-id="${a.id}" data-done="0">
    <button class="faceopen" data-act="open" data-id="${a.id}">
      <span class="body">${headHTML(a)}${sessionsHTML(a)}<span class="hint">${esc(a.description)}</span></span>
    </button>
    ${ex}
    <div class="foot"><span class="spot">${esc(T("slot.spot"))}</span><span class="cta">${T("slot.cta")}<small>${esc(T("slot.open"))}</small></span></div>
  </div>`;
  }
  const photo = entry.photo ? [entry.photo] : [];
  const note = entry.note ? `<span class="note">${esc(entry.note)}</span>` : "";
  const done = `<span class="doneline">${esc(T("slot.done"))} <b>${esc(String(st.date).replace(/-/g, "."))}</b></span>`;
  if (!photo.length) {
    return `<div class="slot done nophoto${cat}" data-act="open" data-id="${a.id}" data-done="1">
    <button class="faceopen" data-act="open" data-id="${a.id}"><span class="body">${headHTML(a)}</span></button>
    <div class="hero">${stampHTML(a, st, anim, tearing)}</div>
    ${note}<div class="foot">${done}</div>
  </div>`;
  }
  // 有放照片：章照樣大大蓋在中間，照片是旁邊一張小小的拍立得（2026-10-29 Paul：封面太大很難看）。
  return `<div class="slot done withphoto${cat}" data-act="open" data-id="${a.id}" data-done="1">
    <button class="faceopen" data-act="open" data-id="${a.id}"><span class="body">${headHTML(a)}</span></button>
    <div class="hero">${stampHTML(a, st, anim, tearing)}<img class="polaroid" src="${esc(photo[0])}" alt="${esc(T("slot.mine"))}" loading="lazy"></div>
    ${note}<div class="foot">${done}</div>
  </div>`;
}

// ┌──────────────────────────────────────────────────────────────────────────┐
// │ 三張卡的文案。**兩處共用這一份**：第一次核發護照後的引導頁（introHTML）  │
// │ 與書裡固定的說明頁（guidePageHTML）。改文案只改這裡，兩邊永遠不會        │
// │ 講不一樣的話。                                                            │
// │                                                                          │
// │ .ttl 放的是 CATEGORY[c].define（那三句定義），不是分類短名 ——            │
// │ 分類短名已經在 .cat 那一格出現過一次，再放一次 .ttl 會讓「聚會」在同一   │
// │ 張卡上出現兩次。2026-08-23 使用者看過對照圖後的決定。                    │
// │                                                                          │
// │ .hint 印的是 CATEGORY[c].body，2026-08-23 使用者親手寫的三段文案，       │
// │ 逐字收在 CATEGORY 裡。**這裡沒有預設字串**：少一個分類的 body 不會讓     │
// │ 渲染失敗，esc(undefined) 只會變成空字串，靜靜地印一行空白給幹部看 ——     │
// │ 真正擋住它的是 test/ui-pages.test.mjs 那條檢查每個分類都有非空文案的     │
// │ 測試，不是靠渲染失敗。                                                   │
// └──────────────────────────────────────────────────────────────────────────┘
// 順序直接用 SLOT_ORDER 產生，不在這裡再寫死一次三個 category ——
// 那會變成第二個順序的真相來源，而兩個真相來源遲早會不一致。
// 卡片是 <div class="slot"> 不是 <button>：它不可點，沒有蓋章入口。
export function guideCardsHTML() {
  return `<div class="slots guide">${SLOT_ORDER.map(c => {
    const g = CATEGORY[c];
    if (!g) return "";
    return `<div class="slot">
      <span class="cat">${esc(T(g.label))}</span>
      <span class="ttl">${esc(g.define)}</span>
      <span class="hint">${esc(g.body)}</span>
    </div>`;
  }).join("")}</div>`;
}

// 書裡固定的說明頁。位置在資料頁之後、九月之前（見 pagesOf）。
//
// 沒有 .mnum：那一頁不是月份，本來就不該有月份數字，而且 00 已經給了資料頁，
// 硬塞一個符號進去只會讓人多看一眼想「這是第幾頁」。少了左邊的數字，
// .mhead 的重心會偏，所以改用 .mhead.solo 把標題推到數字那一級的大小來補
// （CSS 在 index.html 的 .mhead.solo .mzh，52px 跟月份頁「09 九月」的
// 視覺重量對得上）。2026-08-23 使用者看過對照圖後的決定。
export function guidePageHTML() {
  return `<div class="mhead solo">
      <div class="mzh">${T("guide.title")}</div>
    </div>
    ${guideCardsHTML()}`;
}

// 第一次核發護照之後擋一次的引導頁。看完就進護照，之後不再出現
// （記在 passports.intro_seen）。內容跟書裡的說明頁是同一份卡（guideCardsHTML）。
//
// 沿用 .card，只用 inline style 放寬 max-width —— .card 預設 560px 放不下三欄，
// 那是尺寸不是新元件，仍符合原規格 §3.4。
export function introHTML() {
  return `<div class="card" style="max-width:940px">
    <img src="../shared/logo.png" alt="Beyond Taiwan" style="height:30px;display:block;margin-bottom:18px">
    <h2>${T("guide.title")}</h2>
    <div class="sub">${T("intro.sub")}</div>
    ${guideCardsHTML()}
    <div class="row" style="margin-top:22px">
      <button class="btn" data-act="intro-done">${T("intro.start")}</button>
    </div>
  </div>`;
}

// 一個人在畫面上要顯示的兩個名字（2026-09-10）。
// Paul：「上面都是中文名不知道是誰」。幹部分布七個國家，很多人平常只用英文名
// 互相稱呼；牆上只有中文名的話，看的人認不出那是誰。
//
// **同一份規則在 availability/src/data.js 與 admin/src/ui.js 也各有一份**
// （資料夾之間不互相 import，跟每個資料夾各有一份 esc() 同一條規矩）。
// 三份漂移的表現是「同一個人在三個地方顯示的名字不一樣」，不會報錯。
// test/names.test.mjs 拿同一張輸入表逐項比對三份。
export function namesOf(p) {
  const zh = String(p.name_zh || "").trim();
  const en = String(p.name_en || "").trim();
  return {
    name: zh || en || T("common.noName"),
    // 兩欄填了同一個字的人不重複顯示；只有一個名字的人也沒有第二個。
    alt: zh && en && zh !== en ? en : "",
  };
}

// 一行放得下的地方才用這個（牆上一人一格、動態一人一行，都放得下）。
function nameHTML(p) {
  const n = namesOf(p);
  return esc(n.name) + (n.alt ? `<span class="alt">${esc(n.alt)}</span>` : "");
}

export function wallHTML(S) {
  if (S.wallLoading) return `<div class="wall"><div class="empty">${T("wall.loading")}</div></div>`;
  // 讀失敗要說出來，而且要留一個按得到的重新整理鍵。少了這一段的話，main.js 的
  // loadWall() 一旦拋錯，畫面會永遠停在上面那句「正在讀取全體進度…」——
  // 那看起來像網路很慢，學生會一直等，不會知道該按什麼。
  if (S.wallError) return `<div class="wall">
    <h3>${T("wall.title")}</h3>
    <div class="empty">${T("wall.error")}</div>
    <div class="row" style="margin-top:20px"><button class="btn ghost sm" data-act="refresh">${T("wall.refresh")}</button></div>
  </div>`;
  const total = S.activities.length;
  // 只算看得到的格子：藏起來的月份蓋過的章留在資料庫，但不算進「N / 總數」，不然會超過總數。
  const shown = new Set(S.activities.map(a => a.id));
  const people = (S.wall || []).map(p => {
    const st = (p.stamps || []).filter(s => shown.has(s.act_id));
    return Object.assign({}, p, { stamps: st, count: st.length });
  })
    .sort((a, b) => b.count - a.count);
  const feed = [];
  people.forEach(p => (p.stamps || []).forEach(s => feed.push({ who: p, id: s.act_id, d: s.stamped_on })));
  feed.sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);

  return `<div class="wall">
    <h3>${T("wall.title")}</h3>
    <div class="wnote">${T("wall.note")}</div>
    ${people.length === 0 ? `<div class="empty">${T("wall.empty")}</div>` :
      `<div class="people">${people.map(p => {
        const on = new Set((p.stamps || []).map(s => s.act_id));
        // 大頭照只用既有的 .person 樣式加一段 inline 的圓形裁切，不新增 class（spec §3.4）。
        // 邊框用的是允許的三個底色之一 rgba(16,42,134,…)，見 check.sh 的 §11-14。
        const av = p.avatar
          ? `<img src="${esc(p.avatar)}" alt="" style="width:34px;height:34px;border-radius:50%;object-fit:cover;float:right;border:1px solid rgba(16,42,134,.2)">`
          : "";
        return `<div class="person">
          ${av}
          <b>${nameHTML(p)}</b>
          <span class="team">${esc(p.team || "")}</span>
          <div class="track">${S.months.filter(m => !isCovered(m)).map(m => {
            const acts = S.activities.filter(a => a.month === m.month);
            const got = acts.filter(a => on.has(a.id)).length;
            const op = got === 0 ? 1 : (0.34 + 0.66 * got / acts.length);
            const zh = monthName(m.month);
            return `<i data-on="${got > 0 ? 1 : 0}" style="opacity:${op.toFixed(2)}" title="${esc(zh)} ${got}/${acts.length}"></i>`;
          }).join("")}</div>
          <div class="cnt">${p.count || 0} / ${total}</div>
        </div>`;
      }).join("")}</div>`}
    ${feed.length ? `<div class="feed"><h3>${T("wall.recent")}</h3>
      ${feed.slice(0, 20).map(f => {
        const a = S.activities.find(x => x.id === f.id);
        return `<div class="fitem"><time>${esc(f.d)}</time><span>${T("wall.stamped", { who: nameHTML(f.who), what: a ? esc(a.title_zh) : esc(f.id) })}</span></div>`;
      }).join("")}</div>` : ""}
    <div class="row" style="margin-top:20px"><button class="btn ghost sm" data-act="refresh">${T("wall.refresh")}</button></div>
  </div>`;
}

// user 有值時多一顆登出。這個畫面沒有 barHTML，沒有這顆的話，註冊完但還沒填資料的人
// 在這裡是走不掉的 —— 唯一的登出鍵在他還看不到的那條 bar 上。
// DB 連不上時的畫面（spec §8.1）。**這一頁存在的唯一理由是「不得空白」**。
//
// 文案逐字照 spec §8.1，一個字都不要改，也不要加上任何人的名字或私人聯絡方式
// （spec §11-20 全站規則）。
//
// 它說的是「休眠中」，但實際上任何讀取失敗都會走到這裡 —— 真的休眠、網路斷掉、
// 政策改壞了，畫面上都是同一句。這是刻意的：對學生來說下一步都一樣（寄信給組織），
// 分辨原因是維護者的事，所以原始錯誤留在 console（見 main.js 的 boot）。
export function downHTML() {
  return `<div class="card">
    <img src="../shared/logo.png" alt="Beyond Taiwan" style="height:30px;display:block;margin-bottom:18px">
    <h2>${T("down.title")}</h2>
    <div class="wnote" style="margin:16px 0 0">
      ${T("down.lede")}
    </div>
    <div class="row" style="margin-top:18px"><button class="btn ghost" data-act="retry">${T("common.retry")}</button></div>
  </div>`;
}

// 2026-11-06 自動儲存：這張表單有兩種時候。
//   - 第一次領護照（p.id 還沒有）、或清除護照之後名字空著：留「核發護照 / 儲存」那顆鈕，
//     因為按下去畫面會整個換掉（boot() 重讀、進到護照那一頁），那種動作不走自動存。
//   - 已經有護照、有名字，從資料頁按「編輯資料」進來：每一格改了就存（data-autosave="issue"），
//     鈕換成小字「改了就存」，旁邊留一顆「回到護照」。
export function setupHTML(p, user) {
  p = p || {};
  const editing = !!p.id && !!(p.name_zh || p.name_en);
  return `<div class="card">
    <img src="../shared/logo.png" alt="Beyond Taiwan" style="height:30px;display:block;margin-bottom:18px">
    <h2>${p.id ? T("setup.edit") : T("setup.apply")}</h2>
    <div class="sub">${p.id ? T("setup.editSub") : T("setup.applySub")}</div>
    <div${editing ? ` data-autosave="issue" data-id="${esc(p.id)}"` : ""}>
    <label><i>${T("setup.nameZh")}</i><input id="fz" name="name_zh" value="${esc(p.name_zh || "")}" placeholder="王小明" maxlength="20"></label>
    <label><i>${T("setup.nameEn")}</i><input id="fe" name="name_en" value="${esc(p.name_en || "")}" placeholder="Ming Wang" maxlength="30"></label>
    <!-- ⚠ **本來就存在、但不在 TEAMS 裡的值要原樣留著當一個選項，而且是選起來的。**
         2026-09-10 起一個人可以在好幾個 team（存成「A Team, B Team」這種逗號字串，
         在 /settings/ 用勾的）。這個 select 只選得了一個，
         少了下面那個 extra，那種人一按儲存就會被悄悄改成清單的第一個 ——
         而他不會發現，因為畫面上顯示的本來就是那一個。
         **這一頁刻意不做複選**：要選好幾個到設定頁，那裡才是改資料的地方。 -->
    <label><i>${T("setup.team")}</i><select id="ft" name="team">${
      TEAMS.map(t => `<option ${p.team === t ? "selected" : ""}>${t}</option>`).join("")
    }${p.team && !TEAMS.includes(p.team)
      ? `<option selected>${esc(p.team)}</option>` : ""}</select>
      <span class="fnote">${T("setup.teamNote")}</span></label>
    <label><i>${T("setup.motto")}</i><textarea id="fm" name="motto" maxlength="60" placeholder="${esc(T("setup.mottoPh"))}">${esc(p.motto || "")}</textarea></label>
    </div>
    <div class="wnote" style="margin:0 0 16px">${T("setup.note")}</div>
    <div class="row">
      ${editing
        ? `${autosaveHint("issue")}<button class="btn ghost" data-act="cancel">${T("setup.done")}</button>`
        : `<button class="btn" data-act="issue">${p.id ? T("common.save") : T("setup.issue")}</button>
      ${p.id ? `<button class="btn ghost" data-act="cancel">${T("common.cancel")}</button>` : ""}`}
      <!-- 沒有名字 = 這個人現在**到不了資料頁**，而匯入還原的另一顆按鈕就在資料頁上。
           不放這一顆的話，spec §11-10 的「匯出 → 清除護照 → 匯入還原」根本走不完：
           清完之後畫面就停在這一頁，只有「核發護照」跟「登出」，備份檔沒有地方可以餵進去。
           spec §7.4 的跨帳號還原也一樣卡住 —— 剛註冊完的帳號同樣停在這一頁。
           （2026-08-17 實測確認過這個死路，不是推測。）

           判斷條件是「有沒有名字」而不是「有沒有 p.id」：清除護照之後那一列還在
           （clearAll 只把欄位設成 null，不刪列），所以重整一次 p.id 就會有值，
           用 p.id 判斷的話這顆按鈕會在重整後消失，死路又回來了。
           從資料頁按「編輯資料」進來的人一定有名字，所以那條路上不會多出這顆。 -->
      ${(p.name_zh || p.name_en) ? "" : `<button class="btn ghost sm" data-act="import">${T("id.import")}</button>`}
      ${user ? `<button class="btn ghost sm" data-act="signout" style="margin-left:auto">${T("common.signout")}</button>` : ""}
    </div>
  </div>`;
}

// ── 自動儲存（2026-11-06，Paul：「希望每一格都像 Workspaces 那一頁一樣，改了就存」）。四份一模一樣（測試逐字比對）。 ──
// 規矩：打字的欄位（text、textarea）停 800 毫秒或離開欄位就存；選的（select、checkbox、radio、date）改了馬上存。
// 存的時候左下角照樣是 toast（存好了／存不起來），欄位旁邊多一個小字「存檔中…／存好了」。
// 存失敗**不重畫**，剛打的字留在格子裡，再改一下就會再存一次。
// 還留著按鈕的只有會「送出去、丟東西、花錢」的動作：上架與下架、標成可以用、移出成員、結束這一屆、刪掉、寄邀請、排會議、上傳。
//
// 怎麼接（每一個表單三步）：
//   1. ui.js：表單的容器加 data-autosave="<act>"（加 data-id 之類的辨識），欄位要有 name；拿掉「存起來」那顆鈕，
//      放 <span class="autosave" data-for="<act>"></span>（autosaveHint()）。平常是空的（2026-12-06 Paul：「remove all saves as you change it」），存的時候才有字。
//   2. main.js：boot 時 UI.bindAutosave(root(), onAutosave) 一次；onAutosave(act, box, field) 讀 UI.formValues(box) 去存。
//   3. 存的時候 UI.autosaveState(box, "saving") → 成功 "saved" 加 toast → 失敗 "failed" 加錯誤 toast，**不 render()**。
export function debounce(fn, ms) {
  let t = null;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); };
  d.flush = (...a) => { clearTimeout(t); t = null; fn(...a); };
  d.cancel = () => { clearTimeout(t); t = null; };
  return d;
}
export const AUTOSAVE_MS = 800;
// 打字的欄位（2026-10-28 Paul：「我要打完一句才存，現在是邊打邊存」）：離開那一格就存，或停手 4 秒才存。
// 勾選、選單這種按了就算數的還是馬上存（flush）。
export const TYPED_MS = 4000;
// 這一格要怎麼存："now"（選的）、"typed"（打字的）、null（不在 data-autosave 容器裡、或標了 data-noauto）。
export function saveMode(el) {
  if (!el || !el.closest || !el.closest("[data-autosave]")) return null;
  if (el.dataset && el.dataset.noauto) return null;
  const tag = String(el.tagName || "").toUpperCase(), type = String(el.type || "").toLowerCase();
  if (tag === "SELECT") return "now";
  if (tag === "TEXTAREA") return "typed";
  if (tag !== "INPUT") return null;
  if (["checkbox", "radio", "date", "time", "datetime-local", "month", "week", "color", "range", "number"].includes(type)) return "now";
  if (["button", "submit", "file", "hidden", "reset", "image"].includes(type)) return null;
  return "typed";
}
// 記每一格最後存成功的值，一樣就不再送一次（離開欄位又停 800 毫秒會觸發兩次）。
export function dirtyTracker() {
  const last = new Map();
  return {
    changed: (key, value) => !last.has(key) || last.get(key) !== value,
    mark: (key, value) => { last.set(key, value); },
    forget: key => { last.delete(key); },
  };
}
// 容器裡每一格讀成 { name: value }：文字去頭尾空白、checkbox 是布林、radio 取選到的、沒有 name 的不讀。
export function formValues(box) {
  const out = {};
  for (const f of box.querySelectorAll("input, select, textarea")) {
    const name = f.name || (f.dataset && f.dataset.name) || "";
    if (!name) continue;
    const type = String(f.type || "").toLowerCase();
    if (type === "checkbox") out[name] = !!f.checked;
    else if (type === "radio") { if (f.checked) out[name] = f.value; else if (!(name in out)) out[name] = out[name]; }
    else out[name] = typeof f.value === "string" ? f.value.trim() : f.value;
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}
export function autosaveHint(act, extra) { return `<span class="autosave" data-for="${esc(act)}"${extra ? ` ${extra}` : ""}></span>`; }
// 欄位旁邊那個小字：saving → 「存檔中…」、saved → 「存好了」（兩秒後清空）、failed → 「沒存進去…」。
export function autosaveState(box, state) {
  if (!box || !box.querySelector) return;
  const el = box.querySelector(".autosave");
  if (!el) return;
  clearTimeout(el._t);
  el.classList.remove("saving", "saved", "failed");
  if (state === "saving") { el.classList.add("saving"); el.textContent = T("auto.saving"); }
  else if (state === "saved") { el.classList.add("saved"); el.textContent = T("auto.saved"); el._t = setTimeout(() => { el.classList.remove("saved"); el.textContent = ""; }, 2000); }
  else if (state === "failed") { el.classList.add("failed"); el.textContent = T("auto.failed"); }
  else el.textContent = "";
}
// 掛一次在 #bt-root 上（它不會被換掉，裡面的 innerHTML 才會）。onSave(act, box, field) 回 Promise。
// 同一個容器一次只跑一個存檔；跑的時候又改了，跑完再存一次（不丟掉後面那一次改動）。
export function bindAutosave(root, onSave) {
  if (!root || typeof document === "undefined" || root.dataset.autosave === "1") return;
  root.dataset.autosave = "1";
  // waiting：打了字、還在等那 4 秒的那一格。again：存的途中又改了的格子，跑完照順序一格一格補存。
  const timers = new Map(), running = new Map(), again = new Map(), waiting = new Map();
  const run = async (box, field) => {
    if (waiting.get(box) === field) waiting.delete(box);
    const act = box.dataset.autosave;
    if (running.get(box)) { const q = again.get(box) || []; if (!q.includes(field)) q.push(field); again.set(box, q); return; }
    running.set(box, true);
    try { await onSave(act, box, field); }
    finally {
      running.delete(box);
      const q = again.get(box);
      if (q && q.length) { const f = q.shift(); if (!q.length) again.delete(box); run(box, f); }
    }
  };
  const schedule = (field, now) => {
    const box = field.closest("[data-autosave]");
    if (!box || box === root) return;   // 不在任何存檔框裡（例如找名字的搜尋框）就不存；root 自己也掛著 data-autosave="1"
    let d = timers.get(box);
    if (!d) { d = debounce(f => run(box, f), TYPED_MS); timers.set(box, d); }
    if (!now) { waiting.set(box, field); d(field); return; }
    // 2026-10-28：同一個框裡另一格打的字還在等 4 秒，這時候選了下拉，先把打的那一格存掉，不然那幾個字會被下拉蓋過去。
    const w = waiting.get(box);
    if (w && w !== field) { waiting.delete(box); d.flush(w); run(box, field); }
    else d.flush(field);
  };
  // 打的字還在等、或還在存，人就要離開這一頁（點側欄去別頁、關分頁）：先送出去，再讓瀏覽器問一句「確定要離開嗎」。
  const flushAll = () => { for (const [box, f] of [...waiting]) { waiting.delete(box); const d = timers.get(box); if (d) d.flush(f); } };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushAll(); });
  window.addEventListener("beforeunload", e => {
    const busy = waiting.size > 0 || running.size > 0;
    flushAll();
    if (busy) { e.preventDefault(); e.returnValue = ""; }
  });
  root.addEventListener("input", e => { const m = saveMode(e.target); if (m === "typed") schedule(e.target, false); });
  root.addEventListener("change", e => { const m = saveMode(e.target); if (m === "now") schedule(e.target, true); else if (m === "typed") schedule(e.target, true); });
  root.addEventListener("focusout", e => { const m = saveMode(e.target); if (m === "typed") { const box = e.target.closest("[data-autosave]"); const d = timers.get(box); if (d && waiting.get(box) === e.target) { waiting.delete(box); d.flush(e.target); } } });
}
