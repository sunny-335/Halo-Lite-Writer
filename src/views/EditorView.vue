<template>
  <section class="flex h-full min-h-0 flex-col bg-white">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-3 md:px-6">
      <div class="flex min-w-0 items-center gap-1 md:gap-3">
        <button type="button" class="header-icon shrink-0" aria-label="返回文章列表" title="返回文章列表" @click="backToArticles"><ArrowLeft :size="19" stroke-width="1.8" /></button>
        <div class="min-w-0">
          <div class="flex items-center gap-2"><h1 class="text-sm font-semibold">写作</h1><SyncStatus v-if="draft" :status="draft.syncStatus" :has-remote="Boolean(draft.lastSyncedAt)" class="hidden sm:inline-flex" /></div>
          <p class="mt-0.5 truncate text-[10px] text-zinc-400">{{ saveLabel }}</p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <span class="mr-1 shrink-0 text-[11px] text-zinc-400">{{ characterCount }} 字</span>
        <button type="button" class="header-icon" aria-label="文章设置" title="文章设置" @click="showPostSettings = true"><Settings2 :size="19" stroke-width="1.8" /></button>
        <button type="button" class="header-icon md:!w-auto md:gap-2 md:px-3" aria-label="保存到 Halo" title="保存到 Halo" :disabled="draft?.syncStatus === 'syncing'" @click="saveToHalo"><CloudUpload :size="19" stroke-width="1.8" /><span class="hidden text-xs font-medium md:inline">保存</span></button>
        <button type="button" class="ml-1 h-10 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700 disabled:opacity-40" :disabled="draft?.syncStatus === 'syncing'" @click="publish">发布</button>
      </div>
    </header>

    <div class="flex min-h-0 flex-1">
      <div class="flex min-w-0 flex-1 flex-col">
        <div ref="scrollContainer" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" @scroll.passive="onScroll">
          <div class="mx-auto min-h-full w-full max-w-[1080px] px-4 pb-8 pt-6 md:px-8 md:pt-10">
          <input v-if="draft" v-model="draft.title" class="mb-7 w-full border-0 bg-transparent text-[32px] font-semibold leading-tight tracking-[-0.035em] text-zinc-900 outline-none placeholder:text-zinc-300 md:text-[40px]" placeholder="无标题文章" aria-label="文章标题" @input="onDirty" />
          <div class="relative writer-editor" :class="{ 'format-painter-active': toolbarState.formatPainter }">
            <span v-if="isEmpty" class="pointer-events-none absolute left-0 top-0 text-[16px] leading-[1.8] text-zinc-300">开始书写，输入 / 可插入组件…</span>
            <EditorContent :editor="editor" class="min-h-[30vh]" />
            <BlockHandle v-if="editor" :editor="editor" />
            <TableInsertControls v-if="editor" :editor="editor" />
          </div>
          <div v-if="toolbarState.formatPainter" class="mt-6 flex items-center justify-end border-t border-zinc-100 pt-3 text-[11px] text-zinc-400">
            <span class="rounded-full bg-zinc-900 px-3 py-1 text-[10px] text-white">格式刷已启用，请选择目标文字</span>
          </div>
          </div>
        </div>
        <EditorToolbar
          :state="toolbarState"
          :uploading="uploading"
          :upload-progress="uploadProgress"
          @heading="setHeading"
          @command="runCommand"
          @font-size="setFontSize"
          @line-height="setLineHeight"
          @color="setColor"
          @highlight-color="setHighlightColor"
          @table-insert="insertTableWithOptions"
          @code-language="setCodeLanguage"
        />
      </div>
      <EditorOutline :items="outlineItems" :active-pos="activeHeadingPos" @jump="jumpToHeading" />
    </div>

    <div v-if="showSearch && editor" class="fixed right-4 top-20 z-50">
      <SearchReplacePanel :editor="editor" @close="showSearch = false" />
    </div>

    <div
      v-if="slash.open"
      ref="slashMenu"
      class="slash-menu fixed z-40 w-64 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 shadow-xl"
      :style="{ left: `${slash.left}px`, top: `${slash.top}px` }"
    >
      <p v-if="slashItems.length === 0" class="px-3 py-2 text-xs text-zinc-400">没有匹配的组件</p>
      <button
        v-for="(item, index) in slashItems"
        :key="item.id"
        type="button"
        class="slash-item"
        :class="{ 'slash-item-active': index === slash.index }"
        @mousedown.prevent
        @click="applySlash(item)"
        @mouseenter="slash.index = index"
      >
        <component :is="item.icon" :size="16" />
        <span class="flex-1 text-left">{{ item.label }}</span>
        <span v-if="item.hint" class="text-[10px] text-zinc-400">{{ item.hint }}</span>
      </button>
    </div>

    <input ref="attachmentInput" type="file" multiple class="hidden" @change="onAttachmentFileChange" />

    <van-popup v-model:show="showLinkDialog" position="bottom" round teleport="body">
      <form class="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]" @submit.prevent="applyLink">
        <div class="mb-5 flex items-center justify-between"><h2 class="text-base font-semibold">{{ toolbarState.link ? '编辑链接' : '插入链接' }}</h2><button type="button" class="header-icon" aria-label="关闭" @click="showLinkDialog = false"><X :size="19" /></button></div>
        <label class="mb-2 block text-xs font-medium text-zinc-500" for="link-url">链接地址</label>
        <input id="link-url" v-model="linkUrl" class="dialog-input" placeholder="https://example.com" autocomplete="url" />
        <label v-if="!toolbarState.link && selectionEmpty" class="mb-2 mt-4 block text-xs font-medium text-zinc-500" for="link-text">显示文字</label>
        <input v-if="!toolbarState.link && selectionEmpty" id="link-text" v-model="linkText" class="dialog-input" placeholder="链接文字" />
        <label class="mt-4 flex cursor-pointer items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
          <span class="text-xs text-zinc-600">在新窗口中打开</span>
          <van-switch v-model="linkNewWindow" size="20px" />
        </label>
        <div class="mt-5 flex gap-2">
          <button v-if="toolbarState.link" type="button" class="h-11 rounded-xl border border-red-200 px-4 text-xs font-medium text-red-500" @click="removeLink">移除链接</button>
          <button type="submit" class="h-11 flex-1 rounded-xl bg-zinc-900 text-sm font-medium text-white">完成</button>
        </div>
      </form>
    </van-popup>

    <van-popup v-model:show="showAttachmentLibrary" position="right" class="writer-attachment-popup" teleport="body">
      <div class="flex h-full flex-col bg-white">
        <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-4">
          <div><h2 class="text-sm font-semibold">{{ libraryTitle }}</h2><p class="mt-0.5 text-[11px] text-zinc-400">从 Halo 附件库选择，或上传新文件</p></div>
          <button type="button" class="header-icon" aria-label="关闭附件库" @click="showAttachmentLibrary = false"><X :size="20" /></button>
        </header>
        <AttachmentLibrary selectable :media-kind="libraryMediaKind" :selected-urls="librarySelectedUrls" @select="selectLibraryAttachment" />
      </div>
    </van-popup>

    <PostSettingsDialog v-model:show="showPostSettings" :draft="draft" :categories="categories" :tags="tags" :loading="taxonomyLoading" @save="savePostSettings" @load="loadTaxonomies" />
  </section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/core'
