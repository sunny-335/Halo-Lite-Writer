import type { AiModelLimit, AiProvider, AiProviderKind, AiSettings } from '../types'
import { ACCOUNT_STORAGE_KEY } from './utils'
import { fromBase64, toBase64 } from './crypto'

/** 当前账号指纹，用作服务器端 AI 配置的归属标识；未登录时返回 null。 */
export function currentAiOwner(): string | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { fingerprint?: unknown }
    return typeof parsed.fingerprint === 'string' && /^[a-f0-9]{64}$/i.test(parsed.fingerprint)
      ? parsed.fingerprint.toLowerCase()
      : null
  } catch {
    return null
  }
}

/** 预设供应商：均使用 OpenAI 兼容的 /chat/completions 协议。 */
export const AI_PROVIDER_PRESETS: Array<Pick<AiProvider, 'id' | 'name' | 'kind' | 'baseUrl' | 'model' | 'models'>> = [
  {
    id: 'preset-stepfun',
    name: 'StepFun',
    kind: 'stepfun' as AiProviderKind,
    baseUrl: 'https://api.stepfun.com/v1',
    model: 'step-2-16k',
    models: ['step-2-16k', 'step-1-8k', 'step-1v-8k'],
  },
  {
    id: 'preset-ling',
    name: '百灵',
    kind: 'ling' as AiProviderKind,
    baseUrl: 'https://api.tbox.cn/api/llm/v1',
    model: 'Ling-3.2-flash',
    models: ['Ling-3.2-flash', 'Ling-3.2-air', 'Ling-3.1-flash'],
  },
  {
    id: 'preset-spark',
    name: '讯飞星辰',
    kind: 'spark' as AiProviderKind,
    baseUrl: 'https://spark-api-open.xf-yun.com/v1',
    model: 'generalv3.5',
    models: ['generalv3.5', '4.0Ultra', 'lite'],
  },
  {
    id: 'preset-intern',
    name: '书生·端砚 Intern InkStone',
    kind: 'intern' as AiProviderKind,
    baseUrl: 'https://discovery-api.intern-ai.org.cn/v1',
    model: 'intern-s2',
    models: ['intern-s2', 'intern-s1'],
  },
  {
    id: 'preset-qianfan',
    name: '百度千帆',
    kind: 'qianfan' as AiProviderKind,
    baseUrl: 'https://qianfan.baidubce.com/v2',
    model: 'ernie-4.5-turbo-128k',
    models: ['ernie-4.5-turbo-128k', 'ernie-x1-turbo-32k', 'deepseek-v3'],
  },
  {
    id: 'preset-tokenhub',
    name: '腾讯云 TokenHub',
    kind: 'tokenhub' as AiProviderKind,
    baseUrl: 'https://tokenhub.tencentmaas.com/v1',
    model: 'hunyuan-turbos-latest',
    models: ['hunyuan-turbos-latest', 'deepseek-v3', 'kimi-k2-0905-preview'],
  },
  {
    id: 'preset-moonshot',
    name: 'Kimi',
    kind: 'moonshot' as AiProviderKind,
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'kimi-k2-0905-preview'],
  },
  {
    id: 'preset-volcengine',
    name: '火山方舟',
    kind: 'volcengine' as AiProviderKind,
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-seed-1-6-250615',
    models: ['doubao-seed-1-6-250615', 'doubao-1-5-pro-32k-250115'],
  },
  {
    id: 'preset-minimax',
    name: 'MiniMax（中国）',
    kind: 'minimax' as AiProviderKind,
    baseUrl: 'https://api.minimaxi.com/v1',
    model: 'MiniMax-M2',
    models: ['MiniMax-M2', 'MiniMax-Text-01'],
  },
  {
    id: 'preset-siliconflow',
    name: '硅基流动',
    kind: 'siliconflow' as AiProviderKind,
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
    models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-72B-Instruct'],
  },
  {
    id: 'preset-bigmodel',
    name: 'BigModel（智谱 Z.ai 中国区）',
    kind: 'bigmodel' as AiProviderKind,
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-plus',
    models: ['glm-4-plus', 'glm-4-flash', 'glm-4.5'],
  },
  {
    id: 'preset-mimo',
    name: '小米 MiMo',
    kind: 'mimo' as AiProviderKind,
    baseUrl: 'https://api.xiaomimimo.com/v1',
    model: 'mimo-v2.5-pro',
    models: ['mimo-v2.5-pro', 'mimo-v2.6-pro'],
  },
  {
    id: 'preset-deepseek',
    name: 'DeepSeek',
    kind: 'deepseek' as AiProviderKind,
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: 'preset-dashscope',
    name: '阿里云百炼',
    kind: 'dashscope' as AiProviderKind,
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    models: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwen-long'],
  },
  {
    id: 'preset-openai',
    name: 'OpenAI',
    kind: 'openai' as AiProviderKind,
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
  },
]

