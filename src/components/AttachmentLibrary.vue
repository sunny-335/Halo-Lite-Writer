<template>
  <section class="flex min-h-0 flex-1 flex-col">
    <div class="flex flex-wrap items-center gap-2 border-b border-zinc-100 bg-white px-4 py-3 md:px-6">
      <div class="flex h-10 min-w-48 flex-1 items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 focus-within:border-zinc-400">
        <Search :size="16" class="shrink-0 text-zinc-400" />
        <input v-model="keyword" class="min-w-0 flex-1 bg-transparent text-sm outline-none" placeholder="搜索附件" @keyup.enter="reload" />
        <button v-if="keyword" type="button" aria-label="清空搜索" @click="keyword = ''; reload()"><X :size="15" class="text-zinc-400" /></button>
      </div>
      <button type="button" class="attachment-button" :disabled="loading" @click="reload"><RefreshCw :size="16" :class="{ 'animate-spin': loading }" /> 刷新</button>
      <span v-if="selectable && remainingCount !== undefined" class="text-[11px] text-zinc-400">还可选 {{ remainingCount }} 个</span>
      <button v-if="!selectable && settings.isConfigured" type="button" class="attachment-button" :class="batchMode ? '!border-zinc-900 !text-zinc-900' : ''" @click="toggleBatchMode">
        <ListChecks :size="16" /> {{ batchMode ? '退出批量' : '批量' }}
      </button>
      <button type="button" class="attachment-button attachment-button-primary" :disabled="uploading" @click="openUpload"><Upload :size="16" /> 上传</button>
    </div>
    <!-- 上传进度：按「已上传/总数」显示，避免多张上传时只有一个百分比看不出进度 -->
    <div v-if="uploading" class="shrink-0 border-b border-zinc-100 bg-white px-4 py-2 md:px-6">
      <div class="mb-1 flex items-center justify-between text-[11px] text-zinc-500">
        <span>正在上传</span>
        <span class="font-mono">{{ uploadDone }}/{{ uploadTotal }}</span>
      </div>
      <div class="h-1 rounded bg-zinc-100">
        <div class="h-full rounded bg-zinc-800 transition-[width]" :style="{ width: `${overallProgress}%` }" />
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
      <van-empty v-if="!settings.isConfigured" image-size="88" description="请先在设置中配置 Halo 连接" />
      <div v-else-if="loading" class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <div v-for="index in 8" :key="index" class="rounded-xl border border-zinc-200 bg-white p-3">
          <div class="aspect-square animate-pulse rounded-lg bg-zinc-100" />
          <div class="mt-2 h-3 w-2/3 animate-pulse rounded bg-zinc-100" />
        </div>
      </div>
      <van-empty v-else-if="cards.length === 0" image-size="88" :description="emptyDescription" />
      <template v-else>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <article
            v-for="card in cards"
            :key="card.raw.metadata.name"
            class="attachment-card group overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm"
            :class="[
              isSelected(card) ? 'border-zinc-200 opacity-70' : 'hover:border-zinc-400',
              batchMode && isBatchSelected(card) ? '!border-zinc-900 ring-1 ring-zinc-900' : '',
            ]"
            :style="(selectable && !isSelected(card)) || batchMode ? 'cursor:pointer' : ''"
            @click="onCardClick(card)"
          >
            <div class="relative flex aspect-square items-center justify-center overflow-hidden bg-zinc-100">
              <img v-if="card.image && card.thumb" :src="card.thumb" :alt="card.name" loading="lazy" decoding="async" class="h-full w-full object-cover" />
              <template v-else-if="card.video">
                <video
                  :src="`${card.url}#t=0.1`"
                  class="pointer-events-none h-full w-full object-cover"
                  muted
                  playsinline
                  preload="metadata"
                />
                <span class="pointer-events-none absolute inset-0 flex items-center justify-center bg-zinc-900/25">
                  <Play :size="30" stroke-width="1.4" class="text-white drop-shadow" />
                </span>
              </template>
              <div v-else-if="card.audio" class="flex h-full w-full flex-col items-center justify-center bg-zinc-900 text-zinc-300">
                <Music :size="28" stroke-width="1.4" />
                <span class="mt-1 text-[10px]">音频</span>
              </div>
              <FileText v-else :size="38" stroke-width="1.3" class="text-zinc-300" />
              <!-- 批量模式下左上角显示勾选状态 -->
              <span
                v-if="batchMode"
                class="absolute left-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border shadow-sm"
                :class="isBatchSelected(card) ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-white/80 bg-zinc-900/30 text-transparent'"
              >
                <Check :size="14" />
              </span>
              <!-- 选择模式下右上角提供预览入口：点眼睛看大图，点其他区域才是选择 -->
              <button
                v-if="selectable && (card.image || card.video || card.audio)"
                type="button"
                class="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900/70 text-white shadow-sm transition hover:bg-zinc-900"
                title="预览"
                aria-label="预览附件"
                @click.stop="openPreview(card.raw)"
              ><Eye :size="15" /></button>
              <!-- 已选择：灰色蒙版遮住预览图，底部按钮变为「已选择」，再次点击可取消 -->
              <span v-if="isSelected(card)" class="absolute inset-0 bg-zinc-100/70 backdrop-grayscale" />
              <span
                v-if="selectable"
                class="absolute inset-x-3 bottom-3 flex h-9 items-center justify-center rounded-lg text-xs font-medium text-white"
                :class="isSelected(card) ? 'bg-zinc-500/85' : 'bg-zinc-900/90 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100'"
                :title="isSelected(card) ? '再次点击取消选择' : ''"
              >{{ isSelected(card) ? '已选择' : '选择' }}</span>
              <span v-else-if="card.image || card.video || card.audio" class="absolute inset-0 flex items-center justify-center bg-zinc-900/0 transition group-hover:bg-zinc-900/20">
                <ZoomIn :size="22" class="text-white opacity-0 drop-shadow transition group-hover:opacity-100" />
              </span>
            </div>
            <div class="p-3">
              <p class="truncate text-xs font-medium text-zinc-700" :title="card.name">{{ card.name }}</p>
              <p class="mt-1 text-[10px] text-zinc-400">{{ card.sizeLabel }} · {{ card.raw.spec.mediaType || '文件' }}</p>
              <div v-if="!selectable" class="mt-3 flex items-center gap-1">
                <button type="button" class="card-action" title="预览" @click.stop="openPreview(card.raw)"><Eye :size="14" /></button>
                <a v-if="card.url" :href="card.url" target="_blank" rel="noopener" class="card-action" title="打开附件"><ExternalLink :size="14" /></a>
                <button type="button" class="card-action" title="复制链接" @click.stop="copyUrl(card.raw)"><Copy :size="14" /></button>
                <button type="button" class="card-action ml-auto text-red-500" title="删除附件" @click.stop="remove(card.raw)"><Trash2 :size="14" /></button>
              </div>
            </div>
          </article>
        </div>
        <div ref="scrollSentinel" aria-hidden="true" class="h-px w-full"></div>
        <button v-if="hasNext && settings.config.loadMode === 'click'" type="button" class="mx-auto mt-6 flex h-10 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-xs text-zinc-600 disabled:opacity-40" :disabled="loadingMore" @click="loadMore">
          <van-loading v-if="loadingMore" size="14" /> {{ loadingMore ? '加载中…' : '加载更多' }}
        </button>
        <p v-else-if="hasNext && loadingMore" class="mt-6 text-center text-[11px] text-zinc-400">加载中…</p>
      </template>
    </div>

    <!-- 批量操作栏：全选 / 复制链接 / 批量删除 -->
    <div v-if="batchMode" class="shrink-0 border-t border-zinc-100 bg-white px-4 py-3 md:px-6">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-xs text-zinc-500">已选 {{ batchSelected.length }} 项</span>
        <button type="button" class="attachment-button !h-8" @click="toggleSelectAll">{{ allSelected ? '取消全选' : '全选本页' }}</button>
        <button type="button" class="attachment-button !h-8" :disabled="!batchSelected.length || batchBusy" @click="batchCopy"><Copy :size="14" /> 复制链接</button>
        <button type="button" class="attachment-button !h-8 !text-red-600" :disabled="!batchSelected.length || batchBusy" @click="batchRemove"><Trash2 :size="14" /> 删除</button>
        <button type="button" class="attachment-button attachment-button-primary !h-8 ml-auto" @click="exitBatch">完成</button>
      </div>
    </div>

    <input ref="fileInput" type="file" :multiple="multipleSelect" class="hidden" :accept="accept" @change="uploadFiles" />

    <van-popup v-model:show="showPreview" position="center" round teleport="body" class="w-[min(94vw,900px)]" destroy-on-close @closed="preview = null">
      <div v-if="preview" class="attachment-preview flex max-h-[88dvh] flex-col">
        <div class="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
          <p class="min-w-0 truncate text-sm font-medium">{{ nameOf(preview) }}</p>
          <button type="button" class="card-action" aria-label="关闭预览" @click="closePreview"><X :size="18" /></button>
        </div>
        <div class="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-zinc-950/95 p-3">
          <img v-if="isImage(preview)" :src="urlOf(preview)" :alt="nameOf(preview)" class="max-h-[70dvh] w-auto max-w-full object-contain" />
          <video v-else-if="isVideo(preview)" ref="previewVideo" :src="urlOf(preview)" controls autoplay playsinline class="max-h-[70dvh] w-full" />
          <audio v-else-if="isAudio(preview)" ref="previewAudio" :src="urlOf(preview)" controls class="w-full max-w-lg" />
          <div v-else class="flex flex-col items-center gap-3 py-10 text-zinc-300">
            <FileText :size="46" stroke-width="1.2" />
            <p class="text-xs">该附件类型暂不支持预览</p>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2 border-t border-zinc-100 px-4 py-3">
          <span class="min-w-0 flex-1 truncate text-[11px] text-zinc-400">{{ urlOf(preview) }}</span>
          <button type="button" class="attachment-button" @click="copyUrl(preview)"><Copy :size="14" /> 复制链接</button>
          <a :href="urlOf(preview)" target="_blank" rel="noopener" class="attachment-button attachment-button-primary"><ExternalLink :size="14" /> 打开原文件</a>
        </div>
      </div>
    </van-popup>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import { Copy, ExternalLink, Eye, FileText, ListChecks, Check, Music, Play, RefreshCw, Search, Trash2, Upload, X, ZoomIn } from 'lucide-vue-next'