import type { Mark } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Link from '@tiptap/extension-link'
import Underline from '@tiptap/extension-underline'
import Highlight from '@tiptap/extension-highlight'
import Superscript from '@tiptap/extension-superscript'
import Subscript from '@tiptap/extension-subscript'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableHeader from '@tiptap/extension-table-header'
import TableCell from '@tiptap/extension-table-cell'
import TextAlign from '@tiptap/extension-text-align'
import { showConfirmDialog, showFailToast, showSuccessToast, showToast } from 'vant'
import { CloudUpload, Settings2, X, ArrowLeft, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6, Type, ImagePlus as ImagePlusIcon, Images as ImagesIcon, Video as VideoIcon, Music as MusicIcon, Globe, Table2 as TableIcon, SquareCode, TextQuote, Minus, List, ListOrdered, ListChecks, Paperclip } from 'lucide-vue-next'
// 附件库体积较大（含上传、预览、排序逻辑），按需异步加载，编辑器首屏不再为它付出解析成本。
const AttachmentLibrary = defineAsyncComponent(() => import('../components/AttachmentLibrary.vue'))
import EditorToolbar from '../components/EditorToolbar.vue'
import PostSettingsDialog from '../components/PostSettingsDialog.vue'
import SyncStatus from '../components/SyncStatus.vue'
import BlockHandle from '../components/BlockHandle.vue'
import TableInsertControls from '../components/TableInsertControls.vue'
import EditorOutline, { type OutlineItem } from '../components/EditorOutline.vue'
import SearchReplacePanel from '../components/SearchReplacePanel.vue'
import { SearchReplace } from '../editor/searchReplace'
import { PasteImageUpload } from '../editor/pasteImageUpload'
import { ImageBlock } from '../editor/ImageBlock'
import { CodeBlock } from '../editor/codeBlock'
import { AudioBlock, EmbedBlock, GalleryBlock, VideoBlock, measureAspectRatio } from '../editor/MediaBlocks'
import type { GalleryImage } from '../editor/MediaBlocks'
import { FontSize, LineHeight } from '../editor/typography'
import type { Draft, EditorCommand, EditorToolbarState, HaloAttachment, HaloTaxonomy, PostSettingsValue } from '../types'
import { useDraftStore } from '../stores/drafts'
import { useSettingsStore } from '../stores/settings'
import { fetchTaxonomies } from '../lib/halo'
import { uploadAttachment } from '../lib/uploader'
import { matchesShortcut, SHORTCUT_DEFINITIONS } from '../lib/shortcuts'
import { dialogConfirmColor } from '../stores/theme'
import { flushAccountPush } from '../lib/accountSync'

const route = useRoute()
const router = useRouter()
const store = useDraftStore()
const settings = useSettingsStore()
const draft = computed(() => store.currentDraft)
const scrollContainer = ref<HTMLElement>()
const attachmentInput = ref<HTMLInputElement>()
const showPostSettings = ref(false)
const showAttachmentLibrary = ref(false)
/** 附件库中已经选过的地址：再次打开时这些附件显示为「已选择」。 */
const librarySelectedUrls = ref<string[]>([])
const showLinkDialog = ref(false)
const showSearch = ref(false)
const slashMenu = ref<HTMLElement>()
const outlineItems = ref<OutlineItem[]>([])
const activeHeadingPos = ref(-1)
const linkUrl = ref('')
const linkText = ref('')
const linkNewWindow = ref(true)
const selectionEmpty = ref(true)
const categories = ref<HaloTaxonomy[]>([])
const tags = ref<HaloTaxonomy[]>([])
const taxonomyLoading = ref(false)
const uploading = ref(false)
const uploadProgress = ref(0)
const isEmpty = ref(true)
const characterCount = ref(0)
const libraryMode = ref<'image' | 'gallery' | 'video' | 'audio'>('image')
const libraryMediaKind = computed<'image' | 'video' | 'audio'>(() => {
  if (libraryMode.value === 'video') return 'video'
  if (libraryMode.value === 'audio') return 'audio'
  return 'image'
})
const libraryTitle = computed(() => ({
  image: '选择图片',
  gallery: '添加图片集图片',
  video: '选择视频',
  audio: '选择音频',
}[libraryMode.value]))
const toolbarState = reactive<EditorToolbarState>({
  heading: 0, bold: false, italic: false, strike: false, underline: false, highlight: false,
  inlineCode: false, link: false, bulletList: false, orderedList: false, taskList: false,
  quote: false, codeBlock: false, codeLanguage: '', alignLeft: false, alignCenter: false, alignRight: false,
  alignJustify: false, superscript: false, subscript: false, formatPainter: false,
  fontSize: '', color: '', lineHeight: '',
  table: false, canUndo: false, canRedo: false,
})
let saveTimer: number | undefined
let loadedDraftId = ''
let imageTargetPosition: number | null = null
let galleryTargetPosition: number | null = null
let mediaTargetPosition: number | null = null
let painterMarks: { type: string; attrs: Record<string, unknown> }[] = []
let painterArmed = false

