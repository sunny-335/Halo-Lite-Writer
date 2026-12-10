import { describe, expect, it } from 'vitest'
import { defaultAiSettings, extractJson, parseProviderModels } from './ai'

describe('extractJson', () => {
  it('解析标准 JSON', () => {
    expect(extractJson('{"titles":["a","b"]}')).toEqual({ titles: ['a', 'b'] })
  })

  it('解析代码块包裹的 JSON', () => {
    expect(extractJson('```json\n{"texts":["一","二"]}\n```')).toEqual({ texts: ['一', '二'] })
  })

  it('从说明文字中提取 JSON 对象', () => {
    expect(extractJson('结果如下：\n{"categories":["随笔"]}\n以上。')).toEqual({ categories: ['随笔'] })
  })

  it('内容无法解析时抛出可读错误', () => {
    expect(() => extractJson('抱歉，我不能完成')).toThrow('AI 返回格式无法解析')
  })
})

describe('parseProviderModels', () => {
  it('过滤视频、音频与图片类模型', () => {
    const result = parseProviderModels({
      data: [
        { id: 'deepseek-chat' },
        { id: 'qwen-audio-turbo' },
        { id: 'cogvideox-5b' },
        { id: 'gpt-image-1' },
        { id: 'whisper-large-v3' },
        { id: 'qwen-vl-max' },
      ],
    })
    expect(result.models).toEqual(['deepseek-chat', 'qwen-vl-max'])
  })

  it('读取上下文窗口与最大输出长度', () => {
    const result = parseProviderModels({
      data: [
        { id: 'glm-4-plus', context_length: 128000, max_output_tokens: 8192 },
        { id: 'kimi', max_context_length: 256000, max_completion_tokens: 16384 },
        { id: 'openrouter-style', top_provider: { context_length: 32000, max_completion_tokens: 4096 } },
        { id: 'no-limit' },
      ],
    })
    expect(result.limits['glm-4-plus']).toEqual({ input: 128000, output: 8192 })
    expect(result.limits.kimi).toEqual({ input: 256000, output: 16384 })
    expect(result.limits['openrouter-style']).toEqual({ input: 32000, output: 4096 })
    expect(result.limits['no-limit']).toBeUndefined()
  })
})

describe('defaultAiSettings', () => {
  it('预置小米 MiMo、DeepSeek 与阿里云百炼', () => {
    const settings = defaultAiSettings()
    const names = settings.providers.map((provider) => provider.name)
    expect(names).toEqual(expect.arrayContaining(['小米 MiMo', 'DeepSeek', '阿里云百炼']))
    const deepseek = settings.providers.find((provider) => provider.name === 'DeepSeek')
    expect(deepseek?.baseUrl).toBe('https://api.deepseek.com/v1')
    const mimo = settings.providers.find((provider) => provider.name === '小米 MiMo')
    expect(mimo?.baseUrl).toBe('https://api.xiaomimimo.com/v1')
    const dashscope = settings.providers.find((provider) => provider.name === '阿里云百炼')
    expect(dashscope?.baseUrl).toContain('dashscope.aliyuncs.com')
  })

  it('默认要求填写 API Key 后才算就绪', () => {
    const settings = defaultAiSettings()
    expect(settings.providers.every((provider) => provider.apiKey === '')).toBe(true)
    expect(settings.maxTokens).toBeGreaterThanOrEqual(128)
    expect(settings.temperature).toBeGreaterThanOrEqual(0)
    // 润色默认保留原味，并默认开启去 AI 味
    expect(settings.keepVoice).toBe(true)
    expect(settings.deAi).toBe(true)
  })
})
