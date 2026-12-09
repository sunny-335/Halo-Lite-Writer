export const MEDIA_SIZE_WIDTH: Record<string, number> = {
  large: 100,
  medium: 75,
  small: 50,
}

export function mediaWidth(size?: string): number {
  return MEDIA_SIZE_WIDTH[size ?? 'large'] ?? 100
}

/**
 * 编辑器预览容器的尺寸与对齐样式。
 * 预览时外层就是定宽容器，直接用百分比即可。
 */
export function mediaFrameStyle(size?: string, align?: string): string {
  const width = mediaWidth(size)
  const margin = align === 'left'
    ? '1.5em auto 1.5em 0'
    : align === 'right'
      ? '1.5em 0 1.5em auto'
      : '1.5em auto'
  return `width:${width}%;margin:${margin};`
}

/**
 * 输出 HTML 时 figure 负责上下间距与对齐。
 * Halo 编辑器重新打开文章时会把 figure 规范化成 display:flex 的纵向容器，
 * 并丢弃 img/video 的内联 margin，只保留 `width` 属性与 figure 的 `align-items`，
 * 所以对齐必须同时写进 figure 的 align-items（Halo 原生写法），否则会退回左对齐。
 */
export function mediaFigureStyle(align?: string): string {
  const alignValue = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center'
  const flexAlign = align === 'left' ? 'start' : align === 'right' ? 'end' : 'center'
  return `display:flex;flex-direction:column;align-items:${flexAlign};margin:1.5em 0;text-align:${alignValue};`
}

/** Halo 用媒体元素自身的 width 属性记录尺寸（如 width="75%"），这里保持一致。 */
export function mediaWidthAttr(size?: string): string {
  return `${mediaWidth(size)}%`
}

/**
 * 尺寸与对齐写在媒体元素自身（img/video/audio）上：
 * Halo 编辑器解析 HTML 时可能只保留 img/video 而丢掉外层 figure，
 * 只有元素自身的内联样式才能在「编辑器重新打开」和「主题渲染」两种情况下都生效。
 */
export function mediaInnerStyle(size?: string, align?: string, extra = ''): string {
  const width = mediaWidth(size)
  const margin = align === 'left'
    ? '0 auto 0 0'
    : align === 'right'
      ? '0 0 0 auto'
      : '0 auto'
  return `display:block;width:${width}%;max-width:100%;margin:${margin};${extra}`
}

const MEDIA_SELECTOR = 'img, video, audio, iframe'

function mediaTarget(element: HTMLElement): HTMLElement | null {
  return element.matches(MEDIA_SELECTOR) ? element : element.querySelector<HTMLElement>(MEDIA_SELECTOR)
}

/** 媒体元素所在的 figure：Halo 原生 figure 才会携带 align-items。 */
function mediaContainer(element: HTMLElement): HTMLElement {
  if (element.matches(MEDIA_SELECTOR)) return element.closest('figure') ?? element
  return element
}

/** 从已有 HTML 中恢复尺寸：优先 data-size，其次 width 属性，最后读取内联宽度。 */
export function parseMediaSize(element: HTMLElement): string {
  const declared = element.getAttribute('data-size')
  if (declared) return declared
  const target = mediaTarget(element)
  // Halo 编辑器会把内联 width 规范化为 width="75%" 属性。
  const attrMatch = target?.getAttribute('width')?.match(/^\s*(\d+(?:\.\d+)?)%\s*$/)
  const styleMatch = target?.getAttribute('style')?.match(/width:\s*(\d+(?:\.\d+)?)%/)
  const raw = attrMatch?.[1] ?? styleMatch?.[1]
  if (!raw) return 'large'
  const value = Number(raw)
  if (value <= 60) return 'small'
  if (value <= 90) return 'medium'
  return 'large'
}

/** 从已有 HTML 中恢复对齐方式。 */
export function parseMediaAlign(element: HTMLElement): string {
  const declared = element.getAttribute('data-align')
  if (declared) return declared
  // Halo 原生写法：figure 用 flex + align-items 表示左/中/右。
  const containerStyle = mediaContainer(element).getAttribute('style') ?? ''
  const alignItems = containerStyle.match(/align-items:\s*([^;]+)/)?.[1]?.trim().toLowerCase() ?? ''
  if (alignItems) {
    if (alignItems === 'center') return 'center'
    if (/(start|left)/.test(alignItems)) return 'left'
    if (/(end|right)/.test(alignItems)) return 'right'
  }
  const target = mediaTarget(element)
  const style = target?.getAttribute('style') ?? ''
  const margin = style.match(/margin:\s*([^;]+)/)?.[1]?.trim() ?? ''
  if (/^0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+auto/.test(margin) || /margin-left:\s*auto/.test(style)) return 'right'
  if (/^0(?:px)?\s+auto\s+0(?:px)?\s+0(?:px)?/.test(margin) || /margin-right:\s*auto/.test(style)) return 'left'
  return 'center'
}
