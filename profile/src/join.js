// /profile/?j=… 公開連結：名單上還沒有的人，自己把自己加進名單（2026-12-11，資料庫 supabase/migrations/2027-03-07-open-links.sql）。
// Paul：「I'm building the link for entire stranger that can build a new person in the databases. So yeah, build that.」
//
// 這一支只管那一步：名字、email、滿 18 歲了沒、同意。未滿 18 歲再問學校與高中畢業年。
// 送出之後畫面只有兩種（滿 18：請收信；未滿 18：收到了），**跟那個 email 在不在名單上無關**，資料庫回的也一樣。
// 滿 18 歲的人收到信、用那個 email 登入之後，就回到 /profile/（沒有 ?j=），那是 main.js 原本那一條路，這一支不管。
// ⚠ 這一頁沒登入。讀用 rc_public_join_info(連結)，送用 rc_public_join(連結, 資料)，門都在資料庫。
// 上半是純函式（test/open-links.test.mjs 測的），下半 start() 才碰畫面與資料庫。
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const STR = {
  title:      ["留下你的資料", "Leave your details"],
  lead:       ["填好之後，Beyond Taiwan 的名單上就有你。之後有活動、或我們需要找你，會用這個 email 聯絡你。", "Once you fill this in, you are on Beyond Taiwan's list. When there is an event, or we need to reach you, we will use this email."],
  name:       ["名字", "Name"],
  nameHelp:   ["中文或英文都可以。", "Chinese or English, either is fine."],
  email:      ["Email", "Email"],
  emailHelp:  ["我們會寄一封信到這裡，請填你自己收得到的。", "We will send an email here, so use one you can open yourself."],
  age:        ["你滿 18 歲了嗎？", "Are you 18 or older?"],
  ageYes:     ["滿 18 歲了", "Yes, I am 18 or older"],
  ageNo:      ["還沒滿 18 歲", "No, I am under 18"],
  minorNote:  ["還沒滿 18 歲的話，我們只留你的名字、email、學校與畢業年，不會放在任何對外的頁面。", "If you are under 18, we only keep your name, email, school and graduation year. None of it goes on any public page."],
  school:     ["學校", "School"],
  gradYear:   ["高中哪一年畢業（西元）", "High school graduation year"],
  gradHelp:   ["還沒畢業就填預計的那一年，例如 {y}。", "If you have not graduated yet, give the year you expect to, for example {y}."],
  agree:      ["我同意 Beyond Taiwan 保存我填的這些資料，用來聯絡我。", "I agree that Beyond Taiwan may keep what I filled in here and use it to contact me."],
  agreeHelp:  ["怎麼保存、怎麼刪除，寫在", "How we keep it and how to have it deleted is in our"],
  privacy:    ["隱私政策", "Privacy Policy"],
  send:       ["送出", "Send"],
  sending:    ["送出中…", "Sending…"],
  sentTitle:  ["請到信箱收信", "Check your email"],
  sentBody:   ["我們寄了一封信到 {email}。按信裡的按鈕，用這個 email 登入，就可以繼續填你的資料。", "We sent an email to {email}. Use the button in it and sign in with this email to carry on filling in your details."],
  sentMore:   ["幾分鐘內沒收到的話，看一下垃圾信匣。如果這個 email 以前就有 Beyond Taiwan 的帳號，直接登入就可以。", "If nothing arrives in a few minutes, check your spam folder. If this email already has a Beyond Taiwan account, just sign in."],
  signIn:     ["登入", "Sign in"],
  minorTitle: ["收到了，謝謝你", "Got it, thank you"],
  minorBody:  ["之後想報名活動，用同一個 email 註冊學生帳號就可以。", "When you want to sign up for an event, register a student account with the same email."],
  register:   ["註冊或登入", "Register or sign in"],
  closed:     ["這條連結現在不能用。可能是過期了、收滿了，或被收回了。請跟給你連結的人再要一次。", "This link is not working right now. It may have expired, filled up or been withdrawn. Please ask whoever sent it for a new one."],
  loading:    ["載入中…", "Loading…"],
  e_bad_name:      ["請填你的名字。", "Please enter your name."],
  e_bad_email:     ["這個 email 看起來不對，再檢查一次。", "That email does not look right. Please check it."],
  e_need_age:      ["請選一個。", "Please choose one."],
  e_need_school:   ["請填你的學校。", "Please enter your school."],
  e_bad_grad_year: ["請填四位數的西元年，{a} 到 {b} 之間。", "Please enter a four-digit year between {a} and {b}."],
  e_need_agree:    ["要勾這一格才能送出。", "Please tick this box to send."],
  e_too_many:      ["現在太多人在填，請過一陣子再試。", "Too many people are filling this in right now. Please try again in a while."],
  e_network:       ["連不上網路，請再試一次。", "Could not connect. Please try again."],
  e_unknown:       ["送不出去，請再試一次。還是不行的話，請跟給你連結的人說一聲。", "That did not go through. Please try again, and if it still fails, tell whoever sent you the link."],
};
export const t = (k, en, vars) => {
  let s = (STR[k] || ["", ""])[en ? 1 : 0];
  for (const v of Object.keys(vars || {})) s = s.split("{" + v + "}").join(String(vars[v]));
  return s;
};

