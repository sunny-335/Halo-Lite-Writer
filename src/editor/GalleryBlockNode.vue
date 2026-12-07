<template>
  <NodeViewWrapper as="figure" class="gallery-block">
    <div class="rounded-xl border border-zinc-200 bg-white">
      <div v-if="images.length" class="grid grid-cols-2 gap-2 p-2 sm:grid-cols-3" contenteditable="false">
        <div v-for="(image, index) in images" :key="`${image.src}-${index}`" class="group relative overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
          <img :src="image.src" :alt="image.alt || ''" class="aspect-square w-full object-cover" />
          <button type="button" class="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-zinc-500 opacity-100 shadow-sm sm:opacity-0 sm:transition sm:group-hover:opacity-100" aria-label="移除图片" @click.stop="removeImage(index)"><X :size="14" /></button>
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
      </div>
      <div v-if="uploading" class="px-2 pb-2"><div class="h-1 overflow-hidden rounded-full bg-zinc-100"><div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${progress}%` }" /></div></div>
    </div>
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { showFailToast } from 'vant'
import { Images, Upload, X } from 'lucide-vue-next'
import { pickFiles } from '../lib/picker'
import { uploadAttachment } from '../lib/uploader'
import { useSettingsStore } from '../stores/settings'
import type { GalleryImage } from './MediaBlocks'

const props = defineProps(nodeViewProps)
const settings = useSettingsStore()
const uploading = ref(false)
const progress = ref(0)
const images = computed(() => (props.node.attrs.images ?? []) as GalleryImage[])

function appendImage(src: string, alt: string): void {
  props.updateAttributes({ images: [...images.value, { src, alt, aspectRatio: 0 }] })
}

function removeImage(index: number): void {
  props.updateAttributes({ images: images.value.filter((_, current) => current !== index) })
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
  const files = await pickFiles('image/*', true)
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
</style>
