import { haloRequest } from './halo'
import type { HaloListResult, HaloSettings } from '../types'

/** 瞬间插件（plugin-moments）的控制台接口，路径与插件源码 MomentEndpoint 保持一致。 */
const MOMENTS_API = '/apis/console.api.moment.halo.run/v1alpha1'
const MOMENT_EXTENSION_API = '/apis/moment.halo.run/v1alpha1/moments'

export interface MomentMedia {
  type: 'PHOTO' | 'VIDEO' | 'AUDIO' | 'POST'
  url: string
  originType?: string
}

export interface HaloMoment {
  metadata: { name: string; creationTimestamp?: string }
  spec: {
    content: { raw?: string; html?: string; medium?: MomentMedia[] }
    releaseTime?: string
    visible?: 'PUBLIC' | 'PRIVATE'
    owner?: string
    tags?: string[]
    approved?: boolean
  }
  status?: { permalink?: string }
}

export interface ListedMoment {
  moment: HaloMoment
  owner?: { name?: string; displayName?: string; avatar?: string }
  stats?: { upvote?: number; comment?: number }
}

/**
 * 检测当前站点是否安装并启用了「瞬间」。
 * 优先看插件清单（能区分“已安装但未启用”），清单不可读时退化为探测瞬间接口。
 */
export async function detectMomentsSupport(settings: HaloSettings): Promise<boolean> {
  try {
    const result = await haloRequest<HaloListResult<{
      metadata: { name: string }
      spec?: { enabled?: boolean }
    }>>('/apis/api.core.halo.run/v1alpha1/plugins?page=1&size=200', settings)
    const plugin = result.items?.find((item) => item.metadata.name === 'plugin-moments')
    return Boolean(plugin && plugin.spec?.enabled !== false)
  } catch {
    // 插件清单需要更高权限，普通角色可能读不到，此时直接探测瞬间接口。
    try {
      await haloRequest(`${MOMENTS_API}/moments?page=1&size=1`, settings)
      return true
    } catch {
      return false
    }
  }
}

export async function fetchMoments(
  settings: HaloSettings,
  options: { page?: number; size?: number } = {},
): Promise<HaloListResult<ListedMoment>> {
  const page = options.page ?? 1
  const size = options.size ?? 20
  return haloRequest<HaloListResult<ListedMoment>>(
    `${MOMENTS_API}/moments?page=${page}&size=${size}&sort=spec.releaseTime,desc`,
    settings,
  )
}

export interface CreateMomentInput {
  html: string
  raw: string
  owner: string
  visible: 'PUBLIC' | 'PRIVATE'
  medium?: MomentMedia[]
  tags?: string[]
}

export async function createMoment(settings: HaloSettings, input: CreateMomentInput): Promise<void> {
  await haloRequest(`${MOMENTS_API}/moments`, settings, {
    method: 'POST',
    body: {
      apiVersion: 'moment.halo.run/v1alpha1',
      kind: 'Moment',
      metadata: { name: crypto.randomUUID() },
      spec: {
        content: { raw: input.raw, html: input.html, medium: input.medium ?? [] },
        owner: input.owner,
        visible: input.visible,
        releaseTime: new Date().toISOString(),
        tags: input.tags ?? [],
      },
    },
  })
}

export async function deleteMoment(settings: HaloSettings, name: string): Promise<void> {
  await haloRequest(`${MOMENT_EXTENSION_API}/${encodeURIComponent(name)}`, settings, { method: 'DELETE' })
}