interface SlashItem {
  id: string
  label: string
  icon: Component
  keywords: string[]
  hint?: string
  run: () => void
}

const slash = reactive({ open: false, query: '', index: 0, left: 0, top: 0, from: 0 })

const SLASH_ITEMS: SlashItem[] = [
  { id: 'h1', label: '一级标题', hint: 'H1', icon: Heading1, keywords: ['h1', '标题', 'biaoti', 'bt', 'heading', 'yijibiaoti'], run: () => setHeading(1) },
  { id: 'h2', label: '二级标题', hint: 'H2', icon: Heading2, keywords: ['h2', '标题', 'biaoti', 'bt', 'heading', 'erjibiaoti'], run: () => setHeading(2) },
  { id: 'h3', label: '三级标题', hint: 'H3', icon: Heading3, keywords: ['h3', '标题', 'biaoti', 'bt', 'heading', 'sanjibiaoti'], run: () => setHeading(3) },
  { id: 'h4', label: '四级标题', hint: 'H4', icon: Heading4, keywords: ['h4', '标题', 'biaoti', 'bt', 'heading'], run: () => setHeading(4) },
  { id: 'h5', label: '五级标题', hint: 'H5', icon: Heading5, keywords: ['h5', '标题', 'biaoti', 'bt', 'heading'], run: () => setHeading(5) },
  { id: 'h6', label: '六级标题', hint: 'H6', icon: Heading6, keywords: ['h6', '标题', 'biaoti', 'bt', 'heading'], run: () => setHeading(6) },
  { id: 'paragraph', label: '正文', icon: Type, keywords: ['zhengwen', 'zw', 'text', 'paragraph', 'p'], run: () => setHeading(0) },
  { id: 'image', label: '图片', icon: ImagePlusIcon, keywords: ['图片', 'tupian', 'tp', 'p', 'ph', 'photo', 'pic', 'img', 'image'], run: () => runCommand('image') },
  { id: 'gallery', label: '图片集', icon: ImagesIcon, keywords: ['图片集', '图集', 'tuji', 'tj', 'gallery', 'images', 'pic'], run: () => runCommand('gallery') },
  { id: 'video', label: '视频', icon: VideoIcon, keywords: ['视频', 'shipin', 'sp', 'video'], run: () => runCommand('video') },
  { id: 'audio', label: '音频', icon: MusicIcon, keywords: ['音频', 'yinpin', 'yp', 'audio', 'music'], run: () => runCommand('audio') },
  { id: 'embed', label: '嵌入网页', icon: Globe, keywords: ['嵌入', '网页', 'qianru', 'embed', 'iframe', 'url'], run: () => runCommand('embed') },
  { id: 'table', label: '表格', icon: TableIcon, keywords: ['表格', 'biaoge', 'bg', 'table'], run: () => runCommand('table') },
  { id: 'code', label: '代码块', icon: SquareCode, keywords: ['代码', 'daima', 'dm', 'code', 'codeblock'], run: () => runCommand('codeBlock') },
  { id: 'quote', label: '引用', icon: TextQuote, keywords: ['引用', 'yinyong', 'yy', 'quote'], run: () => runCommand('quote') },
  { id: 'bullet', label: '无序列表', icon: List, keywords: ['列表', 'liebiao', 'lb', 'list', 'bullet'], run: () => runCommand('bulletList') },
  { id: 'ordered', label: '有序列表', icon: ListOrdered, keywords: ['列表', 'liebiao', 'lb', 'list', 'ordered'], run: () => runCommand('orderedList') },
  { id: 'task', label: '任务列表', icon: ListChecks, keywords: ['任务', 'renwu', 'rw', 'task', 'todo'], run: () => runCommand('taskList') },
  { id: 'divider', label: '分割线', icon: Minus, keywords: ['分割线', 'fengexian', 'fgx', 'divider', 'hr'], run: () => runCommand('horizontalRule') },
  { id: 'attachment', label: '附件', icon: Paperclip, keywords: ['附件', 'fujian', 'fj', 'file', 'attachment'], run: () => runCommand('attachment') },
]

const slashItems = computed<SlashItem[]>(() => {
  const query = slash.query.trim().toLowerCase()
  if (!query) return SLASH_ITEMS
  return SLASH_ITEMS.filter((item) => (
    item.label.toLowerCase().includes(query)
    || item.keywords.some((keyword) => keyword.includes(query))
  ))
})

function updateSlash(instance: Editor): void {
  const { $from, empty } = instance.state.selection
  if (!empty || ['codeBlock', 'embedBlock'].includes($from.parent.type.name)) {
    slash.open = false
    return
  }
  const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n')
  const match = /(?:^|\s)\/([^\s/]*)$/.exec(before)
  if (!match) {
    slash.open = false
    return
  }
  const coords = instance.view.coordsAtPos($from.pos)
  if (match[1] !== slash.query) slash.index = 0
  slash.query = match[1]
  slash.from = Math.max(0, $from.pos - match[1].length - 1)
  slash.left = Math.max(8, Math.min(coords.left, window.innerWidth - 272))
  slash.top = Math.max(8, Math.min(coords.bottom + 6, window.innerHeight - 330))
  slash.index = Math.min(slash.index, Math.max(0, slashItems.value.length - 1))
  slash.open = true
}

