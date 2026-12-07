<template>
  <section class="flex h-full min-h-0 flex-col bg-[#fafafa]">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/70 bg-white px-4 md:px-8">
      <div><h1 class="text-lg font-semibold tracking-tight">设置</h1><p class="mt-0.5 text-[11px] text-zinc-400">连接 Halo、存储策略与编辑器快捷键</p></div>
      <span class="rounded-full border border-zinc-200 bg-white px-3 py-1 text-[10px] font-medium text-zinc-400">Halo 2.27+</span>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8 md:py-8">
      <form class="mx-auto max-w-2xl space-y-5 pb-6" @submit.prevent="saveSettings">
        <section class="settings-card">
          <div class="mb-5 flex items-start gap-3">
            <span class="settings-icon"><Globe2 :size="19" /></span>
            <div><h2 class="text-sm font-semibold">站点连接</h2><p class="mt-1 text-xs leading-5 text-zinc-400">使用你的 Halo 账号凭据，无需单独注册。</p></div>
          </div>
          <label class="field-label" for="site-url">Halo 站点地址</label>
          <input id="site-url" v-model="form.siteUrl" type="url" class="text-input" placeholder="https://blog.example.com" autocomplete="url" />
          <div class="mt-5 grid grid-cols-2 rounded-xl bg-zinc-100 p-1">
            <button type="button" class="auth-tab" :class="{ 'auth-tab-active': form.authMode === 'pat' }" @click="form.authMode = 'pat'">个人访问令牌</button>
            <button type="button" class="auth-tab" :class="{ 'auth-tab-active': form.authMode === 'basic' }" @click="form.authMode = 'basic'">Basic Auth</button>
          </div>
          <template v-if="form.authMode === 'pat'">
            <label class="field-label mt-5" for="halo-token">个人访问令牌（PAT）</label>
            <input id="halo-token" v-model="form.token" type="password" class="text-input" placeholder="pat_••••••••••••••••" autocomplete="off" />
            <p class="field-help">需具备文章、分类、标签、附件与存储策略的读写权限。</p>
          </template>
          <template v-else>
            <div class="mt-5 grid gap-4 sm:grid-cols-2">
              <div><label class="field-label" for="halo-username">用户名</label><input id="halo-username" v-model="form.username" class="text-input" autocomplete="username" /></div>
              <div><label class="field-label" for="halo-password">密码</label><input id="halo-password" v-model="form.password" type="password" class="text-input" autocomplete="current-password" /></div>
            </div>
          </template>
          <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" class="secondary-button" :disabled="testing" @click="saveAndTest"><van-loading v-if="testing" size="15" /><PlugZap v-else :size="16" /> 测试连接</button>
            <button type="submit" class="primary-button"><Check :size="16" /> 保存设置</button>
          </div>
        </section>

        <section class="settings-card">
          <div class="mb-5 flex items-start gap-3">
            <span class="settings-icon"><Database :size="19" /></span>
            <div><h2 class="text-sm font-semibold">附件与对象存储</h2><p class="mt-1 text-xs leading-5 text-zinc-400">自动读取 Halo 已配置的本地、S3、阿里云 OSS 等存储策略。</p></div>
          </div>
          <label class="field-label" for="storage-policy">默认上传策略</label>
          <div class="flex gap-2">
            <select id="storage-policy" v-model="form.storagePolicy" class="text-input bg-white">
              <option value="">自动选择首个可用策略</option>
              <option v-for="policy in storagePolicies" :key="policy.metadata.name" :value="policy.metadata.name">{{ policy.spec.displayName }} · {{ policy.spec.templateName }}</option>
            </select>
            <button type="button" class="secondary-button !w-11 !px-0" title="重新读取存储策略" :disabled="policiesLoading" @click="loadPolicies"><van-loading v-if="policiesLoading" size="15" /><RefreshCw v-else :size="16" /></button>
          </div>
          <p class="field-help leading-5">上传请求只携带策略名称，实际文件由 Halo 和对应插件写入对象存储。AccessKey、Secret 等敏感配置不会传入浏览器。</p>
          <div v-if="storagePolicies.length" class="mt-4 flex flex-wrap gap-2">
            <span v-for="policy in storagePolicies" :key="policy.metadata.name" class="rounded-full bg-zinc-100 px-3 py-1.5 text-[11px] text-zinc-600">{{ policy.spec.displayName }}<span class="ml-1 text-zinc-400">{{ policyType(policy.spec.templateName) }}</span></span>
          </div>
        </section>

        <section class="settings-card">
          <div class="mb-5 flex items-start gap-3">
            <span class="settings-icon"><Keyboard :size="19" /></span>
            <div class="min-w-0 flex-1"><h2 class="text-sm font-semibold">编辑器快捷键</h2><p class="mt-1 text-xs leading-5 text-zinc-400">点击输入框后按下新组合键，Delete 可清除。快捷键在编辑器内生效。</p></div>
            <button type="button" class="secondary-button !h-9 !px-3" @click="form.shortcuts = { ...DEFAULT_SHORTCUTS }"><RotateCcw :size="14" /> 重置</button>
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <label v-for="item in SHORTCUT_DEFINITIONS" :key="item.action" class="flex h-12 items-center justify-between gap-3 rounded-xl border border-zinc-100 bg-zinc-50 px-3">
              <span class="text-xs text-zinc-600">{{ item.label }}</span>
              <input :value="form.shortcuts[item.action]" readonly class="h-8 w-32 cursor-pointer rounded-lg border border-zinc-200 bg-white px-2 text-center font-mono text-[11px] text-zinc-700 outline-none focus:border-zinc-500" placeholder="未设置" @keydown.prevent.stop="captureShortcut(item.action, $event)" />
            </label>
          </div>
        </section>

        <section class="rounded-xl border border-zinc-200/80 bg-zinc-50 p-5">
          <div class="flex items-start gap-3"><Network :size="18" class="mt-0.5 shrink-0 text-zinc-400" /><div><h2 class="text-xs font-semibold text-zinc-600">反向代理说明</h2><p class="mt-2 text-xs leading-6 text-zinc-500">所有 API 请求固定发送至 <code class="rounded bg-white px-1.5 py-0.5 text-zinc-700">/halo-api</code>。请在你的 Web 服务器将 <code class="rounded bg-white px-1.5 py-0.5 text-zinc-700">/halo-api/*</code> 反向代理到真实 Halo 地址；本应用容器不包含代理逻辑。</p></div></div>
        </section>

        <section class="grid gap-3 sm:grid-cols-2">
          <div class="info-card"><HardDrive :size="18" /><div><h2>离线优先</h2><p>有内容的草稿与最近 20 个快照保存在当前浏览器。</p></div></div>
          <div class="info-card"><ShieldCheck :size="18" /><div><h2>本机凭据</h2><p>连接信息仅保存在当前浏览器，不会发送至第三方服务。</p></div></div>
        </section>
        <p class="pt-2 text-center text-[10px] tracking-wide text-zinc-300">Halo Lite Writer · v1.0.0</p>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { showFailToast, showLoadingToast, showSuccessToast } from 'vant'
import { Check, Database, Globe2, HardDrive, Keyboard, Network, PlugZap, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-vue-next'
import type { HaloSettings, HaloStoragePolicy, ShortcutAction } from '../types'
import { fetchStoragePolicies, testConnection } from '../lib/halo'
import { DEFAULT_SHORTCUTS, SHORTCUT_DEFINITIONS, shortcutFromEvent } from '../lib/shortcuts'
import { useSettingsStore } from '../stores/settings'

const settings = useSettingsStore()
const form = reactive<HaloSettings>({ ...settings.config, shortcuts: { ...settings.config.shortcuts } })
const testing = ref(false)
const policiesLoading = ref(false)
const storagePolicies = ref<HaloStoragePolicy[]>([])

function policyType(templateName: string): string {
  if (/aliyun|ali-oss|oss/i.test(templateName)) return '阿里云 OSS'
  if (/s3/i.test(templateName)) return 'S3 兼容'
  if (/local/i.test(templateName)) return '本地存储'
  return templateName
}

function saveSettings(): boolean {
  try {
    settings.save(form)
    showSuccessToast('设置已保存')
    return true
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '设置保存失败')
    return false
  }
}

async function saveAndTest(): Promise<void> {
  try {
    settings.save(form)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '请先完善连接信息')
    return
  }
  testing.value = true
  const loading = showLoadingToast({ message: '正在连接 Halo…', duration: 0, forbidClick: true })
  try {
    await testConnection(settings.config)
    await loadPolicies()
    loading.close()
    showSuccessToast('连接成功')
  } catch (error) {
    loading.close()
    showFailToast(error instanceof Error ? error.message : '连接失败')
  } finally {
    testing.value = false
  }
}

async function loadPolicies(): Promise<void> {
  if (policiesLoading.value) return
  policiesLoading.value = true
  try {
    const candidate = settings.validate(form)
    storagePolicies.value = await fetchStoragePolicies(candidate)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '存储策略读取失败')
  } finally {
    policiesLoading.value = false
  }
}

function captureShortcut(action: ShortcutAction, event: KeyboardEvent): void {
  if (!event.altKey && !event.ctrlKey && !event.metaKey && ['Backspace', 'Delete'].includes(event.key)) {
    form.shortcuts[action] = ''
    return
  }
  const shortcut = shortcutFromEvent(event)
  if (shortcut) form.shortcuts[action] = shortcut
  else if (!['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) showFailToast('快捷键需包含 Ctrl、Alt 或 Meta')
}

onMounted(() => {
  if (settings.isConfigured) void loadPolicies()
})
</script>

<style scoped>
.settings-card { @apply rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm md:p-6; }
.settings-icon { @apply flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600; }
.field-label { @apply mb-2 block text-xs font-medium text-zinc-600; }
.text-input { @apply h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-800 outline-none transition placeholder:text-zinc-300 focus:border-zinc-500 focus:bg-white; }
.field-help { @apply mt-2 text-[11px] text-zinc-400; }
.auth-tab { @apply h-9 rounded-[10px] text-xs font-medium text-zinc-500 transition; }
.auth-tab-active { @apply bg-white text-zinc-900 shadow-sm; }
.primary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700 disabled:opacity-40; }
.secondary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40; }
.info-card { @apply flex items-start gap-3 rounded-xl border border-zinc-200/70 bg-white p-4 text-zinc-400; }
.info-card h2 { @apply text-xs font-semibold text-zinc-600; }
.info-card p { @apply mt-1 text-[11px] leading-5 text-zinc-400; }
</style>
