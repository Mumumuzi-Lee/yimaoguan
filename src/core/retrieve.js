import { SYNONYMS } from '../data/synonyms'
import { COLLECTION } from '../data/collection'

// ── 输入归一化：错别字 + 繁体 ─────────────────────────────
// 只做「明确会让人搜不到」的纠正，不做模糊改写。
// 繁体→简体覆盖 21 个标签用字及其常见词，保证港台用户也能命中。
const TYPO_MAP = {
  // 常见错字
  寂漠: '寂寞',
  孤度: '孤独',
  相念: '想念',
  疲备: '疲惫',
  遗撼: '遗憾',
  帐惘: '怅惘',
  委曲: '委屈',
  释燃: '释然',
  欢偷: '欢愉',
  温暧: '温暖',
  思恋: '思念',
  雨液: '雨夜',
  黄香: '黄昏',
  清辰: '清晨',
  海宾: '海边',
  冬曰: '冬日',
  失忘: '遗忘',
  // 繁体 → 简体（标签词）
  思念: '思念',
  遺憾: '遗憾',
  傷感: '伤感',
  孤獨: '孤独',
  悵惘: '怅惘',
  疲憊: '疲惫',
  平靜: '平静',
  溫暖: '温暖',
  歡愉: '欢愉',
  釋然: '释然',
  獨處: '独处',
  故鄉: '故乡',
  海邊: '海边',
  告別: '告别',
  離別: '离别',
  畢業: '毕业',
  回憶: '回忆',
  眼淚: '眼泪',
  難過: '难过',
  傷心: '伤心',
  一個: '一个',
  想念: '想念',
  黃昏: '黄昏',
  雨聲: '雨声',
  失眠: '失眠',
  清晨: '清晨',
}

function normalize(text) {
  let t = String(text || '')
  for (const [wrong, right] of Object.entries(TYPO_MAP)) {
    if (wrong !== right && t.includes(wrong)) t = t.split(wrong).join(right)
  }
  return t
}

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

// 检索引擎。上层只依赖本接口；后续要换向量实现，页面代码不动。
export function analyzeTags(text = '') {
  const t = normalize(text)
  if (!t.trim()) return []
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

// 没听出情绪时的兜底场景：先用一组明亮的画面，
// 否则默认标签一旦落到「雨夜 / 深夜」，整页会黑得让人以为坏了。
// 只比文件名：file 会带上 base 前缀（/yimaoguan/scenes/...），不做全路径匹配。
const BRIGHT_FILES = ['dawn.jpg', 'sea.jpg', 'highland.jpg', 'peak.jpg', 'cafe.jpg', 'snow.jpg']

function rotate(list, count, offset = 0) {
  if (!list.length) return []
  const n = Math.min(count, list.length)
  const out = []
  for (let i = 0; i < n; i++) out.push(list[(offset + i) % list.length])
  return out
}

export function retrieve({ text = '', photoTags = [], memories = [], assets = [], offset = 0 }) {
  let tagList = analyzeTags(text).map((h) => h.tag)
  for (const pt of photoTags) if (!tagList.includes(pt)) tagList.push(pt)
  // 完全没听出情绪 → 走兜底：默认标签 + 明亮场景
  const fallback = tagList.length === 0
  if (!tagList.length) tagList = ['平静', '独处']
  const top = tagList.slice(0, 4)

  // 官方馆藏 + 用户自己的素材一起参与挑选
  const pool = [...COLLECTION, ...(assets || [])]

  // 自己的素材给一点加权：命中了就更容易被翻出来；完全没标注的不硬挤进来
  const scoreOf = (item) => {
    const base = [...(item.emotionTags || []), ...(item.sceneTags || [])].filter((t) =>
      top.includes(t),
    ).length
    return base > 0 && item.isUser ? base + 0.6 : base
  }

  const pick = (type, count) => {
    const scored = pool.filter((i) => i.type === type && scoreOf(i) > 0).sort(
      (a, b) => scoreOf(b) - scoreOf(a),
    )
    const rest = pool.filter((i) => i.type === type && scoreOf(i) === 0)
    const merged = [...scored, ...rest]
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

  const images = fallback
    ? rotate(
        pool.filter(
          (i) => i.type === '图片' && BRIGHT_FILES.some((f) => String(i.file).endsWith(f)),
        ),
        4,
        offset,
      )
    : pick('图片', 4)

  return {
    tags: top,
    music: pick('音乐', 1)[0] || null,
    images,
    quotes: pick('短句', 3),
    closing: pick('落幕句', 1)[0] || null,
    memories: matchedMemories,
  }
}
