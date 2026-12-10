import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { AiProvider, AiSettings } from '../types'
import { createCustomProvider, currentAiOwner, defaultAiSettings } from '../lib/ai'

const STORAGE_KEY = 'haloquill-ai-settings'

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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings.value))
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
  }

  function updateProvider(id: string, patch: Partial<AiProvider>): void {
    settings.value = {
      ...settings.value,
      providers: settings.value.providers.map((provider) => (
        provider.id === id
          ? {
            ...provider,
            ...patch,
            // 新填写的密钥视为已保存到服务器，后续聊天只传供应商 ID。
            ...(patch.apiKey && patch.apiKey.trim() ? { hasKey: true } : {}),
            models: patch.models ?? provider.models,
          }
          : provider
      )),
    }
    persist()
    schedulePush()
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
  }

  /** 把供应商配置（含密钥）加密保存到本地服务器；浏览器不回读密钥。 */
  function schedulePush(): void {
    const owner = currentAiOwner()
    if (!owner) return
    window.clearTimeout(pushTimer)
    pushTimer = window.setTimeout(() => {
      const current = currentAiOwner()
      if (!current) return
      void fetch('/app-api/ai/providers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ owner: current, providers: settings.value.providers }),
      }).catch(() => undefined)
    }, 800)
  }

  /** 从本地服务器加载供应商配置（不含密钥），实现跨设备复用与服务器直连。 */
  async function loadFromServer(force = false): Promise<void> {
    const owner = currentAiOwner()
    if (!owner || loadingFromServer) return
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

  return { settings, activeProvider, isReady, update, updateProvider, setActiveProvider, addProvider, removeProvider, loadFromServer }
})
