// 後台「對外」那一組的資料層：資源目錄、團隊頁核可、校友頁核可、信件文案。
// 2026-10-15 從 admin/src/data.js 原樣搬過來（後台拆成四個資料夾，見 README「後台的四個資料夾」）。
// 直接用 shared/，**不 import 別的功能資料夾**，也不 import admin/src/
//（一個資料夾壞掉不該讓別的資料夾打不開）。
import { supabase } from "../../../shared/supabase.js";
import { authMessage, whoAmI } from "../../../shared/auth.js";
import { T, lang } from "./strings.js";

const need = () => { if (!supabase) throw new Error(authMessage(null)); };

// 我是誰。role 決定看不看得到這一頁，board_role 決定改不改得動，
// team 決定看得到哪一份表單。**三個都要**，少一個就得在別的地方猜。
export async function loadMe(userId) {
  need();
  // 2026-11-06 起從 shared/auth.js 的 whoAmI() 拿：profiles 與 my_access() 同時查、同一個分頁十分鐘內不重問
  //（理由與清除時機寫在那裡）。這裡只負責把那一列整理成這一組要的形狀。
  const { row: data, ws, info } = await whoAmI(userId);
  if (!data) return null;
  return {
    role: data.role,
    board: data.board_role || "member", rank: data.rank_real || data.board_role || "member",
    team: data.team || "",
    name: data.name_zh || data.name_en || "",
    senior: data.board_role === "president" || data.board_role === "senior_adviser",
    pres: data.board_role === "president",
    ws,
    // 每個工作區是哪個 team 的、叫什麼（2026-11-23）：側欄的「我的工作區」用。
    wsInfo: info || {},
  };
}

// ── 資源（批 5）────────────────────────────────────────────────────────
// ── 批 5：資源 ────────────────────────────────────────────────────────
// 後台這一邊一律用完整欄位（幹部一定是 authenticated，拿得到 url）。
// 對外那一頁的兩種查詢在 resources/src/main.js，**兩邊刻意分開**。
// 2027-01-13 起多讀 section_id（這一筆放在哪一個大標底下，2027-01-13-resource-sections.sql）。
// 那一支還沒跑的時候這一欄不存在（42703），退回只讀原本那幾欄，這一頁照樣打得開。
export async function loadResources() {
  need();
  const COLS = "id, title, blurb, kind, url, team, status, ord, updated_at";
  const q = cols => supabase.from("resources").select(cols).order("ord");
  let { data, error } = await q(COLS + ", section_id");
  if (error && notMigrated(error)) ({ data, error } = await q(COLS));
  if (error) throw error;
  return data || [];
}

