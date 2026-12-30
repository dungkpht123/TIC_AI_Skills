import { Injectable } from '@nestjs/common';
import { can } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { fail, found, notFound, rule } from '../../common/errors.ts';
import { audit } from '../../db/audit.ts';
import { type Db, PrismaService } from '../../db/prisma.service.ts';
import type { AutomationApproval, AutomationRevision, AutomationTest, AutomationWorkflow, Prisma } from '../../generated/prisma/client.ts';
import { config } from '../../config.ts';
import { canonical, compile, digestOf } from './compiler.ts';
import { type Connection, type ConnectionKind, defaultOrders, type OrdersConfig } from './connections.ts';
import { connectionsOf, isCode, type Plan, planErrors, stepLabels } from './plan.ts';

export interface Missing { stepId: string; kind: ConnectionKind | 'code'; message: string }
export type RevisionStatus = 'incomplete' | 'valid' | 'testing' | 'failed' | 'passed' | 'stale' | 'approved';
type RevisionWithProof = AutomationRevision & { tests: AutomationTest[]; approvals: AutomationApproval[] };
/** Stands in for the digest while a connection is missing. Such a test can be read but never approved. */
const SAMPLE_ONLY = 'sample';

export const planOf = (revision: Pick<AutomationRevision, 'plan'>) => revision.plan as unknown as Plan;
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** Who may see what, and which revision is what. */
@Injectable()
export class WorkflowsService {
  constructor(private readonly db: PrismaService) {}

  /** Someone else's workflow looks like one that does not exist. */
  async own(id: string) {
    return found(await this.db.automationWorkflow.findFirst({ where: { id, ownerId: currentUser().id } }));
  }
  /** Also open to the person who was asked to approve. They see one revision, not the others. */
  async visible(id: string) {
    const me = currentUser();
    return found(await this.db.automationWorkflow.findFirst({ where: { id, OR: this.mine(me) } }));
  }
  mine(me = currentUser()): Prisma.AutomationWorkflowWhereInput[] {
    return [{ ownerId: me.id }, ...(can(me, 'automation.publish') ? [{ approverId: me.id }] : [])];
  }
  /** A revision that the user may read, with its workflow. */
  async revision(id: string) {
    const me = currentUser();
    const revision = found(await this.db.automationRevision.findUnique({ where: { id }, include: { workflow: true } }));
    const { workflow } = revision;
    if (workflow.ownerId !== me.id && !(can(me, 'automation.publish') && workflow.approverId === me.id && workflow.reviewRevisionId === id)) return notFound();
    return revision;
  }
  lock(tx: Db, id: string) {
    return tx.$queryRaw`SELECT id FROM automation_workflows WHERE id = ${id}::uuid FOR UPDATE`;
  }

  usable(ownerId: string): Prisma.AutomationConnectionWhereInput {
    return { enabled: true, OR: [{ createdById: ownerId }, { sharedWith: { has: ownerId } }] };
  }
  /** The connections of a plan, read again each time, with the rights of the owner. */
  async connections(db: Db, plan: Plan, ownerId: string): Promise<{ connections: Connection[]; missing: Missing[] }> {
    const wanted = connectionsOf(plan);
    const rows = await db.automationConnection.findMany({ where: { ...this.usable(ownerId), alias: { in: wanted.flatMap(({ alias }) => alias ?? []) } } });
    const connections: Connection[] = [];
    const missing: Missing[] = [];
    for (const { stepId, alias, kind } of wanted) {
      const row = rows.find((item) => item.alias === alias && item.kind === kind);
      if (row) connections.push(row);
      else missing.push({ stepId, kind, message: alias ? `Kết nối "${alias}" đang tắt hoặc chủ quy trình không còn được dùng.` : kind === 'telegram' ? 'Chưa chọn nhóm Telegram nhận tin.' : 'Chưa chọn nguồn đơn hàng.' });
    }
    if (isCode(plan)) {
      const [task, check] = plan.steps;
      if (!(await this.ownsProject(db, task.project, ownerId))) missing.push({ stepId: task.id, kind: 'code', message: task.project ? 'Dự án không còn trong Development Studio.' : 'Chưa chọn dự án.' });
      if (!check.test) missing.push({ stepId: check.id, kind: 'code', message: 'Chưa có lệnh chạy test.' });
    }
    return { connections, missing };
  }
  private async ownsProject(db: Db, id: string | null, ownerId: string) {
    return id !== null && (await db.studioProject.count({ where: { id, ownerId } })) > 0;
  }
  real(workflow: AutomationWorkflow, plan: Plan, connections: Connection[]) {
    return compile(plan, { workflowId: workflow.id, webhookPath: workflow.webhookPath, connections, apiUrl: config.automation.apiUrl }, null);
  }
  /** What the plan would do now, with the connections as they are now. */
  async current(db: Db, workflow: AutomationWorkflow, plan: Plan) {
    const { connections, missing } = await this.connections(db, plan, workflow.ownerId);
    const fields = (connections.find((item) => item.kind === 'orders_http')?.config as OrdersConfig | undefined) ?? defaultOrders;
    return { connections, missing, fields, digest: missing.length ? SAMPLE_ONLY : digestOf(this.real(workflow, plan, connections)) };
  }
  statusOf(revision: RevisionWithProof, { digest, missing }: { digest: string; missing: Missing[] }): RevisionStatus {
    if (revision.approvals.some((approval) => approval.digest === digest)) return 'approved';
    const test = revision.tests[0];
    if (test?.status === 'running') return 'testing';
    if (test && test.digest !== digest) return 'stale';
    return test ? (test.status === 'passed' ? 'passed' : 'failed') : missing.length ? 'incomplete' : 'valid';
  }

