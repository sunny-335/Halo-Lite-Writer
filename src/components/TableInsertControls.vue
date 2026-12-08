<template>
  <div
    v-if="visible"
    ref="root"
    class="fixed z-30 hidden select-none md:block"
    :style="{ left: `${left}px`, top: `${top}px` }"
    contenteditable="false"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
  >
    <button
      type="button"
      class="table-add"
      :aria-label="mode === 'column' ? '在右侧添加一列' : '在下方添加一行'"
      :title="mode === 'column' ? '添加一列' : '添加一行'"
      @mousedown.prevent
      @click="apply"
    >
      <Plus :size="14" stroke-width="2.2" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { Editor } from '@tiptap/core'
import { Plus } from 'lucide-vue-next'

const props = defineProps<{ editor: Editor }>()

const root = ref<HTMLElement | null>(null)
const visible = ref(false)
const hovering = ref(false)
const mode = ref<'column' | 'row'>('column')
const left = ref(0)
const top = ref(0)

/** 鼠标在表格外边框上时，用它内部的坐标定位到具体单元格。 */
let anchor = { x: 0, y: 0 }
let tables: HTMLElement[] = []
let frame = 0
let pending: MouseEvent | null = null
let hideTimer: ReturnType<typeof setTimeout> | null = null
const EDGE = 26

function refreshTables(): void {
  tables = Array.from(props.editor.view.dom.querySelectorAll('table')) as HTMLElement[]
}

function scheduleHide(): void {
  if (hideTimer) return
  hideTimer = setTimeout(() => {
    hideTimer = null
    if (!hovering.value) visible.value = false
  }, 240)
}

function show(mode_: 'column' | 'row', nextLeft: number, nextTop: number): void {
  mode.value = mode_
  left.value = Math.round(nextLeft)
  top.value = Math.round(nextTop)
  visible.value = true
}

/** 命中「表格右侧外边框」或「表格下方外边框」时显示 + 号。 */
function evaluate(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (target && root.value?.contains(target)) return
  for (const table of tables) {
    const rect = table.getBoundingClientRect()
    if (!rect.width || !rect.height) continue
    const inRowBand = event.clientY >= rect.top && event.clientY <= rect.bottom
    const inColumnBand = event.clientX >= rect.left && event.clientX <= rect.right
    if (inRowBand && event.clientX > rect.right + 1 && event.clientX <= rect.right + EDGE) {
      anchor = { x: rect.right - 8, y: Math.min(Math.max(event.clientY, rect.top + 8), rect.bottom - 8) }
      show('column', rect.right + 6, Math.min(Math.max(event.clientY - 12, rect.top), rect.bottom - 24))
      return
    }
    if (inColumnBand && event.clientY > rect.bottom + 1 && event.clientY <= rect.bottom + EDGE) {
      anchor = { x: Math.min(Math.max(event.clientX, rect.left + 8), rect.right - 8), y: rect.bottom - 8 }
      show('row', Math.min(Math.max(event.clientX - 12, rect.left), rect.right - 24), rect.bottom + 6)
      return
    }
  }
  scheduleHide()
}

/** mousemove 触发频繁，收敛到每帧只做一次矩形计算。 */
function onMouseMove(event: MouseEvent): void {
  pending = event
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const current = pending
    pending = null
    if (current) evaluate(current)
  })
}

function apply(): void {
  const coords = props.editor.view.posAtCoords({ left: anchor.x, top: anchor.y })
  visible.value = false
  if (!coords) return
  const chain = props.editor.chain().focus().setTextSelection(coords.pos)
  if (mode.value === 'column') chain.addColumnAfter().run()
  else chain.addRowAfter().run()
}

function hideNow(): void {
  visible.value = false
}

onMounted(() => {
  refreshTables()
  document.addEventListener('mousemove', onMouseMove)
  document.addEventListener('scroll', hideNow, { capture: true, passive: true })
  props.editor.on('update', refreshTables)
  props.editor.on('update', hideNow)
})

onBeforeUnmount(() => {
  if (frame) cancelAnimationFrame(frame)
  if (hideTimer) clearTimeout(hideTimer)
  document.removeEventListener('mousemove', onMouseMove)
  document.removeEventListener('scroll', hideNow, { capture: true })
  props.editor.off('update', refreshTables)
  props.editor.off('update', hideNow)
})
</script>

<style scoped>
.table-add {
  @apply flex h-6 w-6 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 shadow-sm transition hover:border-zinc-400 hover:bg-zinc-900 hover:text-white;
}
</style>
