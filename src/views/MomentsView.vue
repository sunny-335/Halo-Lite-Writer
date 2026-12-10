<template>
  <div class="flex h-full flex-col bg-white">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-4 md:px-8">
      <div>
        <h1 class="text-base font-semibold">瞬间</h1>
        <p class="mt-0.5 text-[11px] text-zinc-400">记录此刻的想法</p>
      </div>
      <button type="button" class="icon-button" aria-label="刷新" @click="reload"><RefreshCw :size="17" :class="{ 'animate-spin': loading }" /></button>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8">
      <div class="mx-auto max-w-2xl">
        <van-empty v-if="!momentsStore.supported" image-size="88" description="当前站点未启用「瞬间」插件" />
        <template v-else>
          <!-- 发布新瞬间（编辑已发布内容时，改为在下方对应的卡片内就地编辑） -->
          <section v-if="!editing" class="rounded-xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <textarea
              v-model="content"
              rows="4"
              class="w-full resize-none border-0 bg-transparent text-sm leading-6 text-zinc-800 outline-none placeholder:text-zinc-300"
              placeholder="此刻在想什么？"
              aria-label="瞬间内容"
            />
            <div ref="mediaGrid" v-show="media.length" class="mt-2 grid grid-cols-3 gap-2">
              <div v-for="(item, index) in media" :key="item.url" class="group relative aspect-square overflow-hidden rounded-lg border border-zinc-100">
                <img :src="item.url" alt="" class="pointer-events-none h-full w-full object-cover" />
                <span class="moment-index pointer-events-none absolute left-1.5 top-1.5 rounded bg-zinc-900/60 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition group-hover:opacity-100">{{ index + 1 }}</span>
                <button type="button" class="moment-remove absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-zinc-900/70 text-white" aria-label="移除图片" @click="media.splice(index, 1)"><X :size="13" /></button>
              </div>
            </div>
            <div class="mt-3 flex items-center gap-1.5 border-t border-zinc-100 pt-3">
              <button type="button" class="moment-tool shrink-0" @click="showLibrary = true">
                <Images :size="15" /> 图片{{ media.length ? ` ${media.length}/${MAX_IMAGES}` : '' }}
              </button>
              <button type="button" class="moment-tool min-w-0 truncate" @click="openTimePicker"><CalendarClock :size="15" class="shrink-0" /> <span class="truncate">{{ releaseLabel }}</span></button>
              <button
                type="button"
                class="moment-tool w-9 shrink-0 items-center justify-center px-0 md:w-8"
                :class="visible === 'PRIVATE' ? 'text-red-500' : 'text-emerald-600'"
                :aria-pressed="visible === 'PRIVATE'"
                :title="visible === 'PRIVATE' ? '私有访问' : '公开访问'"
                :aria-label="visible === 'PRIVATE' ? '当前私有访问，点击切换为公开' : '当前公开访问，点击切换为私有'"
                @click="visible = visible === 'PRIVATE' ? 'PUBLIC' : 'PRIVATE'"
              >
                <EyeOff v-if="visible === 'PRIVATE'" :size="15" />
                <Eye v-else :size="15" />
              </button>
              <div class="ml-auto flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  class="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
                  :disabled="submitting || !canSubmit"
                  @click="submit"
                >
                  {{ submitting ? '提交中…' : '发布瞬间' }}
                </button>
              </div>
            </div>
          </section>

          <div v-if="loading && !items.length" class="flex justify-center py-12"><van-loading size="22" /></div>
          <van-empty v-else-if="!items.length" image-size="80" description="还没有瞬间，写下第一条吧" />
          <section v-else class="mt-5 space-y-1">
            <article
              v-for="entry in items"
              :key="entry.moment.metadata.name"
              class="moment-item rounded-xl px-1 py-3 transition"
              :class="editing?.moment.metadata.name === entry.moment.metadata.name ? 'moment-edit-card bg-zinc-50/80 ring-1 ring-zinc-200' : 'hover:bg-zinc-50/70'"
            >
              <!-- 编辑态：当前这张卡片就地变成编辑区 -->
              <div v-if="editing?.moment.metadata.name === entry.moment.metadata.name" class="rounded-xl bg-white p-3">
                <textarea
                  v-model="content"
                  rows="4"
                  class="w-full resize-none border-0 bg-transparent text-sm leading-6 text-zinc-800 outline-none placeholder:text-zinc-300"
                  placeholder="此刻在想什么？"
                  aria-label="瞬间内容"
                />
                <div v-show="media.length" class="mt-2 grid grid-cols-3 gap-2">
                  <div v-for="(item, index) in media" :key="item.url" class="group relative aspect-square overflow-hidden rounded-lg border border-zinc-100">
                    <img :src="item.url" alt="" class="pointer-events-none h-full w-full object-cover" />
                    <span class="moment-index pointer-events-none absolute left-1.5 top-1.5 rounded bg-zinc-900/60 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition group-hover:opacity-100">{{ index + 1 }}</span>
                    <button type="button" class="moment-remove absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-zinc-900/70 text-white" aria-label="移除图片" @click="media.splice(index, 1)"><X :size="13" /></button>
                  </div>
                </div>
                <div class="mt-3 flex items-center gap-1.5 border-t border-zinc-100 pt-3">
                  <button type="button" class="moment-tool shrink-0" @click="showLibrary = true">
                    <Images :size="15" /> 图片{{ media.length ? ` ${media.length}/${MAX_IMAGES}` : '' }}
                  </button>
                  <button type="button" class="moment-tool min-w-0 truncate" @click="openTimePicker"><CalendarClock :size="15" class="shrink-0" /> <span class="truncate">{{ releaseLabel }}</span></button>
                  <button
                    type="button"
                    class="moment-tool w-9 shrink-0 items-center justify-center px-0 md:w-8"
                    :class="visible === 'PRIVATE' ? 'text-red-500' : 'text-emerald-600'"
                    :aria-pressed="visible === 'PRIVATE'"
                    :title="visible === 'PRIVATE' ? '私有访问' : '公开访问'"
                    :aria-label="visible === 'PRIVATE' ? '当前私有访问，点击切换为公开' : '当前公开访问，点击切换为私有'"
                    @click="visible = visible === 'PRIVATE' ? 'PUBLIC' : 'PRIVATE'"
                  >
                    <EyeOff v-if="visible === 'PRIVATE'" :size="15" />
                    <Eye v-else :size="15" />
                  </button>
                  <div class="ml-auto flex shrink-0 items-center gap-2">
                    <button type="button" class="moment-tool" @click="cancelEdit">取消</button>
                    <button type="button" class="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-40" :disabled="submitting || !canSubmit" @click="submit">
                      {{ submitting ? '提交中…' : '保存修改' }}
                    </button>
                  </div>
                </div>
              </div>

              <div v-else class="flex gap-3">
                <img v-if="entry.owner?.avatar" :src="avatarOf(entry)" alt="" class="h-9 w-9 shrink-0 rounded-full object-cover" />
                <span v-else class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-medium text-zinc-600">{{ authorOf(entry).slice(0, 1) }}</span>

                <div class="min-w-0 flex-1">
                  <header class="flex items-center gap-2">
                    <span class="truncate text-sm font-medium text-zinc-800">{{ authorOf(entry) }}</span>
                    <span class="shrink-0 text-[11px] text-zinc-400">{{ timeAgo(entry) }}</span>
                    <div class="relative ml-auto shrink-0">
                      <button type="button" class="moment-menu-button" aria-label="更多操作" @click.stop="toggleMenu(entry)">
                        <MoreHorizontal :size="16" />
                      </button>
                      <div v-if="openMenu === entry.moment.metadata.name" class="moment-menu" @click.stop>
                        <button type="button" class="moment-menu-item" @click="startEdit(entry)"><Pencil :size="13" /> 编辑</button>
                        <button type="button" class="moment-menu-item text-red-500" @click="remove(entry)"><Trash2 :size="13" /> 删除</button>
                      </div>
                    </div>
                  </header>

                  <div class="mt-1 cursor-pointer" @click="openDetail(entry)">
                    <div v-if="entry.moment.spec.content.html" class="moment-content text-sm leading-6 text-zinc-700" v-html="entry.moment.spec.content.html" />
                    <p v-else class="whitespace-pre-wrap text-sm leading-6 text-zinc-700">{{ entry.moment.spec.content.raw }}</p>
                    <div v-if="photosOf(entry).length" class="mt-2 grid gap-1.5" :class="photosOf(entry).length === 1 ? 'max-w-[72%] grid-cols-1' : 'grid-cols-3'">
                      <img
                        v-for="(photo, index) in photosOf(entry)"
                        :key="photo.url"
                        :src="photo.url"
                        alt=""
                        loading="lazy"
                        class="w-full cursor-zoom-in rounded-lg border border-zinc-100 object-cover"
                        :class="photosOf(entry).length === 1 ? 'aspect-[4/3]' : 'aspect-square'"
                        @click.stop="previewPhoto(entry, index)"
                      />
                    </div>
                  </div>

                  <footer class="mt-2 flex items-center gap-4 text-[11px] text-zinc-400">
                    <span class="flex items-center gap-1"><Heart :size="13" /> {{ entry.stats?.upvote ?? 0 }}</span>
                    <button type="button" class="flex items-center gap-1 transition hover:text-zinc-700" :aria-label="`查看评论，共 ${entry.stats?.totalComment ?? 0} 条`" @click="openMomentComments(entry)">
                      <MessageCircle :size="13" /> {{ entry.stats?.totalComment ?? 0 }}
                    </button>
                    <span v-if="entry.moment.spec.visible === 'PRIVATE'" class="rounded-full bg-zinc-100 px-2 py-0.5">私密</span>
                    <a v-if="entry.moment.status?.permalink" :href="permalink(entry)" target="_blank" rel="noopener" class="ml-auto hover:text-zinc-700" title="查看原文"><ExternalLink :size="13" /></a>
                  </footer>
                </div>
              </div>
            </article>
            <div ref="scrollSentinel" aria-hidden="true" class="h-px w-full"></div>
            <div v-if="hasNext && settings.config.loadMode === 'click'" class="flex justify-center pb-4">
              <button type="button" class="moment-tool" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '加载中…' : '加载更多' }}</button>
            </div>
            <p v-else-if="loadingMore" class="pb-4 text-center text-[11px] text-zinc-400">加载中…</p>
          </section>
        </template>
      </div>
    </div>

    <!-- 选图（已选中的附件显示为不可再次选择） -->
    <van-popup v-model:show="showLibrary" position="bottom" round teleport="body">
      <div class="flex h-[72dvh] flex-col">
        <header class="flex h-12 shrink-0 items-center justify-between border-b border-zinc-100 px-4">
          <h2 class="text-sm font-semibold">选择图片（{{ media.length }}/{{ MAX_IMAGES }}）</h2>
          <button type="button" class="icon-button" aria-label="关闭" @click="showLibrary = false"><X :size="17" /></button>
        </header>
        <AttachmentLibrary
          class="min-h-0 flex-1"
          selectable
          ordered
          media-kind="image"
          :selected-urls="selectedUrls"
          :max-count="MAX_IMAGES"
          @select="onSelectImage"
          @deselect="onDeselectImage"
          @uploaded="onUploadedImages"
        />
      </div>
    </van-popup>

    <!-- 发布时间 -->
    <van-popup v-model:show="showTimePicker" position="bottom" round teleport="body">
      <div class="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <div class="flex items-center justify-between">
          <span class="text-sm font-semibold text-zinc-800">发布时间</span>
          <button type="button" class="text-xs text-zinc-500 underline-offset-2 hover:underline" @click="resetReleaseTime">恢复当前时间</button>
        </div>

        <!-- 桌面端：直接输入日期与时间 -->
        <div class="mt-4 hidden gap-3 md:flex">
          <input v-model="nativeDate" type="date" class="time-field flex-1" :min="minDateText" aria-label="发布日期" />
          <input v-model="nativeTime" type="time" class="time-field flex-1" aria-label="发布时间" />
        </div>

        <!-- 移动端：滚轮选择；桌面端鼠标滚轮也会逐格调整 -->
        <div class="md:hidden">
          <van-picker-group
            :tabs="['日期', '时间']"
            next-step-text="下一步"
            @confirm="confirmReleaseTime"
            @cancel="showTimePicker = false"
          >
            <div @wheel="onWheel('date', $event)">
              <van-date-picker v-model="pickerDate" :show-toolbar="false" :min-date="minDate" />
            </div>
            <div @wheel="onWheel('time', $event)">
              <van-time-picker v-model="pickerTime" :show-toolbar="false" />
            </div>
          </van-picker-group>
        </div>

        <p class="mt-3 text-center text-[11px] text-zinc-400">当前：{{ formatDateTime(releaseAt) }}</p>

        <div class="mt-3 hidden gap-2 md:flex">
          <button type="button" class="moment-tool h-10 flex-1 justify-center" @click="showTimePicker = false">取消</button>
          <button type="button" class="h-10 flex-1 rounded-lg bg-zinc-900 text-xs font-medium text-white" @click="confirmReleaseTime">确定</button>
        </div>
      </div>
    </van-popup>

    <!-- 详情预览 -->
    <van-popup v-model:show="showDetail" position="center" round teleport="body" class="w-[min(94vw,560px)]" destroy-on-close>
      <div v-if="detailEntry" class="flex max-h-[86dvh] flex-col">
        <div class="flex items-center gap-2 border-b border-zinc-100 px-4 py-3">
          <span class="text-sm font-medium">{{ authorOf(detailEntry) }}</span>
          <span class="text-[11px] text-zinc-400">{{ timeAgo(detailEntry) }}</span>
          <button type="button" class="icon-button ml-auto" aria-label="关闭预览" @click="showDetail = false"><X :size="18" /></button>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div v-if="detailEntry.moment.spec.content.html" class="moment-content text-sm leading-6 text-zinc-700" v-html="detailEntry.moment.spec.content.html" />
          <p v-else class="whitespace-pre-wrap text-sm leading-6 text-zinc-700">{{ detailEntry.moment.spec.content.raw }}</p>
          <div v-if="photosOf(detailEntry).length" class="mt-3 grid grid-cols-2 gap-2">
            <img
              v-for="(photo, index) in photosOf(detailEntry)"
              :key="photo.url"
              :src="photo.url"
              alt=""
              class="w-full cursor-zoom-in rounded-lg border border-zinc-100 object-cover"
              @click="previewPhoto(detailEntry, index)"
            />
          </div>
        </div>
        <div class="flex items-center gap-3 border-t border-zinc-100 px-4 py-3 text-[11px] text-zinc-400">
          <span class="flex items-center gap-1"><Heart :size="13" /> {{ detailEntry.stats?.upvote ?? 0 }}</span>
          <button type="button" class="flex items-center gap-1 transition hover:text-zinc-700" @click="openMomentComments(detailEntry)">
            <MessageCircle :size="13" /> {{ detailEntry.stats?.totalComment ?? 0 }}
          </button>
          <a v-if="detailEntry.moment.status?.permalink" :href="permalink(detailEntry)" target="_blank" rel="noopener" class="ml-auto hover:text-zinc-700">查看原文</a>
        </div>
      </div>
    </van-popup>

    <CommentListDialog
      v-model:show="commentTarget.show"
      kind="Moment"
      group="moment.halo.run"
      :name="commentTarget.name"
      :title="commentTarget.title"
      @replied="onReplied"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { showConfirmDialog, showFailToast, showImagePreview, showSuccessToast } from 'vant'
