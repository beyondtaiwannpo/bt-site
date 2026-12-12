// /team/ 上那幾張臉。**esc 是自己的一份**（資料夾之間不互相依賴）。
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 六個 team 的顯示順序。**這是唯一一份順序**，畫面照這個排。
// 名單裡出現的、不在這裡面的 team 排在後面，照字母序；沒填 team 的排最後。
// 不在這裡硬性驗證誰是合法的 team —— profiles.team 是自由文字，
// 擋掉打錯字的人等於讓他整個人從頁面上消失，那比分錯組還糟。
export const TEAM_ORDER = ["Sponsorship", "Curriculum", "Internship", "Mentorship", "Marketing", "CR"];

// 每個 team 的中英文小標。查不到就直接用他填的字。
const TEAM_SUB = {
  Sponsorship: ["贊助與合作", "Partnerships and funding"],
  Curriculum:  ["活動內容", "Programme content"],
  Internship:  ["實習", "Internships"],
  Mentorship:  ["導生配對", "Mentor matching"],
  Marketing:   ["對外的內容與視覺", "Content and design"],
  CR:          ["校園關係", "Campus relations"],
};

// profiles.team 是自由文字，同一個 team 會有人填「Curriculum」、
// 有人填「Curriculum Team」、有人填「curriculum team」。
// **收斂在這裡做一次**，不然畫面上會出現三個只差一個字的分組，
// 而那看起來像資料壞掉，不像有人打字不一樣。
// profiles.team 存的是一串用逗號隔開的 team 名字（2026-09-10，一個人可以在好幾個）。
// **同一份規則在 settings/src/ui.js 與另外兩個資料夾也各有一份**
// （資料夾之間不互相 import）。test/teams.test.mjs 拿同一張輸入表比對三份。
// 全形逗號與頓號也吃：那是中文輸入法打出來的，而使用者不會知道差別。
export function parseTeams(raw) {
  const out = [];
  for (const part of String(raw || "").split(/[,、;；]/)) {
    const t = part.trim().replace(/\s+/g, " ");
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

// 有些 team 在 profiles 裡存的是全名，而這一頁的清單上用的是縮寫。
// 「Community Relations Team」→「CR」目前是唯一一組。
// ⚠ **用別名表，不要去把兩邊改成同一個字。** 改名的話，
// 已經填了舊名字的人會整組掉到最後面那個「還有這些人」裡，
// 而且不會報錯 —— 頁面照樣畫得出來，只是他們被分到別的地方去了。
const TEAM_ALIAS = { "community relations": "CR" };

export function teamKey(raw) {
  const s = String(raw || "").trim().replace(/\s+/g, " ");
  if (!s) return "";
  const bare = s.replace(/\s*teams?$/i, "").trim();
  const alias = TEAM_ALIAS[bare.toLowerCase()];
  if (alias) return alias;
  const hit = TEAM_ORDER.find(t => t.toLowerCase() === bare.toLowerCase());
  return hit || bare;
}

// 把資料庫那幾欄收斂成畫面要的形狀。**收斂只做這一次。**
//
// cut：這張照片是不是去背照（背景透明）。
// **判斷方式是圖檔格式，不是檔名。** 設定頁上傳的時候會看有沒有透明像素：
// 有就存成 webp/png（留住透明），沒有就存成 jpeg（比較小）。
// 所以「不是 jpeg」就等於「這是一張去背照」——
// 不用多開一個資料庫欄位，也不用要求誰記得去勾一個框。
// 見 profile/src/photo.js 的 compress()。
// 組內順序（2026-10-28）：職位開頭是 Director 的排最前、Adviser 其次、其他照名字。Co-President 與 Senior Adviser 沒有 team，不在組裡。
export function rankWeight(title) {
  const t = String(title || "").trim().toLowerCase();
  if (t.startsWith("director")) return 0;
  if (t.startsWith("adviser")) return 1;
  return 2;
}
// 整個組織的職位（Paul 2026-10-24）：職位本身就是「Co-President」或「Senior Adviser」（沒有逗號接 team）。
// public_team() 對沒有 team 的職位會退回那個人標籤上的 team，所以這裡不看 row.team，看職位開頭那個字。
// 2026-11-24：Founder 也算（Paul：Leadership 那一張要有 founders）。資料庫現在沒有 Founder 這個職位，
// 哪天加了、那個人也同意公開，他就會自己出現在那一張，不用改這裡。
export function isLeadership(title_en) {
  return leadRank(title_en) < 9;
}
// Leadership 那一張裡誰排前面：Founder、Co-President、Senior Adviser。不是這三種回 9。
export function leadRank(title) {
  const t = String(title || "").trim().toLowerCase().replace(/\s*·.*$/, "");
  if (t === "founder" || t === "co-founder") return 0;
  if (t === "co-president" || t === "president") return 1;
  if (t === "senior adviser") return 2;
  return 9;
}
// 創辦人（2026-11-24，supabase/migrations/2027-01-04-founders.sql）：創辦人不是一屆一屆的職位，是另一張表，
// public_founders() 只回 Co-President 標了、本人也同意了的人（id、名字、大頭照）。這裡把他們併進名單：
//   這一屆已經是 Co-President 或 Senior Adviser 的 → 同一張卡，頭銜前面加 Founder（不要同一個人兩張卡）
//   其他人（已經離開的、或這一屆在某個 team 的）  → Leadership 多一張卡，頭銜就是 Founder
// 他在某個 team 的那一張卡不動：那一張回答的是「這個 team 有誰」。
export function withFounders(people, rows) {
  const out = (people || []).slice(), seen = new Set();
  for (const r of rows || []) {
    if (!r || !r.id || seen.has(r.id)) continue;
    seen.add(r.id);
    const i = out.findIndex(p => p.id === r.id && p.lead);
    if (i >= 0) out[i] = { ...out[i], title: out[i].title ? `Founder · ${out[i].title}` : "Founder" };
    else { const f = toPerson({ ...r, team: "", title_en: "Founder", title_zh: "創辦人", term: "" }); if (f.name) out.push(f); }
  }
  return out;
}
// President 還是 Co-President（Paul 2026-11-28：「if they're just one president, they're not going to be co-president.
// It's when there are multiple president at the same term」）：一屆的名單算一次，只有一位就印 President，兩位以上印 Co-President。
// 職位存的字可能是 President 或 Co-President（2027-01-28 以前存的是 Co-President），這裡只換頭銜裡那一段，Founder 與屆別不動。
const PRES_SEG = /^(co-)?president$/i;
const isPresTitle = p => String(p && p.title || "").split("·").some(s => PRES_SEG.test(s.trim()));
export const presidentCount = people => new Set((people || []).filter(isPresTitle).map(p => p.id || p.name)).size;
export function presidentTitles(people) {
  const word = presidentCount(people) > 1 ? "Co-President" : "President";
  return (people || []).map(p => isPresTitle(p)
    ? { ...p, title: String(p.title).split("·").map(s => PRES_SEG.test(s.trim()) ? s.replace(/(co-)?president/i, word) : s).join("·") } : p);
}
// Leadership 那一塊的標題：只寫名單上真的有的那幾種，不寫沒有人的職位。President 只有一位就是單數。
const LEAD_WORD = [["創辦人", "Founders"], ["Co-President", "Co-Presidents"], ["Senior Adviser", "Senior Advisers"]];
export function leadHeading(people, lang) {
  // 「Founder · Co-President · 2026-27」這種頭銜兩種都算：每一段各看一次。
  const ranks = new Set((people || []).flatMap(p => String(p.title || "").split("·").map(leadRank)));
  const word = r => r === 1 && presidentCount(people) === 1 ? ["President", "President"] : LEAD_WORD[r];
  const en = lang === "en", has = [0, 1, 2].filter(r => ranks.has(r)).map(r => word(r)[en ? 1 : 0]);
  if (!has.length) return "";
  if (has.length === 1) return has[0];
  return en ? has.slice(0, -1).join(", ") + " and " + has[has.length - 1] : has.slice(0, -1).join("、") + " 與 " + has[has.length - 1];
}
export const LEAD_KEY = "__lead";
export function toPerson(row) {
  const avatar = row.avatar || "";
  return {
    // 帳號的 id。只用來認「這位創辦人是不是也在名單上」（withFounders），不印在畫面上。
    id: row.id || "",
    lead: isLeadership(row.title_en || row.title_zh || row.public_title),
    zh: row.name_zh || "",
    en: row.name_en || "",
    // 2026-10-24 Paul：對外頁面不放中文。首字與大字都先用英文名，沒有英文名才退回中文。
    name: row.name_en || row.name_zh || "",
    // 一個人可以在好幾個 team，所以這裡是一個陣列。
    // 兩個 team 收斂完撞在一起（例如「CR」與「Community Relations Team」）
    // 只留一個 —— 不然那個人會在同一組裡出現兩次。
    // 2026-10-26 起 public_team() 一筆職位一列，每一列只有一個 team、各帶自己的頭銜：
    // 兼兩個 team 的人會以兩列進來，byTeam() 把他放進兩組，各印那一組的職位。
    teams: [...new Set(parseTeams(row.team).map(teamKey))],
    // 2026-10-24 起頭銜是「這一屆的職位 · 屆別」（public_team() 回 title_en / title_zh / term）；
    // 舊的 public_title 欄位搬進職位之後就拿掉了，這裡留一個退路給還沒跑遷移檔的資料庫。
    title: row.title_en || row.title_zh ? `${row.title_en || row.title_zh}${row.term ? ` · ${row.term}` : ""}` : (row.public_title || ""),
    avatar,
    // 去背圖（PNG）靠上對齊，一般照片（JPEG）對在臉的高度。2026-12-09 起照片也可能是名單裡的那一張（一條 https 網址，後台傳的都是 .jpg），那也是一般照片。
    cut: !!avatar && !/^data:image\/jpe?g/i.test(avatar) && !/^https:\/\/[^?#]+\.jpe?g([?#]|$)/i.test(avatar),
  };
}

// 依 TEAM_ORDER 分組。回傳 [{ key, people }]，空的組不會出現。
export function byTeam(people) {
  const map = new Map();
  for (const p of people) {
    // 在好幾個 team 的人，每一組都會出現一次。那是刻意的：
    // 這一頁回答的是「這個 team 有誰」，不是「這個人在哪裡」。
    // 一個 team 都沒填的人歸到最後那一組（key 是空字串）。
    // 整個組織的職位進最前面那一組，不進 team 組；他另外那一筆帶 team 的職位會以另一列進來、照常分組。
    for (const t of (p.lead ? [LEAD_KEY] : (p.teams && p.teams.length ? p.teams : [""]))) {
      if (!map.has(t)) map.set(t, []);
      map.get(t).push(p);
    }
  }
  const lead = map.has(LEAD_KEY) ? [LEAD_KEY] : [];
  const known = TEAM_ORDER.filter(t => map.has(t));
  const rest = [...map.keys()].filter(t => t && t !== LEAD_KEY && !TEAM_ORDER.includes(t)).sort();
  const none = map.has("") ? [""] : [];
  return [...lead, ...known, ...rest, ...none].map(key => ({ key, people: map.get(key) }));
}

// 沒有大頭照的人用名字的第一個字。
// **用 [...s][0] 不是 s[0]** —— s[0] 會把一個 emoji 或某些字切成半個字元，
// 畫面上出現一個問號方塊（護照的頂欄踩過同一件事）。
export function initial(name) {
  const s = String(name || "").trim();
  return s ? [...s][0] : "?";
}

// ⚠ **一個人都沒有的時候回空字串，不是「還沒有人公開」。**
// 這是對外頁面，「我們有三十個人但沒有人願意露臉」是內部資訊。
// 而且那一整段標題連同區塊都不該畫出來 —— 見 main.js 怎麼用這個回傳值。
//
// lang："zh" 或 "en"，只影響 team 底下那行小標。人名兩邊都出現。
export function peopleHTML(people, lang) {
  if (!people || !people.length) return "";
  return groupsHTML(byTeam(people), lang);
}

// 2026-11-24：六個 team 的人改放在那個 team 自己那一塊底下（照片下面那一段），
// 不屬於六個 team 的組（Founder、Co-President 與 Senior Adviser、填了別的 team、沒填 team）放在第七張 Leadership 那一塊。
// 分法只有這一份：byTeam() 分完組，key 在 TEAM_ORDER 裡的進 teams，其他進 rest。
export function splitGroups(people) {
  const groups = byTeam(people || []);
  return { teams: groups.filter(g => TEAM_ORDER.includes(g.key)), rest: groups.filter(g => !TEAM_ORDER.includes(g.key)) };
}
// TEAM_ORDER 的名字對到 index.html 上 data-team 的代號（"Curriculum" → "curriculum"、"CR" → "cr"）。
export const teamSlug = key => String(key || "").toLowerCase();
// 一個 team 的那一排卡片，不帶標題（標題是那個 team 的照片）。
export function crewHTML(people) {
  return people && people.length ? `<ul class="crew">${people.map(cardHTML).join("")}</ul>` : "";
}
// 帶標題的幾組。lead 那一組的標題可以省掉（noLeadHead）：頁面下面那一段的 h2 已經寫了「Co-President 與 Senior Adviser」。
export function groupsHTML(groups, lang, noLeadHead) {
  return (groups || []).map(g => {
    const sub = TEAM_SUB[g.key] ? TEAM_SUB[g.key][lang === "en" ? 1 : 0] : "";
    const head = g.key === LEAD_KEY
      ? (noLeadHead ? "" : `<h3>${lang === "en" ? "Leadership" : "領導"}</h3><p class="sub">${lang === "en" ? "Co-Presidents and Senior Advisers" : "Co-President 與 Senior Adviser"}</p>`)
      : g.key
      ? `<h3>${esc(g.key)}</h3>${sub ? `<p class="sub">${esc(sub)}</p>` : `<p class="sub"></p>`}`
      : `<h3>${lang === "en" ? "Also on the board" : "還有這些人"}</h3><p class="sub"></p>`;
    return `<section class="teamsec">${head}<ul class="crew">${g.people.map(cardHTML).join("")}</ul></section>`;
  }).join("");
}

// 一個人一張卡。照片掛在卡片上緣之外，所以頭會超出框。
// ⚠ **中文名那一格的 class 不准叫 zh。** 整站的語言切換靠
// `html[data-lang="en"] .zh{display:none}` 這一條，取名叫 zh 的話
// 英文版會把每個人的中文名整個藏起來（2026-09-08 第一版就是這樣，畫面上只剩英文名）。
// 主名字用哪一個：有英文名就英文名當大字（那是 --display 這套字體撐得起來的形狀），
// 中文名在下面一行。**兩個都沒有的人不會走到這裡**（main.js 已經濾掉）。
// 2026-10-24 Paul：「對外中文全部 hide out」。卡片上只印英文名；
// 中文名不再印在下面那一行。沒有英文名的人才印中文名（不然卡片上沒有名字）。
// 頭銜拆成兩行（2026-12-08 Paul 的示意圖：第一行職位、第二行 team）：在第一個「, 」那裡換行，逗號不印。
// 「Director, Curriculum Team · 2026-27」變成「Director」一行、「Curriculum Team · 2026-27」一行。沒有逗號的頭銜照舊一行。
function roleLines(title) {
  const t = String(title), i = t.indexOf(", ");
  return i < 0 ? esc(t) : `${esc(t.slice(0, i))}<br>${esc(t.slice(i + 2))}`;
}
function cardHTML(p) {
  const big = p.en || p.zh;
  const small = "";
  const face = !p.avatar
    ? `<span class="noface" aria-hidden="true">${esc(initial(p.name))}</span>`
    : `<img class="${p.cut ? "cut" : "por"}" src="${esc(p.avatar)}" alt="" loading="lazy">`;
  return `<li>${face}
    <b>${esc(big)}</b>${small ? `<span class="cname">${esc(small)}</span>` : ""}
    ${p.title ? `<span class="role">${roleLines(p.title)}</span>` : ""}
  </li>`;
}
