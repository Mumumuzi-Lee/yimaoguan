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
