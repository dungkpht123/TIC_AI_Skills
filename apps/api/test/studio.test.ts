// A folder goes in, an agent proposes changes, the owner decides, and the accepted files go back to disk.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startModelServer } from './model-server.ts';
import { type Client, createTeam, evaluationOk, licenseOk, newSkill, securityOk, skillMd, startServer } from './server.ts';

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

test('a search gives the file, the line and its text, and reads special characters as they are', async () => {
  const { id } = await author.post('/studio/projects', { name: 'Tìm' });
  await author.ok('POST', `/studio/projects/${id}/files`, { files: [{ path: 'a.ts', content: 'const Kho = 1;\r\n\tkho(100%);\r\n' }, { path: 'b.md', content: 'Không có gì\n' }] });
  assert.deepEqual(await author.get(`/studio/projects/${id}/search?q=kho`), [{ path: 'a.ts', line: 1, text: 'const Kho = 1;' }, { path: 'a.ts', line: 2, text: 'kho(100%);' }]);
  assert.deepEqual((await author.get(`/studio/projects/${id}/search?q=${encodeURIComponent('0%')}`)).map((row: any) => row.line), [2]);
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

test('with automatic acceptance nothing waits, except a file that somebody changed meanwhile', async () => {
  const id = await connect();
  assert.equal((await author.get(`/studio/projects/${id}`)).autoAccept, false);
  await author.ok('PATCH', `/studio/projects/${id}`, { autoAccept: true });
  const { autoAccept, cloudAllowed } = await author.get(`/studio/projects/${id}`);
  assert.deepEqual([autoAccept, cloudAllowed], [true, true]);

  const run = await ask(id, [{ tools: [{ name: 'delete_file', input: { path: 'README.md' } }, { name: 'write_file', input: { path: 'moi.txt', content: 'mới\n' } }] }, { text: 'Xong.' }]);
  assert.match(model.requests[0]!.body.system.map?.((part: any) => part.text).join() ?? model.requests[0]!.body.system, /accepted without a review/);
  assert.deepEqual(run.changes.map((change: any) => [change.path, change.decision]), [['README.md', 'accepted'], ['moi.txt', 'accepted']]);
  assert.deepEqual([(await states(id))['README.md'], (await states(id))['moi.txt']], ['deleted', 'added']);
  const line = await server.db.auditLog.findFirstOrThrow({ where: { action: 'studio_change.accepted', resourceId: run.changes[0].id } });
  assert.deepEqual(line.metadataRedacted, { projectId: id, automatic: true });
  // It can still be taken back.
  await author.post(`/studio/changes/${run.changes[1].id}/decision`, { accept: false });
  assert.equal((await states(id))['moi.txt'], undefined);

  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  model.turns.splice(0, Infinity, { tools: [{ name: 'read_file', input: { path: 'src/products.ts' } }] }, { after: held, tools: [{ name: 'write_file', input: { path: 'src/products.ts', content: 'AI\n' } }, { name: 'write_file', input: { path: 'khac.txt', content: 'x\n' } }] }, { text: 'Xong.' });
  const started = await author.post(`/studio/projects/${id}/runs`, { agentId: agents.code, request: 'Sửa' });
  while (!(await author.get(`/studio/runs/${started.id}`)).steps.length) await sleep(20);
  await author.post(`/studio/projects/${id}/files`, { files: [{ path: 'src/products.ts', content: 'sửa tay\n' }] });
  release();
  const { changes } = await finished(started.id);
  assert.deepEqual(changes.map((change: any) => [change.path, change.decision]), [['khac.txt', 'accepted'], ['src/products.ts', 'proposed']]);
  assert.equal((await author.get(`/studio/projects/${id}/file?path=src/products.ts`)).content, 'sửa tay\n');
  await author.refused(409, 'FILE_CHANGED', 'POST', `/studio/changes/${changes[1].id}/decision`, { accept: true });
});

test('with automatic acceptance each file is there while the agent still works, and stays when the run stops', async () => {
  const id = await connect();
  await author.ok('PATCH', `/studio/projects/${id}`, { autoAccept: true });
  const write = (path: string, content: string) => ({ tools: [{ name: 'write_file', input: { path, content } }] });
  const gates = Array.from({ length: 3 }, () => { let open = () => {}; const wait = new Promise<void>((resolve) => { open = resolve; }); return { wait, open: () => open() }; });
  model.turns.splice(0, Infinity, write('a.html', 'một\n'), { after: gates[0]!.wait, ...write('a.html', 'hai\n') }, { ...write('README.md', 'AI\n') }, { ...write('tam.txt', 'x\n') },
    { after: gates[1]!.wait, tools: [{ name: 'delete_file', input: { path: 'tam.txt' } }, { name: 'write_file', input: { path: 'README.md', content: files[2]!.content } }] }, { after: gates[2]!.wait, text: 'Muộn.' });
  const { id: runId } = await author.post(`/studio/projects/${id}/runs`, { agentId: agents.code, request: 'Làm trang' });
  const at = async (steps: number) => { for (let tries = 0; tries < 400; tries++) { const run = await author.get(`/studio/runs/${runId}`); if (run.steps.length === steps) return run; await sleep(25); } throw new Error(`No step ${steps}`); };
  const content = async (path: string) => (await author.get(`/studio/projects/${id}/file?path=${path}`)).content;

  const first = await at(1);
  assert.deepEqual([first.status, first.steps, first.changes.map((change: any) => [change.path, change.decision])], ['running', ['Đã ghi a.html'], [['a.html', 'accepted']]]);
  assert.equal(await content('a.html'), 'một\n');
  // The browser has it on disk before the agent goes on.
  await author.post(`/studio/projects/${id}/written`, { files: [{ path: 'a.html', digest: sha('một\n') }] });
  assert.equal((await states(id))['a.html'], 'same');
  await author.refused(409, 'RUN_ACTIVE', 'POST', `/studio/changes/${first.changes[0].id}/decision`, { accept: false });

  gates[0]!.open();
  assert.deepEqual((await at(4)).changes.map((change: any) => change.path), ['README.md', 'a.html', 'tam.txt']);
  assert.deepEqual([await content('a.html'), await content('README.md')], ['hai\n', 'AI\n']);
  assert.equal((await states(id))['a.html'], 'modified');
  // What the agent takes back is no change any more.
  gates[1]!.open();
  assert.deepEqual((await at(6)).changes.map((change: any) => [change.id, change.path]), [[first.changes[0].id, 'a.html']]);
  assert.deepEqual([(await states(id))['tam.txt'], (await states(id))['README.md']], [undefined, 'same']);

  await author.post(`/studio/runs/${runId}/cancel`);
  gates[2]!.open();
  const stopped = await finished(runId);
  assert.deepEqual([stopped.status, stopped.changes.map((change: any) => change.decision)], ['cancelled', ['accepted']]);
  assert.equal(await content('a.html'), 'hai\n');
  await ask(id, [{ text: 'Tiếp.' }], 'code', 'Làm tiếp');
  assert.match(model.requests[0]!.body.messages[0].content, /Làm trang\nAnswer: none, the run was stopped[\s\S]*a\.html: accepted/);
  await author.post(`/studio/changes/${stopped.changes[0].id}/decision`, { accept: false });
  assert.equal((await states(id))['a.html'], 'deleted');
});

test('switching automatic acceptance off during a run leaves the next files to the owner', async () => {
  const id = await connect();
  await author.ok('PATCH', `/studio/projects/${id}`, { autoAccept: true });
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const write = (path: string, content: string) => ({ name: 'write_file', input: { path, content } });
  model.turns.splice(0, Infinity, { tools: [write('a.txt', '1\n'), write('b.txt', '1\n')] }, { after: held, tools: [write('b.txt', '2\n'), write('c.txt', '1\n')] }, { text: 'Xong.' });
  const { id: runId } = await author.post(`/studio/projects/${id}/runs`, { agentId: agents.code, request: 'Làm' });
  while ((await author.get(`/studio/runs/${runId}`)).steps.length < 2) await sleep(20);
  await author.ok('PATCH', `/studio/projects/${id}`, { autoAccept: false });
  release();
  const { changes } = await finished(runId);
  assert.deepEqual(changes.map((change: any) => [change.path, change.decision]), [['a.txt', 'accepted'], ['b.txt', 'proposed'], ['c.txt', 'proposed']]);
  assert.deepEqual(Object.keys(await states(id)).filter((path) => path.endsWith('.txt')), ['a.txt']);
});

test('an agent that needs an answer asks, and the next request brings it', async () => {
  const id = await connect();
  const run = await ask(id, [{ tools: [{ name: 'ask_owner', input: { question: 'Giá đã gồm thuế chưa?' } }] }, {}]);
  assert.deepEqual([run.status, run.question, run.answer, run.changes], ['completed', 'Giá đã gồm thuế chưa?', null, []]);
  const next = await ask(id, [{ text: 'Đã rõ.' }], 'code', 'Rồi, 10%.');
  assert.equal(next.question, null);
  assert.match(model.requests[0]!.body.messages[0].content, /Question to the owner, answered by the next request: Giá đã gồm thuế chưa\?[\s\S]*Rồi, 10%\./);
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
  assert.deepEqual(model.requests[0]!.body.tools.map((tool: any) => tool.name), ['list_files', 'read_file', 'search', 'ask_owner']);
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
      ['GET', `/studio/projects/${id}/file?path=README.md`], ['GET', `/studio/projects/${id}/unwritten`], ['GET', `/studio/projects/${id}/search?q=a`], ['POST', `/studio/projects/${id}/written`, { files: [] }], ['GET', `/studio/projects/${id}/export`],
      ['POST', `/studio/projects/${id}/runs`, { agentId: agents.code, request: 'x' }], ['GET', `/studio/runs/${run.id}`], ['POST', `/studio/runs/${run.id}/cancel`],
      ['GET', `/studio/changes/${run.changes[0].id}`], ['POST', `/studio/changes/${run.changes[0].id}/decision`, { accept: true }],
    ] as const) await who.refused(404, 'NOT_FOUND', method, url, body);
  }
  await author.ok('DELETE', `/studio/projects/${id}`);
  assert.equal(await server.db.studioFile.count({ where: { projectId: id } }), 0);
});

