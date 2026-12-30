// Turns a checked plan into nodes of n8n 2.49.9. Each kind of step has one fixed translation.
// The plan reaches an expression only as a JSON string of a value whose form was checked; a model never writes an expression.
import { createHash } from 'node:crypto';
import { compileCode } from './code-compiler.ts';
import { type Connection, credentialTypes, defaultOrders, type OrdersConfig, type TelegramConfig } from './connections.ts';
import { isCode, type Plan, type Step, stepLabels } from './plan.ts';

/** Raise this when a translation changes: it makes earlier tests void. */
export const COMPILER = 'tic-n8n/1';
export const N8N_VERSION = '2.49.9';

export interface Node { id: string; name: string; type: string; typeVersion: number; position: [number, number]; parameters: Record<string, unknown>; credentials?: Record<string, { id: string; name: string }>; webhookId?: string }
type Connections = Record<string, { main: { node: string; type: 'main'; index: number }[][] }>;
export interface N8nWorkflow { name: string; nodes: Node[]; connections: Connections; settings: Record<string, unknown> }

interface Target { workflowId: string; webhookPath: string; connections: Connection[]; /** Where n8n reaches this API. Only code workflows need it. */ apiUrl?: string }
interface Preview { testId: string; credentialId: string }

const versions: Record<string, number> = {
  'n8n-nodes-base.scheduleTrigger': 1.2, 'n8n-nodes-base.webhook': 2.1, 'n8n-nodes-base.httpRequest': 4.2, 'n8n-nodes-base.set': 3.4, 'n8n-nodes-base.if': 2.2,
  'n8n-nodes-base.stopAndError': 1, 'n8n-nodes-base.telegram': 1.2, 'n8n-nodes-base.respondToWebhook': 1.5, 'n8n-nodes-base.wait': 1.1,
};
const PREVIEW_TYPES = ['webhook', 'set', 'if', 'stopAndError', 'respondToWebhook'].map((name) => `n8n-nodes-base.${name}`);

const START = 'Bắt đầu';
const PERIOD = 'Khoảng thời gian';
const CHECK = 'Kiểm tra dữ liệu đơn';
const MAX_ORDERS = 10_000;
/** Keeps the largest possible total an exact number. */
const MAX_AMOUNT = 100_000_000_000;
export const nodeName = (step: Step) => `${stepLabels[step.kind]} [${step.id}]`;
export const previewName = (testId: string) => `tic-test ${testId}`;
export const mainName = (name: string, workflowId: string) => `${name} [tic:${workflowId}]`;

const uuidFor = (text: string) => createHash('sha256').update(text).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-8$4-$5');
const q = (value: unknown) => JSON.stringify(value);
const from = (name: string) => `$(${q(name)}).item.json`;

/** Collects nodes and the lines between them. */
function newGraph() {
  const nodes: Node[] = [];
  const connections: Connections = {};
  const link = ([source, output]: [string, number], node: string) => {
    const outputs = (connections[source] ??= { main: [] }).main;
    while (outputs.length <= output) outputs.push([]);
    outputs[output]!.push({ node, type: 'main', index: 0 });
  };
  /** Adds a node after another one. */
  const add = (name: string, type: string, parameters: Record<string, unknown>, after: [string, number] | null, more: Partial<Node> = {}, row = 0) => {
    const full = `n8n-nodes-base.${type}`;
    nodes.push({ id: createHash('sha256').update(name).digest('hex').slice(0, 16), name, type: full, typeVersion: versions[full]!, position: [nodes.length * 220, row], parameters, ...more });
    if (after) link(after, name);
    return name;
  };
  const set = (name: string, expression: string, after: [string, number]) => add(name, 'set', { mode: 'raw', jsonOutput: `={{ JSON.stringify(${expression}) }}`, options: {} }, after);
  const when = (name: string, expression: string, after: [string, number]) => add(name, 'if', {
    conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, combinator: 'and', conditions: [{ id: 'c1', leftValue: `={{ ${expression} }}`, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }] }, options: {},
  }, after);
  const respond = (name: string, expression: string, after: [string, number], status = 200, row = 0) =>
    add(name, 'respondToWebhook', { respondWith: 'json', responseBody: `={{ JSON.stringify(${expression}) }}`, options: { responseCode: status } }, after, {}, row);
  return { nodes, connections, link, add, set, when, respond };
}
export type Graph = ReturnType<typeof newGraph>;