export function defaultAiSettings(): AiSettings {
  return {
    enabled: true,
    activeProviderId: 'preset-deepseek',
    providers: AI_PROVIDER_PRESETS.map((preset) => ({ ...preset, apiKey: '' })),
    temperature: 0.7,
    maxTokens: 2048,
    keepVoice: true,
    deAi: true,
  }
}

export function createCustomProvider(): AiProvider {
  return {
    id: `custom-${Date.now().toString(36)}`,
    name: '自定义供应商',
    kind: 'custom',
    baseUrl: '',
    apiKey: '',
    model: '',
    models: [],
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface ChatOptions {
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
}

interface ChatPayload {
  model: string
  messages: ChatMessage[]
  temperature?: number
  max_tokens?: number
  stream: false
}

function describeHttpError(status: number, detail: string): Error {
  if (status === 401 || status === 403) return new Error('AI 服务鉴权失败：API Key 无效或没有权限')
  if (status === 404) return new Error('AI 接口地址不存在，请检查 Base URL（通常以 /v1 结尾）')
  if (status === 429) return new Error('AI 服务请求过于频繁或额度不足，请稍后再试')
  if (status >= 500) return new Error(`AI 服务暂时不可用（${status}）${detail ? `：${detail}` : ''}`)
  return new Error(`AI 请求失败（${status}）${detail ? `：${detail}` : ''}`)
}

function readContent(payload: unknown): string {
  const data = payload as {
    choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }>
    error?: { message?: string }
    message?: string
  } | null
  const choice = data?.choices?.[0]
  const content = choice?.message?.content
  if (typeof content === 'string' && content.trim()) return content
  if (Array.isArray(content)) {
    const joined = content
      .map((part) => (typeof part === 'string' ? part : typeof (part as { text?: string })?.text === 'string' ? (part as { text: string }).text : ''))
      .join('')
      .trim()
    if (joined) return joined
  }
  // 部分兼容实现把文本放在 content.text 里。
  const nested = (content as { text?: unknown } | null)?.text
  if (typeof nested === 'string' && nested.trim()) return nested
  if (choice?.finish_reason === 'length') {
    throw new Error('AI 输出被截断（达到最大输出长度），请在设置中调大「最大输出长度」后重试')
  }
  throw new Error('AI 返回内容为空，请检查所选模型是否支持对话接口，或在设置中调大最大输出长度后重试')
}

/** 通过本站服务端代理转发（规避浏览器跨域限制）；代理不可用时返回 null 由调用方直连。 */
async function requestViaProxy(provider: AiProvider, payload: ChatPayload, signal?: AbortSignal, owner: string | null = null): Promise<Response | null> {
  try {
    const response = await fetch('/app-api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(owner
        ? { owner, providerId: provider.id, ...payload }
        : { baseUrl: provider.baseUrl, apiKey: provider.apiKey, ...payload }),
      signal,
    })
    // 静态部署或未启用代理时直接尝试浏览器直连。
    if (response.status === 404 || response.status === 405) return null
    if (response.status === 403) {
      const body = await response.clone().json().catch(() => null) as { error?: string } | null
      if (body?.error === 'host_not_allowed') return null
    }
    return response
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error
    return null
  }
}

