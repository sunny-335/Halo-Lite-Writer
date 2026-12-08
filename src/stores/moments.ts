import { ref } from 'vue'
import { defineStore } from 'pinia'
import { detectMomentsSupport } from '../lib/moments'
import { currentAccountOwner } from '../lib/utils'
import { useSettingsStore } from './settings'

const CACHE_PREFIX = 'halo-lite-writer-moments'

/**
 * 检测结果按账号缓存到本地：打开应用时先同步读缓存渲染菜单，
 * 再由后台请求校正，避免「瞬间」菜单项要等网络请求回来才出现。
 */
function cacheKey(): string {
  const settings = useSettingsStore()
  const owner = currentAccountOwner() || settings.config.siteUrl
  return owner ? `${CACHE_PREFIX}:${owner}` : ''
}

function readCache(): boolean {
  try {
    const key = cacheKey()
    return key ? localStorage.getItem(key) === '1' : false
  } catch {
    return false
  }
}

function writeCache(supported: boolean): void {
  try {
    const key = cacheKey()
    if (!key) return
    if (supported) localStorage.setItem(key, '1')
    else localStorage.removeItem(key)
  } catch {
    // 本地存储不可用时忽略，只影响首屏菜单的出现时机。
  }
}

/** 「瞬间」是可选插件，只有检测到已安装并启用时才在导航中出现。 */
export const useMomentsStore = defineStore('moments', () => {
  const supported = ref(readCache())
  const checked = ref(false)
  const checking = ref(false)

  async function detect(force = false): Promise<void> {
    if (checking.value) return
    if (checked.value && !force) return
    const settings = useSettingsStore()
    if (!settings.isConfigured) {
      supported.value = false
      checked.value = true
      return
    }
    checking.value = true
    try {
      const result = await detectMomentsSupport(settings.config)
      supported.value = result
      writeCache(result)
    } finally {
      checked.value = true
      checking.value = false
    }
  }

  function reset(): void {
    supported.value = false
    checked.value = false
  }

  return { supported, checked, checking, detect, reset }
})
