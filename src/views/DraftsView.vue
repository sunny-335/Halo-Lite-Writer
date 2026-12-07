<template>
  <section class="flex h-full min-h-0 flex-col bg-[#fafafa]">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/70 bg-white px-4 md:px-8">
      <div>
        <h1 class="text-lg font-semibold tracking-tight">草稿箱</h1>
        <p class="mt-0.5 text-[11px] text-zinc-400">{{ store.drafts.length }} 篇本地文章 · 回收站 {{ store.deletedDrafts.length }} 篇</p>
      </div>
      <div class="flex items-center gap-2">
        <button v-if="tab === 'remote'" type="button" class="icon-button" aria-label="刷新 Halo 文章" :disabled="remoteLoading" @click="loadRemotePosts">
          <RefreshCw :size="18" :class="{ 'animate-spin': remoteLoading }" />
        </button>
        <button type="button" class="flex h-10 items-center gap-2 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white shadow-sm" @click="newDraft">
          <Plus :size="17" /> 新建
        </button>
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8 md:py-7">
      <div class="mx-auto max-w-5xl">
        <div class="mb-6 inline-flex rounded-xl bg-zinc-200/60 p-1">
          <button type="button" class="tab-button" :class="{ 'tab-active': tab === 'local' }" @click="tab = 'local'">
            本地草稿 <span class="ml-1 opacity-60">{{ store.drafts.length }}</span>
          </button>
          <button type="button" class="tab-button" :class="{ 'tab-active': tab === 'remote' }" @click="openRemote">
            Halo 文章
          </button>
          <button type="button" class="tab-button" :class="{ 'tab-active': tab === 'trash' }" @click="openTrash">
            回收站 <span class="ml-1 opacity-60">{{ store.deletedDrafts.length }}</span>
          </button>
        </div>

        <template v-if="tab === 'local'">
          <van-empty v-if="store.drafts.length === 0" image-size="88" description="还没有草稿，开始写点什么吧">
            <button type="button" class="mt-2 h-10 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white" @click="newDraft">新建文章</button>
          </van-empty>
          <div v-else class="grid gap-4 md:grid-cols-2">
            <article
              v-for="item in store.drafts"
              :key="item.id"
              class="group cursor-pointer rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-300"
              tabindex="0"
              @click="openDraft(item.id)"
              @keydown.enter="openDraft(item.id)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <SyncStatus :status="item.syncStatus" />
                  <h2 class="mt-3 truncate text-base font-semibold tracking-tight text-zinc-900">{{ item.title || '无标题文章' }}</h2>
                </div>
                <button type="button" class="icon-button -mr-2 -mt-2 shrink-0" aria-label="更多操作" @click.stop="moreActions(item)">
                  <MoreHorizontal :size="20" />
                </button>
              </div>
              <p class="mt-3 line-clamp-3 min-h-[60px] text-sm leading-5 text-zinc-500">
                {{ excerpt(item.html) || '空白文章' }}
              </p>
              <p v-if="item.lastSyncError" class="mt-3 truncate text-xs text-red-500">{{ item.lastSyncError }}</p>
              <div class="mt-4 flex items-center justify-between border-t border-zinc-100 pt-4">
                <span class="text-[11px] text-zinc-400">{{ formatDate(item.updatedAt) }}</span>
                <div class="flex items-center gap-1">
                  <button type="button" class="icon-button !h-9 !w-9" aria-label="同步到 Halo" title="同步到 Halo" :disabled="item.syncStatus === 'syncing'" @click.stop="store.syncDraft(item.id)">
                    <CloudUpload :size="17" />
                  </button>
                  <span class="flex h-9 items-center gap-1 pl-2 text-xs font-medium text-zinc-600">
                    继续写作 <ArrowRight :size="15" />
                  </span>
                </div>
              </div>
            </article>
          </div>
        </template>

        <template v-else-if="tab === 'remote'">
          <div v-if="!settings.isConfigured" class="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center">
            <CloudOff class="mx-auto text-zinc-300" :size="36" stroke-width="1.5" />
            <h2 class="mt-4 text-sm font-medium">尚未配置 Halo</h2>
            <p class="mt-2 text-xs text-zinc-400">连接站点后即可读取和编辑已有文章。</p>
            <button type="button" class="mt-5 h-10 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white" @click="router.push('/settings')">前往设置</button>
          </div>
          <div v-else-if="remoteLoading" class="grid gap-4 md:grid-cols-2">
            <van-skeleton v-for="index in 4" :key="index" title :row="3" class="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm" />
          </div>
          <van-empty v-else-if="remotePosts.length === 0" image-size="88" description="Halo 站点还没有文章" />
          <div v-else class="grid gap-4 md:grid-cols-2">
            <article v-for="item in remotePosts" :key="postOf(item).metadata.name" class="rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm">
              <div class="flex items-center justify-between gap-3">
                <span class="rounded-full px-2.5 py-1 text-[11px] font-medium" :class="postOf(item).spec.publish ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-500'">
                  {{ postOf(item).spec.publish ? '已发布' : 'Halo 草稿' }}
                </span>
                <span class="text-[11px] text-zinc-400">{{ formatDate(postOf(item).metadata.creationTimestamp) }}</span>
              </div>
              <h2 class="mt-4 text-base font-semibold tracking-tight">{{ postOf(item).spec.title }}</h2>
              <p class="mt-2 truncate text-xs text-zinc-400">/{{ postOf(item).spec.slug }}</p>
              <button type="button" class="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50" @click="editRemote(item)">
                <SquarePen :size="16" /> 在 Lite Writer 中编辑
              </button>
            </article>
          </div>
        </template>

        <template v-else>
          <van-empty v-if="store.deletedDrafts.length === 0" image-size="88" description="回收站是空的" />
          <div v-else class="grid gap-4 md:grid-cols-2">
            <article v-for="item in store.deletedDrafts" :key="item.id" class="rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm">
              <div class="flex items-center justify-between gap-3">
                <span class="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-500">已删除</span>
                <span class="text-[11px] text-zinc-400">{{ formatDate(item.deletedAt) }}</span>
              </div>
              <h2 class="mt-4 truncate text-base font-semibold tracking-tight text-zinc-700">{{ item.title || '无标题文章' }}</h2>
              <p class="mt-2 line-clamp-2 min-h-[40px] text-sm leading-5 text-zinc-400">{{ excerpt(item.html) || '空白文章' }}</p>
              <div class="mt-4 flex items-center gap-2 border-t border-zinc-100 pt-4">
                <button type="button" class="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-600 hover:bg-zinc-50" @click="restore(item)">
                  <RotateCcw :size="15" /> 恢复
                </button>
                <button type="button" class="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-500 hover:bg-red-50" @click="purge(item)">
                  <Trash2 :size="15" /> 彻底删除
                </button>
              </div>
            </article>
          </div>
        </template>
      </div>
    </div>

    <van-action-sheet
      v-model:show="showActions"
      :actions="draftActions"
      cancel-text="取消"
      close-on-click-action
      :title="selectedDraft?.title || '无标题文章'"
      @select="onDraftAction"
    />
    <DraftHistory v-model:show="showHistory" :draft-id="selectedDraft?.id ?? null" @restored="openRestored" />
    <PostSettingsDialog
      v-model:show="showPostSettings"
      :draft="selectedDraft"
      :categories="categories"
      :tags="tags"
      :loading="taxonomyLoading"
      @save="saveDraftSettings"
      @load="loadTaxonomies"
    />
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { ActionSheetAction } from 'vant'
import { showConfirmDialog, showFailToast, showLoadingToast, showSuccessToast, showToast } from 'vant'
import { ArrowRight, CloudOff, CloudUpload, MoreHorizontal, Plus, RefreshCw, RotateCcw, SquarePen, Trash2 } from 'lucide-vue-next'

