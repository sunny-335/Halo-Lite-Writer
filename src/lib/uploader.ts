import type { HaloSettings } from '../types'
import { API_BASE, authHeaders, fetchStoragePolicies } from './halo'
import { normalizeSiteUrl } from './utils'
import { beginUpload, endUpload } from './uploadState'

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

function errorMessage(body: unknown, fallback: string): string {
  const root = asRecord(body)
  const message = stringValue(root, ['message'])
  if (message) return message
  const details = root.details
  if (Array.isArray(details) && details.length) {
    const first = asRecord(details[0])
    return stringValue(first, ['message', 'reason']) ?? fallback
  }
  return fallback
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
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('policyName', policyName)
    // 第三个参数显式指定文件名，确保 multipart 的 Content-Disposition 携带原始文件名：
    // 移动端部分浏览器（尤其从相册/相机选取）会丢失 file.name，这里兜底为 'upload'。
    form.append('file', file, file.name || 'upload')

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_BASE}/apis/api.console.halo.run/v1alpha1/attachments/upload`)
    xhr.responseType = 'json'
    xhr.timeout = 60_000
    for (const [key, value] of Object.entries(authHeaders(settings))) {
      xhr.setRequestHeader(key, value)
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const url = attachmentUrl(xhr.response)
        if (!url) return reject(new Error('上传成功，但 Halo 未返回附件地址'))
        onProgress(100)
        resolve(url)
        return
      }
      reject(new Error(errorMessage(xhr.response, `上传失败（${xhr.status}）`)))
    }
    xhr.onerror = () => reject(new Error('网络错误，上传失败'))
    xhr.ontimeout = () => reject(new Error('上传超时，请重试'))
    xhr.send(form)
  })
}

export async function uploadAttachment(
  file: File,
  settings: HaloSettings,
  onProgress: UploadProgress = () => {},
): Promise<string> {
  // 统一在上传入口登记状态：上传中切换页面/关闭标签页会触发二次确认。
  beginUpload()
  try {
    const policyName = await resolvePolicyName(settings)
    const url = await runUpload(file, policyName, settings, onProgress)
    return url.startsWith('/') ? `${normalizeSiteUrl(settings.siteUrl)}${url}` : url
  } finally {
    endUpload()
  }
}
