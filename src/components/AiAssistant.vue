<template>
  <van-popup :show="show" position="bottom" round teleport="body" :style="{ maxHeight: '88%' }" @update:show="onVisibleChange">
    <div class="flex max-h-[85vh] flex-col">
      <header class="border-b border-zinc-100 px-5 py-4">
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-start gap-2.5">
            <span class="mt-0.5 flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-900 text-white"><Sparkles :size="15" /></span>
            <div>
              <h2 class="text-sm font-semibold text-zinc-900">AI 助手</h2>
              <p class="mt-0.5 text-[11px] text-zinc-400">{{ providerLabel }}</p>
            </div>
          </div>
          <button type="button" class="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700" @click="close"><X :size="18" /></button>
        </div>
        <!-- 编辑器内快速更换供应商与模型 -->
        <div class="mt-3 grid grid-cols-2 gap-2">
          <select class="model-select" :value="ai.settings.activeProviderId" @change="switchProvider(($event.target as HTMLSelectElement).value)">
            <option v-for="item in ai.settings.providers" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
          <select class="model-select" :value="ai.activeProvider?.model ?? ''" @change="switchModel(($event.target as HTMLSelectElement).value)">
            <option v-for="model in modelOptions" :key="model" :value="model">{{ model }}</option>
          </select>
        </div>
      </header>

      <div class="flex-1 overflow-y-auto px-5 py-4">
        <p v-if="error" class="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-600">{{ error }}</p>

        <p v-if="!ai.isReady" class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-5 text-amber-700">
          还没有可用的 AI 供应商，请先到「设置 → AI 助手」填写接口地址、API Key 与模型。
        </p>

        <!-- 功能菜单 -->
        <div v-if="action === 'menu'">
          <div class="mb-3 flex items-center justify-between gap-4 rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-2">
            <label class="flex items-center gap-2 text-[11px] text-zinc-600">
              <van-switch :model-value="ai.settings.keepVoice" size="16px" @update:model-value="(value: boolean) => ai.update({ keepVoice: value })" />
              保留原味
            </label>
            <label class="flex items-center gap-2 text-[11px] text-zinc-600">
              <van-switch :model-value="ai.settings.deAi" size="16px" @update:model-value="(value: boolean) => ai.update({ deAi: value })" />
              去 AI 味
            </label>
          </div>

          <div class="grid gap-2">
            <button type="button" class="action-card" :disabled="!canRun" @click="runContinue">
              <span class="action-icon"><Feather :size="16" /></span>
              <span class="flex-1 text-left">
                <span class="block text-xs font-medium text-zinc-800">续写 / 扩写</span>
                <span class="mt-0.5 block text-[11px] text-zinc-400">{{ selectionText.trim() ? '基于选中段落继续写一段' : '从光标位置顺着逻辑继续写一段' }}</span>
              </span>
            </button>
            <button type="button" class="action-card" :disabled="!canRun" @click="runPolishSelection(false)">
              <span class="action-icon"><PenLine :size="16" /></span>
              <span class="flex-1 text-left">
                <span class="block text-xs font-medium text-zinc-800">选文润色</span>
                <span class="mt-0.5 block text-[11px] text-zinc-400">{{ selectionText.trim() ? `已选中 ${selectionText.trim().length} 字` : '请先在正文中选中需要润色的文字' }}</span>
              </span>
            </button>
            <button type="button" class="action-card" :disabled="!canRun || !paragraphs.length" @click="runPolishAll(false)">
              <span class="action-icon"><Wand2 :size="16" /></span>
              <span class="flex-1 text-left">
                <span class="block text-xs font-medium text-zinc-800">全文润色</span>
                <span class="mt-0.5 block text-[11px] text-zinc-400">通篇润色（{{ paragraphs.length }} 段），结合全文语境，保留结构与配图</span>
              </span>
            </button>
            <button type="button" class="action-card" :disabled="!canRun" @click="runHumanize">
              <span class="action-icon"><Sparkles :size="16" /></span>
              <span class="flex-1 text-left">
                <span class="block text-xs font-medium text-zinc-800">人性化改写（去 AI 味）</span>
                <span class="mt-0.5 block text-[11px] text-zinc-400">{{ selectionText.trim() ? '把选中文字改写得更像真人手写' : '改写全文，去掉机械感与套话' }}</span>
              </span>
            </button>
            <button type="button" class="action-card" :disabled="!canRun || !paragraphs.length" @click="runCheck">
              <span class="action-icon"><ScanSearch :size="16" /></span>
              <span class="flex-1 text-left">
                <span class="block text-xs font-medium text-zinc-800">错别字与语法检查</span>
                <span class="mt-0.5 block text-[11px] text-zinc-400">逐条列出问题与修改建议，确认后应用</span>
              </span>
            </button>
            <button type="button" class="action-card" :disabled="!canRun" @click="runTitles">
              <span class="action-icon"><Type :size="16" /></span>
              <span class="flex-1 text-left">
                <span class="block text-xs font-medium text-zinc-800">生成标题</span>
                <span class="mt-0.5 block text-[11px] text-zinc-400">按生活、情感、故事等类型生成 5 个标题，点击即可替换</span>
              </span>
            </button>
            <button type="button" class="action-card" :disabled="!canRun" @click="runTaxonomy">
              <span class="action-icon"><Tags :size="16" /></span>
              <span class="flex-1 text-left">
                <span class="block text-xs font-medium text-zinc-800">分类与标签</span>
                <span class="mt-0.5 block text-[11px] text-zinc-400">优先推荐已有分类/标签，确认后才新增</span>
              </span>
            </button>
          </div>
        </div>

        <!-- 续写 -->
        <div v-else-if="action === 'continue'">
          <div v-if="loading" class="py-8 text-center text-xs text-zinc-400">
            <van-loading size="20" /> <span class="ml-2">正在顺着思路续写…</span>
          </div>
          <template v-else>
            <div class="result-box whitespace-pre-wrap">{{ continuation }}</div>
            <div class="mt-4 flex gap-2">
              <button type="button" class="secondary-action flex-1" @click="runContinue"><RefreshCw :size="14" /> 重新生成</button>
              <button type="button" class="primary-action flex-1" @click="insertContinuation"><Check :size="14" /> 插入正文</button>
            </div>
          </template>
        </div>

        <!-- 润色 / 人性化改写结果 -->
        <div v-else-if="action === 'polish-selection'">
          <div v-if="loading" class="py-8 text-center text-xs text-zinc-400">
            <van-loading size="20" /> <span class="ml-2">{{ humanizeMode ? '正在改写选中文字…' : '正在润色选中文字…' }}</span>
          </div>
          <template v-else>
            <p class="mb-2 text-[11px] font-medium text-zinc-500">{{ humanizeMode ? '改写结果' : '润色结果' }}</p>
            <div class="result-box whitespace-pre-wrap">{{ selectionResult }}</div>
            <div class="mt-4 flex gap-2">
              <button type="button" class="secondary-action flex-1" @click="runPolishSelection(humanizeMode)"><RefreshCw :size="14" /> 重新生成</button>
              <button type="button" class="primary-action flex-1" @click="applySelection"><Check :size="14" /> 插入到段落下方</button>
            </div>
            <p class="mt-2 text-[11px] leading-5 text-zinc-400">保留原文，在选中段落之后空一行插入结果，再空一行分隔下方内容。</p>
          </template>
        </div>

        <div v-else-if="action === 'polish-all'">
          <div v-if="loading" class="py-8 text-center text-xs text-zinc-400">
            <van-loading size="20" />
            <p class="mt-2">正在结合全文{{ humanizeMode ? '改写' : '润色' }}（共 {{ paragraphs.length }} 段）…</p>
          </div>
          <template v-else>
            <p class="text-xs leading-5 text-zinc-600">已生成 {{ polishResult.length }} 段{{ humanizeMode ? '改写' : '润色' }}结果：</p>
            <div class="result-box mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap">{{ polishedPreview }}</div>
            <label class="mt-3 flex items-center justify-between gap-3 rounded-xl border border-zinc-100 bg-zinc-50 px-3 py-2.5">
              <span class="min-w-0">
                <span class="block text-xs font-medium text-zinc-700">插入到文末</span>
                <span class="mt-0.5 block text-[11px] text-zinc-400">不替换原文，在文章最后空一行插入润色结果</span>
              </span>
              <van-switch :model-value="insertToEnd" size="18px" @update:model-value="(value: boolean) => insertToEnd = value" />
            </label>
            <p class="mt-2 text-[11px] leading-5 text-zinc-400">{{ insertToEnd ? '原文保持不变，润色结果会追加到文章末尾。' : '应用到正文后可撤销（Ctrl+Z）；配图、代码块等非文字内容不会改动，段落内加粗、链接等行内样式会以纯文本重写。' }}</p>
            <div class="mt-4 flex gap-2">
              <button type="button" class="secondary-action flex-1" @click="runPolishAll(humanizeMode)"><RefreshCw :size="14" /> 重新生成</button>
              <button type="button" class="primary-action flex-1" @click="applyParagraphs"><Check :size="14" /> {{ insertToEnd ? '插入到文末' : '应用到正文' }}</button>
            </div>
          </template>
        </div>

        <!-- 错别字与语法检查 -->
        <div v-else-if="action === 'check'">
          <div v-if="loading" class="py-8 text-center text-xs text-zinc-400">
            <van-loading size="20" />
            <p class="mt-2">正在检查第 {{ progress.done }} / {{ progress.total }} 段…</p>
          </div>
          <template v-else>
            <p v-if="!issues.length" class="py-6 text-center text-xs text-zinc-400">没有发现明显的错别字或语法问题。</p>
            <template v-else>
              <p class="mb-2 text-[11px] text-zinc-400">共 {{ issues.length }} 处，默认全部选中，可逐条取消。</p>
              <div class="grid gap-2">
                <button
                  v-for="(issue, index) in issues"
                  :key="`${issue.index}-${index}`"
                  type="button"
                  class="issue-item"
                  :class="{ 'issue-item-active': selectedIssues.has(index) }"
                  @click="toggleIssue(index)"
                >
                  <span class="issue-check" :class="{ 'issue-check-active': selectedIssues.has(index) }"><Check v-if="selectedIssues.has(index)" :size="11" /></span>
                  <span class="min-w-0 flex-1 text-left">
                    <span class="block text-[11px] text-zinc-400">第 {{ issue.index }} 段 · {{ issue.reason }}</span>
                    <span class="mt-0.5 block text-xs leading-5 text-zinc-700"><span class="text-red-500 line-through">{{ issue.original }}</span> → <span class="text-emerald-600">{{ issue.suggestion }}</span></span>
                  </span>
                </button>
              </div>
              <button type="button" class="primary-action mt-4 w-full" :disabled="!selectedIssues.size" @click="applyFixes">
                <Check :size="14" /> 应用选中的 {{ selectedIssues.size }} 处修改
              </button>
            </template>
          </template>
        </div>

        <!-- 标题生成 -->
        <div v-else-if="action === 'titles'">
          <div class="mb-3 flex flex-wrap gap-1.5">
            <button
              v-for="style in titleStyles"
              :key="style.value"
              type="button"
              class="chip"
              :class="{ 'chip-active': titleStyle === style.value }"
              :disabled="loading"
              @click="changeTitleStyle(style.value)"
            >{{ style.label }}</button>
          </div>
          <div v-if="loading" class="py-8 text-center text-xs text-zinc-400">
            <van-loading size="20" /> <span class="ml-2">正在按「{{ titleStyleLabel }}」生成标题…</span>
          </div>
          <template v-else>
            <div class="grid gap-2">
              <button v-for="title in titles" :key="title" type="button" class="title-item" @click="chooseTitle(title)">
                <span class="flex-1 text-left">{{ title }}</span>
                <Check :size="14" class="shrink-0 text-zinc-300" />
              </button>
            </div>
            <button type="button" class="secondary-action mt-3 w-full" @click="runTitles">
              <RefreshCw :size="14" /> 换一批
            </button>
          </template>
        </div>

        <!-- 分类与标签 -->
        <div v-else-if="action === 'taxonomy'">
          <div v-if="loading" class="py-8 text-center text-xs text-zinc-400">
            <van-loading size="20" /> <span class="ml-2">正在分析文章…</span>
          </div>
          <template v-else>
            <p class="text-[11px] leading-5 text-zinc-400">默认全部不选中。标记「已有」的会直接复用，其余的在你确认后才会新建。</p>

            <section class="mt-4">
              <h3 class="text-[11px] font-medium text-zinc-500">分类建议</h3>
              <div class="mt-2 flex flex-wrap gap-2">
                <button
                  v-for="name in suggestions.categories"
                  :key="`c-${name}`"
                  type="button"
                  class="chip"
                  :class="{ 'chip-active': selectedCategories.has(name) }"
                  @click="toggleCategory(name)"
                >
                  {{ name }}
                  <span v-if="isExistingCategory(name)" class="chip-badge">已有</span>
                </button>
                <span v-if="!suggestions.categories.length" class="text-[11px] text-zinc-400">没有合适的分类建议</span>
              </div>
            </section>

            <section class="mt-4">
              <h3 class="text-[11px] font-medium text-zinc-500">标签建议</h3>
              <div class="mt-2 flex flex-wrap gap-2">
                <button
                  v-for="name in suggestions.tags"
                  :key="`t-${name}`"
                  type="button"
                  class="chip"
                  :class="{ 'chip-active': selectedTags.has(name) }"
                  @click="toggleTag(name)"
                >
                  {{ name }}
                  <span v-if="isExistingTag(name)" class="chip-badge">已有</span>
                </button>
                <span v-if="!suggestions.tags.length" class="text-[11px] text-zinc-400">没有合适的标签建议</span>
              </div>
            </section>

            <button type="button" class="primary-action mt-5 w-full" :disabled="!selectedCategories.size && !selectedTags.size" @click="confirmTaxonomies">
              <Check :size="14" /> 确认使用（{{ selectedCategories.size + selectedTags.size }} 项）
            </button>
          </template>
        </div>
      </div>

      <footer v-if="action !== 'menu'" class="border-t border-zinc-100 px-5 py-3">
        <button type="button" class="w-full text-center text-[11px] text-zinc-400 transition hover:text-zinc-600" @click="backToMenu">返回功能列表</button>
      </footer>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { showFailToast, showSuccessToast } from 'vant'
