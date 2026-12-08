import { describe, expect, it } from 'vitest'
import { mediaInnerStyle, mediaFigureStyle, parseMediaAlign, parseMediaSize } from './mediaStyles'

/** 用最小桩代替真实 DOM：本仓库的单元测试运行在 node 环境，没有 jsdom。 */
function stub(attrs: Record<string, string>, childStyle?: string): HTMLElement {
  return {
    getAttribute: (name: string) => attrs[name] ?? null,
    matches: () => false,
    querySelector: () => (childStyle === undefined ? null : { getAttribute: () => childStyle }),
  } as unknown as HTMLElement
}

describe('media serialization styles', () => {
  it('writes width and alignment on the media element itself', () => {
    expect(mediaInnerStyle('medium', 'center')).toContain('width:75%')
    expect(mediaInnerStyle('medium', 'center')).toContain('margin:0 auto')
    expect(mediaInnerStyle('small', 'right')).toContain('width:50%')
    expect(mediaInnerStyle('small', 'right')).toContain('margin:0 0 0 auto')
    expect(mediaInnerStyle('large', 'left')).toContain('margin:0 auto 0 0')
  })

  it('does not put percentage width on the figure (avoids nested percentages)', () => {
    expect(mediaFigureStyle()).not.toContain('width:')
  })

  it('writes text-align on the figure as a second alignment fallback (Halo 可能丢弃 img 的内联 margin)', () => {
    expect(mediaFigureStyle('center')).toContain('text-align:center')
    expect(mediaFigureStyle('left')).toContain('text-align:left')
    expect(mediaFigureStyle('right')).toContain('text-align:right')
    expect(mediaFigureStyle()).toContain('text-align:center')
  })

  it('parses size from data-size first, then from inline width', () => {
    expect(parseMediaSize(stub({ 'data-size': 'small' }))).toBe('small')
    expect(parseMediaSize(stub({}, 'display:block;width:75%;margin:0 auto'))).toBe('medium')
    expect(parseMediaSize(stub({}, 'display:block;width:50%;margin:0 auto'))).toBe('small')
    expect(parseMediaSize(stub({}))).toBe('large')
  })

  it('parses alignment from inline margins', () => {
    expect(parseMediaAlign(stub({}, 'display:block;width:50%;margin:0 0 0 auto'))).toBe('right')
    expect(parseMediaAlign(stub({}, 'display:block;width:50%;margin:0 auto 0 0'))).toBe('left')
    expect(parseMediaAlign(stub({}, 'display:block;width:75%;margin:0 auto'))).toBe('center')
    expect(parseMediaAlign(stub({ 'data-align': 'left' }))).toBe('left')
  })
})
