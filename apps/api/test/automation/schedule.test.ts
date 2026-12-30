// The daily report on its own: n8n starts it by the clock, reads the source and sends to a Telegram that exists only in the test network.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RECEIVER, startStack } from './stack.ts';

const { manager, author, main, until, detail, create, edit, tryOut, approve, order } = await startStack('schedule');
const mainKey = process.env.TEST_N8N_KEY!;
const credential = async (type: string, data: object) => {
  const response = await fetch('http://127.0.0.1:5688/api/v1/credentials', { method: 'POST', headers: { 'X-N8N-API-KEY': mainKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `kiem-thu ${type}`, type, data }) });
  assert.equal(response.status, 200, await response.clone().text());
  return ((await response.json()) as { id: string }).id;
};
const [shopKey, bot] = [await credential('httpHeaderAuth', { name: 'x-shop-key', value: 'khoa-nguon-don' }), await credential('telegramApi', { accessToken: '1:kiem-thu', baseUrl: 'http://receiver:8080' })];

const local = (offsetMs = 0) => new Date(Date.now() + 7 * 3_600_000 + offsetMs).toISOString();
const yesterday = local(-86_400_000).slice(0, 10);
const orders = [
  { id: 1, state: 'PAID', total: 120_000, paid_at: `${yesterday}T09:00:00+07:00` }, { id: 2, state: 'PAID', total: 230_000, paid_at: `${yesterday}T23:59:59+07:00` },
  { id: 3, state: 'VOID', total: 500_000, paid_at: null }, { id: 4, state: 'PAID', total: 99_000, paid_at: `${local().slice(0, 10)}T00:00:00+07:00` },
];
const put = (name: string, status: number, body: unknown, headers = {}) => fetch(`${RECEIVER}/control/${name}`, { method: 'PUT', body: JSON.stringify({ status, body, headers }) });
const received = async (chatId: string) => { const { messages, calls } = (await (await fetch(`${RECEIVER}/control/`)).json()) as any; return { messages: messages.filter((item: any) => String(item.chat_id) === chatId), calls }; };
const connection = (alias: string, kind: string, config: object, credentialId: string) => manager.post('/automation/connections', { alias, kind, label: `Kết nối ${alias}`, config, credentialId, sharedWith: [author.id] });
const source = (name: string) => connection(name, 'orders_http', { url: `http://receiver:8080/orders/${name}`, listField: 'data', statusField: 'state', paidValue: 'PAID', amountField: 'total', paidAtField: 'paid_at', fromParam: 'from', toParam: 'to' }, shopKey);
/** The first full minute that leaves time to test and approve. */
const soon = () => local(40_000 + 60_000).slice(11, 16);

async function scheduled(name: string, chatId: string) {
  await source(name);
  await connection(`nhom-${name}`, 'telegram', { chatId }, bot);
  const id = await create('daily-sales');
  await edit(id, (plan) => { plan.steps[0].source = name; plan.steps[4].target = `nhom-${name}`; plan.trigger.time = soon(); });
  return { id, test: await tryOut(id) };
}

