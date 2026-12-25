<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { store, makeThumb } from '../core/store'
import { addSession } from '../core/journal'
import { assetsWithUrls } from '../core/assets'
import { retrieve } from '../core/retrieve'
import { COLLECTION } from '../data/collection'
import { ai, aiReady, saveConfig, chatStream } from '../core/ai'

const router = useRouter()
const R = computed(() => store.lastResult)

const phase = ref('scene')
const paused = ref(false)
const imgIndex = ref(0)
const quoteIndex = ref(0)
const showControls = ref(false)
// silent=无音乐 / playing=响着 / paused=暂停 / ended=曲终仪式中
const audioState = ref('silent')

// 随手记：边听边写，退出时随这段心迹一起存档
const note = ref('')
const noteOpen = ref(false)

// 夜谈：外部 AI 对话（本项目唯一一处 AI 生成文字，需用户自填 Key）
const chatOpen = ref(false)
const chatMsgs = ref([]) // { role: 'user' | 'assistant', content, pending?, error? }
const chatInput = ref('')
const chatBusy = ref(false)
const chatLog = ref(null)
let chatAbort = null

const cfg = reactive({ baseUrl: ai.baseUrl, model: ai.model, apiKey: '' })
const cfgSaved = ref(aiReady())

watch(
  chatMsgs,
  () => {
    nextTick(() => {
      const el = chatLog.value
      if (el) el.scrollTop = el.scrollHeight
    })
  },
  { deep: true },
)

function openChat() {
  chatOpen.value = !chatOpen.value
  if (chatOpen.value) noteOpen.value = false
}

function openNotepad() {
  noteOpen.value = !noteOpen.value
  if (noteOpen.value) chatOpen.value = false
}

function saveCfg() {
  saveConfig({ baseUrl: cfg.baseUrl, model: cfg.model, apiKey: cfg.apiKey })
  cfgSaved.value = aiReady()
}

function buildSystem() {
  return [
    '你是一位安静的倾听者，正陪用户听完一首曲子。',
    '要求：不要给建议、不要总结、不要说励志的话、不要连续追问；',
    '每次只回应一到两句话，语气克制、具体，可以有一点画面感。',
    `当前场景标签：${tags.value.join('、') || '未标注'}。`,
  ].join('')
}

async function sendChat() {
  const t = chatInput.value.trim()
  if (!t || chatBusy.value) return
  if (!aiReady()) {
    cfgSaved.value = false
    return
  }
  chatInput.value = ''
  chatMsgs.value.push({ role: 'user', content: t })
  const msg = reactive({ role: 'assistant', content: '', pending: true, error: '' })
  chatMsgs.value.push(msg)
  chatBusy.value = true

  const history = chatMsgs.value
    .filter((m) => m.content && !m.pending)
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content }))

  chatAbort = new AbortController()
  try {
    await chatStream({
      messages: [{ role: 'system', content: buildSystem() }, ...history],
      onDelta: (d) => { msg.content += d },
      signal: chatAbort.signal,
    })
  } catch (e) {
    msg.error = e.message || '对话失败'
  } finally {
    msg.pending = false
    chatBusy.value = false
    chatAbort = null
  }
}

const sessionStart = Date.now()
let sessionEnd = 0
let sessionSaved = false

const quotes = computed(() => R.value?.quotes || [])
const images = computed(() => R.value?.images || [])
const music = computed(() => R.value?.music)
// 曲目切换：默认用检索选出的那首，用户可点「换一首」改选（官方曲目 + 自己上传的音乐）
const musicPick = ref(null)
const pickerOpen = ref(false)
const currentMusic = computed(() => musicPick.value || music.value)
const musicList = computed(() => {
  const official = COLLECTION.filter((i) => i.type === '音乐')
  const mine = assetsWithUrls().filter((i) => i.type === '音乐')
  return [...official, ...mine]
})
const musicCredit = computed(() => {
  const m = currentMusic.value
  if (!m) return ''
  return [m.title, m.author, m.source, m.license].filter(Boolean).join(' · ')
})
const closing = computed(() => R.value?.closing)
const tags = computed(() => R.value?.tags || [])
// 用户照片可以有多张：优先 photoUrls，兼容旧的单张 photoUrl
const photoUrls = computed(() => {
  const r = R.value
  if (!r) return []
  if (Array.isArray(r.photoUrls) && r.photoUrls.length) return r.photoUrls
  return r.photoUrl ? [r.photoUrl] : []
})
const hasPhoto = computed(() => photoUrls.value.length > 0)
const audioLabel = computed(
  () => ({ playing: '正在播放', paused: '已暂停', ended: '曲终', silent: '静默' })[audioState.value],
)

