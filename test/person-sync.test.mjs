// 一個人的頁面：標籤、出席、當講者、配對排成同一份（2026-12-02）。跑法：node --test test/*.test.mjs
// Paul：「I want to make the participation, speaking pairs, and labels more synchronized… If we edit them as speaker, there's supposed to be
//   one participation event tied to that speaker label. But right now, they seem pretty separated to me.」
// 這一支守：
//   1. 每一個標籤底下是哪幾筆紀錄（labelRecords）：講者同一場只算一筆；當過 mentor 但沒記對象的那一期標得出來。
//   2. 「出席」那一張（participationRows）：出席、活動頁的講者、配對一場一個身分一列。
//   3. 畫面：管的人有「再加一筆」「補上配對」「加一組配對」，看的人一顆都沒有；加進一場活動會多問主題或對象。
//   4. 存：講者記的是活動頁的那一筆（rc_speaker_set），資料庫還沒有那一支就退回舊的做法並講一聲。
//   5. 遷移檔：加的時候「放在對外頁」不勾、不碰出席紀錄。
// 資料全是假的，沒有真人。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as UI from "../admin/records/src/ui.js";
import { says } from "../admin/records/src/data.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const count = (h, re) => (h.match(re) || []).length;
UI.setLang("en");

// 一位假的人：當過兩期 mentor（只有一期記了對象）、兩場講者（一場在活動頁、一場是以前記成出席的）、一場志工、一屆幹部。
const EVENTS = [
  { id: "talk27", slug: "talk-27", title_en: "Talk 2027", title_zh: "Talk 2027", kind: "info-session", term_id: "2026-27", starts_at: "2027-01-10T02:00:00Z" },
  { id: "talk25", slug: "talk-25", title_en: "Talk 2025", title_zh: "Talk 2025", kind: "info-session", term_id: "2024-25", starts_at: "2025-03-01T02:00:00Z" },
  { id: "ms24", slug: "ms-24", title_en: "Spring 2024 Mentorship", title_zh: "Spring 2024 Mentorship", kind: "mentorship-term", term_id: "2023-24", starts_at: "2024-02-01T02:00:00Z" },
  { id: "ms23", slug: "ms-23", title_en: "Fall 2023 Mentorship", title_zh: "Fall 2023 Mentorship", kind: "mentorship-term", term_id: "2023-24", starts_at: "2023-09-01T02:00:00Z" },
  { id: "camp", slug: "camp", title_en: "Summer Camp", title_zh: "Summer Camp", kind: "bootcamp", term_id: "2024-25", starts_at: "2025-07-01T02:00:00Z" },
];
const part = (id, event_id, role, status) => { const e = EVENTS.find(x => x.id === event_id); return { id, event_id, event: e.title_en, kind: e.kind, term_id: e.term_id, starts_at: e.starts_at, role, status: status || "attended" }; };
const D = {
  person: { id: "p1", name: "Demo Mentor", name_en: "Demo Mentor", kind: "guest", has_account: false },
  labels: [{ label: "member", source: "earned", current: false, n: 1 }, { label: "speaker", source: "earned", current: true, n: 2 }, { label: "mentor", source: "earned", current: false, n: 2 },
           { label: "volunteer", source: "earned", current: true, n: 1 }, { label: "connection", source: "given", current: true, n: 0, detail: "Met at a fair" }],
  given: [{ label: "connection", detail: "Met at a fair" }], profile: {}, link: null,
  positions: [{ term: "2023-24", title_zh: "幹部", title_en: "Member", team: "Mentorship" }],
  speaking: [{ event_id: "talk27", slug: "talk-27", event: "Talk 2027", starts_at: "2027-01-10T02:00:00Z", subject: "Applying abroad", consent: false }],
  participation: [part("a1", "talk27", "speaker"), part("a2", "talk25", "speaker"), part("a3", "ms24", "mentor"), part("a4", "ms23", "mentor"), part("a5", "camp", "volunteer", "registered")],
  pairs: [{ id: "pr1", event_id: "ms23", event: "Fall 2023 Mentorship", as: "mentor", with: "Demo Mentee", with_id: "p2", matched_on: "2023-09-10", ended_on: null, end_reason: null }],
  outcomes: [], responses: [], schools: [], aliases: [], identities: [],
};
const DIR = [{ id: "p1", name: "Demo Mentor", kind: "guest", labels: ["mentor"], school: "", terms: [], events: [], countries: [], n: 0 },
             { id: "p2", name: "Demo Mentee", kind: "student", labels: ["mentee"], school: "Test High", grad_year: 2026, terms: [], events: [], countries: [], n: 0 }];
