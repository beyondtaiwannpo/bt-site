// 產生 admin/records/universities.json：全世界的大學名冊，給後台「紀錄」的「學校」那一頁認大學用。
//
// 用法：node scripts/schools/build-universities.mjs
//       node scripts/schools/build-universities.mjs <已經下載好的 world_universities_and_domains.json>
// 第一種要網路。第二種給網路連不出去的環境用，先 curl 下來再指給它。跑完會覆蓋 admin/records/universities.json。
//
// ── 這份名冊拿來做什麼 ──
// Paul 2026-12-01：教育部名冊只有高中，而紀錄裡很多人的學校是大學（Vanderbilt、NYU、Emory…），
// 教授與招生官也要掛在大學底下。這一份讓「還沒對到的寫法」那一頁認得出哪些字是大學：
// 有人填的字跟名冊上的校名一樣（大小寫、空白、標點不算），而且名冊上只有一所叫這個名字，就可以一次加成學校，
// 國家與網站跟著帶進來。**不會把一萬所大學都灌進資料庫**，只加紀錄裡真的有人填過的那些。
// 縮寫（NYU、UBC）名冊上沒有，照舊在那一頁用手點是哪一所。
//
// ── 資料來源 ──
// github.com/Hipo/university-domains-list 的 world_universities_and_domains.json，MIT 授權，社群維護，大約一萬所。
// 一年重跑一次就夠（跟 build.mjs 一起）。名冊上沒有的學校照舊可以在後台自己加。
// **台灣的大學也在這一份裡，但只有英文校名**（教育部統計處的大專校院名錄 2026-12-01 抓不到檔）。
// 中文校名（國立臺灣大學、台大）要在那一所學校的頁面加成「其他寫法」。
//
// ── 兩件一定要做的整理 ──
// 1. 國家名稱。來源用的是 ISO 的正式寫法，「Taiwan, Province of China」這種字不能出現在 BT 的畫面上，
//    一律改成平常講的名字（下面的 COUNTRY）。**新的來源檔如果多了帶逗號或括號的國家名，腳本會停下來**，要人來決定怎麼寫，
//    不會安靜地把一個沒看過的寫法放進去。
// 2. 只留校名、國家、州省、網站四樣。校名有奇怪字元（角括號、控制字元）或太長的整筆丟掉：這是外面來的資料，會印在畫面上。

import fs from "node:fs";

const URL = "https://raw.githubusercontent.com/Hipo/university-domains-list/master/world_universities_and_domains.json";
const OUT = "admin/records/universities.json";
const local = process.argv[2];

const COUNTRY = {
  "Taiwan, Province of China": "Taiwan",
  "Korea, Republic of": "South Korea",
  "Korea, Democratic People's Republic of": "North Korea",
  "Russian Federation": "Russia",
  "Viet Nam": "Vietnam",
  "Iran, Islamic Republic of": "Iran",
  "Bolivia, Plurinational State of": "Bolivia",
  "Venezuela, Bolivarian Republic of": "Venezuela",
  "Tanzania, United Republic of": "Tanzania",
  "Moldova, Republic of": "Moldova",
  "Palestine, State of": "Palestine",
  "Syrian Arab Republic": "Syria",
  "Lao People's Democratic Republic": "Laos",
  "Congo, the Democratic Republic of the": "DR Congo",
  "Holy See (Vatican City State)": "Vatican City",
  "Virgin Islands, British": "British Virgin Islands",
  "Brunei Darussalam": "Brunei",
  "Macao": "Macau",
};

let text;
if (local) { text = fs.readFileSync(local, "utf8"); console.log(`從本機檔案讀：${local}`); }
else {
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`抓不到 ${URL}：HTTP ${res.status}`);
  text = await res.text();
}
if (!text.trimStart().startsWith("[")) throw new Error("來源回的不是 JSON 陣列，網址可能改了");
const raw = JSON.parse(text);
if (!Array.isArray(raw) || raw.length < 5000) throw new Error(`只有 ${Array.isArray(raw) ? raw.length : 0} 筆，太少了，來源可能改了格式`);

const str = v => (typeof v === "string" ? v.normalize("NFC").replace(/\s+/g, " ").trim() : "");
const okName = n => n.length >= 2 && n.length <= 120 && !/[<>{}\\\u0000-\u001f\u007f]/.test(n);
const okUrl = u => /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[^\s<>"'`\\]*)?$/.test(u) && u.length <= 200;

const seen = new Set(), rows = [], unknown = new Set();
let dropped = 0;
for (const r of raw) {
  const name = str(r && r.name);
  let country = str(r && r.country);
  if (!okName(name) || !country) { dropped++; continue; }
  country = COUNTRY[country] || country;
  if (/[,()]/.test(country) || !okName(country)) { unknown.add(country); continue; }
  const state = str(r["state-province"]);
  const url = [].concat(r.web_pages || []).map(str).find(okUrl) || "";
  const key = name.toLowerCase() + "|" + country;
  if (seen.has(key)) continue;   // 同一個國家同一個校名只留一筆（來源裡有重複）
  seen.add(key);
  rows.push([name, country, okName(state) ? state : "", url]);
}
if (unknown.size) throw new Error(`這幾個國家名稱帶逗號或括號，要先在 COUNTRY 決定怎麼寫：${[...unknown].join(" / ")}`);
if (rows.some(r => /Province of China/i.test(r[1]))) throw new Error("國家名稱還有 Province of China，COUNTRY 沒有換到");
if (rows.length < 5000) throw new Error(`整理完只剩 ${rows.length} 筆，太少了`);
rows.sort((a, b) => a[0].localeCompare(b[0], "en") || a[1].localeCompare(b[1], "en"));

fs.writeFileSync(OUT, JSON.stringify({
  _readme: [
    "這個檔案是產生出來的，不要手改。改了下次重跑腳本就會被蓋掉。",
    "來源：github.com/Hipo/university-domains-list（MIT 授權）。重新產生：node scripts/schools/build-universities.mjs。",
    "用途：後台「紀錄」的「學校」那一頁，認出還沒對到的寫法裡哪些是大學。每一列是 [校名, 國家, 州省, 網站]。",
  ],
  source: URL,
  license: "MIT",
  built: new Date().toISOString().slice(0, 10),
  list: rows,
}) + "\n");
const countries = new Set(rows.map(r => r[1]));
console.log(`寫出 ${OUT}：${rows.length} 所大學、${countries.size} 個國家、台灣 ${rows.filter(r => r[1] === "Taiwan").length} 所、丟掉 ${dropped} 筆、${(fs.statSync(OUT).size / 1024).toFixed(0)}KB`);
