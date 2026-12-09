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
        <article v-for="item in items" :key="item.name" class="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
          <div class="flex items-start gap-3">
            <img v-if="item.author.avatar" :src="item.author.avatar" :alt="item.author.displayName" class="h-8 w-8 shrink-0 rounded-full object-cover" loading="lazy" />
            <span v-else class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-medium text-zinc-500">{{ initial(item) }}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <a v-if="item.author.website" :href="item.author.website" target="_blank" rel="noopener noreferrer" class="text-xs font-medium text-zinc-800 underline-offset-2 hover:underline">{{ item.author.displayName }}</a>
                <span v-else class="text-xs font-medium text-zinc-800">{{ item.author.displayName }}</span>
                <span class="text-[10px] text-zinc-400">{{ formatDate(item.time) }}</span>
                <span class="rounded-full px-1.5 py-0.5 text-[10px]" :class="statusClass(item)">{{ statusLabel(item) }}</span>
              </div>
              <p class="mt-1 truncate text-[11px] text-zinc-400">
                评论于
                <a v-if="item.subjectUrl" :href="item.subjectUrl" target="_blank" rel="noopener noreferrer" class="underline-offset-2 hover:text-zinc-600 hover:underline">{{ item.subjectTitle }}</a>
                <span v-else>{{ item.subjectTitle }}</span>
              </p>
              <p class="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-700">{{ item.text }}</p>
              <div class="mt-3 flex flex-wrap items-center gap-1.5">
                <button v-if="!item.approved" type="button" class="comment-action text-emerald-600" @click="patch(item, { approved: true })">
                  <Check :size="13" /> 通过
                </button>
                <button v-if="!item.hidden" type="button" class="comment-action" @click="patch(item, { hidden: true })">
                  <EyeOff :size="13" /> 隐藏
                </button>
                <button v-else type="button" class="comment-action" @click="patch(item, { hidden: false })">
                  <Eye :size="13" /> 显示
                </button>
                <button type="button" class="comment-action" @click="openReply(item)">
                  <Reply :size="13" /> 回复
                </button>
                <button type="button" class="comment-action text-red-500" @click="remove(item)">
                  <Trash2 :size="13" /> 删除
                </button>
                <button type="button" class="comment-action ml-auto" @click="openDetail(item)">查看</button>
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

    <van-popup v-model:show="replyVisible" position="bottom" round :style="{ maxHeight: '70%' }">
      <div class="p-4">
        <p class="text-sm font-medium text-zinc-900">回复 {{ replyTarget?.author.displayName || '' }}</p>
        <p class="mt-1 line-clamp-2 text-[11px] text-zinc-400">{{ replyTarget?.text }}</p>
        <textarea v-model="replyText" rows="4" class="mt-3 w-full resize-none rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-zinc-500" placeholder="写下回复…" />
        <div class="mt-3 flex justify-end gap-2">
          <button type="button" class="h-9 rounded-lg border border-zinc-200 px-4 text-xs text-zinc-600" @click="replyVisible = false">取消</button>
          <button type="button" class="h-9 rounded-lg bg-zinc-900 px-4 text-xs font-medium text-white disabled:opacity-40" :disabled="replying || !replyText.trim()" @click="submitReply">
            {{ replying ? '发送中…' : '回复' }}
          </button>
        </div>
      </div>
    </van-popup>

    <van-popup v-model:show="detailVisible" position="bottom" round :style="{ maxHeight: '78%' }">
      <div v-if="detailComment" class="max-h-[70vh] overflow-y-auto p-4">
        <div class="mb-3 flex items-start justify-between gap-3">
          <p class="text-sm font-semibold text-zinc-900">评论详情</p>
          <button type="button" class="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100" aria-label="关闭" @click="detailVisible = false">
            <X :size="16" />
          </button>
        </div>
        <div class="flex items-start gap-3">
          <img v-if="detailComment.author.avatar" :src="detailComment.author.avatar" :alt="detailComment.author.displayName" class="h-9 w-9 shrink-0 rounded-full object-cover" />
          <span v-else class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-medium text-zinc-500">{{ initial(detailComment) }}</span>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <a v-if="detailComment.author.website" :href="detailComment.author.website" target="_blank" rel="noopener noreferrer" class="text-xs font-medium text-zinc-800 underline-offset-2 hover:underline">{{ detailComment.author.displayName }}</a>
              <span v-else class="text-xs font-medium text-zinc-800">{{ detailComment.author.displayName }}</span>
              <span class="text-[10px] text-zinc-400">{{ formatDate(detailComment.time) }}</span>
              <span class="rounded-full px-1.5 py-0.5 text-[10px]" :class="statusClass(detailComment)">{{ statusLabel(detailComment) }}</span>
            </div>
            <p class="mt-1 text-[11px] text-zinc-400">
              评论于
              <a v-if="detailComment.subjectUrl" :href="detailComment.subjectUrl" target="_blank" rel="noopener noreferrer" class="underline-offset-2 hover:text-zinc-600 hover:underline">{{ detailComment.subjectTitle }}</a>
              <span v-else>{{ detailComment.subjectTitle }}</span>
            </p>
            <p class="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-700">{{ detailComment.text }}</p>
          </div>
        </div>
        <div class="mt-4 flex flex-wrap items-center gap-1.5 border-t border-zinc-100 pt-3">
          <button v-if="!detailComment.approved" type="button" class="comment-action text-emerald-600" @click="patch(detailComment, { approved: true })">
            <Check :size="13" /> 通过
          </button>
          <button v-if="!detailComment.hidden" type="button" class="comment-action" @click="patch(detailComment, { hidden: true })">
            <EyeOff :size="13" /> 隐藏
          </button>
          <button v-else type="button" class="comment-action" @click="patch(detailComment, { hidden: false })">
            <Eye :size="13" /> 显示
          </button>
          <button type="button" class="comment-action" @click="openReply(detailComment)">
            <Reply :size="13" /> 回复
          </button>
          <button type="button" class="comment-action text-red-500" @click="remove(detailComment)">
            <Trash2 :size="13" /> 删除
          </button>
          <a v-if="detailComment.permalink" :href="detailComment.permalink" target="_blank" rel="noreferrer" class="comment-action ml-auto">在站点查看</a>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { showConfirmDialog, showFailToast, showToast } from 'vant'
