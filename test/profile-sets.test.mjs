// 個人連結的故事題（2027-01-26，遷移檔 2027-01-26-profile-question-sets.sql）：一套題目怎麼進 /profile/ 第 4 步、
// 怎麼存回 story（鍵是題目代號）、後台那個人的頁面怎麼把答案對回當時的題目。資料全是假的。
// 資料庫那一半（誰建得了、回饋表那兩條路擋不擋、照標籤挑、只換這一套的鍵）在 scripts/db/smoke.sh 的 2027-01-26 那一段。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../profile/src/ui.js";
import * as R from "../admin/records/src/ui.js";

const Q1 = "aaaaaaaa-0000-4000-8000-000000000001", Q2 = "aaaaaaaa-0000-4000-8000-000000000002", Q3 = "aaaaaaaa-0000-4000-8000-000000000003", Q4 = "aaaaaaaa-0000-4000-8000-000000000004";
const SET = {
  id: "bbbbbbbb-0000-4000-8000-000000000001", title: "講者（假）", intro: "謝謝你來分享（假的開頭）。", lang: "zh",
  questions: [
    { id: Q1, ord: 1, key: "talk_topic", type: "short", label: "你講了什麼？", required: true, options: [], config: {}, logic: [] },
    { id: Q2, ord: 2, key: "share_how", type: "multi", label: "你願意怎麼幫？", required: false, options: ["再來講一次", "當 mentor", "介紹別人"], config: {},
      logic: [{ match: "all", when: [{ q: Q2, op: "has", v: "當 mentor" }], do: "show", target: Q3 }] },
    { id: Q3, ord: 3, key: "", type: "long", label: "想帶哪一種學生？", required: false, options: [], config: {}, logic: [] },
    { id: Q4, ord: 4, key: "", type: "heading", label: "最後一段", required: false, options: [], config: {}, logic: [] },
  ],
};
const SERVER = {
  person: { name_zh: "測試講者", name_en: "Test Speaker", school: "" },
  profile: { story: { talk_topic: "假的講題", share_how: "再來講一次\n當 mentor", [Q3]: "假的回答", turning: "以前那一套的答案" } },
  contacts: {}, education: [], career: [], events: [], set: SET,
};

test("★ 一套題目載進來：答案照代號倒回去，沒有代號用題目 id，多選倒回陣列；排版區塊不收答案", () => {
  const s = P.fromServer(SERVER);
  assert.equal(s.sets.length, 1, "還沒跑 2027-02-09 的資料庫只回 set：當成只有那一套"); assert.equal(s.sets[0].id, SET.id);
  assert.equal(s.answers[Q1], "假的講題");
  assert.deepEqual(s.answers[Q2], ["再來講一次", "當 mentor"]);
  assert.equal(s.answers[Q3], "假的回答");
  assert.ok(!(Q4 in s.answers));
  assert.deepEqual(P.setInputs(s).map(q => q.id), [Q1, Q2, Q3]);
  assert.equal(P.storyKey(SET.questions[0]), "talk_topic");
  assert.equal(P.storyKey(SET.questions[2]), Q3);
});

test("★ 送出去的 story 只有這一套的鍵：多選用換行接，藏起來的那一題送空字串（就是拿掉）", () => {
  const s = P.fromServer(SERVER);
  assert.deepEqual(P.toPayload(s).story, { talk_topic: "假的講題", share_how: "再來講一次\n當 mentor", [Q3]: "假的回答" });
  // 取消勾「當 mentor」，第三題被條件藏起來
  s.answers[Q2] = ["再來講一次"];
  assert.deepEqual(P.toPayload(s).story, { talk_topic: "假的講題", share_how: "再來講一次", [Q3]: "" });
});

// 2026-12-11 稍晚（Paul：「delete 關於我… retire them completely」）：內建的六題整個退掉了。
test("沒有一套題目的連結：內建的六題退掉了，story 送空的、題數是 0，只剩一頁說現在沒有要填的", () => {
  const s = P.fromServer(Object.assign({}, SERVER, { set: null }));
  assert.deepEqual(s.sets, []);
  assert.equal(P.showsStory(s), false);
  // 資料庫裡以前那一套的答案（turning）載得進狀態，但不再送回去：沒送的鍵資料庫不動。
  assert.deepEqual(P.toPayload(s).story, {});
  assert.deepEqual(P.storyCount(s), { of: 0, n: 0 });
  assert.deepEqual(P.tabsOf(s), [{ k: "empty" }]);
  // 有一套題目的人也一樣：story 裡只有那一套的鍵，內建六題的鍵一個都沒有
  for (const k of P.STORY_KEYS) assert.equal(k in P.toPayload(P.fromServer(SERVER)).story, false, k);
});

