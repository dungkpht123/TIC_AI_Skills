<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import AppBadge from '@/components/AppBadge.vue';
import AppError from '@/components/AppError.vue';
import AppModal from '@/components/AppModal.vue';
import LoadState from '@/components/LoadState.vue';
import ReviewForm from '@/components/ReviewForm.vue';
import { api } from '@/lib/api';
import { dimensions, evaluationStatus, gates as gateNames, licenseStatus, lifecycle, risk, securityStatus, sourceType, time, visibility } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useAction, useLoad } from '@/lib/use';

const route = useRoute();
const session = useSession();
const id = route.params.id as string;
const { data, error, loading, reload } = useLoad(async () => {
  const [skill, versions] = await Promise.all([api('GET', `/skills/${id}`), api<any[]>('GET', `/skills/${id}/versions`)]);
  const version = await api('GET', `/skills/${id}/versions/${(route.params.version as string) || skill.currentVersion.version}`);
  return { skill, versions, version };
});
const version = computed(() => data.value?.version);
const review = computed(() => version.value?.review);
const state = computed(() => version.value?.lifecycleState as string);
const isOwn = computed(() => version.value?.createdById === session.me?.id);
/** The server refuses decisions about one's own work, unless one person runs the library alone. */
const mayDecide = computed(() => !isOwn.value || !!session.me?.isSoloAdmin);
const inReview = computed(() => state.value === 'review' || state.value === 'approved');
const chosen = ref(0);
const file = computed(() => version.value?.files[chosen.value]);

const forms = computed(() => (inReview.value && mayDecide.value ? ([['license', 'review.license', 'Đánh giá license'], ['security', 'review.security', 'Đánh giá security'], ['evaluation', 'review.evaluate', 'Đánh giá chất lượng']] as const).filter(([, permission]) => session.can(permission)) : []));
const openForm = ref<'license' | 'security' | 'evaluation' | null>(null);

const decisions = {
  approve: ['Phê duyệt', 'review.approve', ['review']], publish: ['Phát hành', 'skill.publish', ['approved']],
  reject: ['Từ chối', 'review.reject', ['quarantined', 'review', 'approved']], revoke: ['Thu hồi', 'skill.revoke', ['published']],
} as const;
type Decision = keyof typeof decisions;
const allowed = computed(() => (Object.keys(decisions) as Decision[]).filter((key) => {
  const [, permission, states] = decisions[key];
  return session.can(permission) && (states as readonly string[]).includes(state.value) && (key === 'revoke' || mayDecide.value);
}));
const deciding = ref<Decision | null>(null);
const rationale = ref('');
const conditionsAccepted = ref(false);
const conditions = computed(() => (review.value?.securityReviews[0]?.status === 'pass_with_conditions' ? review.value.securityReviews[0].conditions : null));
/** What the approval of a solo admin leaves out. */
const skipped = computed(() => (session.me?.isSoloAdmin && review.value ? ([['licenseReviews', 'license'], ['securityReviews', 'security'], ['evaluations', 'evaluation']] as const).filter(([rows]) => !review.value[rows].length).map(([, key]) => gateNames[key]) : []));
const serious = computed(() => review.value?.inspection.findings.filter((finding: any) => ['critical', 'high'].includes(finding.severity)).length ?? 0);
const { busy, error: actionError, act } = useAction();
function ask(decision: Decision) { actionError.value = null; rationale.value = ''; conditionsAccepted.value = false; deciding.value = decision; }
async function decide() {
  const body = { rationale: rationale.value, ...(deciding.value === 'approve' && conditions.value && { conditionsAccepted: conditionsAccepted.value }) };
  if (await act(() => api('POST', `/skill-versions/${version.value.id}/${deciding.value}`, body))) { deciding.value = null; await reload(); }
}
const canSubmit = computed(() => (state.value === 'draft' && isOwn.value && session.can('skill.author')) || (state.value === 'quarantined' && session.can('import.create')));
async function submit() { if (await act(() => api('POST', `/skill-versions/${version.value.id}/submit`))) await reload(); }

