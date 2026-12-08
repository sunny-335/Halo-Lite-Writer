import { ref } from 'vue'
import { defineStore } from 'pinia'
import { detectMomentsSupport } from '../lib/moments'
import { useSettingsStore } from './settings'

/** 「瞬间」是可选插件，只有检测到已安装并启用时才在导航中出现。 */
export const useMomentsStore = defineStore('moments', () => {
  const supported = ref(false)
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
      supported.value = await detectMomentsSupport(settings.config)
    } catch {
      supported.value = false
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