import { Check, Feather, PenLine, RefreshCw, ScanSearch, Sparkles, Tags, Type, Wand2, X } from 'lucide-vue-next'
import { useAiStore } from '../stores/ai'
import {
  TITLE_STYLES,
  checkParagraphs,
  continueWriting,
  generateTitles,
  polishArticle,
  polishSelection,
  suggestTaxonomies,
  type ParagraphIssue,
  type TaxonomySuggestion,
  type TitleStyle,
} from '../lib/ai'

const props = defineProps<{
  show: boolean
  title: string
  contentText: string
  selectionText: string
  /** 光标前的正文，用于续写时提供上下文 */
  contextText: string
  paragraphs: string[]
  categories: string[]
  tags: string[]
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  'apply-selection': [text: string]
  'apply-paragraphs': [texts: string[]]
  'insert-polished': [texts: string[]]
  'insert-text': [text: string]
  'apply-fixes': [issues: ParagraphIssue[]]
  'fill-title': [title: string]
  'apply-taxonomies': [payload: { categories: string[]; tags: string[] }]
}>()

const ai = useAiStore()
type Action = 'menu' | 'continue' | 'polish-selection' | 'polish-all' | 'check' | 'titles' | 'taxonomy'
const action = ref<Action>('menu')
const loading = ref(false)
const error = ref('')
const humanizeMode = ref(false)
const selectionResult = ref('')
const polishResult = ref<string[]>([])
/** 全文润色结果预览：按段落空行拼接 */
const polishedPreview = computed(() => polishResult.value.join('\n\n'))
/** 全文润色是否改为追加到文末（默认关闭，即原位替换） */
const insertToEnd = ref(false)
const continuation = ref('')
const titles = ref<string[]>([])
/** 标题生成类型：默认生活类，可在结果页切换后重新生成。 */
const titleStyle = ref<TitleStyle>('life')
const titleStyles = TITLE_STYLES
const titleStyleLabel = computed(() => TITLE_STYLES.find((item) => item.value === titleStyle.value)?.label ?? '生活类')
const issues = ref<ParagraphIssue[]>([])
const selectedIssues = ref(new Set<number>())
const suggestions = ref<TaxonomySuggestion>({ categories: [], tags: [] })
const selectedCategories = ref(new Set<string>())
const selectedTags = ref(new Set<string>())
const progress = reactive({ done: 0, total: 0 })
/** 当前 AI 请求的取消控制器：关闭面板或重新发起时中止旧请求。 */
let controller: AbortController | null = null