// 2026-12-11：「學經歷」那個分頁拿掉了，稍晚「關於我」也拿掉了，第一套題目現在就是第 1 頁。
test("必填的那一題沒寫：錯在那一套的分頁（第 1 頁），路徑是 ans.題目 id", () => {
  const s = Object.assign(P.fromServer(SERVER), { adult: true });
  s.answers[Q1] = "";
  const v = P.validate(s, 1, false);
  assert.equal(v.ok, false); assert.equal(v.step, 1);
  assert.match(v.errors["ans." + Q1], /^fx:/);
  assert.equal(P.stepOf("ans." + Q1, s), 1);
  assert.equal(P.validate(Object.assign(s, { answers: Object.assign({}, s.answers, { [Q1]: "有寫" }) }), 1, false).ok, true);
});

test("寫了幾題：藏起來的不算", () => {
  const s = P.fromServer(SERVER);
  assert.deepEqual(P.storyCount(s), { of: 3, n: 3 });
  s.answers[Q2] = []; s.answers[Q1] = "";
  assert.deepEqual(P.storyCount(s), { of: 2, n: 0 });
});

test("第 1 頁畫的是這一套：開頭那一段話、引擎的格子、這一套的語言", () => {
  const s = P.fromServer(SERVER);
  assert.deepEqual(P.tabsOf(s).map(x => x.k), ["set"]);
  const html = P.formHTML(s, { step: 1, en: true, meta: {} });
  assert.ok(html.includes("謝謝你來分享（假的開頭）。"));
  assert.ok(html.includes(`data-fx="${Q1}"`) && html.includes(`data-fx="${Q2}"`));
  assert.ok(html.includes('lang="zh-Hant"'));
  assert.ok(!html.includes('name="story.turning"'), "內建六題不畫");
});

test("草稿：存答案不存題目（題目每次從資料庫拿），載回來只收字串與字串陣列", () => {
  const mem = new Map(), store = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const TOKEN = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const s = P.fromServer(SERVER);
  P.draftSave(TOKEN, s, 4, P.fromServer(SERVER), store);
  const raw = [...mem.values()].join("");
  if (raw) {
    assert.ok(!raw.includes("你講了什麼？"), "題目不進草稿");
    const back = P.draftLoad(TOKEN, P.fromServer(SERVER), store);
    if (back && back.state) assert.ok(!back.state.set || back.state.set.id === SET.id);
  }
});

