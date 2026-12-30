<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import AppBadge from '@/components/AppBadge.vue';
import AppError from '@/components/AppError.vue';
import AppModal from '@/components/AppModal.vue';
import { api } from '@/lib/api';
import { zoned } from '@/lib/automation';
import { checkStatus, codeStatus, codeTrigger } from '@/lib/labels';
import { useAction, useLoad } from '@/lib/use';

const props = defineProps<{ workflowId: string; isRunning: boolean; hasHookKey: boolean; zone: string }>();
const emit = defineEmits<{ changed: []; latest: [job: any] }>();
const { data: jobs, error, reload } = useLoad(() => api<any[]>('GET', `/automation/workflows/${props.workflowId}/code-runs`));
const { busy, error: actionError, act } = useAction();
watch(jobs, (list) => emit('latest', list?.[0] ?? null));
const active = computed(() => jobs.value?.find((job) => job.status === 'running'));

const request = ref('');
let requestKey = crypto.randomUUID();
const send = () => act(async () => {
  try { await api('POST', `/automation/workflows/${props.workflowId}/code-runs`, { requestKey, request: request.value }); request.value = ''; } finally { requestKey = crypto.randomUUID(); await reload(); }
});
const cancel = (id: string) => act(async () => { await api('POST', `/automation/code-runs/${id}/cancel`); await reload(); });
const doing = (job: any) => (job.step === 'checks' ? 'Đang chạy test…' : job.fixes ? `AI đang sửa lại lần ${job.fixes}…` : job.step ? 'AI đang sửa code…' : 'Đang chờ n8n…');

const output = ref<{ id: string; text: string } | null>(null);
const show = (id: string) => act(async () => { output.value = output.value?.id === id ? null : { id, text: (await api('GET', `/automation/checks/${id}`)).output || 'Lệnh không in gì.' }; });

let ticks = 0;
const timer = window.setInterval(() => { if (!document.hidden && !busy.value && (active.value || ++ticks % 5 === 0)) void reload(); }, 2000);
onScopeDispose(() => clearInterval(timer));

