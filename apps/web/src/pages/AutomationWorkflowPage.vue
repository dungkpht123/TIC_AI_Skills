<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import AppBadge from '@/components/AppBadge.vue';
import AppError from '@/components/AppError.vue';
import AppModal from '@/components/AppModal.vue';
import AppPager from '@/components/AppPager.vue';
import CodeJobs from '@/components/CodeJobs.vue';
import AskAi from '@/components/AskAi.vue';
import FlowCanvas from '@/components/FlowCanvas.vue';
import LoadState from '@/components/LoadState.vue';
import { api, query } from '@/lib/api';
import { about, agentNames, changesBetween, environments, money, type Plan, type Step, stepLabels, triggerText, zoned } from '@/lib/automation';
import { type FlowNode, type FlowState, toolsOf } from '@/lib/flow';
import { automationState, executionStatus, operationState, revisionOrigin, revisionStatus } from '@/lib/labels';
import { useSession } from '@/lib/session';
import { useAction, useLoad } from '@/lib/use';

const id = String(useRoute().params.id);
const session = useSession();
const canPublish = computed(() => session.can('automation.publish'));
const { data: workflow, error, loading, reload } = useLoad(() => api('GET', `/automation/workflows/${id}`));
const { data: setup } = useLoad(() => Promise.all([api<any[]>('GET', '/automation/connections'), api<any[]>('GET', '/automation/people'), api<any[]>('GET', '/studio/projects'), api<any[]>('GET', '/ai/agents')]).then(([connections, people, projects, agents]) => ({ connections, people, projects, agents })));
const { busy, error: actionError, act } = useAction();
const run = async (action: () => Promise<unknown>) => { const isDone = await act(action); await reload(); return isDone; };

const latest = computed(() => workflow.value?.revisions[0]);
const active = computed(() => workflow.value?.operations.find((item: any) => ['pending', 'running', 'needs_check'].includes(item.status)));
const isRemote = computed(() => active.value && active.value.kind !== 'design');
const lastProblem = computed(() => { const last = workflow.value?.operations.filter((item: any) => item.kind !== 'design').at(-1); return last?.status === 'failed' ? last.error : null; });

// The draft on the page, until it is saved as the next version
const draft = ref<Plan | null>(null);
const discard = () => { draft.value = latest.value ? structuredClone(latest.value.plan) : null; };
watch(() => latest.value?.id, discard, { immediate: true });
const unsaved = computed(() => (draft.value && latest.value ? changesBetween(latest.value.plan, draft.value) : []));
const compared = ref('');
const previous = computed(() => workflow.value?.revisions.find((item: any) => (compared.value ? item.id === compared.value : item.number === latest.value?.number - 1)));
const recent = computed(() => (previous.value && latest.value ? changesBetween(previous.value.plan, latest.value.plan) : []));
const marked = computed(() => new Set((unsaved.value.length ? unsaved.value : recent.value).map((change) => change.stepId)));
const save = () => run(() => api('POST', `/automation/workflows/${id}/revisions`, { baseRevisionId: latest.value.id, plan: draft.value }));
const restore = (revisionId: string) => run(() => api('POST', `/automation/workflows/${id}/revisions`, { baseRevisionId: latest.value.id, restoreRevisionId: revisionId }));

const text = ref('');
const ask = async (value: { agentId: string; request: string }) => { if (await run(() => api('POST', `/automation/workflows/${id}/revisions`, { baseRevisionId: latest.value?.id ?? null, ...value }))) text.value = ''; };
const setConsent = (cloudAllowed: boolean) => run(() => api('PATCH', `/automation/workflows/${id}`, { cloudAllowed }));
const chats = computed(() => workflow.value?.operations.filter((item: any) => item.kind === 'design') ?? []);

// Steps
const selected = ref('');
const step = computed(() => draft.value?.steps.find((item) => item.id === selected.value));
const zones = Intl.supportedValuesOf('timeZone');
const choices = (kind: string) => (setup.value?.connections ?? []).filter((item) => item.kind === kind && item.enabled);
const aliasOf = (item: Step) => (item.kind === 'readOrders' ? item.source : item.target);
const connectionName = (item: Step) => setup.value?.connections.find((row) => row.alias === aliasOf(item))?.label ?? latest.value?.connections.find((row: any) => row.stepId === item.id)?.label;
const projectName = (item: Step) => setup.value?.projects.find((row) => row.id === item.project)?.name ?? latest.value?.connections.find((row: any) => row.stepId === item.id && row.kind === 'project')?.label;
const isCode = computed(() => latest.value?.plan.trigger.kind === 'code');
/** An empty field means that there is no command. */
const typed = (event: Event) => (event.target as HTMLInputElement).value.trim() || null;
const needsConnection = (item: Step) => ['readOrders', 'telegramSend'].includes(item.kind);
/** The step cannot run yet: something has to be chosen first. */
const isUnset = (item: Step) => (needsConnection(item) ? !aliasOf(item) : item.kind === 'agentTask' ? !item.project : item.kind === 'runChecks' && !item.test);
const hasCondition = computed(() => draft.value?.steps.some((item) => item.kind === 'onlyIf'));
function addCondition() {
  const { steps } = draft.value!;
  const at = steps.findIndex((item) => item.kind === 'countAndSumVnd');
  let name = 'dieu_kien';
  while (steps.some((item) => item.id === name)) name += '_2';
  steps.splice(at + 1, 0, { id: name, kind: 'onlyIf', input: steps[at]!.id, field: 'count', operator: 'atLeast', value: 1 });
  steps[at + 2]!.input = name;
  selected.value = name;
}
function removeStep(item: Step) {
  const { steps } = draft.value!;
  const at = steps.indexOf(item);
  steps[at + 1]!.input = item.input;
  steps.splice(at, 1);
  selected.value = '';
}

