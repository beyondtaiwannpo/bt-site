// 後台「Marketing」那一組的資料層（2026-11-26）。直接用 shared/，**不 import 別的功能資料夾**，也不 import admin/src/。
// 讀：ig_status()（連線狀態，不含通行證）。寫：ig_check_now()（管的人按「再檢查一次」）。
// 門在資料庫每一支函式第一句（ig_can_view / ig_can_manage）；ig_connection 那張表任何角色都讀不到。
import { supabase } from "../../../shared/supabase.js";
import { authMessage, whoAmI } from "../../../shared/auth.js";
import { T, lang } from "./strings.js";

const need = () => { if (!supabase) throw new Error(authMessage(null)); };
async function rpc(fn, args) {
  need();
  const { data, error } = await supabase.rpc(fn, args || {});
  if (error) throw error;
  return data;
}

// 我是誰。ws 是 my_access() 回的 { 工作區: 等級 }，側欄靠它；真正的門在資料庫。
export async function loadMe(userId) {
  need();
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

export const loadIgStatus = () => rpc("ig_status");

// ── 大學介紹貼文（2026-11-27）──────────────────────────────────────────
// 讀：mkt_bootstrap()（我能做什麼、每一篇還差什麼、雜湊、人名）加 college_posts 整張表（RLS 只放 Marketing 的人）。
// 寫：全部走資料庫的函式（mkt_post_*），每一支第一句是門。照片放私人 bucket marketing-media，看用簽名網址。
export const loadMkt = () => rpc("mkt_bootstrap");
export async function loadPosts() {
  need();
  const { data, error } = await supabase.from("college_posts")
    .select("id, school, status, data, sources, checks, caption, review_note, created_by, created_at, updated_by, updated_at, submitted_at, approved_by, approved_at, posted_by, posted_at, posted_url")
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return data || [];
}
export const createPost  = (school, data, sources, caption) => rpc("mkt_post_create", { p_school: school, p_data: data || {}, p_sources: sources || {}, p_caption: caption || "" });
export const savePost    = (id, data, sources, caption) => rpc("mkt_post_save", { p_id: id, p_data: data, p_sources: sources, p_caption: caption || "" });
export const checkFact   = (id, key, on) => rpc("mkt_post_check", { p_id: id, p_key: key, p_on: !!on });
export const submitPost  = id => rpc("mkt_post_submit", { p_id: id });
export const approvePost = (id, hash) => rpc("mkt_post_approve", { p_id: id, p_hash: hash });
export const returnPost  = (id, note) => rpc("mkt_post_return", { p_id: id, p_note: note });
export const markPosted  = (id, url) => rpc("mkt_post_mark_posted", { p_id: id, p_url: url });
export const archivePost = id => rpc("mkt_post_archive", { p_id: id });
// 研究按鈕（2026-11-28）：按下去開五個工作，進度與結果走 mkt_research_status（叫的時候資料庫順便推一次進度）。
export const startResearch  = id => rpc("mkt_research_start", { p_post: id });
export const researchStatus = id => rpc("mkt_research_status", { p_post: id });

const BUCKET = "marketing-media";
export async function uploadPhoto(path, blob) {
  need();
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: "3600", upsert: false });
  if (error) throw error;
  return path;
}
const urlCache = new Map();
export async function photoUrl(path) {
  need();
  const hit = urlCache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  urlCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}
// 好幾張一次簽（2026-12-11）：Storage 一趟回全部，回 { path: url }。簽不到的那幾張不在裡面。
export async function photoUrls(paths) {
  need();
  const out = {}, todo = [];
  for (const p of paths) { const hit = urlCache.get(p); if (hit && hit.until > Date.now()) out[p] = hit.url; else todo.push(p); }
  if (!todo.length) return out;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(todo, 3600);
  if (error) throw error;
  for (const r of data || []) if (r && r.signedUrl && !r.error) { out[r.path] = r.signedUrl; urlCache.set(r.path, { url: r.signedUrl, until: Date.now() + 50 * 60 * 1000 }); }
  return out;
}
export const igCheckNow = () => rpc("ig_check_now");