/** `preview` puts sample data in place of the source and the intended action in place of sending. The steps in between are the same. */
export function compile(plan: Plan, target: Target, preview: Preview | null): N8nWorkflow {
  const graph = newGraph();
  const { nodes, connections, add, set, when, respond } = graph;
  const zone = q(plan.timezone);
  const isWebhook = plan.trigger.kind === 'webhook';
  const answers = isWebhook || preview !== null;
  const connection = (alias: string | null, kind: Connection['kind']) => target.connections.find((item) => item.alias === alias && item.kind === kind);
  /** What every step produced, for the person who looks at the test. */
  const report = (done: Step[], skipped: boolean) => `{ testId: ${from(START)}.body.testId, skipped: ${skipped}, steps: { ${done.map((step) => `${q(step.id)}: ${from(nodeName(step))}`).join(', ')} } }`;

  if (preview) {
    add(START, 'webhook', { httpMethod: 'POST', path: preview.testId, authentication: 'headerAuth', responseMode: 'responseNode', options: {} }, null,
      { webhookId: preview.testId, credentials: { httpHeaderAuth: { id: preview.credentialId, name: previewName(preview.testId) } } });
  } else if (plan.trigger.kind === 'webhook') {
    add(START, 'webhook', { httpMethod: 'POST', path: target.webhookPath, responseMode: 'responseNode', options: {} }, null, { webhookId: target.webhookPath });
  } else if (plan.trigger.kind === 'code') {
    // The caller does not wait: a job takes minutes.
    add(START, 'webhook', { httpMethod: 'POST', path: target.webhookPath, responseMode: 'onReceived', options: {} }, null, { webhookId: target.webhookPath });
  } else {
    const [hour, minute] = plan.trigger.time.split(':').map(Number);
    add(START, 'scheduleTrigger', { rule: { interval: [{ field: 'cronExpression', expression: `${minute} ${hour} * * *` }] } }, null);
  }
  if (isCode(plan)) compileCode(plan, target, preview !== null, graph, { start: START, nodeName, uuidFor });
  else salesSteps(plan);

  const workflow = {
    name: preview ? previewName(preview.testId) : mainName(plan.name, target.workflowId), nodes, connections,
    settings: { executionOrder: 'v1', timezone: plan.timezone, executionTimeout: preview ? 30 : isCode(plan) ? 14_400 : 120, saveManualExecutions: false },
  };
  assertSafe(workflow, preview);
  return workflow;

  function salesSteps(plan: Plan) {
    // From the first moment of the day up to, but not including, the first moment of the next day.
    const day = isWebhook ? `DateTime.fromISO(String($json.body.reportDate), { zone: ${zone} }).startOf('day')`
      : `DateTime.fromISO(${preview ? '$json.body.now' : '$now.toISO()'}).setZone(${zone}).startOf('day').minus({ days: 1 })`;
    set(PERIOD, `{ date: ${day}.toISODate(), from: ${day}.toUTC().toISO(), to: ${day}.plus({ days: 1 }).toUTC().toISO() }`, [START, 0]);

    let last: [string, number] = [PERIOD, 0];
    let orders: OrdersConfig = defaultOrders;
    const done: Step[] = [];
    for (const step of plan.steps) {
      const name = nodeName(step);
      const P = from(PERIOD);
      if (step.kind === 'readOrders' || step.kind === 'requestOrders') {
        const source = step.kind === 'readOrders' ? connection(step.source, 'orders_http') : undefined;
        if (source) orders = source.config as OrdersConfig;
        let list = `${from(START)}.body.orders`;
        if (step.kind === 'readOrders' && !preview) {
          if (!source) throw new Error('A published plan needs its source');
          const period = [[orders.fromParam, 'from'], [orders.toParam, 'to']].filter(([param]) => param).map(([param, key]) => ({ name: param, value: `={{ $json.${key} }}` }));
          const request = add('Tải đơn', 'httpRequest', {
            method: 'GET', url: orders.url, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', ...(period.length && { sendQuery: true, queryParameters: { parameters: period } }),
            // The whole answer, so an empty list is still an answer. A redirect could lead to another host.
            options: { redirect: { redirect: { followRedirects: false } }, response: { response: { fullResponse: true, responseFormat: 'json' } }, timeout: 30_000 },
          }, last, { credentials: { httpHeaderAuth: { id: source.credentialId, name: source.alias! } } });
          last = [request, 0];
          list = `($json.statusCode === 200 ? $json.body${orders.listField ? `[${q(orders.listField)}]` : ''} : null)`;
        }
        set(name, `{ date: ${P}.date, from: ${P}.from, to: ${P}.to, orders: Array.isArray(${list}) ? ${list} : null }`, last);
        const [status, paid, amount, paidAt] = [orders.statusField, orders.paidValue, orders.amountField, orders.paidAtField].map(q);
        // A source that fails or leaves something out stops the run. It never becomes a revenue of zero.
        when(CHECK, `Boolean($json.date) && Array.isArray($json.orders) && $json.orders.length <= ${MAX_ORDERS} && $json.orders.every((o) => o !== null && typeof o === 'object' && typeof o[${status}] === 'string' && (o[${status}] !== ${paid} || (Number.isInteger(o[${amount}]) && o[${amount}] >= 0 && o[${amount}] <= ${MAX_AMOUNT} && typeof o[${paidAt}] === 'string' && DateTime.fromISO(o[${paidAt}], { zone: ${zone} }).isValid)))`, [name, 0]);
        let refused: [string, number] = [CHECK, 1];
        if (answers) refused = [respond('Báo dữ liệu sai', `{ error: 'INVALID_ORDERS'${preview ? `, testId: ${from(START)}.body.testId` : ''} }`, refused, 422, 200), 0];
        add('Dừng vì dữ liệu sai', 'stopAndError', { errorType: 'errorMessage', errorMessage: 'INVALID_ORDERS' }, refused, {}, 200);
        last = [CHECK, 0];
      } else if (step.kind === 'filterPaid') {
        const [status, paid, amount, paidAt] = [orders.statusField, orders.paidValue, orders.amountField, orders.paidAtField].map(q);
        set(name, `{ date: $json.date, orders: $json.orders.filter((o) => o[${status}] === ${paid} && DateTime.fromISO(o[${paidAt}], { zone: ${zone} }) >= DateTime.fromISO($json.from) && DateTime.fromISO(o[${paidAt}], { zone: ${zone} }) < DateTime.fromISO($json.to)).map((o) => ({ amountVnd: o[${amount}], paidAt: o[${paidAt}] })) }`, last);
        last = [name, 0];
      } else if (step.kind === 'countAndSumVnd') {
        set(name, '{ date: $json.date, count: $json.orders.length, totalVnd: $json.orders.reduce((sum, o) => sum + o.amountVnd, 0) }', last);
        last = [name, 0];
      } else if (step.kind === 'onlyIf') {
        when(name, `$json.${step.field} ${step.operator === 'atLeast' ? '>=' : '<='} ${step.value}`, last);
        if (preview) respond(`Dừng tại ${name}`, report([...done, step], true), [name, 1], 200, 200);
        else if (isWebhook) respond(`Dừng tại ${name}`, '{ date: $json.date, skipped: true }', [name, 1], 200, 200);
        last = [name, 0];
      } else if (step.kind === 'formatSalesReport') {
        set(name, `{ date: $json.date, text: ${q(step.title)} + ' ngày ' + $json.date.split('-').reverse().join('/') + '\\nSố đơn đã thanh toán: ' + $json.count + '\\nTổng doanh thu: ' + String($json.totalVnd).replace(/\\B(?=([0-9][0-9][0-9])+$)/g, '.') + ' VND' }`, last);
        last = [name, 0];
      } else if (step.kind === 'telegramSend') {
        const group = connection(step.target, 'telegram');
        if (preview) set(name, `{ action: 'telegramSend', sent: false, text: $json.text }`, last);
        else {
          if (!group) throw new Error('A published plan needs its target');
          add(name, 'telegram', { resource: 'message', operation: 'sendMessage', chatId: (group.config as TelegramConfig).chatId, text: "={{ $json.text.replaceAll('&', '&amp;') }}", additionalFields: { appendAttribution: false, parse_mode: 'HTML' } }, last,
            // n8n gives this node an id for answers that are never asked for. A fixed one keeps what n8n stores equal to what was approved.
            { webhookId: uuidFor(`${target.workflowId} ${name}`), credentials: { telegramApi: { id: group.credentialId, name: group.alias! } } });
        }
        last = [name, 0];
      } else {
        const reply = "{ date: $json.date, count: $json.count, totalVnd: $json.totalVnd, currency: 'VND' }";
        if (preview) set(name, reply, last); else respond(name, reply, last);
        last = [name, 0];
      }
      done.push(step);
    }
    if (preview) respond('Trả kết quả thử', report(done, false), last);
  }
}

