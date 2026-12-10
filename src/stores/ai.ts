import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { AiModelLimit, AiProvider, AiSettings } from '../types'
import { createCustomProvider, currentAiOwner, defaultAiSettings, encryptAiPayload } from '../lib/ai'

const STORAGE_KEY = 'haloquill-ai-settings'

/** 账号同步使用的 AI 配置：只含通用设置与供应商元信息，不含密钥。 */
export interface SyncedAiConfig {
  enabled?: boolean
  activeProviderId?: string
  providers?: Array<Partial<AiProvider>>
  temperature?: number
  maxTokens?: number
  keepVoice?: boolean
  deAi?: boolean
}

/** 校验并清理同步回来的模型长度信息，避免异常数据影响请求参数。 */
function sanitizeModelLimits(value: unknown): Record<string, AiModelLimit> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const result: Record<string, AiModelLimit> = {}
  for (const [model, limit] of Object.entries(value as Record<string, unknown>)) {
    if (!limit || typeof limit !== 'object' || Array.isArray(limit)) continue
    const entry = limit as Record<string, unknown>
    const input = typeof entry.input === 'number' && entry.input > 0 ? Math.floor(entry.input) : undefined
    const output = typeof entry.output === 'number' && entry.output > 0 ? Math.floor(entry.output) : undefined
    if (input || output) result[model] = { input, output }
  }
  return Object.keys(result).length ? result : undefined
}

/** 配置变化后触发账号级同步（延迟合并推送）。 */
function notifyAccountSync(): void {
  void import('../lib/accountSync')
    .then(({ scheduleAccountPush }) => scheduleAccountPush())
    .catch(() => undefined)
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

function loadSettings(): AiSettings {
  const defaults = defaultAiSettings()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<AiSettings>
    const saved = Array.isArray(parsed.providers) ? parsed.providers : []
    // 内置预设始终保留（补上新增预设），只覆盖用户填写的密钥与模型。
    const presets = defaults.providers.map((preset) => {
      const existing = saved.find((item) => item.id === preset.id)
      if (!existing) return preset
      return {
        ...preset,
        ...existing,
        models: Array.isArray(existing.models) && existing.models.length ? existing.models : preset.models,
      }
    })
    const extras = saved.filter((item) => !defaults.providers.some((preset) => preset.id === item.id))
    const providers = [...presets, ...extras].filter((item) => item && typeof item.id === 'string')
    return {
      enabled: parsed.enabled !== false,
      activeProviderId: typeof parsed.activeProviderId === 'string' ? parsed.activeProviderId : defaults.activeProviderId,
      providers,
      temperature: clampNumber(parsed.temperature, defaults.temperature, 0, 2),
      maxTokens: clampNumber(parsed.maxTokens, defaults.maxTokens, 128, 8192),
      keepVoice: parsed.keepVoice !== false,
      deAi: parsed.deAi !== false,
    }
  } catch {
    return defaults
  }
}

