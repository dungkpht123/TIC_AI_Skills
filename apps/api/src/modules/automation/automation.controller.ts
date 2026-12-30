import { Body, Controller, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsObject, IsOptional } from 'class-validator';
import { Allow, can } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { Id, OptionalRefId, OptionalText, PageQuery, RefId, slice } from '../../common/dto.ts';
import { fail, found, rule } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { audit } from '../../db/audit.ts';
import { PrismaService } from '../../db/prisma.service.ts';
import type { AutomationWorkflow } from '../../generated/prisma/client.ts';
import { forExport } from './compiler.ts';
import { type Connection, defaultOrders, type OrdersConfig } from './connections.ts';
import { DesignerService } from './designer.service.ts';
import { Instances } from './instances.ts';
import { connectionsOf, isCode, nextRun, periodOf, stepLabels, templates } from './plan.ts';
import { PublisherService } from './publisher.service.ts';
import { TesterService } from './tester.service.ts';
import { planOf, WorkflowsService } from './workflows.service.ts';

class CreateDto {
  /** Made by the browser once for each form, so a request that is sent twice makes one workflow. */
  @RefId('mã yêu cầu') requestKey: string;
  @IsOptional() @IsIn(Object.keys(templates)) template?: keyof typeof templates;
  @OptionalText(4000) request?: string | null;
  @OptionalRefId() agentId?: string | null;
  @IsOptional() @IsBoolean() cloudAllowed?: boolean;
}
class ConsentDto {
  @IsBoolean() cloudAllowed: boolean;
}
class RevisionDto {
  /** The revision the person was looking at. */
  @OptionalRefId() baseRevisionId?: string | null;
  @IsOptional() @IsObject() plan?: Record<string, unknown>;
  @OptionalRefId() restoreRevisionId?: string | null;
  @OptionalText(4000) request?: string | null;
  @OptionalRefId() agentId?: string | null;
}
class ReviewDto {
  @RefId('phiên bản') revisionId: string;
  @RefId('người duyệt') approverId: string;
}
class ApproveDto {
  @RefId('lượt thử') testId: string;
}

const REMOTE = ['publish', 'pause', 'resume'] as const;
const operationShown = { id: true, kind: true, status: true, request: true, answer: true, questions: true, error: true, createdAt: true, finishedAt: true } as const;
const testShown = { id: true, status: true, result: true, error: true, createdAt: true, finishedAt: true, cleanedAt: true, startedBy: { select: { fullName: true } } } as const;
const proof = { tests: { orderBy: { id: 'desc' }, take: 1 }, approvals: { orderBy: { id: 'desc' }, include: { approvedBy: { select: { fullName: true } } } }, createdBy: { select: { fullName: true } } } as const;

@Controller('automation')
export class AutomationController {
  constructor(private readonly db: PrismaService, private readonly n8n: Instances, private readonly workflows: WorkflowsService,
    private readonly designer: DesignerService, private readonly tester: TesterService, private readonly publisher: PublisherService) {}

  @Get('catalog') @Allow('automation.use')
  catalog() {
    return { stepLabels, templates: Object.entries(templates).map(([key, plan]) => ({ key, plan })) };
  }

  @Get('workflows') @Allow('automation.use')
  async list() {
    const me = currentUser();
    const rows = await this.db.automationWorkflow.findMany({
      where: { OR: this.workflows.mine() }, orderBy: { id: 'desc' }, take: 200,
      include: {
        liveRevision: true, revisions: { orderBy: { number: 'desc' }, take: 1, include: proof }, executions: { orderBy: { startedAt: 'desc' }, take: 1 },
        operations: { where: { status: { in: ['pending', 'running', 'needs_check'] } }, take: 1, select: { kind: true, status: true } },
      },
    });
    return Promise.all(rows.map(async ({ liveRevision, revisions, executions, operations, ...workflow }) => {
      const isOwner = workflow.ownerId === me.id;
      const latest = isOwner ? revisions[0] : await this.db.automationRevision.findUnique({ where: { id: workflow.reviewRevisionId! }, include: proof });
      return {
        ...this.head(workflow), ...(latest && { name: planOf(latest).name }), isOwner, live: this.live(workflow, liveRevision), operation: operations[0] ?? null,
        latest: latest ? { id: latest.id, number: latest.number, status: this.workflows.statusOf(latest, await this.workflows.current(this.db, workflow, planOf(latest))) } : null,
        lastExecution: executions[0] ? { status: executions[0].status, startedAt: executions[0].startedAt } : null,
      };
    }));
  }

