<template>
  <van-popup :show="show" position="bottom" round :style="{ maxHeight: '85%' }" @update:show="emit('update:show', $event)">
    <div class="p-5">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="text-sm font-semibold">更新到 v{{ version || 'latest' }}</h2>
          <p class="mt-1 text-[11px] leading-5 text-zinc-400">在服务器上依次执行以下命令即可更新，数据卷 haloquill-data 会保留。</p>
        </div>
        <button type="button" class="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700" @click="emit('update:show', false)"><X :size="18" /></button>
      </div>
      <pre class="update-code">{{ commands }}</pre>
      <div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <a class="secondary-button" :href="repositoryUrl" target="_blank" rel="noreferrer">查看仓库</a>
        <button type="button" class="primary-button" @click="copy"><Copy :size="16" /> 复制更新命令</button>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { showFailToast, showSuccessToast } from 'vant'
import { Copy, X } from 'lucide-vue-next'
import { copyText } from '../lib/utils'

const props = withDefaults(defineProps<{
  show: boolean
  /** 要更新到的版本号；为空时命令里回退为 latest。 */
  version?: string
}>(), { version: '' })

const emit = defineEmits<{ 'update:show': [value: boolean] }>()

const repositoryUrl = 'https://github.com/sunny-335/HaloQuill'

/** 与设置页一致的默认 Docker 更新命令。 */
const commands = computed(() => [
  'docker stop haloquill',
  'docker rm haloquill',
  'docker run -d \\',
  '  --name haloquill \\',
  '  --restart unless-stopped \\',
  '  -p 8888:80 \\',
  '  -v haloquill-data:/app/data \\',
  `  ghcr.io/sunny-335/haloquill:${props.version || 'latest'}`,
].join('\n'))

async function copy(): Promise<void> {
  const ok = await copyText(commands.value)
  if (ok) showSuccessToast('更新命令已复制')
  else showFailToast('复制失败，请手动复制命令')
}
</script>

<style scoped>
.update-code { @apply mt-4 max-h-72 overflow-auto rounded-xl bg-zinc-900 p-4 font-mono text-[11px] leading-6 text-zinc-100; white-space: pre; }
.primary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700; }
.secondary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50; }
</style>
