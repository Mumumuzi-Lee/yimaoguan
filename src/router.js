import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from './views/HomeView.vue'
import ShelfView from './views/ShelfView.vue'
import LibraryView from './views/LibraryView.vue'
import ImmerseView from './views/ImmerseView.vue'
import JournalView from './views/JournalView.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: HomeView, meta: { theme: 'paper' } },
    { path: '/shelf', component: ShelfView, meta: { theme: 'paper' } },
    { path: '/journal', component: JournalView, meta: { theme: 'paper' } },
    { path: '/library', component: LibraryView, meta: { theme: 'paper' } },
    { path: '/immerse', component: ImmerseView, meta: { theme: 'night' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
