// 「最近更新」每一則的截圖怎麼拍（2026-12-02）。成品放在 repo 最上層的 updates/，檔名寫在 updates.json 那一則的 shot 與 before。
//
// ⚠ 截圖是公開的（repo 與網站都是）。**一律在本機的示範資料上拍，不要拿正式站的畫面**：正式站的紀錄頁上是真人的名字。
//   這一支只連本機 Supabase（supabase start）與本機的網站，登入的是本機的示範帳號，密碼每次現產、不留下來。
//
// 用法（要先 supabase start，Chrome 要裝著）：
//   node scripts/updates-shots.mjs                      拍 updates/shots.json 裡的每一張
//   node scripts/updates-shots.mjs 2026-12-02-whats-new 只拍這幾則（id 開頭對得上的都算）
//   SHOT_ROOT=/某個舊版的資料夾 SHOT_SUFFIX=-before node scripts/updates-shots.mjs <id>
//       拍「改之前」：SHOT_ROOT 是 git worktree 出來的舊版，網站從那裡端，圖照樣存回這個 repo 的 updates/<id>-before.jpg
//
// updates/shots.json 一則一筆：{ id, path, as?, wait?, prep?, clip?, w?, h?, before? }
//   prep 裡可以叫 around(某一列, 上面留幾 px, 下面留幾 px)：只截主欄裡那一列附近（之前與現在那幾對用這個，並排的時候字才看得清楚）。
//   path 開哪一頁；as 用哪個示範帳號（預設 wsdemo-pres@example.com）；wait 等到這個 CSS 選擇器出現；
//   prep 是在頁面裡跑的一段 JS（點開某個分頁、捲到某一段）；clip 只截這個選擇器那一塊（沒給就截整個視窗）；
//   before: true 表示這一則拍「改之前」的時候也用同一筆設定（需要不一樣就寫 beforePrep、beforeClip、beforeWait）。
// 新加一則更新不一定要用這一支：自己截一張圖（示範資料！）存成 updates/<id>.jpg，在 updates.json 寫 "shot": "<id>.jpg" 就好。
import { spawn, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import http from "node:http";
import { extname } from "node:path";

const HERE = resolve(new URL("..", import.meta.url).pathname);
const ROOT = resolve(process.env.SHOT_ROOT || HERE), SUFFIX = process.env.SHOT_SUFFIX || "";
const PORT = Number(process.env.SHOT_PORT || 8791), CDP = Number(process.env.SHOT_CDP || 9344);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PATH = `${process.env.HOME}/.orbstack/bin:/opt/homebrew/bin:${process.env.PATH}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
const only = process.argv.slice(2);

const sb = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", env: { ...process.env, PATH }, stdio: ["ignore", "pipe", "ignore"] }));
if (!/^http:\/\/127\.0\.0\.1:/.test(sb.API_URL)) { console.error("這一支只准連本機的 Supabase，現在是 " + sb.API_URL); process.exit(1); }

// 本機的網站：檔案從 ROOT 端，只有 supabase-config.js 換成本機（跟 scripts/e2e/server.mjs 同一招）。
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
               ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
  if (p === "/shared/supabase-config.js") { res.writeHead(200, { "content-type": MIME[".js"], "cache-control": "no-store" }); return res.end(`export const SUPABASE_URL = "${sb.API_URL}";\nexport const SUPABASE_PUBLISHABLE_KEY = "${sb.ANON_KEY}";\n`); }
  const f = join(ROOT, p);
  if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); return res.end("not found"); }
  try { const body = readFileSync(f); res.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream", "cache-control": "no-store" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
});
await new Promise(r => server.listen(PORT, "127.0.0.1", r));
const base = `http://127.0.0.1:${PORT}`;

// 示範帳號的密碼：每次現產，用本機的管理 API 設上去，只活在這一次。
const pw = "shot-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
const admin = (path, opt = {}) => fetch(sb.API_URL + "/auth/v1/admin" + path, { ...opt, headers: { apikey: sb.SERVICE_ROLE_KEY, authorization: "Bearer " + sb.SERVICE_ROLE_KEY, "content-type": "application/json" } }).then(r => r.json());
const users = (await admin("/users?per_page=200")).users || [];
async function setPw(email) { const u = users.find(x => x.email === email); if (!u) throw new Error("本機沒有這個示範帳號：" + email); await admin("/users/" + u.id, { method: "PUT", body: JSON.stringify({ password: pw }) }); }

const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--remote-debugging-port=" + CDP, "--user-data-dir=" + mkdtempSync(join(tmpdir(), "bt-shots-")), "about:blank"], { stdio: "ignore" });
const getJSON = async (path, method = "GET") => (await fetch("http://127.0.0.1:" + CDP + path, { method })).json();
let code = 0;
try {
  let up = false; for (let i = 0; i < 80 && !up; i++) { try { await getJSON("/json/version"); up = true; } catch { await wait(250); } }
  if (!up) throw new Error("Chrome 沒起來");
  const tab = await getJSON("/json/new?about:blank", "PUT"), ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener("open", res, { once: true }); ws.addEventListener("error", rej, { once: true }); });
  let n = 0; const waiting = new Map();
  ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++n; waiting.set(id, m => m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result)); ws.send(JSON.stringify({ id, method, params })); });
  await send("Page.enable"); await send("Runtime.enable");
  // 英文畫面；「有沒有新的」那個橘點與導覽不要出來擋畫面。
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.confirm = () => true; try { localStorage.setItem("bt-lang", "en"); localStorage.setItem("bt-updates-seen", "x"); sessionStorage.setItem("bt-updates-top", "x"); } catch (e) {}` });
  const ev = async expr => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result.value; };
  const go = async url => { await send("Page.navigate", { url: base + "/" + url.replace(/^\//, "") }); await wait(500); };
  const until = async (expr, ms = 12000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await ev(`!!(${expr})`)) return true; } catch {} await wait(150); } return false; };

  let who = "";
  async function login(email) {
    if (who === email) return; await setPw(email);
    await go("privacy/"); await until("document.readyState==='complete'");
    const r = await ev(`(async()=>{const {supabase}=await import('/shared/supabase.js');await supabase.auth.signOut().catch(()=>{});const {error}=await supabase.auth.signInWithPassword({email:${JSON.stringify(email)},password:${JSON.stringify(pw)}});return error?error.message:'ok'})()`);
    if (r !== "ok") throw new Error("登不進去 " + email + "：" + r); who = email;
  }

  const shots = JSON.parse(readFileSync(join(HERE, "updates/shots.json"), "utf8")).shots.filter(s => !only.length || only.some(o => s.id.startsWith(o)));
  for (const s0 of shots) {
    const s = SUFFIX ? { ...s0, prep: s0.beforePrep ?? s0.prep, clip: s0.beforeClip ?? s0.clip, wait: s0.beforeWait ?? s0.wait, path: s0.beforePath ?? s0.path } : s0;
    if (SUFFIX && !s0.before) continue;
    try {
      if (s.as === "nobody") { if (who) { await go("privacy/"); await ev(`(async()=>{const {supabase}=await import('/shared/supabase.js');await supabase.auth.signOut()})()`); who = ""; } }
      else await login(s.as || "wsdemo-pres@example.com");
      const w = s.w || 1200, h = s.h || 780;
      await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: Number(process.env.SHOT_DSF || 1.25), mobile: false });
      await go("privacy/"); await go(s.path);   // 先離開再進來：只差 # 的網址 Chrome 不會重新載入
      if (!(await until(s.wait || "document.readyState==='complete'"))) console.log("  （等不到 " + s.wait + "，照拍）");
      await wait(700);
      if (s.prep) { const r = await ev(`(async()=>{const sleep=ms=>new Promise(r=>setTimeout(r,ms));const $=q=>document.querySelector(q);const $$=q=>[...document.querySelectorAll(q)];const around=(el,up,down)=>{const m=($('.main')||document.body).getBoundingClientRect(),r=el.getBoundingClientRect();window.__shotClip={x:Math.max(0,m.left-12),y:Math.max(0,r.top+scrollY-up),width:Math.min(m.width+24,innerWidth),height:r.height+up+down,scale:1}};const act=(a,t)=>$$('[data-act="'+a+'"]').find(e=>!t||e.textContent.replace(/\\s+/g,' ').trim().startsWith(t));const byText=(q,t)=>$$(q).find(e=>e.textContent.replace(/\\s+/g,' ').trim().startsWith(t));const until=async(f,ms=8000)=>{const t0=Date.now();while(Date.now()-t0<ms){if(f())return true;await sleep(120)}return false};${s.prep};return 'ok'})()`); if (r !== "ok") console.log("  prep:", r); await wait(600); }
      let clip;
      if (s.clip) clip = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(s.clip)});if(!e)return null;const r=e.getBoundingClientRect(),p=${Number(s.pad ?? 12)};return {x:Math.max(0,r.left+scrollX-p),y:Math.max(0,r.top+scrollY-p),width:Math.min(r.width+2*p,innerWidth),height:Math.min(r.height+2*p,${Number(s.maxH || 1100)}),scale:1}})()`);
      if (!clip) clip = await ev(`window.__shotClip || null`);
      // 只截一塊的時候，黏在視窗角落的那兩顆（回報、怎麼用）會被拍進圖的中間，先藏起來
      if (clip) await ev(`document.querySelectorAll('.fb-fab, #bt-tour').forEach(e=>{e.style.visibility='hidden'})`);
      if (s.clip && !clip) console.log("  （找不到要截的那一塊 " + s.clip + "，改截整個視窗）");
      await wait(250);
      const png = await send("Page.captureScreenshot", { format: "jpeg", quality: 80, ...(clip ? { clip, captureBeyondViewport: true } : {}) });
      const out = join(HERE, "updates", s.id + SUFFIX + ".jpg"); writeFileSync(out, Buffer.from(png.data, "base64"));
      console.log("ok   " + s.id + SUFFIX + ".jpg  " + Math.round(Buffer.from(png.data, "base64").length / 1024) + " KB");
    } catch (e) { code = 1; console.log("FAIL " + s.id + "：" + e.message); }
  }
} catch (e) { code = 1; console.error(e.message); }
finally { chrome.kill(); server.close(); }
process.exit(code);
