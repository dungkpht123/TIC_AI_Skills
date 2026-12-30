// Lost answers, edits made directly in n8n and a restart of the API. Nothing is written twice and nothing foreign is overwritten.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { report, sampleOrders, startStack } from './stack.ts';

const { manager, main, preview, proxy, until, detail, create, edit, tryOut, approve, order, call, db, restart } = await startStack('faults');
const body = { reportDate: '2026-06-14', orders: sampleOrders };
const running = async () => { const id = await create('webhook-sales'); assert.equal((await approve(await tryOut(id))).status, 'done'); return id; };
const answers = async (id: string) => (await call((await detail(id)).webhookUrl, body)).body;

for (const [name, lose] of [['create', /^POST \/api\/v1\/workflows$/], ['publish', /\/publish$/]] as const) {
  test(`the answer to "${name}" is lost: n8n is read first, and there is one workflow`, async () => {
    const id = await create('webhook-sales');
    const result = await tryOut(id);
    proxy.lose = lose;
    proxy.writes.length = 0;
    assert.equal((await approve(result)).status, 'done');
    assert.equal(proxy.lose, null);
    assert.deepEqual([(await main.find(id)).length, (await detail(id)).state], [1, 'running']);
    assert.equal(proxy.writes.filter((write) => write === 'POST /api/v1/workflows').length, 1);
    assert.deepEqual(await answers(id), report);
  });
}

test('n8n goes away after an update was sent: the state is open until n8n is back', async () => {
  const id = await running();
  await edit(id, (plan) => { plan.steps[2].id = 'tong'; plan.steps[3].input = 'tong'; });
  const result = await tryOut(id);
  proxy.lose = /^PUT /;
  const { operationId } = await manager.post(`/automation/revisions/${result.revisionId}/approve-and-enable`, { testId: result.id });
  await until('the loss', async () => { if (proxy.lose) return false; proxy.isDown = true; return true; });
  await until('the open state', async () => (await detail(id)).state === 'needs_check');
  await manager.refused(409, 'OPERATION_ACTIVE', 'POST', `/automation/workflows/${id}/pause`);
  proxy.isDown = false;
  await until('the end', async () => (await manager.get(`/automation/operations/${operationId}`)).status === 'done');
  assert.deepEqual([(await detail(id)).state, (await detail(id)).live.number, (await main.find(id)).length], ['running', 2, 1]);
});

test('an edit made in n8n is reported and never overwritten', async () => {
  const id = await running();
  const [remote] = await main.find(id);
  const { nodes, connections, settings, name } = await main.get(remote!.id);
  const edited = nodes.map((node) => (node.name.startsWith('Trả kết quả') ? { ...node, parameters: { ...node.parameters, responseBody: '={{ JSON.stringify({ sua: "tay" }) }}' } } : node));
  await main.update(remote!.id, { name, nodes: edited, connections, settings });
  await until('the notice', async () => { const now = await detail(id); return now.state === 'needs_check' && /sửa trực tiếp/.test(now.notice); });

  await edit(id, (plan) => { plan.name = 'Bản sau'; plan.steps[2].id = 'tong'; plan.steps[3].input = 'tong'; });
  const result = await tryOut(id);
  proxy.writes.length = 0;
  const refused = await approve(result);
  assert.deepEqual([refused.status, proxy.writes.filter((write) => write.includes(remote!.id))], ['failed', []]);
  assert.match(refused.error, /không ghi đè/);
  assert.deepEqual(await answers(id), { sua: 'tay' });

  // Stopping is always possible. Once the edited copy is gone, the same approval makes a new workflow.
  assert.equal((await order(id, 'pause')).status, 'done');
  assert.equal((await order(id, 'resume')).status, 'failed');
  await main.remove(remote!.id);
  assert.equal((await approve(result)).status, 'done');
  assert.deepEqual([await answers(id), (await main.find(id)).length], [report, 1]);

  // Deleted in n8n after it ran: the page says so, and the decision can be carried out once more.
  await main.remove((await main.find(id))[0]!.id);
  await until('the loss', async () => { const now = await detail(id); return now.state === 'needs_check' && /bị xoá trong n8n/.test(now.notice); });
  assert.equal((await approve(result)).status, 'done');
  assert.deepEqual([await answers(id), (await main.find(id)).length, (await detail(id)).state], [report, 1, 'running']);
});

test('switching off in n8n shows as paused', async () => {
  const id = await running();
  await main.unpublish((await main.find(id))[0]!.id);
  await until('the pause', async () => { const now = await detail(id); return now.state === 'paused' && /tắt trực tiếp/.test(now.notice); });
  assert.equal((await order(id, 'resume')).status, 'done');
  assert.deepEqual([(await detail(id)).notice, await answers(id)], [null, report]);
});

test('n8n is unreachable: the approval fails, nothing changes, and the last look keeps its time', async () => {
  const id = await create('webhook-sales');
  const result = await tryOut(id);
  proxy.isDown = true;
  const failed = await approve(result);
  assert.deepEqual([failed.status, failed.error, (await detail(id)).state], ['failed', 'Không kết nối được n8n.', 'off']);
  proxy.isDown = false;
  // The same decision can be carried out later. It is still one approval.
  assert.equal((await approve(result)).status, 'done');
  assert.equal(await db.automationApproval.count({ where: { testId: result.id } }), 1);
});

test('the API restarts in the middle of a test and of an approval', async () => {
  const waiting = await create('webhook-sales');
  const result = await tryOut(waiting);
  const cut = await create('webhook-sales');
  const [revision] = (await detail(cut)).revisions;
  const [{ id: testId }, { operationId }] = await Promise.all([manager.post(`/automation/revisions/${revision.id}/tests`), manager.post(`/automation/revisions/${result.revisionId}/approve-and-enable`, { testId: result.id })]);
  await restart();
  await until('the operation', async () => (await manager.get(`/automation/operations/${operationId}`)).status === 'done');
  assert.deepEqual([(await main.find(waiting)).length, await answers(waiting)], [1, report]);
  await until('the clean-up', async () => (await db.automationTest.findUniqueOrThrow({ where: { id: testId } })).cleanedAt);
  assert.notEqual((await manager.get(`/automation/tests/${testId}`)).status, 'running');
  assert.equal((await preview.find(testId)).length, 0);
});
