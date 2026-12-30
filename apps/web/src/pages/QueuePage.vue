<script setup lang="ts">
import { computed, ref } from 'vue';
import AppBadge from '@/components/AppBadge.vue';
import AppModal from '@/components/AppModal.vue';
import AppPager from '@/components/AppPager.vue';
import LoadState from '@/components/LoadState.vue';
import { api } from '@/lib/api';
import { evaluationStatus, licenseStatus, lifecycle, risk, securityStatus, time } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use';

const size = 20;
const page = ref(1);
const { data, error, loading, reload } = useLoad(() => api('GET', `/review-queue?page=${page.value}&pageSize=${size}`), [page]);

/** For one person who runs the library alone: the same three steps as on each skill's page, for everything that waits. */
const session = useSession();
const canPublishAll = computed(() => !!session.me?.isSoloAdmin && data.value?.total > 0);
const isAsking = ref(false);
const progress = ref<string | null>(null);
const failures = ref<{ slug: string; message: string }[] | null>(null);
async function publishAll() {
  failures.value = null;
  const failed: { slug: string; message: string }[] = [];
  try {
    const { data: rows } = await api('GET', '/review-queue?page=1&pageSize=100');
    for (const [index, row] of rows.entries()) {
      progress.value = `${index + 1}/${rows.length} ${row.skill.slug}`;
      try {
        for (const [step, states] of [['submit', ['quarantined']], ['approve', ['quarantined', 'review']], ['publish', ['quarantined', 'review', 'approved']]] as const)
          if ((states as readonly string[]).includes(row.lifecycleState)) await api('POST', `/skill-versions/${row.id}/${step}`, step === 'submit' ? undefined : {});
      } catch (reason) { failed.push({ slug: row.skill.slug, message: (reason as Error).message }); }
    }
  } catch (reason) { failed.push({ slug: 'Review Queue', message: (reason as Error).message }); }
  progress.value = null;
  isAsking.value = false;
  failures.value = failed;
  await reload();
}
</script>
<template>
  <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div><h1>Review Queue</h1><p class="mt-1 text-soft">Các version đang cách ly, đang duyệt, hoặc đã duyệt và chờ phát hành.</p></div>
    <button v-if="canPublishAll" class="btn-main" @click="isAsking = true">Duyệt và phát hành tất cả</button>
  </div>
  <div v-if="failures" class="panel mb-6 p-4" role="status">
    <p v-if="!failures.length" class="text-ok">Đã phát hành tất cả.</p>
    <template v-else><p class="text-warn">{{ failures.length }} mục chưa phát hành được, các mục khác đã xong:</p><ul class="mt-2 space-y-1"><li v-for="item in failures" :key="item.slug"><code>{{ item.slug }}</code>: {{ item.message }}</li></ul></template>
  </div>
  <AppModal v-if="isAsking" title="Duyệt và phát hành tất cả" @close="progress || (isAsking = false)">
    <p>{{ Math.min(data.total, 100) }} version đang chờ sẽ được phát hành. Đánh giá license, security, chất lượng nào chưa có sẽ bị bỏ qua và được ghi rõ là duyệt thẳng.</p>
    <p class="mt-2 text-soft">Agent trong Development Studio đọc được skill sau khi phát hành.</p>
    <button class="btn-main mt-4" :disabled="!!progress" @click="publishAll">{{ progress ? `Đang làm ${progress}` : 'Xác nhận phát hành tất cả' }}</button>
  </AppModal>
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
