<template>
  <van-popup
    :show="show"
    position="center"
    round
    teleport="body"
    :close-on-click-overlay="closable"
    class="w-[min(92vw,460px)]"
    @update:show="onUpdateShow"
  >
    <div class="p-6">
      <div class="flex items-start gap-3">
        <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
          <KeyRound :size="18" />
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="text-sm font-semibold">配置个人访问令牌</h2>
          <p class="mt-1 text-[11px] leading-5 text-zinc-400">
            所有 Halo 操作都通过个人访问令牌（PAT）完成。令牌会以 AES-GCM 加密后保存在本机与服务器的 SQLite 数据库，明文不会写入本地存储。
          </p>
        </div>
        <button v-if="closable" type="button" class="-mr-1 -mt-1 flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-100" aria-label="关闭" @click="close">
          <X :size="17" />
        </button>
      </div>

      <div v-if="hasToken && !editing" class="mt-5">
        <label class="field-label">当前令牌</label>
        <div class="masked-token">{{ auth.maskedToken }}</div>
        <div class="mt-4 flex gap-2">
          <button type="button" class="secondary-button flex-1" @click="startEditing"><RefreshCw :size="15" /> 更换令牌</button>
          <button v-if="closable" type="button" class="secondary-button flex-1" @click="close">关闭</button>
        </div>
      </div>

      <form v-else @submit.prevent="save">
        <label class="field-label mt-5" for="pat-input">个人访问令牌（PAT）</label>
        <input
          id="pat-input"
          v-model="draft"
          type="password"
          class="text-input font-mono"
          placeholder="pat_xxxxxxxxxxxxxxxxxxxx"
          autocomplete="off"
          spellcheck="false"
        />
        <p class="field-help leading-5">
          在 Halo 控制台「个人中心 → 个人令牌」中创建，需要文章、分类、标签、附件与存储策略的读写权限。
        </p>
        <p v-if="error" class="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-600">{{ error }}</p>
        <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button v-if="closable" type="button" class="secondary-button" @click="close">取消</button>
          <button type="submit" class="primary-button" :disabled="saving">
            <van-loading v-if="saving" size="15" />
            <ShieldCheck v-else :size="16" />
            {{ saving ? '正在校验…' : '加密保存' }}
          </button>
        </div>
      </form>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { showFailToast, showSuccessToast, showToast } from 'vant'
import { KeyRound, RefreshCw, ShieldCheck, X } from 'lucide-vue-next'
import { useAuthStore } from '../stores/auth'

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ 'update:show': [value: boolean] }>()

const auth = useAuthStore()
const draft = ref('')
const saving = ref(false)
const editing = ref(false)
const error = ref('')
const hasToken = computed(() => Boolean(auth.token))
const closable = computed(() => hasToken.value)

watch(() => props.show, (visible) => {
  if (!visible) return
  error.value = ''
  editing.value = !hasToken.value
})

function onUpdateShow(value: boolean): void {
  if (!value && !closable.value) return
  emit('update:show', value)
}

function close(): void {
  if (!closable.value) return
  emit('update:show', false)
}

function startEditing(): void {
  draft.value = ''
  error.value = ''
  editing.value = true
}

async function save(): Promise<void> {
  error.value = ''
  saving.value = true
  try {
    const result = await auth.saveToken(draft.value)
    if (result.synced) {
      showSuccessToast('令牌已加密保存')
    } else {
      showToast({ message: `令牌已保存在本机，服务器同步失败：${result.warning ?? '未知错误'}`, duration: 4000 })
    }
    draft.value = ''
    editing.value = false
    emit('update:show', false)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '令牌校验失败'
    showFailToast(error.value)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.field-label { @apply mb-2 block text-xs font-medium text-zinc-600; }
.text-input { @apply h-11 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-800 outline-none transition placeholder:text-zinc-300 focus:border-zinc-500 focus:bg-white; }
.field-help { @apply mt-2 text-[11px] text-zinc-400; }
.masked-token { @apply flex h-11 items-center rounded-xl border border-zinc-200 bg-zinc-50 px-3 font-mono text-xs tracking-wide text-zinc-500; }
.primary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white shadow-sm transition hover:bg-zinc-700 disabled:opacity-40; }
.secondary-button { @apply flex h-11 items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50; }
</style>
