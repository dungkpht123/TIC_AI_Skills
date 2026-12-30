import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { currentUser, runAsSystem } from '../../common/context.ts';
import { fail, found, rule } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { audit } from '../../db/audit.ts';
import { type Db, PrismaService } from '../../db/prisma.service.ts';
import type { AutomationOperation, AutomationOperationKind, AutomationState, AutomationWorkflow, Prisma } from '../../generated/prisma/client.ts';
import { digestOf } from './compiler.ts';
import { Instances } from './instances.ts';
import { N8nError, type RemoteWorkflow } from './n8n.client.ts';
import { planOf, WorkflowsService } from './workflows.service.ts';

const EXECUTION_DAYS = 30;
/** n8n takes triggers down, and swaps versions, a moment after it said so. */
const SETTLE_MS = 1500;
const OPEN = { in: ['pending', 'running', 'needs_check'] } satisfies Prisma.EnumAutomationOperationStatusFilter;
const REMOTE_KINDS: AutomationOperationKind[] = ['publish', 'pause', 'resume'];
/** A reason to stop that the person has to deal with. Nothing was overwritten. */
class Conflict extends Error {}
interface Observed { state: AutomationState; notice: string | null; liveRevisionId: string | null; n8nWorkflowId: string | null; remote: RemoteWorkflow | null; digest: string | null; /** The content is one that was approved. */ isKnown: boolean }
const TURNED_ON = 'Quy trình được bật lại trực tiếp trong n8n.';
const TURNED_OFF = 'Quy trình đã bị tắt trực tiếp trong n8n.';

