import { Node } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import MediaBlockNode from './MediaBlockNode.vue'
import GalleryBlockNode from './GalleryBlockNode.vue'
import { mediaFigureStyle, mediaInnerStyle, mediaWidthAttr, parseMediaAlign, parseMediaSize } from './mediaStyles'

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
      parseHTML: (element: HTMLElement) => element.querySelector('figcaption')?.textContent
        ?? element.closest('figure')?.querySelector('figcaption')?.textContent
        ?? '',
    },
    height: { default: 480 },
    autoplay: {
      default: false,
      parseHTML: (element: HTMLElement) => mediaElement(element)?.hasAttribute('autoplay') ?? false,
    },
    loop: {
      default: false,
      parseHTML: (element: HTMLElement) => mediaElement(element)?.hasAttribute('loop') ?? false,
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

/** 当前解析元素本身可能就是 audio/video，也可能是外层 figure。 */
function mediaElement(element: HTMLElement): HTMLElement | null {
  return element.matches('audio, video') ? element : element.querySelector<HTMLElement>('audio, video')
}

export const AudioBlock = Node.create<Record<string, never>, MediaBlockStorage>({
  name: 'audioBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes: sharedAttributes,
  parseHTML: () => [
    { tag: 'figure[data-type="audio-block"]' },
    { tag: 'figure[data-content-type="audio"]' },
    { tag: 'audio[src]' },
  ],
  renderHTML({ node }) {
    const { src, caption, autoplay, loop, align } = node.attrs
    if (!src) return ['figure', { 'data-type': 'audio-block' }]
    const audioAttrs: Record<string, string> = {
      src,
      controls: 'true',
      preload: 'metadata',
      width: '100%',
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
      'data-content-type': 'audio',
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
          const video = mediaElement(element)
          return video ? video.hasAttribute('controls') : true
        },
      },
    }
  },
  parseHTML: () => [
    { tag: 'figure[data-type="video-block"]' },
    { tag: 'figure[data-content-type="video"]' },
    { tag: 'video[src]' },
  ],
  renderHTML({ node }) {
    const { src, caption, autoplay, loop, align, size, controls } = node.attrs
    if (!src) return ['figure', { 'data-type': 'video-block' }]
    const videoAttrs: Record<string, string> = {
      src,
      preload: 'metadata',
      playsinline: 'true',
      width: mediaWidthAttr(size),
      height: 'auto',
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
      'data-content-type': 'video',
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
  parseHTML: () => [
    { tag: 'figure[data-type="embed-block"]' },
    { tag: 'figure[data-content-type="embed"]' },
  ],
  renderHTML({ node }) {
    const { src, height, size, align } = node.attrs
    if (!src) return ['figure', { 'data-type': 'embed-block' }]
    return [
      'figure',
      {
        'data-type': 'embed-block',
        'data-content-type': 'embed',
        'data-size': size || 'large',
        'data-align': align || 'center',
        style: mediaFigureStyle(align),
      },
      ['iframe', {
        src,
        width: mediaWidthAttr(size),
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

/** 读取图片原始宽高比（宽 / 高），失败或超时回退为 1，避免图片集排布错乱。 */
export function measureAspectRatio(url: string): Promise<number> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(1)
      return
    }
    const image = new Image()
    let settled = false
    const finish = (value: number): void => {
      if (settled) return
      settled = true
      resolve(Number.isFinite(value) && value > 0 ? Math.round(value * 1000) / 1000 : 1)
    }
    image.onload = () => finish(image.naturalHeight ? image.naturalWidth / image.naturalHeight : 1)
    image.onerror = () => finish(1)
    window.setTimeout(() => finish(1), 8000)
    image.src = url
  })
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
          // 0 是上一版错误的无缝默认值，统一回落到 Halo 原生的 8px。
          return Number.isNaN(gap) || gap <= 0 ? 8 : gap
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
    const rawGap = Number(node.attrs.gap ?? 8)
    const gap = Number.isNaN(rawGap) || rawGap <= 0 ? 8 : rawGap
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
      ...groups.map((group, groupIndex) => [
        'div',
        {
          'data-type': 'gallery-group',
          // 与 Halo 原生图片集一致：每行等高、填满整行、默认无缝。
          style: `display: flex; flex-direction: row; gap: ${gap}px; margin-top: ${groupIndex ? gap : 0}px;`,
        },
        ...group.map((image) => {
          const ratio = layout === 'square' ? 1 : (Number(image.aspectRatio) || 1)
          return [
            'div',
            {
              // 宽度按原始宽高比分配，图片自适应高度，整行自然等高，不裁切。
              style: `flex: ${ratio} 1 0%; min-width: 0;${layout === 'square' ? ' aspect-ratio: 1/1;' : ''}`,
              'data-aspect-ratio': String(image.aspectRatio || 1),
            },
            ['img', {
              src: image.src,
              alt: image.alt ?? '',
              'data-type': 'gallery-image',
              loading: 'lazy',
              style: 'display: block; width: 100%; height: auto; margin: 0; object-fit: cover;',
            }],
          ]
        }),
      ]),
    ]
  },

  addNodeView: () => VueNodeViewRenderer(GalleryBlockNode),

  addStorage() {
    return { openLibrary: () => {} }
  },
})
