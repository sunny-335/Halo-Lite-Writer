<template>
  <div class="flex min-h-dvh items-center justify-center bg-[#f7f7f8] px-4 py-10">
    <div class="w-full max-w-md">
      <div class="mb-6 flex items-center gap-3">
        <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-sm">
          <PenLine :size="21" stroke-width="1.8" />
        </span>
        <div>
          <p class="text-[15px] font-semibold tracking-tight">HaloQuill</p>
          <p class="text-[11px] uppercase tracking-[0.2em] text-zinc-400">Writing Desk</p>
        </div>
      </div>

      <!-- 第一步：用户名 + 密码，服务器有绑定则直接登录并同步 -->
      <form v-if="step === 'account'" class="rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-sm" @submit.prevent="submitAccount">
        <h1 class="text-lg font-semibold tracking-tight">登录 Halo 站点</h1>
        <p class="mt-1.5 text-xs leading-5 text-zinc-400">输入 Halo 用户名和密码。已绑定过的账号会直接登录并同步内容；首次使用会引导配置域名与访问令牌。</p>

        <label class="field-label mt-6" for="login-username">用户名</label>
        <input id="login-username" v-model="form.username" class="text-input" placeholder="Halo 用户名" autocomplete="username" required />

        <label class="field-label mt-4" for="login-password">密码</label>
        <input id="login-password" v-model="form.password" type="password" class="text-input" placeholder="Halo 登录密码" autocomplete="current-password" required />

        <p v-if="error" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-600">{{ error }}</p>

        <button type="submit" class="primary-button mt-6 w-full" :disabled="auth.busy || checking">
          <van-loading v-if="auth.busy || checking" size="15" />
          <LogIn v-else :size="16" />
          {{ auth.busy ? '正在登录…' : checking ? '正在查询账号…' : '登录' }}
        </button>

        <button type="button" class="mt-3 w-full text-center text-[11px] text-zinc-400 transition hover:text-zinc-600" @click="switchToConfigure">
          没找到账号？手动配置站点域名和访问令牌
        </button>
      </form>

      <!-- 第二步：首次配置域名 + PAT -->
      <form v-else class="rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-sm" @submit.prevent="submitConfigure">
        <h1 class="text-lg font-semibold tracking-tight">首次配置</h1>
        <p class="mt-1.5 text-xs leading-5 text-zinc-400">服务器上没有「{{ form.username || '该用户名' }}」的绑定记录。填写站点域名和个人访问令牌，完成绑定后即可登录。</p>

        <label class="field-label mt-6" for="config-username">用户名</label>
        <input id="config-username" v-model="form.username" class="text-input" placeholder="Halo 用户名" autocomplete="username" required />

        <label class="field-label mt-4" for="config-password">密码</label>
        <input id="config-password" v-model="form.password" type="password" class="text-input" placeholder="Halo 登录密码" autocomplete="current-password" required />

        <label class="field-label mt-4" for="config-site">站点域名</label>
        <input id="config-site" v-model="form.siteUrl" type="url" class="text-input" placeholder="https://blog.example.com" autocomplete="url" required />

        <label class="field-label mt-4" for="config-token">个人访问令牌（PAT）</label>
        <input id="config-token" v-model="form.token" type="password" class="text-input" placeholder="在 Halo 后台 → 个人中心 → 个人令牌 创建" autocomplete="off" required />
        <p class="mt-2 text-[11px] leading-5 text-zinc-400">令牌会使用密码派生的密钥加密后保存到服务器，换设备用同一用户名密码即可自动获取。</p>

        <p v-if="error" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-600">{{ error }}</p>

        <button type="submit" class="primary-button mt-6 w-full" :disabled="auth.busy || checking">
          <van-loading v-if="auth.busy || checking" size="15" />
          <ShieldCheck v-else :size="16" />
          {{ auth.busy ? '正在校验并绑定…' : checking ? '正在校验…' : '完成配置并登录' }}
        </button>

        <button type="button" class="mt-3 w-full text-center text-[11px] text-zinc-400 transition hover:text-zinc-600" @click="step = 'account'">
          返回，使用用户名密码登录
        </button>
      </form>

      <p class="mt-6 text-center text-[10px] tracking-wide text-zinc-300">HaloQuill v{{ appVersion }} · 暖心向阳335</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { LogIn, PenLine, ShieldCheck } from 'lucide-vue-next'
import { useAuthStore } from '../stores/auth'
import { useSettingsStore } from '../stores/settings'
import { HaloApiError } from '../lib/halo'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const settings = useSettingsStore()
const appVersion = __APP_VERSION__
const error = ref('')
const checking = ref(false)
const step = ref<'account' | 'configure'>('account')
const form = reactive({
  siteUrl: auth.siteUrl || settings.config.siteUrl,
  username: auth.username,
  password: '',
  token: '',
})

/** 把底层错误翻译成用户能直接理解的原因。 */
function describeError(caught: unknown): string {
  if (caught instanceof HaloApiError && caught.status === 401) {
    return '用户名或密码错误，或站点开启了二次验证'
  }
  const message = caught instanceof Error ? caught.message : '登录失败，请稍后重试'
  if (/halo-api|反向代理|502/i.test(message)) {
    return `未配置 /halo-api 反向代理或代理不可用：${message}`
  }
  return message
}

async function finish(): Promise<void> {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
  await router.replace(redirect.startsWith('/') ? redirect : '/')
}

/** 第一步：查询服务器账号库，有绑定直接登录，没有则进入首次配置。 */
async function submitAccount(): Promise<void> {
  error.value = ''
  checking.value = true
  try {
    const boundSite = await auth.lookupSite(form.username)
    if (!boundSite) {
      step.value = 'configure'
      return
    }
    await auth.login({ siteUrl: boundSite, username: form.username, password: form.password })
    await finish()
  } catch (caught) {
    error.value = describeError(caught)
  } finally {
    checking.value = false
  }
}

/** 第二步：校验 PAT 与账号密码，绑定域名并保存加密令牌后登录。 */
async function submitConfigure(): Promise<void> {
  error.value = ''
  checking.value = true
  try {
    await auth.configure({
      siteUrl: form.siteUrl,
      username: form.username,
      password: form.password,
      token: form.token,
    })
    await finish()
  } catch (caught) {
    error.value = describeError(caught)
  } finally {
    checking.value = false
  }
}

function switchToConfigure(): void {
  error.value = ''
  step.value = 'configure'
}
</script>

<style scoped>
.field-label { @apply mb-2 block text-xs font-medium text-zinc-600; }
.text-input { @apply h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-800 outline-none transition placeholder:text-zinc-300 focus:border-zinc-500 focus:bg-white; }
.primary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700 disabled:opacity-40; }
</style>
