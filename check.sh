#!/usr/bin/env bash
# BT Passport 靜態檢查。對應 spec §11 的視覺項與金鑰項。
# 用法：./check.sh
#
# 寫新檢查前讀這段（2026-08-25，同一個坑咬過四次）：
# 「必須存在」型的 grep 守門一律要錨定到程式碼的完整形式（行首空白 + 完整的
# 選擇器/呼叫），不要只 grep 一個裸字串。理由：這個 repo 的註解習慣解釋規則
# 本身（例如「修法是 min-width:0 加上 overflow-wrap:anywhere」），註解裡的
# 敘述句會含有跟真正宣告一樣的字面，於是「grep -q 那個字串」會被註解餵飽，
# 就算把宣告本身刪掉，守門依然回報 ok —— 而且是安靜地壞，不會像下面「必須不
# 存在」型的守門那樣因為誤報 FAIL 而當場被發現。2026-08-25 實測過：
# overflow-wrap:anywhere 那條就這樣壞掉，直到專門的破壞測試才抓到。
# 「必須不存在」型的守門（grep 到就 bad）不受這個坑影響：註解污染只會讓它
# 誤報 FAIL，那個方向是安全的，不用特別錨定。
set -u
fail=0
say() { printf '%s\n' "$1"; }
bad() { printf 'FAIL  %s\n' "$1"; fail=1; }
ok()  { printf 'ok    %s\n' "$1"; }

# 2026-08-31（階段 2）：加入 index.html 與 shared/。
# 色票與字體 token 搬到 shared/brand.css 之後，範圍不跟著擴的話，
# 三色與兩字體這兩條規則就等於對「色票實際住的地方」完全不設防——
# 守門會照樣全綠，因為它掃的是一個已經沒有色票的檔案（README 第 10 項）。
# 2026-09-01 再加 privacy/。那一頁會被家長與學校讀，**反而是最不該破版的一頁** ——
# 它同時是 Google OAuth 同意畫面指過去的網址。
# 2026-09-02（階段 7 前置）再加 app/。登入頁與升級頁從 passport/ 搬過去之後，
# 範圍不跟著搬的話，「三色兩字體」「佔位文案」這幾條就對**全站唯一一個
# 沒登入的人也看得到的動態頁面**完全不設防 —— 而它掃的 passport/ 裡
# 那些規則要守的東西已經不在那裡了。這是第 10 項那個形狀的第三次。
FILES="index.html about programs year team events join impact partner apply feedback profile resources admin settings alumni history stories island privacy reset shared app/index.html app/src availability/index.html availability/src passport/index.html passport/src passport/activities.json intern-passport/index.html intern-passport/src home/index.html home/src"

# §11-6 secret key 絕不可入庫。兩支各自獨立回報（不是 elif）——
# 一支沒抓到，不能蓋掉另一支抓到的事。

# sb_secret_ leg：全 repo 掃，不排除任何目錄（含 docs/、.superpowers/、
# check.sh 自己）。真金鑰的字首後面一定接著一長串英數字元；pattern 要求字首後
# 緊接 8 碼以上連續英數，規劃文件用白話文提到這個字首時（例如反引號、刪節號、
# 空格、`\|`）湊不出這個長度，所以不需要也不應該排除任何目錄。
# --exclude-dir=.temp：supabase/.temp 是 Supabase CLI（supabase start）自己放本機金鑰的地方，
# supabase/.gitignore 擋著不會進 repo，但它就在工作樹裡，不排除的話每次 e2e 跑完守門就紅。
if grep -rIEq --exclude-dir=.git --exclude-dir=.temp 'sb_secret_[A-Za-z0-9]{8,}' . ; then
  bad "§11-6 repo 裡出現 sb_secret_ 金鑰"
  grep -rInE --exclude-dir=.git --exclude-dir=.temp 'sb_secret_[A-Za-z0-9]{8,}' .
else
  ok "§11-6 沒有 sb_secret_ 金鑰"
fi

# Resend 的 API key 絕不可入庫
#
# 2026-09-01 新增，跟下面那條連線字串同一個家族。這一輪開發期間用的那把 key
# 只走環境變數、沒有落地，但「這次沒有寫進檔案」跟「以後不會有人寫進檔案」是兩件事。
#
# 那把 key 能用 beyondtaiwannpo.com 這個網域寄信 —— 外洩的後果是有人可以冒用
# 組織的名義寄信給幹部與家長，而且 SPF/DKIM 全部會通過，收件人完全看不出來。
# 它比連線字串「安靜」：資料庫被亂動遲早會被發現，冒名寄信可能永遠不會。
#
# pattern 要求 re_ 後面接一段夠長的英數（真的 key 是 30 幾碼），
# 所以文件裡寫 re_ 這兩個字、或程式碼裡有 re_something 的變數名都不會被誤抓。
if grep -rIEq --exclude-dir=.git 're_[A-Za-z0-9]{8,}_[A-Za-z0-9]{20,}' . ; then
  bad "repo 裡出現 Resend 的 API key"
  grep -rInE --exclude-dir=.git 're_[A-Za-z0-9]{8,}_[A-Za-z0-9]{20,}' . | sed 's/:.*/: （內容不印出來）/'
else
  ok "repo 裡沒有 Resend 的 API key"
fi

# 資料庫連線字串絕不可入庫
#
# 2026-09-01 新增。sb_secret_ 那條守的是 Supabase 的 service key，抓不到
# Postgres 的連線字串 —— 而那一串裡面直接帶著資料庫的密碼，外洩的後果比 service key
# 更直接：任何人都能繞過 RLS 讀寫每一張表，包含 entries 那些心得。
#
# 這一輪（階段 5-4）第一次在本機用 psql 直接連資料庫跑測試檔，連線字串只走環境變數、
# 沒有落地。但「這次沒有寫進檔案」跟「以後不會有人寫進檔案」是兩件事，所以加一道。
#
# pattern 要求「使用者」與「密碼」兩段都在（中間一個冒號、後面一個小老鼠），
# 所以只寫主機與埠、不帶帳密的那種寫法不會被誤抓。
#
# ⚠ **這一條的說明裡不能出現符合 pattern 的範例。** 2026-09-01 第一版就是這樣：
# 註解裡寫了一個帶假密碼的完整格式當例子，守門立刻抓到自己，check.sh 從此常紅。
# 「必須不存在」型的守門誤報只會吵、不會安靜放行（README 第 10 項），方向是安全的，
# 但常紅的守門會被當成雜訊、然後被關掉 —— 那才是真正的損失。
# 要在文件裡示範格式，就把帳密那兩段整個省略，只留協定與主機。
if grep -rIEq --exclude-dir=.git --exclude-dir=.temp 'postgres(ql)?://[^:/[:space:]]+:[^@[:space:]]+@' . ; then
  bad "repo 裡出現資料庫連線字串（裡面帶著密碼）"
  grep -rInE --exclude-dir=.git --exclude-dir=.temp 'postgres(ql)?://[^:/[:space:]]+:[^@[:space:]]+@' . | sed 's/:.*/: （內容不印出來）/'
else
  ok "repo 裡沒有資料庫連線字串"
fi

# service_role leg：這個字全 repo 掃一定會撞到 spec/plan 文件討論它的地方——
# 它是一個合法英文詞，規劃文件會直接當名詞寫，前後沒有能拿來過濾字元數的東西。
# 所以縮小到真的會被部署出去的範圍：passport/index.html、src/、passport/activities.json、
# .github/（現在還不存在；用 -d 判斷要不要加進掃描清單，不讓「路徑不存在」
# 這件事把 grep 的錯誤結束碼跟「沒掃到東西」混在一起，害這支檢查誤判成通過）。
# 不掃 docs/、.superpowers/、vendor/（vendor 之後會放 supabase-js，原始碼裡
# service_role 是 API 的一部分）。
service_scope="index.html about programs team join alumni privacy reset shared passport/index.html passport/src passport/activities.json"
[ -d .github ] && service_scope="$service_scope .github"
if grep -rIq service_role $service_scope 2>/dev/null; then
  bad "§11-6 repo 裡出現 service_role"
  grep -rIn service_role $service_scope 2>/dev/null
else
  ok "§11-6 沒有 service_role"
fi

# §11-14 色碼白名單。抓所有 #hex，扣掉允許值。
#
# 2026-09-07（官網改版批 1）：允許值從三色變成 Brand Book 2026-27 的七色。
# **這是換規則不是拆守門**：白名單還在，集合還是寫死的，多一色照樣紅。
# 為什麼是七色見 docs/2026-09-07-官網視覺方向.md。
# 「一份設計最多用 3 色」那條用量上限仍然成立，但那是設計紀律，
# 機器量不出來（同一頁的兩個區塊各用三色都合法），所以不放進這裡假裝守得住。
#
# ESTAMP-PALETTE 區塊是這條規則**唯一**的例外（使用者 2026-08-26）——
# 排除它再掃，不是把十個季節色加進允許值。加進允許值等於讓那十色在任何地方
# 都合法，那就是使用者明確拒絕的「放寬」。passport/index.html 要先剝掉色盤區塊，
# 其餘檔案不受影響、照舊整份掃。
BRAND_HEX="#EDE5D8 #FFE8C5 #FFC46C #C6C6C6 #102A86 #97B7C9 #FFF789"
hexfilter=$(printf '%s\n' $BRAND_HEX | tr 'a-f' 'A-F' | sed 's/^/^/;s/$/$/' | paste -sd'|' -)
strayA=$(sed '/ESTAMP-PALETTE-BEGIN/,/ESTAMP-PALETTE-END/d' passport/index.html \
         | grep -ohI '#[0-9A-Fa-f]\{3,8\}\b')
# 首頁地球的兩個顏色（GLOBE-PALETTE 區塊）是第二個例外（Paul 2026-12-08），做法跟入境章色盤一樣：
# 先把那個區塊剝掉再掃首頁，不是把那兩色加進允許值。區塊本身守在下面「GLOBE-PALETTE」那一段。
strayC=$(sed '/GLOBE-PALETTE-BEGIN/,/GLOBE-PALETTE-END/d' index.html | grep -ohI '#[0-9A-Fa-f]\{3,8\}\b')
# 活動頁那四個彩色小圖案（APP-ICON-PALETTE 區塊，在 events/src/ui.js）是第三個例外（Paul 2026-12-09：「這三個不能彩色的嗎？」）。
# 做法一樣：先把那個區塊剝掉再掃，區塊本身守在下面「APP-ICON-PALETTE」那一段。
strayB=$(grep -rhIo --exclude=ui.js '#[0-9A-Fa-f]\{3,8\}\b' about programs team events join alumni history privacy reset shared passport/src passport/activities.json intern-passport 2>/dev/null
         sed '/APP-ICON-PALETTE-BEGIN/,/APP-ICON-PALETTE-END/d' events/src/ui.js | grep -ohI '#[0-9A-Fa-f]\{3,8\}\b')
stray=$(printf '%s\n%s\n%s\n' "$strayA" "$strayB" "$strayC" \
        | tr 'a-f' 'A-F' | sort -u | grep -v '^$' \
        | grep -vE "$hexfilter")
if [ -n "$stray" ]; then
  bad "§11-14 出現不允許的色碼（白名單是 Brand Book 七色）："
  printf '%s\n' "$stray"
else
  ok "§11-14 只有 Brand Book 七色（例外只有 ESTAMP-PALETTE、GLOBE-PALETTE、APP-ICON-PALETTE 三個區塊，各自守在下面）"
fi

# 反向：白名單那七色**每一色都必須真的定義在 shared/brand.css 裡**。
# 沒有這一條的話，把某一色從 brand.css 刪掉、頁面改寫死另一個值，
# 上面那條照樣全綠（它只管「有沒有出現不該出現的」，不管「該有的還在不在」）。
missinghex=""
for c in $BRAND_HEX; do
  grep -qiF "$c" shared/brand.css || missinghex="$missinghex $c"
done
if [ -n "$missinghex" ]; then
  bad "shared/brand.css 裡找不到這幾個品牌色：$missinghex"
else
  ok "Brand Book 七色都定義在 shared/brand.css"
fi

# .estamp 的季節色盤是三色規則的**唯一例外**（使用者 2026-08-26）。
# 清單寫死在這裡，不用萬用字元 —— 例外要一次只開一個洞，不是開一扇門。
# 新增或修改任何一色都必須同時改這一行，那是刻意的摩擦。
ESTAMP_PALETTE="#C77A2E #A85C3A #7E4A48 #4A3F5C #2E3D6B #2A5C6E #2F6B5E #3D7A54 #5E8248 #8A7A3C"

# 哨兵各自只准出現一次。多一個或少一個都會讓下面兩條抽錯範圍，
# 而抽錯範圍的守門比沒有守門更糟（README 第 10 項）。
# 這裡的 grep -c 數的是「行數」，跟一行一個哨兵的事實一致；不是 firstError
# 那種「兩處可能擠在同一行」的情境，不受 README 第 12 項那個 grep -c 陷阱影響——
# 旁邊特別註明，免得下一個人以為這裡也踩到了。
b=$(grep -c 'ESTAMP-PALETTE-BEGIN' passport/index.html)
e=$(grep -c 'ESTAMP-PALETTE-END' passport/index.html)
if [ "$b" = "1" ] && [ "$e" = "1" ]; then
  ok "ESTAMP-PALETTE 的哨兵各一個"
else
  bad "ESTAMP-PALETTE 的哨兵不是各一個（${b} / ${e}）"
fi

# 方向一：區塊裡的色碼必須**剛好等於**清單。多一個少一個都 FAIL。
# 這一條讓「偷偷加第十二色」不可能，而不只是「不鼓勵」——集合相等，不是包含。
inside=$(sed -n '/ESTAMP-PALETTE-BEGIN/,/ESTAMP-PALETTE-END/p' passport/index.html \
         | grep -ohI '#[0-9A-Fa-f]\{6\}' | tr 'a-f' 'A-F' | sort -u)
want=$(printf '%s\n' $ESTAMP_PALETTE | tr 'a-f' 'A-F' | sort -u)
if [ "$inside" = "$want" ]; then
  ok "ESTAMP-PALETTE 區塊裡的色碼剛好等於寫死的清單"
else
  bad "色盤區塊裡的色碼跟 check.sh 寫死的清單對不上"
fi

# 方向二：這些色碼**不准出現在區塊外面**。季節色是入境章專用的，
# 不是「解禁了十色可以到處用」。
outside=$(sed '/ESTAMP-PALETTE-BEGIN/,/ESTAMP-PALETTE-END/d' passport/index.html; cat index.html about/index.html programs/index.html team/index.html events/index.html events/src/*.js join/index.html alumni/index.html privacy/index.html reset/index.html reset/reset.js shared/*.css shared/*.js passport/src/*.js passport/activities.json intern-passport/index.html intern-passport/src/*.js 2>/dev/null)
outsidebad=0
for c in $ESTAMP_PALETTE; do
  if printf '%s' "$outside" | grep -qiF "$c"; then
    bad "季節色 $c 出現在色盤區塊之外"
    outsidebad=1
  fi
done
[ "$outsidebad" = "0" ] && ok "季節色沒有出現在色盤區塊之外"

# 首頁地球的兩個顏色：站點的點與站名的底色（Paul 2026-12-08：「上面的座標可以換成 F2b6a0 跟 b5c7e5 嗎」）。
# 跟入境章色盤同一套守法：哨兵各一個、區塊裡的色碼剛好等於這一行、區塊外面不准出現。
# 要換顏色就同時改 index.html 那個區塊與這一行。
GLOBE_PALETTE="#F2B6A0 #B5C7E5"
gb=$(grep -c 'GLOBE-PALETTE-BEGIN' index.html)
ge=$(grep -c 'GLOBE-PALETTE-END' index.html)
if [ "$gb" = "1" ] && [ "$ge" = "1" ]; then
  ok "GLOBE-PALETTE 的哨兵各一個"
else
  bad "GLOBE-PALETTE 的哨兵不是各一個（${gb} / ${ge}）"
fi
ginside=$(sed -n '/GLOBE-PALETTE-BEGIN/,/GLOBE-PALETTE-END/p' index.html \
          | grep -ohI '#[0-9A-Fa-f]\{6\}' | tr 'a-f' 'A-F' | sort -u)
gwant=$(printf '%s\n' $GLOBE_PALETTE | tr 'a-f' 'A-F' | sort -u)
if [ "$ginside" = "$gwant" ]; then
  ok "GLOBE-PALETTE 區塊裡的色碼剛好等於寫死的清單"
else
  bad "地球色盤區塊裡的色碼跟 check.sh 寫死的清單對不上"
fi
goutside=$(sed '/GLOBE-PALETTE-BEGIN/,/GLOBE-PALETTE-END/d' index.html; cat about/index.html programs/index.html team/index.html events/index.html join/index.html alumni/index.html privacy/index.html shared/*.css shared/*.js 2>/dev/null)
goutbad=0
for c in $GLOBE_PALETTE; do
  if printf '%s' "$goutside" | grep -qiF "$c"; then
    bad "地球的顏色 $c 出現在色盤區塊之外"
    goutbad=1
  fi
done
[ "$goutbad" = "0" ] && ok "地球的兩個顏色沒有出現在色盤區塊之外"

# 活動頁那四個彩色小圖案（三個行事曆、一個 Google 地圖）：Paul 2026-12-09 要彩色的。
# 跟上面兩個色盤同一套守法：哨兵各一個、區塊裡的色碼剛好等於這一行、這幾個外來的顏色不准出現在區塊外面。
# 清單裡最後兩色（#C6C6C6、#102A86）是品牌色，圖案裡也用到，所以只查前面七個有沒有跑到外面。
APP_ICON_PALETTE="#EA4335 #4285F4 #FBBC04 #34A853 #FF3B30 #0078D4 #FFFFFF #C6C6C6 #102A86"
APP_ICON_FOREIGN="#EA4335 #4285F4 #FBBC04 #34A853 #FF3B30 #0078D4 #FFFFFF"
ab=$(grep -c 'APP-ICON-PALETTE-BEGIN' events/src/ui.js)
ae=$(grep -c 'APP-ICON-PALETTE-END' events/src/ui.js)
if [ "$ab" = "1" ] && [ "$ae" = "1" ]; then
  ok "APP-ICON-PALETTE 的哨兵各一個"
else
  bad "APP-ICON-PALETTE 的哨兵不是各一個（${ab} / ${ae}）"
fi
ainside=$(sed -n '/APP-ICON-PALETTE-BEGIN/,/APP-ICON-PALETTE-END/p' events/src/ui.js \
          | grep -ohI '#[0-9A-Fa-f]\{3,8\}\b' | tr 'a-f' 'A-F' | sort -u)
awant=$(printf '%s\n' $APP_ICON_PALETTE | tr 'a-f' 'A-F' | sort -u)
if [ "$ainside" = "$awant" ]; then
  ok "APP-ICON-PALETTE 區塊裡的色碼剛好等於寫死的清單"
else
  bad "活動頁小圖案區塊裡的色碼跟 check.sh 寫死的清單對不上"
fi
aoutside=$(sed '/APP-ICON-PALETTE-BEGIN/,/APP-ICON-PALETTE-END/d' events/src/ui.js; cat events/index.html events/src/main.js index.html about/index.html programs/index.html team/index.html join/index.html alumni/index.html partner/index.html impact/index.html privacy/index.html shared/*.css shared/*.js 2>/dev/null)
aoutbad=0
for c in $APP_ICON_FOREIGN; do
  if printf '%s' "$aoutside" | grep -qiF "$c"; then
    bad "活動頁小圖案的顏色 $c 出現在色盤區塊之外"
    aoutbad=1
  fi
done
[ "$aoutbad" = "0" ] && ok "活動頁小圖案的顏色沒有出現在色盤區塊之外"

# 首頁的地球：陸地的形狀放在 repo 裡，不從別的網站載。
# 守則只准從外面載 GSAP 與 Google Fonts；地圖資料如果改成從 CDN 抓，那個 CDN 一掛地球就少掉陸地，
# 而且每一位訪客的瀏覽器都會去敲一個我們沒講過的網站。
if [ -s globe/land-110m.json ] && grep -q 'fetch("./globe/land-110m.json")' index.html; then
  ok "首頁地球的陸地資料在 globe/land-110m.json，首頁讀的是這一份"
else
  bad "首頁地球找不到 globe/land-110m.json，或首頁不是讀這一份"
fi
if grep -q 'jsdelivr\|unpkg' index.html; then
  bad "首頁出現 jsdelivr 或 unpkg：地圖資料不可以從外面的 CDN 抓"
else
  ok "首頁沒有從 jsdelivr 或 unpkg 載東西"
fi

# §11-14 rgba 的底色只允許品牌七色加白
#
# 「深淺一律調透明度，不加新顏色」是 Brand Book 原文，所以 rgba 一定要有，
# 但底色必須是那七色之一 —— 不然 rgba() 就變成偷渡新顏色的後門。
# 白色留著：它不是第八色，是「把紙色再提亮一點」用的（卡片底、毛玻璃）。
# 2026-09-07 從三個底色擴到八個，理由與上面的 hex 白名單同一條。
strayrgba=$(grep -rhIo 'rgba([0-9 ]*,[0-9 ]*,[0-9 ]*,[^)]*)' $FILES 2>/dev/null \
        | sed 's/ //g' | sort -u \
        | grep -v '^rgba(237,229,216,' | grep -v '^rgba(255,232,197,' \
        | grep -v '^rgba(255,196,108,' | grep -v '^rgba(198,198,198,' \
        | grep -v '^rgba(16,42,134,'   | grep -v '^rgba(151,183,201,' \
        | grep -v '^rgba(255,247,137,' | grep -v '^rgba(255,255,255,')
if [ -n "$strayrgba" ]; then
  bad "§11-14 出現不允許的 rgba 底色（只准品牌七色加白）："
  printf '%s\n' "$strayrgba"
else
  ok "§11-14 rgba 只用品牌七色加白當底色"
fi

# §11-14 不允許 rgb()/hsl()（顏色只能用 hex 或上面那八種 rgba 底色定義；
# rgb( 這個 pattern 天生不會誤吃 rgba( ——"rgb" 後面緊接的是 "a" 不是 "("，
# 所以不用另外排除）。
strayfunc=$(grep -rhIoE 'rgb\([^)]*\)|hsl\([^)]*\)' $FILES 2>/dev/null | sort -u)
if [ -n "$strayfunc" ]; then
  bad "§11-14 出現不允許的 rgb()/hsl()："
  printf '%s\n' "$strayfunc"
else
  ok "§11-14 沒有 rgb()/hsl()"
fi

# §11-15 字體（2026-09-07 重寫）
#
# 舊規則是「一畫面最多 2 種字體」加「不載入中文網頁字體」，實作上只有一條
# grep 在看 Google Fonts 的請求裡有沒有 Noto / CJK。Paul 2026-09-07 放開這兩條，
# 改成 Brand Book 五種裡的四種，見 docs/2026-09-07-官網視覺方向.md。
#
# **重寫不是刪掉，而且守得比舊版嚴。** 舊版有兩個看不到的地方：
#   1. 它只看「跟 Google 要了什麼」，看不到「有人在 CSS 裡寫死一個系統字體」。
#   2. 它把「不載中文字體」當成全站一律禁止，於是放開之後就無處可守。
# 新版分成四層，各守一件事，缺一層就有一種壞法沒有人看著。
#
# 特別留意第三層那條「中文字體只給對外頁」：舊規則真正的理由是
# 「中文字體檔案很大、海外幹部的網路不一定好」，那個理由沒有隨著放開而消失。
# 護照與時間看板是幹部每天在用的頁面，它們照舊不載中文字體。
# 之後做出 alumni/ 要記得把它加進 FONT_CJK_PAGES，不然那一頁的 Iansui 會被擋下來。

# 白名單寫死在這裡，不用萬用字元 —— 多要一種字體就要改這幾行，那是刻意的摩擦，
# 跟 ESTAMP_PALETTE 同一個做法。
FONT_ALLOWED="Barlow+Condensed Inter Noto+Sans+TC Iansui"
FONT_CJK="Noto+Sans+TC Iansui"
FONT_CJK_PAGES="index.html about/index.html year/index.html impact/index.html team/index.html events/index.html partner/index.html apply/index.html feedback/index.html profile/index.html resources/index.html alumni/index.html history/index.html stories/index.html island/index.html"
# brand.css 裡准出現的家族名（含後備字體）。集合相等，多一個少一個都 FAIL。
FONT_IN_BRAND="Barlow Condensed|Inter|Noto Sans TC|Iansui|PingFang TC|Klee One"
FONT_TOKENS="--display --body --han --hand"

# 第一層：不准自行載入字體檔。走 Google Fonts，不把 woff2 放進 repo。
# （這一條要改的話是另一個決定：字體自架就能加 SRI，但 repo 會多好幾 MB，
#   而且要自己切 subset。2026-09-07 Paul 選了維持現況。）
if grep -rIq '@font-face' $FILES 2>/dev/null; then
  bad "§11-15 出現 @font-face，不得自行載入字體檔"
else
  ok "§11-15 沒有 @font-face"
fi

# 第二層：Google Fonts 只准要白名單那四種。
# 第三層：其中兩種是中文字體，只准對外頁去載。
fontbad=""
# 唯一的例外：後台 Marketing 的大學介紹貼文（admin/marketing/src/slides.js，2026-11-27）。
# 那三種字（Barlow、Noto Sans TC、Rye）是**投影片的內容**，照 Paul 給的 UW-Madison 那一套 IG 貼文，不是網站的樣式；
# 只在 Marketing 的人打開編輯畫面時才載，畫好的圖下載去發 IG。Paul 2026-10-29 同意投影片顏色與字體記為例外。
# 例外也是寫死的：這一支多要第四種字照樣紅。
SLIDE_FONTS="Barlow Noto+Sans+TC Rye"
for f in $(grep -rlI 'fonts.googleapis.com/css2' $FILES 2>/dev/null); do
  if [ "${f}" = "admin/marketing/src/slides.js" ]; then
    for fam in $(grep -ohI 'family=[^&"]*' "${f}" | sed 's/^family=//;s/:.*//' | sort -u); do
      case " $SLIDE_FONTS " in *" ${fam} "*) ;; *) fontbad="${fontbad} ${f} 投影片要了例外以外的字體 ${fam}" ;; esac
    done
    continue
  fi
  for fam in $(grep -ohI 'family=[^&"]*' "${f}" | sed 's/^family=//;s/:.*//' | sort -u); do
    case " $FONT_ALLOWED " in
      *" ${fam} "*) ;;
      *) fontbad="${fontbad} ${f} 要了不在白名單的 ${fam}" ;;
    esac
    case " $FONT_CJK " in
      *" ${fam} "*)
        case " $FONT_CJK_PAGES " in
          *" ${f} "*) ;;
          *) fontbad="${fontbad} ${f} 不是對外頁卻載了中文字體 ${fam}" ;;
        esac ;;
    esac
  done
