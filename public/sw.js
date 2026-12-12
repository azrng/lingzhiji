// 导航优先联网，离线回退到项目入口。静态资源优先读本游戏缓存并在后台刷新。
const CACHE = 'lingzhiji-v2'
const ROOT = self.registration.scope
const ASSET = /\.(js|css|webp|woff2|svg|png|mp3)$/

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.add(new Request(ROOT, { cache: 'reload' })))
    .then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((key) => /^lingzhiji-v\d+$/.test(key) && key !== CACHE)
      .map((key) => caches.delete(key))))
    .then(() => self.clients.claim()))
})

// 首访时已有部分资源在工作线程接管前下载完成，按页面报告的实际依赖补齐。
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_LOADED' || !Array.isArray(event.data.urls)) return
  const urls = event.data.urls.filter((url) => typeof url === 'string' &&
    url.startsWith(ROOT) && ASSET.test(url))
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.allSettled(urls.map(async (url) => {
    if (!await cache.match(url)) await cache.add(url)
  }))))
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(ROOT) || req.headers.has('range')) return
  const navigate = req.mode === 'navigate'
  if (navigate && ![ROOT, ROOT + 'index.html'].includes(req.url.split('?')[0])) return
  const cache = caches.open(CACHE)
  const key = navigate ? ROOT : req
  // 选角页补缓存时没有模块请求的 Origin 头，同源构建资源可忽略 Vary: Origin。
  const builtAsset = ASSET.test(req.url)
  const cached = cache.then((c) => c.match(key, { ignoreVary: builtAsset })).catch(() => undefined)
  const network = fetch(req)
  // 在返回响应前克隆，写缓存失败不影响已经取得的在线响应。
  event.waitUntil(network.then((res) => {
    if (!res.ok || res.status === 206) return
    const copy = res.clone()
    return cache.then((c) => c.put(key, copy))
  }).catch(() => {}))
  event.respondWith(navigate
    ? network.catch(async () => (await cached) ?? Response.error())
    : cached.then((hit) => hit ?? network))
})