async function requestDirect(provider: AiProvider, payload: ChatPayload, signal?: AbortSignal): Promise<Response> {
  try {
    return await fetch(`${provider.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify(payload),
      signal,
    })
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error
    throw new Error('无法连接 AI 服务：浏览器直连被跨域拦截，请使用自建服务器部署或为供应商配置 CORS')
  }
}

/** 粗略估算 tokens：中文按 1 字 1 token，其它字符按 4 字符 1 token。 */
function estimateTokens(text: string): number {
  let cjk = 0
  let other = 0
  for (const char of text) {
    if (/[\u3400-\u9fff\uf900-\ufaff]/.test(char)) cjk += 1
    else other += 1
  }
  return Math.ceil(cjk + other / 4)
}

/** 调用 OpenAI 兼容的对话补全接口。 */
export async function chatCompletion(provider: AiProvider, messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
  if (!provider.baseUrl.trim()) throw new Error('请先在设置中配置 AI 接口地址')
  if (!provider.apiKey.trim() && !provider.hasKey) throw new Error('请先在设置中填写 API Key')
  if (!provider.model.trim()) throw new Error('请先在设置中填写模型名称')

  const outputLimit = provider.modelLimits?.[provider.model.trim()]?.output
  const requestedTokens = options.maxTokens
  const maxTokens = typeof outputLimit === 'number' && outputLimit > 0 && typeof requestedTokens === 'number'
    ? Math.max(16, Math.min(requestedTokens, outputLimit))
    : requestedTokens

  const payload: ChatPayload = {
    model: provider.model.trim(),
    messages,
    temperature: options.temperature,
    max_tokens: maxTokens,
    stream: false,
  }

  // 已知上下文窗口时提前拦截超长请求，避免上游返回晦涩的 400 错误。
  const inputLimit = provider.modelLimits?.[provider.model.trim()]?.input
  if (typeof inputLimit === 'number' && inputLimit > 0) {
    const estimated = messages.reduce((sum, message) => sum + estimateTokens(message.content) + 4, 0)
    const budget = inputLimit - (typeof maxTokens === 'number' ? maxTokens : 0)
    if (budget <= 0) {
      throw new Error(`当前模型上下文仅 ${inputLimit} tokens，放不下所需输出长度，请换用更大的模型`)
    }
    if (estimated > budget) {
      throw new Error(`内容约 ${estimated} tokens，超出当前模型剩余上下文（${budget} tokens），请换用上下文更大的模型或分段处理`)
    }
  }

  // 密钥已保存到本地服务器时只传供应商 ID，由服务器直接请求上游，密钥不回传浏览器。
  const serverProvider = Boolean(provider.hasKey && !provider.apiKey.trim())
  const owner = serverProvider ? currentAiOwner() : null
  if (serverProvider && !owner) throw new Error('登录状态已失效，请重新登录后再使用 AI 助手')

  let response = await requestViaProxy(provider, payload, options.signal, owner)
  if (!response) {
    // 密钥只在服务器上时无法走浏览器直连：此时直连必然因缺少密钥失败，给出明确提示。
    if (serverProvider) throw new Error('本地服务器未启用 AI 代理，无法使用已保存到服务器的密钥，请在设置中重新填写 API Key')
    response = await requestDirect(provider, payload, options.signal)
  }

  const body = await response.json().catch(() => null) as unknown
  if (!response.ok) {
    const data = body as { error?: { message?: string }; message?: string } | null
    const detail = data?.error?.message ?? data?.message ?? ''
    throw describeHttpError(response.status, typeof detail === 'string' ? detail : '')
  }
  return readContent(body)
}

/** 测试供应商配置是否可用。 */
export async function testAiProvider(provider: AiProvider): Promise<string> {
  return chatCompletion(provider, [
    { role: 'system', content: '你是一个连通性测试助手。' },
    { role: 'user', content: '请只回复两个字母：OK' },
  ], { temperature: 0, maxTokens: 16 })
}

/** 服务器传输公钥缓存：只在当前页面内存中保存，避免每次上传都请求。 */
let aiTransportKey: CryptoKey | null = null

async function getAiTransportKey(): Promise<CryptoKey> {
  if (aiTransportKey) return aiTransportKey
  const response = await fetch('/app-api/ai/public-key', { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error('无法获取服务器加密公钥，请确认本地服务器已更新到最新版本')
  const body = await response.json().catch(() => null) as { publicKey?: string } | null
  if (!body?.publicKey) throw new Error('服务器没有提供加密公钥')
  aiTransportKey = await crypto.subtle.importKey(
    'spki',
    fromBase64(body.publicKey) as unknown as BufferSource,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt'],
  )
  return aiTransportKey
}

export interface AiEncryptedPayload {
  key: string
  iv: string
  tag: string
  data: string
}

/**
 * 上传 AI 配置前加密：AES-GCM 加密内容，RSA-OAEP 加密临时密钥。
 * 只有本地服务器持有私钥，请求体即使被日志记录也无法还原 API Key。
 */
export async function encryptAiPayload(payload: unknown): Promise<AiEncryptedPayload> {
  if (!globalThis.crypto?.subtle) throw new Error('当前环境不支持加密接口，请通过 HTTPS 访问本应用')
  const publicKey = await getAiTransportKey()
  const aesKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    new TextEncoder().encode(JSON.stringify(payload)),
  ))
  const tag = cipher.slice(cipher.length - 16)
  const data = cipher.slice(0, cipher.length - 16)
  const rawKey = new Uint8Array(await crypto.subtle.exportKey('raw', aesKey))
  const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawKey))
  return { key: toBase64(wrapped), iv: toBase64(iv), tag: toBase64(tag), data: toBase64(data) }
}

export interface ProviderModelResult {
  models: string[]
  /** 模型 id → 最大输入/输出 tokens（供应商提供时） */
  limits: Record<string, AiModelLimit>
}

/**
 * 读取供应商的可用模型列表（OpenAI 兼容的 /models 接口）。
 * 优先走本地服务器代理（密钥只存在服务器时也能用，且不受跨域限制），
 * 代理不可用时退回浏览器直连。
 */
export async function fetchProviderModels(provider: AiProvider): Promise<ProviderModelResult> {
  if (!provider.baseUrl.trim()) throw new Error('请先填写接口地址')
  const apiKey = provider.apiKey.trim()
  const serverProvider = Boolean(provider.hasKey && !apiKey)
  const owner = serverProvider ? currentAiOwner() : null
  if (serverProvider && !owner) throw new Error('登录状态已失效，请重新登录后再获取模型')

  // 本机临时密钥同样加密后才上传，请求体中不出现明文。
  let proxyBody: string | null = null
  if (serverProvider) {
    proxyBody = JSON.stringify({ owner, providerId: provider.id })
  } else if (apiKey) {
    proxyBody = await encryptAiPayload({ baseUrl: provider.baseUrl, apiKey })
      .then((encrypted) => JSON.stringify({ encrypted }))
      .catch(() => null)
  }

  let proxyError: Error | null = null
  if (proxyBody) {
    try {
      const response = await fetch('/app-api/ai/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: proxyBody,
      })
      if (response.ok) return parseProviderModels(await response.json().catch(() => null))
      const body = await response.clone().json().catch(() => null) as { error?: string; message?: string } | null
      // 代理未部署（静态部署）或域名不在白名单时才退回直连，其它错误直接提示。
      const canFallback = response.status === 404 || response.status === 405
        || (response.status === 403 && body?.error === 'host_not_allowed')
      if (!canFallback) proxyError = new Error(body?.message ?? '读取模型列表失败，请检查接口地址与密钥')
    } catch {
      // 网络异常时尝试直连
    }
  }
  if (proxyError) throw proxyError
  if (serverProvider) throw new Error('本地服务器未启用 AI 代理，无法读取已保存密钥对应的模型列表')

  const response = await fetch(`${provider.baseUrl.replace(/\/+$/, '')}/models`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
  }).catch(() => null)
  if (!response) throw new Error('无法获取模型列表（浏览器直连可能被跨域拦截），可手动输入模型名称')
  if (!response.ok) {
    throw new Error(response.status === 401 || response.status === 403
      ? '读取模型列表失败：API Key 无效或没有权限'
      : `读取模型列表失败（${response.status}）`)
  }
  return parseProviderModels(await response.json().catch(() => null))
}

/** 非对话模型关键字：视频、音频、图片、向量等模型不能用于写作。 */
const NON_CHAT_MODEL = /(audio|video|tts|speech|whisper|transcri|\basr\b|realtime|embed(ding)?|rerank|moderation|image|dall-e|flux|stable-diffusion|sora|kling|veo|seedance|movie|musicgen|suno)/i

function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined
}

/** 从模型条目里尽力读取上下文窗口与最大输出 tokens。 */
function limitOf(entry: Record<string, unknown>): AiModelLimit {
  const top = entry.top_provider && typeof entry.top_provider === 'object'
    ? entry.top_provider as Record<string, unknown>
    : null
  const input = positiveNumber(entry.context_length)
    ?? positiveNumber(entry.max_context_length)
    ?? positiveNumber(entry.context_window)
    ?? positiveNumber(entry.max_input_tokens)
    ?? positiveNumber(entry.max_context_tokens)
    ?? (top ? positiveNumber(top.context_length) : undefined)
  const output = positiveNumber(entry.max_output_tokens)
    ?? positiveNumber(entry.max_completion_tokens)
    ?? positiveNumber(entry.max_tokens)
    ?? (top ? positiveNumber(top.max_completion_tokens) ?? positiveNumber(top.max_output_tokens) : undefined)
  return { input, output }
}

/** 解析模型列表：过滤视频/音频等非对话模型，并收集长度限制。 */
export function parseProviderModels(payload: unknown): ProviderModelResult {
  const result: ProviderModelResult = { models: [], limits: {} }
  if (!payload || typeof payload !== 'object') return result
  const record = payload as Record<string, unknown>
  const list = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models) ? record.models : []
  for (const item of list) {
    let id = ''
    let entry: Record<string, unknown> | null = null
    if (typeof item === 'string') {
      id = item.trim()
    } else if (item && typeof item === 'object') {
      entry = item as Record<string, unknown>
      const value = entry.id ?? entry.name ?? entry.model
      id = typeof value === 'string' ? value.trim() : ''
    }
    if (!id || NON_CHAT_MODEL.test(id) || result.models.includes(id)) continue
    result.models.push(id)
    if (entry) {
      const limit = limitOf(entry)
      if (limit.input || limit.output) result.limits[id] = limit
    }
    if (result.models.length >= 200) break
  }
  return result
}

/** 从模型输出里提取 JSON，兼容 ```json 代码块与前后说明文字。 */
export function extractJson(raw: string): unknown {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  try {
    return JSON.parse(text)
  } catch {
    // 继续尝试从文本中截取 JSON 片段
  }
  const objectMatch = text.match(/\{[\s\S]*\}/)
  if (objectMatch) {
    try {
      return JSON.parse(objectMatch[0])
    } catch {
      // 忽略
    }
  }
  const arrayMatch = text.match(/\[[\s\S]*\]/)
  if (arrayMatch) {
    try {
      return JSON.parse(arrayMatch[0])
    } catch {
      // 忽略
    }
  }
  throw new Error('AI 返回格式无法解析，请重试或更换模型')
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (typeof item === 'string') return item.trim()
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>
        const name = record.name ?? record.title ?? record.text
        return typeof name === 'string' ? name.trim() : ''
      }
      return ''
    })
    .filter(Boolean)
}