import type { HaloAttachment } from '../types'
import { deleteAttachment, fetchAttachments } from '../lib/halo'
import { uploadAttachment } from '../lib/uploader'
import { copyText, normalizeSiteUrl } from '../lib/utils'
import { useSettingsStore } from '../stores/settings'
import { useInfiniteScroll } from '../lib/infiniteScroll'

interface AttachmentCard {
  raw: HaloAttachment
  name: string
  url: string
  thumb: string
  image: boolean
  video: boolean
  audio: boolean
  sizeLabel: string
}

const props = withDefaults(defineProps<{
  selectable?: boolean
  /** 限定可选媒体类型：图片 / 视频 / 音频；不传则显示全部附件 */
  mediaKind?: 'image' | 'video' | 'audio'
  /** 已经选中的附件地址，选中后不再允许重复选择 */
  selectedUrls?: string[]
  /** 可选上限（含已选中的），达到后不再允许多传；不传则不限制 */
  maxCount?: number
}>(), { selectable: false, mediaKind: undefined, selectedUrls: () => [], maxCount: undefined })

const emit = defineEmits<{
  select: [attachment: HaloAttachment, url: string]
  /** 再次点击已选中的附件时取消选择 */
  deselect: [url: string]
  /** 每张上传完成后立即返回（含地址），父组件可逐张自动选中（如瞬间选图）。 */
  uploaded: [items: { attachment: HaloAttachment; url: string }[]]
}>()
const settings = useSettingsStore()
const attachments = ref<HaloAttachment[]>([])
const keyword = ref('')
const loading = ref(false)
const loadingMore = ref(false)
const uploading = ref(false)
const uploadProgress = ref(0)
/** 本次上传的总数与已完成数，用于显示「已上传/总数」。 */
const uploadTotal = ref(0)
const uploadDone = ref(0)
/** 批量操作模式与已勾选的附件名称。 */
const batchMode = ref(false)
const batchSelected = ref<string[]>([])
const batchBusy = ref(false)
const hasNext = ref(false)
const fileInput = ref<HTMLInputElement>()
const showPreview = ref(false)
const preview = ref<HaloAttachment | null>(null)
const previewVideo = ref<HTMLVideoElement>()
const previewAudio = ref<HTMLAudioElement>()
let page = 1

