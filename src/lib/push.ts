/**
 * Web Push 前端封装：能力检测、订阅/退订、状态查询，以及与 Service Worker 的消息桥接。
 * 推送订阅是「设备级」的（每台设备一个浏览器端点），因此本地开关只存 localStorage，
 * 不进入账号级同步配置；令牌在开启推送时随订阅一起加密上传到服务器，仅用于只读轮询评论。
 */
import { ACCOUNT_STORAGE_KEY } from './utils'

const PUSH_ENABLED_KEY = 'halo-lite-writer-push-enabled'
// 记录本机订阅端点：Service Worker 未就绪时也能据此精确退订服务端记录，避免残留推送。
const PUSH_ENDPOINT_KEY = 'halo-lite-writer-push-endpoint'
const PUSH_PROMPTED_KEY = 'halo-lite-writer-push-prompted'
const APP_API = '/app-api/push'

interface StoredAccount {
  fingerprint?: string
  siteUrl?: string
}

function readStoredAccount(): StoredAccount {
  try {
    const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as StoredAccount
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/** 从本地账号记录读取查找指纹（登录/配置/恢复会话时写入）。 */
export function readAccountFingerprint(): string {
  const value = readStoredAccount().fingerprint
  return typeof value === 'string' ? value : ''
}

/** 从本地账号记录读取 Halo 站点地址。 */
export function readAccountSiteUrl(): string {
  const value = readStoredAccount().siteUrl
  return typeof value === 'string' ? value.replace(/\/+$/, '') : ''
}

/** 当前浏览器是否具备 Web Push 所需的全部能力。 */
export function isPushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window
}

export function notificationPermission(): NotificationPermission {
  return typeof Notification !== 'undefined' ? Notification.permission : 'denied'
}

/** 本机是否标记为已开启推送（设备级，不随账号同步）。 */
export function isLocallyEnabled(): boolean {
  try {
    return localStorage.getItem(PUSH_ENABLED_KEY) === '1'
  } catch {
    return false
  }
}

function setLocallyEnabled(value: boolean): void {
  try {
    if (value) localStorage.setItem(PUSH_ENABLED_KEY, '1')
    else localStorage.removeItem(PUSH_ENABLED_KEY)
  } catch {
    // 忽略写入失败
  }
}

function readStoredEndpoint(): string {
  try {
    return localStorage.getItem(PUSH_ENDPOINT_KEY) ?? ''
  } catch {
    return ''
  }
}

function setStoredEndpoint(endpoint: string): void {
  try {
    if (endpoint) localStorage.setItem(PUSH_ENDPOINT_KEY, endpoint)
    else localStorage.removeItem(PUSH_ENDPOINT_KEY)
  } catch {
    // 忽略写入失败
  }
}

/** 把 VAPID 公钥（base64url）转成订阅所需的 Uint8Array。 */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i)
  return output
}

