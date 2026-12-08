<template>
  <div class="flex h-full flex-col bg-white">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-4 md:px-8">
      <div>
        <h1 class="text-base font-semibold">瞬间</h1>
        <p class="mt-0.5 text-[11px] text-zinc-400">记录此刻的想法，同步到 Halo 瞬间</p>
      </div>
      <button type="button" class="icon-button" aria-label="刷新" @click="reload"><RefreshCw :size="17" /></button>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8">
      <div class="mx-auto max-w-2xl">
        <van-empty v-if="!momentsStore.supported" image-size="88" description="当前站点未启用「瞬间」插件" />
        <template v-else>
          <section class="rounded-xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <textarea
              v-model="content"
              rows="4"
              class="w-full resize-none border-0 bg-transparent text-sm leading-6 text-zinc-800 outline-none placeholder:text-zinc-300"
              placeholder="此刻在想什么？"
              aria-label="瞬间内容"
            />
            <div v-if="media.length" class="mt-2 grid grid-cols-3 gap-2">
              <div v-for="(item, index) in media" :key="item.url" class="group relative aspect-square overflow-hidden rounded-lg border border-zinc-100">
                <img :src="item.url" alt="" class="h-full w-full object-cover" />
                <button type="button" class="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-zinc-900/70 text-white" aria-label="移除图片" @click="media.splice(index, 1)"><X :size="13" /></button>
              </div>
            </div>
            <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3">
              <div class="flex items-center gap-2">
                <button type="button" class="moment-tool" @click="showLibrary = true"><Images :size="15" /> 图片</button>
                <select v-model="visible" class="moment-tool" aria-label="可见范围">
                  <option value="PUBLIC">公开</option>
                  <option value="PRIVATE">仅自己可见</option>
                </select>
              </div>
              <button type="button" class="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-40" :disabled="publishing || !canPublish" @click="publish">
                {{ publishing ? '发布中…' : '发布瞬间' }}
              </button>
            </div>
          </section>

          <div v-if="loading && !items.length" class="flex justify-center py-12"><van-loading size="22" /></div>
          <van-empty v-else-if="!items.length" image-size="80" description="还没有瞬间，写下第一条吧" />
          <section v-else class="mt-5 space-y-3">
            <article v-for="entry in items" :key="entry.moment.metadata.name" class="rounded-xl border border-zinc-200/80 bg-white p-4 shadow-sm">
              <div class="flex items-center justify-between gap-3 text-[11px] text-zinc-400">
                <span>{{ entry.owner?.displayName || entry.moment.spec.owner || '我' }} · {{ formatDate(entry.moment.spec.releaseTime || entry.moment.metadata.creationTimestamp) }}</span>
                <span class="flex items-center gap-2">
                  <span v-if="entry.moment.spec.visible === 'PRIVATE'" class="rounded-full bg-zinc-100 px-2 py-0.5">私密</span>
                  <a v-if="entry.moment.status?.permalink" :href="permalink(entry)" target="_blank" rel="noopener" class="hover:text-zinc-700" title="查看原文"><ExternalLink :size="13" /></a>
                  <button type="button" class="hover:text-red-500" aria-label="删除瞬间" @click="remove(entry)"><Trash2 :size="13" /></button>
                </span>
              </div>
              <!-- 内容来自本人 Halo 站点，与文章正文同一信任级别 -->
              <div v-if="entry.moment.spec.content.html" class="moment-content mt-3 text-sm leading-6 text-zinc-700" v-html="entry.moment.spec.content.html" />
              <p v-else class="mt-3 whitespace-pre-wrap text-sm leading-6 text-zinc-700">{{ entry.moment.spec.content.raw }}</p>
              <div v-if="photosOf(entry).length" class="mt-3 grid gap-2" :class="photosOf(entry).length > 1 ? 'grid-cols-3' : 'grid-cols-1'">
                <img v-for="photo in photosOf(entry)" :key="photo.url" :src="photo.url" alt="" loading="lazy" class="w-full rounded-lg border border-zinc-100 object-cover" />
              </div>
            </article>
            <div v-if="hasNext" class="flex justify-center pb-4">
              <button type="button" class="moment-tool" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '加载中…' : '加载更多' }}</button>
            </div>
          </section>
        </template>
      </div>
    </div>

    <van-popup v-model:show="showLibrary" position="bottom" round teleport="body" class="library-popup">
      <div class="flex h-[70dvh] flex-col">
        <header class="flex h-12 shrink-0 items-center justify-between border-b border-zinc-100 px-4">
          <h2 class="text-sm font-semibold">选择图片</h2>
          <button type="button" class="icon-button" aria-label="关闭" @click="showLibrary = false"><X :size="17" /></button>
        </header>
        <AttachmentLibrary class="min-h-0 flex-1" selectable media-kind="image" @select="onSelectImage" />
      </div>
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import { ExternalLink, Images, RefreshCw, Trash2, X } from 'lucide-vue-next'
import AttachmentLibrary from '../components/AttachmentLibrary.vue'
import type { HaloAttachment } from '../types'
import { createMoment, deleteMoment, fetchMoments, type ListedMoment, type MomentMedia } from '../lib/moments'
import { useSettingsStore } from '../stores/settings'
import { useAuthStore } from '../stores/auth'
import { useMomentsStore } from '../stores/moments'