// 照片铺满策略：算出铺满会裁掉多少，裁切比例 ≤ 阈值就铺满（cover）；
// 超出阈值则完整显示（contain），空出来的边由同图模糊补齐。
// 想“永不裁切”把这里改成 0 即可。
const CROP_TOLERANCE = 0.3
const photoIdx = ref(0)
const photoSizes = ref([]) // [{w,h}]
const photoFits = ref([]) // ['cover' | 'contain']

function fitOf(size) {
  if (!size) return 'contain'
  const vw = window.innerWidth
  const vh = window.innerHeight
  const scale = Math.max(vw / size.w, vh / size.h)
  const crop = 1 - Math.min(vw / (size.w * scale), vh / (size.h * scale))
  return crop <= CROP_TOLERANCE ? 'cover' : 'contain'
}

function recomputeFits() {
  photoFits.value = photoSizes.value.map(fitOf)
}

function onPhotoLoad(i, e) {
  const sizes = [...photoSizes.value]
  sizes[i] = { w: e.target.naturalWidth, h: e.target.naturalHeight }
  photoSizes.value = sizes
  recomputeFits()
}

let audioEl = null
let simTimer = null
let imgTimer = null
let quoteTimer = null
let closeTimeout = null
let controlsTimer = null
let photoTimer = null
let simStarted = false

function startSim() {
  if (simStarted) return
  simStarted = true
  simTimer = setTimeout(startClosing, 45000)
}

function begin() {
  imgTimer = setInterval(() => {
    if (!paused.value) {
      imgIndex.value = (imgIndex.value + 1) % Math.max(1, images.value.length)
    }
  }, 9000)

  // 多张照片轮播：9 秒交叉溶解一次
  if (photoUrls.value.length > 1) {
    photoTimer = setInterval(() => {
      if (!paused.value) photoIdx.value = (photoIdx.value + 1) % photoUrls.value.length
    }, 9000)
  }

  const step = () => {
    if (paused.value) {
      quoteTimer = setTimeout(step, 1500)
      return
    }
    if (quoteIndex.value < quotes.value.length - 1) {
      quoteIndex.value++
      quoteTimer = setTimeout(step, 13000)
    }
  }
  quoteTimer = setTimeout(step, 13000)

  if (currentMusic.value?.file) {
    playTrack(currentMusic.value)
  } else {
    startSim()
  }
}

// 播放一首曲目：抽出来，供首次进入与「换一首」共用
function playTrack(track) {
  stopAudio()
  if (!track?.file) {
    audioState.value = 'silent'
    startSim()
    return
  }
  audioEl = new Audio(track.file)
  audioEl.volume = 0.55
  audioEl.addEventListener('ended', startClosing)
  audioEl.addEventListener('error', () => {
    audioEl = null
    audioState.value = 'silent'
    startSim()
  })
  // 暂停状态下换曲，只加载不播
  if (paused.value) {
    audioState.value = 'paused'
    return
  }
  audioEl.play().then(() => {
    audioState.value = 'playing'
  }).catch(() => {
    audioEl = null
    audioState.value = 'silent'
    startSim()
  })
}

// 用户自己挑一首；不打断页面，只换声音
function switchMusic(track) {
  if (phase.value !== 'scene') return
  pickerOpen.value = false
  if (currentMusic.value?.file === track.file) return
  musicPick.value = track
  clearTimeout(simTimer)
  simStarted = false
  playTrack(track)
}

function startClosing() {
  if (phase.value !== 'scene') return
  phase.value = 'closing'
  sessionEnd = Date.now()
  audioState.value = 'ended'
  stopAudio()
  clearTimeout(simTimer)
  closeTimeout = setTimeout(() => {
    phase.value = 'out'
    setTimeout(() => router.replace('/'), 2600)
  }, 7000)
}

function stopAudio() {
  if (audioEl) {
    audioEl.pause()
    audioEl = null
  }
}

