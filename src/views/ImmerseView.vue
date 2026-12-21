<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { store, makeThumb } from '../core/store'
import { addSession } from '../core/journal'
import { assetsWithUrls } from '../core/assets'
import { retrieve } from '../core/retrieve'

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

const sessionStart = Date.now()
let sessionEnd = 0
let sessionSaved = false

const quotes = computed(() => R.value?.quotes || [])
const images = computed(() => R.value?.images || [])
const music = computed(() => R.value?.music)
const memories = computed(() => R.value?.memories || [])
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

  if (music.value?.file) {
    audioEl = new Audio(music.value.file)
    audioEl.volume = 0.55
    audioEl.addEventListener('ended', startClosing)
    audioEl.addEventListener('error', () => {
      audioEl = null
      audioState.value = 'silent'
      startSim()
    })
    audioEl.play().then(() => {
      audioState.value = 'playing'
    }).catch(() => {
      audioEl = null
      audioState.value = 'silent'
      startSim()
    })
  } else {
    startSim()
  }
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
  if (!noteText && durationMs < 15000) return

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
      music: music.value
        ? {
            title: music.value.title,
            author: music.value.author,
            source: music.value.source,
            license: music.value.license,
          }
        : null,
      quote: q ? { text: q.text, author: q.author, source: q.source } : null,
      closing: closing.value ? { text: closing.value.text } : null,
      note: noteText,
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

      <aside v-if="memories.length" class="memory-card">
        <p class="mc-cap">你的回忆</p>
        <h3>{{ memories[0].title || memories[0].content.slice(0, 10) }}</h3>
        <p class="mc-body">{{ memories[0].content }}</p>
      </aside>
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

    <footer class="controls" :class="{ show: showControls || noteOpen }">
      <span class="tagline">{{ tags.join(' · ') }}</span>
      <div class="btns">
        <button @click="togglePause">{{ paused ? '继续' : '暂停' }}</button>
        <button @click="nextSet">换一组</button>
        <button @click="noteOpen = !noteOpen">{{ noteOpen ? '收起笔记' : '记一笔' }}</button>
        <button @click="leave">离开</button>
      </div>
      <span v-if="music" class="mlabel">
        <span class="dot" :class="audioState" aria-hidden="true"></span>
        <span>{{ audioLabel }}</span>
        <span>{{ music.title }} · {{ music.author }} · {{ music.source }} · {{ music.license }}</span>
      </span>
      <span v-else class="mlabel">当前无匹配音乐 · 纯静默</span>
    </footer>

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
.memory-card {
  position: absolute;
  right: 8vw;
  bottom: 15vh;
  max-width: 300px;
  padding: 18px 22px;
  border: 1px solid var(--line);
  background: rgba(20, 17, 14, 0.4);
  opacity: 0;
  animation: chIn 2.2s var(--ease-slow) forwards;
  animation-delay: 5.5s;
}
.mc-cap {
  font-size: 12px;
  letter-spacing: 0.3em;
  color: var(--accent);
  margin-bottom: 8px;
}
.memory-card h3 {
  font-size: 16px;
  letter-spacing: 0.1em;
  margin-bottom: 6px;
  font-weight: 500;
}
.mc-body {
  font-size: 13px;
  line-height: 1.9;
  color: var(--text-soft);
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
  justify-content: center;
  align-items: center;
  gap: 34px;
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
  gap: 6px;
}
.controls .btns button {
  letter-spacing: 0.22em;
  margin: 0 12px;
  padding: 4px 2px;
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

/* 窄屏：回忆卡回到文档流排在短句下方，不再压住文字；控制条改为纵向 */
@media (max-width: 900px) {
  .scene-layer {
    padding: 10vh 8vw 20vh;
  }
  .memory-card {
    position: static;
    max-width: none;
    align-self: stretch;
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
  .notepad {
    right: 4vw;
    bottom: 190px;
  }
}
</style>
