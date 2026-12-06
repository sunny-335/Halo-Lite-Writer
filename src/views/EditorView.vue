<template>
  <section class="flex h-full min-h-0 flex-col bg-white">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-3 md:px-6">
      <div class="flex min-w-0 items-center gap-3 pl-1">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h1 class="text-sm font-semibold">写作</h1>
            <SyncStatus v-if="draft" :status="draft.syncStatus" class="hidden sm:inline-flex" />
          </div>
          <p class="mt-0.5 truncate text-[10px] text-zinc-400">{{ saveLabel }}</p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <button type="button" class="header-icon" aria-label="文章设置" title="文章设置" @click="showPostSettings = true">
          <Settings2 :size="19" stroke-width="1.8" />
        </button>
        <button type="button" class="header-icon md:!w-auto md:gap-2 md:px-3" aria-label="保存到 Halo" title="保存到 Halo" :disabled="draft?.syncStatus === 'syncing'" @click="saveToHalo">
          <CloudUpload :size="19" stroke-width="1.8" />
          <span class="hidden text-xs font-medium md:inline">保存</span>
        </button>
        <button
          type="button"
          class="ml-1 h-10 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700 disabled:opacity-40"
          :disabled="draft?.syncStatus === 'syncing'"
          @click="publish"
        >
          发布
        </button>
      </div>
    </header>

    <div ref="scrollContainer" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" @scroll.passive="onScroll">
      <div class="mx-auto min-h-full w-full max-w-[780px] px-5 pb-20 pt-8 md:px-10 md:pt-12">
        <input
          v-if="draft"
          v-model="draft.title"
          class="mb-7 w-full border-0 bg-transparent text-[32px] font-semibold leading-tight tracking-[-0.035em] text-zinc-900 outline-none placeholder:text-zinc-300 md:text-[40px]"
          placeholder="无标题文章"
          aria-label="文章标题"
          @input="onDirty"
        />
        <div class="relative writer-editor">
          <span v-if="isEmpty" class="pointer-events-none absolute left-0 top-0 text-[17px] leading-[1.85] text-zinc-300">
            开始书写，内容会自动保存在本机…
          </span>
          <EditorContent :editor="editor" class="min-h-[45vh]" />
        </div>
        <div class="mt-12 border-t border-zinc-100 pt-4 text-[11px] text-zinc-400">
          {{ characterCount }} 字 · 离线自动保存
        </div>
      </div>
    </div>

    <EditorToolbar
      :state="toolbarState"
      :uploading="uploading"
      :upload-progress="uploadProgress"
      @heading="setHeading"
      @bold="runCommand('toggleBold')"
      @italic="runCommand('toggleItalic')"
      @image="chooseImage"
      @attachment="attachmentInput?.click()"
      @undo="runCommand('undo')"
      @redo="runCommand('redo')"
    />

    <input ref="libraryInput" type="file" accept="image/*" multiple class="hidden" @change="onFileChange($event, true)" />
    <input ref="cameraInput" type="file" accept="image/*" capture="environment" class="hidden" @change="onFileChange($event, true)" />
    <input ref="attachmentInput" type="file" multiple class="hidden" @change="onFileChange($event, false)" />

    <PostSettingsDialog
      v-model:show="showPostSettings"
      :draft="draft"
      :categories="categories"
      :tags="tags"
      :loading="taxonomyLoading"
      @save="savePostSettings"
      @load="loadTaxonomies"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import { showConfirmDialog, showFailToast, showSuccessToast, showToast } from 'vant'
import { CloudUpload, Settings2 } from 'lucide-vue-next'
import EditorToolbar from '../components/EditorToolbar.vue'
import PostSettingsDialog from '../components/PostSettingsDialog.vue'
import SyncStatus from '../components/SyncStatus.vue'
import type { Draft, HaloTaxonomy } from '../types'
import { useDraftStore } from '../stores/drafts'
import { useSettingsStore } from '../stores/settings'
import { fetchTaxonomies } from '../lib/halo'
import { uploadAttachment } from '../lib/uploader'

const route = useRoute()
const router = useRouter()
const store = useDraftStore()
const settings = useSettingsStore()
const draft = computed(() => store.currentDraft)
const scrollContainer = ref<HTMLElement>()
const libraryInput = ref<HTMLInputElement>()
const cameraInput = ref<HTMLInputElement>()
const attachmentInput = ref<HTMLInputElement>()
const showPostSettings = ref(false)
const categories = ref<HaloTaxonomy[]>([])
const tags = ref<HaloTaxonomy[]>([])
const taxonomyLoading = ref(false)
const uploading = ref(false)
const uploadProgress = ref(0)
const isEmpty = ref(true)
const characterCount = ref(0)
const toolbarState = reactive({ bold: false, italic: false, heading: 0, canUndo: false, canRedo: false })
let saveTimer: number | undefined
let loadedDraftId = ''

const saveLabel = computed(() => ({
  idle: '编辑中',
  saving: '正在保存到本机…',
  saved: '已保存到本机',
  error: '本地保存失败',
}[store.saveState]))

function updateEditorState(instance: Editor): void {
  toolbarState.bold = instance.isActive('bold')
  toolbarState.italic = instance.isActive('italic')
  toolbarState.heading = [1, 2, 3, 4, 5, 6].find((level) => instance.isActive('heading', { level })) ?? 0
  toolbarState.canUndo = instance.can().undo()
  toolbarState.canRedo = instance.can().redo()
  isEmpty.value = instance.isEmpty
  characterCount.value = instance.getText().replace(/\s/g, '').length
}