  @Post('workflows') @Allow('automation.use') @HttpCode(202) @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async create(@Body() { requestKey, template, request, agentId, cloudAllowed = false }: CreateDto) {
    const ownerId = currentUser().id;
    if (Boolean(template) === Boolean(request)) rule('Vui lòng mô tả công việc hoặc chọn một mẫu.');
    const known = await this.db.automationWorkflow.findUnique({ where: { requestKey }, include: { operations: { where: { kind: 'design' }, orderBy: { id: 'asc' }, take: 1 } } });
    if (known) return known.ownerId === ownerId ? { id: known.id, operationId: known.operations[0]?.id ?? null } : fail(409, 'DUPLICATE', 'Mã yêu cầu đã được dùng.');
    const prepared = request ? await this.designer.prepare(agentId ?? rule('Vui lòng chọn Agent soạn quy trình.'), request, cloudAllowed) : null;
    const { workflow, operationId } = await this.db.$transaction(async (tx) => {
      const created = await tx.automationWorkflow.create({ data: { ownerId, requestKey, cloudAllowed, name: template ? templates[template].name : 'Quy trình đang soạn' } });
      await audit(tx, 'automation_workflow.created', 'automation_workflow', created.id, { template: template ?? null, cloudAllowed });
      if (template) await this.workflows.addRevision(tx, created, null, { ...templates[template], timezone: config.automation.timezone }, 'template');
      return { workflow: created, operationId: prepared ? (await this.designer.record(tx, created.id, prepared.request, prepared.identifier)).id : null };
    });
    if (prepared) this.designer.begin(operationId!, workflow, null, prepared);
    return { id: workflow.id, operationId };
  }

  @Get('workflows/:id') @Allow('automation.use')
  async detail(@Id() id: string) {
    const workflow = await this.workflows.visible(id);
    const isOwner = workflow.ownerId === currentUser().id;
    const [rows, live, operations, owner, approver] = await Promise.all([
      this.db.automationRevision.findMany({ where: { workflowId: id, ...(!isOwner && { id: workflow.reviewRevisionId! }) }, orderBy: { number: 'desc' }, include: proof }),
      workflow.liveRevisionId ? this.db.automationRevision.findUnique({ where: { id: workflow.liveRevisionId } }) : null,
      // What the owner told a model is between the owner and the model.
      this.db.automationOperation.findMany({ where: { workflowId: id, ...(!isOwner && { kind: { in: [...REMOTE] } }) }, orderBy: { id: 'desc' }, take: 20, select: operationShown }),
      this.db.user.findUniqueOrThrow({ where: { id: workflow.ownerId }, select: { fullName: true } }),
      workflow.approverId ? this.db.user.findUnique({ where: { id: workflow.approverId }, select: { id: true, fullName: true } }) : null,
    ]);
    const revisions = await Promise.all(rows.map(async ({ tests, approvals, plan: _, ...row }) => {
      const plan = planOf(rows.find((item) => item.id === row.id)!);
      const current = await this.workflows.current(this.db, workflow, plan);
      const next = nextRun(plan);
      return {
        id: row.id, number: row.number, plan, origin: row.origin, createdAt: row.createdAt, createdBy: row.createdBy.fullName,
        status: this.workflows.statusOf({ ...row, plan: rows.find((item) => item.id === row.id)!.plan, tests, approvals }, current), missing: current.missing, latestTestId: tests[0]?.id ?? null,
        approvals: approvals.map(({ id: approvalId, createdAt, approvedBy }) => ({ id: approvalId, createdAt, approvedBy: approvedBy.fullName })),
        connections: await this.used(plan, current.connections), nextRun: next, period: next && periodOf(plan, next),
      };
    }));
    const hasWebhook = [revisions[0]?.plan, live && planOf(live)].some((plan) => plan?.trigger.kind === 'webhook');
    return {
      // Someone who approves one revision does not learn the name of a later draft.
      ...this.head(workflow), ...(revisions[0] && { name: revisions[0].plan.name }), isOwner, owner: owner.fullName, cloudAllowed: workflow.cloudAllowed, live: this.live(workflow, live), revisions, operations: operations.reverse(),
      review: approver && workflow.reviewRevisionId ? { approver: approver.fullName, revisionId: workflow.reviewRevisionId } : null,
      hasHookKey: isOwner && workflow.hookKeyHash !== null,
      webhookUrl: isOwner && hasWebhook ? this.n8n.main.webhookUrl(workflow.webhookPath) : null,
    };
  }

