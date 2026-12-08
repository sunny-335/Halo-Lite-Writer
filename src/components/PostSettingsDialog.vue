<template>
  <van-popup :show="show" position="bottom" round :style="{ maxHeight: '88%' }" teleport="body" @update:show="emit('update:show', $event)" @open="emit('load')">
    <div class="flex max-h-[88dvh] flex-col">
      <div class="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
        <div>
          <h2 class="text-base font-semibold">文章设置</h2>
          <p class="mt-0.5 text-xs text-zinc-400">发布信息、封面、摘要、分类与标签</p>
        </div>
        <button type="button" class="icon-button" aria-label="关闭" @click="emit('update:show', false)"><X :size="20" /></button>
      </div>

      <div class="flex-1 overflow-y-auto px-5 py-5">
        <label class="field-label" for="post-slug">固定链接</label>
        <input id="post-slug" v-model="form.slug" class="text-input" placeholder="留空将根据标题生成" />

        <label class="field-label mt-5" for="post-cover">封面地址</label>
        <div class="flex gap-2">
          <input id="post-cover" v-model="form.cover" class="text-input" placeholder="https://… 或 /upload/…" />
          <button type="button" class="secondary-button shrink-0" @click="showCoverLibrary = true"><Images :size="16" /> 选择</button>
        </div>
        <div v-if="form.cover" class="relative mt-3 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100">
          <img :src="form.cover" alt="文章封面" class="h-36 w-full object-cover" />
          <button type="button" class="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-white/90 text-zinc-500 shadow-sm" aria-label="移除封面" @click="form.cover = ''"><Trash2 :size="15" /></button>
        </div>

        <div class="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label class="field-label" for="post-visibility">可见范围</label>
            <select id="post-visibility" v-model="form.visible" class="text-input bg-white">
              <option value="PUBLIC">公开</option>
              <option value="INTERNAL">站点内可见</option>
              <option value="PRIVATE">私密</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="post-priority">排序优先级</label>
            <input id="post-priority" v-model.number="form.priority" type="number" min="0" step="1" class="text-input" />
          </div>
        </div>

        <label class="field-label mt-5" for="post-publish-time">发布时间（可选）</label>
        <input id="post-publish-time" v-model="form.publishTime" type="datetime-local" class="text-input bg-white" />
        <p class="mt-1.5 text-[11px] text-zinc-400">填写未来时间后点击「发布」，即为定时发布，到点由 Halo 自动上线。</p>

        <div class="mt-6 grid gap-3 sm:grid-cols-2">
          <label class="toggle-row"><span><strong>置顶文章</strong><small>在支持的主题中优先展示</small></span><van-switch v-model="form.pinned" size="20px" /></label>
          <label class="toggle-row"><span><strong>允许评论</strong><small>访客可以评论此文章</small></span><van-switch v-model="form.allowComment" size="20px" /></label>
        </div>

        <section class="mt-6">
          <div class="mb-3 flex items-center justify-between">
            <h3 class="text-sm font-medium">文章摘要</h3>
            <label class="flex items-center gap-2 text-xs text-zinc-500">自动生成<van-switch v-model="form.excerptAutoGenerate" size="18px" /></label>
          </div>
          <textarea v-model="form.excerpt" :disabled="form.excerptAutoGenerate" rows="3" class="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm leading-6 outline-none transition focus:border-zinc-500 focus:bg-white disabled:text-zinc-400" placeholder="关闭自动生成后可填写自定义摘要" />
        </section>

        <section class="mt-6">
          <div class="mb-3 flex items-center justify-between">
            <h3 class="text-sm font-medium">分类</h3>
            <span class="text-[11px] text-zinc-400">可多选</span>
          </div>
          <van-loading v-if="loading" class="py-4 text-center" />
          <p v-else-if="localCategories.length === 0" class="rounded-xl bg-zinc-50 p-3 text-xs leading-5 text-zinc-400">暂无可用分类，可直接创建。</p>
          <van-checkbox-group v-else v-model="form.categories" class="grid grid-cols-2 gap-2">
            <label v-for="category in localCategories" :key="category.metadata.name" class="flex min-h-11 cursor-pointer items-center rounded-xl border border-zinc-100 bg-zinc-50 px-3">
              <van-checkbox :name="category.metadata.name" shape="square" icon-size="17px"><span class="ml-1 truncate text-sm">{{ category.spec.displayName }}</span></van-checkbox>
            </label>
          </van-checkbox-group>
          <form class="mt-2 flex gap-2" @submit.prevent="addTaxonomy('category')">
            <input v-model="newCategory" class="text-input !h-10 flex-1" placeholder="新建分类名称" aria-label="新建分类名称" />
            <button type="submit" class="secondary-button !h-10 shrink-0" :disabled="creating === 'category'"><van-loading v-if="creating === 'category'" size="14" /><Plus v-else :size="15" /> 新建</button>
          </form>
        </section>

        <section class="mt-6 pb-2">
          <div class="mb-3 flex items-center justify-between">
            <h3 class="text-sm font-medium">标签</h3>
            <span class="text-[11px] text-zinc-400">可多选</span>
          </div>
          <van-loading v-if="loading" class="py-4 text-center" />
          <p v-else-if="localTags.length === 0" class="rounded-xl bg-zinc-50 p-3 text-xs leading-5 text-zinc-400">暂无可用标签，可直接创建。</p>
          <van-checkbox-group v-else v-model="form.tags" class="flex flex-wrap gap-2">
            <van-checkbox v-for="tag in localTags" :key="tag.metadata.name" :name="tag.metadata.name" shape="square" icon-size="16px" class="rounded-full border border-zinc-200 px-3 py-2"><span class="ml-1 text-xs">{{ tag.spec.displayName }}</span></van-checkbox>
          </van-checkbox-group>
          <form class="mt-2 flex gap-2" @submit.prevent="addTaxonomy('tag')">
            <input v-model="newTag" class="text-input !h-10 flex-1" placeholder="新建标签名称" aria-label="新建标签名称" />
            <button type="submit" class="secondary-button !h-10 shrink-0" :disabled="creating === 'tag'"><van-loading v-if="creating === 'tag'" size="14" /><Plus v-else :size="15" /> 新建</button>
          </form>
        </section>
      </div>

      <div class="border-t border-zinc-100 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" class="h-11 w-full rounded-xl bg-zinc-900 text-sm font-medium text-white shadow-sm active:bg-zinc-700" @click="save">完成</button>
      </div>
    </div>
  </van-popup>

  <van-popup v-model:show="showCoverLibrary" position="right" class="cover-library" teleport="body">
    <div class="flex h-full flex-col bg-white">
      <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-4">
        <div><h2 class="text-sm font-semibold">选择文章封面</h2><p class="mt-0.5 text-[11px] text-zinc-400">可上传新图片或选择已有图片</p></div>
        <button type="button" class="icon-button" aria-label="关闭附件库" @click="showCoverLibrary = false"><X :size="20" /></button>
      </header>
      <AttachmentLibrary selectable media-kind="image" @select="selectCover" />
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { showFailToast, showSuccessToast } from 'vant'
import { Images, Plus, Trash2, X } from 'lucide-vue-next'
import AttachmentLibrary from './AttachmentLibrary.vue'
import { createTaxonomy, type TaxonomyKind } from '../lib/halo'
import { useSettingsStore } from '../stores/settings'
import type { Draft, HaloAttachment, HaloTaxonomy, PostSettingsValue } from '../types'

