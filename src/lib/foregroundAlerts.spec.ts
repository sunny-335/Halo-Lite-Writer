import { describe, expect, it } from 'vitest'
import { diffCommentAlerts, type CommentAlertState } from './foregroundAlerts'
import type { ListedComment } from './comments'

function comment(
  name: string,
  creationTime: string,
  options: {
    approved?: boolean
    pendingReplyCount?: number
    lastReplyTime?: string
    author?: string
    raw?: string
  } = {},
): ListedComment {
  return {
    comment: {
      metadata: { name },
      spec: {
        creationTime,
        approved: options.approved ?? true,
        raw: options.raw ?? '新的评论内容',
      },
      status: {
        pendingReplyCount: options.pendingReplyCount ?? 0,
        lastReplyTime: options.lastReplyTime,
      },
    },
    owner: { displayName: options.author ?? '访客' },
    subject: { kind: 'Post', spec: { title: '测试文章' } },
  }
}

function state(watermark: string, threads: CommentAlertState['threads'] = {}): CommentAlertState {
  return { watermark, threads }
}

describe('浏览器前台评论提醒', () => {
  it('首次运行只建立基线，不提醒历史评论', () => {
    const now = Date.parse('2026-01-02T00:00:00Z')
    const result = diffCommentAlerts([
      comment('old', '2026-01-01T00:00:00Z', { lastReplyTime: '2026-01-01T01:00:00Z' }),
    ], null, now)
    expect(result.alerts).toEqual([])
    expect(result.state.watermark).toBe('2026-01-02T00:00:00.000Z')
    expect(result.state.threads.old.lastReplyTime).toBe('2026-01-01T01:00:00Z')
  })

  it('没有任何历史评论时也不会吞掉下一轮的首条评论', () => {
    const first = diffCommentAlerts([], null, Date.parse('2026-01-02T00:00:00Z'))
    const second = diffCommentAlerts([
      comment('first', '2026-01-02T00:00:30Z', { author: '小明' }),
    ], first.state)
    expect(second.alerts).toHaveLength(1)
    expect(second.alerts[0].title).toBe('小明 评论了《测试文章》')
  })

  it('按真实时间比较时区偏移，同一时刻不会误报新评论', () => {
    const previous = state('2026-01-02T00:00:00Z')
    const result = diffCommentAlerts([
      comment('same', '2026-01-02T08:00:00+08:00'),
    ], previous)
    expect(result.alerts).toEqual([])
  })

  it('新评论带回复统计时只发一条评论提醒，不重复发回复提醒', () => {
    const previous = state('2026-01-02T00:00:00Z')
    const result = diffCommentAlerts([
      comment('new', '2026-01-02T00:01:00Z', {
        pendingReplyCount: 1,
        lastReplyTime: '2026-01-02T00:02:00Z',
      }),
    ], previous)
    expect(result.alerts).toHaveLength(1)
    expect(result.alerts[0].tag).toBe('foreground-comment-new')
  })

  it('最后回复时间前进时提醒新回复，下一轮不重复提醒', () => {
    const previous = state('2026-01-02T00:00:00Z', {
      old: { pendingReplyCount: 0, lastReplyTime: '2026-01-01T00:00:00Z' },
    })
    const items = [comment('old', '2026-01-01T00:00:00Z', { lastReplyTime: '2026-01-02T00:01:00Z' })]
    const result = diffCommentAlerts(items, previous)
    expect(result.alerts).toHaveLength(1)
    expect(result.alerts[0].title).toBe('《测试文章》有新回复')
    expect(diffCommentAlerts(items, result.state).alerts).toEqual([])
  })

  it('待审核回复数增加时即使缺少最后回复时间也会提醒', () => {
    const previous = state('2026-01-02T00:00:00Z', {
      old: { pendingReplyCount: 0, lastReplyTime: '' },
    })
    const result = diffCommentAlerts([
      comment('old', '2026-01-01T00:00:00Z', { pendingReplyCount: 2 }),
    ], previous)
    expect(result.alerts).toHaveLength(1)
    expect(result.alerts[0].body).toBe('2 条待审核回复待处理')
  })

  it('旧线程没有上轮状态时以水位线为基线，不误报历史回复', () => {
    const previous = state('2026-01-02T00:00:00Z')
    const old = diffCommentAlerts([
      comment('old', '2026-01-01T00:00:00Z', { lastReplyTime: '2026-01-01T12:00:00Z' }),
    ], previous)
    expect(old.alerts).toEqual([])
    const fresh = diffCommentAlerts([
      comment('old', '2026-01-01T00:00:00Z', { lastReplyTime: '2026-01-02T00:01:00Z' }),
    ], previous)
    expect(fresh.alerts).toHaveLength(1)
  })

  it('单轮超过四条时保留三条并合并其余摘要', () => {
    const previous = state('2026-01-02T00:00:00Z')
    const items = Array.from({ length: 6 }, (_, index) => (
      comment(`c${index}`, `2026-01-02T00:0${index + 1}:00Z`)
    ))
    const result = diffCommentAlerts(items, previous)
    expect(result.alerts).toHaveLength(4)
    expect(result.alerts[3].tag).toBe('foreground-comments-summary')
    expect(result.alerts[3].body).toContain('3 条')
  })
})
