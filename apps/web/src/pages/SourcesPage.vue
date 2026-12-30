<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import AppBadge from '@/components/AppBadge.vue';
import AppError from '@/components/AppError.vue';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';
import AppPager from '@/components/AppPager.vue';
import LoadState from '@/components/LoadState.vue';
import { api, query } from '@/lib/api';
import { sourceType, time, trustClass, verification } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useAction, useDebounced, useLoad } from '@/lib/use';

const session = useSession();
const size = 20;
const text = ref('');
const search = useDebounced(() => text.value);
const type = ref('');
const page = ref(1);
watch([search, type], () => { page.value = 1; }, { flush: 'sync' });
const { data, error, loading, reload } = useLoad(() => api('GET', `/sources?${query({ page: page.value, pageSize: size, search: search.value, sourceType: type.value })}`), [page, search, type]);

const empty = { sourceType: 'github', name: '', canonicalUrl: '', owner: '', repository: '', defaultRef: '', trustClass: 'community', notes: '', enabled: true };
const form = reactive({ ...empty });
const editing = ref<any>(null);
const { busy, error: formError, act } = useAction();
function open(source?: any) {
  formError.value = null;
  Object.assign(form, empty);
  for (const key of Object.keys(empty) as (keyof typeof empty)[]) if (source) Object.assign(form, { [key]: source[key] ?? '' });
  editing.value = source ?? {};
}
async function save() {
  const { enabled, canonicalUrl, owner, repository, ...rest } = form;
  const { id } = editing.value;
  if (await act(() => (id ? api('PATCH', `/sources/${id}`, { ...rest, enabled }) : api('POST', '/sources', { ...rest, canonicalUrl, owner, repository })))) { editing.value = null; await reload(); }
}
async function verify(status: string) {
  if (await act(() => api('POST', `/sources/${editing.value.id}/verify`, { status }))) { editing.value = null; await reload(); }
}
</script>
<template>
  <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div><h1>Source Registry</h1><p class="mt-1 text-soft">Nguồn chỉ để khám phá. Chính thức hay phổ biến không có nghĩa là đã được duyệt.</p></div>
    <button v-if="session.can('source.manage')" class="btn-main" @click="open()"><AppIcon name="plus" />Thêm nguồn</button>
  </div>
  <div class="mb-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
    <input v-model="text" type="search" class="field" placeholder="Tìm theo tên, URL, ghi chú…" aria-label="Tìm nguồn" />
    <select v-model="type" class="field" aria-label="Loại nguồn"><option value="">Mọi loại nguồn</option><option v-for="([label], value) in sourceType" :key="value" :value="value">{{ label }}</option></select>
  </div>
  <LoadState :loading="loading" :error="error" :has-data="!!data" :empty="data?.total === 0 && 'Không có nguồn nào phù hợp.'" @retry="reload">
    <div class="panel overflow-x-auto">
      <table class="table">
        <thead><tr><th>Nguồn</th><th>Loại</th><th>Tin cậy</th><th>Xác minh</th><th>Trạng thái</th><th v-if="session.can('source.manage')"><span class="sr-only">Thao tác</span></th></tr></thead>
        <tbody>
          <tr v-for="source in data.data" :key="source.id">
            <td class="min-w-72"><b>{{ source.name }}</b><a class="link block text-xs break-all" :href="source.canonicalUrl" target="_blank" rel="noopener noreferrer">{{ source.canonicalUrl }}</a><p v-if="source.notes" class="mt-1 text-xs text-soft">{{ source.notes }}</p></td>
            <td><AppBadge :of="sourceType" :value="source.sourceType" /></td><td><AppBadge :of="trustClass" :value="source.trustClass" /></td>
            <td><AppBadge :of="verification" :value="source.verificationStatus" /><span class="mt-1 block text-xs whitespace-nowrap text-soft">{{ source.lastVerifiedAt ? time(source.lastVerifiedAt) : '' }}</span></td>
            <td class="whitespace-nowrap">{{ source.enabled ? 'Đang bật' : 'Đang tắt' }}</td>
            <td v-if="session.can('source.manage')"><button class="link" :aria-label="`Sửa ${source.name}`" @click="open(source)">Sửa</button></td>
          </tr>
        </tbody>
      </table>
    </div>
    <AppPager v-model="page" :total="data.total" :size="size" />
  </LoadState>

  <AppModal v-if="editing" :title="editing.id ? 'Sửa nguồn' : 'Thêm nguồn'" @close="editing = null">
    <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
      <label class="sm:col-span-2"><span class="label">Tên nguồn</span><input v-model="form.name" class="field" maxlength="200" required /></label>
      <label class="sm:col-span-2"><span class="label">URL (https)</span><input v-model="form.canonicalUrl" type="url" class="field" :disabled="!!editing.id" required /></label>
      <template v-if="!editing.id"><label><span class="label">Chủ sở hữu</span><input v-model="form.owner" class="field" /></label><label><span class="label">Repository</span><input v-model="form.repository" class="field" /></label></template>
      <label><span class="label">Loại nguồn</span><select v-model="form.sourceType" class="field"><option v-for="([label], value) in sourceType" :key="value" :value="value">{{ label }}</option></select></label>
      <label><span class="label">Nhóm tin cậy</span><select v-model="form.trustClass" class="field"><option v-for="([label], value) in trustClass" :key="value" :value="value">{{ label }}</option></select></label>
      <label class="sm:col-span-2"><span class="label">Ghi chú</span><textarea v-model="form.notes" class="field" rows="2" maxlength="2000" /></label>
      <label v-if="editing.id" class="flex items-center gap-2"><input v-model="form.enabled" type="checkbox" class="size-4" />Cho phép import từ nguồn này</label>
      <AppError class="sm:col-span-2" :error="formError" />
      <button class="btn-main sm:col-span-2" :disabled="busy">Lưu</button>
    </form>
    <div v-if="editing.id" class="mt-6 border-t border-line pt-5">
      <h2>Ghi nhận xác minh</h2><p class="my-2 text-soft">Chỉ chọn "Đã xác minh" sau khi bạn tự kiểm tra chủ sở hữu, license và tình trạng bảo trì. Hệ thống chưa tự kiểm tra nguồn.</p>
      <div class="flex flex-wrap gap-2"><button class="btn" :disabled="busy" @click="verify('verified')">Đã xác minh</button><button class="btn" :disabled="busy" @click="verify('stale')">Cần xác minh lại</button><button class="btn-bad" :disabled="busy" @click="verify('blocked')">Chặn nguồn</button></div>
    </div>
  </AppModal>
</template>
