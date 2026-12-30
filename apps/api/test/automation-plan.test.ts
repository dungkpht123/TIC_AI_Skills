// The catalogue, the clock and the translation to n8n. Whether n8n agrees is shown by test/automation, with a real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSafe, compile, digestOf, forExport, type N8nWorkflow } from '../src/modules/automation/compiler.ts';
import { type Connection, readConfig } from '../src/modules/automation/connections.ts';
import { momentOf, nextRun, type Plan, planErrors, templates } from '../src/modules/automation/plan.ts';
import { scenariosFor } from '../src/modules/automation/samples.ts';

const daily = templates['daily-sales'];
const webhook = templates['webhook-sales'];
const change = (plan: Plan, edit: (copy: any) => void) => { const copy = structuredClone(plan) as any; edit(copy); return copy; };
const orders: Connection = { alias: 'orders_read', kind: 'orders_http', credentialId: 'cred-orders', config: { url: 'https://shop.example/api/orders', listField: 'data', statusField: 'state', paidValue: 'PAID', amountField: 'total', paidAtField: 'paid_at', fromParam: 'from', toParam: 'to' } };
const group: Connection = { alias: 'accounting', kind: 'telegram', credentialId: 'cred-telegram', config: { chatId: '-1001234' } };
const linked = change(daily, (plan) => { plan.steps[0].source = 'orders_read'; plan.steps[4].target = 'accounting'; });
const target = { workflowId: 'w1', webhookPath: 'path-1', connections: [orders, group] };
const preview = { testId: 'test-1', credentialId: 'cred-test' };

test('both sales templates are valid, and a plan outside the catalogue is refused with a reason', () => {
  assert.deepEqual([planErrors(daily), planErrors(webhook)], [[], []]);
  const bad: [string, RegExp, (plan: any) => void][] = [
    ['unknown kind', /Bước 2 chưa được hỗ trợ/, (plan) => { plan.steps[1] = { id: 'x', kind: 'runCode', input: 'orders', code: 'rm -rf /' }; }],
    ['unknown field', /không hợp lệ/, (plan) => { plan.steps[0].url = 'https://evil.example'; }],
    ['hour 25', /HH:MM/, (plan) => { plan.trigger.time = '25:00'; }],
    ['expression in a title', /không hợp lệ/, (plan) => { plan.steps[3].title = '{{ $env.SECRET }}'; }],
    ['expression in the name', /không hợp lệ/, (plan) => { plan.name = '=1+1'; }],
    ['alias that is an address', /không hợp lệ/, (plan) => { plan.steps[0].source = 'https://evil.example/x'; }],
    ['time zone', /Múi giờ/, (plan) => { plan.timezone = 'Asia/Khong_Co'; }],
    ['loop', /ngay trước/, (plan) => { plan.steps[1].input = 'send'; }],
    ['loose step', /ngay trước/, (plan) => { plan.steps[3].input = 'orders'; }],
    ['same id twice', /trùng mã/, (plan) => { plan.steps[2].id = 'paid'; plan.steps[3].input = 'paid'; }],
    ['nothing at the end', /Bước cuối/, (plan) => { plan.steps.pop(); }],
    ['wrong order', /sai vị trí/, (plan) => { plan.steps.splice(1, 1); plan.steps[1].input = 'orders'; }],
    ['webhook that sends', /Webhook/, (plan) => { plan.trigger = { kind: 'webhook' }; }],
  ];
  for (const [name, reason, edit] of bad) assert.match(planErrors(change(daily, edit)).join('\n'), reason, name);
  for (const value of [null, [], 'x', {}, { ...daily, steps: 'x' }]) assert.ok(planErrors(value).length);
});

test('the next run follows the clock of the time zone, also when clocks change', () => {
  assert.equal(nextRun(daily, new Date('2026-06-15T00:59:59Z'))!.toISOString(), '2026-06-15T01:00:00.000Z');
  assert.equal(nextRun(daily, new Date('2026-06-15T01:00:00Z'))!.toISOString(), '2026-06-16T01:00:00.000Z');
  const paris = { ...daily, timezone: 'Europe/Paris' };
  assert.equal(nextRun(paris, new Date('2026-03-28T08:00:00Z'))!.toISOString(), '2026-03-29T06:00:00.000Z');
  assert.equal(momentOf('Europe/Paris', Date.UTC(2026, 2, 29)).toISOString(), '2026-03-28T23:00:00.000Z');
  assert.equal(nextRun(webhook), null);
});

