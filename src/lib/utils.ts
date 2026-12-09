export const ACCOUNT_STORAGE_KEY = 'halo-lite-writer-account'

export type PostSlugGenerationStrategy = 'generateByTitle' | 'timestamp' | 'shortUUID' | 'UUID'

/** 当前登录账号标识（站点|用户名小写），用于按账号隔离本地数据。 */
export function currentAccountOwner(): string {
  try {
    const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY)
    if (!raw) return ''
    const parsed = JSON.parse(raw) as { siteUrl?: string; username?: string }
    if (!parsed.siteUrl || !parsed.username) return ''
    return `${parsed.siteUrl}|${parsed.username.trim().toLocaleLowerCase()}`
  } catch {
    return ''
  }
}

export function createId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

export function excerpt(html: string, length = 90): string {
  const text = plainText(html)
  return text.length > length ? `${text.slice(0, length)}…` : text
}

export function hasDraftContent(title: string, html: string): boolean {
  return Boolean(title.trim() || plainText(html) || /<(?:img|video|audio|a|table|hr)\b|data-type=/i.test(html))
}

export function normalizeSiteUrl(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

export function slugify(title: string, fallback: string): string {
  const slug = title
    .trim()
    .toLocaleLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{Letter}\p{Number}\-_]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || `post-${fallback.slice(0, 8)}`
}

export async function generatePostSlug(
  title: string,
  strategy: PostSlugGenerationStrategy,
  fallback: string,
): Promise<string> {
  if (strategy === 'timestamp') return Date.now().toString()
  if (strategy === 'UUID') return createId()
  if (strategy === 'shortUUID') {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => alphabet[byte % alphabet.length]).join('')
  }
  // 拼音转换表体积较大，只在真正按标题生成别名时才按需加载，避免拖慢首屏。
  const { slugify: haloSlugify } = await import('transliteration')
  return haloSlugify(title, { trim: true }) || slugify(title, fallback)
}

/** 把中文名称转成拼音别名，例如「感悟」→ gan-wu、「杂记」→ za-ji。 */
export async function pinyinSlug(name: string, fallback: string): Promise<string> {
  const trimmed = name.trim()
  if (!trimmed) return ''
  const { slugify: haloSlugify } = await import('transliteration')
  return haloSlugify(trimmed, { trim: true, lowercase: true, separator: '-' }) || slugify(trimmed, fallback)
}

export function formatDate(timestamp?: number | string): string {
  if (!timestamp) return '刚刚'
  const date = new Date(timestamp)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  // 非当天的日期带上完整年份（y年m月d日），避免跨年的「11月2日」无法区分是哪一年。
  return new Intl.DateTimeFormat('zh-CN', {
    year: sameDay ? undefined : 'numeric',
    month: sameDay ? undefined : 'short',
    day: sameDay ? undefined : 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export function formatFullDate(timestamp: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(timestamp))
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

export async function copyText(value: string): Promise<boolean> {
  if (!value) return false
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch {
      // 继续使用兼容方案
    }
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = value
    textarea.setAttribute('readonly', 'readonly')
    textarea.style.position = 'fixed'
    textarea.style.top = '-9999px'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    textarea.setSelectionRange(0, value.length)
    const ok = document.execCommand('copy')
    textarea.remove()
    return ok
  } catch {
    return false
  }
}
