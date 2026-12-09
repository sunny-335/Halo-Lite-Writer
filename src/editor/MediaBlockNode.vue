<template>
  <NodeViewWrapper as="figure" class="media-block" :class="{ 'ProseMirror-selectednode': selected }">
    <div v-if="isEmbed" class="rounded-xl border border-zinc-200 bg-white p-2">
      <div class="flex flex-wrap items-center gap-2" contenteditable="false">
        <input
          :value="draftUrl"
          class="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 text-xs outline-none focus:border-zinc-500"
          placeholder="粘贴可嵌入的网页地址，如 https://www.youtube.com/embed/…"
          aria-label="嵌入网页地址"
          @input="draftUrl = ($event.target as HTMLInputElement).value"
          @keydown.enter.prevent="applyEmbed"
        />
        <button type="button" class="media-action media-action-primary" @click="applyEmbed">嵌入</button>
        <button v-if="node.attrs.src" type="button" class="media-action text-red-500" @click="deleteNode">删除</button>
      </div>
      <div v-if="node.attrs.src" class="mt-2 overflow-hidden rounded-lg border border-zinc-100 bg-zinc-50" :style="frameStyle">
        <iframe :src="node.attrs.src" :height="node.attrs.height || 480" class="block w-full border-0" loading="lazy" referrerpolicy="no-referrer" allowfullscreen />
      </div>
      <div v-if="node.attrs.src" class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-zinc-500">
        <label class="flex items-center gap-1.5">对齐
          <select :value="node.attrs.align || 'center'" class="media-select" aria-label="嵌入对齐方式" @change="setAttr('align', $event)">
            <option value="left">左对齐</option>
            <option value="center">居中</option>
            <option value="right">右对齐</option>
          </select>
        </label>
        <label class="flex items-center gap-1.5">尺寸
          <select :value="node.attrs.size || 'large'" class="media-select" aria-label="嵌入尺寸" @change="setAttr('size', $event)">
            <option value="large">大</option>
            <option value="medium">中</option>
            <option value="small">小</option>
          </select>
        </label>
        <label class="flex items-center gap-1.5">高度
          <input
            :value="node.attrs.height || 480"
            type="number"
            min="120"
            max="1200"
            class="media-select w-20 px-1.5"
            aria-label="嵌入高度"
            @change="setNumber('height', $event)"
          /> px
        </label>
      </div>
      <p v-else class="mt-2 rounded-lg bg-zinc-50 px-3 py-4 text-center text-xs text-zinc-400">输入地址后点击嵌入，支持 YouTube、Bilibili 等允许 iframe 的页面。</p>
    </div>

    <div v-else class="overflow-hidden rounded-xl border border-zinc-200 bg-white" :style="frameStyle">
      <div v-if="node.attrs.src" class="relative bg-zinc-50 p-2">
        <audio v-if="isAudio" :src="node.attrs.src" :loop="Boolean(node.attrs.loop)" controls preload="metadata" class="w-full" />
        <video v-else :src="node.attrs.src" :controls="node.attrs.controls !== false" :loop="Boolean(node.attrs.loop)" :muted="Boolean(node.attrs.autoplay)" playsinline preload="metadata" class="max-h-[70vh] w-full rounded-lg bg-black" />
        <figcaption v-if="node.attrs.caption" class="mt-2 text-center text-xs text-zinc-400">{{ node.attrs.caption }}</figcaption>
        <div v-if="uploading" class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/85 text-xs text-zinc-600 backdrop-blur-sm">
          <van-loading size="18" /> 正在上传 {{ progress }}%
          <div class="h-1 w-32 overflow-hidden rounded-full bg-zinc-200"><div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${progress}%` }" /></div>
        </div>
      </div>
      <div v-else class="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-5 py-8 text-center" contenteditable="false">
        <template v-if="uploading">
          <van-loading size="22" class="mx-auto" />
          <p class="mt-3 text-xs text-zinc-500">正在上传 {{ progress }}%</p>
          <div class="mx-auto mt-2 h-1 w-40 overflow-hidden rounded-full bg-zinc-200"><div class="h-full bg-zinc-800 transition-[width]" :style="{ width: `${progress}%` }" /></div>
        </template>
        <template v-else>
          <component :is="isAudio ? Music : Video" class="mx-auto text-zinc-400" :size="28" stroke-width="1.5" />
          <p class="mt-3 text-sm font-medium text-zinc-600">{{ isAudio ? '音频块' : '视频块' }}</p>
          <p class="mt-1 text-xs text-zinc-400">上传后自动插入播放器，或从 Halo 附件库选择</p>
          <div class="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" class="media-action media-action-primary" @click="upload"><Upload :size="15" /> 上传{{ isAudio ? '音频' : '视频' }}</button>
            <button type="button" class="media-action" @click="openLibrary"><Images :size="15" /> 从附件库选择</button>
          </div>
        </template>
      </div>
      <div v-if="node.attrs.src" class="border-t border-zinc-200 p-2" contenteditable="false">
        <div class="flex flex-wrap items-center gap-2">
          <input
            :value="draftSrc"
            class="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 text-xs outline-none focus:border-zinc-500"
            :placeholder="isAudio ? '音频链接，可直接修改' : '视频链接，可直接修改'"
            aria-label="媒体链接"
            @input="draftSrc = ($event.target as HTMLInputElement).value"
            @keydown.enter.prevent="applySrc"
          />
          <button type="button" class="media-action media-action-primary" @click="applySrc">应用</button>
        </div>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <input
            :value="node.attrs.caption"
            class="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 text-xs outline-none focus:border-zinc-500"
            :placeholder="isAudio ? '音频描述（可选，留空则不显示）' : '视频描述（可选，留空则不显示）'"
            aria-label="媒体描述"
            @change="updateCaption"
          />
          <button type="button" class="media-action" :disabled="uploading" @click="upload">替换</button>
          <button type="button" class="media-action" @click="openLibrary">附件库</button>
          <button type="button" class="media-action text-red-500" @click="deleteNode">删除</button>
        </div>
      </div>
      <div v-if="node.attrs.src" class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-zinc-100 px-2 py-2 text-[11px] text-zinc-500" contenteditable="false">
        <label class="flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" class="h-3.5 w-3.5 accent-zinc-900" :checked="Boolean(node.attrs.autoplay)" @change="toggle('autoplay', $event)" /> 自动播放
        </label>
        <label class="flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" class="h-3.5 w-3.5 accent-zinc-900" :checked="Boolean(node.attrs.loop)" @change="toggle('loop', $event)" /> 循环播放
        </label>
        <label v-if="!isAudio" class="flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" class="h-3.5 w-3.5 accent-zinc-900" :checked="node.attrs.controls !== false" @change="toggle('controls', $event)" /> 控制面板
        </label>
        <label class="flex items-center gap-1.5">对齐
          <select :value="node.attrs.align || 'center'" class="media-select" aria-label="对齐方式" @change="setAttr('align', $event)">
            <option value="left">左对齐</option>
            <option value="center">居中</option>
            <option value="right">右对齐</option>
          </select>
        </label>
        <!-- 音频在 Halo 中只有整行一种尺寸，不再提供尺寸设置 -->
        <label v-if="!isAudio" class="flex items-center gap-1.5">尺寸
          <select :value="node.attrs.size || 'large'" class="media-select" aria-label="媒体尺寸" @change="setAttr('size', $event)">
            <option value="large">大</option>
            <option value="medium">中</option>
            <option value="small">小</option>
          </select>
        </label>
      </div>
    </div>
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { showFailToast } from 'vant'
import { Music, Images, Upload, Video } from 'lucide-vue-next'
import { pickFiles } from '../lib/picker'
import { uploadAttachment } from '../lib/uploader'
import { useSettingsStore } from '../stores/settings'
import { mediaFrameStyle } from './mediaStyles'

const props = defineProps(nodeViewProps)
const settings = useSettingsStore()
const uploading = ref(false)
const progress = ref(0)
const draftUrl = ref(String(props.node.attrs.src ?? ''))
const draftSrc = ref(String(props.node.attrs.src ?? ''))

// 撤销/重做或外部更新节点 src 时，同步嵌入地址与媒体链接输入框。
watch(() => props.node.attrs.src, (value) => {
  draftUrl.value = String(value ?? '')
  draftSrc.value = String(value ?? '')
})

const isEmbed = computed(() => props.node.type.name === 'embedBlock')
const isAudio = computed(() => props.node.type.name === 'audioBlock')
const selected = computed(() => props.selected)
const frameStyle = computed(() => mediaFrameStyle(props.node.attrs.size, props.node.attrs.align))

function toggle(key: string, event: Event): void {
  props.updateAttributes({ [key]: (event.target as HTMLInputElement).checked })
}

function setAttr(key: string, event: Event): void {
  props.updateAttributes({ [key]: (event.target as HTMLSelectElement).value })
}

function setNumber(key: string, event: Event): void {
  const raw = Number((event.target as HTMLInputElement).value)
  const value = Math.min(1200, Math.max(120, Number.isNaN(raw) ? 480 : raw))
  props.updateAttributes({ [key]: value })
}

function updateCaption(event: Event): void {
  props.updateAttributes({ caption: (event.target as HTMLInputElement).value })
}

/** 手动修改视频/音频的媒体链接。 */
function applySrc(): void {
  const value = draftSrc.value.trim()
  if (!value) {
    draftSrc.value = String(props.node.attrs.src ?? '')
    showFailToast('媒体链接不能为空')
    return
  }
  if (value === props.node.attrs.src) return
  props.updateAttributes({ src: value })
}

function openLibrary(): void {
  const position = props.getPos()
  if (typeof position !== 'number') return
  if (isAudio.value) props.editor.storage.audioBlock.openLibrary(position)
  else props.editor.storage.videoBlock.openLibrary(position)
}

function applyEmbed(): void {
  const value = draftUrl.value.trim()
  if (!/^https?:\/\//i.test(value)) {
    showFailToast('请输入以 http:// 或 https:// 开头的地址')
    return
  }
  props.updateAttributes({ src: value })
}

async function upload(): Promise<void> {
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }
  const accept = isAudio.value ? 'audio/*' : 'video/*'
  const [file] = await pickFiles(accept)
  if (!file) return
  uploading.value = true
  progress.value = 0
  try {
    const url = await uploadAttachment(file, settings.config, (value) => { progress.value = value })
    props.updateAttributes({ src: url, title: props.node.attrs.title || file.name })
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '上传失败')
  } finally {
    uploading.value = false
    progress.value = 0
  }
}
</script>

<style scoped>
.media-block {
  margin: 1.5em 0;
}

.media-action {
  @apply flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-40;
}

.media-action-primary {
  @apply border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700;
}

.media-select {
  @apply h-7 rounded-md border border-zinc-200 bg-white text-[11px] text-zinc-600 outline-none focus:border-zinc-400;
}
</style>