function startRequest(): AbortSignal {
  controller?.abort()
  controller = new AbortController()
  return controller.signal
}

const providerLabel = computed(() => {
  if (!ai.settings.enabled) return 'AI 功能已在设置中关闭'
  const provider = ai.activeProvider
  if (!provider) return '未配置供应商'
  return `${provider.name} · ${provider.model || '未选择模型'}`
})
const canRun = computed(() => ai.isReady)
const modelOptions = computed(() => {
  const provider = ai.activeProvider
  if (!provider) return []
  return [...new Set([provider.model, ...provider.models].filter(Boolean))]
})

const existingCategoryNames = computed(() => new Set(props.categories.map((name) => name.trim().toLowerCase())))
const existingTagNames = computed(() => new Set(props.tags.map((name) => name.trim().toLowerCase())))

watch(() => props.show, (visible) => {
  if (visible) {
    error.value = ''
    // 首次打开时从本地服务器同步供应商配置（密钥不回传浏览器）。
    void ai.loadFromServer()
    if (action.value !== 'menu' && !loading.value) action.value = 'menu'
  }
})

function onVisibleChange(value: boolean): void {
  if (!value) {
    controller?.abort()
    controller = null
  }
  emit('update:show', value)
}

function close(): void {
  controller?.abort()
  controller = null
  emit('update:show', false)
}