function stopPreviewPlayback(): void {
  const video = previewVideo.value
  if (video) {
    video.pause()
    // 只 pause 标签页仍可能显示“正在播放声音”，必须卸载媒体源。
    video.removeAttribute('src')
    video.load()
  }
  const audio = previewAudio.value
  if (audio) {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }
}

function closePreview(): void {
  stopPreviewPlayback()
  showPreview.value = false
}

watch(showPreview, (visible) => {
  if (!visible) stopPreviewPlayback()
})

const accept = computed(() => {
  if (props.mediaKind === 'image') return 'image/*,.heic,.heif'
  if (props.mediaKind === 'video') return 'video/*'
  if (props.mediaKind === 'audio') return 'audio/*'
  return undefined
})

// 不向 Halo 传 accepts：部分版本的 `video/*` 通配过滤会返回空列表，
// 媒体类型统一在客户端按 mediaType 与扩展名判断。
const emptyDescription = computed(() => {
  if (props.mediaKind === 'image') return '附件库中还没有图片'
  if (props.mediaKind === 'video') return '附件库中还没有视频'
  if (props.mediaKind === 'audio') return '附件库中还没有音频'
  return '附件库中还没有文件'
})

function absoluteUrl(url?: string): string {
  if (!url) return ''
  return url.startsWith('/') ? `${normalizeSiteUrl(settings.config.siteUrl)}${url}` : url
}

