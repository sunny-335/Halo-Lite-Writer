import TurndownService from 'turndown'
import { marked } from 'marked'
import JSZip from 'jszip'

const service = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
  emDelimiter: '*',
  hr: '---',
})

// 表格、嵌入内容在 Markdown 里没有原生表示：表格转 GFM 管道表格，媒体保留原始 HTML。
service.addRule('gfm-table', {
  filter: 'table',
  replacement: (_content, node) => {
    const rows = Array.from((node as HTMLElement).querySelectorAll('tr'))
    if (!rows.length) return ''
    const cellsOf = (row: Element) => Array.from(row.children).map((cell) =>
      (cell.textContent ?? '').trim().replace(/\|/g, '\\|').replace(/\s*\n+\s*/g, ' '),
    )
    const header = cellsOf(rows[0])
    const lines = [
      `| ${header.join(' | ')} |`,
      `| ${header.map(() => '---').join(' | ')} |`,
    ]
    rows.slice(1).forEach((row) => lines.push(`| ${cellsOf(row).join(' | ')} |`))
    return `\n\n${lines.join('\n')}\n\n`
  },
})
service.keep(['video', 'audio', 'iframe'])

/** 把编辑器 HTML 转成 Markdown 文件内容（标题放在首行 H1）。 */
export function draftToMarkdown(title: string, html: string): string {
  const body = service.turndown(html || '').trim()
  const heading = `# ${title.trim() || '无标题文章'}`
  return body ? `${heading}\n\n${body}\n` : `${heading}\n`
}

/** Markdown → 草稿标题与 HTML。优先取首个一级标题作为标题，并从正文中去掉。 */
export function markdownToDraft(markdown: string, fallbackTitle = ''): { title: string; html: string } {
  const source = markdown.replace(/\r\n?/g, '\n')
  const match = /^\s*#\s+(.+?)\s*(?:\n|$)/.exec(source)
  const title = (match?.[1] ?? fallbackTitle).trim()
  const body = match ? source.slice(match[0].length) : source
  const html = marked.parse(body, { async: false }) as string
  return { title, html }
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.slice(0, 80) || '无标题文章'
}

/** 导出文件名可选字段。 */
export type ExportNameField = 'publishTime' | 'title' | 'exportTime' | 'id'

/** 字段顺序即展示顺序；默认「发布时间 + 文章名称」。 */
export const EXPORT_NAME_FIELDS: { value: ExportNameField; label: string }[] = [
  { value: 'publishTime', label: '发布时间' },
  { value: 'title', label: '文章名称' },
  { value: 'exportTime', label: '导出时间' },
  { value: 'id', label: '文章 ID' },
]

export const DEFAULT_EXPORT_NAME_FIELDS: ExportNameField[] = ['publishTime', 'title']

const pad2 = (n: number) => String(n).padStart(2, '0')

/** 文件名安全的日期格式：2026年10月03日15-30-16（冒号在 Windows 文件名里非法，改用短横线）。 */
function formatDateForFile(date: Date): string {
  return `${date.getFullYear()}年${pad2(date.getMonth() + 1)}月${pad2(date.getDate())}日${pad2(date.getHours())}-${pad2(date.getMinutes())}-${pad2(date.getSeconds())}`
}

/**
 * 按所选字段生成导出文件名（不含扩展名）。
 * publishTime 为空时回退到 updatedAt / createdAt，再不行用当前时间。
 */
export function buildExportFileName(
  draft: { title?: string; publishTime?: string; updatedAt?: number; createdAt?: number; id?: string },
  fields: ExportNameField[],
): string {
  const parts: string[] = []
  for (const field of fields) {
    if (field === 'title') {
      parts.push((draft.title ?? '').trim() || '无标题文章')
    } else if (field === 'id') {
      if (draft.id) parts.push(draft.id)
    } else if (field === 'publishTime') {
      const ts = draft.publishTime || draft.updatedAt || draft.createdAt
      parts.push(ts ? formatDateForFile(new Date(ts)) : formatDateForFile(new Date()))
    } else if (field === 'exportTime') {
      parts.push(formatDateForFile(new Date()))
    }
  }
  return sanitizeFileName(parts.join(' '))
}

/** 批量打包成 zip，重名文件自动加序号。 */
export async function draftsToZip(files: { name: string; content: string }[]): Promise<Blob> {
  const zip = new JSZip()
  const used = new Set<string>()
  files.forEach((file) => {
    const base = sanitizeFileName(file.name)
    let name = `${base}.md`
    let index = 2
    while (used.has(name)) {
      name = `${base}-${index}.md`
      index += 1
    }
    used.add(name)
    zip.file(name, file.content)
  })
  return zip.generateAsync({ type: 'blob' })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}
