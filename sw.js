// 파일을 바꾸면 VERSION을 올려야 폰에 새 버전이 깔린다
const VERSION = "v8";
const FILES = ["./", "./index.html", "./index.css", "./index.js", "./manifest.json", "./icon.svg", "./icon-192.png", "./icon-512.png",
  "./fonts/Pretendard-Medium.subset.woff2", "./fonts/Pretendard-SemiBold.subset.woff2", "./fonts/Pretendard-Bold.subset.woff2",
  "./fonts/Pretendard-ExtraBold.subset.woff2", "./fonts/Pretendard-Black.subset.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
// 네트워크 우선, 안 되면 캐시 (오프라인에서도 열림)
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
