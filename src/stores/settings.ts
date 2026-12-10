import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { HaloSettings, LoadMode, ShortcutMap } from '../types'
import { normalizeSiteUrl } from '../lib/utils'
import { DEFAULT_SHORTCUTS } from '../lib/shortcuts'
import { DEFAULT_EXPORT_NAME_FIELDS, EXPORT_NAME_FIELDS, type ExportNameField } from '../lib/markdown'

const STORAGE_KEY = 'halo-lite-writer-settings'
const EXPORT_NAME_KEY = 'halo-lite-writer-export-name-fields'

function loadExportNameFields(): ExportNameField[] {
  try {
    const raw = localStorage.getItem(EXPORT_NAME_KEY)
    if (!raw) return [...DEFAULT_EXPORT_NAME_FIELDS]
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [...DEFAULT_EXPORT_NAME_FIELDS]
    const allowed = new Set(EXPORT_NAME_FIELDS.map((item) => item.value))
    const fields = parsed.filter((value): value is ExportNameField => typeof value === 'string' && allowed.has(value as ExportNameField))
    return fields.length ? fields : [...DEFAULT_EXPORT_NAME_FIELDS]
  } catch {
    return [...DEFAULT_EXPORT_NAME_FIELDS]
  }
}

const defaults: HaloSettings = {
  siteUrl: '',
  token: '',
  storagePolicy: '',
  shortcuts: { ...DEFAULT_SHORTCUTS },
  loadMode: 'click',
}

interface PersistedSettings {
  siteUrl: string
  storagePolicy: string
  shortcuts: ShortcutMap
  loadMode: LoadMode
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
      loadMode: parsed.loadMode === 'scroll' ? 'scroll' : 'click',
    }
    if (hasLegacySecret) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        siteUrl: migrated.siteUrl,
        storagePolicy: migrated.storagePolicy,
        shortcuts: migrated.shortcuts,
        loadMode: migrated.loadMode,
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
    loadMode: config.loadMode,
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
}

/** 配置变化后触发账号级同步（延迟合并推送）。 */
function notifyConfigChange(): void {
  void import('../lib/accountSync')
    .then(({ scheduleAccountPush }) => scheduleAccountPush())
    .catch(() => undefined)
}

export const useSettingsStore = defineStore('settings', () => {
  const config = ref<HaloSettings>(loadSettings())
  const exportNameFields = ref<ExportNameField[]>(loadExportNameFields())
  const isConfigured = computed(() => Boolean(config.value.siteUrl && config.value.token))

  function setExportNameFields(fields: ExportNameField[]): void {
    // 至少保留一个字段，且只接受合法值。
    const allowed = new Set(EXPORT_NAME_FIELDS.map((item) => item.value))
    const next = fields.filter((value) => allowed.has(value))
    exportNameFields.value = next.length ? next : [...DEFAULT_EXPORT_NAME_FIELDS]
    try {
      localStorage.setItem(EXPORT_NAME_KEY, JSON.stringify(exportNameFields.value))
    } catch {
      // 忽略写入失败
    }
    notifyConfigChange()
  }

  function validate(candidate: HaloSettings): HaloSettings {
    const normalized: HaloSettings = {
      ...candidate,
      siteUrl: normalizeSiteUrl(candidate.siteUrl),
      token: candidate.token.trim(),
      shortcuts: { ...candidate.shortcuts },
      loadMode: candidate.loadMode === 'scroll' ? 'scroll' : 'click',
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
    notifyConfigChange()
  }

  function update(patch: Partial<Omit<HaloSettings, 'token'>>): void {
    config.value = validate({ ...config.value, ...patch })
    persist(config.value)
    notifyConfigChange()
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

  return { config, isConfigured, exportNameFields, setExportNameFields, save, update, setSession, setToken, clearSession, validate }
})
