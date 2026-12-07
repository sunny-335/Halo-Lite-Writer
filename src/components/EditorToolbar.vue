<template>
  <div class="relative shrink-0 border-t border-zinc-200/80 bg-white/95 pb-2 backdrop-blur-xl">
    <div v-if="uploading" class="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-zinc-100" role="progressbar" :aria-valuenow="uploadProgress" aria-valuemin="0" aria-valuemax="100">
      <div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${uploadProgress}%` }" />
    </div>
    <div v-if="uploading" class="absolute -top-9 right-3 flex h-8 items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 text-xs text-zinc-600 shadow-sm">
      <van-loading size="14" /> 正在上传 {{ uploadProgress }}%
    </div>

    <div class="no-scrollbar mx-auto flex h-[60px] max-w-3xl items-center gap-0 overflow-x-auto px-2 sm:gap-1">
      <button type="button" class="toolbar-button min-w-[52px] gap-0.5" :class="{ 'toolbar-active': state.heading > 0 }" aria-label="选择标题级别" title="标题" @mousedown.prevent @click="showHeadings = true">
        <Heading :size="20" stroke-width="1.9" />
        <span class="text-[9px] font-semibold">{{ state.heading ? `H${state.heading}` : '正文' }}</span>
      </button>
      <template v-for="button in buttons" :key="button.command">
        <span v-if="button.divider" class="toolbar-divider" />
        <button
          type="button"
          class="toolbar-button"
          :class="{ 'toolbar-active': button.active }"
          :aria-label="button.label"
          :aria-pressed="button.active"
          :title="button.label"
          :disabled="(uploading && (button.command === 'image' || button.command === 'attachment')) || (button.command === 'undo' && !state.canUndo) || (button.command === 'redo' && !state.canRedo)"
          @mousedown.prevent
          @click="onCommand(button.command)"
        >
          <component :is="button.icon" :size="20" :stroke-width="button.active ? 2.2 : 1.8" />
        </button>
      </template>
    </div>

    <van-action-sheet v-model:show="showHeadings" :actions="headingActions" cancel-text="取消" close-on-click-action title="标题级别" teleport="body" @select="onHeadingSelect" />
    <van-action-sheet v-model:show="showTableActions" :actions="tableActions" cancel-text="取消" close-on-click-action title="表格操作" teleport="body" @select="onTableAction" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import type { ActionSheetAction } from 'vant'
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Code, Heading, Highlighter, ImagePlus,
  Italic, Link2, List, ListChecks, ListOrdered, Minus, Paperclip, Redo2, RemoveFormatting,
  SquareCode, Strikethrough, Table2, TextQuote, Underline, Undo2,
} from 'lucide-vue-next'
import type { EditorCommand, EditorToolbarState } from '../types'

type WriterAction = ActionSheetAction & { value: string | number }
type ToolbarButton = { command: EditorCommand; label: string; icon: Component; active: boolean; divider?: boolean }

const props = defineProps<{
  state: EditorToolbarState
  uploading: boolean
  uploadProgress: number
}>()

const emit = defineEmits<{
  heading: [level: number]
  command: [command: EditorCommand]
}>()

const showHeadings = ref(false)
const showTableActions = ref(false)

const buttons = computed<ToolbarButton[]>(() => [
  { command: 'bold', label: '加粗', icon: Bold, active: props.state.bold },
  { command: 'italic', label: '倾斜', icon: Italic, active: props.state.italic },
  { command: 'strike', label: '删除线', icon: Strikethrough, active: props.state.strike },
  { command: 'underline', label: '下划线', icon: Underline, active: props.state.underline },
  { command: 'highlight', label: '高亮', icon: Highlighter, active: props.state.highlight },
  { command: 'inlineCode', label: '行内代码', icon: Code, active: props.state.inlineCode },
  { command: 'link', label: '链接', icon: Link2, active: props.state.link },
  { command: 'bulletList', label: '无序列表', icon: List, active: props.state.bulletList, divider: true },
  { command: 'orderedList', label: '有序列表', icon: ListOrdered, active: props.state.orderedList },
  { command: 'taskList', label: '任务列表', icon: ListChecks, active: props.state.taskList },
  { command: 'quote', label: '引用块', icon: TextQuote, active: props.state.quote },
  { command: 'codeBlock', label: '代码块', icon: SquareCode, active: props.state.codeBlock },
  { command: 'alignLeft', label: '左对齐', icon: AlignLeft, active: props.state.alignLeft, divider: true },
  { command: 'alignCenter', label: '居中对齐', icon: AlignCenter, active: props.state.alignCenter },
  { command: 'alignRight', label: '右对齐', icon: AlignRight, active: props.state.alignRight },
  { command: 'image', label: '插入图片块', icon: ImagePlus, active: false, divider: true },
  { command: 'attachment', label: '上传附件', icon: Paperclip, active: false },
  { command: 'table', label: props.state.table ? '表格操作' : '插入表格', icon: Table2, active: props.state.table },
  { command: 'horizontalRule', label: '分割线', icon: Minus, active: false },
  { command: 'clear', label: '清除格式', icon: RemoveFormatting, active: false },
  { command: 'undo', label: '撤回', icon: Undo2, active: false, divider: true },
  { command: 'redo', label: '重做', icon: Redo2, active: false },
])

const headingActions = computed<WriterAction[]>(() => [
  { name: '正文', value: 0, className: props.state.heading === 0 ? 'is-active' : '' },
  ...Array.from({ length: 6 }, (_, index) => ({
    name: `H${index + 1} · ${['一级', '二级', '三级', '四级', '五级', '六级'][index]}标题`,
    value: index + 1,
    className: props.state.heading === index + 1 ? 'is-active' : '',
  })),
])

const tableActions: WriterAction[] = [
  { name: '在上方插入行', value: 'addRowBefore' },
  { name: '在下方插入行', value: 'addRowAfter' },
  { name: '删除当前行', value: 'deleteRow' },
  { name: '在左侧插入列', value: 'addColumnBefore' },
  { name: '在右侧插入列', value: 'addColumnAfter' },
  { name: '删除当前列', value: 'deleteColumn' },
  { name: '删除表格', value: 'deleteTable', color: '#dc2626' },
]

function onCommand(command: EditorCommand): void {
  if (command === 'table' && props.state.table) {
    showTableActions.value = true
    return
  }
  emit('command', command)
}

function onHeadingSelect(action: ActionSheetAction): void {
  emit('heading', Number((action as WriterAction).value))
}

function onTableAction(action: ActionSheetAction): void {
  emit('command', (action as WriterAction).value as EditorCommand)
}
</script>

<style scoped>
.toolbar-button {
  @apply flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30;
}

.toolbar-active {
  @apply bg-zinc-900 text-white shadow-sm hover:bg-zinc-800 hover:text-white;
}

.toolbar-divider {
  @apply mx-0.5 hidden h-5 w-px shrink-0 bg-zinc-200 sm:block;
}
</style>
