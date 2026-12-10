import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { showFailToast, showLoadingToast, showSuccessToast } from 'vant'
import type { Draft, DraftSnapshot, HaloPost, PendingAction, PostSettingsValue } from '../types'
import { db, deleteDraftRecord, listDeletedDrafts, listDrafts, listSnapshots, saveDraftRecord } from '../db'
import { createId, currentAccountOwner, hasDraftContent } from '../lib/utils'
import { HaloApiError, deleteRemotePost, saveDraftToHalo, fetchPostContent, fetchRemotePost, fetchRemotePosts, postVersion, unwrapListedPost } from '../lib/halo'
import { scheduleAccountPush, syncAccountFromServer } from '../lib/accountSync'
import { useSettingsStore } from './settings'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function emptyContent(): object {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请重试'
}

function hasMeaningfulDraft(draft: Draft): boolean {
  return hasDraftContent(draft.title, draft.html) || Boolean(
    draft.slug.trim() || draft.cover || draft.excerpt || draft.publishTime || draft.pinned
    || draft.categories.length || draft.tags.length || draft.priority
    || draft.allowComment === false || (draft.visible && draft.visible !== 'PUBLIC')
    || draft.excerptAutoGenerate === false,
  )
}

function visibleToCurrentAccount(draft: Draft): boolean {
  const owner = currentAccountOwner()
  return !draft.owner || draft.owner === owner
}

/** 两份草稿内容是否完全一致（用于重复合并时判断是否以已同步副本为准）。 */
function sameDraftContent(a: Draft, b: Draft): boolean {
  return a.html === b.html && a.title === b.title && a.slug === b.slug
}

/** 从重复草稿里挑出应保留的一份：内容相同时优先已关联 Halo 的副本，否则取修改时间较新的。 */
function preferredDraft(a: Draft, b: Draft): Draft {
  if (sameDraftContent(a, b)) {
    const aSynced = a.syncStatus === 'saved' || a.syncStatus === 'published'
    const bSynced = b.syncStatus === 'saved' || b.syncStatus === 'published'
    if (aSynced !== bSynced) return aSynced ? a : b
    if (Boolean(a.lastSyncedAt) !== Boolean(b.lastSyncedAt)) return a.lastSyncedAt ? a : b
  }
  return b.updatedAt > a.updatedAt ? b : a
}

