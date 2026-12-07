import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Draft } from '../types'
import { db, deleteDraftRecord, listSnapshots, MAX_SNAPSHOTS, saveDraftRecord } from './index'

function makeDraft(): Draft {
  const now = Date.now()
  return {
    id: 'draft-1',
    postName: 'writer-draft-1',
    title: '离线写作',
    slug: 'offline-writing',
    html: '<p>第一段</p>',
    json: { type: 'doc' },
    categories: ['notes'],
    tags: ['halo'],
    createdAt: now,
    updatedAt: now,
    syncStatus: 'local',
    cursor: { from: 1, to: 1 },
    scrollTop: 120,
  }
}

beforeEach(async () => {
  await db.drafts.clear()
  await db.snapshots.clear()
})

afterAll(async () => {
  await db.delete()
})

describe('offline draft storage', () => {
  it('persists content, metadata, cursor and scroll position', async () => {
    const draft = makeDraft()
    await saveDraftRecord(draft)
    const saved = await db.drafts.get(draft.id)
    expect(saved?.html).toBe('<p>第一段</p>')
    expect(saved?.cursor).toEqual({ from: 1, to: 1 })
    expect(saved?.scrollTop).toBe(120)
    expect(await listSnapshots(draft.id)).toHaveLength(1)
  })

  it('keeps only the latest 20 changed snapshots', async () => {
    const draft = makeDraft()
    let now = 1_000
    vi.spyOn(Date, 'now').mockImplementation(() => now++)
    for (let index = 0; index < 25; index += 1) {
      draft.html = `<p>版本 ${index}</p>`
      await saveDraftRecord(draft, true, true)
    }
    vi.restoreAllMocks()

    const snapshots = await listSnapshots(draft.id)
    expect(snapshots).toHaveLength(MAX_SNAPSHOTS)
    expect(snapshots[0].html).toBe('<p>版本 24</p>')
    expect(snapshots.at(-1)?.html).toBe('<p>版本 5</p>')
  })

  it('throttles automatic snapshots but still saves the latest content', async () => {
    const draft = makeDraft()
    await saveDraftRecord(draft)
    draft.html = '<p>第二次</p>'
    draft.updatedAt = Date.now() + 1000
    await saveDraftRecord(draft)

    expect(await listSnapshots(draft.id)).toHaveLength(1)
    expect((await db.drafts.get(draft.id))?.html).toBe('<p>第二次</p>')
  })

  it('does not duplicate snapshots for cursor-only changes and cascades deletion', async () => {
    const draft = makeDraft()
    await saveDraftRecord(draft)
    draft.cursor = { from: 3, to: 3 }
    await saveDraftRecord(draft)
    expect(await listSnapshots(draft.id)).toHaveLength(1)

    await deleteDraftRecord(draft.id)
    expect(await db.drafts.get(draft.id)).toBeUndefined()
    expect(await listSnapshots(draft.id)).toHaveLength(0)
  })
})
