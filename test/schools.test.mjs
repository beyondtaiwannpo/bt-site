// 紀錄裡的「學校」（2026-12-01，admin/records/src/schools.js，supabase/migrations/2027-01-29-schools.sql）。
// Paul 2026-11-30：「build a school records that we can add different [departments] onto it. It keeps tracks of their contacts.
//   Second of all, find a way to make sure schools are the same to solve the problem with different names.」
// 這一支守：比對規則（前端與資料庫同一份）、清單與篩選、三個畫面誰看得到什麼、側欄與資料層有沒有接上、遷移檔的門。
// 資料庫那一半（真的跑函式）在 scripts/db/smoke.sh 的「學校」那一段。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as SC from "../admin/records/src/schools.js";
import * as RAIL from "../shared/rail.js";
import { setLang } from "../admin/records/src/ui.js";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const SQL = read("supabase/migrations/2027-01-29-schools.sql");
const school = (o) => ({ id: "s-" + o.name, code: "1", name_en: "", kind: "high_school", city: "臺北市", country: "Taiwan", is_public: true, n_people: 0, n_depts: 0, n_contacts: 0, n_emails: 0, names: [], ...o });
const LIST = [
  school({ name: "市立北一女中", names: ["TFG"] }),
  school({ name: "市立建國中學" }),
  school({ name: "市立中山高中（高雄市）", city: "高雄市" }),
  school({ name: "市立中山高中（基隆市）", city: "基隆市" }),
  school({ name: "私立復興實驗高中", is_public: false }),
  school({ name: "National Taiwan University", code: null, kind: "university", is_public: null, city: "Taipei" }),
];

test("★ 比對的兩把鑰匙：台與臺、全形半形、空白標點不算；市立、縣市、高級中學不算；高工與高中不混", () => {
  assert.equal(SC.norm("台北市立 第一女子高級中學"), SC.norm("臺北市立第一女子高級中學"));
  assert.equal(SC.norm(" ＴＦＧ "), "tfg");
  assert.equal(SC.norm("Taipei First Girls' High School"), "taipeifirstgirlshighschool");
  assert.equal(SC.norm(null), "");
  assert.equal(SC.loose("臺北市立建國高級中學"), "建國高中");
  assert.equal(SC.loose("建國中學"), "建國高中");
  assert.equal(SC.loose("市立建國中學"), "建國高中");
  assert.equal(SC.loose("台北市幼華高中"), "幼華高中");
  assert.equal(SC.loose("天主教明誠高中"), "明誠高中");
  assert.equal(SC.loose("財團法人慈濟高中"), "慈濟高中");
  assert.notEqual(SC.loose("市立大安高工"), SC.loose("市立大安高中"));
  // 名冊上同名的學校後面補了縣市：兩所是同一把，所以只寫「中山高中」的時候對到兩所，資料庫不猜。
  assert.equal(SC.loose("市立中山高中（高雄市）"), "中山高中");
  assert.equal(SC.loose("市立中山高中（基隆市）"), "中山高中");
  assert.equal(SC.loose("MIT"), "mit");
});

test("★ 前端與資料庫的比對規則是同一份（縣市清單、開頭要去掉的字、結尾當成同一個的字）", () => {
  const src = read("admin/records/src/schools.js");
  const city = src.match(/const CITY = "([^"]+)"/)[1];
  assert.equal(city.split("|").length, 20);
  assert.ok(SQL.includes(`'^((${city})[市縣]立?)?(國立|市立|縣立|私立|財團法人|天主教)*'`), "開頭那一段跟 sc_loose 不一樣了");
  assert.ok(SQL.includes(`'(${city})[市縣]$'`), "結尾的縣市那一段跟 sc_loose 不一樣了");
  assert.ok(SQL.includes("'(高級中等學校|高級中學|高中|中學)$', '高中'"));
  assert.match(src, /replace\(HEAD, ""\)\.replace\(TAIL, ""\)\.replace\(\/\(高級中等學校\|高級中學\|高中\|中學\)\$\/, "高中"\)/);
  assert.match(src, /new RegExp\(`\^\(\(\$\{CITY\}\)\[市縣\]立\?\)\?\(國立\|市立\|縣立\|私立\|財團法人\|天主教\)\*`\)/);
  // sc_norm：NFKC、小寫、台換臺、去掉空白與標點
  assert.match(SQL, /translate\(lower\(normalize\(coalesce\(p, ''\), NFKC\)\), '台', '臺'\)/);
});

test("★ 一種寫法最像哪幾所：縮寫包在校名裡的排最前面；完全不像的不猜", () => {
  assert.equal(SC.suggest("北一女", LIST)[0].name, "市立北一女中");
  assert.equal(SC.suggest("台北市立建國高級中學", LIST)[0].name, "市立建國中學");
  assert.equal(SC.suggest("tfg", LIST)[0].name, "市立北一女中", "其他寫法也算");
  assert.deepEqual(SC.suggest("中山高中", LIST, 3).map(s => s.city).sort(), ["基隆市", "高雄市"], "同名兩所都列出來，讓人選");
  assert.deepEqual(SC.suggest("UBC", LIST), []);
  assert.deepEqual(SC.suggest("", LIST), []);
  assert.ok(SC.alike("北一女", "北一女中") > 0.7); assert.equal(SC.alike("", "x"), 0); assert.equal(SC.alike("ab", "ab"), 1);
  assert.equal(SC.guessKind("National Taiwan University"), "university"); assert.equal(SC.guessKind("政治大學"), "university");
  assert.equal(SC.guessKind("Taipei American School"), "high_school"); assert.equal(SC.guessKind("Wagor"), "other");
});

