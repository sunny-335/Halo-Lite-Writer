import Uppy from '@uppy/core'
import XHRUpload from '@uppy/xhr-upload'
import type { HaloSettings, PresignedUpload } from '../types'
import { API_BASE, authHeaders, haloRequest } from './halo'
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

async function requestPresignedUpload(file: File, settings: HaloSettings): Promise<PresignedUpload> {
  const response = await haloRequest<Record<string, unknown>>(settings.s3PresignEndpoint, settings, {
    method: 'POST',
    body: {
      fileName: file.name,
      filename: file.name,
      contentType: file.type || 'application/octet-stream',
      size: file.size,
    },
  })
  const data = asRecord(response.data ?? response)
  const uploadUrl = stringValue(data, ['uploadUrl', 'presignedUrl', 'signedUrl', 'url'])
  if (!uploadUrl) throw new Error('S3 预签名接口未返回 uploadUrl')
  const headerValues = asRecord(data.headers)
  const headers = Object.fromEntries(
    Object.entries(headerValues).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
  if (!Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) {
    headers['Content-Type'] = file.type || 'application/octet-stream'
  }
  return {
    uploadUrl,
    publicUrl: stringValue(data, ['permalink', 'uri', 'publicUrl', 'downloadUrl']) ?? uploadUrl.split('?')[0],
    headers,
  }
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

async function runUpload(
  file: File,
  options: {
    endpoint: string
    method: 'PUT' | 'POST'
    formData: boolean
    headers: Record<string, string>
    publicUrl?: string
  },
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
      endpoint: options.endpoint,
      method: options.method,
      formData: options.formData,
      fieldName: 'file',
      headers: options.headers,
      timeout: 60_000,
      getResponseData: (xhr) => {
        if (options.publicUrl) return { url: options.publicUrl }
        return JSON.parse(xhr.responseText) as Record<string, unknown>
      },
    })
    uppy.on('upload-progress', (_file, progress) => {
      if (progress.bytesTotal) onProgress(Math.round(progress.bytesUploaded / progress.bytesTotal * 100))
    })
    uppy.on('upload-error', (_file, error) => { uploadError = error })
    uppy.addFile({ name: file.name, type: file.type, data: file, source: 'Halo Lite Writer' })
    const result = await uppy.upload()
    if (uploadError) throw uploadError
    const failed = result?.failed ?? []
    const successful = result?.successful ?? []
    if (failed.length > 0) {
      throw new Error(failed[0]?.error || '上传失败')
    }
    const body = successful[0]?.response?.body
    const url = options.publicUrl ?? attachmentUrl(body)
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
  onFallback: () => void = () => {},
): Promise<string> {
  const normalizeUrl = (url: string) => url.startsWith('/')
    ? `${normalizeSiteUrl(settings.siteUrl)}${url}`
    : url

  if (settings.s3PresignEndpoint) {
    try {
      const presigned = await requestPresignedUpload(file, settings)
      const url = await runUpload(file, {
        endpoint: presigned.uploadUrl,
        method: 'PUT',
        formData: false,
        headers: presigned.headers,
        publicUrl: presigned.publicUrl,
      }, onProgress)
      return normalizeUrl(url)
    } catch {
      onFallback()
      onProgress(0)
    }
  }

  const url = await runUpload(file, {
    endpoint: `${API_BASE}/apis/api.console.halo.run/v1alpha1/attachments/upload`,
    method: 'POST',
    formData: true,
    headers: authHeaders(settings),
  }, onProgress)
  return normalizeUrl(url)
}