const MGR = { boot: { can_manage: true, events: EVENTS }, me: { pres: false }, msg: "", busy: false, dir: DIR, view: "people", id: "p1" };
const VIEWER = { boot: { can_manage: false, events: EVENTS }, me: {}, msg: "", busy: false, dir: null, view: "people", id: "p1" };

test("★ 每一個標籤底下是哪幾筆紀錄：講者同一場只算一筆，沒記對象的那一期標成 nopair", () => {
  const r = UI.labelRecords(D);
  assert.deepEqual(Object.keys(r).sort(), ["member", "mentor", "speaker", "volunteer"], "BT 自己給的那一種（聯絡人）沒有紀錄");
  assert.deepEqual(r.member, [{ type: "term", term: "2023-24", title: "Member", team: "Mentorship" }]);
  assert.deepEqual(r.speaker.map(x => [x.type, x.event_id]), [["speaking", "talk27"], ["event", "talk25"]], "活動頁有的那一場不從出席再列一次；以前記成出席的那一場照舊在");
  assert.equal(r.speaker[0].subject, "Applying abroad"); assert.equal(r.speaker[0].consent, false);
  assert.deepEqual(r.mentor.map(x => [x.type, x.event_id]), [["nopair", "ms24"], ["pair", "ms23"]], "新的在上面；Spring 2024 當過但沒記跟誰");
  assert.equal(r.mentor[1].with, "Demo Mentee");
  assert.deepEqual(r.volunteer.map(x => [x.type, x.status]), [["event", "registered"]]);
  assert.deepEqual(UI.labelRecords(null), {}); assert.deepEqual(UI.labelRecords({}), {});
  // mentee 那一邊的配對不會被算到 mentor 底下
  assert.deepEqual(Object.keys(UI.labelRecords({ pairs: [{ id: "x", event_id: "ms23", as: "mentee", with: "A", with_id: "a" }] })), ["mentee"]);
});

test("★ 出席那一張：出席、活動頁的講者、配對一場一個身分一列，新的在上面", () => {
  const rows = UI.participationRows(D, EVENTS);
  assert.deepEqual(rows.map(x => x.event_id + ":" + x.role), ["talk27:speaker", "camp:volunteer", "talk25:speaker", "ms24:mentor", "ms23:mentor"]);
  assert.equal(rows[0].speaking.subject, "Applying abroad"); assert.equal(rows[2].speaking, undefined, "以前記成出席的那一場沒有活動頁的那一筆");
  assert.deepEqual(rows[3].pairs, [], "沒記對象"); assert.equal(rows[4].pairs[0].with, "Demo Mentee");
  // 只在活動頁有、出席紀錄沒有的那一場：補一列，種類與屆別從活動找
  const only = UI.participationRows({ speaking: D.speaking, participation: [], pairs: D.pairs }, EVENTS);
  assert.deepEqual(only.map(x => [x.event_id, x.role, x.kind, x.term_id, !!x.made]), [["talk27", "speaker", "info-session", "2026-27", true], ["ms23", "mentor", "mentorship-term", "2023-24", true]]);
  assert.equal(only[1].starts_at, "2023-09-01T02:00:00Z"); assert.equal(only[1].pairs.length, 1);
  assert.deepEqual(UI.participationRows(null, null), []);
  assert.equal(D.participation.length, 5, "不改傳進來的資料");
});

