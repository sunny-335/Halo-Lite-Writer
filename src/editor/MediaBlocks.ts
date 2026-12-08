import { Node } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import MediaBlockNode from './MediaBlockNode.vue'
import GalleryBlockNode from './GalleryBlockNode.vue'
import { mediaFigureStyle, mediaInnerStyle, parseMediaAlign, parseMediaSize } from './mediaStyles'

export interface MediaBlockStorage {
  openLibrary: (position: number) => void
}

function sharedAttributes() {
  return {
    src: {
      default: null,
      // 保存后的 HTML 中 src 在子级 audio/video 上，根 figure 没有，必须向下读取。
      parseHTML: (element: HTMLElement) => element.getAttribute('src')
        ?? element.querySelector('audio, video')?.getAttribute('src')
        ?? null,
    },
    title: {
      default: '',
      parseHTML: (element: HTMLElement) => element.getAttribute('title')
        ?? element.querySelector('figcaption')?.textContent
        ?? '',
    },
    // 描述（图下方的 figcaption）。与内部标题分离：默认留空，不主动显示文件名。
    caption: {
      default: '',
      parseHTML: (element: HTMLElement) => element.querySelector('figcaption')?.textContent ?? '',
    },
    height: { default: 480 },
    autoplay: {
      default: false,
      parseHTML: (element: HTMLElement) => element.querySelector('audio, video')?.hasAttribute('autoplay') ?? false,
    },
    loop: {
      default: false,
      parseHTML: (element: HTMLElement) => element.querySelector('audio, video')?.hasAttribute('loop') ?? false,
    },
    align: {
      default: 'center',
      parseHTML: (element: HTMLElement) => parseMediaAlign(element),
    },
  }
}

function mediaStorage(): MediaBlockStorage {
  return { openLibrary: () => {} }
}

export const AudioBlock = Node.create<Record<string, never>, MediaBlockStorage>({
  name: 'audioBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes: sharedAttributes,
  parseHTML: () => [{ tag: 'figure[data-type="audio-block"]' }, { tag: 'audio[src]' }],
  renderHTML({ node }) {
    const { src, caption, autoplay, loop, align } = node.attrs
    if (!src) return ['figure', { 'data-type': 'audio-block' }]
    const audioAttrs: Record<string, string> = {
      src,
      controls: 'true',
      preload: 'metadata',
      // Halo 的音频只有一种尺寸（整行），不再提供尺寸配置。
      style: mediaInnerStyle('large', align),
    }
    if (autoplay) audioAttrs.autoplay = 'true'
    if (loop) audioAttrs.loop = 'true'
    const children: unknown[] = [['audio', audioAttrs]]
    // 只有用户显式填写描述时才输出 figcaption，默认不显示文件名。
    if (caption) children.push(['figcaption', { style: 'text-align:center;font-size:0.85em;color:#8a8a8a;margin-top:0.5em;' }, caption])
    return ['figure', {
      'data-type': 'audio-block',
      'data-align': align || 'center',
      style: mediaFigureStyle(align),
    }, ...children]
  },
  addNodeView: () => VueNodeViewRenderer(MediaBlockNode),
  addStorage: mediaStorage,
})

export const VideoBlock = Node.create<Record<string, never>, MediaBlockStorage>({
  name: 'videoBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      ...sharedAttributes(),
      size: {
        default: 'large',
        parseHTML: (element: HTMLElement) => parseMediaSize(element),
      },
      controls: {
        default: true,
        parseHTML: (element: HTMLElement) => {
          const video = element.querySelector('video')
          return video ? video.hasAttribute('controls') : true
        },
      },
    }
  },
  parseHTML: () => [{ tag: 'figure[data-type="video-block"]' }, { tag: 'video[src]' }],
  renderHTML({ node }) {
    const { src, caption, autoplay, loop, align, size, controls } = node.attrs
    if (!src) return ['figure', { 'data-type': 'video-block' }]
    const videoAttrs: Record<string, string> = {
      src,
      preload: 'metadata',
      playsinline: 'true',
      style: mediaInnerStyle(size, align, 'border-radius:12px;'),
    }
    if (controls !== false) videoAttrs.controls = 'true'
    if (autoplay) {
      videoAttrs.autoplay = 'true'
      // 浏览器只允许静音自动播放，否则该配置在前台不会生效。
      videoAttrs.muted = 'true'
    }
    if (loop) videoAttrs.loop = 'true'
    const children: unknown[] = [['video', videoAttrs]]
    if (caption) children.push(['figcaption', { style: 'text-align:center;font-size:0.85em;color:#8a8a8a;margin-top:0.5em;' }, caption])
    return ['figure', {
      'data-type': 'video-block',
      'data-align': align || 'center',
      'data-size': size || 'large',
      style: mediaFigureStyle(align),
    }, ...children]
  },
  addNodeView: () => VueNodeViewRenderer(MediaBlockNode),
  addStorage: mediaStorage,
})