import { CalendarClock, ExternalLink, Eye, EyeOff, Heart, Images, MessageCircle, MoreHorizontal, Pencil, RefreshCw, Trash2, X } from 'lucide-vue-next'
import type Sortable from 'sortablejs'
import type { HaloAttachment } from '../types'
import { createMoment, deleteMoment, fetchMoments, updateMoment, type ListedMoment, type MomentMedia } from '../lib/moments'
import { useSettingsStore } from '../stores/settings'
import { useAuthStore } from '../stores/auth'
import { useMomentsStore } from '../stores/moments'
import { useInfiniteScroll } from '../lib/infiniteScroll'

// 附件库只在打开选图时才会用到，异步加载避免拖慢瞬间页首屏。
const AttachmentLibrary = defineAsyncComponent(() => import('../components/AttachmentLibrary.vue'))
const CommentListDialog = defineAsyncComponent(() => import('../components/CommentListDialog.vue'))

const MAX_IMAGES = 9

const settings = useSettingsStore()
const auth = useAuthStore()
const momentsStore = useMomentsStore()

const content = ref('')
const visible = ref<'PUBLIC' | 'PRIVATE'>('PUBLIC')
const media = ref<MomentMedia[]>([])
const submitting = ref(false)
const showLibrary = ref(false)
const mediaGrid = ref<HTMLElement>()
const editing = ref<ListedMoment | null>(null)

