<template>
  <section class="flex h-full min-h-0 flex-col bg-[#fafafa]">
    <header class="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 bg-white px-4 py-2 md:px-8">
      <div>
        <h1 class="text-lg font-semibold tracking-tight">文章</h1>
      </div>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <button type="button" class="icon-button" aria-label="分类与标签" title="分类与标签" @click="router.push({ name: 'taxonomy' })">
          <FolderTree :size="18" />
        </button>
        <button v-if="tab === 'local'" type="button" class="icon-button" aria-label="导入 Markdown" title="导入 Markdown 文件" :disabled="importing" @click="triggerImport">
          <FileUp :size="18" />
        </button>
        <button v-if="tab === 'local'" type="button" class="icon-button" :class="{ '!bg-zinc-900 !text-white' : exportMode }" aria-label="导出 Markdown" title="批量导出为 Markdown（.zip）" :disabled="exporting" @click="toggleExportMode">
          <Package :size="18" />
        </button>
        <button v-if="tab === 'remote'" type="button" class="icon-button" :class="{ '!bg-zinc-900 !text-white' : remoteExportMode }" aria-label="导出 Halo 文章" title="批量导出 Halo 文章为 Markdown（.zip）" :disabled="exporting || remoteLoading" @click="toggleRemoteExportMode">
          <Package :size="18" />
        </button>
        <button v-if="tab === 'local' && settings.isConfigured" type="button" class="icon-button" aria-label="同步草稿" title="推送草稿到 Halo，并拉取其它设备的草稿" :disabled="syncing || !online" @click="syncAll">
          <RefreshCw :size="18" :class="{ 'animate-spin': syncing }" />
        </button>
        <button v-if="tab === 'remote'" type="button" class="icon-button" aria-label="刷新 Halo 文章" :disabled="remoteLoading" @click="loadRemotePosts">
          <RefreshCw :size="18" :class="{ 'animate-spin': remoteLoading }" />
        </button>
        <button type="button" class="flex h-10 items-center gap-2 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white shadow-sm" @click="newDraft">
          <Plus :size="17" /> 新建
        </button>
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 md:px-8 md:py-7">
      <div class="mx-auto max-w-5xl">
        <div class="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-zinc-200/60 p-1 sm:inline-flex">
          <button type="button" class="tab-button" :class="{ 'tab-active': tab === 'local' }" @click="tab = 'local'">
            草稿 <span class="ml-1 opacity-60">{{ store.activeDrafts.length }}</span>
          </button>
          <button type="button" class="tab-button" :class="{ 'tab-active': tab === 'remote' }" @click="openRemote">
            Halo 文章
          </button>
          <button type="button" class="tab-button" :class="{ 'tab-active': tab === 'trash' }" @click="openTrash">
            回收站 <span class="ml-1 opacity-60">{{ store.deletedDrafts.length }}</span>
          </button>
        </div>

        <template v-if="tab === 'local'">
          <!-- 同步状态总览：上次同步时间、待同步与失败数量，可一键立即同步 -->
          <div v-if="settings.isConfigured" class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-[11px] text-zinc-500 shadow-sm">
            <span class="flex items-center gap-1.5">
              <span class="h-1.5 w-1.5 rounded-full" :class="!online ? 'bg-zinc-300' : syncing ? 'animate-pulse bg-sky-500' : store.lastSyncAt ? 'bg-emerald-500' : 'bg-zinc-300'" />
              {{ !online ? '离线模式 · 暂不可同步' : syncing ? '正在同步…' : lastSyncLabel }}
            </span>
            <span v-if="pendingCount" class="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">待同步 {{ pendingCount }} 篇</span>
            <span v-if="failedCount" class="rounded-full bg-red-50 px-2 py-0.5 text-red-600">同步失败 {{ failedCount }} 篇</span>
            <button type="button" class="ml-auto flex h-7 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40" :disabled="syncing || !online" @click="syncAll">
              <RefreshCw :size="13" :class="{ 'animate-spin': syncing }" /> {{ syncing ? '同步中' : '立即同步' }}
            </button>
          </div>

          <input ref="mdInput" type="file" accept=".md,.markdown,text/markdown" multiple class="hidden" @change="onImportFiles" />

          <div v-if="exportMode" class="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3 shadow-sm">
            <span class="text-xs font-medium text-zinc-600">已选 {{ selectedIds.length }} / {{ store.activeDrafts.length }}</span>
            <button type="button" class="h-8 rounded-lg border border-zinc-200 px-3 text-[11px] text-zinc-600 hover:bg-zinc-50" @click="selectAll">全选</button>
            <button type="button" class="h-8 rounded-lg border border-zinc-200 px-3 text-[11px] text-zinc-600 hover:bg-zinc-50" @click="selectedIds = []">清空</button>
            <button type="button" class="h-8 rounded-lg border border-zinc-200 px-3 text-[11px] text-zinc-600 hover:bg-zinc-50" @click="showNaming = !showNaming">命名规则</button>
            <div v-if="showNaming" class="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-t border-zinc-100 pt-2">
              <label v-for="field in EXPORT_NAME_FIELDS" :key="field.value" class="flex items-center gap-1.5 text-[11px] text-zinc-600">
                <input type="checkbox" :checked="isNameFieldSelected(field.value)" @change="toggleNameField(field.value)" />
                {{ field.label }}
              </label>
              <span class="text-[11px] text-zinc-400">至少保留一项</span>
            </div>
            <div class="ml-auto flex items-center gap-2">
              <button type="button" class="h-8 rounded-lg px-3 text-[11px] text-zinc-500 hover:bg-zinc-50" @click="toggleExportMode">取消</button>
              <button type="button" class="h-8 rounded-lg bg-zinc-900 px-4 text-[11px] font-medium text-white disabled:opacity-40" :disabled="exporting || !selectedIds.length" @click="exportSelected">
                {{ exporting ? '导出中…' : '导出 .zip' }}
              </button>
            </div>
          </div>

          <van-empty v-if="store.activeDrafts.length === 0" image-size="88" description="还没有草稿，开始写点什么吧">
            <button type="button" class="mt-2 h-10 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white" @click="newDraft">新建文章</button>
          </van-empty>
          <div v-else class="grid gap-4 md:grid-cols-2">
            <article
              v-for="item in store.activeDrafts"
              :key="item.id"
              class="group min-w-0 cursor-pointer overflow-hidden rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-300"
              :class="{ '!border-zinc-900 ring-1 ring-zinc-900': exportMode && isSelected(item.id) }"
              tabindex="0"
              @click="exportMode ? toggleSelect(item.id) : openDraft(item.id)"
              @keydown.enter="exportMode ? toggleSelect(item.id) : openDraft(item.id)"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-2">
                    <span
                      v-if="exportMode"
                      class="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition"
                      :class="isSelected(item.id) ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white'"
                    >
                      <Check v-if="isSelected(item.id)" :size="13" />
                    </span>
                    <SyncStatus :status="item.syncStatus" :has-remote="Boolean(item.lastSyncedAt)" />
                  </div>
                  <h2 class="mt-3 truncate text-base font-semibold tracking-tight text-zinc-900">{{ item.title || '无标题文章' }}</h2>
                </div>
                <button type="button" class="icon-button -mr-2 -mt-2 shrink-0" aria-label="更多操作" @click.stop="moreActions(item)">
                  <MoreHorizontal :size="20" />
                </button>
              </div>
              <p class="mt-3 line-clamp-3 min-h-[60px] break-words text-sm leading-5 text-zinc-500">
                {{ excerpt(item.html) || '空白文章' }}
              </p>
              <p v-if="item.lastSyncError" class="mt-3 truncate text-xs text-red-500">{{ item.lastSyncError }}</p>
              <div class="mt-4 flex items-center justify-between border-t border-zinc-100 pt-4">
                <span class="text-[11px] text-zinc-400">{{ formatDate(item.updatedAt) }}</span>
                <div class="flex items-center gap-1">
                  <button v-if="item.lastSyncedAt && item.postName" type="button" class="icon-button !h-9 !w-9" aria-label="主题预览" title="主题预览" @click.stop="openPreview(item)">
                    <Eye :size="17" />
                  </button>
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
          <div v-if="settings.isConfigured && remoteExportMode" class="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3 shadow-sm">
            <span class="text-xs font-medium text-zinc-600">已选 {{ remoteSelected.length }} / {{ remotePosts.length }}</span>
            <button type="button" class="h-8 rounded-lg border border-zinc-200 px-3 text-[11px] text-zinc-600 hover:bg-zinc-50" @click="selectAllRemote">全选</button>
            <button type="button" class="h-8 rounded-lg border border-zinc-200 px-3 text-[11px] text-zinc-600 hover:bg-zinc-50" @click="remoteSelected = []">清空</button>
            <button type="button" class="h-8 rounded-lg border border-zinc-200 px-3 text-[11px] text-zinc-600 hover:bg-zinc-50" @click="showNaming = !showNaming">命名规则</button>
            <div v-if="showNaming" class="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-t border-zinc-100 pt-2">
              <label v-for="field in EXPORT_NAME_FIELDS" :key="field.value" class="flex items-center gap-1.5 text-[11px] text-zinc-600">
                <input type="checkbox" :checked="isNameFieldSelected(field.value)" @change="toggleNameField(field.value)" />
                {{ field.label }}
              </label>
              <span class="text-[11px] text-zinc-400">至少保留一项</span>
            </div>
            <div class="ml-auto flex items-center gap-2">
              <button type="button" class="h-8 rounded-lg px-3 text-[11px] text-zinc-500 hover:bg-zinc-50" @click="toggleRemoteExportMode">取消</button>
              <button type="button" class="h-8 rounded-lg bg-zinc-900 px-4 text-[11px] font-medium text-white disabled:opacity-40" :disabled="exporting || !remoteSelected.length" @click="exportRemoteSelected">
                {{ exporting ? '导出中…' : '导出 .zip' }}
              </button>
            </div>
          </div>

          <div v-if="!settings.isConfigured" class="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center">
            <CloudOff class="mx-auto text-zinc-300" :size="36" stroke-width="1.5" />
            <h2 class="mt-4 text-sm font-medium">尚未配置 Halo</h2>
            <p class="mt-2 text-xs text-zinc-400">连接站点后即可读取和编辑已有文章。</p>
            <button type="button" class="mt-5 h-10 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white" @click="router.push('/settings')">前往设置</button>
          </div>
          <div v-else-if="remoteLoading" class="grid gap-4 md:grid-cols-2">
            <van-skeleton v-for="index in 4" :key="index" title :row="3" class="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm" />
          </div>
          <van-empty v-else-if="remotePosts.length === 0" image-size="88" description="Halo 站点还没有已发布的文章" />
          <div v-else class="grid gap-4 md:grid-cols-2">
            <article
              v-for="item in remotePosts"
              :key="postOf(item).metadata.name"
              class="min-w-0 overflow-hidden rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm transition"
              :class="{ '!border-zinc-900 ring-1 ring-zinc-900': remoteExportMode && isRemoteSelected(postOf(item).metadata.name) }"
              @click="remoteExportMode ? toggleRemoteSelect(postOf(item).metadata.name) : undefined"
            >
              <div class="flex items-center justify-between gap-3">
                <div class="flex min-w-0 items-center gap-2">
                  <span
                    v-if="remoteExportMode"
                    class="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition"
                    :class="isRemoteSelected(postOf(item).metadata.name) ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white'"
                  >
                    <Check v-if="isRemoteSelected(postOf(item).metadata.name)" :size="13" />
                  </span>
                  <span class="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset" :class="postOf(item).spec.publish ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-sky-50 text-sky-700 ring-sky-200'">
                    {{ postOf(item).spec.publish ? '已发布' : 'Halo 草稿' }}
                  </span>
                </div>
                <span class="shrink-0 text-[11px] text-zinc-400">{{ formatDate(postOf(item).metadata.creationTimestamp) }}</span>
              </div>
              <h2 class="mt-4 truncate text-base font-semibold tracking-tight">{{ postOf(item).spec.title || '无标题文章' }}</h2>
              <p class="mt-2 truncate text-xs text-zinc-400">/{{ postOf(item).spec.slug }}</p>
              <div class="mt-5 flex items-center gap-2">
                <button type="button" class="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-200 px-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50" @click.stop="editRemote(item)">
                  <SquarePen :size="16" class="shrink-0" /><span class="truncate">在 Lite Writer 中编辑</span>
                </button>
                <a v-if="postOf(item).spec.publish && postOf(item).status?.permalink" :href="permaLinkOf(item)" target="_blank" rel="noopener" class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition hover:bg-zinc-50" title="打开文章" @click.stop><ExternalLink :size="16" /></a>
                <button type="button" class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition hover:bg-zinc-50" aria-label="更多文章操作" @click.stop="remoteMore(item)"><MoreHorizontal :size="18" /></button>
              </div>
            </article>
          </div>
        </template>

        <template v-else>
          <van-empty v-if="store.deletedDrafts.length === 0" image-size="88" description="回收站是空的" />
          <div v-else class="grid gap-4 md:grid-cols-2">
            <article v-for="item in store.deletedDrafts" :key="item.id" class="rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm">
              <div class="flex items-center justify-between gap-3">
                <span class="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-medium text-zinc-500 ring-1 ring-inset ring-zinc-200">已删除</span>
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
      v-model:show="showRemoteActions"
      :actions="remoteActions"
      cancel-text="取消"
      close-on-click-action
      :title="selectedRemote ? postOf(selectedRemote).spec.title || '无标题文章' : '文章操作'"
      @select="onRemoteAction"
    />
    <van-action-sheet
      v-model:show="showActions"
      :actions="draftActions"
      cancel-text="取消"
      close-on-click-action
      :title="selectedDraft?.title || '无标题文章'"
      @select="onDraftAction"
    />
    <DraftHistory v-model:show="showHistory" :draft-id="selectedDraft?.id ?? null" @restored="openRestored" />
    <SyncCompareDialog
      v-model:show="showCompare"
      :local-title="compareLocal.title"
      :local-html="compareLocal.html"
      :local-updated-at="compareLocal.updatedAt"
      :remote-title="compareRemote.title"
      :remote-html="compareRemote.html"
      :remote-updated-at="compareRemote.updatedAt"
      @keep-local="keepLocalVersion"
      @keep-remote="keepRemoteVersion"
    />
    <CommentListDialog v-model:show="commentTarget.show" kind="Post" :name="commentTarget.name" :title="commentTarget.title" />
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
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ActionSheetAction } from 'vant'
import { showConfirmDialog, showFailToast, showLoadingToast, showSuccessToast, showToast } from 'vant'
import { ArrowRight, Check, CloudOff, CloudUpload, ExternalLink, Eye, FileUp, FolderTree, MoreHorizontal, Package, Plus, RefreshCw, RotateCcw, SquarePen, Trash2 } from 'lucide-vue-next'

