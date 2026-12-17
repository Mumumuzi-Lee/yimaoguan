import { reactive } from 'vue'
import * as idb from './idb'
import { SEED_MEMORIES } from '../data/memories'

const LEGACY_KEY = 'yimaoguan_memories_v1'

export const store = reactive({
  memories: [],
  lastResult: null,
  ready: false,     // IndexedDB 初始化完成后置 true
})

// ── 初始化：IndexedDB → localStorage 迁移 → 种子数据 ──
let _readyPromise = null
export const ready = (async () => {
  if (_readyPromise) return _readyPromise
  _readyPromise = (async () => {
    try {
      const saved = await idb.getAll()
      if (saved && saved.length) {
        store.memories = saved
        return
      }
      // 没有 IndexedDB 数据 → 尝试迁移 localStorage 旧数据
      const raw = localStorage.getItem(LEGACY_KEY)
      if (raw) {
        const migrated = JSON.parse(raw)
        store.memories = migrated
        for (const m of migrated) await idb.put(m)
        localStorage.removeItem(LEGACY_KEY)
        localStorage.removeItem(LEGACY_KEY + '_backup') // 历史误写，清掉
        return
      }
      // 全新设备 → 注入种子
      const seeds = SEED_MEMORIES()
      store.memories = seeds
      for (const m of seeds) await idb.put(m)
    } catch (e) {
      console.warn('[store] IndexedDB 初始化失败，降级到内存：', e)
      // IndexedDB 不可用时（隐私模式 / 旧浏览器）仍能跑，只是刷新丢数据
      const raw = localStorage.getItem(LEGACY_KEY)
      store.memories = raw ? JSON.parse(raw) : SEED_MEMORIES()
    }
  })()
  _readyPromise.then(() => { store.ready = true })
  return _readyPromise
})()

// ── 写操作：先改 reactive（UI 立刻更新），再异步落盘 ──

function mkId() {
  return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

export async function addMemory(m) {
  const rec = { id: mkId(), createdAt: Date.now(), ...m }
  store.memories.unshift(rec)
  try { await idb.put(rec) } catch (e) { console.warn('[store] addMemory 落盘失败', e) }
  return rec
}

export async function updateMemory(id, patch) {
  const idx = store.memories.findIndex((m) => m.id === id)
  if (idx < 0) return
  store.memories[idx] = { ...store.memories[idx], ...patch }
  try { await idb.put(store.memories[idx]) } catch (e) { console.warn('[store] updateMemory 落盘失败', e) }
}

export async function removeMemory(id) {
  const i = store.memories.findIndex((m) => m.id === id)
  if (i >= 0) store.memories.splice(i, 1)
  try { await idb.remove(id) } catch (e) { console.warn('[store] removeMemory 落盘失败', e) }
}

/** 给回忆加/换/删照片。photo 可以是 Blob / File；传 null 表示删除。 */
export async function setPhoto(id, photo) {
  const idx = store.memories.findIndex((m) => m.id === id)
  if (idx < 0) return
  const current = store.memories[idx]
  if (photo) {
    store.memories[idx] = { ...current, photo }
  } else {
    const { photo: _omit, ...rest } = current
    store.memories[idx] = rest
  }
  try { await idb.put(store.memories[idx]) } catch (e) { console.warn('[store] setPhoto 落盘失败', e) }
}

// ── 备份 / 还原 ──

/** Blob → base64 data URL */
export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

/** base64 data URL → Blob */
export function dataURLToBlob(url) {
  const [meta, b64] = url.split(',')
  const mime = meta.match(/:(.*?);/)?.[1] || 'application/octet-stream'
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return new Blob([arr], { type: mime })
}

export async function exportBackup() {
  const payload = {
    version: 1,
    exportedAt: Date.now(),
    memories: [],
  }
  for (const m of store.memories) {
    const { photo, ...rest } = m
    const rec = { ...rest }
    if (photo) {
      try {
        rec.photoDataURL = await blobToDataURL(photo)
      } catch {}
    }
    payload.memories.push(rec)
  }
  return JSON.stringify(payload, null, 2)
}

export async function importBackup(json) {
  let data
  try { data = JSON.parse(json) } catch (e) { throw new Error('文件格式无效') }
  if (!Array.isArray(data.memories)) throw new Error('文件内容无效')

  // 清空旧数据
  try { await idb.clear() } catch {}
  store.memories = []

  for (const raw of data.memories) {
    const { photoDataURL, ...rest } = raw
    const rec = { ...rest }
    if (photoDataURL) {
      try { rec.photo = dataURLToBlob(photoDataURL) } catch {}
    }
    store.memories.push(rec)
    try { await idb.put(rec) } catch {}
  }
  return store.memories.length
}