export const EmbedBlock = Node.create({
  name: 'embedBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      src: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('src')
          ?? element.querySelector('iframe')?.getAttribute('src')
          ?? '',
      },
      height: {
        default: 480,
        parseHTML: (element: HTMLElement) => Number(element.getAttribute('height'))
          || Number(element.querySelector('iframe')?.getAttribute('height'))
          || 480,
      },
      size: {
        default: 'large',
        parseHTML: (element: HTMLElement) => parseMediaSize(element),
      },
      align: {
        default: 'center',
        parseHTML: (element: HTMLElement) => parseMediaAlign(element),
      },
    }
  },
  parseHTML: () => [{ tag: 'figure[data-type="embed-block"]' }],
  renderHTML({ node }) {
    const { src, height, size, align } = node.attrs
    if (!src) return ['figure', { 'data-type': 'embed-block' }]
    return [
      'figure',
      {
        'data-type': 'embed-block',
        'data-size': size || 'large',
        'data-align': align || 'center',
        style: mediaFigureStyle(align),
      },
      ['iframe', {
        src,
        height: String(height || 480),
        loading: 'lazy',
        // 尺寸与对齐写在 iframe 自身，Halo 丢弃外层 figure 时也能保持。
        style: `${mediaInnerStyle(size, align, 'height:' + String(height || 480) + 'px;')}border:0;border-radius:12px;`,
        allowfullscreen: 'true',
        referrerpolicy: 'no-referrer',
      }],
    ]
  },
  addNodeView: () => VueNodeViewRenderer(MediaBlockNode),
})

export interface GalleryImage {
  src: string
  alt?: string
  aspectRatio?: number
}

export interface GalleryBlockStorage {
  openLibrary: (position: number) => void
}

export const GalleryBlock = Node.create<Record<string, never>, GalleryBlockStorage>({
  name: 'galleryBlock',
  group: 'block',
  atom: true,
  // 关闭 ProseMirror 节点拖拽，避免与图片集内部的 SortableJS 拖拽排序冲突。
  draggable: false,
  selectable: true,

  addAttributes() {
    return {
      images: {
        default: [],
        parseHTML: (element: HTMLElement) => Array.from(element.querySelectorAll('img')).map((image) => {
          const parent = image.parentElement
          return {
            src: image.getAttribute('src') ?? '',
            alt: image.getAttribute('alt') ?? '',
            aspectRatio: Number(parent?.getAttribute('data-aspect-ratio') ?? image.getAttribute('data-aspect-ratio')) || 0,
          }
        }).filter((image: GalleryImage) => image.src),
      },
      groupSize: {
        default: 3,
        parseHTML: (element: HTMLElement) => Number(element.getAttribute('data-group-size')) || 3,
      },
      layout: {
        default: 'auto',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-layout') || 'auto',
      },
      gap: {
        default: 8,
        parseHTML: (element: HTMLElement) => {
          const gap = Number(element.getAttribute('data-gap'))
          return Number.isNaN(gap) || gap < 0 ? 8 : gap
        },
      },
    }
  },

  parseHTML: () => [
    { tag: 'div[data-type="gallery"]' },
    { tag: 'figure[data-type="gallery-block"]' },
  ],

  renderHTML({ node }) {
    const images = (node.attrs.images ?? []) as GalleryImage[]
    if (!images.length) return ['div', { 'data-type': 'gallery', 'data-group-size': '3', 'data-layout': 'auto', 'data-gap': '8' }]
    const groupSize = Number(node.attrs.groupSize) || 3
    const layout = String(node.attrs.layout || 'auto')
    const gap = Number(node.attrs.gap ?? 8)
    const groups = images.reduce<GalleryImage[][]>((result, image, index) => {
      const groupIndex = Math.floor(index / groupSize)
      result[groupIndex] = result[groupIndex] || []
      result[groupIndex].push(image)
      return result
    }, [])
    return [
      'div',
      {
        'data-type': 'gallery',
        'data-group-size': String(groupSize),
        'data-layout': layout,
        'data-gap': String(gap),
      },
      [
        'div',
        { style: `display: grid; gap: ${gap}px;` },
        ...groups.map((group) => [
          'div',
          { 'data-type': 'gallery-group', style: `display: flex; flex-direction: row; justify-content: center; gap: ${gap}px;` },
          // 图片集不是九宫格：默认「自适应」按图片原始比例排布，仅在选择「等比矩形」时才强制正方形。
          ...group.map((image) => [
            'div',
            {
              style: `flex: ${layout === 'square' ? '1' : String(image.aspectRatio || 1)} 1 0%;${layout === 'square' ? 'aspect-ratio: 1/1;' : ''}`,
              'data-aspect-ratio': String(image.aspectRatio || 1),
            },
            ['img', {
              src: image.src,
              alt: image.alt ?? '',
              'data-type': 'gallery-image',
              style: 'width: 100%; height: 100%; margin: 0; object-fit: cover;',
            }],
          ]),
        ]),
      ],
    ]
  },

  addNodeView: () => VueNodeViewRenderer(GalleryBlockNode),

  addStorage() {
    return { openLibrary: () => {} }
  },
})
