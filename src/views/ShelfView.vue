<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  store,
  addMemory,
  updateMemory,
  removeMemory,
  setPhotos,
  photosOfMemory,
  thumbOfMemory,
} from '../core/store'
import { EMOTIONS, SCENES } from '../data/synonyms'

const adding = ref(false)
const editingId = ref(null)      // 正在编辑的回忆 id
const customInput = ref('')
const MAX_PHOTOS = 6
const empty = () => ({ title: '', content: '', emotionTags: [], sceneTags: [], customTags: [] })
const draft = ref(empty())

// 照片 URL 缓存：按 Blob 身份缓存（WeakMap），只有照片真的换了才重建 URL。
// 卡片优先用 thumbnail（长边 720），编辑区用原图。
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
function ensurePhotoUrl(m) {
  return urlOf(thumbOfMemory(m))
}
function ensureFullPhotoUrl(blob) {
  return urlOf(blob)
}
function revokeAllPhotos() {
  for (const u of urls) URL.revokeObjectURL(u)
  urls.clear()
}
onBeforeUnmount(revokeAllPhotos)

// 正在编辑的这条回忆的照片（原图数组）
const editPhotos = computed(() => {
  const m = store.memories.find((x) => x.id === editingId.value)
  return photosOfMemory(m)
})

const backupText = computed(() => {
  if (!store.lastBackupAt) return '还没备份过'
  const d = new Date(store.lastBackupAt)
  const p = (x) => String(x).padStart(2, '0')
  return `上次备份 ${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`
})

function toggle(list, tag, max) {
  const i = list.indexOf(tag)
  if (i >= 0) list.splice(i, 1)
  else if (list.length < max) list.push(tag)
}

function startAdd() {
  draft.value = empty()
  customInput.value = ''
  adding.value = true
  editingId.value = null
}

function startEdit(m) {
  draft.value = {
    title: m.title || '',
    content: m.content || '',
    emotionTags: [...(m.emotionTags || [])],
    sceneTags: [...(m.sceneTags || [])],
    customTags: [...(m.customTags || [])],
  }
  customInput.value = draft.value.customTags.join(',')
  adding.value = false
  editingId.value = m.id
}

function cancel() {
  adding.value = false
  editingId.value = null
  draft.value = empty()
  customInput.value = ''
}

async function save() {
  if (!draft.value.content.trim()) return
  const customs = customInput.value.split(/[,，、\s]+/).filter(Boolean).slice(0, 3)
  const payload = { ...draft.value, customTags: customs }
  if (editingId.value) {
    await updateMemory(editingId.value, payload)
  } else {
    await addMemory(payload)
  }
  cancel()
}

async function onPhotosPick(e) {
  const picked = [...(e.target.files || [])]
  e.target.value = ''
  if (!picked.length || !editingId.value) return
  const merged = [...editPhotos.value, ...picked].slice(0, MAX_PHOTOS)
  await setPhotos(editingId.value, merged)
}

async function removeOnePhoto(i) {
  if (!editingId.value) return
  const next = editPhotos.value.filter((_, idx) => idx !== i)
  await setPhotos(editingId.value, next)
}

