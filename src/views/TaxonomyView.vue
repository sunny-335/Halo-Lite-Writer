<template>
  <section class="flex h-full min-h-0 flex-col bg-[#fafafa]">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/70 bg-white px-4 md:px-8">
      <div>
        <h1 class="text-lg font-semibold tracking-tight">分类与标签</h1>
        <p class="mt-0.5 text-[11px] text-zinc-400">管理名称、别名、层级与描述</p>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" class="icon-button" aria-label="刷新" :disabled="loading" @click="load"><RefreshCw :size="18" :class="{ 'animate-spin': loading }" /></button>
        <button v-if="settings.isConfigured" type="button" class="primary-button !h-10" @click="openEditor()">
          <Plus :size="16" /> 新建{{ tab === 'category' ? '分类' : '标签' }}
        </button>
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8 md:py-7">
      <div class="mx-auto max-w-3xl">
        <van-empty v-if="!settings.isConfigured" image-size="88" description="请先登录并配置个人访问令牌">
          <button type="button" class="mt-2 h-10 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white" @click="router.push('/login')">前往登录</button>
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
            <input v-model="newName" class="h-10 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm outline-none focus:border-zinc-500 focus:bg-white" :placeholder="`快速新建${tab === 'category' ? '分类' : '标签'}名称`" :aria-label="`新建${tab === 'category' ? '分类' : '标签'}名称`" />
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
                <p class="flex items-center gap-2 truncate text-sm font-medium text-zinc-800">
                  {{ item.spec.displayName }}
                  <span v-if="tab === 'tag' && colorOf(item)" class="h-2.5 w-2.5 shrink-0 rounded-full border border-black/10" :style="{ background: colorOf(item) }" />
                </p>
                <p class="truncate text-[11px] text-zinc-400">
                  /{{ item.spec.slug || item.metadata.name }}
                  <span v-if="tab === 'category' && parentNameOf(item)" class="ml-1 text-zinc-400">· 上级：{{ parentNameOf(item) }}</span>
                  <span v-if="descriptionOf(item)" class="ml-1">· {{ descriptionOf(item) }}</span>
                </p>
              </div>
              <button type="button" class="icon-button !h-9 !w-9" :aria-label="`编辑${item.spec.displayName}`" @click="openEditor(item)"><Pencil :size="15" /></button>
              <button type="button" class="icon-button !h-9 !w-9 text-red-500" :aria-label="`删除${item.spec.displayName}`" @click="remove(item)"><Trash2 :size="16" /></button>
            </div>
          </div>
        </template>
      </div>
    </div>

    <van-popup v-model:show="showEditor" position="center" round teleport="body" class="w-[min(94vw,520px)]">
      <form class="max-h-[86dvh] overflow-y-auto p-6" @submit.prevent="saveEditor">
        <h2 class="text-sm font-semibold">{{ editingName ? `编辑${kindLabel}` : `新建${kindLabel}` }}</h2>
        <p class="mt-1 text-[11px] text-zinc-400">别名用于生成文章链接，修改后旧链接会失效。</p>

        <label class="field-label mt-5" for="taxonomy-name">名称</label>
        <input id="taxonomy-name" v-model="form.displayName" class="text-input" :placeholder="`${kindLabel}名称`" @input="syncSlug" />

        <label class="field-label mt-4" for="taxonomy-slug">别名（Slug）</label>
        <input id="taxonomy-slug" v-model="form.slug" class="text-input font-mono" placeholder="category-slug" spellcheck="false" @input="slugTouched = true" />

        <template v-if="tab === 'category'">
          <label class="field-label mt-4" for="taxonomy-parent">上级分类</label>
          <select id="taxonomy-parent" v-model="form.parent" class="text-input bg-white">
            <option value="">无（顶级分类）</option>
            <option v-for="option in parentOptions" :key="option.metadata.name" :value="option.metadata.name">{{ option.spec.displayName }}</option>
          </select>
        </template>

        <template v-else>
          <label class="field-label mt-4" for="taxonomy-color">标签颜色</label>
          <div class="flex items-center gap-2">
            <input id="taxonomy-color" v-model="form.color" type="color" class="h-11 w-14 cursor-pointer rounded-xl border border-zinc-200 bg-white p-1" />
            <input v-model="form.color" class="text-input font-mono" placeholder="#3b82f6" spellcheck="false" />
          </div>
        </template>

        <label class="field-label mt-4" for="taxonomy-description">描述</label>
        <textarea id="taxonomy-description" v-model="form.description" rows="3" class="text-input !h-auto resize-none py-2 leading-6" :placeholder="`${kindLabel}描述（可选）`" />

        <p v-if="editorError" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-600">{{ editorError }}</p>

        <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="secondary-button" @click="showEditor = false">取消</button>
          <button type="submit" class="primary-button" :disabled="saving"><van-loading v-if="saving" size="15" /><Check v-else :size="16" /> 保存</button>
        </div>
      </form>
    </van-popup>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import { Check, FolderTree, Pencil, Plus, RefreshCw, Tag, Trash2 } from 'lucide-vue-next'
import type { HaloTaxonomy } from '../types'
import { createTaxonomy, deleteTaxonomy, fetchTaxonomies, updateTaxonomy, type TaxonomyKind } from '../lib/halo'
import { slugify } from '../lib/utils'
import { useSettingsStore } from '../stores/settings'

