<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { retrieve, analyzeTags } from '../core/retrieve'
import { analyzePhoto } from '../core/photoSignal'
import { store } from '../core/store'
import { EMOTIONS, SCENES } from '../data/synonyms'

const router = useRouter()
const text = ref('')
const photoUrl = ref('')
const photoFile = ref(null)
const photoTags = ref([])
const photoHint = ref('')

// 输入了内容、却一个情绪/场景词都没命中时，提前告知会走默认场景
const noMatch = computed(() => {
  const t = text.value.trim()
  if (!t || photoTags.value.length) return false
  return analyzeTags(t).length === 0
})

function addWord(w) {
  const t = text.value.trim()
  text.value = t ? t + '，' + w : w
}

async function onPhoto(e) {
  const f = e.target.files?.[0]
  if (!f) return
  photoFile.value = f
  photoUrl.value = URL.createObjectURL(f)
  const s = await analyzePhoto(f)
  photoTags.value = s.tags
  photoHint.value = s.tags.length
    ? `画面偏${s.warm ? '暖' : '冷'}${s.bright ? '而明亮' : '而低沉'}，已作为参考`
    : ''
}

function submit() {
  if (!text.value.trim() && !photoUrl.value) return
  const result = retrieve({
    text: text.value,
    photoTags: photoTags.value,
    memories: store.memories,
  })
  store.lastResult = {
    ...result,
    text: text.value,
    photoUrl: photoUrl.value,
    photoFile: photoFile.value,
    photoTags: photoTags.value,
    offset: 0,
  }
  router.push('/immerse')
}
</script>

<template>
  <main class="home container">
    <h1 class="lead">情绪无从散去，那就安放在这里。</h1>

    <section class="composer">
      <textarea
        v-model="text"
        rows="3"
        class="ipt"
        placeholder="此刻在想什么呢......"
      ></textarea>
      <div class="composer-foot">
        <!-- 附照片：只留一个小加号，含义写在 title / aria-label 里 -->
        <label
          class="attach"
          :title="photoUrl ? '换一张照片' : '附一张照片（可选）'"
          :aria-label="photoUrl ? '换一张照片' : '附一张照片（可选）'"
        >
          <input type="file" accept="image/*" hidden @change="onPhoto" />
          <span aria-hidden="true">+</span>
        </label>
        <button class="enter" :disabled="!text.trim() && !photoUrl" @click="submit">进入</button>
      </div>
    </section>

    <p v-if="noMatch" class="no-match">没听出具体的情绪，进入后会先给你一组安静的默认场景。</p>

    <div v-if="photoUrl" class="photo-row">
      <img :src="photoUrl" class="thumb" alt="所选照片" />
      <span class="hint">{{ photoHint }}</span>
    </div>

    <div class="chip-groups">
      <div class="group">
        <span class="group-cap">情绪</span>
        <div class="chips">
          <button v-for="t in EMOTIONS" :key="t" @click="addWord(t)">{{ t }}</button>
        </div>
      </div>
      <div class="group">
        <span class="group-cap">场景</span>
        <div class="chips">
          <button v-for="t in SCENES" :key="t" class="scene" @click="addWord(t)">{{ t }}</button>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.home {
  min-height: 78vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 42px;
  padding-top: 8vh;
  padding-bottom: 8vh;
  text-align: center;
}
.lead {
  font-size: clamp(20px, 2.6vw, 28px);
  font-weight: 300;
  line-height: 2;
  letter-spacing: 0.24em;
  text-indent: 0.24em; /* 抵消末字的字距，保持视觉居中 */
  color: var(--text);
}

/* 输入区：一张带柔和投影的纸笺，“进入”收在右下角 */
.composer {
  width: 100%;
  max-width: 640px;
  background: var(--bg-card);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow:
    0 22px 60px -30px rgba(43, 41, 38, 0.3),
    0 2px 10px -6px rgba(43, 41, 38, 0.1);
  transition:
    border-color 0.5s var(--ease-slow),
    box-shadow 0.5s var(--ease-slow);
}
.composer:focus-within {
  border-color: var(--accent);
  box-shadow:
    0 26px 70px -28px rgba(43, 41, 38, 0.36),
    0 2px 10px -6px rgba(43, 41, 38, 0.1);
}
.ipt {
  display: block;
  width: 100%;
  background: transparent;
  border: 0;
  padding: 28px 30px 6px;
  font-size: 19px;
  line-height: 2.1;
  letter-spacing: 0.08em;
  text-align: left;
  resize: none;
}
.ipt:focus {
  outline: none;
}
.ipt::placeholder {
  color: var(--text-soft);
  opacity: 0.7;
}
.composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 4px 18px 18px 30px;
}
/* 附照片：一个小加号 */
.attach {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  font-size: 24px;
  font-weight: 300;
  line-height: 1;
  color: var(--text-soft);
  cursor: pointer;
  transition: color 0.35s;
}
.attach:hover {
  color: var(--text);
}
.enter {
  border: 1px solid var(--accent);
  border-radius: 999px;
  padding: 9px 46px;
  font-size: 15px;
  letter-spacing: 0.5em;
  text-indent: 0.5em;
  color: var(--text);
  background: var(--accent-soft);
  transition:
    background-color 0.4s,
    color 0.4s,
    opacity 0.4s;
}
.enter:hover:not(:disabled) {
  background: var(--accent);
  color: var(--bg-card);
}
.enter:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.no-match {
  margin-top: -22px;
  font-size: 13px;
  letter-spacing: 0.08em;
  color: var(--text-soft);
}

.photo-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  margin-top: -18px;
}
.thumb {
  width: 56px;
  height: 56px;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid var(--line);
}
.hint {
  font-size: 13px;
  color: var(--text-soft);
  letter-spacing: 0.06em;
}

.chip-groups {
  display: flex;
  flex-direction: column;
  gap: 26px;
}
.group {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.group-cap {
  font-size: 12px;
  letter-spacing: 0.5em;
  text-indent: 0.5em;
  color: var(--text-soft);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}
.chips button {
  font-size: 13px;
  letter-spacing: 0.14em;
  color: var(--text-soft);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 4px 14px;
  transition:
    color 0.35s,
    border-color 0.35s,
    background-color 0.35s;
}
.chips button:hover {
  color: var(--text);
  border-color: var(--accent);
  background: var(--accent-soft);
}
.chips button.scene {
  border-style: dashed;
}

@media (max-width: 560px) {
  .home {
    gap: 32px;
  }
  .lead {
    letter-spacing: 0.16em;
    text-indent: 0.16em;
  }
  .ipt {
    padding: 22px 20px 4px;
    font-size: 17px;
  }
  .composer-foot {
    padding: 4px 14px 14px 20px;
  }
  .enter {
    padding: 8px 34px;
  }
}
</style>