function togglePause() {
  paused.value = !paused.value
  if (!audioEl) return
  if (paused.value) {
    audioEl.pause()
    audioState.value = 'paused'
  } else {
    audioEl.play().then(() => {
      audioState.value = 'playing'
    }).catch(() => {})
  }
}

function nextSet() {
  const cur = R.value
  const nr = retrieve({
    text: cur.text,
    photoTags: cur.photoTags || [],
    memories: store.memories,
    assets: assetsWithUrls(),
    offset: (cur.offset || 0) + 1,
  })
  store.lastResult = {
    ...nr,
    text: cur.text,
    photoUrls: cur.photoUrls,
    photoFiles: cur.photoFiles,
    photoTags: cur.photoTags,
    offset: (cur.offset || 0) + 1,
  }
  reset()
  begin()
}

function reset() {
  clearInterval(imgTimer)
  clearInterval(photoTimer)
  clearTimeout(quoteTimer)
  clearTimeout(simTimer)
  clearTimeout(closeTimeout)
  stopAudio()
  simStarted = false
  musicPick.value = null
  pickerOpen.value = false
  imgIndex.value = 0
  photoIdx.value = 0
  quoteIndex.value = 0
  phase.value = 'scene'
}

function leave() {
  cleanup()
  router.replace('/')
}

/** 把这一场存成一段心迹；太短又没写字的直接丢掉，避免刷出一堆空记录 */
async function finalizeSession() {
  if (sessionSaved) return
  sessionSaved = true
  const cur = R.value || {}
  const endedAt = sessionEnd || Date.now()
  const durationMs = endedAt - sessionStart
  const noteText = note.value.trim()
  const hasChat = chatMsgs.value.some((m) => m.content)
  // 太短、也没写字、也没对话过，就不留下空记录
  if (!noteText && !hasChat && durationMs < 15000) return

  let photoThumb = null
  const firstFile = Array.isArray(cur.photoFiles) ? cur.photoFiles[0] : null
  if (firstFile) {
    try { photoThumb = await makeThumb(firstFile) } catch {}
  }
  const q = quotes.value[quoteIndex.value]
  try {
    await addSession({
      startedAt: sessionStart,
      endedAt,
      durationMs,
      text: cur.text || '',
      tags: [...tags.value],
      photoTags: [...(cur.photoTags || [])],
      music: currentMusic.value
        ? {
            title: currentMusic.value.title,
            author: currentMusic.value.author,
            source: currentMusic.value.source,
            license: currentMusic.value.license,
          }
        : null,
      quote: q ? { text: q.text, author: q.author, source: q.source } : null,
      closing: closing.value ? { text: closing.value.text } : null,
      note: noteText,
      chat: chatMsgs.value.filter((m) => m.content).map((m) => ({ role: m.role, content: m.content })),
      photoThumb,
    })
  } catch (e) {
    console.warn('[immerse] 心迹保存失败', e)
  }
}

function cleanup() {
  window.removeEventListener('resize', recomputeFits)
  clearInterval(imgTimer)
  clearTimeout(quoteTimer)
  clearTimeout(simTimer)
  clearTimeout(closeTimeout)
  clearTimeout(controlsTimer)
  if (chatAbort) chatAbort.abort()
  stopAudio()
  finalizeSession()
}

function onMove() {
  showControls.value = true
  clearTimeout(controlsTimer)
  controlsTimer = setTimeout(() => (showControls.value = false), 2800)
}

onMounted(() => {
  if (!R.value) {
    router.replace('/')
    return
  }
  window.addEventListener('resize', recomputeFits)
  begin()
})

onBeforeUnmount(cleanup)
</script>