type DraftAction = ActionSheetAction & { value: 'settings' | 'history' | 'comments' | 'compare' | 'export' | 'delete' }
type RemoteAction = ActionSheetAction & { value: 'edit' | 'comments' | 'compare' | 'export' | 'publish' | 'unpublish' | 'delete' }
import DraftHistory from '../components/DraftHistory.vue'
import PostSettingsDialog from '../components/PostSettingsDialog.vue'
import SyncStatus from '../components/SyncStatus.vue'
import SyncCompareDialog from '../components/SyncCompareDialog.vue'
import CommentListDialog from '../components/CommentListDialog.vue'
import type { Draft, HaloTaxonomy, ListedPost, PostSettingsValue } from '../types'
import { excerpt, formatDate, normalizeSiteUrl } from '../lib/utils'
import { buildExportFileName, downloadBlob, draftToMarkdown, draftsToZip, EXPORT_NAME_FIELDS, markdownToDraft, type ExportNameField } from '../lib/markdown'
import {
  buildPostPreviewUrl,
  deleteRemotePost,
  fetchPostContent,
  fetchRemotePost,
  fetchRemotePosts,
  fetchTaxonomies,
  publishRemotePost,
  unpublishRemotePost,
  unwrapListedPost,
} from '../lib/halo'
import { useDraftStore } from '../stores/drafts'
import { useSettingsStore } from '../stores/settings'
import { useOnline } from '../lib/online'

