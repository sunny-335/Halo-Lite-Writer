import { db, saveDraftRecord } from '../db'
import { decryptText, encryptText } from './crypto'
import { fetchAccountData, pushAccountData, type AccountItem } from './halo'
import { currentAccountOwner } from './utils'
import type { Draft, LoadMode, ShortcutMap } from '../types'
import type { ExportNameField } from './markdown'
import type { SyncedAiConfig } from '../stores/ai'

/**
 * 账号级云同步：把「配置 + 本地草稿」以 AES-GCM 密文同步到程序服务器，
 * 让同一账号在其它设备/浏览器登录后可以直接继续编辑。
 *
 * 服务器只保存密文，密钥由登录密码派生（与加密 PAT 使用的是同一把会话密钥），
 * 因此换设备时必须使用相同的站点、用户名和密码登录。
 */

interface SyncSession {
  key: CryptoKey
  fingerprint: string
}

interface PushIndex {
  configStamp: number
  drafts: Record<string, number>
}

/** 账号级同步的配置结构：只包含与设备无关的用户设置，不含站点令牌与 AI 密钥。 */
interface SyncedConfig {
  storagePolicy?: string
  shortcuts?: ShortcutMap
  loadMode?: LoadMode
  exportNameFields?: ExportNameField[]
  theme?: string
  ai?: SyncedAiConfig
}

const PUSH_DELAY = 4000
const PUSH_INDEX_PREFIX = 'halo-lite-writer-sync-index:'

let session: SyncSession | null = null
let pushTimer: number | null = null
let pushing: Promise<void> | null = null
let pendingPush = false

export function setAccountSession(key: CryptoKey, fingerprint: string): void {
  session = { key, fingerprint }
}

export function clearAccountSession(): void {
  session = null
  if (pushTimer) {
    window.clearTimeout(pushTimer)
    pushTimer = null
  }
}

function indexKey(fingerprint: string): string {
  return `${PUSH_INDEX_PREFIX}${fingerprint}`
}

function readIndex(fingerprint: string): PushIndex {
  try {
    const raw = localStorage.getItem(indexKey(fingerprint))
    if (!raw) return { configStamp: 0, drafts: {} }
    const parsed = JSON.parse(raw) as Partial<PushIndex>
    return {
      configStamp: Number(parsed.configStamp) || 0,
      drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts as Record<string, number> : {},
    }
  } catch {
    return { configStamp: 0, drafts: {} }
  }
}

function writeIndex(fingerprint: string, index: PushIndex): void {
  try {
    localStorage.setItem(indexKey(fingerprint), JSON.stringify(index))
  } catch {
    // 忽略索引写入失败，下次会重新推送
  }
}

function isDraft(value: unknown): value is Draft {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<Draft>
  return typeof record.id === 'string' && typeof record.title === 'string' && typeof record.updatedAt === 'number'
}

