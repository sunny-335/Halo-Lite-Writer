<template>
  <div class="w-[min(92vw,340px)] rounded-xl border border-zinc-200 bg-white p-3 shadow-xl">
    <div class="flex items-center gap-2">
      <Search :size="15" class="shrink-0 text-zinc-400" />
      <input
        ref="queryInput"
        v-model="query"
        class="h-8 min-w-0 flex-1 rounded-lg bg-zinc-50 px-2 text-xs outline-none focus:bg-zinc-100"
        placeholder="查找内容"
        aria-label="查找内容"
        @keydown.enter.prevent="next(1)"
        @keydown.esc.prevent="emit('close')"
      />
      <span class="shrink-0 text-[11px] text-zinc-400">{{ matches.length ? activeIndex + 1 : 0 }}/{{ matches.length }}</span>
      <button type="button" class="search-icon" aria-label="上一个" @click="next(-1)"><ChevronUp :size="15" /></button>
      <button type="button" class="search-icon" aria-label="下一个" @click="next(1)"><ChevronDown :size="15" /></button>
      <button type="button" class="search-icon" aria-label="关闭" @click="emit('close')"><X :size="15" /></button>
    </div>
    <div class="mt-2 flex items-center gap-2">
      <Replace :size="15" class="shrink-0 text-zinc-400" />
      <input
        v-model="replacement"
        class="h-8 min-w-0 flex-1 rounded-lg bg-zinc-50 px-2 text-xs outline-none focus:bg-zinc-100"
        placeholder="替换为"
        aria-label="替换为"
        @keydown.enter.prevent="replaceCurrent"
      />
      <button type="button" class="h-8 shrink-0 rounded-lg border border-zinc-200 px-2 text-[11px] text-zinc-600 disabled:opacity-40" :disabled="!matches.length" @click="replaceCurrent">替换</button>
      <button type="button" class="h-8 shrink-0 rounded-lg border border-zinc-200 px-2 text-[11px] text-zinc-600 disabled:opacity-40" :disabled="!matches.length" @click="replaceAll">全部</button>
    </div>
    <div class="mt-2 flex items-center justify-between">
      <label class="flex items-center gap-1.5 text-[11px] text-zinc-500">
        <input v-model="caseSensitive" type="checkbox" class="h-3.5 w-3.5 accent-zinc-900" /> 区分大小写
      </label>
      <span v-if="query && !matches.length" class="text-[11px] text-zinc-400">没有匹配内容</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Editor } from '@tiptap/core'
import { ChevronDown, ChevronUp, Replace, Search, X } from 'lucide-vue-next'

const props = defineProps<{ editor: Editor }>()
const emit = defineEmits<{ close: [] }>()

const query = ref('')
const replacement = ref('')
const caseSensitive = ref(false)
const version = ref(0)
const queryInput = ref<HTMLInputElement>()

const storage = computed(() => props.editor.storage.searchReplace)
const matches = computed(() => {
  void version.value
  return storage.value.matches
})
const activeIndex = computed(() => {
  void version.value
  return storage.value.activeIndex
})

function refresh(): void {
  const instance = props.editor
  storage.value.query = query.value
  storage.value.caseSensitive = caseSensitive.value
  instance.view.dispatch(instance.state.tr.setMeta('searchReplace', true))
  version.value += 1
}

function next(direction: 1 | -1): void {
  const list = matches.value
  if (!list.length) return
  storage.value.activeIndex = (activeIndex.value + direction + list.length) % list.length
  const match = list[storage.value.activeIndex]
  props.editor.chain().focus().setTextSelection({ from: match.from, to: match.to }).scrollIntoView().run()
  refresh()
}

function replaceCurrent(): void {
  const match = matches.value[activeIndex.value]
  if (!match) return
  props.editor.chain().focus().insertContentAt({ from: match.from, to: match.to }, replacement.value).run()
  refresh()
}

function replaceAll(): void {
  const list = [...matches.value]
  if (!list.length) return
  const instance = props.editor
  const tr = instance.state.tr
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const match = list[index]
    tr.insertText(replacement.value, match.from, match.to)
  }
  instance.view.dispatch(tr)
  refresh()
}

watch([query, caseSensitive], refresh)

onMounted(() => {
  refresh()
  void nextTick(() => queryInput.value?.focus())
})

onBeforeUnmount(() => {
  query.value = ''
  storage.value.query = ''
  storage.value.matches = []
  refresh()
})
</script>

<style scoped>
.search-icon {
  @apply flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 transition hover:bg-zinc-100;
}
</style>
