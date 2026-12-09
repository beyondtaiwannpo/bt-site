// 2026-12-09 Paul：「take away this picture can go public… Whenever I upload, it's gonna be out there.」
// 後台五個地方的「同意」那一格拿掉；資料庫用觸發器一律當作同意（2027-02-20-photos-go-public.sql）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync("supabase/migrations/2027-02-20-photos-go-public.sql", "utf8");
const site = ["ui.js", "main.js", "strings.js"].map(f => readFileSync("admin/site/src/" + f, "utf8")).join("\n");

test("★ 遷移檔：六張表各掛一個 photos_public 觸發器，把同意那一格設好", () => {
  for (const t of ["resource_articles", "resource_parts", "history_photos", "island_posts", "events", "event_photos"])
    assert.match(sql, new RegExp(`create trigger photos_public before insert or update on public\\.${t}\\b`), t);
  assert.match(sql, /new\.cover_ok := new\.cover_url is not null/, "資源封面：有圖才算");
  assert.match(sql, /new\.image_ok := new\.image_url is not null/, "資源某一段：有圖才算");
  assert.match(sql, /new\.consent := true/);
  assert.match(sql, /new\.cover_consent := true/);
  assert.doesNotMatch(sql, /create or replace function public\.(save_resource_article|set_island_post_status|public_milestones|public_events)\b/, "不改原本的函式");
});

test("★ 遷移檔：觸發器函式誰都叫不到；最後一張驗收表；登記在 smoke.sh", () => {
  for (const f of ["photos_public_resource_article", "photos_public_resource_part", "photos_public_consent", "photos_public_event_cover"])
    assert.match(sql, new RegExp(`revoke all on function public\\.${f}\\(\\) from public, anon, authenticated`), f);
  assert.match(sql, /'OVERALL'/); assert.match(sql, /這一次放出去的/);
  assert.ok(readFileSync("scripts/db/smoke.sh", "utf8").includes("PGM=supabase/migrations/2027-02-20-photos-go-public.sql"));
});

test("★ 後台沒有任何一格「可以公開」或「拍攝同意已確認」", () => {
  for (const s of ["ra-cover-ok", "ra-img-ok", "hi-ph-consent", "ip-consent", "可以公開：", "拍攝同意已確認", "沒勾同意", "raConsent"])
    assert.ok(!site.includes(s), "還在：" + s);
});
