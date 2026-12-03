// 講者卡與名單都沒有照片，就用他帳號上的大頭照（2026-12-03）。
// Paul：「Why is my avatar still not showing at the events page? Also, Vicky and Eva, I uploaded their picture and I saw I fixed this, but it's not fixed.」
// 資料庫那一半在 supabase/migrations/2027-02-08-speaker-account-avatar.sql，真的跑在 scripts/db/smoke.sh 最後一段；這裡守字與畫面。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as F from "../admin/src/ui.js";
import * as PUB from "../events/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SQL = read("supabase/migrations/2027-02-08-speaker-account-avatar.sql");
const code = SQL.replace(/--[^\n]*/g, "");
const body = name => { const a = code.indexOf("create or replace function public." + name + "("); assert.ok(a >= 0, name); return code.slice(a, code.indexOf("$$;", a)); };
const strip = s => s.replace(/\s+/g, " ");
const PEOPLE = "(select ph.photo_url from rc_profiles ph join people pp on pp.id = ph.person_id where ph.person_id = s.person_id and pp.forgotten_at is null and ph.photo_url ~ '^https://')";
const ACCT = "(select pr.avatar from people pa join profiles pr on pr.id = pa.profile_id where pa.id = s.person_id and pa.forgotten_at is null and pr.role in ('cadre', 'alumni', 'connection') and pr.avatar ~ '^(https://|data:image/(jpeg|png|webp);base64,)')";
const AV = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

test("★ 資料庫：對外那一支，照片照講者卡、名單、帳號的大頭照排；除了那一格，跟 2027-01-14 那一版一個字都一樣", () => {
  const pub = strip(body("public_event_extras"));
  assert.ok(pub.includes(`'photo_url', coalesce(s.photo_url, ${PEOPLE}, ${ACCT}))`), "三層的順序");
  const old = read("supabase/migrations/2027-01-14-speaker-people-photo.sql").replace(/--[^\n]*/g, "");
  const oa = old.indexOf("create or replace function public.public_event_extras("), oldFn = strip(old.slice(oa, old.indexOf("$$;", oa)));
  assert.equal(pub.replace(`, ${ACCT}))`, "))"), oldFn, "其他的門（上架、放在對外頁、職稱與故事要本人同意）一個字都沒改");
  assert.match(code, /revoke all on function public\.public_event_extras\(text\) from public;\s*grant execute on function public\.public_event_extras\(text\) to anon, authenticated;/);
});

test("★ 資料庫：後台那一支門沒變，people_photo 也照名單、帳號的順序", () => {
  const list = strip(body("event_speakers_list"));
  assert.ok(list.includes(`'people_photo', case when s.consent or v_view then coalesce( ${PEOPLE}, ${ACCT}) end)`), "回的時機沒變，多一層帳號");
  assert.match(list, /if not public\.can_edit\(e\.workspace_id\) then raise exception 'not_event_editor'/);
  assert.match(code, /revoke all on function public\.event_speakers_list\(uuid\) from public, anon;\s*grant execute on function public\.event_speakers_list\(uuid\) to authenticated;/);
  assert.doesNotMatch(code, /create table|alter table|create policy|drop policy|storage\.|\bupdate public\.|\binsert into|\bdelete from/, "沒有新的表、政策，不改任何一列資料");
  assert.equal((code.match(/create or replace function/g) || []).length, 2, "只重寫兩支");
  assert.match(SQL, /^begin;$/m); assert.match(SQL, /^commit;$/m); assert.match(SQL, /'OVERALL'/); assert.match(SQL, /'還是沒有照片：'/, "沒有照片的每一位印一列原因");
});

test("★ 對外頁：帳號的大頭照（data:image 的 jpeg、png、webp）畫得出來；其他的照舊不畫", () => {
  const h = PUB.speakersHTML({ speakers: [{ name: "Paul", school: "Vanderbilt University", photo_url: AV }, { name: "Eva", school: "Cornell", photo_url: null }] }, "en");
  assert.ok(h.includes(`src="${AV}"`)); assert.equal((h.match(/<img /g) || []).length, 1);
  for (const bad of ["data:image/svg+xml;base64,PHN2Zz4=", "data:text/html;base64,PGI+", "http://x/a.jpg", "javascript:alert(1)"])
    assert.doesNotMatch(PUB.speakersHTML({ speakers: [{ name: "X", photo_url: bad }] }, "zh"), /<img /, bad);
  for (const ok of ["https://x/a.jpg", "data:image/png;base64,iVBOR", "data:image/webp;base64,UklGR"]) assert.ok(PUB.SPEAKER_PHOTO_RE.test(ok), ok);
});

test("★ 後台的講者卡：名單沒有、帳號有大頭照，也講「現在用的是他的照片」", () => {
  F.setLang("zh");
  assert.match(F.evPeoplePhotoNote({ person_id: "p1", photo_url: null, people_photo: AV }), /ev-sp-pnote/);
  assert.equal(F.evPeoplePhotoNote({ person_id: "p1", people_photo: "data:image/svg+xml;base64,PHN2Zz4=" }), "");
  assert.equal(F.evPeoplePhotoNote({ person_id: null, people_photo: AV }), "");
});
