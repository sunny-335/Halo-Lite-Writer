import { Node } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import MediaBlockNode from './MediaBlockNode.vue'
import GalleryBlockNode from './GalleryBlockNode.vue'

function sharedAttributes() {
  return {
    src: { default: null },
    title: { default: '' },
    height: { default: 480 },
  }
}

export const AudioBlock = Node.create({
  name: 'audioBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes: sharedAttributes,
  parseHTML: () => [{ tag: 'figure[data-type="audio-block"]' }, { tag: 'audio[src]' }],
  renderHTML({ node }) {
    const { src, title } = node.attrs
    if (!src) return ['figure', { 'data-type': 'audio-block' }]
    const children: unknown[] = [['audio', { src, controls: 'true', preload: 'metadata' }]]
    if (title) children.push(['figcaption', {}, title])
    return ['figure', { 'data-type': 'audio-block' }, ...children]
  },
  addNodeView: () => VueNodeViewRenderer(MediaBlockNode),
})

export const VideoBlock = Node.create({
  name: 'videoBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes: sharedAttributes,
  parseHTML: () => [{ tag: 'figure[data-type="video-block"]' }, { tag: 'video[src]' }],
  renderHTML({ node }) {
    const { src, title } = node.attrs
    if (!src) return ['figure', { 'data-type': 'video-block' }]
    const children: unknown[] = [['video', { src, controls: 'true', preload: 'metadata', style: 'width:100%;border-radius:12px' }]]
    if (title) children.push(['figcaption', {}, title])
    return ['figure', { 'data-type': 'video-block' }, ...children]
  },
  addNodeView: () => VueNodeViewRenderer(MediaBlockNode),
})

export const EmbedBlock = Node.create({
  name: 'embedBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      src: { default: '' },
      height: { default: 480 },
    }
  },
  parseHTML: () => [{ tag: 'figure[data-type="embed-block"]' }],
  renderHTML({ node }) {
    const { src, height } = node.attrs
    if (!src) return ['figure', { 'data-type': 'embed-block' }]
    return [
      'figure',
      { 'data-type': 'embed-block' },
      ['iframe', {
        src,
        height: String(height || 480),
        loading: 'lazy',
        style: 'width:100%;border:0;border-radius:12px',
        allowfullscreen: 'true',
        referrerpolicy: 'no-referrer',
      }],
    ]
  },
  addNodeView: () => VueNodeViewRenderer(MediaBlockNode),
})

export interface GalleryBlockStorage {
  openLibrary: (position: number) => void
}

export const GalleryBlock = Node.create<Record<string, never>, GalleryBlockStorage>({
  name: 'galleryBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      images: {
        default: [],
        parseHTML: (element) => {
          const raw = element.getAttribute('data-images')
          if (raw) {
            try {
              const parsed = JSON.parse(raw) as { src?: string; alt?: string }[]
              if (Array.isArray(parsed)) return parsed.filter((item) => item?.src)
            } catch {
              // 回退到读取 img 标签
            }
          }
          return Array.from(element.querySelectorAll('img')).map((image) => ({
            src: image.getAttribute('src') ?? '',
            alt: image.getAttribute('alt') ?? '',
          })).filter((item) => item.src)
        },
      },
    }
  },
  parseHTML: () => [{ tag: 'figure[data-type="gallery-block"]' }],
  renderHTML({ node }) {
    const images = (node.attrs.images ?? []) as { src: string; alt?: string }[]
    if (!images.length) return ['figure', { 'data-type': 'gallery-block' }]
    return [
      'figure',
      {
        'data-type': 'gallery-block',
        'data-images': JSON.stringify(images),
        class: 'gallery-grid',
        style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px',
      },
      ...images.map((image) => ['img', { src: image.src, alt: image.alt ?? '', loading: 'lazy', style: 'width:100%;border-radius:8px' }]),
    ]
  },
  addNodeView: () => VueNodeViewRenderer(GalleryBlockNode),
  addStorage() {
    return { openLibrary: () => {} }
  },
})
