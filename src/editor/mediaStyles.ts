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
 * 输出 HTML 时 figure 负责上下间距 + 文本对齐，不写宽度。
 * 1. figure 与内部 img/video 同时写百分比宽度会被嵌套相乘（75% × 75% = 56%），所以宽度只写在媒体元素上；
 * 2. 对齐同时写两处：figure 的 text-align（Halo 保留 figure、但丢弃 img 内联 margin 时仍能居中）
 *    与媒体元素自身的 margin:auto（Halo 丢弃 figure 时仍能居中），两层兜底确保对齐生效。
 */
export function mediaFigureStyle(align?: string): string {
  const alignValue = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center'
  return `margin:1.5em 0;text-align:${alignValue};`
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

/** 从已有 HTML 中恢复尺寸：优先 data-size，其次读取媒体元素的内联宽度。 */
export function parseMediaSize(element: HTMLElement): string {
  const declared = element.getAttribute('data-size')
  if (declared) return declared
  const target = element.matches('img, video, audio')
    ? element
    : element.querySelector('img, video, audio')
  const width = target?.getAttribute('style')?.match(/width:\s*(\d+(?:\.\d+)?)%/)
  if (!width) return 'large'
  const value = Number(width[1])
  if (value <= 60) return 'small'
  if (value <= 90) return 'medium'
  return 'large'
}

/** 从已有 HTML 中恢复对齐方式。 */
export function parseMediaAlign(element: HTMLElement): string {
  const declared = element.getAttribute('data-align')
  if (declared) return declared
  const target = element.matches('img, video, audio')
    ? element
    : element.querySelector('img, video, audio')
  const style = target?.getAttribute('style') ?? ''
  const margin = style.match(/margin:\s*([^;]+)/)?.[1]?.trim() ?? ''
  if (/^0\s+0\s+0\s+auto/.test(margin) || /margin-left:\s*auto/.test(style)) return 'right'
  if (/^0\s+auto\s+0\s+0/.test(margin) || /margin-right:\s*auto/.test(style)) return 'left'
  return 'center'
}