function fmt(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`
}
</script>

<template>
  <main class="container shelf">
    <header class="page-head">
      <h1>回忆书架</h1>
      <span class="count">{{ store.ready ? store.memories.length : '—' }} 条 · 仅存于本机</span>
      <span class="backup-note">{{ backupText }}</span>
    </header>

    <button
      v-if="!adding && !editingId && store.memories.length"
      class="add-entry"
      @click="startAdd"
    >＋ 新的回忆</button>

    <!-- 空书架：给一个安静的落脚处，而不是一片空白（等 IndexedDB 读完再判断，避免闪一下空状态） -->
    <section v-if="!adding && store.ready && !store.memories.length" class="empty">
      <p class="empty-lead">书架还是空的。</p>
      <p class="empty-sub">写下一件不想忘的小事。它只留在这台设备上，不会被上传。</p>
      <button class="empty-btn" @click="startAdd">写下第一条</button>
    </section>

    <!-- 新增 / 编辑表单 -->
    <section v-if="adding || editingId" class="card editor">
      <input v-model="draft.title" class="ipt" placeholder="给它一个名字（可留空）" />
      <textarea v-model="draft.content" class="ipt" rows="4" placeholder="写下来。它只存在这台设备上。"></textarea>

      <!-- 照片（仅编辑模式）：可多张，进入沉浸页后会轮播 -->
      <div v-if="editingId" class="photo-block">
        <template v-if="editPhotos.length">
          <div class="photo-list">
            <div v-for="(p, i) in editPhotos" :key="i" class="photo-item">
              <img :src="ensureFullPhotoUrl(p)" class="thumb" alt="" />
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
        </template>
      </div>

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

      <div class="actions">
        <button class="ghost" @click="cancel">收起</button>
        <button class="main" :disabled="!draft.content.trim()" @click="save">
          {{ editingId ? '保存修改' : '存入书架' }}
        </button>
      </div>
    </section>

    <!-- 回忆卡片网格 -->
    <section class="grid">
      <article
        v-for="m in store.memories"
        :key="m.id"
        class="card memory"
        :class="{ editing: editingId === m.id }"
      >
        <div class="top-bar">
          <button class="del" title="删除" @click="removeMemory(m.id)">×</button>
          <button class="edit" title="编辑" @click="startEdit(m)">编辑</button>
        </div>
        <img v-if="thumbOfMemory(m)" :src="ensurePhotoUrl(m)" class="cover" alt="" />
        <h3>{{ m.title || (m.content.length > 8 ? m.content.slice(0, 8) + '…' : m.content) }}</h3>
        <p class="body">{{ m.content }}</p>
        <footer>
          <span
            v-for="t in [...m.emotionTags, ...m.sceneTags, ...m.customTags]"
            :key="t"
            class="chip"
          >{{ t }}</span>
          <time>{{ fmt(m.createdAt) }}</time>
        </footer>
      </article>
    </section>
  </main>
</template>

<style scoped>
.shelf { padding-top: 48px; padding-bottom: 80px; }
.page-head {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 16px;
  margin-bottom: 30px;
}
.page-head h1 { font-size: 26px; font-weight: 500; letter-spacing: 0.2em; }
.count { font-size: 13px; color: var(--text-soft); letter-spacing: 0.1em; }
.backup-note { font-size: 12px; color: var(--text-soft); letter-spacing: 0.1em; opacity: 0.8; }

.empty { padding: 64px 0 88px; text-align: center; }
.empty-lead {
  font-size: 18px; letter-spacing: 0.24em; margin-bottom: 12px;
}
.empty-sub {
  font-size: 14px; color: var(--text-soft); letter-spacing: 0.08em; margin-bottom: 28px;
}
.empty-btn {
  font-size: 14px; letter-spacing: 0.22em;
  border: 1px solid var(--accent); border-radius: 999px; padding: 9px 32px;
  transition: background-color 0.4s, color 0.4s;
}
.empty-btn:hover { background: var(--accent); color: var(--bg-card); }

.add-entry {
  width: 100%; padding: 14px;
  border: 1px dashed var(--line); border-radius: 8px;
  color: var(--text-soft); letter-spacing: 0.2em; font-size: 14px;
  transition: color 0.35s, border-color 0.35s;
  margin-bottom: 24px;
}
.add-entry:hover { color: var(--text); border-color: var(--accent); }

.card {
  background: var(--bg-card);
  border: 1px solid var(--line); border-radius: 8px;
  padding: 20px 22px;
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
  display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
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
.mini-btn {
  display: inline-block;
  font-size: 12px; letter-spacing: 0.1em;
  color: var(--text-soft); border: 1px solid var(--line);
  border-radius: 999px; padding: 4px 12px; cursor: pointer;
  transition: all 0.3s;
}
.mini-btn:hover { color: var(--text); border-color: var(--accent); }
.mini-btn.ghost:hover { color: #b5544a; border-color: #b5544a; }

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

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 18px;
}
.memory { position: relative; }
.memory:hover .del { opacity: 1; }
.memory:hover .edit { opacity: 1; }
.top-bar { position: absolute; top: 10px; right: 12px; display: flex; gap: 8px; }
.del {
  font-size: 18px; color: var(--text-soft); opacity: 0;
  transition: opacity 0.4s, color 0.3s;
}
.del:hover { color: #b5544a; }
.edit {
  font-size: 12px; letter-spacing: 0.1em;
  color: var(--text-soft); border: 1px solid var(--line);
  border-radius: 999px; padding: 2px 10px; opacity: 0;
  transition: opacity 0.4s, color 0.3s, border-color 0.3s;
}
.edit:hover { color: var(--text); border-color: var(--accent); }

.cover {
  width: 100%; height: 140px; object-fit: cover;
  border-radius: 6px; margin-bottom: 12px; border: 1px solid var(--line);
}
.memory h3 {
  font-size: 17px; font-weight: 500; letter-spacing: 0.08em;
  margin-bottom: 8px; padding-right: 60px;
}
.memory .body {
  font-size: 14px; color: var(--text-soft); line-height: 2; margin-bottom: 14px;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
}
.memory footer {
  display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
}
.chip {
  font-size: 12px; letter-spacing: 0.1em; color: var(--text-soft);
  border: 1px solid var(--line); border-radius: 999px; padding: 1px 10px;
}
.memory time { margin-left: auto; font-size: 12px; color: var(--text-soft); opacity: 0.8; }

@media (hover: none) {
  .del, .edit { opacity: 0.55; }
}
</style>
