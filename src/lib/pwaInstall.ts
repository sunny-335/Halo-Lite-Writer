import { computed, ref } from 'vue'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null)

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt.value = event as BeforeInstallPromptEvent
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt.value = null
  })
}

export const isStandalone = typeof window !== 'undefined'
  && (window.matchMedia('(display-mode: standalone)').matches
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone))

export const isIos = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)

export function usePwaInstall() {
  const canInstall = computed(() => Boolean(deferredPrompt.value))
  const showInstall = computed(() => !isStandalone)

  async function install(): Promise<'installed' | 'ios' | 'unavailable'> {
    if (deferredPrompt.value) {
      await deferredPrompt.value.prompt()
      const choice = await deferredPrompt.value.userChoice
      if (choice.outcome === 'accepted') {
        deferredPrompt.value = null
        return 'installed'
      }
      return 'unavailable'
    }
    return isIos ? 'ios' : 'unavailable'
  }

  return { canInstall, showInstall, isStandalone, isIos, install }
}
