import { createRouter, createWebHistory } from 'vue-router'
import { showConfirmDialog } from 'vant'
import { useAuthStore } from '../stores/auth'
import { activeUploadCount } from '../lib/uploadState'

// 路由组件统一在这里声明：既给路由使用，也供空闲时预取，
// 避免点击导航后还要等对应页面的 JS 下载解析（表现为「先卡住一下」）。
const LoginView = () => import('../views/LoginView.vue')
const HomeView = () => import('../views/HomeView.vue')
const EditorView = () => import('../views/EditorView.vue')
const AttachmentsView = () => import('../views/AttachmentsView.vue')
const DraftsView = () => import('../views/DraftsView.vue')
const TaxonomyView = () => import('../views/TaxonomyView.vue')
const MomentsView = () => import('../views/MomentsView.vue')
const CommentsView = () => import('../views/CommentsView.vue')
const SettingsView = () => import('../views/SettingsView.vue')

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: { title: '首页' },
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { title: '登录', public: true },
    },
    {
      path: '/editor',
      name: 'editor',
      component: EditorView,
      meta: { title: '写作' },
    },
    {
      path: '/drafts',
      name: 'drafts',
      component: DraftsView,
      meta: { title: '文章' },
    },
    {
      path: '/attachments',
      name: 'attachments',
      component: AttachmentsView,
      meta: { title: '附件库' },
    },
    {
      path: '/taxonomy',
      name: 'taxonomy',
      component: TaxonomyView,
      meta: { title: '分类与标签' },
    },
    {
      path: '/moments',
      name: 'moments',
      component: MomentsView,
      meta: { title: '瞬间' },
    },
    {
      path: '/comments',
      name: 'comments',
      component: CommentsView,
      meta: { title: '评论' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsView,
      meta: { title: '设置' },
    },
    // 旧地址保持可用。
    { path: '/:pathMatch(.*)*', redirect: { name: 'home' } },
  ],
})

const PREFETCH_QUEUE = [DraftsView, MomentsView, CommentsView, AttachmentsView, TaxonomyView, SettingsView, EditorView]
let prefetching = false

/** 登录后按空闲时间逐个预取页面 chunk，只在第一次导航后执行一次。 */
function prefetchViews(): void {
  if (prefetching) return
  prefetching = true
  // 省流量模式或 2G 网络下不预取，避免移动端白白浪费流量。
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? '')) return
  const queue = [...PREFETCH_QUEUE]
  const schedule = (task: () => void) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(task, { timeout: 2500 })
    else window.setTimeout(task, 400)
  }
  const step = (): void => {
    const next = queue.shift()
    if (!next) return
    void next()
      .catch(() => undefined)
      .finally(() => schedule(step))
  }
  schedule(step)
}

router.beforeEach(async (to, from) => {
  // 上传过程中切换页面会让组件卸载、上传可能失败，先让用户确认。
  if (from.name && to.name !== from.name && activeUploadCount.value > 0) {
    try {
      await showConfirmDialog({
        title: '附件正在上传',
        message: '当前仍有附件正在上传，离开页面后将看不到上传进度，也可能导致上传失败。确定要离开吗？',
        confirmButtonText: '仍要离开',
        cancelButtonText: '继续上传',
        confirmButtonColor: '#dc2626',
      })
    } catch {
      return false
    }
  }
  const auth = useAuthStore()
  // 刷新后先从 IndexedDB 恢复会话，避免每次进入都要求重新输入密码。
  if (!auth.loggedIn) await auth.restore()
  if (to.meta.public) {
    return auth.loggedIn ? { name: 'home' } : true
  }
  if (!auth.loggedIn) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  return true
})

router.afterEach((route) => {
  document.title = `${String(route.meta.title ?? '写作')} · HaloQuill`
  if (route.name !== 'login') prefetchViews()
})

export default router
