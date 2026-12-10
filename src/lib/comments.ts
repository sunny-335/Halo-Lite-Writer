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
const REPLY_API = '/apis/content.halo.run/v1alpha1/replies'
const REPLY_CONSOLE_API = '/apis/api.console.halo.run/v1alpha1/replies'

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
  /** 回复所属评论的 metadata.name。 */
  commentName?: string
}

/** 评论串的统计信息，用于展示回复数与待审核回复数。 */
export interface CommentStatus {
  replyCount?: number
  visibleReplyCount?: number
  pendingReplyCount?: number
  lastReplyTime?: string
  unreadReplyCount?: number
  hasNewReply?: boolean
}

export interface HaloComment {
  apiVersion?: string
  kind?: string
  metadata: { name: string; version?: number; creationTimestamp?: string; [key: string]: unknown }
  spec: CommentSpec
  status?: CommentStatus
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

export interface ListedReply {
  reply: HaloComment
  owner?: CommentOwner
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
  /**
   * approved=true 仅返回已通过评论；approved=false 是「待审核」的评论串语义：
   * 既包含自身待审核的评论，也包含带待审核回复的已通过评论。
   */
  status?: 'pending' | 'approved'
}

export interface CommentAuthor {
  displayName: string
  website: string
  avatar: string
}

/** 页面统一使用的评论结构（管理页与弹窗共用）。 */
export interface CommentView {
  name: string
  kind: 'comment' | 'reply'
  author: CommentAuthor
  time: string
  html: string
  text: string
  /** 评论内容里的图片地址（用户上传的图片会以 <img> 形式保存）。 */
  images: string[]
  approved: boolean
  hidden: boolean
  /** 回复引用的上一条回复名称，用于展示「回复 @某人」。 */
  quoteReply: string
  subjectKind: string
  subjectTitle: string
  subjectUrl: string
  permalink: string
  replyCount: number
  pendingReplyCount: number
  replies: CommentView[]
}

/** 读取评论列表（控制台接口会一并返回评论者与所属文章）。 */
export async function fetchComments(settings: HaloSettings, query: CommentQuery): Promise<CommentListResult<ListedComment>> {
  const search = new URLSearchParams()
  search.set('page', String(query.page))
  search.set('size', String(query.size))
  if (query.keyword) search.set('keyword', query.keyword)
  if (query.status) search.set('approved', query.status === 'approved' ? 'true' : 'false')
  return haloRequest<CommentListResult<ListedComment>>(`${COMMENT_CONSOLE_API}?${search.toString()}`, settings)
}

/** 读取某条评论下的全部回复（含待审核与被隐藏的回复）。 */
export async function fetchCommentReplies(
  settings: HaloSettings,
  commentName: string,
  size = 50,
): Promise<CommentView[]> {
  const search = new URLSearchParams({
    commentName,
    page: '1',
    size: String(size),
  })
  try {
    const result = await haloRequest<CommentListResult<ListedReply>>(
      `${REPLY_CONSOLE_API}?${search.toString()}`,
      settings,
    )
    return (result.items ?? []).map((item) => normalizeReply(item))
  } catch (error) {
    // 旧版本或权限受限时控制台回复接口可能不可用，退回核心扩展接口。
    const fallback = new URLSearchParams({
      page: '1',
      size: String(size),
      fieldSelector: `spec.commentName=${commentName}`,
    })
    try {
      const result = await haloRequest<CommentListResult<HaloComment>>(
        `${REPLY_API}?${fallback.toString()}`,
        settings,
      )
      return (result.items ?? []).map((item) => normalizeCoreReply(item))
    } catch {
      throw error
    }
  }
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
  return patchExtension(COMMENT_API, comment.metadata.name, patch, settings)
}

/** 更新某条回复的状态（审核通过、隐藏等）。 */
export async function updateReply(
  reply: HaloComment,
  patch: Partial<CommentSpec>,
  settings: HaloSettings,
): Promise<HaloComment> {
  return patchExtension(REPLY_API, reply.metadata.name, patch, settings)
}

async function patchExtension(
  path: string,
  name: string,
  patch: Partial<CommentSpec>,
  settings: HaloSettings,
): Promise<HaloComment> {
  // 先取最新版本，避免 metadata.version 落后导致更新被拒绝。
  const fresh = await haloRequest<HaloComment>(`${path}/${encodeURIComponent(name)}`, settings)
  const body: HaloComment = {
    ...fresh,
    spec: { ...fresh.spec, ...patch },
  }
  return haloRequest<HaloComment>(`${path}/${encodeURIComponent(name)}`, settings, {
    method: 'PUT',
    body,
  })
}

/** 删除评论。 */
export async function deleteComment(name: string, settings: HaloSettings): Promise<void> {
  await haloRequest<void>(`${COMMENT_API}/${encodeURIComponent(name)}`, settings, { method: 'DELETE' })
}

/** 删除某条回复。 */
export async function deleteReply(name: string, settings: HaloSettings): Promise<void> {
  await haloRequest<void>(`${REPLY_API}/${encodeURIComponent(name)}`, settings, { method: 'DELETE' })
}

/**
 * 以当前账号回复评论。
 * @param name 顶层评论的 metadata.name（回复接口挂在评论下）。
 * @param quoteReply 可选，引用的某条回复名称；传了会展示为「回复 @某人」。
 */
export async function replyComment(
  name: string,
  text: string,
  settings: HaloSettings,
  quoteReply = '',
  images: string[] = [],
): Promise<void> {
  const paragraphs: string[] = []
  const content = text.trim()
  if (content) paragraphs.push(`<p>${escapeHtml(content).replace(/\n/g, '<br>')}</p>`)
  for (const image of images) {
    const url = image.trim()
    if (!url) continue
    paragraphs.push(`<p><img src="${escapeHtml(url)}" alt="图片" /></p>`)
  }
  const html = paragraphs.join('')
  if (!html) throw new Error('请输入评论内容')
  const body: Record<string, unknown> = { raw: html, content: html, allowNotification: true }
  if (quoteReply) body.quoteReply = quoteReply
  await haloRequest(`${COMMENT_CONSOLE_API}/${encodeURIComponent(name)}/reply`, settings, {
    method: 'POST',
    body,
  })
}

/** 从评论 HTML 中提取图片地址，用于列表里展示评论图片。 */
export function extractCommentImages(html: string): string[] {
  if (!html) return []
  const images: string[] = []
  const pattern = /<img\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(html))) {
    const src = match[2].trim()
    if (src && !images.includes(src)) images.push(src)
  }
  return images.slice(0, 9)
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

