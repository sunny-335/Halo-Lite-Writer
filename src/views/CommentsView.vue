<template>
  <div class="h-full overflow-y-auto">
    <div class="mx-auto w-full max-w-3xl px-4 py-4 md:px-8 md:py-6">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-baseline gap-2">
          <h1 class="text-lg font-semibold tracking-tight">评论</h1>
          <span class="text-[11px] text-zinc-400">共 {{ total }} 条</span>
        </div>
        <button type="button" class="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[11px] text-zinc-600 transition hover:bg-zinc-50" :disabled="loading" @click="reload">
          <RefreshCw :size="13" :class="loading ? 'animate-spin' : ''" />
          刷新
        </button>
      </div>

      <div class="mb-3 flex flex-wrap items-center gap-2">
        <button
          v-for="item in filters"
          :key="item.value"
          type="button"
          class="h-8 rounded-full px-3 text-[11px] transition"
          :class="filter === item.value ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-500 ring-1 ring-zinc-200 hover:text-zinc-800'"
          @click="setFilter(item.value)"
        >
          {{ item.label }}
        </button>
        <div class="relative ml-auto min-w-[150px] flex-1 md:max-w-[220px]">
          <Search :size="14" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input v-model="keyword" class="h-8 w-full rounded-lg border border-zinc-200 bg-white pl-8 pr-3 text-xs outline-none focus:border-zinc-500" placeholder="搜索评论内容" />
        </div>
      </div>

      <div v-if="error" class="mb-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-600">{{ error }}</div>

      <div v-if="!loading && !items.length" class="rounded-2xl border border-dashed border-zinc-200 bg-white px-6 py-16 text-center">
        <MessageSquare :size="28" class="mx-auto text-zinc-300" />
        <p class="mt-3 text-sm text-zinc-500">没有符合条件的评论</p>
        <p class="mt-1 text-[11px] text-zinc-400">评论由「评论组件」或「评论组件 Next」写入 Halo，安装任一插件后即可在这里管理。</p>
      </div>

      <div v-else class="space-y-2.5">
        <article v-for="item in items" :key="item.comment.metadata.name" class="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
          <div class="flex items-start gap-3">
            <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-medium text-zinc-500">
              {{ initial(item) }}
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span class="text-xs font-medium text-zinc-800">{{ item.owner?.displayName || item.comment.spec.owner?.displayName || '匿名' }}</span>
                <span class="text-[10px] text-zinc-400">{{ formatDate(item.comment.spec.creationTime || item.comment.metadata.creationTimestamp) }}</span>
                <span class="rounded-full px-1.5 py-0.5 text-[10px]" :class="statusClass(item)">{{ statusLabel(item) }}</span>
              </div>
              <p class="mt-1 truncate text-[11px] text-zinc-400">评论于 {{ commentSubjectTitle(item) }}</p>
              <p class="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-700">{{ plainText(item.comment.spec.raw || item.comment.spec.content || '') }}</p>
              <div class="mt-3 flex flex-wrap items-center gap-1.5">
                <button v-if="!item.comment.spec.approved" type="button" class="comment-action text-emerald-600" @click="patch(item, { approved: true })">
                  <Check :size="13" /> 通过
                </button>
                <button v-if="!item.comment.spec.hidden" type="button" class="comment-action" @click="patch(item, { hidden: true })">
                  <EyeOff :size="13" /> 隐藏
                </button>
                <button v-else type="button" class="comment-action" @click="patch(item, { hidden: false })">
                  <Eye :size="13" /> 显示
                </button>
                <button type="button" class="comment-action text-red-500" @click="remove(item)">
                  <Trash2 :size="13" /> 删除
                </button>
                <a v-if="item.permalink" :href="item.permalink" target="_blank" rel="noreferrer" class="comment-action ml-auto">查看</a>
              </div>
            </div>
          </div>
        </article>

        <div class="pt-1 text-center">
          <button v-if="hasNext" type="button" class="h-9 rounded-lg border border-zinc-200 bg-white px-4 text-xs text-zinc-600 transition hover:bg-zinc-50" :disabled="loadingMore" @click="loadMore">
            {{ loadingMore ? '加载中…' : '加载更多' }}
          </button>
          <p v-else-if="items.length" class="text-[11px] text-zinc-300">没有更多了</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { showConfirmDialog, showFailToast, showToast } from 'vant'
