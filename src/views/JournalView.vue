<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { journal, removeSession } from '../core/journal'
import {
  store,
  addMemory,
  updateMemory,
  removeMemory,
  setPhotos,
  photosOfMemory,
  thumbOfMemory,
  updateSessionRec,
  setSessionPhotos,
  photosOfSession,
  thumbOfSession,
} from '../core/store'
import { EMOTIONS, SCENES } from '../data/synonyms'

// 心迹 = 「我写下的」+「我去过的」统一时间线。
// 数据仍是两张表（memories / sessions），只是页面合并，备份与检索逻辑都不变。

const MAX_PHOTOS = 6
const adding = ref(false)
const editing = ref(null) // { kind: 'memory' | 'session', id }
const customInput = ref('')

const empty = () => ({ title: '', content: '', emotionTags: [], sceneTags: [], customTags: [] })
const draft = ref(empty())

// 照片 URL 缓存：按 Blob 身份缓存，照片真的换了才重建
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

const items = computed(() => {
  const ms = store.memories.map((m) => ({ kind: 'memory', id: m.id, ts: m.createdAt || 0, data: m }))
  const ss = journal.sessions.map((s) => ({ kind: 'session', id: s.id, ts: s.startedAt || s.createdAt || 0, data: s }))
  return [...ms, ...ss].sort((a, b) => b.ts - a.ts)
})
const total = computed(() => store.memories.length + journal.sessions.length)
const ready = computed(() => store.ready && journal.ready)

const editingItem = computed(
  () => items.value.find((i) => editing.value && i.kind === editing.value.kind && i.id === editing.value.id) || null,
)
const editPhotos = computed(() => {
  const it = editingItem.value
  if (!it) return []
  return it.kind === 'memory' ? photosOfMemory(it.data) : photosOfSession(it.data)
})

const backupText = computed(() => {
  if (!store.lastBackupAt) return '还没备份过'
  const d = new Date(store.lastBackupAt)
  const p = (x) => String(x).padStart(2, '0')
  return `上次备份 ${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`
})

function allTags(m) {
  return [...(m.emotionTags || []), ...(m.sceneTags || []), ...(m.customTags || [])]
}

function memoryThumbs(m) {
  if (Array.isArray(m.photoThumbs) && m.photoThumbs.length) return m.photoThumbs.slice(0, 3)
  const t = thumbOfMemory(m)
  return t ? [t] : []
}

function sessionThumbs(s) {
  if (Array.isArray(s.photoThumbs) && s.photoThumbs.length) return s.photoThumbs.slice(0, 3)
  const t = thumbOfSession(s)
  return t ? [t] : []
}

function toggle(list, tag, max) {
  const i = list.indexOf(tag)
  if (i >= 0) list.splice(i, 1)
  else if (list.length < max) list.push(tag)
}

function startAdd() {
  draft.value = empty()
  customInput.value = ''
  adding.value = true
  editing.value = null
}

function startEdit(it) {
  if (it.kind === 'memory') {
    const m = it.data
    draft.value = {
      title: m.title || '',
      content: m.content || '',
      emotionTags: [...(m.emotionTags || [])],
      sceneTags: [...(m.sceneTags || [])],
      customTags: [...(m.customTags || [])],
    }
    customInput.value = draft.value.customTags.join(',')
  } else {
    // 自动归档的心迹：只改标题与正文（录音里的输入、曲目、短句由当时决定，不改）
    draft.value = {
      title: it.data.title || '',
      content: it.data.note || '',
      emotionTags: [],
      sceneTags: [],
      customTags: [],
    }
    customInput.value = ''
  }
  adding.value = false
  editing.value = { kind: it.kind, id: it.id }
}

function cancel() {
  adding.value = false
  editing.value = null
  draft.value = empty()
  customInput.value = ''
}

async function save() {
  if (!draft.value.content.trim()) return
  if (editing.value?.kind === 'memory') {
    const customs = customInput.value.split(/[,，、\s]+/).filter(Boolean).slice(0, 3)
    await updateMemory(editing.value.id, { ...draft.value, customTags: customs })
  } else if (editing.value?.kind === 'session') {
    await updateSessionRec(editing.value.id, {
      title: draft.value.title.trim(),
      note: draft.value.content,
    })
  } else {
    const customs = customInput.value.split(/[,，、\s]+/).filter(Boolean).slice(0, 3)
    await addMemory({ ...draft.value, customTags: customs })
  }
  cancel()
}

