// 這個檔只做一件事：把訪客瀏覽器裡那支舊的 service worker 註銷，並清掉它存的檔。
//
// service worker 是瀏覽器存在訪客電腦裡的一支小程式，會攔下這個網站的每一個請求，可以拿它自己存的舊檔來回。
// 這個網站從來沒有用過它，但有些瀏覽器裡留著一支很久以前註冊在這個網域的（2026-12-09 在 Paul 的 Chrome 查到）：
// 網站上線新版之後，它還是先給舊的程式，要重新整理好幾次才換，有時候舊程式配新頁面，畫面整個亂掉。
//
// 瀏覽器每次開這個網站都會回來 /sw.js 看有沒有新版。原本這裡沒有檔（404），舊的那支就一直留著。
// 現在有了這個檔：瀏覽器把它當成新版裝起來，它一啟用就把所有存的檔清掉、把自己註銷。之後那個瀏覽器就跟沒裝過一樣。
//
// ⚠ 不要刪這個檔：還沒回來過的瀏覽器要靠它清。也不要在這裡加任何快取或攔請求的程式，
//   更不要在任何頁面註冊 service worker（test/service-worker.test.mjs 守著）。要做離線功能先問 Paul。
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) {
  event.waitUntil((async function () {
    try { const keys = await caches.keys(); await Promise.all(keys.map(function (k) { return caches.delete(k); })); } catch (e) { /* 清不掉也要繼續註銷 */ }
    await self.registration.unregister();
  })());
});
