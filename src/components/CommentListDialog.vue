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
            </div>
          </div>
        </div>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { showFailToast } from 'vant'
import { MessageSquare, X } from 'lucide-vue-next'
import { fetchSubjectComments } from '../lib/comments'
import type { CommentView } from '../lib/comments'
import { useSettingsStore } from '../stores/settings'
import { formatDate } from '../lib/utils'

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

const emit = defineEmits<{ 'update:show': [value: boolean] }>()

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

watch(() => props.show, (value) => {
  if (value) void load()
})
</script>
