import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { HaloSettings } from '../types'
import { normalizeSiteUrl } from '../lib/utils'

const STORAGE_KEY = 'halo-lite-writer-settings'

const defaults: HaloSettings = {
  siteUrl: '',
  authMode: 'pat',
  token: '',
  username: '',
  password: '',
  s3PresignEndpoint: '',
}

function loadSettings(): HaloSettings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? { ...defaults, ...JSON.parse(saved) } : { ...defaults }
  } catch {
    return { ...defaults }
  }
}

export const useSettingsStore = defineStore('settings', () => {
  const config = ref<HaloSettings>(loadSettings())
  const isConfigured = computed(() => Boolean(
    config.value.siteUrl && (
      config.value.authMode === 'pat'
        ? config.value.token
        : config.value.username && config.value.password
    ),
  ))

  function validate(candidate: HaloSettings): HaloSettings {
    const normalized = { ...candidate, siteUrl: normalizeSiteUrl(candidate.siteUrl) }
    if (!normalized.siteUrl) throw new Error('请输入 Halo 站点地址')
    const url = new URL(normalized.siteUrl)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('站点地址仅支持 HTTP 或 HTTPS')
    if (normalized.authMode === 'pat' && !normalized.token.trim()) throw new Error('请输入个人访问令牌')
    if (normalized.authMode === 'basic' && (!normalized.username.trim() || !normalized.password)) {
      throw new Error('请输入 Basic Auth 用户名和密码')
    }
    if (normalized.s3PresignEndpoint && !normalized.s3PresignEndpoint.startsWith('/')) {
      throw new Error('S3 预签名接口需使用 / 开头的相对路径')
    }
    return normalized
  }

  function save(candidate: HaloSettings): void {
    config.value = validate(candidate)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config.value))
  }

  return { config, isConfigured, save, validate }
})
