import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { currentUser, runAsSystem } from '../../common/context.ts';
import { fail } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { audit } from '../../db/audit.ts';
import { PrismaService } from '../../db/prisma.service.ts';
import type { AutomationWorkflow, Prisma } from '../../generated/prisma/client.ts';
import { compile, previewName } from './compiler.ts';
import type { Connection, OrdersConfig } from './connections.ts';
import { Instances } from './instances.ts';
import { N8nError } from './n8n.client.ts';
import { type Plan, templates } from './plan.ts';
import { scenariosFor } from './samples.ts';
import { planOf, stepName, WorkflowsService } from './workflows.service.ts';

const MAX_MINUTES = 3;
const HEADER = 'X-TIC-Test';
/** A failure that the person can read. */
class TestProblem extends Error {}

/** Runs a revision on n8n-preview with sample data, and leaves nothing behind. */
@Injectable()
export class TesterService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Automation');
  private timer: NodeJS.Timeout | null = null;
  private readonly active = new Set<string>();
  constructor(private readonly db: PrismaService, private readonly n8n: Instances, private readonly workflows: WorkflowsService) {}

  async onModuleInit() {
    // A test cannot survive a restart. Its temporary workflow may have, and is removed below.
    await this.db.automationTest.updateMany({ where: { status: 'running' }, data: { status: 'failed', error: 'API đã khởi động lại khi đang chạy thử. Vui lòng chạy lại.', finishedAt: new Date() } });
    if (!config.automation.enabled) return;
    const sweep = () => runAsSystem(() => void this.sweep());
    this.timer = setInterval(sweep, config.automation.syncSeconds * 1000).unref();
    sweep();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async start(revisionId: string) {
    const { workflow, ...revision } = await this.workflows.revision(revisionId);
    this.n8n.requireEnabled();
    const plan = planOf(revision);
    const test = await this.db.$transaction(async (tx) => {
      await this.workflows.lock(tx, workflow.id);
      const latest = await tx.automationRevision.findFirstOrThrow({ where: { workflowId: workflow.id }, orderBy: { number: 'desc' } });
      if (latest.id !== revisionId) fail(409, 'OUTDATED', 'Quy trình đã có phiên bản mới hơn. Vui lòng tải lại trang.');
      if (await tx.automationTest.count({ where: { status: 'running', revision: { workflowId: workflow.id } } })) fail(409, 'TEST_ACTIVE', 'Đang có một lượt chạy thử.');
      const current = await this.workflows.current(tx, workflow, plan);
      const created = await tx.automationTest.create({ data: { revisionId, digest: current.digest, startedById: currentUser().id } });
      await audit(tx, 'automation_test.started', 'automation_test', created.id, { workflowId: workflow.id, number: revision.number });
      return { ...created, ...current };
    });
    this.active.add(test.id);
    // Not awaited: the page follows the test through the database.
    void this.work(test.id, workflow, plan, test.connections, test.fields).finally(() => this.active.delete(test.id));
    return { id: test.id };
  }

  /** Proves the setup without a workflow of a person: nothing gets out, and a call without the secret is refused. */
  async checkSetup() {
    this.n8n.requireEnabled();
    const id = randomUUID();
    try {
      await this.requireIsolation(id);
      await this.open(id, templates['webhook-sales'], id, []);
      return { ok: true, message: 'Môi trường thử được cách ly, webhook thử đòi khoá riêng.' };
    } catch (error) { return { ok: false, message: this.explain(error) }; } finally { await this.clean(id).catch(() => {}); }
  }

  private async work(id: string, workflow: AutomationWorkflow, plan: Plan, connections: Connection[], fields: OrdersConfig) {
    const started = Date.now();
    let result: Prisma.InputJsonObject | undefined;
    let error: string | null = null;
    let isUncertain = false;
    try {
      await this.requireIsolation(id);
      const outcome = await this.run(id, workflow, plan, connections, fields, started);
      result = outcome.result;
      error = outcome.error;
    } catch (problem) {
      error = this.explain(problem);
      isUncertain = problem instanceof N8nError && ['unknown', 'offline'].includes(problem.problem);
    }
    try {
      await this.clean(id);
      // A request without an answer can still take effect, so the sweep looks again later.
      if (!isUncertain) await this.db.automationTest.update({ where: { id }, data: { cleanedAt: new Date() } });
    } catch { this.logger.warn(`Test ${id} is not cleaned up yet`); }
    try {
      await this.db.$transaction(async (tx) => {
        await tx.automationTest.update({ where: { id }, data: { status: error ? 'failed' : 'passed', result, error, finishedAt: new Date() } });
        await audit(tx, `automation_test.${error ? 'failed' : 'passed'}`, 'automation_test', id, { workflowId: workflow.id, durationMs: Date.now() - started });
      });
    } catch { this.logger.error(`Test ${id} could not be closed`); }
  }

  private async run(id: string, workflow: AutomationWorkflow, plan: Plan, connections: Connection[], fields: OrdersConfig, started: number) {
    const { preview } = this.n8n;
    const { remoteId, secret } = await this.open(id, plan, workflow.id, connections);
    const scenarios = scenariosFor(plan, fields);
    const shown = [];
    let error: string | null = null;
    for (const { key, label, body, expected } of scenarios) {
      if (Date.now() - started > MAX_MINUTES * 60_000) throw new TestProblem(`Chạy thử quá ${MAX_MINUTES} phút nên đã bị dừng.`);
      const answer = await preview.callWebhook(id, { [HEADER]: secret }, { testId: id, ...body });
      const actual = (answer.body ?? {}) as { testId?: unknown; error?: unknown; skipped?: unknown; steps?: Record<string, unknown> };
      let problem: string | null = null;
      if (actual.testId !== id) problem = 'n8n-preview trả kết quả không đọc được.';
      else if (!expected) { if (answer.status !== 422 || !['INVALID_ORDERS', 'STEP_FAILED'].includes(String(actual.error))) problem = 'Trường hợp hỏng không bị dừng lại.'; } else {
        const wrong = answer.status !== 200 || !actual.steps ? plan.steps[0]!.id : Object.keys({ ...expected.steps, ...actual.steps }).find((step) => !isDeepStrictEqual(actual.steps![step], expected.steps[step]));
        if (wrong !== undefined) problem = `Bước "${stepName(plan, wrong)}" cho kết quả khác mong đợi.`;
        else if (actual.skipped !== expected.skipped) problem = 'Điều kiện dừng cho kết quả khác mong đợi.';
      }
      error ??= problem && `${label}: ${problem}`;
      shown.push({ key, label, ok: !problem, problem, isRefused: !expected, skipped: actual.skipped === true, steps: (actual.steps ?? {}) as Prisma.InputJsonObject });
    }
    error ??= await this.checkExecutions(remoteId, scenarios.map(({ expected }) => (expected ? 'success' : 'error')));
    const replaced = plan.steps.filter((step) => ['readOrders', 'telegramSend', 'agentTask', 'runChecks'].includes(step.kind)).map((step) => step.id);
    return { error, result: { clock: scenarios[0]!.body.now ?? null, scenarios: shown, replacedTrigger: plan.trigger.kind === 'daily', replacedSteps: replaced } };
  }

  /** Puts the temporary workflow on n8n-preview and waits until it listens. */
  private async open(id: string, plan: Plan, workflowId: string, connections: Connection[]) {
    const { preview } = this.n8n;
    // A key of its own for each test, and never the API key.
    const secret = randomBytes(24).toString('hex');
    const credential = await preview.createHeaderCredential(previewName(id), HEADER, secret);
    const created = await preview.create(compile(plan, { workflowId, webhookPath: id, connections }, { testId: id, credentialId: credential.id }));
    await preview.publish(created.id, created.versionId);
    if (!(await preview.waitForWebhook(id, true))) throw new TestProblem('n8n-preview chưa mở được bản thử. Vui lòng chạy lại.');
    if ((await preview.callWebhook(id, {}, { testId: id })).status !== 403) throw new TestProblem('Webhook thử không đòi khoá, nên lượt thử bị dừng.');
    return { remoteId: created.id, secret };
  }

  /** An answer alone does not prove that a run ended well. */
  private async checkExecutions(workflowId: string, wanted: string[]): Promise<string | null> {
    let seen: string[] = [];
    for (let tries = 0; tries < 30; tries++) {
      seen = (await this.n8n.preview.executions(workflowId)).data.map(({ status }) => status);
      if (seen.length === wanted.length && isDeepStrictEqual([...seen].sort(), [...wanted].sort())) return null;
      await sleep(250);
    }
    return `n8n-preview ghi nhận ${seen.length} lượt chạy với trạng thái khác mong đợi.`;
  }

  /** Without network nodes a test cannot reach anything, whatever the workflow says. The network of the container is closed as well. */
  private async requireIsolation(id: string) {
    const { preview } = this.n8n;
    const path = randomUUID();
    const node = (name: string, type: string, typeVersion: number, parameters: Record<string, unknown>, x: number) => ({ id: name, name, type: `n8n-nodes-base.${type}`, typeVersion, position: [x, 0] as [number, number], parameters });
    const created = await preview.create({
      name: `${previewName(id)} isolation`, settings: { executionOrder: 'v1' },
      nodes: [{ ...node('a', 'webhook', 2.1, { httpMethod: 'POST', path, options: {} }, 0), webhookId: path }, node('b', 'httpRequest', 4.2, { method: 'GET', url: 'http://127.0.0.1:9/', options: {} }, 220)],
      connections: { a: { main: [[{ node: 'b', type: 'main', index: 0 }]] } },
    });
    let isRefused = false;
    try { await preview.publish(created.id, created.versionId); } catch (error) {
      if (!(error instanceof N8nError) || error.problem !== 'rejected') throw error;
      isRefused = true;
    }
    if (!isRefused) throw new TestProblem('n8n-preview cho phép gọi mạng nên chưa được cách ly. Hãy dùng đúng cấu hình trong docker-compose.yml.');
  }

  /** Removes what carries the name of this test and nothing else. */
  private async clean(id: string) {
    const { preview } = this.n8n;
    for (const workflow of await preview.find(previewName(id))) await preview.remove(workflow.id);
    for (const credential of await preview.credentials()) if (credential.name === previewName(id)) await preview.removeCredential(credential.id);
  }
  private async sweep() {
    try {
      const left = await this.db.automationTest.findMany({ where: { cleanedAt: null }, select: { id: true }, take: 50 });
      for (const { id } of left) {
        if (this.active.has(id)) continue;
        await this.clean(id);
        await this.db.automationTest.update({ where: { id }, data: { cleanedAt: new Date() } });
      }
    } catch (error) { if (!(error instanceof N8nError)) this.logger.error('Cleaning up tests failed'); }
  }
  private explain(error: unknown): string {
    if (error instanceof TestProblem || error instanceof N8nError) return error.message;
    this.logger.error(`Test failed: ${error instanceof Error ? error.name : 'unknown error'}`);
    return 'Chạy thử gặp lỗi. Vui lòng thử lại.';
  }
}
