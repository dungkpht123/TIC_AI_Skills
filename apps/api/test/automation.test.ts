// Drafts, rights and the design by a model, while both n8n are out of reach. The runs on a real n8n are in test/automation.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startModelServer } from './model-server.ts';
import { type Client, startServer } from './server.ts';

const model = await startModelServer();
after(() => model.close());
Object.assign(process.env, { ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'khoa-cho-test', OLLAMA_URL: model.url });
const server = await startServer('automation', { AUTOMATION_ENABLED: 'true', N8N_API_KEY: 'khoa-n8n-that', N8N_PREVIEW_API_KEY: 'khoa-n8n-thu' });
const { db } = server;
const [author, other, manager, second] = await Promise.all([server.person('tacgia', ['skill_author']), server.person('nguoikhac', ['skill_author']), server.person('quantri', ['agent_admin']), server.person('quantri2', ['agent_admin'])]);

const providers = (await manager.get('/ai/providers')) as any[];
const agents = Object.fromEntries(((await manager.get('/ai/agents')) as any[]).map((agent) => [agent.slug, agent.id])) as Record<string, string>;
const bySlug = (slug: string) => providers.find((provider) => provider.slug === slug);
for (const slug of ['anthropic', 'ollama']) await manager.ok('PATCH', `/ai/providers/${bySlug(slug).id}`, { enabled: true });
const claude = bySlug('anthropic').models.find((item: any) => item.modelIdentifier === 'claude-opus-5-6').id as string;
const qwen = (await manager.post(`/ai/providers/${bySlug('ollama').id}/models`, { name: 'Qwen test', modelIdentifier: 'qwen-test' })).id as string;
await manager.ok('PATCH', `/ai/agents/${agents.code}`, { primaryModelId: claude });
await manager.ok('PATCH', `/ai/agents/${agents.design}`, { primaryModelId: qwen });

// Registering a connection asks n8n for its credentials, so here the rows are written directly.
const ordersConfig = { url: 'https://shop.example/api/orders?khoa=1', listField: null, statusField: 'status', paidValue: 'paid', amountField: 'amountVnd', paidAtField: 'paidAt', fromParam: null, toParam: null };
await db.automationConnection.createMany({ data: [
  { alias: 'orders_read', label: 'Đơn hàng cửa hàng', kind: 'orders_http', config: ordersConfig, credentialId: 'cred-don', createdById: manager.id, sharedWith: [author.id] },
  { alias: 'accounting', label: 'Nhóm Kế toán', kind: 'telegram', config: { chatId: '-100777' }, credentialId: 'cred-nhom', createdById: manager.id, sharedWith: [author.id] },
  { alias: 'private_group', label: 'Nhóm riêng', kind: 'telegram', config: { chatId: '-100888' }, credentialId: 'cred-rieng', createdById: manager.id, sharedWith: [] },
] });

const key = () => crypto.randomUUID();
const { templates } = await author.get('/automation/catalog');
const plan = (name: string, edit: (copy: any) => void = () => {}) => { const copy = structuredClone(templates.find((item: any) => item.key === name).plan); edit(copy); return copy; };
const fromTemplate = async (template: string, who: Client = author) => (await who.post('/automation/workflows', { requestKey: key(), template })).id as string;
const detail = (id: string, who: Client = author) => who.get(`/automation/workflows/${id}`);
const edit = async (id: string, body: object, who: Client = author) => who.post(`/automation/workflows/${id}/revisions`, { baseRevisionId: (await detail(id, who)).revisions[0]?.id ?? null, ...body });
async function finished(operationId: string, who: Client = author): Promise<any> {
  for (let tries = 0; tries < 200; tries++) {
    const operation = await who.get(`/automation/operations/${operationId}`);
    if (!['pending', 'running'].includes(operation.status)) return operation;
    await sleep(25);
  }
  throw new Error('The operation did not finish');
}
async function describe(request: string, turns: typeof model.turns, more: object = {}) {
  model.turns.splice(0, Infinity, ...turns);
  model.requests.length = 0;
  const { id, operationId } = await author.post('/automation/workflows', { requestKey: key(), request, agentId: agents.code, cloudAllowed: true, ...more });
  return { id: id as string, operation: await finished(operationId) };
}
const propose = (input: object, text = 'Đã lập kế hoạch.') => [{ tools: [{ name: 'propose_plan', input }] }, { text }];
const linkedPlan = plan('daily-sales', (copy) => { copy.steps[0].source = 'orders_read'; copy.steps[4].target = 'accounting'; });

