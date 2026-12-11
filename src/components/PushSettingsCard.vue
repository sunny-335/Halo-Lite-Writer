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
      <button
        v-if="enabled && !busy"
        type="button"
        class="text-emerald-600 underline-offset-2 hover:underline"
        @click="onTest"
      >
        发送测试通知
      </button>
      <span v-if="error" class="text-rose-600">{{ error }}</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { showFailToast, showSuccessToast } from 'vant'
import { Bell } from 'lucide-vue-next'
import { useAuthStore } from '../stores/auth'
import { useSettingsStore } from '../stores/settings'
import {
  armPushIfEnabled,
  disablePush,
  enablePush,
  getPushStatus,
  isLocallyEnabled,
  isPushSupported,
  notificationPermission,
  onPushError,
  onPushReceived,
  readAccountFingerprint,
  readAccountSiteUrl,
  readCurrentPushEndpoint,
  sendTestPush,
  type PushCredentials,
  type PushStatus,
} from '../lib/push'

const auth = useAuthStore()
const settings = useSettingsStore()

const supported = ref(false)
// 只表示「本机」是否在接收推送，账号下其它设备的状态不能拿来点亮本机开关。
const enabled = ref(false)
const subscriptionCount = ref(0)
const busy = ref(false)
const error = ref('')

function currentCredentials(): PushCredentials {
  return {
    fingerprint: readAccountFingerprint(),
    siteUrl: readAccountSiteUrl(),
    token: settings.config.token,
  }
}

onMounted(async () => {
  supported.value = isPushSupported()
  if (!supported.value) return
  enabled.value = isLocallyEnabled()
  let registered = false
  try {
    const endpoint = await readCurrentPushEndpoint()
    const status = await getPushStatus(readAccountFingerprint(), endpoint)
    registered = true
    subscriptionCount.value = status.subscriptionCount
    enabled.value = status.deviceEnabled
  } catch {
    // 状态查询失败不阻塞，保留本机标记，用户仍可操作开关。
  }
  // 本机标记为已开启但服务器没有登记（服务端数据被重置、端点被清理）时自动补登记。
  if (registered && !enabled.value && isLocallyEnabled() && auth.loggedIn && settings.config.token) {
    const restored = await armPushIfEnabled(currentCredentials())
    if (restored) {
      enabled.value = true
      await refreshStatus()
    }
  }
})

const statusText = computed(() => {
  if (!supported.value) return '不支持'
  if (busy.value) return '处理中…'
  if (enabled.value) {
    return subscriptionCount.value > 0
      ? `本机已开启 · 共 ${subscriptionCount.value} 台设备接收`
      : '本机已开启'
  }
  if (subscriptionCount.value > 0) {
    return `本机未开启 · 账号下 ${subscriptionCount.value} 台设备正在接收`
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
  const creds = currentCredentials()
  if (next && !creds.token) {
    showFailToast('请先配置 Halo 个人访问令牌')
    return
  }
  busy.value = true
  error.value = ''
  try {
    if (next) {
      const status = await enablePush(creds)
      enabled.value = true
      subscriptionCount.value = status.subscriptionCount
    } else {
      await disablePush(creds.fingerprint)
      enabled.value = false
      const status = await refreshStatus()
      subscriptionCount.value = status?.subscriptionCount ?? 0
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : '操作失败'
    showFailToast({ message: error.value, duration: 5000 })
    const status = await refreshStatus()
    // 失败时以服务端登记结果为准；查询不到时退回本机标记，绝不用账号总数点亮本机开关。
    enabled.value = status ? status.deviceEnabled : isLocallyEnabled()
  } finally {
    busy.value = false
  }
}

async function onTest(): Promise<void> {
  busy.value = true
  error.value = ''
  let received = false
  let blocked = ''
  const offReceived = onPushReceived(() => { received = true })
  const offError = onPushError((message) => { blocked = message.message })
  try {
    const endpoint = await readCurrentPushEndpoint()
    await sendTestPush(readAccountFingerprint(), endpoint)
    // 等待 Service Worker 的回执：能区分「推送没送达」和「送达但系统通知被静音」。
    const deadline = Date.now() + 12_000
    while (!received && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    if (received) {
      if (blocked) {
        // 送达但被系统拦截：具体原因由全局提示展示，这里保留一行常驻说明。
        error.value = `推送已到达本机，但系统通知被拦截：${blocked}`
      } else {
        showSuccessToast({ message: '推送已到达本机，请查看系统通知栏', duration: 4000 })
      }
    } else {
      error.value = '已提交到推送服务，但 12 秒内本机没有收到，可能是系统通知被关闭或网络无法访问推送服务'
      showFailToast({ message: error.value, duration: 6000 })
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : '发送测试通知失败'
    showFailToast({ message: error.value, duration: 5000 })
    const status = await refreshStatus()
    enabled.value = status ? status.deviceEnabled : isLocallyEnabled()
  } finally {
    offReceived()
    offError()
    busy.value = false
  }
}
</script>
