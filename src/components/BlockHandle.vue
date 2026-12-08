<template>
  <div
    v-if="visible"
    ref="root"
    class="fixed z-30 hidden select-none items-center gap-0.5 md:flex"
    :style="{ left: `${left}px`, top: `${top}px` }"
    contenteditable="false"
    @mouseenter="onHandleEnter"
    @mouseleave="onHandleLeave"
  >
    <button type="button" class="handle-button" aria-label="在下方添加块" title="在下方添加块" @mousedown.prevent @click="addBelow"><Plus :size="15" /></button>
    <div class="relative">
      <button
        type="button"
        class="handle-button cursor-grab active:cursor-grabbing"
        aria-label="块操作（可拖动排序）"
        title="块操作：点击打开菜单，按住拖动可调整位置"
        @mousedown.prevent="onGripMouseDown"
        @click="onGripClick"
      ><GripVertical :size="15" /></button>
      <div
        v-if="showMenu"
        class="absolute left-0 top-8 w-40 rounded-xl border border-zinc-200 bg-white p-1 shadow-xl"
        @click.stop
      >
        <button type="button" class="handle-menu-item" @click="run(addBelow)"><Plus :size="14" /> 在下方添加块</button>
        <button type="button" class="handle-menu-item" :disabled="!canMoveUp" @click="run(() => move(-1))"><ArrowUp :size="14" /> 上移</button>
        <button type="button" class="handle-menu-item" :disabled="!canMoveDown" @click="run(() => move(1))"><ArrowDown :size="14" /> 下移</button>
        <button type="button" class="handle-menu-item" @click="run(duplicate)"><Copy :size="14" /> 复制块</button>
        <button type="button" class="handle-menu-item text-red-500" @click="run(remove)"><Trash2 :size="14" /> 删除块</button>
      </div>
    </div>
  </div>
  <!-- 拖动排序时的落点指示线 -->
  <div
    v-if="dropVisible"
    class="pointer-events-none fixed z-30 h-0.5 rounded-full bg-blue-500"
    :style="{ left: `${dropLeft}px`, top: `${dropTop}px`, width: `${dropWidth}px` }"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Editor } from '@tiptap/core'
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2 } from 'lucide-vue-next'

const props = defineProps<{ editor: Editor }>()

const root = ref<HTMLElement | null>(null)
const visible = ref(false)
const hovering = ref(false)
const showMenu = ref(false)
const left = ref(0)
const top = ref(0)
const currentPos = ref(0)
/** 拖动排序状态 */
const dragging = ref(false)
const dropVisible = ref(false)
const dropTop = ref(0)
const dropLeft = ref(0)
const dropWidth = ref(0)
let dragStartY = 0
let dragMoved = false
let justDragged = false
let dropIndex = 0

let host: HTMLElement | null = null
let hideTimer: ReturnType<typeof setTimeout> | null = null
let frame = 0
let pendingEvent: MouseEvent | null = null
const HIDE_DELAY_MS = 350
/** 手柄整体宽度（两个按钮 + 间隙 + 与正文的留白），用于贴到块左侧。 */
const HANDLE_OFFSET = 56

const canMoveUp = computed(() => currentPos.value > 0)
const canMoveDown = computed(() => {
  const node = props.editor.state.doc.nodeAt(currentPos.value)
  return Boolean(node && currentPos.value + node.nodeSize < props.editor.state.doc.content.size)
})

function clearHideTimer(): void {
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
}

function scheduleHide(): void {
  if (showMenu.value) return
  clearHideTimer()
  hideTimer = setTimeout(() => {
    if (!hovering.value && !showMenu.value) visible.value = false
  }, HIDE_DELAY_MS)
}

function hideNow(): void {
  clearHideTimer()
  if (!showMenu.value) visible.value = false
}

/**
 * 用「鼠标纵坐标落在哪个顶层块的矩形内」来定位，而不是依赖 event.target 的 DOM 归属：
 * 图片/视频/音频等 NodeView 内部结构复杂，target 可能落在子层。
 * 坐标统一用视口坐标（clientY / getBoundingClientRect），手柄用 position: fixed 渲染，
 * 不再依赖 offsetParent 的定位基准，从根本上避免「手柄比块高出一截」的偏移问题。
 */
function blockAtPoint(event: MouseEvent): { pos: number; rect: DOMRect } | null {
  const view = props.editor.view
  const children = Array.from(view.dom.children) as HTMLElement[]
  if (!children.length) return null
  const rects = children.map((child) => child.getBoundingClientRect())
  let index = rects.findIndex((rect) => event.clientY >= rect.top && event.clientY <= rect.bottom)
  // 落在块之间的空隙时，归到最近的那个块，避免手柄突然跳走。
  if (index < 0) {
    let nearest = -1
    let distance = Number.POSITIVE_INFINITY
    rects.forEach((rect, i) => {
      const d = Math.min(Math.abs(event.clientY - rect.top), Math.abs(event.clientY - rect.bottom))
      if (d < distance) {
        distance = d
        nearest = i
      }
    })
    if (nearest < 0 || distance > 24) return null
    index = nearest
  }
  let pos = -1
  let cursor = 0
  view.state.doc.forEach((_node, offset) => {
    if (cursor === index) pos = offset
    cursor += 1
  })
  return pos >= 0 ? { pos, rect: rects[index] } : null
}