import { Check, Eye, EyeOff, MessageSquare, RefreshCw, Reply, Search, Trash2, X } from 'lucide-vue-next'
import { deleteComment, fetchComments, normalizeListed, replyComment, updateComment } from '../lib/comments'
import type { CommentSpec, CommentView } from '../lib/comments'
import { useSettingsStore } from '../stores/settings'
import { formatDate } from '../lib/utils'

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
const items = ref<CommentView[]>([])
const total = ref(0)
const page = ref(0)
const hasNext = ref(false)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')

const replyVisible = ref(false)
const replyTarget = ref<CommentView | null>(null)
const replyText = ref('')
const replying = ref(false)

const detailVisible = ref(false)
const detailComment = ref<CommentView | null>(null)

function openDetail(item: CommentView): void {
  detailComment.value = item
  detailVisible.value = true
}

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
    const next = (result.items ?? []).map((item) => normalizeListed(item, settings.config.siteUrl))
    items.value = reset ? next : [...items.value, ...next]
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

function initial(item: CommentView): string {
  return item.author.displayName.trim().slice(0, 1).toUpperCase()
}

function statusLabel(item: CommentView): string {
  if (item.hidden) return '已隐藏'
  if (!item.approved) return '待审核'
  return '已通过'
}

function statusClass(item: CommentView): string {
  if (item.hidden) return 'bg-zinc-100 text-zinc-500'
  if (!item.approved) return 'bg-amber-50 text-amber-600'
  return 'bg-emerald-50 text-emerald-600'
}

async function patch(item: CommentView, value: Partial<CommentSpec>): Promise<void> {
  try {
    await updateComment({ metadata: { name: item.name }, spec: {} }, value, settings.config)
    if ('approved' in value) item.approved = Boolean(value.approved)
    if ('hidden' in value) item.hidden = Boolean(value.hidden)
    showToast('已更新')
  } catch (cause) {
    showFailToast(cause instanceof Error ? cause.message : '更新失败')
  }
}

function openReply(item: CommentView): void {
  replyTarget.value = item
  replyText.value = ''
  replyVisible.value = true
}

async function submitReply(): Promise<void> {
  const target = replyTarget.value
  const text = replyText.value.trim()
  if (!target || !text) return
  replying.value = true
  try {
    await replyComment(target.name, text, settings.config)
    replyVisible.value = false
    showToast('已回复')
  } catch (cause) {
    showFailToast(cause instanceof Error ? cause.message : '回复失败')
  } finally {
    replying.value = false
  }
}

async function remove(item: CommentView): Promise<void> {
  try {
    await showConfirmDialog({ title: '删除评论', message: '删除后无法恢复，确定继续吗？', confirmButtonColor: '#dc2626' })
  } catch {
    return
  }
  try {
    await deleteComment(item.name, settings.config)
    items.value = items.value.filter((entry) => entry.name !== item.name)
    total.value = Math.max(0, total.value - 1)
    if (detailComment.value?.name === item.name) detailVisible.value = false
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
  color: #71717a;
  transition: background-color 0.15s ease;
}
.comment-action:hover {
  background-color: #f4f4f5;
}
</style>