test('n8n runs by the clock without a browser, sends the right report once, and stops when paused', { timeout: 400_000 }, async () => {
  await put('tot', 200, { data: orders });
  const { id, test: result } = await scheduled('tot', '-1001');
  assert.deepEqual([result.status, result.error], ['passed', null]);
  assert.equal(result.result.scenarios[0].steps.send.sent, false);
  assert.equal((await received('-1001')).calls.filter((call: any) => call.path.endsWith('/tot')).length, 0);
  assert.equal((await approve(result)).status, 'done');
  const { state, live } = await detail(id);
  assert.equal(state, 'running');
  assert.ok(new Date(live.nextRun).getTime() - Date.now() < 120_000);

  const [message] = await until('the report', async () => { const { messages } = await received('-1001'); return messages.length && messages; }, 130);
  assert.equal(message.text, `Báo cáo doanh thu ngày ${yesterday.split('-').reverse().join('/')}\nSố đơn đã thanh toán: 2\nTổng doanh thu: 350.000 VND`);
  const call = (await received('-1001')).calls.find((item: any) => item.path.endsWith('/tot'));
  assert.deepEqual([call.isSigned, call.query.from], [true, new Date(`${yesterday}T00:00:00+07:00`).toISOString()]);
  await until('the history', async () => (await manager.get(`/automation/workflows/${id}/executions`)).items.some((item: any) => item.status === 'success'));

  // A new time makes the old test void. The workflow is paused before that time comes.
  const next = soon();
  await edit(id, (plan) => { plan.trigger.time = next; });
  await manager.refused(404, 'NOT_FOUND', 'POST', `/automation/revisions/${(await detail(id)).revisions[0].id}/approve-and-enable`, { testId: result.id });
  assert.equal((await approve(await tryOut(id))).status, 'done');
  assert.equal((await order(id, 'pause')).status, 'done');
  assert.ok(local().slice(11, 16) < next, 'paused before the time');
  await until('the time to pass', async () => local(-10_000).slice(11, 16) >= next, 130);
  assert.equal((await received('-1001')).messages.length, 1);
  assert.equal((await main.find(id)).length, 1);
});

test('a source that fails, redirects or answers nonsense sends nothing and shows where it stopped', { timeout: 300_000 }, async () => {
  await Promise.all([put('loi', 500, {}), put('chuyen', 302, {}, { Location: 'http://receiver:8080/orders/tot' }), put('la', 200, { data: 'bảo trì' }), put('trong', 200, { data: [] })]);
  const cases = [['loi', '-2001', /Tải đơn/], ['chuyen', '-2002', /Tải đơn|dữ liệu sai/], ['la', '-2003', /dữ liệu sai/], ['trong', '-2004', null]] as const;
  const ids = await Promise.all(cases.map(async ([name, chatId]) => { const { id, test: result } = await scheduled(name, chatId); assert.equal((await approve(result)).status, 'done'); return id; }));
  await Promise.all(cases.map(async ([name, chatId, stopped], index) => {
    const [run] = await until(name, async () => { const { items } = await manager.get(`/automation/workflows/${ids[index]}/executions`); return items.length && items[0].status !== 'running' && items; }, 140);
    const { messages } = await received(chatId);
    if (stopped) { assert.match(run.failedStep ?? '', stopped, name); assert.equal(messages.length, 0, name); } else assert.match(messages[0].text, /Số đơn đã thanh toán: 0\nTổng doanh thu: 0 VND/);
  }));
});

test('a changed connection makes the test void, and so does a connection that is switched off', async () => {
  const id = await create('daily-sales', author);
  await edit(id, (plan) => { plan.steps[0].source = 'tot'; plan.steps[4].target = 'nhom-tot'; }, author);
  const result = await tryOut(id, author);
  await author.post(`/automation/workflows/${id}/review-request`, { revisionId: result.revisionId, approverId: manager.id });
  const target = (await manager.get('/automation/connections')).find((item: any) => item.alias === 'nhom-tot');
  const change = (body: object) => manager.ok('PATCH', `/automation/connections/${target.id}`, { label: target.label, config: target.config, credentialId: target.credentialId, sharedWith: target.sharedWith, ...body });
  const url = `/automation/revisions/${result.revisionId}/approve-and-enable`;
  await change({ config: { chatId: '-9999' } });
  await manager.refused(422, 'TEST_REQUIRED', 'POST', url, { testId: result.id });
  await change({ enabled: false });
  await manager.refused(422, 'CONNECTION_MISSING', 'POST', url, { testId: result.id });
  await change({ enabled: true, sharedWith: [] });
  await manager.refused(422, 'CONNECTION_MISSING', 'POST', url, { testId: result.id });
  await change({ credentialId: shopKey }).then(() => assert.fail('wrong type accepted'), () => {});
  assert.equal((await main.find(id)).length, 0);
});