async function appFetch(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${APP_API}${path}`, init)
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    let message = text
    try {
      const body = JSON.parse(text) as { error?: string; message?: string }
      message = body.message || body.error || text
    } catch {
      // 非 JSON 错误响应直接使用原文。
    }
    throw new Error(message || `推送接口失败（${response.status}）`)
  }
  return response
}

export async function getVapidPublicKey(): Promise<string> {
  const response = await appFetch('/public-key')
  const body = await response.json().catch(() => null) as { publicKey?: string } | null
  if (!body?.publicKey) throw new Error('服务器未返回 VAPID 公钥')
  return body.publicKey
}

export interface PushStatus {
  /** 本机（当前浏览器端点）是否已登记为接收设备，不能代表账号下其它设备。 */
  deviceEnabled: boolean
  /** 账号下有接收能力的设备总数（含本机）。 */
  subscriptionCount: number
}

export async function getPushStatus(fingerprint: string, endpoint = ''): Promise<PushStatus> {
  if (!fingerprint) return { deviceEnabled: false, subscriptionCount: 0 }
  const query = new URLSearchParams({ fingerprint })
  if (endpoint) query.set('endpoint', endpoint)
  const response = await appFetch(`/status?${query.toString()}`)
  const body = await response.json().catch(() => null) as Partial<PushStatus> | null
  return {
    deviceEnabled: Boolean(body?.deviceEnabled),
    subscriptionCount: Number(body?.subscriptionCount ?? 0),
  }
}

/** 让服务器立刻给本机发一条测试通知，用于确认系统通知栏是否真的能显示。 */
export async function sendTestPush(fingerprint: string, endpoint: string): Promise<void> {
  if (!fingerprint || !endpoint) throw new Error('本机推送订阅不存在，请关闭后重新开启推送')
  await appFetch('/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fingerprint, endpoint }),
  })
}

async function ensureRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) throw new Error('当前环境不支持 Service Worker')
  // 开发环境下 SW 不会注册，.ready 会一直 pending；移动端首次安装激活较慢，给足 15 秒再报错。
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(
      () => reject(new Error('Service Worker 未就绪，请在已安装的 PWA 或生产环境中开启推送')),
      15_000,
    )),
  ])
}

/** 判断已有订阅是否绑定了当前 VAPID 公钥（服务器数据被重置后公钥会变）。 */
function subscriptionUsesKey(subscription: PushSubscription, key: Uint8Array): boolean {
  const current = subscription.options?.applicationServerKey
  if (!current) return false
  const bytes = new Uint8Array(current)
  if (bytes.length !== key.length) return false
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] !== key[i]) return false
  }
  return true
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await ensureRegistration()
  return registration.pushManager.getSubscription()
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 订阅浏览器推送，失败时清理旧通道并重试。
 * Chrome / Android 上经常因上一次的推送注册损坏而报「Registration failed - push service error」，
 * 退订后重新订阅通常即可恢复，不必让用户手动清除站点数据。
 */
async function subscribeWithRetry(
  registration: ServiceWorkerRegistration,
  applicationServerKey: Uint8Array,
): Promise<PushSubscription> {
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
    } catch (error) {
      lastError = error
      const message = error instanceof Error ? error.message : String(error)
      // 只有推送服务 / 网络 / 旧订阅冲突类错误值得重试；权限与参数错误直接抛出。
      if (!/push service error|Registration failed|AbortError|Timeout|NetworkError|InvalidStateError/i.test(message)) break
      const stale = await registration.pushManager.getSubscription().catch(() => null)
      if (stale) await stale.unsubscribe().catch(() => undefined)
      if (attempt < 2) await sleep(attempt === 0 ? 800 : 2500)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('推送订阅失败')
}

/** 读取本机真实订阅端点；Service Worker 暂不可用时使用上次保存的端点。 */
export async function readCurrentPushEndpoint(): Promise<string> {
  try {
    const subscription = await currentSubscription()
    if (subscription?.endpoint) {
      setStoredEndpoint(subscription.endpoint)
      return subscription.endpoint
    }
  } catch {
    // 状态查询不应被 Service Worker 就绪超时阻塞。
  }
  return readStoredEndpoint()
}

/** 安装为 PWA 后只询问一次；无论开启或暂不开启，之后都不再主动弹窗。 */
export function hasPushPrompted(): boolean {
  try {
    return localStorage.getItem(PUSH_PROMPTED_KEY) === '1'
  } catch {
    return false
  }
}

export function markPushPrompted(): void {
  try {
    localStorage.setItem(PUSH_PROMPTED_KEY, '1')
  } catch {
    // 忽略写入失败
  }
}

export interface PushCredentials {
  fingerprint: string
  siteUrl: string
  token: string
}

/** 申请通知权限 → 订阅浏览器推送 → 把订阅与令牌上报服务器。 */
export async function enablePush(creds: PushCredentials): Promise<PushStatus> {
  if (!isPushSupported()) throw new Error('当前浏览器不支持消息推送')
  if (!creds.fingerprint || !creds.siteUrl || !creds.token) {
    throw new Error('请先登录并配置 Halo 个人访问令牌')
  }
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('未获得通知权限，请在浏览器设置中允许 HaloQuill 的通知')

  const registration = await ensureRegistration()
  const applicationServerKey = urlBase64ToUint8Array(await getVapidPublicKey())
  let subscription = await registration.pushManager.getSubscription().catch(() => null)
  // 服务器数据目录被重置后 VAPID 公钥会变化，旧订阅绑定的是旧公钥，
  // 此时直接复用会导致 InvalidStateError，必须先退订再重新订阅。
  if (subscription && !subscriptionUsesKey(subscription, applicationServerKey)) {
    await subscription.unsubscribe().catch(() => undefined)
    subscription = null
    setStoredEndpoint('')
  }
  if (!subscription) {
    try {
      subscription = await subscribeWithRetry(registration, applicationServerKey)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/push service error|Registration failed/i.test(message)) {
        throw new Error(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? '当前设备处于离线状态，联网后重新开启推送即可'
            : '浏览器推送服务注册失败：通常是网络暂时无法访问 Chrome 的推送服务，或系统限制了 Chrome 的后台数据。请稍后重试；应用打开期间仍会正常提醒新评论',
        )
      }
      throw error
    }
  }
  const subJson = subscription.toJSON()
  await appFetch('/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fingerprint: creds.fingerprint,
      siteUrl: creds.siteUrl,
      token: creds.token,
      subscription: {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subJson.keys?.p256dh ?? '',
          auth: subJson.keys?.auth ?? '',
        },
      },
    }),
  })
  setStoredEndpoint(subscription.endpoint)
  setLocallyEnabled(true)
  // 订阅已经成功，状态查询失败不应把这次开启判为失败。
  return (await getPushStatus(creds.fingerprint, subscription.endpoint).catch(() => null))
    ?? { deviceEnabled: true, subscriptionCount: 1 }
}

/** 取消本机订阅，并通知服务器删除该端点；无活跃订阅时服务器会一并清除令牌。 */
export async function disablePush(fingerprint: string): Promise<void> {
  let endpoint = ''
  let clearedLocally = false
  try {
    const subscription = await currentSubscription()
    if (subscription) {
      endpoint = subscription.endpoint
      clearedLocally = await subscription.unsubscribe().catch(() => false)
    } else {
      // 本机已没有订阅，无需再退订。
      clearedLocally = true
    }
  } catch {
    // Service Worker 未就绪时退回本地记录的端点，仍可精确清理服务端记录。
  }
  if (!endpoint) endpoint = readStoredEndpoint()
  // 既没取消本机订阅、也不知道端点，无法阻止服务端继续推送，如实报错而非假装已关闭。
  if (!clearedLocally && !endpoint) {
    throw new Error('无法取消本机推送订阅，请刷新页面后重试')
  }
  if (fingerprint && endpoint) {
    await appFetch('/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fingerprint, endpoint }),
    }).catch(() => undefined)
  }
  setStoredEndpoint('')
  setLocallyEnabled(false)
}

/**
 * 登录后 / 刷新后若本机标记已开启，则重新订阅一次，
 * 保证服务器持有有效端点与最新令牌（订阅可能过期、令牌可能已更换）。
 */
export async function armPushIfEnabled(creds: PushCredentials): Promise<boolean> {
  if (!isPushSupported() || !isLocallyEnabled()) return false
  // 权限被用户撤销后本地标记已无意义，清除避免每次启动反复尝试。
  if (notificationPermission() !== 'granted') {
    setLocallyEnabled(false)
    return false
  }
  if (!creds.fingerprint || !creds.siteUrl || !creds.token) return false
  try {
    await enablePush(creds)
    return true
  } catch {
    // 网络或服务端临时异常时保留本地标记，等下次启动 / 令牌变更时再续订，
    // 否则一次离线启动就会永久静默关闭推送。
    return false
  }
}

// ---------- 与 Service Worker 的应用内消息桥接 ----------

export interface PushInAppMessage {
  type: 'haloquill-push'
  title: string
  body: string
  url: string
  tag: string
}

export interface NavigateMessage {
  type: 'haloquill-navigate'
  path: string
}

/** 系统通知被拦截时由 Service Worker 回传的错误。 */
export interface PushErrorMessage {
  type: 'haloquill-push-error'
  message: string
}

type PushListener = (message: PushInAppMessage) => void
type PushErrorListener = (message: PushErrorMessage) => void
type NavigateListener = (path: string) => void

let bridgeInstalled = false
const pushListeners = new Set<PushListener>()
const pushErrorListeners = new Set<PushErrorListener>()
const navigateListeners = new Set<NavigateListener>()

/** 页面可见时，SW 会把推送转成应用内消息（避免重复弹系统通知）。 */
export function onPushMessage(listener: PushListener): () => void {
  installBridge()
  pushListeners.add(listener)
  return () => pushListeners.delete(listener)
}

/** 系统通知展示失败（例如 Android 单独关闭了 PWA 的通知权限）时通知页面。 */
export function onPushError(listener: PushErrorListener): () => void {
  installBridge()
  pushErrorListeners.add(listener)
  return () => pushErrorListeners.delete(listener)
}

/** 点击系统通知时，SW 请求页面跳转到指定路径。 */
export function onNavigateRequest(listener: NavigateListener): () => void {
  installBridge()
  navigateListeners.add(listener)
  return () => navigateListeners.delete(listener)
}

function installBridge(): void {
  if (bridgeInstalled || typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  bridgeInstalled = true
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    const data = event.data
    if (!data || typeof data !== 'object') return
    if (data.type === 'haloquill-push') {
      for (const listener of pushListeners) listener(data as PushInAppMessage)
    } else if (data.type === 'haloquill-push-error') {
      for (const listener of pushErrorListeners) listener(data as PushErrorMessage)
    } else if (data.type === 'haloquill-navigate') {
      const path = String((data as NavigateMessage).path || '/comments')
      for (const listener of navigateListeners) listener(path)
    }
  })
}
