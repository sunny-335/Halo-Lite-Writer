// 仅作为副作用模块在 main.ts 中引入：
// - 监听 beforeinstallprompt，在可安装时自动唤起浏览器原生「安装为应用」弹窗；
// - 用户取消后写入 localStorage，之后不再提醒；安装成功后标记已安装。
// 不再提供静态按钮组件，避免出现“点了只弹个提示框”的假安装入口。

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISSED_KEY = 'halo-lite-writer-pwa-install-dismissed'
const INSTALLED_KEY = 'halo-lite-writer-pwa-installed'
const PROMPT_DELAY_MS = 1500

/** 当前页面是否运行在已安装的 PWA 窗口中，而不是普通浏览器标签页。 */
export function isRunningAsPwa(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return ['standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay']
    .some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches)
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !('beforeinstallprompt' in window)
}

function wasInstalled(): boolean {
  try {
    return localStorage.getItem(INSTALLED_KEY) === '1'
  } catch {
    return false
  }
}

function wasDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

function markDismissed(): void {
  try {
    localStorage.setItem(DISMISSED_KEY, '1')
  } catch {
    /* ignore */
  }
}

function markInstalled(): void {
  try {
    localStorage.setItem(INSTALLED_KEY, '1')
    localStorage.removeItem(DISMISSED_KEY)
  } catch {
    /* ignore */
  }
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let scheduled = false

async function triggerNativePrompt(): Promise<void> {
  if (!deferredPrompt) return
  const event = deferredPrompt
  deferredPrompt = null
  try {
    await event.prompt()
    const choice = await event.userChoice
    if (choice.outcome === 'dismissed') {
      markDismissed()
    }
  } catch {
    // 某些浏览器在 prompt 被中断时会抛错，按取消处理，避免反复打扰。
    markDismissed()
  }
}

function schedulePrompt(): void {
  if (scheduled) return
  if (isRunningAsPwa() || wasInstalled() || wasDismissed()) return
  scheduled = true
  window.setTimeout(() => {
    void triggerNativePrompt()
  }, PROMPT_DELAY_MS)
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    // 等页面初始化稳定后再唤起，避免与登录/路由跳转等流程抢焦点。
    if (document.readyState === 'complete') {
      schedulePrompt()
    } else {
      window.addEventListener('load', schedulePrompt, { once: true })
    }
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    markInstalled()
  })

  // 已安装或以独立模式运行时，清理可能残留的取消标记。
  if (isRunningAsPwa() || wasInstalled()) {
    markInstalled()
  }

  // iOS Safari 不支持 beforeinstallprompt，只能引导用户通过“分享 -> 添加到主屏幕”安装。
  // 这里不做自动弹窗，避免在不支持的浏览器上出现无效入口。
  void isIosSafari
}
