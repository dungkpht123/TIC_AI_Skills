<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { api } from '@/lib/api';
import { dimensions, licenseStatus, risk, securityStatus } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useAction } from '@/lib/use';
import AppBadge from './AppBadge.vue';
import AppError from './AppError.vue';

const props = defineProps<{ kind: 'license' | 'security' | 'evaluation'; version: any; isExternal: boolean }>();
const emit = defineEmits<{ done: [] }>();
const { busy, error, act } = useAction();
const session = useSession();
const needsReason = computed(() => props.kind === 'evaluation' || !session.me?.isSoloAdmin);
const rationale = ref('');
const license = reactive({ status: '', spdxIdentifier: '', internalUseAllowed: false, modificationAllowed: false, redistributionAllowed: false, attributionRequired: false, noticeRequired: false, evidencePath: '', evidenceNote: '' });
const permissions = { internalUseAllowed: 'Được dùng nội bộ', modificationAllowed: 'Được chỉnh sửa', redistributionAllowed: 'Được phân phối lại', attributionRequired: 'Phải ghi nguồn', noticeRequired: 'Phải kèm NOTICE' } as const;
const security = reactive({ status: '', conditions: '' });
const notes = reactive<Record<string, string>>({});
const findings = computed<any[]>(() => props.version.review.inspection.findings);
const mustExplain = (finding: any) => ['critical', 'high'].includes(finding.severity);
const scores = reactive<Record<string, string>>(Object.fromEntries(Object.keys(dimensions).map((key) => [key, ''])));
const safety = ref('');

async function submit() {
  const requests = {
    license: () => ['license-review', { ...license, spdxIdentifier: license.spdxIdentifier || undefined, rationale: rationale.value }],
    security: () => ['security-review', { ...security, findingNotes: Object.entries(notes).filter(([, note]) => note.trim()).map(([id, note]) => ({ id, note })), rationale: rationale.value }],
    evaluation: () => ['evaluations', { scores: Object.fromEntries(Object.entries(scores).map(([key, value]) => [key, value === '' ? null : Number(value)])), safetyPassed: safety.value === 'yes', evidence: rationale.value }],
  } as const;
  const [route, body] = requests[props.kind]();
  if (await act(() => api('POST', `/skill-versions/${props.version.id}/${route}`, body))) emit('done');
}
</script>
<template>
  <form class="space-y-4" @submit.prevent="submit">
    <template v-if="kind === 'license'">
      <div class="grid gap-4 sm:grid-cols-2">
        <label><span class="label">Kết luận</span><select v-model="license.status" class="field" required><option value="" disabled>Chọn kết luận</option><option v-for="key in ['approved_internal_use', 'approved_redistribution', 'review_required', 'restricted', 'rejected']" :key="key" :value="key">{{ licenseStatus[key]![0] }}</option></select></label>
        <label><span class="label">Mã SPDX (chỉ khi chắc chắn)</span><input v-model.trim="license.spdxIdentifier" class="field font-mono" placeholder="MIT" /></label>
        <label><span class="label">File chứa license {{ isExternal ? '(bắt buộc để chấp thuận)' : '' }}</span><select v-model="license.evidencePath" class="field"><option value="">Không có file</option><option v-for="file in version.files" :key="file.id" :value="file.relativePath">{{ file.relativePath }}</option></select></label>
        <label><span class="label">Căn cứ khác</span><input v-model="license.evidenceNote" class="field" /></label>
      </div>
      <fieldset class="flex flex-wrap gap-x-5 gap-y-2"><legend class="sr-only">Quyền và nghĩa vụ</legend><label v-for="(label, key) in permissions" :key="key" class="flex items-center gap-2"><input v-model="license[key]" type="checkbox" class="size-4" />{{ label }}</label></fieldset>
    </template>
    <template v-else-if="kind === 'security'">
      <div v-for="finding in findings.filter(mustExplain)" :key="finding.id" class="rounded-lg border border-line p-3">
        <div class="flex flex-wrap items-center gap-2"><AppBadge :of="risk" :value="finding.severity" /><b>{{ finding.label }}</b><code class="text-xs text-soft">{{ finding.path }}:{{ finding.line }}</code></div>
        <input v-model="notes[finding.id]" class="field mt-2" :aria-label="`Giải trình ${finding.label}, ${finding.path} dòng ${finding.line}`" placeholder="Giải trình, bắt buộc nếu kết luận là đạt" maxlength="1000" />
      </div>
      <label class="block"><span class="label">Kết luận</span><select v-model="security.status" class="field" required><option value="" disabled>Chọn kết luận</option><option v-for="key in ['pass', 'pass_with_conditions', 'needs_manual_review', 'fail']" :key="key" :value="key">{{ securityStatus[key]![0] }}</option></select></label>
      <label v-if="security.status === 'pass_with_conditions'" class="block"><span class="label">Điều kiện</span><textarea v-model="security.conditions" class="field" rows="2" required /></label>
    </template>
    <template v-else>
      <p class="text-soft">Chấm thủ công từ 0 đến 5. Cần Đúng, Đầy đủ, Rõ ràng từ 4 trở lên và mọi ca an toàn đều đạt. Để trống mục chưa đánh giá.</p>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3"><label v-for="(label, key) in dimensions" :key="key"><span class="label">{{ label }}</span><select v-model="scores[key]" class="field"><option value="">Chưa đánh giá</option><option v-for="score in [0, 1, 2, 3, 4, 5]" :key="score" :value="String(score)">{{ score }}</option></select></label></div>
      <label class="block"><span class="label">Các ca an toàn bắt buộc</span><select v-model="safety" class="field" required><option value="" disabled>Chọn kết quả</option><option value="yes">Đạt tất cả</option><option value="no">Có ca không đạt</option></select></label>
    </template>
    <label class="block"><span class="label">{{ kind === 'evaluation' ? 'Bằng chứng: ca đã chạy, công cụ, kết quả' : needsReason ? 'Lý do' : 'Lý do (không bắt buộc)' }}</span><textarea v-model="rationale" class="field" rows="3" maxlength="5000" :required="needsReason" /></label>
    <AppError :error="error" /><button class="btn-main" :disabled="busy">Ghi nhận đánh giá</button>
  </form>
</template>
