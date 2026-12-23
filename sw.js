/* 창달판 — Service Worker (선택적 업데이트)
 * ------------------------------------------------------------
 * · 정적 파일(index.html 랜딩, app.html 앱 본체, manifest, icon)을 버전별 캐시에 저장합니다.
 * · skipWaiting()은 자동으로 부르지 않습니다. 페이지에서 사용자가
 *   [업데이트] 버튼을 누르면 보내는 { type: "SKIP_WAITING" } 메시지를
 *   받았을 때만 새 버전으로 전환합니다.
 * · 이 파일은 localStorage / 사용자 기록을 절대 건드리지 않습니다.
 *   (캐시는 changdalpan- 접두사가 붙은 이전 버전 정적 캐시만 정리)
 */
const VERSION = "1.0.3";
const CACHE_NAME = `changdalpan-v${VERSION}`;
const APP_SHELL = [
  "./",
  "./index.html",
  "./app.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  // 새 버전을 캐시에 준비만 해 두고 대기합니다. (skipWaiting 호출 안 함)
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data && (data.type === "SKIP_WAITING" || data === "SKIP_WAITING")) {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => (key.startsWith("changdalpan-") || key.startsWith("delivery-log-")) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google Sheets 등 외부 요청은 그대로 통과

  // version.json 은 항상 서버에서 새로 읽습니다. (오프라인일 때만 캐시로 대체)
  if (url.pathname.endsWith("/version.json")) {
    event.respondWith(
      fetch(req, { cache: "no-store" }).catch(() =>
        caches.match("./version.json").then((r) => r || new Response("{}", {
          status: 503,
          headers: { "Content-Type": "application/json; charset=utf-8" }
        }))
      )
    );
    return;
  }

  // 정적 자산은 캐시 우선: 활성화된 버전의 화면을 그대로 유지합니다.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => {
          if (req.mode === "navigate") {
            return caches.match("./index.html").then((r) => r || new Response(
              "오프라인 상태입니다. 한 번 이상 접속한 뒤에는 오프라인에서도 열려요.",
              { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
            ));
          }
          return new Response("", { status: 504, statusText: "offline" });
        });
    })
  );
});