// 2026-12-11 稍晚（Paul：「their story should be replaced with the answer of the form… a tab up there with different forms…
// Even if the form changes later on, their answer doesn't change」）：storyRows 換成 answerSets，一套題目一組。
const FORM_A = "cccccccc-0000-4000-8000-00000000000a", FORM_B = "cccccccc-0000-4000-8000-00000000000b";
const ANSWERED = {
  story: { turning: "內建題的答案", talk_topic: "假的講題", talk_len: "四十分鐘", where_now: "假的現況", share_story: "yes", leftover: "對不到題目的" },
  story_q: {
    talk_len:   { label: "講多久？", type: "short", ord: 2, set: "講者", form_id: FORM_A },
    talk_topic: { label: "當時問的：你講了什麼？", type: "short", ord: 1, set: "講者", form_id: FORM_A },
    where_now:  { label: "你現在在哪？", type: "short", ord: 1, set: "以前的 mentee", form_id: FORM_B },
    share_story: { label: "BT 可以引用我寫的答案", type: "consent", ord: 5, set: "同意與意願", form_id: "b7a1c0de-0000-4000-8000-000000000007" },
    never_answered: { label: "沒寫的那一題", type: "long", ord: 3, set: "講者", form_id: FORM_A },
  },
};
test("★ 後台他填的答案：一份表單一組，題目是當時存下來的那一句；同意勾選與內建六題不列", () => {
  const sets = R.answerSets(ANSWERED);
  // 兩份表單兩組（照名稱排），對不到題目的鍵收在最後一組（id 與 title 都是空的）
  assert.deepEqual(sets.map(s => [s.id, s.title]), [[FORM_B, "以前的 mentee"], [FORM_A, "講者"], ["", ""]]);
  const a = sets.find(s => s.id === FORM_A);
  assert.deepEqual(a.rows.map(r => [r.key, r.label, r.answer, r.ord]), [["talk_topic", "當時問的：你講了什麼？", "假的講題", 1], ["talk_len", "講多久？", "四十分鐘", 2]], "照 ord 排，沒寫的那一題不列");
  // 題目是 story_q 裡存的那一句：現在的題目改成別的字（SET 的 talk_topic 是「你講了什麼？」），這裡不會跟著變
  assert.notEqual(a.rows[0].label, SET.questions.find(q => q.key === "talk_topic").label);
  const keys = sets.flatMap(s => s.rows.map(r => r.key));
  assert.ok(!keys.includes("share_story"), "同意勾選那一種題不列（真的那一份在「同意與意願」）");
  for (const k of P.STORY_KEYS) assert.ok(!keys.includes(k), "內建的 " + k + " 不再列");
  assert.deepEqual(sets[2].rows.map(r => [r.key, r.label, r.answer]), [["leftover", "leftover", "對不到題目的"]]);
  // 沒有 form_id 的舊資料照套的名稱分組
  assert.deepEqual(R.answerSets({ story: { talk_topic: "x" }, story_q: { talk_topic: { label: "L", set: "S" } } }), [{ id: "S", title: "S", rows: [{ key: "talk_topic", label: "L", answer: "x", ord: 0 }] }]);
  // 只寫過內建六題的人：一組都沒有
  assert.deepEqual(R.answerSets({ story: { turning: "內建題的答案" } }), []);
  assert.deepEqual(R.answerSets(null), []);
  assert.equal("storyRows" in R, false, "storyRows 拿掉了");
});

test("★ 後台他填的答案那一段：一套一個分頁，分頁的名字是那一套的名稱；只有一套就不畫那一排分頁；沒有就一句話", () => {
  const h = R.personStoryHTML({ profile: Object.assign({ share_story: true }, ANSWERED) });
  assert.match(h, /id="rc-story"/); assert.match(h, /Their answers/);
  assert.match(h, /They agreed these answers may be quoted\./);
  for (const label of ["講者", "以前的 mentee", "Other"]) assert.ok(h.includes(label), label + " 是一個分頁");
  assert.ok(h.includes("當時問的：你講了什麼？") && h.includes("假的講題") && h.includes("對不到題目的"));
  assert.ok(!h.includes("內建題的答案") && !h.includes("BT 可以引用我寫的答案"), "內建六題與同意勾選不印");
  assert.match(h, /These are their own words and cannot be edited here\./);
  assert.match(R.personStoryHTML({ profile: Object.assign({ share_story: false }, ANSWERED) }), /They have not agreed to quoting\./);
  // 只有一套：內容照畫，那一排分頁不畫
  const one = R.personStoryHTML({ profile: { story: { talk_topic: "假的講題" }, story_q: { talk_topic: { label: "你講了什麼？", set: "講者", form_id: FORM_A } } } });
  assert.ok(one.includes("你講了什麼？") && one.includes("假的講題"));
  assert.equal((h.match(/data-ptab="rc-answers"/g) || []).length, 3, "三組三個分頁"); assert.equal((one.match(/data-ptab="rc-answers"/g) || []).length, 0);
  // 一套都沒有：一句話，沒有分頁、沒有「可以引用」那一行
  const none = R.personStoryHTML({ profile: { story: { turning: "內建題的答案" }, share_story: true } });
  assert.match(none, /They have not filled anything in yet\./); assert.doesNotMatch(none, /may be quoted|內建題的答案|data-ptab=/);
});