done
if [ -n "$fontbad" ]; then
  bad "§11-15 字體請求有問題：${fontbad}"
else
  ok "§11-15 Google Fonts 只要白名單四種，中文字體只有對外頁載"
fi

# 第四層：除了 shared/brand.css，任何地方的 font-family 只准寫 var(--...)。
# 這一層是舊版完全沒有的。它同時做掉兩件事：
#   「最多幾種字體」變成「只有一個地方能決定用哪幾種」——比數數字可靠，
#   而且下一個人想換字體時，找得到唯一該改的檔案。
famraw=$(grep -rhIoE 'font-family:[^;}]*' index.html history privacy reset app availability passport/index.html passport/src intern-passport home 2>/dev/null | sort -u)
famhard=$(printf '%s\n' "$famraw" | grep -v '^$' | grep -vE '^font-family:var\(--(display|body|han|hand)\)$')
if [ -n "$famhard" ]; then
  bad "§11-15 有地方寫死了字體家族（只准 var(--display|--body|--han|--hand)）："
  printf '%s\n' "$famhard"
else
  ok "§11-15 字體家族只從 shared/brand.css 來，別處都是 var()"
fi

# 第五層（反向）：brand.css 裡的四個 token 要在，而且它列出來的家族名
# 必須**剛好等於**白名單。少一個代表 token 被刪了、頁面會靜靜地掉回系統字體；
# 多一個代表有人繞過上面那層，直接在共用檔裡偷加了第五種字體。
# 只看那四行宣告本身，不去剝註解。
# （第一版是先剝掉 /* */ 再掃，結果 sed 的範圍刪除把單行註解的結尾配到了
#   下一行註解，一路吃掉中間的 token —— 守門自己壞掉。錨定到 `^\s*--名稱:`
#   既簡單又不會被註解餵飽，符合本檔檔頭那段「必須存在型要錨定完整形式」。）
brandcss=$(grep -hE '^[[:space:]]*--(display|body|han|hand):' shared/brand.css)
tokmiss=""
for t in $FONT_TOKENS; do
  printf '%s\n' "$brandcss" | grep -q -- "${t}:" || tokmiss="${tokmiss} ${t}"
done
famhave=$(printf '%s\n' "$brandcss" | grep -o '"[^"]*"' | tr -d '"' | sort -u)
famwant=$(printf '%s' "$FONT_IN_BRAND" | tr '|' '\n' | sort -u)
if [ -n "$tokmiss" ]; then
  bad "§11-15 shared/brand.css 少了字體 token：${tokmiss}"
elif [ "$famhave" != "$famwant" ]; then
  bad "§11-15 shared/brand.css 的字體家族跟 check.sh 寫死的清單對不上："
  printf '%s\n' "$famhave" | tr '\n' ' '; printf '\n'
else
  ok "§11-15 brand.css 的四個字體 token 都在，家族名剛好等於清單"
fi

# ════════ 首頁的島（官網改版批 2，2026-09-07）════════

# 島的座標必須跟 scripts/taiwan/coastline.txt 一模一樣
#
# 首頁的 <path d="..."> 是一串四千字的數字。沒有這條守門的話，
# 下一個人只會看到那串數字，不知道它從哪來，然後就地手改一個點 ——
# 而那一改就再也回不去了：coastline.txt 重跑一次就會把他的修改蓋掉，
# 或者更糟，兩邊從此不一樣，而畫面看起來都很正常。
# 要調精細度的正確做法是改 build-coastline.py 的 eps 重跑，再整段貼回來。
# 產生方式寫在 scripts/taiwan/README.md。
missing_path=""
n_path=0
while IFS= read -r d; do
  # 只認「M 後面接數字」的路徑。coastline.txt 裡的 MAIN 這個標頭也是 M 開頭，
  # 第一版寫 M* 就把它一起數進去，變成 9 條。
  case "$d" in M[0-9]*) ;; *) continue ;; esac
  n_path=$((n_path+1))
  # 2026-12-08：首頁的島整個拿掉了（Paul：「把台灣整個拿掉」），這裡不再比首頁。加回來的話把首頁那一行也加回來。
  grep -qF "$d" alumni/index.html   || missing_path="${missing_path} alumni第${n_path}條"
  # 2026-11-16：/stories/ 的島在 stories/src/island.js（ES module，不是 index.html），同一份座標。
  grep -qF "$d" stories/src/island.js || missing_path="${missing_path} stories第${n_path}條"
done < scripts/taiwan/coastline.txt
if [ "$n_path" != "8" ]; then
  bad "coastline.txt 的路徑不是 8 條（本島 1 + 離島 7），現在是 ${n_path} 條 —— 腳本改過就要回來改這個數字"
elif [ -n "$missing_path" ]; then
  bad "島的座標跟 scripts/taiwan/coastline.txt 對不上：${missing_path}（不要手改座標，改腳本重跑）"
else
  ok "alumni 與 stories 的島都跟 coastline.txt 完全一致（本島 1 條 + 離島 7 條）"
fi

# ════════ /alumni/ 航線圖（官網改版批 3，2026-09-07；先讀資料庫，2026-09-11）════════