function applySlash(item: SlashItem): void {
  if (!editor.value) return
  const to = editor.value.state.selection.from
  slash.open = false
  editor.value.chain().focus().deleteRange({ from: slash.from, to }).run()
  item.run()
}

function handleSlashKey(event: KeyboardEvent): boolean {
  if (!slash.open) return false
  // 中文输入法组词期间的 Enter/方向键是选词，不应触发菜单操作。
  if (event.isComposing || event.keyCode === 229) return false
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (slashItems.value.length) slash.index = (slash.index + 1) % slashItems.value.length
    return true
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (slashItems.value.length) slash.index = (slash.index - 1 + slashItems.value.length) % slashItems.value.length
    return true
  }
  if (event.key === 'Enter' || event.key === 'Tab') {
    event.preventDefault()
    const item = slashItems.value[slash.index]
    if (item) applySlash(item)
    else slash.open = false
    return true
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    slash.open = false
    return true
  }
  return false
}

/**
 * Tab / Shift+Tab：列表里缩进或反缩进，表格里跳到下一格/上一格，
 * 普通段落插入两个缩进空格。必须 preventDefault，否则浏览器会把焦点移到页面上方。
 */
function handleTabKey(event: KeyboardEvent): boolean {
  if (event.key !== 'Tab' || event.isComposing) return false
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  const instance = editor.value
  if (!instance) return false
  event.preventDefault()
  const chain = instance.chain().focus()
  if (instance.isActive('table')) {
    if (event.shiftKey) chain.goToPreviousCell().run()
    else chain.goToNextCell().run()
    return true
  }
  if (instance.isActive('taskItem')) {
    if (event.shiftKey) chain.liftListItem('taskItem').run()
    else chain.sinkListItem('taskItem').run()
    return true
  }
  if (instance.isActive('listItem')) {
    if (event.shiftKey) chain.liftListItem('listItem').run()
    else chain.sinkListItem('listItem').run()
    return true
  }
  if (!event.shiftKey) chain.insertContent('\u00A0\u00A0').run()
  return true
}

const saveLabel = computed(() => {
  const localLabel = {
    idle: '编辑中', saving: '正在保存到本机…', saved: '已保存到本机', error: '本地保存失败',
  }[store.saveState]
  const current = draft.value
  // 除本机保存状态外，明确写出与 Halo 的同步状态，避免分不清「保存在哪」。
  if (!current || store.saveState === 'saving') return localLabel
  if (current.syncStatus === 'syncing') return '正在同步到 Halo…'
  if (current.syncStatus === 'saved') return '本机已保存 · Halo 已同步'
  if (current.syncStatus === 'published') return '本机已保存 · 已发布'
  if (current.syncStatus === 'error') return '本机已保存 · Halo 同步失败'
  return current.lastSyncedAt ? '本机已保存 · 有未同步修改' : '本机已保存 · 尚未同步到 Halo'
})

function updateEditorState(instance: Editor): void {
  toolbarState.bold = instance.isActive('bold')
  toolbarState.italic = instance.isActive('italic')
  toolbarState.strike = instance.isActive('strike')
  toolbarState.underline = instance.isActive('underline')
  toolbarState.highlight = instance.isActive('highlight')
  toolbarState.inlineCode = instance.isActive('code')
  toolbarState.link = instance.isActive('link')
  toolbarState.bulletList = instance.isActive('bulletList')
  toolbarState.orderedList = instance.isActive('orderedList')
  toolbarState.taskList = instance.isActive('taskList')
  toolbarState.quote = instance.isActive('blockquote')
  toolbarState.codeBlock = instance.isActive('codeBlock')
  toolbarState.codeLanguage = instance.isActive('codeBlock')
    ? String(instance.getAttributes('codeBlock').language ?? '')
    : ''
  toolbarState.alignLeft = instance.isActive({ textAlign: 'left' })
  toolbarState.alignCenter = instance.isActive({ textAlign: 'center' })
  toolbarState.alignRight = instance.isActive({ textAlign: 'right' })
  toolbarState.alignJustify = instance.isActive({ textAlign: 'justify' })
  toolbarState.superscript = instance.isActive('superscript')
  toolbarState.subscript = instance.isActive('subscript')
  toolbarState.heading = [1, 2, 3, 4, 5, 6].find((level) => instance.isActive('heading', { level })) ?? 0
  toolbarState.fontSize = String(instance.getAttributes('textStyle').fontSize ?? '')
  toolbarState.color = String(instance.getAttributes('textStyle').color ?? '')
  toolbarState.lineHeight = String(
    instance.isActive('heading') ? instance.getAttributes('heading').lineHeight ?? '' : instance.getAttributes('paragraph').lineHeight ?? '',
  )
  toolbarState.table = instance.isActive('table')
  const headings: OutlineItem[] = []
  let active = -1
  const selectionFrom = instance.state.selection.from
  instance.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      headings.push({ level: Number(node.attrs.level) || 1, text: node.textContent, pos })
      if (pos <= selectionFrom) active = pos
    }
    return true
  })
  outlineItems.value = headings
  activeHeadingPos.value = active
  toolbarState.formatPainter = painterArmed
  toolbarState.canUndo = instance.can().undo()
  toolbarState.canRedo = instance.can().redo()
  isEmpty.value = instance.isEmpty
  characterCount.value = instance.getText().replace(/\s/g, '').length
}