const POLISH_SYSTEM = '你是资深中文写作编辑，擅长在不改变原意的前提下润色文字。只输出 JSON，不要输出解释或 Markdown 代码块。'

export interface PolishOptions {
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
  /** 保留作者原有语气、用词习惯与句子结构，只提升通顺度 */
  keepVoice?: boolean
  /** 去除 AI 腔：机械套话、过度排比与空泛总结 */
  deAi?: boolean
  /** 人性化改写模式（去 AI 味为核心目标） */
  humanize?: boolean
}

/** 根据「保留原味 / 去 AI 味」选项拼装风格要求。 */
function styleInstructions(options: PolishOptions): string {
  const rules: string[] = []
  if (options.keepVoice) {
    rules.push('保留作者原有的语气、用词习惯、句子结构和叙述视角，不做风格上的过度美化或书面化。')
  }
  if (options.deAi) {
    rules.push('去除 AI 腔：删除空洞套话、机械过渡词（如“首先/其次/总之/综上所述”）、过度排比与对称句式，让文字自然、具体、像真人手写。')
  }
  return rules.join('\n')
}

export interface PolishResult {
  texts: string[]
  /** 与输入段落一一对应；未能润色的段落保留原文 */
  total: number
}

/**
 * 全文润色：把整篇文章一次性交给模型，要求结合全文语境润色。
 * 仍按段落一一返回，保证可以原位替换；配图等非文字节点不受影响。
 */