# community.json 與縣市對照表
#
# 這份 JSON 現在是**示範資料兼退路**：真正的名單在資料庫，校友自己在 /settings/ 填、
# Co-President 在 /admin/ 核可，頁面先問資料庫，沒有真人或連不上才顯示這裡。
# 但這條守門的道理沒變——這一頁一定要有一份「示範資料長什麼樣」的範例可以
# 直接開來看，而 county 填的必須是縣市名不是座標，於是有了下面這張對照表，
# 多一份資料就會有兩份慢慢不一樣的風險。這條守門就是在守那件事。
#
# 三個方向一起守：
#   1. 頁面裡的 COUNTY 表必須跟 scripts/taiwan/cities.json 完全相同。
#   2. JSON 裡每一個人的 county 都要在表上 —— 填錯的話那個人只會**安靜地不出現**，
#      畫面上少一個點，沒有任何錯誤訊息，這種壞法最貴。
#   3. 必填欄位不可缺、id 不可重複（id 重複會讓兩個人共用同一條航線）。
alumniOut=$(node -e '
  const fs = require("fs");
  const bad = [];
  const html = fs.readFileSync("alumni/index.html", "utf8");
  const cities = JSON.parse(fs.readFileSync("scripts/taiwan/cities.json", "utf8"));

  const m = html.match(/var COUNTY = (\{[\s\S]*?\});/);
  if (!m) { console.log("  alumni/index.html 裡找不到 COUNTY 那張表"); process.exit(2); }
  let table;
  try { table = JSON.parse(m[1]); }
  catch (e) { console.log("  COUNTY 那張表不是合法的 JSON：" + e.message); process.exit(2); }

  const a = Object.keys(table).sort(), b = Object.keys(cities).sort();
  if (a.join(",") !== b.join(","))
    bad.push("COUNTY 的縣市跟 cities.json 對不上（頁面 " + a.length + " 個、資料 " + b.length + " 個）");
  else for (const k of a)
    if (table[k][0] !== cities[k][0] || table[k][1] !== cities[k][1])
      bad.push(k + " 的座標對不上：頁面 " + table[k] + "、cities.json " + cities[k]);

  const data = JSON.parse(fs.readFileSync("alumni/community.json", "utf8"));
  if (!Array.isArray(data._readme) || !data._readme.length)
    bad.push("community.json 少了 _readme（JSON 不能寫註解，格式說明只能放在那裡）");
  const people = data.people || [];
  if (!people.length) bad.push("community.json 裡一個人都沒有");
  const seen = new Set();
  for (const p of people) {
    for (const f of ["id", "name", "school", "county", "city", "country", "place", "quote", "note"])
      if (!p[f]) bad.push("有一筆缺了 " + f + "（id=" + (p.id || "?") + "）");
    if (p.county && !(p.county in table))
      bad.push(p.id + " 的縣市「" + p.county + "」不在對照表上，那個人會安靜地不出現在圖上");
    if (seen.has(p.id)) bad.push("id 重複：" + p.id);
    seen.add(p.id);
  }
  if (bad.length) { console.log("  " + bad.join("\n  ")); process.exit(1); }
  console.log(people.length + " 位" + (data.demo ? "（示範資料）" : "（真實名單）"));
' 2>&1)
alumniCode=$?
if [ $alumniCode -eq 0 ]; then
  ok "alumni 的 community.json 與縣市對照表都對得上：${alumniOut}"
else
  bad "alumni 的資料有問題："
  printf '%s\n' "$alumniOut"
fi

# GSAP 從 cdnjs 載，一定要有 SRI
#
# 「不從 CDN 載東西」2026-09-07 放開之後，integrity 是唯一擋得住
# 「CDN 上的檔案被換掉」的東西。雜湊寫死在這裡是刻意的摩擦：
# 升級 GSAP 就要同時換版本號、換 index.html 的雜湊、換這兩行。
# 少了任何一步，頁面上的動畫會**安靜地不跑**（瀏覽器拒絕執行對不上的檔案，
# 而畫面本來就設計成沒有動畫也完整），所以只能靠守門抓。
GSAP_CORE="sha512-7eHRwcbYkK4d9g/6tD/mhkf++eoTHwpNM9woBxtPUBWm67zeAfFC+HrdoE2GanKeocly/VxeLvIqwvCdk7qScg=="
GSAP_ST="sha512-onMTRKJBKz8M1TnqqDuGBlowlH0ohFzMXYRNebz+yOcc5TQr/zAKsthzhuv0hiyUKEiQEQXEynnXCvNTOk50dg=="
sri_bad=""
grep -qF "integrity=\"${GSAP_CORE}\"" index.html || sri_bad="${sri_bad} gsap.min.js"
# 2026-12-08：首頁不載 ScrollTrigger 了（它只用在島的視差，島拿掉了）。GSAP_ST 這個雜湊 /history/ 還在用，不要刪。
grep -q "ScrollTrigger.min.js" index.html && sri_bad="${sri_bad} 首頁又載了ScrollTrigger（要載就把這裡的檢查加回來）"
# 數的是**載入標籤本身**，不是 cdnjs 這個字出現幾次 ——
# 2026-09-07 加了 preconnect 與 preload 之後，後者從 2 變成 4，守門誤判。
n_tag=$(grep -c '^<script src="https://cdnjs.cloudflare.com' index.html)
n_anon=$(grep -c 'crossorigin="anonymous"' index.html)
# preload 要跟真正載入的版本一致，不然預載的是另一份、白下載一次
n_pre=$(grep -c 'rel="preload" as="script"' index.html)
# -A2 不是 -A1：預載那一段現在是三行（rel / integrity / href），
# 只看下一行的話 href 會落在範圍外，守門會誤報「preload 不見了」。
pre_ok=$(grep -A2 'rel="preload" as="script"' index.html | grep -c 'gsap/3.12.5/gsap.min.js')
# ⚠ 版本一樣還不夠，**屬性也要一樣**。2026-09-13 用 DevTools 逐項換掉再量，
# 每一次都清快取重載（不清快取的話第二次請求會從快取來，看起來像已經修好了 ——
# 我第一次就是這樣誤判的）。結論很明確：
#   預載沒有 integrity → gsap.min.js 被下載兩次
#   預載有 integrity   → 一次
#   referrerpolicy 有沒有帶，都是一次（它不是原因）
# 也就是 Chrome 在比對「這個預載能不能給這個 script 用」的時候會把 integrity
# 算進去，對不上就當成另一份資源重抓。referrerpolicy 這裡照樣檢查，理由不是
# 實測有影響，而是預載與 script 的屬性本來就該一字不差，下一次有人改動時
# 不必再重做一次這個實驗。
pre_sri=$(grep -A2 'rel="preload" as="script"' index.html | grep -cF "integrity=\"${GSAP_CORE}\"")
pre_ref=$(grep -c 'rel="preload" as="script".*referrerpolicy="no-referrer"' index.html)
if [ -n "$sri_bad" ]; then
  bad "cdnjs 的 script 少了正確的 integrity：${sri_bad}"
elif [ "$n_tag" != "1" ] || [ "$n_anon" -lt "2" ]; then
  bad "cdnjs 的 script 不是一支、或少了 crossorigin=anonymous（標籤 ${n_tag} 支、crossorigin ${n_anon} 次；預載與 script 各一次）"
elif [ "$n_pre" != "1" ] || [ "$pre_ok" != "1" ]; then
  bad "GSAP 的 preload 不見了、或指到的版本跟真正載入的那一支不一樣（預載白做一次）"
elif [ "$pre_sri" != "1" ]; then
  bad "GSAP 的 preload 少了 integrity（或雜湊跟 script 標籤不一樣）—— 實測這會讓 gsap.min.js 被下載兩次"
elif [ "$pre_ref" != "1" ]; then
  bad "GSAP 的 preload 少了 referrerpolicy=\"no-referrer\"，跟 script 標籤對不起來"
else
  ok "首頁的 GSAP 有正確的 integrity 與 crossorigin，preload 的版本與屬性也跟 script 對得上"
fi

# modulepreload 指到的檔案要真的存在。
# ⚠ 這是一個「壞掉了也看起來完全正常」的東西，所以一定要有守門：
# 路徑打錯的話瀏覽器只是多抓一個 404 回來，畫面一切正常、console 也不見得有紅字，
# 但那一行存在的唯一理由就是預載，指錯就等於那一行不存在 —— 而且是安靜地不存在。
# 沒有守門的話，下一個改檔名的人不會知道自己順手關掉了一項效能措施。
mp_bad=""
# 2026-10-15：後台拆成四個資料夾，admin/*/index.html 也在範圍內。
for f in */index.html admin/*/index.html; do
  d=$(dirname "$f")
  # 2026-11-06 起網址帶版本號（?v=…，見 scripts/bump-version.sh），比對檔案存不存在要先把它剝掉。
  for h in $(grep -o 'rel="modulepreload" href="[^"]*"' "$f" | sed 's/.*href="//;s/"$//;s/?v=.*$//'); do
    [ -f "$d/$h" ] || mp_bad="${mp_bad} ${f} 指到 ${h}"
  done
done
mp_n=$(grep -l 'rel="modulepreload"' */index.html admin/*/index.html 2>/dev/null | wc -l | tr -d ' ')
if [ -n "$mp_bad" ]; then
  bad "modulepreload 指到不存在的檔案（那一行等於白寫，而畫面不會有任何異狀）：${mp_bad}"
elif [ "$mp_n" -lt "11" ]; then
  bad "有登入後的頁面沒有 modulepreload（只有 ${mp_n} 頁有，應該是 11 頁：六頁加後台的五個子資料夾）"
else
  ok "十一個登入後的頁面都有 modulepreload，而且每一個都指到真的存在的檔案"
fi

# 版本號（2026-11-06，後台速度）：九個登入後頁面的 ?v= 與 <meta name="bt-version"> 要跟 version.json 一樣，
# importmap 要把那個資料夾 src/ 裡每一支都對到帶版本號的網址。少一支的話那一支會走沒有版本號的網址，
# 就又回到「新 index.html 配舊模組」。規則與理由在 scripts/bump-version.sh 檔頭。
if ./scripts/bump-version.sh --check >/dev/null 2>&1; then
  ok "版本號：version.json、九個 index.html 的 meta、modulepreload、script、importmap 都是同一版"
else
  bad "版本號對不上（跑 ./scripts/bump-version.sh 換一版，再把它印出來的檔 git add）："
  ./scripts/bump-version.sh --check | grep FAIL
fi
# 版本提示：四個後台 main.js 開頁都要問一次線上的 version.json（不問的話側欄「重整就不見」那件事會回來）。
ver_missing=""
for f in admin/src/main.js admin/site/src/main.js admin/people/src/main.js admin/passports/src/main.js admin/finance/src/main.js admin/marketing/src/main.js admin/team-forms/src/main.js admin/records/src/main.js admin/search/src/main.js settings/src/main.js passport/src/main.js intern-passport/src/main.js availability/src/main.js; do
  grep -q 'checkVersion(' "$f" || ver_missing="$ver_missing $f"
done
if [ -n "$ver_missing" ]; then bad "開頁沒有問線上版本（checkVersion）：$ver_missing"; else ok "十三個登入後頁面開頁都會問一次線上版本"; fi

# 會動的東西只准出現在 motion() 裡面
#
# prefers-reduced-motion 是無障礙需求不是視覺偏好（使用者 2026-08-25 的裁定）。
# 護照那邊的動畫是 CSS，check-motion.mjs 用 CSSOM 逐條比對得出來；
# 首頁的動畫是 GSAP，**CSS 檢查完全看不到它**。
# 所以這裡守的是結構：所有 gsap / ScrollTrigger 的呼叫都關在 motion() 這一個函式裡，
# 而 motion() 只有在「使用者沒開減少動態效果」時才會被呼叫。
# 這樣「開了 reduce 卻還是有東西在動」在結構上就不可能發生，不需要跑瀏覽器才知道。
motionOut=$(node -e '
  const fs = require("fs");
  const html = fs.readFileSync("index.html", "utf8");
  // 只看內嵌的 <script>；<script src=...gsap.min.js> 那兩行本身含有 "gsap."，
  // 不排除的話這條守門會抓到 script 標籤自己。
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const src = blocks.join("\n");
  // 剝掉註解：這個 repo 的註解會解釋規則本身，裡面必然寫得出 gsap 這個字
  // （本檔檔頭那段說明的同一個坑）。
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  const bad = [];
  const GUARD = "if (!reduce && window.gsap) motion();";
  if (!code.includes(GUARD)) bad.push("找不到那一行守衛：" + GUARD);

  const head = code.indexOf("function motion() {");
  if (head < 0) bad.push("找不到 function motion() {");
  let from = -1, to = -1;
  if (head >= 0) {
    let i = code.indexOf("{", head), depth = 0;
    from = i;
    for (; i < code.length; i++) {
      if (code[i] === "{") depth++;
      else if (code[i] === "}") { depth--; if (depth === 0) { to = i; break; } }
    }
    if (to < 0) bad.push("motion() 的大括號沒有收尾");
  }
  const guardAt = code.indexOf(GUARD);
  for (const m of code.matchAll(/\b(gsap|ScrollTrigger)\b/g)) {
    const at = m.index;
    const inMotion = from >= 0 && to > from && at > from && at < to;
    const inGuard  = guardAt >= 0 && at >= guardAt && at < guardAt + GUARD.length;
    if (!inMotion && !inGuard) {
      const line = code.slice(0, at).split("\n").length;
      bad.push("motion() 外面用到了 " + m[1] + "（內嵌 script 第 " + line + " 行）");
    }
  }
  if (bad.length) { console.log(bad.join("\n  ")); process.exit(1); }
' 2>&1)
motionCode=$?
if [ $motionCode -eq 0 ]; then
  ok "首頁的動畫全部關在 motion() 裡，reduce 時不會被呼叫"
else
  bad "首頁有動畫跑到 motion() 外面（開了減少動態效果還是會動）："
  printf '  %s\n' "$motionOut"
fi

# §10-1 分類代碼。排除 SVG 濾鏡的 xChannelSelector="R" / yChannelSelector="G"
# ——這是原型就有、蓋章要用的墨水紋理效果，不是分類代碼。只濾掉
# ChannelSelector="X" 這個精確片段，不是整行都不看，避免真的分類代碼殘留
# 剛好跟這段 SVG 擠在同一行時被一起蓋過去。
catcodes=$(grep -rnIE '"[GPF]"' $FILES 2>/dev/null | grep -v 'ChannelSelector="[PGF]"')
if [ -n "$catcodes" ]; then
  bad "§10-1 還有原型的 G/P/F 分類代碼："
  printf '%s\n' "$catcodes"
else
  ok "§10-1 分類代碼已統一"
fi

# §10-2 33 格
if grep -rIq '36 格' $FILES 2>/dev/null; then
  bad "§10-2 還有『36 格』的文案"
else
  ok "§10-2 沒有 36 格"
fi

# §10-3 進度牆 11 欄。容忍 repeat(12,1fr) 與 repeat(12, 1fr) 這類空白差異。
if grep -rIqE 'repeat\(\s*12\s*,' $FILES 2>/dev/null; then
  bad "§10-3 .track 還是 12 欄"
else
  ok "§10-3 .track 不是 12 欄"
fi

# §11-20 不得出現個人聯絡方式：檢查除了組織信箱以外的 email
mails=$(grep -rhIo --exclude-dir=vendor '[A-Za-z0-9._%+-]*@[A-Za-z0-9.-]*\.[A-Za-z]\{2,\}' $FILES 2>/dev/null \
        | sort -u | grep -v '^main@beyondtaiwannpo.com$' | grep -v 'example.com$')
if [ -n "$mails" ]; then
  bad "§11-20 出現非組織信箱："
  printf '%s\n' "$mails"
else
  ok "§11-20 只有組織信箱"
fi

# 按鈕 reset 必須是零特異性。裸寫 #bt-root button 的特異性 (1,0,1) 會蓋掉所有
# 用 class 描述外觀的規則，全站按鈕的邊框與底色會靜靜地全部消失 ——
# 不會報錯，只是東西不見了，而 .dots 只剩 aria-current 的 outline 撐著一顆圓點。
# 這個站從原型到 2026-08-22 都是這個狀態。見 spec 2026-08-22 §1。
if grep -qE '^\s*:where\(#bt-root button\)\{' passport/index.html; then
  ok "按鈕 reset 是零特異性（:where）"
else
  bad "passport/index.html 的按鈕 reset 不是 :where(#bt-root button)，全站 class 規則會被蓋掉（spec 2026-08-22 §1）"
fi

# 月份頁的時刻放大只能掛在 .mtheme.clock b 上。直接改 .mtheme b 的話，
# 資料頁右上角的「BEYOND TAIWAN / Passport · 2026」會跟著變 34px 把版面撐爆 ——
# 而那是一個沒有任何東西會報錯的視覺回歸。2026-08-22 實測過：把選擇器改回
# .mtheme b 之後，check.sh 與全部單元測試都還是綠的，所以需要這兩條。
# 單元測試碰不到這件事：它是 CSS 級聯，要真的瀏覽器才量得出 computed style。
if grep -qE '^\s*\.mtheme\.clock b\{' passport/index.html; then
  ok "時刻放大掛在 .mtheme.clock b 上"
else
  bad "passport/index.html 找不到 .mtheme.clock b，時刻放大可能被改到 .mtheme b（spec 2026-08-22 §5.2）"
fi

# 基底規則不可以帶放大值。抓的是「.mtheme b{...}」這一行裡出現 34px。
if grep -E '^\s*\.mtheme b\{' passport/index.html | grep -q '34px'; then
  bad "passport/index.html 的 .mtheme b 帶了 34px，資料頁右上角會被撐爆（spec 2026-08-22 §5.2）"
else
  ok ".mtheme b 沒有被塞進放大值"
fi

# 說明頁三張卡的標題要固定兩行高，否則使用者刻意寫成同樣開頭的第一句會錯開。
# 這件事單元測試碰不到（是版面高度，要真瀏覽器才量得到），只能在這裡守著寫法。
if grep -qE '^\s*\.slots\.guide \.slot \.ttl\{' passport/index.html; then
  ok "說明頁標題固定兩行高（.slots.guide .slot .ttl）"
else
  bad "passport/index.html 找不到 .slots.guide .slot .ttl，說明頁三張卡的第一句會錯開（spec 2026-08-22 §4.2）"
fi

# 底紋的 SVG 不可以用 %23 編碼的色碼。%23102A86 能正常載入，但 §11-14 的 hex 掃描
# 看不到它 —— 等於整段底紋悄悄脫離三色檢查的守備範圍。改用 rgba(16,42,134,α) 就沒這問題
# （未編碼的 # 不能用：它會被當成 data URI 的 fragment，圖直接不載入，2026-08-23 實測）。
if grep -q '%23' passport/index.html; then
  bad "passport/index.html 出現 %23 編碼的色碼，三色檢查看不到它（改用 rgba(16,42,134,α)）"
  grep -n '%23' passport/index.html
else
  ok "沒有 %23 編碼的色碼，三色檢查涵蓋得到底紋"
fi

# 「清除這本護照」必須維持降級的外觀。它會刪掉一整年的章、心得與照片且不可復原，
# 跟旁邊三顆可逆的操作長得一樣重的話，遲早有人手滑按到。
# 這不是視覺偏好是安全設計 —— 視覺偏好可以被下一個人推翻，安全設計不行，所以釘住它。
if grep -qE '^\s*<button class="btn sm quiet" data-act="reset">' passport/src/ui.js; then
  ok "清除護照的按鈕維持降級外觀（.btn.quiet）"
else
  bad "passport/src/ui.js 的「清除這本護照」不是 class=\"btn sm quiet\"，它會跟可逆操作等重"
fi

if grep -qE '^\s*\.btn\.quiet\{' passport/index.html; then
  ok ".btn.quiet 的樣式定義還在"
else
  bad "passport/index.html 找不到 .btn.quiet 的樣式，那顆按鈕會退回一般外觀"
fi

# fetchAll 裡的查詢數 = firstError 清單的長度。一個都不准被排除在外。
#
# 2026-08-27 之前這條守的是「ms 不准在清單裡」。里程碑移除之後那個 ms 不存在了，
# 於是那條守門**永遠通過** —— 它是 README 第 12 項那條「**移除一個字串，
# 會把所有斷言它不存在的測試變成空的**」的實例，只是發生在守門這一側。
# **看到這條註解的人請回去讀 README 第 12 項**，那裡有另外四個形狀不同、
# 病因一樣的例子。
# 換成數量比對之後才有真實的對象：新增查詢卻忘了加進 firstError，會被抓到。
#
# 用 node 不用 grep：要數的東西有結構（哪些查詢算在 fetchAll 範圍內、
# firstError([...]) 裡有幾個逗號分隔的識別字），grep 表達不出這種範圍與結構。
# 先剝掉整行註解（`^\s*//`）再找 fetchAll 的函式邊界，理由跟既有 firstError
# 那條同一個做法：這個 repo 的註解會解釋規則本身，字面遲早會撞在一起。
# 只數 fetchAll 函式**內**的 `supabase.from(`——loadAll 以外還有別處在用它
# （saveProfile、clearAll……），這些不算數，混進來會讓比對失去意義。
firstErrorGuard=$(node -e '
  const fs = require("fs");
  const raw = fs.readFileSync("passport/src/data.js", "utf8");
  const src = raw.split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");

  const fm = src.match(/function fetchAll\([^)]*\)\s*\{([\s\S]*?)\n\}/);
  if (!fm) { console.log("找不到 fetchAll 函式"); process.exit(1); }
  const q = (fm[1].match(/supabase\.from\(/g) || []).length;

  const fe = src.match(/firstError\(\[[^\]]*\]\)/g) || [];
  if (fe.length !== 2) {
    console.log(`firstError([...]) 沒有出現剛好兩次（出現 ${fe.length} 次）`);
    process.exit(1);
  }
  if (fe[0] !== fe[1]) {
    console.log(`firstError 兩處寫法不一致：\n  ${fe[0]}\n  ${fe[1]}`);
    process.exit(1);
  }
  const inner = fe[0].match(/\[([^\]]*)\]/)[1];
  const l = inner.split(",").map(s => s.trim()).filter(Boolean).length;
  if (q !== l) {
    console.log(`fetchAll 有 ${q} 個查詢，firstError 只收了 ${l} 個`);
    process.exit(1);
  }
  console.log(`fetchAll 有 ${q} 個查詢，firstError 收了 ${l} 個，一致`);
' 2>&1)
if [ $? -eq 0 ]; then
  ok "$firstErrorGuard"
else
  bad "passport/src/data.js 的 firstError 出了問題：$firstErrorGuard"
fi

# boot() 必須整包裝填，不可以退回手寫逐欄指派。手寫的話 loadAll 每多回傳一個東西
# 就要記得加一行，而那件事已經漏過 —— milestones 從上線起就沒被裝進 S，
# 里程碑 UI 在正式站上是死的，而 (S.milestones || []) 的防呆讓它安靜地不渲染，
# 所以沒有人發現（2026-08-25）。單元測試碰不到：main.js 一條測試都沒有。
if grep -qE '^\s*Object\.assign\(S, all\);' passport/src/main.js; then
  ok "boot() 整包裝填 loadAll 的結果"
else
  bad "passport/src/main.js 的 boot() 不是 Object.assign(S, all)，新欄位會靜靜地不進 S"
fi

# 長英文字串與網址會把 grid 的 1fr 撐開，三格寬度重新分配（實測 158/633/129，
# 正常是 282 三等分）。修法是 .slot 的 min-width:0 加上內容的 overflow-wrap:anywhere。
#
# 2026-08-25 實測推翻了「兩個缺一不可」這個原本的說法：單獨的 overflow-wrap:anywhere
# 就足以讓三欄維持 282/282/282（它會被計入 min-content 尺寸計算，不同於舊式的
# word-break:break-word）；只留 min-width:0 的話欄寬也不會壞，但文字不斷行、
# 溢出格子邊界約 308px——換一種形狀的視覺 bug，不是「缺一不可」。
# 兩個都留是防禦深度：overflow-wrap 只斷得了文字，min-width:0 擋的是斷不了的東西
# （比格子寬的圖、<pre>、white-space:nowrap 的元素），兩者擋的是不同的東西，
# 只是在「長英文字串」這個案例上剛好重疊，所以兩個條件都要成立才 ok。
#
# 這條本身在 2026-08-25 審查中被抓到一個 Critical：overflow-wrap:anywhere 這個
# 字面在上面的註解裡出現了三次，而原本的 grep 沒有錨定行首——註解把守門餵飽，
# 就算把 369 行 .slot .note,.slot .hint{overflow-wrap:anywhere} 那條宣告整行
# 刪掉，check.sh 依然印 ok。現在錨定到宣告的完整形式（行首空白 + 選擇器 +
# {overflow-wrap:anywhere}），敘述句裡的字面無論怎麼寫都不會命中。
#
# 單元測試碰不到這件事（是版面寬度，要真瀏覽器才量得到），而且它不會有橫向捲軸、
# 不像跑版，只像「某一格怪怪的」，人工也不容易發現。
if grep -qE '^\s*min-width:0;' passport/index.html && grep -qE '^\s*\.slot \.note,\.slot \.hint\{overflow-wrap:anywhere\}' passport/index.html; then
  ok "長字串不會撐開格子（min-width:0 防斷不了的內容、overflow-wrap:anywhere 防長字串）"
else
  bad "passport/index.html 少了 min-width:0 或 .slot .note,.slot .hint{overflow-wrap:anywhere} 這條宣告本身——兩個都沒有時長英文字串會撐寬格子；只少 overflow-wrap（min-width:0 還在）不會撐寬，是文字溢出格子邊界"
fi

# 章的數量整個 passport/src/ui.js 只准數一次，就是 stampCount 裡那次。
# barHTML 的「N / 33」、idPageHTML 的 FULL 疊印、里程碑的達成判斷，全部吃它的結果。
# 這條守的是架構不是行為，測試碰不到：兩邊各自用同一條公式算一次的話，
# 算出來永遠一樣，任何比對結果的測試都會是綠的（2026-08-25 實測，42 個測試全綠）。
# 真正會出事的是有人只改了其中一處的定義 —— 那時候畫面上兩個數字會不一致，
# 而沒有任何東西會報錯。
# 用 grep -o | wc -l 數出現次數，不用 grep -c —— grep -c 數的是「符合的行數」，
# 把兩次出現寫在同一行（例如加一個 sneaky 變數重複算一次，塞進同一行）會讓
# grep -c 回 1，這條檢查就會誤判成「只有一處」而放行，對它要擋的東西沒有效果
# （2026-08-25 審查實測過）。tr -d ' ' 是因為 macOS 的 wc -l 會補前導空白，
# 不去掉的話字串比對永遠對不上。
n=$(grep -o 'Object\.keys(S\.stamps)\.length' passport/src/ui.js | wc -l | tr -d ' ')
if [ "$n" = "1" ]; then
  ok "章的數量只在 stampCount 裡數一次"
else
  bad "passport/src/ui.js 有 $n 處在數 S.stamps，應該只有 stampCount 那一處"
  grep -n 'Object\.keys(S\.stamps)\.length' passport/src/ui.js
fi

# spec §10.1（2026-08-26 第二輪）：入境章的判準整個換掉，現在**可以**壓到
# .slot 裡的內容——章蓋在可點的格子上面，pointer-events:none 從裝飾性的保險
# 變成**載重的**：少了它，蓋滿的月份會有兩格點不開，而且不會有任何東西報錯
# （按下去的是章不是底下的按鈕，畫面看起來完全正常）。
# 這是「必須存在」型，錨定到 .estamp 選擇器本身再看它底下那一行完整宣告
# （見 README 第 10 項）——不能只 grep 裸字串 pointer-events:none，
# .overprint 那條規則字面上也長得幾乎一樣（同樣 top/right/z-index/pointer-events），
# 沒錨定的話拿掉 .estamp 的 pointer-events:none 之後這條照樣會看到 .overprint
# 那一行然後誤判成 ok。用 `.estamp{` 單獨成行去對，媒體查詢裡那個
# `.estamp{top:26px;...}`（同一行寫完，選擇器後面不是換行）不會被這個 pattern 選中，
# 所以只會抓到桌機那個主要宣告——加守門時已經刪掉這行宣告本身跑過一次，確認真的 FAIL。
if grep -A1 '^\s*\.estamp{$' passport/index.html | tail -1 | grep -qE '^\s*position:absolute;top:[0-9]+px;right:[0-9]+px;z-index:2;pointer-events:none;'; then
  ok ".estamp 的 pointer-events:none 還在"
else
  bad ".estamp 少了 pointer-events:none，蓋滿的月份會有格子點不開"
fi

# ── 建表就必須在同一份檔案裡 revoke（2026-09-02 加）──
#
# Supabase 在 public schema 設了 default privileges：**每一張新建的表都自動
# grant 全部權限給 anon 與 authenticated。** 所以 migration 裡只寫 grant 是裝飾品，
# 它不會讓任何權限消失。先 revoke 再 grant，順序不能反。
#
# **這條守門存在的理由是：這件事已經被寫進註解一次了，而註解沒有擋住第二次。**
# schema.sql 第 226 行寫過、2026-08-31-profiles-and-role.sql 第 136 行寫過，
# 2026-09-02 建看板那兩張表的時候還是漏了 —— 因為寫在檔案裡的教訓，
# 只有讀到那一份的人會看到，而寫新 migration 的人不會回頭讀舊的。
#
# 註解也要先剝掉再找，不然像 milestones 那份在說明文字裡提到 "create table"
# 的檔案會被誤判（那正是這條守門第一版踩到的）。
MIG_BAD=$(node -e '
const fs = require("fs");
const files = ["supabase/schema.sql"].concat(
  fs.readdirSync("supabase/migrations").filter(f => f.endsWith(".sql"))
    .map(f => "supabase/migrations/" + f));
const bad = [];
for (const f of files) {
  const src = fs.readFileSync(f, "utf8").replace(/--[^\n]*/g, "");   // 先剝註解
  const made = [...src.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-z_][a-z0-9_]*)/gi)]
                 .map(m => m[1].toLowerCase());
  if (!made.length) continue;
  const revoked = new Set();
  for (const m of src.matchAll(/revoke\s+[\s\S]*?\son\s+([\s\S]*?)\sfrom\s/gi))
    for (const t of m[1].split(","))
      revoked.add(t.trim().replace(/^table\s+/i, "").replace(/^public\./i, "").toLowerCase());
  for (const t of new Set(made)) if (!revoked.has(t)) bad.push(f.split("/").pop() + ":" + t);
}
process.stdout.write(bad.join(" "));
' 2>&1)
if [ -z "$MIG_BAD" ]; then
  ok "每一份建表的 SQL 都在同一份檔案裡 revoke 過那張表"
else
  bad "有表建了卻沒在同一份檔案裡 revoke（default privileges 已經把它全開了）：$MIG_BAD"
fi

# ── 欄位層級授權的表不准用 .upsert()（2026-09-02 加）──
#
# 2026-09-02 咬過，而且咬的是**所有人第一次進看板都會撞到的那一道門**：
# 知情同意按下去完全沒反應。根因是 markNoticeSeen 用了 .upsert()。
# PostgREST 的 upsert 會把 payload 裡的每一欄都放進 ON CONFLICT DO UPDATE 的
# SET 清單，包含主鍵；而 availability_meta 只發了 grant update (notice_seen_at)。
# Postgres 要求 SET 清單上每一欄都有權限，於是整句被拒。
#
# **不是所有 upsert 都有問題**：護照對 stamps / entries 用 upsert 是對的，
# 那兩張表有表層級的 update 授權。對 visas 用 upsert 也是對的，但理由不一樣——
# 那張表完全沒有 update 授權（2026-08-26-visas.sql），issueVisas() / restore()
# 靠的是 `{ ignoreDuplicates: true }`，PostgREST 展開成 ON CONFLICT DO NOTHING，
# 沒有 SET 清單就不需要 update 權限。
#
# 2026-09-12（控制端裁定）：這條守門原本只認「欄位層級授權」的表，剛好漏掉
# 風險更高的那一類——完全沒有 update 授權、卻有 insert 授權的表（例如
# availability_week / availability_week_mark）。scripts/check-upsert.mjs
# 現在抓兩種：欄位層級授權的表，加上「有 insert 授權但整份遷移檔完全沒發過
# update」的表，兩種都去前端找有沒有一句 upsert 沒帶 ignoreDuplicates 豁免。
PHOTO_OUT=$(node scripts/check-photos.mjs 2>&1)
case "$PHOTO_OUT" in
  "OK "*)  ok "首頁照片：${PHOTO_OUT#OK }" ;;
  "BAD "*) bad "首頁照片或 <img> 屬性有問題：${PHOTO_OUT#BAD }" ;;
  *)       bad "照片守門自己壞了（這不是發現違規）：$PHOTO_OUT" ;;
esac

ICON_OUT=$(node scripts/check-icons.mjs 2>&1)
case "$ICON_OUT" in
  "OK "*)  ok "圖示與 manifest：${ICON_OUT#OK } 都指向 shared/，start_url 是 /app/" ;;
  "BAD "*) bad "圖示或 manifest 有問題：${ICON_OUT#BAD }" ;;
  *)       bad "圖示守門自己壞了（這不是發現違規）：$ICON_OUT" ;;
esac

UPSERT_OUT=$(node scripts/check-upsert.mjs 2>&1)
case "$UPSERT_OUT" in
  "OK "*)  ok "沒有 update 授權（欄位層級或整表）的表沒有被沒豁免的 .upsert() 動到（守著：${UPSERT_OUT#OK }）" ;;
  "BAD "*) bad "這些地方對沒有 update 授權的表用了沒有 ignoreDuplicates 豁免的 .upsert()，會整句被拒：${UPSERT_OUT#BAD }" ;;
  *)       bad "upsert 守門自己壞了（這不是發現違規）：$UPSERT_OUT" ;;
esac

# ── 階段 7 前置：/app/ 與 /passport/ 的分工（2026-09-02）──
#
# 登入、註冊、忘記密碼、角色升級全部只在 /app/。護照那邊如果又長出一份登入表單，
# Supabase 的 redirect URL、錯誤訊息、忘記密碼的入口就會有兩份，
# 而它們一定會慢慢不一樣 —— 那種不一樣不會壞掉，只會讓其中一條路悄悄變舊。
SPLIT_BAD=""
for pat in 'authHTML' 'notCadreHTML' 'do-signin' 'do-signup' 'do-google' 'do-forgot' 'do-claim' 'id="ae"' 'id="ap"'; do
  grep -rq -- "$pat" passport/src passport/index.html && SPLIT_BAD="$SPLIT_BAD $pat"
done
# /app/ 不准 import passport/ 的任何東西。護照壞掉不該讓人連登入頁都打不開。
# **只看 import，不看字串。** 第一版寫成 grep 'passport/'，結果把 nav.js 裡
# 那個 "../passport/" 連結目的地也算成依賴 —— 那是連結不是 import，
# /app/ 本來就該連得到護照。守門要守的是「執行時載入護照的程式碼」。
grep -rqE "^\\s*import .*passport/" app/src/*.js && SPLIT_BAD="$SPLIT_BAD app→passport-import"
if [ -z "$SPLIT_BAD" ]; then
  ok "登入的東西只在 /app/，護照那邊沒有殘留，也沒有互相 import"
else
  bad "登入的東西又出現在護照裡（或 app 反向依賴護照）：$SPLIT_BAD"
fi

# Google 那條路離開之前必須先把 next 收起來。
#
# 2026-09-02 咬過：從 /passport/ 被導來的人，用 email 登入回得到護照，
# 用 Google 登入停在選單。next 要活過瀏覽器離開再回來那一整趟，而中間有一段
# （GoTrue 的 OAuth callback）不在我們手上、也驗不到。
# 這一行讓那一段不重要 —— 少了它，兩條路就會又開始不一樣，
# **而且是那種只有一半的人遇得到、所以幾乎沒有人回報的不一樣**。
if grep -q 'stashNext(location.search, store());' app/src/main.js; then
  ok "Google 登入之前會先把 next 收起來（兩條路才會一致）"
else
  bad "app/src/main.js 沒有在跳去 Google 之前 stashNext —— Google 那條路會回不到護照"
fi

# shared/ 的依賴方向只能往下（2026-09-04，頂欄搬進 shared/ 時加）。
# shared/nav.js 是每一個登入後的頁面都載的東西；它 import 護照的話，
# 護照壞掉會讓每一頁的頂欄一起壞。掃整個 shared/，不是固定清單——
# 之後多一個共用模組也自動在範圍內。
SHARED_UP=$(grep -lE '^\s*import .*/(passport|availability|app)/' shared/*.js 2>/dev/null | tr '\n' ' ')

# 後台的四個資料夾互不 import（2026-10-15，後台拆資料夾時加）。
# admin/site/ 壞掉不該讓 /admin/ 的申請審核打不開，反過來也一樣。
# 只看 import 不看字串：分組列裡的連結目的地本來就會寫到別的資料夾。
ADMIN_X=$(grep -lE '^\s*import .*(\.\./src/|/admin/|\.\./(site|passports|people|finance|marketing)/)' admin/src/*.js admin/*/src/*.js 2>/dev/null | tr '\n' ' ')
if [ -z "$ADMIN_X" ]; then
  ok "後台的四個資料夾互不 import（只 import 自己的 ./ 與 shared/）"
else
  bad "後台的資料夾之間互相 import 了：$ADMIN_X"
fi
if [ -z "$SHARED_UP" ]; then
  ok "shared/ 沒有 import 任何功能資料夾（依賴方向只往下）"
else
  bad "shared/ 反向 import 了功能資料夾：$SHARED_UP"
fi

# supabase-config.js 存在的唯一理由是「不把整包套件拉進來」（2026-09-11）。
# 它一旦 import 任何東西，/alumni/ 那條輕量的路就沒有了，而且不會有任何錯誤 ——
# 頁面照樣會動，只是每個路人多下載一份 supabase-js。
if grep -qE '^\s*import\s' shared/supabase-config.js 2>/dev/null; then
  bad "shared/supabase-config.js 裡有 import，那支檔案必須只有常數"
else
  ok "shared/supabase-config.js 只有常數，沒有 import"
fi

# 沒登入的人直接打 /passport/ 要被導去 /app/，不能是空白或壞掉。
# 這一條守的是「導向真的存在」，不是導向長什麼樣。
if grep -q 'if (!S.user) { toApp(); return; }' passport/src/main.js \
   && grep -q 'location.replace("../app/?next=passport")' passport/src/main.js; then
  ok "沒登入直接打 /passport/ 會被導去 /app/（帶 next）"
else
  bad "passport/src/main.js 沒有把未登入的人導去 /app/ —— 那一頁現在沒有登入表單可以退回去"
fi

# 對外首頁右上角的登入連結要指向 /app/，不是直接指進護照。
if grep -q '<a class="login" href="./app/">' index.html; then
  ok "首頁的登入連結指向 /app/"
else
  bad "首頁的登入連結不是 ./app/ —— 學員點進護照只會被彈回來"
fi

# 信件範本。三份都要有**剛好一個** Supabase 的連結變數、不准寫死網址、不准有註解。
#
# 寫死網址的後果特別安靜：那個變數展開出來帶著一次性 token，寫死的話信裡的連結
# 會指向一個沒有 token 的頁面，使用者只會看到「連結無效或過期了」——
# 而信本身、後台的預覽、寄送紀錄全部看起來完全正常。
# 「剛好一次」而不是「至少一次」：出現兩次代表 token 在信裡被印了兩遍。
#
# 不准有註解，是因為貼進後台的就是整份檔案，HTML 註解在信件原始碼裡看得到。
# 2026-09-01 對外簡介頁才發生過內部註解漏到公開頁面上。維護者的話寫在
# supabase/email-templates/README.md，那份不會跟著信寄出去。
TPL_BAD=""
for t in supabase/email-templates/*.html; do
  n_url=$(grep -o '{{ \.ConfirmationURL }}' "$t" | wc -l | tr -d ' ')
  [ "$n_url" = "1" ] || TPL_BAD="$TPL_BAD $(basename "$t")(連結變數 $n_url 次)"
  grep -q 'href="http' "$t" && TPL_BAD="$TPL_BAD $(basename "$t")(寫死網址)"
  grep -q '<!--' "$t" && TPL_BAD="$TPL_BAD $(basename "$t")(有註解)"
  # 「不要回覆這封信」那一句是必要的，不是禮貌用語：
  # noreply@beyondtaiwannpo.com 這個信箱不存在（網域 2026-12-02 起收得到信，但沒有開 noreply 這個位址），按回覆會被退回，
  # 而那個人只會覺得沒有人理他 —— 他不會再想別的辦法聯絡我們。
  # 2026-09-02 那一句在實際收到的信裡沒有出現過一次，所以它需要守門。
  grep -q '請不要直接回覆這封信' "$t" || TPL_BAD="$TPL_BAD $(basename "$t")(少了不要回覆那句)"
  grep -q 'main@beyondtaiwannpo.com' "$t" || TPL_BAD="$TPL_BAD $(basename "$t")(少了組織信箱)"
done
if [ -z "$TPL_BAD" ] && [ "$(ls supabase/email-templates/*.html 2>/dev/null | wc -l | tr -d ' ')" = "3" ]; then
  ok "三份信件範本：連結變數各一次、沒有寫死網址、沒有註解、都有不要回覆與組織信箱"
else
  bad "信件範本有問題：${TPL_BAD:-找不到三份範本}"
fi

# ui.js 裡不准有重複的 id。
# 2026-09-01：忘記密碼那格本來也叫 id="fe"，跟設定頁的「英文名」撞名。
# 那兩頁互斥、永遠不會同時出現在 DOM 裡，所以**當下沒有壞** ——
# 這種 bug 的代價全部在未來：有人把 getElementById("fe") 複製到別的地方、
# 或有人讓兩頁同時出現，就會安靜地讀到另一格的值。
# 真的咬到人的是反向驗證：破壞 id="fe" 的時候，改動落在兩處，
# 於是「哪一條測試該變紅」變得說不清楚。重複的 id 會讓驗證本身失去解析度。
DUP_IDS=""
for f in passport/src/ui.js app/src/ui.js; do
  d=$(grep -o 'id="[a-zA-Z0-9_-]*"' "$f" | sort | uniq -d)
  [ -n "$d" ] && DUP_IDS="$DUP_IDS $(basename "$(dirname "$(dirname "$f")")")/$(echo "$d" | tr '\n' ' ')"
done
if [ -z "$DUP_IDS" ]; then
  ok "passport 與 app 的 ui.js 裡都沒有重複的 id"
else
  bad "ui.js 有重複的 id：$DUP_IDS"
fi

# 單元測試。node 不在的話**算失敗不算通過** —— 「沒跑到」跟「跑過而且過了」
# 在一支檢查腳本裡長得一模一樣，那正是最容易騙過自己的地方。
#
# **參數要寫成 test/*.test.mjs，不要寫成 test/。** 實測（node 24.17.0）：
# `node --test test/` 不會遞迴進目錄，它把目錄本身當成一支測試檔去執行，
# 然後 MODULE_NOT_FOUND —— 而那個失敗長得像「測試沒過」，不像「指令寫錯」。
if command -v node >/dev/null 2>&1; then
  if node --test test/*.test.mjs >/dev/null 2>&1; then
    ok "單元測試通過（node --test test/*.test.mjs）"
  else
    bad "單元測試沒過。跑 node --test test/*.test.mjs 看細節"
  fi
else
  bad "找不到 node，單元測試沒有跑到（這不是通過）"
fi

# prefers-reduced-motion 的涵蓋率。**這是無障礙需求不是視覺偏好**，所以由機器守門，
# 不只寫在 CSS 裡（使用者 2026-08-25 的裁定）。
# 2026-08-18 那次 .overprint.land 漏在 reduce 之外，是人工逐條比對才抓到的 ——
# 它只在集滿 33 格那一刻出現，平常測不到。這支讓那件事不可能再發生。
if command -v node >/dev/null 2>&1; then
  motion=$(node check-motion.mjs 2>&1)
  if [ $? -eq 0 ]; then
    ok "reduced-motion 涵蓋所有動畫（${motion}）"
  else
    bad "有動畫沒有被 prefers-reduced-motion 關掉："
    printf '%s\n' "$motion"
  fi
else
  bad "找不到 node，reduced-motion 檢查沒有跑到（這不是通過）"
fi

# check.sh 自己的陷阱：**變數名後面緊接非 ASCII 字元**（這個檔案裡就是全形括號）。
# bash 3.2（macOS 系統 bash）在 UTF-8 locale 下會把後面那個字的延續位元組併進
# 變數名，於是 `echo "（$e）"` 變成引用一個不存在的變數，在 set -u 之下
# 直接中止整支腳本。2026-08-26 一天內踩到兩次：`（$motion）` 與 `（$b / $e）`。
# **兩次都只在守門真的 FAIL 的那條路徑上才會爆**，正常全綠時完全看不出來 ——
# 所以它躲得過每一次「跑一下 check.sh 看有沒有過」。修法是加大括號：${e}。
#
# 用 node 不用 grep：BSD 與 GNU 的 grep 對非 ASCII 字元類的支援不一致，
# 而 JS 的 /[^\x00-\x7F]/ 定義明確。控制端第一版用 grep 寫，pattern 還寫成
# 「變數後面接**左**括號」—— 真正的 bug 是右括號，那條守門對合成的違規行
# 完全抓不到。這一條是「必須不存在」型（README 第 10 項的安全方向）。
#
# 掃描前會剝掉 shell 的整行註解（`^\s*#`）：這一整段註解為了說明問題，
# 免不了要寫出違規的字面，不剝的話這條守門會抓到自己然後永遠 FAIL。
# **JS 那段裡面也不要寫違規字面** —— `//` 開頭的行不在剝除範圍內
# （剝的是 shell 註解），控制端 2026-08-26 就這樣讓它抓到自己一次。
# 2026-09-08：範圍從 check.sh 一支擴到**所有的 shell 腳本**。
# 那天寫 scripts/db/smoke.sh 時踩到一模一樣的坑（`$got）`），
# 而這條守門只看 check.sh，所以它沒有出聲。
# 守門只守自己，等於只擋得住已經被擋過的那一次。
SHELL_FILES=$(printf '%s\n' check.sh scripts/*.sh scripts/*/*.sh 2>/dev/null | while read -r f; do [ -f "$f" ] && printf '%s\n' "$f"; done)
if node -e '
  // 先剝掉 shell 的整行註解，理由見上面那段（註解不會執行）。
  const fs = require("fs");
  const bad = [];
  for (const f of process.argv.slice(1)) {
    const s = fs.readFileSync(f, "utf8")
      .split("\n").filter(l => !/^\s*#/.test(l)).join("\n");
    const m = s.match(/\$[A-Za-z_][A-Za-z0-9_]*[^\x00-\x7F]/g);
    if (m) bad.push(f + "：" + [...new Set(m)].join("  "));
  }
  if (bad.length) { console.log(bad.join("\n")); process.exit(1); }
' $SHELL_FILES 2>/dev/null; then
  ok "shell 腳本沒有變數名緊接非 ASCII 字元（掃了 $(printf '%s\n' $SHELL_FILES | wc -l | tr -d ' ') 支）"
else
  bad "shell 腳本裡有變數名緊接非 ASCII 字元，FAIL 路徑上會 unbound variable："
  node -e '
    const fs = require("fs");
    for (const f of process.argv.slice(1)) {
      fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => {
        if (/^\s*#/.test(l)) return;
        if (/\$[A-Za-z_][A-Za-z0-9_]*[^\x00-\x7F]/.test(l)) console.log(`  ${f}:${i+1}: ${l.trim()}`);
      });
    }
  ' $SHELL_FILES
fi

# 前端往 profiles 寫的每一欄，都必須是資料庫真的發了權限的那幾欄
#
# 2026-08-31 出過事：遷移 A 照規格 §3-1 那行範例發欄位層級權限，漏了 team，
# 而 data.js 有三處會把 team 寫進同一句 update。Postgres 要求 UPDATE 的 SET 清單裡
# **每一欄**都要有權限，缺一欄整句被拒 —— 所以「護照資料頁存檔」「清除這本護照」
# 「匯入還原」三條路**整條**都壞掉，不是只有 team 那一格存不了。
#
# 為什麼既有的驗收沒抓到：遷移 A 的驗收比對的是「規格那行範例列了哪幾欄」，
# 不是「前端實際會寫哪幾欄」。斷言寫的是「A 等於 B」，想守的是「A 是對的」
# —— README 第 12 項那個形狀，只是這次發生在 SQL 與 JS 的接縫上。
# §8-3 的 API 實測也如實通過了，因為那一句只寫 name_zh，剛好是有權限的那一欄：
# 量了，但量的是最容易過的那個案例。
#
# 清單寫死在這裡，改資料庫的 grant 就要同時改這一行。那是刻意的摩擦，
# 跟 ESTAMP_PALETTE 同一個做法：例外一次只開一個洞，不是開一扇門。
# 2026-09-08：批 2 與團隊頁多了五欄（學員的 school / grade / newsletter_opt_in，
# 幹部的 public_profile / public_title）。
# **newsletter_opt_in_at 與 public_approved 不在裡面，那是刻意的**：
# 前者是同意的時間戳（由 trigger 蓋，讓客戶端填等於沒有證據），
# 後者是 Co-President 那把鑰匙（本人改得動的話兩把鑰匙就變成一把）。
PROFILE_WRITABLE="avatar grade name_en name_zh newsletter_opt_in public_profile public_title school team tz"

# 先守住這張清單自己。有人看到下面那條紅了，最省事的「修法」是把欄位加進清單 ——
# 如果加進來的是 role，那就等於用一行 shell 撤掉整份規格 §3-1 那個洞的解法。
# updated_at 同理：它由資料庫的 trigger 蓋，前端寫得動就等於時間看板的
# 「上次更新」由客戶端說了算。這兩個名字出現在清單裡一律 FAIL。
listbad=0
for c in $PROFILE_WRITABLE; do
  # role / updated_at 的理由見上面。
  # public_approved：本人改得動的話，兩把鑰匙就變成一把，
  #   而 CLAUDE.md 的紅線「未成年一律不放」正是靠另外那一把擋的。
  # newsletter_opt_in_at：同意的時間由客戶端填就不是證據了。
  if [ "$c" = "role" ] || [ "$c" = "updated_at" ] || \
     [ "$c" = "public_approved" ] || [ "$c" = "newsletter_opt_in_at" ]; then
    bad "PROFILE_WRITABLE 裡出現 ${c}，那一欄不該由前端寫"
    listbad=1
  fi
done
[ "$listbad" = "0" ] && ok "PROFILE_WRITABLE 清單本身沒有那四個不該由前端寫的欄位"

# 寫入點的**數量**也要對得上。沒有這一條的話，守門的掃描範圍會安靜地縮小：
# 抽取用的 regex 認得的是 `.from("profiles") … .update({`，哪天有人改用
# .upsert()、把物件拆成變數再傳、或多開一條寫入路徑，這裡就會少抓到幾個寫入點，
# 而少抓到的部分完全不會有聲音 —— 剩下的幾個仍然全在清單裡，照樣綠燈。
# 2026-08-31 反向驗證時實測到這件事：故意改掉三個寫入點，守門還是全過。
# 所以數量寫死，增減寫入路徑就要回來改這一行（跟 ESTAMP_PALETTE 同一個做法）。
# 2026-09-08：**掃描範圍原本只有 passport/src/data.js。**
# 批 2 在 app/src/main.js 加了兩條寫進 profiles 的路徑（補完資料、團隊頁的勾），
# 而這條守門完全沒有看到它們 —— 守門的範圍安靜地縮小了，
# 這正是它自己下面那段註解在講的那種失敗。
# 每個檔案各自寫死寫入點的數量，理由同下。
# 2026-09-11：settings/src/main.js 從 3 個寫入點變成 4 個 —— C1 加了校友
# 那一條路（只寫 name_zh / name_en，不碰 school / grade）。刻意的摩擦，
# 改動寫入路徑的人要回來改這一行，理由見上面。
# 2026-11-08：settings 從 4 變 5，時區選擇從看板搬過來（只寫 tz 那一句）。
# 2027-02-07：settings/src/main.js 從 5 個變 6 個 —— 幹部傳大頭照那一句多記 public_profile（公開的勾拿掉了，放了大頭照就是願意）。
PROFILE_WRITE_FILES="passport/src/data.js:4 app/src/main.js:1 settings/src/main.js:6"

profileCols=$(node -e '
  const fs = require("fs");
  const want = process.argv.slice(1);
  const cols = new Set();
  const problems = [];
  for (const spec of want) {
    const [file, n] = spec.split(":");
    const raw = fs.readFileSync(file, "utf8");
    const src = raw.split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
    // ⚠ **先確認每一個寫入點都用字面物件。**
    // `.update(patch)` 這種寫法下面那條比對式看不懂，會靜靜地跳過 ——
    // 守門變成「看不到就等於沒問題」，那是最糟的一種通過。
    // 看不懂就大聲說看不懂，不要假裝檢查過了。
    const opaque = (src.match(/\.from\("profiles"\)[\s\S]{0,80}?\.(?:update|upsert)\(\s*[^{\s]/g) || []);
    if (opaque.length) problems.push(`${file} 有 ${opaque.length} 個寫入點不是字面物件（例如 .update(patch)），這條守門讀不到它寫了哪幾欄。請改成 .update({ ... })`);
    const re = /\.from\("profiles"\)[\s\S]{0,80}?\.(?:update|upsert)\(\{([\s\S]*?)\}\)/g;
    let m, sites = 0;
    while ((m = re.exec(src))) {
      sites++;
      // ⚠ 也要認得**簡寫屬性**（`{ school, grade }`）。
      // 2026-09-08：原本的比對式只認 `key:`，於是 app/src/main.js 那句
      // update({ name_zh: name, school, grade, ... }) 裡的 school 與 grade
      // 完全沒有被看到 —— 守門綠燈，而那兩欄沒有在允許清單裡也沒有人會知道。
      //
      // 改成把物件依逗號拆開，每一段取冒號**前面**那一截當鍵；
      // 沒有冒號的那一段整段就是鍵（那就是簡寫）。
      // 這幾個物件都是平的（沒有巢狀、沒有含逗號的字串），所以拆逗號夠用；
      // 哪天不是了，這裡會漏抓 —— 所以下面那個「寫入點數量」的檢查不能拿掉，
      // 它是這個假設失效時唯一會出聲的地方。
      for (const part of m[1].split(",")) {
        const key = (part.includes(":") ? part.slice(0, part.indexOf(":")) : part).trim();
        if (/^[a-z_][a-z0-9_]*$/.test(key)) cols.add(key);
      }
    }
    if (sites !== Number(n)) problems.push(`${file} 的寫入點有 ${sites} 個，check.sh 說應該有 ${n} 個`);
  }
  if (problems.length) { console.log(problems.join("；")); process.exit(1); }
  console.log([...cols].sort().join(" "));
' $PROFILE_WRITE_FILES 2>&1)
if [ $? -ne 0 ]; then
  bad "抽不出前端寫進 profiles 的欄位：${profileCols}"
else
  extra=""
  for c in $profileCols; do
    case " $PROFILE_WRITABLE " in *" $c "*) ;; *) extra="$extra $c" ;; esac
  done
  if [ -n "$extra" ]; then
    bad "前端會寫 profiles 的這些欄位，但它們不在 PROFILE_WRITABLE 裡：${extra}"
    say "     資料庫沒發權限的話，整句 update 都會被拒，不是只有那一欄存不了。"
  else
    ok "前端寫進 profiles 的欄位（${profileCols}）都在允許清單裡"
  fi
fi

# 前端往 alumni_stories 寫的每一欄，都必須是資料庫真的發了權限的那幾欄
# （2026-09-11，「我的故事」，跟上面 profiles 那條同一套道理）。
#
# 這張表是**兩條寫入路**，不是一條：insert（本人第一次填，含 id）跟
# update（本人改自己那一列，不含 id）。id 只有 INSERT 權限、沒有 UPDATE 權限——
# 這正是為什麼 settings/src/main.js 不准對這張表用 .upsert()（upsert 展開後
# id 會被塞進 UPDATE 的 SET 清單，整句被拒，見 scripts/check-upsert.mjs 那條）。
# 所以下面的比對式要同時認得 insert 跟 update 兩種呼叫，兩條路各算一個寫入點。
#
# story_approved / approved_at 不在清單裡：那是 Co-President 的鑰匙，
# 本人改得動的話兩把鑰匙就變成一把。updated_at 不在清單裡：由資料庫的 trigger 蓋。
STORY_WRITABLE="bt_role bt_team city country country_en county display_name id note note_en place public_story quote quote_en school school_en"

listbad=0
for c in $STORY_WRITABLE; do
  if [ "$c" = "story_approved" ] || [ "$c" = "approved_at" ] || [ "$c" = "updated_at" ]; then
    bad "STORY_WRITABLE 裡出現 ${c}，那一欄不該由前端寫"
    listbad=1
  fi
done
[ "$listbad" = "0" ] && ok "STORY_WRITABLE 清單本身沒有那三個不該由前端寫的欄位"

# 寫入點的數量也要對得上，理由同上面 PROFILE_WRITE_FILES 那一段：
# 少抓到的寫入點不會有聲音，剩下的幾個仍然全在清單裡，照樣綠燈。
# settings/src/main.js 現在有兩個字面物件的寫入點：insert 一個、update 一個。
STORY_WRITE_FILES="settings/src/main.js:2"

storyCols=$(node -e '
  const fs = require("fs");
  const want = process.argv.slice(1);
  const cols = new Set();
  const problems = [];
  for (const spec of want) {
    const [file, n] = spec.split(":");
    const raw = fs.readFileSync(file, "utf8");
    const src = raw.split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
    // ⚠ 跟上面 profiles 那段一樣：看不懂就大聲說看不懂，不要假裝檢查過了。
    const opaque = (src.match(/\.from\("alumni_stories"\)[\s\S]{0,80}?\.(?:insert|update|upsert)\(\s*[^{\s]/g) || []);
    if (opaque.length) problems.push(`${file} 有 ${opaque.length} 個寫入點不是字面物件（例如 .update(patch)），這條守門讀不到它寫了哪幾欄。請改成 .insert({ ... }) / .update({ ... })`);
    const re = /\.from\("alumni_stories"\)[\s\S]{0,80}?\.(?:insert|update|upsert)\(\{([\s\S]*?)\}\)/g;
    let m, sites = 0;
    while ((m = re.exec(src))) {
      sites++;
      // 也要認得簡寫屬性（`{ school, grade }`），理由同上面 profiles 那段。
      for (const part of m[1].split(",")) {
        const key = (part.includes(":") ? part.slice(0, part.indexOf(":")) : part).trim();
        if (/^[a-z_][a-z0-9_]*$/.test(key)) cols.add(key);
      }
    }
    if (sites !== Number(n)) problems.push(`${file} 的寫入點有 ${sites} 個，check.sh 說應該有 ${n} 個`);
  }
  if (problems.length) { console.log(problems.join("；")); process.exit(1); }
  console.log([...cols].sort().join(" "));
' $STORY_WRITE_FILES 2>&1)
if [ $? -ne 0 ]; then
  bad "抽不出前端寫進 alumni_stories 的欄位：${storyCols}"
else
  extra=""
  for c in $storyCols; do
    case " $STORY_WRITABLE " in *" $c "*) ;; *) extra="$extra $c" ;; esac
  done
  if [ -n "$extra" ]; then
    bad "前端會寫 alumni_stories 的這些欄位，但它們不在 STORY_WRITABLE 裡：${extra}"
    say "     資料庫沒發權限的話，整句 insert/update 都會被拒，不是只有那一欄存不了。"
  else
    ok "前端寫進 alumni_stories 的欄位（${storyCols}）都在允許清單裡"
  fi
fi

# ── 時間看板：某一週的例外——availability_week / availability_week_mark 的
# 欄位對帳（2026-09-12）──
#
# 這兩張表除了主鍵沒有別的欄位（見 2026-09-20-availability-week.sql 檔頭：
# 「改時間」是刪舊插新，不是 update；這兩張表刻意沒有 update 政策，
# 也完全不發 update 授權）。上面 PROFILE_WRITABLE / STORY_WRITABLE 那兩段守的
# 方向是「清單裡不准出現不該讓前端寫的欄位」（role、updated_at 那種）；
# 這兩張表沒有那種欄位可防，但要照同樣的精神寫：**清單裡不准出現主鍵以外的
# 名字**——以後這兩張表真的加了非主鍵欄位，那個新名字要先經過這裡的人工確認
# 才能放進清單，不能悄悄混進來就綠燈。
AVAIL_WEEK_PK="minute user_id week_start weekday"
AVAIL_WEEK_WRITABLE="minute user_id week_start weekday"
AVAIL_MARK_PK="user_id week_start"
AVAIL_MARK_WRITABLE="user_id week_start"

listbad=0
for c in $AVAIL_WEEK_WRITABLE; do
  case " $AVAIL_WEEK_PK " in *" $c "*) ;; *)
    bad "AVAIL_WEEK_WRITABLE 裡出現 ${c}，不是主鍵欄位——這張表目前不該有別的可寫欄位"
    listbad=1 ;;
  esac
done
[ "$listbad" = "0" ] && ok "AVAIL_WEEK_WRITABLE 清單本身沒有主鍵以外的欄位"

listbad=0
for c in $AVAIL_MARK_WRITABLE; do
  case " $AVAIL_MARK_PK " in *" $c "*) ;; *)
    bad "AVAIL_MARK_WRITABLE 裡出現 ${c}，不是主鍵欄位——這張表目前不該有別的可寫欄位"
    listbad=1 ;;
  esac
done
[ "$listbad" = "0" ] && ok "AVAIL_MARK_WRITABLE 清單本身沒有主鍵以外的欄位"

# 寫入點數量寫死，理由同 PROFILE_WRITE_FILES：少抓到的寫入點不會有聲音，
# 剩下的幾個仍然全在清單裡，照樣綠燈。改動寫入路徑的人要回來改這一行。
#
# availability_week 目前只有一處：saveWeek() 差集寫法裡新增那段
# （.from("availability_week").insert(rows)）。delete 不算寫入點——
# 它不寫欄位值，只用 .eq()/.in() 選列，跟 PROFILE_WRITE_FILES 同一個算法。
#
# ⚠ 這個寫入點不是字面物件（.insert(rows)，rows 是變數），跟 profiles /
# alumni_stories 那兩段直接寫字面物件的形狀不一樣。下面的抽取式如果找到的是
# 變數名，會往回找離這個呼叫最近的一句 `const 那個變數 = ... return {...}`
# 來解析——物件的形狀就寫在旁邊幾行，不是從外面傳進來的黑盒子，所以這裡選擇
# 解析它，不是照 profiles 那段「看不懂就報 problems」的做法直接放棄
# （真的解析不到才會報 problems，見下面）。
AVAIL_WEEK_WRITE_FILES="availability/src/data.js:1"

# availability_week_mark 目前也只有一處：saveWeek() 裡「標記這一週被動過」
# 那句字面物件 insert（.insert({ user_id, week_start })）。
AVAIL_MARK_WRITE_FILES="availability/src/data.js:1"

availWeekCols=$(node -e '
  const fs = require("fs");
  const want = process.argv.slice(1);
  const cols = new Set();
  const problems = [];
  for (const spec of want) {
    const [file, n] = spec.split(":");
    const raw = fs.readFileSync(file, "utf8");
    const src = raw.split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
    const re = /\.from\("availability_week"\)[\s\S]{0,80}?\.(?:insert|update|upsert)\(\s*([^)]*?)\s*\)/g;
    let m, sites = 0;
    while ((m = re.exec(src))) {
      sites++;
      let body = m[1];
      if (body.startsWith("{")) {
        body = body.slice(1, body.lastIndexOf("}"));
      } else {
        // 不是字面物件：往回找離這裡最近的一句 `const 變數 = ... return {...}`。
        const ident = body.trim();
        const prefix = src.slice(0, m.index);
        const defRe = new RegExp("const\\s+" + ident + "\\s*=[\\s\\S]{0,400}?return\\s*\\{([\\s\\S]*?)\\}\\s*;", "g");
        let dm, last = null;
        while ((dm = defRe.exec(prefix))) last = dm;
        if (!last) {
          problems.push(`${file} 的寫入點用變數 ${ident}，找不到它怎麼定義的（return { ... }），這條守門讀不到它寫了哪幾欄`);
          continue;
        }
        body = last[1];
      }
      for (const part of body.split(",")) {
        const key = (part.includes(":") ? part.slice(0, part.indexOf(":")) : part).trim();
        if (/^[a-z_][a-z0-9_]*$/.test(key)) cols.add(key);
      }
    }
    if (sites !== Number(n)) problems.push(`${file} 對 availability_week 的寫入點有 ${sites} 個，check.sh 說應該有 ${n} 個`);
  }
  if (problems.length) { console.log(problems.join("；")); process.exit(1); }
  console.log([...cols].sort().join(" "));
' $AVAIL_WEEK_WRITE_FILES 2>&1)
if [ $? -ne 0 ]; then
  bad "抽不出前端寫進 availability_week 的欄位：${availWeekCols}"
else
  extra=""
  for c in $availWeekCols; do
    case " $AVAIL_WEEK_WRITABLE " in *" $c "*) ;; *) extra="$extra $c" ;; esac
  done
  if [ -n "$extra" ]; then
    bad "前端會寫 availability_week 的這些欄位，但它們不在 AVAIL_WEEK_WRITABLE 裡：${extra}"
    say "     這張表沒有 update 授權，欄位對不上的話整句 insert 都會被拒，不是只有那一欄存不了。"
  else
    ok "前端寫進 availability_week 的欄位（${availWeekCols}）都在允許清單裡"
  fi
