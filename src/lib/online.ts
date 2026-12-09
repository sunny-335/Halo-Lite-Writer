import { readonly, ref } from 'vue'

const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
let listening = false

function sync(): void {
  online.value = navigator.onLine
}

/** 全局共享的浏览器联网状态，离线时界面需要显式提示。 */
export function useOnline() {
  if (!listening && typeof window !== 'undefined') {
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    listening = true
  }
  return readonly(online)
}
