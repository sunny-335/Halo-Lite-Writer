<template>
  <span
    class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset"
    :class="styles[status]"
    :title="hints[status]"
  >
    <span v-if="status !== 'syncing'" class="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
    <van-loading v-else size="12" color="currentColor" />
    {{ label }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { SyncStatus } from '../types'

const props = defineProps<{
  status: SyncStatus
  /** 是否已经和 Halo 建立过同步：用于区分「仅本地」与「有未同步修改」。 */
  hasRemote?: boolean
}>()

const labels: Record<Exclude<SyncStatus, 'local'>, string> = {
  syncing: '同步中',
  saved: '已同步',
  published: '已发布',
  error: '同步失败',
}

const hints: Record<SyncStatus, string> = {
  local: '这篇文章还没有同步到 Halo',
  syncing: '正在与 Halo 同步内容',
  saved: '内容已保存到 Halo 草稿',
  published: '已在 Halo 发布',
  error: '上次同步失败，点击卡片右下角的同步按钮重试',
}

const styles: Record<SyncStatus, string> = {
  local: 'bg-amber-50 text-amber-700 ring-amber-200',
  syncing: 'bg-sky-50 text-sky-700 ring-sky-200',
  saved: 'bg-blue-50 text-blue-700 ring-blue-200',
  published: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  error: 'bg-red-50 text-red-600 ring-red-200',
}

const label = computed(() => {
  if (props.status !== 'local') return labels[props.status]
  return props.hasRemote ? '有未同步修改' : '仅本地'
})
</script>
