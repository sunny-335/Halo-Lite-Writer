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
  data?: { url?: string; tag?: string; test?: boolean }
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
  // 测试通知必须真的出现在系统通知栏，否则用户无法确认推送是否生效。
  const forceSystem = data.data?.test === true
  event.waitUntil(handlePush(title, body, tag, url, forceSystem))
})

async function handlePush(title: string, body: string, tag: string, url: string, forceSystem = false): Promise<void> {
  // 只有「正在前台使用」的窗口才转成应用内提示；最小化、被遮挡或切到别的窗口时
  // 一律走系统通知，否则 Windows / Android 上会出现「推送已开启但通知栏什么都没有」。
  const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: false })) as WindowClient[]
  const focused = clients.find((client) => client.focused && client.visibilityState === 'visible')
  if (focused && !forceSystem) {
    focused.postMessage({ type: 'haloquill-push', title, body, url, tag })
    return
  }
  try {
    // renotify / timestamp 在部分 TS lib 里尚未声明，但主流浏览器都支持。
    const options: NotificationOptions & { renotify?: boolean; timestamp?: number; vibrate?: number[] } = {
      body,
      tag,
      // 同一 tag 的通知再次到达时重新提醒，避免被系统静默替换成旧通知。
      renotify: true,
      icon: '/pwa-icon.svg',
      badge: '/pwa-icon.svg',
      lang: 'zh-CN',
      timestamp: Date.now(),
      // Android 上震动一下，避免通知静音时用户以为「没反应」。
      vibrate: [80, 40, 80],
      data: { url },
    }
    await self.registration.showNotification(title, options)
  } catch (error) {
    // Android 13+ 等系统可能单独关闭 PWA 的通知权限：把原因回传给页面提示用户，
    // 同时不抛出异常，避免浏览器判定推送失败并退订。
    const message = error instanceof Error ? error.message : String(error)
    const all = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) as WindowClient[]
    for (const client of all) {
      client.postMessage({ type: 'haloquill-push-error', message })
    }
  }
}

/**
 * 浏览器会悄悄轮换推送端点（移动端尤其常见），旧端点随之失效。
 * 这里把新旧端点对应关系上报服务器，让订阅原地迁移，避免推送静默中断。
 */
interface PushSubscriptionChangeEventLike extends Event {
  oldSubscription?: PushSubscription | null
  newSubscription?: PushSubscription | null
  waitUntil: (promise: Promise<unknown>) => void
}

self.addEventListener('pushsubscriptionchange', (event) => {
  const change = event as PushSubscriptionChangeEventLike
  change.waitUntil(renewPushSubscription(change))
})

async function renewPushSubscription(event: PushSubscriptionChangeEventLike): Promise<void> {
  const oldEndpoint = event.oldSubscription?.endpoint ?? ''
  if (!oldEndpoint) return
  try {
    let subscription = event.newSubscription ?? null
    if (!subscription) {
      // Chrome 的 oldSubscription.options.applicationServerKey 可能为空，此时回退到服务器公钥。
      const applicationServerKey = event.oldSubscription?.options?.applicationServerKey
        ?? await fetchApplicationServerKey()
      if (!applicationServerKey) return
      subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      })
    }
    const json = subscription.toJSON()
    await fetch('/app-api/push/resubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        oldEndpoint,
        subscription: {
          endpoint: subscription.endpoint,
          keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
        },
      }),
    })
  } catch {
    // 迁移失败时等用户下次打开应用，由前端按本机标记重新登记订阅。
  }
}

/** 从服务器获取 VAPID 公钥（base64url）并转成订阅所需的字节数组。 */
async function fetchApplicationServerKey(): Promise<Uint8Array | null> {
  try {
    const response = await fetch('/app-api/push/public-key')
    if (!response.ok) return null
    const body = await response.json() as { publicKey?: string }
    if (!body?.publicKey) return null
    const padding = '='.repeat((4 - (body.publicKey.length % 4)) % 4)
    const base64 = (body.publicKey + padding).replace(/-/g, '+').replace(/_/g, '/')
    const raw = atob(base64)
    const bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
    return bytes
  } catch {
    return null
  }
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
