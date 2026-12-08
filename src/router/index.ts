import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/editor' },
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
      meta: { title: '登录', public: true },
    },
    {
      path: '/editor',
      name: 'editor',
      component: () => import('../views/EditorView.vue'),
      meta: { title: '编辑' },
    },
    {
      path: '/attachments',
      name: 'attachments',
      component: () => import('../views/AttachmentsView.vue'),
      meta: { title: '附件库' },
    },
    {
      path: '/drafts',
      name: 'drafts',
      component: () => import('../views/DraftsView.vue'),
      meta: { title: '草稿箱' },
    },
    {
      path: '/taxonomy',
      name: 'taxonomy',
      component: () => import('../views/TaxonomyView.vue'),
      meta: { title: '分类与标签' },
    },
    {
      path: '/moments',
      name: 'moments',
      component: () => import('../views/MomentsView.vue'),
      meta: { title: '瞬间' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('../views/SettingsView.vue'),
      meta: { title: '设置' },
    },
    { path: '/:pathMatch(.*)*', redirect: '/editor' },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  // 刷新后先从 IndexedDB 恢复会话，避免每次进入都要求重新输入密码。
  if (!auth.loggedIn) await auth.restore()
  if (to.meta.public) {
    return auth.loggedIn ? { name: 'editor' } : true
  }
  if (!auth.loggedIn) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  return true
})

router.afterEach((route) => {
  document.title = `${String(route.meta.title ?? '写作')} · Halo Lite Writer`
})

export default router
