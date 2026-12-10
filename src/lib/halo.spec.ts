import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Draft, HaloPost, HaloSettings } from '../types'
import { haloRequest, saveDraftToHalo } from './halo'
import { DEFAULT_SHORTCUTS } from './shortcuts'
import { generatePostSlug } from './utils'

const settings: HaloSettings = {
  siteUrl: 'https://blog.example.com',
  token: 'pat_test',
  storagePolicy: '',
  shortcuts: { ...DEFAULT_SHORTCUTS },
  loadMode: 'click',
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

function baseDraft(): Draft {
  return {
    id: '12345678-1234-1234-1234-123456789012',
    postName: 'writer-test',
    title: '测试文章',
    slug: '',
    html: '<p>正文</p>',
    json: { type: 'doc' },
    categories: ['notes'],
    tags: ['halo'],
    cover: '',
    pinned: false,
    allowComment: true,
    visible: 'PUBLIC',
    priority: 0,
    excerptAutoGenerate: true,
    excerpt: '',
    createdAt: 1,
    updatedAt: 1,
    syncStatus: 'local',
    scrollTop: 0,
  }
}

describe('Halo API integration', () => {
  it('creates and publishes a post through the fixed proxy base', async () => {
    const post: HaloPost = {
      metadata: { name: 'writer-test', version: 4 },
      spec: { title: '测试文章', slug: '测试文章', publish: false },
      status: { permalink: '/archives/test' },
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ postSlugGenerationStrategy: 'generateByTitle' }))
      .mockResolvedValueOnce(jsonResponse(post))
      .mockResolvedValueOnce(jsonResponse({ ...post, spec: { ...post.spec, publish: true } }))
    vi.stubGlobal('fetch', fetchMock)

    const draft: Draft = {
      ...baseDraft(),
      categories: ['notes'],
      tags: ['halo'],
      cover: 'https://cdn.example.com/cover.png',
      pinned: true,
      allowComment: false,
      visible: 'PRIVATE',
      priority: 2,
      excerptAutoGenerate: false,
      excerpt: '自定义摘要',
    }
    const result = await saveDraftToHalo(draft, settings, true)

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[0][0]).toBe('/halo-api/actuator/globalinfo')
    expect(fetchMock.mock.calls[1][0]).toBe('/halo-api/apis/api.console.halo.run/v1alpha1/posts')
    expect(fetchMock.mock.calls[1][1].method).toBe('POST')
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer pat_test')
    const payload = JSON.parse(fetchMock.mock.calls[1][1].body)
    expect(payload.content).toEqual({ raw: '<p>正文</p>', content: '<p>正文</p>', rawType: 'HTML' })
    expect(payload.post.spec).toMatchObject({
      cover: 'https://cdn.example.com/cover.png',
      pinned: true,
      allowComment: false,
      visible: 'PRIVATE',
      priority: 2,
      excerpt: { autoGenerate: false, raw: '自定义摘要' },
    })
    expect(fetchMock.mock.calls[2][0]).toBe('/halo-api/apis/api.console.halo.run/v1alpha1/posts/writer-test/publish')
    expect(fetchMock.mock.calls[2][1].method).toBe('PUT')
    expect(result).toEqual({ permalink: '/archives/test', published: true, version: '4' })
  })

  it('creates a new post with a unique slug when only the slug conflicts', async () => {
    const created: HaloPost = {
      metadata: { name: 'writer-test', version: 1 },
      spec: { title: '测试文章', slug: 'ce-shi-wen-zhang-ab12cd', publish: false },
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ postSlugGenerationStrategy: 'generateByTitle' }))
      .mockResolvedValueOnce(jsonResponse({ detail: 'slug already exists' }, 409))
      .mockResolvedValueOnce(jsonResponse({ detail: 'post not found' }, 404))
      .mockResolvedValueOnce(jsonResponse(created))
    vi.stubGlobal('fetch', fetchMock)

    const draft = baseDraft()
    const result = await saveDraftToHalo(draft, settings, false)

    expect(fetchMock).toHaveBeenCalledTimes(4)
    // 冲突后不能按别名去更新别人的文章，而是换一个唯一别名重新创建。
    expect(fetchMock.mock.calls[2][0]).toBe('/halo-api/apis/content.halo.run/v1alpha1/posts/writer-test')
    expect(fetchMock.mock.calls[3][0]).toBe('/halo-api/apis/api.console.halo.run/v1alpha1/posts')
    expect(fetchMock.mock.calls[3][1].method).toBe('POST')
    const payload = JSON.parse(fetchMock.mock.calls[3][1].body)
    expect(payload.post.spec.slug).toMatch(/^ce-shi-wen-zhang-[0-9a-z]{6}$/)
    expect(draft.postName).toBe('writer-test')
    expect(result.published).toBe(false)
  })

  it('generates slugs with the same strategies as Halo', async () => {
    expect(await generatePostSlug('Hello Halo', 'generateByTitle', 'fallback')).toBe('hello-halo')
    expect(await generatePostSlug('测试文章', 'generateByTitle', 'fallback')).toBe('ce-shi-wen-zhang')
    expect(await generatePostSlug('任意标题', 'timestamp', 'fallback')).toMatch(/^\d{13}$/)
    expect(await generatePostSlug('任意标题', 'shortUUID', 'fallback')).toMatch(/^[A-Za-z0-9]{8}$/)
    expect(await generatePostSlug('任意标题', 'UUID', 'fallback')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('does not retry authentication failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ detail: '凭据无效' }, 401))
    vi.stubGlobal('fetch', fetchMock)
    await expect(haloRequest('/apis/content.halo.run/v1alpha1/posts', settings)).rejects.toThrow('凭据无效')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