const router = useRouter()
const route = useRoute()
const store = useDraftStore()
const settings = useSettingsStore()
/** 离线时禁用同步入口，避免反复请求失败。 */
const online = useOnline()
const tab = ref<'local' | 'remote' | 'trash'>('local')
const exportMode = ref(false)
const showNaming = ref(false)
const selectedIds = ref<string[]>([])
const remoteExportMode = ref(false)
const remoteSelected = ref<string[]>([])
const importing = ref(false)
const exporting = ref(false)
const mdInput = ref<HTMLInputElement | null>(null)
const remotePosts = ref<ListedPost[]>([])
const remoteLoading = ref(false)
const showActions = ref(false)
const showRemoteActions = ref(false)
const showHistory = ref(false)
const showPostSettings = ref(false)
const commentTarget = ref({ show: false, name: '', title: '评论' })
const selectedDraft = ref<Draft | null>(null)
const selectedRemote = ref<ListedPost | null>(null)
const categories = ref<HaloTaxonomy[]>([])
const tags = ref<HaloTaxonomy[]>([])
const taxonomyLoading = ref(false)
/** 对比同步弹窗状态 */
const showCompare = ref(false)
const compareDraftId = ref<string | null>(null)
const compareLocal = ref({ title: '', html: '', updatedAt: 0 })
const compareRemote = ref({ title: '', html: '', updatedAt: 0 })
const draftActions: DraftAction[] = [
  { name: '文章设置', value: 'settings' },
  { name: '查看版本记录', value: 'history' },
  { name: '评论', value: 'comments' },
  { name: '对比 Halo 版本', value: 'compare' },
  { name: '导出为 Markdown', value: 'export' },
  { name: '删除草稿', value: 'delete', color: '#dc2626' },
]
const remoteActions = computed<RemoteAction[]>(() => {
  if (!selectedRemote.value) return []
  const post = postOf(selectedRemote.value)
  const published = Boolean(post.spec.publish)
  const hasLocalCopy = store.activeDrafts.some((draft) => draft.postName === post.metadata.name)
  return [
    { name: '在 Lite Writer 中编辑', value: 'edit' },
    ...(hasLocalCopy ? [{ name: '对比本地版本', value: 'compare' } as RemoteAction] : []),
    { name: '评论', value: 'comments' },
    { name: '导出为 Markdown', value: 'export' },
    published
      ? { name: '取消发布', value: 'unpublish' }
      : { name: '发布文章', value: 'publish' },
    { name: '删除文章', value: 'delete', color: '#dc2626' },
  ]
})

