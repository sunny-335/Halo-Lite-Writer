import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { db } from '../db'
import { saveDraftRecord } from '../db'
import { useDraftStore } from './drafts'
import { useSettingsStore } from './settings'

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(async () => {
  setActivePinia(createPinia())
  await db.drafts.clear()
  await db.snapshots.clear()
})

describe('blank draft lifecycle', () => {
  it('does not persist a blank draft until it has meaningful content', async () => {
    const store = useDraftStore()
    const draft = await store.createDraft()
    await store.persistCurrent()
    expect(await db.drafts.get(draft.id)).toBeUndefined()

    store.currentDraft!.title = '真正的文章'
    await store.persistCurrent()
    expect(await db.drafts.get(draft.id)).toMatchObject({ title: '真正的文章' })
  })

  it('cleans up historical blank local drafts during initialization', async () => {
    const store = useDraftStore()
    const draft = await store.createDraft()
    await saveDraftRecord(draft, false)
    await store.initialize()
    expect(await db.drafts.get(draft.id)).toBeUndefined()
  })

  it('recreates an in-memory draft for a missing route id without writing a blank', async () => {
    const store = useDraftStore()
    const draft = await store.ensureDraft('missing-draft')
    expect(draft.id).not.toBe('missing-draft')
    await store.persistCurrent()
    expect(await db.drafts.count()).toBe(0)
  })
})

describe('deleting local copies never removes published Halo articles', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
    // Node 测试环境没有 localStorage，这里用内存实现替代。
    const memory = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => { memory.set(key, value) },
      removeItem: (key: string) => { memory.delete(key) },
    })
    useSettingsStore().setSession('https://halo.example.com', 'pat-token')
  })

  it('skips remote deletion for locally published drafts', async () => {
    const store = useDraftStore()
    const draft = await store.createDraft()
    Object.assign(draft, {
      title: '已发布文章',
      postName: 'post-1',
      lastSyncedAt: Date.now(),
      syncStatus: 'published' as const,
    })
    await saveDraftRecord(draft, false)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await store.removeDraft(draft.id)

    expect(fetchMock).not.toHaveBeenCalled()
    expect((await db.drafts.get(draft.id))?.deletedAt).toBeTruthy()
  })

  it('checks the remote state before deleting a synced draft', async () => {
    const store = useDraftStore()
    const draft = await store.createDraft()
    Object.assign(draft, {
      title: '看起来是草稿但已发布',
      postName: 'post-2',
      lastSyncedAt: Date.now(),
      syncStatus: 'saved' as const,
    })
    await saveDraftRecord(draft, false)
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ metadata: { name: 'post-2' }, spec: { title: '已发布', publish: true } }))
    vi.stubGlobal('fetch', fetchMock)

    await store.removeDraft(draft.id)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1]?.method ?? 'GET').toBe('GET')
    expect((await db.drafts.get(draft.id))?.deletedAt).toBeTruthy()
  })
})
