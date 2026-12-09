# 首頁「BT 遍及」那一排大學

這個資料夾是首頁那一排大學 logo 的名單與圖。首頁（`index.html`）會讀 `list.json`，一行一所大學。

## 加一所大學

1. 把 logo 放進 `logos/`。檔名只用小寫英文、數字與 `-`，例如 `vanderbilt.png`。PNG、SVG、WebP、JPG 都可以，背景透明的最好。
2. 在 `list.json` 加一行：`{ "name": "Vanderbilt University", "country": "United States", "logo": "vanderbilt.png" }`
3. 存檔、commit、push。首頁不用改。

拿掉一所：把那一行刪掉。圖可以留著。

## 規則

- 只放後台 records 裡真的有 BT 的人讀的大學，不放沒有人讀的名校。
- 數量：美國最多 30 所，其他國家各最多 10 所。超過的時候照大學排名取前面的（美國看 US News，其他國家看 QS）。
- logo 是各大學的商標，從各校官方網站抓，不改色、不變形。哪一所大學要求不要放，把那一行刪掉。
- `list.json` 是空的（`[]`）時，首頁那一段不會出現。
