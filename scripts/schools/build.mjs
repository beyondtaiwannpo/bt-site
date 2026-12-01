// 產生 app/schools.json：全國一般高級中等學校名錄，給註冊表單的「就讀學校」自動完成用。
//
// 用法：node scripts/schools/build.mjs
//       node scripts/schools/build.mjs <已經下載好的 high.json>
// 第一種要網路。第二種給網路連不出去的環境用（有些機器擋得掉 node 的 fetch
// 但 curl 通得過），先 curl 下來再指給它。兩種產出的東西一模一樣。
// 跑完會覆蓋 app/schools.json 並印出幾間學校、幾個縣市。
//
// ── 為什麼存腳本不只存結果 ──
// 跟 scripts/taiwan/ 同一個理由：app/schools.json 裡是五百多筆資料，
// 下一個人看到那個檔案不會知道它從哪來、能不能改、什麼時候該更新。
// 有腳本就有答案：資料來自教育部統計處，一學年更新一次，重跑就好。
//
// ── 資料來源 ──
// 政府資料開放平臺「一般高級中等學校名錄」dataset 6089，
// 提供機關是教育部統計處，每學年更新。
// 我們抓的是 stats.moe.gov.tw 上的 JSON 檔。
// **學年度寫在網址裡**（115 學年 = 2026-08 到 2027-07），所以每年要換一次數字。
// 換的時候先用瀏覽器打開確認那一年的檔案存在，不存在的話會拿到一頁 HTML，
// 而 JSON.parse 會炸在一個看不懂的地方 —— 下面有針對這件事的檢查。
//
// ── 這份清單刻意「不完整」的地方 ──
// 它只有「一般高級中等學校」，不含高職（技術型）、進修部、五專、國中。
// BT 服務的是準備海外升學的高中生，一般型高中是主要對象；
// 而註冊表單的學校欄位**允許自己打字**，不在清單裡的人照樣填得進去。
// 換句話說這份清單是「打兩個字就選得到」的方便，不是一道門。
// 要放寬的話，dataset 6238 是含進修部的完整版，欄位名一樣。

import fs from "node:fs";

const YEAR = "115";                     // 學年度。每年更新一次。
const URL = `https://stats.moe.gov.tw/files/school/${YEAR}/high.json`;
const OUT = "app/schools.json";
const OUT_DIR = "admin/records/schools-directory.json";   // 後台「紀錄」的學校名冊用，見檔尾

const local = process.argv[2];
// 大專校院名錄（2026-12-01 起）：同一個機關的另一份資料（政府資料開放平臺 dataset 6091），給後台的學校名冊用，不進註冊表單那一份。
// 這個檔**不分學年度**，每一學年都在同一個檔裡（103 學年到現在），腳本只取最新的那一年。
// 那台伺服器常常連不上（2026-12-01 試了四次才通），連不上就先 curl 下來，當第二個參數指給它：
//   node scripts/schools/build.mjs <high.json> <u1_new.json>
// 兩個都沒有網路又沒給檔的話，大學那一段會停下來講原因；只想更新高中的時候第二個參數給 "-" 就跳過大學（名冊檔裡原本的大學留著）。
const URL_U = "https://stats.moe.gov.tw/files/opendata/u1_new.json";
const localU = process.argv[3];
let text;
if (local) {
  text = fs.readFileSync(local, "utf8");
  console.log(`從本機檔案讀：${local}`);
} else {
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`抓不到 ${URL}：HTTP ${res.status}`);
  text = await res.text();
}

// 學年度不存在的時候，那個網址會回一頁 HTML 的 404，而不是 404 狀態碼。
// 先看第一個字元，錯的話給一句看得懂的話，不要讓 JSON.parse 丟一個
// 「Unexpected token <」出來 —— 那句話不會讓任何人知道要去改 YEAR。
if (!text.trimStart().startsWith("[")) {
  throw new Error(`${URL} 回的不是 JSON（多半是那個學年度的檔案還沒出，改上面的 YEAR）`);
}
const raw = JSON.parse(text);

// 縣市名稱長這樣：「[01]新北市」。前面那個代碼對我們沒有用途，切掉。
const county = s => String(s || "").replace(/^\[\d+\]/, "").trim();