  @Patch('workflows/:id') @Allow('automation.use')
  async consent(@Id() id: string, @Body() { cloudAllowed }: ConsentDto) {
    await this.workflows.own(id);
    await this.db.$transaction(async (tx) => {
      await tx.automationWorkflow.update({ where: { id }, data: { cloudAllowed } });
      await audit(tx, 'automation_workflow.consent_changed', 'automation_workflow', id, { cloudAllowed });
    });
    return { cloudAllowed };
  }

  /** By form, from an older revision, or by asking a model. */
  @Post('workflows/:id/revisions') @Allow('automation.use') @HttpCode(202) @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async revise(@Id() id: string, @Body() { baseRevisionId, plan, restoreRevisionId, request, agentId }: RevisionDto) {
    const workflow = await this.workflows.own(id);
    if ([plan, restoreRevisionId, request].filter(Boolean).length !== 1) rule('Vui lòng gửi đúng một cách chỉnh sửa.');
    const base = baseRevisionId ?? null;
    if (request) {
      const prepared = await this.designer.prepare(agentId ?? rule('Vui lòng chọn Agent soạn quy trình.'), request, workflow.cloudAllowed);
      const operation = await this.db.$transaction(async (tx) => {
        const recorded = await this.designer.record(tx, id, request, prepared.identifier);
        const latest = await tx.automationRevision.findFirst({ where: { workflowId: id }, orderBy: { number: 'desc' } });
        if ((latest?.id ?? null) !== base) fail(409, 'OUTDATED', 'Quy trình đã có phiên bản mới hơn. Vui lòng tải lại trang.');
        return recorded;
      });
      this.designer.begin(operation.id, workflow, base, prepared);
      return { operationId: operation.id, revisionId: null };
    }
    const revision = await this.db.$transaction(async (tx) => {
      const wanted = plan ?? found(await tx.automationRevision.findFirst({ where: { id: restoreRevisionId!, workflowId: id } })).plan;
      return this.workflows.addRevision(tx, workflow, base, wanted, plan ? 'form' : 'rollback');
    });
    return { operationId: null, revisionId: revision.id };
  }

  /** Asks someone with the right to publish. They get to see exactly this revision. */
  @Post('workflows/:id/review-request') @Allow('automation.use') @HttpCode(200)
  async requestReview(@Id() id: string, @Body() { revisionId, approverId }: ReviewDto) {
    await this.workflows.own(id);
    const approver = await this.db.user.findFirst({ where: { id: approverId, isActive: true } });
    if (!approver || !can(approver, 'automation.publish')) rule('Người này không có quyền duyệt quy trình.');
    return this.db.$transaction(async (tx) => {
      await this.workflows.lock(tx, id);
      const latest = await tx.automationRevision.findFirst({ where: { workflowId: id }, orderBy: { number: 'desc' } });
      if (latest?.id !== revisionId) fail(409, 'OUTDATED', 'Quy trình đã có phiên bản mới hơn. Vui lòng tải lại trang.');
      await tx.automationWorkflow.update({ where: { id }, data: { approverId, reviewRevisionId: revisionId } });
      await audit(tx, 'automation_review.requested', 'automation_revision', revisionId, { workflowId: id, approverId });
      return { revisionId };
    });
  }

  @Post('revisions/:id/tests') @Allow('automation.use') @HttpCode(202) @Throttle({ default: { limit: 60, ttl: 60_000 } })
  test(@Id() id: string) {
    return this.tester.start(id);
  }
  @Get('tests/:id') @Allow('automation.use')
  async testResult(@Id() id: string) {
    const { revisionId, ...test } = found(await this.db.automationTest.findUnique({ where: { id }, select: { ...testShown, revisionId: true } }));
    await this.workflows.revision(revisionId);
    return { ...test, revisionId };
  }

