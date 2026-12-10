import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  accountFingerprint,
  decryptText,
  deriveKey,
  encryptText,
  maskToken,
  randomSalt,
} from '../lib/crypto'
import { HaloApiError, fetchStoredPat, lookupBoundAccount, saveStoredPat, verifyHaloPassword, verifyPatToken } from '../lib/halo'
import { clearAccountSession, setAccountSession, syncAccountFromServer } from '../lib/accountSync'
import { clearSessionKeys, loadSessionKey, saveSessionKey } from '../lib/sessionKeys'
import { ACCOUNT_STORAGE_KEY, currentAccountOwner, normalizeSiteUrl } from '../lib/utils'
import { useSettingsStore } from './settings'

const ACCOUNT_KEY = ACCOUNT_STORAGE_KEY
const PAT_KEY = 'halo-lite-writer-pat'

interface AccountRecord {
  siteUrl: string
  username: string
  salt: string
  fingerprint?: string
}

interface EncryptedRecord {
  iv: string
  data: string
  salt: string
  updatedAt: number
}

interface LoginInput {
  siteUrl: string
  username: string
  password: string
}

interface ConfigureInput extends LoginInput {
  token: string
}

function readAccount(): AccountRecord | null {
  try {
    const saved = localStorage.getItem(ACCOUNT_KEY)
    if (!saved) return null
    const parsed = JSON.parse(saved) as AccountRecord
    if (!parsed.siteUrl || !parsed.username || !parsed.salt) return null
    return parsed
  } catch {
    return null
  }
}

function writeAccount(record: AccountRecord): void {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(record))
}

function readEncryptedPat(): EncryptedRecord | null {
  try {
    const saved = localStorage.getItem(PAT_KEY)
    if (!saved) return null
    const parsed = JSON.parse(saved) as EncryptedRecord
    if (!parsed.iv || !parsed.data || !parsed.salt) return null
    return parsed
  } catch {
    return null
  }
}

function writeEncryptedPat(record: EncryptedRecord): void {
  localStorage.setItem(PAT_KEY, JSON.stringify(record))
}

async function decryptToken(password: string, payload: { salt: string; iv: string; data: string }): Promise<string> {
  try {
    const key = await deriveKey(password, payload.salt)
    return await decryptText(payload, key)
  } catch {
    return ''
  }
}

