<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { store } from '../core/store'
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

const quotes = computed(() => R.value?.quotes || [])
const images = computed(() => R.value?.images || [])
const music = computed(() => R.value?.music)
const memories = computed(() => R.value?.memories || [])
const closing = computed(() => R.value?.closing)
const tags = computed(() => R.value?.tags || [])
const hasPhoto = computed(() => !!R.value?.photoUrl)
const audioLabel = computed(
  () => ({ playing: '正在播放', paused: '已暂停', ended: '曲终', silent: '静默' })[audioState.value],
)

// 照片铺满策略：算出铺满会裁掉多少，裁切比例 ≤ 阈值就铺满（cover）；
// 超出阈值则完整显示（contain），空出来的边由同图模糊补齐。
// 想“永不裁切”把这里改成 0 即可。
const CROP_TOLERANCE = 0.3
const fitMode = ref('contain')
const photoSize = ref({ w: 0, h: 0 })

function updateFit() {
  const { w, h } = photoSize.value
  if (!w || !h) return
  const vw = window.innerWidth
  const vh = window.innerHeight
  const scale = Math.max(vw / w, vh / h)
  const crop = 1 - Math.min(vw / (w * scale), vh / (h * scale))
  fitMode.value = crop <= CROP_TOLERANCE ? 'cover' : 'contain'
}

function onPhotoLoad(e) {
  photoSize.value = { w: e.target.naturalWidth, h: e.target.naturalHeight }
  updateFit()
}

let audioEl = null
let simTimer = null
let imgTimer = null
let quoteTimer = null
let closeTimeout = null
let controlsTimer = null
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
    offset: (cur.offset || 0) + 1,
  })
  store.lastResult = {
    ...nr,
    text: cur.text,
    photoUrl: cur.photoUrl,
    photoTags: cur.photoTags,
    offset: (cur.offset || 0) + 1,
  }
  reset()
  begin()
}

function reset() {
  clearInterval(imgTimer)
  clearTimeout(quoteTimer)
  clearTimeout(simTimer)
  clearTimeout(closeTimeout)
  stopAudio()
  simStarted = false
  imgIndex.value = 0
  quoteIndex.value = 0
  phase.value = 'scene'
}

function leave() {
  cleanup()
  router.replace('/')
}

function cleanup() {
  window.removeEventListener('resize', updateFit)
  clearInterval(imgTimer)
  clearTimeout(quoteTimer)
  clearTimeout(simTimer)
  clearTimeout(closeTimeout)
  clearTimeout(controlsTimer)
  stopAudio()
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
  window.addEventListener('resize', updateFit)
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
        <!-- 底层：同一张照片放大模糊铺满，填住两侧留白 -->
        <img :src="R.photoUrl" class="photo-blur" alt="" />
        <!-- 上层：按图片与屏幕比例自动选择铺满或完整显示 -->
        <img
          :src="R.photoUrl"
          class="photo"
          :class="fitMode"
          alt=""
          @load="onPhotoLoad"
        />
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

    <footer class="controls" :class="{ show: showControls }">
      <span class="tagline">{{ tags.join(' · ') }}</span>
      <div class="btns">
        <button @click="togglePause">{{ paused ? '继续' : '暂停' }}</button>
        <button @click="nextSet">换一组</button>
        <button @click="leave">离开</button>
      </div>
      <span v-if="music" class="mlabel">
        <span class="dot" :class="audioState" aria-hidden="true"></span>
        <span>{{ audioLabel }}</span>
        <span>{{ music.title }} · {{ music.author }} · {{ music.source }} · {{ music.license }}</span>
      </span>
      <span v-else class="mlabel">当前无匹配音乐 · 纯静默</span>
    </footer>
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
}
</style>
