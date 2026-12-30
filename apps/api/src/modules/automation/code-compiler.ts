// The nodes of a code workflow. n8n decides what comes next; the API does the work and answers with the outcome, never with code.
import { createHash } from 'node:crypto';
import type { Graph } from './compiler.ts';
import type { CodePlan, Step } from './plan.ts';

type Point = [node: string, output: number];
interface Names { start: string; nodeName: (step: Step) => string; uuidFor: (text: string) => string }

/** Binds what n8n was approved for to what the API does: project, agent, commands and limits. */
export const planHash = (plan: CodePlan) => createHash('sha256').update(JSON.stringify(plan.steps.map((step) => Object.entries(step).sort(([a], [b]) => (a < b ? -1 : 1))))).digest('hex');

const PAUSE_SECONDS = 3;
const q = (value: unknown) => JSON.stringify(value);

export function compileCode(plan: CodePlan, { workflowId, apiUrl }: { workflowId: string; apiUrl?: string }, isPreview: boolean, graph: Graph, { start, nodeName, uuidFor }: Names) {
  const { add, link, set, when, respond } = graph;
  const [task, check, review] = plan.steps;
  const body = `$(${q(start)}).first().json.body`;
  const STOP = 'Dừng vì có bước lỗi';
  let first: Point = [start, 0];
  if (isPreview) first = [set('Chuẩn bị', '{ fixes: 0, trail: [] }', first), 0];
  // A commit is checked first. Without a failure no model is asked.
  const hasTask = when('Có việc cần làm?', `${body}.startWith === 'agent'`, first);
  add(STOP, 'stopAndError', { errorType: 'errorMessage', errorMessage: 'STEP_FAILED' }, null, {}, 200);

  /** Starts a step and gives the two ways out of it. */
  let work: (step: Step, order: 'agent' | 'checks') => { entry: string; done: Point; failed: Point };
  if (isPreview) {
    work = (step, order) => {
      const entry = nodeName(step);
      if (order === 'agent') {
        add(entry, 'set', raw(`{ status: 'done', fixes: $json.trail.length ? $json.fixes + 1 : 0, trail: [...$json.trail, { step: ${q(step.id)}, fixes: $json.trail.length ? $json.fixes + 1 : 0 }] }`), null);
      } else {
        const outcome = `${body}.outcomes[$json.trail.filter((item) => item.step === ${q(step.id)}).length]`;
        add(entry, 'set', raw(`{ status: ${outcome} === 'error' ? 'error' : 'done', ok: ${outcome} === true, fixes: $json.fixes, trail: [...$json.trail, { step: ${q(step.id)}, ok: ${outcome} === true }] }`), null);
      }
      const good = when(`Không lỗi? [${step.id}]`, "$json.status === 'done'", [entry, 0]);
      return { entry, done: [good, 0], failed: [good, 1] };
    };
  } else {
    if (!apiUrl) throw new Error('A published code plan needs the address of the API');
    const common = {
      url: `=${apiUrl}/automation/code-runs/{{ encodeURIComponent(${body}.runId) }}/steps`, sendHeaders: true, headerParameters: { parameters: [{ name: 'X-TIC-Run', value: `={{ ${body}.token }}` }] },
      options: { redirect: { redirect: { followRedirects: false } }, timeout: 30_000 },
    };
    const order = (name: string, step: string) => add(name, 'httpRequest', { method: 'POST', ...common, sendBody: true, specifyBody: 'json', jsonBody: q({ step, plan: planHash(plan) }) }, null);
    work = (step, kind) => {
      const entry = order(nodeName(step), kind);
      const pause = add(`Chờ [${step.id}]`, 'wait', { resume: 'timeInterval', amount: PAUSE_SECONDS, unit: 'seconds' }, [entry, 0], { webhookId: uuidFor(`${workflowId} wait ${step.id}`) });
      const look = add(`Xem kết quả [${step.id}]`, 'httpRequest', { method: 'GET', ...common }, [pause, 0]);
      const busy = when(`Còn đang làm? [${step.id}]`, "$json.status === 'running'", [look, 0]);
      link([busy, 0], pause);
      const good = when(`Không lỗi? [${step.id}]`, "$json.status === 'done'", [busy, 1]);
      return { entry, done: [good, 0], failed: [good, 1] };
    };
    order(nodeName(review), 'finish');
  }

  const agent = work(task, 'agent');
  const checks = work(check, 'checks');
  if (isPreview) {
    const refused = respond('Báo bước lỗi', `{ error: 'STEP_FAILED', testId: ${body}.testId }`, agent.failed, 422, 200);
    link(checks.failed, refused);
    link([refused, 0], STOP);
  } else for (const point of [agent.failed, checks.failed]) link(point, STOP);

  link([hasTask, 0], agent.entry);
  link([hasTask, 1], checks.entry);
  link(agent.done, checks.entry);
  const passed = when('Test đạt?', '$json.ok === true', checks.done);
  const again = when('Còn lượt sửa?', `$json.fixes < ${check.maxFixes}`, [passed, 1]);
  link([again, 0], agent.entry);
  if (isPreview) {
    set(nodeName(review), `{ trail: [...$json.trail, { step: ${q(review.id)}, ok: $json.ok, fixes: $json.fixes }] }`, [passed, 0]);
    respond('Trả kết quả thử', `{ testId: ${body}.testId, skipped: false, steps: { ${plan.steps.map(({ id }) => `${q(id)}: $json.trail.filter((item) => item.step === ${q(id)})`).join(', ')} } }`, [nodeName(review), 0]);
  } else link([passed, 0], nodeName(review));
  link([again, 1], nodeName(review));
}
const raw = (expression: string) => ({ mode: 'raw', jsonOutput: `={{ JSON.stringify(${expression}) }}`, options: {} });
