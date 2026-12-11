// 給搜尋引擎看的三樣東西（2026-12-11）：sitemap.xml、robots.txt、首頁的組織資料。
// Paul 搜尋「Beyond Taiwan」，排第一的是舊的 WordPress 網站。這三樣是讓 Google 知道新網站才是正式的那一個。
// 這裡守的是：之後有人加了新的對外頁面，忘了加進 sitemap 會被擋下來；sitemap 裡沒有指到不存在、要登入或只是轉址的頁面。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
const sitemap = read("sitemap.xml"), robots = read("robots.txt");
const locs = [...sitemap.matchAll(/<loc>https:\/\/beyondtaiwannpo\.com\/([^<]*)<\/loc>/g)].map(m => m[1]);
const disallowed = [...robots.matchAll(/^Disallow: \/([^/\n]+)\/$/gm)].map(m => m[1]);

// 每一個有 index.html 的資料夾，歸成四種：對外（要在 sitemap）、要登入（robots 擋）、自己有 noindex、只是轉址。
function kindOf(dir) {
  const h = read(dir + "/index.html");
  if (/http-equiv="refresh"|location\.replace/.test(h)) return "redirect";
  if (/name="robots" content="[^"]*noindex/.test(h)) return "noindex";
  if (disallowed.includes(dir)) return "login";
  return "public";
}
const dirs = readdirSync(root).filter(d => !d.startsWith(".") && statSync(new URL(d, root)).isDirectory() && existsSync(new URL(d + "/index.html", root)));

test("★ 每一個對外的頁面都在 sitemap 裡（新增頁面忘了加會在這裡擋下來）", () => {
  const missing = dirs.filter(d => kindOf(d) === "public" && !locs.includes(d + "/"));
  assert.deepEqual(missing, [], "加進 sitemap.xml；如果那一頁要登入才看得到，改成加進 robots.txt 的 Disallow");
  assert.ok(locs.includes(""), "首頁要在");
});

test("sitemap 裡的每一頁都真的存在，而且不是轉址、noindex 或要登入的頁面", () => {
  for (const l of locs.filter(Boolean)) {
    const d = l.replace(/\/$/, "");
    assert.ok(dirs.includes(d), `${l} 不存在`);
    assert.equal(kindOf(d), "public", `${l} 是 ${kindOf(d)}，不該放進 sitemap`);
  }
  assert.equal(new Set(locs).size, locs.length, "沒有重複");
});

test("robots.txt：指到 sitemap；不擋自己有 noindex 的那幾頁（擋了搜尋引擎就讀不到 noindex）", () => {
  assert.match(robots, /^Sitemap: https:\/\/beyondtaiwannpo\.com\/sitemap\.xml$/m);
  for (const d of disallowed) {
    assert.ok(dirs.includes(d), `/${d}/ 不存在`);
    assert.notEqual(kindOf(d === "" ? "." : d) , "noindex");
  }
  for (const d of ["app", "profile", "feedback", "reset"]) assert.ok(!disallowed.includes(d), `/${d}/ 有 noindex，不能擋`);
  assert.doesNotMatch(robots, /^Disallow: \/$/m, "不能把整個網站擋掉");
});

test("★ 首頁的組織資料：讀得懂的 JSON，名字、網址、IG、舊網站都在", () => {
  const h = read("index.html");
  const blocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  const g = JSON.parse(blocks[0][1])["@graph"];
  const org = g.find(x => x["@type"] === "NGO"), site = g.find(x => x["@type"] === "WebSite");
  assert.equal(org.name, "Beyond Taiwan"); assert.equal(org.url, "https://beyondtaiwannpo.com/");
  assert.equal(org.email, "main@beyondtaiwannpo.com");
  assert.ok(org.sameAs.includes("https://www.instagram.com/beyondtaiwan/"));
  assert.ok(org.sameAs.includes("https://beyondtw.wordpress.com/"), "舊網站要在，Google 才知道是同一個組織");
  assert.ok(existsSync(new URL(org.logo.replace("https://beyondtaiwannpo.com/", ""), root)), "logo 那個檔要存在");
  assert.equal(site.publisher["@id"], org["@id"]);
});
