import { haloRequest } from './halo'
import type { HaloSettings } from '../types'

/**
 * Halo 的评论是核心扩展 content.halo.run/v1alpha1/comments。
 * 「评论组件」与「评论组件 Next」都把评论写在这里，
 * 因此同一套管理接口可以同时适配两者。
 */
const COMMENT_API = '/apis/content.halo.run/v1alpha1/comments'
const COMMENT_CONSOLE_API = '/apis/api.console.halo.run/v1alpha1/comments'

export interface CommentOwner {
  kind?: string
  name?: string
  displayName?: string
  email?: string
  annotations?: Record<string, string>
}

export interface CommentSpec {
  owner?: CommentOwner
  subjectRef?: { group?: string; kind?: string; name?: string; version?: string }
  raw?: string
  content?: string
  quoteReply?: string
  priority?: number
  top?: boolean
  allowNotification?: boolean
  approved?: boolean
  hidden?: boolean
  ipAddress?: string
  userAgent?: string
  creationTime?: string
}

export interface HaloComment {
  apiVersion?: string
  kind?: string
  metadata: { name: string; version?: number; creationTimestamp?: string; [key: string]: unknown }
  spec: CommentSpec
  status?: Record<string, unknown>
}

export interface CommentSubject {
  apiVersion?: string
  kind?: string
  metadata?: { name?: string }
  spec?: { title?: string; slug?: string }
  status?: { permalink?: string }
}

export interface ListedComment {
  comment: HaloComment
  owner?: CommentOwner
  subject?: CommentSubject
  permalink?: string
}

export interface CommentPage {
  page: number
  size: number
  total: number
  items: ListedComment[]
  hasNext?: boolean
  hasPrevious?: boolean
}

export interface CommentQuery {
  page: number
  size: number
  keyword?: string
  approved?: boolean
  hidden?: boolean
}

/** 读取评论列表（控制台接口会一并返回评论者与所属文章）。 */
export async function fetchComments(settings: HaloSettings, query: CommentQuery): Promise<CommentPage> {
  const search = new URLSearchParams()
  search.set('page', String(query.page))
  search.set('size', String(query.size))
  if (query.keyword) search.set('keyword', query.keyword)
  if (query.approved !== undefined) search.set('approved', String(query.approved))
  if (query.hidden !== undefined) search.set('hidden', String(query.hidden))
  return haloRequest<CommentPage>(`${COMMENT_CONSOLE_API}?${search.toString()}`, settings)
}

/** 更新评论状态（审核通过、隐藏、置顶等）。 */
export async function updateComment(
  comment: HaloComment,
  patch: Partial<CommentSpec>,
  settings: HaloSettings,
): Promise<HaloComment> {
  const name = comment.metadata.name
  // 先取最新版本，避免 metadata.version 落后导致更新被拒绝。
  const fresh = await haloRequest<HaloComment>(`${COMMENT_API}/${encodeURIComponent(name)}`, settings)
  const body: HaloComment = {
    ...fresh,
    spec: { ...fresh.spec, ...patch },
  }
  return haloRequest<HaloComment>(`${COMMENT_API}/${encodeURIComponent(name)}`, settings, {
    method: 'PUT',
    body,
  })
}

/** 删除评论。 */
export async function deleteComment(name: string, settings: HaloSettings): Promise<void> {
  await haloRequest<void>(`${COMMENT_API}/${encodeURIComponent(name)}`, settings, { method: 'DELETE' })
}

/** 所属内容的标题，文章用 spec.title，瞬间等其它类型退化为类型名。 */
export function commentSubjectTitle(item: ListedComment): string {
  const subject = item.subject
  if (!subject) return '未知内容'
  const title = subject.spec?.title?.trim()
  if (title) return title
  if (subject.kind === 'SinglePage') return '独立页面'
  if (subject.kind === 'Moment') return '瞬间'
  return subject.kind ?? '未知内容'
}
