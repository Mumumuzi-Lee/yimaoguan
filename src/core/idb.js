// 原生 IndexedDB 极简封装——不引任何依赖
// 数据库：yimaoguan_v1
// 对象库：memories（keyPath: id）、sessions（心迹，keyPath: id）、assets（我的素材，keyPath: id）
// 回忆 / 心迹记录里可直接嵌 Blob

const DB_NAME = 'yimaoguan_v1'
const DB_VERSION = 2
const STORE = 'memories'
const SESSIONS = 'sessions'
const ASSETS = 'assets'

let _dbPromise = null

export function openDB() {
  if (_dbPromise) return _dbPromise
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(SESSIONS)) db.createObjectStore(SESSIONS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(ASSETS)) db.createObjectStore(ASSETS, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return _dbPromise
}

function tx(name, mode = 'readwrite') {
  return openDB().then((db) => db.transaction(name, mode).objectStore(name))
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// ── 通用（按对象库名） ──
export async function getAllFrom(name) {
  const store = await tx(name, 'readonly')
  return reqToPromise(store.getAll())
}

export async function putIn(name, rec) {
  const store = await tx(name, 'readwrite')
  return reqToPromise(store.put(rec))
}

export async function removeFrom(name, id) {
  const store = await tx(name, 'readwrite')
  return reqToPromise(store.delete(id))
}

export async function clearStore(name) {
  const store = await tx(name, 'readwrite')
  return reqToPromise(store.clear())
}

// ── 回忆（沿用旧接口） ──
export async function getAll() {
  return getAllFrom(STORE)
}

export async function get(id) {
  const store = await tx(STORE, 'readonly')
  return reqToPromise(store.get(id))
}

export async function put(rec) {
  return putIn(STORE, rec)
}

export async function remove(id) {
  return removeFrom(STORE, id)
}

export async function clear() {
  return clearStore(STORE)
}

export { STORE, SESSIONS, ASSETS }
