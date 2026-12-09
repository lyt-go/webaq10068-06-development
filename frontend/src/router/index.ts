import { createRouter, createWebHistory } from 'vue-router'

// 视图按路由懒加载：概览页与各业务工作台各自独立成块。
const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'overview',
      component: () => import('@/views/Overview.vue'),
    },
    {
      path: '/:moduleKey',
      name: 'module',
      component: () => import('@/views/WorkbenchView.vue'),
      props: true,
    },
  ],
})

export default router
