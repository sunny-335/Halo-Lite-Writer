<template>
  <section class="flex h-full min-h-0 flex-col bg-[#fafafa]">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/70 bg-white px-4 md:px-8">
      <div>
        <h1 class="text-lg font-semibold tracking-tight">分类与标签</h1>
        <p class="mt-0.5 text-[11px] text-zinc-400">管理 Halo 站点的文章分类与标签</p>
      </div>
      <button type="button" class="icon-button" aria-label="刷新" :disabled="loading" @click="load"><RefreshCw :size="18" :class="{ 'animate-spin': loading }" /></button>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8 md:py-7">
      <div class="mx-auto max-w-3xl">
        <van-empty v-if="!settings.isConfigured" image-size="88" description="请先在设置中配置 Halo 连接">
          <button type="button" class="mt-2 h-10 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white" @click="router.push('/settings')">前往设置</button>
        </van-empty>

        <template v-else>
          <div class="mb-5 inline-flex rounded-xl bg-zinc-200/60 p-1">
            <button type="button" class="tab-button" :class="{ 'tab-active': tab === 'category' }" @click="tab = 'category'">
              分类 <span class="ml-1 opacity-60">{{ categories.length }}</span>
            </button>
            <button type="button" class="tab-button" :class="{ 'tab-active': tab === 'tag' }" @click="tab = 'tag'">
              标签 <span class="ml-1 opacity-60">{{ tags.length }}</span>
            </button>
          </div>

          <form class="mb-5 flex gap-2 rounded-xl border border-zinc-200 bg-white p-3 shadow-sm" @submit.prevent="create">
            <input v-model="newName" class="h-10 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm outline-none focus:border-zinc-500 focus:bg-white" :placeholder="`新建${tab === 'category' ? '分类' : '标签'}名称`" :aria-label="`新建${tab === 'category' ? '分类' : '标签'}名称`" />
            <button type="submit" class="primary-button" :disabled="creating"><van-loading v-if="creating" size="14" /><Plus v-else :size="16" /> 创建</button>
          </form>

          <div v-if="loading" class="space-y-2">
            <van-skeleton v-for="index in 5" :key="index" class="rounded-xl border border-zinc-200 bg-white p-4" title />
          </div>
          <van-empty v-else-if="currentItems.length === 0" image-size="80" :description="`还没有${tab === 'category' ? '分类' : '标签'}`" />
          <div v-else class="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
            <div v-for="item in currentItems" :key="item.metadata.name" class="flex items-center gap-3 border-b border-zinc-100 px-4 py-3 last:border-0">
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500">
                <FolderTree v-if="tab === 'category'" :size="17" />
                <Tag v-else :size="17" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium text-zinc-800">{{ item.spec.displayName }}</p>
                <p class="truncate text-[11px] text-zinc-400">/{{ item.spec.slug || item.metadata.name }}</p>
              </div>
              <button type="button" class="icon-button !h-9 !w-9 text-red-500" :aria-label="`删除${item.spec.displayName}`" @click="remove(item)"><Trash2 :size="16" /></button>
            </div>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import { FolderTree, Plus, RefreshCw, Tag, Trash2 } from 'lucide-vue-next'
import type { HaloTaxonomy } from '../types'
import { createTaxonomy, deleteTaxonomy, fetchTaxonomies, type TaxonomyKind } from '../lib/halo'
import { useSettingsStore } from '../stores/settings'

const router = useRouter()
const settings = useSettingsStore()
const tab = ref<TaxonomyKind>('category')
const categories = ref<HaloTaxonomy[]>([])
const tags = ref<HaloTaxonomy[]>([])
const loading = ref(false)
const creating = ref(false)
const newName = ref('')

const currentItems = computed(() => (tab.value === 'category' ? categories.value : tags.value))

async function load(): Promise<void> {
  if (!settings.isConfigured) return
  loading.value = true
  try {
    const result = await fetchTaxonomies(settings.config)
    categories.value = result.categories
    tags.value = result.tags
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '分类标签加载失败')
  } finally {
    loading.value = false
  }
}

async function create(): Promise<void> {
  const name = newName.value.trim()
  if (!name) {
    showFailToast(`请输入${tab.value === 'category' ? '分类' : '标签'}名称`)
    return
  }
  creating.value = true
  try {
    const created = await createTaxonomy(tab.value, name, settings.config)
    if (tab.value === 'category') categories.value = [...categories.value, created]
    else tags.value = [...tags.value, created]
    newName.value = ''
    showSuccessToast('创建成功')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '创建失败')
  } finally {
    creating.value = false
  }
}

async function remove(item: HaloTaxonomy): Promise<void> {
  try {
    await showConfirmDialog({
      title: `删除${tab.value === 'category' ? '分类' : '标签'}？`,
      message: `将删除“${item.spec.displayName}”。已被文章使用的${tab.value === 'category' ? '分类' : '标签'}可能无法删除。`,
      confirmButtonText: '删除',
      confirmButtonColor: '#dc2626',
    })
    await deleteTaxonomy(tab.value, item.metadata.name, settings.config)
    if (tab.value === 'category') categories.value = categories.value.filter((current) => current.metadata.name !== item.metadata.name)
    else tags.value = tags.value.filter((current) => current.metadata.name !== item.metadata.name)
    showSuccessToast('已删除')
  } catch (error) {
    if (error instanceof Error) showFailToast(error.message)
  }
}

onMounted(load)
</script>

<style scoped>
.icon-button {
  @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40;
}
.tab-button {
  @apply h-9 min-w-28 rounded-[10px] px-4 text-xs font-medium text-zinc-500 transition;
}
.tab-active {
  @apply bg-white text-zinc-900 shadow-sm;
}
.primary-button {
  @apply flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-4 text-xs font-medium text-white transition hover:bg-zinc-700 disabled:opacity-40;
}
</style>