type DraftAction = ActionSheetAction & { value: 'settings' | 'history' | 'delete' }
import DraftHistory from '../components/DraftHistory.vue'
import PostSettingsDialog from '../components/PostSettingsDialog.vue'
import SyncStatus from '../components/SyncStatus.vue'
import type { Draft, HaloTaxonomy, ListedPost, PostSettingsValue } from '../types'
import { excerpt, formatDate } from '../lib/utils'
import { fetchPostContent, fetchRemotePosts, fetchTaxonomies, unwrapListedPost } from '../lib/halo'
import { useDraftStore } from '../stores/drafts'
import { useSettingsStore } from '../stores/settings'

const router = useRouter()
const store = useDraftStore()
const settings = useSettingsStore()
const tab = ref<'local' | 'remote' | 'trash'>('local')
const remotePosts = ref<ListedPost[]>([])
const remoteLoading = ref(false)
const showActions = ref(false)
const showHistory = ref(false)
const showPostSettings = ref(false)
const selectedDraft = ref<Draft | null>(null)
const categories = ref<HaloTaxonomy[]>([])
const tags = ref<HaloTaxonomy[]>([])
const taxonomyLoading = ref(false)
const draftActions: DraftAction[] = [
  { name: '文章设置', value: 'settings' },
  { name: '查看版本记录', value: 'history' },
  { name: '删除本地草稿', value: 'delete', color: '#dc2626' },
]