test('a model turns the request into a checked draft, and sees names only', async () => {
  const request = 'Mỗi ngày lúc 8 giờ sáng theo giờ Việt Nam, lấy đơn đã thanh toán hôm qua, tính tổng doanh thu và gửi báo cáo cho nhóm Kế toán trên Telegram. Nếu không có đơn thì báo doanh thu bằng 0.';
  const { id, operation } = await describe(request, propose(linkedPlan));
  assert.deepEqual([operation.status, operation.answer], ['done', 'Đã lập kế hoạch.']);
  const { revisions, state, live } = await detail(id);
  assert.deepEqual([revisions.length, revisions[0].origin, revisions[0].status, state, live], [1, 'ai', 'valid', 'off', null]);
  assert.deepEqual(revisions[0].plan, linkedPlan);
  assert.deepEqual(revisions[0].connections.map(({ label, host }: any) => [label, host]), [['Đơn hàng cửa hàng', 'shop.example'], ['Nhóm Kế toán', null]]);
  const sent = JSON.stringify(model.requests);
  assert.ok(sent.includes('Nhóm Kế toán') && sent.includes('accounting'));
  for (const secret of ['shop.example', '-100777', 'private_group', 'khoa-n8n', 'cred-']) assert.ok(!sent.includes(secret), secret);
  assert.deepEqual(model.requests[0]!.body.tools.map((tool: any) => tool.name), ['propose_plan', 'ask_questions']);
});

test('"change the time to 8:30" makes a second revision that differs in the schedule only', async () => {
  const { id } = await describe('Báo cáo doanh thu hằng ngày', propose(linkedPlan));
  model.turns.splice(0, Infinity, ...propose({ ...linkedPlan, trigger: { kind: 'daily', time: '08:30' } }, 'Đã đổi giờ thành 08:30.'));
  model.requests.length = 0;
  const { operationId } = await edit(id, { request: 'Đổi giờ thành 8 giờ 30, còn lại giữ nguyên.', agentId: agents.code });
  assert.equal((await finished(operationId)).status, 'done');
  assert.ok(JSON.stringify(model.requests).includes('Current plan'));
  const { revisions: [now, before] } = await detail(id);
  assert.deepEqual([now.number, now.plan.trigger.time, before.plan.trigger.time], [2, '08:30', '08:00']);
  assert.deepEqual({ ...now.plan, trigger: null }, { ...before.plan, trigger: null });
});

test('missing facts become questions, and an unsupported wish becomes an explanation without a draft', async () => {
  const asked = await describe('Gửi báo cáo', [{ tools: [{ name: 'ask_questions', input: { questions: ['Bạn muốn gửi lúc mấy giờ?'] } }] }, { text: 'Tôi cần biết giờ gửi.' }]);
  assert.deepEqual([asked.operation.status, asked.operation.questions, (await detail(asked.id)).revisions.length], ['done', ['Bạn muốn gửi lúc mấy giờ?'], 0]);
  const unsupported = await describe('Đăng bài lên Facebook', [{ text: 'Chưa hỗ trợ đăng bài lên Facebook.' }]);
  assert.deepEqual([unsupported.operation.answer, (await detail(unsupported.id)).revisions.length], ['Chưa hỗ trợ đăng bài lên Facebook.', 0]);
});

test('a bad proposal is refused and can be corrected; a model that never gets it right leaves no draft', async () => {
  const wrong = [
    plan('daily-sales', (copy) => { copy.steps[1] = { id: 'paid', kind: 'code', input: 'orders', js: 'process.exit()' }; }), plan('daily-sales', (copy) => { copy.trigger.time = '8h'; }),
    plan('daily-sales', (copy) => { copy.steps[0].source = 'https://evil.example/orders'; }), plan('daily-sales', (copy) => { copy.steps[4].target = 'private_group'; }), plan('daily-sales', (copy) => { copy.steps[3].title = '{{ $env }}'; }),
  ];
  const { id, operation } = await describe('Báo cáo', [...wrong.map((input) => ({ tools: [{ name: 'propose_plan', input }] })), ...propose(linkedPlan)]);
  assert.equal(operation.status, 'done');
  assert.equal((await detail(id)).revisions.length, 1);
  const results = model.requests.at(-1)!.body.messages.flatMap(({ content }: any) => (Array.isArray(content) ? content.filter((block: any) => block.type === 'tool_result') : []));
  assert.deepEqual(results.map((block: any) => Boolean(block.is_error)), [true, true, true, true, true, false]);

  const hopeless = await describe('Báo cáo', Array.from({ length: 12 }, () => ({ tools: [{ name: 'propose_plan', input: wrong[0]! }] })));
  assert.deepEqual([hopeless.operation.status, (await detail(hopeless.id)).revisions.length], ['failed', 0]);
});

