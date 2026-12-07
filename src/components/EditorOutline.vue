<template>
  <aside class="hidden w-52 shrink-0 overflow-y-auto border-l border-zinc-100 px-4 py-6 xl:block">
    <p class="mb-3 text-xs font-semibold text-zinc-400">目录</p>
    <p v-if="!items.length" class="text-xs text-zinc-300">暂无大纲</p>
    <button
      v-for="item in items"
      :key="item.pos"
      type="button"
      class="block w-full truncate rounded-md py-1.5 pr-2 text-left text-xs transition hover:bg-zinc-100"
      :class="item.pos === activePos ? 'bg-zinc-100 font-medium text-zinc-900' : 'text-zinc-500'"
      :style="{ paddingLeft: `${(item.level - 1) * 10 + 8}px` }"
      :title="item.text"
      @click="emit('jump', item.pos)"
    >
      {{ item.text || '未命名标题' }}
    </button>
  </aside>
</template>

<script setup lang="ts">
export interface OutlineItem {
  level: number
  text: string
  pos: number
}

defineProps<{
  items: OutlineItem[]
  activePos: number
}>()

const emit = defineEmits<{ jump: [pos: number] }>()
</script>