const settings = useSettingsStore()
const auth = useAuthStore()
const momentsStore = useMomentsStore()

const content = ref('')
const visible = ref<'PUBLIC' | 'PRIVATE'>('PUBLIC')
const media = ref<MomentMedia[]>([])
const publishing = ref(false)
const showLibrary = ref(false)

const items = ref<ListedMoment[]>([])
const loading = ref(false)
const loadingMore = ref(false)
const hasNext = ref(false)
let page = 1

const canPublish = computed(() => Boolean(content.value.trim() || media.value.length))

function photosOf(entry: ListedMoment): MomentMedia[] {
  return (entry.moment.spec.content.medium ?? []).filter((item) => item.type === 'PHOTO' && item.url)
}

function formatDate(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('zh-CN', { hour12: false })
}

function permalink(entry: ListedMoment): string {
  const raw = entry.moment.status?.permalink ?? ''
  if (/^https?:\/\//i.test(raw)) return raw
  return `${settings.config.siteUrl.replace(/\/$/, '')}${raw.startsWith('/') ? raw : `/${raw}`}`
}

function onSelectImage(_attachment: HaloAttachment, url: string): void {
  media.value.push({ type: 'PHOTO', url })
  showLibrary.value = false
}

async function publish(): Promise<void> {
  if (!canPublish.value || publishing.value) return
  publishing.value = true
  try {
    const text = content.value.trim()
    const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const paragraphs = escaped.split(/\n{2,}/).map((part) => `<p>${part.replace(/\n/g, '<br />')}</p>`).join('')
    const images = media.value.map((item) => `<p><img src="${item.url}" alt="" /></p>`).join('')
    await createMoment(settings.config, {
      raw: text,
      html: `${paragraphs}${images}`,
      owner: auth.username,
      visible: visible.value,
      medium: media.value,
    })
    content.value = ''
    media.value = []
    showSuccessToast('瞬间已发布')
    await reload()
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '发布失败')
  } finally {
    publishing.value = false
  }
}

async function remove(entry: ListedMoment): Promise<void> {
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

onMounted(async () => {
  await momentsStore.detect()
  await reload()
})
</script>

<style scoped>
.moment-tool {
  @apply flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-600 transition hover:bg-zinc-50;
}

.moment-content :deep(p) {
  margin: 0 0 0.5em;
}

.moment-content :deep(img) {
  max-width: 100%;
  border-radius: 8px;
}
</style>