// section_id 只有表單裡真的有那一格（大標那張表讀得到）才會送，所以遷移檔還沒跑的時候存檔不會壞。
const RES_FIELDS = ["title", "blurb", "kind", "url", "team", "status", "ord", "section_id"];
export async function saveResource(id, patch) {
  need();
  const clean = {};
  for (const k of RES_FIELDS) if (k in patch) clean[k] = patch[k];
  if ("section_id" in clean) clean.section_id = clean.section_id || null;
  if (!clean.title) throw new Error(T("err.resName"));
  // 2027-02-16：連結可以空著。一筆資源現在可以是一篇文章，連結放在文章的每一段裡，最上面這一條不一定要有。
  // 有填就要是 https 開頭（資料庫沒有擋這一欄，這裡擋）。空的送 null（那支遷移檔跑過之後這一欄才收 null）。
  if ("url" in clean) {
    clean.url = String(clean.url || "").trim() || null;
    if (clean.url && !/^https:\/\//i.test(clean.url)) throw new Error(T("err.raUrl"));
  }
  if (id) {
    const { error } = await supabase.from("resources").update(clean).eq("id", id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await supabase.from("resources").insert(clean).select("id").single();
  if (error) throw error;
  return data.id;
}

// ── 資源的每一篇：封面、內文、一段一段（2027-02-16-resource-articles.sql）──────────────
// Paul 2026-12-07：「you click into it, we jump into another pages, and there's an article… a few pictures… introduction below」。
// 那兩張表前端讀不到也寫不了，全部走資料庫的五支函式；改得動的人是那筆資源所屬 team 的「改」與「管」（跟改那一列同一個條件）。
// 回 { can_edit, body, cover_url, cover_ok, parts: [{ id, heading, body, image_url, image_ok, url }] }；
// 那一支還沒跑就回 { missing: true }，畫面印一句要先跑哪一支，上面那幾格照常用。
export async function loadResourceArticle(id) {
  need();
  const { data, error } = await supabase.rpc("resource_article", { p_id: id });
  if (error) {
    if (String(error.code) === "PGRST202" || /Could not find the function/.test(String(error.message || ""))) return { missing: true };
    throw error;
  }
  const a = data || {};
  return { can_edit: !!a.can_edit, body: a.body || "", cover_url: a.cover_url || "", cover_ok: !!a.cover_ok, parts: Array.isArray(a.parts) ? a.parts : [] };
}
// patch 的鍵：body、cover_url（空字串是拿掉）、cover_ok。換了封面，資料庫會自己把同意變回沒勾。回存完的那一整份。
export async function saveResourceArticle(id, patch) {
  need();
  const { data, error } = await supabase.rpc("save_resource_article", { p_id: id, p_patch: patch });
  if (error) throw error;
  return data || {};
}
// partId 是 null 就是在最後面加一段（要給 resourceId）；有 partId 就是改那一段。
// patch 的鍵：heading、body、image_url（空字串是拿掉）、image_ok、url。回存完的那一段。
export async function saveResourcePart(resourceId, partId, patch) {
  need();
  const { data, error } = await supabase.rpc("save_resource_part", { p_resource: resourceId || null, p_id: partId || null, p_patch: patch || {} });
  if (error) throw error;
  return data || {};
}
export async function deleteResourcePart(partId) {
  need();
  const { error } = await supabase.rpc("delete_resource_part", { p_id: partId });
  if (error) throw error;
}
export async function reorderResourceParts(resourceId, ids) {
  need();
  const { error } = await supabase.rpc("reorder_resource_parts", { p_resource: resourceId, p_ids: ids });
  if (error) throw error;
}
// 傳一張已經縮好的圖到 resources bucket，回公開網址。路徑 <資源 id>/<時間>-<亂數>.jpg，不用原檔名（原檔名可能有人名）。
// ⚠ 傳上去不等於對外：資料庫只把勾了同意的那幾張交給對外那一頁。但檔案本身的網址猜得到就打得開，所以有人的圖沒有同意就不要傳。
export async function uploadResourceImage(resourceId, blob) {
  need();
  const name = `${resourceId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from("resources").upload(name, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) {
    if (/Bucket not found/i.test(String(error.message || ""))) throw new Error(T("err.raBucket"));
    throw error;
  }
  return supabase.storage.from("resources").getPublicUrl(name).data.publicUrl;
}
export async function removeResourceImage(url) {
  const m = /\/object\/public\/resources\/(.+)$/.exec(String(url || ""));
  if (m) { try { await supabase.storage.from("resources").remove([decodeURIComponent(m[1])]); } catch (e) { /* 檔留著，不擋 */ } }
}

// ── 資源的大標（2027-01-13-resource-sections.sql）────────────────────────
// Paul 2026-11-25：「at the backstage you can just let us name what resources, the big heading is」
// 一個大標是對外 /resources/ 上的一塊（例如「大學介紹」）。讀是公開的；加、改、刪走資料庫的兩支函式，
// 按得了的人由資料庫決定（Co-President、Senior Adviser，或至少一個 team 的「管」），這裡只是問一聲好決定要不要畫按鈕。
// 資料庫講「沒有這張表、這一欄、這支函式」的那幾種代號：都是同一件事，那一支遷移檔還沒跑。
export function notMigrated(error) {
  const code = String((error && error.code) || ""), msg = String((error && error.message) || "");
  return ["42703", "42P01", "PGRST202", "PGRST204", "PGRST205"].includes(code)
    || (/Could not find|does not exist/.test(msg) && /resource_section|section_id/.test(msg));
}
const SECTIONS_SQL = "sections_not_migrated";
// 回 { rows, missing, canManage }。missing 是 true 的時候畫面只印一句要先跑哪一支，其他照舊。
export async function loadResourceSections() {
  need();
  const { data, error } = await supabase.from("resource_sections").select("id, name_zh, name_en, ord").order("ord");
  if (error) {
    if (notMigrated(error)) return { rows: [], missing: true, canManage: false };
    throw error;
  }
  const can = await supabase.rpc("can_manage_resource_sections");
  return { rows: data || [], missing: false, canManage: !can.error && can.data === true };
}
// id 是空的就是加一個。回那一個大標的 id。
export async function saveResourceSection(id, patch) {
  need();
  const ord = Number(patch.ord);
  const { data, error } = await supabase.rpc("save_resource_section", {
    p_id: id || null, p_name_zh: String(patch.name_zh || "").trim(), p_name_en: String(patch.name_en || "").trim(),
    p_ord: Number.isFinite(ord) && String(patch.ord).trim() !== "" ? Math.round(ord) : 100,
  });
  if (error) throw (notMigrated(error) ? new Error(SECTIONS_SQL) : error);
  return data;
}
// 刪一個大標。底下的資源不會被刪，只是變回沒有分。回底下原本有幾筆。
export async function deleteResourceSection(id) {
  need();
  const { data, error } = await supabase.rpc("delete_resource_section", { p_id: id });
  if (error) throw (notMigrated(error) ? new Error(SECTIONS_SQL) : error);
  return Number(data) || 0;
}

export async function deleteResource(id) {
  need();
  const { error } = await supabase.from("resources").delete().eq("id", id);
  if (error) throw error;
}

// ── 團隊頁的核可（2026-09-08，補批 1 漏掉的一件）────────────────────
// 只列**已經自己打過勾**的人。沒打勾的人不該出現在這份清單上 ——
// 那會變成一份「還沒有人問過他們」的名單，而 Co-President 會很想直接核可。
export async function loadPublicCandidates() {
  need();
  const { data, error } = await supabase.from("profiles")
    .select("id, name_zh, name_en, team, avatar, public_profile, public_approved")
    .eq("role", "cadre").eq("public_profile", true);
  if (error) throw error;
  // 2026-10-24 起團隊頁的頭銜從這一屆的職位算（positions），不再有自由文字的 public_title。
  // 這兩張表 Co-President 與 Senior Adviser 讀得到全部（RLS），載不到就沒有頭銜，不擋核可。
  const titles = await loadCurrentTitles().catch(() => ({}));
  return (data || []).map(p => ({ ...p, title: titles[p.id] || "" })).sort((a, b) =>
    String(a.name_zh || a.name_en || "").localeCompare(String(b.name_zh || b.name_en || ""), "zh-Hant"));
}
// { profile_id: "Director, Curriculum Team · 2026-27" }，只有 current 那一屆。
async function loadCurrentTitles() {
  const { data: term } = await supabase.from("terms").select("id").eq("status", "current").maybeSingle();
  if (!term) return {};
  const [{ data: people }, { data: positions }] = await Promise.all([
    supabase.from("people").select("id, profile_id").not("profile_id", "is", null),
    supabase.from("positions").select("person_id, title_zh, title_en").eq("term_id", term.id),
  ]);
  const byPerson = Object.fromEntries((positions || []).map(x => [x.person_id, x]));
  const out = {};
  for (const pe of people || []) {
    const pos = byPerson[pe.id];
    if (pos) out[pe.profile_id] = `${pos.title_en || pos.title_zh || ""} · ${term.id}`;
  }
  return out;
}

export async function setApproved(id, ok) {
  need();
  const { error } = await supabase.rpc("set_public_approved", { p_target: id, p_ok: ok });
  if (error) throw error;
}

// ── 校友頁的核可（2026-09-11）────────────────────────────────────────
// 只列**已經自己打過勾**的人，理由跟團隊頁那一份一模一樣：
// 沒打勾的人出現在這裡，會變成一份「還沒有人問過他們」的名單。
//
// ⚠ **不要改成自己查 alumni_stories 再查 profiles 補名字。**
// profiles 的讀取政策（2026-09-13-public-team.sql）不涵蓋校友那幾列 ——
// 那樣查的結果是每一位校友都顯示「（沒有名字）」，而那正是要被核可的人。
// 名字在 stories_for_review() 裡就解析好了（2026-09-19-stories-for-review.sql），
// 順序也是那一支排的（等核可的在最上面）。
export async function loadStories() {
  need();
  const { data, error } = await supabase.rpc("stories_for_review");
  if (error) throw error;
  return data || [];
}

export async function setStoryApproved(id, ok) {
  need();
  const { error } = await supabase.rpc("set_story_approved", { p_target: id, p_ok: ok });
  if (error) throw error;
}

// ── 信件文案（2026-09-08）──────────────────────────────────────────────
export async function loadTemplates() {
  need();
  let { data, error } = await supabase.from("mail_templates")
    .select("kind, subject:subject_zh, body:body_zh, subject_en, body_en, button_label, button_label_en, updated_at, lang_mode, hero_url").order("kind");   // subject / body 在資料庫是合併欄，後台改的是中文那兩欄
  // 2026-11-16 那兩欄（語言、照片）還沒跑遷移檔的話，少那兩欄再讀一次。
  if (error && error.code === "42703")
    ({ data, error } = await supabase.from("mail_templates")
      .select("kind, subject:subject_zh, body:body_zh, subject_en, body_en, button_label, button_label_en, updated_at").order("kind"));
  if (error) throw error;
  return data || [];
}

// 一封信寄哪一種語言、放哪張照片（2026-11-16）。mode：auto（照收信的人）、zh、en、both。url 空的就是只有 logo。
export async function setMailOptions(kind, mode, url) {
  need();
  const { error } = await supabase.rpc("set_mail_options", { p_kind: kind, p_lang_mode: mode || "auto", p_hero_url: url || null });
  if (error) throw error;
}
export async function uploadMailPhoto(kind, blob) {
  need();
  const name = `${kind}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from("mail-photos").upload(name, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  return supabase.storage.from("mail-photos").getPublicUrl(name).data.publicUrl;
}
export async function removeMailPhoto(url) {
  const m = /\/object\/public\/mail-photos\/(.+)$/.exec(String(url || ""));
  if (m) { try { await supabase.storage.from("mail-photos").remove([decodeURIComponent(m[1])]); } catch (e) { /* 檔留著，不擋 */ } }
}

// 2026-11-05 起七個參數：中英各一份主旨與內文、按鈕的字中英（空的用每種信的預設）。
export async function saveTemplate(kind, t) {
  need();
  const { error } = await supabase.rpc("set_mail_template", {
    p_kind: kind, p_subject: t.subject, p_body: t.body, p_subject_en: t.subject_en || null, p_body_en: t.body_en || null,
    p_button_label: t.button_label || null, p_button_label_en: t.button_label_en || null });
  if (error) throw error;
}

// 資料庫丟出來的錯誤代碼翻成人話。
//
// **看到這幾句話的人多半是一個沒有設定過 Vault 的學生。**
// 「mail_not_configured」對他來說跟一段亂碼沒有兩樣，
// 而他需要知道的是「去哪裡做什麼」，不是那個代碼長什麼樣。

// ── 成員分頁（2026-10-23，第三次重整批 3）：讀誰在工作區裡、找人的名單、派與移出。門都在資料庫那三支函式裡。 ──
export async function loadWorkspaces() {
  need();
  const { data, error } = await supabase.from("workspaces").select("id, kind, team, title_zh, title_en, owner, active").order("id");
  if (error) throw error;
  return data || [];
}
export async function loadMembers(ws) {
  need();
  const { data, error } = await supabase.rpc("workspace_members", { p_ws: ws });
  if (error) throw error;
  return data || [];
}
// 找人用：幹部的名字與職級。幹部本來就讀得到所有幹部的這幾欄（profiles_read），**不讀 email**。
export async function loadCadres() {
  need();
  const { data, error } = await supabase.from("profiles").select("id, name_zh, name_en, board_role, team").eq("role", "cadre").order("name_en");
  if (error) throw error;
  return data || [];
}
export async function assign(id, ws, level) {
  need();
  const { data, error } = await supabase.rpc("assign", { p_target: id, p_ws: ws, p_level: level });
  if (error) throw error;
  return data;
}
export async function unassign(id, ws) {
  need();
  const { data, error } = await supabase.rpc("unassign", { p_target: id, p_ws: ws });
  if (error) throw error;
  return data;
}

// ── 歷史之路（2026-11-06）────────────────────────────────────────────
// 讀兩張表（RLS：幹部讀全部；學員什麼都讀不到）；寫一律走函式（門在 can_edit_history()）。
export async function loadMilestones() {
  need();
  const { data, error } = await supabase.from("history_milestones")
    .select("id, slug, happened_on, title_zh, title_en, summary_zh, summary_en, body_zh, body_en, sort, status, published_at, updated_at, history_photos(id, url, caption_zh, caption_en, consent, sort)")
    .order("sort").order("happened_on");
  if (error) throw error;
  return data || [];
}
export async function upsertMilestone(patch) {
  need();
  const { data, error } = await supabase.rpc("upsert_milestone", { p_patch: patch });
  if (error) throw error;
  return data;
}
export async function setMilestoneStatus(id, status) {
  need();
  const { data, error } = await supabase.rpc("set_milestone_status", { p_id: id, p_status: status });
  if (error) throw error;
  return data;
}
export async function reorderMilestones(ids) {
  need();
  const { data, error } = await supabase.rpc("reorder_milestones", { p_ids: ids });
  if (error) throw error;
  return data;
}
export async function addPhoto(milestoneId, url, capZh, capEn, consent) {
  need();
  const { data, error } = await supabase.rpc("add_milestone_photo", { p_milestone: milestoneId, p_url: url, p_caption_zh: capZh || "", p_caption_en: capEn || "", p_consent: !!consent });
  if (error) throw error;
  return data;
}
export async function updatePhoto(id, patch) {
  need();
  const { data, error } = await supabase.rpc("update_milestone_photo", { p_id: id, p_patch: patch });
  if (error) throw error;
  return data;
}
// 刪那一列，再把 Storage 的檔也刪掉（刪不掉只是多佔一點空間，不擋）。
export async function deletePhoto(id) {
  need();
  const { data: url, error } = await supabase.rpc("delete_milestone_photo", { p_id: id });
  if (error) throw error;
  const path = storagePath(url);
  if (path) { try { await supabase.storage.from("history").remove([path]); } catch (e) { /* 檔留著，不擋 */ } }
  return url;
}
// 公開網址 → bucket 裡的路徑（…/object/public/history/<id>/<檔名> → <id>/<檔名>）。
export function storagePath(url) {
  const m = /\/object\/public\/history\/(.+)$/.exec(String(url || ""));
  return m ? decodeURIComponent(m[1]) : "";
}
// 傳一張已經縮好的圖到 history bucket，回公開網址。路徑 <站的 id>/<時間>-<亂數>.jpg，不用原檔名（原檔名可能有人名）。
export async function uploadPhoto(milestoneId, blob) {
  need();
  const name = `${milestoneId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from("history").upload(name, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  const { data } = supabase.storage.from("history").getPublicUrl(name);
  return data.publicUrl;
}

// ── BT 島上的貼文（2026-11-17）────────────────────────────────────────
// 讀表（RLS：幹部讀全部）；寫一律走函式（門在 can_edit_island_post(team)）。哪幾棟可以掛，讀 /island/teams.json（跟島同一份）。
export async function loadIslandPosts() {
  need();
  const { data, error } = await supabase.from("island_posts")
    .select("id, program, team, url, kind, caption_zh, caption_en, posted_on, image_url, consent, status, sort, updated_at")
    .order("sort").order("posted_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}
export async function loadIslandPrograms() {
  const r = await fetch("../../island/teams.json"); if (!r.ok) throw new Error("teams.json " + r.status);
  const d = await r.json();
  return (d.teams || []).filter(tm => Array.isArray(tm.programs) && tm.programs.length).flatMap(tm => tm.programs.map(p => ({ id: p.id, teamId: tm.id, team: tm.workspace || "", island_zh: tm.name_zh, island_en: tm.name_en || tm.name_zh, name_zh: p.name_zh, name_en: p.name_en || p.name_zh })));
}
export async function upsertIslandPost(patch) {
  need();
  const { data, error } = await supabase.rpc("upsert_island_post", { p_patch: patch });
  if (error) throw error;
  return data;
}
export async function setIslandPostStatus(id, status) {
  need();
  const { data, error } = await supabase.rpc("set_island_post_status", { p_id: id, p_status: status });
  if (error) throw error;
  return data;
}
export async function deleteIslandPost(id) {
  need();
  const { data: url, error } = await supabase.rpc("delete_island_post", { p_id: id });
  if (error) throw error;
  await removeIslandImage(url);
  return url;
}
export function islandStoragePath(url) { const m = /\/object\/public\/island\/(.+)$/.exec(String(url || "")); return m ? decodeURIComponent(m[1]) : ""; }
export async function removeIslandImage(url) { const path = islandStoragePath(url); if (path) { try { await supabase.storage.from("island").remove([path]); } catch (e) { /* 檔留著，不擋 */ } } }
// 傳一張已經縮好的圖到 island bucket，回公開網址。路徑 <那一則的 id>/<時間>-<亂數>.jpg。
export async function uploadIslandImage(postId, blob) {
  need();
  const name = `${postId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from("island").upload(name, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  const { data } = supabase.storage.from("island").getPublicUrl(name);
  return data.publicUrl;
}

// ── BT 島的島、在做的事、協作線（2026-11-17）────────────────────────────
export async function loadIslandMap() {
  need();
  const [t, p, c] = await Promise.all([
    supabase.from("island_teams").select("id, name_zh, name_en, tagline_zh, tagline_en, about_zh, about_en, colour, lead, sea, ground, scenery, trees, workspace").order("id"),
    supabase.from("island_programs").select("id, team_id, kind, name_zh, name_en, line_zh, line_en, detail_zh, detail_en, link, sort").order("sort").order("id"),
    supabase.from("island_connections").select("id, a, b, why_zh, why_en"),
  ]);
  for (const r of [t, p, c]) if (r.error) throw r.error;
  return { teams: t.data || [], programs: p.data || [], connections: c.data || [] };
}
export async function upsertIslandTeam(patch) { need(); const { data, error } = await supabase.rpc("upsert_island_team", { p_patch: patch }); if (error) throw error; return data; }
export async function upsertIslandProgram(patch) { need(); const { data, error } = await supabase.rpc("upsert_island_program", { p_patch: patch }); if (error) throw error; return data; }
export async function deleteIslandProgram(id) { need(); const { data, error } = await supabase.rpc("delete_island_program", { p_id: id }); if (error) throw error; return data; }
export async function upsertIslandConnection(patch) { need(); const { data, error } = await supabase.rpc("upsert_island_connection", { p_patch: patch }); if (error) throw error; return data; }
export async function deleteIslandConnection(id) { need(); const { data, error } = await supabase.rpc("delete_island_connection", { p_id: id }); if (error) throw error; return data; }

// 每一列是 [代碼, 中文, 英文]（2026-10-19 中英切換），says() 看現在的語言挑一句。代碼本身不動。
const SAYS = [
  // ⚠ mail_not_configured **不在這張表裡，它走下面的特例**。
  // 2026-09-08：Paul 照步驟設定了，但名字打成「Resend API」，
  // 而畫面上顯示的是這裡寫死的一句話 —— 看起來像他什麼都沒做。
  // 資料庫那一端已經改成會說「缺哪一個、Vault 裡實際有什麼」，
  // **那句話一定要傳到畫面上**，不能被這裡的罐頭訊息蓋掉。
  ["not_director_of:",
   "這裡面有一份不是你這個 team 的申請，所以整批都沒有動。",
   "One of these applications belongs to another team, so nothing was changed."],
  ["not_president", "只有當屆 Co-President 可以做這件事。", "Only this term's Co-Presidents can do this."],
  // set_story_approved() 的第二條失敗路徑（那一列不存在也走這裡）。
  // ⚠ 排在 not_a_cadre / not_cadre **前面**：這張表是「誰先被 includes 命中誰贏」，
  // 而這幾個代碼長得很像，哪天有人加一個含有它們的新代碼就會被前面那條吃掉。
  ["not_alumni_or_cadre", "這個人不是幹部也不是校友，不能放上校友頁。", "This person is neither a cadre nor an alumnus, so they cannot go on the alumni page."],
  ["not_a_cadre", "這個人不是幹部，不能放上團隊頁。", "This person is not a cadre, so they cannot go on the team page."],
  ["not_cadre", "這個動作只有幹部做得了。", "Only cadres can do this."],
  ["not_signed_in", "你的登入已經過期了，重新登入一次就好。", "Your sign-in has expired. Sign in again."],
  ["form_closed", "這份表單已經關閉了。", "This form is closed."],
  ["bad_invite_code", "碼只能用英文字母、數字和連字號，2 到 64 個字，不能有空白或中文。", "A code can only use letters, digits and hyphens, 2 to 64 characters, no spaces or Chinese."],
  ["bad_uses", "可以用幾次要填 1 到 100 之間的數字。", "Uses must be a number from 1 to 100."],
  ["bad_grants", "要選幹部碼、校友碼或實習生碼。", "Choose a cadre, alumni or intern code."],
  ["no_such_invite", "找不到這組碼，重新整理再試一次。", "Code not found. Refresh and try again."],
  ["empty_mail", "主旨與內容都要寫，不能只寫一個。", "Fill in both subject and body."],
  ["no_such_form", "找不到這份表單，可能已經被刪掉了。", "Form not found. It may have been deleted."],
  ["no_such_template", "找不到這一種信的文案，可能是遷移檔還沒跑完。", "Email copy for this kind not found. The migration may not have run yet."],
  // 資源的大標（2027-01-13）
  ["sections_not_migrated", "大標還不能用，要先在 Supabase 跑 2027-01-13-resource-sections.sql。", "Sections are not available yet. Run 2027-01-13-resource-sections.sql in Supabase first."],
  ["not_section_manager", "大標只有 Senior 裡的人，或是在某一個 team 是「管」的人改得了。", "Only someone in Senior or someone who manages a team can change sections."],
  ["section_name_required", "大標要有中文名字。", "A section needs a Chinese name."],
  ["section_name_too_long", "大標的名字最多 60 個字。", "A section name can be at most 60 characters."],
  ["too_many_sections", "大標最多 40 個。先刪掉用不到的再加。", "There can be at most 40 sections. Delete one you no longer use first."],
  ["no_such_section", "找不到這個大標，可能已經被刪掉了。重新整理再試一次。", "Section not found. It may have been deleted. Refresh and try again."],
  // 實習護照的後台（2026-10-18）
  ["not_internship_team", "只有 Internship team 的幹部與 Co-President 改得動實習護照。", "Only Internship team cadres and Co-Presidents can edit the intern passport."],
  ["bad_term_id", "屆別的代號只能用英文字母、數字和連字號，例如 2027-28。", "A term id can only use letters, digits and hyphens, for example 2027-28."],
  ["bad_task_id", "格子的代號只能用英文字母、數字和連字號，例如 T2728-01。", "A box id can only use letters, digits and hyphens, for example T2728-01."],
  ["bad_dates", "結束日要在開始日之後。", "The end date must be after the start date."],
  ["empty_title", "中文標題與英文標題都要填。", "Fill in both the Chinese and English titles."],
  ["bad_category", "分類要選入門、任務或反思。", "Category must be onboarding, project or reflection."],
  ["no_such_term", "找不到這一屆，重新整理再試一次。", "Term not found. Refresh and try again."],
  ["no_such_task", "找不到這一格，重新整理再試一次。", "Box not found. Refresh and try again."],
  ["term_locked", "已經建好的格子不能換屆。要搬到別屆就另外建一格，這一格停用。", "An existing box cannot move to another term. Create a new box there and disable this one."],
  ["has_stamps", "已經有人蓋過這一格，不能刪，只能停用。停用之後他的章還在，新的人不會再看到這一格。", "Someone has already stamped this box, so it can only be disabled, not deleted. Their stamp stays. New people will not see the box."],
  // 歷史之路（2026-11-06）
  ["not_resource_editor", "你改不動這筆資源。要是它所屬 team 的「改」或「管」。", "You cannot edit this resource. It needs edit or manage on the team that owns it."],
  ["body_too_long", "開頭的說明太長了，最多 20000 字。長的內容拆到下面一段一段裡。", "The introduction is too long (20,000 characters at most). Move the rest into sections."],
  ["part_too_long", "這一段太長了，最多 6000 字。拆成兩段。", "This section is too long (6,000 characters at most). Split it in two."],
  ["heading_too_long", "小標太長了，最多 120 字。", "The heading is too long (120 characters at most)."],
  ["image_not_https", "圖的網址要以 https:// 開頭。", "The picture URL has to start with https://."],
  ["link_not_https", "連結要以 https:// 開頭。", "The link has to start with https://."],
  ["too_many_parts", "一篇最多 40 段。", "An article holds 40 sections at most."],
  ["no_such_part", "找不到這一段，重新整理再試一次。", "Section not found. Refresh and try again."],
  ["null value in column \"url\"", "連結現在還不能空著，要先在 Supabase 跑 2027-02-16-resource-articles.sql。", "The link cannot be left empty yet. Run 2027-02-16-resource-articles.sql in Supabase first."],
  ["consent_required", "有照片還沒勾「拍攝同意已確認」，勾了才上得去。", "A photo is still missing the consent tick; tick it before this can go live."],
  ["bad_program", "沒有選這一則掛在哪一棟。", "Pick which building this post hangs on."],
  ["bad_slug", "代號要是小寫英文、數字、連字號，2 到 40 字。", "The code has to be lowercase letters, digits and hyphens, 2 to 40 characters."],
  ["bad_team", "沒有這座島，或兩頭是同一座。", "No such island, or both ends are the same island."],
  ["bad_link", "連結要是 ../ 開頭的站內路徑，或 https://。", "The link has to be a ../ site path or start with https://."],
  ["last_program", "一座島至少要留一棟，不能全刪掉。", "An island keeps at least one building; this is the last one."],
  ["url_not_https", "連結要以 https:// 開頭。", "The link has to start with https://."],
  ["need_both_titles", "中文與英文標題都要填才上得去。", "Both the Chinese and English titles are needed to go live."],
  ["need_date", "日期要填。", "The date is required."],
  ["bad_date", "日期的格式不對，用 2023-06-01 這種寫法。", "The date format is wrong; use 2023-06-01."],
  ["bad_slug", "代號要小寫英文、數字、連字號，2 到 40 字。", "The slug needs lowercase letters, digits and hyphens, 2 to 40 characters."],
  ["slug_taken", "這個代號已經有一站用了，換一個。", "That slug is already used by another stop."],
  ["already_published", "這一站已經在路上或準備好了，不用再按。", "This stop is already ready or live."],
  ["not_ready", "要先按「準備好了」。", "Mark it ready first."],
  ["not_published", "這一站不在路上。", "This stop is not live."],
  ["not_senior", "只有 Senior 裡的人做得了這件事。", "Only someone in Senior can do this."],
  ["not_allowed", "你沒有權限做這件事。加站與傳照片要是 Marketing 的 Director 或 Co-President。", "You do not have permission. Adding stops and photos needs Marketing's Director or a Co-President."],
  ["no_such_milestone", "找不到這一站，重新整理再試一次。", "Stop not found. Refresh and try again."],
  ["no_such_photo", "找不到這張照片，重新整理再試一次。", "Photo not found. Refresh and try again."],
  ["photo_not_https", "照片網址要 https 開頭。", "The photo URL must start with https."],
  ["Bucket not found", "Storage 的 history bucket 還不在，要先跑 2026-11-06-history-milestones.sql（或在 Supabase 的 Storage 手動建一個叫 history 的公開 bucket）。", "The history storage bucket does not exist yet. Run 2026-11-06-history-milestones.sql first (or create a public bucket named history in Supabase Storage)."],
  ["Could not find the function", "後台的函式還不在資料庫裡，要先跑 2026-10-18-intern-admin.sql。", "The admin functions are not in the database yet. Run 2026-10-18-intern-admin.sql first."],
];
export function says(err) {
  const m = String((err && err.message) || err || "");
  const col = lang() === "zh" ? 1 : 2;
  // 信件設定的錯誤是特例：**保留資料庫講的細節**（缺哪一個、實際有什麼），
  // 後面才補上怎麼修。罐頭訊息蓋掉細節的話，看的人就少了唯一的線索。
  if (m.includes("mail_not_configured")) {
    return m.replace("mail_not_configured：", T("says.mailNotConfigured") + "：").replace("mail_not_configured", T("says.mailNotConfigured")) +
      T("says.mailFix");
  }
  // 撞碼也是特例：資料庫會說撞到的是哪一組，那一組的名字要留在畫面上。
  const clash = m.match(/invite_exists:\s*(\S+)/);
  if (clash) return T("says.inviteExists", { code: clash[1] });
  for (const row of SAYS) if (m.includes(row[0])) return row[col];
  return m;
}

// 網站上的活動（2026-11-13）：對外 /events/ 上現在有什麼、等上架的、草稿。只讀；上架與下架在那場活動的頁面（senior）。
// 從紀錄匯入的舊活動（source = import）不在網站上，不列。
// 2026-12-31：多讀 usual_month 與 recurring（2026-12-31-programmes.sql），沒有日期的計畫才印得出「通常 8 月」。
// 那一支還沒跑的時候這兩欄不存在（42703），退回只讀原本那幾欄，這一頁照樣打得開。
export async function loadSiteEvents() {
  need();
  const COLS = "id, slug, team, title_zh, title_en, starts_at, ends_at, place, status, published_at, source";
  const q = cols => supabase.from("events").select(cols).neq("source", "import").neq("status", "archived")
    .order("starts_at", { ascending: true, nullsFirst: false });
  let { data, error } = await q(COLS + ", usual_month, recurring");
  if (error && String(error.code) === "42703") ({ data, error } = await q(COLS));
  if (error) throw error;
  return data || [];
}
