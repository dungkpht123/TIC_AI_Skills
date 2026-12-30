<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef } from 'vue';
import { useRoute } from 'vue-router';
import AppBadge from '@/components/AppBadge.vue';
import AppError from '@/components/AppError.vue';
import DiffView from '@/components/DiffView.vue';
import LoadState from '@/components/LoadState.vue';
import { api, ApiError, query } from '@/lib/api';
import { allow, canConnect, isRefusal, pickFolder, readFileList, readFolder, rememberedFolder, rememberFolder, upload, writeBack } from '@/lib/folder';
import { runStatus } from '@/lib/labels';
import { useAction, useLoad } from '@/lib/use';

const id = String(useRoute().params.id);
const { data: project, error, loading, reload } = useLoad(() => api('GET', `/studio/projects/${id}`));
const { data: agents, error: agentsError } = useLoad(() => api<any[]>('GET', '/ai/agents'));
const { busy, error: actionError, act } = useAction();
const notice = ref('');

// Files
const filter = ref('');
const SHOWN = 500;
const matching = computed(() => (project.value?.files ?? []).filter((file: any) => file.path.toLowerCase().includes(filter.value.toLowerCase())));
const marks: Record<string, [string, string, string]> = { added: ['A', 'text-ok', 'mới'], modified: ['M', 'text-warn', 'đã sửa'], deleted: ['D', 'text-bad', 'đã xoá'] };
const unwritten = computed(() => (project.value?.files ?? []).filter((file: any) => file.state !== 'same').length);
interface View { title: string; before: string | null; after: string | null; isDiff: boolean; changeId?: string }
const view = shallowRef<View | null>(null);
let latest = 0;
/** A slow old answer never replaces a newer choice. */
async function show(load: () => Promise<View>) {
  const current = ++latest;
  await act(async () => { const next = await load(); if (current === latest) view.value = next; });
}
const openFile = (path: string) => show(async () => {
  const { content, diskContent } = await api('GET', `/studio/projects/${id}/file?${query({ path })}`);
  return { title: path, before: diskContent, after: content, isDiff: content !== diskContent };
});
const openChange = (changeId: string) => show(async () => {
  const { path, before, after } = await api('GET', `/studio/changes/${changeId}`);
  return { title: path, before, after, isDiff: true, changeId };
});

// Requests
const agentId = ref('');
const text = ref('');
const agent = computed(() => agents.value?.find((item) => item.id === agentId.value));
const provider = computed(() => agent.value?.primaryModel?.provider);
const needsConsent = computed(() => provider.value && provider.value.slug !== 'ollama' && !project.value?.cloudAllowed);
const running = computed(() => project.value?.runs.find((run: any) => run.status === 'running'));
const pending = computed(() => (project.value?.runs ?? []).flatMap((run: any) => run.changes).filter((change: any) => change.decision === 'proposed'));
const setConsent = (cloudAllowed: boolean) => act(async () => { await api('PATCH', `/studio/projects/${id}`, { cloudAllowed }); await reload(); });
async function send() {
  await act(async () => { await api('POST', `/studio/projects/${id}/runs`, { agentId: agentId.value, request: text.value }); text.value = ''; });
  await reload();
}
const stop = () => act(async () => { await api('POST', `/studio/runs/${running.value.id}/cancel`); await reload(); });

let isPolling = false;
const timer = window.setInterval(async () => {
  if (!running.value || isPolling) return;
  isPolling = true;
  try {
    const run = await api('GET', `/studio/runs/${running.value.id}`);
    if (run.status === 'running') project.value = { ...project.value, runs: project.value.runs.map((item: any) => (item.id === run.id ? run : item)) };
    else {
      await reload();
      if (run.changes.length) await openChange(run.changes[0].id);
    }
  } catch { /* The next tick tries again. */ } finally { isPolling = false; }
}, 1000);
onScopeDispose(() => clearInterval(timer));

async function decide(changes: any[], accept: boolean) {
  await act(async () => { for (const change of changes) await api('POST', `/studio/changes/${change.id}/decision`, { accept }); });
  await reload();
}
const viewed = computed(() => (project.value?.runs ?? []).flatMap((run: any) => run.changes).find((change: any) => change.id === view.value?.changeId));

