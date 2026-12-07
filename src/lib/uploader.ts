import Uppy from '@uppy/core'
import XHRUpload from '@uppy/xhr-upload'
import type { HaloSettings } from '../types'
import { API_BASE, authHeaders, fetchStoragePolicies } from './halo'
import { normalizeSiteUrl } from './utils'

export type UploadProgress = (percentage: number) => void

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function stringValue(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    if (typeof record[key] === 'string' && record[key]) return record[key] as string
  }
  return undefined
}

function attachmentUrl(body: unknown): string | undefined {
  const root = asRecord(body)
  const data = asRecord(root.data ?? root)
  const status = asRecord(data.status)
  const spec = asRecord(data.spec)
  return stringValue(status, ['permalink', 'uri'])
    ?? stringValue(spec, ['permalink', 'uri'])
    ?? stringValue(data, ['permalink', 'uri', 'url'])
}

async function resolvePolicyName(settings: HaloSettings): Promise<string> {
  const policies = await fetchStoragePolicies(settings)
  if (settings.storagePolicy) {
    const selected = policies.find((policy) => policy.metadata.name === settings.storagePolicy)
    if (!selected) throw new Error('所选存储策略已不存在，请前往设置重新选择')
    return selected.metadata.name
  }
  const first = policies[0]
  if (!first) throw new Error('Halo 尚未配置附件存储策略')
  return first.metadata.name
}

async function runUpload(
  file: File,
  policyName: string,
  settings: HaloSettings,
  onProgress: UploadProgress,
): Promise<string> {
  const uppy = new Uppy({
    id: `halo-writer-${Date.now()}`,
    autoProceed: false,
    restrictions: { maxNumberOfFiles: 1 },
  })
  let uploadError: Error | null = null

  try {
    uppy.use(XHRUpload, {
      endpoint: `${API_BASE}/apis/api.console.halo.run/v1alpha1/attachments/upload`,
      method: 'POST',
      formData: true,
      fieldName: 'file',
      headers: authHeaders(settings),
      timeout: 60_000,
      getResponseData: (xhr) => JSON.parse(xhr.responseText) as Record<string, unknown>,
    })
    uppy.on('upload-progress', (_file, progress) => {
      if (progress.bytesTotal) onProgress(Math.round(progress.bytesUploaded / progress.bytesTotal * 100))
    })
    uppy.on('upload-error', (_file, error) => { uploadError = error })
    uppy.setMeta({ policyName })
    uppy.addFile({ name: file.name, type: file.type, data: file, source: 'Halo Lite Writer' })
    const result = await uppy.upload()
    if (uploadError) throw uploadError
    const failed = result?.failed ?? []
    const successful = result?.successful ?? []
    if (failed.length > 0) throw new Error(failed[0]?.error || '上传失败')
    const url = attachmentUrl(successful[0]?.response?.body)
    if (!url) throw new Error('上传成功，但 Halo 未返回附件地址')
    onProgress(100)
    return url
  } finally {
    uppy.destroy()
  }
}

export async function uploadAttachment(
  file: File,
  settings: HaloSettings,
  onProgress: UploadProgress = () => {},
): Promise<string> {
  const policyName = await resolvePolicyName(settings)
  const url = await runUpload(file, policyName, settings, onProgress)
  return url.startsWith('/') ? `${normalizeSiteUrl(settings.siteUrl)}${url}` : url
}
