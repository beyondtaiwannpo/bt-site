// 活動地點與場地的 Google 地圖連結（2026-11-24，supabase/migrations/2027-01-05-map-links.sql）。跑法：node --test test/*.test.mjs
// Paul：「for when and where, for where I need to be able to post Google Map link. Same for the venue.」
//
// 這一支守三件事：
//   1. 「只收 Google 地圖的連結」這一條規則有三份（資料庫、後台、對外頁），三份要是同一條。
//   2. 後台：那一格在「時間與地點」裡、自己存（不走整頁那條改了就存）、遷移檔沒跑就不畫；場地頁多一格；「用場地的連結」要按了才抄。
//   3. 對外的活動頁：有連結才印，印之前再對一次規則；場地的連結不會自己跑到對外頁。
// 資料庫那一半（誰存得了、對外回什麼）在 scripts/db/smoke.sh 最後一段，那裡是真的跑。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../admin/src/ui.js";
import * as P from "../events/src/ui.js";
import { STRINGS } from "../admin/src/strings.js";

F.setLang("zh");
const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const count = (s, re) => (s.match(re) || []).length;
const sql = read("supabase/migrations/2027-01-05-map-links.sql");
const GOOD = ["https://maps.app.goo.gl/AbCdEf123", "https://goo.gl/maps/abc", "https://www.google.com/maps/place/Taipei+Main+Station/@25.04,121.51,17z",
  "https://google.com/maps?q=25.04,121.51", "https://www.google.com.tw/maps/place/x", "https://maps.google.com/?q=25.04,121.51", "https://maps.google.com.tw/maps?q=x"];
const BAD = ["http://maps.app.goo.gl/abc", "https://example.com/maps", "https://www.google.com.evil.example/maps/x", "https://www.google.com/search?q=maps", "https://www.google.com/mapsfake",
  "javascript:alert(1)", "https://maps.app.goo.gl/a b", 'https://maps.app.goo.gl/a"><script>', "https://maps.app.goo.gl/a'onclick", "https://maps.app.goo.gl/" + "a".repeat(600), "maps.app.goo.gl/abc", "//maps.app.goo.gl/abc"];

const DIR = { role: "cadre", board: "member", ws: { "custom:event-winter": "manage" } };
const VIEWER = { role: "cadre", board: "member", ws: { "custom:event-winter": "view" } };
const EV = { id: "e1", slug: "winter", team: "Curriculum Team", workspace_id: "custom:event-winter", status: "draft", title_zh: "冬令營", title_en: "Winter", place: "Taipei", capacity: 40,
  starts_at: "2027-01-03T01:00:00Z", ends_at: null, cover_url: null, cover_consent: false, venue_id: null, map_url: null };
const VENUE = { id: "v1", name: "NTU Hall", city: "Taipei", map_url: GOOD[0] };