function isAborted(caught: unknown): boolean {
  return (caught as Error)?.name === 'AbortError'
}

function backToMenu(): void {
  if (loading.value) return
  action.value = 'menu'
  error.value = ''
}

function providerOrThrow() {
  const provider = ai.activeProvider
  if (!provider) throw new Error('请先在设置中配置 AI 供应商')
  return provider
}

function fail(caught: unknown): void {
  error.value = caught instanceof Error ? caught.message : 'AI 请求失败，请稍后重试'
}

function switchProvider(id: string): void {
  ai.setActiveProvider(id)
}

function switchModel(model: string): void {
  const provider = ai.activeProvider
  if (!provider || !model) return
  ai.updateProvider(provider.id, { model })
}

function styleOptions(): { temperature: number; maxTokens: number; keepVoice: boolean; deAi: boolean } {
  return {
    temperature: ai.settings.temperature,
    maxTokens: ai.settings.maxTokens,
    keepVoice: ai.settings.keepVoice,
    deAi: ai.settings.deAi,
  }
}

async function runContinue(): Promise<void> {
  if (loading.value) return
  action.value = 'continue'
  loading.value = true
  error.value = ''
  continuation.value = ''
  const signal = startRequest()
  try {
    continuation.value = await continueWriting(providerOrThrow(), {
      title: props.title,
      context: props.selectionText.trim() || props.contextText.trim() || props.contentText,
    }, { ...styleOptions(), signal })
  } catch (caught) {
    if (isAborted(caught)) return
    fail(caught)
    action.value = 'menu'
  } finally {
    loading.value = false
  }
}

