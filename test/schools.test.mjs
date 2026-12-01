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
  assert.match(h, /Also: TFG/);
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

test("教育部名冊那一份：每一所有代碼、校名、縣市、公私立；跟註冊表單那一份是同一批學校", () => {
  const dir = JSON.parse(read("admin/records/schools-directory.json")), app = JSON.parse(read("app/schools.json"));
  assert.ok(dir.schools.length >= 400); assert.equal(dir.schools.length, app.schools.length);
  assert.equal(new Set(dir.schools.map(s => s.code)).size, dir.schools.length, "代碼不重複");
  assert.equal(new Set(dir.schools.map(s => s.name)).size, dir.schools.length, "校名不重複（同名的補了縣市）");
  for (const s of dir.schools) assert.ok(s.code && s.name && s.county && typeof s.pub === "boolean", JSON.stringify(s));
  assert.deepEqual(dir.schools.map(s => s.name).sort(), app.schools.map(s => s.label).sort());
  assert.deepEqual(Object.keys(app.schools[0]), ["name", "county", "pub", "label"], "註冊表單那一份沒有多帶地址電話");
  assert.equal(dir.year, app.year);
});
