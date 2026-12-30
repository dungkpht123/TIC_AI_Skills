<script setup lang="ts">
import { reactive, ref } from 'vue';
import AppError from '@/components/AppError.vue';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';
import LoadState from '@/components/LoadState.vue';
import { api } from '@/lib/api';
import { roles } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useAction, useLoad } from '@/lib/use';

const session = useSession();
const { data, error, loading, reload } = useLoad(async () => {
  const [users, teams] = await Promise.all([api<any[]>('GET', '/users'), api<any[]>('GET', '/teams')]);
  return { users, teams };
});
const editing = ref<any>(null);
const form = reactive({ username: '', fullName: '', temporaryPassword: '', roles: [] as string[], teamId: '', isActive: true });
const teamName = ref('');
const { busy, error: formError, act } = useAction();
function open(user?: any) {
  formError.value = null;
  Object.assign(form, { username: user?.username ?? '', fullName: user?.fullName ?? '', temporaryPassword: '', roles: [...(user?.roles ?? [])], teamId: user?.team?.id ?? '', isActive: user?.isActive ?? true });
  editing.value = user ?? {};
}
async function save() {
  const { username, isActive, temporaryPassword, ...rest } = form;
  const { id } = editing.value;
  const run = () => (id ? api('PATCH', `/users/${id}`, { ...rest, isActive, ...(temporaryPassword && { temporaryPassword }) }) : api('POST', '/users', { ...rest, username, temporaryPassword }));
  if (await act(run)) { editing.value = null; await reload(); }
}
async function addTeam() {
  if (await act(() => api('POST', '/teams', { name: teamName.value }))) { teamName.value = ''; await reload(); }
}
</script>
<template>
  <div class="mb-6 flex flex-wrap items-start justify-between gap-4"><div><h1>Tài khoản</h1><p class="mt-1 text-soft">Tác giả, License Reviewer và Security Reviewer nên là những người khác nhau.</p></div><button class="btn-main" :disabled="!data" @click="open()"><AppIcon name="plus" />Thêm tài khoản</button></div>
  <LoadState :loading="loading" :error="error" :has-data="!!data" @retry="reload">
    <div class="panel overflow-x-auto"><table class="table">
      <thead><tr><th>Tài khoản</th><th>Vai trò</th><th>Nhóm</th><th>Trạng thái</th><th><span class="sr-only">Thao tác</span></th></tr></thead>
      <tbody><tr v-for="user in data!.users" :key="user.id">
        <td><b>{{ user.fullName }}</b><span class="block text-xs text-soft">{{ user.username }}</span></td><td>{{ user.roles.map((role: string) => roles[role]).join(', ') }}</td><td>{{ user.team?.name ?? 'Chưa có' }}</td>
        <td>{{ !user.isActive ? 'Đã khoá' : user.mustChangePassword ? 'Chờ đổi mật khẩu tạm' : 'Hoạt động' }}</td>
        <td><button v-if="user.id !== session.me?.id" class="link" :aria-label="`Sửa ${user.username}`" @click="open(user)">Sửa</button></td>
      </tr></tbody>
    </table></div>
    <form class="panel mt-6 flex max-w-xl flex-wrap items-end gap-3 p-5" @submit.prevent="addTeam"><label class="flex-1"><span class="label">Thêm nhóm (hiện có: {{ data!.teams.map((team) => team.name).join(', ') || 'chưa có' }})</span><input v-model.trim="teamName" class="field" maxlength="100" required /></label><button class="btn" :disabled="busy">Thêm nhóm</button></form>
    <AppError v-if="!editing" class="mt-3 max-w-xl" :error="formError" />
  </LoadState>
  <AppModal v-if="editing" :title="editing.id ? `Sửa ${editing.username}` : 'Thêm tài khoản'" @close="editing = null">
    <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
      <label><span class="label">Tên đăng nhập</span><input v-model="form.username" class="field" pattern="[a-z0-9._\-]{3,50}" :disabled="!!editing.id" required /></label>
      <label><span class="label">Họ tên</span><input v-model="form.fullName" class="field" required /></label>
      <label><span class="label">{{ editing.id ? 'Đặt lại mật khẩu tạm (nếu cần)' : 'Mật khẩu tạm (ít nhất 12 ký tự)' }}</span><input v-model="form.temporaryPassword" type="password" class="field" minlength="12" autocomplete="new-password" :required="!editing.id" /></label>
      <label><span class="label">Nhóm</span><select v-model="form.teamId" class="field"><option value="">Chưa có nhóm</option><option v-for="team in data!.teams" :key="team.id" :value="team.id">{{ team.name }}</option></select></label>
      <fieldset class="sm:col-span-2"><legend class="label">Vai trò</legend><div class="grid gap-2 sm:grid-cols-2"><label v-for="(label, role) in roles" :key="role" class="flex items-center gap-2"><input v-model="form.roles" type="checkbox" :value="role" class="size-4" />{{ label }}</label></div></fieldset>
      <label v-if="editing.id" class="flex items-center gap-2"><input v-model="form.isActive" type="checkbox" class="size-4" />Được đăng nhập</label>
      <AppError class="sm:col-span-2" :error="formError" /><button class="btn-main sm:col-span-2" :disabled="busy">Lưu</button>
    </form>
  </AppModal>
</template>