export const useAiStore = defineStore('ai', () => {
  const settings = ref<AiSettings>(loadSettings())
  // 历史版本可能把明文密钥写进 localStorage，这里立即重写一份不含密钥的数据。
  persist()
  // 旧版本遗留的明文密钥：登录态可用时立即加密上传，成功后从内存清除。
  if (settings.value.providers.some((provider) => provider.apiKey.trim())) {
    void pushProviders()
  }
  const activeProvider = computed<AiProvider | undefined>(() => (
    settings.value.providers.find((provider) => provider.id === settings.value.activeProviderId)
    ?? settings.value.providers[0]
  ))
  const isReady = computed(() => {
    const provider = activeProvider.value
    return Boolean(
      settings.value.enabled
      && provider
      && provider.baseUrl.trim()
      && (provider.apiKey.trim() || provider.hasKey)
      && provider.model.trim(),
    )
  })

  /** 是否已从服务器同步过配置，避免每次打开面板都重复请求。 */
  const loadedFromServer = ref(false)
  let loadingFromServer = false
  let pushTimer: number | undefined

  function persist(): void {
    try {
      // API Key 只保留在当前页面内存中，绝不写入浏览器存储。
      const sanitized: AiSettings = {
        ...settings.value,
        providers: settings.value.providers.map((provider) => ({ ...provider, apiKey: '' })),
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized))
    } catch {
      // 忽略存储失败（隐私模式等）
    }
  }

  function update(patch: Partial<AiSettings>): void {
    settings.value = {
      ...settings.value,
      ...patch,
      temperature: clampNumber(patch.temperature ?? settings.value.temperature, 0.7, 0, 2),
      maxTokens: clampNumber(patch.maxTokens ?? settings.value.maxTokens, 2048, 128, 8192),
    }
    persist()
    notifyAccountSync()
  }

  function updateProvider(id: string, patch: Partial<AiProvider>): void {
    settings.value = {
      ...settings.value,
      providers: settings.value.providers.map((provider) => (
        provider.id === id
          ? {
            ...provider,
            ...patch,
            models: patch.models ?? provider.models,
          }
          : provider
      )),
    }
    persist()
    schedulePush()
    notifyAccountSync()
  }

  function setActiveProvider(id: string): void {
    if (!settings.value.providers.some((provider) => provider.id === id)) return
    update({ activeProviderId: id })
  }

  function addProvider(provider?: AiProvider): AiProvider {
    const created = provider ?? createCustomProvider()
    settings.value = {
      ...settings.value,
      providers: [...settings.value.providers, created],
      activeProviderId: created.id,
    }
    persist()
    schedulePush()
    notifyAccountSync()
    return created
  }

  function removeProvider(id: string): void {
    const target = settings.value.providers.find((provider) => provider.id === id)
    // 内置预设不可删除，只允许删除自定义供应商。
    if (!target || target.kind !== 'custom') return
    const providers = settings.value.providers.filter((provider) => provider.id !== id)
    settings.value = {
      ...settings.value,
      providers,
      activeProviderId: settings.value.activeProviderId === id
        ? (providers[0]?.id ?? '')
        : settings.value.activeProviderId,
    }
    persist()
    schedulePush()
    notifyAccountSync()
  }

  /**
   * 把供应商配置（含密钥）加密后上传到本地服务器。
   * AES-GCM 加密内容、RSA-OAEP 加密临时密钥，请求体里不出现明文 Key；
   * 上传成功后清除浏览器内存中的密钥，后续聊天与模型列表只使用供应商 ID。
   */
  async function pushProviders(): Promise<boolean> {
    const owner = currentAiOwner()
    if (!owner) return false
    const hadKey = settings.value.providers.some((provider) => provider.apiKey.trim())
    try {
      const encrypted = await encryptAiPayload(settings.value.providers)
      const response = await fetch('/app-api/ai/providers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ owner, encrypted }),
      })
      if (!response.ok) return false
      if (hadKey) {
        settings.value = {
          ...settings.value,
          providers: settings.value.providers.map((provider) => ({
            ...provider,
            apiKey: '',
            hasKey: provider.hasKey || Boolean(provider.apiKey),
          })),
        }
        persist()
      }
      return true
    } catch {
      return false
    }
  }

  /** 延迟合并上传，避免连续修改时重复请求。 */
  function schedulePush(): void {
    const owner = currentAiOwner()
    if (!owner) return
    window.clearTimeout(pushTimer)
    pushTimer = window.setTimeout(() => {
      void pushProviders()
    }, 800)
  }

  /** 保存或替换 API Key：立即加密上传，成功后浏览器不再保留明文。 */
  async function saveProviderKey(id: string, apiKey: string): Promise<boolean> {
    const key = apiKey.trim()
    if (!key || !settings.value.providers.some((provider) => provider.id === id)) return false
    settings.value = {
      ...settings.value,
      providers: settings.value.providers.map((provider) => (
        provider.id === id ? { ...provider, apiKey: key } : provider
      )),
    }
    persist()
    const ok = await pushProviders()
    notifyAccountSync()
    return ok
  }

  /** 从本地服务器加载供应商配置（不含密钥），实现跨设备复用与服务器直连。 */
  async function loadFromServer(force = false): Promise<void> {
    const owner = currentAiOwner()
    if (!owner || loadingFromServer) return
    // 旧版本或本会话刚输入的明文密钥先补传一次，成功后会被清除。
    if (settings.value.providers.some((provider) => provider.apiKey.trim())) {
      await pushProviders()
    }
    if (loadedFromServer.value && !force) return
    loadingFromServer = true
    try {
      const response = await fetch(`/app-api/ai/providers?owner=${owner}`, { headers: { Accept: 'application/json' } })
      if (!response.ok) return
      const body = await response.json().catch(() => null) as { providers?: Array<Partial<AiProvider>> } | null
      const remoteList = Array.isArray(body?.providers) ? body!.providers : []
      loadedFromServer.value = true
      if (!remoteList.length) return
      const merged = settings.value.providers.map((provider) => {
        const remote = remoteList.find((item) => item?.id === provider.id)
        if (!remote) return provider
        return {
          ...provider,
          name: typeof remote.name === 'string' && remote.name ? remote.name : provider.name,
          baseUrl: typeof remote.baseUrl === 'string' && remote.baseUrl ? remote.baseUrl : provider.baseUrl,
          model: typeof remote.model === 'string' && remote.model ? remote.model : provider.model,
          models: Array.isArray(remote.models) && remote.models.length
            ? remote.models.filter((model): model is string => typeof model === 'string')
            : provider.models,
          modelLimits: sanitizeModelLimits(remote.modelLimits) ?? provider.modelLimits,
          hasKey: Boolean(remote.hasKey) || provider.hasKey,
        }
      })
      for (const remote of remoteList) {
        if (typeof remote.id !== 'string' || !remote.id || merged.some((item) => item.id === remote.id)) continue
        merged.push({
          id: remote.id,
          name: typeof remote.name === 'string' && remote.name ? remote.name : 'AI 供应商',
          kind: (typeof remote.kind === 'string' ? remote.kind : 'custom') as AiProvider['kind'],
          baseUrl: typeof remote.baseUrl === 'string' ? remote.baseUrl : '',
          apiKey: '',
          model: typeof remote.model === 'string' ? remote.model : '',
          models: Array.isArray(remote.models) ? remote.models.filter((model): model is string => typeof model === 'string') : [],
          modelLimits: sanitizeModelLimits(remote.modelLimits),
          hasKey: Boolean(remote.hasKey),
        })
      }
      settings.value = { ...settings.value, providers: merged }
      persist()
    } catch {
      // 服务器不可用时继续使用本地配置
    } finally {
      loadingFromServer = false
    }
  }

  /**
   * 合并账号同步带回的配置：覆盖通用设置与供应商元信息，
   * 本机已填写的 API Key 永远保留，不会被远端空值清掉。
   */
  function applySyncedConfig(payload: SyncedAiConfig): void {
    const incoming = Array.isArray(payload.providers) ? payload.providers : []
    const merged = settings.value.providers.map((provider) => {
      const remote = incoming.find((item) => item?.id === provider.id)
      if (!remote) return provider
      return {
        ...provider,
        name: typeof remote.name === 'string' && remote.name ? remote.name : provider.name,
        kind: (typeof remote.kind === 'string' ? remote.kind : provider.kind) as AiProvider['kind'],
        baseUrl: typeof remote.baseUrl === 'string' && remote.baseUrl ? remote.baseUrl : provider.baseUrl,
        model: typeof remote.model === 'string' && remote.model ? remote.model : provider.model,
        models: Array.isArray(remote.models) && remote.models.length
          ? remote.models.filter((model): model is string => typeof model === 'string')
          : provider.models,
        modelLimits: sanitizeModelLimits(remote.modelLimits) ?? provider.modelLimits,
        hasKey: provider.hasKey || Boolean(remote.hasKey),
        // 本机密钥不能被同步配置覆盖。
        apiKey: provider.apiKey,
      }
    })
    for (const remote of incoming) {
      if (typeof remote.id !== 'string' || !remote.id || merged.some((item) => item.id === remote.id)) continue
      merged.push({
        id: remote.id,
        name: typeof remote.name === 'string' && remote.name ? remote.name : 'AI 供应商',
        kind: (typeof remote.kind === 'string' ? remote.kind : 'custom') as AiProvider['kind'],
        baseUrl: typeof remote.baseUrl === 'string' ? remote.baseUrl : '',
        apiKey: '',
        model: typeof remote.model === 'string' ? remote.model : '',
        models: Array.isArray(remote.models)
          ? remote.models.filter((model): model is string => typeof model === 'string')
          : [],
        modelLimits: sanitizeModelLimits(remote.modelLimits),
        hasKey: Boolean(remote.hasKey),
      })
    }
    settings.value = {
      ...settings.value,
      enabled: typeof payload.enabled === 'boolean' ? payload.enabled : settings.value.enabled,
      activeProviderId: typeof payload.activeProviderId === 'string' && merged.some((item) => item.id === payload.activeProviderId)
        ? payload.activeProviderId
        : settings.value.activeProviderId,
      providers: merged,
      temperature: clampNumber(payload.temperature, settings.value.temperature, 0, 2),
      maxTokens: clampNumber(payload.maxTokens, settings.value.maxTokens, 128, 8192),
      keepVoice: typeof payload.keepVoice === 'boolean' ? payload.keepVoice : settings.value.keepVoice,
      deAi: typeof payload.deAi === 'boolean' ? payload.deAi : settings.value.deAi,
    }
    persist()
  }

  return { settings, activeProvider, isReady, update, updateProvider, saveProviderKey, setActiveProvider, addProvider, removeProvider, loadFromServer, applySyncedConfig }
})
