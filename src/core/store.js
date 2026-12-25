import { reactive } from 'vue'
import * as idb from './idb'
import { journal } from './journal'

const LEGACY_KEY = 'yimaoguan_memories_v1'
const LAST_BACKUP_KEY = 'yimaoguan_last_backup_at'
// 旧版本内置过的示例回忆 id，加载时清掉（新设备本来就没有）
const LEGACY_SEED_IDS = new Set(['seed-1', 'seed-2', 'seed-3'])

export const store = reactive({
  memories: [],
  lastResult: null,
  ready: false,       // IndexedDB 初始化完成后置 true
  lastBackupAt: 0,    // 上次导出备份的时间戳（0 = 从未备份）
})

try {
  store.lastBackupAt = Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0
} catch {}

// ── 初始化：IndexedDB → 清理旧版示例 → localStorage 迁移 → 空状态 ──
let _readyPromise = null
export const ready = (async () => {
  if (_readyPromise) return _readyPromise
  _readyPromise = (async () => {
    try {
      const saved = await idb.getAll()
      // 早期版本给全新设备塞过 3 条示例回忆（seed-1..3）。这里做一次性清理，
      // 否则老设备会一直带着不属于自己的数据，与"只存你写下的"矛盾。
      const legacy = (saved || []).filter((m) => LEGACY_SEED_IDS.has(m.id))
      if (legacy.length) {
        for (const m of legacy) {
          try { await idb.remove(m.id) } catch {}
        }
        store.memories = (saved || []).filter((m) => !LEGACY_SEED_IDS.has(m.id))
        return
      }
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
      // 全新设备 → 保持空心迹，由用户写下第一条（不放任何示例回忆）
      store.memories = []
    } catch (e) {
      console.warn('[store] IndexedDB 初始化失败，降级到内存：', e)
      // IndexedDB 不可用时（隐私模式 / 旧浏览器）仍能跑，只是刷新丢数据
      const raw = localStorage.getItem(LEGACY_KEY)
      store.memories = raw ? JSON.parse(raw) : []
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

/**
 * 生成缩略图：长边 720 的 JPEG。
 * 列表卡片只需要小图，避免每次刷新都解码几 MB 的原图。
 * 失败（旧浏览器 / 无 canvas）返回 null，调用方回退到原图。
 */
export async function makeThumb(blob) {
  try {
    if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return null
    const bmp = await createImageBitmap(blob)
    const scale = Math.min(1, 720 / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * scale))
    const h = Math.max(1, Math.round(bmp.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d').drawImage(bmp, 0, 0, w, h)
    if (bmp.close) bmp.close()
    const thumb = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.72))
    return thumb || null
  } catch (e) {
    console.warn('[store] 缩略图生成失败，改用原图', e)
    return null
  }
}

/** 给回忆加/换/删照片。photo 可以是 Blob / File；传 null 表示删除。 */
/** 取一条回忆的照片数组（兼容旧的单张 photo 字段） */
export function photosOfMemory(m) {
  if (!m) return []
  if (Array.isArray(m.photos) && m.photos.length) return m.photos
  return m.photo ? [m.photo] : []
}

/** 卡片用的小图：优先第一张缩略图，其次旧 photoThumb，最后原图 */
export function thumbOfMemory(m) {
  if (!m) return null
  if (Array.isArray(m.photoThumbs) && m.photoThumbs[0]) return m.photoThumbs[0]
  if (m.photoThumb) return m.photoThumb
  return photosOfMemory(m)[0] || null
}

/** 重设一条回忆的全部照片（传空数组 = 清空）。逐张生成缩略图。 */
export async function setPhotos(id, files) {
  const idx = store.memories.findIndex((m) => m.id === id)
  if (idx < 0) return
  const current = store.memories[idx]
  const list = (files || []).filter(Boolean)
  const thumbs = []
  for (const f of list) {
    const t = await makeThumb(f)
    if (t) thumbs.push(t)
  }
  const { photo: _p, photoThumb: _t, photos: _ps, photoThumbs: _ts, ...rest } = current
  const next = { ...rest }
  if (list.length) {
    next.photos = list
    if (thumbs.length) next.photoThumbs = thumbs
  }
  store.memories[idx] = next
  try { await idb.put(next) } catch (e) { console.warn('[store] setPhotos 落盘失败', e) }
}

/** 兼容旧接口：单张照片。传 null 表示删除。 */
export async function setPhoto(id, photo) {
  return setPhotos(id, photo ? [photo] : [])
}

// ── 心迹（自动归档的一次停留）的编辑与照片 ──
// 心迹与回忆分表存储，但页面已合并：这里提供同样的编辑能力，写回 SESSIONS 表。

export function photosOfSession(s) {
  if (!s) return []
  if (Array.isArray(s.photos) && s.photos.length) return s.photos
  return []
}

/** 卡片用图：优先用户补的缩略图，其次自动归档那张，最后原图 */
export function thumbOfSession(s) {
  if (!s) return null
  if (Array.isArray(s.photoThumbs) && s.photoThumbs[0]) return s.photoThumbs[0]
  if (s.photoThumb) return s.photoThumb
  return photosOfSession(s)[0] || null
}

export async function updateSessionRec(id, patch) {
  const i = journal.sessions.findIndex((s) => s.id === id)
  if (i < 0) return
  journal.sessions[i] = { ...journal.sessions[i], ...patch }
  try { await idb.putIn(idb.SESSIONS, journal.sessions[i]) } catch (e) { console.warn('[store] updateSessionRec 落盘失败', e) }
}

/** 重设一段心迹的照片（传空数组 = 清空）。自动归档那张缩略图保留不动。 */
export async function setSessionPhotos(id, files) {
  const i = journal.sessions.findIndex((s) => s.id === id)
  if (i < 0) return
  const current = journal.sessions[i]
  const list = (files || []).filter(Boolean)
  const thumbs = []
  for (const f of list) {
    const t = await makeThumb(f)
    if (t) thumbs.push(t)
  }
  const { photos: _ps, photoThumbs: _ts, ...rest } = current
  const next = { ...rest }
  if (list.length) {
    next.photos = list
    if (thumbs.length) next.photoThumbs = thumbs
  }
  journal.sessions[i] = next
  try { await idb.putIn(idb.SESSIONS, next) } catch (e) { console.warn('[store] setSessionPhotos 落盘失败', e) }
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
    version: 2,
    exportedAt: Date.now(),
    memories: [],
    sessions: [],
  }
  for (const m of store.memories) {
    // 缩略图不入备份：它随时可由原图重新生成，带上只是白占体积
    const list = photosOfMemory(m)
    const { photo, photoThumb, photos, photoThumbs, ...rest } = m
    const rec = { ...rest }
    if (list.length === 1) {
      try { rec.photoDataURL = await blobToDataURL(list[0]) } catch {}
    } else if (list.length > 1) {
      try { rec.photoDataURLs = await Promise.all(list.map(blobToDataURL)) } catch {}
    }
    payload.memories.push(rec)
  }
  // 心迹：缩略图要留（原图不在心迹里），转成 dataURL 一起带走
  for (const s of journal.sessions) {
    const { photoThumb, photos, photoThumbs, ...rest } = s
    const rec = { ...rest }
    if (photoThumb) {
      try {
        rec.photoThumbDataURL = await blobToDataURL(photoThumb)
      } catch {}
    }
    if (Array.isArray(photos) && photos.length) {
      try {
        rec.photoDataURLs = await Promise.all(photos.map(blobToDataURL))
      } catch {}
    }
    payload.sessions.push(rec)
  }
  return JSON.stringify(payload, null, 2)
}

/** 记录「上次备份时间」——只落 localStorage，不涉及回忆数据本身 */
export function markBackupAt(ts = Date.now()) {
  store.lastBackupAt = ts
  try { localStorage.setItem(LAST_BACKUP_KEY, String(ts)) } catch {}
}

export async function importBackup(json) {
  let data
  try { data = JSON.parse(json) } catch (e) { throw new Error('文件格式无效') }
  if (!Array.isArray(data.memories)) throw new Error('文件内容无效')

  // 清空旧数据
  try { await idb.clear() } catch {}
  store.memories = []

  for (const raw of data.memories) {
    const { photoDataURL, photoDataURLs, photoThumb, photoThumbs, ...rest } = raw
    const rec = { ...rest }
    let list = []
    if (Array.isArray(photoDataURLs) && photoDataURLs.length) {
      list = photoDataURLs.map((u) => { try { return dataURLToBlob(u) } catch { return null } }).filter(Boolean)
    } else if (photoDataURL) {
      try { list = [dataURLToBlob(photoDataURL)] } catch {}
    }
    if (list.length) {
      rec.photos = list
      const thumbs = []
      for (const b of list) {
        const t = await makeThumb(b)
        if (t) thumbs.push(t)
      }
      if (thumbs.length) rec.photoThumbs = thumbs
    }
    store.memories.push(rec)
    try { await idb.put(rec) } catch {}
  }

  // 心迹：v1 备份没有 sessions 字段，按空处理
  try { await idb.clearStore(idb.SESSIONS) } catch {}
  journal.sessions = []
  for (const raw of data.sessions || []) {
    const { photoThumbDataURL, photoDataURLs, photoThumb, photoThumbs, ...rest } = raw
    const rec = { ...rest }
    if (photoThumbDataURL) {
      try { rec.photoThumb = dataURLToBlob(photoThumbDataURL) } catch {}
    }
    if (Array.isArray(photoDataURLs) && photoDataURLs.length) {
      const list = photoDataURLs
        .map((u) => { try { return dataURLToBlob(u) } catch { return null } })
        .filter(Boolean)
      if (list.length) {
        rec.photos = list
        const thumbs = []
        for (const b of list) {
          const t = await makeThumb(b)
          if (t) thumbs.push(t)
        }
        if (thumbs.length) rec.photoThumbs = thumbs
      }
    }
    journal.sessions.push(rec)
    try { await idb.putIn(idb.SESSIONS, rec) } catch {}
  }
  journal.sessions.sort((a, b) => b.startedAt - a.startedAt)

  return store.memories.length
}
