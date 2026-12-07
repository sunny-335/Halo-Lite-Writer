<template>
  <NodeViewWrapper as="figure" class="gallery-block">
    <div class="rounded-xl border border-zinc-200 bg-white">
      <div
        v-if="images.length"
        ref="grid"
        class="grid p-2"
        :style="{ gridTemplateColumns: `repeat(${groupSize}, minmax(0, 1fr))`, gap: `${gap}px` }"
        contenteditable="false"
      >
        <div
          v-for="(image, index) in images"
          :key="`${image.src}-${index}`"
          class="group relative cursor-grab overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 active:cursor-grabbing"
        >
          <img
            :src="image.src"
            :alt="image.alt || ''"
            :class="layout === 'square' ? 'aspect-square w-full object-cover' : 'w-full object-cover'"
            draggable="false"
          />
          <span class="gallery-index pointer-events-none absolute left-1.5 top-1.5 rounded bg-zinc-900/60 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition group-hover:opacity-100">{{ index + 1 }}</span>
          <button
            type="button"
            class="gallery-no-drag absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-zinc-500 opacity-100 shadow-sm sm:opacity-0 sm:transition sm:group-hover:opacity-100"
            aria-label="移除图片"
            @click.stop="removeImage(index)"
          ><X :size="14" /></button>
        </div>
      </div>
      <div v-else class="m-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-5 py-7 text-center" contenteditable="false">
        <Images class="mx-auto text-zinc-400" :size="28" stroke-width="1.5" />
        <p class="mt-3 text-sm font-medium text-zinc-600">图片集</p>
        <p class="mt-1 text-xs text-zinc-400">一次添加多张图片，按 Halo 图片集格式展示</p>
      </div>

      <div class="flex flex-wrap items-center gap-2 border-t border-zinc-200 p-2" contenteditable="false">
        <button type="button" class="gallery-action gallery-action-primary" :disabled="uploading" @click="upload">
          <Upload :size="15" /> {{ uploading ? `上传中 ${progress}%` : '上传图片' }}
        </button>
        <button type="button" class="gallery-action" @click="openLibrary"><Images :size="15" /> 从附件库添加</button>
        <span class="text-[11px] text-zinc-400">共 {{ images.length }} 张</span>
        <button type="button" class="gallery-action ml-auto text-red-500" aria-label="删除图片集" @click="deleteBlock"><Trash2 :size="14" /> 删除块</button>
      </div>

      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-zinc-100 px-2 py-2 text-[11px] text-zinc-500" contenteditable="false">
        <label class="flex items-center gap-1.5">每行
          <select :value="groupSize" class="gallery-select" aria-label="每行图片数" @change="setNumber('groupSize', $event, 1, 10)">
            <option v-for="count in 10" :key="count" :value="count">{{ count }}</option>
          </select> 张
        </label>
        <label class="flex items-center gap-1.5">布局
          <select :value="layout" class="gallery-select" aria-label="图片集布局" @change="updateAttributes({ layout: ($event.target as HTMLSelectElement).value })">
            <option value="auto">自适应</option>
            <option value="square">等比矩形</option>
          </select>
        </label>
        <label class="flex items-center gap-1.5">间距
          <input :value="gap" type="number" min="0" max="64" class="gallery-select w-16 px-1.5" aria-label="图片间距" @change="setNumber('gap', $event, 0, 64)" /> px
        </label>
        <span v-if="images.length > 1" class="text-zinc-300">长按图片可拖动排序</span>
      </div>

      <div v-if="uploading" class="px-2 pb-2"><div class="h-1 overflow-hidden rounded-full bg-zinc-100"><div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${progress}%` }" /></div></div>
    </div>
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { showFailToast } from 'vant'
import { Images, Trash2, Upload, X } from 'lucide-vue-next'
import Sortable from 'sortablejs'
import { pickFiles } from '../lib/picker'
import { uploadAttachment } from '../lib/uploader'
import { useSettingsStore } from '../stores/settings'
import type { GalleryImage } from './MediaBlocks'

const props = defineProps(nodeViewProps)
const settings = useSettingsStore()
const uploading = ref(false)
const progress = ref(0)
const grid = ref<HTMLElement>()
let sortable: Sortable | null = null

const images = computed(() => (props.node.attrs.images ?? []) as GalleryImage[])
const groupSize = computed(() => Math.min(10, Math.max(1, Number(props.node.attrs.groupSize) || 3)))
const layout = computed(() => String(props.node.attrs.layout || 'auto'))
const gap = computed(() => {
  const value = Number(props.node.attrs.gap ?? 8)
  return Number.isNaN(value) || value < 0 ? 8 : value
})

function appendImage(src: string, alt: string): void {
  props.updateAttributes({ images: [...images.value, { src, alt, aspectRatio: 0 }] })
}

function removeImage(index: number): void {
  props.updateAttributes({ images: images.value.filter((_, current) => current !== index) })
}

function setNumber(key: 'groupSize' | 'gap', event: Event, min: number, max: number): void {
  const raw = Number((event.target as HTMLInputElement | HTMLSelectElement).value)
  const value = Math.min(max, Math.max(min, Number.isNaN(raw) ? min : raw))
  props.updateAttributes({ [key]: value })
}

function deleteBlock(): void {
  props.deleteNode()
}

function openLibrary(): void {
  const position = props.getPos()
  if (typeof position === 'number') props.editor.storage.galleryBlock.openLibrary(position)
}

async function upload(): Promise<void> {
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }
  const files = await pickFiles('image/*,.heic,.heif', true)
  if (!files.length) return
  uploading.value = true
  try {
    for (let index = 0; index < files.length; index += 1) {
      progress.value = 0
      const url = await uploadAttachment(files[index], settings.config, (value) => { progress.value = value })
      appendImage(url, files[index].name)
      progress.value = Math.round((index + 1) / files.length * 100)
    }
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '图片上传失败')
  } finally {
    uploading.value = false
    progress.value = 0
  }
}

onMounted(() => {
  // 空图片集时没有 grid，等第一次添加图片后再初始化拖拽
  watch(grid, (element) => {
    sortable?.destroy()
    sortable = null
    if (!element) return
    sortable = Sortable.create(element, {
      animation: 150,
      // 移动端长按 250ms 启动拖拽，桌面端直接拖动
      delay: 250,
      delayOnTouchOnly: true,
      touchStartThreshold: 4,
      filter: '.gallery-no-drag',
      preventOnFilter: false,
      // 用统一的拖拽影子，并挂到 body 上，避免影子被块内 relative 容器裁切而错位。
      forceFallback: true,
      fallbackOnBody: true,
      fallbackTolerance: 3,
      ghostClass: 'gallery-ghost',
      chosenClass: 'gallery-chosen',
      dragClass: 'gallery-drag',
      onStart: (event) => {
        // 序号与删除按钮属于交互覆盖层，不应出现在拖拽影子里。
        event.item.classList.add('gallery-dragging')
      },
      onEnd: ({ oldIndex, newIndex, item }) => {
        item.classList.remove('gallery-dragging')
        if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return
        const next = [...images.value]
        const [moved] = next.splice(oldIndex, 1)
        next.splice(newIndex, 0, moved)
        props.updateAttributes({ images: next })
      },
    })
  }, { immediate: true, flush: 'post' })
})

onBeforeUnmount(() => {
  sortable?.destroy()
  sortable = null
})
</script>

<style scoped>
.gallery-block {
  margin: 1.5em 0;
}

.gallery-action {
  @apply flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-40;
}

.gallery-action-primary {
  @apply border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700;
}

.gallery-select {
  @apply h-7 rounded-md border border-zinc-200 bg-white text-[11px] text-zinc-600 outline-none focus:border-zinc-400;
}

.gallery-dragging .gallery-index,
.gallery-dragging .gallery-no-drag {
  opacity: 0 !important;
}

.gallery-ghost {
  opacity: 0.4;
}

.gallery-chosen {
  border-color: #a1a1aa;
}
</style>
