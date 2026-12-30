// What a workflow may consist of. A model or a form can only fill in this catalogue; n8n is never mentioned in it.
import { Ajv2020 } from 'ajv/dist/2020.js';

export type Trigger = { kind: 'daily'; time: string } | { kind: 'webhook' } | { kind: 'code' };
export type Step =
  | { id: string; kind: 'readOrders'; source: string | null; period: 'yesterday' }
  | { id: string; kind: 'requestOrders'; period: 'reportDate' }
  | { id: string; kind: 'filterPaid'; input: string }
  | { id: string; kind: 'countAndSumVnd'; input: string; empty: 'zero' }
  | { id: string; kind: 'onlyIf'; input: string; field: 'count' | 'totalVnd'; operator: 'atLeast' | 'atMost'; value: number }
  | { id: string; kind: 'formatSalesReport'; input: string; title: string }
  | { id: string; kind: 'telegramSend'; input: string; target: string | null }
  | { id: string; kind: 'respondJson'; input: string }
  | { id: string; kind: 'agentTask'; project: string | null; agent: 'code' | 'design' | 'data' }
  | { id: string; kind: 'runChecks'; input: string; environment: 'node' | 'python' | 'dotnet'; setup: string | null; test: string | null; maxFixes: number }
  | { id: string; kind: 'awaitReview'; input: string };
export interface Plan { schemaVersion: 1; name: string; timezone: string; trigger: Trigger; steps: Step[] }
export type StepKind = Step['kind'];

export const MAX_STEPS = 12;
export const stepLabels: Record<StepKind, string> = {
  readOrders: 'Lấy đơn hôm qua', requestOrders: 'Nhận danh sách đơn', filterPaid: 'Lọc đã thanh toán', countAndSumVnd: 'Đếm và tính tổng',
  onlyIf: 'Chỉ tiếp tục nếu', formatSalesReport: 'Soạn tin', telegramSend: 'Gửi Telegram', respondJson: 'Trả kết quả JSON',
  agentTask: 'AI sửa code', runChecks: 'Chạy test', awaitReview: 'Chờ bạn duyệt',
};