function urlOf(attachment: HaloAttachment): string {
  return absoluteUrl(attachment.status?.permalink)
}

function thumbnailOf(attachment: HaloAttachment): string {
  return absoluteUrl(attachment.status?.thumbnails?.S || attachment.status?.thumbnails?.M || attachment.status?.permalink)
}

function nameOf(attachment: HaloAttachment): string {
  return attachment.spec.displayName || attachment.metadata.name
}

function isImage(attachment: HaloAttachment): boolean {
  if (attachment.spec.mediaType?.startsWith('image/')) return true
  // 部分对象存储不会回传 HEIF/HEIC 的 mediaType，用扩展名兜底。
  return /\.(heic|heif|avif|png|jpe?g|gif|webp|bmp|svg)$/i.test(nameOf(attachment))
}

function isVideo(attachment: HaloAttachment): boolean {
  if (attachment.spec.mediaType?.startsWith('video/')) return true
  return /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(nameOf(attachment))
}

function isAudio(attachment: HaloAttachment): boolean {
  if (attachment.spec.mediaType?.startsWith('audio/')) return true
  return /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(nameOf(attachment))
}

function matchesKind(attachment: HaloAttachment): boolean {
  if (!props.mediaKind) return true
  if (props.mediaKind === 'image') return isImage(attachment)
  if (props.mediaKind === 'video') return isVideo(attachment)
  return isAudio(attachment)
}

