import type {
  Draft,
  HaloConfigMap,
  HaloListResult,
  HaloPost,
  HaloSettings,
  HaloStoragePolicy,
  HaloAttachment,
  HaloTaxonomy,
  ListedPost,
} from '../types'
import { normalizeSiteUrl, slugify, sleep } from './utils'

export const API_BASE = '/halo-api'
const MAX_RETRIES = 3

export class HaloApiError extends Error {
  status: number

  constructor(message: string, status = 0) {
    super(message)
    this.name = 'HaloApiError'
    this.status = status
  }
}

function basicToken(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`)
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}

export function patAuthorization(token: string): string {
  return `Bearer ${token.trim()}`
}

export function basicAuthorization(username: string, password: string): string {
  return `Basic ${basicToken(username.trim(), password)}`
}

export function authHeaders(settings: HaloSettings): Record<string, string> {
  return { Authorization: patAuthorization(settings.token) }
}

export function assertConnection(settings: HaloSettings): void {
  if (!normalizeSiteUrl(settings.siteUrl)) throw new HaloApiError('请先在设置中填写 Halo 站点地址')
  if (!settings.token.trim()) throw new HaloApiError('请先登录并配置个人访问令牌')
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
}

function responseMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    const message = record.detail ?? record.message ?? record.title
    if (typeof message === 'string') return message
  }
  return `Halo 请求失败（${status}）`
}

async function parseResponse(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function request<T>(
  path: string,
  authorization: string,
  options: RequestOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET'
  let lastError: Error | null = null

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: authorization,
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      })
      const body = await parseResponse(response)
      if (response.ok) {
        if (typeof body === 'string' && /^\s*</.test(body)) {
          throw new HaloApiError('Halo 接口返回了 HTML 页面，请检查 /halo-api 反向代理配置', response.status)
        }
        return body as T
      }

      const error = new HaloApiError(responseMessage(body, response.status), response.status)
      const retryable = [408, 425, 429].includes(response.status) || response.status >= 500
      if (!retryable || attempt === MAX_RETRIES) throw error
      lastError = error
    } catch (error) {
      if (error instanceof HaloApiError && error.status > 0 && error.status < 500 && ![408, 425, 429].includes(error.status)) {
        throw error
      }
      lastError = error instanceof Error ? error : new Error('网络连接失败')
      if (attempt === MAX_RETRIES) break
    }
    await sleep(400 * 2 ** attempt)
  }

  if (lastError instanceof HaloApiError) throw lastError
  throw new HaloApiError('无法连接 Halo，请检查网络与反向代理配置')
}

export async function haloRequest<T>(
  path: string,
  settings: HaloSettings,
  options: RequestOptions = {},
): Promise<T> {
  assertConnection(settings)
  return request<T>(path, patAuthorization(settings.token), options)
}

export async function haloBasicRequest<T>(
  path: string,
  username: string,
  password: string,
  options: RequestOptions = {},
): Promise<T> {
  if (!username.trim() || !password) throw new HaloApiError('请输入 Halo 用户名和密码')
  return request<T>(path, basicAuthorization(username, password), options)
}

export async function verifyBasicCredentials(username: string, password: string): Promise<void> {
  await haloBasicRequest('/apis/uc.api.halo.run/v1alpha1/users/-', username, password)
}

export async function verifyPatToken(token: string): Promise<void> {
  if (!token.trim()) throw new HaloApiError('请输入个人访问令牌')
  await request('/apis/uc.api.halo.run/v1alpha1/users/-', patAuthorization(token))
}

export async function testConnection(settings: HaloSettings): Promise<void> {
  await haloRequest('/apis/uc.api.halo.run/v1alpha1/users/-', settings)
}

export async function fetchRemotePosts(settings: HaloSettings): Promise<ListedPost[]> {
  const query = new URLSearchParams({ page: '0', size: '100' })
  query.append('sort', 'metadata.creationTimestamp,desc')
  const result = await haloRequest<HaloListResult<ListedPost>>(
    `/apis/api.console.halo.run/v1alpha1/posts?${query}`,
    settings,
  )
  return (result.items ?? []).filter((item) => {
    try {
      return !unwrapListedPost(item).spec.deleted
    } catch {
      return false
    }
  })
}

export async function publishRemotePost(name: string, settings: HaloSettings): Promise<void> {
  await haloRequest(
    `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(name)}/publish`,
    settings,
    { method: 'PUT' },
  )
}

export async function unpublishRemotePost(name: string, settings: HaloSettings): Promise<void> {
  await haloRequest(
    `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(name)}/unpublish`,
    settings,
    { method: 'PUT' },
  )
}

export async function deleteRemotePost(name: string, settings: HaloSettings): Promise<void> {
  try {
    await haloRequest(
      `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(name)}`,
      settings,
      { method: 'DELETE' },
    )
  } catch (error) {
    if (!(error instanceof HaloApiError) || ![404, 405].includes(error.status)) throw error
    const post = await getPost(name, settings)
    await haloRequest(
      `/apis/content.halo.run/v1alpha1/posts/${encodeURIComponent(name)}`,
      settings,
      { method: 'PUT', body: { ...post, spec: { ...post.spec, deleted: true } } },
    )
  }
}

const CONFIG_MAP_PREFIX = 'halo-lite-writer-pat-'

export async function fetchStoredPat(
  fingerprint: string,
  username: string,
  password: string,
): Promise<{ salt: string; iv: string; data: string } | null> {
  const name = `${CONFIG_MAP_PREFIX}${fingerprint}`
  try {
    const configMap = await haloBasicRequest<HaloConfigMap>(
      `/apis/core.halo.run/v1alpha1/configmaps/${encodeURIComponent(name)}`,
      username,
      password,
    )
    const data = configMap.data ?? {}
    if (!data.pat || !data.salt || !data.iv) return null
    return { salt: data.salt, iv: data.iv, data: data.pat }
  } catch (error) {
    if (error instanceof HaloApiError && [403, 404].includes(error.status)) return null
    throw error
  }
}

export async function saveStoredPat(
  fingerprint: string,
  username: string,
  password: string,
  payload: { salt: string; iv: string; data: string },
): Promise<void> {
  const name = `${CONFIG_MAP_PREFIX}${fingerprint}`
  const path = `/apis/core.halo.run/v1alpha1/configmaps/${encodeURIComponent(name)}`
  const data = {
    pat: payload.data,
    salt: payload.salt,
    iv: payload.iv,
    username,
    updatedAt: new Date().toISOString(),
  }
  let existing: HaloConfigMap | null = null
  try {
    existing = await haloBasicRequest<HaloConfigMap>(path, username, password)
  } catch (error) {
    if (!(error instanceof HaloApiError) || error.status !== 404) throw error
  }
  if (existing) {
    await haloBasicRequest(path, username, password, {
      method: 'PUT',
      body: { ...existing, data: { ...existing.data, ...data } },
    })
    return
  }
  try {
    await haloBasicRequest('/apis/core.halo.run/v1alpha1/configmaps', username, password, {
      method: 'POST',
      body: {
        apiVersion: 'core.halo.run/v1alpha1',
        kind: 'ConfigMap',
        metadata: { name },
        data,
      },
    })
  } catch (error) {
    if (!(error instanceof HaloApiError) || error.status !== 409) throw error
    const current = await haloBasicRequest<HaloConfigMap>(path, username, password)
    await haloBasicRequest(path, username, password, {
      method: 'PUT',
      body: { ...current, data: { ...current.data, ...data } },
    })
  }
}


export function unwrapListedPost(item: ListedPost): HaloPost {
  if (item.post) return item.post
  if (item.metadata && item.spec) return item as HaloPost
  throw new HaloApiError('Halo 返回了无法识别的文章数据')
}

export async function fetchPostContent(name: string, settings: HaloSettings): Promise<string> {
  const result = await haloRequest<{ raw?: string; content?: string }>(
    `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(name)}/head-content`,
    settings,
  )
  const html = result.raw ?? result.content ?? ''
  const siteUrl = normalizeSiteUrl(settings.siteUrl)
  if (!html || !siteUrl) return html
  const document = new DOMParser().parseFromString(html, 'text/html')
  document.querySelectorAll<HTMLElement>('[src], [href]').forEach((element) => {
    for (const attribute of ['src', 'href']) {
      const value = element.getAttribute(attribute)
      if (value?.startsWith('/')) element.setAttribute(attribute, `${siteUrl}${value}`)
    }
  })
  return document.body.innerHTML
}

async function getPost(name: string, settings: HaloSettings): Promise<HaloPost> {
  return haloRequest(`/apis/content.halo.run/v1alpha1/posts/${encodeURIComponent(name)}`, settings)
}

function postPayload(draft: Draft, remote?: HaloPost) {
  return {
    post: {
      metadata: remote?.metadata ?? { name: draft.postName },
      spec: {
        ...remote?.spec,
        title: draft.title.trim(),
        slug: draft.slug || slugify(draft.title, draft.id),
        categories: draft.categories,
        tags: draft.tags,
        cover: draft.cover ?? remote?.spec.cover ?? '',
        deleted: false,
        publish: remote?.spec.publish ?? false,
        publishTime: draft.publishTime || remote?.spec.publishTime,
        pinned: draft.pinned ?? remote?.spec.pinned ?? false,
        allowComment: draft.allowComment ?? remote?.spec.allowComment ?? true,
        visible: draft.visible ?? remote?.spec.visible ?? 'PUBLIC',
        priority: draft.priority ?? remote?.spec.priority ?? 0,
        excerpt: {
          autoGenerate: draft.excerptAutoGenerate ?? remote?.spec.excerpt?.autoGenerate ?? true,
          raw: draft.excerpt ?? remote?.spec.excerpt?.raw ?? '',
        },
      },
    },
    content: {
      raw: draft.html,
      content: draft.html,
      rawType: 'HTML',
    },
  }
}

function unwrapPostResponse(response: HaloPost | { post: HaloPost }): HaloPost {
  return 'post' in response ? response.post : response
}

export async function saveDraftToHalo(
  draft: Draft,
  settings: HaloSettings,
  publish: boolean,
): Promise<{ permalink?: string; published: boolean }> {
  if (!draft.title.trim()) throw new HaloApiError('请先填写文章标题')
  draft.slug = draft.slug || slugify(draft.title, draft.id)
  let savedPost: HaloPost

  if (draft.lastSyncedAt) {
    const remote = await getPost(draft.postName, settings)
    const response = await haloRequest<HaloPost | { post: HaloPost }>(
      `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(draft.postName)}`,
      settings,
      { method: 'PUT', body: postPayload(draft, remote) },
    )
    savedPost = unwrapPostResponse(response)
  } else {
    try {
      const response = await haloRequest<HaloPost | { post: HaloPost }>(
        '/apis/api.console.halo.run/v1alpha1/posts',
        settings,
        { method: 'POST', body: postPayload(draft) },
      )
      savedPost = unwrapPostResponse(response)
    } catch (error) {
      if (!(error instanceof HaloApiError) || error.status !== 409) throw error
      const remote = await getPost(draft.postName, settings)
      const response = await haloRequest<HaloPost | { post: HaloPost }>(
        `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(draft.postName)}`,
        settings,
        { method: 'PUT', body: postPayload(draft, remote) },
      )
      savedPost = unwrapPostResponse(response)
    }
  }

  if (publish) {
    const response = await haloRequest<HaloPost | { post: HaloPost } | null>(
      `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(draft.postName)}/publish`,
      settings,
      { method: 'PUT' },
    )
    if (response) savedPost = unwrapPostResponse(response)
  }

  return {
    permalink: savedPost.status?.permalink,
    published: publish || Boolean(savedPost.spec?.publish),
  }
}

export async function fetchTaxonomies(settings: HaloSettings): Promise<{
  categories: HaloTaxonomy[]
  tags: HaloTaxonomy[]
}> {
  const [categories, tags] = await Promise.all([
    haloRequest<HaloListResult<HaloTaxonomy>>('/apis/content.halo.run/v1alpha1/categories?size=100', settings),
    haloRequest<HaloListResult<HaloTaxonomy>>('/apis/content.halo.run/v1alpha1/tags?size=100', settings),
  ])
  return { categories: categories.items ?? [], tags: tags.items ?? [] }
}

export type TaxonomyKind = 'category' | 'tag'

function taxonomyPaths(kind: TaxonomyKind): { console: string; content: string } {
  const plural = kind === 'category' ? 'categories' : 'tags'
  return {
    console: `/apis/api.console.halo.run/v1alpha1/${plural}`,
    content: `/apis/content.halo.run/v1alpha1/${plural}`,
  }
}

export async function createTaxonomy(
  kind: TaxonomyKind,
  displayName: string,
  settings: HaloSettings,
  details: { slug?: string; description?: string; color?: string; parent?: string } = {},
): Promise<HaloTaxonomy> {
  const name = displayName.trim()
  if (!name) throw new HaloApiError(`请输入${kind === 'category' ? '分类' : '标签'}名称`)
  const slug = details.slug?.trim() || slugify(name, `${kind}-${Date.now()}`)
  const body = {
    apiVersion: 'content.halo.run/v1alpha1',
    kind: kind === 'category' ? 'Category' : 'Tag',
    metadata: { name: slug, generateName: `${kind}-` },
    spec: kind === 'category'
      ? {
          displayName: name,
          slug,
          description: details.description ?? '',
          cover: '',
          template: '',
          priority: 0,
          ...(details.parent ? { parent: details.parent } : {}),
        }
      : {
          displayName: name,
          slug,
          description: details.description ?? '',
          color: details.color || '#ffffff',
          cover: '',
        },
  }
  const paths = taxonomyPaths(kind)
  try {
    return await haloRequest<HaloTaxonomy>(paths.console, settings, { method: 'POST', body })
  } catch (error) {
    if (!(error instanceof HaloApiError) || ![404, 405].includes(error.status)) throw error
  }
  try {
    return await haloRequest<HaloTaxonomy>(paths.content, settings, { method: 'POST', body })
  } catch (error) {
    if (error instanceof HaloApiError && error.status === 409) {
      throw new HaloApiError(`${kind === 'category' ? '分类' : '标签'}名称或标识已存在`)
    }
    throw new HaloApiError(`创建${kind === 'category' ? '分类' : '标签'}失败：${error instanceof Error ? error.message : name}`)
  }
}

export async function deleteTaxonomy(
  kind: TaxonomyKind,
  name: string,
  settings: HaloSettings,
): Promise<void> {
  const paths = taxonomyPaths(kind)
  try {
    await haloRequest(`${paths.console}/${encodeURIComponent(name)}`, settings, { method: 'DELETE' })
  } catch (error) {
    if (!(error instanceof HaloApiError) || ![404, 405].includes(error.status)) throw error
    await haloRequest(`${paths.content}/${encodeURIComponent(name)}`, settings, { method: 'DELETE' })
  }
}

export interface TaxonomyPatch {
  displayName: string
  slug: string
  description?: string
  color?: string
  parent?: string | null
}

export async function updateTaxonomy(
  kind: TaxonomyKind,
  name: string,
  patch: TaxonomyPatch,
  settings: HaloSettings,
): Promise<HaloTaxonomy> {
  if (!patch.displayName.trim()) throw new HaloApiError(`请输入${kind === 'category' ? '分类' : '标签'}名称`)
  if (!patch.slug.trim()) throw new HaloApiError(`请输入${kind === 'category' ? '分类' : '标签'}别名`)
  const paths = taxonomyPaths(kind)
  const url = `${paths.content}/${encodeURIComponent(name)}`
  const current = await haloRequest<HaloTaxonomy>(url, settings)
  const spec: Record<string, unknown> = {
    ...current.spec,
    displayName: patch.displayName.trim(),
    slug: patch.slug.trim(),
  }
  if (kind === 'category') {
    spec.description = patch.description ?? ''
    spec.parent = patch.parent || undefined
    delete spec.children
  } else {
    spec.description = patch.description ?? ''
    spec.color = patch.color || '#ffffff'
  }
  return haloRequest<HaloTaxonomy>(url, settings, {
    method: 'PUT',
    body: { ...current, spec },
  })
}

export async function fetchStoragePolicies(settings: HaloSettings): Promise<HaloStoragePolicy[]> {
  const result = await haloRequest<HaloListResult<HaloStoragePolicy>>(
    '/apis/storage.halo.run/v1alpha1/policies?page=1&size=100',
    settings,
  )
  return result.items ?? []
}

export async function fetchAttachments(
  settings: HaloSettings,
  options: { page?: number; size?: number; keyword?: string; imagesOnly?: boolean } = {},
): Promise<HaloListResult<HaloAttachment>> {
  const query = new URLSearchParams({
    page: String(options.page ?? 1),
    size: String(options.size ?? 60),
  })
  query.append('sort', 'metadata.creationTimestamp,desc')
  if (options.keyword?.trim()) query.set('keyword', options.keyword.trim())
  if (options.imagesOnly) query.append('accepts', 'image/*')
  return haloRequest(`/apis/api.console.halo.run/v1alpha1/attachments?${query}`, settings)
}

export async function deleteAttachment(name: string, settings: HaloSettings): Promise<void> {
  await haloRequest(`/apis/storage.halo.run/v1alpha1/attachments/${encodeURIComponent(name)}`, settings, {
    method: 'DELETE',
  })
}