const editor = useEditor({
  content: '',
  extensions: [
    StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] } }),
    Image.configure({ allowBase64: false }),
    Link.configure({ openOnClick: false, autolink: true }),
  ],
  editorProps: {
    attributes: { 'aria-label': '文章正文', spellcheck: 'true' },
  },
  onCreate: ({ editor: instance }) => updateEditorState(instance),
  onTransaction: ({ editor: instance }) => updateEditorState(instance),
  onUpdate: ({ editor: instance }) => {
    if (!draft.value) return
    draft.value.html = instance.getHTML()
    draft.value.json = instance.getJSON()
    onDirty()
  },
  onSelectionUpdate: ({ editor: instance }) => {
    if (!draft.value) return
    const { from, to } = instance.state.selection
    draft.value.cursor = { from, to }
    scheduleSave()
  },
})

function scheduleSave(): void {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => { void store.persistCurrent() }, 800)
}

function onDirty(): void {
  store.markDirty()
  scheduleSave()
}

function loadDraft(record: Draft): void {
  if (!editor.value || loadedDraftId === record.id) return
  loadedDraftId = record.id
  editor.value.commands.setContent(record.html || '<p></p>')
  if (record.cursor) {
    const size = editor.value.state.doc.content.size
    editor.value.commands.setTextSelection({
      from: Math.min(record.cursor.from, size),
      to: Math.min(record.cursor.to, size),
    })
  }
  draft.value!.json = editor.value.getJSON()
  updateEditorState(editor.value)
  scheduleSave()
  void nextTick(() => {
    if (scrollContainer.value) scrollContainer.value.scrollTop = record.scrollTop
  })
}

async function openFromRoute(): Promise<void> {
  try {
    const id = typeof route.query.id === 'string' ? route.query.id : undefined
    const record = await store.ensureDraft(id)
    if (route.query.id !== record.id) {
      await router.replace({ name: 'editor', query: { id: record.id } })
    }
    loadDraft(record)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '草稿加载失败')
  }
}

function runCommand(command: 'toggleBold' | 'toggleItalic' | 'undo' | 'redo'): void {
  editor.value?.chain().focus()[command]().run()
}

function setHeading(level: number): void {
  if (!editor.value) return
  if (level === 0) editor.value.chain().focus().setParagraph().run()
  else editor.value.chain().focus().setHeading({ level: level as 1 | 2 | 3 | 4 | 5 | 6 }).run()
}

function chooseImage(source: 'library' | 'camera'): void {
  const input = source === 'camera' ? cameraInput.value : libraryInput.value
  if (input) {
    input.value = ''
    input.click()
  }
}

async function onFileChange(event: Event, image: boolean): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) return
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }

  uploading.value = true
  try {
    for (const file of files) {
      uploadProgress.value = 0
      showToast(`开始上传 ${file.name}`)
      try {
        const url = await uploadAttachment(
          file,
          settings.config,
          (percentage) => { uploadProgress.value = percentage },
          () => showToast('S3 直传不可用，改用 Halo 原生上传'),
        )
        if (image) editor.value?.chain().focus().setImage({ src: url, alt: file.name }).run()
        else {
          editor.value?.chain().focus().insertContent({
            type: 'text',
            text: file.name,
            marks: [{ type: 'link', attrs: { href: url } }],
          }).run()
        }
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

async function saveToHalo(): Promise<void> {
  if (!draft.value) return
  window.clearTimeout(saveTimer)
  await store.persistCurrent()
  await store.syncDraft(draft.value.id, false)
}

async function publish(): Promise<void> {
  if (!draft.value) return
  if (!draft.value.title.trim()) {
    showFailToast('请先填写文章标题')
    return
  }
  try {
    await showConfirmDialog({
      title: '发布这篇文章？',
      message: '文章将同步到你的 Halo 站点并对访客公开。',
      confirmButtonText: '确认发布',
      cancelButtonText: '继续编辑',
      confirmButtonColor: '#18181b',
    })
  } catch {
    return
  }
  window.clearTimeout(saveTimer)
  await store.persistCurrent()
  await store.syncDraft(draft.value.id, true)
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

function savePostSettings(value: { slug: string; categories: string[]; tags: string[] }): void {
  if (!draft.value) return
  draft.value.slug = value.slug
  draft.value.categories = value.categories
  draft.value.tags = value.tags
  onDirty()
  showPostSettings.value = false
  showSuccessToast('文章设置已更新')
}

function onScroll(): void {
  if (!draft.value || !scrollContainer.value) return
  draft.value.scrollTop = scrollContainer.value.scrollTop
  scheduleSave()
}

function flushSave(): void {
  window.clearTimeout(saveTimer)
  void store.persistCurrent()
}

watch(() => route.query.id, openFromRoute)

onMounted(() => {
  void openFromRoute()
  window.addEventListener('beforeunload', flushSave)
  document.addEventListener('visibilitychange', onVisibilityChange)
})

function onVisibilityChange(): void {
  if (document.visibilityState === 'hidden') flushSave()
}

onBeforeUnmount(() => {
  flushSave()
  window.removeEventListener('beforeunload', flushSave)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<style scoped>
.header-icon {
  @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40;
}
</style>
