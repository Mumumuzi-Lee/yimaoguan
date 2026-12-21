<script setup>
import { ref } from 'vue'
import { COLLECTION } from '../data/collection'
import { EMOTIONS, SCENES } from '../data/synonyms'
import { userAssets, assetUrl, addAsset, removeAsset } from '../core/assets'

const TABS = ['全部', '音乐', '短句', '图片', '我的']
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

// ── 添加自己的素材 ──
const adding = ref(false)
const draftFile = ref(null)
const draftTitle = ref('')
const draftEmotions = ref([])
const draftScenes = ref([])
const saving = ref(false)

function pickFile(e) {
  draftFile.value = e.target.files?.[0] || null
  if (draftFile.value && !draftTitle.value) {
    draftTitle.value = draftFile.value.name.replace(/\.[^.]+$/, '')
  }
}

function toggleTag(list, tag, max) {
  const i = list.indexOf(tag)
  if (i >= 0) list.splice(i, 1)
  else if (list.length < max) list.push(tag)
}

function resetDraft() {
  draftFile.value = null
  draftTitle.value = ''
  draftEmotions.value = []
  draftScenes.value = []
}

async function saveAsset() {
  if (!draftFile.value) return
  saving.value = true
  try {
    await addAsset(draftFile.value, {
      title: draftTitle.value.trim(),
      emotionTags: [...draftEmotions.value],
      sceneTags: [...draftScenes.value],
    })
    adding.value = false
    resetDraft()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="container lib">
    <header class="page-head">
      <h1>素材馆</h1>
      <span class="count">
        馆藏 {{ COLLECTION.length }} 件<template v-if="userAssets.items.length">
          · 我的 {{ userAssets.items.length }} 件</template
        >
      </span>
    </header>

    <nav class="tabs">
      <button
        v-for="t in TABS"
        :key="t"
        :class="{ on: tab === t }"
        @click="tab = t; stop()"
      >{{ t }}</button>
    </nav>

    <!-- ── 我的素材 ── -->
    <template v-if="tab === '我的'">
      <button v-if="!adding" class="add-entry" @click="adding = true">＋ 添加自己的素材</button>

      <section v-if="adding" class="card editor">
        <label class="file-line">
          <span class="mini-btn">{{ draftFile ? '换一个文件' : '选择图片或音乐' }}</span>
          <input type="file" accept="image/*,audio/*" hidden @change="pickFile" />
          <span class="file-name">{{ draftFile ? draftFile.name : '支持常见图片与音频格式' }}</span>
        </label>

        <input v-model="draftTitle" class="ipt" placeholder="给它一个名字" />

        <div class="tag-block">
          <p class="tag-cap">情绪（最多选 2）</p>
          <div class="chips">
            <button
              v-for="t in EMOTIONS"
              :key="t"
              :class="{ on: draftEmotions.includes(t) }"
              @click="toggleTag(draftEmotions, t, 2)"
            >{{ t }}</button>
          </div>
        </div>

        <div class="tag-block">
          <p class="tag-cap">场景（最多选 2）</p>
          <div class="chips">
            <button
              v-for="t in SCENES"
              :key="t"
              :class="{ on: draftScenes.includes(t) }"
              @click="toggleTag(draftScenes, t, 2)"
            >{{ t }}</button>
          </div>
        </div>

        <p class="tip">素材只存在这台设备上；标了情绪/场景后，它会参与检索。</p>

        <div class="actions">
          <button class="ghost" @click="adding = false; resetDraft()">收起</button>
          <button class="main" :disabled="!draftFile || saving" @click="saveAsset">
            {{ saving ? '保存中…' : '存入素材馆' }}
          </button>
        </div>
      </section>

      <section v-if="userAssets.ready && !userAssets.items.length && !adding" class="empty">
        <p class="empty-lead">还没有自己的素材。</p>
        <p class="empty-sub">可以加一张自己拍的照片、一段录音——它们会和馆藏一起参与检索。</p>
        <button class="empty-btn" @click="adding = true">添加第一件</button>
      </section>

      <section class="grid">
        <article v-for="it in userAssets.items" :key="it.id" class="card mine">
          <span class="type">{{ it.type }}</span>
          <img v-if="it.type === '图片'" class="pic" :src="assetUrl(it)" :alt="it.title" />
          <h3>{{ it.title }}</h3>
          <p class="meta">{{ [...it.emotionTags, ...it.sceneTags].join(' · ') || '未标注情绪 / 场景' }}</p>
          <button
            v-if="it.type === '音乐'"
            class="play"
            @click="togglePlay({ ...it, file: assetUrl(it) })"
          >{{ playingId === it.id ? '停止' : '试听' }}</button>
          <div class="mine-foot">
            <span class="mlabel"><span>我的素材</span><span>仅存于本机</span></span>
            <button class="rm" title="删除这件素材" @click="removeAsset(it.id)">删除</button>
          </div>
        </article>
      </section>
    </template>

    <!-- ── 官方馆藏 ── -->
    <section v-else class="grid">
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

.add-entry {
  width: 100%;
  padding: 14px;
  margin-bottom: 22px;
  border: 1px dashed var(--line);
  border-radius: 8px;
  color: var(--text-soft);
  letter-spacing: 0.2em;
  font-size: 14px;
  transition: color 0.35s, border-color 0.35s;
}
.add-entry:hover {
  color: var(--text);
  border-color: var(--accent);
}

/* 添加素材的表单 */
.editor {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-bottom: 24px;
}
.file-line {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}
.file-name {
  font-size: 12px;
  color: var(--text-soft);
  letter-spacing: 0.06em;
  overflow-wrap: anywhere;
}
.mini-btn {
  font-size: 12px;
  letter-spacing: 0.1em;
  color: var(--text-soft);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 4px 12px;
  transition: color 0.3s, border-color 0.3s;
  white-space: nowrap;
}
.mini-btn:hover {
  color: var(--text);
  border-color: var(--accent);
}
.ipt {
  width: 100%;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 10px 14px;
  font-size: 14px;
  letter-spacing: 0.05em;
}
.ipt:focus {
  outline: none;
  border-color: var(--accent);
}
.tag-block .tag-cap {
  font-size: 12px;
  letter-spacing: 0.24em;
  color: var(--text-soft);
  margin-bottom: 8px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.chips button {
  font-size: 13px;
  letter-spacing: 0.1em;
  color: var(--text-soft);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 3px 12px;
  transition: all 0.3s;
}
.chips button.on {
  color: var(--text);
  border-color: var(--accent);
  background: var(--accent-soft);
}
.tip {
  font-size: 12px;
  color: var(--text-soft);
  letter-spacing: 0.06em;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 14px;
}
.actions .ghost {
  font-size: 14px;
  color: var(--text-soft);
  letter-spacing: 0.15em;
  padding: 8px 16px;
}
.actions .main {
  font-size: 14px;
  letter-spacing: 0.2em;
  border: 1px solid var(--accent);
  border-radius: 999px;
  padding: 8px 26px;
  transition: all 0.4s;
}
.actions .main:hover:not(:disabled) {
  background: var(--accent);
  color: var(--bg-card);
}
.actions .main:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.empty {
  padding: 48px 0 64px;
  text-align: center;
}
.empty-lead {
  font-size: 18px;
  letter-spacing: 0.24em;
  margin-bottom: 12px;
}
.empty-sub {
  font-size: 14px;
  color: var(--text-soft);
  letter-spacing: 0.08em;
  margin-bottom: 26px;
}
.empty-btn {
  font-size: 14px;
  letter-spacing: 0.22em;
  border: 1px solid var(--accent);
  border-radius: 999px;
  padding: 9px 30px;
  transition: background-color 0.4s, color 0.4s;
}
.empty-btn:hover {
  background: var(--accent);
  color: var(--bg-card);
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
  background: var(--bg-card);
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
.mine-foot {
  display: flex;
  align-items: flex-end;
  gap: 12px;
}
.mine-foot .mlabel {
  flex: 1;
}
.mine-foot .rm {
  font-size: 12px;
  letter-spacing: 0.1em;
  color: var(--text-soft);
  opacity: 0;
  transition: opacity 0.3s, color 0.3s;
  padding-bottom: 16px;
}
.mine:hover .rm {
  opacity: 1;
}
.mine-foot .rm:hover {
  color: #b5544a;
}
@media (hover: none) {
  .mine-foot .rm {
    opacity: 0.6;
  }
}
</style>
