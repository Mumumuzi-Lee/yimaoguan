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

// 高频虚词不成对进索引，避免「今天 / 一个 / 自己」这类噪声蹭分
const STOP_BIGRAMS = new Set([
  '今天', '明天', '昨天', '现在', '时候', '一个', '自己', '什么', '怎么', '因为',
  '所以', '但是', '可是', '不过', '就是', '还是', '然后', '这样', '那样', '真的',
  '觉得', '感觉', '有点', '一些', '一下', '已经', '一直', '开始', '以后', '之前',
])

// 中文双字切分——对任意输入按连续两字滑窗，补齐词典没覆盖的表达
function bigrams(text) {
  const t = String(text).trim()
  if (t.length < 2) return []
  const out = new Set()
  for (let i = 0; i <= t.length - 2; i++) {
    const bi = t.slice(i, i + 2)
    // 跳过纯标点 / 纯空白 / 高频虚词
    if (!/[\u4e00-\u9fa5a-zA-Z0-9]/.test(bi)) continue
    if (STOP_BIGRAMS.has(bi)) continue
    out.add(bi)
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

// ── 语义修饰：否定 / 程度 / 转折 / 位置 ───────────────────
const NEGATORS = ['不怎么', '谈不上', '并不', '没有', '不再', '不是', '不会', '不', '没', '别', '未']
const WEAK_DEG = ['有点', '有些', '稍微', '略微', '略', '一丝', '一点点', '稍稍', '些许', '还算']
const STRONG_DEG = ['特别', '非常', '十分', '极其', '超级', '受不了', '要命', '死了', '极了', '太', '很', '巨', '贼', '爆']
const CONTRAST_RE = /(但是|但|可是|不过|然而|却|只是)/g
// 「不难过」这一类别扭过来：否定后落到更接近的状态
const NEG_INVERT = {
  伤感: '平静',
  疲惫: '平静',
  委屈: '平静',
  怅惘: '平静',
  孤独: '独处',
  遗憾: '释然',
  思念: '平静',
}

// 检索引擎。上层只依赖本接口；后续要换向量实现，页面代码不动。
export function analyzeTags(text = '') {
  const t = normalize(text)
  if (!t.trim()) return []
  const inputBigrams = new Set(bigrams(t))

  // 转折词之后才是重点
  let lastContrast = -1
  for (const m of t.matchAll(CONTRAST_RE)) lastContrast = m.index

  const scores = new Map()
  const inverted = new Map()
  const negated = new Set()
  const add = (tag, s) => scores.set(tag, (scores.get(tag) || 0) + s)

  for (const [tag, words] of Object.entries(SYNONYMS)) {
    const seen = new Set()
    for (const w of [tag, ...words]) {
      if (!w || seen.has(w)) continue
      seen.add(w)
      const i = t.indexOf(w)
      if (i < 0) continue
      const pre = t.slice(Math.max(0, i - 4), i)
      // 否定：命中词前面紧贴否定词 → 不计分，必要时转投更接近的标签
      if (NEGATORS.some((n) => pre.endsWith(n))) {
        negated.add(tag)
        const to = NEG_INVERT[tag]
        if (to) inverted.set(to, (inverted.get(to) || 0) + 1)
        continue
      }
      let s = Math.max(1, w.length * 0.5)
      if (STRONG_DEG.some((d) => pre.endsWith(d))) s *= 1.5
      else if (WEAK_DEG.some((d) => pre.endsWith(d))) s *= 0.6
      // 句尾 8 字内的话语重心偏后
      if (i + w.length >= t.length - 8) s *= 1.2
      if (lastContrast >= 0 && i > lastContrast) s *= 1.4
      add(tag, s)
    }
  }

  // 双字兜底只在「一个词都没命中」时启用，避免「今天 / 一个」这类碎片拼出假标签
  if (!scores.size) {
    for (const [tag, tagBigrams] of BIGRAM_INDEX) {
      if (negated.has(tag)) continue
      let overlap = 0
      for (const bi of inputBigrams) if (tagBigrams.has(bi)) overlap++
      if (overlap >= 2) add(tag, overlap * 0.4)
    }
  }

  for (const [tag, n] of inverted) add(tag, n)

  return [...scores]
    .filter(([, s]) => s > 0)
    .map(([tag, score]) => ({ tag, score }))
    .sort((a, b) => b.score - a.score)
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