/** The only place that writes to the real n8n. It always reads first, so a repeated operation changes nothing twice. */
@Injectable()
export class PublisherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Automation');
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;
  constructor(private readonly db: PrismaService, private readonly n8n: Instances, private readonly workflows: WorkflowsService) {}

  async onModuleInit() {
    // What was under way when the API stopped may or may not have reached n8n.
    await this.db.automationOperation.updateMany({ where: { status: 'running', kind: { in: REMOTE_KINDS } }, data: { status: 'needs_check' } });
    if (!config.automation.enabled) return;
    const tick = () => runAsSystem(() => void this.tick());
    this.timer = setInterval(tick, config.automation.syncSeconds * 1000).unref();
    tick();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Records the decision and the order to publish together. Sending it twice gives the same operation. */
  async approve(revisionId: string, testId: string) {
    const { workflow } = await this.workflows.revision(revisionId);
    this.n8n.requireEnabled();
    const operation = await this.db.$transaction(async (tx) => {
      await this.workflows.lock(tx, workflow.id);
      const test = found(await tx.automationTest.findFirst({ where: { id: testId, revisionId }, include: { revision: true, approval: { include: { operation: true } } } }));
      const known = test.approval?.operation;
      const { state } = await tx.automationWorkflow.findUniqueOrThrow({ where: { id: workflow.id } });
      // A decision that was carried out can be carried out again only when its workflow is gone or was edited in n8n.
      const isStanding = known && known.status !== 'failed' && (known.status !== 'done' || state === 'running' || state === 'paused');
      if (isStanding) return { ...known, isNew: false };
      await this.requireIdle(tx, workflow.id);
      const latest = await tx.automationRevision.findFirstOrThrow({ where: { workflowId: workflow.id }, orderBy: { number: 'desc' } });
      if (latest.id !== revisionId) fail(409, 'OUTDATED', 'Quy trình đã có phiên bản mới hơn. Vui lòng tải lại trang.');
      const { digest, missing } = await this.workflows.current(tx, workflow, planOf(test.revision));
      if (missing.length) rule(missing[0]!.message, 'CONNECTION_MISSING');
      if (test.status !== 'passed') rule('Phiên bản này chưa thử đạt.', 'TEST_REQUIRED');
      if (test.digest !== digest) rule('Lịch, kết nối hoặc nội dung đã đổi sau lượt thử. Vui lòng chạy thử lại.', 'TEST_REQUIRED');
      if (known) return { ...(await tx.automationOperation.update({ where: { id: known.id }, data: { status: 'pending', error: null, finishedAt: null, requestedById: currentUser().id } })), isNew: true };
      const approval = await tx.automationApproval.create({ data: { revisionId, testId, digest, approvedById: currentUser().id } });
      await audit(tx, 'automation_revision.approved', 'automation_revision', revisionId, { workflowId: workflow.id, number: latest.number, testId });
      return { ...(await tx.automationOperation.create({ data: { workflowId: workflow.id, kind: 'publish', approvalId: approval.id, requestedById: currentUser().id } })), isNew: true };
    });
    if (operation.isNew) this.begin(operation.id);
    return { operationId: operation.id };
  }

  async order(workflow: AutomationWorkflow, kind: 'pause' | 'resume') {
    this.n8n.requireEnabled();
    const operation = await this.db.$transaction(async (tx) => {
      await this.workflows.lock(tx, workflow.id);
      const same = await tx.automationOperation.findFirst({ where: { workflowId: workflow.id, kind, status: OPEN } });
      if (same) return { ...same, isNew: false };
      await this.requireIdle(tx, workflow.id);
      const { state, liveRevisionId } = await tx.automationWorkflow.findUniqueOrThrow({ where: { id: workflow.id } });
      if (!liveRevisionId) rule('Quy trình này chưa được bật lần nào.');
      if (kind === 'pause' && state === 'paused') rule('Quy trình đang tạm dừng.');
      if (kind === 'resume' && state !== 'paused') rule('Chỉ bật lại được quy trình đang tạm dừng.');
      return { ...(await tx.automationOperation.create({ data: { workflowId: workflow.id, kind, requestedById: currentUser().id } })), isNew: true };
    });
    if (operation.isNew) this.begin(operation.id);
    return { operationId: operation.id };
  }
  private async requireIdle(tx: Db, workflowId: string) {
    if (await tx.automationOperation.count({ where: { workflowId, kind: { in: REMOTE_KINDS }, status: OPEN } })) fail(409, 'OPERATION_ACTIVE', 'Quy trình đang có một thao tác chưa xong.');
  }

  /** Not awaited: the page follows the operation through the database. */
  private begin(id: string) {
    this.process(id).catch(() => this.logger.error(`Operation ${id} could not start`));
  }
  private async process(id: string): Promise<void> {
    const started = Date.now();
    const before = await this.db.automationOperation.findUniqueOrThrow({ where: { id } });
    // Taken by one worker only.
    const { count } = await this.db.automationOperation.updateMany({ where: { id, status: { in: ['pending', 'needs_check'] } }, data: { status: 'running' } });
    if (!count) return;
    const progress = { mayHaveWritten: before.status === 'needs_check' };
    try {
      const workflow = await this.db.automationWorkflow.findUniqueOrThrow({ where: { id: before.workflowId } });
      const seen = await this.carryOut(before, workflow, progress);
      await this.close(before, 'done', null, seen, started);
    } catch (error) {
      const isLost = error instanceof N8nError && ['unknown', 'offline', 'busy'].includes(error.problem);
      if (!(error instanceof N8nError) && !(error instanceof Conflict)) this.logger.error(`Operation ${id} failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      const message = error instanceof N8nError || error instanceof Conflict ? error.message : 'Thao tác gặp lỗi. Vui lòng thử lại.';
      if (progress.mayHaveWritten && !(error instanceof Conflict) && (isLost || !(error instanceof N8nError))) {
        await this.close(before, 'needs_check', message, { state: 'needs_check', notice: 'Chưa rõ n8n đã nhận lệnh hay chưa. TIC AI sẽ đối chiếu khi kết nối lại.' }, started).catch(() => {});
        return;
      }
      const workflow = await this.db.automationWorkflow.findUniqueOrThrow({ where: { id: before.workflowId } }).catch(() => null);
      const seen = workflow && (await this.observe(workflow).catch(() => null));
      await this.close(before, 'failed', message, seen, started).catch(() => this.logger.error(`Operation ${id} could not be closed`));
    }
  }

  private async carryOut(operation: AutomationOperation, workflow: AutomationWorkflow, progress: { mayHaveWritten: boolean }): Promise<Observed> {
    const { main } = this.n8n;
    /** Everything after this can no longer be taken back by forgetting about it. */
    const write = <T>(action: () => Promise<T>) => { progress.mayHaveWritten = true; return action(); };
    const before = await this.observe(workflow);

    if (operation.kind === 'pause') {
      if (!before.remote) throw new Conflict('Quy trình không còn trong n8n.');
      if (before.remote.activeVersionId) await write(() => main.unpublish(before.remote!.id));
      if (!(await main.waitForWebhook(workflow.webhookPath, false))) throw new N8nError('busy', 'n8n chưa gỡ xong webhook.');
      await sleep(SETTLE_MS);
      const after = await this.observe(workflow);
      if (after.remote?.activeVersionId) throw new N8nError('busy', 'n8n chưa dừng quy trình.');
      return after;
    }

    if (before.remote && !before.isKnown) throw new Conflict(before.notice!);
    // Switching on again is only for exactly what was approved and is still there.
    const approval = await this.db.automationApproval.findFirst({
      where: operation.approvalId ? { id: operation.approvalId } : { revisionId: workflow.liveRevisionId!, digest: before.digest ?? '' }, include: { revision: true },
    });
    if (!approval) throw new Conflict(before.notice ?? 'Quy trình trong n8n khác bản đã duyệt.');
    const plan = planOf(approval.revision);
    const { connections, missing } = await this.workflows.connections(this.db, plan, workflow.ownerId);
    if (missing.length) throw new Conflict(missing[0]!.message);
    const target = this.workflows.real(workflow, plan, connections);
    if (digestOf(target) !== approval.digest) throw new Conflict('Kết nối đã thay đổi sau khi duyệt. Vui lòng chạy thử và duyệt lại.');

    let { remote } = before;
    let isUpdate = false;
    if (!remote) {
      remote = await write(() => main.create(target));
      await this.db.automationWorkflow.update({ where: { id: workflow.id }, data: { n8nWorkflowId: remote.id } });
    } else if (before.digest !== approval.digest) {
      isUpdate = true;
      const { id } = remote;
      remote = await write(() => main.update(id, target));
    }
    if (remote.activeVersionId !== remote.versionId) { const { id, versionId } = remote; await write(() => main.publish(id, versionId)); }
    if (plan.trigger.kind !== 'daily' && !(await main.waitForWebhook(workflow.webhookPath, true))) throw new N8nError('busy', 'n8n chưa mở xong webhook.');
    // For a moment after an update n8n still answers with the version before.
    if (isUpdate) await sleep(SETTLE_MS);
    const after = await this.observe(await this.db.automationWorkflow.findUniqueOrThrow({ where: { id: workflow.id } }));
    if (after.digest !== approval.digest || after.state !== 'running') throw new Conflict(after.notice ?? 'n8n không chạy đúng phiên bản đã duyệt.');
    return { ...after, liveRevisionId: approval.revisionId, notice: null };
  }

  /** What n8n really has, compared with what was approved. Writes nothing. */
  private async observe(workflow: AutomationWorkflow): Promise<Observed> {
    const { main } = this.n8n;
    let remote: RemoteWorkflow | null = null;
    if (workflow.n8nWorkflowId) {
      try { remote = await main.get(workflow.n8nWorkflowId); } catch (error) { if (!(error instanceof N8nError) || error.problem !== 'missing') throw error; }
      if (remote?.isArchived) remote = null;
    }
    if (!remote) {
      // Also finds a workflow whose creation was never confirmed.
      const same = await main.find(`[tic:${workflow.id}]`);
      if (same.length > 1) throw new Conflict('n8n có nhiều bản sao của quy trình này. Hãy xoá bản thừa trong n8n.');
      remote = same[0] ?? null;
    }
    if (!remote) {
      const wasLive = workflow.liveRevisionId !== null;
      return { state: wasLive ? 'needs_check' : 'off', notice: wasLive ? 'Quy trình đã bị xoá trong n8n. Chạy thử và duyệt lại để tạo mới.' : null, liveRevisionId: workflow.liveRevisionId, n8nWorkflowId: null, remote, digest: null, isKnown: false };
    }
    const digest = digestOf(remote);
    const isActive = remote.activeVersionId !== null;
    const found = { n8nWorkflowId: remote.id, remote, digest, isKnown: true };
    const matches = await this.db.automationApproval.findMany({ where: { digest, revision: { workflowId: workflow.id } }, orderBy: { id: 'desc' } });
    const isRunningOther = isActive && (remote.activeVersionId !== remote.versionId || (remote.activeVersion && digestOf({ ...remote.activeVersion, settings: remote.settings }) !== digest));
    if (!matches.length || isRunningOther) {
      return { ...found, isKnown: false, liveRevisionId: null, state: isActive ? 'needs_check' : 'paused', notice: 'Quy trình đã bị sửa trực tiếp trong n8n nên TIC AI không ghi đè. Hãy khôi phục nội dung hoặc xoá bản đó trong n8n rồi duyệt lại.' };
    }
    // Two revisions can do the same thing. The one that was live stays live.
    const liveRevisionId = (matches.find((item) => item.revisionId === workflow.liveRevisionId) ?? matches[0]!).revisionId;
    if (isActive) return { ...found, liveRevisionId, state: 'running', notice: workflow.state === 'paused' || workflow.notice === TURNED_ON ? TURNED_ON : null };
    if (!workflow.liveRevisionId) return { ...found, liveRevisionId: null, state: 'off', notice: null };
    return { ...found, liveRevisionId, state: 'paused', notice: workflow.state === 'running' || workflow.notice === TURNED_OFF ? TURNED_OFF : null };
  }

  private async close(operation: AutomationOperation, status: 'done' | 'failed' | 'needs_check', error: string | null, seen: Partial<Observed> & Pick<Observed, 'state' | 'notice'> | null, started: number) {
    await this.db.$transaction(async (tx) => {
      await tx.automationOperation.update({ where: { id: operation.id }, data: { status, error, finishedAt: status === 'needs_check' ? null : new Date() } });
      if (seen) await this.keep(tx, operation.workflowId, status === 'done' && operation.kind === 'pause' ? { ...seen, notice: seen.isKnown ? null : seen.notice } : seen);
      // A lost connection is tried again and again; one line in the log is enough.
      if (status !== 'needs_check' || operation.status !== 'needs_check') await audit(tx, `automation_${operation.kind}.${status}`, 'automation_workflow', operation.workflowId, { operationId: operation.id, durationMs: Date.now() - started });
    });
  }
  private keep(tx: Db, id: string, { state, notice, liveRevisionId, n8nWorkflowId, remote }: Partial<Observed> & Pick<Observed, 'state' | 'notice'>) {
    return tx.automationWorkflow.update({ where: { id }, data: {
      // An edited workflow is no approved revision, but the last approved one stays on record.
      state, notice, ...(liveRevisionId && { liveRevisionId }), ...(n8nWorkflowId !== undefined && { n8nWorkflowId }), ...(remote !== undefined && { syncedAt: new Date() }),
    } });
  }

  private async tick() {
    if (this.isTicking) return;
    this.isTicking = true;
    try {
      for (const { id } of await this.db.automationOperation.findMany({ where: { kind: { in: REMOTE_KINDS }, status: { in: ['pending', 'needs_check'] } }, select: { id: true } })) await this.process(id);
      for (const workflow of await this.db.automationWorkflow.findMany({ where: { n8nWorkflowId: { not: null } } })) await this.sync(workflow);
      await this.db.automationExecution.deleteMany({ where: { startedAt: { lt: new Date(Date.now() - EXECUTION_DAYS * 86_400_000) } } });
    } catch (error) {
      if (!(error instanceof N8nError)) this.logger.error(`Sync failed: ${error instanceof Error ? `${error.name} ${(error as { code?: string }).code ?? ''}` : 'unknown error'}`);
    } finally { this.isTicking = false; }
  }

  /** Takes over the news of one workflow. Without a connection the old state stays, with the time it was seen. */
  async sync(workflow: AutomationWorkflow) {
    if (!workflow.n8nWorkflowId || !config.automation.enabled) return;
    const seen = await this.observe(workflow).catch((error: unknown) => { if (error instanceof Conflict) return { state: 'needs_check', notice: error.message } as const; throw error; });
    await this.db.$transaction(async (tx) => {
      await this.workflows.lock(tx, workflow.id);
      const now = await tx.automationWorkflow.findUniqueOrThrow({ where: { id: workflow.id } });
      const isBusy = await tx.automationOperation.count({ where: { workflowId: workflow.id, kind: { in: REMOTE_KINDS }, status: OPEN } });
      // An operation that started or ended meanwhile knows better.
      if (isBusy || now.state !== workflow.state || now.liveRevisionId !== workflow.liveRevisionId) return;
      await this.keep(tx, workflow.id, seen);
      if (seen.state !== workflow.state) await audit(tx, 'automation_workflow.state_changed', 'automation_workflow', workflow.id, { from: workflow.state, to: seen.state });
    });
    await this.syncExecutions(workflow);
  }

  private async syncExecutions(workflow: AutomationWorkflow) {
    const { main } = this.n8n;
    const live = workflow.liveRevisionId && (await this.db.automationRevision.findUnique({ where: { id: workflow.liveRevisionId } }));
    const isOver = (status: string) => !['new', 'running', 'waiting'].includes(status);
    let cursor: string | null = null;
    for (let page = 0; page < 10; page++) {
      const { data, nextCursor } = await main.executions(workflow.n8nWorkflowId!, cursor);
      const known = new Map((await this.db.automationExecution.findMany({ where: { instance: 'main', n8nExecutionId: { in: data.map(({ id }) => String(id)) } } })).map((row) => [row.n8nExecutionId, row]));
      let news = 0;
      for (const { id, status, startedAt, stoppedAt } of data) {
        const key = String(id);
        const row = known.get(key);
        if (!startedAt || (row && isOver(row.status))) continue;
        news += 1;
        // Details are fetched for failures only, and only the name of the step is kept.
        const failedStep = isOver(status) && status !== 'success' && live ? await this.failedStep(key, workflow, planOf(live)) : null;
        const data = { status, failedStep, stoppedAt: stoppedAt ? new Date(stoppedAt) : null };
        await this.db.automationExecution.upsert({ where: { instance_n8nExecutionId: { instance: 'main', n8nExecutionId: key } }, update: data, create: { ...data, workflowId: workflow.id, n8nExecutionId: key, startedAt: new Date(startedAt) } });
      }
      if (!nextCursor || !news) return;
      cursor = nextCursor;
    }
  }
  private async failedStep(executionId: string, workflow: AutomationWorkflow, plan: ReturnType<typeof planOf>): Promise<string | null> {
    const name = (await this.n8n.main.execution(executionId)).data?.resultData?.lastNodeExecuted;
    const { connections, missing } = await this.workflows.connections(this.db, plan, workflow.ownerId);
    // Only names that this server wrote. Someone may have typed anything into n8n.
    return name && !missing.length && this.workflows.real(workflow, plan, connections).nodes.some((node) => node.name === name) ? name : null;
  }
}
