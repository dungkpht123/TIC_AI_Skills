// Both n8n restart: keys, stored credentials, webhooks and schedules are still there.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { report, sampleOrders, startStack } from './stack.ts';

const { manager, main, until, detail, create, tryOut, approve, call } = await startStack('restart');

test('an approved workflow answers again after Docker restarted, and a new test works', { timeout: 200_000 }, async () => {
  const id = await create('webhook-sales');
  assert.equal((await approve(await tryOut(id))).status, 'done');
  const credentials = await main.credentials();
  const { webhookUrl } = await detail(id);
  await promisify(execFile)('docker', ['compose', '-p', 'tic-n8n-test', 'restart', '-t', '5', 'n8n', 'n8n-preview', 'n8n-preview-gate']);
  await until('n8n', async () => { const { main: one, preview: two } = await manager.get('/automation/status'); return one.isAuthorized && two.isAuthorized; }, 90);
  const answer = await until('the webhook', async () => { const now = await call(webhookUrl, { reportDate: '2026-06-14', orders: sampleOrders }).catch(() => null); return now?.status === 200 && now; }, 60);
  assert.deepEqual(answer.body, report);
  assert.deepEqual([await main.credentials(), (await main.find(id)).length, (await detail(id)).state], [credentials, 1, 'running']);
  assert.equal((await tryOut(id)).status, 'passed');
});
