// 最小 Service Worker：只为让浏览器把站点识别为「可安装的 App」。
// 故意不做任何缓存 —— 每次仍走网络，避免更新后看到旧页面。
self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// 存在 fetch 监听器即可满足可安装条件；不调用 respondWith，交给浏览器默认处理
self.addEventListener('fetch', () => {})