export async function polishArticle(provider: AiProvider, paragraphs: string[], options: PolishOptions = {}): Promise<PolishResult> {
  if (!paragraphs.length) return { texts: [], total: 0 }
  const labeled = paragraphs
    .map((text, order) => `【第 ${order + 1} 段】${text}`)
    .join('\n\n')
  // 输出长度与正文相当，按字数估算实际所需 token，避免长文被截断（上限 8192）。
  const chars = paragraphs.reduce((sum, text) => sum + text.length, 0)
  const maxTokens = Math.min(8192, Math.max(options.maxTokens ?? 2048, Math.ceil(chars * 1.3) + 512))
  const raw = await chatCompletion(provider, [
    { role: 'system', content: POLISH_SYSTEM },
    {
      role: 'user',
      content: [
        options.humanize
          ? '请先通读整篇文章，把握全文主题、语气和上下文，再把下面按顺序标记的段落改写成更自然、更像真人手写的文字。'
          : '请先通读整篇文章，把握全文主题、语气和上下文，再润色下面按顺序标记的段落。',
        '要求：保持每段原意、事实、数字、专有名词与链接不变；修正语病、错别字、标点和冗余表达；注意段与段之间的衔接、指代和用词统一，但不要合并或拆分段落，不要添加新信息；不要输出段号。',
        '原文中的列表符号（•、-、*、数字序号等）、emoji、@ 用户名、URL 链接和话题标签必须原样保留，不得删除或改写。',
        styleInstructions(options),
        `必须返回 ${paragraphs.length} 个字符串且顺序一致，格式为 JSON：{"texts":["第 1 段润色结果","第 2 段润色结果", ...]}`,
        '',
        labeled,
      ].filter(Boolean).join('\n'),
    },
  ], {
    temperature: options.temperature ?? 0.5,
    maxTokens,
    signal: options.signal,
  })

  const parsed = extractJson(raw)
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).texts : undefined)
  const texts = toStringArray(list)
  if (texts.length !== paragraphs.length || texts.some((text) => !text)) {
    throw new Error(`AI 返回的段落数量不一致（期望 ${paragraphs.length} 段，实际 ${texts.length} 段），文章较长时请精简后重试`)
  }
  const marked = texts.map((text, index) => preserveListMarker(paragraphs[index], text))
  return { texts: marked, total: paragraphs.length }
}

