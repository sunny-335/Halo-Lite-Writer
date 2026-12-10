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
        <p class="mt-3 text-sm text-zinc-500">{{ emptyTitle }}</p>
        <p class="mt-1 text-[11px] text-zinc-400">{{ emptyHint }}</p>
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
            <div class="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-700">{{ item.text }}</div>
              <div v-if="item.images.length" class="mt-2 flex flex-wrap gap-2">
                <a v-for="src in item.images" :key="src" :href="src" target="_blank" rel="noopener noreferrer" class="block h-20 w-20 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
                  <img :src="src" alt="评论图片" class="h-full w-full object-cover" loading="lazy" />
                </a>
              </div>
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

              <div v-if="item.replyCount || item.pendingReplyCount || item.replies.length || replyLoading[item.name] || replyErrors[item.name]" class="mt-3 border-t border-zinc-100 pt-3">
                <div class="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                  <span>{{ item.replyCount || item.replies.length }} 条回复</span>
                  <span v-if="item.pendingReplyCount" class="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-600">{{ item.pendingReplyCount }} 条待审核</span>
                </div>
                <p v-if="replyLoading[item.name]" class="text-[11px] text-zinc-300">加载回复…</p>
                <button v-else-if="replyErrors[item.name]" type="button" class="text-[11px] text-zinc-400 underline underline-offset-2" @click="loadReplies(item)">
                  回复加载失败，点击重试
                </button>
                <div v-else-if="item.replies.length" class="space-y-3">
                  <div v-for="reply in item.replies" :key="reply.name" class="flex items-start gap-2.5">
                    <img v-if="reply.author.avatar" :src="reply.author.avatar" :alt="reply.author.displayName" class="h-7 w-7 shrink-0 rounded-full object-cover" loading="lazy" />
                    <span v-else class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[10px] font-medium text-zinc-500">{{ initial(reply) }}</span>
                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <a v-if="reply.author.website" :href="reply.author.website" target="_blank" rel="noopener noreferrer" class="text-[11px] font-medium text-zinc-800 underline-offset-2 hover:underline">{{ reply.author.displayName }}</a>
                        <span v-else class="text-[11px] font-medium text-zinc-800">{{ reply.author.displayName }}</span>
                        <span class="text-[10px] text-zinc-400">{{ formatDate(reply.time) }}</span>
                        <span class="rounded-full px-1.5 py-0.5 text-[10px]" :class="statusClass(reply)">{{ statusLabel(reply) }}</span>
                        <span class="text-[10px] text-zinc-400">回复 @{{ replyTargetName(item, reply) }}</span>
                      </div>
                      <p class="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-zinc-600">{{ reply.text }}</p>
                        <div v-if="reply.images.length" class="mt-2 flex flex-wrap gap-1.5">
                          <a v-for="src in reply.images" :key="src" :href="src" target="_blank" rel="noopener noreferrer" class="block h-16 w-16 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
                            <img :src="src" alt="回复图片" class="h-full w-full object-cover" loading="lazy" />
                          </a>
                        </div>
                      <div class="mt-1.5 flex flex-wrap items-center gap-1">
                        <button v-if="!reply.approved" type="button" class="comment-action text-emerald-600" @click="patchReply(item, reply, { approved: true })">
                          <Check :size="12" /> 通过
                        </button>
                        <button v-if="!reply.hidden" type="button" class="comment-action" @click="patchReply(item, reply, { hidden: true })">
                          <EyeOff :size="12" /> 隐藏
                        </button>
                        <button v-else type="button" class="comment-action" @click="patchReply(item, reply, { hidden: false })">
                          <Eye :size="12" /> 显示
                        </button>
                        <button type="button" class="comment-action text-red-500" @click="removeReply(item, reply)">
                          <Trash2 :size="12" /> 删除
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                <p v-else class="text-[11px] text-zinc-300">暂无可见回复</p>
              </div>
            </div>
          </div>
        </article>

        <div ref="scrollSentinel" aria-hidden="true" class="h-px w-full"></div>
        <div class="pt-1 text-center">
          <button v-if="hasNext && settings.config.loadMode === 'click'" type="button" class="h-9 rounded-lg border border-zinc-200 bg-white px-4 text-xs text-zinc-600 transition hover:bg-zinc-50" :disabled="loadingMore" @click="loadMore">
            {{ loadingMore ? '加载中…' : '加载更多' }}
          </button>
          <p v-else-if="loadingMore" class="text-[11px] text-zinc-400">加载中…</p>
          <p v-else-if="!hasNext && items.length" class="text-[11px] text-zinc-300">没有更多了</p>
        </div>
      </div>
    </div>

    <van-popup v-model:show="replyVisible" position="bottom" round :style="{ maxHeight: '70%' }">
      <div class="p-4">
        <p class="text-sm font-medium text-zinc-900">回复 {{ replyTarget?.author.displayName || '' }}</p>
        <p class="mt-1 line-clamp-2 text-[11px] text-zinc-400">{{ replyTarget?.text }}</p>
        <textarea v-model="replyText" rows="4" class="mt-3 w-full resize-none rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-zinc-500" placeholder="写下回复…" />
        <div v-if="replyImages.length || uploadingImages" class="mt-2 flex flex-wrap gap-2">
          <div v-for="(src, index) in replyImages" :key="src" class="relative h-16 w-16 overflow-hidden rounded-lg border border-zinc-200">
            <img :src="src" alt="待发送图片" class="h-full w-full object-cover" />
            <button type="button" class="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/60 text-white" aria-label="移除图片" @click="replyImages.splice(index, 1)">
              <X :size="10" />
            </button>
          </div>
          <div v-if="uploadingImages" class="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-zinc-300">
            <van-loading size="14" />
          </div>
        </div>
        <div class="mt-2 flex items-center justify-between">
          <button type="button" class="flex h-8 items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-[11px] text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40" :disabled="uploadingImages > 0 || replyImages.length >= 4" @click="replyImageInput?.click()">
            <ImagePlus :size="13" /> 图片
          </button>
          <span class="text-[11px] text-zinc-400">最多 4 张，已选 {{ replyImages.length }}</span>
        </div>
        <input ref="replyImageInput" type="file" accept="image/*" multiple class="hidden" @change="onPickImages" />
        <div class="mt-3 flex justify-end gap-2">
          <button type="button" class="h-9 rounded-lg border border-zinc-200 px-4 text-xs text-zinc-600" @click="replyVisible = false">取消</button>
          <button type="button" class="h-9 rounded-lg bg-zinc-900 px-4 text-xs font-medium text-white disabled:opacity-40" :disabled="replying || uploadingImages > 0 || (!replyText.trim() && !replyImages.length)" @click="submitReply">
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

        <div v-if="detailComment.replies.length || replyLoading[detailComment.name] || replyErrors[detailComment.name]" class="mt-3 rounded-xl bg-zinc-50 px-3 py-2.5">
          <div class="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
            <span>{{ detailComment.replies.length }} 条回复</span>
            <span v-if="detailComment.pendingReplyCount" class="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-600">{{ detailComment.pendingReplyCount }} 条待审核</span>
          </div>
          <p v-if="replyLoading[detailComment.name] && !detailComment.replies.length" class="text-[11px] text-zinc-300">加载回复…</p>
          <button v-else-if="replyErrors[detailComment.name]" type="button" class="text-[11px] text-zinc-400 underline underline-offset-2" @click="loadReplies(detailComment)">
            回复加载失败，点击重试
          </button>
          <div v-else class="space-y-3">
            <div v-for="reply in detailComment.replies" :key="reply.name" class="flex items-start gap-2.5">
              <img v-if="reply.author.avatar" :src="reply.author.avatar" :alt="reply.author.displayName" class="h-7 w-7 shrink-0 rounded-full object-cover" loading="lazy" />
              <span v-else class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[10px] font-medium text-zinc-500">{{ initial(reply) }}</span>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <a v-if="reply.author.website" :href="reply.author.website" target="_blank" rel="noopener noreferrer" class="text-[11px] font-medium text-zinc-800 underline-offset-2 hover:underline">{{ reply.author.displayName }}</a>
                  <span v-else class="text-[11px] font-medium text-zinc-800">{{ reply.author.displayName }}</span>
                  <span class="text-[10px] text-zinc-400">{{ formatDate(reply.time) }}</span>
                  <span class="rounded-full px-1.5 py-0.5 text-[10px]" :class="statusClass(reply)">{{ statusLabel(reply) }}</span>
                  <span class="text-[10px] text-zinc-400">回复 @{{ replyTargetName(detailComment, reply) }}</span>
                </div>
                <p class="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-zinc-600">{{ reply.text }}</p>
                <div v-if="reply.images.length" class="mt-2 flex flex-wrap gap-1.5">
                  <a v-for="src in reply.images" :key="src" :href="src" target="_blank" rel="noopener noreferrer" class="block h-16 w-16 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
                    <img :src="src" alt="回复图片" class="h-full w-full object-cover" loading="lazy" />
                  </a>
                </div>
                <div class="mt-1.5 flex flex-wrap items-center gap-1">
                  <button v-if="!reply.approved" type="button" class="comment-action text-emerald-600" @click="patchReply(detailComment, reply, { approved: true })">
                    <Check :size="12" /> 通过
                  </button>
                  <button v-if="!reply.hidden" type="button" class="comment-action" @click="patchReply(detailComment, reply, { hidden: true })">
                    <EyeOff :size="12" /> 隐藏
                  </button>
                  <button v-else type="button" class="comment-action" @click="patchReply(detailComment, reply, { hidden: false })">
                    <Eye :size="12" /> 显示
                  </button>
                  <button type="button" class="comment-action text-red-500" @click="removeReply(detailComment, reply)">
                    <Trash2 :size="12" /> 删除
                  </button>
                </div>
              </div>
            </div>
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
import { Check, Eye, EyeOff, ImagePlus, MessageSquare, RefreshCw, Reply, Search, Trash2, X } from 'lucide-vue-next'
import { deleteComment, deleteReply, fetchCommentReplies, fetchComments, normalizeListed, replyComment, updateComment, updateReply } from '../lib/comments'
import type { CommentSpec, CommentView } from '../lib/comments'
import { useSettingsStore } from '../stores/settings'
import { formatDate } from '../lib/utils'
import { uploadAttachment } from '../lib/uploader'
import { useInfiniteScroll } from '../lib/infiniteScroll'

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
// Halo 的分页从 1 开始，从 0 开始会导致每次「加载更多」重复请求第一页。
const page = ref(1)
const hasNext = ref(false)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')

