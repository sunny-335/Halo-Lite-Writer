import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { db } from '../db'
import { saveDraftRecord } from '../db'
import { useDraftStore } from './drafts'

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
