import { haloRequest } from './halo'
import { cravatar, md5 } from './md5'
import type { HaloSettings } from '../types'

/**
 * Halo 的评论是核心扩展 content.halo.run/v1alpha1/comments。
 * 「评论组件」与「评论组件 Next」都把评论写在这里，
 * 因此同一套管理接口可以同时适配两者。
 */
const COMMENT_API = '/apis/content.halo.run/v1alpha1/comments'
const COMMENT_CONSOLE_API = '/apis/api.console.halo.run/v1alpha1/comments'
const COMMENT_PUBLIC_API = '/apis/api.halo.run/v1alpha1/comments'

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

export interface PublicComment {
  metadata: { name: string; creationTimestamp?: string }
  owner?: CommentOwner
  permalink?: string
  spec: CommentSpec
  replies?: { items?: PublicComment[] }
}

interface CommentListResult<T> {
  page: number
  size: number
  total: number
  items: T[]
  hasNext?: boolean
  hasPrevious?: boolean
}

export interface CommentQuery {
  page: number
  size: number
  keyword?: string
  approved?: boolean
}

export interface CommentAuthor {
  displayName: string
  website: string
  avatar: string
}

/** 页面统一使用的评论结构（管理页与弹窗共用）。 */
export interface CommentView {
  name: string
  author: CommentAuthor
  time: string
  html: string
  text: string
  approved: boolean
  hidden: boolean
  subjectKind: string
  subjectTitle: string
  subjectUrl: string
  permalink: string
  replies: CommentView[]
}

/** 读取评论列表（控制台接口会一并返回评论者与所属文章）。 */
export async function fetchComments(settings: HaloSettings, query: CommentQuery): Promise<CommentListResult<ListedComment>> {
  const search = new URLSearchParams()
  search.set('page', String(query.page))
  search.set('size', String(query.size))
  if (query.keyword) search.set('keyword', query.keyword)
  // 注意：approved 参数在该接口里是「包含待审核回复的评论串」语义，
  // 会混入已通过的评论，这里改用 fieldSelector 精确过滤。
  if (query.approved !== undefined) search.set('fieldSelector', `spec.approved=${query.approved}`)
  return haloRequest<CommentListResult<ListedComment>>(`${COMMENT_CONSOLE_API}?${search.toString()}`, settings)
}

/** 按主题（文章 / 瞬间）读取公开评论，含回复。 */
export async function fetchSubjectComments(
  settings: HaloSettings,
  subject: { group: string; kind: string; name: string },
  size = 50,
): Promise<CommentView[]> {
  const search = new URLSearchParams({
    group: subject.group,
    kind: subject.kind,
    name: subject.name,
    page: '1',
    size: String(size),
    version: 'v1alpha1',
    withReplies: 'true',
    replySize: '50',
  })
  const result = await haloRequest<CommentListResult<PublicComment>>(`${COMMENT_PUBLIC_API}?${search.toString()}`, settings)
  return (result.items ?? []).map((item) => normalizePublic(item))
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

/** 以当前账号回复评论。 */
export async function replyComment(name: string, text: string, settings: HaloSettings): Promise<void> {
  const html = `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`
  await haloRequest(`${COMMENT_CONSOLE_API}/${encodeURIComponent(name)}/reply`, settings, {
    method: 'POST',
    body: { raw: html, content: html, allowNotification: true },
  })
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character)
}

function authorOf(owner: CommentOwner | undefined): CommentAuthor {
  const email = owner?.email || (owner?.kind === 'Email' && owner?.name?.includes('@') ? owner.name : '')
  const hash = owner?.annotations?.['email-hash'] || (email ? md5(email.trim().toLowerCase()) : '')
  return {
    displayName: owner?.displayName?.trim() || '匿名',
    website: owner?.annotations?.website?.trim() ?? '',
    avatar: hash ? cravatar(hash) : '',
  }
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()
}

/** 所属内容的标题。 */
export function commentSubjectTitle(item: ListedComment): string {
  const subject = item.subject
  if (!subject) return '未知内容'
  const title = subject.spec?.title?.trim()
  if (title) return title
  if (subject.kind === 'SinglePage') return '独立页面'
  if (subject.kind === 'Moment') return '瞬间'
  return subject.kind ?? '未知内容'
}

/** 把控制台列表项转换成页面使用的结构。 */
export function normalizeListed(item: ListedComment, siteUrl: string): CommentView {
  const spec = item.comment.spec
  const owner = item.owner ?? spec.owner
  const permalink = item.subject?.status?.permalink ?? ''
  return {
    name: item.comment.metadata.name,
    author: authorOf({ ...spec.owner, ...owner, annotations: { ...spec.owner?.annotations, ...owner?.annotations } }),
    time: spec.creationTime || item.comment.metadata.creationTimestamp || '',
    html: spec.content || spec.raw || '',
    text: stripTags(spec.raw || spec.content || ''),
    approved: Boolean(spec.approved),
    hidden: Boolean(spec.hidden),
    subjectKind: item.subject?.kind ?? spec.subjectRef?.kind ?? '',
    subjectTitle: commentSubjectTitle(item),
    subjectUrl: permalink ? `${siteUrl.replace(/\/$/, '')}${permalink}` : '',
    permalink: item.permalink ? `${siteUrl.replace(/\/$/, '')}${item.permalink}` : '',
    replies: [],
  }
}

/** 把公开评论（含回复）转换成页面使用的结构。 */
export function normalizePublic(comment: PublicComment): CommentView {
  const spec = comment.spec
  const replies = comment.replies?.items ?? []
  return {
    name: comment.metadata.name,
    author: authorOf(spec.owner),
    time: spec.creationTime || comment.metadata.creationTimestamp || '',
    html: spec.content || spec.raw || '',
    text: stripTags(spec.raw || spec.content || ''),
    approved: Boolean(spec.approved),
    hidden: Boolean(spec.hidden),
    subjectKind: spec.subjectRef?.kind ?? '',
    subjectTitle: '',
    subjectUrl: '',
    permalink: comment.permalink ?? '',
    replies: replies.map((reply) => normalizePublic(reply)),
  }
}