test("★ 只收 Google 地圖的連結：後台、對外頁、資料庫三份是同一條規則", () => {
  for (const u of GOOD) { assert.ok(F.evMapOk(u), `後台該收：${u}`); assert.equal(P.mapUrl({ map_url: u }), u, `對外頁該印：${u}`); }
  for (const u of BAD) { assert.ok(!F.evMapOk(u), `後台不該收：${u}`); assert.equal(P.mapUrl({ map_url: u }), "", `對外頁不該印：${u}`); }
  assert.ok(F.evMapOk("") && F.evMapOk(null) && F.evMapOk("   "), "空的算可以（就是沒有連結）");
  assert.equal(P.mapUrl(null), ""); assert.equal(P.mapUrl({}), ""); assert.equal(P.mapUrl({ map_url: 42 }), "");
  assert.equal(String(F.EV_MAP_RE), String(P.MAP_RE), "兩份 regex 一個字都不能差（events/ 不 import 後台的檔，所以是抄的）");
  // 資料庫那一條：同樣的五種開頭、同樣的長度
  const db = /p ~ '\^https:\/\/\(([^']+?)\)\[\^/.exec(sql);
  assert.ok(db, "遷移檔裡找得到那一條");
  assert.equal(db[1], String.raw`maps\.app\.goo\.gl/|goo\.gl/maps/|(www\.)?google\.com(\.tw)?/maps[/?]|maps\.google\.com(\.tw)?/`);
  const js = /\^https:\\\/\\\/\((.+?)\)\[\^/.exec(String(F.EV_MAP_RE));
  assert.equal(js[1].replace(/\\\//g, "/"), db[1], "後台那一條的網域清單跟資料庫的一樣");
  assert.match(sql, /length\(p\) <= 600/); assert.match(read("admin/src/ui.js"), /v\.length <= 600 && EV_MAP_RE\.test\(v\)/); assert.match(read("events/src/ui.js"), /u\.length <= 600 && MAP_RE\.test\(u\)/);
});

test("★ 後台「時間與地點」：地點底下多一格，自己存；有連結多一顆「在 Google 地圖上打開」；遷移檔沒跑不畫", () => {
  const h = F.eventMapHTML(EV, null, true, false);
  assert.match(h, /<label class="wide"><i>Google 地圖連結<\/i><input id="ev-map" type="url" inputmode="url" data-noauto="1" data-id="e1" value="" maxlength="2000"/, "data-noauto：整頁那條「改了就存」不碰這一格");
  assert.match(h, /到 Google 地圖找到地點，貼網址列上那一條地點連結/); assert.doesNotMatch(h, /ev-map-acts|ev-map-venue/, "沒有連結、也沒有場地：沒有按鈕");
  const has = F.eventMapHTML({ ...EV, map_url: GOOD[0] }, null, true, false);
  assert.match(has, new RegExp(`value="${GOOD[0].replace(/[.?/]/g, "\\$&")}"`));
  assert.match(has, new RegExp(`<a class="btn ghost sm" href="${GOOD[0].replace(/[.?/]/g, "\\$&")}" target="_blank" rel="noopener">在 Google 地圖上打開</a>`));
  assert.doesNotMatch(F.eventMapHTML({ ...EV, map_url: "https://example.com/x" }, null, true, false), /<a /, "打錯的（還沒存成的）不變成可以點的連結");
  // 遷移檔還沒跑：那一列沒有 map_url 這個鍵
  const { map_url, ...old } = EV;
  assert.equal(F.eventMapHTML(old, VENUE, true, false), ""); assert.equal(F.evHasMap(old), false); assert.equal(F.evHasMap(EV), true);
  // 唯讀：有連結只有一條可以點的，沒有連結什麼都沒有
  assert.equal(F.eventMapHTML(EV, null, false, false), "");
  const ro = F.eventMapHTML({ ...EV, map_url: GOOD[0] }, null, false, false);
  assert.match(ro, /在 Google 地圖上打開/); assert.doesNotMatch(ro, /<input|ev-map-venue/);
  // 整頁：那一格在「時間與地點」那一塊裡、地點的後面；readEvent 不讀它
  const page = F.eventEditHTML({ ...EV, usual_month: null, recurring: false, edition_zh: "", edition_en: "" }, null, 0, DIR, "", false, [VENUE], [], null, null, [], { photos: [], speakers: [], tickets: [] });
  const when = page.slice(page.indexOf('id="ev-when"'), page.indexOf('id="ev-place-box"'));
  assert.ok(when.indexOf('id="ev-place"') > 0 && when.indexOf('id="ev-place"') < when.indexOf('id="ev-map"'), "在地點那一格的後面");
  assert.equal(count(page, /id="ev-map"/g), 1);
  const m = read("admin/src/main.js"), fn = m.slice(m.indexOf("function readEvent() {"), m.indexOf("return patch;", m.indexOf("function readEvent() {")));
  assert.doesNotMatch(fn, /ev-map|map_url/, "readEvent 不讀這一格：它有自己的函式，不在 save_event 的 patch 裡");
  assert.match(m, /if \(S\.view === "event" && e\.target && e\.target\.id === "ev-map"\) \{ await saveEventMap\(e\.target\.dataset\.id, e\.target\.value\); return; \}/);
  assert.match(m, /if \(!UI\.evMapOk\(v\)\) \{ ev\.map_url = v; S\.msg = T\("err\.evMap"\) \+ D\.says\("bad_map_url"\); render\(\); return; \}/, "不是 Google 地圖的先在畫面擋一次，打的字留著");
  assert.match(m, /const saved = await D\.setEventMapUrl\(eventId, v\); ev\.map_url = saved \|\| null;/);
});

test("★ 場地有連結、活動還沒有：一顆「用場地的連結」，按了才抄；活動已經有自己的就沒有那一顆", () => {
  const h = F.eventMapHTML({ ...EV, venue_id: "v1" }, VENUE, true, false);
  assert.match(h, /<button type="button" class="btn ghost sm" data-act="ev-map-venue" data-id="e1">用「NTU Hall」的地圖連結<\/button>/);
  assert.match(h, /id="ev-map"[^>]* value=""/, "那一格還是空的：沒有自己抄過來");
  assert.doesNotMatch(F.eventMapHTML({ ...EV, venue_id: "v1", map_url: GOOD[1] }, VENUE, true, false), /ev-map-venue/);
  assert.doesNotMatch(F.eventMapHTML({ ...EV, venue_id: "v1" }, { ...VENUE, map_url: "" }, true, false), /ev-map-venue/, "場地沒有連結就沒有那一顆");
  assert.doesNotMatch(F.eventMapHTML({ ...EV, venue_id: "v1" }, { ...VENUE, map_url: "https://example.com/x" }, true, false), /ev-map-venue/, "場地的連結不是 Google 地圖的也沒有");
  assert.match(F.eventMapHTML({ ...EV, venue_id: "v1" }, { ...VENUE, name: '<b>x</b>' }, true, false), /用「&lt;b&gt;x&lt;\/b&gt;」的地圖連結/, "場地的名字不會變成 HTML");
  const m = read("admin/src/main.js");
  assert.match(m, /if \(act === "ev-map-venue"\) \{[\s\S]{0,260}if \(ev && vn && vn\.map_url\) await saveEventMap\(ev\.id, vn\.map_url\);/);
  // 活動頁上場地那一塊：場地有連結就多一顆可以點開
  const box = F.eventVenueHTML({ ...EV, venue_id: "v1" }, [VENUE], true, false);
  assert.match(box, new RegExp(`href="${GOOD[0].replace(/[.?/]/g, "\\$&")}" target="_blank" rel="noopener">在 Google 地圖上打開</a>`));
  assert.doesNotMatch(F.eventVenueHTML({ ...EV, venue_id: "v1" }, [{ ...VENUE, map_url: "" }], true, false), /在 Google 地圖上打開/);
});

test("★ 場地頁：多一格 Google 地圖連結（遷移檔跑過才有）；唯讀的人看到一條可以點的；原本那一格改叫「網站」", () => {
  const ed = F.venueHTML({ can_edit: true, venue: { id: "v1", name: "NTU Hall", kind: "university", city: "Taipei", map_url: GOOD[0] }, contacts: [], events: [] }, "", false, false);
  assert.match(ed, new RegExp(`<label class="wide"><i>Google 地圖連結</i><input id="vn-ed-map" type="url" inputmode="url" value="${GOOD[0].replace(/[.?/]/g, "\\$&")}" maxlength="2000"`));
  assert.match(ed, /只有幹部看得到。/);
  assert.match(ed, /<i>網站<\/i><input id="vn-ed-url"/, "原本叫「網站或地圖連結」的那一格現在只是網站");
  const old = F.venueHTML({ can_edit: true, venue: { id: "v1", name: "NTU Hall", kind: "university", city: "Taipei" }, contacts: [], events: [] }, "", false, false);
  assert.doesNotMatch(old, /vn-ed-map/, "遷移檔還沒跑（那一列沒有 map_url）：不畫那一格");
  const ro = F.venueHTML({ can_edit: false, venue: { id: "v1", name: "NTU Hall", kind: "university", city: "Taipei", map_url: GOOD[0] }, contacts: [], events: [] }, "", false, false);
  assert.match(ro, /<dt>Google 地圖連結<\/dt><dd><a href="[^"]+" target="_blank" rel="noopener">在 Google 地圖上打開<\/a><\/dd>/);
  // 加一個場地：清單回了 has_map 才有那一格
  assert.match(F.venuesListHTML({ can_edit: true, has_map: true, venues: [] }, "", "", false, true), /id="vn-new-map"/);
  assert.doesNotMatch(F.venuesListHTML({ can_edit: true, venues: [] }, "", "", false, true), /id="vn-new-map"/);
  const m = read("admin/src/main.js");
  assert.match(m, /if \(document\.getElementById\(idp \+ "-map"\)\) p\.map_url = UI\.evMapFromPaste\(val\("map"\)\);/, "那一格有畫出來才帶 map_url");
  assert.equal(count(m, /if \(!UI\.evMapOk\(p\.map_url\)\) \{ S\.msg = T\("err\.vnSave"\) \+ D\.says\("bad_map_url"\);/g), 2, "加場地與改場地都先擋一次");
});

test("★ 對外的活動頁：地點下面一張嵌進來的地圖；後台貼嵌入碼就用它，其他用地點的字找；怪的連結不用", () => {
  // 2026-12-10：「embed instead of the button」。12-09 那一顆「Google 地圖」按鈕換成嵌在卡片裡的地圖。
  const e = { place: "Taipei Main Station" }, EMBED = "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d903.66!2d121.5169215!3d25.0458949!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3442a90b5f316757%3A0x7ed3ff3b50f0d05d!2sTaipei!5e0!3m2!1sen!2sus!4v1796887442381!5m2!1sen!2sus";
  const BY_TEXT = l => `https://www.google.com/maps?q=Taipei%20Main%20Station&hl=${l}&output=embed`;
  assert.equal(P.placeHTML(e, { map_url: GOOD[0] }, "en"), "<li><b>Place</b><span>Taipei Main Station</span></li>", "地點那一行只有字");
  assert.equal(P.placeHTML({ place: "" }, { map_url: GOOD[0] }, "en"), "", "沒有地點的字就沒有那一行");
  // 嵌入碼：直接用，語言換成這一頁的
  assert.equal(P.mapEmbedSrc(e, { map_url: EMBED }, "zh"), EMBED.replace(/!1sen!2sus/g, "!1szh-TW!2stw"));
  assert.equal(P.mapEmbedSrc(e, { map_url: EMBED }, "en"), EMBED.replace(/!1sen!2sus/g, "!1sen!2stw"));
  assert.ok(F.evMapOk(EMBED) && P.MAP_RE.test(EMBED) && EMBED.length <= 600, "嵌入碼的網址那一條規則收得下（三份規則一樣，第一條測試守著）");
  // 不是嵌入碼（短網址、一般的 google.com/maps）或沒有連結：用地點的字找
  assert.equal(P.mapEmbedSrc(e, { map_url: GOOD[0] }, "zh"), BY_TEXT("zh-TW"));
  // 網址列上那一條地點連結：拿名字與座標（!3d!4d 優先，沒有才用 /@），圖釘在那裡（2026-12-10 Overseas Unpacked）
  const PLACE = "https://www.google.com/maps/place/Imperial+College+English+word+God+Xuchang+Campus/@25.0458949,121.5169215,19z/data=!3m2!4b1!5s0x3442a973158cc705:0x930909b343ec8b36!4m6!3m5!1s0x3442a90b5f316757:0x7ed3ff3b50f0d05d!8m2!3d25.0458949!4d121.5169215!16s%2Fg%2F1tgtc5k9?entry=ttu&g_ep=EgoyMDI2MTIwNy4wIKXMDSoASAFQAw%3D%3D";
  assert.ok(F.evMapOk(PLACE) && P.MAP_RE.test(PLACE), "地點連結規則收得下");
  assert.deepEqual(P.mapPin(PLACE), { lat: 25.0458949, lng: 121.5169215, name: "Imperial College English word God Xuchang Campus" });
  assert.equal(P.mapEmbedSrc(e, { map_url: PLACE }, "zh"), "https://www.google.com/maps?q=Imperial%20College%20English%20word%20God%20Xuchang%20Campus&ll=25.0458949,121.5169215&z=17&hl=zh-TW&output=embed");
  assert.deepEqual(P.mapPin("https://www.google.com/maps/place/A/@1.5,2.5,17z/data=!3d10.25!4d-20.75"), { lat: 10.25, lng: -20.75, name: "A" }, "!3d!4d 是圖釘，比 /@ 畫面中心優先");
  assert.deepEqual(P.mapPin("https://www.google.com/maps/@25.04,121.51,15z"), { lat: 25.04, lng: 121.51, name: "" }, "沒有名字只有座標");
  assert.equal(P.mapEmbedSrc(e, { map_url: "https://www.google.com/maps/@25.04,121.51,15z" }, "en"), "https://www.google.com/maps?q=25.04,121.51&z=17&hl=en&output=embed");
  assert.equal(P.mapPin("https://www.google.com/maps/place/x/@95,10"), null, "座標超出範圍不收"); assert.equal(P.mapPin(GOOD[0]), null, "短網址沒有座標");
  assert.equal(P.mapPin("https://www.google.com/maps/place/%E0%A4/@1,2").name, "", "名字解不開就不帶名字");
  assert.ok(!/[<>"]/.test(P.mapEmbedHTML(e, { map_url: 'https://www.google.com/maps/place/%22%3E%3Cimg/@1,2' }, "en").replace(/^<iframe |><\/iframe>$/g, "").replace(/="[^"]*"/g, "")), "名字進網址之前編碼過");
  assert.equal(P.mapEmbedSrc(e, { map_url: GOOD[2] }, "en"), "https://www.google.com/maps?q=Taipei%20Main%20Station&ll=25.04,121.51&z=17&hl=en&output=embed");
  assert.equal(P.mapEmbedSrc(e, null, "zh"), BY_TEXT("zh-TW"));
  for (const u of BAD) assert.equal(P.mapEmbedSrc(e, { map_url: u }, "en"), BY_TEXT("en"), `怪的連結不用，退回用字找：${u}`);
  assert.equal(P.mapEmbedSrc(e, { map_url: EMBED + "&q=x" }, "en"), BY_TEXT("en"), "嵌入碼後面多接參數的不收");
  assert.ok(P.mapEmbedSrc({ place: "" }, { map_url: EMBED }, "en").startsWith("https://www.google.com/maps/embed?pb="), "沒有地點的字但有嵌入碼：地圖照樣有");
  assert.equal(P.mapEmbedHTML({ place: " " }, null, "en"), "", "兩樣都沒有就沒有地圖");
  assert.equal(P.mapEmbedHTML({ place: "" }, { map_url: GOOD[0] }, "en"), "", "只有短網址、沒有字：嵌不進來，就沒有地圖");
  assert.ok(P.mapEmbedHTML({ place: '"><img src=x onerror=1>' }, null, "en").includes("q=%22%3E%3Cimg%20src%3Dx%20onerror%3D1%3E"), "地點的字進網址之前編碼過");
  assert.match(P.mapEmbedHTML(e, null, "zh"), /^<iframe class="ev-mapframe" src="https:\/\/www\.google\.com\/maps\?q=Taipei%20Main%20Station&amp;hl=zh-TW&amp;output=embed" title="地點的地圖" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen><\/iframe>$/);
  assert.match(P.placeHTML({ place: '<img src=x onerror=1>' }, null, "en"), /&lt;img src=x onerror=1&gt;/);
  // 整頁：地圖在時間地點下面、報名上面，只有一張
  const page = P.detailHTML({ slug: "winter", team: "Curriculum Team", title_zh: "冬令營", title_en: "Winter", place: "Taipei", starts_at: "2027-01-03T01:00:00Z" }, "en", { photos: [], speakers: [], tickets: [], map_url: EMBED }, { url: "https://x/#winter" });
  assert.equal(count(page, /<iframe class="ev-mapframe"/g), 1); assert.match(page, /<li><b>Place<\/b><span>Taipei<\/span><\/li>/);
  assert.ok(page.indexOf('class="rows"') < page.indexOf('class="ev-mapframe"') && page.indexOf('class="ev-mapframe"') < page.indexOf("data-ev-signup"));
  assert.ok(!/ev-mapbtn/.test(page), "那一顆按鈕拿掉了");
  assert.match(read("events/index.html"), /\.ev-mapframe\{display:block;/);
  // 卡片（清單、首頁、現在開放）不放地圖：只有一場活動那一頁印
  assert.equal(count(read("events/src/ui.js"), /class="ev-mapframe"/g), 1, "只有 mapEmbedHTML 一個地方");
});

test("★ 後台：貼 Google 地圖「嵌入地圖」那一整串 <iframe>，只留下 src 那一條網址", () => {
  const src = "https://www.google.com/maps/embed?pb=!1m18!1m12!2sImperial%20College!5e0!3m2!1sen!2sus";
  assert.equal(F.evMapFromPaste(`<iframe src="${src}" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy"></iframe>`), src);
  assert.equal(F.evMapFromPaste(`  <IFRAME width="1" src='${src}'></IFRAME> `), src, "大小寫、單引號、前後空白都收");
  assert.equal(F.evMapFromPaste(`<iframe src="https://www.google.com/maps/embed?pb=a&amp;b=c"></iframe>`), "https://www.google.com/maps/embed?pb=a&b=c");
  assert.equal(F.evMapFromPaste(GOOD[0]), GOOD[0], "一般的連結原樣回去"); assert.equal(F.evMapFromPaste(null), ""); assert.equal(F.evMapFromPaste("  "), "");
  assert.equal(F.evMapFromPaste("<iframe></iframe>"), "<iframe></iframe>", "沒有 src 就原樣回去，後面的檢查會擋");
  assert.ok(F.evMapOk(F.evMapFromPaste(`<iframe src="${src}"></iframe>`)), "抽出來的網址後台那一條規則收得下");
  assert.ok(!F.evMapOk(F.evMapFromPaste(`<iframe src="https://evil.example/maps"></iframe>`)), "別的網站的 iframe 照樣擋");
  // 存的是分享連結：講出來對外地圖會用字找；存的是嵌入碼：不講（2026-12-10 Overseas Unpacked 存的是短網址，圖釘跑到台北車站）
  assert.equal(F.EV_EMBED_RE.source, P.EMBED_RE.source, "後台與對外頁的嵌入碼規則同一條");
  const ev = url => F.eventMapHTML({ id: "e1", map_url: url }, null, true, false);
  assert.match(ev(GOOD[0]), /<span class="ev-help ev-map-warn">這是分享的短連結，裡面沒有座標/);
  assert.doesNotMatch(ev(GOOD[2]), /ev-map-warn/, "有座標的地點連結不講"); assert.doesNotMatch(ev("https://www.google.com/maps/place/x/data=!3d25.04!4d121.51"), /ev-map-warn/);
  assert.match(ev("https://www.google.com/maps/place/Taipei"), /ev-map-warn/, "沒有座標的地點連結要講");
  assert.doesNotMatch(ev(src.replace(/!5e0.*/, "")), /ev-map-warn/, "嵌入碼不講");
  assert.doesNotMatch(ev(""), /ev-map-warn/, "空的不講"); assert.doesNotMatch(ev("https://evil.example/x"), /ev-map-warn/, "不合規則的另外有錯誤訊息，不講這一句");
  const m = read("admin/src/main.js");
  assert.match(m, /const v = UI\.evMapFromPaste\(url\);/, "活動那一格存之前先抽");
  assert.match(m, /p\.map_url = UI\.evMapFromPaste\(val\("map"\)\);/, "場地那一格也是");
});

test("★ 遷移檔：誰存得了、對外回什麼、場地的連結不對外；資料層叫的名字與退路", () => {
  assert.match(sql, /alter table public\.events add column if not exists map_url text;/); assert.match(sql, /alter table public\.venues add column if not exists map_url text not null default '';/);
  assert.match(sql, /add constraint events_map_url_ok check \(public\.map_url_ok\(map_url\)\)/); assert.match(sql, /add constraint venues_map_url_ok check \(public\.map_url_ok\(map_url\)\)/);
  const fnOf = name => { const a = sql.indexOf(`create or replace function public.${name}(`); assert.ok(a >= 0, `找不到 ${name}`); return sql.slice(a, sql.indexOf("$$;", a) < 0 ? sql.indexOf("end $$;", a) : Math.min(...[sql.indexOf("\n$$;", a), sql.indexOf("end $$;", a)].filter(x => x > 0))); };
  const set = fnOf("set_event_map_url");
  assert.match(set, /if not public\.can_edit\(e\.workspace_id\) then raise exception 'not_event_editor'/, "門跟其他改活動的函式一樣：這場活動「改」以上");
  assert.match(set, /if not public\.map_url_ok\(v_url\) then raise exception 'bad_map_url'/); assert.match(set, /nullif\(trim\(coalesce\(p_url, ''\)\), ''\)/, "空的就是拿掉");
  assert.match(sql, /revoke all on function public\.set_event_map_url\(uuid, text\) from public, anon;\s*grant execute on function public\.set_event_map_url\(uuid, text\) to authenticated;/);
  const ex = fnOf("public_event_extras");
  assert.match(ex, /'map_url', e\.map_url\)/); assert.match(ex, /where e\.slug = p_slug and e\.status = 'published'/, "上架了才回");
  assert.match(ex, /where p\.event_id = e\.id and p\.consent\)/); assert.match(ex, /where s\.event_id = e\.id and s\.consent\)/);
  assert.doesNotMatch(ex, /venues|venue_id/, "對外那一支不讀場地：場地的連結不會自己跑到對外頁");
  const vs = fnOf("venue_save");
  assert.match(vs, /if not public\.venue_can_edit\(\) then raise exception 'not_venue_editor'/); assert.match(vs, /if p \? 'map_url' and not public\.map_url_ok\(/);
  assert.match(vs, /map_url  = case when p \? 'map_url' then trim\(coalesce\(p->>'map_url', ''\)\) else map_url end,/, "沒帶這個鍵就不動它");
  // 跟原本那一版比，venue_save 只多了 map_url 那幾行
  const orig = read("supabase/migrations/2026-12-14-venues.sql"), a0 = orig.indexOf("create or replace function public.venue_save("), origFn = orig.slice(a0, orig.indexOf("end $$;", a0));
  const flat = t => t.replace(/\s+/g, " ").trim();
  const without = vs
    .replace(/\n[^\n]*if p \? 'map_url' and not public\.map_url_ok[^\n]*/, "")
    .replace(", notes, map_url, created_by)", ", notes, created_by)")
    .replace(", coalesce(p->>'notes', ''), trim(coalesce(p->>'map_url', '')), auth.uid())", ", coalesce(p->>'notes', ''), auth.uid())")
    .replace(/\n[^\n]*map_url  = case when p \? 'map_url'[^\n]*/, "");
  assert.doesNotMatch(without, /map_url/, "上面四處拿掉之後不該還有 map_url");
  assert.equal(flat(without), flat(origFn), "venue_save 除了 map_url 那四處之外一個字都沒改");
  assert.match(fnOf("venues_list"), /if not public\.is_cadre\(\) then raise exception 'not_cadre'/); assert.match(fnOf("venues_list"), /'has_map', true,/);
  assert.match(sql, /select 0 ord, 'OVERALL' as 項目/, "最後有驗收表");
  // 資料層
  const d = read("admin/src/data.js");
  assert.match(d, /rpcV\("set_event_map_url", \{ p_event: eventId, p_url: url \|\| null \}\)/);
  assert.match(d, /let \{ data, error \} = await q\(EV_COLS \+ ", " \+ EV_PROGRAMME_COLS \+ ", " \+ EV_MAP_COLS \+ ", " \+ EV_PAGES_COLS \+ ", " \+ EV_SHOWN_COLS\);\s*if \(error && String\(error\.code\) === "42703"\) \(\{ data, error \} = await q\(EV_COLS \+ ", " \+ EV_PROGRAMME_COLS \+ ", " \+ EV_MAP_COLS \+ ", " \+ EV_PAGES_COLS\)\);\s*if \(error && String\(error\.code\) === "42703"\) \(\{ data, error \} = await q\(EV_COLS \+ ", " \+ EV_PROGRAMME_COLS \+ ", " \+ EV_MAP_COLS\)\);\s*if \(error && String\(error\.code\) === "42703"\) \(\{ data, error \} = await q\(EV_COLS \+ ", " \+ EV_PROGRAMME_COLS\)\);\s*if \(error && String\(error\.code\) === "42703"\) \(\{ data, error \} = await q\(EV_COLS\)\);/,
    "遷移檔還沒跑（沒有那一欄）退一步不帶它讀，活動清單不會整個壞掉");
  assert.ok(d.indexOf('["bad_map_url"') > 0 && d.indexOf('["set_event_map_url"') < d.indexOf('["Could not find the function"'), "錯誤講人話，而且排在通用那一句前面");
  assert.match(read("scripts/db/smoke.sh"), /MLM=supabase\/migrations\/2027-01-05-map-links\.sql/, "smoke.sh 有跑這一支（它的清單是寫死的，新增遷移檔要自己加）");
});

test("這一批新的字中英都有、沒有破折號、沒有 emoji", () => {
  const keys = ["ev.map", "ev.mapHelp", "ev.mapOpen", "ev.mapFromVenue", "msg.evMapSaved", "msg.evMapCleared", "err.evMap", "vn.map", "vn.mapHelp", "vn.url"];
  for (const k of keys) {
    assert.ok(STRINGS[k] && STRINGS[k].zh && STRINGS[k].en, `字典裡沒有 ${k} 或少一種語言`);
    for (const lg of ["zh", "en"]) { assert.doesNotMatch(STRINGS[k][lg], /[—–]/, `${k} 有破折號`); assert.doesNotMatch(STRINGS[k][lg], /\p{Extended_Pictographic}/u, `${k} 有 emoji`); }
  }
  const src = read("admin/src/ui.js") + read("admin/src/main.js");
  for (const k of [...src.matchAll(/T\("((?:ev\.map|vn\.map|msg\.evMap|err\.evMap)[A-Za-z.]*)"/g)].map(m => m[1])) assert.ok(STRINGS[k], `程式裡用到 ${k}，字典裡沒有`);
});
