<script setup lang="ts">
import { ref } from 'vue';
import AppBadge from '@/components/AppBadge.vue';
import AppPager from '@/components/AppPager.vue';
import LoadState from '@/components/LoadState.vue';
import { api } from '@/lib/api';
import { evaluationStatus, licenseStatus, lifecycle, risk, securityStatus, time } from '@/lib/labels';
import { useLoad } from '@/lib/use';

const size = 20;
const page = ref(1);
const { data, error, loading, reload } = useLoad(() => api('GET', `/review-queue?page=${page.value}&pageSize=${size}`), [page]);
</script>
<template>
  <h1>Review Queue</h1><p class="mt-1 mb-6 text-soft">Các version đang cách ly, đang duyệt, hoặc đã duyệt và chờ phát hành.</p>
  <LoadState :loading="loading" :error="error" :has-data="!!data" :empty="data?.total === 0 && 'Không có version nào đang chờ.'" @retry="reload">
    <div class="panel overflow-x-auto"><table class="table">
      <thead><tr><th>Skill</th><th>Trạng thái</th><th>Rủi ro</th><th>License</th><th>Security</th><th>Chất lượng</th><th>Người tạo</th></tr></thead>
      <tbody><tr v-for="row in data.data" :key="row.id">
        <td><RouterLink class="link" :to="`/skills/${row.skill.id}/${row.version}`">{{ row.skill.displayName }}</RouterLink><code class="block text-xs text-soft">{{ row.skill.slug }}@{{ row.version }}</code></td>
        <td><AppBadge :of="lifecycle" :value="row.lifecycleState" /></td><td><AppBadge :of="risk" :value="row.skill.risk" /></td>
        <td><AppBadge :of="licenseStatus" :value="row.licenseStatus" /></td><td><AppBadge :of="securityStatus" :value="row.securityStatus" /></td>
        <td><AppBadge v-if="row.evaluations[0]" :of="evaluationStatus" :value="row.evaluations[0].status" /><span v-else class="text-soft">Chưa có</span></td>
        <td class="whitespace-nowrap">{{ row.createdBy.fullName }}<span class="block text-xs text-soft">{{ time(row.submittedAt ?? row.createdAt) }}</span></td>
      </tr></tbody>
    </table></div>
    <AppPager v-model="page" :total="data.total" :size="size" />
  </LoadState>
</template>
