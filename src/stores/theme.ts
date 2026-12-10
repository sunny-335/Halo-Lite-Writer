import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

export type ThemeMode = 'system' | 'light' | 'dark' | 'auto'

const STORAGE_KEY = 'halo-lite-writer-theme'
/** 「跟随时间」的切换区间：19:00 之后到次日 07:00 使用暗色。 */
const AUTO_DARK_FROM = 19
const AUTO_DARK_TO = 7

const mode = ref<ThemeMode>(readMode())
const systemDark = ref(prefersDark())
const hour = ref(new Date().getHours())

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'auto' || saved === 'system') return saved
  } catch {
    // ignore
  }
  return 'system'
}

function prefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function apply(isDark: boolean): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', isDark)
  root.style.colorScheme = isDark ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', isDark ? '#0b0b0d' : '#fafafa')
}

function resolve(): boolean {
  if (mode.value === 'dark') return true
  if (mode.value === 'light') return false
  if (mode.value === 'auto') return hour.value >= AUTO_DARK_FROM || hour.value < AUTO_DARK_TO
  return systemDark.value
}

// 模块加载即应用一次，保证首屏主题正确（index.html 的内联脚本已做前置处理）。
apply(resolve())

if (typeof window !== 'undefined') {
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', (event) => {
    systemDark.value = event.matches
    apply(resolve())
  })
  // 跟随时间模式需要跨过 19:00 / 07:00 时自动切换。
  window.setInterval(() => {
    const current = new Date().getHours()
    if (current === hour.value) return
    hour.value = current
    if (mode.value === 'auto') apply(resolve())
  }, 60_000)
}

/**
 * Vant 确认框的按钮颜色是内联样式，CSS 覆盖不可靠，
 * 这里按当前主题给出对比度足够的颜色（暗色下必须用浅色文字）。
 */
export function dialogConfirmColor(): string {
  return resolve() ? '#f4f4f5' : '#18181b'
}

export const useThemeStore = defineStore('theme', () => {  const isDark = computed(() => {
    void systemDark.value
    void hour.value
    return resolve()
  })

  function setMode(next: ThemeMode): void {
    mode.value = next
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // ignore
    }
    apply(resolve())
    // 主题也属于用户配置，随账号同步到其它设备。
    void import('../lib/accountSync')
      .then(({ scheduleAccountPush }) => scheduleAccountPush())
      .catch(() => undefined)
  }

  return { mode, isDark, setMode }
})
