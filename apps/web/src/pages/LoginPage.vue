<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppError from '@/components/AppError.vue';
import { useSession } from '@/lib/session';
import { useAction } from '@/lib/use';

const session = useSession();
const router = useRouter();
const route = useRoute();
const username = ref('');
const password = ref('');
const { busy, error, act } = useAction();
async function submit() {
  if (!(await act(() => session.login(username.value, password.value)))) return;
  const next = String(route.query.next ?? '');
  // Only addresses of this app: "//host" would lead somewhere else.
  await router.push(/^\/(?![/\\])/.test(next) ? next : '/skills');
}
</script>
<template>
  <form class="panel mx-auto mt-[12vh] max-w-sm space-y-5 p-8" @submit.prevent="submit">
    <div class="flex items-center gap-3"><img src="/favicon.svg" alt="" class="size-10" /><div><h1 class="text-xl">TIC AI Skills Library</h1><p class="text-soft">Đăng nhập để tiếp tục</p></div></div>
    <label class="block"><span class="label">Tên đăng nhập</span><input v-model="username" class="field" autocomplete="username" required autofocus /></label>
    <label class="block"><span class="label">Mật khẩu</span><input v-model="password" type="password" class="field" autocomplete="current-password" required /></label>
    <AppError :error="error" />
    <button class="btn-main w-full" :disabled="busy">Đăng nhập</button>
  </form>
</template>
