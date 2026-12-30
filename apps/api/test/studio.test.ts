// A folder goes in, an agent proposes changes, the owner decides, and the accepted files go back to disk.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startModelServer } from './model-server.ts';
import { type Client, startServer } from './server.ts';

const model = await startModelServer();
after(() => model.close());
Object.assign(process.env, { ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'khoa-cho-test', OLLAMA_URL: model.url });
const server = await startServer('studio');
const author = await server.person('tacgia', ['skill_author']);
const other = await server.person('nguoikhac', ['skill_author']);
const manager = await server.person('quantri', ['agent_admin']);

const providers = (await manager.get('/ai/providers')) as any[];
const agents = Object.fromEntries(((await manager.get('/ai/agents')) as any[]).map((agent) => [agent.slug, agent.id])) as Record<string, string>;
const bySlug = (slug: string) => providers.find((provider) => provider.slug === slug);
for (const slug of ['anthropic', 'ollama', 'openai']) await manager.ok('PATCH', `/ai/providers/${bySlug(slug).id}`, { enabled: true });
const claude = bySlug('anthropic').models.find((item: any) => item.modelIdentifier === 'claude-opus-5-6').id as string;
const qwen = (await manager.post(`/ai/providers/${bySlug('ollama').id}/models`, { name: 'Qwen test', modelIdentifier: 'qwen-test' })).id as string;
const assign = (agent: string, primaryModelId: string) => manager.ok('PATCH', `/ai/agents/${agents[agent]}`, { primaryModelId });
await assign('code', claude);
await assign('design', qwen);
await assign('review', claude);

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const files = [
  { path: 'src/products.ts', content: "export const list = () => ['a'];\r\n// cuối\r\n" },
  { path: 'src/[id]/Trang chủ.vue', content: '<template>Cũ</template>\n' },
  { path: 'README.md', content: '# Kho\n' },
];
async function connect(who: Client = author, cloudAllowed = true) {
  const { id } = await who.post('/studio/projects', { name: 'Quản lý kho' });
  await who.post(`/studio/projects/${id}/files`, { files, allPaths: files.map((file) => file.path) });
  if (cloudAllowed) await who.ok('PATCH', `/studio/projects/${id}`, { cloudAllowed });
  return id as string;
}
async function finished(runId: string, who: Client = author): Promise<any> {
  for (let tries = 0; tries < 200; tries++) {
    const run = await who.get(`/studio/runs/${runId}`);
    if (run.status !== 'running') return run;
    await sleep(25);
  }
  throw new Error('The run did not finish');
}
async function ask(project: string, turns: typeof model.turns, agent = 'code', request = 'Sửa giúp tôi') {
  model.turns.splice(0, Infinity, ...turns);
  model.requests.length = 0;
  return finished((await author.post(`/studio/projects/${project}/runs`, { agentId: agents[agent], request })).id);
}
const states = async (project: string) => Object.fromEntries((await author.get(`/studio/projects/${project}`)).files.map((file: any) => [file.path, file.state]));

test('secrets, build output, unsafe names and binary files never enter the copy', async () => {
  const { id } = await author.post('/studio/projects', { name: 'Lọc' });
  const bad = ['.env', 'apps/api/.env.local', 'node_modules/x/index.js', '.git/config', '../ngoai.txt', '/etc/passwd', 'C:/x.txt', 'a\\b.txt', 'a//b.txt', 'con.txt', 'khoa.pem', 'thu.muc./a', 'README.MD'];
  const answer = await author.post(`/studio/projects/${id}/files`, {
    files: [...files, { path: '.env.example', content: 'KEY=\n' }, ...bad.map((path) => ({ path, content: 'x' })), { path: 'nhi-phan.dat', content: 'a\0b' }, { path: 'token.ts', content: `const t = 'ghp_${'a'.repeat(36)}';` }, { path: 'lon.txt', content: 'x'.repeat(300_001) }],
  });
  assert.deepEqual(answer.skipped.map((file: any) => file.path).sort(), [...bad, 'nhi-phan.dat', 'token.ts', 'lon.txt'].sort());
  assert.deepEqual(Object.keys(await states(id)).sort(), [...files.map((file) => file.path), '.env.example'].sort());
});

