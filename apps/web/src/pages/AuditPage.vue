<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import AppPager from '@/components/AppPager.vue';
import LoadState from '@/components/LoadState.vue';
import { api, query } from '@/lib/api';
import { actions, time } from '@/lib/labels';
import { useDebounced, useLoad } from '@/lib/use';

const size = 50;
const page = ref(1);
const action = ref('');
const name = ref('');
const actor = useDebounced(() => name.value);
const from = ref('');
const start = computed(() => (from.value ? new Date(`${from.value}T00:00`).toISOString() : ''));
watch([action, actor, from], () => { page.value = 1; }, { flush: 'sync' });
const { data, error, loading, reload } = useLoad(() => api('GET', `/audit-logs?${query({ page: page.value, pageSize: size, action: action.value, actor: actor.value, from: start.value })}`), [page, action, actor, from]);
</script>
<template>
  <h1>Audit Logs</h1><p class="mt-1 mb-6 text-soft">Nhật ký chỉ ghi thêm, không sửa hay xoá được. Không chứa nội dung Skill.</p>
  <div class="mb-4 grid gap-3 sm:grid-cols-3">
    <select v-model="action" class="field" aria-label="Hành động"><option value="">Mọi hành động</option><option v-for="(label, value) in actions" :key="value" :value="value">{{ label }}</option></select>
    <input v-model="name" type="search" class="field" placeholder="Tên đăng nhập" aria-label="Người thực hiện" /><input v-model="from" type="date" class="field" aria-label="Từ ngày" />
  </div>
  <LoadState :loading="loading" :error="error" :has-data="!!data" :empty="data?.total === 0 && 'Không có bản ghi nào phù hợp.'" @retry="reload">
    <div class="panel overflow-x-auto"><table class="table">
      <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Hành động</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead>
      <tbody><tr v-for="row in data.data" :key="row.id">
        <td class="whitespace-nowrap">{{ time(row.createdAt) }}</td><td>{{ row.actor?.username ?? 'Chưa đăng nhập' }}</td><td>{{ actions[row.action] ?? row.action }}</td>
        <td class="text-xs text-soft">{{ row.resourceType }}<code class="block">{{ row.resourceId }}</code></td>
        <td><details class="text-xs text-soft"><summary>Xem</summary><pre class="mt-2 max-w-md whitespace-pre-wrap break-all">{{ JSON.stringify(row.metadataRedacted, null, 2) }}
correlationId: {{ row.correlationId }}</pre></details></td>
      </tr></tbody>
    </table></div>
    <AppPager v-model="page" :total="data.total" :size="size" />
  </LoadState>
</template>