  /** Adds the next revision. `base` is the one the person was looking at. */
  async addRevision(tx: Db, workflow: AutomationWorkflow, base: string | null, wanted: unknown, origin: 'template' | 'form' | 'ai' | 'rollback') {
    await this.lock(tx, workflow.id);
    const latest = await tx.automationRevision.findFirst({ where: { workflowId: workflow.id }, orderBy: { number: 'desc' } });
    if ((latest?.id ?? null) !== base) fail(409, 'OUTDATED', 'Quy trình đã có phiên bản mới hơn. Vui lòng tải lại trang.');
    const [problem] = planErrors(wanted);
    if (problem) rule(problem, 'PLAN_INVALID');
    let plan = wanted as Plan;
    const { connections } = await this.connections(tx, plan, workflow.ownerId);
    const unknown = connectionsOf(plan).filter(({ alias, kind }) => alias && !connections.some((item) => item.alias === alias && item.kind === kind));
    if (unknown.length) {
      // An old revision may name a connection that is gone. The owner then chooses again.
      if (origin === 'rollback') plan = withoutConnections(plan, new Set(unknown.map(({ stepId }) => stepId)));
      else rule(`Bạn không có kết nối "${unknown[0]!.alias}" cho bước này.`, 'CONNECTION_UNKNOWN');
    }
    if (isCode(plan) && plan.steps[0].project && !(await this.ownsProject(tx, plan.steps[0].project, workflow.ownerId))) {
      if (origin === 'rollback') plan = withoutConnections(plan, new Set([plan.steps[0].id]));
      else rule('Bạn không có dự án này trong Development Studio.', 'PROJECT_UNKNOWN');
    }
    if (latest && same(latest.plan, plan)) rule('Nội dung không khác phiên bản hiện tại.', 'NO_CHANGE');
    const revision = await tx.automationRevision.create({
      data: { workflowId: workflow.id, number: (latest?.number ?? 0) + 1, plan: plan as unknown as Prisma.InputJsonObject, origin, createdById: currentUser().id },
    });
    await tx.automationWorkflow.update({ where: { id: workflow.id }, data: { name: plan.name } });
    await audit(tx, 'automation_revision.created', 'automation_revision', revision.id, { workflowId: workflow.id, number: revision.number, origin });
    return revision;
  }
}

export const withoutConnections = (plan: Plan, stepIds: Set<string>): Plan => ({
  ...plan,
  steps: plan.steps.map((step) => (!stepIds.has(step.id) ? step : step.kind === 'readOrders' ? { ...step, source: null } : step.kind === 'telegramSend' ? { ...step, target: null } : step.kind === 'agentTask' ? { ...step, project: null } : step)),
});
export const stepName = (plan: Plan, id: string) => stepLabels[plan.steps.find((step) => step.id === id)!.kind];