function formatSize(size?: number): string {
  if (!size) return '0 B'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

const cards = computed<AttachmentCard[]>(() => attachments.value.filter(matchesKind).map((raw) => ({
  raw,
  name: nameOf(raw),
  url: urlOf(raw),
  thumb: isImage(raw) ? thumbnailOf(raw) : '',
  image: isImage(raw),
  video: isVideo(raw),
  audio: isAudio(raw),
  sizeLabel: formatSize(raw.spec.size),
})))

/** 整体上传进度：已完成的整张 + 当前张的百分比。 */
const overallProgress = computed(() => {
  if (!uploadTotal.value) return 0
  const value = ((uploadDone.value + uploadProgress.value / 100) / uploadTotal.value) * 100
  return Math.min(100, Math.round(value))
})

/** 当前已加载列表是否全部勾选（批量全选按钮用）。 */
const allSelected = computed(() => cards.value.length > 0 && cards.value.every((card) => isBatchSelected(card)))

/** 还能再选多少个（仅设置了上限时有效）。 */
const remainingCount = computed(() => (props.maxCount === undefined ? undefined : Math.max(0, props.maxCount - props.selectedUrls.length)))

/** 只剩 1 个名额时取消多选，系统文件选择器就只能选一张。 */
const multipleSelect = computed(() => remainingCount.value === undefined || remainingCount.value !== 1)

let queryId = 0

async function fetchPage(pageNumber: number) {
  // 只取 24 个：附件库卡顿主要来自大量原图解码，减少一次性渲染量能明显顺滑。
  // 视频/音频交给服务端按 accepts 过滤（首屏即命中），服务端不支持时退回全量 + 前端筛选。
  // 图片不发 accepts：部分对象存储不回传 HEIF/HEIC 的 image/* mediaType，服务端过滤会把它们漏掉，
  // 统一拉回后由 isImage() 按扩展名兜底，确保 .heic/.heif 能正常显示。
  const accepts = props.mediaKind === 'video' ? 'video/*' : props.mediaKind === 'audio' ? 'audio/*' : undefined
  const options = { page: pageNumber, size: 24, keyword: keyword.value, accepts }
  try {
    return await fetchAttachments(settings.config, options)
  } catch (error) {
    if (!accepts) throw error
    // 个别 Halo 版本不支持 accepts 参数，退回全量列表由前端筛选。
    return fetchAttachments(settings.config, { page: pageNumber, size: 24, keyword: keyword.value })
  }
}

/** 视频/音频通常只占附件库的一小部分，命中太少时自动向后翻页，避免误显示「没有文件」。 */
async function fillMediaPages(current: number): Promise<void> {
  if (!props.mediaKind) return
  let guard = 0
  // 服务端已按 accepts 过滤时首屏就有目标类型，这里只在结果为空时兜底翻页。
  while (current === queryId && hasNext.value && guard < 8) {
    if (attachments.value.some(matchesKind)) return
    const next = await fetchPage(page + 1)
    if (current !== queryId) return
    page += 1
    attachments.value.push(...(next.items ?? []))
    hasNext.value = Boolean(next.hasNext)
    guard += 1
  }
}

async function reload(): Promise<void> {
  if (!settings.isConfigured) return
  // 用序号丢弃过期响应，避免快速刷新/搜索时旧结果覆盖新结果。
  const current = ++queryId
  loading.value = true
  page = 1
  try {
    const result = await fetchPage(1)
    if (current !== queryId) return
    attachments.value = result.items ?? []
    hasNext.value = Boolean(result.hasNext)
    loading.value = false
    await fillMediaPages(current)
  } catch (error) {
    if (current === queryId) showFailToast(error instanceof Error ? error.message : '附件加载失败')
  } finally {
    if (current === queryId) loading.value = false
  }
}

async function loadMore(): Promise<void> {
  if (loadingMore.value || loading.value || !hasNext.value) return
  const current = queryId
  const nextPage = page + 1
  loadingMore.value = true
  try {
    const result = await fetchPage(nextPage)
    if (current !== queryId) return
    page = nextPage
    attachments.value.push(...(result.items ?? []))
    hasNext.value = Boolean(result.hasNext)
  } catch (error) {
    if (current === queryId) showFailToast(error instanceof Error ? error.message : '附件加载失败')
  } finally {
    if (current === queryId) loadingMore.value = false
  }
}

const scrollSentinel = ref<HTMLElement | null>(null)

useInfiniteScroll(
  scrollSentinel,
  () => settings.config.loadMode === 'scroll',
  () => hasNext.value && !loading.value && !loadingMore.value,
  () => loadMore(),
  () => attachments.value.length,
)

function openUpload(): void {
  if (!settings.isConfigured) {
    showFailToast('请先配置 Halo 连接')
    return
  }
  if (props.selectable && props.maxCount !== undefined && props.selectedUrls.length >= props.maxCount) {
    showFailToast(`最多选择 ${props.maxCount} 个`)
    return
  }
  if (fileInput.value) {
    fileInput.value.value = ''
    fileInput.value.click()
  }
}

async function uploadFiles(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  let files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return
  if (!settings.isConfigured) {
    showFailToast('请先配置 Halo 连接')
    return
  }
  // 有上限时只允许上传剩余名额内的文件；超出时先确认，绝不静默多传。
  if (props.maxCount !== undefined) {
    const remaining = Math.max(0, props.maxCount - props.selectedUrls.length)
    if (remaining <= 0) {
      showFailToast(`最多选择 ${props.maxCount} 个`)
      return
    }
    if (files.length > remaining) {
      try {
        await showConfirmDialog({
          title: '超出可选数量',
          message: `最多还能上传 ${remaining} 个，本次选择了 ${files.length} 个。是否只上传前 ${remaining} 个？`,
          confirmButtonText: `上传前 ${remaining} 个`,
          cancelButtonText: '重新选择',
        })
      } catch {
        return
      }
      files = files.slice(0, remaining)
    }
  }
  uploading.value = true
  uploadTotal.value = files.length
  uploadDone.value = 0
  let uploadedCount = 0
  try {
    for (const file of files) {
      uploadProgress.value = 0
      const url = await uploadAttachment(file, settings.config, (value) => { uploadProgress.value = value })
      uploadDone.value += 1
      uploadProgress.value = 0
      uploadedCount += 1
      // 每张上传完成就立即通知父组件选中，不用等整批全部传完。
      emit('uploaded', [{
        attachment: {
          metadata: { name: file.name },
          spec: { displayName: file.name, mediaType: file.type },
          status: { permalink: url },
        },
        url,
      }])
    }
    showSuccessToast(`已上传 ${uploadedCount} 个附件`)
    await reload()
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '附件上传失败')
    // 已上传成功的仍需与列表同步，避免界面丢失刚上传的附件。
    if (uploadedCount) void reload()
  } finally {
    uploading.value = false
    uploadProgress.value = 0
    uploadTotal.value = 0
    uploadDone.value = 0
  }
}