/** 模型偶尔会删掉段首的列表符号，这里按原文补齐，避免润色后列表结构消失。 */
const LIST_MARKER_PATTERN = /^(\s*(?:[•·▪◦●○]|[-*+]|\d{1,3}[.、)）]|[①-⑳]))\s+/

function preserveListMarker(original: string, polished: string): string {
  const marker = original.match(LIST_MARKER_PATTERN)?.[1]
  if (!marker) return polished
  if (LIST_MARKER_PATTERN.test(polished)) return polished.replace(LIST_MARKER_PATTERN, `${marker} `)
  return `${marker} ${polished}`
}

/** 润色单段选中文本。 */
export async function polishSelection(provider: AiProvider, text: string, options: PolishOptions = {}): Promise<string> {
  const raw = await chatCompletion(provider, [
    { role: 'system', content: '你是资深中文写作编辑。直接输出改写后的文字，不要解释，不要加引号或 Markdown 代码块。' },
    {
      role: 'user',
      content: [
        options.humanize
          ? '请把下面的文字改写得更像真人手写，去掉 AI 腔。'
          : '请润色下面的文字：保持原意、事实、数字与专有名词不变，修正语病、错别字和冗余表达，不要添加新内容。',
        styleInstructions(options),
        '',
        text,
      ].filter(Boolean).join('\n'),
    },
  ], {
    temperature: options.temperature ?? 0.5,
    maxTokens: options.maxTokens,
    signal: options.signal,
  })
  const cleaned = raw.trim().replace(/^```[\s\S]*?\n/, '').replace(/```$/, '').trim()
  if (!cleaned) throw new Error('AI 没有返回润色结果，请重试')
  return preserveListMarker(text, cleaned)
}

/** 基于光标前文或选中段落续写一段。 */
export async function continueWriting(
  provider: AiProvider,
  input: { title: string; context: string },
  options: PolishOptions = {},
): Promise<string> {
  const raw = await chatCompletion(provider, [
    { role: 'system', content: '你是一位中文作者，擅长顺着已有内容自然续写。只输出正文，不要标题、序号或解释。' },
    {
      role: 'user',
      content: [
        '请顺着下面内容的逻辑继续写 1 段（150-300 字）。',
        '要求：保持人称、视角、语气和用词风格一致；不要重复已有句子或段落；不要写总结、呼吁或“希望对你有所帮助”之类套话；直接给出续写内容。',
        styleInstructions(options),
        '',
        `文章标题：${input.title || '（未填写）'}`,
        '已有内容（结尾部分）：',
        input.context.slice(-2000),
      ].filter(Boolean).join('\n'),
    },
  ], {
    temperature: options.temperature ?? 0.8,
    maxTokens: options.maxTokens ?? 800,
    signal: options.signal,
  })
  const cleaned = raw
    .trim()
    .replace(/^```[\s\S]*?\n/, '')
    .replace(/```$/, '')
    .replace(/^续写\s*[:：]\s*/, '')
    .trim()
  if (!cleaned) throw new Error('AI 没有返回续写内容，请重试')
  return cleaned
}