const editor = useEditor({
  content: '',
  extensions: [
    StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, codeBlock: false }),
    TextStyle,
    Color,
    FontSize,
    LineHeight,
    Underline,
    Highlight.configure({ multicolor: true }),
    Superscript,
    Subscript,
    Link.configure({ openOnClick: false, autolink: true }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    CodeBlock,
    ImageBlock,
    AudioBlock,
    VideoBlock,
    GalleryBlock,
    EmbedBlock,
    SearchReplace,
    PasteImageUpload,
  ],
  editorProps: {
    attributes: { 'aria-label': '文章正文', spellcheck: 'true' },
    handleKeyDown: (_view, event) => {
      if ((event.metaKey || event.ctrlKey) && ['f', 'h'].includes(event.key.toLowerCase())) {
        event.preventDefault()
        showSearch.value = true
        return true
      }
      if (handleSlashKey(event)) return true
      if (handleTabKey(event)) return true
      return handleShortcut(event)
    },
    // Ctrl / ⌘ + 点击链接在新标签页打开（普通点击仍然只编辑，不会误跳转）。
    handleClick: (_view, _pos, event) => {
      if (!(event.ctrlKey || event.metaKey)) return false
      const anchor = (event.target as HTMLElement | null)?.closest('a')
      const href = anchor?.getAttribute('href')
      if (!href || href.startsWith('#')) return false
      event.preventDefault()
      window.open(href, '_blank', 'noopener,noreferrer')
      return true
    },
  },
  onCreate: ({ editor: instance }) => {
    instance.storage.imageBlock.openLibrary = openImageLibrary
    instance.storage.galleryBlock.openLibrary = openGalleryLibrary
    instance.storage.audioBlock.openLibrary = (position: number) => openMediaLibrary(position, 'audio')
    instance.storage.videoBlock.openLibrary = (position: number) => openMediaLibrary(position, 'video')
    updateEditorState(instance)
  },
  onTransaction: ({ editor: instance }) => updateEditorState(instance),
  onUpdate: ({ editor: instance }) => {
    updateSlash(instance)
    if (!draft.value) return
    draft.value.html = withHeadingIds(instance.getHTML())
    draft.value.json = instance.getJSON()
    onDirty()
  },
  onSelectionUpdate: ({ editor: instance }) => {
    if (!draft.value) return
    const { from, to } = instance.state.selection
    draft.value.cursor = { from, to }
    if (painterArmed && from !== to) applyPainterMarks(instance)
    else updateSlash(instance)
    scheduleSave(false)
  },
})

/** 正文改动的自动保存延迟：比逐字写入更平滑，同时仍能保证崩溃恢复。 */
const AUTOSAVE_DELAY = 1200
/** 光标、滚动位置这类轻量变化用更长的延迟，避免频繁写库。 */
const POSITION_SAVE_DELAY = 3000

function scheduleSave(withSnapshot = true): void {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    void store.persistCurrent(false, withSnapshot)
  }, withSnapshot ? AUTOSAVE_DELAY : POSITION_SAVE_DELAY)
}

function onDirty(): void {
  store.markDirty()
  scheduleSave(true)
}

/**
 * 给标题补上 id。Halo 的目录（TOC）依赖标题 id 生成锚点，
 * 缺少 id 时前台目录点不动，必须回到 Halo 编辑器新建标题才会补上。
 * 使用与 Halo 默认编辑器一致的 encodeURIComponent(标题文字) 编码，重复标题追加序号。
 */
function withHeadingIds(html: string): string {
  const used = new Map<string, number>()
  return html.replace(/<(h[1-6])([^>]*)>([\s\S]*?)<\/\1>/gi, (match, tag: string, attrs: string, inner: string) => {
    if (/\sid\s*=/i.test(attrs)) return match
    const text = inner.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
    if (!text) return match
    const base = encodeURIComponent(text)
    const count = used.get(base) ?? 0
    used.set(base, count + 1)
    const id = count ? `${base}-${count}` : base
    return `<${tag} id="${id}"${attrs}>${inner}</${tag}>`
  })
}

function loadDraft(record: Draft): void {
  if (!editor.value || loadedDraftId === record.id) return
  loadedDraftId = record.id
  editor.value.commands.setContent(record.html || '<p></p>')
  if (record.cursor) {
    const size = editor.value.state.doc.content.size
    editor.value.commands.setTextSelection({ from: Math.min(record.cursor.from, size), to: Math.min(record.cursor.to, size) })
  }
  draft.value!.json = editor.value.getJSON()
  updateEditorState(editor.value)
  scheduleSave(false)
  void nextTick(() => {
    if (scrollContainer.value) scrollContainer.value.scrollTop = record.scrollTop
  })
}

async function openFromRoute(): Promise<void> {
  try {
    // 切换草稿前先把上一篇的待保存内容落盘，避免自动保存窗口内丢编辑。
    window.clearTimeout(saveTimer)
    await store.persistCurrent()
    const id = typeof route.query.id === 'string' ? route.query.id : undefined
    const record = await store.ensureDraft(id)
    if (route.query.id !== record.id) await router.replace({ name: 'editor', query: { id: record.id } })
    loadDraft(record)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '草稿加载失败')
  }
}

function setHeading(level: number): void {
  const chain = editorChain()
  if (!chain) return
  if (level === 0) chain.setParagraph().run()
  else chain.setHeading({ level: level as 1 | 2 | 3 | 4 | 5 | 6 }).run()
}

/**
 * 插入块。`focus` 默认为 true；从附件库弹窗选完素材后必须传 false，
 * 否则会把焦点抢回正文，移动端会立刻弹出系统输入键盘。
 */
function insertBlock(type: string, attrs: Record<string, unknown> = {}, focus = !isCoarsePointer()): void {
  const chain = focus ? editor.value?.chain().focus() : editor.value?.chain()
  chain?.insertContent({ type, attrs }).run()
}

function openAttachmentUpload(): void {
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }
  if (attachmentInput.value) {
    attachmentInput.value.value = ''
    attachmentInput.value.click()
  }
}

function openLinkDialog(): void {
  if (!editor.value) return
  const { from, to } = editor.value.state.selection
  selectionEmpty.value = from === to
  linkText.value = editor.value.state.doc.textBetween(from, to, ' ')
  const attrs = editor.value.getAttributes('link')
  linkUrl.value = attrs.href || ''
  linkNewWindow.value = attrs.href ? attrs.target === '_blank' : true
  showLinkDialog.value = true
}