test('Claude proposes, the owner accepts one file and rejects another, and only the accepted one goes to disk', async () => {
  const id = await connect();
  const run = await ask(id, [
    { tools: [{ name: 'list_files', input: { contains: '' } }, { name: 'read_file', input: { path: 'src/products.ts' } }] },
    { tools: [
      { name: 'edit_file', input: { path: 'src/products.ts', old_text: "['a'];\n// cuối", new_text: "['a', 'b'];\n// cuối" } },
      { name: 'write_file', input: { path: 'src/search.ts', content: 'export const search = 1;\n' } },
      { name: 'delete_file', input: { path: 'README.md' } },
    ] },
    { text: 'Đã thêm sản phẩm b.' },
  ]);
  assert.deepEqual([run.status, run.answer, run.modelIdentifier, run.inputTokens, run.outputTokens], ['completed', 'Đã thêm sản phẩm b.', 'claude-opus-5-6', 300, 60]);
  assert.ok(run.steps.includes('Đọc src/products.ts'));
  assert.deepEqual(run.changes.map((change: any) => [change.path, change.kind, change.decision]), [['README.md', 'deleted', 'proposed'], ['src/products.ts', 'modified', 'proposed'], ['src/search.ts', 'added', 'proposed']]);
  // The conversation is sent back whole, with every tool result in one message.
  const last = model.requests.at(-1)!.body;
  assert.deepEqual(last.messages.map((message: any) => message.role), ['user', 'assistant', 'user', 'assistant', 'user']);
  assert.equal(last.messages[4].content.length, 3);
  // Nothing has changed until the owner decides.
  assert.ok(Object.values(await states(id)).every((state) => state === 'same'));

  await author.refused(422, 'CHANGES_PENDING', 'POST', `/studio/projects/${id}/runs`, { agentId: agents.code, request: 'Nữa' });
  const [readme, products, search] = run.changes;
  await author.post(`/studio/changes/${readme.id}/decision`, { accept: false });
  for (const change of [products, search]) await author.post(`/studio/changes/${change.id}/decision`, { accept: true });
  // Accepting twice changes nothing; an accepted change can be taken back and accepted again.
  await author.post(`/studio/changes/${search.id}/decision`, { accept: true });
  await author.post(`/studio/changes/${search.id}/decision`, { accept: false });
  assert.equal((await states(id))['src/search.ts'], undefined);
  await author.post(`/studio/changes/${search.id}/decision`, { accept: true });

  const unwritten = await author.get(`/studio/projects/${id}/unwritten`);
  // Windows line endings survive, so the diff holds the real change only.
  assert.deepEqual(unwritten.map((file: any) => [file.path, file.content, file.diskContent]), [['src/products.ts', "export const list = () => ['a', 'b'];\r\n// cuối\r\n", files[0]!.content], ['src/search.ts', 'export const search = 1;\n', null]]);
  const zip = await fetch(`${server.base}/studio/projects/${id}/export`, { headers: { Cookie: author.cookie! } });
  assert.equal(Buffer.from(await zip.arrayBuffer()).subarray(0, 2).toString(), 'PK');

  // A wrong digest means that something else was written.
  await author.post(`/studio/projects/${id}/written`, { files: [{ path: 'src/products.ts', digest: sha('khác') }, { path: 'src/search.ts', digest: sha('export const search = 1;\n') }] });
  assert.deepEqual(await states(id), { 'README.md': 'same', 'src/products.ts': 'modified', 'src/search.ts': 'same', 'src/[id]/Trang chủ.vue': 'same' });

  // The next request knows what happened before.
  await ask(id, [{ text: 'Vâng.' }]);
  assert.match(model.requests[0]!.body.messages[0].content, /README\.md: rejected by the owner[\s\S]*src\/search\.ts: accepted by the owner/);
});