const items = ref<ListedMoment[]>([])
const loading = ref(false)
const loadingMore = ref(false)
const hasNext = ref(false)
let page = 1

const showDetail = ref(false)
const detailEntry = ref<ListedMoment | null>(null)
const openMenu = ref('')
const commentTarget = ref({ show: false, name: '', title: '瞬间评论' })

function openMomentComments(entry: ListedMoment): void {
  commentTarget.value = { show: true, name: entry.moment.metadata.name, title: '瞬间评论' }
}

/** 回复成功后同步刷新瞬间卡片与详情里展示的评论数。 */
function onReplied(): void {
  const name = commentTarget.value.name
  const bump = (entry: ListedMoment): void => {
    if (entry.moment.metadata.name !== name) return
    if (!entry.stats) entry.stats = {}
    entry.stats.totalComment = (entry.stats.totalComment ?? 0) + 1
    entry.stats.approvedComment = (entry.stats.approvedComment ?? 0) + 1
  }
  for (const entry of items.value) bump(entry)
  if (detailEntry.value) bump(detailEntry.value)
}

const showTimePicker = ref(false)
const releaseAt = ref(new Date())
const minDate = new Date(new Date().getFullYear(), 0, 1)
const pad = (value: number) => String(value).padStart(2, '0')

function dateParts(date: Date): string[] {
  return [String(date.getFullYear()), pad(date.getMonth() + 1), pad(date.getDate())]
}