const id = { type: 'string', pattern: '^[a-z][a-z0-9_]{0,29}$' };
const alias = { type: ['string', 'null'], pattern: '^[a-z][a-z0-9_-]{0,49}$' };
/** A label only. Characters that n8n reads as an expression are not accepted. */
const label = { type: 'string', minLength: 1, maxLength: 100, pattern: '^[^{}=$`<>\\u0000-\\u001f][^{}$`<>\\u0000-\\u001f]*$' };
/** One line for a shell inside a container of its own. n8n never sees it. */
const command = { type: ['string', 'null'], minLength: 1, maxLength: 500, pattern: '^[^\\u0000-\\u001f]+$' };
const object = (properties: Record<string, object>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const step = (kind: StepKind, properties: Record<string, object>) => object({ id, kind: { const: kind }, ...properties });
export const planSchema = object({
  schemaVersion: { const: 1 },
  name: label,
  timezone: { type: 'string', maxLength: 60 },
  trigger: { oneOf: [object({ kind: { const: 'daily' }, time: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' } }), object({ kind: { const: 'webhook' } }), object({ kind: { const: 'code' } })] },
  steps: {
    type: 'array', minItems: 2, maxItems: MAX_STEPS,
    items: {
      oneOf: [
        step('readOrders', { source: alias, period: { const: 'yesterday' } }), step('requestOrders', { period: { const: 'reportDate' } }), step('filterPaid', { input: id }),
        step('countAndSumVnd', { input: id, empty: { const: 'zero' } }),
        step('onlyIf', { input: id, field: { enum: ['count', 'totalVnd'] }, operator: { enum: ['atLeast', 'atMost'] }, value: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } }),
        step('formatSalesReport', { input: id, title: label }), step('telegramSend', { input: id, target: alias }), step('respondJson', { input: id }),
        step('agentTask', { project: { type: ['string', 'null'], pattern: '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' }, agent: { enum: ['code', 'design', 'data'] } }),
        step('runChecks', { input: id, environment: { enum: ['node', 'python', 'dotnet'] }, setup: command, test: command, maxFixes: { type: 'integer', minimum: 0, maximum: 5 } }), step('awaitReview', { input: id }),
      ],
    },
  },
}) as unknown as { type: 'object'; properties: Record<string, object>; required: string[]; additionalProperties: false };

const matches = new Ajv2020({ allErrors: false, discriminator: false, allowUnionTypes: true }).compile(planSchema);

/** What a step takes and what it leaves for the next one. */
const flow: Record<StepKind, { takes: string[]; gives: string }> = {
  readOrders: { takes: ['start'], gives: 'orders' }, requestOrders: { takes: ['start'], gives: 'orders' }, filterPaid: { takes: ['orders'], gives: 'paid' },
  countAndSumVnd: { takes: ['paid'], gives: 'summary' }, onlyIf: { takes: ['summary'], gives: 'summary' }, formatSalesReport: { takes: ['summary'], gives: 'message' },
  telegramSend: { takes: ['message'], gives: 'end' }, respondJson: { takes: ['summary'], gives: 'end' },
  agentTask: { takes: ['start'], gives: 'change' }, runChecks: { takes: ['change'], gives: 'checked' }, awaitReview: { takes: ['checked'], gives: 'end' },
};

export function isTimezone(zone: string): boolean {
  if (zone !== 'UTC' && !/^[A-Za-z]+(?:\/[A-Za-z_+\-0-9]+){1,2}$/.test(zone)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
}

/** Reasons to refuse a plan, in words a person can act on. The plan is safe to use when there are none. */
export function planErrors(value: unknown): string[] {
  if (!matches(value)) {
    const error = matches.errors!.find(({ keyword }) => keyword !== 'oneOf' && keyword !== 'const') ?? matches.errors![0]!;
    const at = /^\/steps\/(\d+)/.exec(error.instancePath);
    const kind = at && (value as { steps?: { kind?: unknown }[] }).steps?.[Number(at[1])]?.kind;
    if (at && !Object.hasOwn(stepLabels, String(kind))) return [`Bước ${Number(at[1]) + 1} chưa được hỗ trợ.`];
    if (error.instancePath === '/trigger/time') return ['Giờ chạy phải có dạng HH:MM, từ 00:00 đến 23:59.'];
    return [`Kế hoạch không hợp lệ tại ${error.instancePath || '/'} (${error.keyword}).`];
  }
  const plan = value as unknown as Plan;
  const errors: string[] = [];
  if (!isTimezone(plan.timezone)) errors.push('Múi giờ không tồn tại.');
  if (new Set(plan.steps.map((item) => item.id)).size !== plan.steps.length) errors.push('Hai bước trùng mã.');
  let given = 'start';
  let previous: Step | null = null;
  for (const [index, item] of plan.steps.entries()) {
    const name = `Bước ${index + 1} (${stepLabels[item.kind]})`;
    // Each step reads the one before it, so there can be neither a loop nor a loose step.
    if (previous && (!('input' in item) || item.input !== previous.id)) errors.push(`${name} phải nối với bước ngay trước nó.`);
    else if (!flow[item.kind].takes.includes(given)) errors.push(`${name} đặt sai vị trí.`);
    given = flow[item.kind].gives;
    previous = item;
  }
  if (given !== 'end') errors.push('Bước cuối phải gửi hoặc trả kết quả.');
  const kinds = plan.steps.map((item) => item.kind);
  if (plan.trigger.kind === 'daily' && (kinds.includes('requestOrders') || kinds.includes('respondJson'))) errors.push('Lịch hằng ngày phải lấy đơn từ một kết nối và không có nơi trả JSON.');
  if (plan.trigger.kind === 'webhook' && (kinds.includes('readOrders') || kinds.includes('telegramSend'))) errors.push('Webhook nhận đơn trong yêu cầu và trả JSON.');
  if ((plan.trigger.kind === 'code') !== kinds.includes('agentTask')) errors.push('Các bước về code chỉ dùng được khi quy trình khởi động bằng việc giao hoặc commit.');
  return errors;
}

export type CodePlan = Omit<Plan, 'steps'> & { steps: [Extract<Step, { kind: 'agentTask' }>, Extract<Step, { kind: 'runChecks' }>, Extract<Step, { kind: 'awaitReview' }>] };
/** A checked code plan always has these three steps in this order. */
export const isCode = (plan: Plan): plan is Plan & CodePlan => plan.trigger.kind === 'code';

/** The day a daily report is about: from its first moment up to, but not including, the first moment of the next one. */
export function periodOf(plan: Plan, runAt: Date): { from: Date; to: Date } {
  const day = new Date(wallClock(plan.timezone, runAt));
  const midnight = (offset: number) => momentOf(plan.timezone, Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + offset));
  return { from: midnight(-1), to: midnight(0) };
}

export const connectionsOf = (plan: Plan) => plan.steps.flatMap((item): { stepId: string; alias: string | null; kind: 'orders_http' | 'telegram' }[] =>
  item.kind === 'readOrders' ? [{ stepId: item.id, alias: item.source, kind: 'orders_http' }] : item.kind === 'telegramSend' ? [{ stepId: item.id, alias: item.target, kind: 'telegram' }] : []);

export const templates: Record<'code-task' | 'daily-sales' | 'webhook-sales', Plan> = {
  'code-task': {
    schemaVersion: 1, name: 'AI sửa code và chạy test', timezone: 'Asia/Ho_Chi_Minh', trigger: { kind: 'code' },
    steps: [
      { id: 'task', kind: 'agentTask', project: null, agent: 'code' },
      { id: 'check', kind: 'runChecks', input: 'task', environment: 'node', setup: 'npm ci', test: 'npm test', maxFixes: 2 },
      { id: 'review', kind: 'awaitReview', input: 'check' },
    ],
  },
  'daily-sales': {
    schemaVersion: 1, name: 'Doanh thu hôm qua', timezone: 'Asia/Ho_Chi_Minh', trigger: { kind: 'daily', time: '08:00' },
    steps: [
      { id: 'orders', kind: 'readOrders', source: null, period: 'yesterday' }, { id: 'paid', kind: 'filterPaid', input: 'orders' }, { id: 'sum', kind: 'countAndSumVnd', input: 'paid', empty: 'zero' },
      { id: 'message', kind: 'formatSalesReport', input: 'sum', title: 'Báo cáo doanh thu' }, { id: 'send', kind: 'telegramSend', input: 'message', target: null },
    ],
  },
  'webhook-sales': {
    schemaVersion: 1, name: 'Tính doanh thu qua webhook', timezone: 'Asia/Ho_Chi_Minh', trigger: { kind: 'webhook' },
    steps: [
      { id: 'orders', kind: 'requestOrders', period: 'reportDate' }, { id: 'paid', kind: 'filterPaid', input: 'orders' }, { id: 'sum', kind: 'countAndSumVnd', input: 'paid', empty: 'zero' },
      { id: 'reply', kind: 'respondJson', input: 'sum' },
    ],
  },
};

/** The clock on the wall in a time zone, as if it were UTC. */
function wallClock(zone: string, date: Date): number {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(date).map((part) => [part.type, Number(part.value)]));
  return Date.UTC(parts.year!, parts.month! - 1, parts.day, parts.hour, parts.minute, parts.second);
}
/** The moment at which the clock in a time zone shows `wanted`, given as if it were UTC. */
export function momentOf(zone: string, wanted: number): Date {
  // Twice, because the offset at the guess can differ from the offset at the result when clocks change.
  const guess = wanted - (wallClock(zone, new Date(wanted)) - wanted);
  return new Date(wanted - (wallClock(zone, new Date(guess)) - guess));
}

/** The next moment a daily workflow starts. */
export function nextRun(plan: Plan, now = new Date()): Date | null {
  if (plan.trigger.kind !== 'daily') return null;
  const [hour, minute] = plan.trigger.time.split(':').map(Number) as [number, number];
  const today = new Date(wallClock(plan.timezone, now));
  for (let day = 0; ; day++) {
    const next = momentOf(plan.timezone, Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + day, hour, minute));
    if (next > now) return next;
  }
}
