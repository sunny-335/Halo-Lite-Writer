/// <reference lib="webworker" />
/**
 * 自定义 Service Worker（由 vite-plugin-pwa 以 injectManifest 策略编译）。
 * 在原 generateSW 的资源缓存基础上，新增 Web Push 的系统通知展示与点击跳转，
 * 以及页面可见时把推送转交给应用内提示、避免重复打扰。
 * 该文件只引入 webworker 类型，运行时仍编译为独立 sw.js，不影响应用主包。
 */
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'
import { CacheFirst, NetworkOnly } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import type { PrecacheEntry } from 'workbox-precaching'

// 把全局 self 收窄为 Service Worker 作用域；__WB_MANIFEST 由构建时注入。
declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: PrecacheEntry[] }

// 预缓存构建产物。
precacheAndRoute(self.__WB_MANIFEST)

// API 始终走网络，不缓存，避免拿到过期的账号 / 评论数据。
registerRoute(
  ({ url }) => url.pathname.startsWith('/halo-api/') || url.pathname.startsWith('/app-api/'),
  new NetworkOnly(),
)

// 图片缓存：离线时仍可查看已加载过的评论 / 文章图片。
registerRoute(
  ({ request }) => request.destination === 'image',
  new CacheFirst({
    cacheName: 'halo-writer-images',
    plugins: [
      new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 30 * 24 * 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
)

// SPA 导航回退到 index.html，排除 API 路径。
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/halo-api\//, /^\/app-api\//],
  }),
)

// 自动更新：客户端检测到新版本后发来 SKIP_WAITING，让新 SW 立即接管。
self.addEventListener('message', (event) => {
  const data = event.data
  if (data === 'SKIP_WAITING' || (data && typeof data === 'object' && (data as { type?: string }).type === 'SKIP_WAITING')) {
    void self.skipWaiting()
  }
})

interface PushPayload {
  title?: string
  body?: string
  data?: { url?: string; tag?: string }
}

function parsePushPayload(event: PushEvent): PushPayload | null {
  try {
    const text = event.data?.text()
    if (!text) return null
    const parsed = JSON.parse(text) as PushPayload
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

self.addEventListener('push', (event) => {
  // 部分推送服务会发空载荷；此时给一条通用提醒，避免浏览器提示「后台已更新」。
  const data: PushPayload = parsePushPayload(event) ?? {}
  const title = data.title || 'HaloQuill'
  const body = data.body || '你有新的评论消息'
  const tag = data.data?.tag || `push-${Date.now()}`
  const url = data.data?.url || '/comments'
  event.waitUntil(handlePush(title, body, tag, url))
})

async function handlePush(title: string, body: string, tag: string, url: string): Promise<void> {
  // 页面可见时转交给应用内提示，避免与系统通知重复打扰。
  const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: false })) as WindowClient[]
  const visible = clients.find((client) => client.visibilityState === 'visible')
  if (visible) {
    visible.postMessage({ type: 'haloquill-push', title, body, url, tag })
    return
  }
  await self.registration.showNotification(title, {
    body,
    tag,
    icon: '/pwa-icon.svg',
    badge: '/pwa-icon.svg',
    data: { url },
  })
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data as { url?: string } | undefined)?.url || '/comments'
  event.waitUntil(openOrFocus(target))
})

async function openOrFocus(path: string): Promise<void> {
  const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) as WindowClient[]
  // 优先复用用户正在看的窗口，避免把焦点切到别的标签页。
  const client = clients.find((item) => item.focused) || clients[0]
  if (client) {
    await client.focus()
    client.postMessage({ type: 'haloquill-navigate', path })
    return
  }
  await self.clients.openWindow(path)
}
