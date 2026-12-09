// 首頁第一屏的地球（2026-12-08）。
// Paul：「可以改放一顆旋轉中的地球嗎」「從台灣離開飛到其他國家又飛到國家」，看過六版 demo 之後「可以，做進首頁」。
// 這裡守的是三件事：陸地的資料在 repo 裡而且讀得懂、站與路線的資料沒有填錯、開了減少動態效果不會動。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const h = readFileSync("index.html", "utf8");
const at = h.indexOf("═ 第一屏的地球與航線 ═");   // 程式那一段的標題（第一屏的 HTML 註解裡也提到這幾個字，所以帶著框線找）
assert.ok(at > 0, "找不到畫地球的那一段程式");
const js = h.slice(at, h.indexOf("</script>", at));

test("★ 地球的陸地資料放在 repo 裡，首頁讀的是這一份，不從別的網站載", () => {
  const topo = JSON.parse(readFileSync("globe/land-110m.json", "utf8"));
  assert.equal(topo.type, "Topology");
  assert.ok(topo.objects.land, "要有 land 這一層");
  assert.ok(topo.arcs.length > 50, "海岸線的段數少得不像一張世界地圖");
  assert.equal(topo.transform.scale.length, 2);
  assert.match(js, /fetch\("\.\/globe\/land-110m\.json"\)/);
  assert.doesNotMatch(h, /jsdelivr|unpkg/, "地圖資料不可以從外面的 CDN 抓");
  assert.match(js, /\.catch\(/, "讀不到資料的時候不可以讓整頁壞掉");
});

test("★ 每一站有中英文名字與座標；每一條路線都從台灣出發，填的站都存在", () => {
  const stops = [...js.matchAll(/\{ zh: "([^"]+)",\s*en: "([^"]+)",\s*p: \[(-?[\d.]+), (-?[\d.]+)\]/g)];
  assert.ok(stops.length >= 2, "至少要有台灣與另一站");
  assert.equal(stops[0][1], "台灣", "第一站一定是台灣，路線都從第 0 站出發");
  for (const s of stops) {
    assert.ok(Math.abs(+s[3]) <= 180 && Math.abs(+s[4]) <= 90, s[1] + " 的座標是 [經度, 緯度]，是不是寫反了");
  }
  const routes = [...js.matchAll(/\{ via: \[([\d, ]+)\], start: [\d.]+ \}/g)].map(m => m[1].split(",").map(Number));
  assert.ok(routes.length >= 2, "Paul 要的是兩三條線同時在飛");
  for (const r of routes) {
    assert.equal(r[0], 0, "每一條路線從台灣（第 0 站）出發");
    assert.ok(r.length >= 2 && r.every(i => i < stops.length), "路線裡填了不存在的站：" + r.join(","));
  }
});

test("★ 開了減少動態效果地球不會動；這一段不用開場動畫的函式庫；兩個例外的顏色只用名字拿", () => {
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(js, /if \(reduce\) \{ draw\(0\); return; \}/, "減少動態效果：只畫一張，不排下一格");
  assert.doesNotMatch(js, /gsap/i, "地球不在 motion() 裡面，所以這一段不可以出現 gsap");
  assert.doesNotMatch(js, /#[0-9A-Fa-f]{6}\b/, "色碼不寫在程式裡，從樣式的變數拿");
  const css = h.slice(0, h.indexOf("</head>"));
  assert.match(css, /prefers-reduced-motion:no-preference\)\{\s*\.globe-wrap\{transition/, "地球浮現的過場只在沒開減少動態效果的時候有");
  assert.match(h, /<canvas role="img" aria-label="[^"]+">/, "畫布要有一句給螢幕閱讀器的說明");
});
