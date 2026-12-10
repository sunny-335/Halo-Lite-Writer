<template>
  <section class="flex h-full min-h-0 flex-col bg-[#fafafa]">
    <header class="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/70 bg-white px-4 md:px-8">
      <div><h1 class="text-lg font-semibold tracking-tight">设置</h1></div>
      <span class="hidden rounded-full border border-zinc-200 bg-white px-3 py-1 text-[10px] font-medium text-zinc-400 sm:inline-flex">Halo 2.27+</span>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8 md:py-8">
      <form class="mx-auto max-w-2xl space-y-5 pb-6" @submit.prevent="saveSettings">
        <!-- 版本信息：自动检测远端最新版本，有新版本时可查看容器更新命令 -->
        <section class="settings-card">
          <div class="flex items-start gap-3">
            <span class="settings-icon"><CircleArrowUp :size="19" /></span>
            <div class="min-w-0 flex-1">
              <h2 class="text-sm font-semibold">版本信息</h2>
              <p class="mt-1 text-xs leading-5 text-zinc-400">
                当前版本 <span class="font-mono text-zinc-600">v{{ appVersion }}</span>
                <span class="ml-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] text-amber-600">公测</span>
              </p>
            </div>
            <button v-if="hasUpdate" type="button" class="primary-button !h-9 !px-4" @click="updateVisible = true">立即更新</button>
            <button v-else type="button" class="secondary-button !h-9 !px-4" :disabled="checkingUpdate" @click="checkUpdate">
              <RefreshCw :size="15" :class="{ 'animate-spin': checkingUpdate }" /> {{ checkingUpdate ? '检查中' : '检查更新' }}
            </button>
          </div>
          <p class="mt-3 text-[11px]" :class="hasUpdate ? 'text-emerald-600' : updateError ? 'text-amber-600' : 'text-zinc-400'">
            <template v-if="checkingUpdate">正在检查最新版本…</template>
            <template v-else-if="hasUpdate">发现新版本 v{{ latestVersion }}，可更新。</template>
            <template v-else-if="updateError">无法检查更新：{{ updateError }}</template>
            <template v-else-if="latestVersion">已是最新版本。</template>
            <template v-else>尚未检查更新。</template>
          </p>
        </section>

        <section class="settings-card">
          <div class="mb-5 flex items-start gap-3">
            <span class="settings-icon"><SunMoon :size="19" /></span>
            <div><h2 class="text-sm font-semibold">外观</h2><p class="mt-1 text-xs leading-5 text-zinc-400">「跟随时间」会在 19:00 之后自动切换到暗色，次日 07:00 恢复浅色。</p></div>
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <button
              v-for="option in themeOptions"
              :key="option.value"
              type="button"
              class="theme-option"
              :class="{ 'theme-option-active': theme.mode === option.value }"
              @click="theme.setMode(option.value)"
            >
              <component :is="option.icon" :size="16" />
              <span class="flex-1 text-left">{{ option.label }}</span>
              <Check v-if="theme.mode === option.value" :size="15" />
            </button>
          </div>
        </section>

        <section class="settings-card">
          <div class="mb-5 flex items-start gap-3">
            <span class="settings-icon"><ArrowDownToLine :size="19" /></span>
            <div><h2 class="text-sm font-semibold">加载方式</h2><p class="mt-1 text-xs leading-5 text-zinc-400">全局设置，评论、瞬间与附件列表统一使用；默认点击「加载更多」。</p></div>
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <button
              v-for="option in loadModeOptions"
              :key="option.value"
              type="button"
              class="theme-option"
              :class="{ 'theme-option-active': settings.config.loadMode === option.value }"
              @click="settings.update({ loadMode: option.value })"
            >
              <component :is="option.icon" :size="16" />
              <span class="flex-1 text-left">{{ option.label }}<span class="ml-1.5 text-[10px] text-zinc-400">{{ option.hint }}</span></span>
              <Check v-if="settings.config.loadMode === option.value" :size="15" />
            </button>
          </div>
        </section>

        <section class="settings-card">
          <div class="mb-5 flex items-start gap-3">
            <span class="settings-icon"><Database :size="19" /></span>
            <div><h2 class="text-sm font-semibold">存储策略</h2><p class="mt-1 text-xs leading-5 text-zinc-400">读取 Halo 已启用的存储策略，兼容本地存储、S3 协议（腾讯云 COS、七牛、MinIO 等）与阿里云 OSS。</p></div>
          </div>
          <label class="field-label" for="storage-policy">默认上传策略</label>
          <div class="flex gap-2">
            <select
              id="storage-policy"
              :value="settings.config.storagePolicy"
              class="text-input bg-white"
              :disabled="policiesLoading || !settings.isConfigured"
              @change="savePolicy"
            >
              <option value="">自动选择首个可用策略</option>
              <option v-for="policy in storagePolicies" :key="policy.metadata.name" :value="policy.metadata.name">{{ policy.spec.displayName }} · {{ policy.spec.templateName }}</option>
            </select>
            <button type="button" class="secondary-button !w-11 !px-0" title="重新读取存储策略" :disabled="policiesLoading || !settings.isConfigured" @click="loadPolicies"><van-loading v-if="policiesLoading" size="15" /><RefreshCw v-else :size="16" /></button>
          </div>
          <p class="field-help leading-5">选择后立即保存。上传请求只携带策略名称，实际文件由 Halo 和对应插件写入对象存储，AccessKey、Secret 等敏感配置不会传入浏览器。</p>
          <div v-if="storagePolicies.length" class="mt-4 flex flex-wrap gap-2">
            <span v-for="policy in storagePolicies" :key="policy.metadata.name" class="rounded-full px-3 py-1.5 text-[11px]" :class="policy.metadata.name === settings.config.storagePolicy ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600'">
              {{ policy.spec.displayName }}<span class="ml-1 opacity-60">{{ policyType(policy.spec.templateName) }}</span>
            </span>
          </div>
        </section>

        <!-- 编辑器快捷键只在桌面端有意义（移动端没有物理键盘），小屏隐藏 -->
        <section class="settings-card hidden md:block">
          <div class="mb-5 flex items-start gap-3">
            <span class="settings-icon"><Keyboard :size="19" /></span>
            <div class="min-w-0 flex-1"><h2 class="text-sm font-semibold">编辑器快捷键</h2><p class="mt-1 text-xs leading-5 text-zinc-400">点击输入框后按下新组合键；与其他命令重复时会提示且不生效，点击别处取消修改。Delete 可清除，「保存文章」在页面任意位置生效。</p></div>
            <button type="button" class="secondary-button !h-9 !px-3" @click="resetShortcuts"><RotateCcw :size="14" /> 重置</button>
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <label v-for="item in SHORTCUT_DEFINITIONS" :key="item.action" class="flex h-12 items-center justify-between gap-3 rounded-xl border border-zinc-100 bg-zinc-50 px-3">
              <span class="text-xs text-zinc-600">{{ item.label }}</span>
              <input :value="shortcutDisplay(item.action)" readonly class="h-8 w-32 cursor-pointer rounded-lg border border-zinc-200 bg-white px-2 text-center font-mono text-[11px] text-zinc-700 outline-none focus:border-zinc-500" placeholder="未设置" @keydown.prevent.stop="captureShortcut(item.action, $event)" @blur="pendingShortcut = null" />
            </label>
          </div>
        </section>

        <section class="settings-card">
          <div class="mb-5 flex items-start gap-3">
            <span class="settings-icon"><KeyRound :size="19" /></span>
            <div><h2 class="text-sm font-semibold">账号与个人访问令牌</h2><p class="mt-1 text-xs leading-5 text-zinc-400">所有 Halo 操作只使用个人访问令牌（PAT）。令牌经 AES-GCM 加密后保存，界面只显示脱敏结果。</p></div>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="field-label" for="account-site">站点域名</label>
              <input id="account-site" :value="settings.config.siteUrl" class="text-input" readonly />
            </div>
            <div>
              <label class="field-label" for="account-user">登录用户</label>
              <input id="account-user" :value="auth.username" class="text-input" readonly />
            </div>
          </div>
          <label class="field-label mt-4" for="account-token">个人访问令牌</label>
          <div class="masked-token" id="account-token">{{ auth.maskedToken || '尚未配置令牌' }}</div>
          <p class="field-help">加密令牌会同步保存在服务器 SQLite 数据库，在其它设备登录同一账号时可自动获取，多用户互不影响。</p>
          <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" class="secondary-button" @click="logout">退出登录</button>
            <button v-if="auth.token" type="button" class="secondary-button !text-red-500" @click="clearToken">清除令牌</button>
            <button type="button" class="secondary-button" :disabled="testing" @click="test">
              <van-loading v-if="testing" size="15" /><PlugZap v-else :size="16" /> 测试连接
            </button>
            <button type="button" class="primary-button" @click="patVisible = true"><KeyRound :size="16" /> 更换令牌</button>
          </div>
        </section>
        <p class="pt-2 text-center text-[10px] tracking-wide text-zinc-300"><a class="transition hover:text-zinc-500" href="https://github.com/sunny-335/HaloQuill" target="_blank" rel="noreferrer">HaloQuill</a> · 暖心向阳335</p>
      </form>
    </div>

    <PatDialog v-model:show="patVisible" />

    <!-- 更新指引：默认 Docker 更新命令，保留数据卷 -->
    <van-popup v-model:show="updateVisible" position="bottom" round :style="{ maxHeight: '85%' }">
      <div class="p-5">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="text-sm font-semibold">更新到 v{{ latestVersion || 'latest' }}</h2>
            <p class="mt-1 text-[11px] leading-5 text-zinc-400">在服务器上依次执行以下命令即可更新，数据卷 haloquill-data 会保留。</p>
          </div>
          <button type="button" class="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700" @click="updateVisible = false"><X :size="18" /></button>
        </div>
        <pre class="update-code">{{ updateCommands }}</pre>
        <div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <a class="secondary-button" :href="repositoryUrl" target="_blank" rel="noreferrer">查看仓库</a>
          <button type="button" class="primary-button" @click="copyUpdateCommands"><Copy :size="16" /> 复制更新命令</button>
        </div>
      </div>
    </van-popup>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showConfirmDialog, showFailToast, showLoadingToast, showSuccessToast } from 'vant'