async function runPolishSelection(humanize: boolean): Promise<void> {
  if (loading.value) return
  const text = props.selectionText.trim()
  if (!text) {
    showFailToast('请先在正文中选中需要处理的文字')
    return
  }
  humanizeMode.value = humanize
  action.value = 'polish-selection'
  loading.value = true
  error.value = ''
  const signal = startRequest()
  try {
    selectionResult.value = await polishSelection(providerOrThrow(), text, {
      ...styleOptions(),
      humanize,
      signal,
    })
  } catch (caught) {
    if (isAborted(caught)) return
    fail(caught)
    action.value = 'menu'
  } finally {
    loading.value = false
  }
}

async function runPolishAll(humanize: boolean): Promise<void> {
  if (loading.value) return
  if (!props.paragraphs.length) {
    showFailToast('正文还没有可处理的文字')
    return
  }
  humanizeMode.value = humanize
  action.value = 'polish-all'
  loading.value = true
  error.value = ''
  polishResult.value = []
  const signal = startRequest()
  try {
    const result = await polishArticle(providerOrThrow(), props.paragraphs, {
      ...styleOptions(),
      humanize,
      signal,
    })
    polishResult.value = result.texts
  } catch (caught) {
    if (isAborted(caught)) return
    fail(caught)
    action.value = 'menu'
  } finally {
    loading.value = false
  }
}