test("清單的搜尋與篩選；紀錄裡有人的、有聯絡人的排前面", () => {
  const list = LIST.map(s => s.name === "市立建國中學" ? { ...s, n_people: 4 } : s.name === "私立復興實驗高中" ? { ...s, n_contacts: 1 } : s);
  assert.deepEqual(SC.filterSchools(list, "", {}).slice(0, 2).map(s => s.name), ["市立建國中學", "私立復興實驗高中"]);
  assert.deepEqual(SC.filterSchools(list, "tfg", {}).map(s => s.name), ["市立北一女中"], "打其他寫法找得到");
  assert.deepEqual(SC.filterSchools(list, "台北", {}).length, 3, "台與臺不分");
  assert.deepEqual(SC.filterSchools(list, "", { type: "private" }).map(s => s.name), ["私立復興實驗高中"]);
  assert.deepEqual(SC.filterSchools(list, "", { kind: "university" }).map(s => s.name), ["National Taiwan University"]);
  assert.deepEqual(SC.filterSchools(list, "", { city: "高雄市" }).map(s => s.city), ["高雄市"]);
  assert.deepEqual(SC.filterSchools(list, "", { people: true }).map(s => s.name), ["市立建國中學"]);
  assert.deepEqual(SC.filterSchools(list, "", { contacts: true }).map(s => s.name), ["私立復興實驗高中"]);
  assert.deepEqual(SC.filterSchools(null, "", {}), []);
  assert.deepEqual(SC.cityOptions(LIST)[0], ["臺北市", 3]);
  const s = LIST[0];
  assert.equal(SC.pickLabel(s), "市立北一女中 · 臺北市"); assert.equal(SC.pickMatch(LIST, " 市立北一女中 · 臺北市 "), s); assert.equal(SC.pickMatch(LIST, "nothing"), null);
});

test("★ 學校清單：空的時候管的人才有「載入教育部名冊」；每一列的校名是連結（整列點得到）", () => {
  setLang("en");
  const S0 = { schools: { can_manage: true, schools: [], n_untidy: 0 }, sf: {} };
  assert.match(SC.schoolsHTML(S0), /data-act="sc-import"[^>]*>Load the Ministry list</);
  assert.doesNotMatch(SC.schoolsHTML({ schools: { can_manage: false, schools: [], n_untidy: 0 } }), /sc-import/, "看的人沒有那一顆");
  const S = { schools: { can_manage: true, schools: LIST, n_untidy: 2 }, sf: {}, sq: "" };
  const h = SC.schoolsHTML(S);
  assert.match(h, /<a href="#schools\/s-市立北一女中" data-act="open-school" data-id="s-市立北一女中"><b>市立北一女中<\/b><\/a>/);
  assert.match(h, /class="subtab on"[^>]*data-t="list">Schools \(6\)</); assert.match(h, /data-t="tidy">Names to tidy \(2\)</);
  assert.match(h, /data-act="sc-new">Add a school</); assert.match(h, /data-act="sc-import">Update from the Ministry list</);
  // Paul 2026-12-01：「this page dont have to show other names」。清單上不印其他寫法，但打其他寫法照樣找得到那一所。
  assert.doesNotMatch(h, /Also:|TFG/, "清單上不印其他寫法");
  assert.match(SC.schoolsHTML({ ...S, sq: "tfg" }), /<b>市立北一女中<\/b>/);
  assert.doesNotMatch(SC.schoolsHTML({ ...S, sq: "tfg" }), /市立建國中學/);
  const v = SC.schoolsHTML({ ...S, schools: { ...S.schools, can_manage: false } });
  assert.doesNotMatch(v, /sc-new|sc-import/, "看的人沒有加學校與更新名冊");
  assert.match(SC.schoolsHTML({ scErr: "The school tables are not there yet." }), /class="msg err"/);
  setLang("zh");
  assert.match(SC.schoolsHTML(S), /學校（6）/);
});

test("★ 還沒對到的寫法：管的人有建議與「加成一所新的學校」，看的人只看得到清單；有人填的字不會變成 HTML", () => {
  setLang("en");
  const evil = `"><img src=x onerror=alert(1)>`;
  const S = { schools: { can_manage: true, schools: LIST }, scTab: "tidy", untidy: [{ name: "北一女", n: 3 }, { name: evil, n: 1 }] };
  const h = SC.schoolsHTML(S);
  assert.match(h, /data-act="sc-link" data-raw="北一女" data-school="s-市立北一女中"[^>]*>市立北一女中 · 臺北市</);
  assert.match(h, /data-act="sc-link-pick" data-raw="北一女"/); assert.match(h, /data-act="sc-new-from" data-raw="北一女"/);
  assert.match(h, /<datalist id="sc-all">/);
  assert.doesNotMatch(h, /<img src=x/); assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;/);
  const v = SC.schoolsHTML({ ...S, schools: { can_manage: false, schools: LIST } });
  assert.match(v, /<b>北一女<\/b> <span class="tag">3 people<\/span>/); assert.doesNotMatch(v, /sc-link|sc-new-from/);
  assert.match(SC.schoolsHTML({ ...S, untidy: [] }), /Every name matches a school\./);
  setLang("zh");
});

