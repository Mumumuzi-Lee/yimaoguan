import { reactive } from 'vue'
import * as idb from './idb'

// 心迹：每进一次沉浸页，就是一段情绪的开始与结束。
// 只存在本机 IndexedDB，字段尽量扁，方便以后导出与迁移。
export const journal = reactive({
  sessions: [],
  ready: false,
})

let _ready = null
export const ready = (async () => {
  if (_ready) return _ready
  _ready = (async () => {
    try {
      const saved = await idb.getAllFrom(idb.SESSIONS)
      journal.sessions = (saved || []).sort((a, b) => b.startedAt - a.startedAt)
    } catch (e) {
      console.warn('[journal] 读取失败，降级为内存：', e)
    }
  })()
  _ready.then(() => { journal.ready = true })
  return _ready
})()

function mkId() {
  return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

/**
 * 存一段心迹。
 * rec: { startedAt, endedAt, durationMs, text, tags, music, quote, closing, note, photoThumb, photoTags }
 */
export async function addSession(rec) {
  const item = { id: mkId(), createdAt: Date.now(), ...rec }
  journal.sessions.unshift(item)
  try { await idb.putIn(idb.SESSIONS, item) } catch (e) { console.warn('[journal] 写入失败', e) }
  return item
}

export async function removeSession(id) {
  const i = journal.sessions.findIndex((s) => s.id === id)
  if (i >= 0) journal.sessions.splice(i, 1)
  try { await idb.removeFrom(idb.SESSIONS, id) } catch (e) { console.warn('[journal] 删除失败', e) }
}

export async function clearSessions() {
  journal.sessions = []
  try { await idb.clearStore(idb.SESSIONS) } catch (e) { console.warn('[journal] 清空失败', e) }
}