const router = useRouter()
const settings = useSettingsStore()
const tab = ref<TaxonomyKind>('category')
const categories = ref<HaloTaxonomy[]>([])
const tags = ref<HaloTaxonomy[]>([])
const loading = ref(false)
const creating = ref(false)
const saving = ref(false)
const newName = ref('')
const showEditor = ref(false)
const editingName = ref<string | null>(null)
const editorError = ref('')
const slugTouched = ref(false)
const form = reactive({ displayName: '', slug: '', description: '', color: '#3b82f6', parent: '' })

const currentItems = computed(() => (tab.value === 'category' ? categories.value : tags.value))
const kindLabel = computed(() => (tab.value === 'category' ? '分类' : '标签'))
const parentOptions = computed(() => {
  const blocked = editingName.value ? descendantsOf(editingName.value) : new Set<string>()
  return categories.value.filter((item) => item.metadata.name !== editingName.value && !blocked.has(item.metadata.name))
})

function descriptionOf(item: HaloTaxonomy): string {
  const value = item.spec.description
  return typeof value === 'string' ? value : ''
}

function colorOf(item: HaloTaxonomy): string {
  const value = item.spec.color
  return typeof value === 'string' ? value : ''
}

function parentNameOf(item: HaloTaxonomy): string {
  const parent = item.spec.parent
  if (typeof parent !== 'string' || !parent) return ''
  return categories.value.find((category) => category.metadata.name === parent)?.spec.displayName ?? ''
}

function descendantsOf(root: string): Set<string> {
  const result = new Set<string>()
  let frontier = [root]
  while (frontier.length) {
    const next: string[] = []
    categories.value.forEach((category) => {
      const parent = category.spec.parent
      if (typeof parent === 'string' && frontier.includes(parent) && !result.has(category.metadata.name)) {
        result.add(category.metadata.name)
        next.push(category.metadata.name)
      }
    })
    frontier = next
  }
  return result
}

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
    showFailToast(`请输入${kindLabel.value}名称`)
    return
  }
  creating.value = true
  // 固定当前 tab，避免 await 期间切换分类/标签后写错列表。
  const kind = tab.value
  try {
    const created = await createTaxonomy(kind, name, settings.config)
    if (kind === 'category') categories.value = [...categories.value, created]
    else tags.value = [...tags.value, created]
    newName.value = ''
    showSuccessToast('创建成功')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '创建失败')
  } finally {
    creating.value = false
  }
}

function syncSlug(): void {
  if (slugTouched.value) return
  form.slug = slugify(form.displayName, `${tab.value}-${Date.now()}`)
}

function openEditor(item?: HaloTaxonomy): void {
  editingName.value = item?.metadata.name ?? null
  editorError.value = ''
  slugTouched.value = Boolean(item)
  form.displayName = item?.spec.displayName ?? ''
  form.slug = typeof item?.spec.slug === 'string' ? item.spec.slug : ''
  form.description = item ? descriptionOf(item) : ''
  form.color = typeof item?.spec.color === 'string' ? item.spec.color : '#3b82f6'
  form.parent = typeof item?.spec.parent === 'string' ? item.spec.parent : ''
  showEditor.value = true
}

async function saveEditor(): Promise<void> {
  editorError.value = ''
  saving.value = true
  const kind = tab.value
  try {
    if (editingName.value) {
      const updated = await updateTaxonomy(kind, editingName.value, {
        displayName: form.displayName,
        slug: form.slug,
        description: form.description,
        color: form.color,
        parent: form.parent || null,
      }, settings.config)
      const list = kind === 'category' ? categories : tags
      const index = list.value.findIndex((item) => item.metadata.name === editingName.value)
      if (index >= 0) {
        list.value = list.value.map((item, current) => (current === index ? { ...item, ...updated } : item))
      }
      showSuccessToast('已保存')
    } else {
      const created = await createTaxonomy(kind, form.displayName, settings.config, {
        slug: form.slug,
        description: form.description,
        color: form.color,
        parent: form.parent || undefined,
      })
      if (kind === 'category') categories.value = [...categories.value, created]
      else tags.value = [...tags.value, created]
      showSuccessToast('创建成功')
    }
    showEditor.value = false
  } catch (error) {
    editorError.value = error instanceof Error ? error.message : '保存失败'
  } finally {
    saving.value = false
  }
}

async function remove(item: HaloTaxonomy): Promise<void> {
  const kind = tab.value
  try {
    await showConfirmDialog({
      title: `删除${kindLabel.value}？`,
      message: `将删除“${item.spec.displayName}”。已被文章使用的${kindLabel.value}可能无法删除。`,
      confirmButtonText: '删除',
      confirmButtonColor: '#dc2626',
    })
    await deleteTaxonomy(kind, item.metadata.name, settings.config)
    if (kind === 'category') categories.value = categories.value.filter((current) => current.metadata.name !== item.metadata.name)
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
  @apply flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-4 text-xs font-medium text-white transition hover:bg-zinc-700 disabled:opacity-40;
}
.secondary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40; }
.field-label { @apply mb-2 block text-xs font-medium text-zinc-600; }
.text-input { @apply h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-800 outline-none transition placeholder:text-zinc-300 focus:border-zinc-500 focus:bg-white; }
</style>