function postOf(item: ListedPost) {
  return unwrapListedPost(item)
}

function permaLinkOf(item: ListedPost): string {
  const permalink = postOf(item).status?.permalink ?? ''
  if (!permalink) return ''
  return permalink.startsWith('/') ? `${normalizeSiteUrl(settings.config.siteUrl)}${permalink}` : permalink
}

async function newDraft(): Promise<void> {
  const draft = await store.createDraft()
  await router.push({ name: 'editor', query: { id: draft.id } })
}

function isSelected(id: string): boolean {
  return selectedIds.value.includes(id)
}

function toggleSelect(id: string): void {
  selectedIds.value = isSelected(id)
    ? selectedIds.value.filter((item) => item !== id)
    : [...selectedIds.value, id]
}

function selectAll(): void {
  selectedIds.value = store.activeDrafts.map((item) => item.id)
}

function toggleExportMode(): void {
  exportMode.value = !exportMode.value
  if (exportMode.value) selectedIds.value = []
}

/** 离开对应标签页时自动退出批量导出，避免回到页面后误触选择。 */
watch(tab, (value) => {
  if (value !== 'local') exportMode.value = false
  if (value !== 'remote') remoteExportMode.value = false
})

function toggleRemoteExportMode(): void {
  remoteExportMode.value = !remoteExportMode.value
  if (remoteExportMode.value) remoteSelected.value = []
}