test('the sample is the case of the specification', () => {
  const [standard, empty, broken] = scenariosFor(daily);
  assert.equal(standard!.body.now, '2026-06-15T01:00:00.000Z');
  assert.deepEqual(standard!.expected!.steps.sum, { date: '2026-06-14', count: 2, totalVnd: 350_000 });
  assert.deepEqual(standard!.expected!.steps.send, { action: 'telegramSend', sent: false, text: 'Báo cáo doanh thu ngày 14/06/2026\nSố đơn đã thanh toán: 2\nTổng doanh thu: 350.000 VND' });
  assert.equal((standard!.body.orders as any[])[3].paidAt, '2026-06-14T17:00:00.000Z');
  assert.deepEqual(empty!.expected!.steps.sum, { date: '2026-06-14', count: 0, totalVnd: 0 });
  assert.equal(broken!.expected, null);
});

test('the real version keeps to the approved address, method and target', () => {
  const { nodes, connections, settings } = compile(linked, target, null);
  const byType = (type: string) => nodes.find((node) => node.type === `n8n-nodes-base.${type}`)!;
  assert.deepEqual(byType('scheduleTrigger').parameters, { rule: { interval: [{ field: 'cronExpression', expression: '0 8 * * *' }] } });
  assert.equal(settings.timezone, 'Asia/Ho_Chi_Minh');
  const request = byType('httpRequest');
  assert.deepEqual([request.parameters.method, request.parameters.url, request.credentials], ['GET', 'https://shop.example/api/orders', { httpHeaderAuth: { id: 'cred-orders', name: 'orders_read' } }]);
  assert.deepEqual((request.parameters.options as any).redirect, { redirect: { followRedirects: false } });
  assert.deepEqual([byType('telegram').parameters.chatId, byType('telegram').credentials], ['-1001234', { telegramApi: { id: 'cred-telegram', name: 'accounting' } }]);
  // One start, and every other node is reached from it.
  const reached = new Set(['Bắt đầu']);
  for (const name of reached) for (const output of connections[name]?.main ?? []) for (const { node } of output) reached.add(node);
  assert.equal(reached.size, nodes.length);
});

test('the preview has no schedule, address, target or credential of its own, and the same logic', () => {
  const real = compile(linked, target, null);
  const copy = compile(linked, target, preview);
  const text = JSON.stringify(copy);
  for (const secret of ['shop.example', 'cred-orders', 'cred-telegram', '-1001234', 'scheduleTrigger', 'httpRequest', 'nodes-base.telegram']) assert.ok(!text.includes(secret), secret);
  for (const name of ['Lọc đã thanh toán [paid]', 'Đếm và tính tổng [sum]', 'Soạn tin [message]', 'Kiểm tra dữ liệu đơn']) {
    const parametersIn = ({ nodes }: N8nWorkflow) => nodes.find((node) => node.name === name)!.parameters;
    assert.deepEqual(parametersIn(copy), parametersIn(real), name);
  }
  const added = structuredClone(copy);
  added.nodes.push({ ...added.nodes[0]!, name: 'x', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2 });
  assert.throws(() => assertSafe(added, preview), /not allowed/);
  added.nodes.at(-1)!.type = 'n8n-nodes-base.code';
  assert.throws(() => assertSafe(added, null), /not allowed/);
});

test('time, target, connection and zone change the digest; the order of keys does not', () => {
  const digest = (plan: Plan, connections = target.connections) => digestOf(compile(plan, { ...target, connections }, null));
  const original = digest(linked);
  assert.equal(digest(structuredClone(linked)), original);
  const { settings, connections, nodes } = compile(linked, target, null);
  assert.equal(digestOf({ settings: Object.fromEntries(Object.entries(settings).reverse()), connections, nodes }), original);
  assert.notEqual(digest(change(linked, (plan) => { plan.trigger.time = '08:30'; })), original);
  assert.notEqual(digest(change(linked, (plan) => { plan.timezone = 'UTC'; })), original);
  assert.notEqual(digest(linked, [orders, { ...group, config: { chatId: '-5' } }]), original);
  assert.notEqual(digest(linked, [{ ...orders, credentialId: 'other' }, group]), original);
});