import { ArrowDownToLine, Check, ChevronsDown, CircleArrowUp, Copy, Database, KeyRound, Keyboard, Monitor, Moon, MousePointerClick, PlugZap, RefreshCw, RotateCcw, Sun, SunMoon, X } from 'lucide-vue-next'
import type { HaloStoragePolicy, LoadMode, ShortcutAction } from '../types'
import { fetchStoragePolicies, testConnection } from '../lib/halo'
import { DEFAULT_SHORTCUTS, SHORTCUT_DEFINITIONS, shortcutFromEvent } from '../lib/shortcuts'
import { fetchLatestVersion, isNewerVersion } from '../lib/update'
import { copyText } from '../lib/utils'
import { useAuthStore } from '../stores/auth'
import { useSettingsStore } from '../stores/settings'
import { useThemeStore, type ThemeMode, dialogConfirmColor } from '../stores/theme'
import PatDialog from '../components/PatDialog.vue'

const router = useRouter()
const settings = useSettingsStore()
const auth = useAuthStore()
const theme = useThemeStore()
const appVersion = __APP_VERSION__
const themeOptions: { value: ThemeMode; label: string; icon: unknown }[] = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色模式', icon: Sun },
  { value: 'dark', label: '暗色模式', icon: Moon },
  { value: 'auto', label: '跟随时间（19:00–07:00）', icon: SunMoon },
]

