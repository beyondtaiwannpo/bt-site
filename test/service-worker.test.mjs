// /sw.js 是一支「把自己註銷」的 service worker（2026-12-09）。
// 這個網站沒有用 service worker，但有些瀏覽器裡留著一支很久以前註冊在這個網域的，上線新版之後它還給舊檔。
// 根目錄這個檔讓那些瀏覽器把舊的換掉、清掉它存的檔、註銷。這裡守三件事：檔還在、它不攔請求不存東西、沒有任何頁面註冊 service worker。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const sw = readFileSync("sw.js", "utf8");
const code = sw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("★ /sw.js：一裝起來就啟用，啟用時清掉所有存的檔並註銷自己", () => {
  assert.match(code, /addEventListener\("install", function \(\) \{ self\.skipWaiting\(\); \}\)/, "不等舊的那支放手，馬上接手");
  assert.match(code, /addEventListener\("activate"/);
  assert.match(code, /caches\.keys\(\)[\s\S]*caches\.delete\(k\)/, "舊的那支存的檔全部清掉");
  assert.match(code, /await self\.registration\.unregister\(\);/, "把自己註銷");
  assert.ok(code.indexOf("caches.delete") < code.indexOf("registration.unregister"), "先清再註銷");
});

test("★ /sw.js：不攔任何請求、不存任何東西、不載別的程式", () => {
  assert.doesNotMatch(code, /addEventListener\(\s*["']fetch["']/, "不能有 fetch 的處理，不然又變成一支會給舊檔的");
  assert.doesNotMatch(code, /caches\.open|cache\.(put|add|addAll)|importScripts|workbox|clients\.claim|\.navigate\(/, "只清不存；也不強迫已經開著的頁面重新載入（有人可能正在打字）");
});

test("★ 沒有任何頁面註冊 service worker", () => {
  const skip = new Set([".git", "node_modules", "docs", "test", ".claude"]);
  const hits = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      if (skip.has(name)) continue;
      const p = join(dir, name), st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (/\.(html|js|mjs)$/.test(name) && p !== "sw.js" && /serviceWorker\s*\.\s*register/.test(readFileSync(p, "utf8"))) hits.push(p);
    }
  })(".");
  assert.deepEqual(hits, [], "這個網站不用 service worker；要做離線功能先問 Paul");
});
