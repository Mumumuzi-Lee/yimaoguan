import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router'
import './styles/vars.css'
import './styles/base.css'
import { ready } from './core/store'

// 立刻 mount，Suspense 已启用。IndexedDB 异步填数据期间书架暂时为空，
// 填完后 reactive 自动触发重渲染。
createApp(App).use(router).mount('#app')

// 后台预热 IndexedDB；UI 不受阻。出错时 store.js 内部已降级。
ready.catch((e) => console.warn('[store] ready failed', e))

// 注册 Service Worker：让浏览器把站点当作「可安装的 App」（仅生产环境、不做缓存）
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[sw] 注册失败', e))
  })
}