test("後台：故事題只有管紀錄的人選得到這一種；不收換頁；設定分頁只有名稱、開頭、語言、給哪些人", () => {
  const list = R.formsListHTML({ can_manage: false, forms: [], events: [{ id: "e", title: "活動" }] }, "", false, { title: "" });
  assert.ok(!list.includes('value="profile"'));
  assert.ok(R.formsListHTML({ can_manage: true, forms: [], events: [] }, "", false, { title: "" }).includes('value="profile"'));
  const f = { id: "f", kind: "profile", title: "講者", intro: "", lang: "zh", status: "open", for_labels: ["speaker"] };
  const html = R.formEditHTML({ form: f, can_edit: true, questions: [] }, { sub: "settings", boot: { can_manage: true }, msg: "" });
  assert.ok(html.includes('name="for_label" value="speaker" checked'));
  assert.ok(!html.includes('name="event_id"') && !html.includes('name="anonymous"') && !html.includes('name="closes_at"'));
  assert.ok(!R.formHeadHTML({ form: f, can_edit: true }, "questions").includes("rc-link"), "沒有自己的填寫連結");
  assert.deepEqual(R.SET_LABELS.slice().sort(), ["admission_officer", "connection", "everyone", "intern", "member", "mentee", "mentor", "organizer", "professor", "speaker", "student", "volunteer"]);
});

test("後台他的個人連結：挑哪一套那一格（照標籤、內建、開放中的那幾套），現在那一條用哪一套", () => {
  const S = { busy: false, boot: { forms: [{ id: "s1", kind: "profile", status: "open", title: "講者" }, { id: "s2", kind: "profile", status: "draft", title: "草稿" }, { id: "s3", kind: "post-event", status: "open", title: "回饋" }] } };
  const live = { token: "t", created_at: "2026-11-01T00:00:00Z", expires_at: "2099-01-01T00:00:00Z", form_id: "s1", form_title: "講者" };
  const html = R.personLinkHTML({ person: { id: "p", grad_year: 2015 }, link: live }, S, true);
  assert.ok(html.includes('id="rc-linkset"'));
  assert.ok(html.includes('<option value="s1" selected>講者</option>'));
  assert.ok(!html.includes('value="s2"') && !html.includes('value="s3"'));
  assert.ok(html.includes('data-act="link-set"'));
  const none = R.personLinkHTML({ person: { id: "p", grad_year: 2015 }, link: null }, S, true);
  assert.ok(none.includes('<option value="" selected>') && none.includes('data-act="link-create"') && !none.includes('data-act="link-set"'));
});

