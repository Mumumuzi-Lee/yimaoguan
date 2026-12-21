import { reactive } from 'vue'

// 外部 AI 对话（OpenAI 兼容接口）
// 说明：这是本项目唯一一处“AI 生成文字”，由用户主动开启并自带 Key。
// Key 只存在本机 localStorage，不会上传到任何我们自己的服务器（我们也没有服务器）。
const KEY = 'ymg_ai_config'

const DEFAULTS = {
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  apiKey: '',
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULTS }
    return { ...DEFAULTS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULTS }
  }
}

export const ai = reactive({
  ...load(),
})

export const aiReady = () => !!ai.apiKey

export function saveConfig(next) {
  ai.baseUrl = (next.baseUrl || DEFAULTS.baseUrl).trim()
  ai.model = (next.model || DEFAULTS.model).trim()
  ai.apiKey = (next.apiKey || '').trim()
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ baseUrl: ai.baseUrl, model: ai.model, apiKey: ai.apiKey }),
    )
  } catch (e) {
    console.warn('[ai] 配置保存失败', e)
  }
}

export function clearConfig() {
  ai.baseUrl = DEFAULTS.baseUrl
  ai.model = DEFAULTS.model
  ai.apiKey = ''
  try { localStorage.removeItem(KEY) } catch {}
}

/**
 * 流式对话。OpenAI 兼容的 SSE 格式：data: {...}\n\n
 * onDelta(text) 逐段回调；返回完整回复。
 */
export async function chatStream({ messages, onDelta, signal }) {
  if (!ai.apiKey) throw new Error('还没有填写 API Key')
  const base = ai.baseUrl.replace(/\/+$/, '')
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ai.apiKey}`,
    },
    body: JSON.stringify({
      model: ai.model,
      messages,
      stream: true,
      temperature: 0.8,
      max_tokens: 300,
    }),
    signal,
  })

  if (!res.ok) {
    let detail = ''
    try { detail = (await res.text()).slice(0, 160) } catch {}
    throw new Error(`请求失败 ${res.status}${detail ? ' · ' + detail : ''}`)
  }
  if (!res.body) throw new Error('当前浏览器不支持流式读取')

  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let full = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const chunks = buf.split('\n\n')
    buf = chunks.pop() || ''
    for (const chunk of chunks) {
      const line = chunk.split('\n').find((l) => l.trim().startsWith('data:'))
      if (!line) continue
      const data = line.replace(/^\s*data:\s*/, '').trim()
      if (data === '[DONE]') return full
      try {
        const j = JSON.parse(data)
        const d = j.choices?.[0]?.delta?.content || ''
        if (d) {
          full += d
          onDelta && onDelta(d)
        }
      } catch {
        // 忽略心跳或半包
      }
    }
  }
  return full
}