const props = defineProps<{
  show: boolean
  draft: Draft | null
  categories: HaloTaxonomy[]
  tags: HaloTaxonomy[]
  loading: boolean
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  save: [value: PostSettingsValue]
  load: []
}>()

const showCoverLibrary = ref(false)
const settings = useSettingsStore()
const localCategories = ref<HaloTaxonomy[]>([])
const localTags = ref<HaloTaxonomy[]>([])
const newCategory = ref('')
const newTag = ref('')
const creating = ref<TaxonomyKind | ''>('')
const form = reactive<PostSettingsValue>({
  slug: '', cover: '', categories: [], tags: [], pinned: false, allowComment: true,
  visible: 'PUBLIC', priority: 0, publishTime: '', excerptAutoGenerate: true, excerpt: '',
})

watch(() => props.categories, (value) => { localCategories.value = [...value] }, { immediate: true })
watch(() => props.tags, (value) => { localTags.value = [...value] }, { immediate: true })

function toLocalInput(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 16)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

watch(() => props.show, (show) => {
  if (!show || !props.draft) return
  form.slug = props.draft.slug
  form.cover = props.draft.cover ?? ''
  form.categories = [...props.draft.categories]
  form.tags = [...props.draft.tags]
  form.pinned = props.draft.pinned ?? false
  form.allowComment = props.draft.allowComment ?? true
  form.visible = props.draft.visible ?? 'PUBLIC'
  form.priority = props.draft.priority ?? 0
  form.publishTime = toLocalInput(props.draft.publishTime)
  form.excerptAutoGenerate = props.draft.excerptAutoGenerate ?? true
  form.excerpt = props.draft.excerpt ?? ''
})

function selectCover(_attachment: HaloAttachment, url: string): void {
  form.cover = url
  showCoverLibrary.value = false
}

async function addTaxonomy(kind: TaxonomyKind): Promise<void> {
  const name = (kind === 'category' ? newCategory.value : newTag.value).trim()
  if (!name) {
    showFailToast(`请输入${kind === 'category' ? '分类' : '标签'}名称`)
    return
  }
  if (!settings.isConfigured) {
    showFailToast('请先在设置中配置 Halo 连接')
    return
  }
  creating.value = kind
  try {
    const created = await createTaxonomy(kind, name, settings.config)
    if (kind === 'category') {
      localCategories.value = [...localCategories.value, created]
      form.categories = [...form.categories, created.metadata.name]
      newCategory.value = ''
    } else {
      localTags.value = [...localTags.value, created]
      form.tags = [...form.tags, created.metadata.name]
      newTag.value = ''
    }
    showSuccessToast(`${kind === 'category' ? '分类' : '标签'}已创建`)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '创建失败')
  } finally {
    creating.value = ''
  }
}

function save(): void {
  emit('save', {
    ...form,
    slug: form.slug.trim(),
    cover: form.cover.trim(),
    categories: [...form.categories],
    tags: [...form.tags],
    priority: Math.max(0, Number(form.priority) || 0),
    publishTime: form.publishTime ? new Date(form.publishTime).toISOString() : '',
    excerpt: form.excerpt.trim(),
  })
}
</script>

<style scoped>
.icon-button {
  @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900;
}
.field-label {
  @apply mb-2 block text-xs font-medium text-zinc-500;
}
.text-input {
  @apply h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm outline-none transition placeholder:text-zinc-300 focus:border-zinc-500 focus:bg-white;
}
.secondary-button {
  @apply flex h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-600 hover:bg-zinc-50;
}
.toggle-row {
  @apply flex min-h-16 cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3;
}
.toggle-row strong {
  @apply block text-xs font-medium text-zinc-700;
}
.toggle-row small {
  @apply mt-1 block text-[10px] font-normal text-zinc-400;
}
.cover-library {
  width: min(100%, 960px);
  height: 100%;
}
</style>
