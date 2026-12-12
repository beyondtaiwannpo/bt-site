// 幹部的檔案與設定合成 /profile/ 一頁（2026-12-12，profile/src/staff.js）。
// Paul：「right now it feels like 2 different things… I want it to be embedded into what we have, which is the setting, how that look,
// and there's gonna be different tab up there, and I only need one profile… I still need time zone, I still need team pages… I need language」。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";
import * as ST from "../profile/src/staff.js";
import * as T from "../profile/src/tour.js";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const SETS = [{ id: "s2", title: "同意", lang: "zh", for_labels: ["everyone"], questions: [{ id: "q-f", type: "consent", key: "offer_speak", label: "願意分享", config: {} }] }];
const DATA = { person: { name_zh: "測試幹部", name_en: "Test Cadre" }, profile: {}, contacts: { email: "a@example.com" }, sets: SETS };
const ROWS = { v: 1, schools: [], work: [] }, ME = { id: "u1", role: "cadre", email: "a@example.com", team: "Marketing Team", tz: "Asia/Taipei", public_profile: true, public_approved: true, title: "Associate · 2026-27" };
const mk = x => Object.assign(P.withRecord(P.fromServer(DATA, ROWS, { v: 1 }, { v: 1 }), ROWS, { v: 1, labels: [], events: [] }), x);
const page = (s, step, en) => { const v = { step, en, meta: { self: true, me: ME } }; v.staff = { head: ST.headHTML(s, v, ME), team: ST.teamHTML(ME, en), settings: ST.accountHTML(ME, {}, en) }; return P.formHTML(s, v); };

test("★ 幹部一頁四個分頁：檔案、題目、團隊頁、設定；別的帳號與拿連結的人沒有後面兩個", () => {
  assert.deepEqual(P.tabsOf(mk({ staff: true })).map(t => t.k), ["record", "set", "team", "settings"]);
  assert.deepEqual(P.tabsOf(mk()).map(t => t.k), ["record", "set"]);
  assert.deepEqual(P.tabsOf(Object.assign(P.blank(), { staff: true })).map(t => t.k), ["nomine", "team", "settings"], "名單還沒接上的幹部照樣改得到團隊頁與設定");
  const main = read("profile/src/main.js");
  assert.match(main, /if \(!S\.me \|\| S\.me\.role !== "cadre"\) return;/, "只有幹部才載 staff.js");
  assert.doesNotMatch(main, /^import .*staff\.js/m);
});

test("★ 每一個分頁最上面都一樣：照片、名字、email、語言；原本設定裡的每一樣都在", () => {
  for (const en of [false, true]) {
    const s = mk({ staff: true }), all = [1, 2, 3, 4].map(n => page(s, n, en));
    for (const h of all) {
      assert.match(h, /class="pf-me-pic"/); assert.match(h, /a@example\.com/); assert.match(h, /data-act="lang" data-lang="zh"/); assert.equal((h.match(/data-go="/g) || []).length, 4);
      assert.doesNotMatch(h, /[—–]|undefined|NaN|\{\w+\}/); assert.doesNotMatch(h, /data-nav="(signout|tour|lang)"/, "那一排連結只給別的帳號");
    }
    assert.match(all[2], /data-autosave="profile"/); assert.match(all[2], /value="Marketing Team" checked/); assert.match(all[2], /Associate · 2026-27/);
    assert.match(all[3], /data-act="tz-change"/); assert.match(all[3], /href="\.\.\/settings\/#story"/); assert.match(all[3], /data-act="signout"/);
    for (const h of all.slice(2)) { assert.doesNotMatch(h, /id="pf-form"|data-nav="save"/, "改了就存，不在表單裡，也沒有儲存"); }
    for (const h of all.slice(0, 2)) assert.match(h, /data-nav="save"/);
  }
});

test("★ 名字裡的字會跳脫；草稿不記「他是幹部」", () => {
  const s = mk({ staff: true, name_en: "<b>x" }), v = { en: true, meta: {} };
  assert.doesNotMatch(ST.headHTML(s, v, ME), /<b>x/);
  const box = {}; P.draftSave("t".repeat(64), s, 1, "", { setItem: (k, x) => { box[k] = x; }, getItem: () => null, removeItem() {} });
  assert.doesNotMatch(Object.values(box)[0], /"staff"/);
  P.draftSave("", s, 1, "", { setItem() { throw new Error("沒有 token 不該記"); } });
});

test("★ 舊的設定網址帶到這一頁，而且不會來回跳；小卡那一頁留著", () => {
  const m = read("settings/src/main.js");
  assert.match(m, /if \(S\.me\.role === "cadre" && S\.view !== "story"\) \{ location\.replace\(`\.\.\/profile\/\?lang=\$\{lang\(\)\}#settings`\); return; \}/);
  for (const f of ["profile/src/main.js", "profile/src/staff.js"]) assert.doesNotMatch(read(f), /location\.(replace|href)[^\n]*settings\//, f);
  assert.match(read("passport/src/strings.js"), /\.\.\/profile\/#team/); assert.match(read("availability/src/ui.js"), /\.\.\/profile\/#settings/);
});

test("第一次的導覽：幹部沒有上面那一排連結，所以最後一步講的是右下角那一顆", () => {
  const st = T.staffSteps(T.stepsFor(2)), last = st[st.length - 1];
  for (const en of [false, true]) assert.match(T.cardHTML(st, st.length - 1, en, ""), en ? /bottom right/ : /右下角/);
  assert.equal(last.k, "save"); assert.equal(st.length, T.stepsFor(2).length);
});