export const blank = () => ({ name: "", email: "", adult: "", school: "", grad_year: "", agree: false });
// 連結上的碼：資料庫發的是 32 個十六進位的字。不像的就不用問資料庫。
export const looksLikeToken = s => /^[0-9a-f]{32}$/i.test(String(s || ""));
// 換語言的網址：帶著同一條連結。
export const langHref = (token, lang) => `?j=${encodeURIComponent(token)}&lang=${lang === "en" ? "en" : "zh"}`;

// 送之前先在這裡看一次（規則跟資料庫同一套；資料庫還會再擋一次）。回 { 欄位: 錯誤代號 }。
export function validate(f, year) {
  const e = {}, y = Number(year) || new Date().getFullYear();
  const name = String(f.name || "").trim(), email = String(f.email || "").trim();
  if (!name || name.length > 80) e.name = "bad_name";
  if (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) e.email = "bad_email";
  if (f.adult !== "yes" && f.adult !== "no") e.adult = "need_age";
  if (f.adult === "no") {
    const school = String(f.school || "").trim();
    if (!school || school.length > 120) e.school = "need_school";
    const gy = String(f.grad_year || "").trim();
    if (!/^\d{4}$/.test(gy) || Number(gy) < y || Number(gy) > y + 7) e.grad_year = "bad_grad_year";
  }
  if (!f.agree) e.agree = "need_agree";
  return e;
}
// 送給資料庫的那一包。滿 18 歲的不送學校與畢業年（就算格子裡有殘留的字）。
export function payload(f, en) {
  const adult = f.adult === "yes";
  const p = { name: String(f.name || "").trim(), email: String(f.email || "").trim(), adult, agree: !!f.agree, lang: en ? "en" : "zh" };
  if (!adult) { p.school = String(f.school || "").trim(); p.grad_year = String(f.grad_year || "").trim(); }
  return p;
}
// 資料庫丟回來的錯誤 → { code, field }。closed_link 是整條連結不能用，不屬於哪一格。
const FIELD = { bad_name: "name", bad_email: "email", need_age: "adult", need_school: "school", bad_grad_year: "grad_year", need_agree: "agree" };
export function parseError(err) {
  const m = String((err && err.message) || err || "");
  for (const c of ["closed_link", "too_many", "bad_name", "bad_email", "need_age", "need_school", "bad_grad_year", "need_agree"]) if (m.includes(c)) return { code: c, field: FIELD[c] || "" };
  if (/failed to fetch|networkerror|load failed|network request failed|fetch failed|no_client/i.test(m)) return { code: "network", field: "" };
  return { code: "unknown", field: "" };
}

const errLine = (field, code, en, year) => `<p class="pf-err" id="pj-${field}-e" role="alert"${code ? "" : " hidden"}>${code ? esc(t("e_" + code, en, { a: year, b: year + 7 })) : ""}</p>`;
const input = (field, type, label, help, value, code, en, year, more) => `<div class="pf-f${code ? " pf-bad" : ""}">
    <label class="pf-l" for="pj-${field}">${esc(label)}</label>${help ? `<p class="pf-h" id="pj-${field}-h">${esc(help)}</p>` : ""}
    <input type="${type}" id="pj-${field}" name="${field}" value="${esc(value)}" aria-required="true"${help ? ` aria-describedby="pj-${field}-h"` : ""}${code ? ' aria-invalid="true"' : ""}${more || ""}>
    ${errLine(field, code, en, year)}</div>`;