function timeParts(date: Date): string[] {
  return [pad(date.getHours()), pad(date.getMinutes())]
}

function toDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function toTimeInput(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const pickerDate = ref<string[]>(dateParts(releaseAt.value))
const pickerTime = ref<string[]>(timeParts(releaseAt.value))
/** 桌面端用原生输入框选日期时间：Vant 选择器只监听触摸事件，鼠标拖不动。 */
const nativeDate = ref(toDateInput(releaseAt.value))
const nativeTime = ref(toTimeInput(releaseAt.value))
const minDateText = toDateInput(minDate)

const selectedUrls = computed(() => media.value.map((item) => item.url))
const canSubmit = computed(() => Boolean(content.value.trim() || media.value.length))
const releaseLabel = computed(() => {
  const now = Date.now()
  const gap = releaseAt.value.getTime() - now
  if (Math.abs(gap) < 60_000) return '发布于刚刚'
  return `发布于 ${formatDateTime(releaseAt.value)}`
})

function formatDateTime(date: Date): string {
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function photosOf(entry: ListedMoment): MomentMedia[] {
  return (entry.moment.spec.content.medium ?? []).filter((item) => item.type === 'PHOTO' && item.url)
}

function authorOf(entry: ListedMoment): string {
  return entry.owner?.displayName || entry.moment.spec.owner || auth.username || '我'
}

function avatarOf(entry: ListedMoment): string {
  const avatar = entry.owner?.avatar ?? ''
  if (!avatar) return ''
  return /^https?:\/\//i.test(avatar) ? avatar : `${settings.config.siteUrl.replace(/\/$/, '')}${avatar.startsWith('/') ? avatar : `/${avatar}`}`
}

function timeAgo(entry: ListedMoment): string {
  const raw = entry.moment.spec.releaseTime || entry.moment.metadata.creationTimestamp
  if (!raw) return ''
  const date = new Date(raw)
  const gap = Date.now() - date.getTime()
  if (Number.isNaN(gap)) return ''
  // 定时发布：还没到发布时间，直接显示计划时间，避免出现「刚刚」这种错误描述。
  if (gap < 0) return formatDateTime(date)
  const minutes = Math.floor(gap / 60_000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} 天前`
  return date.toLocaleDateString('zh-CN')
}

function permalink(entry: ListedMoment): string {
  const raw = entry.moment.status?.permalink ?? ''
  if (/^https?:\/\//i.test(raw)) return raw
  return `${settings.config.siteUrl.replace(/\/$/, '')}${raw.startsWith('/') ? raw : `/${raw}`}`
}

function previewPhoto(entry: ListedMoment, index: number): void {
  const photos = photosOf(entry)
  if (!photos.length) return
  showImagePreview({ images: photos.map((photo) => photo.url), startPosition: index, closeable: true })
}

function openDetail(entry: ListedMoment): void {
  if (openMenu.value) {
    openMenu.value = ''
    return
  }
  detailEntry.value = entry
  showDetail.value = true
}

function toggleMenu(entry: ListedMoment): void {
  const name = entry.moment.metadata.name
  openMenu.value = openMenu.value === name ? '' : name
}

function onSelectImage(_attachment: HaloAttachment, url: string): void {
  if (media.value.length >= MAX_IMAGES) {
    showFailToast(`最多选择 ${MAX_IMAGES} 张图片`)
    return
  }
  if (media.value.some((item) => item.url === url)) {
    showFailToast('该图片已选择')
    return
  }
  media.value.push({ type: 'PHOTO', url })
}

// 附件库上传完成后，按上传顺序自动选中刚上传的图片，省去手动点选。
function onUploadedImages(items: { attachment: HaloAttachment; url: string }[]): void {
  for (const item of items) onSelectImage(item.attachment, item.url)
}

/** 在附件库里再次点击已选中的图片时取消选择。 */
function onDeselectImage(url: string): void {
  media.value = media.value.filter((item) => item.url !== url)
}

function syncPickerFromRelease(): void {
  pickerDate.value = dateParts(releaseAt.value)
  pickerTime.value = timeParts(releaseAt.value)
  nativeDate.value = toDateInput(releaseAt.value)
  nativeTime.value = toTimeInput(releaseAt.value)
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

/** Vant 选择器只响应触摸，桌面端补上鼠标滚轮逐格调整。 */
function onWheel(kind: 'date' | 'time', event: WheelEvent): void {
  const column = (event.target as HTMLElement | null)?.closest('.van-picker-column')
  if (!(column instanceof HTMLElement) || !column.parentElement) return
  const index = Array.from(column.parentElement.children).indexOf(column)
  if (index < 0) return
  event.preventDefault()
  const step = event.deltaY > 0 ? 1 : -1
  if (kind === 'date') stepDate(index, step)
  else stepTime(index, step)
}

function stepDate(index: number, step: number): void {
  const [year, month, day] = pickerDate.value.map(Number)
  let nextYear = year
  let nextMonth = month
  let nextDay = day
  if (index === 0) nextYear = Math.max(minDate.getFullYear(), year + step)
  if (index === 1) nextMonth = month + step > 12 ? 1 : month + step < 1 ? 12 : month + step
  if (index === 2) nextDay = day + step
  nextDay = Math.min(Math.max(nextDay, 1), daysInMonth(nextYear, nextMonth))
  pickerDate.value = [String(nextYear), pad(nextMonth), pad(nextDay)]
}

function stepTime(index: number, step: number): void {
  const [hour, minute] = pickerTime.value.map(Number)
  const nextHour = index === 0 ? (hour + step + 24) % 24 : hour
  const nextMinute = index === 1 ? (minute + step + 60) % 60 : minute
  pickerTime.value = [pad(nextHour), pad(nextMinute)]
}

function openTimePicker(): void {
  syncPickerFromRelease()
  showTimePicker.value = true
}

function resetReleaseTime(): void {
  releaseAt.value = new Date()
  syncPickerFromRelease()
  showTimePicker.value = false
}

function isDesktopLayout(): boolean {
  return window.matchMedia('(min-width: 768px)').matches
}

function confirmReleaseTime(): void {
  let next: Date
  if (isDesktopLayout()) {
    if (!nativeDate.value || !nativeTime.value) {
      showFailToast('请选择日期和时间')
      return
    }
    next = new Date(`${nativeDate.value}T${nativeTime.value}:00`)
  } else {
    const now = new Date()
    const year = Number(pickerDate.value[0]) || now.getFullYear()
    const month = Number(pickerDate.value[1]) || 1
    const day = Number(pickerDate.value[2]) || 1
    const hour = Number(pickerTime.value[0]) || 0
    const minute = Number(pickerTime.value[1]) || 0
    next = new Date(year, month - 1, day, hour, minute, 0, 0)
  }
  if (Number.isNaN(next.getTime())) {
    showFailToast('发布时间不合法')
    return
  }
  releaseAt.value = next
  showTimePicker.value = false
}

function buildPayload() {
  const text = content.value.trim()
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const paragraphs = escaped.split(/\n{2,}/).map((part) => `<p>${part.replace(/\n/g, '<br />')}</p>`).join('')
  // 图片只放在 medium 里：Halo 的瞬间卡片会用 medium 渲染九宫格，
  // 若同时写进 html 就会出现「正文一张 + 宫格一张」的重复。
  return {
    raw: text,
    html: paragraphs,
    visible: visible.value,
    releaseTime: releaseAt.value.toISOString(),
    medium: [...media.value],
  }
}

async function submit(): Promise<void> {
  if (!canSubmit.value || submitting.value) return
  submitting.value = true
  try {
    const payload = buildPayload()
    if (editing.value) {
      await updateMoment(settings.config, editing.value.moment, payload)
      showSuccessToast('瞬间已更新')
    } else {
      await createMoment(settings.config, { ...payload, owner: auth.username })
      showSuccessToast('瞬间已发布')
    }
    resetComposer()
    await reload()
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '发布失败')
  } finally {
    submitting.value = false
  }
}

function resetComposer(): void {
  content.value = ''
  media.value = []
  editing.value = null
  visible.value = 'PUBLIC'
  releaseAt.value = new Date()
}

function cancelEdit(): void {
  resetComposer()
}

async function startEdit(entry: ListedMoment): Promise<void> {
  openMenu.value = ''
  editing.value = entry
  content.value = entry.moment.spec.content.raw ?? ''
  media.value = [...new Set(photosOf(entry).map((item) => item.url))].map((url) => ({ type: 'PHOTO' as const, url }))
  visible.value = entry.moment.spec.visible === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC'
  releaseAt.value = entry.moment.spec.releaseTime ? new Date(entry.moment.spec.releaseTime) : new Date()
  // 卡片就地展开为编辑区后，把它滚动到可视区域中央，避免用户找不到。
  await nextTick()
  document.querySelector('.moment-edit-card')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

async function remove(entry: ListedMoment): Promise<void> {
  openMenu.value = ''
  try {
    await showConfirmDialog({
      title: '删除这条瞬间？',
      message: '删除后无法恢复。',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      confirmButtonColor: '#dc2626',
    })
  } catch {
    return
  }
  try {
    await deleteMoment(settings.config, entry.moment.metadata.name)
    items.value = items.value.filter((item) => item.moment.metadata.name !== entry.moment.metadata.name)
    if (editing.value?.moment.metadata.name === entry.moment.metadata.name) resetComposer()
    showSuccessToast('已删除')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '删除失败')
  }
}

async function reload(): Promise<void> {
  if (!momentsStore.supported) return
  loading.value = true
  page = 1
  try {
    const result = await fetchMoments(settings.config, { page: 1 })
    items.value = result.items ?? []
    hasNext.value = Boolean(result.hasNext)
    // 编辑中的瞬间如果已不在当前列表（被删除或移出分页），退出编辑态。
    const editingName = editing.value?.moment.metadata.name
    if (editingName && !items.value.some((item) => item.moment.metadata.name === editingName)) resetComposer()
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '加载失败')
  } finally {
    loading.value = false
  }
}

async function loadMore(): Promise<void> {
  if (loadingMore.value || !hasNext.value) return
  loadingMore.value = true
  try {
    const result = await fetchMoments(settings.config, { page: page + 1 })
    page += 1
    items.value.push(...(result.items ?? []))
    hasNext.value = Boolean(result.hasNext)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '加载失败')
  } finally {
    loadingMore.value = false
  }
}

const scrollSentinel = ref<HTMLElement | null>(null)

useInfiniteScroll(
  scrollSentinel,
  () => settings.config.loadMode === 'scroll',
  () => hasNext.value && !loading.value && !loadingMore.value,
  () => loadMore(),
  () => items.value.length,
)

function onDocumentClick(): void {
  if (openMenu.value) openMenu.value = ''
}

let sortable: Sortable | null = null

onMounted(async () => {
  document.addEventListener('click', onDocumentClick)
  await momentsStore.detect()
  await reload()
  await nextTick()
  const grid = mediaGrid.value
  if (!grid) return
  // 拖拽排序只在选完图片后才有意义，动态引入避免首屏解析 sortablejs。
  const { default: SortableFactory } = await import('sortablejs')
  sortable = SortableFactory.create(grid, {
    animation: 150,
    // 用统一拖拽影子挂到 body，避免被块内容器裁切；序号不属于拖拽内容。
    forceFallback: true,
    fallbackOnBody: true,
    fallbackTolerance: 3,
    ghostClass: 'moment-ghost',
    onStart: (event) => event.item.classList.add('moment-dragging'),
    onEnd: ({ oldIndex, newIndex, item }) => {
      item.classList.remove('moment-dragging')
      if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return
      const next = [...media.value]
      const [moved] = next.splice(oldIndex, 1)
      next.splice(newIndex, 0, moved)
      media.value = next
    },
  })
})

onBeforeRouteLeave(() => {
  resetComposer()
})

onBeforeUnmount(() => {
  sortable?.destroy()
  sortable = null
  document.removeEventListener('click', onDocumentClick)
})
</script>

<style scoped>
.moment-tool {
  @apply flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40 md:h-8 md:px-2.5;
}

.time-field {
  @apply h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-800 outline-none transition focus:border-zinc-500 focus:bg-white;
}

/* 长列表里每张瞬间卡片都包含图片，交给浏览器按需渲染可显著减少滚动卡顿 */
.moment-item {
  content-visibility: auto;
  contain-intrinsic-size: 140px;
}

.moment-menu-button {
  @apply flex h-9 w-9 items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 md:h-7 md:w-7;
}

.moment-menu {
  @apply absolute right-0 top-8 z-20 w-28 rounded-xl border border-zinc-200 bg-white p-1 shadow-xl;
}

.moment-menu-item {
  @apply flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-zinc-600 transition hover:bg-zinc-100;
}

.moment-content :deep(p) {
  margin: 0 0 0.5em;
}

.moment-content :deep(p:last-child) {
  margin-bottom: 0;
}

.moment-content :deep(img) {
  max-width: 100%;
  border-radius: 8px;
}

.moment-content :deep(a) {
  text-decoration: underline;
}

.moment-dragging .moment-index {
  opacity: 0 !important;
}

.moment-dragging .moment-remove {
  display: none;
}

.moment-ghost {
  opacity: 0.4;
}
</style>