// Tests
const tabs = [['test', 'Chạy thử'], ['versions', 'Phiên bản'], ['history', 'Lịch sử']] as const;
const tab = ref<(typeof tabs)[number][0]>('test');
const result = shallowRef<any>(null);
const loadTest = async () => { result.value = latest.value?.latestTestId ? await api('GET', `/automation/tests/${latest.value.latestTestId}`).catch(() => null) : null; };
watch(() => [latest.value?.latestTestId, latest.value?.status], loadTest, { immediate: true });
const startTest = () => { tab.value = 'test'; return run(() => api('POST', `/automation/revisions/${latest.value.id}/tests`)); };
const isTesting = computed(() => latest.value?.status === 'testing');
const scenario = ref('standard');
const shownScenario = computed(() => result.value?.result?.scenarios.find((item: any) => item.key === scenario.value));
/** What went into a step and what came out of it, in the last test of this version. */
const flow = computed(() => {
  if (!step.value || !shownScenario.value || unsaved.value.length) return null;
  const { steps } = shownScenario.value;
  return { input: step.value.input ? steps[step.value.input] : null, output: steps[step.value.id] };
});
const message = computed(() => shownScenario.value && Object.values<any>(shownScenario.value.steps).find((item) => item?.action === 'telegramSend')?.text);
const summaryOf = (item: any) => {
  if (isCode.value) { const end = item.steps[latest.value.plan.steps[2].id]?.[0]; return end && `${end.ok ? 'Test đạt' : 'Test hỏng'}, AI sửa lại ${end.fixes} lần`; }
  const sum = Object.values<any>(item.steps).find((value) => typeof value?.totalVnd === 'number'); return sum ? `${sum.count} đơn, ${money(sum.totalVnd)}` : null;
};

// Diagram
const icons: Record<string, FlowNode['icon']> = { readOrders: 'download', requestOrders: 'download', filterPaid: 'layers', countAndSumVnd: 'coin', onlyIf: 'diff', formatSalesReport: 'audit', telegramSend: 'chat', respondJson: 'code', agentTask: 'stars', runChecks: 'activity', awaitReview: 'check' };
const job = shallowRef<any>(null);
const isAutomatic = computed(() => !!setup.value?.projects.find((row) => row.id === draft.value?.steps[0]?.project)?.autoAccept);
const detailOf = (item: Step) => {
  if (needsConnection(item)) return connectionName(item) ?? aliasOf(item) ?? 'chưa chọn kết nối';
  if (item.kind === 'agentTask') return item.project ? `${projectName(item) ?? 'dự án đã xoá'}, ${agentNames[item.agent!]}` : 'chưa chọn dự án';
  if (item.kind === 'runChecks') return item.test ? `sửa lại tối đa ${item.maxFixes} lần` : 'chưa có lệnh test';
  if (item.kind === 'onlyIf') return `${item.field === 'count' ? 'số đơn' : 'doanh thu'} ${item.operator === 'atLeast' ? '≥' : '≤'} ${item.value?.toLocaleString('vi-VN')}`;
  return undefined;
};
/** Where the last job stands. Null while the plan on the page is not the one that runs. */
const jobStates = computed<Record<string, FlowState> | null>(() => {
  if (!job.value || !isLive.value || unsaved.value.length || isTesting.value) return null;
  const { status, step: at, stepStatus, checksOk, studioRunId } = job.value;
  const isWorking = status === 'running';
  const stopped = (name: string): FlowState | null => (at !== name ? null : isWorking ? (stepStatus === 'running' ? 'running' : null) : status === 'failed' && stepStatus === 'running' ? 'bad' : null);
  return {
    trigger: 'ok',
    agentTask: stopped('agent') ?? (studioRunId ? 'ok' : 'idle'),
    runChecks: stopped('checks') ?? (at === 'agent' || checksOk === null ? 'idle' : checksOk ? 'ok' : 'bad'),
    awaitReview: ({ review: 'wait', passed: 'ok' } as Record<string, FlowState>)[status] ?? 'idle',
  };
});
const isProven = computed(() => !unsaved.value.length && ['passed', 'approved'].includes(latest.value?.status));
const stateOf = (kind: string, isOpen: boolean, isMarked: boolean): FlowState => (isTesting.value ? 'running' : isOpen || (isMarked && unsaved.value.length) ? 'wait' : jobStates.value?.[kind] ?? (isProven.value ? 'ok' : 'idle'));
const diagram = computed<FlowNode[][]>(() => {
  const markOf = (stepId: string | null) => (marked.value.has(stepId) ? 'đã đổi' : undefined);
  const { steps: plan, timezone } = draft.value!;
  return [
    [{ id: 'trigger', icon: 'bolt', title: triggerText(draft.value!), detail: timezone, mark: markOf(null), state: stateOf('trigger', false, marked.value.has(null)), canPick: true }],
    ...plan.map((item): FlowNode[] => {
      const state = stateOf(item.kind, isUnset(item), marked.value.has(item.id));
      const node: FlowNode = { id: item.id, icon: icons[item.kind] ?? 'bolt', title: item.kind === 'awaitReview' && isAutomatic.value ? 'Tự động duyệt' : stepLabels[item.kind]!, detail: detailOf(item), mark: markOf(item.id), state, canPick: true };
      if (item.kind !== 'agentTask') return [node];
      const model = setup.value?.agents.find((row) => row.slug === item.agent)?.primaryModel;
      const work = jobStates.value ? job.value.agent : null;
      return [{ ...node, uses: toolsOf(work?.model ?? model?.name ?? 'Chưa có model', !work || work.model === model?.modelIdentifier ? model?.provider.name : undefined, work?.steps ?? [], state === 'wait' ? 'idle' : state) }];
    }),
  ];
});