/** 控制台返回的 owner 与 spec.owner 各带一部分注解，合并后才能取到网站与头像。 */
function mergedOwner(primary?: CommentOwner, fallback?: CommentOwner): CommentOwner | undefined {
  if (!primary && !fallback) return undefined
  return {
    ...fallback,
    ...primary,
    annotations: { ...fallback?.annotations, ...primary?.annotations },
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
  const owner = mergedOwner(item.owner, spec.owner)
  const permalink = item.subject?.status?.permalink ?? ''
  const status = item.comment.status
  const site = siteUrl.replace(/\/$/, '')
  return {
    name: item.comment.metadata.name,
    kind: 'comment',
    author: authorOf(owner),
    time: spec.creationTime || item.comment.metadata.creationTimestamp || '',
    html: spec.content || spec.raw || '',
    text: stripTags(spec.raw || spec.content || ''),
    images: extractCommentImages(spec.content || spec.raw || ''),
    approved: Boolean(spec.approved),
    hidden: Boolean(spec.hidden),
    quoteReply: '',
    subjectKind: item.subject?.kind ?? spec.subjectRef?.kind ?? '',
    subjectTitle: commentSubjectTitle(item),
    subjectUrl: permalink ? `${site}${permalink}` : '',
    permalink: item.permalink ? `${site}${item.permalink}` : '',
    replyCount: status?.replyCount ?? 0,
    pendingReplyCount: status?.pendingReplyCount ?? 0,
    replies: [],
  }
}

/** 把控制台回复列表项转换成页面使用的结构。 */
export function normalizeReply(item: ListedReply): CommentView {
  return normalizeReplySpec(item.reply, mergedOwner(item.owner, item.reply.spec.owner), item.permalink ?? '')
}

/** 把核心扩展接口返回的回复转换成页面使用的结构。 */
export function normalizeCoreReply(reply: HaloComment): CommentView {
  return normalizeReplySpec(reply, mergedOwner(reply.spec.owner), '')
}

function normalizeReplySpec(reply: HaloComment, owner: CommentOwner | undefined, permalink: string): CommentView {
  const spec = reply.spec
  return {
    name: reply.metadata.name,
    kind: 'reply',
    author: authorOf(owner),
    time: spec.creationTime || reply.metadata.creationTimestamp || '',
    html: spec.content || spec.raw || '',
    text: stripTags(spec.raw || spec.content || ''),
    images: extractCommentImages(spec.content || spec.raw || ''),
    approved: Boolean(spec.approved),
    hidden: Boolean(spec.hidden),
    quoteReply: spec.quoteReply ?? '',
    subjectKind: 'Reply',
    subjectTitle: '',
    subjectUrl: '',
    permalink,
    replyCount: 0,
    pendingReplyCount: 0,
    replies: [],
  }
}

/** 把公开评论（含回复）转换成页面使用的结构。 */
export function normalizePublic(comment: PublicComment, kind: 'comment' | 'reply' = 'comment'): CommentView {
  const spec = comment.spec
  const replies = comment.replies?.items ?? []
  return {
    name: comment.metadata.name,
    kind,
    author: authorOf(spec.owner),
    time: spec.creationTime || comment.metadata.creationTimestamp || '',
    html: spec.content || spec.raw || '',
    text: stripTags(spec.raw || spec.content || ''),
    images: extractCommentImages(spec.content || spec.raw || ''),
    approved: Boolean(spec.approved),
    hidden: Boolean(spec.hidden),
    quoteReply: spec.quoteReply ?? '',
    subjectKind: spec.subjectRef?.kind ?? '',
    subjectTitle: '',
    subjectUrl: '',
    permalink: comment.permalink ?? '',
    replyCount: replies.length,
    pendingReplyCount: replies.filter((reply) => !reply.spec.approved).length,
    replies: replies.map((reply) => normalizePublic(reply, 'reply')),
  }
}