function isRemoteSelected(name: string): boolean {
  return remoteSelected.value.includes(name)
}

function toggleRemoteSelect(name: string): void {
  remoteSelected.value = isRemoteSelected(name)
    ? remoteSelected.value.filter((item) => item !== name)
    : [...remoteSelected.value, name]
}

function selectAllRemote(): void {
  remoteSelected.value = remotePosts.value.map((item) => postOf(item).metadata.name)
}

function isNameFieldSelected(value: ExportNameField): boolean {
  return settings.exportNameFields.includes(value)
}

function toggleNameField(value: ExportNameField): void {
  const current = settings.exportNameFields
  if (current.includes(value)) {
    if (current.length <= 1) return // 至少保留一项
    settings.setExportNameFields(current.filter((item) => item !== value))
  } else {
    // 按展示顺序插入，保证导出文件名顺序稳定
    const next = EXPORT_NAME_FIELDS.map((item) => item.value).filter(
      (item) => current.includes(item) || item === value,
    )
    settings.setExportNameFields(next)
  }
}

function exportOne(
  item: { title?: string; publishTime?: string; updatedAt?: number; createdAt?: number; id?: string },
  html: string,
): void {
  const name = buildExportFileName(item, settings.exportNameFields)
  downloadBlob(new Blob([draftToMarkdown(item.title || '', html)], { type: 'text/markdown;charset=utf-8' }), `${name}.md`)
}

