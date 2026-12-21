<script setup>
import { computed, ref, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import LeafFall from './components/LeafFall.vue'
import { exportBackup, importBackup, markBackupAt, store } from './core/store'

const route = useRoute()
const night = computed(() => route.meta.theme === 'night')
const importing = ref(false)
const toast = ref('')

watchEffect(() => {
  document.body.dataset.theme = route.meta.theme || 'paper'
})

function showToast(msg) {
  toast.value = msg
  setTimeout(() => (toast.value = ''), 2400)
}

async function doExport() {
  try {
    const json = await exportBackup()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const ts = new Date().toISOString().slice(0, 10)
    a.href = url
    a.download = `忆锚馆-备份-${ts}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    markBackupAt()
    showToast('已导出备份文件')
  } catch (e) {
    console.error(e)
    showToast('导出失败')
  }
}

async function onImport(e) {
  const f = e.target.files?.[0]
  if (!f) return
  // 还原会整体覆盖本机数据且不可撤销，先让用户确认
  const n = store.memories.length
  const ok = window.confirm(
    `还原会用备份内容替换本机现有的 ${n} 条回忆，且无法撤销。\n确定继续吗？`,
  )
  if (!ok) {
    e.target.value = ''
    return
  }
  importing.value = false
  try {
    const text = await f.text()
    const n = await importBackup(text)
    showToast(`已还原 ${n} 条回忆`)
  } catch (err) {
    showToast('导入失败：' + err.message)
  } finally {
    e.target.value = ''
  }
}
</script>

<template>
  <nav class="topnav" v-if="!night">
    <router-link to="/" class="wordmark">忆锚馆</router-link>
    <div class="navlinks">
      <router-link to="/">检索</router-link>
      <router-link to="/shelf">书架</router-link>
      <router-link to="/journal">心迹</router-link>
      <router-link to="/library">素材库</router-link>
      <span class="sep" aria-hidden="true">·</span>
      <button class="backup" title="导出备份" @click="doExport">⤓ 备份</button>
      <label class="backup" title="导入备份">
        ⤒ 还原<input type="file" accept=".json,application/json" hidden @change="onImport" />
      </label>
    </div>
  </nav>
  <!-- 纸幕三页的底层氛围：稀疏飘落的浅杏枯叶；沉浸页不挂，保持无干扰 -->
  <LeafFall v-if="!night" />
  <router-view />

  <div v-if="toast" class="toast">{{ toast }}</div>
</template>

<style scoped>
.topnav {
  display: flex; justify-content: space-between; align-items: baseline;
  flex-wrap: wrap; gap: 10px 24px;
  max-width: 960px; margin: 0 auto; padding: 30px 24px 0;
}
.wordmark { font-size: 20px; letter-spacing: 0.35em; }
.navlinks {
  display: flex; gap: 28px; font-size: 14px; letter-spacing: 0.2em;
  color: var(--text-soft); align-items: baseline; flex-wrap: wrap;
}
.navlinks a.router-link-active {
  color: var(--text); border-bottom: 1px solid var(--accent); padding-bottom: 2px;
}
.sep { opacity: 0.4; }
.backup {
  background: none; border: none; cursor: pointer;
  font-size: 12px; letter-spacing: 0.14em;
  color: var(--text-soft); transition: color 0.3s;
  padding: 0;
}
.backup:hover { color: var(--text); }

.toast {
  position: fixed; bottom: 32px; left: 50%; transform: translateX(-50%);
  padding: 10px 22px; border-radius: 999px;
  background: var(--bg-card); border: 1px solid var(--line);
  color: var(--text); font-size: 13px; letter-spacing: 0.1em;
  box-shadow: 0 8px 24px -12px rgba(43, 41, 38, 0.4);
  z-index: 9999;
}

/* 小屏：收紧导航间距，避免备份/还原被挤到第二行 */
@media (max-width: 480px) {
  .topnav { padding: 20px 18px 0; }
  .wordmark { font-size: 18px; letter-spacing: 0.28em; }
  .navlinks { gap: 14px 16px; font-size: 13px; letter-spacing: 0.12em; }
  .backup { font-size: 11px; letter-spacing: 0.1em; }
}
</style>