export interface ParagraphIssue {
  /** 段号，从 1 开始，对应传入的段落顺序 */
  index: number
  original: string
  suggestion: string
  reason: string
}

/** 检查错别字、标点与语法问题，返回可逐条应用的问题列表。 */
export async function checkParagraphs(
  provider: AiProvider,
  paragraphs: string[],
  options: PolishOptions = {},
): Promise<ParagraphIssue[]> {
  if (!paragraphs.length) return []
  const issues: ParagraphIssue[] = []
  let offset = 0
  while (offset < paragraphs.length) {
    let chars = 0
    const chunk: string[] = []
    while (offset < paragraphs.length && chunk.length < 10) {
      const next = paragraphs[offset]
      if (chunk.length && chars + next.length > 2800) break
      chunk.push(next)
      chars += next.length
      offset += 1
    }
    const base = offset - chunk.length
    const labeled = chunk.map((text, order) => `${base + order + 1}. ${text}`).join('\n')
    const prompt = [
      '请检查下面编号段落中的错别字、标点误用、语法错误和明显语境用词错误。',
      '只报告确定的问题，不要做润色或改写；没有问题时返回 {"issues":[]}。',
      'index 为段号（从 1 开始）；original 必须是该段中能精确匹配的连续片段，尽量短；suggestion 为修改后的片段。',
      '返回格式：{"issues":[{"index":1,"original":"错误片段","suggestion":"修改片段","reason":"简要原因"}]}',
      '',
      labeled,
    ].join('\n')
    let raw = ''
    let attempt = 0
    while (!raw) {
      try {
        raw = await chatCompletion(provider, [
          { role: 'system', content: '你是中文校对编辑。只输出 JSON，不要输出解释。' },
          { role: 'user', content: prompt },
        ], {
          temperature: 0.1,
          // 推理型模型可能把预算耗在思考上导致正文为空，失败时放大输出长度重试一次。
          maxTokens: Math.min(8192, (options.maxTokens ?? 800) * (attempt + 1)),
          signal: options.signal,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : ''
        if (attempt >= 1 || !message.includes('返回内容为空')) throw error
        attempt += 1
      }
    }
    const parsed = extractJson(raw)
    const record = (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}) as Record<string, unknown>
    const list = Array.isArray(record.issues) ? record.issues : []
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const data = item as Record<string, unknown>
      const index = Number(data.index)
      const original = typeof data.original === 'string' ? data.original : ''
      const suggestion = typeof data.suggestion === 'string' ? data.suggestion : ''
      if (!Number.isInteger(index) || index < 1 || index > paragraphs.length) continue
      if (!original.trim() || !suggestion.trim() || original === suggestion) continue
      if (!(paragraphs[index - 1] ?? '').includes(original)) continue
      issues.push({
        index,
        original,
        suggestion,
        reason: typeof data.reason === 'string' ? data.reason : '建议修改',
      })
      if (issues.length >= 60) return issues
    }
    options.onProgress?.(Math.min(offset, paragraphs.length), paragraphs.length)
  }
  return issues
}

/** 标题生成类型：不同体裁决定措辞与切入角度，默认生活类。 */
export type TitleStyle = 'life' | 'emotion' | 'story' | 'opinion' | 'knowledge' | 'news' | 'humor'