function normalizeLink(value: string): string {
  const trimmed = value.trim()
  if (/^(?:https?:\/\/|mailto:|tel:|\/|#)/i.test(trimmed)) return trimmed
  if (/^[\w.-]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(trimmed)) return `https://${trimmed}`
  return ''
}

function applyLink(): void {
  if (!editor.value) return
  const href = normalizeLink(linkUrl.value)
  if (!href) {
    showFailToast('请输入有效的 HTTP、HTTPS、邮件或站内链接')
    return
  }
  const linkAttrs = {
    href,
    target: linkNewWindow.value ? '_blank' : null,
    rel: linkNewWindow.value ? 'noopener noreferrer' : null,
  }
  const chain = editorChain()
  if (!chain) return
  if (toolbarState.link) chain.extendMarkRange('link').setLink(linkAttrs).run()
  else if (selectionEmpty.value) {
    const text = linkText.value.trim()
    if (!text) {
      showFailToast('请输入链接显示文字')
      return
    }
    chain.insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: linkAttrs }] }).run()
  } else chain.setLink(linkAttrs).run()
  showLinkDialog.value = false
}

function removeLink(): void {
  editorChain()?.extendMarkRange('link').unsetLink().run()
  showLinkDialog.value = false
}

function setFontSize(size: string): void {
  const chain = editorChain()
  if (!chain) return
  if (!size) chain.unsetFontSize().run()
  else chain.setFontSize(size).run()
}

function setLineHeight(value: string): void {
  const chain = editorChain()
  if (!chain) return
  if (!value) chain.unsetLineHeight().run()
  else chain.setLineHeight(value).run()
}

function setColor(value: string): void {
  const chain = editorChain()
  if (!chain) return
  if (value) chain.setColor(value).run()
  else chain.unsetColor().run()
}

function setHighlightColor(color: string): void {
  const chain = editorChain()
  if (!chain) return
  if (color) chain.setHighlight({ color }).run()
  else chain.unsetHighlight().run()
}

function insertTableWithOptions(options: { rows: number; cols: number; header: boolean }): void {
  editorChain()?.insertTable({ rows: options.rows, cols: options.cols, withHeaderRow: options.header }).run()
}

function setCodeLanguage(language: string): void {
  editorChain()?.updateAttributes('codeBlock', { language: language || null }).run()
}

function jumpToHeading(pos: number): void {
  if (!editor.value) return
  editor.value.chain().focus().setTextSelection(pos + 1).run()
  const dom = editor.value.view.nodeDOM(pos)
  if (dom instanceof HTMLElement) dom.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// 斜杠菜单键盘选择时自动滚动到可见区域
watch([() => slash.index, () => slash.query], () => {
  void nextTick(() => {
    slashMenu.value?.querySelector('.slash-item-active')?.scrollIntoView({ block: 'nearest' })
  })
})

function applyPainterMarks(instance: Editor): void {
  const marks = painterMarks
  painterArmed = false
  toolbarState.formatPainter = false
  // 源文字没有任何格式时也要清空目标格式，否则格式刷等于失效。
  instance.chain().focus().unsetAllMarks().run()
  for (const mark of marks) {
    instance.chain().focus().setMark(mark.type, mark.attrs).run()
  }
}

function toggleFormatPainter(): void {
  if (!editor.value) return
  if (painterArmed) {
    painterArmed = false
    painterMarks = []
    toolbarState.formatPainter = false
    return
  }
  const { state } = editor.value
  const marks: readonly Mark[] = state.storedMarks ?? state.selection.$from.marks()
  painterMarks = marks
    .filter((mark) => !['link'].includes(mark.type.name))
    .map((mark) => ({ type: mark.type.name, attrs: { ...mark.attrs } }))
  painterArmed = true
  toolbarState.formatPainter = true
  showToast('格式已复制，请选中目标文字')
}

/** 触屏设备点击工具栏时不主动聚焦正文，避免弹出系统输入法键盘。 */
function isCoarsePointer(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(hover: none) and (pointer: coarse)').matches
}

/** 桌面端保留 focus（恢复光标位置），触屏设备使用不抢焦点的链式命令。 */
function editorChain() {
  const instance = editor.value
  if (!instance) return null
  return isCoarsePointer() ? instance.chain() : instance.chain().focus()
}

function runCommand(command: EditorCommand): void {
  if (command === 'search') {
    showSearch.value = true
    return
  }
  if (command === 'image') {
    insertBlock('imageBlock', { src: null, alt: '', href: '', caption: '' })
    return
  }
  if (command === 'audio' || command === 'video' || command === 'gallery' || command === 'embed') {
    insertBlock({
      audio: 'audioBlock',
      video: 'videoBlock',
      gallery: 'galleryBlock',
      embed: 'embedBlock',
    }[command], command === 'gallery' ? { images: [] } : { src: command === 'embed' ? '' : null })
    return
  }
  if (command === 'attachment') {
    openAttachmentUpload()
    return
  }
  if (command === 'link') {
    openLinkDialog()
    return
  }
  if (command === 'formatPainter') {
    toggleFormatPainter()
    return
  }
  const chain = editorChain()
  if (!chain) return
  switch (command) {
    case 'bold': chain.toggleBold().run(); break
    case 'italic': chain.toggleItalic().run(); break
    case 'strike': chain.toggleStrike().run(); break
    case 'underline': chain.toggleUnderline().run(); break
    case 'highlight': chain.toggleHighlight().run(); break
    case 'inlineCode': chain.toggleCode().run(); break
    case 'bulletList': chain.toggleBulletList().run(); break
    case 'orderedList': chain.toggleOrderedList().run(); break
    case 'taskList': chain.toggleTaskList().run(); break
    case 'quote': chain.toggleBlockquote().run(); break
    case 'codeBlock': chain.toggleCodeBlock().run(); break
    case 'superscript': chain.toggleSuperscript().run(); break
    case 'subscript': chain.toggleSubscript().run(); break
    case 'alignLeft': chain.setTextAlign('left').run(); break
    case 'alignCenter': chain.setTextAlign('center').run(); break
    case 'alignRight': chain.setTextAlign('right').run(); break
    case 'alignJustify': chain.setTextAlign('justify').run(); break
    case 'table': chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); break
    case 'horizontalRule': chain.setHorizontalRule().run(); break
    case 'clear': chain.unsetAllMarks().clearNodes().run(); break
    case 'undo': chain.undo().run(); break
    case 'redo': chain.redo().run(); break
    case 'addRowBefore': chain.addRowBefore().run(); break
    case 'addRowAfter': chain.addRowAfter().run(); break
    case 'deleteRow': chain.deleteRow().run(); break
    case 'addColumnBefore': chain.addColumnBefore().run(); break
    case 'addColumnAfter': chain.addColumnAfter().run(); break
    case 'deleteColumn': chain.deleteColumn().run(); break
    case 'deleteTable': chain.deleteTable().run(); break
    case 'mergeCells': chain.mergeCells().run(); break
    case 'splitCell': chain.splitCell().run(); break
    case 'toggleHeaderRow': chain.toggleHeaderRow().run(); break
    case 'toggleHeaderColumn': chain.toggleHeaderColumn().run(); break
    case 'toggleHeaderCell': chain.toggleHeaderCell().run(); break
  }
}