function triggerImport(): void {
  mdInput.value?.click()
}

async function onImportFiles(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return
  importing.value = true
  let count = 0
  try {
    for (const file of files) {
      const text = await file.text()
      const fallback = file.name.replace(/\.(md|markdown|txt)$/i, '')
      const { title, html } = markdownToDraft(text, fallback)
      await store.importDraft({ title, html })
      count += 1
    }
    tab.value = 'local'
    showSuccessToast(`已导入 ${count} 篇文章`)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '导入失败')
  } finally {
    importing.value = false
  }
}

async function exportSelected(): Promise<void> {
  const items = store.activeDrafts.filter((item) => isSelected(item.id))
  if (!items.length) {
    showFailToast('请先选择要导出的文章')
    return
  }
  exporting.value = true
  try {
    const files = items.map((item) => ({
      name: buildExportFileName(item, settings.exportNameFields),
      content: draftToMarkdown(item.title, item.html),
    }))
    if (files.length === 1) {
      downloadBlob(new Blob([files[0].content], { type: 'text/markdown;charset=utf-8' }), `${files[0].name}.md`)
    } else {
      downloadBlob(await draftsToZip(files), `haloquill-${new Date().toISOString().slice(0, 10)}.zip`)
    }
    showSuccessToast(`已导出 ${files.length} 篇`)
    exportMode.value = false
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '导出失败')
  } finally {
    exporting.value = false
  }
}

async function exportRemoteSelected(): Promise<void> {
  const items = remotePosts.value.filter((item) => isRemoteSelected(postOf(item).metadata.name))
  if (!items.length) {
    showFailToast('请先选择要导出的文章')
    return
  }
  exporting.value = true
  const loading = showLoadingToast({ message: '正在读取文章…', forbidClick: true, duration: 0 })
  try {
    const files: Array<{ name: string; content: string }> = []
    for (const item of items) {
      const post = postOf(item)
      const html = await fetchPostContent(post.metadata.name, settings.config)
      const ts = post.metadata.creationTimestamp ? new Date(post.metadata.creationTimestamp).getTime() : Date.now()
      files.push({
        name: buildExportFileName({
          title: post.spec.title,
          publishTime: post.spec.publishTime,
          updatedAt: ts,
          createdAt: ts,
          id: post.metadata.name,
        }, settings.exportNameFields),
        content: draftToMarkdown(post.spec.title || '', html),
      })
    }
    if (files.length === 1) {
      downloadBlob(new Blob([files[0].content], { type: 'text/markdown;charset=utf-8' }), `${files[0].name}.md`)
    } else {
      downloadBlob(await draftsToZip(files), `halo-articles-${new Date().toISOString().slice(0, 10)}.zip`)
    }
    showSuccessToast(`已导出 ${files.length} 篇`)
    remoteExportMode.value = false
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '导出失败')
  } finally {
    loading.close()
    exporting.value = false
  }
}

async function openDraft(id: string): Promise<void> {  try {
    await store.openDraft(id)
    await router.push({ name: 'editor', query: { id } })
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '无法打开草稿')
  }
}