async function onPhotosPick(e) {
  const picked = [...(e.target.files || [])]
  e.target.value = ''
  if (!picked.length || !editing.value) return
  const merged = [...editPhotos.value, ...picked].slice(0, MAX_PHOTOS)
  if (editing.value.kind === 'memory') await setPhotos(editing.value.id, merged)
  else await setSessionPhotos(editing.value.id, merged)
}

async function removeOnePhoto(i) {
  if (!editing.value) return
  const next = editPhotos.value.filter((_, idx) => idx !== i)
  if (editing.value.kind === 'memory') await setPhotos(editing.value.id, next)
  else await setSessionPhotos(editing.value.id, next)
}

function removeItem(it) {
  if (it.kind === 'memory') removeMemory(it.id)
  else removeSession(it.id)
}

function fmtTime(ts) {
  if (!ts) return ''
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
      <span class="count">{{ ready ? total : '—' }} 条 · 仅存于本机</span>
      <span class="backup-note">{{ backupText }}</span>
    </header>

    <p class="intro">你写下的，和每一次停留，都留在这里。</p>

    <button v-if="!adding && !editing && total" class="add-entry" @click="startAdd">
      ＋ 写一条
    </button>

    <!-- 空状态：等两张表都读完再判断，避免闪一下 -->
    <section v-if="!adding && !editing && ready && !total" class="empty">
      <p class="empty-lead">这里还是空的。</p>
      <p class="empty-sub">去首页安放一次此刻，或者现在就写下一件不想忘的小事。它只留在这台设备上。</p>
      <div class="empty-actions">
        <router-link to="/" class="empty-btn">去安放此刻</router-link>
        <button class="empty-btn ghost" @click="startAdd">写一条</button>
      </div>
    </section>

    <!-- 新增 / 编辑 -->
    <section v-if="adding || editing" class="card editor">
      <input v-model="draft.title" class="ipt" placeholder="给它一个名字（可留空）" />
      <textarea
        v-model="draft.content"
        class="ipt"
        rows="4"
        :placeholder="editing && editing.kind === 'session' ? '写点什么，补在这一次停留里。' : '写下来。它只存在这台设备上。'"
      ></textarea>

      <!-- 照片：先存下，再补照片 -->
      <div v-if="editing" class="photo-block">
        <template v-if="editPhotos.length">
          <div class="photo-list">
            <div v-for="(p, i) in editPhotos" :key="i" class="photo-item">
              <img :src="urlOf(p)" class="thumb" alt="" />
              <button class="rm" title="移除这张" @click="removeOnePhoto(i)">×</button>
            </div>
          </div>
          <div class="photo-actions">
            <label class="mini-btn">
              再加照片<input type="file" accept="image/*" multiple hidden @change="onPhotosPick" />
            </label>
            <span class="photo-cap">{{ editPhotos.length }} / {{ MAX_PHOTOS }} 张</span>
          </div>
        </template>
        <template v-else>
          <label class="mini-btn">
            ＋ 附照片（可多选）<input type="file" accept="image/*" multiple hidden @change="onPhotosPick" />
          </label>
          <span class="photo-cap">最多 {{ MAX_PHOTOS }} 张，进入沉浸页会轮播</span>
        </template>
      </div>
      <p v-else class="photo-hint">存下之后，再点「编辑」可以给这一条补照片。</p>

      <template v-if="!editing || editing.kind === 'memory'">
        <div class="tag-block">
          <p class="tag-cap">情绪（最多选 2）</p>
          <div class="chips">
            <button
              v-for="t in EMOTIONS"
              :key="t"
              :class="{ on: draft.emotionTags.includes(t) }"
              @click="toggle(draft.emotionTags, t, 2)"
            >{{ t }}</button>
          </div>
        </div>

        <div class="tag-block">
          <p class="tag-cap">场景（最多选 2）</p>
          <div class="chips">
            <button
              v-for="t in SCENES"
              :key="t"
              :class="{ on: draft.sceneTags.includes(t) }"
              @click="toggle(draft.sceneTags, t, 2)"
            >{{ t }}</button>
          </div>
        </div>

        <div class="tag-block">
          <p class="tag-cap">补充标签（最多 3 个，逗号分隔）</p>
          <input v-model="customInput" class="ipt" placeholder="例如：高三、外婆家、毕业季" />
        </div>
      </template>
      <p v-else class="tag-note">标签、曲目与短句由当时那次检索决定，这里只改标题与正文。</p>

      <div class="actions">
        <button class="ghost" @click="cancel">收起</button>
        <button class="main" :disabled="!draft.content.trim()" @click="save">
          {{ editing ? '保存' : '存下' }}
        </button>
      </div>
    </section>

    <section class="list">
      <article v-for="it in items" :key="it.kind + it.id" class="card entry" :class="it.kind">
        <header class="e-head">
          <time>{{ fmtTime(it.ts) }}</time>
          <span v-if="it.kind === 'session'" class="dur">{{ fmtDur(it.data.durationMs) }}</span>
          <span class="kind">{{ it.kind === 'memory' ? '我写下的' : '一次停留' }}</span>
          <button class="edit" @click="startEdit(it)">编辑</button>
          <button class="del" title="删除这一条" @click="removeItem(it)">×</button>
        </header>

        <!-- 我写下的 -->
        <template v-if="it.kind === 'memory'">
          <h3 v-if="it.data.title">{{ it.data.title }}</h3>
          <p class="note">{{ it.data.content }}</p>
          <div v-if="memoryThumbs(it.data).length" class="thumbs">
            <img v-for="(t, i) in memoryThumbs(it.data)" :key="i" :src="urlOf(t)" class="thumb" alt="" />
          </div>
          <p v-if="allTags(it.data).length" class="tags">{{ allTags(it.data).join(' · ') }}</p>
        </template>

        <!-- 一次停留 -->
        <template v-else>
          <h3 v-if="it.data.title">{{ it.data.title }}</h3>
          <p v-if="it.data.tags && it.data.tags.length" class="tags">{{ it.data.tags.join(' · ') }}</p>
          <p v-if="it.data.note" class="note">{{ it.data.note }}</p>
          <details v-if="it.data.chat && it.data.chat.length" class="chat-block">
            <summary>夜谈 · {{ it.data.chat.length }} 句</summary>
            <p v-for="(m, i) in it.data.chat" :key="i" class="chat-line" :class="m.role">
              <span class="who">{{ m.role === 'user' ? '我' : '夜谈' }}</span>{{ m.content }}
            </p>
          </details>
          <p v-if="it.data.text" class="origin">「{{ it.data.text }}」</p>

          <div class="row">
            <div v-if="sessionThumbs(it.data).length" class="thumbs">
              <img v-for="(t, i) in sessionThumbs(it.data)" :key="i" :src="urlOf(t)" class="thumb sm" alt="" />
            </div>
            <div class="meta">
              <p v-if="it.data.music">{{ it.data.music.title }} · {{ it.data.music.author }}</p>
              <p v-if="it.data.quote">—— {{ it.data.quote.author }} · {{ it.data.quote.source }}</p>
              <p v-if="it.data.closing" class="closing">落幕 · {{ it.data.closing.text }}</p>
            </div>
          </div>
        </template>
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
.backup-note { font-size: 12px; color: var(--text-soft); letter-spacing: 0.1em; opacity: 0.8; }

.intro {
  font-size: 13px; color: var(--text-soft); letter-spacing: 0.08em;
  margin-bottom: 26px;
}

.add-entry {
  width: 100%; padding: 14px;
  border: 1px dashed var(--line); border-radius: 8px;
  color: var(--text-soft); letter-spacing: 0.2em; font-size: 14px;
  transition: color 0.35s, border-color 0.35s;
  margin-bottom: 24px;
}
.add-entry:hover { color: var(--text); border-color: var(--accent); }

.empty { padding: 48px 0 76px; text-align: center; }
.empty-lead { font-size: 18px; letter-spacing: 0.24em; margin-bottom: 12px; }
.empty-sub {
  font-size: 14px; color: var(--text-soft); letter-spacing: 0.08em;
  margin-bottom: 28px; line-height: 2;
}
.empty-actions { display: flex; justify-content: center; gap: 14px; flex-wrap: wrap; }
.empty-btn {
  display: inline-block;
  font-size: 14px; letter-spacing: 0.22em;
  border: 1px solid var(--accent); border-radius: 999px; padding: 9px 32px;
  transition: background-color 0.4s, color 0.4s;
}
.empty-btn:hover { background: var(--accent); color: var(--bg-card); }
.empty-btn.ghost { border-color: var(--line); color: var(--text-soft); }
.empty-btn.ghost:hover { border-color: var(--accent); }

.list { display: flex; flex-direction: column; gap: 16px; }
.card {
  background: var(--bg-card);
  border: 1px solid var(--line); border-radius: 8px;
  padding: 18px 22px;
}
.editor { margin-bottom: 24px; display: flex; flex-direction: column; gap: 14px; }
.ipt {
  width: 100%; background: var(--bg);
  border: 1px solid var(--line); border-radius: 6px;
  padding: 12px 14px; font-size: 15px; line-height: 1.9; letter-spacing: 0.05em;
}
textarea.ipt { resize: vertical; }
.ipt:focus { outline: none; border-color: var(--accent); }

.photo-block {
  display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
  padding: 12px; border: 1px dashed var(--line); border-radius: 6px;
}
.photo-block .thumb {
  width: 72px; height: 72px; object-fit: cover; border-radius: 6px; border: 1px solid var(--line);
}
.photo-list { display: flex; flex-wrap: wrap; gap: 10px; width: 100%; }
.photo-item { position: relative; }
.photo-item .rm {
  position: absolute; top: -6px; right: -6px;
  width: 18px; height: 18px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: 12px; line-height: 1;
  color: var(--text-soft);
  background: var(--bg-card); border: 1px solid var(--line);
  transition: color 0.3s, border-color 0.3s;
}
.photo-item .rm:hover { color: #b5544a; border-color: #b5544a; }
.photo-cap { font-size: 12px; color: var(--text-soft); letter-spacing: 0.1em; }
.photo-actions { display: flex; align-items: center; gap: 12px; }
.photo-hint, .tag-note {
  font-size: 12px; color: var(--text-soft); letter-spacing: 0.08em; opacity: 0.85;
}
.mini-btn {
  display: inline-block;
  font-size: 12px; letter-spacing: 0.1em;
  color: var(--text-soft); border: 1px solid var(--line);
  border-radius: 999px; padding: 4px 12px; cursor: pointer;
  transition: all 0.3s;
}
.mini-btn:hover { color: var(--text); border-color: var(--accent); }

.tag-block .tag-cap {
  font-size: 12px; letter-spacing: 0.24em; color: var(--text-soft); margin-bottom: 8px;
}
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chips button {
  font-size: 13px; letter-spacing: 0.1em; color: var(--text-soft);
  border: 1px solid var(--line); border-radius: 999px; padding: 3px 12px;
  transition: all 0.3s;
}
.chips button.on { color: var(--text); border-color: var(--accent); background: var(--accent-soft); }

.actions { display: flex; justify-content: flex-end; gap: 14px; }
.actions .ghost {
  font-size: 14px; color: var(--text-soft); letter-spacing: 0.15em; padding: 8px 16px;
}
.actions .main {
  font-size: 14px; letter-spacing: 0.2em;
  border: 1px solid var(--accent); border-radius: 999px; padding: 8px 26px;
  transition: all 0.4s;
}
.actions .main:hover:not(:disabled) { background: var(--accent); color: var(--bg-card); }
.actions .main:disabled { opacity: 0.35; cursor: not-allowed; }

.entry { position: relative; }
.e-head {
  display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap;
  font-size: 12px; color: var(--text-soft); letter-spacing: 0.1em;
  margin-bottom: 10px;
}
.dur { opacity: 0.75; }
.kind {
  font-size: 11px; letter-spacing: 0.14em; opacity: 0.65;
  border: 1px solid var(--line); border-radius: 999px; padding: 0 8px;
}
.del {
  margin-left: auto;
  font-size: 18px; color: var(--text-soft); opacity: 0;
  transition: opacity 0.3s, color 0.3s;
}
.edit {
  font-size: 12px; letter-spacing: 0.1em;
  color: var(--text-soft); border: 1px solid var(--line);
  border-radius: 999px; padding: 2px 10px; opacity: 0.5;
  transition: opacity 0.3s, color 0.3s, border-color 0.3s;
}
.entry:hover .del { opacity: 1; }
.entry:hover .edit { opacity: 1; }
.del:hover { color: #b5544a; }
.edit:hover { color: var(--text); border-color: var(--accent); }

.entry h3 {
  font-size: 17px; font-weight: 500; letter-spacing: 0.08em; margin-bottom: 8px;
}
.tags { font-size: 12px; letter-spacing: 0.16em; color: var(--accent); margin-bottom: 10px; }
.note {
  font-size: 15px; line-height: 2; letter-spacing: 0.04em;
  white-space: pre-wrap; margin-bottom: 10px;
}
.thumbs { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
.thumb {
  width: 84px; height: 84px; object-fit: cover;
  border-radius: 6px; border: 1px solid var(--line);
}
.thumb.sm { width: 72px; height: 72px; }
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
.row .thumbs { margin-bottom: 0; }
.meta { font-size: 12px; color: var(--text-soft); letter-spacing: 0.06em; line-height: 2; }
.meta .closing { opacity: 0.8; }

@media (max-width: 720px) {
  .journal { padding-top: 32px; }
  .card { padding: 16px 16px; }
  .thumb { width: 72px; height: 72px; }
  .thumb.sm { width: 64px; height: 64px; }
}

@media (hover: none) {
  .del, .edit { opacity: 0.55; }
}
</style>
