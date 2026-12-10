<template>
  <van-popup :show="show" position="bottom" round :style="{ height: '72%' }" @update:show="(value: boolean) => emit('update:show', value)">
    <div class="flex h-full flex-col">
      <div class="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
        <div class="min-w-0">
          <p class="truncate text-sm font-semibold text-zinc-900">{{ title || '评论' }}</p>
          <p class="text-[11px] text-zinc-400">共 {{ total }} 条</p>
        </div>
        <button type="button" class="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100" aria-label="关闭" @click="emit('update:show', false)">
          <X :size="16" />
        </button>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <div v-if="loading" class="flex justify-center py-10"><van-loading size="20" /></div>
        <div v-else-if="!rows.length" class="py-12 text-center">
          <MessageSquare :size="26" class="mx-auto text-zinc-300" />
          <p class="mt-2 text-xs text-zinc-400">还没有评论</p>
        </div>
        <div v-else class="space-y-3">
          <div v-for="row in rows" :key="row.view.name" class="flex gap-2.5" :class="row.depth ? 'ml-8' : ''">
            <img v-if="row.view.author.avatar" :src="row.view.author.avatar" :alt="row.view.author.displayName" class="h-7 w-7 shrink-0 rounded-full object-cover" loading="lazy" />
            <span v-else class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[10px] font-medium text-zinc-500">{{ initial(row.view) }}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2">
                <a v-if="row.view.author.website" :href="row.view.author.website" target="_blank" rel="noopener noreferrer" class="text-[11px] font-medium text-zinc-800 underline-offset-2 hover:underline">{{ row.view.author.displayName }}</a>
                <span v-else class="text-[11px] font-medium text-zinc-800">{{ row.view.author.displayName }}</span>
                <span class="text-[10px] text-zinc-400">{{ formatDate(row.view.time) }}</span>
                <span v-if="row.depth" class="text-[10px] text-zinc-400">回复 @{{ replyTarget(row) }}</span>
              </div>
              <p class="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-zinc-600">{{ row.view.text }}</p>
              <div v-if="row.view.images.length" class="mt-1.5 flex flex-wrap gap-1.5">
                <a v-for="src in row.view.images" :key="src" :href="src" target="_blank" rel="noopener noreferrer" class="block h-16 w-16 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
                  <img :src="src" alt="评论图片" class="h-full w-full object-cover" loading="lazy" />
                </a>
              </div>
              <div class="mt-1 flex items-center gap-1">
                <button type="button" class="reply-action" @click="openReply(row)">
                  <Reply :size="12" /> 回复
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </van-popup>

  <van-popup v-model:show="replyVisible" position="bottom" round :style="{ maxHeight: '70%' }">
    <div class="p-4">
      <p class="text-sm font-medium text-zinc-900">回复 {{ replyRow ? replyRow.view.author.displayName : '' }}</p>
      <p v-if="replyRow" class="mt-1 line-clamp-2 text-[11px] text-zinc-400">{{ replyRow.view.text }}</p>
      <textarea
        v-model="replyText"
        rows="4"
        class="mt-3 w-full resize-none rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-zinc-500"
        placeholder="写下回复…"
      />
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
        <button
          type="button"
          class="h-9 rounded-lg bg-zinc-900 px-4 text-xs font-medium text-white disabled:opacity-40"
          :disabled="replying || uploadingImages > 0 || (!replyText.trim() && !replyImages.length)"
          @click="submitReply"
        >
          {{ replying ? '发送中…' : '回复' }}
        </button>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { showFailToast, showSuccessToast } from 'vant'
import { MessageSquare, ImagePlus, Reply, X } from 'lucide-vue-next'
import { fetchSubjectComments, replyComment } from '../lib/comments'
import type { CommentView } from '../lib/comments'
import { useSettingsStore } from '../stores/settings'
import { formatDate } from '../lib/utils'
import { uploadAttachment } from '../lib/uploader'

const props = withDefaults(defineProps<{
  show: boolean
  kind: string
  name: string
  group?: string
  title?: string
}>(), {
  group: 'content.halo.run',
  title: '评论',
})

