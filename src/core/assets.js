import { reactive } from 'vue'
import * as idb from './idb'

// 我的素材：用户自己往素材库里加的东西。
// 只存本机 IndexedDB；图片用 objectURL 展示，音乐用 blob URL 试听。
export const userAssets = reactive({
  items: [],
  ready: false,
})

const urls = new Map() // assetId -> objectURL

export function assetUrl(a) {
  if (!a || !a.file) return ''
  if (a.file instanceof Blob) {
    if (!urls.has(a.id)) urls.set(a.id, URL.createObjectURL(a.file))
    return urls.get(a.id)
  }
  return a.file
}

/** 给检索用的副本：把 Blob 换成可直接塞进 <img>/<audio> 的 URL */
export function assetsWithUrls() {
  return userAssets.items.map((a) => ({ ...a, file: assetUrl(a), isUser: true }))
}

let _ready = null
export const ready = (async () => {
  if (_ready) return _ready
  _ready = (async () => {
    try {
      const saved = await idb.getAllFrom(idb.ASSETS)
      userAssets.items = (saved || []).sort((a, b) => b.createdAt - a.createdAt)
    } catch (e) {
      console.warn('[assets] 读取失败，降级为内存：', e)
    }
  })()
  _ready.then(() => { userAssets.ready = true })
  return _ready
})()

function mkId() {
  return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

/**
 * 添加一件自己的素材。
 * meta: { type: '图片' | '音乐', title, emotionTags, sceneTags }
 */
export async function addAsset(file, meta = {}) {
  const type = file && file.type && file.type.startsWith('audio') ? '音乐' : '图片'
  const item = {
    id: mkId(),
    createdAt: Date.now(),
    type: meta.type || type,
    title: meta.title || file.name || '未命名素材',
    author: '我',
    source: '本机',
    license: '我的素材',
    emotionTags: meta.emotionTags || [],
    sceneTags: meta.sceneTags || [],
    file,
  }
  userAssets.items.unshift(item)
  try { await idb.putIn(idb.ASSETS, item) } catch (e) { console.warn('[assets] 写入失败', e) }
  return item
}

export async function removeAsset(id) {
  const i = userAssets.items.findIndex((a) => a.id === id)
  if (i >= 0) userAssets.items.splice(i, 1)
  if (urls.has(id)) {
    URL.revokeObjectURL(urls.get(id))
    urls.delete(id)
  }
  try { await idb.removeFrom(idb.ASSETS, id) } catch (e) { console.warn('[assets] 删除失败', e) }
}