test("★ 管的人：標籤底下印紀錄、有「再加一筆」；講者那一筆還沒放上對外頁的拿得掉；沒記對象的那一期有「補上配對」", () => {
  const h = UI.personHTML(D, MGR);
  const labs = h.slice(h.indexOf('id="rc-labels"'), h.indexOf("data-glabels"));
  assert.equal(count(labs, /class="rc-labrecs"/g), 4, "幹部、講者、mentor、志工各一份；聯絡人沒有");
  assert.deepEqual([...labs.matchAll(/data-act="lab-add" data-label="([a-z_]+)"/g)].map(m => m[1]), ["member", "speaker", "mentor", "volunteer"], "沒有對應紀錄的那一種（聯絡人）沒有這一顆");
  assert.match(labs, /<li><b>2023-24<\/b> <span class="mini">Member・Mentorship<\/span><\/li>/);
  assert.match(labs, /data-id="talk27">Talk 2027<\/a> <span class="mini">2027-01-10<\/span> <span class="mini">Applying abroad<\/span> <span class="tag draft">Event page consent not ticked<\/span> <a class="mini" href="\/admin\/[^"]*#events\/talk-27">Event page<\/a> <button class="btn quiet sm" data-act="spk-unset" data-event="talk27" data-where="lab">Remove<\/button>/);
  assert.match(labs, /data-id="ms23">Fall 2023 Mentorship<\/a> <span class="mini">with <a href="#people\/p2" data-act="open-person" data-id="p2">Demo Mentee<\/a><\/span>/);
  assert.match(labs, /data-id="ms24">Spring 2024 Mentorship<\/a> <span class="mini">2024-02-01<\/span> <span class="tag draft">No pair recorded<\/span> <button class="btn quiet sm" data-act="lab-pair-open" data-event="ms24" data-as="mentor" data-where="lab">Add pair<\/button>/);
  // 幾次照底下那幾筆數：講者兩場（同一場不算兩次）、mentor 兩期（有沒有記對象都算）；資料庫湊的那一句不再印一次，BT 寫的補充說明照舊
  assert.match(labs, /who-speaker">Speaker<\/span> <span class="mini">2 events<\/span>/); assert.match(labs, /who-mentor past">[^<]*<\/span> <span class="mini">2 terms<\/span>/);
  assert.match(labs, /<span class="mini">Met at a fair<\/span>/);
  assert.deepEqual(UI.labelFacts({ label: "mentor", n: 3 }), ["3 pairings"], "名錄那些地方照舊用資料庫給的數字");
  assert.deepEqual(UI.labelFacts({ label: "speaker", n: 2, detail: "Talk A, Talk B" }), ["2 events", "Talk A, Talk B"]);
  // 已經放上對外頁的那一筆從這裡拿不掉
  const pub = UI.personHTML({ ...D, speaking: [{ ...D.speaking[0], consent: true }] }, MGR);
  assert.doesNotMatch(pub, /data-act="spk-unset"/); assert.match(pub, /Agreed to show on the event page/);
  // 出席那一張：五列，沒有自己一塊的「當講者的活動」
  const parts = h.slice(h.indexOf('id="rc-parts"'), h.indexOf("data-paddev"));
  assert.match(parts, /Participation \(5\)/); assert.equal(count(parts, /data-act="open-event"/g), 5);
  assert.match(parts, /Speaker・Attended <span class="mini">Applying abroad<\/span>/);
  assert.match(parts, /Mentor・Attended・with <a href="#people\/p2"/);
  assert.match(parts, /Mentor・Attended <span class="tag draft">No pair recorded<\/span> <button class="btn quiet sm" data-act="lab-pair-open" data-event="ms24" data-as="mentor" data-where="part">/);
  assert.doesNotMatch(h, /id="rc-speaking"/);
  // 同一筆講者在兩個分頁各有一顆「拿掉」，兩顆分得出來（確認那一行才會掛在按的那一顆旁邊）
  assert.deepEqual([...h.matchAll(/data-act="spk-unset" data-event="talk27" data-where="([a-z]+)"/g)].map(m => m[1]), ["lab", "part"]);
  assert.match(h, /data-ptab="rc-person"[^>]*data-tab="bt"[^>]*>[^<]*<[^>]*>5</, "分頁上的數字是排好之後的列數");
});

