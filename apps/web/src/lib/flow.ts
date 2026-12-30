import type AppIcon from '@/components/AppIcon.vue';

/** idle: not reached. running: being done now. ok: done. wait: needs the person. bad: stopped here. */
export type FlowState = 'idle' | 'running' | 'ok' | 'wait' | 'bad';
export interface FlowNode {
  id: string; icon: InstanceType<typeof AppIcon>['$props']['name']; title: string; detail?: string; mark?: string; state: FlowState; canPick?: boolean;
  /** What this step works with, drawn below it. */
  uses?: FlowNode[];
}

const MOST = 5;
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** The model and each skill as a cell of its own. `steps` is what the agent did so far. */
export function toolsOf(model: string, provider: string | undefined, steps: string[], state: FlowState): FlowNode[] {
  const read = [...new Set(steps.flatMap((step) => /^Đọc skill ([^\s,]+)/.exec(step)?.[1] ?? []))];
  const now = state === 'running' ? /^Đọc skill ([^\s,]+)/.exec(steps.at(-1) ?? '')?.[1] : undefined;
  return [
    { id: 'model', icon: 'model', title: model, detail: provider ?? 'Mô hình', state },
    ...read.slice(0, MOST).map((slug): FlowNode => ({ id: `skill:${slug}`, icon: 'library', title: slug, detail: 'Skill', state: slug === now ? 'running' : 'ok' })),
    ...(read.length > MOST ? [{ id: 'skills', icon: 'library', title: `${read.length - MOST} skill khác`, state: 'ok' } satisfies FlowNode] : []),
  ];
}

export interface RunFlow { run: any | null; agentName: string; model: string; provider?: string; lasted: string; isAutomatic: boolean; unwritten: number }
/** One request on its way from the words of the person to the files on disk. */
export function runFlow({ run, agentName, model, provider, lasted, isAutomatic, unwritten }: RunFlow): FlowNode[][] {
  const state: FlowState = !run ? 'idle' : run.status === 'running' ? 'running' : run.status === 'completed' ? 'ok' : 'bad';
  const changes: any[] = run?.changes ?? [];
  const waiting = changes.filter((change) => change.decision === 'proposed').length;
  const accepted = changes.filter((change) => change.decision === 'accepted').length;
  const isDone = state === 'ok' || (state === 'bad' && changes.length > 0);
  const doing = run?.steps.at(-1);

  // With automatic approval the files are there while the agent still works, and stay when it is stopped.
  let files: FlowNode[] = changes.map((change) => ({
    id: `change:${change.id}`, icon: 'files', title: nameOf(change.path), canPick: true, detail: { added: 'File mới', modified: 'Đã sửa', deleted: 'Đã xoá' }[change.kind as string],
    ...({ proposed: { state: 'wait', mark: 'Chờ duyệt' }, accepted: { state: 'ok' }, rejected: { state: 'idle', mark: 'Đã bỏ' } } as const)[change.decision as 'proposed'],
  }));
  if (state === 'running') {
    const paths = [...new Set<string>(run.steps.flatMap((step: string) => /^Đề xuất (?:sửa|ghi|xoá) (.+)$/.exec(step)?.[1] ?? []))];
    files.push(...paths.map((path): FlowNode => ({ id: `file:${path}`, icon: 'files', title: nameOf(path), detail: 'Đang soạn', state: 'running' })));
  }
  if (files.length > MOST) files = [...files.slice(0, MOST - 1), { id: 'files', icon: 'files', title: `${files.length - MOST + 1} file khác`, state: files.slice(MOST - 1).some((file) => file.state === 'wait') ? 'wait' : files.at(-1)!.state }];
  if (run?.question) files.push({ id: 'question', icon: 'chat', title: 'AI cần bạn trả lời', detail: 'Bấm để trả lời', state: 'wait', canPick: true });
  else if (!files.length) files = [isDone ? { id: 'answer', icon: 'chat', title: 'Câu trả lời', detail: 'Không sửa file nào', state: 'ok', canPick: true } : { id: 'files', icon: 'files', title: 'File thay đổi', state: 'idle' }];

  return [
    [{ id: 'request', icon: 'chat', title: 'Yêu cầu', detail: run ? run.request.split('\n')[0] : 'Bạn viết ở khung bên cạnh', state: run ? 'ok' : 'idle' }],
    [{ id: 'agent', icon: 'stars', title: agentName, detail: state === 'running' ? doing ?? 'Đang suy nghĩ' : run?.error ?? (run?.status === 'cancelled' ? 'Đã dừng' : run ? `Xong sau ${lasted}` : 'Chưa chạy'), state, uses: toolsOf(model, provider, run?.steps ?? [], state) }],
    files,
    ...(isDone && !changes.length ? [] : [
      [{ id: 'review', icon: 'check', title: isAutomatic ? 'Tự động duyệt' : 'Bạn duyệt', detail: changes.length ? `${changes.length - waiting}/${changes.length} file` : undefined, state: waiting && state !== 'running' ? 'wait' : isDone || accepted ? 'ok' : 'idle' }],
      [{ id: 'folder', icon: 'folder', title: 'Ghi vào thư mục', ...(isDone && !waiting && unwritten ? { detail: `Bấm để ghi ${unwritten} file`, state: 'wait', canPick: true } : { state: waiting || !accepted ? 'idle' : unwritten ? 'running' : 'ok' }) }],
    ] satisfies FlowNode[][]),
  ];
}
