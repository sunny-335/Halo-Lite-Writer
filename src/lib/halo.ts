import { JSEncrypt } from 'jsencrypt'
import type {
  Draft,
  HaloListResult,
  HaloPost,
  HaloSettings,
  HaloStoragePolicy,
  HaloAttachment,
  HaloTaxonomy,
  ListedPost,
} from '../types'
import { generatePostSlug, normalizeSiteUrl, slugify, sleep } from './utils'
import type { PostSlugGenerationStrategy } from './utils'

export const API_BASE = '/halo-api'
const MAX_RETRIES = 3
const XHR_HEADERS = {
  Accept: 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
}

export class HaloApiError extends Error {
  status: number

  constructor(message: string, status = 0) {
    super(message)
    this.name = 'HaloApiError'
    this.status = status
  }
}

export function patAuthorization(token: string): string {
  return `Bearer ${token.trim()}`
}

export function authHeaders(settings: HaloSettings): Record<string, string> {
  return {
    Authorization: patAuthorization(settings.token),
    'X-Requested-With': 'XMLHttpRequest',
  }
}

export function assertConnection(settings: HaloSettings): void {
  if (!normalizeSiteUrl(settings.siteUrl)) throw new HaloApiError('请先在设置中填写 Halo 站点地址')
  if (!settings.token.trim()) throw new HaloApiError('请先登录并配置个人访问令牌')
}

/**
 * 构造 Halo 文章的主题预览地址：未发布的草稿也能通过该地址用当前主题渲染预览，
 * 需要在同一浏览器登录 Halo 控制台（与 Halo 原生编辑器的「预览」行为一致）。
 * 形如 https://example.com/preview/posts/{postName}
 */