// Starting from outside
const isLinking = ref(false);
const link = ref<{ key: string; url: string } | null>(null);
const makeKey = () => act(async () => { link.value = await api('POST', `/automation/workflows/${props.workflowId}/hook-key`); emit('changed'); });
watch(isLinking, (isOpen) => { if (!isOpen) link.value = null; });
const hook = computed(() => link.value && `#!/bin/sh
# TIC AI: check each commit. Runs in the background and never blocks a commit.
( git archive --format=zip HEAD | curl -s -m 120 -X POST --data-binary @- \\
  -H "Content-Type: application/x-tic-commit" -H "X-TIC-Key: ${link.value.key}" \\
  "${link.value.url}/commit?commit=$(git rev-parse HEAD)" ) >/dev/null 2>&1 &
`);
const call = computed(() => link.value && `$body = [Text.Encoding]::UTF8.GetBytes((@{ request = 'Thêm kiểm tra dữ liệu cho form đăng ký' } | ConvertTo-Json))
Invoke-RestMethod -Method Post -Uri '${link.value.url}' -Headers @{ 'X-TIC-Key' = '${link.value.key}' } -ContentType 'application/json' -Body $body`);
const copied = ref('');
const copy = async (name: string, text: string) => { await navigator.clipboard.writeText(text); copied.value = name; };
</script>
<template>
  <section class="panel p-5" aria-label="Việc cần làm">
    <div class="mb-3 flex flex-wrap items-center gap-3"><h2 class="mr-auto">Giao việc</h2><button type="button" class="btn" @click="isLinking = true">Khi có commit, webhook</button></div>
    <form class="space-y-3" @submit.prevent="send">
      <textarea v-model="request" class="field" rows="3" maxlength="4000" required aria-label="Việc giao cho AI" placeholder="Ví dụ: Thêm kiểm tra số điện thoại vào form đăng ký, kèm test." :disabled="!isRunning || !!active" />
      <button class="btn-main" :disabled="busy || !isRunning || !!active">{{ active ? 'Đang có một việc chưa xong' : 'Giao việc' }}</button>
      <p v-if="!isRunning" class="text-xs text-warn">Quy trình cần được bật trước khi giao việc.</p>
    </form>
    <AppError class="mt-3" :error="actionError ?? error" />
    <ul v-if="jobs?.length" class="mt-5 divide-y divide-line border-t border-line">
      <li v-for="job in jobs" :key="job.id" class="space-y-2 py-4">
        <div class="flex flex-wrap items-center gap-3"><AppBadge :of="codeStatus" :value="job.status" /><span class="text-xs text-soft">{{ codeTrigger[job.trigger] }}<code v-if="job.commit"> {{ job.commit.slice(0, 8) }}</code>, {{ zoned(job.createdAt, zone) }}</span>
          <RouterLink v-if="job.status === 'review'" class="btn-main ml-auto px-3 py-1" :to="`/studio/${job.projectId}`">Xem và duyệt thay đổi</RouterLink><button v-if="job.status === 'running'" type="button" class="btn-bad ml-auto px-3 py-1" :disabled="busy" @click="cancel(job.id)">Dừng</button></div>
        <p v-if="job.trigger !== 'commit'" class="whitespace-pre-wrap">{{ job.request }}</p>
        <p v-if="job.status === 'running'" role="status" class="text-soft">{{ doing(job) }}</p>
        <p v-if="job.status === 'review'" :class="job.checksOk ? 'text-ok' : 'text-warn'">{{ job.checksOk ? 'Test đạt. Thay đổi chưa được ghi vào thư mục của bạn.' : 'Test vẫn chưa đạt sau số lần sửa cho phép. Hãy xem kỹ trước khi nhận.' }}</p>
        <p v-if="job.status === 'passed'" class="text-ok"><template v-if="job.agent?.changedFiles">Test đạt, đã tự động nhận {{ job.agent.changedFiles }} file. <RouterLink class="link" :to="`/studio/${job.projectId}`">Xem và ghi vào thư mục</RouterLink></template><template v-else>Test đạt, không cần sửa gì.</template></p>
        <p v-if="job.error" class="text-bad">{{ job.error }}</p>
        <div v-if="job.checks.length" class="flex flex-wrap gap-2"><button v-for="(check, index) in job.checks" :key="check.id" type="button" class="rounded-lg border border-line px-3 py-1 text-xs hover:border-brand-2" :aria-expanded="output?.id === check.id" @click="show(check.id)">Test lần {{ Number(index) + 1 }}: <span :class="{ passed: 'text-ok', running: 'text-soft' }[check.status as string] ?? 'text-bad'">{{ checkStatus[check.status] }}</span></button></div>
        <pre v-if="output && job.checks.some((check: any) => check.id === output!.id)" class="max-h-72 overflow-auto rounded-lg bg-page p-3 text-xs">{{ output.text }}</pre>
      </li>
    </ul>
    <AppModal v-if="isLinking" title="Khởi động từ commit hoặc webhook" @close="isLinking = false">
      <div class="space-y-4">
        <p class="text-soft">Commit mới được chạy test trước. Test đạt thì dừng, không gọi AI. Test hỏng thì AI đề xuất bản sửa; bản sửa được nhận theo cài đặt duyệt của dự án.</p>
        <template v-if="link">
          <p class="text-warn">Khoá chỉ hiện một lần. Ai có khoá này trên máy đều giao việc được, nên đừng đưa vào Git.</p>
          <div><p class="label">Commit: lưu thành <code>.git/hooks/post-commit</code> trong dự án</p><pre class="max-h-48 overflow-auto rounded-lg bg-page p-3 text-xs">{{ hook }}</pre><button type="button" class="btn mt-2" @click="copy('hook', hook!)">{{ copied === 'hook' ? 'Đã chép' : 'Chép Git hook' }}</button><p class="mt-2 text-xs text-soft">Nếu dự án là thư mục con của repo, đổi <code>zip HEAD</code> thành <code>zip HEAD:ten-thu-muc</code>.</p></div>
          <div><p class="label">Webhook: gọi từ PowerShell</p><pre class="max-h-40 overflow-auto rounded-lg bg-page p-3 text-xs">{{ call }}</pre><button type="button" class="btn mt-2" @click="copy('call', call!)">{{ copied === 'call' ? 'Đã chép' : 'Chép lệnh' }}</button></div>
        </template>
        <template v-else><p v-if="hasHookKey" class="text-warn">Đã có một khoá. Tạo khoá mới thì hook và webhook đang dùng khoá cũ sẽ ngừng hoạt động.</p><button type="button" class="btn-main" :disabled="busy" @click="makeKey">{{ hasHookKey ? 'Tạo khoá mới' : 'Tạo khoá' }}</button></template>
        <AppError :error="actionError" />
      </div>
    </AppModal>
  </section>
</template>