/** 把本机相对上次推送有变化的数据写入服务器（增量）。 */
async function pushOnce(): Promise<void> {
  const active = session
  if (!active) return
  const index = readIndex(active.fingerprint)
  const owner = currentAccountOwner()
  // 只推送当前账号的草稿：其它账号的草稿留在本机，避免被加密后写到当前账号名下。
  const drafts = (await db.drafts.toArray())
    .filter((draft) => !draft.owner || draft.owner === owner)
  const items: AccountItem[] = []
  const nextIndex: PushIndex = { configStamp: index.configStamp, drafts: { ...index.drafts } }

  for (const draft of drafts) {
    if (index.drafts[draft.id] === draft.updatedAt) continue
    const payload = await encryptText(JSON.stringify(draft), active.key)
    items.push({ kind: 'draft', key: draft.id, iv: payload.iv, data: payload.data, updatedAt: draft.updatedAt })
  }

  // 配置单独一条：同步所有与设备无关的设置。站点地址由登录决定，令牌与 AI 密钥单独加密保存。
  const { useSettingsStore } = await import('../stores/settings')
  const { useAiStore } = await import('../stores/ai')
  const { useThemeStore } = await import('../stores/theme')
  const settings = useSettingsStore()
  const aiSettings = useAiStore().settings
  const config: SyncedConfig = {
    storagePolicy: settings.config.storagePolicy,
    shortcuts: settings.config.shortcuts,
    loadMode: settings.config.loadMode,
    exportNameFields: settings.exportNameFields,
    theme: useThemeStore().mode,
    ai: {
      enabled: aiSettings.enabled,
      activeProviderId: aiSettings.activeProviderId,
      // 密钥只保存在 AI 专用加密存储里，这里仅同步供应商元信息。
      providers: aiSettings.providers.map((provider) => ({
        id: provider.id,
        name: provider.name,
        kind: provider.kind,
        baseUrl: provider.baseUrl,
        model: provider.model,
        models: provider.models,
        modelLimits: provider.modelLimits,
        hasKey: provider.hasKey,
      })),
      temperature: aiSettings.temperature,
      maxTokens: aiSettings.maxTokens,
      keepVoice: aiSettings.keepVoice,
      deAi: aiSettings.deAi,
    },
  }
  const configStamp = index.configStamp || 0
  const encodedConfig = JSON.stringify(config)
  const lastConfig = localStorage.getItem(`${indexKey(active.fingerprint)}:config`)
  if (lastConfig !== encodedConfig || !configStamp) {
    const payload = await encryptText(encodedConfig, active.key)
    const stamp = Date.now()
    items.push({ kind: 'config', key: 'config', iv: payload.iv, data: payload.data, updatedAt: stamp })
    nextIndex.configStamp = stamp
    try {
      localStorage.setItem(`${indexKey(active.fingerprint)}:config`, encodedConfig)
    } catch {
      // ignore
    }
  }

  const alive = new Set(drafts.map((draft) => draft.id))
  const removed = Object.keys(index.drafts)
    .filter((id) => !alive.has(id))
    .map((id) => ({ kind: 'draft' as const, key: id }))
  for (const entry of removed) delete nextIndex.drafts[entry.key]
  for (const item of items) {
    if (item.kind === 'draft') nextIndex.drafts[item.key] = item.updatedAt
  }

  if (!items.length && !removed.length) return
  await pushAccountData(active.fingerprint, { items, removed })
  writeIndex(active.fingerprint, nextIndex)
}