<template>
  <div
    class="immerse"
    :class="{ out: phase === 'out' }"
    @mousemove="onMove"
    @touchstart.passive="onMove"
  >
    <div class="bg" :class="{ 'photo-mode': hasPhoto }">
      <template v-if="hasPhoto">
        <template v-for="(u, i) in photoUrls" :key="u">
          <!-- 底层：同一张照片放大模糊铺满，填住留白 -->
          <img :src="u" class="photo-blur" :class="{ on: i === photoIdx }" alt="" />
          <!-- 上层：按图片与屏幕比例自动选择铺满或完整显示 -->
          <img
            :src="u"
            class="photo"
            :class="[photoFits[i] || 'contain', { on: i === photoIdx }]"
            alt=""
            @load="onPhotoLoad(i, $event)"
          />
        </template>
      </template>
      <template v-else>
        <img
          v-for="(im, i) in images"
          :key="im.id"
          :src="im.file"
          class="scene"
          :style="{ opacity: i === imgIndex ? 1 : 0 }"
          alt=""
        />
      </template>
      <div class="veil"></div>
    </div>

    <section class="scene-layer" :class="{ dim: phase !== 'scene' }">
      <div class="quote-wrap">
        <p v-if="quotes.length" :key="quoteIndex" class="quote">
          <span
            v-for="(ch, i) in quotes[quoteIndex].text"
            :key="i"
            class="ch"
            :style="{ '--i': i }"
          >{{ ch }}</span>
        </p>
        <p v-if="quotes.length" class="q-src">
          —— {{ quotes[quoteIndex].author }} · {{ quotes[quoteIndex].source }}
        </p>
      </div>
    </section>

    <section v-if="phase !== 'scene'" class="closing-layer">
      <p v-if="closing" class="closing">
        <span
          v-for="(ch, i) in closing.text"
          :key="i"
          class="ch"
          :style="{ '--i': i }"
        >{{ ch }}</span>
      </p>
    </section>

    <footer class="controls" :class="{ show: showControls || noteOpen || chatOpen || pickerOpen }">
      <span class="tagline">{{ tags.join(' · ') }}</span>
      <div class="btns">
        <button @click="togglePause">{{ paused ? '继续' : '暂停' }}</button>
        <button @click="nextSet">换一组</button>
        <button v-if="musicList.length > 1" @click="pickerOpen = !pickerOpen">
          {{ pickerOpen ? '收起曲目' : '换一首' }}
        </button>
        <button @click="openNotepad">{{ noteOpen ? '收起笔记' : '记一笔' }}</button>
        <button @click="openChat">{{ chatOpen ? '收起夜谈' : '夜谈' }}</button>
        <button @click="leave">离开</button>
      </div>
      <span v-if="currentMusic" class="mlabel">
        <span class="dot" :class="audioState" aria-hidden="true"></span>
        <span>{{ audioLabel }}</span>
        <span>{{ musicCredit }}</span>
      </span>
      <span v-else class="mlabel">当前无匹配音乐 · 纯静默</span>
    </footer>

    <!-- 换一首：只换声音，不换画面与文字 -->
    <aside v-if="pickerOpen" class="picker">
      <p class="pk-cap">换一首</p>
      <button
        v-for="t in musicList"
        :key="t.file"
        class="pk-item"
        :class="{ on: t.file === currentMusic?.file }"
        @click="switchMusic(t)"
      >
        <span class="pk-title">{{ t.title }}</span>
        <span class="pk-meta">{{ t.isUser ? '我的素材' : t.author }}</span>
      </button>
    </aside>

    <!-- 边听边写：写下的字会随这一场一起存进「心迹」 -->
    <aside v-if="noteOpen" class="notepad">
      <div class="np-head">
        <span>随手记</span>
        <button @click="noteOpen = false">收起</button>
      </div>
      <textarea
        v-model="note"
        rows="6"
        class="np-input"
        placeholder="此刻想到什么，就写在这里。离开时它会存进「心迹」。"
      ></textarea>
      <p class="np-tip">文字只留在这台设备上</p>
    </aside>
    <!-- 夜谈：外部 AI 对话（唯一一处 AI 生成文字，需自填接口与 Key） -->
    <aside v-if="chatOpen" class="chat">
      <div class="np-head">
        <span>夜谈</span>
        <button @click="chatOpen = false">收起</button>
      </div>

      <template v-if="!cfgSaved">
        <p class="chat-tip">
          用自己的接口：Key 只存在这台设备；对话内容会发送给你填写的服务商。
        </p>
        <input v-model="cfg.baseUrl" class="chat-ipt" placeholder="接口地址，如 https://api.deepseek.com/v1" />
        <input v-model="cfg.model" class="chat-ipt" placeholder="模型名，如 deepseek-chat" />
        <input v-model="cfg.apiKey" class="chat-ipt" type="password" placeholder="API Key（仅存本机）" />
        <button class="chat-send wide" @click="saveCfg">保存并开始</button>
      </template>

      <template v-else>
        <div ref="chatLog" class="chat-log">
          <p v-if="!chatMsgs.length" class="chat-tip">想说什么都可以，它只会回应一两句。</p>
          <div v-for="(m, i) in chatMsgs" :key="i" class="msg" :class="m.role">
            <span v-if="m.role === 'assistant'" class="who">夜谈</span>
            <p v-if="m.content || m.pending">{{ m.content }}<span v-if="m.pending" class="caret">…</span></p>
            <p v-if="m.error" class="err">{{ m.error }}</p>
          </div>
        </div>
        <div class="chat-foot">
          <textarea
            v-model="chatInput"
            rows="2"
            class="chat-ipt"
            placeholder="说点什么…（Enter 发送，Shift+Enter 换行）"
            @keydown.enter.exact.prevent="sendChat"
          ></textarea>
          <button class="chat-send" :disabled="chatBusy || !chatInput.trim()" @click="sendChat">
            {{ chatBusy ? '…' : '发送' }}
          </button>
        </div>
        <p class="chat-tip dim">内容由外部 AI 生成，仅本次对话，退出即随心迹存下</p>
      </template>
    </aside>
  </div>
