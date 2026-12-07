import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Draft, HaloPost, HaloSettings } from '../types'
import { haloRequest, saveDraftToHalo } from './halo'
import { DEFAULT_SHORTCUTS } from './shortcuts'

const settings: HaloSettings = {
  siteUrl: 'https://blog.example.com',
  authMode: 'pat',
  token: 'pat_test',
  username: '',
  password: '',
  storagePolicy: '',
  shortcuts: { ...DEFAULT_SHORTCUTS },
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

describe('Halo API integration', () => {
  it('creates and publishes a post through the fixed proxy base', async () => {
    const post: HaloPost = {
      metadata: { name: 'writer-test' },
      spec: { title: '测试文章', slug: '测试文章', publish: false },
      status: { permalink: '/archives/test' },
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(post))
      .mockResolvedValueOnce(jsonResponse({ ...post, spec: { ...post.spec, publish: true } }))
    vi.stubGlobal('fetch', fetchMock)

    const draft: Draft = {
      id: '12345678-1234-1234-1234-123456789012',
      postName: 'writer-test',
      title: '测试文章',
      slug: '',
      html: '<p>正文</p>',
      json: { type: 'doc' },
      categories: ['notes'],
      tags: ['halo'],
      cover: 'https://cdn.example.com/cover.png',
      pinned: true,
      allowComment: false,
      visible: 'PRIVATE',
      priority: 2,
      excerptAutoGenerate: false,
      excerpt: '自定义摘要',
      createdAt: 1,
      updatedAt: 1,
      syncStatus: 'local',
      scrollTop: 0,
    }
    const result = await saveDraftToHalo(draft, settings, true)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][0]).toBe('/halo-api/apis/api.console.halo.run/v1alpha1/posts')
    expect(fetchMock.mock.calls[0][1].method).toBe('POST')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer pat_test')
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(payload.content).toEqual({ raw: '<p>正文</p>', content: '<p>正文</p>', rawType: 'HTML' })
    expect(payload.post.spec).toMatchObject({
      cover: 'https://cdn.example.com/cover.png',
      pinned: true,
      allowComment: false,
      visible: 'PRIVATE',
      priority: 2,
      excerpt: { autoGenerate: false, raw: '自定义摘要' },
    })
    expect(fetchMock.mock.calls[1][0]).toBe('/halo-api/apis/api.console.halo.run/v1alpha1/posts/writer-test/publish')
    expect(fetchMock.mock.calls[1][1].method).toBe('PUT')
    expect(result).toEqual({ permalink: '/archives/test', published: true })
  })

  it('does not retry authentication failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ detail: '凭据无效' }, 401))
    vi.stubGlobal('fetch', fetchMock)
    await expect(haloRequest('/apis/content.halo.run/v1alpha1/posts', settings)).rejects.toThrow('凭据无效')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