// Approval
const isApproving = ref(false);
const isAsking = ref(false);
const approverId = ref('');
const approvers = computed(() => (setup.value?.people ?? []).filter((person) => person.canPublish && person.id !== session.me!.id));
const approve = async () => { if (await run(() => api('POST', `/automation/revisions/${latest.value.id}/approve-and-enable`, { testId: latest.value.latestTestId }))) isApproving.value = false; };
const requestReview = async () => { if (await run(() => api('POST', `/automation/workflows/${id}/review-request`, { revisionId: latest.value.id, approverId: approverId.value }))) isAsking.value = false; };
const isLive = computed(() => workflow.value?.live?.revisionId === latest.value?.id && latest.value?.status === 'approved' && ['running', 'paused'].includes(workflow.value?.state));
/** Why the button does nothing yet. */
const blocked = computed(() => {
  if (!latest.value) return 'Chưa có kế hoạch.';
  if (unsaved.value.length) return 'Lưu thay đổi thành phiên bản mới trước.';
  if (latest.value.missing.length) return latest.value.missing.map((item: any) => item.message).join(' ');
  if (latest.value.status === 'approved') return isLive.value ? 'Phiên bản này đã được bật.' : null;
  return latest.value.status === 'passed' ? null : latest.value.status === 'stale' ? 'Lịch, kết nối hoặc nội dung đã đổi sau lượt thử. Hãy chạy thử lại.' : 'Phiên bản này cần thử đạt trước.';
});
const order = (kind: 'pause' | 'resume') => run(() => api('POST', `/automation/workflows/${id}/${kind}`));

// History
const page = ref(1);
const { data: history, error: historyError, reload: reloadHistory } = useLoad(() => api(`GET`, `/automation/workflows/${id}/executions?${query({ page: page.value, pageSize: 20 })}`), [page]);
const zone = computed(() => workflow.value?.live?.timezone ?? latest.value?.plan.timezone ?? 'UTC');
const duration = (item: any) => (item.stoppedAt ? `${((new Date(item.stoppedAt).getTime() - new Date(item.startedAt).getTime()) / 1000).toFixed(1)} giây` : '');