// The folder on disk
async function folderFor(mode: 'read' | 'readwrite'): Promise<FileSystemDirectoryHandle | null> {
  let folder = await rememberedFolder(id);
  if (!folder) {
    folder = await pickFolder();
    if (folder.name !== project.value.name && !confirm(`Thư mục "${folder.name}" khác tên dự án "${project.value.name}". Vẫn dùng thư mục này?`)) return null;
  }
  if (!(await allow(folder, mode))) return null;
  await rememberFolder(id, folder);
  return folder;
}
const onDisk = (run: () => Promise<string>) => act(async () => {
  notice.value = '';
  try { notice.value = await run(); } catch (caught) {
    if (isRefusal(caught)) return;
    throw caught instanceof ApiError ? caught : new ApiError(0, 'FOLDER', 'Không truy cập được thư mục. Thư mục có thể đã bị đổi tên hoặc di chuyển.', []);
  } finally { await reload(); }
});
const write = () => onDisk(async () => {
  const folder = await folderFor('readwrite');
  if (!folder) return '';
  const { written, conflicts, failed } = await writeBack(id, folder);
  return [`Đã ghi ${written.length} file vào thư mục ${folder.name}.`,
    conflicts.length && `Không ghi vì file trên máy đã thay đổi: ${conflicts.join(', ')}. Muốn giữ bản trên máy, hãy hoàn tác thay đổi của AI rồi bấm Đọc lại thư mục.`, failed.length && `Không ghi được: ${failed.join(', ')}.`].filter(Boolean).join(' ');
});
async function sync(scan: () => ReturnType<typeof readFolder>) {
  const { skipped, conflicts } = await upload(id, await scan());
  view.value = null;
  return `Đã đọc lại thư mục, bỏ qua ${skipped.length} mục.${conflicts.length ? ` Các file này vừa sửa trên máy, vừa có thay đổi chưa ghi nên được giữ nguyên bản AI: ${conflicts.join(', ')}.` : ''}`;
}
const reread = () => onDisk(async () => {
  const folder = await folderFor('read');
  return folder ? sync(() => readFolder(folder)) : '';
});
const choose = (event: Event) => {
  const { files } = event.target as HTMLInputElement;
  if (files?.length) void onDisk(() => sync(() => readFileList(files)));
};
</script>
<template>
  <LoadState :loading="loading" :error="error ?? agentsError" :has-data="!!project && !!agents" @retry="reload">
    <div class="mb-4 flex flex-wrap items-center gap-3">
      <div class="mr-auto min-w-0"><RouterLink class="link text-xs" to="/studio">Development Studio</RouterLink><h1 class="truncate">{{ project.name }}</h1></div>
      <button v-if="canConnect()" class="btn" :disabled="busy || !!running" @click="reread">Đọc lại thư mục</button>
      <label v-else class="btn cursor-pointer">Đọc lại thư mục<input type="file" class="sr-only" webkitdirectory :disabled="busy || !!running" @change="choose" /></label>
      <a v-if="unwritten" class="btn" :href="`/api/v1/studio/projects/${id}/export`" download>Tải ZIP</a>
      <button v-if="canConnect()" class="btn-main" :disabled="busy || !unwritten" @click="write">Ghi {{ unwritten }} file vào thư mục</button>
    </div>
    <p v-if="notice" role="status" class="mb-4 rounded-lg border border-line bg-raised px-4 py-3">{{ notice }}</p>
    <AppError class="mb-4" :error="actionError" />
    <div class="grid gap-4 xl:h-[calc(100vh-11rem)] xl:grid-cols-[16rem_minmax(0,1fr)_25rem]">
      <section class="panel flex max-h-80 min-h-0 flex-col xl:max-h-none" aria-label="File">
        <div class="border-b border-line p-3"><input v-model="filter" type="search" class="field py-1" placeholder="Tìm file…" aria-label="Tìm file" /></div>
        <ul class="flex-1 overflow-auto p-2 font-mono text-xs">
          <li v-for="file in matching.slice(0, SHOWN)" :key="file.path"><button class="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-raised" :class="view?.title === file.path && 'bg-raised'" :title="file.path" @click="openFile(file.path)"><span class="min-w-0 flex-1 truncate" dir="rtl"><bdi>{{ file.path }}</bdi></span><b v-if="marks[file.state]" :class="marks[file.state]![1]" :aria-label="marks[file.state]![2]">{{ marks[file.state]![0] }}</b></button></li>
          <li v-if="matching.length > SHOWN" class="p-2 text-soft">Còn {{ matching.length - SHOWN }} file. Hãy gõ để lọc.</li>
          <li v-if="!matching.length" class="p-2 text-soft">Không có file nào.</li>
        </ul>
      </section>
      <section class="panel flex min-h-60 min-w-0 flex-col" aria-label="Nội dung">
        <template v-if="view">
          <div class="flex flex-wrap items-center gap-3 border-b border-line p-3">
            <code class="mr-auto min-w-0 text-xs break-all">{{ view.title }}</code>
            <template v-if="viewed && !running">
              <span v-if="viewed.decision !== 'proposed'" class="text-xs text-soft">{{ viewed.decision === 'accepted' ? 'Đã chấp nhận' : 'Đã bỏ' }}</span>
              <button v-if="viewed.decision !== 'accepted'" class="btn-main px-3 py-1" :disabled="busy" @click="decide([viewed], true)">Chấp nhận</button>
              <button v-if="viewed.decision !== 'rejected'" class="btn-bad px-3 py-1" :disabled="busy" @click="decide([viewed], false)">{{ viewed.decision === 'accepted' ? 'Hoàn tác' : 'Bỏ' }}</button>
            </template>
          </div>
          <DiffView v-if="view.isDiff" class="flex-1" :before="view.before" :after="view.after" />
          <pre v-else class="flex-1 overflow-auto p-4 text-xs leading-5">{{ view.after }}</pre>
        </template>
        <p v-else class="m-auto p-8 text-center text-soft">Chọn một file để xem, hoặc giao việc cho AI ở khung bên cạnh.</p>
      </section>
      <section class="panel flex min-h-0 flex-col" aria-label="Giao việc cho AI">
        <div class="flex-1 space-y-4 overflow-auto p-4">
          <p v-if="!project.runs.length" class="text-soft">Ví dụ: “Thêm ô tìm kiếm sản phẩm theo tên”, “Thiết kế lại trang đăng nhập cho dễ dùng trên điện thoại”.</p>
          <article v-for="run in project.runs" :key="run.id" class="space-y-2 border-b border-line/50 pb-4 last:border-0">
            <p class="rounded-lg bg-raised px-3 py-2 whitespace-pre-wrap">{{ run.request }}</p>
            <div class="flex flex-wrap items-center gap-2 text-xs text-soft"><AppBadge :of="runStatus" :value="run.status" />{{ run.modelIdentifier }}<span v-if="run.inputTokens">{{ run.inputTokens.toLocaleString('vi-VN') }} token vào, {{ run.outputTokens.toLocaleString('vi-VN') }} token ra</span></div>
            <details v-if="run.steps.length" :open="run.status === 'running'"><summary class="text-xs text-soft">{{ run.steps.length }} bước</summary><ol class="mt-1 max-h-40 overflow-auto pl-4 text-xs text-soft"><li v-for="(step, index) in run.steps" :key="index" class="break-all">{{ step }}</li></ol></details>
            <p v-if="run.answer" class="whitespace-pre-wrap">{{ run.answer }}</p><p v-if="run.error" class="text-bad">{{ run.error }}</p>
            <ul v-if="run.changes.length" class="rounded-lg border border-line text-xs">
              <li v-for="change in run.changes" :key="change.id" class="flex items-center gap-2 px-3 py-1.5"><b :class="marks[change.kind]![1]" :aria-label="marks[change.kind]![2]">{{ marks[change.kind]![0] }}</b><button class="link min-w-0 flex-1 truncate text-left font-mono" @click="openChange(change.id)">{{ change.path }}</button><span class="text-soft">{{ { proposed: 'Chờ duyệt', accepted: 'Đã nhận', rejected: 'Đã bỏ' }[change.decision as string] }}</span></li>
            </ul>
          </article>
        </div>
        <form class="space-y-3 border-t border-line p-4" @submit.prevent="send">
          <div v-if="pending.length && !running" class="flex gap-2"><button type="button" class="btn-main flex-1" :disabled="busy" @click="decide(pending, true)">Chấp nhận tất cả ({{ pending.length }})</button><button type="button" class="btn-bad" :disabled="busy" @click="decide(pending, false)">Bỏ tất cả</button></div>
          <label class="block"><span class="label">Agent</span><select v-model="agentId" class="field" required><option value="" disabled>Chọn Agent</option><option v-for="item in agents" :key="item.id" :value="item.id" :disabled="!item.primaryModel">{{ item.name }} ({{ item.primaryModel?.name ?? 'chưa có model' }})</option></select></label>
          <p v-if="!agents!.some((item) => item.primaryModel)" class="text-xs text-warn">Chưa Agent nào có model. Quản trị viên hãy phân công ở trang <RouterLink class="link" to="/ai">AI Sources</RouterLink>.</p>
          <div v-if="needsConsent" class="rounded-lg border border-warn/40 bg-warn/10 p-3 text-xs text-warn">{{ provider.name }} chạy ngoài máy bạn. Nội dung các file mà Agent đọc sẽ được gửi tới nhà cung cấp này.<button type="button" class="btn mt-2 w-full" :disabled="busy" @click="setConsent(true)">Cho phép với dự án này</button></div>
          <p v-else-if="project.cloudAllowed" class="text-xs text-soft">Dự án được phép gửi file tới model đám mây. <button type="button" class="link" :disabled="busy" @click="setConsent(false)">Thu hồi</button></p>
          <label class="block"><span class="label">Yêu cầu</span><textarea v-model="text" class="field" rows="4" maxlength="8000" required :disabled="!!running" /></label>
          <button v-if="running" type="button" class="btn-bad w-full" @click="stop">Dừng Agent</button>
          <button v-else class="btn-main w-full" :disabled="busy || needsConsent || !!pending.length">{{ pending.length ? 'Duyệt thay đổi trước khi giao việc mới' : 'Giao việc' }}</button>
        </form>
      </section>
    </div>
  </LoadState>
</template>