function handleShortcut(event: KeyboardEvent): boolean {
  if (event.isComposing) return false
  const definition = SHORTCUT_DEFINITIONS.find((item) => matchesShortcut(event, settings.config.shortcuts[item.action]))
  if (!definition) return false
  event.preventDefault()
  if (definition.action === 'save') {
    void saveToHalo()
    return true
  }
  const heading = /^heading([1-6])$/.exec(definition.action)
  if (heading) setHeading(Number(heading[1]))
  else if (definition.action === 'image') runCommand('image')
  else runCommand(definition.action as EditorCommand)
  return true
}

// 焦点不在编辑器内（如标题输入框）时也能保存；编辑器内已由 handleShortcut 拦截并 preventDefault。
function onGlobalKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.defaultPrevented) return
  if (!matchesShortcut(event, settings.config.shortcuts.save)) return
  event.preventDefault()
  void saveToHalo()
}

function openImageLibrary(position: number): void {
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }
  libraryMode.value = 'image'
  imageTargetPosition = position
  galleryTargetPosition = null
  mediaTargetPosition = null
  librarySelectedUrls.value = []
  showAttachmentLibrary.value = true
}

function openGalleryLibrary(position: number): void {
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }
  libraryMode.value = 'gallery'
  galleryTargetPosition = position
  imageTargetPosition = null
  mediaTargetPosition = null
  // 图片集中已有的图片在附件库中标记为「已选择」，避免重复添加。
  const node = editor.value?.state.doc.nodeAt(position)
  const images = (node?.attrs.images ?? []) as GalleryImage[]
  librarySelectedUrls.value = images.map((item) => item.src).filter(Boolean)
  showAttachmentLibrary.value = true
}

function openMediaLibrary(position: number, mode: 'audio' | 'video'): void {
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }
  libraryMode.value = mode
  mediaTargetPosition = position
  imageTargetPosition = null
  galleryTargetPosition = null
  librarySelectedUrls.value = []
  showAttachmentLibrary.value = true
}

function attachmentName(attachment: HaloAttachment): string {
  return attachment.spec.displayName || attachment.metadata.name
}

// 部分对象存储不回传 mediaType（尤其 HEIF/HEIC），需要按扩展名兜底，
// 否则附件库里能看到、点选却被判成「不是图片」。
function isImageAttachment(attachment: HaloAttachment): boolean {
  if (attachment.spec.mediaType?.startsWith('image/')) return true
  return /\.(heic|heif|avif|png|jpe?g|gif|webp|bmp|svg)$/i.test(attachmentName(attachment))
}

function isVideoAttachment(attachment: HaloAttachment): boolean {
  if (attachment.spec.mediaType?.startsWith('video/')) return true
  return /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(attachmentName(attachment))
}

function isAudioAttachment(attachment: HaloAttachment): boolean {
  if (attachment.spec.mediaType?.startsWith('audio/')) return true
  return /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(attachmentName(attachment))
}

async function selectLibraryAttachment(attachment: HaloAttachment, url: string): Promise<void> {
  const alt = attachmentName(attachment)

  if (libraryMode.value === 'gallery') {
    if (!isImageAttachment(attachment)) {
      showFailToast('请选择图片附件')
      return
    }
    const aspectRatio = await measureAspectRatio(url)
    if (galleryTargetPosition !== null && editor.value) {
      const node = editor.value.state.doc.nodeAt(galleryTargetPosition)
      if (node?.type.name === 'galleryBlock') {
        const images = [...((node.attrs.images ?? []) as GalleryImage[]), { src: url, alt, aspectRatio }]
        editor.value.chain().setNodeSelection(galleryTargetPosition).updateAttributes('galleryBlock', { images }).run()
        if (!librarySelectedUrls.value.includes(url)) librarySelectedUrls.value = [...librarySelectedUrls.value, url]
        showSuccessToast('已添加到图片集')
        return
      }
    }
    insertBlock('galleryBlock', { images: [{ src: url, alt, aspectRatio }] }, false)
    galleryTargetPosition = null
    showAttachmentLibrary.value = false
    return
  }

  if (libraryMode.value === 'image') {
    if (!isImageAttachment(attachment)) {
      showFailToast('请选择图片附件')
      return
    }
    if (imageTargetPosition !== null && editor.value?.state.doc.nodeAt(imageTargetPosition)?.type.name === 'imageBlock') {
      editor.value.chain().setNodeSelection(imageTargetPosition).updateAttributes('imageBlock', { src: url, alt }).run()
    } else {
      insertBlock('imageBlock', { src: url, alt, href: '', caption: '' }, false)
    }
    imageTargetPosition = null
    showAttachmentLibrary.value = false
    return
  }

  const expected = libraryMode.value
  const matches = expected === 'video' ? isVideoAttachment(attachment) : isAudioAttachment(attachment)
  if (!matches) {
    showFailToast(`请选择${expected === 'video' ? '视频' : '音频'}附件`)
    return
  }
  const nodeType = expected === 'video' ? 'videoBlock' : 'audioBlock'
  if (mediaTargetPosition !== null && editor.value?.state.doc.nodeAt(mediaTargetPosition)?.type.name === nodeType) {
    editor.value.chain().setNodeSelection(mediaTargetPosition).updateAttributes(nodeType, { src: url, title: alt }).run()
  } else {
    insertBlock(nodeType, { src: url, title: alt }, false)
  }
  mediaTargetPosition = null
  showAttachmentLibrary.value = false
}