const replyLoading = ref<Record<string, boolean>>({})
const replyErrors = ref<Record<string, boolean>>({})

const replyVisible = ref(false)
const replyTarget = ref<CommentView | null>(null)
const replyText = ref('')
const replying = ref(false)
/** 回复图片：先上传到 Halo 附件库，再把地址随回复一起提交。 */
const replyImages = ref<string[]>([])
const uploadingImages = ref(0)
const replyImageInput = ref<HTMLInputElement | null>(null)

const detailVisible = ref(false)
const detailComment = ref<CommentView | null>(null)

const emptyTitle = computed(() => {
  if (keyword.value.trim()) return '没有匹配的评论'
  if (filter.value === 'pending') return '没有待审核的评论'
  if (filter.value === 'approved') return '还没有已通过的评论'
  return '还没有评论'
})

const emptyHint = computed(() => {
  if (keyword.value.trim()) return '换个关键词再试试。'
  if (filter.value === 'pending') return '所有评论都已审核通过。'
  if (filter.value === 'approved') return '审核通过后的评论会显示在这里。'
  return '站点收到评论后会显示在这里，可在此审核、回复与删除。'
})

function openDetail(item: CommentView): void {
  detailComment.value = item
  detailVisible.value = true
}

let keywordTimer: number | undefined

