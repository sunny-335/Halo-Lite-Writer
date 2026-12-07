import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { HaloSettings, ShortcutMap } from '../types'
import { normalizeSiteUrl } from '../lib/utils'
import { DEFAULT_SHORTCUTS } from '../lib/shortcuts'

const STORAGE_KEY = 'halo-lite-writer-settings'

const defaults: HaloSettings = {
  siteUrl: '',
  token: '',
  storagePolicy: '',
  shortcuts: { ...DEFAULT_SHORTCUTS },
}

interface PersistedSettings {
  siteUrl: string
  storagePolicy: string
  shortcuts: ShortcutMap
}

function loadSettings(): HaloSettings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return { ...defaults, shortcuts: { ...DEFAULT_SHORTCUTS } }
    const parsed = JSON.parse(saved) as Partial<PersistedSettings> & Record<string, unknown>
    const hasLegacySecret = 'token' in parsed || 'password' in parsed || 'username' in parsed || 'authMode' in parsed
    delete parsed.token
    delete parsed.password
    delete parsed.username
    delete parsed.authMode
    const migrated: HaloSettings = {
      ...defaults,
      siteUrl: typeof parsed.siteUrl === 'string' ? parsed.siteUrl : '',
      storagePolicy: typeof parsed.storagePolicy === 'string' ? parsed.storagePolicy : '',
      token: '',
      shortcuts: { ...DEFAULT_SHORTCUTS, ...parsed.shortcuts },
    }
    if (hasLegacySecret) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        siteUrl: migrated.siteUrl,
        storagePolicy: migrated.storagePolicy,
        shortcuts: migrated.shortcuts,
      }))
    }
    return migrated
  } catch {
    return { ...defaults, shortcuts: { ...DEFAULT_SHORTCUTS } }
  }
}

function persist(config: HaloSettings): void {
  const payload: PersistedSettings = {
    siteUrl: config.siteUrl,
    storagePolicy: config.storagePolicy,
    shortcuts: config.shortcuts,
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
}

export const useSettingsStore = defineStore('settings', () => {
  const config = ref<HaloSettings>(loadSettings())
  const isConfigured = computed(() => Boolean(config.value.siteUrl && config.value.token))

  function validate(candidate: HaloSettings): HaloSettings {
    const normalized: HaloSettings = {
      ...candidate,
      siteUrl: normalizeSiteUrl(candidate.siteUrl),
      token: candidate.token.trim(),
      shortcuts: { ...candidate.shortcuts },
    }
    if (!normalized.siteUrl) throw new Error('请输入 Halo 站点地址')
    const url = new URL(normalized.siteUrl)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('站点地址仅支持 HTTP 或 HTTPS')
    const shortcuts = Object.values(normalized.shortcuts).filter(Boolean)
    if (new Set(shortcuts).size !== shortcuts.length) throw new Error('快捷键不能重复，请检查设置')
    return normalized
  }

  function save(candidate: HaloSettings): void {
    config.value = validate(candidate)
    persist(config.value)
  }

  function update(patch: Partial<Omit<HaloSettings, 'token'>>): void {
    config.value = validate({ ...config.value, ...patch })
    persist(config.value)
  }

  function setSession(siteUrl: string, token: string): void {
    config.value = validate({ ...config.value, siteUrl, token })
    persist(config.value)
  }

  function setToken(token: string): void {
    config.value = { ...config.value, token: token.trim() }
  }

  function clearSession(): void {
    config.value = { ...config.value, token: '' }
  }

  return { config, isConfigured, save, update, setSession, setToken, clearSession, validate }
})