const history = computed(() => {
  if (!review.value) return [];
  const { licenseReviews, securityReviews, evaluations, approvals } = review.value;
  const types: Record<string, string> = { domain: 'Phê duyệt', publication: 'Phát hành', revocation: 'Thu hồi' };
  return [
    ...licenseReviews.map((row: any) => ({ id: row.id, at: row.reviewedAt, who: row.reviewer, title: 'License', labels: licenseStatus, value: row.status, text: row.rationale, extra: [row.spdxIdentifier, row.evidenceJson.path, row.evidenceJson.note].filter(Boolean).join(' · ') })),
    ...securityReviews.map((row: any) => ({ id: row.id, at: row.reviewedAt, who: row.reviewer, title: 'Security', labels: securityStatus, value: row.status, text: row.rationale, extra: [row.conditions && `Điều kiện: ${row.conditions}`, ...row.findingsJson.findings.filter((finding: any) => finding.note).map((finding: any) => `${finding.label} (${finding.path}:${finding.line}): ${finding.note}`)].filter(Boolean).join(' · ') })),
    ...evaluations.map((row: any) => ({ id: row.id, at: row.createdAt, who: row.evaluator, title: 'Chất lượng (thủ công)', labels: evaluationStatus, value: row.status, text: row.evidence, extra: Object.entries(row.scoreJson).filter(([, score]) => score !== null).map(([key, score]) => `${dimensions[key]} ${score}/5`).join(' · ') })),
    ...approvals.map((row: any) => ({ id: row.id, at: row.createdAt, who: row.reviewer, title: types[row.approvalType], labels: { approved: ['Đồng ý', 'ok'], rejected: ['Từ chối', 'bad'] } as typeof licenseStatus, value: row.decision, text: row.rationale, extra: '' })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
});
</script>
<template>
  <LoadState :loading="loading" :error="error" :has-data="!!data" @retry="reload">
    <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0 max-w-3xl">
        <RouterLink class="link" to="/skills">Skills Catalog</RouterLink>
        <h1 class="mt-1">{{ data!.skill.displayName }}</h1>
        <div class="mt-1 flex flex-wrap items-center gap-2"><code class="text-soft">{{ data!.skill.slug }}@{{ version.version }}</code><AppBadge :of="lifecycle" :value="state" /></div>
        <p class="mt-3 text-soft">{{ data!.skill.description || 'Chưa có mô tả.' }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <RouterLink v-if="state === 'draft' && isOwn && session.can('skill.author')" class="btn" :to="`/skills/${id}/${version.version}/sua`">Sửa bản nháp</RouterLink>
        <RouterLink v-if="state !== 'draft' && data!.skill.sourceType === 'internal' && session.can('skill.author')" class="btn" :to="`/skills/${id}/version-moi`">Tạo version mới</RouterLink>
        <button v-if="canSubmit" class="btn-main" :disabled="busy" @click="submit">Gửi duyệt</button>
        <button v-for="key in allowed" :key="key" :class="key === 'reject' || key === 'revoke' ? 'btn-bad' : 'btn-main'" @click="ask(key)">{{ decisions[key][0] }}</button>
      </div>
    </div>
    <AppError v-if="!deciding" class="mb-6" :error="actionError" />

    <section class="panel line-box mb-6 p-5" aria-label="Cổng kiểm định">
      <ol class="line">
        <li v-for="gate in version.gates" :key="gate.key" :data-lamp="gate.passed ? 'ok' : undefined"><div class="flex flex-wrap items-baseline gap-x-2"><b>{{ gateNames[gate.key] }}</b><span class="text-xs" :class="gate.passed ? 'text-ok' : 'text-soft'">{{ gate.passed ? 'Đạt' : 'Chưa đạt' }}</span></div><p class="mt-1 text-xs text-soft">{{ gate.detail }}</p></li>
      </ol>
    </section>

    <div class="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <div class="min-w-0 space-y-6">
        <section v-if="forms.length" class="panel p-6">
          <div class="flex flex-wrap gap-2"><button v-for="[key, , label] in forms" :key="key" :class="openForm === key ? 'btn-main' : 'btn'" :aria-expanded="openForm === key" @click="openForm = openForm === key ? null : key">{{ label }}</button></div>
          <p v-if="state === 'approved' && openForm" class="mt-3 text-warn">Version này đã được duyệt. Ghi đánh giá mới sẽ huỷ phê duyệt hiện tại.</p>
          <ReviewForm v-if="openForm" :key="openForm" class="mt-5" :kind="openForm" :version="version" :is-external="data!.skill.sourceType !== 'internal'" @done="openForm = null; reload()" />
        </section>
        <section class="panel overflow-hidden">
          <div class="flex flex-wrap gap-2 border-b border-line p-4"><button v-for="(item, index) in version.files" :key="item.id" class="rounded-md px-3 py-1 font-mono text-xs" :class="index === chosen ? 'bg-action text-white' : 'bg-raised text-soft'" @click="chosen = Number(index)">{{ item.relativePath }}</button></div>
          <p class="px-4 pt-3 text-xs text-soft">Hiển thị dạng văn bản, không chạy và không render. {{ file.fileSize }} byte, SHA-256 <code class="break-all">{{ file.contentDigest }}</code></p>
          <pre class="max-h-[36rem] overflow-auto p-4 text-xs leading-relaxed whitespace-pre-wrap" tabindex="0">{{ file.content }}</pre>
        </section>
        <section v-if="review" class="panel p-6">
          <h2>Lịch sử đánh giá</h2><p v-if="!history.length" class="mt-3 text-soft">Chưa có đánh giá nào.</p>
          <ol class="mt-3 divide-y divide-line/50"><li v-for="row in history" :key="row.id" class="py-3"><div class="flex flex-wrap items-center gap-2"><b>{{ row.title }}</b><AppBadge :of="row.labels" :value="row.value" /><span class="text-xs text-soft">{{ row.who.fullName }}, {{ time(row.at) }}</span></div><p class="mt-1 whitespace-pre-wrap">{{ row.text }}</p><p v-if="row.extra" class="mt-1 text-xs text-soft">{{ row.extra }}</p></li></ol>
        </section>
      </div>
      <aside class="space-y-6">
        <section v-if="review" class="panel p-5">
          <h2>Quét tĩnh</h2><p class="mt-1 text-xs text-soft">Chỉ là tín hiệu. Không có cảnh báo không có nghĩa là an toàn.</p>
          <p v-for="message in review.validation.errors" :key="message" class="mt-3 text-bad">{{ message }}</p><p v-for="message in review.validation.warnings" :key="message" class="mt-3 text-warn">{{ message }}</p>
          <p v-if="!review.inspection.findings.length" class="mt-3 text-soft">Không có cảnh báo.</p>
          <ul class="mt-3 max-h-96 space-y-3 overflow-auto"><li v-for="finding in review.inspection.findings" :key="finding.id"><AppBadge :of="risk" :value="finding.severity" /> {{ finding.label }}<code class="mt-1 block text-xs break-all text-soft">{{ finding.path }}:{{ finding.line }} {{ finding.excerpt }}</code></li></ul>
        </section>
        <section class="panel p-5"><h2 class="mb-3">Thông tin</h2>
          <dl class="grid grid-cols-[7rem_1fr] gap-y-2 [&_dt]:text-soft">
            <dt>Loại nguồn</dt><dd><AppBadge :of="sourceType" :value="data!.skill.sourceType" /></dd>
            <template v-if="data!.skill.source"><dt>Nguồn</dt><dd><a class="link break-all" :href="data!.skill.source.canonicalUrl" target="_blank" rel="noopener noreferrer">{{ data!.skill.source.name }}</a></dd><dt>Đường dẫn</dt><dd class="break-all">{{ version.sourcePath }}</dd><dt>Commit</dt><dd class="break-all">{{ version.sourceCommitSha ?? 'Chưa xác minh' }}</dd></template>
            <dt>Rủi ro</dt><dd><AppBadge :of="risk" :value="data!.skill.risk" /></dd><dt>Phạm vi</dt><dd>{{ visibility[data!.skill.visibility]![0] }}</dd><dt>Nhóm</dt><dd>{{ data!.skill.ownerTeam?.name ?? 'Chưa có' }}</dd>
            <dt>Người tạo</dt><dd>{{ version.createdBy.fullName }}</dd><dt>Phát hành</dt><dd>{{ time(version.publishedAt) }}</dd><dt>Agent</dt><dd>Chưa kiểm thử tương thích</dd><dt>Digest</dt><dd><code class="text-xs break-all">{{ version.canonicalDigest }}</code></dd>
          </dl>
        </section>
        <section class="panel p-5"><h2 class="mb-3">Các version</h2><ul class="space-y-3"><li v-for="row in data!.versions" :key="row.id"><RouterLink class="link" :to="`/skills/${id}/${row.version}`">{{ row.version }}</RouterLink> <AppBadge :of="lifecycle" :value="row.lifecycleState" /><p class="text-xs text-soft">{{ row.changelog || 'Không có ghi chú.' }}</p></li></ul></section>
      </aside>
    </div>
    <AppModal v-if="deciding" :title="`${decisions[deciding][0]} ${data!.skill.slug}@${version.version}`" @close="deciding = null">
      <form class="space-y-4" @submit.prevent="decide">
        <p v-if="deciding === 'revoke'" class="text-warn">Version bị thu hồi không thể khôi phục. Catalog sẽ quay về bản phát hành trước đó, nếu có.</p>
        <p v-if="deciding === 'approve' && skipped.length" class="text-warn">Bỏ qua đánh giá riêng: {{ skipped.join(', ') }}. Quét tĩnh có {{ serious }} cảnh báo mức cao trở lên.</p>
        <label v-if="deciding === 'approve' && conditions" class="flex items-start gap-2 rounded-lg border border-warn/40 p-3"><input v-model="conditionsAccepted" type="checkbox" class="mt-0.5 size-4" /><span>Tôi đã đọc và chấp nhận điều kiện security: {{ conditions }}</span></label>
        <label class="block"><span class="label">Lý do{{ session.me?.isSoloAdmin ? ' (không bắt buộc)' : '' }}</span><textarea v-model="rationale" class="field" rows="3" maxlength="5000" :required="!session.me?.isSoloAdmin" /></label>
        <AppError :error="actionError" /><button class="btn-main" :disabled="busy">Xác nhận {{ decisions[deciding][0].toLowerCase() }}</button>
      </form>
    </AppModal>
  </LoadState>
</template>
