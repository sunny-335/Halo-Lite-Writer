import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getPushStatus,
  isPushSupported,
  hasPushPrompted,
  markPushPrompted,
  notificationPermission,
  readAccountFingerprint,
  readAccountSiteUrl,
  sendTestPush,
  urlBase64ToUint8Array,
} from './push'
import { isRunningAsPwa } from './pwaInstall'

// vitest 默认 node 环境没有 localStorage，这里用内存桩模拟，保证读取函数可测。
const store = new Map<string, string>()
const storageMock: Storage = {
  getItem: (key) => (store.has(key) ? store.get(key)! : null),
  setItem: (key, value) => { store.set(key, String(value)) },
  removeItem: (key) => { store.delete(key) },
  clear: () => { store.clear() },
  key: (index) => Array.from(store.keys())[index] ?? null,
  length: 0,
}

beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', storageMock)
})

afterEach(() => {
  store.clear()
  vi.unstubAllGlobals()
})

describe('push 纯函数辅助', () => {
  it('urlBase64ToUint8Array 正确还原包含边界字节的数组', () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 250, 251, 252, 253, 254, 255])
    let binary = ''
    for (const b of bytes) binary += String.fromCharCode(b)
    const base64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const result = urlBase64ToUint8Array(base64url)
    expect(Array.from(result)).toEqual(Array.from(bytes))
  })

  it('urlBase64ToUint8Array 自动补齐缺失填充并兼容 url-safe 字符', () => {
    expect(Array.from(urlBase64ToUint8Array('aGk'))).toEqual([104, 105])
    expect(Array.from(urlBase64ToUint8Array('-_8'))).toEqual([251, 255])
  })

  it('P-256 未压缩公钥长度为 65 字节（VAPID 公钥订阅前置校验）', () => {
    const raw = new Uint8Array(65)
    raw[0] = 0x04
    for (let i = 1; i < 65; i += 1) raw[i] = i % 251
    let binary = ''
    for (const b of raw) binary += String.fromCharCode(b)
    const base64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(urlBase64ToUint8Array(base64url).length).toBe(65)
  })

  it('isPushSupported 返回布尔值（node 环境下为 false）', () => {
    expect(typeof isPushSupported()).toBe('boolean')
  })

  it('notificationPermission 返回合法权限枚举', () => {
    expect(['granted', 'denied', 'default']).toContain(notificationPermission())
  })

  it('未登录时读取账号指纹与站点地址为空', () => {
    expect(readAccountFingerprint()).toBe('')
    expect(readAccountSiteUrl()).toBe('')
  })

  it('从本地账号记录读取指纹与站点地址（站点末尾斜杠被清理）', () => {
    localStorage.setItem('halo-lite-writer-account', JSON.stringify({
      fingerprint: 'fp-123',
      siteUrl: 'https://blog.example.com/',
    }))
    expect(readAccountFingerprint()).toBe('fp-123')
    expect(readAccountSiteUrl()).toBe('https://blog.example.com')
  })

  it('账号记录损坏时读取不抛错，返回空串', () => {
    localStorage.setItem('halo-lite-writer-account', 'not-json{')
    expect(readAccountFingerprint()).toBe('')
    expect(readAccountSiteUrl()).toBe('')
  })

  it('PWA 首次提醒记录只写入一次并可持久读取', () => {
    expect(hasPushPrompted()).toBe(false)
    markPushPrompted()
    markPushPrompted()
    expect(hasPushPrompted()).toBe(true)
  })

  it('普通浏览器标签页不识别为 PWA', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    vi.stubGlobal('navigator', {})
    expect(isRunningAsPwa()).toBe(false)
  })

  it('standalone 与 iOS 主屏幕模式识别为 PWA', () => {
    vi.stubGlobal('window', {
      matchMedia: (query: string) => ({ matches: query.includes('standalone') }),
    })
    vi.stubGlobal('navigator', {})
    expect(isRunningAsPwa()).toBe(true)

    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    vi.stubGlobal('navigator', { standalone: true })
    expect(isRunningAsPwa()).toBe(true)
  })
})

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
    ok: status < 400,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('推送状态按本机端点判定', () => {
  const fingerprint = 'a'.repeat(64)

  it('账号下已有其它设备开启时，本机仍显示未开启并给出设备总数', async () => {
    const fetchMock = stubFetch({ deviceEnabled: false, subscriptionCount: 1 })
    const status = await getPushStatus(fingerprint, 'https://push.example.com/device-b')
    expect(status).toEqual({ deviceEnabled: false, subscriptionCount: 1 })
    const url = String(fetchMock.mock.calls[0]?.[0])
    expect(url).toContain(`fingerprint=${fingerprint}`)
    expect(url).toContain('endpoint=https%3A%2F%2Fpush.example.com%2Fdevice-b')
  })

  it('本机端点已在服务器登记时返回已开启', async () => {
    stubFetch({ deviceEnabled: true, subscriptionCount: 2 })
    const status = await getPushStatus(fingerprint, 'https://push.example.com/device-a')
    expect(status).toEqual({ deviceEnabled: true, subscriptionCount: 2 })
  })

  it('缺少账号指纹时不请求服务器', async () => {
    const fetchMock = stubFetch({})
    const status = await getPushStatus('', 'https://push.example.com/device-a')
    expect(status).toEqual({ deviceEnabled: false, subscriptionCount: 0 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('测试通知按指纹与端点提交，失败时透出服务器提示', async () => {
    const fetchMock = stubFetch({ error: 'subscription_not_found', message: '服务器没有本机的推送订阅，请先关闭再重新开启推送' }, 404)
    await expect(sendTestPush(fingerprint, 'https://push.example.com/device-a')).rejects.toThrow('服务器没有本机的推送订阅')
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(String(url)).toBe('/app-api/push/test')
    expect(String((init as RequestInit | undefined)?.body)).toContain('"endpoint":"https://push.example.com/device-a"')
  })
})