/** 打开 Halo 主题预览：已同步到 Halo 的草稿可在新标签页用当前主题查看渲染效果。 */
function openPreview(draft: Draft): void {
  if (!draft.postName || !settings.isConfigured) return
  // 预览展示的是 Halo 上已保存的版本；本地还有未同步改动时先提示，避免误以为看到的是最新内容。
  if (draft.syncStatus === 'local') {
    showToast('预览的是上次同步到 Halo 的版本，未同步的本地改动暂不显示')
  }
  window.open(buildPostPreviewUrl(settings.config.siteUrl, draft.postName), '_blank', 'noopener,noreferrer')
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
  if (value === 'comments') {
    const d = selectedDraft.value
    if (!d.postName) {
      showFailToast('该草稿尚未同步到 Halo，暂无评论')
      return
    }
    commentTarget.value = { show: true, name: d.postName, title: d.title || '评论' }
    return
  }
  if (value === 'compare') {
    await openCompare(selectedDraft.value)
    return
  }
  if (value === 'export') {
    const d = selectedDraft.value
    exportOne({ title: d.title, publishTime: d.publishTime, updatedAt: d.updatedAt, createdAt: d.createdAt, id: d.id }, d.html)
    showSuccessToast('已导出')
    return
  }
  if (value !== 'delete') return
  try {
    await showConfirmDialog({
      title: '移到回收站？',
      message: '草稿会移入回收站，可随时恢复。已发布到 Halo 的文章不会被删除，只会清理本地副本。',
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
      message: '本地草稿内容和历史版本将被永久删除，无法恢复。已发布到 Halo 的文章会保留。',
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

const syncing = ref(false)

/** 本地草稿中待同步（仅本地）与同步失败的数量，用于顶部总览。 */
const pendingCount = computed(() => store.activeDrafts.filter((item) => item.syncStatus === 'local').length)
const failedCount = computed(() => store.activeDrafts.filter((item) => item.syncStatus === 'error').length)

/** 上次成功同步的相对时间，比具体日期更容易一眼判断是否最新。 */
const lastSyncLabel = computed(() => {
  if (!store.lastSyncAt) return '尚未与 Halo 同步'
  const diff = Date.now() - store.lastSyncAt
  if (diff < 60_000) return '刚刚已同步'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前已同步`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前已同步`
  return `${Math.floor(diff / 86_400_000)} 天前已同步`
})

async function syncAll(): Promise<void> {
  if (syncing.value) return
  syncing.value = true
  const loading = showLoadingToast({ message: '正在同步草稿…', forbidClick: true, duration: 0 })
  try {
    const summary = await store.syncAll()
    // 有草稿同步失败时用失败样式提示，避免看起来一切正常。
    if (store.activeDrafts.some((item) => item.syncStatus === 'error')) showFailToast(summary)
    else showSuccessToast(summary)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '同步失败')
  } finally {
    loading.close()
    syncing.value = false
  }
}

/** 打开对比同步：读取 Halo 版本与本地草稿并排展示，由用户决定保留哪一版。 */
async function openCompare(draft: Draft): Promise<void> {
  if (!settings.isConfigured) {
    showFailToast('请先配置 Halo 站点')
    return
  }
  if (!draft.postName || !draft.lastSyncedAt) {
    showFailToast('该草稿还没有同步到 Halo，无法对比')
    return
  }
  const loading = showLoadingToast({ message: '正在读取 Halo 版本…', forbidClick: true, duration: 0 })
  try {
    const post = await fetchRemotePost(draft.postName, settings.config)
    const html = await fetchPostContent(draft.postName, settings.config)
    compareDraftId.value = draft.id
    compareLocal.value = { title: draft.title, html: draft.html, updatedAt: draft.updatedAt }
    compareRemote.value = {
      title: post.spec.title,
      html,
      updatedAt: post.metadata.creationTimestamp ? new Date(post.metadata.creationTimestamp).getTime() : Date.now(),
    }
    showCompare.value = true
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '读取 Halo 版本失败')
  } finally {
    loading.close()
  }
}

/** 保留本地版本：用本地草稿覆盖 Halo 文章。 */
async function keepLocalVersion(): Promise<void> {
  const id = compareDraftId.value
  if (!id) return
  try {
    await showConfirmDialog({
      title: '保留本地版本？',
      message: '本地内容会覆盖 Halo 上的文章，Halo 版本的改动将丢失。',
      confirmButtonText: '覆盖 Halo',
      cancelButtonText: '取消',
      confirmButtonColor: '#dc2626',
    })
    const loading = showLoadingToast({ message: '正在覆盖 Halo 文章…', forbidClick: true, duration: 0 })
    try {
      const ok = await store.syncDraft(id)
      if (!ok) {
        showFailToast('覆盖失败，请查看草稿上的同步错误')
        return
      }
      showCompare.value = false
      showSuccessToast('已用本地版本覆盖 Halo 文章')
      await loadRemotePosts()
    } finally {
      loading.close()
    }
  } catch (error) {
    if (error instanceof Error) showFailToast(error.message)
  }
}

/** 保留 Halo 版本：用 Halo 文章覆盖本地草稿。 */
async function keepRemoteVersion(): Promise<void> {
  const id = compareDraftId.value
  if (!id) return
  try {
    await showConfirmDialog({
      title: '保留 Halo 版本？',
      message: 'Halo 内容会覆盖本地草稿，本地未同步的修改将丢失。',
      confirmButtonText: '覆盖本地',
      cancelButtonText: '取消',
      confirmButtonColor: '#dc2626',
    })
    const loading = showLoadingToast({ message: '正在覆盖本地草稿…', forbidClick: true, duration: 0 })
    try {
      await store.overwriteFromRemote(id)
      showCompare.value = false
      showSuccessToast('已用 Halo 版本覆盖本地草稿')
      await store.refreshList()
    } finally {
      loading.close()
    }
  } catch (error) {
    if (error instanceof Error) showFailToast(error.message)
  }
}

async function loadRemotePosts(): Promise<void> {
  if (!settings.isConfigured || remoteLoading.value) return
  remoteLoading.value = true
  try {
    const posts = await fetchRemotePosts(settings.config)
    // Halo 草稿统一并入「草稿」页管理，这里只展示已发布文章。
    remotePosts.value = posts.filter((item) => {
      try {
        return unwrapListedPost(item).spec.publish
      } catch {
        return false
      }
    })
    showToast('Halo 文章已刷新')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '文章列表加载失败')
  } finally {
    remoteLoading.value = false
  }
}

function remoteMore(item: ListedPost): void {
  selectedRemote.value = item
  showRemoteActions.value = true
}

async function onRemoteAction(action: ActionSheetAction): Promise<void> {
  const item = selectedRemote.value
  if (!item) return
  const value = (action as RemoteAction).value
  if (value === 'edit') {
    await editRemote(item)
    return
  }
  if (value === 'comments') {
    const post = postOf(item)
    commentTarget.value = { show: true, name: post.metadata.name, title: post.spec.title || '评论' }
    return
  }
  if (value === 'compare') {
    const local = store.activeDrafts.find((draft) => draft.postName === postOf(item).metadata.name)
    if (!local) {
      showFailToast('这篇文章还没有本地副本，请先在 Lite Writer 中编辑后再对比')
      return
    }
    await openCompare(local)
    return
  }
  if (!settings.isConfigured) {
    showFailToast('请先配置个人访问令牌')
    return
  }
  const post = postOf(item)
  const name = post.metadata.name
  if (value === 'export') {
    const loading = showLoadingToast({ message: '正在读取文章…', forbidClick: true, duration: 0 })
    try {
      const html = await fetchPostContent(name, settings.config)
      const ts = post.metadata.creationTimestamp ? new Date(post.metadata.creationTimestamp).getTime() : Date.now()
      exportOne({ title: post.spec.title, publishTime: post.spec.publishTime, updatedAt: ts, createdAt: ts, id: name }, html)
      showSuccessToast('已导出')
    } catch (error) {
      showFailToast(error instanceof Error ? error.message : '导出失败')
    } finally {
      loading.close()
    }
    return
  }
  try {
    if (value === 'publish') {
      await publishRemotePost(name, settings.config)
      showSuccessToast('文章已发布')
    } else if (value === 'unpublish') {
      await unpublishRemotePost(name, settings.config)
      showSuccessToast('已取消发布')
    } else {
      await showConfirmDialog({
        title: '删除 Halo 文章？',
        message: `《${post.spec.title || '无标题文章'}》会移到 Halo 回收站，可前往 Halo 控制台恢复。`,
        confirmButtonText: '删除',
        cancelButtonText: '取消',
        confirmButtonColor: '#dc2626',
      })
      await deleteRemotePost(name, settings.config)
      remotePosts.value = remotePosts.value.filter((current) => postOf(current).metadata.name !== name)
      selectedRemote.value = null
      showSuccessToast('文章已移到 Halo 回收站')
      return
    }
    await loadRemotePosts()
  } catch (error) {
    if (error instanceof Error && error.message) showFailToast(error.message)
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
  if (route.query.tab === 'remote') await openRemote()
  // 打开文章列表时自动同步 Halo 上的草稿改动（按文章名或别名匹配）。
  if (settings.isConfigured) {
    void store.pullRemoteDrafts().then(({ added, updated }) => {
      if (added || updated) showToast(`已从 Halo 同步：新增 ${added} 篇，更新 ${updated} 篇`)
    }).catch(() => undefined)
  }
})
</script>

<style scoped>
.icon-button {
  @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40;
}
.tab-button {
  @apply h-9 min-w-0 rounded-[10px] px-2 text-xs font-medium text-zinc-500 transition sm:min-w-28 sm:px-4;
}
.tab-active {
  @apply bg-white text-zinc-900 shadow-sm;
}
</style>
