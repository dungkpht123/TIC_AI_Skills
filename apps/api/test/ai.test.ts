// The register of AI providers, their models and which agent uses which.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { startServer } from './server.ts';

const server = await startServer('ai');
const manager = await server.person('quantri', ['agent_admin']);
const reader = await server.person('nguoidung', ['consumer']);
const providers = async () => (await reader.get('/ai/providers')) as any[];

test('the seed switches nothing on and assigns nothing', async () => {
  const all = await providers();
  assert.equal(all.length, 9);
  assert.ok(all.every((provider) => !provider.enabled && provider.models.length > 0));
  assert.ok((await reader.get('/ai/agents')).every((agent: any) => !agent.primaryModel && !agent.fallbackModel));
});

test('an agent gets only models that are switched on', async () => {
  const [one, two] = await providers();
  const [agent] = await reader.get('/ai/agents');
  const url = `/ai/agents/${agent.id}`;
  await manager.refused(422, 'MODEL_DISABLED', 'PATCH', url, { primaryModelId: one.models[0].id });
  for (const { id } of [one, two]) await manager.ok('PATCH', `/ai/providers/${id}`, { enabled: true });
  await manager.refused(422, 'RULE_VIOLATED', 'PATCH', url, { fallbackModelId: two.models[0].id });
  // One at a time: a field that is not sent keeps its value.
  await manager.ok('PATCH', url, { primaryModelId: one.models[0].id });
  const both = await manager.ok('PATCH', url, { fallbackModelId: two.models[0].id });
  assert.deepEqual([both.primaryModelId, both.fallbackModelId], [one.models[0].id, two.models[0].id]);
  await manager.refused(422, 'RULE_VIOLATED', 'PATCH', url, { fallbackModelId: one.models[0].id });
  await manager.ok('PATCH', `/ai/models/${one.models[1].id}`, { enabled: false });
  await manager.refused(422, 'MODEL_DISABLED', 'PATCH', url, { primaryModelId: one.models[1].id });
  // Switching a provider off always works; the assignment then shows that its model is off.
  await manager.ok('PATCH', `/ai/providers/${one.id}`, { enabled: false });
  const shown = (await reader.get('/ai/agents')).find((row: any) => row.id === agent.id);
  assert.deepEqual([shown.primaryModel.provider.enabled, shown.fallbackModel.provider.enabled], [false, true]);
});

test('a registered model ID can be changed or cleared', async () => {
  const provider = (await providers()).find((row) => row.slug === 'openai');
  const model = provider.models.find((row: any) => row.name === 'GPT-5');
  const updated = await manager.ok('PATCH', `/ai/models/${model.id}`, { modelIdentifier: 'gpt-5' });
  assert.equal(updated.modelIdentifier, 'gpt-5');
  const cleared = await manager.ok('PATCH', `/ai/models/${model.id}`, { modelIdentifier: '  ' });
  assert.equal(cleared.modelIdentifier, null);
});

test('providers and models can be added, once each, and the seed keeps every change', async () => {
  const body = { slug: 'noi-bo', name: 'Máy chủ nội bộ', vendor: 'TIC', description: 'Model tự vận hành.', hosting: 'local' };
  const { id } = await manager.post('/ai/providers', body);
  await manager.refused(409, 'DUPLICATE', 'POST', '/ai/providers', body);
  await manager.post(`/ai/providers/${id}/models`, { name: 'Model A' });
  await manager.refused(409, 'DUPLICATE', 'POST', `/ai/providers/${id}/models`, { name: 'Model A' });
  await manager.refused(400, 'INVALID_INPUT', 'POST', '/ai/providers', { ...body, slug: 'khac', apiKey: 'sk-khong-duoc-luu' });
  const before = JSON.stringify([await providers(), await reader.get('/ai/agents')]);
  execFileSync(process.execPath, ['prisma/seed.ts'], { stdio: 'pipe' });
  assert.equal(JSON.stringify([await providers(), await reader.get('/ai/agents')]), before);
  const actions = (await server.db.auditLog.findMany({ where: { action: { startsWith: 'ai_' } } })).map((row) => row.action);
  assert.deepEqual([...new Set(actions)].sort(), ['ai_agent.assigned', 'ai_model.created', 'ai_model.updated', 'ai_provider.created', 'ai_provider.updated']);
});