test("★ 「補上配對」只開按的那一格；對象的名單不含自己；看的人一顆鈕都沒有", () => {
  const closed = UI.personHTML(D, MGR);
  assert.doesNotMatch(closed, /data-pairin/);
  const lab = UI.personHTML(D, { ...MGR, labPair: { event_id: "ms24", as: "mentor", where: "lab" } });
  assert.equal(count(lab, /data-pairin/g), 1); assert.ok(lab.indexOf("data-pairin") < lab.indexOf("data-glabels"), "開在標籤底下那一列");
  assert.match(lab, /<i>Their mentee \(pick from the list\)<\/i><input name="other_who" class="rc-who" list="rc-pp-dir"/);
  assert.match(lab, /data-act="lab-pair-save" data-event="ms24" data-as="mentor"/); assert.match(lab, /data-act="lab-pair-cancel"/);
  const prt = UI.personHTML(D, { ...MGR, labPair: { event_id: "ms24", as: "mentor", where: "part" } });
  assert.equal(count(prt, /data-pairin/g), 1); assert.ok(prt.indexOf("data-pairin") > prt.indexOf('id="rc-parts"'), "開在出席那一張");
  const dl = closed.slice(closed.indexOf('<datalist id="rc-pp-dir">'));
  assert.match(dl, /Demo Mentee/); assert.doesNotMatch(dl, /Demo Mentor/, "不能跟自己配對");
  const v = UI.personHTML(D, { ...VIEWER, labPair: { event_id: "ms24", as: "mentor", where: "lab" } });
  assert.doesNotMatch(v, /data-pairin|rc-pp-dir|data-ppadd|data-paddev|data-act="(lab-add|lab-pair-open|lab-pair-save|spk-unset|person-pair-add|person-add-event|label-record)"/, "看的人照樣看得到紀錄，但沒有任何一顆會改資料的鈕、任何一格");
  const vl = v.slice(v.indexOf('id="rc-labels"'), v.indexOf('id="rc-schools"'));
  assert.doesNotMatch(vl, /<button|<input|<select/, "標籤那一塊對看的人只有字與連結");
  assert.match(v, /No pair recorded/); assert.equal(count(v, /class="rc-labrecs"/g), 4);
});

test("★ 配對那一塊：管的人可以直接加一組（只列 mentorship 的活動）；加進一場活動多問主題與對象", () => {
  const h = UI.personHTML(D, MGR);
  const pa = h.slice(h.indexOf("data-ppadd"), h.indexOf("data-oadd"));
  assert.match(pa, /Spring 2024 Mentorship/); assert.doesNotMatch(pa, /Summer Camp|Talk 2027/);
  assert.match(pa, /<select name="as"><option value="mentor" selected>Mentor<\/option><option value="mentee">Mentee<\/option><\/select>/);
  assert.match(pa, /name="other_who"[^>]*list="rc-pp-dir"/); assert.match(pa, /data-act="person-pair-add"/);
  // 一組配對都沒有的人：那一塊照樣在（有加的那一格），寫還沒有
  assert.match(UI.personHTML({ ...D, pairs: [] }, MGR), /id="rc-pairs"><h2>Pairs<\/h2><div class="mini">No pairs yet\.<\/div>/);
  assert.doesNotMatch(UI.personHTML({ ...D, pairs: [] }, VIEWER), /id="rc-pairs"/, "看的人沒有配對就沒有那一塊");
  const ad = h.slice(h.indexOf("data-paddev"), h.indexOf('id="rc-pairs"'));
  assert.match(ad, /<label data-role-hide="speaker"><i>Status<\/i>/);
  assert.match(ad, /<label data-role-extra="speaker"><i>Topic<\/i><input name="subject"/);
  assert.match(ad, /<label data-role-extra="pair"><i>Paired with \(pick from the list, optional\)<\/i><input name="other_who"/);
  // 哪一格要畫是 CSS 照選單看的
  const css = read("admin/admin.css");
  assert.match(css, /\[data-paddev\]:not\(:has\(select\[name=role\] option\[value=speaker\]:checked\)\) \[data-role-extra=speaker\],/);
  assert.match(css, /\[data-paddev\]:not\(:has\(select\[name=role\] option:is\(\[value=mentor\],\[value=mentee\]\):checked\)\) \[data-role-extra=pair\],/);
  assert.match(css, /\[data-paddev\]:has\(select\[name=role\] option\[value=speaker\]:checked\) \[data-role-hide=speaker\]\{display:none\}/);
});

