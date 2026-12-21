<script setup>
import { onBeforeUnmount } from 'vue'
import { journal, removeSession } from '../core/journal'

// 心迹缩略图：Blob → objectURL，页面卸载时统一回收
const urlByBlob = new WeakMap()
const urls = new Set()
function urlOf(blob) {
  if (!blob) return ''
  let u = urlByBlob.get(blob)
  if (!u) {
    u = URL.createObjectURL(blob)
    urlByBlob.set(blob, u)
    urls.add(u)
  }
  return u
}
onBeforeUnmount(() => {
  for (const u of urls) URL.revokeObjectURL(u)
  urls.clear()
})

function fmtTime(ts) {
  const d = new Date(ts)
  const p = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function fmtDur(ms) {
  const s = Math.max(0, Math.round((ms || 0) / 1000))
  if (s < 60) return `${s} 秒`
  return `${Math.floor(s / 60)} 分 ${s % 60} 秒`
}
</script>

<template>
  <main class="container journal">
    <header class="page-head">
      <h1>心迹</h1>
      <span class="count">{{ journal.ready ? journal.sessions.length : '—' }} 段 · 仅存于本机</span>
    </header>

    <p class="intro">坐下、听完一首曲子、写下几句话——每一次情绪的始末都会留在这里。</p>

    <section v-if="journal.ready && !journal.sessions.length" class="empty">
      <p class="empty-lead">还没有留下心迹。</p>
      <p class="empty-sub">在首页写下此刻的心情，听一段音乐，回来时这里就有了第一段。</p>
      <router-link to="/" class="empty-btn">去安放此刻</router-link>
    </section>

    <section class="list">
      <article v-for="s in journal.sessions" :key="s.id" class="card entry">
        <header class="e-head">
          <time>{{ fmtTime(s.startedAt) }}</time>
          <span class="dur">{{ fmtDur(s.durationMs) }}</span>
          <button class="del" title="删除这段心迹" @click="removeSession(s.id)">×</button>
        </header>

        <p v-if="s.tags && s.tags.length" class="tags">{{ s.tags.join(' · ') }}</p>
        <p v-if="s.note" class="note">{{ s.note }}</p>
        <details v-if="s.chat && s.chat.length" class="chat-block">
          <summary>夜谈 · {{ s.chat.length }} 句</summary>
          <p v-for="(m, i) in s.chat" :key="i" class="chat-line" :class="m.role">
            <span class="who">{{ m.role === 'user' ? '我' : '夜谈' }}</span>{{ m.content }}
          </p>
        </details>
        <p v-if="s.text" class="origin">「{{ s.text }}」</p>

        <div class="row">
          <img v-if="s.photoThumb" :src="urlOf(s.photoThumb)" class="thumb" alt="" />
          <div class="meta">
            <p v-if="s.music">{{ s.music.title }} · {{ s.music.author }}</p>
            <p v-if="s.quote">—— {{ s.quote.author }} · {{ s.quote.source }}</p>
            <p v-if="s.closing" class="closing">落幕 · {{ s.closing.text }}</p>
          </div>
        </div>
      </article>
    </section>
  </main>
</template>

<style scoped>
.journal { padding-top: 48px; padding-bottom: 80px; }
.page-head {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 16px;
  margin-bottom: 18px;
}
.page-head h1 { font-size: 26px; font-weight: 500; letter-spacing: 0.2em; }
.count { font-size: 13px; color: var(--text-soft); letter-spacing: 0.1em; }

.intro {
  font-size: 13px; color: var(--text-soft); letter-spacing: 0.08em;
  margin-bottom: 26px;
}

.empty { padding: 56px 0 84px; text-align: center; }
.empty-lead { font-size: 18px; letter-spacing: 0.24em; margin-bottom: 12px; }
.empty-sub { font-size: 14px; color: var(--text-soft); letter-spacing: 0.08em; margin-bottom: 28px; }
.empty-btn {
  display: inline-block;
  font-size: 14px; letter-spacing: 0.22em;
  border: 1px solid var(--accent); border-radius: 999px; padding: 9px 32px;
  transition: background-color 0.4s, color 0.4s;
}
.empty-btn:hover { background: var(--accent); color: var(--bg-card); }

.list { display: flex; flex-direction: column; gap: 16px; }
.card {
  background: var(--bg-card);
  border: 1px solid var(--line); border-radius: 8px;
  padding: 18px 22px;
}
.entry { position: relative; }
.e-head {
  display: flex; align-items: baseline; gap: 14px;
  font-size: 12px; color: var(--text-soft); letter-spacing: 0.1em;
  margin-bottom: 10px;
}
.dur { opacity: 0.75; }
.del {
  margin-left: auto;
  font-size: 18px; color: var(--text-soft); opacity: 0;
  transition: opacity 0.3s, color 0.3s;
}
.entry:hover .del { opacity: 1; }
.del:hover { color: #b5544a; }

.tags { font-size: 12px; letter-spacing: 0.16em; color: var(--accent); margin-bottom: 10px; }
.note {
  font-size: 15px; line-height: 2; letter-spacing: 0.04em;
  white-space: pre-wrap; margin-bottom: 10px;
}
.origin {
  font-size: 13px; color: var(--text-soft); letter-spacing: 0.06em;
  border-left: 2px solid var(--line); padding-left: 12px; margin-bottom: 12px;
}
.chat-block { margin: 0 0 12px; font-size: 13px; }
.chat-block summary {
  cursor: pointer;
  font-size: 12px; letter-spacing: 0.16em; color: var(--accent);
  opacity: 0.85;
  margin-bottom: 8px;
}
.chat-line {
  display: flex; gap: 10px;
  line-height: 1.9; letter-spacing: 0.03em;
  color: var(--text-soft);
  margin-bottom: 4px;
}
.chat-line .who {
  flex: 0 0 auto;
  font-size: 11px; letter-spacing: 0.14em;
  opacity: 0.75;
  padding-top: 2px;
}
.chat-line.assistant { color: var(--text); opacity: 0.85; }

.row { display: flex; gap: 14px; align-items: flex-start; flex-wrap: wrap; }
.thumb {
  width: 88px; height: 88px; object-fit: cover;
  border-radius: 6px; border: 1px solid var(--line);
}
.meta { font-size: 12px; color: var(--text-soft); letter-spacing: 0.06em; line-height: 2; }
.meta .closing { opacity: 0.8; }

@media (hover: none) {
  .del { opacity: 0.5; }
}
</style>
