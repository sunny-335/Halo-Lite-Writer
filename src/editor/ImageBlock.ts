import { Node } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import ImageBlockNode from './ImageBlockNode.vue'

export interface ImageBlockStorage {
  openUpload: (position: number) => void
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
    }
  },

  parseHTML() {
    return [
      { tag: 'figure[data-type="image-block"]' },
      { tag: 'img[src]' },
    ]
  },

  renderHTML({ node }) {
    if (!node.attrs.src) return ['figure', { 'data-type': 'image-block' }]
    return [
      'figure',
      { 'data-type': 'image-block' },
      ['img', { src: node.attrs.src, alt: node.attrs.alt || '' }],
    ]
  },

  addNodeView() {
    return VueNodeViewRenderer(ImageBlockNode)
  },

  addStorage() {
    return {
      openUpload: () => {},
      openLibrary: () => {},
    }
  },
})
