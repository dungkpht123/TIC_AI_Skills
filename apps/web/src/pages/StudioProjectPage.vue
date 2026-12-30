<script setup lang="ts">
import { structuredPatch } from 'diff';
import { computed, nextTick, onScopeDispose, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import AppBadge from '@/components/AppBadge.vue';
import AppError from '@/components/AppError.vue';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';
import CodeView from '@/components/CodeView.vue';
import DiffView from '@/components/DiffView.vue';
import FileBadge from '@/components/FileBadge.vue';
import FlowCanvas from '@/components/FlowCanvas.vue';
import LoadState from '@/components/LoadState.vue';
import { api, ApiError, query } from '@/lib/api';
import { runFlow } from '@/lib/flow';
import { allow, canConnect, isRefusal, pickFolder, readFileList, readFolder, rememberedFolder, rememberFolder, upload, writeBack } from '@/lib/folder';
import { extensionOf } from '@/lib/highlight';
import { runStatus, time } from '@/lib/labels';
import { buildPreview, type Preview } from '@/lib/preview';
import { searchable } from '@/lib/search';
import { useAction, useDebounced, useLoad } from '@/lib/use';

const id = String(useRoute().params.id);
const { data: project, error, loading, reload } = useLoad(() => api('GET', `/studio/projects/${id}`));
const { data: agents, error: agentsError } = useLoad(() => api<any[]>('GET', '/ai/agents'));
const { busy, error: actionError, act } = useAction();
const notice = ref('');

// Files
type Pane = 'files' | 'search' | 'diff';
const SHOWN = 500;
const files = computed<any[]>(() => project.value?.files ?? []);
const marks: Record<string, [string, string, string]> = { added: ['A', 'text-ok', 'mới'], modified: ['M', 'text-warn', 'đã sửa'], deleted: ['D', 'text-bad', 'đã xoá'] };
const changed = computed(() => files.value.filter((file) => file.state !== 'same'));
const unwritten = computed(() => changed.value.length);
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const closed = ref(new Set<string>());
interface Row { path: string; name: string; depth: number; isFolder: boolean; state?: string }
const folders = computed(() => new Set(files.value.flatMap(({ path }) => path.split('/').slice(0, -1).map((_: string, index: number, parts: string[]) => parts.slice(0, index + 1).join('/')))));
/** Folders first, then files, each in the order of their names. */
const rows = computed<Row[]>(() => {
  const children = new Map<string, Row[]>();
  const add = (path: string, isFolder: boolean, state?: string) => {
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    children.set(parent, [...(children.get(parent) ?? []), { path, name: nameOf(path), depth: path.split('/').length - 1, isFolder, state }]);
  };
  for (const path of folders.value) add(path, true);
  for (const file of files.value) add(file.path, false, file.state);
  const walk = (parent: string): Row[] => (children.get(parent) ?? []).sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name)).flatMap((row) => [row, ...(row.isFolder && !closed.value.has(row.path) ? walk(row.path) : [])]);
  return walk('');
});
function toggleFolder(path: string) { if (!closed.value.delete(path)) closed.value.add(path); }
const toggleAll = () => { closed.value = closed.value.size ? new Set() : new Set(folders.value); };

const pane = ref<Pane>('files');
const find = ref('');
const wanted = useDebounced(() => find.value.trim());
const { data: hits, error: findError } = useLoad<{ path: string; line: number; text: string }[]>(() => (wanted.value ? api('GET', `/studio/projects/${id}/search?${query({ q: wanted.value })}`) : Promise.resolve([])), [wanted]);

interface View { path: string; before: string | null; after: string | null; isDiff: boolean; changeId?: string }
const view = shallowRef<View | null>(null);
const showsCode = ref(false);
const line = ref(1);
const tabs = ref<string[]>([]);
let latest = 0;
/** A slow old answer never replaces a newer choice. */
async function show(load: () => Promise<View>, at = 1) {
  const current = ++latest;
  await act(async () => {
    const next = await load();
    if (current !== latest) return;
    view.value = next;
    showsCode.value = false;
    line.value = at;
    if (!tabs.value.includes(next.path)) tabs.value.push(next.path);
    if (isNarrow.value) isTree.value = false;
    if (isPhone.value) isChat.value = false;
  });
}
const openFile = (path: string, at = 1) => show(async () => {
  const { content, diskContent } = await api('GET', `/studio/projects/${id}/file?${query({ path })}`);
  return { path, before: diskContent, after: content, isDiff: content !== diskContent };
}, at);
const openChange = (changeId: string) => show(async () => {
  const { path, before, after } = await api('GET', `/studio/changes/${changeId}`);
  return { path, before, after, isDiff: true, changeId };
});
/** A tab can also show a proposed file that the project does not have yet. */
function openTab(path: string) {
  const change = pending.value.find((item: any) => item.path === path);
  if (change) return openChange(change.id);
  if (files.value.some((file) => file.path === path)) return openFile(path);
  const old = allChanges.value.findLast((item: any) => item.path === path);
  return old ? openChange(old.id) : closeTab(path);
}
function closeTab(path: string) {
  tabs.value = tabs.value.filter((item) => item !== path);
  if (view.value?.path !== path) return;
  latest++;
  view.value = null;
  const next = tabs.value.at(-1);
  if (next) void openTab(next);
}
const code = computed(() => view.value?.after ?? view.value?.before ?? '');
const copy = () => act(async () => { await navigator.clipboard.writeText(code.value); notice.value = `Đã chép nội dung ${view.value!.path}.`; });

