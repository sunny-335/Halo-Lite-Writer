<template>
  <section class="flex h-full min-h-0 flex-col bg-[#fafafa]">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/70 bg-white px-4 md:px-8">
      <div class="min-w-0">
        <h1 class="truncate text-lg font-semibold tracking-tight">{{ greeting }}</h1>
        <p class="mt-0.5 text-[11px] text-zinc-400">{{ today }}</p>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" class="icon-button md:hidden" aria-label="新建文章" @click="newDraft"><Plus :size="20" /></button>
        <button type="button" class="hidden h-10 items-center gap-2 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700 md:flex" @click="newDraft">
          <Plus :size="16" /> 新建文章
        </button>
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8 md:py-7">
      <div class="mx-auto max-w-5xl">
        <section class="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-sm md:p-6">
          <div class="flex items-start justify-between gap-4">
            <div class="min-w-0">
              <p class="text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-400">{{ recent ? '继续上次的写作' : '开始新的写作' }}</p>
              <h2 class="mt-2 truncate text-xl font-semibold tracking-tight text-zinc-900 md:text-2xl">{{ recent ? recent.title || '无标题文章' : '还没有草稿' }}</h2>
              <p class="mt-2 line-clamp-2 min-h-[20px] text-sm leading-6 text-zinc-500">
                {{ recent ? excerpt(recent.html) || '空白文章' : '新建一篇文章，或从 Halo 文章列表里挑一篇继续。' }}
              </p>
            </div>
            <span class="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-white sm:flex">
              <PenLine :size="22" stroke-width="1.7" />
            </span>
          </div>
          <div class="mt-5 flex flex-wrap items-center gap-2">
            <button v-if="recent" type="button" class="h-11 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white transition hover:bg-zinc-700" @click="openDraft(recent.id)">
              继续写作
            </button>
            <button type="button" class="h-11 rounded-xl px-5 text-xs font-medium transition" :class="recent ? 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50' : 'bg-zinc-900 text-white hover:bg-zinc-700'" @click="newDraft">
              <Plus :size="14" class="mr-1 inline align-[-2px]" /> 新建文章
            </button>
            <button type="button" class="h-11 rounded-xl border border-zinc-200 bg-white px-5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50" @click="router.push({ name: 'drafts', query: { tab: 'remote' } })">
              打开 Halo 文章
            </button>
            <span v-if="recent" class="ml-auto text-[11px] text-zinc-400">{{ formatDate(recent.updatedAt) }}</span>
          </div>
        </section>

        <section class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <RouterLink v-for="item in shortcuts" :key="item.name" :to="{ name: item.name }" class="quick-card">
            <span class="quick-icon"><component :is="item.icon" :size="18" stroke-width="1.8" /></span>
            <span class="min-w-0">
              <span class="block truncate text-sm font-medium text-zinc-800">{{ item.label }}</span>
              <span class="mt-0.5 block truncate text-[11px] text-zinc-400">{{ item.hint }}</span>
            </span>
          </RouterLink>
        </section>

        <section class="mt-7">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-sm font-semibold text-zinc-800">最近编辑</h2>
            <RouterLink :to="{ name: 'drafts' }" class="text-[11px] font-medium text-zinc-400 transition hover:text-zinc-700">全部文章</RouterLink>
          </div>
          <van-empty v-if="!recentList.length" image-size="80" description="还没有草稿，写点什么吧" />
          <div v-else class="overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-sm">
            <button
              v-for="item in recentList"
              :key="item.id"
              type="button"
              class="flex w-full items-center gap-3 border-b border-zinc-100 px-4 py-3 text-left transition last:border-0 hover:bg-zinc-50"
              @click="openDraft(item.id)"
            >
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500"><FileText :size="16" /></span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium text-zinc-800">{{ item.title || '无标题文章' }}</span>
                <span class="mt-0.5 block truncate text-[11px] text-zinc-400">{{ excerpt(item.html) || '空白文章' }}</span>
              </span>
              <span class="shrink-0 text-[11px] text-zinc-400">{{ formatDate(item.updatedAt) }}</span>
              <ChevronRight :size="16" class="shrink-0 text-zinc-300" />
            </button>
          </div>
        </section>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronRight, FileText, Files, Images, PenLine, Plus, Settings, Zap } from 'lucide-vue-next'
import { excerpt, formatDate } from '../lib/utils'
import { useDraftStore } from '../stores/drafts'
import { useMomentsStore } from '../stores/moments'
import { useSettingsStore } from '../stores/settings'

const router = useRouter()
const store = useDraftStore()
const settings = useSettingsStore()
const moments = useMomentsStore()

const recent = computed(() => store.activeDrafts[0] ?? null)
const recentList = computed(() => store.activeDrafts.slice(0, 5))

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 12) return '早上好'
  if (hour < 18) return '下午好'
  return '晚上好'
})

const today = computed(() => new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'long',
}).format(new Date()))

const shortcuts = computed(() => {
  const items = [
    { name: 'drafts', label: '文章', hint: `${store.activeDrafts.length} 篇本地草稿`, icon: Files },
    { name: 'attachments', label: '附件库', hint: '图片与文件管理', icon: Images },
    { name: 'settings', label: '设置', hint: settings.isConfigured ? 'Halo 已连接' : '待配置令牌', icon: Settings },
  ]
  if (moments.supported) items.splice(1, 0, { name: 'moments', label: '瞬间', hint: '记录此刻', icon: Zap })
  return items
})

async function newDraft(): Promise<void> {
  await store.persistCurrent()
  const draft = await store.createDraft()
  await router.push({ name: 'editor', query: { id: draft.id } })
}

async function openDraft(id: string): Promise<void> {
  try {
    await store.openDraft(id)
    await router.push({ name: 'editor', query: { id } })
  } catch {
    await router.push({ name: 'drafts' })
  }
}

onMounted(() => {
  void store.initialize()
})
</script>

<style scoped>
.icon-button {
  @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900;
}
.quick-card {
  @apply flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-white p-3 shadow-sm transition hover:border-zinc-300 hover:shadow;
}
.quick-icon {
  @apply flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600;
}
</style>
