import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { startServer } from './server.ts';

test('local Ollama setup checks the model, preserves assignments and is idempotent', async (t) => {
  const { db } = await startServer('ollama_setup');
  const name = 'qwen2.5:1.5b';
  let remote = true;
  const tags = createServer((req, res) => {
    if (req.url !== '/api/tags') return res.writeHead(404).end();
    res.end(JSON.stringify({ models: [remote ? { name, remote_host: 'https://ollama.com' } : { name }] }));
  });
  await new Promise<void>((resolve) => tags.listen(0, '127.0.0.1', resolve));
  t.after(() => { tags.closeAllConnections(); tags.close(); });
  const address = tags.address();
  assert.ok(address && typeof address === 'object');
  const setup = () => promisify(execFile)(process.execPath, ['prisma/ollama.ts'], {
    env: { ...process.env, OLLAMA_URL: `http://127.0.0.1:${address.port}`, NODE_ENV: 'development' },
  });
  const provider = () => db.aiProvider.findUniqueOrThrow({ where: { slug: 'ollama' }, include: { models: true } });
  await assert.rejects(setup(), /Không tìm thấy/);
  assert.equal((await provider()).enabled, false);
  remote = false;
  const other = await db.aiModel.findFirstOrThrow({ where: { provider: { slug: 'anthropic' } } });
  await db.aiAgent.update({ where: { slug: 'code' }, data: { primaryModelId: other.id } });
  await setup();
  const count = await db.auditLog.count();
  await setup();
  const ollama = await provider();
  assert.ok(ollama.enabled);
  const configured = ollama.models.filter((model) => model.modelIdentifier === name);
  assert.equal(configured.length, 1);
  const agent = (slug: string) => db.aiAgent.findUniqueOrThrow({ where: { slug } });
  assert.equal((await agent('architect')).primaryModelId, configured[0]!.id);
  for (const slug of ['data', 'design', 'review']) assert.equal((await agent(slug)).primaryModelId, null, slug);
  assert.equal((await agent('code')).primaryModelId, other.id);
  assert.equal(await db.auditLog.count(), count);
});
