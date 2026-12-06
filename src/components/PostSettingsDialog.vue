<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ maxHeight: '82%' }"
    teleport="body"
    @update:show="emit('update:show', $event)"
    @open="emit('load')"
  >
    <div class="flex max-h-[82dvh] flex-col">
      <div class="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
        <div>
          <h2 class="text-base font-semibold">文章设置</h2>
          <p class="mt-0.5 text-xs text-zinc-400">链接、分类与标签</p>
        </div>
        <button type="button" class="icon-button" aria-label="关闭" @click="emit('update:show', false)">
          <X :size="20" />
        </button>
      </div>

      <div class="flex-1 overflow-y-auto px-5 py-5">
        <label class="mb-2 block text-xs font-medium text-zinc-500" for="post-slug">固定链接</label>
        <input
          id="post-slug"
          v-model="form.slug"
          class="h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm outline-none transition focus:border-zinc-500 focus:bg-white"
          placeholder="留空将根据标题生成"
        />

        <section class="mt-6">
          <h3 class="mb-3 text-sm font-medium">分类</h3>
          <van-loading v-if="loading" class="py-4 text-center" />
          <p v-else-if="categories.length === 0" class="rounded-xl bg-zinc-50 p-3 text-xs leading-5 text-zinc-400">
            暂无可用分类。配置 Halo 后会自动读取站点数据。
          </p>
          <van-checkbox-group v-else v-model="form.categories" class="grid grid-cols-2 gap-2">
            <label
              v-for="category in categories"
              :key="category.metadata.name"
              class="flex min-h-11 cursor-pointer items-center rounded-xl border border-zinc-100 bg-zinc-50 px-3"
            >
              <van-checkbox :name="category.metadata.name" shape="square" icon-size="17px">
                <span class="ml-1 truncate text-sm">{{ category.spec.displayName }}</span>
              </van-checkbox>
            </label>
          </van-checkbox-group>
        </section>

        <section class="mt-6 pb-2">
          <h3 class="mb-3 text-sm font-medium">标签</h3>
          <van-loading v-if="loading" class="py-4 text-center" />
          <p v-else-if="tags.length === 0" class="rounded-xl bg-zinc-50 p-3 text-xs leading-5 text-zinc-400">
            暂无可用标签。配置 Halo 后会自动读取站点数据。
          </p>
          <van-checkbox-group v-else v-model="form.tags" class="flex flex-wrap gap-2">
            <van-checkbox
              v-for="tag in tags"
              :key="tag.metadata.name"
              :name="tag.metadata.name"
              shape="square"
              icon-size="16px"
              class="rounded-full border border-zinc-200 px-3 py-2"
            >
              <span class="ml-1 text-xs">{{ tag.spec.displayName }}</span>
            </van-checkbox>
          </van-checkbox-group>
        </section>
      </div>

      <div class="border-t border-zinc-100 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          class="h-11 w-full rounded-xl bg-zinc-900 text-sm font-medium text-white shadow-sm active:bg-zinc-700"
          @click="save"
        >
          完成
        </button>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { reactive, watch } from 'vue'
import { X } from 'lucide-vue-next'
import type { Draft, HaloTaxonomy } from '../types'

const props = defineProps<{
  show: boolean
  draft: Draft | null
  categories: HaloTaxonomy[]
  tags: HaloTaxonomy[]
  loading: boolean
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  save: [value: { slug: string; categories: string[]; tags: string[] }]
  load: []
}>()

const form = reactive({ slug: '', categories: [] as string[], tags: [] as string[] })

watch(() => props.show, (show) => {
  if (!show || !props.draft) return
  form.slug = props.draft.slug
  form.categories = [...props.draft.categories]
  form.tags = [...props.draft.tags]
})

function save(): void {
  emit('save', {
    slug: form.slug.trim(),
    categories: [...form.categories],
    tags: [...form.tags],
  })
}
</script>

<style scoped>
.icon-button {
  @apply flex h-11 w-11 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900;
}
</style>
