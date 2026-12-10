<template>
  <section class="settings-card">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class="settings-title flex items-center gap-2"><Sparkles :size="16" /> AI 助手</h2>
        <p class="settings-desc">文章润色、选文润色、标题与分类标签生成。支持主流平台与自定义供应商；配置与密钥会加密保存在本地服务器，聊天由服务器直接请求上游。</p>
      </div>
      <van-switch :model-value="ai.settings.enabled" size="20px" @update:model-value="(value: boolean) => ai.update({ enabled: value })" />
    </div>

    <div class="mt-4 flex flex-wrap gap-2">
      <button
        v-for="item in ai.settings.providers"
        :key="item.id"
        type="button"
        class="provider-chip"
        :class="{ 'provider-chip-active': item.id === ai.settings.activeProviderId }"
        @click="ai.setActiveProvider(item.id)"
      >
        {{ item.name }}
      </button>
      <button type="button" class="provider-chip border-dashed" @click="addProvider"><Plus :size="12" /> 自定义</button>
    </div>

    <div v-if="provider" class="mt-4 grid gap-3">
      <label v-if="provider.kind === 'custom'" class="block">
        <span class="settings-label">供应商名称</span>
        <input :value="provider.name" class="settings-input" placeholder="例如：自建 OneAPI" @change="patch('name', ($event.target as HTMLInputElement).value)" />
      </label>

      <label class="block">
        <span class="settings-label">接口地址（OpenAI 兼容）</span>
        <input :value="provider.baseUrl" class="settings-input" placeholder="https://api.example.com/v1" @change="patch('baseUrl', ($event.target as HTMLInputElement).value.trim())" />
      </label>

      <div class="block">
        <span class="settings-label">API Key</span>
        <input
          v-model="keyDraft"
          type="password"
          class="settings-input"
          :placeholder="provider.hasKey ? '已加密保存到服务器，输入新密钥可替换' : '输入 API Key'"
          autocomplete="new-password"
          spellcheck="false"
          @keyup.enter="testAndSave"
        />
        <span class="mt-1.5 block text-[11px] leading-5 text-zinc-400">
          {{ provider.hasKey ? '密钥已加密保存在本地服务器，浏览器不保留明文，也无法再次查看。' : '填写后点击下方「测试连接并保存」，测试通过才会保存到本地服务器。' }}
        </span>
      </div>

      <label class="block">
        <span class="flex items-center justify-between gap-2">
          <span class="settings-label">模型</span>
          <button type="button" class="model-refresh" :disabled="fetchingModels || !canFetchModels" @click="refreshModels(true)">
            <van-loading v-if="fetchingModels" size="12" />
            <RefreshCw v-else :size="12" />
            {{ fetchingModels ? '获取中…' : '获取模型' }}
          </button>
        </span>
        <input :value="provider.model" class="settings-input" placeholder="模型名称，例如 deepseek-chat" list="ai-model-options" @change="patch('model', ($event.target as HTMLInputElement).value.trim())" />
        <datalist id="ai-model-options">
          <option v-for="model in provider.models" :key="model" :value="model" />
        </datalist>
        <span v-if="provider.models.length" class="mt-2 flex flex-wrap gap-1.5">
          <button
            v-for="model in provider.models"
            :key="model"
            type="button"
            class="model-chip"
            :class="{ 'model-chip-active': model === provider.model }"
            @click="patch('model', model)"
          >{{ model }}</button>
        </span>
        <span v-else class="mt-1.5 block text-[11px] text-zinc-400">填好接口地址和密钥后会自动获取可用模型，也可以直接手动输入。</span>
        <span v-if="limitText" class="mt-1.5 block text-[11px] text-zinc-400">当前模型：{{ limitText }}</span>
        <span v-else-if="provider.models.length" class="mt-1.5 block text-[11px] text-zinc-400">该模型未提供长度信息，将按供应商实际限制执行。</span>
      </label>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="settings-label">温度（0-2）</span>
          <input :value="ai.settings.temperature" type="number" min="0" max="2" step="0.1" class="settings-input" @change="ai.update({ temperature: Number(($event.target as HTMLInputElement).value) })" />
        </label>
        <label class="block">
          <span class="settings-label">最大输出长度</span>
          <input :value="ai.settings.maxTokens" type="number" min="128" :max="maxOutputLimit" step="128" class="settings-input" @change="ai.update({ maxTokens: Number(($event.target as HTMLInputElement).value) })" />
          <span v-if="currentLimit?.output" class="mt-1.5 block text-[11px] text-zinc-400">当前模型最大输出 {{ formatTokenCount(currentLimit.output) }} tokens，超出会自动按上限请求。</span>
        </label>
      </div>

      <div class="flex flex-wrap gap-2">
        <button type="button" class="secondary-button" :disabled="testing || !canTest" @click="testAndSave">
          <van-loading v-if="testing" size="14" />
          <PlugZap v-else :size="14" />
          {{ testing ? '测试并保存中…' : '测试连接并保存' }}
        </button>
        <button v-if="provider.kind === 'custom'" type="button" class="danger-button" @click="removeProvider">
          <Trash2 :size="14" /> 删除此供应商
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { showFailToast, showSuccessToast } from 'vant'
import { PlugZap, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-vue-next'
import { useAiStore } from '../stores/ai'
import { fetchProviderModels, testAiProvider } from '../lib/ai'
import type { AiProvider } from '../types'

const ai = useAiStore()
const testing = ref(false)
const fetchingModels = ref(false)
/** 新输入的密钥只存在于当前页面内存，测试通过并保存后立即清空，界面不再回显。 */
const keyDraft = ref('')

const provider = computed<AiProvider | undefined>(() => ai.activeProvider)
const canTest = computed(() => Boolean(
  provider.value
  && provider.value.baseUrl.trim()
  // 密钥可能已加密保存在服务器（hasKey），此时本地不再持有明文密钥也能测试。
  && (keyDraft.value.trim() || provider.value.apiKey.trim() || provider.value.hasKey)
  && provider.value.model.trim(),
))
const canFetchModels = computed(() => Boolean(
  provider.value
  && provider.value.baseUrl.trim()
  && (provider.value.apiKey.trim() || provider.value.hasKey),
))
/** 当前选中模型的长度限制（自动从供应商 /models 获取）。 */
const currentLimit = computed(() => {
  if (!provider.value) return undefined
  return provider.value.modelLimits?.[provider.value.model.trim()]
})
const limitText = computed(() => {
  const limit = currentLimit.value
  if (!limit) return ''
  const parts: string[] = []
  if (limit.input) parts.push(`上下文 ${formatTokenCount(limit.input)} tokens`)
  if (limit.output) parts.push(`最大输出 ${formatTokenCount(limit.output)} tokens`)
  return parts.join(' · ')
})
const maxOutputLimit = computed(() => Math.max(128, Math.min(8192, currentLimit.value?.output ?? 8192)))

function formatTokenCount(value: number): string {
  return value >= 1000 ? `${Math.round(value / 1000)}K` : String(value)
}

onMounted(async () => {
  await ai.loadFromServer()
  void refreshModels(false)
})

// 切换供应商时自动拉取该供应商的可用模型，并清空未保存的密钥输入。
watch(() => ai.settings.activeProviderId, () => {
  keyDraft.value = ''
  void refreshModels(false)
})

function patch(field: 'name' | 'baseUrl' | 'model', value: string): void {
  if (!provider.value || provider.value[field] === value) return
  ai.updateProvider(provider.value.id, { [field]: value })
}

/**
 * 测试连接并保存：先加密保存密钥与当前配置，再通过本地服务器测试连接，
 * 避免浏览器直连被跨域拦截；测试失败时配置仍已保存，并给出具体原因。
 */
async function testAndSave(): Promise<void> {
  const current = provider.value
  if (!current || testing.value) return
  if (!current.baseUrl.trim() || !current.model.trim()) {
    showFailToast('请先填写接口地址和模型名称')
    return
  }
  const draftKey = keyDraft.value.trim()
  if (!draftKey && !current.apiKey.trim() && !current.hasKey) {
    showFailToast('请先填写 API Key')
    return
  }
  testing.value = true
  try {
    if (draftKey) {
      const ok = await ai.saveProviderKey(current.id, draftKey)
      if (!ok) {
        showFailToast('密钥保存失败，请确认本地服务器已更新并可用')
        return
      }
      keyDraft.value = ''
    } else {
      // 触发一次加密上传，把接口地址、模型等元信息一并保存。
      ai.updateProvider(current.id, {})
    }
    try {
      await testAiProvider(ai.activeProvider ?? current)
      showSuccessToast('连接成功，配置已保存')
    } catch (error) {
      showFailToast(`配置已保存，但连接测试失败：${error instanceof Error ? error.message : '未知错误'}`)
    }
    void refreshModels(false)
  } finally {
    testing.value = false
  }
}

/** 从供应商读取可用模型与长度限制；feedback 为 true 时（用户手动触发）给出结果提示。 */
async function refreshModels(feedback: boolean): Promise<void> {
  const current = provider.value
  if (!current || fetchingModels.value) return
  if (!current.baseUrl.trim() || (!current.apiKey.trim() && !current.hasKey)) {
    if (feedback) showFailToast('请先填写接口地址和 API Key')
    return
  }
  fetchingModels.value = true
  try {
    const result = await fetchProviderModels(current)
    if (!result.models.length) {
      if (feedback) showFailToast('该供应商没有返回可用模型，可手动输入模型名称')
      return
    }
    ai.updateProvider(current.id, { models: result.models, modelLimits: result.limits })
    // 当前模型为空时自动选中第一个可用模型；已有选择则保持不动。
    if (!current.model.trim()) ai.updateProvider(current.id, { model: result.models[0] })
    if (feedback) showSuccessToast(`已获取 ${result.models.length} 个可用模型`)
  } catch (error) {
    if (feedback) showFailToast(error instanceof Error ? error.message : '获取模型列表失败')
  } finally {
    fetchingModels.value = false
  }
}

function addProvider(): void {
  ai.addProvider()
  showSuccessToast('已添加自定义供应商，请填写接口信息')
}

function removeProvider(): void {
  if (!provider.value) return
  ai.removeProvider(provider.value.id)
  showSuccessToast('已删除该供应商')
}
</script>

<style scoped>
.settings-card { @apply rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm; }
.settings-title { @apply text-sm font-semibold text-zinc-800; }
.settings-desc { @apply mt-1 text-[11px] leading-5 text-zinc-400; }
.settings-label { @apply mb-1.5 block text-[11px] font-medium text-zinc-500; }
.settings-input { @apply h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-800 outline-none transition placeholder:text-zinc-300 focus:border-zinc-500 focus:bg-white; }
.provider-chip { @apply inline-flex items-center gap-1 rounded-full border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 transition hover:border-zinc-400; }
.provider-chip-active { @apply border-zinc-900 bg-zinc-900 text-white; }
.model-chip { @apply rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-700; }
.model-chip-active { @apply border-zinc-900 text-zinc-900; }
.model-refresh { @apply inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-400 transition hover:text-zinc-700 disabled:opacity-40; }
.secondary-button { @apply inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40; }
.danger-button { @apply inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-medium text-red-500 transition hover:bg-red-50; }
</style>