// Requests
const agentId = ref('');
const text = ref('');
const agent = computed(() => agents.value?.find((item) => item.id === agentId.value));
const provider = computed(() => agent.value?.primaryModel?.provider);
const needsConsent = computed(() => provider.value && provider.value.slug !== 'ollama' && !project.value?.cloudAllowed);
const running = computed(() => project.value?.runs.find((run: any) => run.status === 'running'));
const last = computed(() => project.value?.runs.at(-1));
const allChanges = computed<any[]>(() => (project.value?.runs ?? []).flatMap((run: any) => run.changes));
const pending = computed(() => allChanges.value.filter((change) => change.decision === 'proposed'));
const attached = ref('');
// The agent of the last request goes on; the first request goes to the programmer.
watch([project, agents], () => {
  if (agentId.value || !project.value || !agents.value) return;
  const usable = agents.value.filter((item) => item.primaryModel);
  agentId.value = (usable.find((item) => item.slug === last.value?.agentSlug) ?? usable.find((item) => item.slug === 'code') ?? usable[0])?.id ?? '';
});
const isAutomatic = computed<boolean>(() => !!project.value?.autoAccept);
const setAutomatic = (autoAccept: boolean) => act(async () => { await api('PATCH', `/studio/projects/${id}`, { autoAccept }); await reload(); });
const setConsent = (cloudAllowed: boolean) => act(async () => { await api('PATCH', `/studio/projects/${id}`, { cloudAllowed }); await reload(); });
const canSend = computed(() => !busy.value && !needsConsent.value && !running.value && !pending.value.length);
async function send() {
  if (!canSend.value) return;
  await act(async () => {
    // Asked now, because the browser shows its question only right after a click or a key.
    if (isAutomatic.value && canConnect()) {
      const folder = await rememberedFolder(id);
      if (folder) await allow(folder, 'readwrite').catch(() => false);
    }
    await api('POST', `/studio/projects/${id}/runs`, { agentId: agentId.value, request: text.value + (attached.value && `\n\nFile liên quan: ${attached.value}`) });
    text.value = '';
    attached.value = '';
    showFlow();
  });
  await reload();
}
const stop = () => act(async () => { await api('POST', `/studio/runs/${running.value.id}/cancel`); await reload(); });

let isPolling = false;
const timer = window.setInterval(async () => {
  if (!running.value || isPolling) return;
  isPolling = true;
  try {
    const { id: runId, steps } = running.value;
    let run = await api('GET', `/studio/runs/${runId}`);
    if (run.status === 'running' && isAutomatic.value && run.changes.length && run.steps.length !== steps.length) {
      // A new file: it goes to disk now, not at the end. The run may be over when that is done.
      await reload();
      await writeAlone();
      run = await api('GET', `/studio/runs/${runId}`);
    }
    if (run.status === 'running') project.value = { ...project.value, runs: project.value.runs.map((item: any) => (item.id === run.id ? run : item)) };
    else {
      await reload();
      if (run.question) answer();
      if (isAutomatic.value) await writeAlone();
      else if (run.changes.length) await openChange(run.changes[0].id);
    }
  } catch { /* The next tick tries again. */ } finally { isPolling = false; }
}, 1000);
onScopeDispose(() => clearInterval(timer));

async function decide(changes: any[], accept: boolean) {
  await act(async () => { for (const change of changes) await api('POST', `/studio/changes/${change.id}/decision`, { accept }); });
  await reload();
  if (isAutomatic.value) await writeAlone();
}
const viewed = computed(() => allChanges.value.find((change) => change.id === view.value?.changeId));

// The text of the changes that wait, for the numbers and for the preview
const texts = shallowRef(new Map<string, { path: string; before: string | null; after: string | null }>());
watch(pending, async (changes) => {
  const isNew = changes.filter((change) => !texts.value.has(change.id));
  if (!isNew.length) return;
  const loaded = await Promise.all(isNew.map((change) => api('GET', `/studio/changes/${change.id}`).catch(() => null)));
  texts.value = new Map([...texts.value, ...loaded.filter(Boolean).map((change) => [change.id, change] as const)]);
});
const sizes = computed(() => new Map([...texts.value].map(([changeId, { path, before, after }]) => {
  const lines = structuredPatch(path, path, before ?? '', after ?? '', '', '', { context: 0, timeout: 500 })?.hunks.flatMap((hunk) => hunk.lines) ?? [];
  return [changeId, [lines.filter((item) => item[0] === '+').length, lines.filter((item) => item[0] === '-').length] as const];
})));

// Preview: the project as it would be with every waiting change
const entry = computed(() => {
  const pages = [...new Set([...files.value.filter((file) => file.state !== 'deleted').map((file) => file.path), ...pending.value.filter((change) => change.kind === 'added').map((change) => change.path)])].filter((path) => ['html', 'htm'].includes(extensionOf(path)));
  return pages.find((path) => path === view.value?.path) ?? pages.sort((a, b) => Number(nameOf(b) === 'index.html') - Number(nameOf(a) === 'index.html') || a.length - b.length)[0];
});
const preview = shallowRef<Preview | null>(null);
let latestPreview = 0;
async function readProposed(path: string): Promise<string | null> {
  const change = pending.value.find((item) => item.path === path);
  if (change) return (texts.value.get(change.id) ?? (await api<{ after: string | null }>('GET', `/studio/changes/${change.id}`))).after;
  if (!files.value.some((file) => file.path === path && file.state !== 'deleted')) return null;
  return (await api('GET', `/studio/projects/${id}/file?${query({ path })}`)).content;
}
async function drawPreview() {
  const current = ++latestPreview;
  const next = entry.value ? await buildPreview(entry.value, readProposed).catch(() => null) : null;
  if (current === latestPreview) preview.value = next;
}