const loadModeOptions: { value: LoadMode; label: string; hint: string; icon: unknown }[] = [
  { value: 'click', label: '点击加载', hint: '默认', icon: MousePointerClick },
  { value: 'scroll', label: '下滑加载', hint: '自动加载', icon: ChevronsDown },
]
const testing = ref(false)
const policiesLoading = ref(false)
const patVisible = ref(false)
const storagePolicies = ref<HaloStoragePolicy[]>([])
const checkingUpdate = ref(false)
const latestVersion = ref('')
const updateError = ref('')
const updateVisible = ref(false)
const repositoryUrl = 'https://github.com/sunny-335/HaloQuill'

/** 远端版本是否高于当前版本。 */
const hasUpdate = computed(() => Boolean(latestVersion.value) && isNewerVersion(latestVersion.value, appVersion))

/** 默认 Docker 更新命令：优先使用检测到的新版本标签，否则退回 latest。 */
const updateCommands = computed(() => [
  'docker stop haloquill',
  'docker rm haloquill',
  'docker run -d \\',
  '  --name haloquill \\',
  '  --restart unless-stopped \\',
  '  -p 8888:80 \\',
  '  -v haloquill-data:/app/data \\',
  `  ghcr.io/sunny-335/haloquill:${latestVersion.value || 'latest'}`,
].join('\n'))

/** 读取远端 package.json 的版本号；失败时保留提示，不阻塞设置页其它功能。 */
async function checkUpdate(): Promise<void> {
  if (checkingUpdate.value) return
  checkingUpdate.value = true
  updateError.value = ''
  try {
    const remote = await fetchLatestVersion()
    latestVersion.value = remote.version
  } catch (error) {
    latestVersion.value = ''
    updateError.value = error instanceof Error ? error.message : '网络异常'
  } finally {
    checkingUpdate.value = false
  }
}

async function copyUpdateCommands(): Promise<void> {
  const ok = await copyText(updateCommands.value)
  if (ok) showSuccessToast('更新命令已复制')
  else showFailToast('复制失败，请手动复制命令')
}

function policyType(templateName: string): string {
  if (/aliyun|ali-oss|\boss\b/i.test(templateName)) return '阿里云 OSS'
  if (/cos|tencent/i.test(templateName)) return '腾讯云 COS'
  if (/qiniu/i.test(templateName)) return '七牛云'
  if (/upyun/i.test(templateName)) return '又拍云'
  if (/minio/i.test(templateName)) return 'MinIO'
  if (/s3/i.test(templateName)) return 'S3 兼容'
  if (/local/i.test(templateName)) return '本地存储'
  return templateName
}

