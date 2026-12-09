import { haloRequest } from './halo'
import { createId } from './utils'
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
  apiVersion?: string
  kind?: string
  metadata: { name: string; creationTimestamp?: string; version?: number; [key: string]: unknown }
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
  /** 插件返回的统计字段：点赞数、评论总数与已通过评论数。 */
  stats?: { upvote?: number; totalComment?: number; approvedComment?: number }
}

/**
 * 检测当前站点是否安装并启用了「瞬间」。
 * 先直接探测瞬间控制台接口：能访问就说明插件已启用且当前账号有权限，最可靠。
 * 接口不可用时再读插件清单，用于区分「已安装但未启用」，避免误报。
 */
export async function detectMomentsSupport(settings: HaloSettings): Promise<boolean> {
  try {
    await haloRequest(`${MOMENTS_API}/moments?page=1&size=1`, settings)
    return true
  } catch {
    try {
      const result = await haloRequest<HaloListResult<{
        metadata: { name: string }
        spec?: { enabled?: boolean }
      }>>('/apis/plugin.halo.run/v1alpha1/plugins?page=1&size=200', settings)
      const plugin = result.items?.find((item) => item.metadata.name === 'plugin-moments')
      return Boolean(plugin && plugin.spec?.enabled !== false)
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

export interface MomentPayload {
  html: string
  raw: string
  visible: 'PUBLIC' | 'PRIVATE'
  releaseTime: string
  medium?: MomentMedia[]
  tags?: string[]
}

export async function createMoment(
  settings: HaloSettings,
  input: MomentPayload & { owner: string },
): Promise<void> {
  await haloRequest(`${MOMENTS_API}/moments`, settings, {
    method: 'POST',
    body: {
      apiVersion: 'moment.halo.run/v1alpha1',
      kind: 'Moment',
      metadata: { name: createId() },
      spec: {
        content: { raw: input.raw, html: input.html, medium: input.medium ?? [] },
        owner: input.owner,
        visible: input.visible,
        releaseTime: input.releaseTime,
        tags: input.tags ?? [],
      },
    },
  })
}

/**
 * 修改已发布的瞬间：控制台接口没有更新方法，需要走扩展资源的 PUT。
 * 必须回传列表里拿到的完整对象（含 metadata.version），否则会触发版本冲突。
 */
export async function updateMoment(
  settings: HaloSettings,
  moment: HaloMoment,
  input: MomentPayload,
): Promise<void> {
  const body: HaloMoment = {
    ...moment,
    spec: {
      ...moment.spec,
      content: {
        ...moment.spec.content,
        raw: input.raw,
        html: input.html,
        medium: input.medium ?? [],
      },
      visible: input.visible,
      releaseTime: input.releaseTime,
      tags: input.tags ?? moment.spec.tags ?? [],
    },
  }
  await haloRequest(`${MOMENT_EXTENSION_API}/${encodeURIComponent(moment.metadata.name)}`, settings, {
    method: 'PUT',
    body,
  })
}

export async function deleteMoment(settings: HaloSettings, name: string): Promise<void> {
  await haloRequest(`${MOMENT_EXTENSION_API}/${encodeURIComponent(name)}`, settings, { method: 'DELETE' })
}
