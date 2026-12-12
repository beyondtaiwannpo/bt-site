// /profile/?j=… 公開連結：名單上還沒有的人，自己把自己加進名單（2026-12-11）。
// Paul：「I'm building the link for entire stranger that can build a new person in the databases. So yeah, build that.」
// 同一天晚上改成跟個人連結同一頁、一次填完（Paul：「can we not just make this page the … pages we make in the personal links?」）：
//   表單本身在 ./ui.js（joinState、joinPayload、askHTML），載入與存在 ./main.js（bootJoin、saveJoin），
//   這一支只剩連結長什麼樣子、存好之後的那一張畫面、資料庫丟回來的錯誤。
// 再晚一點改成分段存（Paul：「create that order sequence as well」）：第一頁存好才建人、開登入，後面的分頁才打開。
// 資料庫：rc_public_join_form（讀題目）、rc_public_join_step（存，2027-03-14-link-order-and-age.sql）。
// ⚠ 存好之後的畫面只有一種，**跟那個 email 在不在名單上無關**，資料庫回的也一樣。
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const STR = {
  sentTitle:  ["收到了，謝謝你", "Got it, thank you"],
  sentBody:   ["你填的內容已經存好了。登入用的是 {email}，按下面登入，之後就可以改你的答案、放照片、看我們最新的活動。", "What you filled in has been saved. Your sign-in uses {email}. Sign in below to change your answers, add photos and see our latest events."],
  sentMore:   ["我們也會寄一封信到這個 email，之後從信裡的按鈕登入也可以。幾分鐘內沒收到的話，看一下垃圾信匣。如果這個 email 以前就有 Beyond Taiwan 的帳號，直接登入就可以。", "We will also send an email there, and you can sign in from its button later. If nothing arrives in a few minutes, check your spam folder. If this email already has a Beyond Taiwan account, just sign in."],
  signIn:     ["登入", "Sign in"], edit: ["回去改", "Go back and edit"],
  closed:     ["這條連結現在不能用。可能是過期了、收滿了，或被收回了。請跟給你連結的人再要一次。", "This link is not working right now. It may have expired, filled up or been withdrawn. Please ask whoever sent it for a new one."],
  e_too_many: ["現在太多人在填，請過一陣子再試。你打的內容都還在。", "Too many people are filling this in right now. Please try again in a while. Everything you typed is still here."],
  e_network:  ["連不上網路，請再試一次。你打的內容都還在。", "Could not connect. Please try again. Everything you typed is still here."],
  e_unknown:  ["送不出去，請再試一次。還是不行的話，請跟給你連結的人說一聲。", "That did not go through. Please try again, and if it still fails, tell whoever sent you the link."],
};
export const t = (k, en, vars) => {
  let s = (STR[k] || ["", ""])[en ? 1 : 0];
  for (const v of Object.keys(vars || {})) s = s.split("{" + v + "}").join(String(vars[v]));
  return s;
};

// 連結上的碼：資料庫發的是 32 個十六進位的字。不像的就不用問資料庫。
export const looksLikeToken = s => /^[0-9a-f]{32}$/i.test(String(s || ""));
// 換語言的網址：帶著同一條連結。
export const langHref = (token, lang) => `?j=${encodeURIComponent(token)}&lang=${lang === "en" ? "en" : "zh"}`;

// 資料庫丟回來的錯誤 → { code, field, error }。field 是畫面上的那一格，error 是 ui.js 的 ERR 認得的代碼；closed_link 是整條連結不能用，不屬於哪一格。
const FIELD = { bad_name: ["name_en", "need_name"], bad_email: ["contacts.email", "bad_email"] };
export function parseError(err) {
  const m = String((err && err.message) || err || "");
  for (const c of ["closed_link", "too_many", ...Object.keys(FIELD)]) if (m.includes(c)) return { code: c, field: (FIELD[c] || [""])[0], error: (FIELD[c] || ["", ""])[1] };
  if (/failed to fetch|networkerror|load failed|network request failed|fetch failed|no_client/i.test(m)) return { code: "network", field: "", error: "" };
  return { code: "unknown", field: "", error: "" };
}

// 登入那一顆的網址：invite=mine 是「用我剛剛填的 email 登入，登入之後接上我的紀錄」（app/src/main.js 的 rc_claim_by_email）。
export const signInHref = en => `../app/?invite=mine&lang=${en ? "en" : "zh"}`;
// 存好之後。不講那個 email 原本在不在名單上。
export function sentHTML(email, en) {
  return `<div class="pf-card pf-done"><h1 id="pf-h" tabindex="-1">${esc(t("sentTitle", en))}</h1>
    <p class="pf-lead">${esc(t("sentBody", en, { email }))}</p><p class="pf-h">${esc(t("sentMore", en))}</p>
    <div class="pf-nav"><a class="btn" href="${esc(signInHref(en))}">${esc(t("signIn", en))}</a><button type="button" class="btn ghost" data-nav="edit">${esc(t("edit", en))}</button></div></div>`;
}
export const closedHTML = en => `<div class="warn" role="alert">${esc(t("closed", en))}</div>`;