  @Post('revisions/:id/approve-and-enable') @Allow('automation.publish') @HttpCode(202)
  approve(@Id() id: string, @Body() { testId }: ApproveDto) {
    return this.publisher.approve(id, testId);
  }

  /** For looking at or rebuilding elsewhere. It holds no key, address, chat id or webhook path. */
  @Get('revisions/:id/export') @Allow('automation.use')
  async export(@Id() id: string) {
    const { workflow, ...revision } = await this.workflows.revision(id);
    const plan = planOf(revision);
    const { connections } = await this.workflows.connections(this.db, plan, workflow.ownerId);
    const all: Connection[] = connectionsOf(plan).map(({ alias, kind }) => connections.find((item) => item.alias === alias && item.kind === kind)
      ?? { alias, kind, config: kind === 'telegram' ? { chatId: '0' } : defaultOrders, credentialId: '' });
    return forExport(this.workflows.real(workflow, plan, all));
  }

  /** Stopping is always safe, so the owner may do it without the right to publish. */
  @Post('workflows/:id/pause') @Allow('automation.use') @HttpCode(202)
  async pause(@Id() id: string) {
    return this.publisher.order(await this.workflows.visible(id), 'pause');
  }
  @Post('workflows/:id/resume') @Allow('automation.publish') @HttpCode(202)
  async resume(@Id() id: string) {
    return this.publisher.order(await this.workflows.visible(id), 'resume');
  }

  @Get('workflows/:id/executions') @Allow('automation.use')
  async executions(@Id() id: string, @Query() query: PageQuery) {
    const { syncedAt } = await this.workflows.visible(id);
    const [total, items] = await Promise.all([
      this.db.automationExecution.count({ where: { workflowId: id } }),
      this.db.automationExecution.findMany({ where: { workflowId: id }, orderBy: { startedAt: 'desc' }, ...slice(query), select: { id: true, n8nExecutionId: true, status: true, failedStep: true, startedAt: true, stoppedAt: true } }),
    ]);
    return { total, items, syncedAt };
  }

  @Get('operations/:id') @Allow('automation.use')
  async operation(@Id() id: string) {
    const { workflowId, ...operation } = found(await this.db.automationOperation.findUnique({ where: { id }, select: { ...operationShown, workflowId: true } }));
    const { ownerId } = await this.workflows.visible(workflowId);
    if (operation.kind === 'design' && ownerId !== currentUser().id) return found(null);
    return { ...operation, workflowId };
  }

  private head({ id, name, state, notice, syncedAt }: AutomationWorkflow) { return { id, name, state, notice, syncedAt }; }
  private live(workflow: AutomationWorkflow, revision: { id: string; number: number; plan: unknown } | null) {
    if (!revision) return null;
    const plan = planOf(revision as Parameters<typeof planOf>[0]);
    return { revisionId: revision.id, number: revision.number, timezone: plan.timezone, nextRun: workflow.state === 'running' ? nextRun(plan) : null };
  }
  /** What the summary before an approval says about each connection. Only the host of an address is shown. */
  private async used(plan: ReturnType<typeof planOf>, connections: Connection[]) {
    const labels = new Map((await this.db.automationConnection.findMany({ where: { alias: { in: connections.flatMap(({ alias }) => alias ?? []) } }, select: { alias: true, label: true } })).map(({ alias, label }) => [alias, label]));
    if (isCode(plan)) {
      const [{ id: stepId, project }] = plan.steps;
      const row = project && (await this.db.studioProject.findUnique({ where: { id: project } }));
      return row ? [{ stepId, alias: null, kind: 'project', label: row.name, host: null }] : [];
    }
    return connectionsOf(plan).flatMap(({ stepId, alias, kind }) => {
      const row = connections.find((item) => item.alias === alias && item.kind === kind);
      return row ? [{ stepId, alias, kind, label: labels.get(alias!)!, host: kind === 'orders_http' ? new URL((row.config as OrdersConfig).url).host : null }] : [];
    });
  }
}
