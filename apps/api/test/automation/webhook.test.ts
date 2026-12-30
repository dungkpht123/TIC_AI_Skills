// The whole path without outside accounts, on a real n8n: draft, test, request, approval, webhook, pause, next version.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { report, sampleOrders, startStack } from './stack.ts';

const { author, manager, main, preview, until, detail, create, edit, tryOut, approve, order, settled, call, db } = await startStack('webhook');
const body = { reportDate: '2026-06-14', orders: sampleOrders };
let id = '';
let url = '';

test('the setup check proves isolation and the lock on the test webhook', async () => {
  const status = await manager.get('/automation/status');
  assert.deepEqual([status.main, status.preview], [{ isHealthy: true, isAuthorized: true, message: null }, { isHealthy: true, isAuthorized: true, message: null }]);
  assert.equal((await manager.post('/automation/status/check')).ok, true);
});

test('a test runs on n8n-preview, shows every value, and leaves nothing on either n8n', async () => {
  id = await create('webhook-sales', author);
  const result = await tryOut(id, author);
  assert.deepEqual([result.status, result.error], ['passed', null]);
  const [standard, empty, broken] = result.result.scenarios;
  assert.deepEqual(standard.steps.reply, report);
  assert.deepEqual([empty.steps.sum.count, empty.steps.sum.totalVnd, broken.ok, broken.isRefused], [0, 0, true, true]);
  await until('the clean-up', async () => (await db.automationTest.findUniqueOrThrow({ where: { id: result.id } })).cleanedAt);
  assert.deepEqual([(await preview.find(result.id)).length, (await preview.credentials()).filter(({ name }) => name.includes(result.id)).length, (await main.find(id)).length], [0, 0, 0]);
  url = (await detail(id, author)).webhookUrl;
  assert.equal((await call(url, body)).status, 404);
});

test('an author asks for approval; two clicks make one workflow, and the webhook answers', async () => {
  const { revisions: [revision] } = await detail(id, author);
  const testId = revision.latestTestId;
  const path = `/automation/revisions/${revision.id}/approve-and-enable`;
  await author.refused(403, 'FORBIDDEN', 'POST', path, { testId });
  await manager.refused(404, 'NOT_FOUND', 'POST', path, { testId });
  await author.post(`/automation/workflows/${id}/review-request`, { revisionId: revision.id, approverId: manager.id });
  const answers = await Promise.all([1, 2, 3].map(() => manager.post(path, { testId })));
  assert.equal(new Set(answers.map((answer) => answer.operationId)).size, 1);
  assert.equal((await settled(answers[0].operationId)).status, 'done');
  assert.equal((await main.find(id)).length, 1);
  assert.deepEqual([(await detail(id, author)).state, (await detail(id, author)).live.number, await db.automationApproval.count()], ['running', 1, 1]);
  assert.deepEqual(await call(url, body), { status: 200, body: report });
  assert.deepEqual((await call(url, { ...body, orders: [] })).body, { ...report, count: 0, totalVnd: 0 });
});

test('data that is missing or broken is refused and never becomes a revenue of zero', async () => {
  for (const wrong of [{ reportDate: '2026-06-14' }, { ...body, reportDate: 'hôm qua' }, { orders: [] }, { ...body, orders: [{ ...sampleOrders[0], amountVnd: '120000' }] }, { ...body, orders: [{ ...sampleOrders[0], paidAt: null }] }]) {
    assert.deepEqual(await call(url, wrong), { status: 422, body: { error: 'INVALID_ORDERS' } }, JSON.stringify(wrong));
  }
});

test('the history holds each run once, with the step that failed and no data', async () => {
  const seen = await until('the history', async () => { const page = await author.get(`/automation/workflows/${id}/executions`); return page.total === 7 && page.items.every((item: any) => item.status !== 'running') && page; });
  assert.deepEqual(seen.items.map((item: any) => item.status).sort(), [...Array(5).fill('error'), 'success', 'success']);
  assert.ok(seen.items.filter((item: any) => item.status === 'error').every((item: any) => item.failedStep === 'Dừng vì dữ liệu sai'));
  assert.ok(seen.syncedAt);
});

test('the running version keeps working while the next one is a draft; a change needs a new test', async () => {
  await edit(id, (plan) => { plan.steps.splice(3, 0, { id: 'enough', kind: 'onlyIf', input: 'sum', field: 'totalVnd', operator: 'atLeast', value: 1_000_000 }); plan.steps[4].input = 'enough'; }, author);
  const { live, revisions } = await detail(id, author);
  assert.deepEqual([live.number, revisions[0].number, revisions[0].status], [1, 2, 'valid']);
  assert.deepEqual((await call(url, body)).body, report);
  const result = await tryOut(id, author);
  assert.deepEqual([result.status, result.result?.scenarios[0].skipped, result.error], ['passed', true, null]);
  // The approver was asked about version 1 only.
  await manager.refused(404, 'NOT_FOUND', 'POST', `/automation/revisions/${result.revisionId}/approve-and-enable`, { testId: result.id });
  await author.post(`/automation/workflows/${id}/review-request`, { revisionId: result.revisionId, approverId: manager.id });
  assert.equal((await approve(result)).status, 'done');
  assert.deepEqual((await call(url, body)).body, { date: '2026-06-14', skipped: true });
  assert.equal((await main.find(id)).length, 1);
});

test('pause takes the webhook away, resume brings back the approved version, an old version starts as a draft', async () => {
  assert.equal((await order(id, 'pause', author)).status, 'done');
  assert.deepEqual([(await detail(id)).state, (await detail(id)).notice, (await call(url, body)).status], ['paused', null, 404]);
  await author.refused(403, 'FORBIDDEN', 'POST', `/automation/workflows/${id}/resume`);
  assert.equal((await order(id, 'resume')).status, 'done');
  assert.equal((await call(url, body)).body.skipped, true);

  const { revisions } = await detail(id, author);
  await author.post(`/automation/workflows/${id}/revisions`, { baseRevisionId: revisions[0].id, restoreRevisionId: revisions[1].id });
  const now = await detail(id, author);
  assert.deepEqual([now.live.number, now.revisions[0].number, now.revisions[0].origin], [2, 3, 'rollback']);
  assert.equal((await call(url, body)).body.skipped, true);
});