test('Ollama works through the same tools and learns from its mistakes', async () => {
  const id = await connect(author, false);
  const run = await ask(id, [
    { tools: [{ name: 'edit_file', input: { path: 'src/products.ts', old_text: 'không có', new_text: 'x' } }] },
    { tools: [{ name: 'write_file', input: { path: '../thoat.txt', content: 'x' } }] },
    { tools: [{ name: 'write_file', input: { path: '.env', content: 'x' } }] },
    { tools: [{ name: 'write_file', input: { path: 'readme.md', content: 'x' } }] },
    { tools: [{ name: 'write_file', input: { path: 'thieu.txt' } }] },
    { tools: [{ name: 'chay_lenh', input: { command: 'rm -rf /' } }] },
    { tools: [{ name: 'write_file', input: { path: 'src/[id]/Trang chủ.vue', content: '<template>Mới</template>\n' } }] },
    { text: 'Xong.' },
  ], 'design');
  assert.equal(run.status, 'completed');
  assert.deepEqual(run.changes.map((change: any) => change.path), ['src/[id]/Trang chủ.vue']);
  const answers = model.requests.at(-1)!.body.messages.filter((message: any) => message.role === 'tool').map((message: any) => message.content);
  [/does not occur/, /Not allowed/, /Not allowed/, /collides with README\.md/, /Invalid input/, /no tool named/, /Saved/].forEach((expected, index) => assert.match(answers[index], expected));
  assert.equal(model.requests[0]!.body.options.num_ctx, 16_384);
});

test('a reviewer has no tool that writes', async () => {
  const run = await ask(await connect(), [{ tools: [{ name: 'write_file', input: { path: 'a.txt', content: 'x' } }] }, { text: 'Có 1 lỗi.' }], 'review');
  assert.deepEqual([run.status, run.changes], ['completed', []]);
  assert.deepEqual(model.requests[0]!.body.tools.map((tool: any) => tool.name), ['list_files', 'read_file', 'search']);
});

test('nothing is sent before every condition holds', async () => {
  const id = await connect(author, false);
  model.requests.length = 0;
  const url = `/studio/projects/${id}/runs`;
  const send = (agent: string, request = 'Làm đi') => ({ agentId: agents[agent], request });
  await author.refused(422, 'CLOUD_NOT_ALLOWED', 'POST', url, send('code'));
  await author.refused(422, 'MODEL_MISSING', 'POST', url, send('data'));
  await author.refused(422, 'SECRET_FOUND', 'POST', url, send('design', `Dùng khoá ghp_${'a'.repeat(36)}`));
  for (const [provider, name, modelIdentifier, code] of [['ollama', 'Chưa tải', 'chua-tai', 'AI_MODEL_MISSING'], ['ollama', 'Đám mây', 'big-cloud', 'AI_NOT_LOCAL'], ['openai', 'Khác', 'khac', 'PROVIDER_UNSUPPORTED']] as const) {
    const created = await manager.post(`/ai/providers/${bySlug(provider).id}/models`, { name, modelIdentifier });
    await assign('data', created.id);
    await author.refused(422, code, 'POST', url, send('data'));
    await manager.refused(422, code, 'POST', `/ai/models/${created.id}/check`);
  }
  await manager.post(`/ai/models/${claude}/check`);
  await manager.ok('PATCH', `/ai/models/${qwen}`, { enabled: false });
  await author.refused(422, 'MODEL_DISABLED', 'POST', url, send('design'));
  await manager.ok('PATCH', `/ai/models/${qwen}`, { enabled: true });
  assert.equal(model.requests.length, 0);
});

test('a late answer after a stop changes nothing, and one run at a time', async () => {
  const id = await connect();
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  model.turns.splice(0, Infinity, { tools: [{ name: 'write_file', input: { path: 'muon.txt', content: 'x' } }] }, { after: held, text: 'Muộn.' });
  const start = () => author.call('POST', `/studio/projects/${id}/runs`, { agentId: agents.code, request: 'Làm' });
  const answers = await Promise.all([start(), start()]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [202, 409]);
  const runId = answers.find((answer) => answer.status === 202)!.body.id;
  await author.refused(409, 'RUN_ACTIVE', 'DELETE', `/studio/projects/${id}`);
  await author.post(`/studio/runs/${runId}/cancel`);
  release();
  await sleep(200);
  const run = await author.get(`/studio/runs/${runId}`);
  assert.deepEqual([run.status, run.changes, run.answer], ['cancelled', [], null]);
});

