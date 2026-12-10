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

      <form class="rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-sm" @submit.prevent="submit">
        <h1 class="text-lg font-semibold tracking-tight">登录 Halo 站点</h1>
        <p class="mt-1.5 text-xs leading-5 text-zinc-400">使用 Halo 账号验证身份，凭据只用于登录校验与加密存储访问令牌，不会留存在本机。</p>

        <label class="field-label mt-6" for="login-site">站点域名</label>
        <input id="login-site" v-model="form.siteUrl" type="url" class="text-input" placeholder="https://blog.example.com" autocomplete="url" required />

        <label class="field-label mt-4" for="login-username">用户名</label>
        <input id="login-username" v-model="form.username" class="text-input" placeholder="Halo 用户名" autocomplete="username" required />

        <label class="field-label mt-4" for="login-password">密码</label>
        <input id="login-password" v-model="form.password" type="password" class="text-input" placeholder="Halo 登录密码" autocomplete="current-password" required />

        <p v-if="error" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-600">{{ error }}</p>

        <button type="submit" class="primary-button mt-6 w-full" :disabled="auth.busy">
          <van-loading v-if="auth.busy" size="15" />
          <LogIn v-else :size="16" />
          {{ auth.busy ? '正在验证…' : '登录' }}
        </button>

        <div class="mt-5 flex items-start gap-2 rounded-xl bg-zinc-50 px-3 py-3 text-[11px] leading-5 text-zinc-400">
          <ShieldCheck :size="15" class="mt-0.5 shrink-0 text-zinc-400" />
          <span>首次登录需要配置个人访问令牌（PAT）。令牌会加密后保存到服务器数据库，在其它设备登录同一账号时可自动获取。</span>
        </div>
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

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const settings = useSettingsStore()
const appVersion = __APP_VERSION__
const error = ref('')
const form = reactive({
  siteUrl: auth.siteUrl || settings.config.siteUrl,
  username: auth.username,
  password: '',
})

async function submit(): Promise<void> {
  error.value = ''
  try {
    await auth.login({ ...form })
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(redirect.startsWith('/') ? redirect : '/')
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '登录失败，请检查域名与账号密码'
  }
}
</script>

<style scoped>
.field-label { @apply mb-2 block text-xs font-medium text-zinc-600; }
.text-input { @apply h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-800 outline-none transition placeholder:text-zinc-300 focus:border-zinc-500 focus:bg-white; }
.primary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700 disabled:opacity-40; }
</style>
