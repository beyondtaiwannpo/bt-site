// 個人檔案重做的最後兩批（2027-02-10，supabase/migrations/2027-02-10-speaker-answered.sql）。
// Paul 2026-12-03 看過做法回「Yes, build it」的第 3、4 項：
//   3.「Alumni story becomes a tab; Settings loses its duplicate sections for outside people.」
//   4.「Event editor shows which speakers have answered.」
// 跑法：node --test test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../admin/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
// 2026-12-12：第 3 項的「校友頁」分頁拿掉了（每一種帳號的檔案一樣），test/profile-for-members.test.mjs 守著。
test("★ 活動編輯頁：每一位講者一句話，講他答了幾題、活動頁上看不看得到", () => {
  F.setLang("en");
  const sp = x => ({ id: "s1", person_id: "p1", display_name: "Demo Speaker", consent: true, answered: 0, shared: false, ...x });
  assert.equal(F.evSpeakerAnswers(sp({ person_id: null })), "", "沒連到名單的不講");
  assert.equal(F.evSpeakerAnswers(sp({ answered: undefined })), "", "遷移檔還沒跑就不講，不是印 0");
  assert.match(F.evSpeakerAnswers(sp()), /data-sp-ans="none"/);
  assert.match(F.evSpeakerAnswers(sp({ answered: 3, shared: true })), /data-sp-ans="shown"[^>]*>[^<]*3/);
  assert.match(F.evSpeakerAnswers(sp({ answered: 3, shared: false })), /data-sp-ans="unshared"/);
  assert.match(F.evSpeakerAnswers(sp({ answered: 2, shared: true, consent: false })), /data-sp-ans="hidden"/);
  // 收著的那一行也看得到（不用一位一位打開）
  assert.match(F.evSpeakerAnsTag(sp({ answered: 3, shared: true })), /class="tag[^"]*"[^>]*>[^<]*3/);
  assert.match(F.evSpeakerAnsTag(sp()), /class="tag draft"/);
  assert.equal(F.evSpeakerAnsTag(sp({ answered: undefined })), "");
  assert.equal(F.evSpeakerAnsTag(sp({ person_id: null })), "");
  F.setLang("zh");
  assert.match(F.evSpeakerAnswers(sp({ answered: 3, shared: true })), /3 題/);
});

test("★ 遷移檔的形狀：兩支函式、門沒有鬆、沒有新的表或政策", () => {
  const sql = read("supabase/migrations/2027-02-10-speaker-answered.sql");
  const body = sql.slice(0, sql.indexOf("\ncommit;"));
  assert.match(body, /^begin;/m);
  assert.doesNotMatch(body.replace(/^\s*--.*$/gm, ""), /create table|alter table|create policy|drop policy|insert into|delete from|\bupdate\s+public\./i, "不動表、不動政策、不改任何一列");
  // 講者答了幾題：照舊只給那一場的編輯者，算的是給講者的那幾套
  const ev = body.slice(body.indexOf("function public.event_speakers_list"));
  assert.match(ev, /if not public\.can_edit\(e\.workspace_id\) then raise exception 'not_event_editor'/);
  assert.match(ev, /'answered',[\s\S]*'speaker' = any \(f\.for_labels\)/);
  assert.match(ev, /'shared',/);
  assert.match(body, /revoke all on function public\.event_speakers_list\(uuid\) from public, anon;/);
  // 自己的檔案：多一格 page，只有校友、只有 BT 給過連結的人
  const my = body.slice(body.indexOf("function public.rc_my_profile()"), body.indexOf("function public.event_speakers_list"));
  assert.match(my, /'page',[\s\S]*pr\.role = 'alumni'[\s\S]*rc_profile_links/);
  assert.match(my, /where pe\.profile_id = auth\.uid\(\)/, "照舊只回自己的");
  assert.match(body, /revoke all on function public\.rc_my_profile\(\) from public, anon;/);
  assert.match(read("scripts/db/smoke.sh"), /2027-02-10-speaker-answered\.sql/, "smoke 的清單是寫死的，要補");
});
