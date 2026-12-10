<template>
  <section class="settings-card">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h2 class="settings-title flex items-center gap-2"><Sparkles :size="16" /> AI 助手</h2>
        <p class="settings-desc">文章润色、选段润色、标题与分类标签生成。支持主流平台与自定义供应商；配置与密钥会加密保存在本地服务器，聊天由服务器直接请求上游。</p>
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

      <label class="block">
        <span class="settings-label">API Key</span>
        <input :value="provider.apiKey" type="password" class="settings-input" :placeholder="provider.hasKey ? '已加密保存在本地服务器，留空保持不变' : 'sk-...'" autocomplete="off" @change="patch('apiKey', ($event.target as HTMLInputElement).value.trim())" />
      </label>

      <label class="block">
        <span class="settings-label">模型</span>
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
      </label>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="settings-label">温度（0-2）</span>
          <input :value="ai.settings.temperature" type="number" min="0" max="2" step="0.1" class="settings-input" @change="ai.update({ temperature: Number(($event.target as HTMLInputElement).value) })" />
        </label>
        <label class="block">
          <span class="settings-label">最大输出长度</span>
          <input :value="ai.settings.maxTokens" type="number" min="128" max="8192" step="128" class="settings-input" @change="ai.update({ maxTokens: Number(($event.target as HTMLInputElement).value) })" />
        </label>
      </div>

      <div class="flex flex-wrap gap-2">
        <button type="button" class="secondary-button" :disabled="testing || !canTest" @click="testProvider">
          <van-loading v-if="testing" size="14" />
          <PlugZap v-else :size="14" />
          {{ testing ? '测试中…' : '测试连接' }}
        </button>
        <button v-if="provider.kind === 'custom'" type="button" class="danger-button" @click="removeProvider">
          <Trash2 :size="14" /> 删除此供应商
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { showFailToast, showSuccessToast } from 'vant'
import { PlugZap, Plus, Sparkles, Trash2 } from 'lucide-vue-next'
import { useAiStore } from '../stores/ai'
import { testAiProvider } from '../lib/ai'
import type { AiProvider } from '../types'

const ai = useAiStore()
const testing = ref(false)

const provider = computed<AiProvider | undefined>(() => ai.activeProvider)
const canTest = computed(() => Boolean(
  provider.value
  && provider.value.baseUrl.trim()
  // 密钥可能已加密保存在服务器（hasKey），此时本地不再持有明文密钥也能测试。
  && (provider.value.apiKey.trim() || provider.value.hasKey)
  && provider.value.model.trim(),
))

onMounted(() => {
  void ai.loadFromServer()
})

function patch(field: 'name' | 'baseUrl' | 'apiKey' | 'model', value: string): void {
  if (!provider.value || provider.value[field] === value) return
  ai.updateProvider(provider.value.id, { [field]: value })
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

async function testProvider(): Promise<void> {
  if (!provider.value || testing.value) return
  testing.value = true
  try {
    await testAiProvider(provider.value)
    showSuccessToast('连接成功，模型可用')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '连接测试失败')
  } finally {
    testing.value = false
  }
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
.secondary-button { @apply inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40; }
.danger-button { @apply inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-medium text-red-500 transition hover:bg-red-50; }
</style>
