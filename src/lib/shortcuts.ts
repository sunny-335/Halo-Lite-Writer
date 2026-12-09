import type { ShortcutAction, ShortcutMap } from '../types'

export const SHORTCUT_DEFINITIONS: { action: ShortcutAction; label: string }[] = [
  ...Array.from({ length: 6 }, (_, index) => ({
    action: `heading${index + 1}` as ShortcutAction,
    label: `${index + 1} 级标题`,
  })),
  { action: 'bold', label: '加粗' },
  { action: 'italic', label: '倾斜' },
  { action: 'underline', label: '下划线' },
  { action: 'strike', label: '删除线' },
  { action: 'highlight', label: '高亮' },
  { action: 'inlineCode', label: '行内代码' },
  { action: 'link', label: '插入链接' },
  { action: 'image', label: '插入图片块' },
  { action: 'attachment', label: '打开附件库' },
  { action: 'audio', label: '插入音频块' },
  { action: 'video', label: '插入视频块' },
  { action: 'gallery', label: '插入图片集' },
  { action: 'embed', label: '插入嵌入网页' },
  { action: 'table', label: '插入表格' },
  { action: 'horizontalRule', label: '插入分割线' },
  { action: 'bulletList', label: '无序列表' },
  { action: 'orderedList', label: '有序列表' },
  { action: 'taskList', label: '任务列表' },
  { action: 'quote', label: '引用块' },
  { action: 'codeBlock', label: '代码块' },
  { action: 'alignLeft', label: '左对齐' },
  { action: 'alignCenter', label: '居中对齐' },
  { action: 'alignRight', label: '右对齐' },
  { action: 'clear', label: '清除格式' },
  { action: 'save', label: '保存文章' },
  { action: 'search', label: '查找替换' },
  { action: 'undo', label: '撤销' },
  { action: 'redo', label: '重做' },
]

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  heading1: 'Alt+1',
  heading2: 'Alt+2',
  heading3: 'Alt+3',
  heading4: 'Alt+4',
  heading5: 'Alt+5',
  heading6: 'Alt+6',
  bold: 'Alt+B',
  italic: 'Alt+I',
  underline: 'Alt+Shift+U',
  strike: 'Alt+Shift+S',
  highlight: 'Alt+H',
  inlineCode: 'Alt+C',
  link: 'Alt+K',
  image: 'Alt+P',
  attachment: 'Alt+Shift+F',
  audio: 'Alt+Shift+A',
  video: 'Alt+Shift+V',
  gallery: 'Alt+G',
  embed: 'Alt+Shift+E',
  table: 'Alt+Shift+T',
  horizontalRule: 'Alt+Shift+H',
  bulletList: 'Alt+U',
  orderedList: 'Alt+O',
  taskList: 'Alt+T',
  quote: 'Alt+Q',
  codeBlock: 'Alt+E',
  alignLeft: 'Alt+Shift+L',
  alignCenter: 'Alt+Shift+M',
  alignRight: 'Alt+Shift+R',
  clear: 'Alt+Shift+X',
  save: 'Ctrl+S',
  search: 'Ctrl+F',
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Shift+Z',
}

export function shortcutFromEvent(event: KeyboardEvent): string {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return ''
  if (!event.altKey && !event.ctrlKey && !event.metaKey) return ''
  const parts: string[] = []
  if (event.ctrlKey) parts.push('Ctrl')
  if (event.metaKey) parts.push('Meta')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  const key = event.key === ' ' ? 'Space' : event.key.length === 1 ? event.key.toUpperCase() : event.key
  parts.push(key)
  return parts.join('+')
}

export function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  return Boolean(shortcut) && shortcutFromEvent(event) === shortcut
}