function saveSettings(): void {
  try {
    settings.save(settings.config)
    showSuccessToast('设置已保存')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '设置保存失败')
  }
}

function savePolicy(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  try {
    settings.update({ storagePolicy: value })
    showSuccessToast(value ? '默认上传策略已保存' : '已切换为自动选择策略')
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '保存失败')
  }
}

function resetShortcuts(): void {
  settings.update({ shortcuts: { ...DEFAULT_SHORTCUTS } })
  showSuccessToast('快捷键已重置')
}

async function test(): Promise<void> {
  if (!settings.isConfigured) {
    showFailToast('请先配置个人访问令牌')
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
  if (policiesLoading.value || !settings.isConfigured) return
  policiesLoading.value = true
  try {
    storagePolicies.value = await fetchStoragePolicies(settings.config)
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : '存储策略读取失败')
  } finally {
    policiesLoading.value = false
  }
}

const pendingShortcut = ref<{ action: ShortcutAction; value: string } | null>(null)

/** 捕获中的按键先显示在输入框里；失焦即取消，恢复已保存的快捷键。 */
function shortcutDisplay(action: ShortcutAction): string {
  return pendingShortcut.value?.action === action
    ? pendingShortcut.value.value
    : settings.config.shortcuts[action]
}

function captureShortcut(action: ShortcutAction, event: KeyboardEvent): void {
  const shortcuts = { ...settings.config.shortcuts }
  if (!event.altKey && !event.ctrlKey && !event.metaKey && ['Backspace', 'Delete'].includes(event.key)) {
    shortcuts[action] = ''
    pendingShortcut.value = { action, value: '' }
    settings.update({ shortcuts })
    return
  }
  const shortcut = shortcutFromEvent(event)
  if (!shortcut) {
    if (!['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) {
      showFailToast('快捷键需包含 Ctrl、Alt 或 Meta')
    }
    return
  }
  const conflict = (Object.keys(shortcuts) as ShortcutAction[])
    .find((candidate) => candidate !== action && shortcuts[candidate] === shortcut)
  if (conflict) {
    const label = SHORTCUT_DEFINITIONS.find((item) => item.action === conflict)?.label ?? conflict
    showFailToast(`快捷键 ${shortcut} 已被「${label}」占用，请重新按`)
    // 不写入配置，输入框保持原来的快捷键。
    pendingShortcut.value = null
    return
  }
  shortcuts[action] = shortcut
  pendingShortcut.value = { action, value: shortcut }
  try {
    settings.update({ shortcuts })
  } catch (error) {
    pendingShortcut.value = null
    showFailToast(error instanceof Error ? error.message : '快捷键不能重复')
  }
}

async function clearToken(): Promise<void> {
  try {
    await showConfirmDialog({
      title: '清除本机令牌？',
      message: '清除后需要重新输入 PAT 才能继续操作。服务器上的加密令牌不会被删除。',
      confirmButtonText: '清除',
      confirmButtonColor: '#dc2626',
    })
  } catch {
    return
  }
  auth.clearToken()
  patVisible.value = true
}

async function logout(): Promise<void> {
  try {
    await showConfirmDialog({
      title: '退出登录？',
      message: '下次登录同一账号时会自动从服务器获取加密令牌。',
      confirmButtonText: '退出登录',
      confirmButtonColor: dialogConfirmColor(),
    })
  } catch {
    return
  }
  auth.logout()
  await router.replace({ name: 'login' })
}

onMounted(() => {
  if (settings.isConfigured) void loadPolicies()
  void checkUpdate()
})
</script>

<style scoped>
.settings-card { @apply rounded-xl border border-zinc-200/80 bg-white p-5 shadow-sm md:p-6; }
.settings-icon { @apply flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600; }
.field-label { @apply mb-2 block text-xs font-medium text-zinc-600; }
.text-input { @apply h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-800 outline-none transition placeholder:text-zinc-300 focus:border-zinc-500 focus:bg-white disabled:opacity-60; }
.field-help { @apply mt-2 text-[11px] text-zinc-400; }
.masked-token { @apply flex h-11 items-center rounded-xl border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs tracking-wide text-zinc-500; }
.update-code { @apply mt-4 max-h-72 overflow-auto rounded-xl bg-zinc-900 p-4 font-mono text-[11px] leading-6 text-zinc-100; white-space: pre; }
.primary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700 disabled:opacity-40; }
.secondary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-40; }
.theme-option { @apply flex h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50; }
.theme-option-active { @apply border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-900; }
</style>
