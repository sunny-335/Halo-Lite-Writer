import type { ShortcutAction, ShortcutMap } from '../types'

export const SHORTCUT_DEFINITIONS: { action: ShortcutAction; label: string }[] = [
  ...Array.from({ length: 6 }, (_, index) => ({
    action: `heading${index + 1}` as ShortcutAction,
    label: `${index + 1} 级标题`,
  })),
  { action: 'bold', label: '加粗' },
  { action: 'italic', label: '倾斜' },
  { action: 'image', label: '插入图片块' },
  { action: 'bulletList', label: '无序列表' },
  { action: 'orderedList', label: '有序列表' },
  { action: 'taskList', label: '任务列表' },
  { action: 'quote', label: '引用块' },
  { action: 'codeBlock', label: '代码块' },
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
  image: 'Alt+P',
  bulletList: 'Alt+U',
  orderedList: 'Alt+O',
  taskList: 'Alt+T',
  quote: 'Alt+Q',
  codeBlock: 'Alt+E',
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
