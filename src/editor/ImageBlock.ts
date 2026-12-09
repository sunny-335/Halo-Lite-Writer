import { Node } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import ImageBlockNode from './ImageBlockNode.vue'
import { mediaFigureStyle, mediaInnerStyle, mediaWidthAttr, parseMediaAlign, parseMediaSize } from './mediaStyles'

export interface ImageBlockStorage {
  openLibrary: (position: number) => void
}

export const ImageBlock = Node.create<Record<string, never>, ImageBlockStorage>({
  name: 'imageBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element) => element.getAttribute('src') ?? element.querySelector('img')?.getAttribute('src'),
      },
      alt: {
        default: '',
        parseHTML: (element) => element.getAttribute('alt') ?? element.querySelector('img')?.getAttribute('alt') ?? '',
      },
      href: {
        default: '',
        parseHTML: (element) => element.querySelector('a')?.getAttribute('href') ?? '',
      },
      caption: {
        default: '',
        parseHTML: (element) => element.querySelector('figcaption')?.textContent
          ?? element.closest('figure')?.querySelector('figcaption')?.textContent
          ?? '',
      },
      size: {
        default: 'large',
        parseHTML: (element) => parseMediaSize(element),
      },
      align: {
        default: 'center',
        parseHTML: (element) => parseMediaAlign(element),
      },
    }
  },

  parseHTML() {
    return [
      { tag: 'figure[data-type="image-block"]' },
      // Halo 编辑器原生图片 figure
      { tag: 'figure[data-content-type="image"]' },
      { tag: 'img[src]' },
    ]
  },

  renderHTML({ node }) {
    const { src, alt, href, caption, size, align } = node.attrs
    if (!src) return ['figure', { 'data-type': 'image-block' }]
    // 尺寸/对齐写在 img 自身；同时用 width 属性与 figure 的 align-items 兜底 Halo 的规范化。
    const image: [string, Record<string, string>] = ['img', {
      src,
      alt: alt || '',
      loading: 'lazy',
      width: mediaWidthAttr(size),
      height: 'auto',
      style: mediaInnerStyle(size, align),
    }]
    const body: unknown = href
      ? ['a', { href, target: '_blank', rel: 'noopener noreferrer', style: 'display:block;' }, image]
      : image
    const children: unknown[] = [body]
    if (caption) children.push(['figcaption', {
      style: `font-size:0.85em;color:#8a8a8a;margin-top:0.5em;text-align:${align === 'left' ? 'left' : align === 'right' ? 'right' : 'center'};`,
    }, caption])
    return ['figure', {
      'data-type': 'image-block',
      'data-content-type': 'image',
      'data-size': size || 'large',
      'data-align': align || 'center',
      style: mediaFigureStyle(align),
    }, ...children]
  },

  addNodeView() {
    return VueNodeViewRenderer(ImageBlockNode)
  },

  addStorage() {
    return {
      openLibrary: () => {},
    }
  },
})
