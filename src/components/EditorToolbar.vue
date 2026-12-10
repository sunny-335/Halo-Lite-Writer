<template>
  <div class="relative shrink-0 border-t border-zinc-200/80 bg-white/95 pb-1 backdrop-blur-xl">
    <div v-if="uploading" class="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-zinc-100" role="progressbar" :aria-valuenow="uploadProgress" aria-valuemin="0" aria-valuemax="100">
      <div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${uploadProgress}%` }" />
    </div>
    <div v-if="uploading" class="absolute -top-9 right-3 flex h-8 items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 text-xs text-zinc-600 shadow-sm">
      <van-loading size="14" /> 正在上传 {{ uploadProgress }}%
    </div>

    <!-- 光标在表格内时，在普通工具栏上方追加一行表格专属操作，正文格式仍可继续使用 -->
    <div v-if="state.table" class="no-scrollbar mx-auto flex h-11 max-w-[1080px] items-center gap-1 overflow-x-auto border-b border-zinc-100 px-2 md:h-auto md:flex-wrap md:px-8 md:py-1">
      <span class="mr-1 flex shrink-0 items-center gap-1.5 pl-1 text-[11px] font-medium text-zinc-500"><Table2 :size="15" /> 表格</span>
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'addRowBefore')"><ArrowUpToLine :size="15" /> 上方行</button>
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'addRowAfter')"><ArrowDownToLine :size="15" /> 下方行</button>
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'addColumnBefore')"><ArrowLeftToLine :size="15" /> 左侧列</button>
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'addColumnAfter')"><ArrowRightToLine :size="15" /> 右侧列</button>
      <span class="toolbar-divider" />
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'deleteRow')"><Trash2 :size="15" /> 删行</button>
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'deleteColumn')"><Trash2 :size="15" /> 删列</button>
      <span class="toolbar-divider" />
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'mergeCells')"><Merge :size="15" /> 合并</button>
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'splitCell')"><Split :size="15" /> 拆分</button>
      <button type="button" class="table-tool" @mousedown.prevent @click="emit('command', 'toggleHeaderRow')"><Rows3 :size="15" /> 表头</button>
      <button type="button" class="table-tool text-red-500" @mousedown.prevent @click="emit('command', 'deleteTable')"><Trash2 :size="15" /> 删除表格</button>
    </div>

    <div class="no-scrollbar mx-auto flex h-[52px] max-w-[1080px] items-center gap-0 overflow-x-auto px-2 md:h-auto md:flex-wrap md:overflow-visible md:px-8 md:py-1">
      <button type="button" class="toolbar-button" aria-label="撤回" title="撤回" :disabled="!state.canUndo" @mousedown.prevent @click="emit('command', 'undo')"><Undo2 :size="19" /></button>
      <button type="button" class="toolbar-button" aria-label="重做" title="重做" :disabled="!state.canRedo" @mousedown.prevent @click="emit('command', 'redo')"><Redo2 :size="19" /></button>
      <span class="toolbar-divider" />

      <button type="button" class="toolbar-button toolbar-menu" :class="{ 'toolbar-active': state.heading > 0 }" aria-label="选择标题级别" title="标题" @mousedown.prevent @click="showHeadings = true">
        <Heading :size="19" stroke-width="1.9" />
        <span class="text-[10px] font-semibold">{{ state.heading ? `H${state.heading}` : '正文' }}</span>
        <ChevronDown :size="11" class="text-zinc-400" />
      </button>
      <span class="toolbar-divider" />

      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.bold }" aria-label="加粗" :aria-pressed="state.bold" title="加粗" @mousedown.prevent @click="emit('command', 'bold')"><Bold :size="19" stroke-width="2.1" /></button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.italic }" aria-label="倾斜" :aria-pressed="state.italic" title="倾斜" @mousedown.prevent @click="emit('command', 'italic')"><Italic :size="19" stroke-width="2.1" /></button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.underline }" aria-label="下划线" :aria-pressed="state.underline" title="下划线" @mousedown.prevent @click="emit('command', 'underline')"><Underline :size="19" stroke-width="2.1" /></button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.strike }" aria-label="删除线" :aria-pressed="state.strike" title="删除线" @mousedown.prevent @click="emit('command', 'strike')"><Strikethrough :size="19" stroke-width="2.1" /></button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.highlight }" aria-label="高亮颜色" title="高亮颜色" @mousedown.prevent @click="showHighlights = true"><Highlighter :size="19" /></button>
      <span class="toolbar-divider" />

      <button type="button" class="toolbar-button" aria-label="字体颜色" title="字体颜色" @mousedown.prevent @click="showColors = true">
        <Palette :size="19" />
        <span class="mt-0.5 h-1 w-4 rounded-full" :style="{ backgroundColor: state.color || '#18181b' }" />
      </button>
      <button type="button" class="toolbar-button toolbar-menu" aria-label="字体大小" title="字体大小" @mousedown.prevent @click="showFontSizes = true">
        <Type :size="18" />
        <ChevronDown :size="11" class="text-zinc-400" />
      </button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.superscript }" aria-label="上标" :aria-pressed="state.superscript" title="上标" @mousedown.prevent @click="emit('command', 'superscript')"><Superscript :size="19" /></button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.subscript }" aria-label="下标" :aria-pressed="state.subscript" title="下标" @mousedown.prevent @click="emit('command', 'subscript')"><Subscript :size="19" /></button>
      <button type="button" class="toolbar-button toolbar-menu" aria-label="行高" title="行高" @mousedown.prevent @click="showLineHeights = true">
        <Rows3 :size="18" />
        <ChevronDown :size="11" class="text-zinc-400" />
      </button>
      <span class="toolbar-divider" />

      <button type="button" class="toolbar-button" aria-label="查找替换" title="查找替换（Ctrl+F）" @mousedown.prevent @click="emit('command', 'search')"><Search :size="19" /></button>
      <button type="button" class="toolbar-button" aria-label="清除格式" title="清除格式" @mousedown.prevent @click="emit('command', 'clear')"><RemoveFormatting :size="19" /></button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.formatPainter }" aria-label="格式刷" :aria-pressed="state.formatPainter" title="格式刷：复制当前格式后选中目标文字" @mousedown.prevent @click="emit('command', 'formatPainter')"><Paintbrush :size="19" /></button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.link }" aria-label="链接" :aria-pressed="state.link" title="链接" @mousedown.prevent @click="emit('command', 'link')"><Link2 :size="19" /></button>
      <span class="toolbar-divider" />

      <button type="button" class="toolbar-button toolbar-menu" :class="{ 'toolbar-active': state.bulletList || state.orderedList || state.taskList }" aria-label="列表" title="列表" @mousedown.prevent @click="showLists = true">
        <List :size="19" />
        <ChevronDown :size="11" class="text-zinc-400" />
      </button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.quote }" aria-label="引用块" :aria-pressed="state.quote" title="引用块" @mousedown.prevent @click="emit('command', 'quote')"><TextQuote :size="19" /></button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.codeBlock }" aria-label="代码块" :aria-pressed="state.codeBlock" title="代码块" @mousedown.prevent @click="emit('command', 'codeBlock')"><SquareCode :size="19" /></button>
      <select
        v-if="state.codeBlock"
        :value="state.codeLanguage"
        class="code-language-select"
        aria-label="代码语言"
        @change="emit('code-language', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="language in CODE_LANGUAGES" :key="language.value" :value="language.value">{{ language.label }}</option>
      </select>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.inlineCode }" aria-label="行内代码" :aria-pressed="state.inlineCode" title="行内代码" @mousedown.prevent @click="emit('command', 'inlineCode')"><Code :size="18" /></button>
      <button type="button" class="toolbar-button toolbar-menu" aria-label="对齐方式" title="对齐方式" @mousedown.prevent @click="showAlignments = true">
        <component :is="alignmentIcon" :size="19" />
        <ChevronDown :size="11" class="text-zinc-400" />
      </button>
      <span class="toolbar-divider" />

      <button type="button" class="toolbar-button" aria-label="插入图片" title="插入图片块" :disabled="uploading" @mousedown.prevent @click="emit('command', 'image')"><ImagePlus :size="19" /></button>
      <button type="button" class="toolbar-button toolbar-menu" aria-label="插入媒体" title="音频、视频、图片集与嵌入网页" :disabled="uploading" @mousedown.prevent @click="showMedia = true">
        <Clapperboard :size="19" />
        <ChevronDown :size="11" class="text-zinc-400" />
      </button>
      <button type="button" class="toolbar-button" :class="{ 'toolbar-active': state.table }" :aria-label="state.table ? '表格操作' : '插入表格'" :title="state.table ? '表格操作' : '插入表格'" @mousedown.prevent @click="onTable"><Table2 :size="19" /></button>
      <button type="button" class="toolbar-button" aria-label="分割线" title="分割线" @mousedown.prevent @click="emit('command', 'horizontalRule')"><Minus :size="19" /></button>
    </div>

    <van-action-sheet v-model:show="showHeadings" :actions="headingActions" cancel-text="取消" close-on-click-action title="标题级别" teleport="body" @select="onHeadingSelect" />
    <van-action-sheet v-model:show="showLists" :actions="listActions" cancel-text="取消" close-on-click-action title="列表" teleport="body" @select="onListSelect" />
    <van-action-sheet v-model:show="showAlignments" :actions="alignmentActions" cancel-text="取消" close-on-click-action title="对齐方式" teleport="body" @select="onAlignmentSelect" />
    <van-action-sheet v-model:show="showFontSizes" :actions="fontSizeActions" cancel-text="取消" close-on-click-action title="字体大小" teleport="body" @select="onFontSizeSelect" />
    <van-action-sheet v-model:show="showLineHeights" :actions="lineHeightActions" cancel-text="取消" close-on-click-action title="行高" teleport="body" @select="onLineHeightSelect" />
    <van-action-sheet v-model:show="showMedia" :actions="mediaActions" cancel-text="取消" close-on-click-action title="插入内容" teleport="body" @select="onMediaSelect" />
    <van-action-sheet v-model:show="showTableActions" :actions="tableActions" cancel-text="取消" close-on-click-action title="表格操作" teleport="body" @select="onTableAction" />

    <van-popup v-model:show="showColors" position="bottom" round teleport="body">
      <div class="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <h2 class="mb-4 text-base font-semibold">字体颜色</h2>
        <ColorPalette :model-value="state.color" @select="chooseColor" />
      </div>
    </van-popup>

    <van-popup v-model:show="showHighlights" position="bottom" round teleport="body">
      <div class="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <h2 class="mb-4 text-base font-semibold">高亮颜色</h2>
        <ColorPalette mode="highlight" @select="chooseHighlight" />
      </div>
    </van-popup>

    <van-popup v-model:show="showTableInsert" position="bottom" round teleport="body">
      <div class="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <h2 class="mb-4 text-base font-semibold">插入表格</h2>
        <div class="grid grid-cols-2 gap-3">
          <label class="text-xs text-zinc-500">行数（1-20）
            <input v-model.number="tableRows" type="number" min="1" max="20" class="mt-1 h-10 w-full rounded-lg border border-zinc-200 px-3 text-sm outline-none focus:border-zinc-400" />
          </label>
          <label class="text-xs text-zinc-500">列数（1-10）
            <input v-model.number="tableCols" type="number" min="1" max="10" class="mt-1 h-10 w-full rounded-lg border border-zinc-200 px-3 text-sm outline-none focus:border-zinc-400" />
          </label>
        </div>
        <label class="mt-3 flex items-center gap-2 text-sm text-zinc-600">
          <input v-model="tableHeader" type="checkbox" class="h-4 w-4 accent-zinc-900" /> 包含表头行
        </label>
        <div class="mt-3 flex flex-wrap gap-1.5">
          <button v-for="preset in ['2x2', '3x3', '4x4', '5x3']" :key="preset" type="button" class="h-8 rounded-lg border border-zinc-200 px-3 text-xs text-zinc-500 hover:bg-zinc-50" @click="applyTablePreset(preset)">{{ preset }}</button>
        </div>
        <button type="button" class="mt-4 h-11 w-full rounded-xl bg-zinc-900 text-sm font-medium text-white" @click="insertTable">插入表格</button>
      </div>
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import type { ActionSheetAction } from 'vant'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine,
  ArrowUpToLine, Bold, ChevronDown, Clapperboard, Code, Heading, Highlighter, ImagePlus, Italic,
  Link2, List, Merge, Minus, Paintbrush, Palette, Redo2, RemoveFormatting, Rows3, Search, Split,
  SquareCode, Strikethrough, Subscript, Superscript, Table2, TextQuote, Trash2, Type, Underline, Undo2,
} from 'lucide-vue-next'
import ColorPalette from './ColorPalette.vue'
import { CODE_LANGUAGES } from '../editor/codeBlock'
import type { EditorCommand, EditorToolbarState } from '../types'

type WriterAction = ActionSheetAction & { value: string | number }

const props = defineProps<{
  state: EditorToolbarState
  uploading: boolean
  uploadProgress: number
}>()

const emit = defineEmits<{
  heading: [level: number]
  command: [command: EditorCommand]
  'font-size': [size: string]
  'line-height': [value: string]
  color: [value: string]
  'highlight-color': [value: string]
  'table-insert': [options: { rows: number; cols: number; header: boolean }]
  'code-language': [language: string]
}>()

const showHeadings = ref(false)
const showLists = ref(false)
const showAlignments = ref(false)
const showFontSizes = ref(false)
const showLineHeights = ref(false)
const showMedia = ref(false)
const showTableActions = ref(false)
const showColors = ref(false)
const showHighlights = ref(false)
const showTableInsert = ref(false)
const tableRows = ref(3)
const tableCols = ref(3)
const tableHeader = ref(true)

const fontSizes = ['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px']
const lineHeights = ['1', '1.15', '1.5', '1.75', '2', '2.5']

const alignmentIcon = computed<Component>(() => {
  if (props.state.alignCenter) return AlignCenter
  if (props.state.alignRight) return AlignRight
  if (props.state.alignJustify) return AlignJustify
  return AlignLeft
})

const headingActions = computed<WriterAction[]>(() => [
  { name: '正文', value: 0, className: props.state.heading === 0 ? 'is-active' : '' },
  ...Array.from({ length: 6 }, (_, index) => ({
    name: `H${index + 1} · ${['一级', '二级', '三级', '四级', '五级', '六级'][index]}标题`,
    value: index + 1,
    className: props.state.heading === index + 1 ? 'is-active' : '',
  })),
])

const listActions = computed<WriterAction[]>(() => [
  { name: '无序列表', value: 'bulletList', className: props.state.bulletList ? 'is-active' : '' },
  { name: '有序列表', value: 'orderedList', className: props.state.orderedList ? 'is-active' : '' },
  { name: '任务列表', value: 'taskList', className: props.state.taskList ? 'is-active' : '' },
])

const alignmentActions = computed<WriterAction[]>(() => [
  { name: '左对齐', value: 'alignLeft', className: props.state.alignLeft ? 'is-active' : '' },
  { name: '居中对齐', value: 'alignCenter', className: props.state.alignCenter ? 'is-active' : '' },
  { name: '右对齐', value: 'alignRight', className: props.state.alignRight ? 'is-active' : '' },
  { name: '两端对齐', value: 'alignJustify', className: props.state.alignJustify ? 'is-active' : '' },
])

const fontSizeActions = computed<WriterAction[]>(() => [
  ...fontSizes.map((size) => ({ name: size, value: size, className: props.state.fontSize === size ? 'is-active' : '' })),
  { name: '默认字号', value: '' },
])

const lineHeightActions = computed<WriterAction[]>(() => [
  ...lineHeights.map((value) => ({ name: value, value, className: props.state.lineHeight === value ? 'is-active' : '' })),
  { name: '默认行高', value: '' },
])

const mediaActions: WriterAction[] = [
  { name: '音频', value: 'audio' },
  { name: '视频', value: 'video' },
  { name: '图片集', value: 'gallery' },
  { name: '嵌入网页', value: 'embed' },
  { name: '上传附件', value: 'attachment' },
]

const tableActions: WriterAction[] = [
  { name: '在上方插入行', value: 'addRowBefore' },
  { name: '在下方插入行', value: 'addRowAfter' },
  { name: '删除当前行', value: 'deleteRow' },
  { name: '在左侧插入列', value: 'addColumnBefore' },
  { name: '在右侧插入列', value: 'addColumnAfter' },
  { name: '删除当前列', value: 'deleteColumn' },
  { name: '合并单元格', value: 'mergeCells' },
  { name: '拆分单元格', value: 'splitCell' },
  { name: '切换表头行', value: 'toggleHeaderRow' },
  { name: '切换表头列', value: 'toggleHeaderColumn' },
  { name: '删除表格', value: 'deleteTable', color: '#dc2626' },
]

function onHeadingSelect(action: ActionSheetAction): void {
  emit('heading', Number((action as WriterAction).value))
}

function onListSelect(action: ActionSheetAction): void {
  emit('command', (action as WriterAction).value as EditorCommand)
}

function onAlignmentSelect(action: ActionSheetAction): void {
  emit('command', (action as WriterAction).value as EditorCommand)
}

function onFontSizeSelect(action: ActionSheetAction): void {
  emit('font-size', String((action as WriterAction).value))
}

function onLineHeightSelect(action: ActionSheetAction): void {
  emit('line-height', String((action as WriterAction).value))
}

function onMediaSelect(action: ActionSheetAction): void {
  emit('command', (action as WriterAction).value as EditorCommand)
}

function onTable(): void {
  if (props.state.table) showTableActions.value = true
  else showTableInsert.value = true
}

function applyTablePreset(preset: string): void {
  const [rows, cols] = preset.split('x').map(Number)
  tableRows.value = rows
  tableCols.value = cols
}

function insertTable(): void {
  const rows = Math.min(20, Math.max(1, Number(tableRows.value) || 3))
  const cols = Math.min(10, Math.max(1, Number(tableCols.value) || 3))
  emit('table-insert', { rows, cols, header: tableHeader.value })
  showTableInsert.value = false
}

function onTableAction(action: ActionSheetAction): void {
  emit('command', (action as WriterAction).value as EditorCommand)
}

function chooseColor(color: string): void {
  emit('color', color)
  showColors.value = false
}

function chooseHighlight(color: string): void {
  emit('highlight-color', color)
  showHighlights.value = false
}
</script>

<style scoped>
.toolbar-button {
  @apply flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30;
}

.toolbar-menu {
  @apply w-auto min-w-11 flex-row gap-1 px-2;
}

.table-tool {
  @apply flex h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 md:h-8;
}

.code-language-select {
  @apply mx-1 h-8 shrink-0 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] text-zinc-600 outline-none transition focus:border-zinc-400;
}

.toolbar-active {
  @apply bg-zinc-900 text-white shadow-sm hover:bg-zinc-800 hover:text-white;
}

.toolbar-divider {
  @apply mx-0.5 hidden h-5 w-px shrink-0 bg-zinc-200 sm:block;
}
</style>
