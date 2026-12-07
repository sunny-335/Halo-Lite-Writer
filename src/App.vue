<template>
  <div class="flex h-dvh w-full overflow-hidden bg-white md:bg-[#f7f7f8]">
    <aside class="hidden w-[236px] shrink-0 flex-col border-r border-zinc-200/80 bg-[#fafafa] px-4 py-6 md:flex">
      <RouterLink to="/editor" class="mb-8 flex items-center gap-3 px-2">
        <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-sm">
          <PenLine :size="20" stroke-width="1.8" />
        </span>
        <span>
          <span class="block text-[15px] font-semibold tracking-tight">Halo Lite</span>
          <span class="block text-[11px] uppercase tracking-[0.2em] text-zinc-400">Writer</span>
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
          class="flex h-11 items-center gap-3 rounded-xl px-3 text-sm text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
          active-class="!bg-zinc-200/70 !font-medium !text-zinc-900"
        >
          <component :is="item.icon" :size="19" stroke-width="1.8" />
          {{ item.label }}
        </RouterLink>
      </nav>

      <div class="mt-auto rounded-xl border border-zinc-200/80 bg-white p-3 shadow-sm">
        <div class="flex items-center gap-2 text-xs font-medium text-zinc-600">
          <span class="h-2 w-2 rounded-full" :class="settings.isConfigured ? 'bg-emerald-500' : 'bg-zinc-300'" />
          {{ settings.isConfigured ? 'Halo 已配置' : 'Halo 未配置' }}
        </div>
        <p class="mt-1.5 truncate text-[11px] text-zinc-400">
          {{ settings.config.siteUrl || '前往设置完成站点连接' }}
        </p>
      </div>
    </aside>

    <main class="h-dvh min-w-0 flex-1 overflow-hidden pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <RouterView v-slot="{ Component }">
        <Transition name="page" mode="out-in">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>

    <nav
      class="safe-bottom fixed inset-x-0 bottom-0 z-40 flex h-[calc(4rem+env(safe-area-inset-bottom))] items-start justify-around border-t border-zinc-200/80 bg-white/95 px-2 pt-1.5 backdrop-blur-xl md:hidden"
      aria-label="主导航"
    >
      <RouterLink
        v-for="item in navigation"
        :key="item.name"
        :to="{ name: item.name, query: item.name === 'editor' ? currentQuery : undefined }"
        class="flex h-12 min-w-16 flex-col items-center justify-center gap-0.5 rounded-xl px-3 text-zinc-400 transition"
        active-class="!text-zinc-900"
      >
        <component :is="item.icon" :size="21" stroke-width="1.8" />
        <span class="text-[10px] font-medium">{{ item.label }}</span>
      </RouterLink>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showConfirmDialog } from 'vant'
import { Files, FolderTree, Images, PenLine, Plus, Settings, SquarePen } from 'lucide-vue-next'
import { useDraftStore } from './stores/drafts'
import { useSettingsStore } from './stores/settings'
import { hasDraftContent } from './lib/utils'

const navigation = [
  { name: 'editor', label: '编辑', icon: SquarePen },
  { name: 'attachments', label: '附件库', icon: Images },
  { name: 'drafts', label: '草稿箱', icon: Files },
  { name: 'taxonomy', label: '分类标签', icon: FolderTree },
  { name: 'settings', label: '设置', icon: Settings },
] as const

const router = useRouter()
const draftsStore = useDraftStore()
const settings = useSettingsStore()
const currentQuery = computed(() => draftsStore.currentDraft ? { id: draftsStore.currentDraft.id } : {})

async function newDraft() {
  await draftsStore.persistCurrent()
  const draft = await draftsStore.createDraft()
  await router.push({ name: 'editor', query: { id: draft.id } })
}

async function retryPendingSync() {
  await draftsStore.retryFailed()
}

onMounted(async () => {
  await draftsStore.initialize()
  window.addEventListener('online', retryPendingSync)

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
      confirmButtonColor: '#18181b',
    })
    await draftsStore.openDraft(recoverable.id)
    await router.push({ name: 'editor', query: { id: recoverable.id } })
  } catch {
    // 草稿仍保留在草稿箱，用户可随时恢复。
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('online', retryPendingSync)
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
</style>
