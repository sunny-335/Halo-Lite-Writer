<template>
  <NodeViewWrapper as="figure" class="image-block" :class="{ 'image-block-empty': !node.attrs.src }">
    <div v-if="node.attrs.src" class="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50" :style="frameStyle">
      <div class="relative">
        <img :src="node.attrs.src" :alt="node.attrs.alt || ''" class="max-h-[70vh] w-full object-contain" />
        <div v-if="uploading" class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/85 text-xs text-zinc-600 backdrop-blur-sm">
          <van-loading size="18" /> 正在上传 {{ progress }}%
          <div class="h-1 w-32 overflow-hidden rounded-full bg-zinc-200"><div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${progress}%` }" /></div>
        </div>
      </div>
      <div class="space-y-2 border-t border-zinc-200 bg-white p-2" contenteditable="false">
        <div class="flex flex-wrap items-center gap-2">
          <input
            :value="draftSrc"
            class="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 text-xs outline-none focus:border-zinc-500"
            placeholder="图片链接，可直接修改"
            aria-label="图片链接"
            @input="draftSrc = ($event.target as HTMLInputElement).value"
            @keydown.enter.prevent="applySrc"
          />
          <button type="button" class="image-action" @click.stop="applySrc">应用</button>
        </div>
        <input
          :value="node.attrs.caption"
          class="h-9 w-full rounded-lg border border-zinc-200 px-3 text-xs outline-none focus:border-zinc-500"
          placeholder="图片描述（显示在图下方）"
          aria-label="图片描述"
          @change="updateAttr('caption', $event)"
        />
        <div class="flex flex-wrap items-center gap-2">
          <input
            :value="node.attrs.href"
            class="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 text-xs outline-none focus:border-zinc-500"
            placeholder="跳转链接（可选）"
            aria-label="图片跳转链接"
            @change="updateAttr('href', $event)"
          />
          <input
            :value="node.attrs.alt"
            class="h-9 w-32 rounded-lg border border-zinc-200 px-3 text-xs outline-none focus:border-zinc-500"
            placeholder="alt 文本"
            aria-label="图片 alt 文本"
            @change="updateAttr('alt', $event)"
          />
          <button type="button" class="image-action" :disabled="uploading" @click.stop="upload">替换</button>
          <button type="button" class="image-action" @click.stop="openLibrary">附件库</button>
          <button type="button" class="image-action text-red-500" @click.stop="deleteNode">删除</button>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
          <span>尺寸</span>
          <div class="flex overflow-hidden rounded-lg border border-zinc-200">
            <button
              v-for="option in sizeOptions"
              :key="option.value"
              type="button"
              class="h-7 px-3 text-[11px] transition"
              :class="(node.attrs.size || 'large') === option.value ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-500 hover:bg-zinc-50'"
              @click.stop="setSize(option.value)"
            >{{ option.label }}</button>
          </div>
          <span class="ml-1">对齐</span>
          <div class="flex overflow-hidden rounded-lg border border-zinc-200">
            <button
              v-for="option in alignOptions"
              :key="option.value"
              type="button"
              class="h-7 px-3 text-[11px] transition"
              :class="(node.attrs.align || 'center') === option.value ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-500 hover:bg-zinc-50'"
              @click.stop="setAlign(option.value)"
            >{{ option.label }}</button>
          </div>
        </div>
      </div>
    </div>
    <div v-else class="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-5 py-8 text-center" contenteditable="false">
      <template v-if="uploading">
        <van-loading size="22" class="mx-auto" />
        <p class="mt-3 text-xs text-zinc-500">正在上传 {{ progress }}%</p>
        <div class="mx-auto mt-2 h-1 w-40 overflow-hidden rounded-full bg-zinc-200"><div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${progress}%` }" /></div>
      </template>
      <template v-else>
        <ImageIcon class="mx-auto text-zinc-400" :size="28" stroke-width="1.5" />
        <p class="mt-3 text-sm font-medium text-zinc-600">图片块</p>
        <p class="mt-1 text-xs text-zinc-400">上传新图片，或从 Halo 附件库选择</p>
        <div class="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" class="image-action image-action-primary" @click.stop="upload"><Upload :size="15" /> 添加图片</button>
          <button type="button" class="image-action" @click.stop="openLibrary"><Images :size="15" /> 选择图片</button>
        </div>
      </template>
    </div>
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { showFailToast } from 'vant'
import { ImageIcon, Images, Upload } from 'lucide-vue-next'
import { pickFiles } from '../lib/picker'
import { uploadAttachment } from '../lib/uploader'
import { useSettingsStore } from '../stores/settings'
import { mediaFrameStyle } from './mediaStyles'

const props = defineProps(nodeViewProps)
const settings = useSettingsStore()
const uploading = ref(false)
const progress = ref(0)
const draftSrc = ref(String(props.node.attrs.src ?? ''))

// 撤销/重做或从附件库替换后，同步图片链接输入框。
watch(() => props.node.attrs.src, (value) => {
  draftSrc.value = String(value ?? '')
})
const frameStyle = computed(() => mediaFrameStyle(props.node.attrs.size, props.node.attrs.align))
const sizeOptions = [
  { value: 'large', label: '大' },
  { value: 'medium', label: '中' },
  { value: 'small', label: '小' },
]
const alignOptions = [
  { value: 'left', label: '左' },
  { value: 'center', label: '中' },
  { value: 'right', label: '右' },
]

function setSize(size: string): void {
  props.updateAttributes({ size })
}

/** 手动修改图片链接。 */
function applySrc(): void {
  const value = draftSrc.value.trim()
  if (!value) {
    draftSrc.value = String(props.node.attrs.src ?? '')
    showFailToast('图片链接不能为空')
    return
  }
  if (value === props.node.attrs.src) return
  props.updateAttributes({ src: value })
}

function setAlign(align: string): void {
  props.updateAttributes({ align })
}

function updateAttr(key: 'alt' | 'href' | 'caption', event: Event): void {
  props.updateAttributes({ [key]: (event.target as HTMLInputElement).value })
}

function withPosition(callback: (position: number) => void): void {
  const position = props.getPos()
  if (typeof position === 'number') callback(position)
}

function openLibrary(): void {
  withPosition((position) => props.editor.storage.imageBlock.openLibrary(position))
}

async function upload(): Promise<void> {
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }
  const [file] = await pickFiles('image/*,.heic,.heif')
  if (!file) return
  uploading.value = true
  progress.value = 0
  try {
    const url = await uploadAttachment(file, settings.config, (value) => { progress.value = value })
    props.updateAttributes({ src: url, alt: props.node.attrs.alt || file.name })
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '图片上传失败')
  } finally {
    uploading.value = false
    progress.value = 0
  }
}
</script>

<style scoped>
.image-block {
  margin: 1.5em 0;
}

.image-block.ProseMirror-selectednode {
  outline: 2px solid #3b82f6;
  outline-offset: 3px;
  border-radius: 12px;
}

.image-action {
  @apply flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-40;
}

.image-action-primary {
  @apply border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700;
}
</style>