const exported = (revisionId: string, number: number) => run(async () => {
  const { workflow: json, relink } = await api('GET', `/automation/revisions/${revisionId}/export`);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }));
  link.download = `quy-trinh-v${number}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  notice.value = `Đã tải JSON không kèm khoá, địa chỉ và ID.${relink.length ? ` Sau khi nhập vào n8n, cần liên kết lại: ${relink.join(', ')}.` : ''}`;
});
const notice = ref('');
const copy = async () => { await navigator.clipboard.writeText(workflow.value.webhookUrl); notice.value = 'Đã chép địa chỉ webhook. Ai có địa chỉ này trên máy đều gọi được, nên hãy giữ kín.'; };

let ticks = 0;
const timer = window.setInterval(() => {
  if (loading.value || busy.value || document.hidden) return;
  // Quick while something is under way, slow otherwise.
  if (active.value || isTesting.value || ++ticks % 10 === 0) { void reload(); if (tab.value === 'history' || ticks % 10 === 0) void reloadHistory(); }
}, 1000);
onScopeDispose(() => clearInterval(timer));
</script>
<template>
  <LoadState :loading="loading" :error="workflow ? null : error" :has-data="!!workflow" @retry="reload">
    <div class="mb-4 flex flex-wrap items-center gap-3">
      <div class="mr-auto min-w-0"><RouterLink class="link text-xs" to="/automation">Automation Studio</RouterLink><h1 class="truncate">{{ workflow.name }}</h1>
        <p class="mt-1 flex flex-wrap items-center gap-2 text-soft" role="status" aria-label="Trạng thái">
          <AppBadge v-if="isRemote" :of="operationState" :value="active.kind" /><AppBadge v-else :of="automationState" :value="workflow.state" /><span v-if="workflow.live">v{{ workflow.live.number }}</span>
          <template v-if="latest && !isLive"><span aria-hidden="true">·</span><span>v{{ latest.number }}</span><AppBadge :of="revisionStatus" :value="latest.status" /></template>
          <span v-if="workflow.live?.nextRun">Lần chạy tiếp theo: {{ zoned(workflow.live.nextRun, workflow.live.timezone) }}</span>
        </p>
      </div>
      <button v-if="workflow.state === 'running' || (workflow.state === 'needs_check' && workflow.live)" class="btn" :disabled="busy || isRemote" @click="order('pause')">Tạm dừng</button>
      <button v-if="workflow.state === 'paused' && canPublish" class="btn" :disabled="busy || isRemote" @click="order('resume')">Bật lại</button>
      <button v-if="latest" class="btn" :disabled="busy || isTesting || unsaved.length > 0" @click="startTest">{{ isTesting ? 'Đang chạy thử…' : `Chạy thử v${latest.number}` }}</button>
      <button v-if="latest && canPublish" class="btn-main" :disabled="busy || isRemote || !!blocked" @click="isApproving = true">Duyệt và bật tự động v{{ latest.number }}</button>
      <button v-else-if="latest" class="btn-main" :disabled="busy || !!blocked" @click="isAsking = true">Gửi yêu cầu duyệt v{{ latest.number }}</button>
    </div>
    <p v-if="workflow.notice" role="alert" class="mb-4 rounded-lg border border-warn/40 bg-warn/10 px-4 py-3 text-warn">{{ workflow.notice }} <span v-if="workflow.syncedAt">Lần đọc n8n gần nhất: {{ zoned(workflow.syncedAt, zone) }}.</span></p>
    <p v-if="lastProblem && !isRemote" role="alert" class="mb-4 rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-bad">Thao tác gần nhất không thành công: {{ lastProblem }}</p>
    <p v-if="workflow.review" class="mb-4 rounded-lg border border-line bg-raised px-4 py-3">{{ workflow.isOwner ? `Đã gửi v${workflow.revisions.find((item: any) => item.id === workflow.review.revisionId)?.number} cho ${workflow.review.approver} duyệt.` : `${workflow.owner} nhờ bạn duyệt phiên bản này. Bạn chỉ xem được đúng phiên bản được gửi.` }}</p>
    <p v-if="blocked && latest && !isLive" class="mb-4 text-xs text-soft">{{ canPublish ? 'Chưa bật được' : 'Chưa gửi duyệt được' }}: {{ blocked }}</p>
    <p v-if="notice" role="status" class="mb-4 rounded-lg border border-line bg-raised px-4 py-3">{{ notice }}</p>
    <AppError class="mb-4" :error="actionError" />
    <div class="grid grid-cols-[minmax(0,1fr)] items-start gap-4" :class="workflow.isOwner && 'xl:grid-cols-[minmax(0,1fr)_23rem]'">
      <div class="min-w-0 space-y-4">
        <CodeJobs v-if="isCode && workflow.isOwner && workflow.live" :workflow-id="id" :is-running="workflow.state === 'running'" :has-hook-key="workflow.hasHookKey" :zone="zone" @changed="reload" @latest="job = $event" />
        <section v-if="draft" class="panel overflow-hidden" aria-label="Sơ đồ">
          <FlowCanvas :class="isCode ? 'h-88' : 'h-60'" :columns="diagram" :selected="selected" @pick="selected = $event" />
          <p v-if="latest.nextRun && !unsaved.length" class="border-t border-line px-5 py-3 text-xs text-soft">Nếu được bật, lần chạy tiếp theo là {{ zoned(latest.nextRun, draft.timezone) }}, báo cáo các đơn từ {{ zoned(latest.period.from, draft.timezone) }} đến trước {{ zoned(latest.period.to, draft.timezone) }}.</p>
          <div v-if="unsaved.length || recent.length" class="border-t border-line p-5" role="group" aria-label="Khác biệt">
            <p class="label">{{ unsaved.length ? `Thay đổi chưa lưu so với v${latest.number}` : `v${latest.number} khác v${previous.number}` }}</p>
            <ul class="space-y-1"><li v-for="change in unsaved.length ? unsaved : recent" :key="change.label + change.after">{{ change.label }}: <span class="text-bad line-through">{{ change.before }}</span> → <b class="text-ok">{{ change.after }}</b></li></ul>
            <div v-if="unsaved.length" class="mt-3 flex gap-3"><button class="btn-main" :disabled="busy" @click="save">Lưu thành v{{ latest.number + 1 }}</button><button class="btn" @click="discard">Bỏ thay đổi</button></div>
          </div>
        </section>
        <p v-else class="panel p-8 text-center text-soft">{{ active ? 'AI đang soạn kế hoạch…' : 'Chưa có kế hoạch. Hãy trả lời hoặc mô tả lại ở khung bên cạnh.' }}</p>

        <section v-if="draft && selected" class="panel p-5" aria-label="Cấu hình bước">
          <fieldset :disabled="!workflow.isOwner" class="space-y-4">
            <template v-if="selected === 'trigger'">
              <h2>Khi nào chạy</h2>
              <div class="grid gap-4 sm:grid-cols-3">
                <label v-if="draft.trigger.kind === 'daily'"><span class="label">Giờ chạy</span><input v-model="draft.trigger.time" type="time" class="field" required /></label>
                <label><span class="label">Múi giờ</span><input v-model.trim="draft.timezone" class="field" list="zones" /><datalist id="zones"><option v-for="name in zones" :key="name" :value="name" /></datalist></label>
                <label><span class="label">Tên quy trình</span><input v-model="draft.name" class="field" maxlength="100" /></label>
              </div>
              <p v-if="draft.trigger.kind === 'code'" class="text-soft">Sau khi bật, bạn giao việc ngay trên trang này. Nút “Khi có commit, webhook” cho sẵn Git hook và lệnh gọi từ chương trình khác.</p>
              <div v-if="workflow.webhookUrl && draft.trigger.kind === 'webhook'"><span class="label">Địa chỉ webhook (chỉ dùng trên máy này, hoạt động sau khi bật)</span><div class="flex gap-2"><code class="field min-w-0 flex-1 truncate">{{ workflow.webhookUrl }}</code><button type="button" class="btn" @click="copy">Chép</button></div><p class="mt-2 text-xs text-soft">Gửi POST với JSON gồm <code>reportDate</code> (YYYY-MM-DD) và <code>orders</code>, mỗi đơn có <code>status</code>, <code>amountVnd</code>, <code>paidAt</code>.</p></div>
            </template>
            <template v-else-if="step">
              <h2>{{ stepLabels[step.kind] }}</h2><p class="text-soft">{{ about[step.kind] }}</p>
              <label v-if="step.kind === 'readOrders'" class="block max-w-md"><span class="label">Nguồn đơn hàng</span><select v-model="step.source" class="field"><option :value="null">Chưa chọn</option><option v-for="item in choices('orders_http')" :key="item.id" :value="item.alias">{{ item.label }}</option></select></label>
              <label v-if="step.kind === 'telegramSend'" class="block max-w-md"><span class="label">Nhóm nhận tin</span><select v-model="step.target" class="field"><option :value="null">Chưa chọn</option><option v-for="item in choices('telegram')" :key="item.id" :value="item.alias">{{ item.label }}</option></select></label>
              <p v-if="needsConnection(step) && workflow.isOwner && setup && !choices(step.kind === 'readOrders' ? 'orders_http' : 'telegram').length" class="text-xs text-warn">Bạn chưa có kết nối loại này. {{ canPublish ? 'Hãy thêm ở nút Kết nối trên trang danh sách.' : 'Hãy nhờ quản trị viên thêm và chia sẻ cho bạn.' }} Bạn vẫn chạy thử được với dữ liệu mẫu.</p>
              <label v-if="step.kind === 'formatSalesReport'" class="block max-w-md"><span class="label">Tiêu đề tin</span><input v-model="step.title" class="field" maxlength="100" /></label>
              <div v-if="step.kind === 'agentTask'" class="grid gap-4 sm:grid-cols-2">
                <label><span class="label">Dự án</span><select v-model="step.project" class="field"><option :value="null">Chưa chọn</option><option v-for="item in setup?.projects" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
                <label><span class="label">Agent</span><select v-model="step.agent" class="field"><option v-for="(name, slug) in agentNames" :key="slug" :value="slug">{{ name }}</option></select></label>
                <p v-if="workflow.isOwner && setup && !setup.projects.length" class="text-xs text-warn">Bạn chưa có dự án nào. Hãy kết nối một thư mục ở <RouterLink class="link" to="/studio">Development Studio</RouterLink>.</p>
              </div>
              <div v-if="step.kind === 'runChecks'" class="grid gap-4 sm:grid-cols-2">
                <label><span class="label">Môi trường</span><select v-model="step.environment" class="field"><option v-for="(name, key) in environments" :key="key" :value="key">{{ name }}</option></select></label>
                <label><span class="label">Số lần AI được sửa lại</span><input v-model.number="step.maxFixes" type="number" min="0" max="5" step="1" class="field" /></label>
                <label><span class="label">Lệnh chuẩn bị (có mạng, để trống nếu không cần)</span><input :value="step.setup" class="field font-mono" maxlength="500" @change="step.setup = typed($event)" /></label>
                <label><span class="label">Lệnh test (không có mạng)</span><input :value="step.test" class="field font-mono" maxlength="500" @change="step.test = typed($event)" /></label>
              </div>
              <div v-if="step.kind === 'onlyIf'" class="flex flex-wrap items-end gap-3">
                <label><span class="label">Giá trị</span><select v-model="step.field" class="field"><option value="count">Số đơn</option><option value="totalVnd">Tổng doanh thu</option></select></label>
                <label><span class="label">So sánh</span><select v-model="step.operator" class="field"><option value="atLeast">ít nhất</option><option value="atMost">nhiều nhất</option></select></label>
                <label><span class="label">Mức</span><input v-model.number="step.value" type="number" min="0" step="1" class="field" /></label><button type="button" class="btn-bad" @click="removeStep(step)">Bỏ điều kiện</button>
              </div>
              <button v-if="step.kind === 'countAndSumVnd' && !hasCondition" type="button" class="btn" @click="addCondition">Thêm điều kiện sau bước này</button>
              <div v-if="flow" class="grid gap-4 lg:grid-cols-2"><div v-for="[label, value] in ([['Dữ liệu vào', flow.input], ['Dữ liệu ra', flow.output]] as const)" :key="label" class="min-w-0"><span class="label">{{ label }} (mẫu: {{ shownScenario.label }})</span><pre class="max-h-72 overflow-auto rounded-lg bg-page p-3 text-xs">{{ value ? JSON.stringify(value, null, 2) : 'Không có, vì đây là bước đầu hoặc quy trình đã dừng trước đó.' }}</pre></div></div>
              <p v-else class="text-xs text-soft">Chạy thử phiên bản này để xem dữ liệu vào và ra của từng bước.</p>
            </template>
          </fieldset>
        </section>

        <section class="panel" aria-label="Chi tiết">
          <div class="flex gap-1 border-b border-line p-2" role="tablist"><button v-for="[key, label] in tabs" :key="key" role="tab" :aria-selected="tab === key" class="rounded-lg px-4 py-2" :class="tab === key ? 'bg-raised text-ink' : 'text-soft hover:text-ink'" @click="tab = key">{{ label }}</button></div>
          <div v-if="tab === 'test'" class="space-y-4 p-5">
            <p v-if="!result" class="text-soft">Phiên bản này chưa được chạy thử. Lượt thử dùng dữ liệu mẫu và không gửi gì ra ngoài.</p>
            <p v-else-if="result.status === 'running'" role="status" class="text-soft">Đang chạy trên n8n thử…</p>
            <template v-else>
              <p :class="result.status === 'passed' ? 'text-ok' : 'text-bad'"><b>{{ result.status === 'passed' ? 'Thử đạt' : 'Thử không đạt' }}</b> <span class="text-soft">lúc {{ zoned(result.finishedAt, zone) }}, {{ result.startedBy.fullName }}</span><span v-if="result.error" class="block">{{ result.error }}</span></p>
              <p v-if="latest?.status === 'stale'" class="text-warn">Lượt thử này không còn giá trị vì lịch, kết nối hoặc nội dung đã đổi.</p>
              <template v-if="result.result">
                <p class="text-xs text-soft">{{ isCode ? 'Phần điều phối' : 'Phần tính toán' }} đã chạy trên n8n thử, <template v-if="result.result.clock">với đồng hồ giả định {{ zoned(result.result.clock, latest.plan.timezone) }}</template><template v-else>chưa gọi AI và chưa chạy lệnh nào</template>.<template v-if="result.result.replacedTrigger || result.result.replacedSteps.length"> Được mô phỏng: {{ [result.result.replacedTrigger && 'lịch chạy', ...result.result.replacedSteps.map((name: string) => stepLabels[latest.plan.steps.find((item: Step) => item.id === name)?.kind])].filter(Boolean).join(', ') }}.</template></p>
                <div class="flex flex-wrap gap-2" role="group" aria-label="Trường hợp thử"><button v-for="item in result.result.scenarios" :key="item.key" class="rounded-lg border px-4 py-2 text-left" :class="scenario === item.key ? 'border-brand-2 bg-raised' : 'border-line'" :aria-pressed="scenario === item.key" @click="scenario = item.key"><b class="block"><span :class="item.ok ? 'text-ok' : 'text-bad'">{{ item.ok ? 'Đạt' : 'Lỗi' }}</span> {{ item.label }}</b><span class="text-xs text-soft">{{ item.isRefused ? isCode ? 'Dừng lại và báo lỗi' : 'Bị từ chối, không có báo cáo' : summaryOf(item) }}{{ item.skipped ? ', dừng ở điều kiện' : '' }}</span></button></div>
                <div v-if="message" class="max-w-md rounded-lg border border-line bg-page p-4"><p class="mb-2 flex items-center justify-between text-xs text-soft">Tin nhắn dự kiến<span class="rounded-md bg-warn/15 px-2 py-0.5 font-medium text-warn">Chưa gửi</span></p><p class="whitespace-pre-line">{{ message }}</p></div>
                <pre v-else-if="shownScenario && !shownScenario.isRefused && !shownScenario.skipped" class="max-w-md rounded-lg bg-page p-4 text-xs">{{ JSON.stringify(shownScenario.steps[latest.plan.steps.at(-1).id], null, 2) }}</pre>
              </template>
            </template>
          </div>
          <div v-else-if="tab === 'versions'" class="relative overflow-x-auto">
            <table class="table"><thead><tr><th>Phiên bản</th><th>Trạng thái</th><th>Nội dung</th><th>Duyệt</th><th><span class="sr-only">Thao tác</span></th></tr></thead><tbody>
              <tr v-for="item in workflow.revisions" :key="item.id"><td class="whitespace-nowrap"><b>v{{ item.number }}</b><span v-if="workflow.live?.revisionId === item.id" class="ml-2 text-xs text-ok">bản vận hành</span><span class="block text-xs text-soft">{{ zoned(item.createdAt, zone) }}</span></td><td><AppBadge :of="revisionStatus" :value="item.status" /></td><td>{{ triggerText(item.plan) }}<span class="block text-xs text-soft">{{ revisionOrigin[item.origin] }}, {{ item.createdBy }}</span></td>
                <td><span v-for="approval in item.approvals" :key="approval.id" class="block text-xs">{{ approval.approvedBy }}, {{ zoned(approval.createdAt, zone) }}</span></td>
                <td class="space-x-3 text-right whitespace-nowrap"><template v-if="item.id !== latest.id"><button class="link" @click="compared = item.id">So với bản mới nhất</button><button v-if="workflow.isOwner" class="link" :disabled="busy" @click="restore(item.id)">Quay lại v{{ item.number }}</button></template><button class="link" :disabled="busy" @click="exported(item.id, item.number)">Tải JSON</button></td></tr>
            </tbody></table>
          </div>
          <div v-else class="p-5">
            <AppError :error="historyError" />
            <template v-if="history">
              <p class="mb-3 text-xs text-soft">Chỉ gồm lượt chạy thật. Đọc từ n8n lần cuối: {{ zoned(history.syncedAt, zone) }}.</p>
              <div v-if="history.items.length" class="overflow-x-auto"><table class="table"><thead><tr><th>Bắt đầu</th><th>Trạng thái</th><th>Thời lượng</th><th>Dừng ở bước</th></tr></thead><tbody><tr v-for="item in history.items" :key="item.id"><td class="whitespace-nowrap">{{ zoned(item.startedAt, zone) }}</td><td><AppBadge :of="executionStatus" :value="item.status" /></td><td>{{ duration(item) }}</td><td>{{ item.failedStep ?? (item.status === 'error' ? 'Xem trong n8n' : '') }}</td></tr></tbody></table></div>
              <p v-else class="text-soft">Chưa có lượt chạy nào.</p>
              <AppPager v-model="page" :total="history.total" :size="20" />
            </template>
          </div>
        </section>
      </div>
      <section v-if="workflow.isOwner" class="panel p-4" aria-label="Trao đổi với AI">
        <div class="mb-4 max-h-[28rem] space-y-4 overflow-auto"><p v-if="!chats.length" class="text-soft">Gõ thay đổi bằng tiếng Việt, ví dụ “Đổi giờ thành 8 giờ 30, còn lại giữ nguyên.” Mỗi lần sửa tạo một phiên bản mới.</p>
          <article v-for="item in chats" :key="item.id" class="space-y-2"><p class="rounded-lg bg-raised px-3 py-2 whitespace-pre-wrap">{{ item.request }}</p><p v-if="item.status === 'running'" role="status" class="text-soft">AI đang soạn…</p><p v-if="item.answer" class="whitespace-pre-wrap">{{ item.answer }}</p><ul v-if="item.questions.length" class="list-disc pl-5"><li v-for="question in item.questions" :key="question">{{ question }}</li></ul><p v-if="item.error" class="text-bad">{{ item.error }}</p></article></div>
        <p v-if="unsaved.length" class="mb-3 text-xs text-warn">Lưu hoặc bỏ thay đổi trong sơ đồ trước khi nhờ AI sửa tiếp.</p>
        <AskAi v-model="text" :busy="busy || active?.kind === 'design' || unsaved.length > 0" :cloud-allowed="workflow.cloudAllowed" submit-label="Gửi cho AI" placeholder="Bạn muốn đổi gì?" @consent="setConsent" @send="ask" />
      </section>
    </div>

    <AppModal v-if="isApproving" :title="`Duyệt và bật v${latest.number}`" @close="isApproving = false">
      <dl class="grid gap-x-6 gap-y-3 sm:grid-cols-[9rem_1fr]">
        <dt class="text-soft">Phiên bản</dt><dd>v{{ latest.number }}, soạn bởi {{ latest.createdBy }}<span v-if="workflow.live && workflow.live.revisionId !== latest.id">, thay cho v{{ workflow.live.number }}</span></dd>
        <dt class="text-soft">Khi nào chạy</dt><dd>{{ triggerText(latest.plan) }}, múi giờ {{ latest.plan.timezone }}<span v-if="latest.nextRun">. Lần đầu: {{ zoned(latest.nextRun, latest.plan.timezone) }}</span></dd>
        <template v-if="isCode">
          <dt class="text-soft">Dự án</dt><dd>{{ latest.connections[0]?.label }}, do {{ agentNames[latest.plan.steps[0].agent] }} sửa trên bản sao</dd>
          <dt class="text-soft">Lệnh sẽ chạy</dt><dd><code v-if="latest.plan.steps[1].setup" class="block">{{ latest.plan.steps[1].setup }}</code><code class="block">{{ latest.plan.steps[1].test }}</code><span class="text-xs text-soft">trong container {{ environments[latest.plan.steps[1].environment] }}, AI sửa lại tối đa {{ latest.plan.steps[1].maxFixes }} lần</span></dd>
          <dt class="text-soft">Kết thúc</dt><dd>{{ isAutomatic ? 'Test đạt thì tự động nhận thay đổi, test hỏng thì chờ bạn xem.' : 'Chờ bạn duyệt.' }} Không tự ghi vào thư mục, commit hay push.</dd>
          <dt class="text-soft">Dữ liệu ra ngoài</dt><dd>Nếu Agent dùng model đám mây, file mà Agent đọc và phần cuối kết quả test được gửi tới nhà cung cấp, theo quyền bạn đã cấp cho dự án.</dd>
        </template>
        <template v-else>
        <dt class="text-soft">Nguồn</dt><dd><template v-for="item in latest.connections.filter((row: any) => row.kind === 'orders_http')" :key="item.stepId">{{ item.label }} ({{ item.host }})</template><template v-if="latest.plan.trigger.kind === 'webhook'">Dữ liệu trong yêu cầu gửi tới webhook trên máy này</template></dd>
        <dt class="text-soft">Đích</dt><dd><template v-for="item in latest.connections.filter((row: any) => row.kind === 'telegram')" :key="item.stepId">{{ item.label }} trên Telegram</template><template v-if="latest.plan.trigger.kind === 'webhook'">Trả JSON cho nơi gọi webhook</template></dd>
        <dt class="text-soft">Dữ liệu ra ngoài</dt><dd>{{ latest.plan.trigger.kind === 'webhook' ? 'Ngày, số đơn và tổng doanh thu. Không gửi đi nơi khác.' : 'Ngày, số đơn và tổng doanh thu được gửi tới Telegram. Danh sách đơn không được gửi.' }}</dd>
        </template>
        <template v-if="message"><dt class="text-soft">Nội dung mẫu</dt><dd class="whitespace-pre-line">{{ message }}</dd></template>
      </dl>
      <AppError class="mt-4" :error="actionError" />
      <button class="btn-main mt-6 w-full" :disabled="busy" @click="approve">Duyệt và bật tự động v{{ latest.number }}</button>
    </AppModal>
    <AppModal v-if="isAsking" :title="`Gửi yêu cầu duyệt v${latest.number}`" @close="isAsking = false">
      <form class="space-y-4" @submit.prevent="requestReview"><p class="text-soft">Người duyệt chỉ xem được đúng phiên bản này. Nếu bạn sửa tiếp, hãy gửi lại.</p>
        <label class="block"><span class="label">Người duyệt</span><select v-model="approverId" class="field" required><option value="" disabled>Chọn người duyệt</option><option v-for="person in approvers" :key="person.id" :value="person.id">{{ person.fullName }}</option></select></label>
        <AppError :error="actionError" /><button class="btn-main w-full" :disabled="busy">Gửi yêu cầu</button></form>
    </AppModal>
  </LoadState>
</template>