// 那一步的畫面。v：{ form, errors, msg, busy, year }。
export function formHTML(v, en) {
  const f = v.form, e = v.errors || {}, y = v.year;
  const radio = (val, label) => `<label class="pf-opt" for="pj-adult-${val}"><input type="radio" id="pj-adult-${val}" name="adult" value="${val}"${f.adult === val ? " checked" : ""}><span><b>${esc(label)}</b></span></label>`;
  return `<form id="pj-form" class="pf-card" novalidate>
    <h2 id="pf-h" tabindex="-1">${esc(t("title", en))}</h2>
    <p class="pf-lead">${esc(t("lead", en))}</p>
    ${v.msg ? `<p class="pf-err" role="alert">${esc(v.msg)}</p>` : ""}
    ${input("name", "text", t("name", en), t("nameHelp", en), f.name, e.name, en, y, ' maxlength="80" autocomplete="name"')}
    ${input("email", "email", t("email", en), t("emailHelp", en), f.email, e.email, en, y, ' maxlength="200" autocomplete="email" inputmode="email" spellcheck="false"')}
    <fieldset class="pf-f pj-age${e.adult ? " pf-bad" : ""}"><legend class="pf-l">${esc(t("age", en))}</legend>
      <div class="pj-opts">${radio("yes", t("ageYes", en))}${radio("no", t("ageNo", en))}</div>
      ${errLine("adult", e.adult, en, y)}</fieldset>
    <div class="pj-minor" id="pj-minor"${f.adult === "no" ? "" : " hidden"}>
      <p class="pf-h">${esc(t("minorNote", en))}</p>
      ${input("school", "text", t("school", en), "", f.school, e.school, en, y, ' maxlength="120" autocomplete="organization"')}
      ${input("grad_year", "text", t("gradYear", en), t("gradHelp", en, { y: y + 2 }), f.grad_year, e.grad_year, en, y, ' maxlength="4" inputmode="numeric" pattern="[0-9]*"')}
    </div>
    <div class="pf-f${e.agree ? " pf-bad" : ""}"><label class="pf-opt" for="pj-agree"><input type="checkbox" id="pj-agree" name="agree"${f.agree ? " checked" : ""} aria-required="true"${e.agree ? ' aria-invalid="true"' : ""}><span><b>${esc(t("agree", en))}</b><span class="pf-oh">${esc(t("agreeHelp", en))} <a href="../privacy/?lang=${en ? "en" : "zh"}" target="_blank" rel="noopener">${esc(t("privacy", en))}</a>${en ? "." : "。"}</span></span></label>
      ${errLine("agree", e.agree, en, y)}</div>
    <div class="pf-nav"><button type="submit" class="btn"${v.busy ? " disabled" : ""}>${esc(t(v.busy ? "sending" : "send", en))}</button></div>
  </form>`;
}
// 送出之後。滿 18：請收信；未滿 18：收到了。兩種都不講那個 email 原本在不在名單上。
export function sentHTML(adult, email, en) {
  return adult
    ? `<div class="pf-card pf-done"><h2 id="pf-h" tabindex="-1">${esc(t("sentTitle", en))}</h2>
        <p class="pf-lead">${esc(t("sentBody", en, { email }))}</p><p class="pf-h">${esc(t("sentMore", en))}</p>
        <div class="pf-nav"><a class="btn ghost" href="../app/?lang=${en ? "en" : "zh"}">${esc(t("signIn", en))}</a></div></div>`
    : `<div class="pf-card pf-done"><h2 id="pf-h" tabindex="-1">${esc(t("minorTitle", en))}</h2>
        <p class="pf-lead">${esc(t("minorBody", en))}</p>
        <div class="pf-nav"><a class="btn ghost" href="../app/?lang=${en ? "en" : "zh"}">${esc(t("register", en))}</a></div></div>`;
}
export const closedHTML = en => `<div class="warn" role="alert">${esc(t("closed", en))}</div>`;