test('a failure keeps the files, explains itself and hides what the vendor said', async () => {
  const id = await connect();
  const write = { name: 'write_file', input: { path: 'a.txt', content: 'x' } };
  const denied = await ask(id, [{ tools: [write] }, { status: 401 }]);
  assert.deepEqual([denied.status, denied.changes], ['failed', []]);
  assert.match(denied.error, /ANTHROPIC_API_KEY/);
  assert.doesNotMatch(denied.error, /bí mật/);
  // A cut-off answer can hold half a file.
  const cut = await ask(id, [{ tools: [write], stop: 'max_tokens' }]);
  assert.deepEqual([cut.status, cut.changes, cut.steps], ['failed', [], []]);
  const endless = await ask(id, Array.from({ length: 60 }, () => ({ tools: [{ name: 'search', input: { text: 'kho' } }] })));
  assert.match(endless.error, /hạn mức/);
});

test('reading the folder again keeps accepted changes and reports conflicts', async () => {
  const id = await connect();
  const run = await ask(id, [{ tools: [{ name: 'write_file', input: { path: 'README.md', content: '# Kho của AI\n' } }, { name: 'write_file', input: { path: 'src/[id]/Trang chủ.vue', content: 'AI\n' } }] }, { text: 'Xong.' }]);
  const upload = (changed: Record<string, string>, gone: string[] = []) => {
    const now = files.filter((file) => !gone.includes(file.path)).map((file) => ({ ...file, content: changed[file.path] ?? file.content }));
    return author.post(`/studio/projects/${id}/files`, { files: now, allPaths: now.map((file) => file.path) });
  };
  const [readme, page] = run.changes;
  await author.post(`/studio/changes/${readme.id}/decision`, { accept: true });
  const answer = await upload({ 'README.md': '# Sửa tay\n', 'src/[id]/Trang chủ.vue': 'Sửa tay\n' }, ['src/products.ts']);
  assert.deepEqual(answer.conflicts, ['README.md']);
  assert.deepEqual(await states(id), { 'README.md': 'modified', 'src/[id]/Trang chủ.vue': 'same' });
  assert.equal((await author.get(`/studio/projects/${id}/file?path=README.md`)).content, '# Kho của AI\n');
  // The agent worked on a text that no longer exists.
  await author.refused(409, 'FILE_CHANGED', 'POST', `/studio/changes/${page.id}/decision`, { accept: true });
  await author.post(`/studio/changes/${page.id}/decision`, { accept: false });
});

test('a project is invisible to everyone but its owner, administrators included', async () => {
  const id = await connect();
  const run = await ask(id, [{ tools: [{ name: 'write_file', input: { path: 'a.txt', content: 'x' } }] }, { text: 'Xong.' }]);
  for (const who of [other, manager, server.owner]) {
    assert.deepEqual(await who.get('/studio/projects'), []);
    for (const [method, url, body] of [
      ['GET', `/studio/projects/${id}`], ['PATCH', `/studio/projects/${id}`, { cloudAllowed: true }], ['DELETE', `/studio/projects/${id}`], ['POST', `/studio/projects/${id}/files`, { files: [] }],
      ['GET', `/studio/projects/${id}/file?path=README.md`], ['GET', `/studio/projects/${id}/unwritten`], ['POST', `/studio/projects/${id}/written`, { files: [] }], ['GET', `/studio/projects/${id}/export`],
      ['POST', `/studio/projects/${id}/runs`, { agentId: agents.code, request: 'x' }], ['GET', `/studio/runs/${run.id}`], ['POST', `/studio/runs/${run.id}/cancel`],
      ['GET', `/studio/changes/${run.changes[0].id}`], ['POST', `/studio/changes/${run.changes[0].id}/decision`, { accept: true }],
    ] as const) await who.refused(404, 'NOT_FOUND', method, url, body);
  }
  await author.ok('DELETE', `/studio/projects/${id}`);
  assert.equal(await server.db.studioFile.count({ where: { projectId: id } }), 0);
});

test('the audit log has the events but no code, request or answer', async () => {
  const rows = await server.db.auditLog.findMany({ where: { action: { startsWith: 'studio_' } } });
  assert.ok(['studio_run.started', 'studio_run.completed', 'studio_run.failed', 'studio_run.cancelled', 'studio_change.accepted', 'studio_project.written', 'studio_project.deleted'].every((action) => rows.some((row) => row.action === action)));
  assert.doesNotMatch(JSON.stringify(rows), /README|products|Sửa giúp|Xong|Quản lý kho/);
});