test('an export holds nothing that opens or addresses anything', () => {
  const { workflow, relink } = forExport(compile(linked, target, null));
  const text = JSON.stringify([workflow, forExport(compile(webhook, target, null))]);
  for (const secret of ['shop.example', 'cred-', '-1001234', 'path-1', 'credentials', 'webhookId', 'tic:']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(relink, ['Tải đơn', 'Gửi Telegram [send]']);
});

test('settings of a connection: https outside, no expressions, plain field names', () => {
  const base = { url: 'https://shop.example/orders', statusField: 'status', paidValue: 'paid', amountField: 'amount', paidAtField: 'paidAt' };
  assert.ok('config' in readConfig('orders_http', base));
  assert.ok('config' in readConfig('orders_http', { ...base, url: 'http://192.168.1.5:8080/orders' }));
  for (const wrong of [{ url: 'http://shop.example/orders' }, { url: 'https://a:b@shop.example/' }, { url: 'https://shop.example/{{ $json.x }}' }, { url: 'file:///etc/passwd' }, { url: 'x' }, { amountField: 'a.b' }, { amountField: 'status' }, { paidValue: '}}' }, { statusField: '' }]) {
    assert.ok('error' in readConfig('orders_http', { ...base, ...wrong }), JSON.stringify(wrong));
  }
  assert.ok('config' in readConfig('telegram', { chatId: '-1001234' }));
  assert.ok('error' in readConfig('telegram', { chatId: '={{ 1 }}' }));
});

const code = change(templates['code-task'], (plan) => { plan.steps[0].project = '00000000-0000-7000-8000-000000000001'; });
const codeTarget = { workflowId: 'w1', webhookPath: 'path-1', connections: [], apiUrl: 'http://host.docker.internal:3200/api/v1' };

test('a code plan has three steps and narrow values', () => {
  assert.deepEqual([planErrors(templates['code-task']), planErrors(code)], [[], []]);
  const bad: [string, (plan: any) => void][] = [
    ['two lines in a command', (plan) => { plan.steps[1].test = 'npm test\nrm -rf /'; }], ['an image of its own', (plan) => { plan.steps[1].environment = 'evil/image'; }], ['endless repairs', (plan) => { plan.steps[1].maxFixes = 6; }],
    ['a path as project', (plan) => { plan.steps[0].project = 'C:/IT'; }], ['an agent that cannot write', (plan) => { plan.steps[0].agent = 'review'; }], ['no decision by a person', (plan) => { plan.steps.pop(); }],
    ['no checks', (plan) => { plan.steps.splice(1, 1); plan.steps[1].input = 'task'; }], ['on a schedule', (plan) => { plan.trigger = { kind: 'daily', time: '08:00' }; }],
  ];
  for (const [name, edit] of bad) assert.ok(planErrors(change(code, edit)).length, name);
  assert.ok(planErrors(change(daily, (plan) => { plan.trigger = { kind: 'code' }; })).length);
});

test('n8n learns the order of the steps and nothing about the code', () => {
  const real = compile(code, codeTarget, null);
  const text = JSON.stringify(real);
  for (const hidden of ['npm', '00000000-0000-7000-8000-000000000001']) assert.ok(!text.includes(hidden), hidden);
  assert.ok(real.nodes.every((node) => !node.credentials && (node.type !== 'n8n-nodes-base.httpRequest' || String(node.parameters.url).startsWith('=http://host.docker.internal:3200/api/v1/automation/code-runs/'))));
  // Every value that decides what happens changes the fingerprint.
  const edits: ((plan: any) => void)[] = [(plan) => { plan.steps[1].test = 'npm run x'; }, (plan) => { plan.steps[1].setup = null; }, (plan) => { plan.steps[1].maxFixes = 3; }, (plan) => { plan.steps[1].environment = 'python'; }, (plan) => { plan.steps[0].agent = 'data'; }, (plan) => { plan.steps[0].project = '00000000-0000-7000-8000-000000000002'; }];
  assert.equal(new Set([real, ...edits.map((edit) => compile(change(code, edit), codeTarget, null))].map(digestOf)).size, edits.length + 1);
  const trial = compile(code, codeTarget, preview);
  assert.ok(trial.nodes.every((node) => !/httpRequest|wait/.test(node.type)));
  assert.deepEqual(scenariosFor(change(code, (plan) => { plan.steps[1].maxFixes = 0; })).map(({ key }) => key), ['standard', 'hopeless', 'commit', 'broken']);
});
