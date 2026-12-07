<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ maxHeight: '80%' }"
    teleport="body"
    @update:show="emit('update:show', $event)"
    @open="load"
  >
    <div class="flex max-h-[80dvh] flex-col">
      <div class="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
        <div>
          <h2 class="text-base font-semibold">版本记录</h2>
          <p class="mt-0.5 text-xs text-zinc-400">本地自动保留最近 20 个修改快照</p>
        </div>
        <button type="button" class="flex h-11 w-11 items-center justify-center rounded-xl text-zinc-400" aria-label="关闭" @click="emit('update:show', false)">
          <X :size="20" />
        </button>
      </div>
      <div class="flex-1 overflow-y-auto p-4">
        <div v-if="loading" class="flex justify-center py-12"><van-loading /></div>
        <van-empty v-else-if="versions.length === 0" image-size="72" description="还没有历史版本" />
        <ol v-else class="space-y-3">
          <li v-for="(version, index) in versions" :key="version.id" class="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-sm font-medium">{{ version.title || '无标题文章' }}</span>
                  <span v-if="index === 0" class="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] text-zinc-500">最近</span>
                </div>
                <p class="mt-1 text-xs text-zinc-400">{{ formatFullDate(version.createdAt) }}</p>
              </div>
              <button type="button" class="min-h-9 shrink-0 rounded-lg px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-100" @click="restore(version.id)">
                恢复
              </button>
            </div>
            <p class="mt-3 line-clamp-2 text-xs leading-5 text-zinc-500">{{ excerpt(version.html, 100) || '空白内容' }}</p>
          </li>
        </ol>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import { X } from 'lucide-vue-next'
import type { Draft, DraftSnapshot } from '../types'
import { excerpt, formatFullDate } from '../lib/utils'
import { useDraftStore } from '../stores/drafts'
import { dialogConfirmColor } from '../stores/theme'

const props = defineProps<{ show: boolean; draftId: string | null }>()
const emit = defineEmits<{
  'update:show': [value: boolean]
  restored: [draft: Draft]
}>()

const store = useDraftStore()
const versions = ref<DraftSnapshot[]>([])
const loading = ref(false)

async function load(): Promise<void> {
  if (!props.draftId) return
  loading.value = true
  try {
    versions.value = await store.getSnapshots(props.draftId)
  } finally {
    loading.value = false
  }
}

async function restore(id: string): Promise<void> {
  try {
    await showConfirmDialog({
      title: '恢复这个版本？',
      message: '当前内容会保留在现有历史记录中，恢复后可再次找回。',
      confirmButtonText: '恢复',
      cancelButtonText: '取消',
      confirmButtonColor: dialogConfirmColor(),
    })
    const draft = await store.restoreSnapshot(id)
    showSuccessToast('已恢复所选版本')
    emit('restored', draft)
    emit('update:show', false)
  } catch (error) {
    if (error instanceof Error) showFailToast(error.message)
  }
}
</script>