fi

availMarkCols=$(node -e '
  const fs = require("fs");
  const want = process.argv.slice(1);
  const cols = new Set();
  const problems = [];
  for (const spec of want) {
    const [file, n] = spec.split(":");
    const raw = fs.readFileSync(file, "utf8");
    const src = raw.split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n");
    const re = /\.from\("availability_week_mark"\)[\s\S]{0,80}?\.(?:insert|update|upsert)\(\s*([^)]*?)\s*\)/g;
    let m, sites = 0;
    while ((m = re.exec(src))) {
      sites++;
      let body = m[1];
      if (body.startsWith("{")) {
        body = body.slice(1, body.lastIndexOf("}"));
      } else {
        const ident = body.trim();
        const prefix = src.slice(0, m.index);
        const defRe = new RegExp("const\\s+" + ident + "\\s*=[\\s\\S]{0,400}?return\\s*\\{([\\s\\S]*?)\\}\\s*;", "g");
        let dm, last = null;
        while ((dm = defRe.exec(prefix))) last = dm;
        if (!last) {
          problems.push(`${file} 的寫入點用變數 ${ident}，找不到它怎麼定義的（return { ... }），這條守門讀不到它寫了哪幾欄`);
          continue;
        }
        body = last[1];
      }
      for (const part of body.split(",")) {
        const key = (part.includes(":") ? part.slice(0, part.indexOf(":")) : part).trim();
        if (/^[a-z_][a-z0-9_]*$/.test(key)) cols.add(key);
      }
    }
    if (sites !== Number(n)) problems.push(`${file} 對 availability_week_mark 的寫入點有 ${sites} 個，check.sh 說應該有 ${n} 個`);
  }
  if (problems.length) { console.log(problems.join("；")); process.exit(1); }
  console.log([...cols].sort().join(" "));