/** 合并远端数据到本机，返回是否有变化。 */
export async function pullAccountState(): Promise<boolean> {
  const active = session
  if (!active) return false
  const owner = currentAccountOwner()
  if (!owner) return false

  let items: AccountItem[]
  try {
    items = await fetchAccountData(active.fingerprint)
  } catch {
    // 数据服务未部署或网络不可用时，静默退化为纯本地模式。
    return false
  }
  if (!items.length) return false

  const index = readIndex(active.fingerprint)
  let changed = false

  for (const item of items) {
    let plain: string
    try {
      plain = await decryptText(item, active.key)
    } catch {
      continue
    }
    if (item.kind === 'draft') {
      let remote: unknown
      try {
        remote = JSON.parse(plain)
      } catch {
        continue
      }
      if (!isDraft(remote)) continue
      const local = await db.drafts.get(remote.id)
      index.drafts[remote.id] = Math.max(index.drafts[remote.id] ?? 0, remote.updatedAt)
      if (local) {
        // 本机还有未同步的编辑时保留本机内容，避免云端旧快照覆盖正在写的内容。
        if (['local', 'error', 'syncing'].includes(local.syncStatus)) continue
        if (remote.updatedAt <= local.updatedAt) continue
      }
      const merged: Draft = { ...remote, owner: remote.owner || owner }
      await saveDraftRecord(merged, false)
      changed = true
      continue
    }

    // 配置：只有在其它设备比本机更晚推送时才覆盖，避免把本机设置改回去。
    if (item.updatedAt <= index.configStamp) continue
    let config: SyncedConfig | null = null
    try {
      config = JSON.parse(plain) as SyncedConfig
    } catch {
      continue
    }
    if (!config) continue
    const { useSettingsStore } = await import('../stores/settings')
    const settings = useSettingsStore()
    const patch: { storagePolicy?: string; shortcuts?: ShortcutMap; loadMode?: LoadMode } = {}
    if (typeof config.storagePolicy === 'string' && config.storagePolicy !== settings.config.storagePolicy) {
      patch.storagePolicy = config.storagePolicy
    }
    if (config.shortcuts && typeof config.shortcuts === 'object') {
      patch.shortcuts = { ...settings.config.shortcuts, ...config.shortcuts }
    }
    if (config.loadMode === 'scroll' || config.loadMode === 'click') {
      patch.loadMode = config.loadMode
    }
    if (Object.keys(patch).length) {
      try {
        settings.update(patch)
        changed = true
      } catch {
        // 校验失败时忽略远端配置
      }
    }
    if (Array.isArray(config.exportNameFields) && config.exportNameFields.length) {
      settings.setExportNameFields(config.exportNameFields)
      changed = true
    }
    if (config.theme === 'system' || config.theme === 'light' || config.theme === 'dark' || config.theme === 'auto') {
      const { useThemeStore } = await import('../stores/theme')
      useThemeStore().setMode(config.theme)
      changed = true
    }
    if (config.ai && typeof config.ai === 'object') {
      const { useAiStore } = await import('../stores/ai')
      useAiStore().applySyncedConfig(config.ai)
      changed = true
    }
    index.configStamp = item.updatedAt
    // 记录已应用的配置快照，避免本机随后把同样的配置再推一次。
    try {
      localStorage.setItem(`${indexKey(active.fingerprint)}:config`, JSON.stringify(config))
    } catch {
      // ignore
    }
  }

  // 彻底删除跨端传播：服务器已不存在、但本机索引里曾同步过的草稿，说明在其它端被彻底删除，本机也清除。
  // 只清除已与云端一致（无未保存改动）的副本，避免覆盖正在编辑的内容。
  const serverKeys = new Set(items.filter((item) => item.kind === 'draft').map((item) => item.key))
  const allLocal = await db.drafts.toArray()
  for (const draft of allLocal) {
    if (!index.drafts[draft.id]) continue
    if (serverKeys.has(draft.id)) continue
    if (draft.syncStatus !== 'saved' && draft.syncStatus !== 'published') continue
    await db.drafts.delete(draft.id)
    delete index.drafts[draft.id]
    changed = true
  }

  writeIndex(active.fingerprint, index)
  return changed
}

/** 合并远端数据后刷新草稿列表。 */
export async function syncAccountFromServer(): Promise<boolean> {
  const changed = await pullAccountState()
  if (changed) {
    const { useDraftStore } = await import('../stores/drafts')
    await useDraftStore().refreshList()
  }
  // 登录后补一次配置推送：让新版本新增的配置项（加载方式、AI 设置等）尽快上传到账号。
  scheduleAccountPush()
  return changed
}

async function runPush(): Promise<void> {
  if (pushing) {
    pendingPush = true
    return
  }
  pushing = pushOnce()
    .catch(() => undefined)
    .finally(() => {
      pushing = null
      if (pendingPush) {
        pendingPush = false
        void runPush()
      }
    })
  await pushing
}

/** 本地数据发生变化后延迟推送，避免每次输入都请求服务器。 */
export function scheduleAccountPush(): void {
  if (!session) return
  if (pushTimer) window.clearTimeout(pushTimer)
  pushTimer = window.setTimeout(() => {
    pushTimer = null
    void runPush()
  }, PUSH_DELAY)
}

/** 立即推送（页面隐藏/关闭前调用）。 */
export function flushAccountPush(): void {
  if (!session) return
  if (pushTimer) {
    window.clearTimeout(pushTimer)
    pushTimer = null
  }
  void runPush()
}
