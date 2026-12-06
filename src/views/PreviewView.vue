<template>
  <section class="flex h-full min-h-0 flex-col bg-[#f4f4f5]">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/70 bg-white px-4 md:px-8">
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <h1 class="text-lg font-semibold tracking-tight">预览</h1>
          <span class="hidden rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] text-zinc-500 sm:inline">{{ themeName }}</span>
        </div>
        <p class="mt-0.5 truncate text-[11px] text-zinc-400">{{ draft?.title || '无标题文章' }}</p>
      </div>
      <div class="flex items-center gap-1">
        <a
          v-if="draft?.remotePermalink"
          :href="draft.remotePermalink"
          target="_blank"
          rel="noopener noreferrer"
          class="icon-button"
          aria-label="打开已发布文章"
          title="打开已发布文章"
        >
          <ExternalLink :size="18" />
        </a>
        <button type="button" class="icon-button" aria-label="刷新预览" :disabled="styleLoading" @click="refreshPreview">
          <RefreshCw :size="18" :class="{ 'animate-spin': styleLoading }" />
        </button>
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-hidden p-0 md:p-6">
      <div class="relative mx-auto h-full max-w-5xl overflow-hidden bg-white shadow-sm md:rounded-xl md:border md:border-zinc-200/80">
        <div v-if="styleLoading" class="absolute inset-x-0 top-0 z-10 flex h-10 items-center justify-center gap-2 border-b border-zinc-100 bg-white/90 text-xs text-zinc-500 backdrop-blur">
          <van-loading size="15" /> 正在获取主题样式…
        </div>
        <iframe
          :key="iframeKey"
          :srcdoc="documentHtml"
          title="文章主题预览"
          class="h-full w-full border-0 bg-white"
          sandbox="allow-same-origin"
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showFailToast, showSuccessToast, showToast } from 'vant'
import { ExternalLink, RefreshCw } from 'lucide-vue-next'
import { escapeHtml, formatDate, normalizeSiteUrl } from '../lib/utils'
import { fetchActiveTheme, fetchThemeCss } from '../lib/halo'
import { useDraftStore } from '../stores/drafts'
import { useSettingsStore } from '../stores/settings'

const route = useRoute()
const router = useRouter()
const store = useDraftStore()
const settings = useSettingsStore()
const draft = computed(() => store.currentDraft)
const themeCss = ref('')
const themeName = ref('基础预览')
const styleLoading = ref(false)
const iframeKey = ref(0)

const baseCss = `
  * { box-sizing: border-box; }
  html { background: #fff; }
  body { margin: 0; color: #27272a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 17px; line-height: 1.85; }
  main { width: min(100% - 40px, 760px); margin: 0 auto; padding: 56px 0 80px; }
  h1.post-title { margin: 0; color: #18181b; font-size: 36px; line-height: 1.25; letter-spacing: -.035em; }
  .post-meta { margin: 16px 0 40px; color: #a1a1aa; font-size: 12px; }
  .post-content h1, .post-content h2, .post-content h3, .post-content h4, .post-content h5, .post-content h6 { color: #18181b; line-height: 1.35; margin: 1.7em 0 .7em; }
  .post-content p { margin: 0 0 1.15em; }
  .post-content img { display: block; max-width: 100%; height: auto; margin: 1.5em auto; border-radius: 12px; }
  .post-content a { color: inherit; text-underline-offset: 4px; }
  .post-content blockquote { margin: 1.5em 0; padding-left: 1em; border-left: 3px solid #d4d4d8; color: #71717a; }
  .post-content pre { overflow-x: auto; padding: 16px; border-radius: 12px; background: #f4f4f5; font-size: 14px; }
  .post-content table { width: 100%; border-collapse: collapse; }
  .post-content td, .post-content th { padding: 8px; border: 1px solid #e4e4e7; }
  @media (max-width: 640px) { main { width: min(100% - 36px, 760px); padding-top: 36px; } h1.post-title { font-size: 30px; } }
`

const documentHtml = computed(() => {
  const siteUrl = normalizeSiteUrl(settings.config.siteUrl)
  const base = escapeHtml(siteUrl ? `${siteUrl}/` : '/')
  const css = `${baseCss}\n${themeCss.value}`.replace(/<\/style/gi, '<\\/style')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${base}"><style>${css}</style></head><body><main><article><h1 class="post-title">${escapeHtml(draft.value?.title || '无标题文章')}</h1><p class="post-meta">${formatDate(draft.value?.updatedAt)} · Halo Lite Writer</p><div class="post-content">${draft.value?.html || '<p>开始写作后，这里会显示文章预览。</p>'}</div></article></main></body></html>`
})

async function loadThemeStyle(feedback = false): Promise<void> {
  if (!settings.isConfigured) {
    themeName.value = '基础预览'
    themeCss.value = ''
    return
  }
  styleLoading.value = true
  try {
    const theme = await fetchActiveTheme(settings.config)
    themeCss.value = await fetchThemeCss(theme.metadata.name, settings.config)
    themeName.value = theme.spec?.displayName || theme.metadata.name
    if (feedback) showSuccessToast('主题预览已刷新')
  } catch (error) {
    themeCss.value = ''
    themeName.value = '基础预览'
    const message = error instanceof Error ? error.message : '主题样式加载失败'
    if (feedback) showFailToast(message)
    else showToast(message)
  } finally {
    styleLoading.value = false
    iframeKey.value += 1
  }
}

async function ensureDraft(): Promise<void> {
  try {
    const id = typeof route.query.id === 'string' ? route.query.id : undefined
    const record = await store.ensureDraft(id)
    if (route.query.id !== record.id) await router.replace({ name: 'preview', query: { id: record.id } })
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '草稿加载失败')
  }
}

async function refreshPreview(): Promise<void> {
  await loadThemeStyle(true)
}

watch(() => route.query.id, ensureDraft)
onMounted(async () => {
  await ensureDraft()
  await loadThemeStyle()
})
</script>

<style scoped>
.icon-button {
  @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40;
}
</style>