test("★ 一所學校：教育部名冊上的校名改不了；聯絡人排在自己的處室底下；看的人沒有任何表單與按鈕", () => {
  setLang("en");
  const d = {
    can_manage: true,
    school: { id: "s1", code: "353303", name: "市立北一女中", name_en: "", kind: "high_school", city: "臺北市", country: "Taiwan", is_public: true, address: "100 臺北市", phone: "(02)23820484", url: "http://www.fg.tp.edu.tw", notes: "" },
    names: [{ norm: "北一女", name: "北一女" }],
    departments: [{ id: "d1", name: "輔導室", email: "guide@fg.example", phone: "", note: "" }],
    contacts: [{ id: "c1", department_id: "d1", name: "王老師", role: "組長", email: "wang@fg.example", phone: "", note: "" }, { id: "c2", department_id: null, name: "總機", role: "", email: "", phone: "02 2382 0484", note: "<b>x</b>" }],
    people: [{ id: "p1", name: "Ann", grad_year: 2027, current: true }, { id: "p2", name: "", grad_year: null, current: false }],
  };
  const S = { view: "schools", id: "s1", scEdit: "", scDraft: {} };
  const h = SC.schoolHTML(d, S);
  assert.match(h, /<input name="name" maxlength="120" value="市立北一女中" disabled>/);
  assert.match(h, /official name on the Ministry list/);
  const dept = h.slice(h.indexOf("<b>輔導室</b>"), h.indexOf("Contacts without a department"));
  assert.match(dept, /mailto:guide@fg\.example/); assert.match(dept, /<b>王老師<\/b> <span class="tag">組長<\/span>/); assert.doesNotMatch(dept, /總機/);
  assert.match(h.slice(h.indexOf("Contacts without a department")), /<b>總機<\/b>/);
  assert.match(h, /&lt;b&gt;x&lt;\/b&gt;/, "備註不會變成 HTML");
  assert.match(h, /data-act="sc-unlink" data-norm="北一女"/); assert.match(h, /Other names \(1\)/);
  assert.match(h, /<a href="#people\/p1" data-act="open-person" data-id="p1"><b>Ann<\/b><\/a> <span class="tag open">Here now<\/span>/); assert.match(h, /\(no name\)<\/b><\/a> <span class="tag">Earlier</);
  assert.match(h, /data-act="back-schools"/); assert.match(h, /data-act="sc-del" data-id="s1"/);
  for (const id of ["sc-depts", "sc-about", "sc-names", "sc-people"]) assert.ok(h.includes(`id="${id}"`), id + "（導覽指到這一塊）");
  // 正在改一位聯絡人：那一列變成表單，處室的下拉選著他現在的處室
  const e = SC.schoolHTML(d, { ...S, scEdit: "contact:c1" });
  assert.match(e, /<li data-scc="c1">[\s\S]*?<option value="d1" selected>輔導室<\/option>[\s\S]*?data-act="sc-contact-save" data-id="c1"/);
  // 自己加的學校（沒有代碼）校名改得動
  assert.doesNotMatch(SC.schoolHTML({ ...d, school: { ...d.school, code: null } }, S), /name="name"[^>]* disabled/);
  // 看的人
  const v = SC.schoolHTML({ ...d, can_manage: false }, S);
  assert.doesNotMatch(v, /<input|<select|<textarea|data-act="sc-/); assert.match(v, /王老師/); assert.match(v, /<span class="chip sm">北一女<\/span>/);
  setLang("zh");
});

test("★ 側欄與資料層接上了：紀錄多一頁學校（跟名錄同一批人），十二支函式都有對應的呼叫", () => {
  const it = RAIL.ITEMS.find(i => i.group === "records" && i.key === "schools");
  assert.deepEqual([it.area, it.who, it.label.en, it.label.zh], ["records", "ws:records", "Schools", "學校"]);
  assert.equal(RAIL.ITEMS.find(i => i.group === "records" && i.key === "people").who, it.who);
  const keys = RAIL.ITEMS.filter(i => i.group === "records").map(i => i.key);
  assert.equal(keys.indexOf("schools"), keys.indexOf("people") + 1, "排在「人」後面");
  const data = read("admin/records/src/data.js"), main = read("admin/records/src/main.js");
  for (const fn of ["sc_list", "sc_get", "sc_untidy", "sc_save", "sc_delete", "sc_link", "sc_unlink", "sc_import", "sc_dept_save", "sc_dept_delete", "sc_contact_save", "sc_contact_delete"]) {
    assert.ok(data.includes(`rpc("${fn}"`), `data.js 沒有叫 ${fn}`);
    assert.match(SQL, new RegExp(`grant execute on function[^;]*public\\.${fn}\\(`), `${fn} 沒有開給登入的人`);
  }
  assert.ok(main.includes('const VIEWS = ["overview", "forms", "people", "schools", "mailing", "yearly"]'), "main.js 的 VIEWS 沒有 schools");
  assert.ok(main.includes("if (!cur.code) p.name = v.name;"), "名冊上的校名不從這一頁送");
  // 沒跑遷移檔：那一頁說一句要跑哪一支，不是整頁壞掉
  assert.ok(main.includes('/sc_list/.test(String(e && e.message || e)) ? T("sc.noSql")'), "沒跑遷移檔的那一句不見了");
  assert.match(read("admin/records/src/strings.js"), /"sc\.noSql":\s+\{ zh: "[^"]*2027-01-29-schools\.sql/);
});

test("★ 遷移檔：四張表不開給前端；讀要 rc_can_view、寫要 rc_can_manage；既有的門一行沒改", () => {
  assert.match(SQL, /revoke all on public\.sc_schools, public\.sc_names, public\.sc_departments, public\.sc_contacts from public, anon, authenticated;/);
  const body = fn => { const m = SQL.match(new RegExp(`create or replace function public\\.${fn}\\([^)]*\\)[\\s\\S]*?\\nend \\$\\$;`)); assert.ok(m, fn); return m[0]; };
  for (const fn of ["sc_list", "sc_get", "sc_untidy"]) assert.match(body(fn), /begin\s+if not public\.rc_can_view\(\) then raise exception 'not_records_viewer'/, fn);
  for (const fn of ["sc_save", "sc_delete", "sc_link", "sc_unlink", "sc_import", "sc_dept_save", "sc_dept_delete", "sc_contact_save", "sc_contact_delete"]) {
    assert.match(body(fn), /begin\s+if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/, fn + " 第一句不是門");
  }
  assert.doesNotMatch(SQL, /create or replace function public\.(rc_can_view|rc_can_manage|rc_directory|rc_person|is_cadre)\(/, "不重寫既有的門與讀名錄的函式");
  assert.doesNotMatch(SQL, /create policy|alter policy|grant (select|insert|update|delete)/i, "沒有新的 RLS 政策，也沒有把表開給誰");
  // 裡面用的三支前端叫不到；trigger 兩個
  assert.match(SQL, /revoke all on function public\.sc_norm\(text\), public\.sc_loose\(text\), public\.sc_find\(text\), public\.sc_canon\(text\), public\.sc_apply_names\(\)/);
  assert.doesNotMatch(SQL.match(/grant execute on function[\s\S]*?to authenticated;/)[0], /sc_find|sc_canon|sc_apply_names/);
  assert.match(SQL, /create trigger sc_people_school before insert or update of school on public\.people/);
  assert.match(SQL, /create trigger sc_history_school before insert or update of school on public\.rc_schools/);
  // 聯絡人的 email 與電話不寫進變動紀錄
  assert.match(body("sc_contact_save"), /rc_log_it\('sc_contact_save', v_school, null, p - 'email' - 'phone'\)/);
});

test("教育部名冊那一份：每一所有代碼、校名、縣市、公私立；高中跟註冊表單那一份是同一批；大學有中文校名", () => {
  const dir = JSON.parse(read("admin/records/schools-directory.json")), app = JSON.parse(read("app/schools.json"));
  const hs = dir.schools.filter(s => !s.kind), uni = dir.schools.filter(s => s.kind === "university");
  assert.equal(hs.length + uni.length, dir.schools.length, "只有高中（沒有 kind）與大學兩種");
  assert.ok(hs.length >= 400); assert.equal(hs.length, app.schools.length);
  assert.equal(new Set(dir.schools.map(s => s.code)).size, dir.schools.length, "代碼不重複（高中六碼、大學四碼）");
  assert.equal(new Set(dir.schools.map(s => s.name)).size, dir.schools.length, "校名不重複（同名的補了縣市）");
  for (const s of dir.schools) assert.ok(s.code && s.name && s.county && typeof s.pub === "boolean", JSON.stringify(s));
  assert.deepEqual(hs.map(s => s.name).sort(), app.schools.map(s => s.label).sort());
  assert.deepEqual(Object.keys(app.schools[0]), ["name", "county", "pub", "label"], "註冊表單那一份沒有多帶地址電話，也沒有大學");
  assert.equal(dir.year, app.year);
  // Paul 2026-12-01：「why taiwan [university] dont have a chinese name」。大專校院從教育部的名錄來，校名是中文；英文名用網域借來的，借不到是空的。
  assert.ok(uni.length >= 100);
  for (const u of uni) { assert.match(u.name, /[\u4e00-\u9fff]/, u.name); assert.equal(u.code.length, 4); assert.equal(typeof u.name_en, "string"); }
  const ntu = uni.find(u => u.name === "國立臺灣大學");
  assert.deepEqual([ntu.name_en, ntu.county, ntu.pub], ["National Taiwan University", "臺北市", true]);
  const en = uni.map(u => u.name_en).filter(Boolean);
  assert.ok(en.length >= 40); assert.equal(new Set(en).size, en.length, "英文名不會借給兩所");
  for (const n of en) assert.doesNotMatch(n, /[\u4e00-\u9fff<>]/);
});

test("★ 2027-02-01 那一支：sc_import 每一列可以帶種類與英文名；之前用英文名加的那一所會被認成同一所；門沒變", () => {
  const U = read("supabase/migrations/2027-02-01-tw-universities.sql");
  assert.deepEqual([...U.matchAll(/create or replace function public\.(\w+)\(/g)].map(m => m[1]), ["sc_import"], "只重寫這一支");
  const body = U.match(/create or replace function public\.sc_import\(p jsonb\)[\s\S]*?\nend \$\$;/)[0];
  assert.match(body, /begin\s+if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/);
  assert.match(body, /v_kind not in \('high_school', 'university', 'other'\) then\s+raise exception 'bad_school_list'/);
  assert.match(body, /if not found and v_en <> '' then select \* into v from public\.sc_schools where norm = public\.sc_norm\(v_en\) and code is null; end if;/);
  assert.match(body, /name_en = case when name_en = '' then v_en else name_en end/, "人手填過的英文名不蓋");
  assert.doesNotMatch(U.slice(0, U.indexOf("-- ---------- 驗收")).replace(/--[^\n]*/g, ""), /create policy|alter table|create table|grant (select|insert|update|delete)|create trigger/i);
  // 跟 2027-01-29 那版比：地址電話網址只補空的那三行還在
  for (const col of ["address", "phone", "url"]) assert.ok(body.includes(`${col} = case when ${col} = '' then trim(coalesce(r->>'${col}', '')) else ${col} end`), col);
  assert.match(read("scripts/schools/build.mjs"), /https:\/\/stats\.moe\.gov\.tw\/files\/opendata\/u1_new\.json/);
});

// ── 2026-12-01 第二輪（Paul 用過之後）：學校那一格有建議但照樣可以自己打、大學、篩選收在右邊那一顆裡 ──
// 「If I type 北一女中, it's gonna come up with 市立北一女中, and I get to choose it. But also, if the [school] is not on the list, I wanted to be able to edit it」
// 「right now on the ministry, there's only high school… Vanderbilt, [NYU], all these university, how do we count that?」
// 「right now it says cities, and there's only Taiwan city… just like any other records, the filter should be on the right」
const UNI = [["New York University", "United States", "", "http://www.nyu.edu/"], ["Emory University", "United States", "Georgia", "http://www.emory.edu/"],
  ["Trinity College", "Ireland", "", ""], ["Trinity College", "United States", "", ""], ["National Taiwan University", "Taiwan", "", "http://www.ntu.edu.tw/"]];

test("★ 「人」那幾頁的學校那一格：打字有建議（校名、縣市、英文名、其他寫法都比得到），但還是一格可以自己打的字", () => {
  const ui = read("admin/records/src/ui.js");
  assert.equal((ui.match(/<input name="school"[^>]* list="sc-names" autocomplete="off">/g) || []).length, 3, "加人、過去的活動加人、加一所讀過的學校（改一個人那一格 2026-12-01 拿掉了）");
  const main0 = read("admin/records/src/main.js");
  assert.ok(main0.includes("const patch = { name_zh: v.name_zh, name_en: v.name_en, kind:") && !/patch\.school|school: v\.school/.test(main0.slice(main0.indexOf('if (act === "person-save")'), main0.indexOf('if (act === "merge")'))), "存基本資料不送 school，名單上那一所不會被清掉");
  // 2026-12-11：「名錄上改印這一所」那一顆拿掉了（學校那一塊每一列只有種類、校名、刪除）。名錄上印哪一所在加學校的時候決定：
  // 他還沒有學校，或加的是高中而名單上那一所不是高中。
  assert.ok(!main0.includes('act === "school-list"') && main0.includes('const mc = !String(pe.school || "").trim() || (level === "high" && UI.schoolLevel(pe.school, UI.dirLevel(dir, pe.school)) !== "high");'));
  assert.ok(main0.includes('D.saveSchoolAs(null, { person_id: S.id, school: v.school, year_from: v.year_from || "", year_to: v.year_to || "", level, make_current: mc })'));
  assert.match(ui, /<input name="institution" maxlength="120" list="sc-names" autocomplete="off">/, "去向的學校也有");
  assert.doesNotMatch(ui, /<select name="school"/, "不是下拉：清單上沒有的學校照樣打得進去");
  const h = SC.namesDatalistHTML([{ name: "市立北一女中", city: "臺北市", country: "Taiwan", name_en: "Taipei First Girls High School", names: ["TFG", "北一女"] }, { name: `X"<b>`, city: "", country: "United States", names: [] }]);
  assert.match(h, /^<datalist id="sc-names"><option value="市立北一女中" label="臺北市 · Taipei First Girls High School · TFG · 北一女"><\/option>/);
  assert.match(h, /<option value="X&quot;&lt;b&gt;" label="United States"><\/option><\/datalist>$/);
  assert.equal(SC.namesDatalistHTML(null), '<datalist id="sc-names"></datalist>');
  const main = read("admin/records/src/main.js");
  assert.ok(main.includes("t.innerHTML = SC.namesDatalistHTML(list);") && main.includes("document.body.appendChild(t.content);"), "建議清單放在 body，重畫不會把它洗掉");
  assert.ok(!main.includes("document.body.insertAdjacentHTML"), "check.sh 那條防頂欄畫到 body 的守門認這幾個字");
  assert.ok(main.includes("loadSchools().then(syncSchoolNames).catch(() => {})"), "拿不到學校清單不擋，那一格照舊可以打");
});

test("★ 大學：有人填的字跟名冊上的校名一樣才認（大小寫空白不算）；同名兩所的不猜；縮寫不認", () => {
  const idx = SC.uniIndex(UNI);
  assert.deepEqual(SC.recognise("new york  university", idx), { raw: "new york  university", name: "New York University", kind: "university", country: "United States", city: "", url: "http://www.nyu.edu/" });
  assert.equal(SC.recognise("Emory University", idx).city, "Georgia");
  assert.equal(SC.recognise("Trinity College", idx), null, "愛爾蘭與美國各有一所，不猜");
  assert.equal(SC.recognise("NYU", idx), null); assert.equal(SC.recognise("", idx), null); assert.equal(SC.recognise("Emory University", null), null);
  assert.deepEqual(SC.recogniseAll([{ name: "NYU", n: 3 }, { name: "Emory University", n: 6 }, { name: "National Taiwan University", n: 1 }], { uni: idx }).map(h => h.name + "/" + h.country), ["Emory University/United States", "National Taiwan University/Taiwan"]);
  assert.equal(SC.uniIndex(null).size, 0);
  // 畫面：管的人、名冊載回來了才有「把這幾所大學加進來」；看的人沒有
  setLang("en");
  const S = { schools: { can_manage: true, schools: LIST }, scTab: "tidy", untidy: [{ name: "Emory University", n: 6 }, { name: "NYU", n: 3 }], uniIndex: { uni: idx, extra: SC.extraIndex([]), near: SC.nearIndex(UNI) } };
  const h = SC.schoolsHTML(S);
  assert.match(h, /<b>1 of these is a school we recognise\.<\/b>/); assert.match(h, /data-act="sc-uni-all"[^>]*>Add 1 school</);
  assert.match(h, /data-act="sc-uni-add" data-raw="Emory University"[^>]*>Add as a university \(United States\)</);
  assert.equal((h.match(/data-act="sc-uni-add"/g) || []).length, 1, "NYU 那一列沒有");
  assert.doesNotMatch(SC.schoolsHTML({ ...S, uniIndex: null }), /sc-uni/, "名冊還沒載回來就不印");
  assert.doesNotMatch(SC.schoolsHTML({ ...S, schools: { can_manage: false, schools: LIST } }), /sc-uni/);
  setLang("zh");
});

test("★ 全世界大學的名冊：沒有「Province of China」；台灣的大學在裡面；每一列是校名、國家、州省、網站，字都是乾淨的", () => {
  const txt = read("admin/records/universities.json"), d = JSON.parse(txt);
  assert.doesNotMatch(txt, /Province of China/i);
  assert.ok(d.list.length > 5000); assert.equal(d.license, "MIT");
  assert.ok(d.list.filter(r => r[1] === "Taiwan").length > 50);
  assert.ok(d.list.some(r => r[0] === "National Taiwan University" && r[1] === "Taiwan"));
  for (const n of ["New York University", "Vanderbilt University", "Emory University", "Boston University"]) assert.equal(d.list.filter(r => r[0] === n).length, 1, n);
  for (const r of d.list) {
    assert.ok(Array.isArray(r) && r.length === 4 && r.every(v => typeof v === "string"), JSON.stringify(r));
    assert.ok(r[0].length >= 2 && r[0].length <= 120 && !/[<>{}\\]/.test(r[0]) && !/[,()]/.test(r[1]), JSON.stringify(r));
    assert.ok(r[3] === "" || /^https?:\/\//.test(r[3]), r[3]);
  }
  assert.ok(Buffer.byteLength(txt) < 1024 * 1024, "一百萬位元組以內（只有管的人打開那一頁才載）");
  const script = read("scripts/schools/build-universities.mjs");
  assert.match(script, /"Taiwan, Province of China": "Taiwan"/); assert.match(script, /if \(unknown\.size\) throw new Error/);
});

test("★ 學校清單的篩選收在搜尋框右邊那一顆裡；多了國家，縣市的選項跟著國家走", () => {
  setLang("en");
  const list = LIST.concat([school({ name: "New York University", code: null, kind: "university", is_public: null, city: "New York", country: "United States" })]);
  const S = { schools: { can_manage: true, schools: list, n_untidy: 0 }, sf: {}, sq: "" };
  const closed = SC.schoolsHTML(S);
  assert.match(closed, /id="sc-find"[^>]*><button type="button" class="fbx-btn" data-act="sc-filters" aria-expanded="false" aria-controls="sc-filters"><svg[^>]*>.*?<\/svg><span>Filters<\/span><\/button>/s);
  assert.doesNotMatch(closed, /class="fbx-panel"|<select/, "收著的時候沒有下拉");
  const open = SC.schoolsHTML({ ...S, scfOpen: true, sf: { country: "United States", people: true } });
  assert.match(open, /class="fbx-btn on"[^>]*aria-expanded="true"[\s\S]*?<b class="fbx-n">2<\/b>/);
  assert.match(open, /data-act="sc-unset" data-k="country"[^>]*>United States ×</); assert.match(open, /data-act="sc-unset" data-k="people"/);
  const names = [...open.matchAll(/<select name="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(names, ["kind", "country", "city", "type"]);
  assert.match(open, /<option value="United States" selected>United States \(1\)<\/option>/);
  const city = open.slice(open.indexOf('<select name="city"'), open.indexOf('<select name="type"'));
  assert.match(city, /New York \(1\)/); assert.doesNotMatch(city, /臺北市/, "選了美國就不列台灣的縣市");
  assert.match(open, /data-act="sc-clear"/); assert.match(open, />Done</);
  // 純函式
  assert.deepEqual(SC.filterSchools(list, "", { country: "United States" }).map(s => s.name), ["New York University"]);
  assert.deepEqual(SC.countryOptions(list)[0], ["Taiwan", 6]);
  assert.deepEqual(SC.cityOptions(list, "Taiwan").map(x => x[0]).includes("New York"), false); assert.equal(SC.cityOptions(list).length, 5);
  assert.deepEqual(SC.activeFilters({ kind: "university", type: "private", contacts: true, city: "" }).map(c => c.text), ["University", "Private", "Has contacts"]);
  // 清單上：海外的學校印國家，台灣的印縣市
  assert.match(closed, /<b>New York University<\/b><\/a> <span class="tag">New York, United States<\/span>/); assert.match(closed, /<b>市立北一女中<\/b><\/a> <span class="tag">臺北市<\/span>/);
  const main = read("admin/records/src/main.js");
  assert.ok(main.includes('...(el.name === "country" ? { city: "" } : {})'), "換了國家，縣市那一格清掉");
  setLang("zh");
});

test("★ 2027-01-31 那一支：一次加很多所要管得了紀錄、已經認得出來的不重複加；學校的 email 多回國家；沒有重寫別的函式", () => {
  const U = read("supabase/migrations/2027-01-31-universities.sql");
  const body = fn => U.match(new RegExp(`create or replace function public\\.${fn}\\([^)]*\\)[\\s\\S]*?\\nend \\$\\$;`))[0];
  assert.match(body("sc_add_many"), /begin\s+if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/);
  assert.match(body("sc_add_many"), /if public\.sc_find\(v_name\) is not null then v_skipped := v_skipped \+ 1; continue; end if;/);
  assert.match(body("sc_add_many"), /jsonb_array_length\(p\) > 2000/);
  assert.match(body("ml_school_emails"), /begin\s+if not public\.rc_can_view\(\) then raise exception 'not_records_viewer'/);
  assert.match(body("ml_school_emails"), /'country', s\.country/);
  assert.deepEqual([...U.matchAll(/create or replace function public\.(\w+)\(/g)].map(m => m[1]), ["sc_add_many", "ml_school_emails"]);
  assert.doesNotMatch(U.slice(0, U.indexOf("-- ---------- 驗收")).replace(/--[^\n]*/g, ""), /create policy|alter table|create table|grant (select|insert|update|delete)|net\.http|mail_outbox/i);
  // 兩支 ml_school_emails 除了 country 那一格之外一模一樣
  const old = read("supabase/migrations/2027-01-30-mailing.sql").match(/create or replace function public\.ml_school_emails\(\)[\s\S]*?\nend \$\$;/)[0];
  assert.equal(body("ml_school_emails").replace("'country', s.country, ", ""), old);
  assert.ok(read("admin/records/src/data.js").includes('rpc("sc_add_many"'));
});

// ── 2026-12-01 第三輪：Paul 看著「還沒對到的寫法」 ──
// 「a pretty obvious school. For example, Taipei American School… the Ohio State University… Hsinchu International School… Northeastern…
//   Pacific American School… Taipei European School… how are these not in the system? … there's one that has like Taipei First Girl High School
//   and UWC Costa Rica. These are two different schools… So how do we solve that?」
const MORE = JSON.parse(read("admin/records/more-schools.json")).schools;

test("★ 手寫的那一份（國際學校與 UWC）：Paul 講的那幾所都在；打中文名或縮寫也認得出來，加的時候其他寫法一起帶", () => {
  const ex = SC.extraIndex(MORE);
  for (const n of ["Taipei American School", "Taipei European School", "Hsinchu International School", "Pacific American School", "UWC Costa Rica"]) assert.equal(SC.recogniseExtra(n, ex).name, n, n);
  const zh = SC.recogniseExtra("台北美國學校", ex);
  assert.deepEqual([zh.name, zh.kind, zh.country, zh.city], ["Taipei American School", "high_school", "Taiwan", "臺北市"], "台與臺不分");
  assert.ok(zh.names.includes("臺北美國學校") && zh.names.includes("TAS"), "加進來的時候中文名與縮寫一起記成其他寫法");
  assert.equal(SC.recogniseExtra("uwcsea", ex).name, "UWC South East Asia"); assert.equal(SC.recogniseExtra("LPCUWC", ex).country, "Hong Kong");
  assert.equal(SC.recogniseExtra("Some Other School", ex), null); assert.equal(SC.recogniseExtra("TAS", null), null);
  // 檔案本身：每一所有名字、種類、國家；鑰匙不會指到兩所；沒有奇怪的字
  assert.ok(MORE.length >= 25);
  const seen = new Map();
  for (const m of MORE) {
    assert.ok(m.name && ["high_school", "university", "other"].includes(m.kind) && m.country && Array.isArray(m.names), JSON.stringify(m));
    assert.ok(m.url === "" || /^https:\/\//.test(m.url), m.url);
    for (const n of [m.name, ...m.names]) { assert.doesNotMatch(n, /[<>]|Province of China/); const k = SC.norm(n); assert.ok(!seen.has(k) || seen.get(k) === m.name, `${n} 指到兩所：${seen.get(k)} 與 ${m.name}`); seen.set(k, m.name); }
  }
  assert.equal(MORE.filter(m => /UWC|United World College/.test(m.name)).length, 18, "UWC 十八所學院");
  // 兩份名冊一起認：手寫那一份先
  const idx = { uni: SC.uniIndex(UNI), extra: ex, near: SC.nearIndex(UNI) };
  assert.deepEqual(SC.recogniseAll([{ name: "TAS" }, { name: "Emory University" }, { name: "NYU" }], idx).map(h => h.name), ["Taipei American School", "Emory University"]);
});

test("★ 差一點的大學：The、校區、同名兩國的列成按鈕讓人點，不自動加；一個字的寫法不比", () => {
  const list = [["Ohio State University - Columbus", "United States", "Ohio", "http://osu.example/"], ["Ohio State University Agricultural Technical Institute", "United States", "", ""],
    ["Northeastern University", "China", "", ""], ["Northeastern University", "United States", "", ""], ["University College London, University of London", "United Kingdom", "", ""],
    ["Iowa State University", "United States", "", ""], ["Brown University", "United States", "", ""], ["Texas A&M University - College Station", "United States", "", ""]];
  const near = SC.nearIndex(list), names = r => SC.nearUnis(r, near, 3).map(x => x.name + "/" + x.country);
  assert.deepEqual(names("The Ohio State University"), ["Ohio State University - Columbus/United States", "Ohio State University Agricultural Technical Institute/United States"]);
  assert.deepEqual(names("Northeastern University"), ["Northeastern University/China", "Northeastern University/United States"], "同名兩國都列，讓人選");
  assert.deepEqual(names("University College London"), ["University College London, University of London/United Kingdom"]);
  assert.deepEqual(names("Texas A&M University"), ["Texas A&M University - College Station/United States"]);
  assert.deepEqual(names("Brown"), [], "只有一個字的不比"); assert.deepEqual(names("Some School Nobody Knows"), []); assert.deepEqual(SC.nearUnis("x y", null, 3), []);
  assert.deepEqual(SC.nearUnis("The Ohio State University", near, 3)[0], { raw: "The Ohio State University", name: "Ohio State University - Columbus", kind: "university", country: "United States", city: "Ohio", url: "http://osu.example/", names: ["The Ohio State University"] }, "人寫的那個字跟著記成其他寫法");
  assert.equal(SC.words("The University of Texas at Austin"), "university texas austin"); assert.equal(SC.words("Texas A&M University - Commerce"), "texas a m university commerce");
  // 畫面：那幾顆排在那一列；已經在清單上的那一所不重複列；看的人沒有
  setLang("en");
  const S = { schools: { can_manage: true, schools: LIST }, scTab: "tidy", untidy: [{ name: "The Ohio State University", n: 3 }, { name: "Northeastern University", n: 2 }], uniIndex: { uni: SC.uniIndex(list), extra: SC.extraIndex([]), near } };
  const h = SC.schoolsHTML(S);
  assert.match(h, /data-act="sc-near-add" data-raw="The Ohio State University" data-j="0"[^>]*>Add Ohio State University - Columbus \(United States\)</);
  assert.equal((h.match(/data-act="sc-near-add" data-raw="Northeastern University"/g) || []).length, 2);
  assert.doesNotMatch(h, /sc-uni-all/, "差一點的不算進「一次全加」：同名兩國的不能替人選");
  const have = SC.schoolsHTML({ ...S, schools: { can_manage: true, schools: LIST.concat([school({ name: "Ohio State University - Columbus", code: null, kind: "university", country: "United States" })]) } });
  assert.doesNotMatch(have, /Add Ohio State University - Columbus \(United States\)/);
  assert.doesNotMatch(SC.schoolsHTML({ ...S, schools: { can_manage: false, schools: LIST } }), /sc-near-add|sc-split/);
  const main = read("admin/records/src/main.js");
  assert.ok(main.includes("...(h.names && h.names.length ? { names: h.names } : {})"), "加的時候把其他寫法一起送");
  setLang("zh");
});

test("★ 英文的寫法不再亂建議：通用的字（university、school、high）不算，有辨識度的字要一邊整個包在另一邊裡", () => {
  const L = [school({ name: "Iowa State University", code: null, kind: "university" }), school({ name: "The University of Texas at Austin", code: null, kind: "university" }),
    school({ name: "私立奎山實驗高級中學", names: ["Taipei Kuei Shan School"] }), school({ name: "市立北一女中", names: ["Taipei First Girls High School", "TFG"] }),
    school({ name: "University of Chicago", code: null, kind: "university" }), school({ name: "New York University", code: null, kind: "university" })];
  const names = r => SC.suggest(r, L).map(s => s.name);
  assert.deepEqual(names("The Ohio State University"), [], "以前會建議 Iowa State University");
  assert.deepEqual(names("Taipei American School"), [], "以前會建議奎山");
  assert.deepEqual(names("University of Texas-Austin"), ["The University of Texas at Austin"]);
  assert.deepEqual(names("Taipei first girls high school"), ["市立北一女中"]);
  assert.deepEqual(names("The University of Chicago"), ["University of Chicago"]);
  assert.deepEqual(names("New York Univezity"), ["New York University"], "打錯一個字還是找得到");
  assert.deepEqual(names("北一女"), ["市立北一女中"], "中文的寫法照舊");
});

test("★ 一格字是兩所學校：那一列打開兩格照先後挑；找學校那一格打英文名、縮寫、「台北美國」都找得到", () => {
  setLang("en");
  const list = LIST.concat([school({ name: "Taipei American School", code: null, names: ["臺北美國學校", "TAS"], city: "臺北市" })]);
  const S = { schools: { can_manage: true, schools: list }, scTab: "tidy", untidy: [{ name: "Taipei First Girls High School & UWC Costa Rica", n: 2 }, { name: "CKHS", n: 1 }], uniIndex: null };
  const closed = SC.schoolsHTML(S);
  assert.equal((closed.match(/data-act="sc-split-open"/g) || []).length, 2, "每一列一顆「這是兩所學校」"); assert.doesNotMatch(closed, /data-scsplit/);
  const open = SC.schoolsHTML({ ...S, scSplit: "Taipei First Girls High School & UWC Costa Rica" });
  assert.equal((open.match(/data-scsplit/g) || []).length, 1, "只有那一列打開");
  assert.match(open, /<label><i>Earlier school<\/i><input list="sc-all" name="a"[^>]*><\/label><label><i>Later school<\/i><input list="sc-all" name="b"/);
  assert.match(open, /data-act="sc-split" data-raw="Taipei First Girls High School &amp; UWC Costa Rica"[^>]*>Split into these two</);
  assert.match(open, /<option value="Taipei American School · 臺北市" label="臺北美國學校 · TAS · 台北美國學校"><\/option>/, "臺的寫法多放一份台的");
  assert.equal(SC.pickHint({ name: "市立臺中一中", name_en: "", names: [] }), "市立台中一中");
  assert.equal(SC.pickHint({ name: "X", names: [] }), "");
  const main = read("admin/records/src/main.js"), data = read("admin/records/src/data.js");
  assert.ok(main.includes("D.scSplit(b.dataset.raw, [a.id, c.id])") && main.includes("if (!a || !c || a.id === c.id)"));
  assert.ok(data.includes('rpc("sc_split", { p_raw: raw, p_schools: schools })') && data.includes('fetch("more-schools.json"'));
  setLang("zh");
});

test("★ 2027-02-02 那一支：加學校連其他寫法一起記（已經有人用的不搶）；拆學校兩到四所、名錄印最後一所、不記成其他寫法；門沒變", () => {
  const U = read("supabase/migrations/2027-02-02-split-and-names.sql");
  assert.deepEqual([...U.matchAll(/create or replace function public\.(\w+)\(/g)].map(m => m[1]), ["sc_add_many", "sc_split"]);
  const body = fn => U.match(new RegExp(`create or replace function public\\.${fn}\\([^)]*\\)[\\s\\S]*?\\nend \\$\\$;`))[0];
  for (const fn of ["sc_add_many", "sc_split"]) assert.match(body(fn), /begin\s+if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/, fn);
  assert.match(body("sc_add_many"), /continue when exists \(select 1 from public\.sc_schools where norm = v_n\) or exists \(select 1 from public\.sc_names where norm = v_n\);/);
  assert.match(body("sc_add_many"), /jsonb_array_length\(r->'names'\) > 20/);
  assert.match(body("sc_split"), /array_length\(p_schools, 1\) < 2 or array_length\(p_schools, 1\) > 4/);
  assert.match(body("sc_split"), /if public\.sc_find\(p_raw\) is not null then raise exception 'name_is_school'/, "本身就是一所學校的字不拆");
  assert.match(body("sc_split"), /update public\.people set school = v_names\[array_length\(v_names, 1\)\]/);
  assert.doesNotMatch(body("sc_split"), /sc_names/, "那一格字不是任何一所的名字，不記成其他寫法");
  assert.doesNotMatch(U.slice(0, U.indexOf("-- ---------- 驗收")).replace(/--[^\n]*/g, ""), /create policy|alter table|create table|create trigger|grant (select|insert|update|delete)|net\.http/i);
});

test("★ 不是學校的字（無、自學、gap year）：每一列一顆「不是學校」；標過的收在最下面，管的人可以放回去；看得到的人看不到按鈕", () => {
  setLang("en");
  const S = { schools: { can_manage: true, schools: LIST }, scTab: "tidy", untidy: [{ name: "自學 <b>", n: 1 }, { name: "CKHS", n: 1 }], uniIndex: null, scSkipped: [] };
  const html = SC.schoolsHTML(S);
  assert.equal((html.match(/data-act="sc-skip"/g) || []).length, 2, "每一列一顆");
  assert.match(html, /data-act="sc-skip" data-raw="自學 &lt;b&gt;"[^>]*>Not a school</);
  assert.doesNotMatch(html, /sc-skipped/, "一個都沒標過就不印那一格");
  const withSkipped = SC.schoolsHTML({ ...S, scSkipped: [{ norm: "gapyear", name: "gap <i>year", n: 2 }, { norm: "無", name: "無", n: 0 }] });
  assert.match(withSkipped, /<details class="sc-skipped"><summary>Marked as not a school \(2\)<\/summary>/);
  assert.match(withSkipped, /<b>gap &lt;i&gt;year<\/b> <span class="tag">2 people<\/span> <button type="button" class="btn quiet sm" data-act="sc-unskip" data-norm="gapyear" data-name="gap &lt;i&gt;year">Put back</);
  assert.ok(withSkipped.indexOf("sc-skipped") > withSkipped.indexOf("sc-tidylist"), "在清單下面");
  // 清單整理完了，標過的那一格照樣在
  const done = SC.schoolsHTML({ ...S, untidy: [], scSkipped: [{ norm: "無", name: "無", n: 1 }] });
  assert.match(done, /Every name matches a school\./); assert.match(done, /sc-skipped/);
  // 讀得到但管不了的人：看得到標過哪些，沒有任何一顆按鈕
  const viewer = SC.schoolsHTML({ ...S, schools: { can_manage: false, schools: LIST }, scSkipped: [{ norm: "無", name: "無", n: 1 }] });
  assert.match(viewer, /sc-skipped/); assert.doesNotMatch(viewer, /data-act="sc-skip"|data-act="sc-unskip"/);
  const main = read("admin/records/src/main.js"), data = read("admin/records/src/data.js");
  assert.ok(data.includes('rpc("sc_skip", { p_raw: raw })') && data.includes('rpc("sc_unskip", { p_norm: norm })'));
  assert.match(data, /scSkippedList = \(\) => rpc\("sc_skipped_list"\)[^\n]*\.catch\(\(\) => \[\]\)/, "那一支還沒跑的時候是空的，不擋整頁");
  assert.ok(main.includes('act === "sc-skip" ? D.scSkip(b.dataset.raw) : D.scUnskip(b.dataset.norm)'));
  setLang("zh");
});

test("★ 2027-02-03 那一支：標與放回去要管得了紀錄；標了不改任何人的資料；本身是學校的字不收；新的表不開給前端", () => {
  const U = read("supabase/migrations/2027-02-03-not-a-school.sql");
  const code = U.slice(0, U.indexOf("-- ---------- 驗收")).replace(/--[^\n]*/g, "");
  assert.deepEqual([...U.matchAll(/create or replace function public\.(\w+)\(/g)].map(m => m[1]), ["sc_untidy", "sc_skipped_list", "sc_skip", "sc_unskip"]);
  const body = fn => U.match(new RegExp(`create or replace function public\\.${fn}\\([^)]*\\)[\\s\\S]*?\\nend \\$\\$;`))[0];
  for (const fn of ["sc_skip", "sc_unskip"]) assert.match(body(fn), /begin\s+if not public\.rc_can_manage\(\) then raise exception 'not_records_manager'/, fn);
  for (const fn of ["sc_untidy", "sc_skipped_list"]) assert.match(body(fn), /begin\s+if not public\.rc_can_view\(\) then raise exception 'not_records_viewer'/, fn);
  assert.match(body("sc_skip"), /if public\.sc_find\(p_raw\) is not null then raise exception 'name_is_school'/);
  assert.doesNotMatch(body("sc_skip") + body("sc_unskip"), /public\.people|public\.rc_schools|sc_names/, "只動 sc_skipped 那一張");
  assert.match(body("sc_untidy"), /not exists \(select 1 from public\.sc_skipped k where k\.norm = public\.sc_norm\(t\.raw\)\)/);
  // 跟 2027-01-29 那版比：除了多出來的那一個條件，一個字都沒有變
  const old = SQL.match(/create or replace function public\.sc_untidy\(\)[\s\S]*?\nend \$\$;/)[0].replace(/\s+/g, " ");
  assert.equal(body("sc_untidy").replace(/\s+and not exists \(select 1 from public\.sc_skipped k where k\.norm = public\.sc_norm\(t\.raw\)\)/, "").replace(/\s+/g, " "), old);
  assert.match(code, /alter table public\.sc_skipped enable row level security;\s*revoke all on public\.sc_skipped from public, anon, authenticated;/);
  assert.doesNotMatch(code, /create policy|create trigger|grant (select|insert|update|delete)|net\.http|drop table|delete from public\.(people|rc_)/i);
  assert.ok(read("scripts/db/smoke.sh").includes("2027-02-03-not-a-school.sql"), "smoke.sh 有跑這一支");
});
