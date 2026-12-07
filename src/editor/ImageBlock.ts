import { Node } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import ImageBlockNode from './ImageBlockNode.vue'
import { mediaFrameStyle } from './mediaStyles'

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
        parseHTML: (element) => element.querySelector('figcaption')?.textContent ?? '',
      },
      size: {
        default: 'large',
        parseHTML: (element) => element.getAttribute('data-size') ?? 'large',
      },
    }
  },

  parseHTML() {
    return [
      { tag: 'figure[data-type="image-block"]' },
      { tag: 'img[src]' },
    ]
  },

  renderHTML({ node }) {
    const { src, alt, href, caption, size } = node.attrs
    if (!src) return ['figure', { 'data-type': 'image-block' }]
    const image: [string, Record<string, string>] = ['img', { src, alt: alt || '', loading: 'lazy' }]
    const body: unknown = href
      ? ['a', { href, target: '_blank', rel: 'noopener noreferrer' }, image]
      : image
    const children: unknown[] = [body]
    if (caption) children.push(['figcaption', {}, caption])
    return ['figure', {
      'data-type': 'image-block',
      'data-size': size || 'large',
      style: mediaFrameStyle(size, 'center'),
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
