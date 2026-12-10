<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    teleport="body"
    :style="{ height: '82%' }"
    @update:show="(value: boolean) => emit('update:show', value)"
  >
    <div class="flex h-full flex-col">
      <header class="flex shrink-0 items-start justify-between gap-4 border-b border-zinc-100 px-5 py-4">
        <div>
          <h3 class="text-sm font-semibold text-zinc-900">对比同步</h3>
          <p class="mt-1 text-[11px] leading-5 text-zinc-400">对比本地草稿与 Halo 文章，选择要保留的版本；另一版本会被覆盖。</p>
        </div>
        <button type="button" class="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700" title="关闭" @click="emit('update:show', false)">
          <X :size="18" />
        </button>
      </header>

      <div class="grid min-h-0 flex-1 gap-3 overflow-hidden p-4 md:grid-cols-2">
        <section class="flex min-h-0 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <header class="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-100 bg-zinc-50 px-3 py-2">
            <span class="text-xs font-medium text-zinc-700">本地版本</span>
            <span class="text-[11px] text-zinc-400">{{ formatDate(localUpdatedAt) }}</span>
          </header>
          <div class="min-h-0 flex-1 overflow-y-auto px-3 py-2">
            <p class="mb-2 text-sm font-medium text-zinc-900">{{ localTitle || '无标题文章' }}</p>
            <p v-if="!localLines.length" class="py-6 text-center text-xs text-zinc-400">（空）</p>
            <p
              v-for="(line, index) in localLines"
              :key="`local-${index}`"
              class="compare-line"
              :class="{ 'compare-line-local': !remoteLineSet.has(line) }"
            >{{ line }}</p>
          </div>
        </section>

        <section class="flex min-h-0 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <header class="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-100 bg-zinc-50 px-3 py-2">
            <span class="text-xs font-medium text-zinc-700">Halo 版本</span>
            <span class="text-[11px] text-zinc-400">{{ formatDate(remoteUpdatedAt) }}</span>
          </header>
          <div class="min-h-0 flex-1 overflow-y-auto px-3 py-2">
            <p class="mb-2 text-sm font-medium text-zinc-900">{{ remoteTitle || '无标题文章' }}</p>
            <p v-if="!remoteLines.length" class="py-6 text-center text-xs text-zinc-400">（空）</p>
            <p
              v-for="(line, index) in remoteLines"
              :key="`remote-${index}`"
              class="compare-line"
              :class="{ 'compare-line-remote': !localLineSet.has(line) }"
            >{{ line }}</p>
          </div>
        </section>
      </div>

      <footer class="flex shrink-0 gap-2 border-t border-zinc-100 px-4 py-3">
        <button type="button" class="secondary-action flex-1" @click="emit('keep-local')">保留本地版本</button>
        <button type="button" class="primary-action flex-1" @click="emit('keep-remote')">保留 Halo 版本</button>
      </footer>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { X } from 'lucide-vue-next'
import { formatDate } from '../lib/utils'

const props = defineProps<{
  show: boolean
  localTitle: string
  localHtml: string
  localUpdatedAt: number
  remoteTitle: string
  remoteHtml: string
  remoteUpdatedAt: number
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  'keep-local': []
  'keep-remote': []
}>()

/** 把 HTML 转成按块拆分的纯文本行，用于并排对比。 */
function htmlToLines(html: string): string[] {
  if (!html) return []
  let text = ''
  if (typeof document !== 'undefined') {
    const container = document.createElement('div')
    container.innerHTML = html.replace(/<\/(p|h[1-6]|li|blockquote|pre|div|tr|table)>/gi, '\n')
    text = container.textContent ?? ''
  } else {
    text = html.replace(/<[^>]+>/g, '\n')
  }
  return text
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

const localLines = computed(() => htmlToLines(props.localHtml))
const remoteLines = computed(() => htmlToLines(props.remoteHtml))
const localLineSet = computed(() => new Set(localLines.value))
const remoteLineSet = computed(() => new Set(remoteLines.value))
</script>

<style scoped>
.compare-line { @apply rounded px-2 py-1 text-xs leading-6 text-zinc-600; }
.compare-line-local { @apply bg-amber-50 text-amber-800; }
.compare-line-remote { @apply bg-emerald-50 text-emerald-800; }
.primary-action { @apply flex h-10 items-center justify-center rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white transition hover:bg-zinc-700; }
.secondary-action { @apply flex h-10 items-center justify-center rounded-xl border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50; }
</style>