test('an agent reads published skills only, and company skills stay away from models outside', async () => {
  const team = await createTeam(server);
  const publish = async (slug: string) => {
    const { versionId } = await team.author.post('/skills', newSkill(slug, { files: [{ path: 'SKILL.md', content: skillMd(slug) }, { path: 'references/mau.md', content: 'Quy ước đặt tên.\n' }] }));
    const v = `/skill-versions/${versionId}`;
    await team.author.post(`${v}/submit`);
    await team.license.post(`${v}/license-review`, licenseOk);
    await team.security.post(`${v}/security-review`, securityOk);
    await team.evaluator.post(`${v}/evaluations`, evaluationOk);
    await team.domain.post(`${v}/approve`, { rationale: 'Đã đọc.' });
    await team.publisher.post(`${v}/publish`, { rationale: 'Đã đọc.' });
  };
  await publish('api-review');
  await publish('from-outside');
  // The rule looks at where a skill came from. A real import needs GitHub and has its own test.
  await server.db.skill.update({ where: { slug: 'from-outside' }, data: { sourceType: 'official' } });
  await team.author.post('/skills', newSkill('still-a-draft'));

  const id = await connect();
  const run = await ask(id, [
    { tools: [{ name: 'read_skill', input: { slug: 'api-review' } }, { name: 'read_skill', input: { slug: 'api-review', path: 'references/mau.md' } }, { name: 'read_skill', input: { slug: 'still-a-draft' } }] }, { text: 'Xong.' },
  ], 'design');
  assert.deepEqual(run.steps, ['Đọc skill api-review', 'Đọc skill api-review, references/mau.md']);
  const [first, second] = model.requests as any[];
  assert.match(first.body.messages[0].content, /- api-review: [\s\S]*- from-outside: /);
  assert.doesNotMatch(first.body.messages[0].content, /still-a-draft/);
  const answers = second.body.messages.filter((message: any) => message.role === 'tool').map((message: any) => message.content);
  assert.match(answers[0], /# Purpose[\s\S]*other files of this skill: references\/mau\.md/);
  assert.match(answers[1], /Quy ước đặt tên/);
  assert.match(answers[2], /No such skill/);

  await ask(id, [{ text: 'Xong.' }], 'code');
  const outside = JSON.stringify(model.requests[0]!.body.system);
  assert.match(outside, /from-outside/);
  assert.doesNotMatch(outside, /api-review/);
});

test('the audit log has the events but no code, request or answer', async () => {
  const rows = await server.db.auditLog.findMany({ where: { action: { startsWith: 'studio_' } } });
  assert.ok(['studio_run.started', 'studio_run.completed', 'studio_run.failed', 'studio_run.cancelled', 'studio_change.accepted', 'studio_project.written', 'studio_project.deleted'].every((action) => rows.some((row) => row.action === action)));
  assert.doesNotMatch(JSON.stringify(rows), /README|products|Sửa giúp|Xong|Quản lý kho/);
});