/** Looks at the finished nodes once more, whatever made them. */
export function assertSafe({ nodes }: N8nWorkflow, preview: Preview | null) {
  if (new Set(nodes.map((node) => node.name)).size !== nodes.length) throw new Error('Two nodes have one name');
  for (const node of nodes) {
    if (versions[node.type] !== node.typeVersion || (preview && !PREVIEW_TYPES.includes(node.type))) throw new Error(`Node ${node.type} is not allowed here`);
    for (const [type, { id }] of Object.entries(node.credentials ?? {})) {
      if (!Object.values<string>(credentialTypes).includes(type) || (preview && id !== preview.credentialId)) throw new Error('A credential is not allowed here');
    }
  }
}

export const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => [key, canonical(item)])) : value;
/** One digest for everything that decides what runs. Names are not part of it: n8n shows its own name for a credential, and only the id counts. */
export const digestOf = ({ nodes, connections, settings }: Pick<N8nWorkflow, 'nodes' | 'connections' | 'settings'>) =>
  createHash('sha256').update(JSON.stringify(canonical({
    compiler: COMPILER, connections, settings,
    nodes: nodes.map(({ credentials, ...node }) => ({ ...node, credentials: credentials && Object.fromEntries(Object.entries(credentials).map(([type, { id }]) => [type, id])) })),
  }))).digest('hex');

/** For a person who wants to look at the workflow or rebuild it elsewhere. Nothing in it opens or addresses anything. */
export function forExport(workflow: N8nWorkflow): { workflow: N8nWorkflow; relink: string[] } {
  const relink: string[] = [];
  const nodes = workflow.nodes.map(({ credentials, webhookId, ...node }) => {
    const parameters = { ...node.parameters };
    if ('path' in parameters) parameters.path = 'CHON-DUONG-DAN-MOI';
    if ('url' in parameters) parameters.url = 'https://DIEN-DIA-CHI';
    if ('chatId' in parameters) parameters.chatId = 'DIEN-ID-NHOM';
    if (credentials || webhookId) relink.push(node.name);
    return { ...node, parameters };
  });
  return { workflow: { ...workflow, name: workflow.name.replace(/ \[tic:.*$/, ''), nodes }, relink };
}
