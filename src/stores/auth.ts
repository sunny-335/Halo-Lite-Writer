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
import { fetchStoredPat, saveStoredPat, verifyBasicCredentials, verifyPatToken } from '../lib/halo'
import { normalizeSiteUrl } from '../lib/utils'
import { useSettingsStore } from './settings'

const ACCOUNT_KEY = 'halo-lite-writer-account'
const PAT_KEY = 'halo-lite-writer-pat'

interface AccountRecord {
  siteUrl: string
  username: string
  salt: string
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

export const useAuthStore = defineStore('auth', () => {
  const siteUrl = ref(readAccount()?.siteUrl ?? '')
  const username = ref(readAccount()?.username ?? '')
  const password = ref('')
  const token = ref('')
  const loggedIn = ref(false)
  const busy = ref(false)
  let sessionKey: CryptoKey | null = null

  const maskedToken = computed(() => maskToken(token.value))
  const needsToken = computed(() => loggedIn.value && !token.value)

  async function decryptToken(payload: { salt: string; iv: string; data: string }): Promise<string> {
    if (!password.value) return ''
    const key = await deriveKey(password.value, payload.salt)
    try {
      return await decryptText(payload, key)
    } catch {
      return ''
    }
  }

  async function login(input: LoginInput): Promise<void> {
    busy.value = true
    try {
      const normalized = normalizeSiteUrl(input.siteUrl)
      if (!normalized) throw new Error('请输入 Halo 站点地址')
      if (!globalThis.crypto?.subtle) throw new Error('当前环境不支持加密接口，请通过 HTTPS 访问本应用')
      const name = input.username.trim()
      if (!name) throw new Error('请输入 Halo 用户名')
      if (!input.password) throw new Error('请输入 Halo 密码')
      new URL(normalized)
      await verifyBasicCredentials(name, input.password)

      const fingerprint = await accountFingerprint(normalized, name)
      const account = readAccount()
      const sameAccount = account?.siteUrl === normalized
        && account.username.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
      let salt = sameAccount ? account.salt : randomSalt()

      password.value = input.password
      sessionKey = await deriveKey(input.password, salt)

      let resolved = ''
      const remote = await fetchStoredPat(fingerprint, name, input.password)
      if (remote) {
        salt = remote.salt
        resolved = await decryptToken(remote)
        if (resolved) {
          sessionKey = await deriveKey(input.password, salt)
          writeEncryptedPat({ iv: remote.iv, data: remote.data, salt, updatedAt: Date.now() })
        }
      }
      if (!resolved) {
        const local = readEncryptedPat()
        if (local && local.salt === salt) resolved = await decryptToken(local)
      }

      writeAccount({ siteUrl: normalized, username: name, salt })
      siteUrl.value = normalized
      username.value = name
      token.value = resolved
      loggedIn.value = true

      const settings = useSettingsStore()
      settings.setSession(normalized, resolved)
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
    const payload = await encryptText(value, sessionKey)
    writeEncryptedPat({ iv: payload.iv, data: payload.data, salt: account.salt, updatedAt: Date.now() })
    token.value = value
    useSettingsStore().setToken(value)

    try {
      const fingerprint = await accountFingerprint(account.siteUrl, account.username)
      await saveStoredPat(fingerprint, account.username, password.value, {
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

  function logout(): void {
    sessionKey = null
    token.value = ''
    password.value = ''
    loggedIn.value = false
    useSettingsStore().clearSession()
  }

  function clearToken(): void {
    token.value = ''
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
    saveToken,
    logout,
    clearToken,
  }
})
