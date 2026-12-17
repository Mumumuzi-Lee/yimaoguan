import { SYNONYMS } from '../data/synonyms'
import { COLLECTION } from '../data/collection'

// 中文双字切分——对任意输入按连续两字滑窗，补齐词典没覆盖的表达
function bigrams(text) {
  const t = String(text).trim()
  if (t.length < 2) return []
  const out = new Set()
  for (let i = 0; i <= t.length - 2; i++) {
    const bi = t.slice(i, i + 2)
    // 跳过纯标点 / 纯空白
    if (/[\u4e00-\u9fa5a-zA-Z0-9]/.test(bi)) out.add(bi)
  }
  return [...out]
}

// 构建倒排索引：每个 tag 对应一组 bigram（标签本身 + 同义词的 bigram）
const BIGRAM_INDEX = (() => {
  const idx = new Map()
  for (const [tag, words] of Object.entries(SYNONYMS)) {
    const s = new Set()
    for (const w of [tag, ...words]) {
      for (const bi of bigrams(w)) s.add(bi)
    }
    idx.set(tag, s)
  }
  return idx
})()

// 检索引擎。上层只依赖本接口；阶段 3 引入双字切分，
// 阶段 5 可整体替换为向量实现，页面代码不动。
export function analyzeTags(text = '') {
  const t = String(text)
  const hits = []
  const inputBigrams = new Set(bigrams(t))

  for (const [tag, words] of Object.entries(SYNONYMS)) {
    let score = 0
    // 1. 直接包含标签名（2 分）
    if (t.includes(tag)) score += 2
    // 2. 包含同义词（按长度加权，越长越具体权重越高）
    for (const w of words) if (t.includes(w)) score += Math.max(1, w.length * 0.5)
    // 3. 双字切分匹配（0.6 分 / 每对）——兜底
    const tagBigrams = BIGRAM_INDEX.get(tag)
    if (tagBigrams) {
      let overlap = 0
      for (const bi of inputBigrams) if (tagBigrams.has(bi)) overlap++
      if (overlap >= 2) score += overlap * 0.6
    }
    if (score > 0) hits.push({ tag, score })
  }
  return hits.sort((a, b) => b.score - a.score)
}

export function retrieve({ text = '', photoTags = [], memories = [], offset = 0 }) {
  let tagList = analyzeTags(text).map((h) => h.tag)
  for (const pt of photoTags) if (!tagList.includes(pt)) tagList.push(pt)
  if (!tagList.length) tagList = ['平静', '独处']
  const top = tagList.slice(0, 4)

  const scoreOf = (item) =>
    [...(item.emotionTags || []), ...(item.sceneTags || [])].filter((t) => top.includes(t)).length

  const pick = (type, count) => {
    const pool = COLLECTION.filter((i) => i.type === type && scoreOf(i) > 0).sort(
      (a, b) => scoreOf(b) - scoreOf(a),
    )
    const rest = COLLECTION.filter((i) => i.type === type && scoreOf(i) === 0)
    const merged = [...pool, ...rest]
    const out = []
    for (let i = 0; i < Math.min(count, merged.length); i++) {
      out.push(merged[(offset + i) % merged.length])
    }
    return [...new Set(out)]
  }

  const matchedMemories = memories
    .map((m) => ({
      m,
      s: [...(m.emotionTags || []), ...(m.sceneTags || []), ...(m.customTags || [])].filter((t) =>
        top.includes(t),
      ).length,
    }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.m)
    .slice(0, 2)

  return {
    tags: top,
    music: pick('音乐', 1)[0] || null,
    images: pick('图片', 4),
    quotes: pick('短句', 3),
    closing: pick('落幕句', 1)[0] || null,
    memories: matchedMemories,
  }
}