function runHumanize(): void {
  if (props.selectionText.trim()) void runPolishSelection(true)
  else void runPolishAll(true)
}

async function runCheck(): Promise<void> {
  if (loading.value) return
  if (!props.paragraphs.length) {
    showFailToast('正文还没有可检查的文字')
    return
  }
  action.value = 'check'
  loading.value = true
  error.value = ''
  issues.value = []
  selectedIssues.value = new Set()
  progress.done = 0
  progress.total = props.paragraphs.length
  const signal = startRequest()
  try {
    issues.value = await checkParagraphs(providerOrThrow(), props.paragraphs, {
      maxTokens: Math.min(ai.settings.maxTokens, 1200),
      signal,
      onProgress: (done, total) => {
        progress.done = done
        progress.total = total
      },
    })
    selectedIssues.value = new Set(issues.value.map((_, index) => index))
  } catch (caught) {
    if (isAborted(caught)) return
    fail(caught)
    action.value = 'menu'
  } finally {
    loading.value = false
  }
}

async function runTitles(): Promise<void> {
  if (loading.value) return
  action.value = 'titles'
  loading.value = true
  error.value = ''
  titles.value = []
  const signal = startRequest()
  try {
    titles.value = await generateTitles(providerOrThrow(), {
      title: props.title,
      content: props.contentText,
    }, {
      temperature: Math.max(0.6, ai.settings.temperature),
      maxTokens: Math.min(ai.settings.maxTokens, 800),
      style: titleStyle.value,
      signal,
    })
  } catch (caught) {
    if (isAborted(caught)) return
    fail(caught)
    action.value = 'menu'
  } finally {
    loading.value = false
  }
}