async function onAttachmentFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return
  // 记录上传起点，上传期间用户移动光标也不会插错位置。
  let insertAt = editor.value?.state.selection.from ?? 0
  uploading.value = true
  try {
    for (const file of files) {
      uploadProgress.value = 0
      showToast(`开始上传 ${file.name}`)
      try {
        const url = await uploadAttachment(file, settings.config, (value) => { uploadProgress.value = value })
        editor.value?.chain().insertContentAt(insertAt, { type: 'text', text: file.name, marks: [{ type: 'link', attrs: { href: url, target: '_blank' } }] }).run()
        insertAt = editor.value?.state.selection.to ?? insertAt
        showSuccessToast(`${file.name} 已插入`)
      } catch (error) {
        showFailToast(error instanceof Error ? error.message : `${file.name} 上传失败`)
      }
    }
  } finally {
    uploading.value = false
    uploadProgress.value = 0
  }
}

async function backToArticles(): Promise<void> {
  window.clearTimeout(saveTimer)
  await store.persistCurrent()
  await router.push({ name: 'drafts' })
}

async function saveToHalo(): Promise<void> {
  if (!draft.value) return
  if (editor.value) draft.value.html = withHeadingIds(editor.value.getHTML())
  window.clearTimeout(saveTimer)
  await store.persistCurrent(false, true, true)
  await store.syncDraft(draft.value.id, false)
}

async function publish(): Promise<void> {
  if (!draft.value) return
  if (editor.value) draft.value.html = withHeadingIds(editor.value.getHTML())
  // 标题留空也能发布，保存时统一补为《无标题文章》。
  if (!draft.value.title.trim()) draft.value.title = '无标题文章'
  // 发布时间在未来 = 定时发布：交给 Halo 自带的定时任务在到点后上线。
  const scheduledAt = draft.value.publishTime ? new Date(draft.value.publishTime) : null
  const scheduled = Boolean(scheduledAt && scheduledAt.getTime() > Date.now() + 60_000)
  try {
    await showConfirmDialog({
      title: scheduled ? '定时发布这篇文章？' : '发布这篇文章？',
      message: scheduled && scheduledAt
        ? `文章将在 ${scheduledAt.toLocaleString('zh-CN')} 自动发布，到点前站点上不会显示。`
        : '文章将按当前文章设置同步并发布到 Halo。',
      confirmButtonText: scheduled ? '确认定时发布' : '确认发布',
      cancelButtonText: '继续编辑',
      confirmButtonColor: dialogConfirmColor(),
    })
  } catch {
    return
  }
  window.clearTimeout(saveTimer)
  await store.persistCurrent(false, true, true)
  const ok = await store.syncDraft(draft.value.id, true)
  if (ok && scheduled && scheduledAt) showSuccessToast(`已提交定时发布：${scheduledAt.toLocaleString('zh-CN')}`)
}

async function loadTaxonomies(): Promise<void> {
  if (categories.value.length || tags.value.length || taxonomyLoading.value || !settings.isConfigured) return
  taxonomyLoading.value = true
  try {
    const result = await fetchTaxonomies(settings.config)
    categories.value = result.categories
    tags.value = result.tags
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '分类标签加载失败')
  } finally {
    taxonomyLoading.value = false
  }
}

function savePostSettings(value: PostSettingsValue): void {
  if (!draft.value) return
  Object.assign(draft.value, value)
  onDirty()
  showPostSettings.value = false
  showSuccessToast('文章设置已更新')
}

function onScroll(): void {
  if (slash.open) slash.open = false
  if (!draft.value || !scrollContainer.value) return
  draft.value.scrollTop = scrollContainer.value.scrollTop
  scheduleSave(false)
}

function flushSave(): void {
  window.clearTimeout(saveTimer)
  void store.persistCurrent()
  flushAccountPush()
}

watch(() => route.query.id, openFromRoute)

onMounted(() => {
  void openFromRoute()
  window.addEventListener('beforeunload', flushSave)
  window.addEventListener('keydown', onGlobalKeydown)
  document.addEventListener('visibilitychange', onVisibilityChange)
})

function onVisibilityChange(): void {
  if (document.visibilityState === 'hidden') flushSave()
}

onBeforeUnmount(() => {
  flushSave()
  window.removeEventListener('beforeunload', flushSave)
  window.removeEventListener('keydown', onGlobalKeydown)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<style scoped>
.header-icon { @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40; }
.dialog-input { @apply h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm outline-none focus:border-zinc-500 focus:bg-white; }
.writer-attachment-popup { width: min(100%, 960px); height: 100%; }
.slash-menu { max-height: 320px; overflow-y: auto; }
.slash-item { @apply flex w-full items-center gap-2.5 px-3 py-2 text-xs text-zinc-600 transition; }
.slash-item-active { @apply bg-zinc-100 text-zinc-900; }
</style>
