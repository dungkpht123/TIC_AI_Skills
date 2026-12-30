import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import { whenSignedOut } from './lib/api';
import { useSession } from './lib/session';
import { router } from './router';
import './style.css';

const app = createApp(App).use(createPinia());
whenSignedOut(() => {
  const session = useSession();
  if (!session.me) return;
  session.me = null;
  void router.push({ path: '/dang-nhap', query: { next: router.currentRoute.value.fullPath } });
});
app.use(router).mount('#app');
