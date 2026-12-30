<script setup lang="ts">
import { computed, onErrorCaptured, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppIcon from './components/AppIcon.vue';
import { api } from './lib/api';
import { roles } from './lib/labels';
import { useSession } from './lib/session';

const session = useSession();
const route = useRoute();
const router = useRouter();
const isOpen = ref(false);
const isBroken = ref(false);
watch(() => route.fullPath, () => { isOpen.value = false; isBroken.value = false; });
onErrorCaptured((error) => { console.error(error); isBroken.value = true; return false; });
// The first page could not load because the server did not answer.
const isUnreachable = ref(false);
router.onError(() => { isUnreachable.value = true; });

const items = computed(() => ([
  ['/skills', 'Skills Catalog', 'library'], ['/nguon', 'Source Registry', 'source'], ['/import', 'Import Center', 'download', 'import.read'], ['/duyet', 'Review Queue', 'review', 'review.read'],
  ['/studio', 'Development Studio', 'code', 'studio.use'], ['/automation', 'Automation Studio', 'bolt', 'automation.use'], ['/ai', 'AI Sources', 'model'], ['/audit', 'Audit Logs', 'audit', 'audit.read'], ['/tai-khoan', 'Tài khoản', 'users', 'user.manage'],
] as const).filter(([, , , permission]) => !permission || session.can(permission)));
const hasMenu = computed(() => session.me && !session.me.mustChangePassword);
const reload = () => location.reload();
async function logout() {
  await api('POST', '/auth/logout').catch(() => {});
  location.assign('/dang-nhap');
}
</script>
<template>
  <main v-if="isUnreachable" class="grid min-h-screen place-items-center"><div class="panel space-y-4 p-8 text-center"><p>Không kết nối được máy chủ.</p><button class="btn" @click="reload">Thử lại</button></div></main>
  <div v-else class="min-h-screen" :class="hasMenu && 'lg:grid lg:grid-cols-[15rem_1fr]'">
    <template v-if="hasMenu">
      <header class="flex items-center justify-between border-b border-line p-4 lg:hidden"><b>TIC AI Skills Library</b><button class="btn px-3 py-1" :aria-expanded="isOpen" @click="isOpen = !isOpen">Menu</button></header>
      <aside class="border-line bg-[#0c0f22] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r" :class="isOpen ? 'block border-b' : 'hidden'">
        <div class="hidden items-center gap-3 p-5 lg:flex"><img src="/favicon.svg" alt="" class="size-10" /><div><b class="block text-lg leading-tight">TIC AI</b><span class="text-xs text-soft">Skills Library</span></div></div>
        <nav class="flex-1 space-y-1 p-3" aria-label="Chính">
          <RouterLink v-for="[to, label, icon] in items" :key="to" :to="to" class="flex items-center gap-3 rounded-lg px-4 py-2.5 text-soft hover:bg-raised hover:text-ink" active-class="bg-linear-to-r from-[#2b2f63] to-[#262c55] !text-ink"><AppIcon :name="icon" />{{ label }}</RouterLink>
        </nav>
        <div class="border-t border-line p-4">
          <b class="block">{{ session.me!.fullName }}</b>
          <span class="block text-xs text-soft">{{ session.me!.roles.map((role) => roles[role]).join(', ') }}</span>
          <div class="mt-3 flex gap-4"><RouterLink class="link" to="/doi-mat-khau">Đổi mật khẩu</RouterLink><button class="link" @click="logout">Đăng xuất</button></div>
        </div>
      </aside>
    </template>
    <main class="min-w-0 p-4 lg:p-8">
      <p v-if="isBroken" role="alert" class="panel p-8 text-center">Trang gặp lỗi hiển thị. <button class="link" @click="reload">Tải lại</button></p>
      <RouterView v-else :key="route.path" />
    </main>
  </div>
</template>
