<template>
  <RouterView v-if="isLoginPage" />
  <div v-else class="flex h-dvh w-full overflow-hidden bg-white md:bg-[#f7f7f8]">
    <aside class="hidden w-[236px] shrink-0 flex-col border-r border-zinc-200/80 bg-[#fafafa] px-4 py-6 md:flex">
      <RouterLink :to="{ name: 'home' }" class="mb-8 flex items-center gap-3 px-2">
        <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-sm">
          <PenLine :size="20" stroke-width="1.8" />
        </span>
        <span>
          <span class="block text-[15px] font-semibold tracking-tight">HaloQuill</span>
          <span class="block text-[11px] uppercase tracking-[0.2em] text-zinc-400">Writing Desk</span>
        </span>
      </RouterLink>

      <button
        type="button"
        class="mb-6 flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-zinc-700 active:scale-[0.98]"
        @click="newDraft"
      >
        <Plus :size="18" />
        新建文章
      </button>

      <nav class="space-y-1" aria-label="主导航">
        <RouterLink
          v-for="item in navigation"
          :key="item.name"
          :to="{ name: item.name }"
          class="nav-link"
          active-class="!bg-zinc-200/70 !font-medium !text-zinc-900"
        >
          <component :is="item.icon" :size="19" stroke-width="1.8" />
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>

    <main class="h-dvh min-w-0 flex-1 overflow-hidden pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
      <RouterView v-slot="{ Component }">
        <Transition name="page" mode="out-in">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>

    <nav
      class="safe-bottom fixed inset-x-0 bottom-0 z-40 flex h-[calc(3.75rem+env(safe-area-inset-bottom))] items-start justify-around border-t border-zinc-200/80 bg-white/95 px-1 pt-1.5 backdrop-blur-xl md:hidden"
      aria-label="主导航"
    >
      <RouterLink
        v-for="item in navigation"
        :key="item.name"
        :to="{ name: item.name }"
        class="flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-zinc-400 transition active:bg-zinc-100"
        active-class="!text-zinc-900"
      >
        <component :is="item.icon" :size="20" stroke-width="1.8" />
        <span class="text-[10px] font-medium">{{ item.label }}</span>
      </RouterLink>
    </nav>
  </div>

  <PatDialog v-model:show="patVisible" />
  <!-- 启动时如有新版本会弹一次提示（同一版本只提示一次） -->
  <UpdatePrompt />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showConfirmDialog, showToast } from 'vant'
import { Files, House, Images, MessageSquare, PenLine, Plus, Settings, Zap } from 'lucide-vue-next'
import PatDialog from './components/PatDialog.vue'
import UpdatePrompt from './components/UpdatePrompt.vue'
import { useAuthStore } from './stores/auth'
import { useDraftStore } from './stores/drafts'
import { useMomentsStore } from './stores/moments'
import { useSettingsStore } from './stores/settings'
import { dialogConfirmColor } from './stores/theme'
import { hasDraftContent } from './lib/utils'
import { isUploading } from './lib/uploadState'
import {
  armPushIfEnabled,
  onNavigateRequest,
  onPushMessage,
  readAccountFingerprint,
  readAccountSiteUrl,
} from './lib/push'

interface NavItem {
  name: string
  label: string
  icon: unknown
}

const baseNavigation: NavItem[] = [
  { name: 'home', label: '首页', icon: House },
  { name: 'drafts', label: '文章', icon: Files },
  { name: 'comments', label: '评论', icon: MessageSquare },
  { name: 'attachments', label: '附件库', icon: Images },
  { name: 'settings', label: '设置', icon: Settings },
]

const route = useRoute()
const router = useRouter()
const draftsStore = useDraftStore()
const auth = useAuthStore()
const momentsStore = useMomentsStore()
const settings = useSettingsStore()
let offPushMessage: (() => void) | null = null
let offNavigateRequest: (() => void) | null = null
// 「瞬间」是可选插件，未安装或未启用时不出现该菜单。
const navigation = computed<NavItem[]>(() => {
  if (!momentsStore.supported) return baseNavigation
  const items = [...baseNavigation]
  items.splice(2, 0, { name: 'moments', label: '瞬间', icon: Zap })
  return items
})
const patVisible = ref(false)
const isLoginPage = computed(() => route.name === 'login')