// ── 下面才碰畫面與資料庫 ─────────────────────────────────────────────────
// o：{ supabase, root（回那個節點的函式）, isEn（現在是不是英文）, token }
export function start(o) {
  const S = { view: "loading", form: blank(), errors: {}, msg: "", busy: false, adult: false, email: "", year: new Date().getFullYear() };
  const en = () => !!o.isEn();
  const read = () => {
    const f = document.getElementById("pj-form"); if (!f) return;
    const el = f.elements, a = f.querySelector('input[name="adult"]:checked');
    S.form = { name: el.name.value, email: el.email.value, adult: a ? a.value : "", school: el.school.value, grad_year: el.grad_year.value, agree: el.agree.checked };
  };
  const render = () => {
    const el = o.root(); if (!el) return;
    el.innerHTML = S.view === "closed" ? closedHTML(en()) : S.view === "sent" ? sentHTML(S.adult, S.email, en())
      : S.view === "form" ? formHTML({ form: S.form, errors: S.errors, msg: S.msg, busy: S.busy, year: S.year }, en()) : `<p class="mini">${esc(t("loading", en()))}</p>`;
  };
  const land = () => {
    const bad = document.querySelector('#pj-form [aria-invalid="true"], #pj-form .pf-bad input'), h = document.getElementById("pf-h");
    if (bad) { bad.focus(); return; }
    window.scrollTo(0, 0); if (h) h.focus({ preventScroll: true });
  };
  const langLink = () => { const a = document.getElementById("lang"); if (a) a.setAttribute("href", langHref(o.token, en() ? "zh" : "en")); };

  async function send() {
    if (S.busy) return;
    read();
    S.errors = validate(S.form, S.year); S.msg = "";
    if (Object.keys(S.errors).length) { render(); land(); return; }
    S.busy = true; render();
    try {
      const { data, error } = await o.supabase.rpc("rc_public_join", { p_token: o.token, p: payload(S.form, en()) });
      if (error) throw error;
      S.adult = !!(data && data.adult); S.email = S.form.email.trim(); S.view = "sent";
    } catch (err) {
      const pe = parseError(err);
      if (pe.code === "closed_link") S.view = "closed";
      else if (pe.field) S.errors = { [pe.field]: pe.code };
      else S.msg = t("e_" + pe.code, en());
    }
    S.busy = false; render(); land();
  }

  document.addEventListener("submit", e => { if (e.target && e.target.id === "pj-form") { e.preventDefault(); send(); } });
  // 選了滿不滿 18 歲：把學校與畢業年那一塊打開或收起來（不重畫，打到一半的格子不會跑掉）。打字就把那一格的錯誤收起來。
  const onInput = e => {
    const el = e.target; if (!el || !el.closest || !el.closest("#pj-form") || !el.name) return;
    if (el.name === "adult") { const m = document.getElementById("pj-minor"); if (m) m.hidden = el.value !== "no"; }
    if (S.errors[el.name]) {
      delete S.errors[el.name];
      const line = document.getElementById("pj-" + el.name + "-e"), box = el.closest(".pf-f");
      if (line) { line.hidden = true; line.textContent = ""; }
      if (box) box.classList.remove("pf-bad");
      el.removeAttribute("aria-invalid");
    }
  };
  document.addEventListener("input", onInput);
  document.addEventListener("change", onInput);
  document.addEventListener("bt-lang", () => {
    read(); S.msg = "";
    try { history.replaceState(null, "", langHref(o.token, en() ? "en" : "zh")); } catch (e) { /* 換不了網址不影響填寫 */ }
    langLink(); render();
  });
  langLink();

  (async () => {
    try {
      if (!looksLikeToken(o.token)) { S.view = "closed"; render(); return; }
      if (!o.supabase) throw new Error("no_client");
      const { data, error } = await o.supabase.rpc("rc_public_join_info", { p_token: o.token });
      if (error) throw error;
      S.view = data && data.state === "open" ? "form" : "closed";
    } catch (e) { S.view = "closed"; }
    render();
  })();
}