// Layout
const dock = ref<'preview' | 'activity'>('preview');
const isTree = ref(true);
const isDock = ref(false);
const isChat = ref(true);
const isExpanded = ref(false);
const dockHeight = ref('39%');
const codeSize = ref(14);
const work = useTemplateRef('work');
const thread = useTemplateRef('thread');
const isNarrow = ref(false);
const isPhone = ref(false);
function follow(width: number, state: typeof isNarrow, panel: typeof isTree) {
  const media = matchMedia(`(max-width:${width}px)`);
  const update = () => { state.value = media.matches; panel.value = !media.matches; };
  update();
  media.addEventListener('change', update);
  onScopeDispose(() => media.removeEventListener('change', update));
}
follow(1120, isNarrow, isTree);
follow(880, isPhone, isChat);
watch(isDock, (isOpen) => { if (!isOpen) isExpanded.value = false; });
// Once, when the project is there: a project with a page starts with its preview.
const stopWaiting = watch(project, (value) => { if (value) { isDock.value = !!entry.value && !isPhone.value; void nextTick(() => stopWaiting()); } });
watch([isDock, dock, entry, texts, () => files.value.map((file) => file.path + file.state).join(), () => pending.value.map((change) => change.id).join(), () => last.value?.status], () => { if (isDock.value && dock.value === 'preview') void drawPreview(); });
watch(() => project.value?.runs.length, async () => { await nextTick(); thread.value?.scrollTo(0, thread.value.scrollHeight); });
function choosePane(next: Pane) {
  if (pane.value === next && isTree.value) { isTree.value = false; return; }
  pane.value = next;
  isTree.value = true;
  if (isPhone.value) isChat.value = false;
}
function toggleChat() { isChat.value = !isChat.value; if (isPhone.value && isChat.value) isTree.value = false; }
function toggleDock(next: typeof dock.value) { if (isDock.value && dock.value === next) isDock.value = false; else { dock.value = next; isDock.value = true; } }
function resize(height: number) { dockHeight.value = `${Math.max(110, Math.min(height, work.value!.offsetHeight - 125))}px`; }
function drag(event: PointerEvent) { if ((event.currentTarget as Element).hasPointerCapture(event.pointerId)) resize(work.value!.getBoundingClientRect().bottom - event.clientY); }
const grab = (event: PointerEvent) => (event.currentTarget as Element).setPointerCapture(event.pointerId);
const nudge = (step: number) => resize((work.value!.lastElementChild as HTMLElement).offsetHeight + step);

const isSearching = ref(false);
const wish = ref('');
const quick = computed(() => files.value.filter((file) => searchable(file.path).includes(searchable(wish.value))).slice(0, 50));
function openQuick(path: string) { isSearching.value = false; void openFile(path); }
function keys(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || document.querySelector('dialog[open]')) return;
  const run = { k: () => { wish.value = ''; isSearching.value = true; }, b: () => { isTree.value = !isTree.value; }, i: toggleChat }[event.key.toLowerCase()];
  if (run) { event.preventDefault(); run(); }
}
document.addEventListener('keydown', keys);
onScopeDispose(() => document.removeEventListener('keydown', keys));