function place(rect: DOMRect): void {
  left.value = Math.max(4, Math.round(rect.left - HANDLE_OFFSET))
  top.value = Math.round(rect.top)
}

function applyPointer(event: MouseEvent): void {
  clearHideTimer()
  const resolved = blockAtPoint(event)
  if (!resolved) {
    scheduleHide()
    return
  }
  currentPos.value = resolved.pos
  place(resolved.rect)
  visible.value = true
}

/** mousemove 触发非常频繁，统一收敛到一帧内只做一次布局计算。 */
/** 顶层块的位置与矩形，拖动排序时用于计算落点。 */
function topLevelBlocks(): { pos: number; rect: DOMRect }[] {
  const view = props.editor.view
  const children = Array.from(view.dom.children) as HTMLElement[]
  const positions: number[] = []
  view.state.doc.forEach((_node, offset) => positions.push(offset))
  return children.slice(0, positions.length).map((child, index) => ({
    pos: positions[index],
    rect: child.getBoundingClientRect(),
  }))
}

function onGripMouseDown(event: MouseEvent): void {
  if (event.button !== 0) return
  event.preventDefault()
  dragStartY = event.clientY
  dragMoved = false
  dragging.value = true
  document.addEventListener('mousemove', onDragMove)
  document.addEventListener('mouseup', onDragEnd)
}

function onDragMove(event: MouseEvent): void {
  if (!dragging.value) return
  if (!dragMoved && Math.abs(event.clientY - dragStartY) < 4) return
  dragMoved = true
  const blocks = topLevelBlocks()
  if (!blocks.length) return
  let index = blocks.length
  for (let i = 0; i < blocks.length; i += 1) {
    if (event.clientY < blocks[i].rect.top + blocks[i].rect.height / 2) {
      index = i
      break
    }
  }
  dropIndex = index
  const boundary = index < blocks.length ? blocks[index].rect.top : blocks[blocks.length - 1].rect.bottom
  dropTop.value = Math.round(boundary - 1)
  dropLeft.value = Math.round(blocks[0].rect.left)
  dropWidth.value = Math.round(blocks[0].rect.width)
  dropVisible.value = true
}

function onDragEnd(): void {
  document.removeEventListener('mousemove', onDragMove)
  document.removeEventListener('mouseup', onDragEnd)
  dragging.value = false
  dropVisible.value = false
  if (!dragMoved) return
  dragMoved = false
  // click 事件会紧跟 mouseup 触发，这里标记一下避免误开菜单。
  justDragged = true
  window.setTimeout(() => { justDragged = false }, 0)
  moveTo(dropIndex)
}

/** 把当前块移动到第 index 个块之前（index 等于块数量时移到末尾）。 */
function moveTo(index: number): void {
  const instance = props.editor
  const doc = instance.state.doc
  const node = doc.nodeAt(currentPos.value)
  if (!node) return
  const from = currentPos.value
  const positions: number[] = []
  doc.forEach((_child, offset) => positions.push(offset))
  const originalIndex = positions.indexOf(from)
  if (originalIndex < 0) return
  let target = index >= positions.length ? doc.content.size : positions[Math.max(0, index)]
  const size = node.nodeSize
  if (target > from) target -= size
  if (target === from) return
  instance.chain().deleteRange({ from, to: from + size }).insertContentAt(target, node.toJSON()).run()
  currentPos.value = target
  hideNow()
}

function onGripClick(): void {
  if (justDragged) return
  showMenu.value = !showMenu.value
}

function onMouseMove(event: MouseEvent): void {
  if (showMenu.value || dragging.value) return
  const target = event.target as HTMLElement | null
  // 鼠标在手柄自身（含菜单）上时不刷新位置、不隐藏。
  if (target && root.value?.contains(target)) return
  pendingEvent = event
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const pending = pendingEvent
    pendingEvent = null
    if (pending) applyPointer(pending)
  })
}

function onHandleEnter(): void {
  hovering.value = true
  clearHideTimer()
}

function onHandleLeave(): void {
  hovering.value = false
  scheduleHide()
}

function onDocClick(event: MouseEvent): void {
  if (!showMenu.value) return
  if (root.value?.contains(event.target as Node)) return
  closeMenu()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && showMenu.value) closeMenu()
}

function closeMenu(): void {
  showMenu.value = false
  hideNow()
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
  host = (dom.closest('.writer-editor') as HTMLElement | null) ?? dom
  // 监听整个 .writer-editor（包含内容区与手柄），从块移动到手柄时不会触发 mouseleave。
  host.addEventListener('mousemove', onMouseMove)
  host.addEventListener('mouseleave', scheduleHide)
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
  // 任意滚动容器滚动后旧坐标失效，直接隐藏，避免手柄停在错误位置。
  document.addEventListener('scroll', hideNow, { capture: true, passive: true })
  // 内容变化后块坐标同样会变。
  props.editor.on('update', hideNow)
})

onBeforeUnmount(() => {
  clearHideTimer()
  if (frame) cancelAnimationFrame(frame)
  document.removeEventListener('mousemove', onDragMove)
  document.removeEventListener('mouseup', onDragEnd)
  host?.removeEventListener('mousemove', onMouseMove)
  host?.removeEventListener('mouseleave', scheduleHide)
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('scroll', hideNow, { capture: true })
  props.editor.off('update', hideNow)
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
