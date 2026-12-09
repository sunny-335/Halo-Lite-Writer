import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'

/**
 * 下滑加载：哨兵元素进入视口时自动调用 load。
 *
 * @param sentinel 列表底部的哨兵元素
 * @param enabled 是否启用下滑加载（对应全局「加载方式」设置）
 * @param canLoad 是否还有下一页且当前未在加载
 * @param load 加载下一页
 * @param progress 当前已加载条数，用于判断本次加载是否有进展，避免失败后无限重试
 */
export function useInfiniteScroll(
  sentinel: Ref<HTMLElement | null>,
  enabled: () => boolean,
  canLoad: () => boolean,
  load: () => Promise<unknown> | unknown,
  progress: () => number,
): void {
  let observer: IntersectionObserver | null = null
  let running = false

  async function trigger(): Promise<void> {
    if (running || !enabled() || !canLoad()) return
    running = true
    const before = progress()
    try {
      await load()
    } finally {
      running = false
      await nextTick()
      // 只有本页确实加载出内容才继续补页，内容不足一屏时能自动填满；
      // 请求失败或没有更多时停止，等待用户再次滚动触发。
      if (progress() > before && observer && sentinel.value) {
        observer.unobserve(sentinel.value)
        observer.observe(sentinel.value)
      }
    }
  }

  function stop(): void {
    observer?.disconnect()
    observer = null
  }

  function start(): void {
    stop()
    if (!sentinel.value || typeof IntersectionObserver === 'undefined') return
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void trigger()
      },
      { rootMargin: '160px 0px' },
    )
    observer.observe(sentinel.value)
  }

  watch(sentinel, (el) => (el ? start() : stop()), { immediate: true })
  onBeforeUnmount(stop)
}