// Where the latest request stands
function lasted(run: any) {
  const seconds = Math.max(0, Math.round(((run.finishedAt ? Date.parse(run.finishedAt) : Date.now()) - Date.parse(run.createdAt)) / 1000));
  return seconds < 60 ? `${seconds} giây` : `${Math.floor(seconds / 60)} phút ${seconds % 60} giây`;
}
const flow = computed(() => {
  const run = last.value ?? null;
  const worker = run ? agents.value?.find((item) => item.slug === run.agentSlug) : agent.value;
  const model = worker?.primaryModel;
  return runFlow({
    run, agentName: worker?.name ?? run?.agentSlug ?? 'Chưa chọn Agent', model: run?.modelIdentifier ?? model?.name ?? 'Chưa có model',
    // The agent may have another model by now.
    provider: !run || model?.modelIdentifier === run.modelIdentifier ? model?.provider.name : undefined, lasted: run ? lasted(run) : '', isAutomatic: isAutomatic.value, unwritten: unwritten.value,
  });
});
function showFlow() { latest++; view.value = null; if (isPhone.value) isChat.value = false; }
const composer = useTemplateRef('composer');
function answer() { isChat.value = true; void nextTick(() => composer.value?.focus()); }
function pick(node: string) {
  if (node.startsWith('change:')) void openChange(node.slice('change:'.length));
  else if (node === 'folder') void write();
  else answer();
}
const activity = computed(() => (project.value?.runs ?? []).flatMap((run: any) => [{ at: run.createdAt, text: run.request.split('\n')[0], isRequest: true }, ...run.steps.map((step: string) => ({ at: '', text: step, isRequest: false }))]));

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
  return folder ? writeTo(folder) : '';
});
/** Without a question: only into a folder the person has already opened for writing. */
async function writeAlone() {
  if (!unwritten.value || !canConnect()) return;
  const folder = await rememberedFolder(id);
  if (folder && (await folder.queryPermission({ mode: 'readwrite' })) === 'granted') await onDisk(() => writeTo(folder));
}
async function writeTo(folder: FileSystemDirectoryHandle) {
  const { written, conflicts, failed } = await writeBack(id, folder);
  return [`Đã ghi ${written.length} file vào thư mục ${folder.name}.`,
    conflicts.length && `Không ghi vì file trên máy đã thay đổi: ${conflicts.join(', ')}. Muốn giữ bản trên máy, hãy hoàn tác thay đổi của AI rồi bấm Đọc lại thư mục.`, failed.length && `Không ghi được: ${failed.join(', ')}.`].filter(Boolean).join(' ');
}
async function sync(scan: () => ReturnType<typeof readFolder>) {
  const { skipped, conflicts } = await upload(id, await scan());
  latest++;
  view.value = null;
  tabs.value = [];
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
  <div class="h-dvh overflow-hidden bg-page" :class="!project || !agents || error || agentsError ? 'p-8' : ''">
  <LoadState :loading="loading" :error="error ?? agentsError" :has-data="!!project && !!agents" @retry="reload">
    <div class="flex h-full flex-col">
      <header class="flex min-h-13.5 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-side px-4 py-2">
        <RouterLink class="flex shrink-0 items-center gap-2 text-base font-semibold" to="/studio" title="Về danh sách dự án"><img src="/favicon.svg" alt="" class="size-7" /><span class="max-md:sr-only">Development Studio</span></RouterLink>
        <h1 class="flex min-w-0 items-center gap-2 border-l border-line pl-3 text-sm font-medium tracking-normal"><AppIcon name="folder" class="!size-4 text-soft" /><span class="truncate">{{ project.name }}</span></h1>
        <button class="mx-auto flex items-center gap-2 rounded-md border border-line bg-panel px-3 py-1.5 text-soft hover:text-ink lg:w-80" aria-label="Tìm file" @click="wish = ''; isSearching = true"><AppIcon name="search" class="!size-4" /><span class="max-lg:hidden">Tìm file…</span><kbd class="ml-auto rounded border border-line px-1.5 text-[11px] max-lg:hidden">Ctrl K</kbd></button>
        <button v-if="canConnect()" class="btn px-3 py-1.5" :disabled="busy || !!running" @click="reread">Đọc lại thư mục</button>
        <label v-else class="btn cursor-pointer px-3 py-1.5">Đọc lại thư mục<input type="file" class="sr-only" webkitdirectory :disabled="busy || !!running" @change="choose" /></label>
        <a v-if="unwritten" class="btn px-3 py-1.5" :href="`/api/v1/studio/projects/${id}/export`" download>Tải ZIP</a>
        <button v-if="canConnect() && unwritten" class="btn-main px-3 py-1.5" :disabled="busy" @click="write">Ghi {{ unwritten }} file vào thư mục</button>
        <div class="flex border-l border-line pl-2 max-md:hidden">
          <button class="tool" :class="isTree && 'text-ink'" :aria-pressed="isTree" aria-label="Cây file" title="Ẩn hoặc hiện cây file (Ctrl+B)" @click="isTree = !isTree"><AppIcon name="leftPanel" /></button>
          <button class="tool" :class="isDock && 'text-ink'" :aria-pressed="isDock" aria-label="Khung dưới" title="Ẩn hoặc hiện khung dưới" @click="isDock = !isDock"><AppIcon name="bottomPanel" /></button>
          <button class="tool" :class="isChat && 'text-ink'" :aria-pressed="isChat" aria-label="Trợ lý AI" title="Ẩn hoặc hiện trợ lý AI (Ctrl+I)" @click="toggleChat"><AppIcon name="rightPanel" /></button>
        </div>
      </header>
      <p v-if="notice" role="status" class="flex shrink-0 items-start gap-3 border-b border-line bg-raised px-4 py-2"><span class="mr-auto">{{ notice }}</span><button class="text-soft hover:text-ink" aria-label="Đóng thông báo" @click="notice = ''"><AppIcon name="close" class="!size-4" /></button></p>
      <AppError class="shrink-0 !rounded-none" :error="actionError" />

      <div class="relative flex min-h-0 flex-1">
        <nav class="flex w-12 shrink-0 flex-col items-center gap-2 border-r border-line bg-side py-3" aria-label="Công cụ">
          <button v-for="[key, icon, label] in ([['files', 'files', 'File dự án'], ['search', 'search', 'Tìm trong mã'], ['diff', 'diff', 'Thay đổi']] as const)" :key="key" class="rail" :class="isTree && pane === key && 'rail-on'" :aria-pressed="isTree && pane === key" :aria-label="label" :title="label" @click="choosePane(key)"><AppIcon :name="icon" /><span v-if="key === 'diff' && pending.length" class="absolute -right-0.5 -bottom-0.5 min-w-4 rounded-full bg-action px-1 text-center text-[10px] leading-4 text-white">{{ pending.length }}</span></button>
          <button class="rail" :class="isDock && dock === 'preview' && 'rail-on'" aria-label="Khung xem trước" title="Xem trước" @click="toggleDock('preview')"><AppIcon name="play" /></button>
          <button class="rail" :class="isDock && dock === 'activity' && 'rail-on'" aria-label="Khung hoạt động" title="Hoạt động" @click="toggleDock('activity')"><AppIcon name="activity" /></button>
          <button class="rail" :class="isChat && 'rail-on'" aria-label="Khung trợ lý" title="Trợ lý AI" @click="toggleChat"><AppIcon name="stars" /></button>
          <button class="rail mt-auto font-semibold" :aria-label="`Cỡ chữ mã nguồn: ${codeSize}`" title="Đổi cỡ chữ mã nguồn" @click="codeSize = codeSize >= 18 ? 12 : codeSize + 2">Aa</button>
        </nav>

        <section v-show="isTree" class="flex w-64 shrink-0 flex-col border-r border-line bg-panel max-[1120px]:absolute max-[1120px]:inset-y-0 max-[1120px]:left-12 max-[1120px]:z-20 max-[1120px]:shadow-2xl" aria-label="File">
          <div class="flex h-11.5 shrink-0 items-center gap-1 border-b border-line pr-2 pl-4"><h2 class="mr-auto text-sm">{{ { files: 'File dự án', search: 'Tìm trong mã', diff: 'Thay đổi' }[pane] }}</h2><button v-if="pane === 'files' && folders.size" class="tool" aria-label="Thu gọn hoặc mở mọi thư mục" title="Thu gọn hoặc mở mọi thư mục" @click="toggleAll"><AppIcon name="collapse" class="!size-4" /></button></div>
          <div v-if="pane === 'search'" class="p-3 pb-0"><input v-model="find" type="search" class="field py-1.5" maxlength="200" placeholder="Tìm trong mọi file…" aria-label="Nội dung cần tìm" /></div>
          <ul class="min-h-0 flex-1 overflow-auto p-2">
            <template v-if="pane === 'files'">
              <li v-for="row in rows.slice(0, SHOWN)" :key="row.path + row.isFolder"><button class="entry" :class="!row.isFolder && view?.path === row.path && 'bg-chosen'" :style="{ paddingLeft: `${row.depth * 0.9 + 0.5}rem` }" :title="row.path" :aria-expanded="row.isFolder ? !closed.has(row.path) : undefined" @click="row.isFolder ? toggleFolder(row.path) : openFile(row.path)">
                <template v-if="row.isFolder"><AppIcon :name="closed.has(row.path) ? 'right' : 'down'" class="!size-3.5 text-soft" /><AppIcon name="folder" class="!size-4 text-brand" /></template><FileBadge v-else :path="row.path" />
                <span class="min-w-0 flex-1 truncate" :class="row.state === 'deleted' && 'line-through opacity-60'">{{ row.name }}</span><b v-if="row.state && marks[row.state]" class="font-mono text-[11px]" :class="marks[row.state]![1]" :aria-label="marks[row.state]![2]">{{ marks[row.state]![0] }}</b></button></li>
              <li v-if="rows.length > SHOWN" class="p-2 text-xs text-soft">Còn {{ rows.length - SHOWN }} mục. Thu gọn bớt thư mục hoặc bấm Ctrl+K để tìm.</li>
              <li v-if="!rows.length" class="p-2 text-soft">Không có file nào.</li>
            </template>
            <template v-else-if="pane === 'search'">
              <li v-for="hit in hits" :key="hit.path + hit.line"><button class="entry flex-wrap" :title="hit.path" @click="openFile(hit.path, hit.line)"><FileBadge :path="hit.path" /><span class="min-w-0 flex-1 truncate">{{ nameOf(hit.path) }}</span><span class="text-xs text-soft">Dòng {{ hit.line }}</span><code class="w-full truncate pl-7 text-xs text-soft">{{ hit.text }}</code></button></li>
              <li v-if="findError" class="p-2 text-bad">{{ findError.message }}</li>
              <li v-else-if="!hits?.length" class="p-2 text-soft">{{ wanted ? 'Không tìm thấy.' : 'Gõ một từ có trong mã nguồn.' }}</li>
            </template>
            <template v-else>
              <li v-if="pending.length" class="px-2 py-1 text-xs text-soft">Chờ duyệt</li>
              <li v-for="change in pending" :key="change.id"><button class="entry" :class="view?.changeId === change.id && 'bg-chosen'" :title="change.path" @click="openChange(change.id)"><FileBadge :path="change.path" /><span class="min-w-0 flex-1 truncate">{{ nameOf(change.path) }}</span><b class="font-mono text-[11px]" :class="marks[change.kind]![1]" :aria-label="marks[change.kind]![2]">{{ marks[change.kind]![0] }}</b></button></li>
              <li v-if="changed.length" class="px-2 pt-3 pb-1 text-xs text-soft">Đã nhận, chưa ghi vào thư mục</li>
              <li v-for="file in changed" :key="file.path"><button class="entry" :title="file.path" @click="openFile(file.path)"><FileBadge :path="file.path" /><span class="min-w-0 flex-1 truncate">{{ nameOf(file.path) }}</span><b class="font-mono text-[11px]" :class="marks[file.state]![1]" :aria-label="marks[file.state]![2]">{{ marks[file.state]![0] }}</b></button></li>
              <li v-if="!pending.length && !changed.length" class="p-2 text-soft">Không có thay đổi nào.</li>
            </template>
          </ul>
        </section>

        <div ref="work" class="flex min-w-0 flex-1 flex-col">
          <section v-show="!isExpanded" class="flex min-h-0 flex-1 flex-col" aria-label="Nội dung">
            <div class="flex h-10.5 shrink-0 border-b border-line bg-side">
              <div class="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]"><button class="flex shrink-0 items-center gap-1.5 border-t-2 border-r border-r-line px-3" :class="view ? 'border-t-transparent text-soft hover:text-ink' : 'border-t-brand-2 bg-page'" :aria-pressed="!view" @click="showFlow"><AppIcon name="layers" class="!size-4" />Quy trình</button><div v-for="path in tabs" :key="path" class="flex shrink-0 items-center border-t-2 border-r border-r-line pr-1 pl-2" :class="view?.path === path ? 'border-t-brand-2 bg-page' : 'border-t-transparent text-soft'"><button class="flex items-center gap-1.5 px-1" :title="path" @click="openTab(path)"><FileBadge :path="path" />{{ nameOf(path) }}</button><button class="tool !size-6" :aria-label="`Đóng ${nameOf(path)}`" @click="closeTab(path)"><AppIcon name="close" class="!size-3.5" /></button></div></div>
              <button v-if="view" class="tool m-1" aria-label="Chép nội dung file" title="Chép nội dung file" @click="copy"><AppIcon name="copy" class="!size-4" /></button>
            </div>
            <template v-if="view">
              <div class="flex shrink-0 flex-wrap items-center gap-2 px-4 py-2 text-xs">
                <code class="mr-auto min-w-0 break-all text-soft">{{ view.path }}</code>
                <button v-if="view.isDiff" class="btn px-3 py-1" @click="showsCode = !showsCode">{{ showsCode ? 'Xem thay đổi' : 'Xem mã' }}</button>
                <template v-if="viewed && !running">
                  <span v-if="viewed.decision !== 'proposed'" class="text-soft">{{ viewed.decision === 'accepted' ? 'Đã chấp nhận' : 'Đã bỏ' }}</span>
                  <button v-if="viewed.decision !== 'accepted'" class="btn-main px-3 py-1" :disabled="busy" @click="decide([viewed], true)">Chấp nhận</button>
                  <button v-if="viewed.decision !== 'rejected'" class="btn-bad px-3 py-1" :disabled="busy" @click="decide([viewed], false)">{{ viewed.decision === 'accepted' ? 'Hoàn tác' : 'Bỏ' }}</button>
                </template>
              </div>
              <DiffView v-if="view.isDiff && !showsCode" class="min-h-0 flex-1" :before="view.before" :after="view.after" />
              <CodeView v-else v-model:line="line" class="min-h-0 flex-1" :style="{ fontSize: `${codeSize}px` }" :path="view.path" :content="code" />
            </template>
            <FlowCanvas v-else class="min-h-0 flex-1" :columns="flow" @pick="pick" />
          </section>
          <div v-if="isDock && !isExpanded" class="relative z-10 h-px shrink-0 cursor-row-resize touch-none bg-line before:absolute before:inset-x-0 before:-inset-y-1 hover:bg-brand-2 focus-visible:bg-brand-2" role="separator" aria-orientation="horizontal" aria-label="Chiều cao khung dưới" tabindex="0" @pointerdown="grab" @pointermove="drag" @keydown.up.prevent="nudge(20)" @keydown.down.prevent="nudge(-20)" />
          <section v-if="isDock" class="flex min-h-0 flex-col" :class="isExpanded ? 'flex-1' : 'shrink-0'" :style="!isExpanded && { height: dockHeight }" aria-label="Kết quả">
            <div class="flex h-10 shrink-0 items-center gap-1 border-b border-line bg-side px-3">
              <button v-for="[key, icon, label] in ([['preview', 'monitor', 'Xem trước'], ['activity', 'activity', 'Hoạt động']] as const)" :key="key" class="flex h-full items-center gap-2 border-b-2 px-2 whitespace-nowrap" :class="dock === key ? 'border-brand-2' : 'border-transparent text-soft hover:text-ink'" :aria-pressed="dock === key" @click="dock = key"><AppIcon :name="icon" class="!size-4" />{{ label }}</button>
              <code v-if="dock === 'preview' && entry" class="ml-2 min-w-0 truncate text-xs text-soft max-md:hidden">{{ entry }}</code>
              <button v-if="dock === 'preview'" class="tool ml-auto" aria-label="Tải lại bản xem trước" title="Tải lại bản xem trước" @click="drawPreview"><AppIcon name="refresh" class="!size-4" /></button>
              <button class="tool" :class="dock !== 'preview' && 'ml-auto'" :aria-pressed="isExpanded" aria-label="Phóng to khung dưới" title="Phóng to hoặc thu nhỏ" @click="isExpanded = !isExpanded"><AppIcon name="expand" class="!size-4" /></button>
              <button class="tool" aria-label="Đóng khung dưới" title="Đóng" @click="isDock = false"><AppIcon name="close" class="!size-4" /></button>
            </div>
            <template v-if="dock === 'preview'">
              <p v-if="!entry" class="m-auto p-6 text-center text-soft">Dự án chưa có trang HTML nào để xem.</p>
              <template v-else-if="preview">
                <p v-if="pending.length || preview.missing.length" class="shrink-0 border-b border-line px-4 py-1.5 text-xs text-soft"><span v-if="pending.length">Gồm cả {{ pending.length }} thay đổi chờ duyệt. </span><span v-if="preview.missing.length" class="text-warn">Không tải được trong bản xem trước: {{ preview.missing.join(', ') }}.</span></p>
                <!-- No same-origin: the page cannot reach this app, its sign-in or its data. -->
                <iframe class="min-h-0 w-full flex-1 bg-white" sandbox="allow-scripts" referrerpolicy="no-referrer" title="Trang của dự án" :srcdoc="preview.html" />
              </template>
            </template>
            <ol v-else class="min-h-0 flex-1 overflow-auto p-4 font-mono text-xs leading-6"><li v-for="(item, index) in activity" :key="index" class="break-words" :class="item.isRequest ? 'mt-2 text-brand first:mt-0' : 'pl-4 text-soft'"><span v-if="item.at" class="mr-3 text-soft">{{ time(item.at) }}</span>{{ item.text }}</li><li v-if="!activity.length" class="text-soft">Chưa có lượt chạy nào.</li></ol>
          </section>
        </div>

        <section v-show="isChat" class="flex w-[clamp(21rem,27vw,30rem)] shrink-0 flex-col border-l border-line bg-panel max-[880px]:absolute max-[880px]:inset-y-0 max-[880px]:right-0 max-[880px]:z-20 max-[880px]:w-[calc(100%-3rem)]" aria-label="Giao việc cho AI">
          <div class="flex h-11.5 shrink-0 items-center gap-2 border-b border-line pr-2 pl-4"><AppIcon name="stars" class="text-brand" /><h2 class="mr-auto text-sm">Trợ lý AI</h2><button class="tool" aria-label="Đóng trợ lý" title="Đóng" @click="isChat = false"><AppIcon name="close" class="!size-4" /></button></div>
          <div ref="thread" class="min-h-0 flex-1 space-y-6 overflow-auto p-4">
            <p v-if="!project.runs.length" class="text-soft">Ví dụ: “Thêm ô tìm kiếm sản phẩm theo tên”, “Thiết kế lại trang đăng nhập cho dễ dùng trên điện thoại”.</p>
            <article v-for="run in project.runs" :key="run.id" class="space-y-3">
              <p class="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-sm border border-line bg-chosen px-3.5 py-2.5 break-words whitespace-pre-wrap">{{ run.request }}</p>
              <div class="flex flex-wrap items-center gap-2 text-xs text-soft"><b class="text-sm text-ink">{{ agents!.find((item) => item.slug === run.agentSlug)?.name ?? run.agentSlug }}</b><AppBadge :of="runStatus" :value="run.status" /><span>{{ lasted(run) }}</span><span class="w-full">{{ run.modelIdentifier }}<template v-if="run.inputTokens">, {{ run.inputTokens.toLocaleString('vi-VN') }} token vào, {{ run.outputTokens.toLocaleString('vi-VN') }} token ra</template></span></div>
              <details v-if="run.steps.length" :open="run.status === 'running'"><summary class="text-xs text-soft">{{ run.steps.length }} bước</summary><ol class="mt-1 max-h-40 overflow-auto border-l border-line pl-4 text-xs text-soft"><li v-for="(step, index) in run.steps" :key="index" class="break-all">{{ step }}</li></ol></details>
              <p v-if="run.answer" class="break-words whitespace-pre-wrap">{{ run.answer }}</p><p v-if="run.question" class="rounded-lg border p-3 break-words whitespace-pre-wrap" :class="run === last ? 'border-warn/40 bg-warn/10' : 'border-line'"><b class="mb-1 block text-xs" :class="run === last ? 'text-warn' : 'text-soft'">{{ run === last ? 'AI cần bạn trả lời' : 'AI đã hỏi' }}</b>{{ run.question }}</p><p v-if="run.error" class="text-bad">{{ run.error }}</p>
              <ul v-if="run.changes.length" class="overflow-hidden rounded-lg border border-line bg-raised/50 py-1 text-xs" :aria-label="`${run.changes.length} file thay đổi`">
                <li v-for="change in run.changes" :key="change.id"><button class="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-raised" :aria-label="change.path" @click="openChange(change.id)"><FileBadge :path="change.path" /><code class="min-w-0 flex-1 truncate">{{ change.path }}</code><template v-if="change.decision === 'proposed' && sizes.get(change.id)"><span class="font-mono text-ok">+{{ sizes.get(change.id)![0] }}</span><span class="font-mono text-bad">−{{ sizes.get(change.id)![1] }}</span></template><span v-else class="text-soft">{{ { proposed: 'Chờ duyệt', accepted: 'Đã nhận', rejected: 'Đã bỏ' }[change.decision as string] }}</span></button></li>
              </ul>
            </article>
          </div>
          <form class="shrink-0 space-y-3 border-t border-line p-4" @submit.prevent="send">
            <div v-if="pending.length && !running" class="flex gap-2"><button type="button" class="btn-main flex-1" :disabled="busy" @click="decide(pending, true)">Chấp nhận tất cả ({{ pending.length }})</button><button type="button" class="btn-bad" :disabled="busy" @click="decide(pending, false)">Bỏ tất cả</button></div>
            <div class="flex items-center gap-3 text-xs text-soft"><span class="mr-auto"><b class="block text-ink">Tự động duyệt</b>{{ isAutomatic ? 'AI làm xong là nhận và ghi vào thư mục.' : 'Bạn xem và duyệt từng thay đổi.' }}</span><button type="button" role="switch" :aria-checked="isAutomatic" aria-label="Tự động duyệt" :disabled="busy" class="h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors" :class="isAutomatic ? 'bg-brand-2' : 'bg-line'" @click="setAutomatic(!isAutomatic)"><span class="block size-5 rounded-full bg-white transition-transform" :class="isAutomatic && 'translate-x-5'" /></button></div>
            <p v-if="!agents!.some((item) => item.primaryModel)" class="text-xs text-warn">Chưa Agent nào có model. Quản trị viên hãy phân công ở trang <RouterLink class="link" to="/ai">AI Sources</RouterLink>.</p>
            <div v-if="needsConsent" class="rounded-lg border border-warn/40 bg-warn/10 p-3 text-xs text-warn">{{ provider.name }} chạy ngoài máy bạn. Nội dung các file mà Agent đọc sẽ được gửi tới nhà cung cấp này.<button type="button" class="btn mt-2 w-full" :disabled="busy" @click="setConsent(true)">Cho phép với dự án này</button></div>
            <p v-else-if="project.cloudAllowed" class="text-xs text-soft">Dự án được phép gửi file tới model đám mây. <button type="button" class="link" :disabled="busy" @click="setConsent(false)">Thu hồi</button></p>
            <div class="rounded-xl border border-line bg-raised/60 p-3 focus-within:border-brand-2">
              <button v-if="attached" type="button" class="mb-2 flex max-w-full items-center gap-1.5 rounded-md bg-chosen px-2 py-1 text-xs text-brand" :aria-label="`Bỏ đính kèm ${attached}`" @click="attached = ''"><FileBadge :path="attached" /><span class="truncate">{{ attached }}</span><AppIcon name="close" class="!size-3" /></button>
              <textarea ref="composer" v-model="text" class="block w-full resize-none bg-transparent outline-none placeholder:text-soft" rows="3" maxlength="6900" required :disabled="!!running" aria-label="Yêu cầu" :placeholder="pending.length ? 'Duyệt thay đổi trước khi giao việc mới.' : last?.question ? 'Trả lời câu hỏi của AI' : 'Bạn muốn AI làm gì?'" @keydown.enter.exact="(event) => { if (!event.isComposing) { event.preventDefault(); (event.target as HTMLTextAreaElement).form!.requestSubmit(); } }" />
              <div class="mt-2 flex items-center gap-2">
                <button type="button" class="tool" :disabled="!view" aria-label="Đính kèm file đang mở" title="Đính kèm file đang mở" @click="attached = view!.path"><AppIcon name="clip" class="!size-4" /></button>
                <select v-model="agentId" class="min-w-0 flex-1 rounded-md bg-chosen px-2 py-1.5 text-xs text-brand" required aria-label="Agent"><option value="" disabled>Chọn Agent</option><option v-for="item in agents" :key="item.id" :value="item.id" :disabled="!item.primaryModel">{{ item.name }} ({{ item.primaryModel?.name ?? 'chưa có model' }})</option></select>
                <button v-if="running" type="button" class="btn-bad size-9 !p-0" aria-label="Dừng Agent" title="Dừng Agent" @click="stop"><AppIcon name="stop" class="!size-4" /></button>
                <button v-else class="btn-main size-9 !p-0" aria-label="Giao việc" title="Giao việc" :disabled="!canSend"><AppIcon name="up" /></button>
              </div>
            </div>
          </form>
        </section>
      </div>

      <footer class="flex h-7 shrink-0 items-center gap-5 overflow-hidden border-t border-line bg-side px-4 text-xs whitespace-nowrap text-soft">
        <span>{{ files.length }} file</span><span v-if="pending.length" class="text-warn">{{ pending.length }} thay đổi chờ duyệt</span><span v-if="unwritten">{{ unwritten }} file chưa ghi vào thư mục</span>
        <span v-if="view && (!view.isDiff || showsCode)" class="ml-auto">Dòng {{ line }}</span><span v-if="provider" class="lamp max-md:hidden" :class="[provider.slug === 'ollama' ? 'text-ok' : 'text-warn', (!view || (view.isDiff && !showsCode)) && 'ml-auto']">{{ provider.name }}, {{ provider.slug === 'ollama' ? 'chạy trên máy này' : 'chạy ngoài máy' }}</span>
      </footer>
    </div>
  </LoadState>
  <AppModal v-if="isSearching" title="Tìm file" @close="isSearching = false">
    <input v-model="wish" type="search" class="field" placeholder="Tên hoặc đường dẫn" aria-label="Tên file" autofocus @keydown.enter.prevent="quick[0] && openQuick(quick[0].path)" />
    <ul class="mt-3 max-h-80 overflow-auto"><li v-for="file in quick" :key="file.path"><button class="entry" @click="openQuick(file.path)"><FileBadge :path="file.path" /><span class="min-w-0 flex-1 truncate">{{ file.path }}</span></button></li><li v-if="!quick.length" class="p-2 text-soft">Không có file nào phù hợp.</li></ul>
  </AppModal>
  </div>
</template>
<style scoped>
@reference '../style.css';
.tool { @apply inline-grid size-8 shrink-0 place-items-center rounded-md text-soft hover:bg-raised hover:text-ink; }
.rail { @apply relative grid size-9 shrink-0 place-items-center rounded-lg text-soft hover:bg-raised hover:text-ink; }
.rail-on { @apply bg-chosen text-brand; }
.entry { @apply flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-raised; }
</style>
