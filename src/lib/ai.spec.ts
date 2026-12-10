import { describe, expect, it } from 'vitest'
import { defaultAiSettings, extractJson } from './ai'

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