// ── 我們的系列（2026-12-11）────────────────────────────────────────────
// 一則一則在這裡加：貼上 Instagram 的連結、傳圖、選系列。讀：series_list()。寫：series_add / series_move / series_set_date / series_remove。
// 門在資料庫（mkt_can_view / mkt_can_edit）。圖放公開的 ig-series bucket，檔名是那一列的 id。
export const loadSeries   = () => rpc("series_list");
export const seriesAdd    = (id, link, series, path, day) => rpc("series_add", { p_id: id, p_link: link, p_series: series, p_path: path, p_posted_on: day });
export const seriesSetDate = (id, day) => rpc("series_set_date", { p_id: id, p_posted_on: day });
export const seriesMove   = (id, series) => rpc("series_move", { p_id: id, p_series: series });
export const seriesRemove = id => rpc("series_remove", { p_id: id });
const SR_BUCKET = "ig-series";
export async function seriesUpload(path, blob) {
  need();
  const { error } = await supabase.storage.from(SR_BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: "604800", upsert: false });
  if (error) throw error;
  return path;
}
// 刪圖。刪不掉不擋（那一列已經沒了，團隊頁不會再放它）。
export async function seriesDropFile(path) {
  if (!supabase || !path) return;
  try { await supabase.storage.from(SR_BUCKET).remove([path]); } catch (e) { /* 留著一張沒人用的圖，不影響畫面 */ }
}
export const seriesPublicUrl = path => supabase ? supabase.storage.from(SR_BUCKET).getPublicUrl(path).data.publicUrl : "";

// 資料庫回的代碼翻成人話。先命中先贏。
const SAYS = [
  ["not_marketing_manager", "says.notManager"],
  ["no_such_series_post", "says.noSeriesPost"],
  ["already_added", "says.srAlready"],
  ["bad_link", "says.srBadLink"],
  ["need_image", "says.needImage"],
  ["bad_date", "says.srBadDate"],
  ["p_posted_on", "says.noSeriesDate"],
  ["series_set_date", "says.noSeriesDate"],
  ["series_list", "says.noSeriesTable"],
  ["series_add", "says.noSeriesTable"],
  ["not_marketing_editor", "says.notEditor"],
  ["research_not_ready", "says.rsNotReady"],
  ["research_running", "says.rsRunning"],
  ["research_daily_limit", "says.rsLimit"],
  ["mkt_research", "says.noResearchTable"],
  ["not_approver", "says.notApprover"],
  ["cannot_approve_own", "says.own"],
  ["changed_since_viewed", "says.changedViewed"],
  ["changed_since_approved", "says.changedApproved"],
  ["already_in_series", "says.already"],
  ["need_school", "says.needSchool"],
  ["need_source_url", "says.needUrl"],
  ["need_instagram_url", "says.needIg"],
  ["need_note", "says.needNote"],
  ["not_ready", "says.notReady2"],
  ["not_draft", "says.notDraft"],
  ["not_in_review", "says.notInReview"],
  ["not_approved", "says.notApproved"],
  ["post_locked", "says.locked"],
  ["no_such_post", "says.noPost"],
  ["Bucket not found", "says.noBucket"],
  ["college_posts", "says.noPostsTable"],
  ["mkt_bootstrap", "says.noPostsTable"],
  ["not_marketing", "says.notMarketing"],
  ["ig_not_ready", "says.notReady"],
  ["ig_status", "says.noTable"],
  ["ig_check_now", "says.noTable"],
];
export function says(err) {
  const m = String((err && err.message) || err || "");
  for (const [code, key] of SAYS) if (m.includes(code)) return T(key);
  if (m.includes("not_signed_in")) return lang() === "zh" ? "你的登入已經過期了，重新登入一次就好。" : "Your sign-in has expired. Sign in again.";
  return m;
}
