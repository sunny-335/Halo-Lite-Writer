export const MEDIA_SIZE_WIDTH: Record<string, number> = {
  large: 100,
  medium: 75,
  small: 50,
}

/** 媒体块/图片块的尺寸与对齐样式，编辑器预览与输出 HTML 共用。 */
export function mediaFrameStyle(size?: string, align?: string): string {
  const width = MEDIA_SIZE_WIDTH[size ?? 'large'] ?? 100
  const margin = align === 'left'
    ? '1.5em auto 1.5em 0'
    : align === 'right'
      ? '1.5em 0 1.5em auto'
      : '1.5em auto'
  return `width:${width}%;margin:${margin};`
}
