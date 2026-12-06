<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
    :class="styles[status]"
  >
    <span v-if="status !== 'syncing'" class="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
    <van-loading v-else size="12" color="currentColor" />
    {{ labels[status] }}
  </span>
</template>

<script setup lang="ts">
import type { SyncStatus } from '../types'

defineProps<{ status: SyncStatus }>()

const labels: Record<SyncStatus, string> = {
  local: '本地草稿',
  syncing: '同步中',
  saved: '已保存',
  published: '已发布',
  error: '同步失败',
}

const styles: Record<SyncStatus, string> = {
  local: 'bg-zinc-100 text-zinc-500',
  syncing: 'bg-zinc-100 text-zinc-600',
  saved: 'bg-emerald-50 text-emerald-700',
  published: 'bg-emerald-50 text-emerald-700',
  error: 'bg-red-50 text-red-600',
}
</script>
