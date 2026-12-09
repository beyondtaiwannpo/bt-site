# 首頁「BT 遍及」那一排大學

這個資料夾是首頁那一排大學 logo 的名單與圖。首頁（`index.html`）會讀 `list.json`，一行一所大學。

## 加一所大學

1. 把 logo 放進 `logos/`。檔名只用小寫英文、數字與 `-`，例如 `vanderbilt.png`。PNG、SVG、WebP、JPG 都可以，背景透明的最好。
2. 在 `list.json` 加一行：`{ "name": "Vanderbilt University", "country": "United States", "logo": "vanderbilt.png" }`
3. 存檔、commit、push。首頁不用改。

拿掉一所：把那一行刪掉。圖可以留著。

## 規則

- 只放後台 records 裡真的有 BT 的人讀的大學，不放沒有人讀的名校。
- 數量：美國最多 55 所（2026-12-09 Paul 從 30 加到 40，再說「再加入一些知名大學，不管排名」，現在 52 所），其他國家各最多 10 所。超過的時候照大學排名取前面的（美國看 US News，其他國家看 QS）。
- logo 是各大學的商標，從各校官方網站抓，不改色、不變形。哪一所大學要求不要放，把那一行刪掉。
- `list.json` 是空的（`[]`）時，首頁那一段不會出現。

## 現在這一份名單（2026-12-09）

- 111 所，16 個國家。名單是從後台 records 的學校那一頁讀的（只讀「哪一所大學、哪個國家、幾個人」），那一天 records 裡有人讀的大學是 150 所。
- 美國 76 所取 40 所：先取 30 所，後來 Paul 說「美國可以多加 10 所」，照排名再往下加 10 所（UC San Diego、Florida、Georgia Tech、UC Irvine、UIUC、Boston College、UC Santa Barbara、Wisconsin-Madison、Boston University、Ohio State）。之後 Paul 說「再加入一些知名大學 就是不管排名」，再加 12 所 records 裡有人讀、大家認得的（Northeastern、Penn State、Texas A&M、Minnesota、Rochester、Case Western、Wellesley、Williams、Wesleyan、Claremont McKenna、Pittsburgh、Brandeis），所以美國現在是 52 所。前 30 所怎麼來的：照 US News 全美排名取，再照 Paul 2026-12-09 說的把 BT 人數最多的兩所 Purdue（18 人）與 University of Washington（14 人）換進來、UT Austin 留著，當時換掉的 Florida 與 UC San Diego 在加到 40 所的時候放回來了。英國 12 所取 10 所、台灣 18 所取 10 所，其他國家不到 10 所，全放。
- 首頁是兩排：`list.json` 照順序一所放第一排、下一所放第二排。排的順序是各國交錯，不是照排名。
- Imperial 那一張原檔是白底，2026-12-09 把白底去掉了（變透明），字的顏色沒動。新放進來的圖如果是白底，在米白的頁面上會看到一塊白色，要先去背。
- UCL 與 UBC 兩張是 Paul 2026-12-09 給的圖，四周的底色去掉了（變透明），圖案本身沒動。
- **還缺 4 所**，名單裡該有但沒有放：University of Alberta、University of Melbourne、National University of Singapore、Yale-NUS College（官方網站擋機器，抓不到）。要補就自己到那幾所的官方網站下載 logo，照上面「加一所大學」做。

## logo 的來源

- 大部分是從各校自己的官方網站抓的（網站頁首或品牌頁）。
- 下面這些官方網站抓不到深色版或擋機器，用的是 Wikimedia Commons 上的檔：Princeton、Yale、Duke、Penn、Columbia、UCLA、Vanderbilt、Michigan、Georgetown、NYU、Purdue、University of Washington、Florida、UC Irvine、UIUC、Boston University、Northeastern、Case Western、Williams、Bayes、Brock、Waterloo、Monash、RSM、Leiden、HEC、FU Berlin、TUM、Nova SBE、陽明交大、Waseda、Kyoto。
- Johns Hopkins 與 NYU Abu Dhabi 兩張是英文維基百科上的檔（那裡標的是「非自由授權的商標」）。
- UC Santa Barbara、Ohio State、Wellesley、Brandeis 四張是官網頁首的圖，原檔的顏色寫在網站的樣式裡，存成檔案時把網站用的那個顏色填進去了。其他的沒有改色、沒有變形。有幾張只裁掉四周的空白。