test('a model may not bring back a connection that a person took out', async () => {
  const { id } = await describe('Báo cáo', propose(linkedPlan));
  await edit(id, { plan: { ...linkedPlan, steps: linkedPlan.steps.map((step: any) => (step.id === 'send' ? { ...step, target: null } : step)) } });
  model.turns.splice(0, Infinity, ...propose({ ...linkedPlan, trigger: { kind: 'daily', time: '09:00' } }));
  const operation = await finished((await edit(id, { request: 'Đổi sang 9 giờ', agentId: agents.code })).operationId);
  const [latest] = (await detail(id)).revisions;
  assert.deepEqual([latest.plan.trigger.time, latest.plan.steps[4].target, latest.plan.steps[0].source], ['09:00', null, 'orders_read']);
  assert.match(operation.questions[0], /chọn lại kết nối/);
});

test('consent, secrets and models that cannot be used are checked before anything is stored or sent', async () => {
  const count = await db.automationWorkflow.count();
  model.requests.length = 0;
  const send = (code: string, body: object) => author.refused(422, code, 'POST', '/automation/workflows', { requestKey: key(), agentId: agents.code, cloudAllowed: true, request: 'Báo cáo doanh thu', ...body });
  await send('CLOUD_NOT_ALLOWED', { cloudAllowed: false });
  await send('MODEL_MISSING', { agentId: agents.data });
  for (const request of [`Dùng bot 123456789:${'A'.repeat(35)}`, 'mật khẩu là Rat-Bi-Mat-99', 'api key: abcdef123456']) await send('SECRET_FOUND', { request });
  await manager.ok('PATCH', `/ai/models/${claude}`, { enabled: false });
  await send('MODEL_DISABLED', {});
  await manager.ok('PATCH', `/ai/models/${claude}`, { enabled: true });
  assert.deepEqual([await db.automationWorkflow.count(), model.requests.length], [count, 0]);
  // A local model needs no consent.
  assert.equal((await describe('Báo cáo', propose(plan('webhook-sales')), { agentId: agents.design, cloudAllowed: false })).operation.status, 'done');
});

test('a request that is sent twice makes one workflow', async () => {
  const requestKey = key();
  const first = await author.post('/automation/workflows', { requestKey, template: 'webhook-sales' });
  assert.deepEqual(await author.post('/automation/workflows', { requestKey, template: 'webhook-sales' }), first);
  await other.refused(409, 'DUPLICATE', 'POST', '/automation/workflows', { requestKey, template: 'webhook-sales' });
});

test('an edit needs the latest revision, a valid plan and a connection of one\'s own', async () => {
  const id = await fromTemplate('daily-sales');
  const [first] = (await detail(id)).revisions;
  assert.deepEqual([first.status, first.missing.length], ['incomplete', 2]);
  await edit(id, { plan: linkedPlan });
  const url = `/automation/workflows/${id}/revisions`;
  await author.refused(409, 'OUTDATED', 'POST', url, { baseRevisionId: first.id, plan: linkedPlan });
  const base = { baseRevisionId: (await detail(id)).revisions[0].id };
  await author.refused(422, 'NO_CHANGE', 'POST', url, { ...base, plan: linkedPlan });
  await author.refused(422, 'PLAN_INVALID', 'POST', url, { ...base, plan: { ...linkedPlan, trigger: { kind: 'daily', time: '24:00' } } });
  await author.refused(422, 'CONNECTION_UNKNOWN', 'POST', url, { ...base, plan: plan('daily-sales', (copy) => { copy.steps[4].target = 'private_group'; }) });
  await author.refused(422, 'RULE_VIOLATED', 'POST', url, base);
  await edit(id, { restoreRevisionId: first.id });
  const { revisions } = await detail(id);
  assert.deepEqual(revisions.map(({ number, origin }: any) => [number, origin]), [[3, 'rollback'], [2, 'form'], [1, 'template']]);
  await assert.rejects(db.automationRevision.updateMany({ data: { number: 9 } }), /append-only/);
});