import { Check, Eye, EyeOff, MessageSquare, RefreshCw, Search, Trash2 } from 'lucide-vue-next'
import { commentSubjectTitle, deleteComment, fetchComments, updateComment } from '../lib/comments'
import type { CommentSpec, ListedComment } from '../lib/comments'
import { useSettingsStore } from '../stores/settings'
import { formatDate, plainText } from '../lib/utils'

type FilterValue = 'all' | 'pending' | 'approved'

const PAGE_SIZE = 20

const settings = useSettingsStore()
const filters: Array<{ value: FilterValue; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
]

const filter = ref<FilterValue>('all')
const keyword = ref('')
const items = ref<ListedComment[]>([])
const total = ref(0)
const page = ref(0)
const hasNext = ref(false)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')

let keywordTimer: number | undefined

const query = computed(() => {
  if (filter.value === 'pending') return { approved: false }
  if (filter.value === 'approved') return { approved: true }
  return {}
})

async function load(reset = true): Promise<void> {
  if (!settings.isConfigured) {
    error.value = '请先在设置中完成 Halo 站点与令牌配置'
    return
  }
  error.value = ''
  if (reset) {
    page.value = 0
    loading.value = true
  } else {
    loadingMore.value = true
  }
  try {
    const result = await fetchComments(settings.config, {
      page: page.value,
      size: PAGE_SIZE,
      keyword: keyword.value.trim() || undefined,
      ...query.value,
    })
    items.value = reset ? result.items ?? [] : [...items.value, ...(result.items ?? [])]
    total.value = result.total ?? items.value.length
    hasNext.value = Boolean(result.hasNext)
    if (!reset && result.hasNext) page.value += 1
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '评论加载失败'
    if (!reset) showFailToast(error.value)
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function reload(): void {
  void load(true)
}

function setFilter(value: FilterValue): void {
  if (filter.value === value) return
  filter.value = value
  void load(true)
}

function loadMore(): void {
  if (!hasNext.value || loadingMore.value) return
  page.value += 1
  void load(false)
}

watch(keyword, () => {
  window.clearTimeout(keywordTimer)
  keywordTimer = window.setTimeout(() => void load(true), 400)
})

function initial(item: ListedComment): string {
  const name = item.owner?.displayName || item.comment.spec.owner?.displayName || '匿'
  return name.trim().slice(0, 1).toUpperCase()
}

function statusLabel(item: ListedComment): string {
  if (item.comment.spec.hidden) return '已隐藏'
  if (!item.comment.spec.approved) return '待审核'
  return '已通过'
}

function statusClass(item: ListedComment): string {
  if (item.comment.spec.hidden) return 'bg-zinc-100 text-zinc-500'
  if (!item.comment.spec.approved) return 'bg-amber-50 text-amber-600'
  return 'bg-emerald-50 text-emerald-600'
}

async function patch(item: ListedComment, value: Partial<CommentSpec>): Promise<void> {
  try {
    await updateComment(item.comment, value, settings.config)
    item.comment.spec = { ...item.comment.spec, ...value }
    showToast('已更新')
  } catch (cause) {
    showFailToast(cause instanceof Error ? cause.message : '更新失败')
  }
}

async function remove(item: ListedComment): Promise<void> {
  try {
    await showConfirmDialog({ title: '删除评论', message: '删除后无法恢复，确定继续吗？', confirmButtonColor: '#dc2626' })
  } catch {
    return
  }
  try {
    await deleteComment(item.comment.metadata.name, settings.config)
    items.value = items.value.filter((entry) => entry.comment.metadata.name !== item.comment.metadata.name)
    total.value = Math.max(0, total.value - 1)
    showToast('已删除')
  } catch (cause) {
    showFailToast(cause instanceof Error ? cause.message : '删除失败')
  }
}

onMounted(() => void load(true))
onBeforeUnmount(() => window.clearTimeout(keywordTimer))
</script>

<style scoped>
.comment-action {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  height: 1.75rem;
  padding: 0 0.5rem;
  border-radius: 0.5rem;
  font-size: 0.6875rem;
  color: var(--color-zinc-500, #71717a);
  transition: background-color 0.15s ease;
}
.comment-action:hover {
  background-color: #f4f4f5;
}
</style>
