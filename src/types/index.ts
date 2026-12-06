export type SyncStatus = 'local' | 'syncing' | 'saved' | 'published' | 'error'
export type PendingAction = 'save' | 'publish'

export interface CursorPosition {
  from: number
  to: number
}

export interface Draft {
  id: string
  postName: string
  title: string
  slug: string
  html: string
  json: object
  categories: string[]
  tags: string[]
  createdAt: number
  updatedAt: number
  lastSyncedAt?: number
  syncStatus: SyncStatus
  pendingAction?: PendingAction
  lastSyncError?: string
  remotePermalink?: string
  cursor?: CursorPosition
  scrollTop: number
}

export interface DraftSnapshot {
  id: string
  draftId: string
  title: string
  html: string
  json: object
  categories: string[]
  tags: string[]
  createdAt: number
  cursor?: CursorPosition
  scrollTop: number
}

export interface HaloSettings {
  siteUrl: string
  authMode: 'pat' | 'basic'
  token: string
  username: string
  password: string
  s3PresignEndpoint: string
}

export interface HaloMetadata {
  name: string
  resourceVersion?: string
  creationTimestamp?: string
  [key: string]: unknown
}

export interface HaloPostSpec {
  title: string
  slug: string
  cover?: string
  deleted?: boolean
  publish?: boolean
  publishTime?: string
  pinned?: boolean
  allowComment?: boolean
  visible?: string
  priority?: number
  excerpt?: {
    autoGenerate: boolean
    raw: string
  }
  categories?: string[]
  tags?: string[]
  [key: string]: unknown
}

export interface HaloPost {
  metadata: HaloMetadata
  spec: HaloPostSpec
  status?: {
    permalink?: string
    phase?: string
    [key: string]: unknown
  }
}

export interface ListedPost {
  post?: HaloPost
  metadata?: HaloMetadata
  spec?: HaloPostSpec
  status?: HaloPost['status']
}

export interface HaloTaxonomy {
  metadata: HaloMetadata
  spec: {
    displayName: string
    slug?: string
    [key: string]: unknown
  }
}

export interface HaloTheme {
  metadata: HaloMetadata
  spec?: {
    displayName?: string
    [key: string]: unknown
  }
}

export interface HaloListResult<T> {
  items: T[]
  total?: number
  hasNext?: boolean
}

export interface PresignedUpload {
  uploadUrl: string
  publicUrl: string
  headers: Record<string, string>
}