export function buildPostPreviewUrl(siteUrl: string, postName: string): string {
  return `${normalizeSiteUrl(siteUrl)}/preview/posts/${encodeURIComponent(postName)}`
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
  // POST 不是幂等操作，网络错误或 5xx 时自动重试可能重复创建文章、分类。
  const maxAttempts = method === 'POST' ? 1 : MAX_RETRIES + 1
  let lastError: Error | null = null

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await fetch(`${API_BASE}${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          ...XHR_HEADERS,
          Authorization: authorization,
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      })
      const body = await parseResponse(response)
      if (response.ok) {
        if (typeof body === 'string' && /^\s*</.test(body)) {
          throw new HaloApiError('Halo 接口返回了 HTML 页面，请检查 /halo-api 反向代理是否剥离了前缀', response.status)
        }
        return body as T
      }

      const error = new HaloApiError(responseMessage(body, response.status), response.status)
      const retryable = [408, 425, 429].includes(response.status) || response.status >= 500
      if (!retryable || attempt === maxAttempts - 1) throw error
      lastError = error
    } catch (error) {
      if (error instanceof HaloApiError && error.status > 0 && error.status < 500 && ![408, 425, 429].includes(error.status)) {
        throw error
      }
      lastError = error instanceof Error ? error : new Error('网络连接失败')
      if (attempt === maxAttempts - 1) break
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

interface HaloCurrentUser {
  metadata?: { name?: string }
  user?: { metadata?: { name?: string } }
}

/** 返回当前 Halo 会话对应的用户名；未登录返回 null，已登录但结构未知返回空字符串。 */
async function sessionUsername(): Promise<string | null> {
  const probe = await fetch(`${API_BASE}/apis/uc.api.halo.run/v1alpha1/users/-`, {
    credentials: 'same-origin',
    headers: XHR_HEADERS,
  })
  if (probe.status === 401) return null
  if (!probe.ok) throw new HaloApiError(`Halo 登录状态校验失败（${probe.status}）`, probe.status)
  const body = await probe.json().catch(() => null) as HaloCurrentUser | null
  return body?.metadata?.name ?? body?.user?.metadata?.name ?? ''
}

/**
 * Halo 不支持 HTTP Basic Auth，密码校验只能通过它的表单登录（/login + CSRF）完成。
 * 校验成功后会话立即弃用，业务请求全部只使用个人访问令牌（PAT）。
 */
export async function verifyHaloPassword(username: string, password: string): Promise<void> {
  const name = username.trim()
  if (!name) throw new HaloApiError('请输入 Halo 用户名')
  if (!password) throw new HaloApiError('请输入 Halo 密码')

  let page: Response
  try {
    page = await fetch(`${API_BASE}/login`, {
      credentials: 'same-origin',
      headers: { Accept: 'text/html' },
    })
  } catch {
    throw new HaloApiError('无法连接 Halo 登录页，请检查网络与 /halo-api 反向代理')
  }
  if (!page.ok) {
    throw new HaloApiError(`Halo 登录页返回 ${page.status}，请确认 /halo-api 反向代理已去除前缀`, page.status)
  }
  const html = await page.text()
  if (!/name="_csrf"/.test(html)) {
    // 浏览器里已有 Halo 会话时，Halo 会把 /login 302 到 /console，
    // 该路径由前端 SPA 接管，返回的是 index.html，自然没有 CSRF。
    // 此时会话本身已经证明了身份，直接复用，避免死循环。
    const existing = await sessionUsername()
    if (existing !== null) {
      if (existing && existing !== name) {
        throw new HaloApiError(`当前浏览器已登录 Halo 账号「${existing}」，请先退出该账号或清除本站 Cookie 后再登录 ${name}`)
      }
      return
    }
    throw new HaloApiError('Halo 登录页未返回 CSRF 令牌（可能被重定向到了前端页面），请检查 /halo-api 反向代理是否指向 Halo 根路径')
  }
  if (/name="captcha"/i.test(html)) {
    throw new HaloApiError('站点启用了登录验证码，无法自动校验密码；请先在 Halo 关闭验证码后重试')
  }
  const csrf = /name="_csrf"[^>]*value="([^"]+)"/.exec(html)?.[1]
    ?? /value="([^"]+)"[^>]*name="_csrf"/.exec(html)?.[1]
  if (!csrf) throw new HaloApiError('未能读取 Halo 登录页的 CSRF 令牌')

  // Halo 登录页会用 JSEncrypt（RSA PKCS#1 v1.5）加密密码后再提交，必须使用同一公钥加密。
  const rawKey = /publicKey\s*=\s*"((?:[^"\\]|\\.)+)"/.exec(html)?.[1]
  let passwordValue = password
  if (rawKey) {
    const encryptor = new JSEncrypt()
    encryptor.setPublicKey(rawKey.replace(/\\\//g, '/'))
    const encrypted = encryptor.encrypt(password)
    if (!encrypted) throw new HaloApiError('密码加密失败，请刷新后重试')
    passwordValue = encrypted
  }

  const body = new URLSearchParams({ username: name, password: passwordValue, _csrf: csrf })
  await fetch(`${API_BASE}/login`, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'follow',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'text/html' },
    body: body.toString(),
  })

  const sessionName = await sessionUsername()
  if (sessionName === null) {
    throw new HaloApiError('用户名或密码错误，或站点开启了二次验证', 401)
  }
  if (sessionName && sessionName !== name) {
    throw new HaloApiError(`登录后 Halo 返回的账号是「${sessionName}」，与输入的 ${name} 不一致`)
  }

  await fetch(`${API_BASE}/logout`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { ...XHR_HEADERS, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: '',
  }).catch(() => undefined)
}

export async function verifyPatToken(token: string): Promise<void> {
  if (!token.trim()) throw new HaloApiError('请输入个人访问令牌')
  await request('/apis/uc.api.halo.run/v1alpha1/users/-', patAuthorization(token))
}

export async function testConnection(settings: HaloSettings): Promise<void> {
  await haloRequest('/apis/uc.api.halo.run/v1alpha1/users/-', settings)
}

async function fetchAllPages<T>(path: string, settings: HaloSettings): Promise<T[]> {
  const items: T[] = []
  // Halo 的分页从 1 开始，page=0 会被当成 1，导致第一页被重复拉取。
  // 最多 20 页（2000 条），避免异常分页元数据导致死循环。
  for (let page = 1; page <= 20; page += 1) {
    const query = new URLSearchParams({ page: String(page), size: '100' })
    const separator = path.includes('?') ? '&' : '?'
    const result = await haloRequest<HaloListResult<T>>(`${path}${separator}${query}`, settings)
    const batch = result.items ?? []
    items.push(...batch)
    if (!result.hasNext || batch.length === 0) break
  }
  return items
}

export async function fetchRemotePosts(settings: HaloSettings): Promise<ListedPost[]> {
  const items = await fetchAllPages<ListedPost>(
    '/apis/api.console.halo.run/v1alpha1/posts?sort=metadata.creationTimestamp,desc',
    settings,
  )
  return items.filter((item) => {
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
    // 优先走 Halo 的回收站接口，避免 DELETE 直接物理删除文章。
    await haloRequest(
      `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(name)}/recycle`,
      settings,
      { method: 'PUT' },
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

const APP_API_BASE = '/app-api'

export interface StoredPatRecord {
  salt: string
  iv: string
  data: string
}

export interface BoundAccount {
  username: string
  siteUrl: string
}

/** 服务器上是否已为该用户名绑定站点域名（用于登录时跳过首次配置）。 */
export async function lookupBoundAccount(username: string): Promise<BoundAccount | null> {
  const name = username.trim()
  if (!name) return null
  let response: Response
  try {
    response = await fetch(`${APP_API_BASE}/account/lookup?username=${encodeURIComponent(name)}`, {
      headers: { Accept: 'application/json' },
    })
  } catch {
    throw appApiUnavailable()
  }
  if (response.status === 404) return null
  if (!response.ok) throw new HaloApiError(`查询账号绑定失败（${response.status}）`, response.status)
  const body = await response.json().catch(() => null) as Partial<BoundAccount> | null
  if (!body || typeof body.siteUrl !== 'string' || !body.siteUrl) return null
  return { username: typeof body.username === 'string' ? body.username : name, siteUrl: body.siteUrl }
}

function appApiUnavailable(): HaloApiError {
  return new HaloApiError('无法连接 Lite Writer 数据服务，请确认 server 已启动并配置 /app-api 反向代理')
}

export async function fetchStoredPat(fingerprint: string): Promise<StoredPatRecord | null> {
  let response: Response
  try {
    response = await fetch(`${APP_API_BASE}/pat/${fingerprint}`, { headers: { Accept: 'application/json' } })
  } catch {
    throw appApiUnavailable()
  }
  if (response.status === 404) return null
  if (!response.ok) throw new HaloApiError(`读取服务器令牌失败（${response.status}）`, response.status)
  const body = await response.json().catch(() => null) as Partial<StoredPatRecord> | null
  if (!body || typeof body.salt !== 'string' || typeof body.iv !== 'string' || typeof body.data !== 'string') {
    throw new HaloApiError('服务器返回的令牌数据格式不正确')
  }
  return { salt: body.salt, iv: body.iv, data: body.data }
}

export async function saveStoredPat(
  fingerprint: string,
  username: string,
  payload: StoredPatRecord,
  siteUrl?: string,
): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${APP_API_BASE}/pat/${fingerprint}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ username, siteUrl, salt: payload.salt, iv: payload.iv, data: payload.data }),
    })
  } catch {
    throw appApiUnavailable()
  }
  if (!response.ok) {
    const message = await response.text().catch(() => '')
    throw new HaloApiError(message || `保存令牌失败（${response.status}）`, response.status)
  }
}

export interface AccountItem {
  kind: 'config' | 'draft'
  key: string
  iv: string
  data: string
  updatedAt: number
}

export interface AccountPushPayload {
  items: AccountItem[]
  removed: { kind: 'config' | 'draft'; key: string }[]
}

/** 读取服务器上当前账号的密文配置与草稿。 */
export async function fetchAccountData(fingerprint: string): Promise<AccountItem[]> {
  let response: Response
  try {
    response = await fetch(`${APP_API_BASE}/account/${fingerprint}`, { headers: { Accept: 'application/json' } })
  } catch {
    throw appApiUnavailable()
  }
  if (response.status === 404) return []
  if (!response.ok) throw new HaloApiError(`读取账号数据失败（${response.status}）`, response.status)
  const body = await response.json().catch(() => null) as { items?: AccountItem[] } | null
  return Array.isArray(body?.items) ? body.items : []
}

/** 把本机新增/修改的密文数据推送到服务器，并删除已彻底删除的条目。 */
export async function pushAccountData(fingerprint: string, payload: AccountPushPayload): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${APP_API_BASE}/account/${fingerprint}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch {
    throw appApiUnavailable()
  }
  if (!response.ok) {
    const message = await response.text().catch(() => '')
    throw new HaloApiError(message || `同步账号数据失败（${response.status}）`, response.status)
  }
}


export function unwrapListedPost(item: ListedPost): HaloPost {
  if (item.post) return item.post
  if (item.metadata && item.spec) return item as HaloPost
  throw new HaloApiError('Halo 返回了无法识别的文章数据')
}

/**
 * 文章的远端版本标记：Halo 每次更新都会自增 metadata.version，
 * 取不到时退回 Kubernetes 的 resourceVersion。用于判断「远端有没有改动」，
 * 避免每次同步都把所有草稿的正文逐篇重新拉一遍。
 */
export function postVersion(item: ListedPost | HaloPost): string {
  let metadata: Record<string, unknown>
  try {
    metadata = unwrapListedPost(item as ListedPost).metadata as unknown as Record<string, unknown>
  } catch {
    return ''
  }
  const value = metadata.version ?? metadata.resourceVersion ?? metadata.generation
  return value === undefined || value === null ? '' : String(value)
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
      // 以 // 开头的是协议相对 URL（如 //cdn.example.com/a.png），不能拼站点域名。
      if (value?.startsWith('/') && !value.startsWith('//')) element.setAttribute(attribute, `${siteUrl}${value}`)
    }
  })
  return document.body.innerHTML
}

async function getPost(name: string, settings: HaloSettings): Promise<HaloPost> {
  return haloRequest(`/apis/content.halo.run/v1alpha1/posts/${encodeURIComponent(name)}`, settings)
}

/** 读取单篇文章的最新状态，用于打开草稿前判断远端是否被改过。 */
export async function fetchRemotePost(name: string, settings: HaloSettings): Promise<HaloPost> {
  return getPost(name, settings)
}

function postPayload(draft: Draft, remote?: HaloPost) {
  return {
    post: {
      metadata: remote?.metadata ?? { name: draft.postName },
      spec: {
        ...remote?.spec,
        title: draft.title.trim() || '无标题文章',
        slug: draft.slug,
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

export async function generateHaloPostSlug(draft: Draft, settings: HaloSettings): Promise<string> {
  const globalInfo = await haloRequest<{ postSlugGenerationStrategy?: PostSlugGenerationStrategy }>(
    '/actuator/globalinfo',
    settings,
  )
  const strategy = globalInfo.postSlugGenerationStrategy ?? 'generateByTitle'
  return generatePostSlug(draft.title, strategy, draft.id)
}

export async function saveDraftToHalo(
  draft: Draft,
  settings: HaloSettings,
  publish: boolean,
): Promise<{ permalink?: string; published: boolean; version: string }> {
  // 允许不写标题：与编辑器占位一致，自动补为《无标题文章》。
  if (!draft.title.trim()) draft.title = '无标题文章'
  draft.slug = draft.slug.trim() || await generateHaloPostSlug(draft, settings)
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
      // 409 表示文章名或别名与 Halo 上已有文章冲突。
      // 先确认是否只是文章名相同（同一篇文章），是则改为更新。
      let sameName: HaloPost | null = null
      try {
        sameName = await getPost(draft.postName, settings)
      } catch {
        sameName = null
      }
      if (sameName) {
        draft.postName = sameName.metadata.name
        const response = await haloRequest<HaloPost | { post: HaloPost }>(
          `/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(sameName.metadata.name)}`,
          settings,
          { method: 'PUT', body: postPayload(draft, sameName) },
        )
        savedPost = unwrapPostResponse(response)
      } else {
        // 仅别名冲突：Halo 上另有一篇同别名文章，绝不能覆盖它。
        // 换一个唯一别名后重新创建，保证两篇文章都能保存。
        draft.slug = `${draft.slug}-${Date.now().toString(36).slice(-6)}`
        const response = await haloRequest<HaloPost | { post: HaloPost }>(
          '/apis/api.console.halo.run/v1alpha1/posts',
          settings,
          { method: 'POST', body: postPayload(draft) },
        )
        savedPost = unwrapPostResponse(response)
      }
    }
  }

  // Halo 可能按自身策略生成文章名，后续同步必须以服务端返回的文章名为准。
  draft.postName = savedPost.metadata.name || draft.postName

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
    version: postVersion(savedPost),
  }
}

export async function fetchTaxonomies(settings: HaloSettings): Promise<{
  categories: HaloTaxonomy[]
  tags: HaloTaxonomy[]
}> {
  const [categories, tags] = await Promise.all([
    fetchAllPages<HaloTaxonomy>('/apis/content.halo.run/v1alpha1/categories', settings),
    fetchAllPages<HaloTaxonomy>('/apis/content.halo.run/v1alpha1/tags', settings),
  ])
  return { categories, tags }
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
  options: { page?: number; size?: number; keyword?: string; accepts?: string } = {},
): Promise<HaloListResult<HaloAttachment>> {
  const query = new URLSearchParams({
    page: String(options.page ?? 1),
    size: String(options.size ?? 60),
  })
  query.append('sort', 'metadata.creationTimestamp,desc')
  if (options.keyword?.trim()) query.set('keyword', options.keyword.trim())
  if (options.accepts) query.append('accepts', options.accepts)
  return haloRequest(`/apis/api.console.halo.run/v1alpha1/attachments?${query}`, settings)
}

export async function deleteAttachment(name: string, settings: HaloSettings): Promise<void> {
  await haloRequest(`/apis/storage.halo.run/v1alpha1/attachments/${encodeURIComponent(name)}`, settings, {
    method: 'DELETE',
  })
}