</template>

<style scoped>
.immerse {
  position: fixed;
  inset: 0;
  background: var(--bg);
  overflow: hidden;
  transition: opacity 2.4s var(--ease-slow);
}
.immerse.out {
  opacity: 0;
}
.bg,
.bg img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.scene {
  opacity: 0;
  transition: opacity 3.5s var(--ease-slow);
}
/* 用户照片：cover=铺满（裁切在阈值内）；contain=完整显示 + 上下留白 */
.bg img.photo,
.bg img.photo-blur {
  opacity: 0;
  transition: opacity 3.5s var(--ease-slow);
}
.bg img.photo.on,
.bg img.photo-blur.on {
  opacity: 1;
}
.bg img.photo.cover {
  object-fit: cover;
}
.bg img.photo.contain {
  object-fit: contain;
  padding: 4vh 0;
}
/* 底层：同一张图放大模糊，给 contain 时补住两侧/上下的空 */
.bg img.photo-blur {
  object-fit: cover;
  filter: blur(52px) brightness(0.7) saturate(1.05);
  transform: scale(1.18);
}
/* 有照片时遮罩轻一点，让完整照片不至于被压成一格黑 */
.bg.photo-mode .veil {
  background: rgba(20, 17, 14, 0.28);
  box-shadow: inset 0 0 220px 100px rgba(0, 0, 0, 0.55);
}
.veil {
  position: absolute;
  inset: 0;
  background: rgba(20, 17, 14, 0.42);
  box-shadow: inset 0 0 240px 140px rgba(0, 0, 0, 0.72);
}
/* 手机屏幕小，同样的内阴影会铺满整屏，比桌面暗得多：小屏减轻压暗 */
@media (max-width: 720px) {
  .veil {
    background: rgba(20, 17, 14, 0.26);
    box-shadow: inset 0 0 140px 70px rgba(0, 0, 0, 0.5);
  }
  .bg.photo-mode .veil {
    background: rgba(20, 17, 14, 0.16);
    box-shadow: inset 0 0 120px 60px rgba(0, 0, 0, 0.38);
  }
  .bg img.photo-blur {
    filter: blur(44px) brightness(0.82) saturate(1.02);
  }
}
.scene-layer {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  gap: 6vh;
  padding: 12vh 10vw 18vh;
  transition: opacity 3s var(--ease-slow);
}
.scene-layer.dim {
  opacity: 0;
}
.quote-wrap {
  max-width: 620px;
}
.quote {
  font-size: clamp(22px, 3.2vw, 34px);
  line-height: 2.2;
  letter-spacing: 0.12em;
  text-shadow: 0 2px 18px rgba(0, 0, 0, 0.65);
  white-space: pre-wrap;
}
.ch {
  opacity: 0;
  filter: blur(6px);
  transform: translateY(6px);
  animation: chIn 1.1s var(--ease-slow) forwards;
  animation-delay: calc(var(--i) * 0.11s);
}
@keyframes chIn {
  to {
    opacity: 1;
    filter: blur(0);
    transform: none;
  }
}
.q-src {
  margin-top: 20px;
  font-size: 14px;
  letter-spacing: 0.2em;
  color: var(--text-soft);
  opacity: 0;
  animation: chIn 1.4s var(--ease-slow) forwards;
  animation-delay: 2.4s;
}
.closing-layer {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 0 10vw;
  background: rgba(20, 17, 14, 0);
  animation: darken 5s var(--ease-slow) forwards;
}
@keyframes darken {
  to {
    background: rgba(20, 17, 14, 0.94);
  }
}
.closing {
  font-size: clamp(18px, 2.2vw, 26px);
  letter-spacing: 0.28em;
  line-height: 2.4;
  text-align: center;
}
.controls {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 12px 34px;
  padding: 52px 24px 24px;
  font-size: 13px;
  letter-spacing: 0.22em;
  color: var(--text-soft);
  /* 底部压暗：即使背景图很亮，控制条与藏品小字也保持可读 */
  background: linear-gradient(
    to top,
    rgba(12, 10, 8, 0.82) 0%,
    rgba(12, 10, 8, 0.55) 55%,
    rgba(12, 10, 8, 0) 100%
  );
  opacity: 0;
  transition: opacity 0.9s var(--ease-slow);
}
.controls.show {
  opacity: 1;
}
.controls .btns {
  display: flex;
  flex-wrap: nowrap;
  justify-content: center;
  gap: 6px 0;
  flex-shrink: 0;
}
.controls .btns button {
  letter-spacing: 0.22em;
  margin: 0 12px;
  padding: 4px 2px;
  white-space: nowrap;
  color: inherit;
  border-bottom: 1px solid transparent;
  transition: border-color 0.3s, color 0.3s;
}
.controls .btns button:hover {
  color: var(--text);
  border-color: var(--accent);
}
.tagline,
.mlabel {
  font-size: 12px;
}
/* 音乐署名较长，独占一行居中，避免把控制按钮挤成两行 */
.controls .mlabel {
  flex: 1 1 100%;
  justify-content: center;
  text-align: center;
}
/* 换一首：控制条上方一列曲目，只换声音不换画面 */
.picker {
  position: absolute;
  right: 6vw;
  bottom: 132px;
  width: 300px;
  max-height: 46vh;
  overflow-y: auto;
  padding: 12px 14px 10px;
  background: rgba(20, 17, 14, 0.86);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 18px 50px -30px rgba(0, 0, 0, 0.9);
  animation: chIn 0.6s var(--ease-slow) forwards;
  text-align: left;
}
.pk-cap {
  font-size: 12px;
  letter-spacing: 0.24em;
  color: var(--text-soft);
  margin-bottom: 6px;
}
.pk-item {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 2px 12px;
  width: 100%;
  padding: 8px 4px;
  font-size: 13px;
  letter-spacing: 0.08em;
  color: var(--text-soft);
  border-bottom: 1px solid transparent;
  transition: color 0.3s, border-color 0.3s;
}
.pk-title {
  flex: 1 1 60%;
  min-width: 0;
}
.pk-item:hover {
  color: var(--text);
  border-color: var(--line);
}
.pk-item.on {
  color: var(--text);
}
.pk-item.on .pk-meta {
  color: var(--accent);
}
.pk-meta {
  font-size: 12px;
  opacity: 0.7;
  white-space: nowrap;
}
/* 随手记：右下浮出的一页便笺，不打断背景与音乐 */
.notepad {
  position: absolute;
  right: 6vw;
  bottom: 104px;
  width: min(340px, 86vw);
  padding: 14px 18px 12px;
  background: rgba(20, 17, 14, 0.84);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 18px 50px -30px rgba(0, 0, 0, 0.9);
  animation: chIn 0.8s var(--ease-slow) forwards;
}
.np-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 12px;
  letter-spacing: 0.24em;
  color: var(--text-soft);
  margin-bottom: 10px;
}
.np-head button {
  font-size: 12px;
  letter-spacing: 0.16em;
  color: var(--text-soft);
  transition: color 0.3s;
}
.np-head button:hover {
  color: var(--text);
}
.np-input {
  width: 100%;
  background: rgba(0, 0, 0, 0.2);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 10px 12px;
  font-size: 14px;
  line-height: 1.9;
  letter-spacing: 0.04em;
  color: var(--text);
  resize: vertical;
}
.np-input:focus {
  outline: none;
  border-color: var(--accent);
}
.np-input::placeholder {
  color: var(--text-soft);
  opacity: 0.7;
}
.np-tip {
  margin-top: 8px;
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--text-soft);
  opacity: 0.75;
}

