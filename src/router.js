import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import LibraryView from './views/LibraryView.vue'
import ImmerseView from './views/ImmerseView.vue'
import JournalView from './views/JournalView.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: HomeView, meta: { theme: 'paper' } },
    // 旧的「书架」入口已并入心迹，保留跳转避免旧链接失效
    { path: '/shelf', redirect: '/journal' },
    { path: '/journal', component: JournalView, meta: { theme: 'paper' } },
    { path: '/library', component: LibraryView, meta: { theme: 'paper' } },
    { path: '/immerse', component: ImmerseView, meta: { theme: 'night' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