async function load(reset = true): Promise<void> {
  if (!settings.isConfigured) {
    error.value = '请先在设置中完成 Halo 站点与令牌配置'
    return
  }
  error.value = ''
  if (reset) {
    loading.value = true
  } else {
    loadingMore.value = true
  }
  const target = reset ? 1 : page.value + 1
  try {
    const result = await fetchComments(settings.config, {
      page: target,
      size: PAGE_SIZE,
      keyword: keyword.value.trim() || undefined,
      status: filter.value === 'all' ? undefined : filter.value,
    })
    const next = (result.items ?? []).map((item) => normalizeListed(item, settings.config.siteUrl))
    items.value = reset ? next : [...items.value, ...next]
    page.value = target
    total.value = result.total ?? items.value.length
    hasNext.value = Boolean(result.hasNext)
    // 首页与「加载更多」都要为新拿到的评论拉取回复，
    // 否则加载出来的评论会一直显示「暂无可见回复」。
    loadRepliesFor(next)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '评论加载失败'
    if (!reset) showFailToast(error.value)
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

/** 列表里的评论都要尝试拉取回复：旧评论的 status 计数可能未同步，不能只依赖计数。 */
function loadRepliesFor(list: CommentView[]): void {
  const queue = [...list]
  const worker = async (): Promise<void> => {
    while (queue.length) {
      const item = queue.shift()
      if (!item) break
      await loadReplies(item)
    }
  }
  void Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker))
}

