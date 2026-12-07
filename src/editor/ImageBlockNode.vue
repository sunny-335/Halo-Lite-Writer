<template>
  <NodeViewWrapper as="figure" class="image-block" :class="{ 'image-block-empty': !node.attrs.src }">
    <div v-if="node.attrs.src" class="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
      <img :src="node.attrs.src" :alt="node.attrs.alt || ''" class="max-h-[70vh] w-full object-contain" />
      <div class="flex flex-wrap items-center gap-2 border-t border-zinc-200 bg-white p-2" contenteditable="false">
        <input
          :value="node.attrs.alt"
          class="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 text-xs outline-none focus:border-zinc-500"
          placeholder="图片说明（alt）"
          aria-label="图片说明"
          @change="updateAlt"
        />
        <button type="button" class="image-action" @click.stop="openUpload">替换</button>
        <button type="button" class="image-action" @click.stop="openLibrary">附件库</button>
        <button type="button" class="image-action text-red-500" @click.stop="deleteNode">删除</button>
      </div>
    </div>
    <div v-else class="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-5 py-8 text-center" contenteditable="false">
      <ImageIcon class="mx-auto text-zinc-400" :size="28" stroke-width="1.5" />
      <p class="mt-3 text-sm font-medium text-zinc-600">图片块</p>
      <p class="mt-1 text-xs text-zinc-400">上传新图片，或从 Halo 附件库选择</p>
      <div class="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" class="image-action image-action-primary" @click.stop="openUpload">
          <Upload :size="15" /> 添加图片
        </button>
        <button type="button" class="image-action" @click.stop="openLibrary">
          <Images :size="15" /> 选择图片
        </button>
      </div>
    </div>
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { ImageIcon, Images, Upload } from 'lucide-vue-next'

const props = defineProps(nodeViewProps)

function withPosition(callback: (position: number) => void): void {
  const position = props.getPos()
  if (typeof position === 'number') callback(position)
}

function openUpload(): void {
  withPosition((position) => props.editor.storage.imageBlock.openUpload(position))
}

function openLibrary(): void {
  withPosition((position) => props.editor.storage.imageBlock.openLibrary(position))
}

function updateAlt(event: Event): void {
  props.updateAttributes({ alt: (event.target as HTMLInputElement).value })
}
</script>

<style scoped>
.image-block {
  margin: 1.5em 0;
}

.image-block.ProseMirror-selectednode {
  outline: 2px solid #71717a;
  outline-offset: 3px;
  border-radius: 12px;
}

.image-action {
  @apply flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100;
}

.image-action-primary {
  @apply border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700;
}
</style>
