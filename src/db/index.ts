import Dexie, { type Table } from 'dexie'
import type { Draft, DraftSnapshot } from '../types'
import { createId } from '../lib/utils'

export const MAX_SNAPSHOTS = 20
/**
 * 两次自动快照之间的最小间隔。自动保存本身比这频繁得多，
 * 若不限制，20 条快照会在几十秒内被写满，历史版本就失去意义。
 */
export const SNAPSHOT_MIN_INTERVAL = 5 * 60 * 1000

export class WriterDatabase extends Dexie {
  drafts!: Table<Draft, string>
  snapshots!: Table<DraftSnapshot, string>

  constructor() {
    super('halo-lite-writer')
    this.version(1).stores({
      drafts: 'id, postName, updatedAt, syncStatus',
      snapshots: 'id, draftId, createdAt',
    })
  }
}

export const db = new WriterDatabase()

function copyDraft(draft: Draft): Draft {
  return JSON.parse(JSON.stringify(draft)) as Draft
}

export async function listDrafts(): Promise<Draft[]> {
  const drafts = await db.drafts.orderBy('updatedAt').reverse().toArray()
  return drafts.filter((draft) => !draft.deletedAt)
}

export async function listDeletedDrafts(): Promise<Draft[]> {
  const drafts = await db.drafts.orderBy('updatedAt').reverse().toArray()
  return drafts.filter((draft) => Boolean(draft.deletedAt))
}

export async function saveDraftRecord(draft: Draft, withSnapshot = true, forceSnapshot = false): Promise<void> {
  const record = copyDraft(draft)
  await db.transaction('rw', db.drafts, db.snapshots, async () => {
    await db.drafts.put(record)
    if (!withSnapshot) return

    const existing = await db.snapshots.where('draftId').equals(record.id).sortBy('createdAt')
    const latest = existing.at(-1)
    const metadata = JSON.stringify([record.categories, record.tags])
    const latestMetadata = latest ? JSON.stringify([latest.categories, latest.tags]) : ''
    const changed = !latest || latest.title !== record.title || latest.html !== record.html || latestMetadata !== metadata
    const now = Date.now()
    const tooSoon = Boolean(latest) && now - latest!.createdAt < SNAPSHOT_MIN_INTERVAL

    if (changed && (forceSnapshot || !tooSoon)) {
      await db.snapshots.put({
        id: createId(),
        draftId: record.id,
        title: record.title,
        html: record.html,
        json: record.json,
        categories: [...record.categories],
        tags: [...record.tags],
        createdAt: now,
        cursor: record.cursor,
        scrollTop: record.scrollTop,
      })
      existing.push({ id: 'new' } as DraftSnapshot)
    }

    const overflow = existing.length - MAX_SNAPSHOTS
    if (overflow > 0) {
      await db.snapshots.bulkDelete(existing.slice(0, overflow).map((snapshot) => snapshot.id))
    }
  })
}

export async function deleteDraftRecord(id: string): Promise<void> {
  await db.transaction('rw', db.drafts, db.snapshots, async () => {
    await db.drafts.delete(id)
    await db.snapshots.where('draftId').equals(id).delete()
  })
}

export async function listSnapshots(draftId: string): Promise<DraftSnapshot[]> {
  const snapshots = await db.snapshots.where('draftId').equals(draftId).sortBy('createdAt')
  return snapshots.reverse()
}
