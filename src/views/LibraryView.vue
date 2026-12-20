<script setup>
import { ref } from 'vue'
import { COLLECTION } from '../data/collection'

const TABS = ['全部', '音乐', '短句', '图片']
const tab = ref('全部')
const playingId = ref(null)
let audioEl = null

const items = () =>
  tab.value === '全部' ? COLLECTION : COLLECTION.filter((i) => i.type === tab.value)

function stop() {
  if (audioEl) {
    audioEl.pause()
    audioEl = null
  }
  playingId.value = null
}

function togglePlay(it) {
  if (playingId.value === it.id) {
    stop()
    return
  }
  stop()
  audioEl = new Audio(it.file)
  audioEl.volume = 0.5
  audioEl.addEventListener('ended', stop)
  audioEl.addEventListener('error', stop)
  audioEl.play().catch(stop)
  playingId.value = it.id
}
</script>

<template>
  <main class="container lib">
    <header class="page-head">
      <h1>素材馆</h1>
      <span class="count">馆藏预览 · 全部人工筛选 · 共 {{ COLLECTION.length }} 件</span>
    </header>

    <nav class="tabs">
      <button
        v-for="t in TABS"
        :key="t"
        :class="{ on: tab === t }"
        @click="tab = t; stop()"
      >{{ t }}</button>
    </nav>

    <section class="grid">
      <article
        v-for="it in items()"
        :key="it.id"
        class="card"
        :class="{ quote: it.type === '短句' || it.type === '落幕句' }"
      >
        <span class="type">{{ it.type }}</span>

        <img v-if="it.type === '图片'" class="pic" :src="it.file" :alt="it.title" />

        <template v-if="it.type === '音乐'">
          <h3>{{ it.title }}</h3>
          <p class="meta">{{ it.description }}</p>
          <p class="meta">{{ it.duration }} · {{ [...it.emotionTags, ...it.sceneTags].join(' · ') }}</p>
          <button class="play" @click="togglePlay(it)">
            {{ playingId === it.id ? '停止' : '试听' }}
          </button>
        </template>

        <template v-else-if="it.type === '图片'">
          <h3>{{ it.title }}</h3>
          <p class="meta">{{ it.description }}</p>
          <p class="meta">{{ (it.sceneTags || []).join(' · ') }}</p>
        </template>

        <template v-else>
          <p class="qtext">{{ it.text }}</p>
          <p class="meta">—— {{ it.author }} · {{ it.source }}</p>
        </template>

        <p class="mlabel">
          <span>{{ it.author }}</span><span>{{ it.source }}</span><span>{{ it.license }}</span>
        </p>
      </article>
    </section>
  </main>
</template>

<style scoped>
.lib {
  padding-top: 48px;
  padding-bottom: 80px;
}
.page-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-bottom: 26px;
}
.page-head h1 {
  font-size: 26px;
  font-weight: 500;
  letter-spacing: 0.2em;
  white-space: nowrap;
}
.count {
  font-size: 13px;
  color: var(--text-soft);
  letter-spacing: 0.1em;
}
.tabs {
  display: flex;
  gap: 24px;
  margin-bottom: 24px;
}
.tabs button {
  font-size: 14px;
  letter-spacing: 0.2em;
  color: var(--text-soft);
  padding-bottom: 4px;
  border-bottom: 1px solid transparent;
  transition: color 0.3s, border-color 0.3s;
}
.tabs button.on {
  color: var(--text);
  border-color: var(--accent);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 18px;
}
.card {
  position: relative;
  background: var(--bg-card);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.type {
  position: absolute;
  top: 14px;
  right: 14px;
  font-size: 11px;
  letter-spacing: 0.2em;
  color: var(--text-soft);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 1px 10px;
}
.card h3 {
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0.08em;
  padding-right: 56px;
}
.pic {
  width: 100%;
  aspect-ratio: 3 / 2;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid var(--line);
}
.qtext {
  font-size: 18px;
  line-height: 2.2;
  letter-spacing: 0.1em;
  padding: 6px 0 2px;
}
/* 短句卡：不做展品卡片，而是像夹在册页里的纸条——透明底、左侧一道桦褐细线 */
.card.quote {
  background: transparent;
  border-left: 2px solid var(--accent);
}
.meta {
  font-size: 13px;
  color: var(--text-soft);
  letter-spacing: 0.06em;
}
.play {
  align-self: flex-start;
  font-size: 13px;
  letter-spacing: 0.2em;
  color: var(--text-soft);
  border-bottom: 1px solid var(--line);
  padding-bottom: 2px;
  transition: color 0.3s, border-color 0.3s;
}
.play:hover {
  color: var(--text);
  border-color: var(--accent);
}
.mlabel {
  margin-top: auto;
  padding-top: 14px;
  font-size: 11px;
  letter-spacing: 0.14em;
  line-height: 1.9;
  color: var(--text-soft);
  opacity: 0.7;
  border-top: 1px solid var(--line);
  /* 授权来源含长 URL，必须允许任意处断行，否则会撑出卡片 */
  overflow-wrap: anywhere;
  word-break: break-word;
}
.mlabel span + span::before {
  content: "·";
  margin: 0 0.6em;
  opacity: 0.6;
}
</style>