export const useDraftStore = defineStore('drafts', () => {
  const drafts = ref<Draft[]>([])
  const deletedDrafts = ref<Draft[]>([])
  const currentDraft = ref<Draft | null>(null)
  const initialized = ref(false)
  const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
  /** 最近一次成功同步（推送或拉取）的时间，用于文章页展示同步状态。 */
  const lastSyncAt = ref(0)
  /** 最近一次自动拉取远端草稿的时间：短时间内重复进入文章页不再重复请求。 */
  let lastPullAt = 0
  const MIN_PULL_INTERVAL = 60_000
  /** 拉取进行中的标志：避免 onMounted / focus / syncAll 并发重入导致同一篇文章被导入两次。 */
  let pulling = false
  /** 本地草稿列表：已发布且没有新改动的文章自动移出，统一在「Halo 文章」中管理。 */
  const activeDrafts = computed(() => drafts.value.filter((draft) => draft.syncStatus !== 'published'))

  async function refreshList(): Promise<void> {
    // 本地草稿按账号隔离，换号登录后看不到上一账号的内容。
    // 按 id 去重兜底：正常情况下 IndexedDB 主键唯一不会重复，这里防御并发写入导致的内存列表重复。
    const dedupe = (list: Draft[]) => {
      const seen = new Set<string>()
      return list.filter((draft) => (seen.has(draft.id) ? false : (seen.add(draft.id), true)))
    }
    drafts.value = dedupe((await listDrafts()).filter(visibleToCurrentAccount))
    deletedDrafts.value = dedupe((await listDeletedDrafts()).filter(visibleToCurrentAccount))
  }

  function reset(): void {
    initialized.value = false
    currentDraft.value = null
    drafts.value = []
    deletedDrafts.value = []
    saveState.value = 'idle'
    lastSyncAt.value = 0
  }

  async function initialize(): Promise<void> {
    if (initialized.value) return
    const interrupted = await db.drafts.where('syncStatus').equals('syncing').toArray()
    for (const draft of interrupted) {
      draft.syncStatus = 'error'
      draft.lastSyncError = '上次同步被中断，请重试'
      await saveDraftRecord(draft, false)
    }
    const blankDrafts = await db.drafts.filter((draft) => !draft.lastSyncedAt && !hasMeaningfulDraft(draft)).toArray()
    for (const draft of blankDrafts) await deleteDraftRecord(draft.id)
    await refreshList()
    // 历史数据里可能存在同一篇文章的多份副本，启动时先合并，避免同步时互相冲突。
    if (await dedupeLocalDrafts()) await refreshList()
    initialized.value = true
  }

  function replaceInList(draft: Draft): void {
    const index = drafts.value.findIndex((item) => item.id === draft.id)
    const copy = clone(draft)
    if (index >= 0) drafts.value.splice(index, 1, copy)
    else drafts.value.unshift(copy)
    drafts.value.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  /**
   * 合并同一篇文章的重复副本：文章名或别名相同的草稿视为同一篇。
   * 保留一份（内容一致时优先已同步副本，否则以修改时间较新的为准），其余移入回收站，
   * 避免多份副本同时推送时互相覆盖或触发 Halo 的别名冲突。
   */
  async function dedupeLocalDrafts(): Promise<number> {
    const locals = (await db.drafts.toArray())
      .filter((draft) => visibleToCurrentAccount(draft) && !draft.deletedAt)
    const parent = new Map<string, string>()
    const find = (id: string): string => {
      const current = parent.get(id) ?? id
      if (current === id) return id
      const root = find(current)
      parent.set(id, root)
      return root
    }
    const union = (a: string, b: string): void => {
      const rootA = find(a)
      const rootB = find(b)
      if (rootA !== rootB) parent.set(rootA, rootB)
    }
    const nameOwner = new Map<string, string>()
    const slugOwner = new Map<string, string>()
    for (const draft of locals) {
      parent.set(draft.id, draft.id)
      if (draft.postName) {
        const existed = nameOwner.get(draft.postName)
        if (existed) union(draft.id, existed)
        else nameOwner.set(draft.postName, draft.id)
      }
      if (draft.slug) {
        const existed = slugOwner.get(draft.slug)
        if (existed) union(draft.id, existed)
        else slugOwner.set(draft.slug, draft.id)
      }
    }
    const groups = new Map<string, Draft[]>()
    for (const draft of locals) {
      const root = find(draft.id)
      const group = groups.get(root)
      if (group) group.push(draft)
      else groups.set(root, [draft])
    }

    let merged = 0
    for (const group of groups.values()) {
      if (group.length < 2) continue
      let canonical = group[0]
      for (const item of group.slice(1)) canonical = preferredDraft(canonical, item)
      // 文章名优先取已同步过 Halo 的副本，避免保留 writer-xxx 这类本地占位名导致重新 POST 出重复文章。
      const identity = group.find((draft) => draft.lastSyncedAt && draft.postName)
        ?? group.find((draft) => draft.postName)
      const version = group.find((draft) => draft.remoteVersion)
      const syncedAt = Math.max(...group.map((draft) => draft.lastSyncedAt ?? 0))
      canonical = {
        ...clone(canonical),
        postName: identity?.postName ?? canonical.postName,
        remoteVersion: canonical.remoteVersion || version?.remoteVersion,
        lastSyncedAt: syncedAt || undefined,
      }
      await saveDraftRecord(canonical, false)
      replaceInList(canonical)
      if (currentDraft.value?.id === canonical.id) Object.assign(currentDraft.value, clone(canonical))
      for (const extra of group) {
        if (extra.id === canonical.id) continue
        // 多余副本移入回收站，既避免重复推送，也保留数据可恢复。
        const trashed: Draft = { ...clone(extra), deletedAt: Date.now(), pendingAction: undefined }
        await saveDraftRecord(trashed, false)
        const index = drafts.value.findIndex((item) => item.id === trashed.id)
        if (index >= 0) drafts.value.splice(index, 1)
        merged += 1
      }
    }
    if (merged) scheduleAccountPush()
    return merged
  }

  async function createDraft(): Promise<Draft> {
    const id = createId()
    const now = Date.now()
    const draft: Draft = {
      id,
      postName: `writer-${id}`,
      owner: currentAccountOwner() || undefined,
      title: '',
      slug: '',
      html: '',
      json: emptyContent(),
      categories: [],
      tags: [],
      cover: '',
      pinned: false,
      allowComment: true,
      visible: 'PUBLIC',
      priority: 0,
      publishTime: '',
      excerptAutoGenerate: true,
      excerpt: '',
      createdAt: now,
      updatedAt: now,
      syncStatus: 'local',
      scrollTop: 0,
    }
    currentDraft.value = clone(draft)
    saveState.value = 'idle'
    return draft
  }

  async function openDraft(id: string): Promise<Draft> {
    let draft = await db.drafts.get(id)
    if (!draft || draft.deletedAt) throw new Error('草稿不存在或已被删除')
    if (draft.owner && draft.owner !== currentAccountOwner()) throw new Error('该草稿属于其它账号')
    // 打开前先对一次远端版本：在 Halo 编辑器里改过的内容，刷新后也能立刻看到。
    draft = await refreshDraftFromRemote(draft)
    currentDraft.value = clone(draft)
    saveState.value = 'saved'
    return draft
  }

  /**
   * 只刷新与 Halo 保持一致、且没有被本地修改过的草稿；
   * 本地还有未推送的改动时以本地为准，避免覆盖。
   */
  async function refreshDraftFromRemote(draft: Draft): Promise<Draft> {
    const settings = useSettingsStore()
    if (!settings.isConfigured || !draft.lastSyncedAt || draft.deletedAt) return draft
    if (draft.syncStatus !== 'saved') return draft
    try {
      const post = await fetchRemotePost(draft.postName, settings.config)
      const version = postVersion(post)
      if (!version || version === draft.remoteVersion) return draft
      const html = await fetchPostContent(draft.postName, settings.config)
      const merged: Draft = {
        ...clone(draft),
        postName: post.metadata.name,
        title: post.spec.title,
        slug: post.spec.slug,
        html,
        categories: [...(post.spec.categories ?? [])],
        tags: [...(post.spec.tags ?? [])],
        cover: post.spec.cover ?? '',
        pinned: post.spec.pinned ?? false,
        allowComment: post.spec.allowComment ?? true,
        visible: post.spec.visible ?? 'PUBLIC',
        priority: post.spec.priority ?? 0,
        publishTime: post.spec.publishTime ?? '',
        excerptAutoGenerate: post.spec.excerpt?.autoGenerate ?? true,
        excerpt: post.spec.excerpt?.raw ?? '',
        updatedAt: Date.now(),
        lastSyncedAt: Date.now(),
        syncStatus: 'saved',
        pendingAction: undefined,
        remoteVersion: version,
        lastSyncError: undefined,
      }
      await saveDraftRecord(merged, false)
      replaceInList(merged)
      return merged
    } catch {
      // 离线或接口异常时保持本地内容，不打断打开流程。
      return draft
    }
  }

  /**
   * 对比同步时用户选择「保留 Halo 版本」：强制用远端内容覆盖本地草稿，
   * 即使本地有未同步的改动也以 Halo 为准。
   */
  async function overwriteFromRemote(id: string): Promise<Draft> {
    const settings = useSettingsStore()
    if (!settings.isConfigured) throw new Error('请先配置 Halo 站点')
    const source = currentDraft.value?.id === id ? currentDraft.value : await db.drafts.get(id)
    if (!source || source.deletedAt) throw new Error('草稿不存在或已被删除')
    if (!source.postName) throw new Error('该草稿还没有对应的 Halo 文章')
    const post = await fetchRemotePost(source.postName, settings.config)
    const html = await fetchPostContent(source.postName, settings.config)
    const merged: Draft = {
      ...clone(source),
      postName: post.metadata.name,
      title: post.spec.title,
      slug: post.spec.slug,
      html,
      categories: [...(post.spec.categories ?? [])],
      tags: [...(post.spec.tags ?? [])],
      cover: post.spec.cover ?? '',
      pinned: post.spec.pinned ?? false,
      allowComment: post.spec.allowComment ?? true,
      visible: post.spec.visible ?? 'PUBLIC',
      priority: post.spec.priority ?? 0,
      publishTime: post.spec.publishTime ?? '',
      excerptAutoGenerate: post.spec.excerpt?.autoGenerate ?? true,
      excerpt: post.spec.excerpt?.raw ?? '',
      updatedAt: Date.now(),
      lastSyncedAt: Date.now(),
      syncStatus: post.spec.publish ? 'published' : 'saved',
      pendingAction: undefined,
      remoteVersion: postVersion(post),
      lastSyncError: undefined,
    }
    await saveDraftRecord(merged, false)
    replaceInList(merged)
    if (currentDraft.value?.id === id) {
      currentDraft.value = clone(merged)
      saveState.value = 'saved'
    }
    scheduleAccountPush()
    return merged
  }

  /** 从 Markdown 导入一篇草稿：直接落库，且不打断当前正在编辑的内容。 */
  async function importDraft(input: { title: string; html: string }): Promise<Draft> {
    const previous = currentDraft.value ? clone(currentDraft.value) : null
    const draft = await createDraft()
    draft.title = input.title.trim() || '无标题文章'
    draft.html = input.html
    draft.updatedAt = Date.now()
    await saveDraftRecord(draft)
    currentDraft.value = previous
    await refreshList()
    return draft
  }

  /**
   * 新账号首次鉴权（域名 + PAT）后自动创建一篇示例本地草稿，
   * 老账号或已经有草稿的账号不再打扰。
   */
  async function ensureFirstRunDraft(): Promise<Draft | null> {
    const owner = currentAccountOwner()
    if (!owner) return null
    const key = `halo-lite-writer-first-draft:${owner}`
    if (localStorage.getItem(key)) return null
    localStorage.setItem(key, '1')
    if (drafts.value.length) return null
    const [{ default: sample }, { markdownToDraft }] = await Promise.all([
      import('../assets/sample-post.md?raw'),
      import('../lib/markdown'),
    ])
    return importDraft(markdownToDraft(sample, '测试文章'))
  }

  /** 窗口重新获得焦点时调用：15 秒内合并一次，让其它设备上的改动自动出现。 */
  async function syncFromRemote(): Promise<{ added: number; updated: number }> {
    if (Date.now() - lastPullAt < 15_000) return { added: 0, updated: 0 }
    return pullRemoteDrafts(true)
  }

  async function ensureDraft(id?: string): Promise<Draft> {    await initialize()
    if (id && currentDraft.value?.id !== id) {
      const existing = await db.drafts.get(id)
      return existing ? openDraft(id) : createDraft()
    }
    if (currentDraft.value) return currentDraft.value
    return createDraft()
  }

  function markDirty(): void {
    if (!currentDraft.value) return
    currentDraft.value.syncStatus = 'local'
    currentDraft.value.updatedAt = Date.now()
    currentDraft.value.lastSyncError = undefined
    saveState.value = 'idle'
  }

  async function persistCurrent(feedback = false, withSnapshot = true, forceSnapshot = false): Promise<void> {
    if (!currentDraft.value) return
    if (!hasMeaningfulDraft(currentDraft.value)) {
      const persisted = await db.drafts.get(currentDraft.value.id)
      if (!persisted) {
        saveState.value = 'idle'
        return
      }
    }
    saveState.value = 'saving'
    try {
      const copy = clone(currentDraft.value)
      await saveDraftRecord(copy, withSnapshot, forceSnapshot)
      replaceInList(copy)
      saveState.value = 'saved'
      scheduleAccountPush()
      if (feedback) showSuccessToast('已保存到本机')
    } catch (error) {
      saveState.value = 'error'
      if (feedback) showFailToast(errorMessage(error))
      else console.error('Failed to save local draft', error)
    }
  }

  /**
   * 如果草稿曾经成功同步到 Halo（lastSyncedAt 存在）且远端仍是草稿，则一并删除远端。
   * 已发布的文章绝不能跟着本地草稿一起删除——本地副本可能只是发布文章的多余拷贝。
   * 无法确认远端状态时保持保守，不删除。
   */
  async function deleteRemoteIfSynced(draft: Draft): Promise<void> {
    if (!draft.lastSyncedAt || !draft.postName) return
    if (draft.syncStatus === 'published') return
    const settings = useSettingsStore()
    if (!settings.isConfigured) return
    try {
      const remote = await fetchRemotePost(draft.postName, settings.config)
      if (remote.spec.publish) return
      await deleteRemotePost(draft.postName, settings.config)
    } catch {
      // 无法确认远端状态（已被删、网络异常等）时不删除，避免误删已发布文章。
    }
  }

  async function removeDraft(id: string): Promise<void> {
    const draft = await db.drafts.get(id)
    if (draft) {
      // 同步过的草稿删除时一并删除远端，让其它端同步消失。
      await deleteRemoteIfSynced(draft)
      draft.deletedAt = Date.now()
      draft.updatedAt = Date.now()
      await saveDraftRecord(draft, false)
      scheduleAccountPush()
    }
    if (currentDraft.value?.id === id) currentDraft.value = null
    await refreshList()
  }

  async function restoreDraft(id: string): Promise<void> {
    const draft = await db.drafts.get(id)
    if (!draft) throw new Error('草稿不存在')
    draft.deletedAt = undefined
    draft.updatedAt = Date.now()
    await saveDraftRecord(draft, false)
    scheduleAccountPush()
    await refreshList()
  }

  async function purgeDraft(id: string): Promise<void> {
    const draft = await db.drafts.get(id)
    // 彻底删除时也清理远端（若曾同步），避免其它端残留。
    if (draft) await deleteRemoteIfSynced(draft)
    await deleteDraftRecord(id)
    scheduleAccountPush()
    await refreshList()
  }

  async function updateDraftSettings(id: string, value: PostSettingsValue): Promise<void> {
    const draft = await db.drafts.get(id)
    if (!draft) throw new Error('草稿不存在')
    Object.assign(draft, value, { updatedAt: Date.now(), syncStatus: 'local' as const, lastSyncError: undefined })
    await saveDraftRecord(draft)
    scheduleAccountPush()
    const active = drafts.value.find((item) => item.id === id)
    if (active) Object.assign(active, clone(draft))
    drafts.value.sort((a, b) => b.updatedAt - a.updatedAt)
    if (currentDraft.value?.id === id) Object.assign(currentDraft.value, clone(draft))
  }

  async function getSnapshots(draftId: string): Promise<DraftSnapshot[]> {
    return listSnapshots(draftId)
  }

  async function restoreSnapshot(snapshotId: string): Promise<Draft> {
    const snapshot = await db.snapshots.get(snapshotId)
    if (!snapshot) throw new Error('该版本不存在')
    const draft = await db.drafts.get(snapshot.draftId)
    if (!draft) throw new Error('原草稿不存在')

    const restored: Draft = {
      ...draft,
      title: snapshot.title,
      html: snapshot.html,
      json: snapshot.json,
      categories: [...snapshot.categories],
      tags: [...snapshot.tags],
      cursor: snapshot.cursor,
      scrollTop: snapshot.scrollTop,
      updatedAt: Date.now(),
      syncStatus: 'local',
      pendingAction: undefined,
      lastSyncError: undefined,
    }
    await saveDraftRecord(restored)
    currentDraft.value = clone(restored)
    replaceInList(restored)
    saveState.value = 'saved'
    return restored
  }

  function setSyncState(draft: Draft, status: Draft['syncStatus'], pendingAction?: PendingAction): void {
    draft.syncStatus = status
    draft.pendingAction = pendingAction
    if (currentDraft.value?.id === draft.id) {
      currentDraft.value.syncStatus = status
      currentDraft.value.pendingAction = pendingAction
    }
    replaceInList(draft)
  }

  /** 正在同步的草稿 id：避免一键同步与编辑器手动保存同时发起，导致重复创建文章。 */
  const syncingIds = new Set<string>()

  async function syncDraft(id: string, publish = false, feedback = true): Promise<boolean> {
    const source = currentDraft.value?.id === id ? currentDraft.value : await db.drafts.get(id)
    if (!source) {
      if (feedback) showFailToast('草稿不存在')
      return false
    }
    if (syncingIds.has(id)) return false
    syncingIds.add(id)
    const draft = clone(source)
    // 标题留空也允许同步，统一补《无标题文章》并回写到编辑器。
    if (!draft.title.trim()) draft.title = '无标题文章'
    const action: PendingAction = publish ? 'publish' : 'save'
    setSyncState(draft, 'syncing', action)
    await saveDraftRecord(draft, false)
    const loading = feedback ? showLoadingToast({
      message: publish ? '正在发布…' : '正在同步…',
      forbidClick: true,
      duration: 0,
    }) : null

    try {
      const settings = useSettingsStore()
      let result: Awaited<ReturnType<typeof saveDraftToHalo>>
      try {
        result = await saveDraftToHalo(draft, settings.config, publish)
      } catch (error) {
        // 远端文章已被删除：清掉旧的同步身份和别名，按新文章重新上传，避免草稿永久同步失败。
        if (!(error instanceof HaloApiError) || error.status !== 404) throw error
        draft.postName = `writer-${draft.id}`
        draft.slug = ''
        draft.lastSyncedAt = undefined
        draft.remoteVersion = undefined
        result = await saveDraftToHalo(draft, settings.config, publish)
      }
      const active = currentDraft.value?.id === id ? currentDraft.value : null
      const changedDuringSync = active !== null && active.updatedAt !== draft.updatedAt
      const resultDraft = active && changedDuringSync ? clone(active) : draft
      resultDraft.slug = draft.slug
      resultDraft.postName = draft.postName
      resultDraft.title = resultDraft.title.trim() || draft.title
      resultDraft.syncStatus = changedDuringSync ? 'local' : result.published ? 'published' : 'saved'
      resultDraft.lastSyncedAt = Date.now()
      resultDraft.pendingAction = undefined
      resultDraft.lastSyncError = undefined
      resultDraft.remotePermalink = result.permalink ?? resultDraft.remotePermalink
      resultDraft.remoteVersion = result.version || resultDraft.remoteVersion
      if (active) Object.assign(active, clone(resultDraft))
      await saveDraftRecord(resultDraft, false)
      replaceInList(resultDraft)
      scheduleAccountPush()
      lastSyncAt.value = Date.now()
      loading?.close()
      if (feedback) showSuccessToast(publish ? '文章已发布，已从草稿移出' : '已同步到 Halo')
      return true
    } catch (error) {
      const message = errorMessage(error)
      const active = currentDraft.value?.id === id ? currentDraft.value : null
      const resultDraft = active && active.updatedAt !== draft.updatedAt ? clone(active) : draft
      resultDraft.syncStatus = 'error'
      resultDraft.pendingAction = action
      resultDraft.lastSyncError = message
      if (active) Object.assign(active, clone(resultDraft))
      await saveDraftRecord(resultDraft, false)
      replaceInList(resultDraft)
      loading?.close()
      if (feedback) showFailToast(message)
      return false
    } finally {
      syncingIds.delete(id)
    }
  }

  async function retryFailed(): Promise<void> {
    const failed = drafts.value.filter((draft) => draft.syncStatus === 'error' && draft.pendingAction)
    for (const draft of failed) {
      await syncDraft(draft.id, draft.pendingAction === 'publish', false)
    }
  }

  async function importRemotePost(post: HaloPost, html: string, activate = true): Promise<Draft> {
    // 查重同时匹配 postName 与 slug：避免同一篇文章因 slug 命中了本地草稿、却又按 postName 新建出重复副本。
    const matches = await db.drafts
      .filter((draft) => visibleToCurrentAccount(draft)
        && !draft.deletedAt
        && (draft.postName === post.metadata.name || (!!post.spec.slug && draft.slug === post.spec.slug)))
      .toArray()
    const existing = matches.find((draft) => draft.postName === post.metadata.name) ?? matches[0]
    const now = Date.now()
    const draft: Draft = {
      id: existing?.id ?? createId(),
      postName: post.metadata.name,
      owner: existing?.owner || currentAccountOwner() || undefined,
      title: post.spec.title,
      slug: post.spec.slug,
      html,
      json: existing?.json ?? emptyContent(),
      categories: [...(post.spec.categories ?? [])],
      tags: [...(post.spec.tags ?? [])],
      cover: post.spec.cover ?? '',
      pinned: post.spec.pinned ?? false,
      allowComment: post.spec.allowComment ?? true,
      visible: post.spec.visible ?? 'PUBLIC',
      priority: post.spec.priority ?? 0,
      publishTime: post.spec.publishTime ?? '',
      excerptAutoGenerate: post.spec.excerpt?.autoGenerate ?? true,
      excerpt: post.spec.excerpt?.raw ?? '',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      lastSyncedAt: now,
      syncStatus: post.spec.publish ? 'published' : 'saved',
      remotePermalink: post.status?.permalink,
      remoteVersion: postVersion(post),
      scrollTop: 0,
    }
    await saveDraftRecord(draft)
    if (activate) currentDraft.value = clone(draft)
    replaceInList(draft)
    return draft
  }

  /**
   * 拉取 Halo 上的草稿：本地没有的自动导入；本地已存在（按文章名或别名匹配）
   * 且本地没有未同步修改时，用 Halo 上的最新内容更新，实现“在 Halo 改完回来自动同步”。
   *
   * 以前同步慢的根因是「每篇远端草稿都要单独请求一次正文」，这里做了三件事：
   * 1. 用列表接口里的版本号过滤掉远端没改过的文章，直接省掉正文请求；
   * 2. 真正需要更新的文章并发拉正文（4 路），不再逐篇串行等待；
   * 3. 短时间内重复进入文章页直接复用上次结果。
   */
  async function pullRemoteDrafts(force = false): Promise<{ added: number; updated: number }> {
    const settings = useSettingsStore()
    if (!settings.isConfigured) return { added: 0, updated: 0 }
    if (!force && Date.now() - lastPullAt < MIN_PULL_INTERVAL) return { added: 0, updated: 0 }
    // 重入锁：onMounted / 窗口聚焦 / 手动同步可能并发触发，防止同一篇文章被导入两次。
    if (pulling) return { added: 0, updated: 0 }
    pulling = true
    try {
      const result = await pullRemoteDraftsCore(settings)
      // 只有成功才记录时间：失败后允许立即重试，而不是被间隔限制卡住 60 秒。
      lastPullAt = Date.now()
      lastSyncAt.value = Date.now()
      return result
    } finally {
      // 无论成功或异常（如网络错误），都要释放锁，否则后续同步会被永久阻塞。
      pulling = false
    }
  }

  async function pullRemoteDraftsCore(settings: ReturnType<typeof useSettingsStore>): Promise<{ added: number; updated: number }> {
    // 先合并本地重复副本，避免同一篇文章被当成两篇分别推送。
    await dedupeLocalDrafts()
    const remote = await fetchRemotePosts(settings.config)
    const locals = (await db.drafts.toArray()).filter(visibleToCurrentAccount)
    // 远端现存（未删除）文章名集合：用于删除对账。
    const remoteNames = new Set<string>()
    const byName = new Map<string, Draft>()
    const bySlug = new Map<string, Draft>()
    for (const draft of locals) {
      if (draft.deletedAt) continue
      byName.set(draft.postName, draft)
      if (draft.slug) bySlug.set(draft.slug, draft)
    }

    const candidates: { post: HaloPost; local: Draft | null; version: string }[] = []
    for (const item of remote) {
      let post: HaloPost
      try {
        post = unwrapListedPost(item)
      } catch {
        continue
      }
      remoteNames.add(post.metadata.name)
      // 已发布文章不自动导入，仍可在文章列表手动打开
      if (post.spec.publish) continue
      const version = postVersion(post)
      const local = byName.get(post.metadata.name) ?? bySlug.get(post.spec.slug) ?? null
      if (local?.deletedAt) continue
      // 版本号一致且文章名已对齐：远端没改过，跳过正文请求。
      if (local && version && local.remoteVersion === version && local.postName === post.metadata.name) continue
      candidates.push({ post, local, version })
    }
    // 注意：即便没有需要新增/更新的候选，也要继续走删除对账，不能提前返回。

    const contents: (string | null)[] = new Array(candidates.length).fill(null)
    let cursor = 0
    const worker = async (): Promise<void> => {
      while (cursor < candidates.length) {
        const index = cursor
        cursor += 1
        try {
          contents[index] = await fetchPostContent(candidates[index].post.metadata.name, settings.config)
        } catch {
          // 单篇失败不影响其它文章，下次同步会重试。
          contents[index] = null
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, worker))

    let added = 0
    let updated = 0
    for (let index = 0; index < candidates.length; index += 1) {
      const html = contents[index]
      if (html === null) continue
      const { post, local, version } = candidates[index]
      if (!local) {
        await importRemotePost(post, html, false)
        added += 1
        continue
      }
      const categories = [...(post.spec.categories ?? [])]
      const tags = [...(post.spec.tags ?? [])]
      const unchanged = local.html === html
        && local.title === post.spec.title
        && local.slug === post.spec.slug
        && local.postName === post.metadata.name
        && JSON.stringify(local.categories) === JSON.stringify(categories)
        && JSON.stringify(local.tags) === JSON.stringify(tags)
        && (local.cover ?? '') === (post.spec.cover ?? '')
        && (local.pinned ?? false) === (post.spec.pinned ?? false)
        && (local.allowComment ?? true) === (post.spec.allowComment ?? true)
        && (local.visible ?? 'PUBLIC') === (post.spec.visible ?? 'PUBLIC')
        && (local.priority ?? 0) === (post.spec.priority ?? 0)
        && (local.publishTime ?? '') === (post.spec.publishTime ?? '')
        && (local.excerptAutoGenerate ?? true) === (post.spec.excerpt?.autoGenerate ?? true)
        && (local.excerpt ?? '') === (post.spec.excerpt?.raw ?? '')
      if (unchanged) {
        // 内容与 Halo 完全一致：以 Halo 端为准，补齐身份并标记为已同步。
        const stamped: Draft = {
          ...clone(local),
          postName: post.metadata.name,
          remoteVersion: version || local.remoteVersion,
          remotePermalink: post.status?.permalink ?? local.remotePermalink,
          syncStatus: 'saved',
          pendingAction: undefined,
          lastSyncError: undefined,
          lastSyncedAt: Date.now(),
        }
        await saveDraftRecord(stamped, false)
        replaceInList(stamped)
        if (currentDraft.value?.id === stamped.id) Object.assign(currentDraft.value, clone(stamped))
        continue
      }
      // 本地在上次同步之后又改过：按修改时间优先保留本地内容，只补齐 Halo 身份，避免覆盖新编辑。
      const locallyNewer = local.syncStatus !== 'saved'
        && local.syncStatus !== 'published'
        && Boolean(local.lastSyncedAt)
        && local.updatedAt > (local.lastSyncedAt ?? 0)
      if (locallyNewer) {
        const linked: Draft = {
          ...clone(local),
          postName: post.metadata.name,
          slug: post.spec.slug || local.slug,
          remotePermalink: post.status?.permalink ?? local.remotePermalink,
        }
        await saveDraftRecord(linked, false)
        replaceInList(linked)
        if (currentDraft.value?.id === linked.id) Object.assign(currentDraft.value, clone(linked))
        continue
      }
      const merged: Draft = {
        ...clone(local),
        postName: post.metadata.name,
        title: post.spec.title,
        slug: post.spec.slug,
        html,
        categories,
        tags,
        cover: post.spec.cover ?? '',
        pinned: post.spec.pinned ?? false,
        allowComment: post.spec.allowComment ?? true,
        visible: post.spec.visible ?? 'PUBLIC',
        priority: post.spec.priority ?? 0,
        publishTime: post.spec.publishTime ?? '',
        excerptAutoGenerate: post.spec.excerpt?.autoGenerate ?? true,
        excerpt: post.spec.excerpt?.raw ?? '',
        updatedAt: Date.now(),
        lastSyncedAt: Date.now(),
        syncStatus: 'saved',
        pendingAction: undefined,
        lastSyncError: undefined,
        remotePermalink: post.status?.permalink ?? local.remotePermalink,
        remoteVersion: version || local.remoteVersion,
      }
      await saveDraftRecord(merged, false)
      replaceInList(merged)
      if (currentDraft.value?.id === merged.id) Object.assign(currentDraft.value, clone(merged))
      updated += 1
    }
    // 删除对账：Halo 上已经消失的文章，本机同步过的副本也要移入回收站。
    await reconcileRemoteDeletions(remoteNames)
    await refreshList()
    return { added, updated }
  }

  /**
   * 删除对账：Halo 上已经不存在的文章，本机曾经同步过的副本也要移入回收站。
   * 这样在其它端（或直接在 Halo 后台）删除后，本端列表也会同步消失，不再残留。
   * 只处理「已成功同步」的副本（lastSyncedAt 存在）：本地新建尚未推送的草稿 Halo 上本就没有，不能误删。
   */
  async function reconcileRemoteDeletions(remoteNames: Set<string>): Promise<number> {
    const locals = (await db.drafts.toArray()).filter(visibleToCurrentAccount)
    let removed = 0
    for (const draft of locals) {
      if (draft.deletedAt) continue
      if (!draft.lastSyncedAt) continue
      if (draft.syncStatus !== 'saved' && draft.syncStatus !== 'published') continue
      if (remoteNames.has(draft.postName)) continue
      // 正在编辑的不自动移走，避免打断用户；下次同步再处理。
      if (currentDraft.value?.id === draft.id) continue
      const trashed: Draft = { ...clone(draft), deletedAt: Date.now(), updatedAt: Date.now() }
      await saveDraftRecord(trashed, false)
      if (currentDraft.value?.id === trashed.id) Object.assign(currentDraft.value, trashed)
      removed += 1
    }
    if (removed) scheduleAccountPush()
    return removed
  }

  /**
   * 草稿箱一键同步：先拉取并合并远端草稿（完成重复合并与文章名对齐），
   * 再推送本地未同步草稿，避免本地副本与 Halo 副本各推一次造成重复或别名冲突。
   */
  async function syncAll(): Promise<string> {
    await initialize()
    await persistCurrent()
    // 推送前先拉取一次：把仅按别名匹配上的本地草稿补齐 Halo 文章名，防止再 POST 出重复文章。
    // 拉取失败（断网、接口异常）不能阻塞本地推送，否则用户会以为所有草稿都同步失败了。
    let added = 0
    let updated = 0
    let pullFailed = false
    try {
      const pulled = await pullRemoteDrafts(true)
      added = pulled.added
      updated = pulled.updated
    } catch (error) {
      pullFailed = true
      console.error('拉取远端草稿失败，继续推送本地草稿', error)
    }
    let pushed = 0
    let failed = 0
    for (const draft of [...drafts.value]) {
      if (!hasMeaningfulDraft(draft)) continue
      if (['saved', 'published', 'syncing'].includes(draft.syncStatus)) continue
      if (await syncDraft(draft.id, false, false)) pushed += 1
      else failed += 1
    }
    const parts = [`已推送 ${pushed} 篇`]
    if (failed) parts.push(`失败 ${failed} 篇`)
    parts.push(`新增 ${added} 篇`, `更新 ${updated} 篇`)
    if (pullFailed) parts.push('拉取远端失败，请检查网络后重试')
    return parts.join(' · ')
  }

  return {
    drafts,
    activeDrafts,
    deletedDrafts,
    currentDraft,
    initialized,
    saveState,
    lastSyncAt,
    initialize,
    refreshList,
    reset,
    createDraft,
    openDraft,
    ensureDraft,
    markDirty,
    persistCurrent,
    removeDraft,
    restoreDraft,
    purgeDraft,
    updateDraftSettings,
    getSnapshots,
    restoreSnapshot,
    syncDraft,
    retryFailed,
    importRemotePost,
    importDraft,
    ensureFirstRunDraft,
    overwriteFromRemote,
    pullRemoteDrafts,
    syncFromRemote,
    syncAll,
    syncAccount: syncAccountFromServer,
  }
})
