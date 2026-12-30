import { createRouter, createWebHistory } from 'vue-router';
import { useSession } from './lib/session';

declare module 'vue-router' { interface RouteMeta { title: string; permission?: string; open?: true; /** The page fills the window and brings its own way back. */ isFull?: true } }

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
  routes: [
    { path: '/', redirect: '/skills' },
    { path: '/dang-nhap', component: () => import('./pages/LoginPage.vue'), meta: { title: 'Đăng nhập', open: true } },
    { path: '/doi-mat-khau', component: () => import('./pages/PasswordPage.vue'), meta: { title: 'Đổi mật khẩu' } },
    { path: '/skills', component: () => import('./pages/CatalogPage.vue'), meta: { title: 'Skills Catalog' } },
    { path: '/skills/moi', component: () => import('./pages/SkillFormPage.vue'), meta: { title: 'Gửi Skill nội bộ', permission: 'skill.author' } },
    { path: '/skills/:id/version-moi', component: () => import('./pages/SkillFormPage.vue'), meta: { title: 'Tạo version mới', permission: 'skill.author' } },
    { path: '/skills/:id/:version/sua', component: () => import('./pages/SkillFormPage.vue'), meta: { title: 'Sửa bản nháp', permission: 'skill.author' } },
    { path: '/skills/:id/:version?', component: () => import('./pages/SkillPage.vue'), meta: { title: 'Chi tiết Skill' } },
    { path: '/nguon', component: () => import('./pages/SourcesPage.vue'), meta: { title: 'Source Registry' } },
    { path: '/import', component: () => import('./pages/ImportsPage.vue'), meta: { title: 'Import Center', permission: 'import.read' } },
    { path: '/duyet', component: () => import('./pages/QueuePage.vue'), meta: { title: 'Review Queue', permission: 'review.read' } },
    { path: '/ai', component: () => import('./pages/AiPage.vue'), meta: { title: 'AI Sources & Models' } },
    { path: '/studio', component: () => import('./pages/StudioPage.vue'), meta: { title: 'Development Studio', permission: 'studio.use' } },
    { path: '/studio/:id', component: () => import('./pages/StudioProjectPage.vue'), meta: { title: 'Dự án', permission: 'studio.use', isFull: true } },
    { path: '/automation', component: () => import('./pages/AutomationPage.vue'), meta: { title: 'Automation Studio', permission: 'automation.use' } },
    { path: '/automation/new', component: () => import('./pages/AutomationNewPage.vue'), meta: { title: 'Tạo quy trình', permission: 'automation.use' } },
    { path: '/automation/:id', component: () => import('./pages/AutomationWorkflowPage.vue'), meta: { title: 'Quy trình', permission: 'automation.use' } },
    { path: '/audit', component: () => import('./pages/AuditPage.vue'), meta: { title: 'Audit Logs', permission: 'audit.read' } },
    { path: '/tai-khoan', component: () => import('./pages/UsersPage.vue'), meta: { title: 'Tài khoản', permission: 'user.manage' } },
    { path: '/:rest(.*)', component: () => import('./pages/MissingPage.vue'), meta: { title: 'Không tìm thấy' } },
  ],
});

router.beforeEach(async (to) => {
  const session = useSession();
  await session.load();
  if (!session.me) return to.meta.open ? true : { path: '/dang-nhap', query: { next: to.fullPath } };
  if (session.me.mustChangePassword && to.path !== '/doi-mat-khau') return '/doi-mat-khau';
  if (to.meta.open || (to.meta.permission && !session.can(to.meta.permission))) return '/skills';
  return true;
});
router.afterEach((to) => { document.title = `${to.meta.title} | TIC AI Skills Library`; });