const rows = raw.map(r => ({
  name: String(r["學校名稱"] || "").trim(),
  county: county(r["縣市名稱"]),
  // 「公立」/「私立」。BT 服務的是公立高中生，但私校學生也可以申請，
  // 所以兩種都留著，只是標出來 —— 之後要統計「來自公立學校的比例」用得到。
  pub: String(r["公/私立"] || "").trim() === "公立",
  // 下面四個只給後台「紀錄」的學校名冊用（admin/records/schools-directory.json），不進註冊表單那一份。
  // 代碼是教育部的學校代碼：校名會改（升格、改制），代碼不會，名冊更新的時候靠它認同一間。
  code: String(r["代碼"] || "").trim(),
  // 地址長這樣：「[220]新北市板橋區大觀路一段32號」。郵遞區號留著，括號拿掉。
  address: String(r["地址"] || "").trim().replace(/^\[(\d+)\]/, "$1 "),
  phone: String(r["電話"] || "").trim(),
  url: String(r["網址"] || "").trim(),
})).filter(r => r.name);

if (rows.length < 400) throw new Error(`只抓到 ${rows.length} 間，太少了，資料來源可能改了格式`);

// 同名的校名真的存在（不同縣市各有一間同名的私立高中）。
// 自動完成上出現兩個一模一樣的選項，使用者只能亂猜一個，
// 而我們拿到的字串也分不出是哪一間。所以**只有重複的那幾間**後面補上縣市，
// 其他維持乾淨的校名。這一步要在排序之前做完，label 才是排序的依據。
const count = new Map();
for (const r of rows) count.set(r.name, (count.get(r.name) || 0) + 1);
for (const r of rows) r.label = count.get(r.name) > 1 ? `${r.name}（${r.county}）` : r.name;
const dupLabels = rows.length - new Set(rows.map(r => r.label)).size;
if (dupLabels) throw new Error(`補了縣市之後還有 ${dupLabels} 個重複的選項，要再想辦法分辨`);
console.log(`同名補上縣市的有 ${[...count.values()].filter(n => n > 1).length} 個校名`);

rows.sort((a, b) => a.label.localeCompare(b.label, "zh-Hant"));

const out = {
  _readme: [
    "這個檔案是產生出來的，不要手改。改了下次重跑腳本就會被蓋掉。",
    "來源：教育部統計處「一般高級中等學校名錄」，" + YEAR + " 學年度。",
    "重新產生：node scripts/schools/build.mjs（要網路），一學年跑一次就夠。",
    "用途：/app/ 註冊時「就讀學校」欄位的自動完成。清單外的學校可以自己打字。",
    "label 才是顯示與存下來的字串：同名的學校後面補了縣市，其他的就是校名本身。",
  ],
  year: YEAR,
  source: URL,
  built: new Date().toISOString().slice(0, 10),
  schools: rows.map(r => ({ name: r.name, county: r.county, pub: r.pub, label: r.label })),
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 0) + "\n");

// 第二份：後台「紀錄」的學校名冊（2026-12-01）。同一批學校，多了代碼、地址、電話、網址。
// 後台的「學校」那一頁有一顆「從教育部名冊更新」，按下去就是把這一份送進資料庫（sc_import）：
// 沒有的學校加進去，有的只補空著的地址、電話、網址，人手改過的不會被蓋掉。
// 這一份只有登入的幹部會載（那一頁才讀它），所以大一點沒關係；裡面都是教育部公開的資料，沒有任何人的個資。
const codes = new Set(rows.map(r => r.code).filter(Boolean));
if (codes.size !== rows.length) throw new Error(`學校代碼有空的或重複的（${codes.size}/${rows.length}），名冊更新會認錯學校`);