export const useAuthStore = defineStore('auth', () => {
  const siteUrl = ref(readAccount()?.siteUrl ?? '')
  const username = ref(readAccount()?.username ?? '')
  const token = ref('')
  const loggedIn = ref(false)
  const busy = ref(false)
  let sessionKey: CryptoKey | null = null
  let lookupFingerprint: string | null = null

  const maskedToken = computed(() => maskToken(token.value))
  const needsToken = computed(() => loggedIn.value && !token.value)

  async function login(input: LoginInput): Promise<void> {
    busy.value = true
    try {
      const normalized = normalizeSiteUrl(input.siteUrl)
      if (!normalized) throw new Error('请输入 Halo 站点地址')
      if (!globalThis.crypto?.subtle) throw new Error('当前环境不支持加密接口，请通过 HTTPS 访问本应用')
      new URL(normalized)
      const name = input.username.trim()
      if (!name) throw new Error('请输入 Halo 用户名')

      const fingerprint = await accountFingerprint(normalized, name, input.password)
      const account = readAccount()
      const sameAccount = account?.siteUrl === normalized
        && account.username.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
      let salt = sameAccount ? account.salt : randomSalt()

      // Halo 不支持 Basic Auth，密码校验通过表单登录完成。
      await verifyHaloPassword(name, input.password)

      // 指纹由密码参与计算，不知道密码就无法定位服务器上的密文记录。
      let remote: { salt: string; iv: string; data: string } | null = null
      try {
        remote = await fetchStoredPat(fingerprint)
      } catch {
        remote = null
      }

      let resolved = ''
      if (remote) {
        salt = remote.salt
        resolved = await decryptToken(input.password, remote)
        if (resolved) writeEncryptedPat({ iv: remote.iv, data: remote.data, salt, updatedAt: Date.now() })
      }
      if (!resolved) {
        const local = readEncryptedPat()
        if (local && local.salt === salt) resolved = await decryptToken(input.password, local)
      }

      sessionKey = await deriveKey(input.password, salt)
      lookupFingerprint = fingerprint
      writeAccount({ siteUrl: normalized, username: name, salt, fingerprint })
      siteUrl.value = normalized
      username.value = name
      token.value = resolved
      loggedIn.value = true

      // 不可导出密钥写入 IndexedDB，刷新页面后可直接恢复会话，无需再次输入密码。
      try {
        await saveSessionKey(currentAccountOwner(), sessionKey)
      } catch {
        // 存储失败时退化为每次刷新重新登录
      }

      useSettingsStore().setSession(normalized, resolved)

      // 用同一把会话密钥同步账号级数据（配置 + 草稿），实现跨设备续编。
      setAccountSession(sessionKey, fingerprint)

      // 账号切换后重置草稿视图，避免看到上一账号的本地草稿。
      const { useDraftStore } = await import('./drafts')
      useDraftStore().reset()
      void syncAccountFromServer().catch(() => undefined)
    } finally {
      busy.value = false
    }
  }

  /** 查询服务器账号库：该用户名是否已绑定站点域名。 */
  async function lookupSite(name: string): Promise<string | null> {
    const username = name.trim()
    if (!username) throw new Error('请输入 Halo 用户名')
    const bound = await lookupBoundAccount(username)
    return bound?.siteUrl ?? null
  }

  /**
   * 首次配置：校验 PAT 与账号密码，绑定站点域名并把加密后的 PAT 保存到服务器。
   * PAT 校验失败可区分「未配置 /halo-api 反向代理」与「令牌无效」。
   */
  async function configure(input: ConfigureInput): Promise<void> {
    busy.value = true
    try {
      const normalized = normalizeSiteUrl(input.siteUrl)
      if (!normalized) throw new Error('请输入 Halo 站点地址')
      try {
        new URL(normalized)
      } catch {
        throw new Error('站点地址格式不正确，请填写完整的 https:// 地址')
      }
      if (!globalThis.crypto?.subtle) throw new Error('当前环境不支持加密接口，请通过 HTTPS 访问本应用')
      const name = input.username.trim()
      if (!name) throw new Error('请输入 Halo 用户名')
      if (!input.password) throw new Error('请输入 Halo 密码')
      const pat = input.token.trim()
      if (!pat) throw new Error('请输入个人访问令牌')

      // 先验证 PAT：能提前暴露反向代理未配置、令牌无效等具体原因。
      try {
        await verifyPatToken(pat)
      } catch (error) {
        if (error instanceof HaloApiError && error.status === 401) {
          throw new Error('个人访问令牌无效或已过期，请在 Halo 后台重新创建')
        }
        throw error
      }
      // 再校验 Halo 账号密码：错误时会明确提示「用户名或密码错误」。
      await verifyHaloPassword(name, input.password)

      const fingerprint = await accountFingerprint(normalized, name, input.password)
      const salt = randomSalt()
      const key = await deriveKey(input.password, salt)
      const payload = await encryptText(pat, key)

      // 先写入服务器绑定，失败则不进入登录态，避免出现「本地能登、换设备找不到」的状态。
      try {
        await saveStoredPat(fingerprint, name, { salt, iv: payload.iv, data: payload.data }, normalized)
      } catch (error) {
        throw new Error(error instanceof Error ? `配置写入服务器失败：${error.message}` : '配置写入服务器失败')
      }

      writeEncryptedPat({ iv: payload.iv, data: payload.data, salt, updatedAt: Date.now() })
      writeAccount({ siteUrl: normalized, username: name, salt, fingerprint })
      sessionKey = key
      lookupFingerprint = fingerprint
      siteUrl.value = normalized
      username.value = name
      token.value = pat
      loggedIn.value = true

      try {
        await saveSessionKey(currentAccountOwner(), key)
      } catch {
        // 存储失败时退化为每次刷新重新登录
      }

      useSettingsStore().setSession(normalized, pat)
      setAccountSession(key, fingerprint)

      const { useDraftStore } = await import('./drafts')
      useDraftStore().reset()
      void syncAccountFromServer().catch(() => undefined)
    } finally {
      busy.value = false
    }
  }

  async function saveToken(candidate: string): Promise<{ synced: boolean; warning?: string }> {
    if (!loggedIn.value || !sessionKey) throw new Error('登录状态已失效，请重新登录')
    const value = candidate.trim()
    if (!value) throw new Error('请输入个人访问令牌')
    await verifyPatToken(value)

    const account = readAccount()
    if (!account) throw new Error('登录状态已失效，请重新登录')
    if (!lookupFingerprint) throw new Error('登录状态已失效，请重新登录')
    const payload = await encryptText(value, sessionKey)
    writeEncryptedPat({ iv: payload.iv, data: payload.data, salt: account.salt, updatedAt: Date.now() })
    token.value = value
    useSettingsStore().setToken(value)

    try {
      await saveStoredPat(lookupFingerprint, account.username, {
        salt: account.salt,
        iv: payload.iv,
        data: payload.data,
      }, account.siteUrl)
      return { synced: true }
    } catch (error) {
      return {
        synced: false,
        warning: error instanceof Error ? error.message : '同步到服务器失败',
      }
    }
  }

  let restored = false

  /** 刷新后自动恢复登录：密钥不可导出，只能在本机用于加解密。 */
  async function restore(): Promise<void> {
    if (loggedIn.value || restored) return
    restored = true
    const account = readAccount()
    if (!account) return
    const owner = currentAccountOwner()
    if (!owner) return
    const key = await loadSessionKey(owner)
    if (!key) return
    sessionKey = key
    lookupFingerprint = account.fingerprint ?? null
    siteUrl.value = account.siteUrl
    username.value = account.username
    let resolved = ''
    const local = readEncryptedPat()
    if (local) {
      try {
        resolved = await decryptText(local, key)
      } catch {
        resolved = ''
      }
    }
    // 先写入令牌再置登录态，避免 needsToken 在两者之间短暂为真而闪现 PAT 认证框。
    token.value = resolved
    loggedIn.value = true
    useSettingsStore().setSession(account.siteUrl, resolved)
    if (account.fingerprint) {
      setAccountSession(key, account.fingerprint)
      void syncAccountFromServer().catch(() => undefined)
    }
  }

  function logout(): void {
    sessionKey = null
    lookupFingerprint = null
    clearAccountSession()
    token.value = ''
    loggedIn.value = false
    useSettingsStore().clearSession()
    void clearSessionKeys()
    const account = readAccount()
    if (account) writeAccount({ siteUrl: account.siteUrl, username: account.username, salt: account.salt })
    // 清理 PWA 图片缓存，避免下一账号看到上一账号的私有附件图。
    if (typeof caches !== 'undefined') void caches.delete('halo-writer-images').catch(() => undefined)
  }

  function clearToken(): void {
    token.value = ''
    // 只清除本机密文，登录态与查找指纹保留，否则随后重新保存 PAT 会失败。
    localStorage.removeItem(PAT_KEY)
    useSettingsStore().clearSession()
  }

  return {
    siteUrl,
    username,
    token,
    maskedToken,
    loggedIn,
    needsToken,
    busy,
    login,
    lookupSite,
    configure,
    restore,
    saveToken,
    logout,
    clearToken,
  }
})