async function newDraft() {
  await draftsStore.persistCurrent()
  const draft = await draftsStore.createDraft()
  await router.push({ name: 'editor', query: { id: draft.id } })
}

async function retryPendingSync() {
  await draftsStore.retryFailed()
  // 网络恢复后重新检测瞬间插件，避免启动时离线导致菜单一直缺失。
  void momentsStore.detect(true)
}

/**
 * 浏览器重新获得焦点或标签页重新可见时，自动从 Halo 拉一次最新内容，
 * 这样在其它设备/网页端改完草稿，切回来就能看到，不用手动刷新。
 */
function refreshFromRemote(): void {
  if (!auth.loggedIn) return
  void draftsStore.syncFromRemote()
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'visible') refreshFromRemote()
}

watch(
  () => auth.needsToken,
  (needs) => { patVisible.value = needs },
  { immediate: true },
)

watch(
  () => auth.loggedIn,
  async (loggedIn) => {
    if (!loggedIn) return
    await draftsStore.initialize()
    await draftsStore.ensureFirstRunDraft()
    void momentsStore.detect()
    window.addEventListener('online', retryPendingSync)
    window.addEventListener('focus', refreshFromRemote)
    document.addEventListener('visibilitychange', onVisibilityChange)

    const recoverable = draftsStore.drafts.find(
      (draft) => ['local', 'error'].includes(draft.syncStatus) && hasDraftContent(draft.title, draft.html),
    )
    if (!recoverable || sessionStorage.getItem('halo-writer-recovery-prompted')) return

    sessionStorage.setItem('halo-writer-recovery-prompted', 'true')
    try {
      await showConfirmDialog({
        title: '恢复未同步草稿？',
        message: `检测到《${recoverable.title || '无标题文章'}》有尚未同步的本地修改。`,
        confirmButtonText: '恢复写作',
        cancelButtonText: '暂不恢复',
        confirmButtonColor: dialogConfirmColor(),
      })
      await draftsStore.openDraft(recoverable.id)
      await router.push({ name: 'editor', query: { id: recoverable.id } })
    } catch {
      // 草稿仍保留在草稿箱，用户可随时恢复。
    }
  },
  { immediate: true },
)

/**
 * 登录且令牌就绪后，若本机曾开启推送则自动续订一次，
 * 保证服务器持有有效端点与最新令牌（端点可能过期、令牌可能已更换）。
 */
watch(
  () => [auth.loggedIn, settings.config.token] as const,
  ([loggedIn, token]) => {
    if (!loggedIn || !token) return
    void armPushIfEnabled({
      fingerprint: readAccountFingerprint(),
      siteUrl: readAccountSiteUrl(),
      token,
    })
  },
  { immediate: true },
)

/**
 * 关闭/刷新标签页时若仍有上传，交给浏览器弹出原生确认框，
 * 避免用户误关页面导致上传中断。
 */
function handleBeforeUnload(event: BeforeUnloadEvent): void {
  if (!isUploading.value) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
  // 页面打开时收到推送：用应用内轻提示代替系统通知，避免重复打扰。
  offPushMessage = onPushMessage((message) => {
    const text = message.body ? `${message.title}：${message.body}` : message.title
    showToast({ message: text, position: 'top', duration: 4000 })
  })
  // 点击系统通知时，若页面已打开则跳转到对应路由。
  offNavigateRequest = onNavigateRequest((path) => {
    if (route.path !== path) void router.push(path).catch(() => undefined)
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
  window.removeEventListener('online', retryPendingSync)
  window.removeEventListener('focus', refreshFromRemote)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  offPushMessage?.()
  offNavigateRequest?.()
})
</script>

<style scoped>
.page-enter-active,
.page-leave-active {
  transition: opacity 120ms ease;
}
.page-enter-from,
.page-leave-to {
  opacity: 0;
}
.nav-link {
  @apply flex h-11 items-center gap-3 rounded-xl px-3 text-sm text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900;
}
</style>