async function loadReplies(item: CommentView): Promise<void> {
  if (replyLoading.value[item.name]) return
  replyLoading.value = { ...replyLoading.value, [item.name]: true }
  replyErrors.value = { ...replyErrors.value, [item.name]: false }
  try {
    item.replies = await fetchCommentReplies(settings.config, item.name)
  } catch {
    replyErrors.value = { ...replyErrors.value, [item.name]: true }
  } finally {
    replyLoading.value = { ...replyLoading.value, [item.name]: false }
  }
}

/** 回复引用的是同一条评论下的某条回复，找不到时视为直接回复楼主。 */
function replyTargetName(parent: CommentView, reply: CommentView): string {
  if (reply.quoteReply) {
    const quoted = parent.replies.find((entry) => entry.name === reply.quoteReply)
    if (quoted) return quoted.author.displayName
  }
  return parent.author.displayName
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
  void load(false)
}

const scrollSentinel = ref<HTMLElement | null>(null)

useInfiniteScroll(
  scrollSentinel,
  () => settings.config.loadMode === 'scroll',
  () => hasNext.value && !loading.value && !loadingMore.value,
  () => load(false),
  () => items.value.length,
)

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
  replyImages.value = []
  replyVisible.value = true
}

/** 选择并上传回复图片（最多 4 张）。 */
async function onPickImages(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? []).filter((file) => file.type.startsWith('image/'))
  input.value = ''
  if (!files.length) return
  if (!settings.isConfigured) {
    showFailToast('请先完成 Halo 站点与令牌配置')
    return
  }
  const remaining = 4 - replyImages.value.length - uploadingImages.value
  if (remaining <= 0) {
    showFailToast('最多上传 4 张图片')
    return
  }
  const picked = files.slice(0, remaining)
  uploadingImages.value += picked.length
  for (const file of picked) {
    try {
      const url = await uploadAttachment(file, settings.config)
      replyImages.value = [...replyImages.value, url]
    } catch (error) {
      showFailToast(error instanceof Error ? error.message : '图片上传失败')
    } finally {
      uploadingImages.value = Math.max(0, uploadingImages.value - 1)
    }
  }
}

async function submitReply(): Promise<void> {
  const target = replyTarget.value
  const text = replyText.value.trim()
  if (!target || uploadingImages.value > 0 || (!text && !replyImages.value.length)) return
  replying.value = true
  try {
    await replyComment(target.name, text, settings.config, '', replyImages.value)
    replyImages.value = []
    replyVisible.value = false
    showToast('已回复')
    const listed = items.value.find((entry) => entry.name === target.name)
    if (listed) {
      listed.replyCount += 1
      void loadReplies(listed)
    }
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

/** 更新回复的审核 / 隐藏状态，并同步评论串上的待审核计数。 */
async function patchReply(parent: CommentView, reply: CommentView, value: Partial<CommentSpec>): Promise<void> {
  try {
    await updateReply({ metadata: { name: reply.name }, spec: {} }, value, settings.config)
    if ('approved' in value) {
      const wasPending = !reply.approved
      reply.approved = Boolean(value.approved)
      if (wasPending !== !reply.approved) {
        parent.pendingReplyCount = Math.max(0, parent.pendingReplyCount + (reply.approved ? -1 : 1))
      }
    }
    if ('hidden' in value) reply.hidden = Boolean(value.hidden)
    showToast('已更新')
  } catch (cause) {
    showFailToast(cause instanceof Error ? cause.message : '更新失败')
  }
}

async function removeReply(parent: CommentView, reply: CommentView): Promise<void> {
  try {
    await showConfirmDialog({ title: '删除回复', message: '删除后无法恢复，确定继续吗？', confirmButtonColor: '#dc2626' })
  } catch {
    return
  }
  try {
    await deleteReply(reply.name, settings.config)
    parent.replies = parent.replies.filter((entry) => entry.name !== reply.name)
    parent.replyCount = Math.max(0, parent.replyCount - 1)
    if (!reply.approved) parent.pendingReplyCount = Math.max(0, parent.pendingReplyCount - 1)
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
