// 每一場活動自己選講者卡上顯示哪幾套題目（2026-12-17，資料庫 2027-03-20-event-speaker-sets.sql）。跑法：node --test test/*.test.mjs
// Paul：「different event I might have different set of things I wanna show right?」→「yeah build that under speaker ok we can choose what set of questions are being shown」。
// 這一支守三件事：
//   1. 後台講者那一塊上面多一塊勾選：一套一格加內建六題，沒選過就全部勾著，一套都沒勾有一句提醒，遷移檔沒跑印一句話。
//   2. 勾完存什麼：全部勾著存 null（之後新開的那一套也會自己出現），不然存勾著的那幾格。
//   3. 約定：遷移檔、資料層、main.js、smoke.sh 之間的名字對得上（資料庫那一半在 scripts/db/smoke.sh）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../admin/src/ui.js";

F.setLang("zh");
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const A = "b7a1c0de-0000-4000-8000-000000000001", B = "e5000000-0000-4000-8000-000000000001";
const SETS = [{ id: A, title: "講者的故事題", lang: "zh", status: "open", n: 4 }, { id: B, title: "Speaker <b>", lang: "en", status: "closed", n: 1 }];
const boxes = h => [...h.matchAll(/<input type="checkbox" data-act="ev-sp-set" value="([^"]+)"( checked)?/g)].map(m => m[1] + (m[2] ? "+" : "-"));

test("還在載不畫；遷移檔沒跑印一句話，不擋講者", () => {
  assert.equal(F.evSpeakerSetsHTML(undefined, false), "");
  assert.match(F.evSpeakerSetsHTML(null, false), /2027-03-20-event-speaker-sets\.sql/);
  assert.doesNotMatch(F.evSpeakerSetsHTML(null, false), /type="checkbox"/);
});
test("沒選過：每一套加內建六題，全部勾著", () => {
  const h = F.evSpeakerSetsHTML({ picked: null, sets: SETS }, false);
  assert.deepEqual(boxes(h), [A + "+", B + "+", "builtin+"]);
  assert.match(h, /4 題/);
  assert.match(h, /1 題・英文・沒有開放/, "語言與沒開放寫在名稱後面");
  F.setLang("en"); assert.match(F.evSpeakerSetsHTML({ picked: null, sets: SETS }, false), /1 question・English/); F.setLang("zh");
  assert.match(h, /內建六題/);
  assert.match(h, /Speaker &lt;b&gt;/, "名稱先逃脫");
  assert.doesNotMatch(h, /點不開/);
});
test("選過：只有選的那幾格勾著；一格都沒勾有一句提醒；忙的時候不能按", () => {
  assert.deepEqual(boxes(F.evSpeakerSetsHTML({ picked: [B, "builtin"], sets: SETS }, false)), [A + "-", B + "+", "builtin+"]);
  const none = F.evSpeakerSetsHTML({ picked: [], sets: SETS }, false);
  assert.deepEqual(boxes(none), [A + "-", B + "-", "builtin-"]);
  assert.match(none, /點不開/);
  assert.match(F.evSpeakerSetsHTML({ picked: null, sets: SETS }, true), /checked disabled/);
  assert.deepEqual(boxes(F.evSpeakerSetsHTML({ picked: null, sets: [] }, false)), ["builtin+"], "一套給講者的都沒有，還有內建六題");
});
test("勾完存什麼：全部勾著是 null，不然照畫面的順序存勾著的", () => {
  const all = F.evSpeakerSetValues({ sets: SETS });
  assert.deepEqual(all, [A, B, "builtin"]);
  assert.equal(F.evSpeakerSetsPick(all, ["builtin", B, A]), null);
  assert.deepEqual(F.evSpeakerSetsPick(all, ["builtin", A]), [A, "builtin"]);
  assert.deepEqual(F.evSpeakerSetsPick(all, []), []);
});
test("講者那一塊最上面就是這一塊", () => {
  const ev = { id: "e1", slug: "x", status: "published" };
  const h = F.eventSpeakersHTML(ev, [], true, false, { spSets: { picked: null, sets: SETS } });
  assert.ok(h.indexOf("data-sp-sets") > -1 && h.indexOf("data-sp-sets") < h.indexOf(F.T("ev.spNone")));
  assert.equal(F.eventSpeakersHTML(ev, [], false, false, { spSets: { picked: null, sets: SETS } }), "", "改不動的人整塊不畫");
});
test("約定：名字對得上", () => {
  const sql = read("supabase/migrations/2027-03-20-event-speaker-sets.sql"), data = read("admin/src/data.js"), main = read("admin/src/main.js"), smoke = read("scripts/db/smoke.sh");
  for (const fn of ["event_speaker_sets", "set_event_speaker_sets"]) {
    assert.ok(sql.includes(`function public.${fn}(`), fn);
    assert.ok(data.includes(`"${fn}"`), "資料層叫 " + fn);
  }
  assert.ok(sql.includes(`'${F.EV_SP_BUILTIN}' = any (e.speaker_sets)`), "內建六題的代號兩邊一樣");
  assert.ok(sql.includes("x <> 'builtin'"));
  assert.match(main, /act === "ev-sp-set"/);
  assert.match(main, /reloadEventSpeakerSets\(one\.id\)/);
  assert.ok(smoke.includes("2027-03-20-event-speaker-sets.sql"));
  for (const e of ["bad_speaker_set", "too_many_speaker_sets"]) assert.ok(sql.includes(e) && data.includes(`"${e}"`), e + " 有人話");
});