/* 夜谈：外部 AI 对话面板，比便笺更高一些 */
.chat {
  position: absolute;
  right: 6vw;
  bottom: 104px;
  width: min(380px, 90vw);
  max-height: min(62vh, 560px);
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 18px 14px;
  background: rgba(20, 17, 14, 0.9);
  border: 1px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 18px 50px -30px rgba(0, 0, 0, 0.9);
  animation: chIn 0.8s var(--ease-slow) forwards;
}
.chat-log {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-right: 2px;
}
.msg { max-width: 92%; }
.msg p {
  font-size: 14px;
  line-height: 1.9;
  letter-spacing: 0.03em;
  white-space: pre-wrap;
  padding: 8px 12px;
  border-radius: 8px;
}
.msg.user { align-self: flex-end; }
.msg.user p { background: rgba(154, 122, 88, 0.22); }
.msg.assistant p { background: rgba(255, 255, 255, 0.05); }
.who {
  display: block;
  font-size: 10px;
  letter-spacing: 0.24em;
  color: var(--text-soft);
  margin: 0 0 4px 4px;
}
.caret { opacity: 0.6; }
.msg .err {
  font-size: 12px;
  color: #d08a7f;
  margin-top: 4px;
  letter-spacing: 0.04em;
}
.chat-ipt {
  width: 100%;
  background: rgba(0, 0, 0, 0.25);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.8;
  color: var(--text);
  resize: none;
}
.chat-ipt:focus { outline: none; border-color: var(--accent); }
.chat-foot { display: flex; gap: 8px; align-items: flex-end; }
.chat-send {
  flex: 0 0 auto;
  font-size: 13px;
  letter-spacing: 0.16em;
  color: var(--text);
  border: 1px solid var(--accent);
  border-radius: 999px;
  padding: 6px 16px;
  transition: background-color 0.35s, color 0.35s, opacity 0.35s;
}
.chat-send:hover:not(:disabled) { background: var(--accent); color: var(--bg-card); }
.chat-send:disabled { opacity: 0.35; cursor: not-allowed; }
.chat-send.wide { width: 100%; padding: 8px; }
.chat-tip {
  font-size: 11px;
  line-height: 1.9;
  letter-spacing: 0.06em;
  color: var(--text-soft);
  opacity: 0.8;
}
.chat-tip.dim { opacity: 0.55; }
.mlabel {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.6em;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-soft);
  flex: none;
}
.dot.playing {
  background: var(--accent);
  animation: breathe 2.6s ease-in-out infinite;
}
.dot.paused {
  background: var(--text-soft);
  opacity: 0.7;
}
.dot.ended {
  background: transparent;
  border: 1px solid var(--line);
}
@keyframes breathe {
  0%,
  100% {
    opacity: 0.35;
    transform: scale(0.85);
  }
  50% {
    opacity: 1;
    transform: scale(1);
  }
}

/* 窄屏：场景区留白收窄，控制条改为纵向 */
@media (max-width: 900px) {
  .scene-layer {
    padding: 10vh 8vw 20vh;
  }
}
@media (max-width: 720px) {
  .quote {
    line-height: 2;
  }
  .controls {
    flex-direction: column;
    gap: 10px;
    padding: 44px 16px 18px;
    text-align: center;
  }
  /* 按钮变多后，小屏收紧字距与间距，保证「离开」不被挤出屏幕 */
  .controls .btns {
    flex-wrap: wrap;
    row-gap: 2px;
    max-width: 100%;
  }
  .controls .btns button {
    margin: 0 7px;
    letter-spacing: 0.12em;
    font-size: 12px;
  }
  .picker {
    left: 0;
    right: 0;
    margin: 0 auto;
    width: min(320px, 86vw);
    bottom: 176px;
  }
  .notepad {
    right: 4vw;
    bottom: 190px;
  }
  .chat {
    right: 4vw;
    bottom: 190px;
    width: 92vw;
    max-height: 48vh;
  }
}
</style>