// 2026-12-11 Paul：「have multiple different personal link showed up and I can tick, and that personal link is gonna contain all of those form…
// about you is automatically ticked because it's for every label. But then I can also take mentor, I can also take speaker… right now it's only letting me choose one」。
// 資料庫那一半在 supabase/migrations/2027-03-06-profile-link-picks.sql，scripts/db/smoke.sh 守著。
test("後台他的個人連結：題目用勾的，一條連結可以有好幾套；每個人都有的那一套勾著不能取消", () => {
  const forms = [{ id: "e1", kind: "profile", status: "open", title: "更多關於你", for_labels: ["everyone"] }, { id: "s1", kind: "profile", status: "open", title: "講者", for_labels: ["speaker"] },
    { id: "m1", kind: "profile", status: "open", title: "Mentor", for_labels: ["mentor"] }, { id: "s2", kind: "profile", status: "draft", title: "草稿" }, { id: "s3", kind: "post-event", status: "open", title: "回饋" }];
  const S = { busy: false, boot: { forms }, linkPicks: { picked: null, shown: ["e1", "m1"] } };
  const pick = (h, id) => (h.match(new RegExp(`<input type="checkbox" name="rc-linkpick" value="${id}" data-noauto="1"([^>]*)>`)) || [])[1];
  // 還沒開連結：先照標籤勾好（shown），改了不會馬上送，按「開一條連結」才送。
  const none = R.personLinkHTML({ person: { id: "p", grad_year: 2015 }, link: null }, S, true);
  assert.equal(pick(none, "e1"), " checked disabled", "每個人都有的：勾著、不能取消");
  assert.equal(pick(none, "m1"), " checked"); assert.equal(pick(none, "s1"), "", "標籤沒對上的沒勾，但勾得了");
  assert.equal(pick(none, "s2"), undefined, "草稿不列"); assert.equal(pick(none, "s3"), undefined, "回饋表不列");
  assert.match(none, /更多關於你 <span class="tag">Everyone<\/span>/);
  assert.ok(!none.includes('id="rc-linkset"') && !none.includes("data-live") && none.includes('data-act="link-create"'));
  // 有效的連結：那一排帶 data-live（main.js 聽到 change 就存），沒有「換成這一套」那一顆，也不再寫「故事那一步用：」。
  const live = { token: "t", created_at: "2026-11-01T00:00:00Z", expires_at: "2099-01-01T00:00:00Z", form_id: null };
  const h = R.personLinkHTML({ person: { id: "p", grad_year: 2015 }, link: live }, { ...S, linkPicks: { picked: ["s1"], shown: ["e1", "s1"] } }, true);
  assert.match(h, /<div class="rc-linkpicks" role="group" aria-label="Question sets in this link" data-live="1">/);
  assert.equal(pick(h, "s1"), " checked"); assert.equal(pick(h, "m1"), "");
  assert.ok(!h.includes('data-act="link-set"') && !h.includes("Story step uses"));
  // 那一支還沒跑（linkPicks 是 null）：照舊是下拉選單，上面那一條測試守著。
  assert.ok(R.personLinkHTML({ person: { id: "p", grad_year: 2015 }, link: live }, { busy: false, boot: { forms }, linkPicks: null }, true).includes('id="rc-linkset"'));
  const main = readFileSync(new URL("../admin/records/src/main.js", import.meta.url), "utf8"), data = readFileSync(new URL("../admin/records/src/data.js", import.meta.url), "utf8");
  assert.match(main, /manage \? D\.profileLinkPicks\(S\.id, "get"\)\.catch\(\(\) => null\) : null\]\);/, "那一支沒跑就退回下拉選單");
  assert.match(main, /S\.linkPicks = picks;/);
  assert.match(main, /picks \? D\.profileLinkPicks\(S\.id, "create", picks\) : D\.profileLinkSet\(S\.id, "create", set\)/);
  assert.match(main, /t\.name !== "rc-linkpick" \|\| !S\.linkPicks \|\| !t\.closest\("\[data-live\]"\)\) return;\s+const r = await run\("err\.link", \(\) => D\.profileLinkPicks\(S\.id, "set", linkPicked\(\)\)\);/);
  assert.match(main, /input\[name="rc-linkpick"\]:checked:not\(:disabled\)/, "每個人都有的那幾套不用送");
  assert.match(data, /rpc\("rc_profile_link_picks", \{ p_person: person, p_action: \["create", "set"\]\.includes\(action\) \? action : "get", p_sets: sets \|\| null \}\)/);
  const sql = readFileSync(new URL("../supabase/migrations/2027-03-06-profile-link-picks.sql", import.meta.url), "utf8");
  assert.match(sql, /if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/);
  assert.doesNotMatch(sql, /create policy|create or replace function public\.rc_public_profile/, "沒有新的政策，對外那兩支沒有動");
  assert.match(sql, /revoke all on function public\.rc_profile_link_picks\(uuid, text, uuid\[\]\) from public, anon;/);
  assert.match(readFileSync(new URL("../scripts/db/smoke.sh", import.meta.url), "utf8"), /LPM=supabase\/migrations\/2027-03-06-profile-link-picks\.sql/, "smoke 有跑這一支");
});

test("遷移檔的形狀：一個交易、沒有新的 RLS 政策、內部函式不給前端叫、三套起手題用固定 id", () => {
  const sql = readFileSync(new URL("../supabase/migrations/2027-01-26-profile-question-sets.sql", import.meta.url), "utf8");
  assert.match(sql, /^begin;$/m); assert.match(sql, /^commit;$/m);
  assert.ok(!/create policy|alter policy|drop policy/i.test(sql));
  for (const fn of ["rc_profile_set_for(uuid)", "rc_profile_set_json(uuid)"]) assert.ok(sql.includes(`revoke all on function public.${fn} from public, anon, authenticated`), fn);
  for (const n of [1, 2, 3]) assert.ok(sql.includes(`b7a1c0de-0000-4000-8000-00000000000${n}`));
  assert.ok(sql.includes("on conflict do nothing"));
  assert.ok(/kind = 'profile'/.test(sql) && sql.includes("set_not_open"));
});
