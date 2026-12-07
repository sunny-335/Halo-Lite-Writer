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
import { fetchStoredPat, saveStoredPat, verifyHaloPassword, verifyPatToken } from '../lib/halo'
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
      })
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
    restore,
    saveToken,
    logout,
    clearToken,
  }
})
