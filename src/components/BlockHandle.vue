<template>
  <div
    v-if="visible"
    class="absolute -left-12 z-20 hidden select-none items-center gap-0.5 md:flex"
    :style="{ top: `${top}px` }"
    contenteditable="false"
    @mouseenter="hovering = true"
    @mouseleave="onHandleLeave"
  >
    <button type="button" class="handle-button" aria-label="在下方添加块" title="在下方添加块" @mousedown.prevent @click="addBelow"><Plus :size="15" /></button>
    <div class="relative">
      <button type="button" class="handle-button cursor-grab" aria-label="块操作" title="块操作" @mousedown.prevent @click="showMenu = !showMenu"><GripVertical :size="15" /></button>
      <div v-if="showMenu" class="absolute left-0 top-8 w-40 rounded-xl border border-zinc-200 bg-white p-1 shadow-xl">
        <button type="button" class="handle-menu-item" @click="run(addBelow)"><Plus :size="14" /> 在下方添加块</button>
        <button type="button" class="handle-menu-item" :disabled="!canMoveUp" @click="run(() => move(-1))"><ArrowUp :size="14" /> 上移</button>
        <button type="button" class="handle-menu-item" :disabled="!canMoveDown" @click="run(() => move(1))"><ArrowDown :size="14" /> 下移</button>
        <button type="button" class="handle-menu-item" @click="run(duplicate)"><Copy :size="14" /> 复制块</button>
        <button type="button" class="handle-menu-item text-red-500" @click="run(remove)"><Trash2 :size="14" /> 删除块</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Editor } from '@tiptap/core'
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2 } from 'lucide-vue-next'

const props = defineProps<{ editor: Editor }>()

const visible = ref(false)
const hovering = ref(false)
const showMenu = ref(false)
const top = ref(0)
const currentPos = ref(0)
const blockCount = ref(0)
let wrapper: HTMLElement | null = null

const canMoveUp = computed(() => currentPos.value > 0)
const canMoveDown = computed(() => {
  const node = props.editor.state.doc.nodeAt(currentPos.value)
  return Boolean(node && currentPos.value + node.nodeSize < props.editor.state.doc.content.size)
})

function hide(): void {
  if (hovering.value || showMenu.value) return
  visible.value = false
}

function onMouseMove(event: MouseEvent): void {
  if (showMenu.value) return
  const view = props.editor.view
  const target = event.target as HTMLElement
  const children = Array.from(view.dom.children) as HTMLElement[]
  const index = children.findIndex((child) => child === target || child.contains(target))
  if (index < 0) {
    hide()
    return
  }
  let position = -1
  let cursor = 0
  props.editor.state.doc.forEach((_node, offset) => {
    if (cursor === index) position = offset
    cursor += 1
  })
  if (position < 0) return
  blockCount.value = cursor
  currentPos.value = position
  const rect = children[index].getBoundingClientRect()
  const parentRect = wrapper?.getBoundingClientRect()
  top.value = parentRect ? rect.top - parentRect.top : rect.top
  visible.value = true
}

function onHandleLeave(): void {
  hovering.value = false
  if (!showMenu.value) hide()
}

function closeMenu(): void {
  showMenu.value = false
  visible.value = false
}

function run(action: () => void): void {
  action()
  closeMenu()
}

function addBelow(): void {
  const instance = props.editor
  const node = instance.state.doc.nodeAt(currentPos.value)
  if (!node) return
  const end = currentPos.value + node.nodeSize
  instance.chain().focus().insertContentAt(end, { type: 'paragraph', content: [{ type: 'text', text: '/' }] }).run()
  instance.chain().focus().setTextSelection(end + 2).run()
}

function remove(): void {
  const instance = props.editor
  const node = instance.state.doc.nodeAt(currentPos.value)
  if (!node) return
  instance.chain().focus().deleteRange({ from: currentPos.value, to: currentPos.value + node.nodeSize }).run()
}

function duplicate(): void {
  const instance = props.editor
  const node = instance.state.doc.nodeAt(currentPos.value)
  if (!node) return
  instance.chain().focus().insertContentAt(currentPos.value + node.nodeSize, node.toJSON()).run()
}

function move(direction: 1 | -1): void {
  const instance = props.editor
  const doc = instance.state.doc
  const node = doc.nodeAt(currentPos.value)
  if (!node) return
  const size = node.nodeSize
  const json = node.toJSON()
  let insertAt = -1
  if (direction === -1) {
    let previous = -1
    doc.forEach((_child, offset) => {
      if (offset < currentPos.value) previous = offset
    })
    if (previous < 0) return
    insertAt = previous
  } else {
    const nextPos = currentPos.value + size
    const nextNode = doc.nodeAt(nextPos)
    if (!nextNode) return
    insertAt = currentPos.value + nextNode.nodeSize
  }
  instance.chain()
    .deleteRange({ from: currentPos.value, to: currentPos.value + size })
    .insertContentAt(insertAt, json)
    .run()
}

onMounted(() => {
  const dom = props.editor.view.dom as HTMLElement
  wrapper = dom.closest('.writer-editor') as HTMLElement | null
  dom.addEventListener('mousemove', onMouseMove)
  dom.addEventListener('mouseleave', hide)
})

onBeforeUnmount(() => {
  const dom = props.editor.view.dom as HTMLElement
  dom.removeEventListener('mousemove', onMouseMove)
  dom.removeEventListener('mouseleave', hide)
})
</script>

<style scoped>
.handle-button {
  @apply flex h-7 w-6 items-center justify-center rounded-md text-zinc-300 transition hover:bg-zinc-100 hover:text-zinc-600;
}

.handle-menu-item {
  @apply flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-30;
}
</style>