async function runTaxonomy(): Promise<void> {
  if (loading.value) return
  action.value = 'taxonomy'
  loading.value = true
  error.value = ''
  suggestions.value = { categories: [], tags: [] }
  selectedCategories.value = new Set()
  selectedTags.value = new Set()
  const signal = startRequest()
  try {
    suggestions.value = await suggestTaxonomies(providerOrThrow(), {
      title: props.title,
      content: props.contentText,
      categories: props.categories,
      tags: props.tags,
    }, {
      temperature: Math.min(0.5, ai.settings.temperature),
      maxTokens: Math.min(ai.settings.maxTokens, 600),
      signal,
    })
  } catch (caught) {
    if (isAborted(caught)) return
    fail(caught)
    action.value = 'menu'
  } finally {
    loading.value = false
  }
}

function applySelection(): void {
  if (!selectionResult.value.trim()) return
  emit('apply-selection', selectionResult.value)
  showSuccessToast('已在段落后方插入结果，可对比后删除原文')
  close()
}

function applyParagraphs(): void {
  if (!polishResult.value.length) return
  if (insertToEnd.value) {
    emit('insert-polished', polishResult.value)
    showSuccessToast('已在文末插入润色结果，原文保持不变')
  } else {
    emit('apply-paragraphs', polishResult.value)
    showSuccessToast('已应用到正文，可撤销还原')
  }
  close()
}

function insertContinuation(): void {
  if (!continuation.value.trim()) return
  emit('insert-text', continuation.value)
  showSuccessToast('已插入续写内容')
  close()
}

function toggleIssue(index: number): void {
  const next = new Set(selectedIssues.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  selectedIssues.value = next
}

function applyFixes(): void {
  const chosen = issues.value.filter((_, index) => selectedIssues.value.has(index))
  if (!chosen.length) return
  emit('apply-fixes', chosen)
  showSuccessToast(`已应用 ${chosen.length} 处修改`)
  close()
}

function chooseTitle(title: string): void {
  emit('fill-title', title)
  showSuccessToast('已填充标题')
  close()
}

/** 切换标题类型后立即按新类型重新生成。 */
function changeTitleStyle(style: TitleStyle): void {
  if (loading.value || titleStyle.value === style) return
  titleStyle.value = style
  void runTitles()
}

function isExistingCategory(name: string): boolean {
  return existingCategoryNames.value.has(name.trim().toLowerCase())
}

function isExistingTag(name: string): boolean {
  return existingTagNames.value.has(name.trim().toLowerCase())
}

function toggleCategory(name: string): void {
  const next = new Set(selectedCategories.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  selectedCategories.value = next
}

function toggleTag(name: string): void {
  const next = new Set(selectedTags.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  selectedTags.value = next
}

function confirmTaxonomies(): void {
  emit('apply-taxonomies', {
    categories: [...selectedCategories.value],
    tags: [...selectedTags.value],
  })
  close()
}
</script>

<style scoped>
.model-select { @apply h-9 w-full rounded-lg border border-zinc-200 bg-white px-2 text-[11px] text-zinc-700 outline-none transition focus:border-zinc-500; }
.action-card { @apply flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-3 text-left transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-50; }
.action-icon { @apply flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600; }
.result-box { @apply rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs leading-6 text-zinc-700; }
.title-item { @apply flex items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2.5 text-xs leading-5 text-zinc-700 transition hover:border-zinc-400 hover:bg-zinc-50; }
.issue-item { @apply flex items-start gap-2 rounded-xl border border-zinc-200 px-3 py-2.5 transition hover:border-zinc-300; }
.issue-item-active { @apply border-zinc-300 bg-zinc-50; }
.issue-check { @apply mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border border-zinc-300 text-white; }
.issue-check-active { @apply border-zinc-900 bg-zinc-900; }
.primary-action { @apply flex h-10 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white transition hover:bg-zinc-700 disabled:opacity-40; }
.secondary-action { @apply flex h-10 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50; }
.chip { @apply inline-flex items-center gap-1 rounded-full border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 transition hover:border-zinc-400; }
.chip-active { @apply border-zinc-900 bg-zinc-900 text-white; }
.chip-badge { @apply rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500; }
</style>