function select(attachment: HaloAttachment): void {
  const url = urlOf(attachment)
  if (!url) {
    showFailToast('该附件没有可用链接')
    return
  }
  emit('select', attachment, url)
}

function urlKey(url: string): string {
  if (!url) return ''
  try {
    return new URL(url, window.location.origin).pathname
  } catch {
    return url
  }
}

function isSelected(card: AttachmentCard): boolean {
  if (!props.selectable || !card.url) return false
  const key = urlKey(card.url)
  return props.selectedUrls.some((url) => urlKey(url) === key)
}

function onCardClick(card: AttachmentCard): void {
  // 批量模式下点击卡片只切换勾选状态。
  if (batchMode.value) {
    toggleBatch(card)
    return
  }
  if (props.selectable) {
    if (isSelected(card)) {
      // 再次点击已选中的附件即取消选择。
      emit('deselect', card.url)
      return
    }
    if (props.maxCount !== undefined && props.selectedUrls.length >= props.maxCount) {
      showFailToast(`最多选择 ${props.maxCount} 个`)
      return
    }
    select(card.raw)
    return
  }
  openPreview(card.raw)
}

function isBatchSelected(card: AttachmentCard): boolean {
  return batchSelected.value.includes(card.raw.metadata.name)
}

function toggleBatch(card: AttachmentCard): void {
  const name = card.raw.metadata.name
  batchSelected.value = batchSelected.value.includes(name)
    ? batchSelected.value.filter((item) => item !== name)
    : [...batchSelected.value, name]
}

