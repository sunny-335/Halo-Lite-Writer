<template>
  <section class="rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm md:p-6">
    <div class="mb-5 flex items-start gap-3">
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600">
        <Bell :size="19" />
      </span>
      <div class="min-w-0 flex-1">
        <h2 class="text-sm font-semibold">消息推送</h2>
        <p class="mt-1 text-xs leading-5 text-zinc-400">
          即使 HaloQuill 关闭或设备离线，也能在系统通知栏收到新评论 / 回复提醒。
          开启时 Halo 个人访问令牌会加密存储到服务器，仅用于只读查询评论。
        </p>
      </div>
      <van-switch
        v-if="supported"
        :model-value="enabled"
        :loading="busy"
        :disabled="busy"
        size="22"
        @update:model-value="onToggle"
      />
    </div>

    <div v-if="!supported" class="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
      当前浏览器不支持 Web Push（需 Chromium / Firefox，并通过 HTTPS 或 localhost 访问）。
    </div>
    <div v-else class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span :class="enabled ? 'text-emerald-600' : 'text-zinc-500'">{{ statusText }}</span>
      <span v-if="error" class="text-rose-600">{{ error }}</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { showFailToast } from 'vant'
import { Bell } from 'lucide-vue-next'
import { useAuthStore } from '../stores/auth'
import { useSettingsStore } from '../stores/settings'
import {
  disablePush,
  enablePush,
  getPushStatus,
  isLocallyEnabled,
  isPushSupported,
  notificationPermission,
  readAccountFingerprint,
  readAccountSiteUrl,
  readCurrentPushEndpoint,
  type PushStatus,
} from '../lib/push'

const auth = useAuthStore()
const settings = useSettingsStore()

const supported = ref(false)
const enabled = ref(false)
const subscriptionCount = ref(0)
const busy = ref(false)
const error = ref('')

onMounted(async () => {
  supported.value = isPushSupported()
  if (!supported.value) return
  enabled.value = isLocallyEnabled()
  try {
    // 状态必须按本机端点判断，否则其他设备有订阅时会误显示为本机已开启。
    const endpoint = await readCurrentPushEndpoint()
    const status = await getPushStatus(readAccountFingerprint(), endpoint)
    subscriptionCount.value = status.subscriptionCount
    if (endpoint) enabled.value = status.enabled
  } catch {
    // 状态查询失败不阻塞，保留本机标记，用户仍可操作开关。
  }
})

const statusText = computed(() => {
  if (!supported.value) return '不支持'
  if (busy.value) return '处理中…'
  if (enabled.value) {
    return subscriptionCount.value > 0 ? `已开启 · ${subscriptionCount.value} 台设备接收` : '已开启'
  }
  if (notificationPermission() === 'denied') return '通知权限被拒绝'
  return '已关闭'
})

async function refreshStatus(): Promise<PushStatus | null> {
  try {
    const endpoint = await readCurrentPushEndpoint()
    const status = await getPushStatus(readAccountFingerprint(), endpoint)
    subscriptionCount.value = status.subscriptionCount
    return status
  } catch {
    return null
  }
}

async function onToggle(next: boolean): Promise<void> {
  if (!auth.loggedIn) {
    showFailToast('请先登录')
    return
  }
  const token = settings.config.token
  if (next && !token) {
    showFailToast('请先配置 Halo 个人访问令牌')
    return
  }
  busy.value = true
  error.value = ''
  try {
    if (next) {
      const status = await enablePush({
        fingerprint: readAccountFingerprint(),
        siteUrl: readAccountSiteUrl(),
        token,
      })
      enabled.value = true
      subscriptionCount.value = status.subscriptionCount
    } else {
      await disablePush(readAccountFingerprint())
      enabled.value = false
      subscriptionCount.value = 0
      await refreshStatus()
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : '操作失败'
    showFailToast({ message: error.value, duration: 5000 })
    await refreshStatus()
    // 失败时以本机标记为准，不能用账号下其他设备的订阅状态覆盖本机开关。
    enabled.value = isLocallyEnabled()
  } finally {
    busy.value = false
  }
}
</script>
