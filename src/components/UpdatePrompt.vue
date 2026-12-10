<template>
  <van-popup :show="show" position="center" round teleport="body" class="w-[min(90vw,380px)]" @update:show="onPopupShow">
    <div class="p-5">
      <h2 class="text-base font-semibold text-zinc-900">发现新版本 v{{ latest }}</h2>
      <p class="mt-2 text-xs leading-5 text-zinc-500">
        当前版本 v{{ current }}，新版本已发布。可以前往更新，或先继续使用当前版本。
      </p>
      <div class="mt-5 flex gap-2">
        <button type="button" class="secondary-button flex-1" @click="dismiss">知道了</button>
        <button type="button" class="primary-button flex-1" @click="updateNow">立即更新</button>
      </div>
    </div>
  </van-popup>

  <!-- 与设置页共用同一套更新命令弹窗 -->
  <UpdateGuide v-model:show="guideVisible" :version="latest" />
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { fetchLatestVersion, isNewerVersion } from '../lib/update'
import UpdateGuide from './UpdateGuide.vue'

/** 记录用户已忽略的版本号：同一版本只弹一次，后续版本会重新提示。 */
const DISMISS_KEY = 'haloquill:update-dismissed'

const current = __APP_VERSION__
const latest = ref('')
const show = ref(false)
const guideVisible = ref(false)

onMounted(async () => {
  try {
    const remote = await fetchLatestVersion()
    if (!isNewerVersion(remote.version, current)) return
    if (localStorage.getItem(DISMISS_KEY) === remote.version) return
    latest.value = remote.version
    show.value = true
  } catch {
    // 无法检查更新（离线/跨域）时静默处理，不打扰正常使用。
  }
})

function rememberDismissed(): void {
  if (latest.value) localStorage.setItem(DISMISS_KEY, latest.value)
}

function dismiss(): void {
  rememberDismissed()
  show.value = false
}

function updateNow(): void {
  rememberDismissed()
  show.value = false
  guideVisible.value = true
}

/** 点击遮罩关闭等同「知道了」，避免下次启动重复弹出。 */
function onPopupShow(value: boolean): void {
  if (!value) dismiss()
}
</script>

<style scoped>
.primary-button { @apply flex h-11 items-center justify-center rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700; }
.secondary-button { @apply flex h-11 items-center justify-center rounded-xl border border-zinc-200 bg-white px-5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50; }
</style>
