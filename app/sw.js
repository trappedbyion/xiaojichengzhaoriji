/* 自毁式 Service Worker：清除所有旧缓存并注销自身，彻底解决旧版页面不更新 */
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      } catch (e) {}
      try { await self.registration.unregister(); } catch (e) {}
      try {
        const clients = await self.clients.matchAll();
        clients.forEach((client) => { try { client.navigate(client.url); } catch (e) {} });
      } catch (e) {}
    })()
  );
});

// 无 fetch 处理器 → 不拦截任何请求
