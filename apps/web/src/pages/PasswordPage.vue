<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import AppError from '@/components/AppError.vue';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useAction } from '@/lib/use';

const session = useSession();
const router = useRouter();
const currentPassword = ref('');
const newPassword = ref('');
const { busy, error, act } = useAction();
async function submit() {
  if (!(await act(() => api('POST', '/auth/change-password', { currentPassword: currentPassword.value, newPassword: newPassword.value })))) return;
  session.me!.mustChangePassword = false;
  await router.push('/skills');
}
</script>
<template>
  <form class="panel mx-auto mt-[8vh] max-w-sm space-y-5 p-8" @submit.prevent="submit">
    <h1 class="text-xl">Đổi mật khẩu</h1>
    <p v-if="session.me?.mustChangePassword" class="text-soft">Bạn đang dùng mật khẩu tạm. Hãy đặt mật khẩu riêng để tiếp tục.</p>
    <label class="block"><span class="label">Mật khẩu hiện tại</span><input v-model="currentPassword" type="password" class="field" autocomplete="current-password" required /></label>
    <label class="block"><span class="label">Mật khẩu mới (ít nhất 12 ký tự)</span><input v-model="newPassword" type="password" class="field" autocomplete="new-password" minlength="12" required /></label>
    <AppError :error="error" />
    <button class="btn-main w-full" :disabled="busy">Lưu mật khẩu</button>
  </form>
</template>
