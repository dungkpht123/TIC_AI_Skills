import { Body, Controller, Get, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import type { Request } from 'express';
import { randomBytes } from 'node:crypto';
import { Allow, can, hashToken, Public } from '../../common/access.ts';
import { context, currentUser } from '../../common/context.ts';
import { Id, RefId, Text } from '../../common/dto.ts';
import { found, rule } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { audit } from '../../db/audit.ts';
import { PrismaService } from '../../db/prisma.service.ts';
import { CodeRunsService, type StepOrder } from './code-runs.service.ts';
import { WorkflowsService } from './workflows.service.ts';

class JobDto {
  @RefId('mã yêu cầu') requestKey: string;
  @Text('yêu cầu', 4000) request: string;
}
class HookDto {
  @Text('yêu cầu', 4000) request: string;
}
class CommitQuery {
  @Matches(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/) commit: string;
}
class StepDto {
  @IsIn(['agent', 'checks', 'finish']) step: StepOrder;
  @IsOptional() @IsString() plan?: string;
}
const runShown = { id: true, trigger: true, request: true, commit: true, status: true, step: true, stepStatus: true, checksOk: true, fixes: true, projectId: true, studioRunId: true, error: true, createdAt: true, finishedAt: true } as const;

/** Jobs of code workflows. Only the owner sees them: they show what is in the project. */
@Controller('automation')
export class CodeRunsController {
  constructor(private readonly db: PrismaService, private readonly workflows: WorkflowsService, private readonly jobs: CodeRunsService) {}

  @Get('workflows/:id/code-runs') @Allow('automation.use')
  async list(@Id() id: string) {
    await this.workflows.own(id);
    const jobs = await this.db.automationCodeRun.findMany({ where: { workflowId: id }, orderBy: { id: 'desc' }, take: 20, select: { ...runShown, checks: { orderBy: { id: 'asc' }, select: { id: true, status: true, createdAt: true, finishedAt: true } } } });
    const runs = await this.db.studioRun.findMany({ where: { id: { in: jobs.flatMap(({ studioRunId }) => studioRunId ?? []) } }, select: { id: true, modelIdentifier: true, steps: true, _count: { select: { changes: true } } } });
    return jobs.map((job) => {
      const run = runs.find((item) => item.id === job.studioRunId);
      return { ...job, agent: run ? { model: run.modelIdentifier, steps: run.steps, changedFiles: run._count.changes } : null };
    });
  }
  @Post('workflows/:id/code-runs') @Allow('automation.use') @HttpCode(202) @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async start(@Id() id: string, @Body() { requestKey, request }: JobDto) {
    return this.jobs.start(await this.workflows.own(id), 'button', request, requestKey);
  }
  @Post('code-runs/:id/cancel') @Allow('automation.use') @HttpCode(204)
  async cancel(@Id() id: string) {
    await this.own(id);
    await this.jobs.cancel(id);
  }
  @Get('checks/:id') @Allow('automation.use')
  async check(@Id() id: string) {
    const { codeRunId, ...check } = found(await this.db.automationCheck.findUnique({ where: { id }, select: { id: true, status: true, output: true, codeRunId: true } }));
    await this.own(codeRunId);
    return check;
  }

  /** Makes a new key, shown once. The one before stops working. */
  @Post('workflows/:id/hook-key') @Allow('automation.use') @HttpCode(200)
  async hookKey(@Id() id: string) {
    await this.workflows.own(id);
    const key = randomBytes(32).toString('base64url');
    await this.db.$transaction(async (tx) => {
      await tx.automationWorkflow.update({ where: { id }, data: { hookKeyHash: hashToken(key) } });
      await audit(tx, 'automation_workflow.key_made', 'automation_workflow', id);
    });
    return { key, url: `http://127.0.0.1:${config.port}/api/v1/automation/hooks/${id}` };
  }

  @Post('hooks/:id') @Public() @HttpCode(202) @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async hook(@Id() id: string, @Headers('x-tic-key') key: string | undefined, @Body() { request }: HookDto) {
    return this.jobs.start(await this.hooked(id, key), 'webhook', request, null);
  }
  @Post('hooks/:id/commit') @Public() @HttpCode(202) @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async commit(@Id() id: string, @Headers('x-tic-key') key: string | undefined, @Query() { commit }: CommitQuery, @Req() { body }: Request) {
    const workflow = await this.hooked(id, key);
    if (!Buffer.isBuffer(body)) rule('Vui lòng gửi commit dưới dạng ZIP.', 'ARCHIVE_INVALID');
    return this.jobs.commit(workflow, commit, body as Buffer);
  }

  /** For n8n, with the key of one job. */
  @Post('code-runs/:id/steps') @Public() @HttpCode(202)
  order(@Id() id: string, @Headers('x-tic-run') token: string | undefined, @Body() { step, plan }: StepDto) {
    context().isSystem = true;
    return this.jobs.order(id, token ?? '', step, plan ?? '');
  }
  @Get('code-runs/:id/steps') @Public()
  state(@Id() id: string, @Headers('x-tic-run') token: string | undefined) {
    return this.jobs.state(id, token ?? '');
  }

  private own(id: string) {
    return this.db.automationCodeRun.findFirst({ where: { id, workflow: { ownerId: currentUser().id } } }).then(found);
  }
  /** A wrong key looks like a workflow that does not exist. */
  private async hooked(id: string, key: string | undefined) {
    context().isSystem = true;
    const workflow = await this.db.automationWorkflow.findFirst({ where: { id, hookKeyHash: hashToken(key ?? ''), owner: { isActive: true } }, include: { owner: true } });
    // The key stops working with the right of its owner.
    return found(workflow && can(workflow.owner, 'automation.use') ? workflow : null);
  }
}
