<template>
  <div class="relative shrink-0 border-t border-zinc-200/80 bg-white/95 pb-2 backdrop-blur-xl">
    <div
      v-if="uploading"
      class="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-zinc-100"
      role="progressbar"
      :aria-valuenow="uploadProgress"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${uploadProgress}%` }" />
    </div>
    <div
      v-if="uploading"
      class="absolute -top-9 right-3 flex h-8 items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 text-xs text-zinc-600 shadow-sm"
    >
      <van-loading size="14" />
      正在上传 {{ uploadProgress }}%
    </div>

    <div class="no-scrollbar mx-auto flex h-[60px] max-w-2xl items-center gap-0 overflow-x-auto px-2 sm:gap-1">
      <button
        type="button"
        class="toolbar-button min-w-[52px] gap-0.5"
        :class="{ 'toolbar-active': state.heading > 0 }"
        aria-label="选择标题级别"
        title="标题"
        @mousedown.prevent
        @click="showHeadings = true"
      >
        <Heading :size="20" stroke-width="1.9" />
        <span class="text-[9px] font-semibold">{{ state.heading ? `H${state.heading}` : '正文' }}</span>
      </button>
      <span class="toolbar-divider" />
      <button
        type="button"
        class="toolbar-button"
        :class="{ 'toolbar-active': state.bold }"
        aria-label="加粗"
        :aria-pressed="state.bold"
        title="加粗"
        @mousedown.prevent
        @click="emit('bold')"
      >
        <Bold :size="20" stroke-width="2" />
      </button>
      <button
        type="button"
        class="toolbar-button"
        :class="{ 'toolbar-active': state.italic }"
        aria-label="斜体"
        :aria-pressed="state.italic"
        title="斜体"
        @mousedown.prevent
        @click="emit('italic')"
      >
        <Italic :size="20" stroke-width="2" />
      </button>
      <span class="toolbar-divider" />
      <button
        type="button"
        class="toolbar-button"
        aria-label="插入图片"
        title="图片：相册或拍照"
        :disabled="uploading"
        @mousedown.prevent
        @click="showImageSources = true"
      >
        <ImagePlus :size="21" stroke-width="1.8" />
      </button>
      <button
        type="button"
        class="toolbar-button"
        aria-label="插入附件"
        title="附件"
        :disabled="uploading"
        @mousedown.prevent
        @click="emit('attachment')"
      >
        <Paperclip :size="20" stroke-width="1.8" />
      </button>
      <span class="toolbar-divider" />
      <button
        type="button"
        class="toolbar-button"
        aria-label="撤回"
        title="撤回"
        :disabled="!state.canUndo"
        @mousedown.prevent
        @click="emit('undo')"
      >
        <Undo2 :size="20" stroke-width="1.8" />
      </button>
      <button
        type="button"
        class="toolbar-button"
        aria-label="重做"
        title="重做"
        :disabled="!state.canRedo"
        @mousedown.prevent
        @click="emit('redo')"
      >
        <Redo2 :size="20" stroke-width="1.8" />
      </button>
    </div>

    <van-action-sheet
      v-model:show="showHeadings"
      :actions="headingActions"
      cancel-text="取消"
      close-on-click-action
      title="标题级别"
      @select="onHeadingSelect"
    />
    <van-action-sheet
      v-model:show="showImageSources"
      :actions="imageActions"
      cancel-text="取消"
      close-on-click-action
      title="插入图片"
      @select="onImageSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ActionSheetAction } from 'vant'
import { Bold, Heading, ImagePlus, Italic, Paperclip, Redo2, Undo2 } from 'lucide-vue-next'

type WriterAction = ActionSheetAction & { value: string | number }

const props = defineProps<{
  state: {
    bold: boolean
    italic: boolean
    heading: number
    canUndo: boolean
    canRedo: boolean
  }
  uploading: boolean
  uploadProgress: number
}>()

const emit = defineEmits<{
  heading: [level: number]
  bold: []
  italic: []
  image: [source: 'library' | 'camera']
  attachment: []
  undo: []
  redo: []
}>()

const showHeadings = ref(false)
const showImageSources = ref(false)
const imageActions: WriterAction[] = [
  { name: '从相册选择', value: 'library' },
  { name: '拍照', value: 'camera' },
]

const headingActions = computed<WriterAction[]>(() => [
  { name: '正文', value: 0, className: props.state.heading === 0 ? 'is-active' : '' },
  ...Array.from({ length: 6 }, (_, index) => {
    const level = index + 1
    return {
      name: `H${level} · ${['一级', '二级', '三级', '四级', '五级', '六级'][index]}标题`,
      value: level,
      className: props.state.heading === level ? 'is-active' : '',
    }
  }),
])

function onHeadingSelect(action: ActionSheetAction): void {
  emit('heading', Number((action as WriterAction).value))
}

function onImageSelect(action: ActionSheetAction): void {
  emit('image', (action as WriterAction).value === 'camera' ? 'camera' : 'library')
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
