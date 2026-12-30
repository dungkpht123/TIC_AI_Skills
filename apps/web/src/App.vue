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

type Item = readonly [to: string, label: string, icon: InstanceType<typeof AppIcon>['$props']['name'], permission?: string];
const menu: [string, Item[]][] = [
  ['Kiểm định', [['/skills', 'Skills Catalog', 'library'], ['/nguon', 'Source Registry', 'source'], ['/import', 'Import Center', 'download', 'import.read'], ['/duyet', 'Review Queue', 'review', 'review.read']]],
  ['Làm việc với AI', [['/studio', 'Development Studio', 'code', 'studio.use'], ['/automation', 'Automation Studio', 'bolt', 'automation.use'], ['/ai', 'AI Sources', 'model']]],
  ['Quản trị', [['/audit', 'Audit Logs', 'audit', 'audit.read'], ['/tai-khoan', 'Tài khoản', 'users', 'user.manage']]],
];
const groups = computed(() => menu.map(([name, items]) => ({ name, items: items.filter(([, , , permission]) => !permission || session.can(permission)) })).filter(({ items }) => items.length));
const hasMenu = computed(() => session.me && !session.me.mustChangePassword && !route.meta.isFull);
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
      <aside class="border-line bg-side lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-r" :class="isOpen ? 'block border-b' : 'hidden'">
        <div class="hidden items-center gap-3 p-5 lg:flex"><img src="/favicon.svg" alt="" class="size-10" /><div><b class="block text-lg leading-tight">TIC AI</b><span class="text-xs text-soft">Skills Library</span></div></div>
        <nav class="flex-1 space-y-5 overflow-y-auto p-3" aria-label="Chính">
          <div v-for="group in groups" :key="group.name" role="group" :aria-label="group.name">
            <p class="px-3 pb-1 text-xs text-soft" aria-hidden="true">{{ group.name }}</p>
            <RouterLink v-for="[to, label, icon] in group.items" :key="to" :to="to" class="flex items-center gap-3 rounded-md px-3 py-2 text-soft hover:text-ink" active-class="bg-chosen font-medium !text-ink [&>svg]:text-brand"><AppIcon :name="icon" />{{ label }}</RouterLink>
          </div>
        </nav>
        <div class="border-t border-line p-4">
          <b class="block">{{ session.me!.fullName }}</b>
          <span class="block text-xs text-soft">{{ session.me!.roles.map((role) => roles[role]).join(', ') }}</span>
          <div class="mt-3 flex gap-4"><RouterLink class="link" to="/doi-mat-khau">Đổi mật khẩu</RouterLink><button class="link" @click="logout">Đăng xuất</button></div>
        </div>
      </aside>
    </template>
    <main class="min-w-0" :class="(!route.meta.isFull || isBroken) && 'p-4 lg:p-8'">
      <p v-if="isBroken" role="alert" class="panel p-8 text-center">Trang gặp lỗi hiển thị. <button class="link" @click="reload">Tải lại</button></p>
      <RouterView v-else :key="route.path" />
    </main>
  </div>
</template>