export const TITLE_STYLES: Array<{ value: TitleStyle; label: string; guide: string }> = [
  {
    value: 'life',
    label: '生活类',
    guide: '像个人博客或朋友圈的生活记录：第一人称、口语化，围绕文中真实发生的小事、人物和细节，不用新闻标题或口号式表达。',
  },
  {
    value: 'emotion',
    label: '情感类',
    guide: '突出人物关系和情绪感受，能让有类似经历的人产生共鸣，但不要煽情、夸张或强行升华。',
  },
  {
    value: 'story',
    label: '故事类',
    guide: '强调情节与转折，带一点悬念或画面感，但不要编造正文里没有的情节，也不要标题党。',
  },
  {
    value: 'opinion',
    label: '观点类',
    guide: '提炼文章真正想表达的观点或立场，冷静克制，必须建立在正文已有的事实与论述之上。',
  },
  {
    value: 'knowledge',
    label: '干货类',
    guide: '突出实用信息，让读者一眼看出能学到什么方法或经验，但不要夸大效果。',
  },
  {
    value: 'news',
    label: '资讯类',
    guide: '客观概括事件、时间与影响，接近新闻报道的口吻，避免主观评论和情绪化用词。',
  },
  {
    value: 'humor',
    label: '幽默类',
    guide: '轻松俏皮、有生活化的幽默感，可以自嘲或反差，但不低俗、不夸大、不脱离正文。',
  },
]

export interface TitleOptions extends PolishOptions {
  count?: number
  style?: TitleStyle
}

/** 生成多个标题，默认 5 个、生活类风格。 */
export async function generateTitles(
  provider: AiProvider,
  input: { title: string; content: string },
  options: TitleOptions = {},
): Promise<string[]> {
  const count = options.count ?? 5
  const style = TITLE_STYLES.find((item) => item.value === (options.style ?? 'life')) ?? TITLE_STYLES[0]
  const raw = await chatCompletion(provider, [
    { role: 'system', content: '你是熟悉中文互联网表达的内容编辑。只输出 JSON，不要输出解释。' },
    {
      role: 'user',
      content: [
        `请先通读正文，判断文章真正在讲什么（人物、事件、场景、观点），再据此拟 ${count} 个「${style.label}」标题。`,
        `风格要求：${style.guide}`,
        '硬性要求：每个标题都必须能在正文中找到对应的人物、事件或细节，不能写成与正文无关的通用标题；不要虚构正文没有的信息；不要夸张标题党，不要带序号、引号或 # 号。',
        '长度 12-28 字，各个标题的角度要明显不同。',
        `返回格式：{"titles":["标题1","标题2", ...]}，数量必须为 ${count}。`,
        '',
        `原标题：${input.title || '（未填写）'}`,
        '正文：',
        input.content.slice(0, 2600),
      ].join('\n'),
    },
  ], {
    temperature: options.temperature ?? 0.8,
    maxTokens: options.maxTokens ?? 800,
    signal: options.signal,
  })
  const parsed = extractJson(raw)
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).titles : undefined)
  const titles = toStringArray(list)
  if (!titles.length) throw new Error('AI 没有返回可用标题，请重试')
  return titles.slice(0, count)
}

export interface TaxonomySuggestion {
  categories: string[]
  tags: string[]
}

/** 生成分类与标签建议，优先复用已有分类/标签。 */
export async function suggestTaxonomies(
  provider: AiProvider,
  input: { title: string; content: string; categories: string[]; tags: string[] },
  options: PolishOptions = {},
): Promise<TaxonomySuggestion> {
  const raw = await chatCompletion(provider, [
    { role: 'system', content: '你是内容运营编辑。只输出 JSON，不要输出解释。' },
    {
      role: 'user',
      content: [
        '请为下面的文章推荐分类与标签。',
        '要求：优先从「已有分类」「已有标签」中选择最合适的名称（保持原有名称完全一致）；确实没有合适项时可提出新名称。',
        '分类 1-3 个，标签 3-8 个，名称简短（分类不超过 8 字，标签不超过 10 字），不要带 # 符号。',
        '返回格式：{"categories":["分类1"],"tags":["标签1","标签2"]}',
        '',
        `已有分类：${input.categories.join('、') || '（无）'}`,
        `已有标签：${input.tags.join('、') || '（无）'}`,
        `标题：${input.title || '（未填写）'}`,
        '正文节选：',
        input.content.slice(0, 1800),
      ].join('\n'),
    },
  ], {
    temperature: options.temperature ?? 0.4,
    maxTokens: options.maxTokens ?? 500,
    signal: options.signal,
  })
  const parsed = extractJson(raw)
  const record = (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}) as Record<string, unknown>
  return {
    categories: toStringArray(record.categories ?? record.category),
    tags: toStringArray(record.tags ?? record.tag),
  }
}