// ── 大專校院 ──
// 教育部的名錄只有中文校名。英文校名從全世界大學的名冊（admin/records/universities.json，build-universities.mjs 產生）借：
// 兩邊的網站是同一個網域（xxx.edu.tw）就當成同一所。對不到的英文名留空，之後在後台那一所學校的頁面自己補。
// 有了英文名，有人填「National Taiwan University」與「國立臺灣大學」才會被認成同一所。
const domain = u => { try { const h = new globalThis.URL(/^https?:/i.test(u) ? u : "http://" + u).hostname.toLowerCase(); const m = h.match(/([a-z0-9-]+\.edu\.tw)$/); return m ? m[1] : h.replace(/^www\d*\./, ""); } catch (e) { return ""; } };
let unis;
if (localU === "-") {
  unis = fs.existsSync(OUT_DIR) ? JSON.parse(fs.readFileSync(OUT_DIR, "utf8")).schools.filter(s => s.kind === "university") : [];
  console.log(`大專校院：跳過，沿用名冊檔裡原本的 ${unis.length} 所`);
} else {
  let ut;
  if (localU) ut = fs.readFileSync(localU, "utf8");
  else { const r2 = await fetch(URL_U); if (!r2.ok) throw new Error(`抓不到 ${URL_U}：HTTP ${r2.status}（先 curl 下來當第二個參數，或第二個參數給 "-" 跳過大學）`); ut = await r2.text(); }
  ut = ut.replace(/^\ufeff/, "");
  if (!ut.trimStart().startsWith("[")) throw new Error(`${URL_U} 回的不是 JSON`);
  const allU = JSON.parse(ut);
  const latest = allU.map(r => String(r["學年度"] || "")).sort().pop();
  const rawU = allU.filter(r => String(r["學年度"] || "") === latest);
  if (rawU.length < 100) throw new Error(`${latest} 學年度只有 ${rawU.length} 所大專校院，太少了，資料來源可能改了格式`);
  const en = new Map();
  if (fs.existsSync("admin/records/universities.json")) {
    for (const [name, country, , url] of JSON.parse(fs.readFileSync("admin/records/universities.json", "utf8")).list) {
      if (country !== "Taiwan") continue;
      const d = domain(url); if (!d) continue;
      en.set(d, en.has(d) ? "" : name);   // 同一個網域對到兩個校名就不借（空字串），寧可留空
    }
  }
  unis = rawU.map(r => ({
    code: String(r["代碼"] || "").trim(), name: String(r["學校名稱"] || "").trim(), county: county(r["縣市名稱"]),
    pub: String(r["公/私立"] || "").trim() === "公立", address: String(r["地址"] || "").trim().replace(/^\[(\d+)\]/, "$1 "),
    phone: String(r["電話"] || "").trim(), url: String(r["網址"] || "").trim(), kind: "university",
    name_en: en.get(domain(String(r["網址"] || ""))) || "",
  })).filter(r => r.name && r.code);
  console.log(`大專校院：${latest} 學年度 ${unis.length} 所，借到英文校名的 ${unis.filter(u => u.name_en).length} 所`);
}
// 高中與大學放在同一份名冊裡：代碼不能撞（高中六碼、大學四碼）、校名也不能撞（資料庫裡校名是唯一的）。
const allCodes = new Set([...codes, ...unis.map(u => u.code)]);
if (allCodes.size !== rows.length + unis.length) throw new Error("高中與大專校院的代碼有重複，名冊更新會認錯學校");
const allNames = new Set([...rows.map(r => r.label), ...unis.map(u => u.name)]);
if (allNames.size !== rows.length + unis.length) throw new Error("高中與大專校院的校名有重複，要先想辦法分辨");
const enNames = unis.map(u => u.name_en).filter(Boolean);
if (new Set(enNames).size !== enNames.length) throw new Error("兩所大專校院借到同一個英文校名，網域比對出錯了");
fs.writeFileSync(OUT_DIR, JSON.stringify({
  _readme: [
    "這個檔案是產生出來的，不要手改。改了下次重跑腳本就會被蓋掉。",
    "來源：教育部統計處「一般高級中等學校名錄」" + YEAR + " 學年度，與「大專校院名錄」最新一學年。重新產生：node scripts/schools/build.mjs。",
    "大學那幾列多 kind: university 與 name_en（英文校名從 universities.json 用網域對來的，對不到是空的）。",
    "用途：後台「紀錄」的「學校」那一頁，按「從教育部名冊更新」的時候送進資料庫。",
  ],
  year: YEAR,
  source: URL,
  built: out.built,
  schools: rows.map(r => ({ code: r.code, name: r.label, county: r.county, pub: r.pub, address: r.address, phone: r.phone, url: r.url })).concat(unis),
}, null, 0) + "\n");
console.log(`寫出 ${OUT_DIR}：高中 ${rows.length} 所、大專校院 ${unis.length} 所、${(fs.statSync(OUT_DIR).size / 1024).toFixed(1)}KB`);

const counties = new Set(rows.map(r => r.county));
console.log(`寫出 ${OUT}：${rows.length} 間學校、${counties.size} 個縣市、` +
            `公立 ${rows.filter(r => r.pub).length} 間、` +
            `${(fs.statSync(OUT).size / 1024).toFixed(1)}KB`);