test("★ 紀錄太多的標籤只印前幾筆，講一句其他的在哪裡", () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ id: "s" + i, event_id: "ev" + i, event: "Event " + i, kind: "info-session", term_id: "2025-26", starts_at: `2026-0${i + 1}-01T02:00:00Z`, role: "student", status: "attended" }));
  const h = UI.personHTML({ ...D, labels: [{ label: "student", source: "earned", current: true, n: 7 }], participation: many, speaking: [], pairs: [], positions: [] }, MGR);
  const labs = h.slice(h.indexOf('id="rc-labels"'), h.indexOf("data-glabels"));
  assert.equal(UI.LABREC_MAX, 4); assert.equal(count(labs, /data-act="open-event"/g), 4);
  assert.match(labs, /Event 6<\/a>[\s\S]*Event 3<\/a>/, "新的在上面"); assert.match(labs, /<li class="mini">3 more under With BT\.<\/li>/);
});

test("★ 存：講者記的是活動頁的那一筆；資料庫還沒有那一支就照舊記成出席並講一聲；配對兩個人一起記", () => {
  const d = read("admin/records/src/data.js"), m = read("admin/records/src/main.js");
  assert.match(d, /await rpc\("rc_speaker_set", \{ p_person: person, p_event: event, p_subject: subject \|\| "" \}\); return \{ old: false \};/);
  assert.match(d, /if \(!\/rc_speaker_set\/\.test\(String\(\(e && e\.message\) \|\| e\)\)\) throw e;\s*await setParticipation\(event, \{ person_id: person, role: "speaker", status: "attended" \}\);\s*return \{ old: true \};/, "只有函式不在才退回舊的做法，其他的錯照樣丟出來");
  assert.match(d, /export const unsetSpeaker = \(person, event\) => rpc\("rc_speaker_unset", \{ p_person: person, p_event: event \}\);/);
  // 兩條加講者的路都走 setSpeaker，沒有一條還在寫 role speaker 的出席
  const rec = m.slice(m.indexOf('if (act === "label-record")'), m.indexOf('if (act === "label-save" || act === "label-del")'));
  assert.match(rec, /else if \(label === "speaker"\) \{[\s\S]*?return \(await D\.setSpeaker\(S\.id, v\.event_id, v\.subject\)\)\.old \? "msg\.spkOldDb" : "msg\.spkSet";/);
  assert.ok(rec.indexOf('label === "speaker"') < rec.indexOf("D.setParticipation("), "講者那一條排在記出席前面");
  const add = m.slice(m.indexOf('if (act === "person-add-event")'), m.indexOf('if (act === "person-pair-add"'));
  assert.match(add, /if \(v\.role === "speaker"\) return \(await D\.setSpeaker\(S\.id, v\.event_id, v\.subject\)\)\.old \? "msg\.spkOldDb" : "msg\.spkSet";/);
  assert.match(add, /if \(other\) await D\.savePair\(null, \{ event_id: v\.event_id, mentor_id: v\.role === "mentor" \? S\.id : other\.id, mentee_id: v\.role === "mentee" \? S\.id : other\.id \}\);/);
  assert.match(add, /if \(pairRole && String\(v\.other_who \|\| ""\)\.trim\(\) && !other\) \{ S\.msg = T\("err\.save"\) \+ T\("err\.labPickList"\);/, "打了名字但不是從名單選的：擋下來，不會默默只記出席");
  const pair = m.slice(m.indexOf('if (act === "person-pair-add"'), m.indexOf('if (act === "lab-pair-open")'));
  assert.match(pair, /if \(!other\) \{ S\.msg = T\("err\.save"\) \+ T\("err\.labPickList"\); render\(\); return; \}/);
  assert.match(pair, /mentor_id: as === "mentor" \? S\.id : other\.id, mentee_id: as === "mentee" \? S\.id : other\.id/);
  assert.match(m, /if \(act === "spk-unset"\) \{\s*if \(UI\.needAsk\(S, b, T\("spk\.unsetAsk"\)\)\) return;/, "拿掉之前先問一次");
  assert.match(m, /S\.labNew = null; S\.labPair = null; \}/, "換到別的人，開著的那一格收起來");
  // 資料庫回的代碼講得出人話
  assert.match(says(new Error("speaker_on_event_page")), /Speakers tab/); assert.match(says(new Error("too_many_speakers")), /40/);
  assert.match(says(new Error("Could not find the function public.rc_speaker_unset(p_event, p_person) in the schema cache")), /2027-02-06-speaker-one-record\.sql/);
  for (const k of ["msg.spkSet", "msg.spkOldDb", "msg.pairSaved", "msg.spkUnset", "lab.addMore", "lab.noPair", "lab.pairWho.mentor", "lab.pairWho.mentee", "spk.topic", "person.pairAdd"]) {
    UI.setLang("zh"); const z = UI.T(k); UI.setLang("en"); const e = UI.T(k);
    assert.ok(z && e && z !== k && e !== k && z !== e, k + " 兩種語言都有");
  }
});

test("★ 遷移檔 2027-02-06：加的時候「放在對外頁」不勾、不碰出席紀錄、已經公開的拿不掉", () => {
  const sql = read("supabase/migrations/2027-02-06-speaker-one-record.sql");
  const code = sql.replace(/--[^\n]*/g, "");
  const set = code.slice(code.indexOf("function public.rc_speaker_set"), code.indexOf("function public.rc_speaker_unset"));
  const unset = code.slice(code.indexOf("function public.rc_speaker_unset"), code.indexOf("commit;"));
  for (const f of [set, unset]) {
    assert.match(f, /if not public\.rc_event_editor\(p_event\) then raise exception 'not_event_editor'/);
    assert.doesNotMatch(f, /rc_participation|rc_labels|update public\.people/);
    assert.match(f, /security definer\s+set search_path = public, pg_temp/);
  }
  assert.match(set, /values \(p_event, p_person, v_name, v_subject, v_school, null, false,/, "照片空的、同意不勾");
  assert.doesNotMatch(set, /consent\s*=|true/);
  assert.match(set, /update public\.event_speakers set subject = v_subject where id = v_id and subject = ''/, "已經有他：只補空的主題");
  assert.match(unset, /\(s\.consent or s\.photo_url is not null\)\) then\s+raise exception 'speaker_on_event_page'/);
  assert.match(unset, /delete from public\.event_speakers s where s\.event_id = p_event and s\.person_id = p_person and not s\.consent and s\.photo_url is null;/);
  assert.equal(count(code, /revoke all on function public\.rc_speaker_(set|unset)\([^)]*\) from public, anon;/g), 2);
  assert.doesNotMatch(code, /\b(drop table|alter table|create policy|drop policy|truncate)\b/i, "不動表、不動 RLS");
});