function toggleBatchMode(): void {
  batchMode.value = !batchMode.value
  batchSelected.value = []
}

function exitBatch(): void {
  batchMode.value = false
  batchSelected.value = []
}

function toggleSelectAll(): void {
  batchSelected.value = allSelected.value ? [] : cards.value.map((card) => card.raw.metadata.name)
}

async function batchCopy(): Promise<void> {
  const urls = cards.value.filter(isBatchSelected).map((card) => card.url).filter(Boolean)
  if (!urls.length) {
    showFailToast('请先选择附件')
    return
  }
  const ok = await copyText(urls.join('\n'))
  if (ok) showSuccessToast(`已复制 ${urls.length} 个链接`)
  else showFailToast('复制失败，请打开附件后手动复制地址')
}

async function batchRemove(): Promise<void> {
  const targets = cards.value.filter(isBatchSelected)
  if (!targets.length) {
    showFailToast('请先选择附件')
    return
  }
  try {
    await showConfirmDialog({
      title: `删除 ${targets.length} 个附件？`,
      message: '删除后无法恢复，已引用这些附件的文章可能无法正常显示。',
      confirmButtonText: '删除',
      confirmButtonColor: '#dc2626',
    })
  } catch {
    return
  }
  batchBusy.value = true
  let removedCount = 0
  try {
    for (const card of targets) {
      try {
        await deleteAttachment(card.raw.metadata.name, settings.config)
        removedCount += 1
      } catch {
        // 单个失败不影响其余附件继续删除
      }
    }
    const removed = new Set(targets.map((card) => card.raw.metadata.name))
    attachments.value = attachments.value.filter((item) => !removed.has(item.metadata.name))
    batchSelected.value = []
    if (removedCount === targets.length) showSuccessToast(`已删除 ${removedCount} 个附件`)
    else showFailToast(`已删除 ${removedCount} 个，${targets.length - removedCount} 个删除失败`)
  } finally {
    batchBusy.value = false
  }
}

async function copyUrl(attachment: HaloAttachment): Promise<void> {
  const url = urlOf(attachment)
  if (!url) {
    showFailToast('该附件没有可用链接')
    return
  }
  const ok = await copyText(url)
  if (ok) showSuccessToast('链接已复制')
  else showFailToast('复制失败，请长按或打开附件后复制地址')
}

function openPreview(attachment: HaloAttachment): void {
  if (!isImage(attachment) && !isVideo(attachment) && !isAudio(attachment)) {
    const url = urlOf(attachment)
    if (url) window.open(url, '_blank', 'noopener')
    return
  }
  preview.value = attachment
  showPreview.value = true
}

async function remove(attachment: HaloAttachment): Promise<void> {
  try {
    await showConfirmDialog({
      title: '删除附件？',
      message: `将删除“${nameOf(attachment)}”。已引用此附件的文章可能无法显示，且操作不可撤销。`,
      confirmButtonText: '删除',
      confirmButtonColor: '#dc2626',
    })
    await deleteAttachment(attachment.metadata.name, settings.config)
    attachments.value = attachments.value.filter((item) => item.metadata.name !== attachment.metadata.name)
    showSuccessToast('附件已删除')
  } catch (error) {
    if (error instanceof Error) showFailToast(error.message)
  }
}

// 切换图片 / 视频 / 音频后立即重新加载：组件在弹窗里是持久挂载的，
// mediaKind 变化若不触发 reload，列表会停留在上一种类型，必须手动刷新。
watch(() => props.mediaKind, () => {
  attachments.value = []
  hasNext.value = false
  page = 1
  void reload()
})

onMounted(reload)
</script>

<style scoped>
.attachment-button {
  @apply flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40;
}
.attachment-button-primary {
  @apply border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700;
}
.card-action {
  @apply flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900;
}
.attachment-card {
  content-visibility: auto;
  contain-intrinsic-size: 260px;
}
</style>