const emit = defineEmits<{ 'update:show': [value: boolean]; replied: [] }>()

const settings = useSettingsStore()
const items = ref<CommentView[]>([])
const total = ref(0)
const loading = ref(false)

interface Row {
  view: CommentView
  depth: number
  parent: CommentView | null
}

const rows = computed<Row[]>(() => {
  const result: Row[] = []
  const walk = (list: CommentView[], depth: number, parent: CommentView | null): void => {
    for (const item of list) {
      result.push({ view: item, depth, parent })
      if (item.replies.length) walk(item.replies, depth + 1, item)
    }
  }
  walk(items.value, 0, null)
  return result
})

function findByName(list: CommentView[], name: string): CommentView | null {
  for (const item of list) {
    if (item.name === name) return item
    const found = findByName(item.replies, name)
    if (found) return found
  }
  return null
}

function replyTarget(row: Row): string {
  if (row.view.quoteReply) {
    const quoted = findByName(items.value, row.view.quoteReply)
    if (quoted) return quoted.author.displayName
  }
  return row.parent?.author.displayName ?? row.view.author.displayName
}

function countAll(list: CommentView[]): number {
  return list.reduce((sum, item) => sum + 1 + countAll(item.replies), 0)
}

function initial(item: CommentView): string {
  return item.author.displayName.trim().slice(0, 1).toUpperCase()
}

async function load(): Promise<void> {
  if (!props.name || !settings.isConfigured) return
  loading.value = true
  try {
    const result = await fetchSubjectComments(settings.config, { group: props.group, kind: props.kind, name: props.name })
    items.value = result
    total.value = countAll(result)
  } catch (cause) {
    showFailToast(cause instanceof Error ? cause.message : '评论加载失败')
  } finally {
    loading.value = false
  }
}

/** 按评论名称索引行，便于沿 parent 向上找到顶层评论。 */
const rowByView = computed(() => {
  const map = new Map<string, Row>()
  for (const row of rows.value) map.set(row.view.name, row)
  return map
})

/** 回复接口挂在顶层评论下，这里沿父链找到最顶层那条评论的 name。 */
function topCommentName(row: Row): string {
  let current = row
  while (current.parent) {
    const parentRow = rowByView.value.get(current.parent.name)
    if (!parentRow) break
    current = parentRow
  }
  return current.view.name
}

const replyVisible = ref(false)
const replyRow = ref<Row | null>(null)
const replyText = ref('')
const replying = ref(false)
/** 回复图片：上传到 Halo 附件库后随回复一起提交。 */
const replyImages = ref<string[]>([])
const uploadingImages = ref(0)
const replyImageInput = ref<HTMLInputElement | null>(null)

function openReply(row: Row): void {
  replyRow.value = row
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
    showFailToast('请先在设置中完成 Halo 站点与令牌配置')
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
  const target = replyRow.value
  const text = replyText.value.trim()
  if (!target || uploadingImages.value > 0 || (!text && !replyImages.value.length)) return
  if (!settings.isConfigured) {
    showFailToast('请先在设置中完成 Halo 站点与令牌配置')
    return
  }
  replying.value = true
  try {
    // 回复某条回复时带上 quoteReply，站点会展示为「回复 @某人」；
    // 直接回复顶层评论时不传。
    const quote = target.depth > 0 ? target.view.name : ''
    await replyComment(topCommentName(target), text, settings.config, quote, replyImages.value)
    replyImages.value = []
    replyVisible.value = false
    showSuccessToast('已回复')
    emit('replied')
    void load()
  } catch (cause) {
    showFailToast(cause instanceof Error ? cause.message : '回复失败')
  } finally {
    replying.value = false
  }
}

watch(() => props.show, (value) => {
  if (value) void load()
})
</script>

<style scoped>
.reply-action {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  height: 1.5rem;
  padding: 0 0.4rem;
  border-radius: 0.4rem;
  font-size: 0.625rem;
  color: #a1a1aa;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.reply-action:hover {
  background-color: #f4f4f5;
  color: #52525b;
}
</style>