' $AVAIL_MARK_WRITE_FILES 2>&1)
if [ $? -ne 0 ]; then
  bad "抽不出前端寫進 availability_week_mark 的欄位：${availMarkCols}"
else
  extra=""
  for c in $availMarkCols; do
    case " $AVAIL_MARK_WRITABLE " in *" $c "*) ;; *) extra="$extra $c" ;; esac
  done
  if [ -n "$extra" ]; then
    bad "前端會寫 availability_week_mark 的這些欄位，但它們不在 AVAIL_MARK_WRITABLE 裡：${extra}"
    say "     這張表沒有 update 授權，欄位對不上的話整句 insert 都會被拒，不是只有那一欄存不了。"
  else
    ok "前端寫進 availability_week_mark 的欄位（${availMarkCols}）都在允許清單裡"
  fi
fi

# ── scripts/db/smoke.sh 的遷移檔清單要跟得上目錄（總審查 I4，2026-09-11）──
#
# 這批已經被它咬過一次：smoke.sh 的 for 迴圈清單是寫死的一串，
# 停在 2026-09-16-mail-templates.sql，後來新增的三支（2026-09-17 到 19）
# 一開始完全沒被跑到，腳本照樣印出「全部通過」——這正是這個 repo 最常見的
# 失敗形狀：守門的範圍比現實窄，而少守的那一塊沒有人會發現。
#
# 「記得補清單」不是防法，寫在檔案裡的教訓只有讀到那一份的人會看到。
# 這裡改成自動比對：少了任何一支就紅。
#
# ⚠ **不是比對全部遷移檔。** smoke.sh 用手刻的最小結構模擬 2026-09-08 之前
# 的「既有結構」（護照、profiles 那幾張表），2026-09-08 之前的遷移檔本來就
# 不在它的 for 迴圈裡，那是設計，不是漏掉。所以只比對「smoke.sh 清單裡最早
# 那一支」（含）以後的遷移檔——比那更早的，用日期字串排序天生排得出來
# （檔名開頭就是 YYYY-MM-DD）。
smokeMissing=$(node -e '
  const fs = require("fs");
  const files = fs.readdirSync("supabase/migrations").filter(f => f.endsWith(".sql")).sort();
  const smoke = fs.readFileSync("scripts/db/smoke.sh", "utf8");
  const listed = new Set(
    [...smoke.matchAll(/supabase\/migrations\/([A-Za-z0-9_.-]+\.sql)/g)].map(m => m[1]));
  if (!listed.size) { console.log("__EMPTY__"); process.exit(0); }
  const earliest = [...listed].sort()[0];
  const missing = files.filter(f => f >= earliest && !listed.has(f));
  console.log(missing.join(" "));
' 2>&1)
if [ "$smokeMissing" = "__EMPTY__" ]; then
  bad "scripts/db/smoke.sh 裡完全抓不到任何 supabase/migrations/*.sql 的檔名，這條守門自己壞了"
elif [ -n "$smokeMissing" ]; then
  bad "scripts/db/smoke.sh 的遷移檔清單漏了：${smokeMissing}（在本機跑一次全部遷移檔會跑不到它們）"
else
  ok "scripts/db/smoke.sh 的遷移檔清單跟 supabase/migrations/ 目錄對得上"
fi

# 給維護者看的註解，不可以變成頁面上看得到的字
#
# 2026-09-01 出過事：首頁那段長註解在編輯時被提早關閉（結束標記移到了中間），
# 後半段整個跑到頁面上 —— 上面印著「下面每一句的出處：…使用者自己寫的句子，
# 不是我編的」。而那一頁正要拿給 Google 的 OAuth 審查員看。
#
# **當時我做過一次檢查，而它通過了**：數註解的開頭與結尾各出現幾次，兩邊都是 2。
# 分隔符是平衡的，錯的是「哪些字被關在裡面」—— 那個檢查數的東西跟它想守的東西
# 不是同一件事（README 第 12 項）。所以這一條不數分隔符，
# **直接把註解剝掉、看剩下的字裡有沒有維護者才會寫的詞。**
#
# 詞的清單寫死在下面的 node 腳本裡，不經過 shell 變數 —— 第一版用環境變數傳，
# 忘了 export，node 讀到 undefined 當場丟例外，而那個例外訊息被當成「外洩內容」
# 報成紅燈。**抽取失敗與真的有外洩是兩件事，下面分開報。**
#
# 清單不求完整，求的是「內部筆記外洩」這件事至少有一個東西在看。
leakOut=$(node -e '
  const fs = require("fs");
  // 廣度：維護者才會寫的詞，出現在可見文字裡就是外洩。這一層是啟發式的，
  // 抓得到多數情況，但抓不到「剛好沒用到這些詞」的註解 —— 所以還有下面那一層。
  const WORDS = ["check.sh", "README", "TODO", "FIXME", "規格 §", "反向驗證", "守門"];

  // 精確：每一頁各釘一組句子。**負向那句取自該頁註解的內部、正向那句取自本文。**
  // 這一組同時擋住兩種壞法：
  //   註解提早關閉 → 註解裡的句子變成可見 → 負向那條紅
  //   註解忘了關   → 後面的本文被吞掉      → 正向那條紅
  // 第一版只有 WORDS，實測時「隱私頁的註解提早關閉」照樣全過，
  // 因為那段註解剛好沒用到清單裡的任何一個詞。
  // 改了這些句子就要回來改這裡 —— 刻意的摩擦，跟 ESTAMP_PALETTE 同一個做法。
  // ⚠ 兩組錨點的**位置**跟內容一樣重要，第一版就是位置挑錯而漏抓（2026-09-01 實測）：
  //
  //   mustHide 要取**註解的最後一句**。取中間那句的話，破壞點在它後面時
  //   它仍然被關在註解裡 —— 隱私頁那次就是這樣漏掉的。
  //   取最後一句，任何位置的提早關閉都會把它漏出來。
  //
  //   mustShow 要**橫跨頁首、本文、頁尾**。只取本文一句的話，
  //   註解忘了關而吞掉整個 head 與 header 時，本文那句還在 —— 首頁那次就是這樣漏掉的。
  //   三個區域各釘一句，任何一段被吞掉都會少一個。
  const ANCHORS = {
    "index.html": {
      // 2026-09-02 換成定稿文案。這幾句是那一頁存在的理由，少一句就是文案被吃掉了。
      // 2026-11-21：大標題換成信念那一句（Paul 給的定稿），原本那一句搬到 /programs/ 當標題。
      mustShow: ["登入 / Sign in", "我們相信，人人都有選擇自己教育的權利。",
                 "We believe that everyone has the right to choose their own education.",
                 "我們持續在找願意一起做這件事的個人、企業與學校。",
                 "隱私政策 / Privacy Policy",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["之後要改文案", "scripts/check-photos.mjs", "要改先問 Co-President"]
    },
    // 2026-09-07 新增的四個對外內容頁。四頁共用同一個外殼，
    // 所以 mustHide 取的是同一句（那段檔頭註解的最後一句）。
    "about/index.html": {
      mustShow: ["跳到主要內容", "我們相信，人人都有選擇自己教育的權利。", "我們在處理的是資訊落差。", "免費是刻意的", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["維護者要講的話寫在 README"]
    },
// programs/ 2026-11-22 拆掉了，只剩轉址到 /year/（跟 join/ 同一個做法）。四個計畫的字在 /team/，辦過的活動在 /year/。
    "programs/index.html": {
      mustShow: ["這一頁搬家了。", "This page has moved."],
      mustHide: ["漏一個的表現是「有時候會跳到別頁」"]
    },
    // /year/ 這一年（2026-11-22）。時間軸是 JavaScript 畫的，錨點取靜態的那幾句。
    "year/index.html": {
      mustShow: ["跳到主要內容", "活動與計畫。", "這一屆的行程還在排。", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["維護者要講的話寫在 README"]
    },
    "team/index.html": {
      mustShow: ["跳到主要內容", "探索營 College Bootcamp", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["維護者要講的話寫在 README"]
    },
    // 2026-11-01 活動頁。本文是 JavaScript 畫的（public_events()），錨點只取靜態的那幾句。
    "events/index.html": {
      mustShow: ["跳到主要內容", "探索營、說明會、校友之夜。", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["check.sh 守著金鑰不准寫在別的地方"]
    },
    // /apply/ 是批 3 加的對外頁。它的本文是 JavaScript 畫的，
    // 所以錨點只能取靜態的那幾句（標題、頁首、頁尾）——
    // 那也正好夠：註解吞掉任何一段，這三句一定會少一句。
    "apply/index.html": {
      mustShow: ["跳到主要內容", "現正開放", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["維護者要講的話寫在 README"]
    },
    "resources/index.html": {
      mustShow: ["跳到主要內容", "我們整理過的東西", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["維護者要講的話寫在 README"]
    },
    // impact/ 2026-11-20 併進過 /about/，2026-11-22 Paul 要 /about/ 瘦身，數字與五年搬回這一頁（當時那一版原樣還原）。
    "impact/index.html": {
      mustShow: ["跳到主要內容", "五年，這些是真的發生過的事。", "這些數字怎麼來的", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["維護者要講的話寫在 README"]
    },
    "partner/index.html": {
      mustShow: ["跳到主要內容", "加入我們。", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["維護者要講的話寫在 README"]
    },
    // join/ 2026-09-08（批 1）收成只剩轉址，所以它沒有頁首也沒有頁尾。
    // 錨點改成那句看得見的「這一頁搬家了。」與轉址目標；
    // mustHide 取檔頭註解的最後一句（跟其他頁同一個做法：取最後一句，
    // 破壞點在它後面時才抓得到）。
    "join/index.html": {
      mustShow: ["這一頁搬家了。", "This page has moved."],
      mustHide: ["漏一個的表現是「有時候會跳錯地方」"]
    },
    // /alumni/ 是改版批 3 加的對外頁。mustShow 橫跨頁首、本文、頁尾；
    // mustHide 取檔頭那段註解的**最後一句** —— 取中間那句的話，
    // 破壞點在它後面時它仍然被關在註解裡（隱私頁 2026-09-01 就這樣漏掉過）。
    "alumni/index.html": {
      mustShow: ["跳到主要內容 / Skip to content", "他們從這裡出發。然後回來。",
                 "登入 / Sign in", "回 Beyond Taiwan 首頁",
                 "main@beyondtaiwannpo.com"],
      mustHide: ["取而代之的是一段 noscript 說明加上聯絡方式"]
    },
    // /history/ 歷史之路（2026-11-06）。本文是 JavaScript 畫的，靜態 HTML 裡只有標題、兩顆按鈕與 noscript 那一句。
    "history/index.html": {
      mustShow: ["跳到主要內容 / Skip to content", "歷史之路", "Our Road", "Play journey",
                 "這一頁要開 JavaScript 才看得到路。"],
      mustHide: ["左上一個回首頁的 logo 就夠。"]
    },
    // /stories/ 嘖嘖的互動頁（2026-11-16）。本文是 JavaScript 畫的，靜態 HTML 裡只有標題、贊助那顆、noscript 那一句。
    "stories/index.html": {
      mustShow: ["跳到主要內容 / Skip to content", "走一遍這一年", "Walk a student", "贊助這個計畫",
                 "這一頁要開 JavaScript 才走得了。"],
      mustHide: ["左上一個回首頁的 logo 就夠。"]
    },
    // /island/ BT 島（2026-11-16）。本文是 JavaScript 畫的，靜態 HTML 裡只有標題、工具列、清單的標題與 noscript 那一句。
    "island/index.html": {
      mustShow: ["跳到主要內容 / Skip to content", "BT 島", "BT Island", "每一座島在做的事。", "這一頁要開 JavaScript 才看得到島。"],
      mustHide: ["左上一個回首頁的 logo 就夠。"]
    },
    "privacy/index.html": {
      mustShow: ["最後更新 / Last updated", "僅限本人", "回 Beyond Taiwan 首頁"],
      mustHide: ["因為手機上會有人真的從頭讀到尾"]
    },
    // reset/ 的「可見文字」是 JavaScript 沒跑起來時的那一份 —— 這條守門不執行 JS，
    // 看到的就是靜態 HTML。那份 fallback 本來就該存在（見該檔的註解），
    // 所以拿它當錨點是對的：它不見了本身就是問題。
    "reset/index.html": {
      mustShow: ["重設密碼", "這一頁需要 JavaScript 才能運作", "回 Beyond Taiwan"],
      mustHide: ["而那正是這個 repo 反覆踩到的病根"]
    }
  };

  const files = process.argv.slice(1);
  let bad = [];
  for (const f of files) {
    if (!fs.existsSync(f)) { console.error("找不到檔案 " + f); process.exit(2); }
    const raw = fs.readFileSync(f, "utf8");

    // 第零層：註解的開頭與結尾必須一樣多。
    //
    // ⚠ **這一層與下面三層對付的是不同的壞法，缺一不可。**
    //   提早關閉 → 數量仍然平衡，靠下面的錨點抓。
    //   忘了關   → 數量不平衡，只有這一層抓得到。
    //
    // 2026-09-01 的教訓在這一條上繞了兩圈：先做了數量檢查、發現它抓不到提早關閉，
    // 於是「改成不數分隔符」—— 那是矯枉過正，把一個對別的壞法有效的檢查丟掉了。
    // 後來實測「忘了關」時三層全部漏抓才發現。
    //
    // 為什麼忘了關特別嚴重：HTML5 裡沒有結束標記的註解會一路吃到檔案結尾，
    // 瀏覽器上的症狀是**整頁空白**。而純文字的抽取看不到這件事 ——
    // 抽取用的 <[^>]+> 會從 <!-- 一路吃到下一個 >，等於把外洩的註解又藏起來，
    // 於是三層錨點全部通過。**抽取方式本身騙過了檢查。**
    const opens = (raw.match(/<!--/g) || []).length;
    const closes = (raw.match(/-->/g) || []).length;
    if (opens !== closes)
      bad.push("  " + f + " 的註解沒有成對：<!-- 有 " + opens + " 個、--> 有 " + closes +
               " 個。少一個結束標記，瀏覽器會把後面整份文件都吃掉。");

    let t = raw.replace(/<!--[\s\S]*?-->/g, "");
    t = t.replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
    // 大標題裡照意思分組的 <span class="nb">（2026-12-04）只管換行，不是字與字之間的空白：
    // 先原地拿掉，不然下面那一行會在一句話中間塞進空白，mustShow 的整句就比不到了。
    t = t.replace(/<span class="nb">([^<]*)<\/span>/g, "$1");
    t = t.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    for (const w of WORDS) if (t.includes(w)) bad.push("  " + f + " 的可見文字裡出現「" + w + "」");
    const a = ANCHORS[f];
    if (!a) { console.error("ANCHORS 裡沒有 " + f + " —— 加了新的對外頁面就要在這裡補一組"); process.exit(2); }
    for (const k of a.mustShow) if (!t.includes(k))
      bad.push("  " + f + " 的可見文字裡**找不到**「" + k + "」（那一段被吞掉了？註解忘了關？）");
    for (const k of a.mustHide) if (t.includes(k))
      bad.push("  " + f + " 的可見文字裡出現了註解裡的句子「" + k + "」（註解提早關閉？）");

    // 第三層：結構。註解**忘了關**的話，它會一路吞到下一個結束標記為止 ——
    // 吞掉的可能是 <head> 與樣式，而本文還在，於是上面兩層都看不出問題
    // （2026-09-01 實測：首頁那次就是這樣，吞噬區間剛好停在 header 裡的第二個註解，
    //   登入按鈕活了下來）。瀏覽器上的症狀是「整頁沒有樣式、logo 不見」，
    //   而純文字的檢查看不到樣式。所以這一層檢查的是「剝掉註解之後標籤還在不在」。
    const stripped = raw.replace(/<!--[\s\S]*?-->/g, "");
    // /history/ 的樣式在自己的 history.css，沒有 <style>；連了本機 .css 的頁面改看那一行。
    for (const tag of ["<title>", /href="\.\/[^"]+\.css"/.test(stripped) ? ".css\"" : "<style>", "shared/brand.css", "<img "])
      if (!stripped.includes(tag))
        bad.push("  " + f + " 剝掉註解之後找不到 " + tag + "（有註解忘了關，把它吞掉了？）");
  }
  if (bad.length) { console.log(bad.join("\n")); process.exit(1); }
' index.html about/index.html programs/index.html team/index.html events/index.html join/index.html impact/index.html partner/index.html apply/index.html resources/index.html alumni/index.html history/index.html stories/index.html island/index.html privacy/index.html reset/index.html 2>&1)
leakCode=$?
if [ $leakCode -eq 2 ] || [ $leakCode -gt 2 ]; then
  bad "檢查不出來：抽取頁面可見文字時失敗（不是外洩，是這條守門自己壞了）"
  printf '%s\n' "$leakOut"
elif [ $leakCode -eq 1 ]; then
  bad "維護者的註解跑到頁面上看得到的地方了："
  printf '%s\n' "$leakOut"
  say "     多半是某個註解被提早關閉。剝掉註解之後那些字還在，就代表它們沒被關住。"
else
  ok "對外的兩頁沒有把內部註解露出來"
fi

# 佔位文案不可以進到已經定稿的部署範圍
#
# 2026-08-22 出過事，記在 docs/superpowers/specs/2026-08-22-guide-page-and-slot-order-design.md：
# 說明頁三段文案留著佔位字，之後又做了三輪都沒再推，正式站對三十個幹部顯示那四個字。
# 沒有任何東西會提醒你 —— 它不會報錯、畫面也不會壞，只是內容是假的。
#
# 這是「必須不存在」型的守門，照本檔檔頭那段說明，這一型不受註解污染影響
# （註解裡出現只會讓它誤報 FAIL，那個方向是安全的），所以不需要錨定完整形式。
#
# 範圍在 2026-09-01 加入 index.html 與 privacy/。
#
# **那不是因為文案定稿了**（階段 7 還會整個重做首頁），是因為那兩頁現在是
# Google OAuth 審查會直接打開的東西 —— 上一版首頁整頁都是待補標記，
# 而 Google 的退件理由正是「Your home page does not explain the purpose of your app」。
# 換句話說：這條守門的對象從「別讓幹部看到假文案」變成
# 「別讓審查員看到我們還沒寫完」，兩者都值得守，而後者的失敗更貴。
#
# ⚠ 這是「必須不存在」型的守門，所以**上面這段說明裡不能寫出那個標記本身**，
#   不然它會抓到自己而變成常紅（同一個坑在連線字串那條守門上踩過一次）。
# 2026-09-07：補上 app 與 availability。它們一直不在範圍內，是新加的
# 「對外頁面不可以漏掉任何一份清單」那條後設守門抓出來的。
# app/ 特別重要 —— 它是**全站唯一一個沒登入的人也看得到的動態頁面**，
# 也是 Google OAuth 同意畫面指過去的地方，跟當初把 index.html 加進來是同一個理由。
placeholder_scope="index.html about programs year team events join impact partner apply feedback profile resources admin settings alumni history stories island privacy reset app availability passport/index.html passport/src passport/activities.json intern-passport/index.html intern-passport/src home/index.html home/src"
if grep -rIq '【待補文案】' ${placeholder_scope} 2>/dev/null; then
  bad "部署範圍裡還有佔位文案，會直接顯示給使用者（2026-08-22 出過事）"
  grep -rIn '【待補文案】' ${placeholder_scope}
else
  ok "passport/ 裡沒有佔位文案"
fi

# alumni 的航線動畫也要關在 reduce 判斷裡
#
# 跟首頁那條同一個道理，只是這一頁用的是瀏覽器內建的 element.animate()
# 而不是 GSAP。CSS 的檢查一樣看不到它，所以一樣守結構：
# 每一個 .animate( 都必須在 `if (!reduce) {` 那個區塊裡面。
alReduce=$(node -e '
  const fs = require("fs");
  const html = fs.readFileSync("alumni/index.html", "utf8");
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const bad = [];
  if (!code.includes(`matchMedia("(prefers-reduced-motion: reduce)")`))
    bad.push("找不到 prefers-reduced-motion 的判斷");
  const head = code.indexOf("if (!reduce) {");
  let from = -1, to = -1;
  if (head < 0) bad.push("找不到 if (!reduce) { 這個區塊");
  else {
    let i = code.indexOf("{", head), depth = 0; from = i;
    for (; i < code.length; i++) {
      if (code[i] === "{") depth++;
      else if (code[i] === "}") { depth--; if (depth === 0) { to = i; break; } }
    }
    if (to < 0) bad.push("if (!reduce) 的大括號沒有收尾");
  }
  for (const m of code.matchAll(/\.animate\(/g))
    if (!(from >= 0 && to > from && m.index > from && m.index < to))
      bad.push("有 .animate( 在 if (!reduce) 區塊外面（內嵌 script 第 " +
               (code.slice(0, m.index).split("\n").length) + " 行）");
  if (bad.length) { console.log("  " + bad.join("\n  ")); process.exit(1); }
' 2>&1)
if [ $? -eq 0 ]; then
  ok "alumni 的航線動畫關在 reduce 判斷裡"
else
  bad "alumni 有動畫沒有被 reduce 判斷關住："
  printf '%s\n' "$alReduce"
fi

# /history/ 的 GSAP：兩支都要有正確的 SRI，而且 gsap 只准出現在 scene.js 的 motion() 裡
#
# 跟首頁同一條規則，差別是程式在 ES module（history/src/scene.js）不是內嵌 script。
# motion() 不會被呼叫的條件在 main.js：開了減少動態效果、或 window.gsap 沒載到，兩種都退回直立時間軸。
hi_bad=""
grep -qF "integrity=\"${GSAP_CORE}\"" history/index.html || hi_bad="${hi_bad} gsap.min.js"
grep -qF "integrity=\"${GSAP_ST}\"" history/index.html   || hi_bad="${hi_bad} ScrollTrigger.min.js"
hi_tag=$(grep -c '^<script src="https://cdnjs.cloudflare.com' history/index.html)
hi_pre=$(grep -A2 'rel="preload" as="script"' history/index.html | grep -cF "integrity=\"${GSAP_CORE}\"")
hi_pre2=$(grep -A2 'rel="preload" as="script"' history/index.html | grep -cF "integrity=\"${GSAP_ST}\"")
# 2026-11-06 批 3：主程式要排在 GSAP 前面（先跑、先拿資料），GSAP 兩支加 defer。順序錯了主程式會等 GSAP 下載完才開始。
hi_order=$(grep -n '<script type="module" src="./src/main.js">\|<script src="https://cdnjs.cloudflare.com' history/index.html | head -1 | grep -c 'main.js')
hi_defer=$(grep -c '^<script src="https://cdnjs.cloudflare.com[^>]* defer' history/index.html)
if [ -n "$hi_bad" ]; then
  bad "history/index.html 的 cdnjs script 少了正確的 integrity：${hi_bad}"
elif [ "$hi_tag" != "2" ] || [ "$hi_pre" != "1" ] || [ "$hi_pre2" != "1" ]; then
  bad "history/index.html 的 cdnjs script 不是兩支、或 preload 的 integrity 跟 script 對不上（標籤 ${hi_tag} 支、preload ${hi_pre} 與 ${hi_pre2}）"
elif [ "$hi_order" != "1" ] || [ "$hi_defer" != "2" ]; then
  bad "history/index.html 的 main.js 要排在 GSAP 兩支前面，而且 GSAP 兩支都要 defer（順序 ${hi_order}、defer ${hi_defer}）"
else
  ok "history/index.html 的 GSAP 兩支都有正確的 integrity，preload 也對得上，main.js 排在前面且 GSAP 有 defer"
fi
hiMotion=$(node -e '
  const fs = require("fs");
  const code = fs.readFileSync("history/src/scene.js", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const bad = [];
  const head = code.indexOf("export function motion(");
  let from = -1, to = -1;
  if (head < 0) bad.push("找不到 export function motion(");
  else {
    // 參數是解構的 { wrap, stage, onProgress }，第一個大括號不是函式本體，要找簽名收尾的 ") {"
    let i = code.indexOf(") {", head) + 2, depth = 0; from = i;
    for (; i < code.length; i++) {
      if (code[i] === "{") depth++;
      else if (code[i] === "}") { depth--; if (depth === 0) { to = i; break; } }
    }
    if (to < 0) bad.push("motion() 的大括號沒有收尾");
  }
  for (const m of code.matchAll(/\b(gsap|ScrollTrigger)\b/g))
    if (!(from >= 0 && to > from && m.index > from && m.index < to))
      bad.push("motion() 外面用到了 " + m[1] + "（scene.js 第 " + code.slice(0, m.index).split("\n").length + " 行）");
  for (const f of ["history/src/main.js", "history/src/ui.js", "history/src/data.js", "history/src/strings.js", "history/src/airport.js", "history/src/plane.js"]) {
    const c = fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const m of c.matchAll(/\bgsap\.|\bScrollTrigger\./g)) bad.push(f + " 用到了 gsap（只准 scene.js 的 motion()）");
  }
  const main = fs.readFileSync("history/src/main.js", "utf8");
  if (!main.includes("matchMedia(\"(prefers-reduced-motion: reduce)\")")) bad.push("main.js 找不到 prefers-reduced-motion 的判斷");
  // 批 5：走 3D 的條件集中在 airport.js 的 pickMode（reduce、?motion=off、WebGL、gsap、Three 五樣都要有），main.js 只准問它。
  if (!/A\.pickMode\(\{ reduce, motionOff, webgl, gsap: /.test(main)) bad.push("main.js 找不到 A.pickMode({ reduce, motionOff, webgl, gsap, three }) 那一行判斷");
  if (!/import\("\.\/scene\.js"\)/.test(main)) bad.push("main.js 要動態 import scene.js（Three 載不到才接得住，頁面才不會白掉）");
  if (bad.length) { console.log("  " + bad.join("\n  ")); process.exit(1); }
' 2>&1)
if [ $? -eq 0 ]; then
  ok "/history/ 的動畫全部關在 scene.js 的 motion() 裡，reduce 或 gsap 沒載到就不呼叫"
else
  bad "/history/ 有動畫跑到 motion() 外面："
  printf '%s\n' "$hiMotion"
fi

# /history/ 的 Three.js（批 5，2026-11-06）：只從 cdnjs 載、importmap 帶 cdnjs 公布的 sha512、
# 只有 scene.js 與 plane.js 准 import three、沒有模型檔或圖檔。
# 升級 Three 就要同時換 history/index.html 的網址與雜湊、換這一行。雜湊的來源：
#   curl -s https://api.cdnjs.com/libraries/three.js/<版本>?fields=sri
THREE_SRI="sha512-zTnt1Hf43YVf2to5DC6GE6cPRSC/xgPJDf3PLQussTsaDak1uHdbnWtIYnOQiL40AIa2OZfFkayQXVdzL1/DqA=="
THREE_URL="https://cdnjs.cloudflare.com/ajax/libs/three.js/0.170.0/three.module.min.js"
hiThree=$(THREE_SRI="$THREE_SRI" THREE_URL="$THREE_URL" node -e '
  const fs = require("fs");
  const bad = [];
  const html = fs.readFileSync("history/index.html", "utf8");
  const maps = [...html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)];
  if (maps.length !== 1) bad.push("history/index.html 要有一個（而且只有一個）importmap，現在 " + maps.length + " 個");
  else {
    let map; try { map = JSON.parse(maps[0][1]); } catch (e) { bad.push("importmap 不是合法的 JSON：" + e.message); }
    if (map) {
      const urls = Object.values(map.imports || {});
      if (map.imports.three !== process.env.THREE_URL) bad.push("importmap 的 three 不是 " + process.env.THREE_URL + "（現在 " + map.imports.three + "）");
      for (const u of urls) if (!/^https:\/\/cdnjs\.cloudflare\.com\//.test(u)) bad.push("importmap 裡有不是 cdnjs 的網址：" + u);
      if (!map.integrity || map.integrity[map.imports.three] !== process.env.THREE_SRI) bad.push("importmap 的 integrity 少了、或跟 check.sh 的 THREE_SRI 不一樣");
    }
    const firstModule = html.search(/<script type="module"/), mapAt = html.indexOf("<script type=\"importmap\">");
    if (firstModule >= 0 && mapAt > firstModule) bad.push("importmap 要排在第一個 module script 前面，不然瀏覽器不認");
  }
  for (const f of fs.readdirSync("history/src")) {
    const c = fs.readFileSync("history/src/" + f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const uses = /from\s+["\x27]three["\x27]/.test(c) || /import\(\s*["\x27]three["\x27]/.test(c);
    if (uses && !["scene.js", "plane.js"].includes(f)) bad.push("history/src/" + f + " import 了 three（只准 scene.js 與 plane.js）");
    if (!uses && f === "scene.js") bad.push("scene.js 沒有從 importmap 的 three 載（應該 import * as THREE from \"three\"）");
  }
  const bin = fs.readdirSync("history", { recursive: true }).filter(f => /\.(glb|gltf|obj|fbx|png|jpg|jpeg|webp|bin|ktx2|hdr)$/i.test(String(f)));
  if (bin.length) bad.push("history/ 裡放了模型或圖檔（全部要用程式幾何）：" + bin.join("、"));
  const js = fs.readdirSync("history/src").reduce((n, f) => n + fs.statSync("history/src/" + f).size, 0);
  if (js > 250 * 1024) bad.push("history/src 的 JS 加起來 " + Math.round(js / 1024) + " KB，超過 250 KB（不含 Three）");
  if (bad.length) { console.log("  " + bad.join("\n  ")); process.exit(1); }
' 2>&1)
if [ $? -eq 0 ]; then
  ok "/history/ 的 Three 只從 cdnjs 載、importmap 帶正確的 integrity、只有 scene.js 與 plane.js import 它、沒有模型檔、JS 不含 Three 小於 250 KB"
else
  bad "/history/ 的 Three 載入方式不對："
  printf '%s\n' "$hiThree"
fi


# ════════ /stories/ 嘖嘖的互動頁（2026-11-16）════════
#
# 跟 /history/ 同一套三條：GSAP 帶 SRI、gsap 只准在殼的 motion() 裡、Three 只從 cdnjs 載且只有機場版那一支 import 它。
# 這一頁只載 gsap 核心（沒有捲動釘住，不用 ScrollTrigger），所以是一支不是兩支。
st_bad=""
grep -qF "integrity=\"${GSAP_CORE}\"" stories/index.html || st_bad="${st_bad} gsap.min.js"
st_tag=$(grep -c '^<script src="https://cdnjs.cloudflare.com' stories/index.html)
st_pre=$(grep -A2 'rel="preload" as="script"' stories/index.html | grep -cF "integrity=\"${GSAP_CORE}\"")
st_order=$(grep -n '<script type="module" src="./src/engine.js">\|<script src="https://cdnjs.cloudflare.com' stories/index.html | head -1 | grep -c 'engine.js')
st_defer=$(grep -c '^<script src="https://cdnjs.cloudflare.com[^>]* defer' stories/index.html)
if [ -n "$st_bad" ]; then
  bad "stories/index.html 的 cdnjs script 少了正確的 integrity：${st_bad}"
elif [ "$st_tag" != "1" ] || [ "$st_pre" != "1" ]; then
  bad "stories/index.html 的 cdnjs script 不是一支、或 preload 的 integrity 跟 script 對不上（標籤 ${st_tag} 支、preload ${st_pre}）"
elif [ "$st_order" != "1" ] || [ "$st_defer" != "1" ]; then
  bad "stories/index.html 的 engine.js 要排在 GSAP 前面，而且 GSAP 要 defer（順序 ${st_order}、defer ${st_defer}）"
else
  ok "stories/index.html 的 GSAP 有正確的 integrity，preload 也對得上，engine.js 排在前面且 GSAP 有 defer"
fi

# gsap 只准出現在 shell-lamp.js 與 shell-flight.js 各自的 motion() 裡；engine.js 只有在沒開減少動態效果、gsap 真的載到時才去載殼。
stMotion=$(node -e '
  const fs = require("fs");
  const strip = c => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const bad = [];
  for (const f of ["stories/src/shell-lamp.js", "stories/src/shell-island.js"]) {
    const code = strip(fs.readFileSync(f, "utf8"));
    const head = code.indexOf("function motion(");
    let from = -1, to = -1;
    if (head < 0) { bad.push(f + " 找不到 function motion("); continue; }
    let i = code.indexOf(") {", head) + 2, depth = 0; from = i;
    for (; i < code.length; i++) { if (code[i] === "{") depth++; else if (code[i] === "}") { depth--; if (depth === 0) { to = i; break; } } }
    if (to < 0) { bad.push(f + " motion() 的大括號沒有收尾"); continue; }
    for (const m of code.matchAll(/\bgsap\b/g)) {
      // 外面只准有「window.gsap 在不在」那一個判斷，不准有 gsap. 的呼叫。
      const call = /^gsap\./.test(code.slice(m.index, m.index + 5));
      if (call && !(m.index > from && m.index < to)) bad.push(f + " 在 motion() 外面呼叫了 gsap（第 " + code.slice(0, m.index).split("\n").length + " 行）");
    }
  }
  for (const f of fs.readdirSync("stories/src")) {
    if (f === "shell-lamp.js" || f === "shell-island.js") continue;
    const c = strip(fs.readFileSync("stories/src/" + f, "utf8"));
    if (/\bgsap\./.test(c)) bad.push("stories/src/" + f + " 用到了 gsap（只准殼的 motion()）");
  }
  const eng = fs.readFileSync("stories/src/engine.js", "utf8");
  if (!eng.includes("matchMedia(\"(prefers-reduced-motion: reduce)\")")) bad.push("engine.js 找不到 prefers-reduced-motion 的判斷");
  if (!/if \(reduce \|\| motionOff\) return null;/.test(eng)) bad.push("engine.js 的 loadShell 少了「減少動態效果或 ?motion=off 就不載殼」那一行");
  if (!/import\(file\)/.test(eng)) bad.push("engine.js 要動態 import 殼（殼或 Three 載不到才接得住）");
  if (bad.length) { console.log("  " + bad.join("\n  ")); process.exit(1); }
' 2>&1)
if [ $? -eq 0 ]; then
  ok "/stories/ 的動畫全部關在兩個殼的 motion() 裡，reduce 或 gsap 沒載到就不載殼"
else
  bad "/stories/ 有動畫跑到 motion() 外面："
  printf '%s\n' "$stMotion"
fi

# /stories/ 的 Three：importmap 跟 /history/ 同一個網址同一個雜湊、只有 shell-island.js import three、沒有模型或圖檔、JS 不含 Three 小於 250 KB。
stThree=$(THREE_SRI="$THREE_SRI" THREE_URL="$THREE_URL" node -e '
  const fs = require("fs");
  const bad = [];
  const html = fs.readFileSync("stories/index.html", "utf8");
  const maps = [...html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)];
  if (maps.length !== 1) bad.push("stories/index.html 要有一個（而且只有一個）importmap，現在 " + maps.length + " 個");
  else {
    let map; try { map = JSON.parse(maps[0][1]); } catch (e) { bad.push("importmap 不是合法的 JSON：" + e.message); }
    if (map) {
      if (map.imports.three !== process.env.THREE_URL) bad.push("importmap 的 three 不是 " + process.env.THREE_URL);
      for (const u of Object.values(map.imports || {})) if (!/^https:\/\/cdnjs\.cloudflare\.com\//.test(u)) bad.push("importmap 裡有不是 cdnjs 的網址：" + u);
      if (!map.integrity || map.integrity[map.imports.three] !== process.env.THREE_SRI) bad.push("importmap 的 integrity 少了、或跟 check.sh 的 THREE_SRI 不一樣");
    }
    const firstModule = html.search(/<script type="module"/), mapAt = html.indexOf("<script type=\"importmap\">");
    if (firstModule >= 0 && mapAt > firstModule) bad.push("importmap 要排在第一個 module script 前面");
  }
  for (const f of fs.readdirSync("stories/src")) {
    const c = fs.readFileSync("stories/src/" + f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const uses = /from\s+["\x27]three["\x27]/.test(c) || /import\(\s*["\x27]three["\x27]/.test(c);
    if (uses && f !== "shell-island.js") bad.push("stories/src/" + f + " import 了 three（只准 shell-island.js）");
    if (!uses && f === "shell-island.js") bad.push("shell-island.js 沒有從 importmap 的 three 載");
  }
  const bin = fs.readdirSync("stories", { recursive: true }).filter(f => /\.(glb|gltf|obj|fbx|bin|ktx2|hdr)$/i.test(String(f)));
  if (bin.length) bad.push("stories/ 裡放了模型檔（全部要用程式幾何）：" + bin.join("、"));
  const js = fs.readdirSync("stories/src").reduce((n, f) => n + fs.statSync("stories/src/" + f).size, 0);
  if (js > 250 * 1024) bad.push("stories/src 的 JS 加起來 " + Math.round(js / 1024) + " KB，超過 250 KB（不含 Three）");
  if (bad.length) { console.log("  " + bad.join("\n  ")); process.exit(1); }
' 2>&1)
if [ $? -eq 0 ]; then
  ok "/stories/ 的 Three 只從 cdnjs 載、importmap 帶正確的 integrity、只有 shell-island.js import 它、沒有模型檔、JS 不含 Three 小於 250 KB"
else
  bad "/stories/ 的 Three 載入方式不對："
  printf '%s\n' "$stThree"
fi


# ════════ /island/ BT 島（2026-11-16）════════
#
# 這一頁沒有 GSAP（每一幀的迴圈是 requestAnimationFrame，關在 shared/toy.js 的 motion() 裡，main.js 只在沒開減少動態效果時呼叫）。
# Three 跟 /history/ /stories/ 同一條：只從 cdnjs 載、importmap 帶正確的雜湊、只有 scene.js 與 shared/toy.js import、沒有模型檔、JS 小於 250 KB。
# 2026-11-17 引擎（圓角盒子、人、橋、鏡頭、motion()）抽到 shared/toy.js 給 /island/ 與 /history/ 共用；island/src/scene.js 只剩版面與牌子。
isMotion=$(node -e '
  const fs = require("fs");
  const strip = c => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const bad = [];
  // 2026-11-17 引擎抽到 shared/toy.js：每一幀的迴圈只在 toy.js 的 function motion( 裡；island/src 整個資料夾一個 requestAnimationFrame 都不准有。
  const code = strip(fs.readFileSync("shared/toy.js", "utf8"));
  const head = code.indexOf("function motion(");
  if (head < 0) bad.push("shared/toy.js 找不到 function motion(");
  else {
    let i = code.indexOf(") {", head) + 2, depth = 0; const from = i; let to = -1;
    for (; i < code.length; i++) { if (code[i] === "{") depth++; else if (code[i] === "}") { depth--; if (depth === 0) { to = i; break; } } }
    if (to < 0) bad.push("motion() 的大括號沒有收尾");
    for (const m of code.matchAll(/requestAnimationFrame\(/g)) if (!(m.index > from && m.index < to)) bad.push("shared/toy.js 在 motion() 外面用了 requestAnimationFrame（第 " + code.slice(0, m.index).split("\n").length + " 行）");
    if (/\bgsap\./.test(code)) bad.push("shared/toy.js 用到了 gsap（引擎只用 requestAnimationFrame）");
  }
  // 2026-11-21：shared/public.js（對外頁的捲動效果）數數字那一段也用 requestAnimationFrame。它不是 toy.js 那種每一幀的迴圈，數完就停；
  // 准它的條件是「reduce 就整段不做」那一行排在第一個 requestAnimationFrame 前面，下面「對外頁共用的那一支」那一條另外守著。
  for (const f of fs.readdirSync("shared").filter(f => f.endsWith(".js") && f !== "toy.js" && f !== "public.js")) { const c = strip(fs.readFileSync("shared/" + f, "utf8")); if (/requestAnimationFrame\(/.test(c)) bad.push("shared/" + f + " 有每一幀的迴圈（只准 toy.js 的 motion()）"); }
  for (const f of fs.readdirSync("island/src")) { const c = strip(fs.readFileSync("island/src/" + f, "utf8")); if (/requestAnimationFrame\(|\bgsap\./.test(c)) bad.push("island/src/" + f + " 有每一幀的迴圈或 gsap（只准 shared/toy.js 的 motion()）"); }
  const main = fs.readFileSync("island/src/main.js", "utf8");
  if (!main.includes("matchMedia(\"(prefers-reduced-motion: reduce)\")")) bad.push("main.js 找不到 prefers-reduced-motion 的判斷");
  if (!/else if \(!reduce && !motionOff\) loop = scene\.motion\(\);/.test(main)) bad.push("main.js 少了「沒開減少動態效果才呼叫 scene.motion()」那一行");
  if (!/import\("\.\/scene\.js"\)/.test(main)) bad.push("main.js 要動態 import scene.js（Three 載不到才接得住）");
  if (bad.length) { console.log("  " + bad.join("\n  ")); process.exit(1); }
' 2>&1)
if [ $? -eq 0 ]; then
  ok "/island/ 的每一幀迴圈全部關在 shared/toy.js 的 motion() 裡，reduce 就不呼叫"
else
  bad "/island/ 有動畫跑到 motion() 外面："
  printf '%s\n' "$isMotion"
fi
isThree=$(THREE_SRI="$THREE_SRI" THREE_URL="$THREE_URL" node -e '
  const fs = require("fs");
  const bad = [];
  const html = fs.readFileSync("island/index.html", "utf8");
  const maps = [...html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)];
  if (maps.length !== 1) bad.push("island/index.html 要有一個（而且只有一個）importmap，現在 " + maps.length + " 個");
  else {
    let map; try { map = JSON.parse(maps[0][1]); } catch (e) { bad.push("importmap 不是合法的 JSON：" + e.message); }
    if (map) {
      if (map.imports.three !== process.env.THREE_URL) bad.push("importmap 的 three 不是 " + process.env.THREE_URL);
      for (const u of Object.values(map.imports || {})) if (!/^https:\/\/cdnjs\.cloudflare\.com\//.test(u)) bad.push("importmap 裡有不是 cdnjs 的網址：" + u);
      if (!map.integrity || map.integrity[map.imports.three] !== process.env.THREE_SRI) bad.push("importmap 的 integrity 少了、或跟 check.sh 的 THREE_SRI 不一樣");
    }
    const firstModule = html.search(/<script type="module"/), mapAt = html.indexOf("<script type=\"importmap\">");
    if (firstModule >= 0 && mapAt > firstModule) bad.push("importmap 要排在第一個 module script 前面");
  }
  for (const f of fs.readdirSync("island/src")) {
    const c = fs.readFileSync("island/src/" + f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const uses = /from\s+["\x27]three["\x27]/.test(c) || /import\(\s*["\x27]three["\x27]/.test(c);
    if (uses && f !== "scene.js") bad.push("island/src/" + f + " import 了 three（只准 scene.js 與 shared/toy.js）");
    if (!uses && f === "scene.js") bad.push("scene.js 沒有從 importmap 的 three 載");
    if (/toy\.js/.test(c) && f !== "scene.js") bad.push("island/src/" + f + " import 了 shared/toy.js（引擎只准 scene.js 用）");
  }
  // shared/ 裡只有 toy.js 准 import three（2026-11-17 引擎抽出來），而且 toy.js 只准 import three（依賴方向只往下，SHARED_UP 那條另外守）。
  for (const f of fs.readdirSync("shared").filter(f => f.endsWith(".js"))) {
    const c = fs.readFileSync("shared/" + f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const uses = /from\s+["\x27]three["\x27]/.test(c);
    if (uses && f !== "toy.js") bad.push("shared/" + f + " import 了 three（只准 toy.js）");
    if (f === "toy.js") { if (!uses) bad.push("shared/toy.js 沒有 import three"); for (const m of c.matchAll(/^\s*import\s[^;]*from\s+["\x27]([^"\x27]+)["\x27]/gm)) if (m[1] !== "three") bad.push("shared/toy.js import 了 " + m[1] + "（引擎只准 import three）"); }
  }
  // 模型與貼圖一律程式幾何；唯一的例外是 island/posts/：Marketing 貼文牆的縮圖（2026-11-17 Paul 要真的圖），
  // 檔名只能是 Instagram 的代號、每張不超過 80 KB、最多 12 張，而且每一張都要在 posts.json 裡被用到。
  const bin = fs.readdirSync("island", { recursive: true }).map(String).filter(f => /\.(glb|gltf|obj|fbx|bin|ktx2|hdr|png|jpg|jpeg|webp)$/i.test(f) && !/^posts\//.test(f));
  if (bin.length) bad.push("island/ 裡放了模型或圖檔（全部要用程式幾何，只有 island/posts/ 的貼文縮圖例外）：" + bin.join("、"));
  const posts = fs.existsSync("island/posts") ? fs.readdirSync("island/posts") : [];
  const ig = JSON.parse(fs.readFileSync("island/posts.json", "utf8"));
  const used = new Set((ig.posts || []).map(x => x.image).filter(Boolean));
  if (posts.length > 12) bad.push("island/posts/ 超過 12 張（" + posts.length + "）：舊的拿掉，牆上放不下那麼多");
  for (const f of posts) {
    if (!/^[A-Za-z0-9_-]+\.jpg$/.test(f)) bad.push("island/posts/" + f + " 檔名要是 Instagram 的代號加 .jpg");
    const kb = fs.statSync("island/posts/" + f).size / 1024; if (kb > 80) bad.push("island/posts/" + f + " 有 " + Math.round(kb) + " KB，超過 80 KB（sips -Z 640 -s formatOptions 70）");
    if (!used.has("posts/" + f)) bad.push("island/posts/" + f + " 沒有被 posts.json 用到（刪掉或補一筆）");
  }
  for (const u of used) if (!posts.includes(u.replace(/^posts\//, ""))) bad.push("posts.json 指到不存在的圖：" + u);
  const js = fs.readdirSync("island/src").reduce((n, f) => n + fs.statSync("island/src/" + f).size, 0);
  if (js > 250 * 1024) bad.push("island/src 的 JS 加起來 " + Math.round(js / 1024) + " KB，超過 250 KB（不含 Three）");
  // 人全部是角色代號：named 是 true 的那一筆才可以有名字。公開 repo 上不該有未經同意的名字。
  const data = JSON.parse(fs.readFileSync("island/teams.json", "utf8"));
  for (const p of data.people || []) if (p.named !== true && (p.name_zh || p.name_en)) bad.push("teams.json 的 " + p.code + " 有名字但 named 不是 true（本人同意之後才把 named 改成 true）");
  if (bad.length) { console.log("  " + bad.join("\n  ")); process.exit(1); }
' 2>&1)
if [ $? -eq 0 ]; then
  ok "/island/ 的 Three 只從 cdnjs 載、importmap 帶正確的 integrity、只有 scene.js 與 shared/toy.js import 它、沒有模型檔、人沒有未經同意的名字"
else
  bad "/island/ 的 Three 或資料不對："
  printf '%s\n' "$isThree"
fi

# 對外頁面不可以漏掉任何一份清單
#
# 這個 repo 有好幾份「頁面清單」散在不同地方（$FILES、佔位文案的範圍、
# check-icons 的 PAGES、外洩註解檢查的 ANCHORS）。加一個新頁面要一份一份補，
# 漏掉的那一份**不會壞，只會少守一件事** —— 而少守的守門沒有人會發現。
# 2026-09-07 加 /alumni/ 時要改八個地方，所以順手加了這一條後設守門：
# 只要 repo 裡多一個 index.html，沒補進清單就會紅。
pages="index.html"
for d in */ ; do
  d="${d%/}"
  [ -f "${d}/index.html" ] && pages="${pages} ${d}/index.html"
done
listbad=""
for pg in $pages; do
  dir="${pg%/index.html}"
  case " $FILES " in *"$pg"*|*" $dir "*) ;; *) listbad="${listbad} ${pg}不在 FILES" ;; esac
  case " $placeholder_scope " in *"$pg"*|*" $dir "*) ;; *) listbad="${listbad} ${pg}不在佔位文案範圍" ;; esac
  grep -qF "\"${pg}\"" scripts/check-icons.mjs || listbad="${listbad} ${pg}不在 check-icons 的 PAGES"
done
if [ -n "$listbad" ]; then
  bad "有對外頁面漏掉某一份清單（加了頁面就要一份一份補）：${listbad}"
else
  ok "每一個 index.html 都在 FILES、佔位文案範圍與 check-icons 的清單裡（共 $(printf '%s\n' $pages | wc -l | tr -d ' ') 頁）"
fi

# ── 對外頁的頂欄每一頁一模一樣（2026-11-20 對外頁重整，2026-11-21 第二次，2026-11-25 第三次）─────────────────────
# Paul 2026-11-20：「too many, and they serve almost the same thing」。2026-11-21 再收一次，2026-11-22 定成六個連結。
# 2026-11-25 Paul 與幹部討論完的定案：「活動與計畫」從頂欄拿掉，計畫改放首頁（全部 team 的）與團隊頁（每個 team 自己的）；
# 「團隊」變成下拉，底下三個連結：現在的團隊、前兩屆（/team/?term=哪一屆）。所以現在是五項：
# 現在開放（/apply/）、團隊（下拉）、免費資源、關於我們、合作。/year/ 那一頁還在，從首頁與頁尾連過去。
# 「現在開放」怎麼標出來試過三次：橘色藥丸寫「報名」（像要註冊帳號）、橘色藥丸寫「活動與計畫」（Paul：out of place）、
# 一顆小火（Paul：ugly）。2026-11-22 定案：不標，直接多一個連結叫「現在開放」，字粗一點而已。
# 頂欄是每頁各一份（外殼各自一份的代價），所以最容易壞的方式是「改了九頁漏一頁」：
# 那一頁不會壞，只會跟別頁不一樣，而沒有人會一頁一頁點過去比對。
# 這一條把每一頁的 navlinks 拿掉 aria-current 與 ./ ../ 的差別之後比對，要全部一樣（BT 島那一頁也掛同一條，一起比）；
# 也擋著不准有人把 BT 島、校友航線圖或活動加回頂欄（BT 島在首頁的頁尾，見 README「對外頁重整」）。
# 換屆的時候下拉裡那兩屆要換（十一頁各一份），這一條會確認十一頁換成一樣的，而且每一個都是 /team/?term=年份 的樣子。
navOut=$(node -e '
  const fs = require("fs");
  const pages = ["index.html","about/index.html","alumni/index.html","apply/index.html","events/index.html","impact/index.html","year/index.html","partner/index.html","resources/index.html","team/index.html","island/index.html"];
  const block = f => { const s = fs.readFileSync(f, "utf8"), a = s.indexOf("<div class=\"navlinks\" id=\"navlinks\">"), b = s.indexOf("<button class=\"lang\"", a);
    return a < 0 || b < 0 ? null : s.slice(a, b); };
  const norm = f => { const m = block(f);
    return m ? m.replace(/ aria-current="page"/g, "").replace(/href="\.\.?\//g, "href=\"/").replace(/\s+/g, " ").trim() : null; };
  const base = norm("index.html"), bad = [];
  for (const f of pages) { const n = norm(f); if (n === null) bad.push(f + " 找不到頂欄"); else if (n !== base) bad.push(f + " 的頂欄跟首頁不一樣"); }
  if (/island\/|impact\/|alumni\/|events\/|programs\/|year\//.test(base)) bad.push("頂欄裡出現了 BT 島、數字、校友航線圖、活動頁、/year/ 或已經拆掉的 /programs/（它們不在頂欄）");
  const link = /<a(?: class="nav-cta")? href="\/([a-z]+)\/(\?term=\d{4}-\d{2})?"><span class="zh">([^<]*)<\/span><span class="en">([^<]*)<\/span><\/a>/g;
  const drop = base.match(/<details class="navdrop"> <summary><span class="zh">團隊<\/span><span class="en">Teams<\/span><\/summary> <div class="navsub">([\s\S]*?)<\/div> <\/details>/);
  if (!drop) bad.push("頂欄的「團隊」要是一個下拉（<details class=\"navdrop\">，summary 是 團隊 / Teams）");
  else {
    const sub = [...drop[1].matchAll(link)].map(m => m[1] + (m[2] || ""));
    if (sub[0] !== "team" || sub.length < 2 || sub.length > 4 || !sub.slice(1).every(x => /^team\?term=\d{4}-\d{2}$/.test(x)))
      bad.push("「團隊」的下拉要是：現在的團隊（/team/），接著一到三屆（/team/?term=年份）。現在是：" + sub.join("、"));
    const top = [...base.replace(drop[0], "<a href=\"/team/\"><span class=\"zh\">團隊</span><span class=\"en\">Teams</span></a>").matchAll(link)].map(m => m[1] + "|" + m[3] + "|" + m[4]);
    const want = ["apply|現正開放|Open now", "team|團隊|Teams", "resources|免費資源|Resources", "about|關於我們|About", "partner|合作|Partner"];
    if (top.join(" ") !== want.join(" ")) bad.push("頂欄要照這個順序：現在開放、團隊（下拉）、免費資源（英文 Resources）、關於我們、合作。現在是：" + top.join("、"));
  }
  if (/<svg|flame/.test(base)) bad.push("頂欄裡又出現圖示了（小火 Paul 2026-11-22 說醜，拿掉了）");
  if (/background:var\(--bt-orange\)/.test((fs.readFileSync("index.html", "utf8").match(/\.navlinks \.nav-cta\{[^}]*\}/) || [""])[0])) bad.push("頂欄的第一個連結又變回橘色藥丸了（Paul 2026-11-21 說不要）");
  // 下拉的連結帶 ?term=：每一頁補語言的那一段只准改 lang 這一個參數，不准把 ? 後面整段換掉（換掉的話那兩屆的連結會變成現在的團隊）。
  for (const f of pages) if (/split\("\?"\)\[0\] \+ "\?lang="/.test(fs.readFileSync(f, "utf8"))) bad.push(f + " 補語言的時候把 ? 後面整段換掉了，「團隊」底下那兩屆的連結會壞");
  if (bad.length) { console.log(bad.join("\n")); process.exit(1); }
' 2>&1)
if [ $? -ne 0 ]; then
  bad "對外頁的頂欄不一致："; printf '%s\n' "$navOut"
else
  ok "十一頁對外頁（含 BT 島）的頂欄一模一樣：現在開放、團隊（下拉：現在的團隊與前幾屆）、免費資源、關於我們、合作"
fi

# ── 對外頁共用的那一支 shared/public.js 不准長大（2026-11-21）────────────────
# Paul 2026-11-21 同意在 shared/ 加這一個檔，條件是它很小、只做捲動效果（加募資期間那條橫條）。
# shared/ 要保持極小是北極星的一部分，所以這裡把「很小」寫成數字：160 行以內；
# 而且它不連資料庫、不存也不讀使用者裝置上的東西、不載別的檔案。九個對外頁都要載它，少一頁那一頁就沒有效果也沒有橫條。
pubOut=$(node -e '
  const fs = require("fs"), bad = [];
  const src = fs.readFileSync("shared/public.js", "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const lines = src.split("\n").length;
  if (lines > 160) bad.push("shared/public.js 有 " + lines + " 行，超過 160 行（它只准做捲動效果與募資橫條）");
  for (const [re, why] of [[/\bfetch\(|XMLHttpRequest|\bimport\b|supabase/i, "連資料庫或載別的檔案"], [/localStorage|sessionStorage|document\.cookie|indexedDB/, "存或讀使用者裝置上的東西"], [/\bgsap\b|ScrollTrigger/, "用到 GSAP"]])
    if (re.test(code)) bad.push("shared/public.js 不准" + why);
  const stop = code.indexOf("if (reduce ||"), raf = code.indexOf("requestAnimationFrame("), io = code.indexOf("new IntersectionObserver(");
  if (stop < 0) bad.push("shared/public.js 找不到「開了減少動態效果就整段不做」那一行");
  else if ((raf >= 0 && raf < stop) || (io >= 0 && io < stop)) bad.push("shared/public.js 有會動的東西排在「減少動態效果就不做」那一行前面");
  if (!/url: ""/.test(code) && !/url: "https:\/\/(www\.)?zeczec\.com\//.test(code)) bad.push("shared/public.js 募資橫條的 url 只准是空的或嘖嘖（zeczec.com）的網址");
  for (const f of ["index.html","about/index.html","alumni/index.html","apply/index.html","events/index.html","impact/index.html","year/index.html","partner/index.html","resources/index.html","team/index.html"]) {
    const h = fs.readFileSync(f, "utf8"), p = f === "index.html" ? "./" : "../";
    // 2026-11-24：/team/ 的檔案帶版本號（?v=…，見 scripts/bump-version.sh），比對之前先剝掉。
    if (!h.replace(/(shared\/public\.js)\?v=[\w-]+/, "$1").includes("<script src=\"" + p + "shared/public.js\" defer></script>")) bad.push(f + " 沒有載 shared/public.js");
  }
  if (bad.length) { console.log(bad.join("\n")); process.exit(1); }
' 2>&1)
if [ $? -ne 0 ]; then
  bad "對外頁共用的那一支有問題："; printf '%s\n' "$pubOut"
else
  ok "shared/public.js 在 160 行以內、不連資料庫、不存東西、reduce 就不動，十個對外頁都有載"
fi

# CNAME 不可掉，而且內容要對
#
# 2026-08-31 之前這條只檢查「檔案存在」。那守不住它真正要守的東西：
# CNAME 的**內容**就是 GitHub Pages 的自訂網域設定，內容錯了站台一樣會掉，
# 而檔案還在、守門照樣綠。這一輪正好要改它的內容（passport.beyondtaiwannpo.com
# → beyondtaiwannpo.com），所以一起補上。
#
# 比對整個檔案而不是 grep 一個子字串，有兩個理由：
#   1. grep 子字串的話，'passport.beyondtaiwannpo.com' 裡面也含有
#      'beyondtaiwannpo.com'，寫錯成舊網域照樣會過。
#   2. CNAME 沒有註解，整檔比對不會踩到檔頭講的那個「註解餵飽守門」的坑。
# 這是「必須存在」型的守門，所以錨定到完整形式 —— 就是整個檔案的內容。
EXPECTED_CNAME="beyondtaiwannpo.com"
if [ ! -f CNAME ]; then
  bad "CNAME 不見了，自訂網域會掉（spec §8）"
else
  actual_cname=$(tr -d ' \t\r\n' < CNAME)
  if [ "$actual_cname" = "$EXPECTED_CNAME" ]; then
    ok "CNAME 存在且內容是 $EXPECTED_CNAME"
  else
    bad "CNAME 內容不對：預期 ${EXPECTED_CNAME}，實際 ${actual_cname}（spec §8-1）"
  fi
fi

# ── 每一頁都要有點擊回饋與 reduced-motion 區塊 ────────────────────────
#
# 2026-09-08 Paul：「點擊會有回饋」。那一段 CSS 在每一頁各有一份
#（外殼各自一份的代價），**漏掉的那一頁不會壞，只會在手機上按下去毫無反應** ——
# 而五個登入後的頁面設了 -webkit-tap-highlight-color:transparent，
# 連瀏覽器預設的那一點回饋都關掉了，漏掉就是完全沒有。
#
# reduced-motion 一起守：admin、settings、join 三頁在 2026-09-08 之前
# 根本沒有那個區塊，是 check-motion.mjs 的範圍從 passport 一頁擴到全站才露出來的。
pressbad=""
motionbad=""
# 2026-11-06：/history/ 的 CSS 在自己的 history.css 不在 <style> 裡，所以這裡連頁面同資料夾裡被 <link> 進來的 .css 一起看。
for f in $(printf '%s\n' index.html */index.html admin/*/index.html); do
  css=$(grep -oE 'href="\./[^"]+\.css"' "$f" | sed 's/href="\.\///;s/"$//' | sed "s|^|$(dirname "$f")/|")
  if ! grep -q '<style>' "$f" && [ -z "$css" ]; then continue; fi
  cat "$f" $css 2>/dev/null | grep -q '點下去要有回饋' || pressbad="${pressbad} ${f}"
  cat "$f" $css 2>/dev/null | grep -q '@media (prefers-reduced-motion' || motionbad="${motionbad} ${f}"
done
if [ -n "$pressbad" ]; then
  bad "這些頁面少了「點下去要有回饋」那一段 CSS：${pressbad}"
elif [ -n "$motionbad" ]; then
  bad "這些頁面少了 prefers-reduced-motion 區塊：${motionbad}"
else
  ok "每一頁都有點擊回饋與 reduced-motion 區塊"
fi

# ── 對外頁面：登入之後那顆按鈕要改字 ──────────────────────────────────
#
# 2026-09-08 Paul 回報「登入之後回首頁，右上角還是寫登入」。
# 修法是每一頁自己看 localStorage 裡有沒有那把鑰匙（對外頁面刻意不載 supabase）。
#
# **這條守門要防的是下一頁漏掉。** 那段程式在九個對外頁面各有一份
#（外殼各自一份的代價），而漏掉的那一頁不會壞，只會對已經登入的人說錯話 ——
# 沒有人會回報這種缺陷。這跟批 1 漏掉 /team/ 是同一類失敗。
loginbad=""
for f in $(printf '%s\n' index.html */index.html admin/*/index.html); do
  grep -q 'class="login"' "$f" || continue
  # 2026-09-08 起這串字被拆成三個 <span>（窄螢幕上只顯示一種語言，
  # 見各頁 .lg-sep 那則註解），所以不能再找完整的「我的 BT 帳號 / Account」。
  # 「我的 BT 帳號」這半仍然是連在一起的一段字，用它就夠了 ——
  # 這條守門要抓的是「哪一頁整段忘了加」，不是措辭。
  grep -q '我的 BT 帳號' "$f" || loginbad="${loginbad} ${f}"
done
if [ -n "$loginbad" ]; then
  bad "這些對外頁面有登入按鈕，但沒有「登入之後改成我的 BT 帳號」那一段：${loginbad}"
else
  ok "每一個有登入按鈕的對外頁面都會在登入後把字改掉"
fi

# ── 不准有殘留的 _audit.html ──────────────────────────────────────────
#
# scripts/check-mobile.mjs 會產生四份帶假資料的 `<資料夾>/_audit.html`，
# 跑完自己刪。但它中途被 Ctrl-C、或有人單獨跑 scripts/mobile-fixtures.mjs 的話，
# 那四份會留在原地 —— 而它們會被後面每一條「掃過所有 html」的守門看到，
# 於是 check.sh 會報一個**跟真正的程式完全無關的錯**
#（2026-09-10 就是這樣：假資料裡的 email 被 §11-20 抓出來，
#  訊息說「出現非組織信箱」，而 repo 裡其實一個字都沒有）。
# 先在這裡擋，訊息才對得上原因。
stray=$(ls */_audit.html 2>/dev/null)
if [ -n "$stray" ]; then
  bad "有殘留的假頁面（check-mobile 沒收乾淨）："
  printf '  %s\n' $stray
  say "     刪掉就好：rm -f */_audit.html"
fi

# ── 頂欄一律畫在 #bt-root 裡面 ────────────────────────────────────────
#
# 2026-09-10 Paul：「這兩個怎麼不平行」。四個登入後的頁面共用同一條頂欄，
# 但其中兩頁把它 insertAdjacentHTML 到 <body>，另外兩頁畫在 #bt-root 裡。
# #bt-root 有自己的左右內距，畫在 body 上的那條吃不到 —— 於是**同一條頂欄
# 在不同頁面停在不同的位置**，而且跟底下的分頁列、格線、卡片全部對不齊。
#
# 這條守門要防的是它悄悄跑回去。畫在 body 上不會壞、不會報錯，
# 只是差 12 到 16px，而那種差距只有在兩條東西並排的時候才看得出來。
navbad=""
for f in passport/src/main.js availability/src/main.js admin/src/main.js admin/*/src/main.js settings/src/main.js; do
  grep -q "navHTML(" "$f" || continue
  grep -q "document.body.insertAdjacentHTML" "$f" && navbad="${navbad} ${f}"
done
if [ -n "$navbad" ]; then
  bad "這些頁面把頂欄畫到 <body> 上，會跟頁面內容對不齊：${navbad}"
  say "     改成跟其他頁一樣，把 navHTML(...) 併進寫給 #bt-root 的那串 innerHTML。"
else
  ok "四個登入後的頁面都把頂欄畫在 #bt-root 裡（跟頁面內容對齊）"
fi

# ── 按下播放之前不准連到 YouTube ──────────────────────────────────────
#
# 首頁的宣傳影片用的是「封面先畫好，按下去才生出 iframe」的做法。
# 這條守門要防的是有人把它「簡化」成兩種常見寫法，兩種都會讓
# **每一個打開首頁的人**（包含根本不想看影片的人）被 Google 記一筆：
#   1. 直接把 iframe 寫進 HTML。
#   2. 拿 img.youtube.com 的縮圖當封面。
# 那一刻隱私政策那句「本網站不使用任何追蹤或廣告工具」就變成假的（頁尾原本也有同一句，Paul 2026-12-09 拿掉了），
# 而畫面上完全看不出差別 —— 影片照樣會播。
#
# 只掃對外頁面。iframe 這個字在程式裡是允許的（那正是按下去之後要生出來的東西），
# 擋的是**寫死在 HTML 標籤裡**的那一種。
ytbad=""
for f in $(printf '%s\n' index.html */index.html admin/*/index.html); do
  grep -qi '<iframe' "$f" && ytbad="${ytbad} ${f}(寫死的 iframe)"
  grep -qi 'img\.youtube\.com\|i\.ytimg\.com' "$f" && ytbad="${ytbad} ${f}(YouTube 縮圖)"
done
if [ -n "$ytbad" ]; then
  bad "對外頁面在使用者按下播放之前就會連到 YouTube：${ytbad}"
  say "     封面要自己畫，iframe 要等按下去才生出來（見 index.html 的 VIDEO_ID 那一段）。"
else
  ok "首頁的影片按下播放之前不會連到 YouTube（沒有寫死的 iframe，也沒有用 YouTube 縮圖）"
fi

# ── noindex 只准出現在登入相關的頁面 ──────────────────────────────────
#
# 名單裡的兩頁是登入流程（`/app/` 登入頁、`/reset/` 改密碼），
# 路人從搜尋結果掉進去只會看到一個他用不到的表單。
#
# 這條守門真正要防的是**反過來那件事**：有人複製這兩頁的 <head>
# 去開新頁面，把 noindex 一起帶走，那一頁就從 Google 消失，
# 而畫面上**完全看不出來** —— 沒有錯誤、沒有紅字，只是再也沒有人搜得到。
# 對一個要靠搜尋被找到的對外網站來說，這是最貴的一種靜默失敗。
# 所以兩個方向都要檢查：名單外的不准有，名單內的不准掉。
# 2026-12-01 加 /feedback/：回饋表的填寫頁，沒有 token 打開是一句「連結不對」，路人從搜尋掉進去跟登入頁一樣用不到。
# 2027-01-03 加 /profile/：個人連結的填寫頁，網址上的 token 是那個人資料的鑰匙，沒有 token 打開是一句「連結打不開」。這一頁不該被搜尋引擎收。
NOINDEX_PAGES="app/index.html reset/index.html feedback/index.html profile/index.html"
noindex_extra=""
noindex_missing=""
for f in $(printf '%s\n' index.html */index.html admin/*/index.html); do
  in_list=0
  for w in $NOINDEX_PAGES; do [ "$f" = "$w" ] && in_list=1; done
  has=0
  grep -qi 'name="robots"' "$f" && has=1
  if [ $in_list -eq 1 ] && [ $has -eq 0 ]; then noindex_missing="${noindex_missing} ${f}"; fi
  if [ $in_list -eq 0 ] && [ $has -eq 1 ]; then noindex_extra="${noindex_extra} ${f}"; fi
done

# ───────── 公開金鑰只准在 shared/supabase-config.js（2026-11-01）─────────
# 首頁與 /events/ 不載 supabase-js，用 fetch 打 PostgREST，要的網址與公開金鑰一律 import shared/supabase-config.js。
# 抄一份進頁面的話，換金鑰那天就會有一頁漏掉；而且 rest/v1 的呼叫只該出現在 import 了設定檔的那幾支。
keyleak=$(grep -rlI --include=*.html --include=*.js -e 'sb_publishable_' -e 'supabase\.co' . 2>/dev/null | grep -v '^./shared/supabase-config.js$' | grep -v '^./shared/vendor/' | grep -v '^./vendor/' | grep -v '^./node_modules/' | grep -v '_audit.html' | grep -v '^./docs/' | grep -v '^./scripts/' | grep -v '^./test/' || true)
if [ -n "${keyleak}" ]; then bad "專案網址或公開金鑰寫在 shared/supabase-config.js 以外的地方（要 import，不要抄）："; echo "${keyleak}"; fi
restcall=$(grep -rlI --include=*.html --include=*.js 'rest/v1/rpc' . 2>/dev/null | grep -v '^./node_modules/' | grep -v '_audit.html' | grep -v '^./docs/' | grep -v '^./test/' || true)
for f in ${restcall}; do
  grep -q 'shared/supabase-config.js' "$f" || bad "$f 直接打 rest/v1 卻沒有 import shared/supabase-config.js"
done
[ -z "${keyleak}" ] && ok "公開金鑰只在 shared/supabase-config.js；打 rest/v1 的頁面都是 import 來的"

if [ -n "$noindex_extra" ]; then
  bad "這些對外頁面不該有 robots meta（會從搜尋結果消失，而且看不出來）：${noindex_extra}"
elif [ -n "$noindex_missing" ]; then
  bad "這些登入相關頁面少了 noindex：${noindex_missing}"
else
  ok "noindex 只在登入相關的兩頁（app、reset），對外頁面一個都沒有"
fi

# 時區地名別名有兩份（availability 與 settings，資料夾之間不 import），從 TZ_ALIAS 那一行起要一模一樣（2026-11-08）。
if diff -q <(sed -n '/^export const TZ_ALIAS/,$p' availability/src/tz-alias.js) <(sed -n '/^export const TZ_ALIAS/,$p' settings/src/tz-alias.js) >/dev/null; then
  ok "時區地名別名：availability 與 settings 兩份一模一樣"
else
  bad "時區地名別名兩份不一樣：availability/src/tz-alias.js 與 settings/src/tz-alias.js 要一起改"
fi

# 行尾的 // 註解把同一行後面的程式吞掉（2026-11-18 批 D 的 rides.js、批 F 抓到的 terminal.js 與 scene.js 都是這樣，語法合法所以 parse test 抓不到）。
# 規矩：一行裡後面還有程式的用 /* */。這裡抓「// 之後同一行還出現 .add( 或 .push( 或 world.add」。
if grep -nE '//[^/]*[^:]\b(term|world|g|gA|gB|grp|s|f|h|wheel|inner|train)\.(add|push)\(' history/src/*.js island/src/*.js shared/toy.js | grep -vE '/\*|https?:' | grep -qE '//.*\.(add|push)\('; then
  bad "行尾 // 註解之後同一行還有 .add( 或 .push(（程式被註解吞掉）：" ; grep -nE '//[^/]*\b(term|world|g|gA|gB|grp|s|f|h|wheel|inner|train)\.(add|push)\(' history/src/*.js island/src/*.js shared/toy.js | grep -vE '/\*|https?:' | cut -c1-140
else
  ok "沒有行尾 // 註解吞掉同一行程式的（.add( / .push( 不在 // 之後）"
fi


[ $fail -eq 0 ] && say "" && say "全部通過。" || { say ""; say "有項目未通過。"; }
exit $fail
