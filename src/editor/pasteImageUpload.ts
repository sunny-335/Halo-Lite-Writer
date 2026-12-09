import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/core'
import { showFailToast, showLoadingToast, showSuccessToast } from 'vant'
import { uploadAttachment } from '../lib/uploader'
import { useSettingsStore } from '../stores/settings'

/**
 * 粘贴图片时先上传到 Halo 附件库，再插入图片块。
 * 否则编辑器会把剪贴板里的 base64 直接写进正文，体积巨大且无法在 Halo 里复用。
 */
export const PasteImageUpload = Extension.create({
  name: 'pasteImageUpload',

  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        props: {
          handlePaste: (_view, event) => {
            const files = collectImageFiles(event)
            if (!files.length) return false
            event.preventDefault()
            void uploadAndInsert(editor, files)
            return true
          },
        },
      }),
    ]
  },
})

function collectImageFiles(event: ClipboardEvent): File[] {
  const clipboard = event.clipboardData
  if (!clipboard) return []
  const files: File[] = []
  for (const item of Array.from(clipboard.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) files.push(file)
    }
  }
  if (files.length) return files

  // 从其它网页复制图片时，剪贴板里可能只有带 data: 地址的 HTML。
  const html = clipboard.getData('text/html')
  if (!html || clipboard.getData('text/plain').trim()) return files
  const doc = new DOMParser().parseFromString(html, 'text/html')
  let index = 0
  for (const image of Array.from(doc.querySelectorAll('img'))) {
    const src = image.getAttribute('src') ?? ''
    if (!src.startsWith('data:image/')) continue
    const file = dataUrlToFile(src, `pasted-${Date.now()}-${index++}`)
    if (file) files.push(file)
  }
  return files
}

function dataUrlToFile(dataUrl: string, name: string): File | null {
  const match = /^data:(image\/[\w.+-]+);base64,(.+)$/s.exec(dataUrl)
  if (!match) return null
  try {
    const binary = atob(match[2])
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    const extension = match[1].split('/')[1].replace('jpeg', 'jpg').split('+')[0]
    return new File([bytes], `${name}.${extension}`, { type: match[1] })
  } catch {
    return null
  }
}

async function uploadAndInsert(editor: Editor, files: File[]): Promise<void> {
  const settings = useSettingsStore()
  if (!settings.isConfigured) {
    showFailToast('请先完成 Halo 站点与令牌配置')
    return
  }
  const toast = showLoadingToast({
    message: files.length > 1 ? `正在上传 ${files.length} 张图片…` : '正在上传图片…',
    forbidClick: true,
    duration: 0,
  })
  try {
    const nodes: Array<{ type: string; attrs: Record<string, unknown> }> = []
    for (const file of files) {
      const url = await uploadAttachment(file, settings.config)
      nodes.push({ type: 'imageBlock', attrs: { src: url, alt: file.name, size: 'large', align: 'center' } })
    }
    editor.chain().focus().insertContent(nodes).run()
    showSuccessToast('图片已上传')
  } catch (cause) {
    showFailToast(cause instanceof Error ? cause.message : '图片上传失败')
  } finally {
    toast.close()
  }
}