test('someone else sees nothing; an approver sees exactly the revision they were asked about', async () => {
  const id = await fromTemplate('webhook-sales');
  const [first] = (await detail(id)).revisions;
  for (const stranger of [other, second]) {
    for (const [method, url, body] of [
      ['GET', `/automation/workflows/${id}`], ['PATCH', `/automation/workflows/${id}`, { cloudAllowed: true }], ['POST', `/automation/workflows/${id}/revisions`, { baseRevisionId: first.id, plan: first.plan }],
      ['POST', `/automation/revisions/${first.id}/tests`], ['GET', `/automation/revisions/${first.id}/export`], ['POST', `/automation/workflows/${id}/pause`], ['GET', `/automation/workflows/${id}/executions`],
    ] as const) await stranger.refused(404, 'NOT_FOUND', method, url, body);
  }
  await second.refused(404, 'NOT_FOUND', 'POST', `/automation/revisions/${first.id}/approve-and-enable`, { testId: key() });
  await author.refused(403, 'FORBIDDEN', 'POST', `/automation/revisions/${first.id}/approve-and-enable`, { testId: key() });
  await author.refused(422, 'RULE_VIOLATED', 'POST', `/automation/workflows/${id}/review-request`, { revisionId: first.id, approverId: other.id });
  await author.post(`/automation/workflows/${id}/review-request`, { revisionId: first.id, approverId: manager.id });

  await edit(id, { plan: { ...first.plan, name: 'Bản nháp sau' } });
  const seen = await detail(id, manager);
  assert.deepEqual([seen.isOwner, seen.revisions.map((item: any) => item.number), seen.webhookUrl], [false, [1], null]);
  const hidden = (await detail(id)).revisions[0].id;
  await manager.refused(404, 'NOT_FOUND', 'GET', `/automation/revisions/${hidden}/export`);
  await manager.refused(404, 'NOT_FOUND', 'POST', `/automation/workflows/${id}/revisions`, { baseRevisionId: first.id, plan: first.plan });
  await second.refused(404, 'NOT_FOUND', 'GET', `/automation/workflows/${id}`);
  // The name of the later draft is not theirs to see either.
  assert.equal(seen.name, first.plan.name);
});

test('connections: a person sees the names they may use, and settings only of their own', async () => {
  const mine = await author.get('/automation/connections');
  assert.deepEqual(mine.map((item: any) => [item.alias, item.isMine, 'config' in item, 'credentialId' in item]), [['accounting', false, false, false], ['orders_read', false, false, false]]);
  assert.deepEqual(await other.get('/automation/connections'), []);
  assert.equal((await manager.get('/automation/connections')).length, 3);
  const { id } = await db.automationConnection.findUniqueOrThrow({ where: { alias: 'private_group' } });
  await second.refused(404, 'NOT_FOUND', 'PATCH', `/automation/connections/${id}`, { label: 'x', config: { chatId: '1' }, credentialId: 'c3', sharedWith: [] });
});

test('without n8n drafts still work, a test fails with a reason, and nothing counts as tested', async () => {
  const status = await author.get('/automation/status');
  assert.deepEqual([status.isEnabled, status.main.isHealthy, status.preview.isHealthy], [true, false, false]);
  assert.ok(!JSON.stringify(status).includes('khoa-n8n'));
  const id = await fromTemplate('webhook-sales', manager);
  const [revision] = (await detail(id, manager)).revisions;
  const { id: testId } = await manager.post(`/automation/revisions/${revision.id}/tests`);
  let result: any;
  do { await sleep(50); result = await manager.get(`/automation/tests/${testId}`); } while (result.status === 'running');
  assert.deepEqual([result.status, result.result, result.error], ['failed', null, 'Không kết nối được n8n-preview.']);
  assert.equal((await detail(id, manager)).revisions[0].status, 'failed');
  await manager.refused(422, 'TEST_REQUIRED', 'POST', `/automation/revisions/${revision.id}/approve-and-enable`, { testId });
  await manager.refused(422, 'RULE_VIOLATED', 'POST', `/automation/workflows/${id}/resume`);
  await manager.refused(422, 'N8N_UNAVAILABLE', 'POST', '/automation/connections', { alias: 'x', kind: 'telegram', label: 'x', config: { chatId: '1' }, credentialId: 'c', sharedWith: [] });
  assert.equal((await manager.post('/automation/status/check')).ok, false);
});

test('the export and the audit log hold no address, chat id, request or webhook path', async () => {
  const { id } = await describe('Báo cáo tuyệt mật cho sếp', propose(linkedPlan));
  const exported = JSON.stringify(await author.get(`/automation/revisions/${(await detail(id)).revisions[0].id}/export`));
  for (const secret of ['shop.example', '-100777', 'cred-']) assert.ok(!exported.includes(secret), secret);
  const log = JSON.stringify(await db.auditLog.findMany({ where: { action: { startsWith: 'automation' } } }));
  const { webhookPath } = await db.automationWorkflow.findUniqueOrThrow({ where: { id } });
  for (const secret of ['tuyệt mật', 'shop.example', '-100777', webhookPath, 'khoa-n8n']) assert.ok(!log.includes(secret), secret);
});