function postOf(item: ListedPost) {
  return unwrapListedPost(item)
}

async function newDraft(): Promise<void> {
  const draft = await store.createDraft()
  await router.push({ name: 'editor', query: { id: draft.id } })
}

async function openDraft(id: string): Promise<void> {
  try {
    await store.openDraft(id)
    await router.push({ name: 'editor', query: { id } })
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '无法打开草稿')
  }
}

function moreActions(draft: Draft): void {
  selectedDraft.value = draft
  showActions.value = true
}

async function onDraftAction(action: ActionSheetAction): Promise<void> {
  if (!selectedDraft.value) return
  const value = (action as DraftAction).value
  if (value === 'settings') {
    showPostSettings.value = true
    void loadTaxonomies()
    return
  }
  if (value === 'history') {
    showHistory.value = true
    return
  }
  if (value !== 'delete') return
  try {
    await showConfirmDialog({
      title: '移到回收站？',
      message: '草稿会移入回收站，可随时恢复。不会影响 Halo 上已经保存的文章。',
      confirmButtonText: '移到回收站',
      cancelButtonText: '取消',
      confirmButtonColor: '#dc2626',
    })
    await store.removeDraft(selectedDraft.value.id)
    showSuccessToast('已移到回收站')
    selectedDraft.value = null
  } catch (error) {
    if (error instanceof Error) showFailToast(error.message)
  }
}

async function loadTaxonomies(): Promise<void> {
  if (!settings.isConfigured || taxonomyLoading.value) return
  taxonomyLoading.value = true
  try {
    const result = await fetchTaxonomies(settings.config)
    categories.value = result.categories
    tags.value = result.tags
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '分类标签加载失败')
  } finally {
    taxonomyLoading.value = false
  }
}

async function saveDraftSettings(value: PostSettingsValue): Promise<void> {
  if (!selectedDraft.value) return
  try {
    await store.updateDraftSettings(selectedDraft.value.id, value)
    showPostSettings.value = false
    showSuccessToast('文章设置已更新')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '保存失败')
  }
}

async function openTrash(): Promise<void> {
  tab.value = 'trash'
  await store.refreshList()
}

async function restore(draft: Draft): Promise<void> {
  try {
    await store.restoreDraft(draft.id)
    showSuccessToast('草稿已恢复')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '恢复失败')
  }
}

async function purge(draft: Draft): Promise<void> {
  try {
    await showConfirmDialog({
      title: '彻底删除？',
      message: '草稿内容和历史版本将被永久删除，无法恢复。',
      confirmButtonText: '彻底删除',
      confirmButtonColor: '#dc2626',
    })
    await store.purgeDraft(draft.id)
    showSuccessToast('已彻底删除')
  } catch (error) {
    if (error instanceof Error) showFailToast(error.message)
  }
}

async function openRestored(draft: Draft): Promise<void> {
  await router.push({ name: 'editor', query: { id: draft.id } })
}

async function openRemote(): Promise<void> {
  tab.value = 'remote'
  if (!remotePosts.value.length) await loadRemotePosts()
}

async function loadRemotePosts(): Promise<void> {
  if (!settings.isConfigured || remoteLoading.value) return
  remoteLoading.value = true
  try {
    remotePosts.value = await fetchRemotePosts(settings.config)
    showToast('Halo 文章已刷新')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '文章列表加载失败')
  } finally {
    remoteLoading.value = false
  }
}

async function editRemote(item: ListedPost): Promise<void> {
  const post = unwrapListedPost(item)
  const existing = store.drafts.find((draft) => draft.postName === post.metadata.name)
  if (existing) {
    showToast('已打开这篇文章的本地副本')
    await openDraft(existing.id)
    return
  }
  const loading = showLoadingToast({ message: '正在读取文章…', duration: 0, forbidClick: true })
  try {
    const html = await fetchPostContent(post.metadata.name, settings.config)
    const draft = await store.importRemotePost(post, html)
    loading.close()
    showSuccessToast('文章已保存为本地副本')
    await router.push({ name: 'editor', query: { id: draft.id } })
  } catch (error) {
    loading.close()
    showFailToast(error instanceof Error ? error.message : '文章读取失败')
  }
}

onMounted(async () => {
  await store.initialize()
  await store.refreshList()
})
</script>

<style scoped>
.icon-button {
  @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40;
}
.tab-button {
  @apply h-9 min-w-28 rounded-[10px] px-4 text-xs font-medium text-zinc-500 transition;
}
.tab-active {
  @apply bg-white text-zinc-900 shadow-sm;
}
</style>
