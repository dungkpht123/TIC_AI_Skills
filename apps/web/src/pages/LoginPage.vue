<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppError from '@/components/AppError.vue';
import { gates } from '@/lib/labels';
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
  <div class="mx-auto mt-[10vh] grid max-w-4xl items-center gap-x-20 gap-y-10 md:grid-cols-[1fr_22rem]">
  <section class="max-md:hidden">
    <img src="/favicon.svg" alt="" class="size-12" />
    <p class="mt-6 max-w-[22ch] text-3xl leading-snug font-semibold tracking-tight">Sáu trạm kiểm định trước khi một Skill được phát hành.</p>
    <ol class="line mt-8"><li v-for="(name, key) in gates" :key="key" data-lamp="ok">{{ name }}</li></ol>
  </section>
  <form class="panel space-y-5 p-8" @submit.prevent="submit">
    <div><h1 class="text-xl">TIC AI Skills Library</h1><p class="mt-1 text-soft">Đăng nhập để tiếp tục</p></div>
    <label class="block"><span class="label">Tên đăng nhập</span><input v-model="username" class="field" autocomplete="username" required autofocus /></label>
    <label class="block"><span class="label">Mật khẩu</span><input v-model="password" type="password" class="field" autocomplete="current-password" required /></label>
    <AppError :error="error" />
    <button class="btn-main w-full" :disabled="busy">Đăng nhập</button>
  </form>
  </div>
</template>
