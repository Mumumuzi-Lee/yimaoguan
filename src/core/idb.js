// 原生 IndexedDB 极简封装——不引任何依赖
// 数据库：yimaoguan_v1
// 对象库：memories（keyPath: id）
// 每条 record 里可直接嵌 photo Blob

const DB_NAME = 'yimaoguan_v1'
const DB_VERSION = 1
const STORE = 'memories'

let _dbPromise = null

export function openDB() {
  if (_dbPromise) return _dbPromise
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return _dbPromise
}

function tx(mode = 'readwrite') {
  return openDB().then((db) => db.transaction(STORE, mode).objectStore(STORE))
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function getAll() {
  const store = await tx('readonly')
  return reqToPromise(store.getAll())
}

export async function get(id) {
  const store = await tx('readonly')
  return reqToPromise(store.get(id))
}

export async function put(rec) {
  const store = await tx('readwrite')
  return reqToPromise(store.put(rec))
}

export async function remove(id) {
  const store = await tx('readwrite')
  return reqToPromise(store.delete(id))
}

export async function clear() {
  const store = await tx('readwrite')
  return reqToPromise(store.clear())
}
