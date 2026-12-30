// The way of a code job: a real n8n decides, real containers run the tests, a real Git hook reports commits. Only the model is a stand-in.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { promisify } from 'node:util';
import { planHash } from '../../src/modules/automation/code-compiler.ts';
import { startModelServer } from '../model-server.ts';
import { startStack } from './stack.ts';

const execute = promisify(execFile);
const model = await startModelServer();
after(() => model.close());
Object.assign(process.env, { ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'khoa-cho-test' });
const PORT = 5691;
const { manager, author, main, db, base, client, restart, until, detail, create, edit, tryOut, approve, order } = await startStack('code', { PORT: String(PORT) });

const providers = (await manager.get('/ai/providers')) as any[];
const anthropic = providers.find(({ slug }) => slug === 'anthropic');
await manager.ok('PATCH', `/ai/providers/${anthropic.id}`, { enabled: true });
const coder = ((await manager.get('/ai/agents')) as any[]).find(({ slug }) => slug === 'code');
await manager.ok('PATCH', `/ai/agents/${coder.id}`, { primaryModelId: anthropic.models.find((item: any) => item.modelIdentifier === 'claude-opus-5-6').id });

const SUM = 'export const sum = (list) => list.reduce((a, b) => a + b, 0);\n';
const folder = (extra: Record<string, string> = {}): Record<string, string> => ({
  'package.json': JSON.stringify({ name: 'kho', private: true, type: 'module', scripts: { test: 'node --test' }, dependencies: { 'is-number': '7.0.0' } }),
  'sum.js': SUM,
  'sum.test.js': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport isNumber from 'is-number';\nimport { sum } from './sum.js';\ntest('cong', () => { assert.equal(sum([1, 2]), 3); assert.ok(isNumber(1)); });\n",
  ...extra,
});
/** A project with a workflow that is switched on. */
async function live(name: string, checks: object, files = folder()) {
  const { id: project } = await manager.post('/studio/projects', { name });
  await manager.post(`/studio/projects/${project}/files`, { files: Object.entries(files).map(([path, content]) => ({ path, content })), allPaths: Object.keys(files) });
  await manager.ok('PATCH', `/studio/projects/${project}`, { cloudAllowed: true });
  const id = await create('code-task');
  await edit(id, (plan) => { plan.name = name; plan.steps[0].project = project; Object.assign(plan.steps[1], checks); });
  const result = await tryOut(id);
  assert.deepEqual([result.status, result.error], ['passed', null]);
  assert.equal((await approve(result)).status, 'done');
  return { id, project, result };
}
const jobs = async (id: string) => (await manager.get(`/automation/workflows/${id}/code-runs`)) as any[];
const ended = (id: string, jobId?: string) => until('the job', async () => { const job = (await jobs(id)).find((item) => !jobId || item.id === jobId); return job && job.status !== 'running' && job; }, 240);
const give = async (id: string, request: string) => (await manager.post(`/automation/workflows/${id}/code-runs`, { requestKey: randomUUID(), request })).id as string;
const output = async (job: any, index: number) => (await manager.get(`/automation/checks/${job.checks.at(index).id}`)).output as string;
const containers = async (jobId: string) => (await execute('docker', ['ps', '-aq', '--filter', `name=tic-check-${jobId}`])).stdout.trim();
const say = (...turns: typeof model.turns) => { model.turns.splice(0, Infinity, ...turns); model.requests.length = 0; };
const write = (path: string, content: string) => ({ tools: [{ name: 'write_file', input: { path, content } }] });

test('a failed test goes back to the agent, and the owner gets one change to decide about', { timeout: 300_000 }, async () => {
  const { id, project, result } = await live('Sửa rồi đạt', { setup: 'npm install --no-audit --no-fund', test: 'npm test', maxFixes: 2 });
  assert.deepEqual(result.result.scenarios.map((item: any) => [item.key, item.ok]), [['standard', true], ['mended', true], ['hopeless', true], ['commit', true], ['broken', true]]);
  assert.equal(model.requests.length, 0, 'a trial asks no model');

  const average = (body: string) => `${SUM}export const average = (list) => ${body};\n`;
  const probe = "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { average } from './sum.js';\ntest('trung binh', () => { assert.equal(average([]), 0); assert.equal(average([2, 4]), 3); });\n"
    // What a model writes must not reach the computer, n8n or the Internet.
    + `for (const url of ['http://host.docker.internal:${PORT}/api/v1/health', 'http://1.1.1.1/']) test(url, () => assert.rejects(fetch(url, { signal: AbortSignal.timeout(3000) })));\n`;
  say(write('average.test.js', probe), write('thua.js', 'x\n'), write('sum.js', average('sum(list) / list.length')), { text: 'Đã thêm hàm.' },
    write('sum.js', average('list.length ? sum(list) / list.length : 0')), { tools: [{ name: 'delete_file', input: { path: 'thua.js' } }] }, { text: 'Đã sửa trường hợp rỗng.' });
  const key = randomUUID();
  const body = { requestKey: key, request: 'Thêm hàm tính trung bình.' };
  const [one, twin, two] = await Promise.all([manager.post(`/automation/workflows/${id}/code-runs`, body), manager.post(`/automation/workflows/${id}/code-runs`, body), new Promise((resolve) => setTimeout(resolve, 300)).then(() => manager.post(`/automation/workflows/${id}/code-runs`, body))]);
  assert.deepEqual([twin.id, two.id], [one.id, one.id]);
  await manager.refused(409, 'PROJECT_BUSY', 'POST', `/automation/workflows/${id}/code-runs`, { ...body, requestKey: randomUUID() });
  await manager.refused(409, 'RUN_ACTIVE', 'POST', `/studio/projects/${project}/files`, { files: [], allPaths: [] });

  const job = await ended(id, one.id);
  assert.deepEqual([job.status, job.error, job.checksOk, job.fixes, job.checks.map((check: any) => check.status)], ['review', null, true, 1, ['failed', 'passed']]);
  assert.match(await output(job, 0), /NaN/);
  assert.match(await output(job, 1), /pass 4/);
  // The second request quotes the failure.
  assert.match(JSON.stringify(model.requests[4]!.body.messages), /The test command failed.*NaN/s);
  const { files, runs } = await manager.get(`/studio/projects/${project}`);
  assert.ok(files.every((file: any) => file.state === 'same'), 'nothing is accepted by itself');
  assert.deepEqual(runs.flatMap((run: any) => run.changes).map((change: any) => [change.path, change.kind, change.decision]), [['average.test.js', 'added', 'proposed'], ['sum.js', 'modified', 'proposed']]);
  assert.equal(await containers(job.id), '');
  await manager.refused(409, 'PROJECT_BUSY', 'POST', `/automation/workflows/${id}/code-runs`, { ...body, requestKey: randomUUID() });
  await until('the history', async () => (await manager.get(`/automation/workflows/${id}/executions`)).items.some((item: any) => item.status === 'success'));

  // Neither the request nor the code is in n8n.
  const [remote] = await main.find(id);
  const [execution] = (await main.executions(remote!.id)).data;
  const kept = JSON.stringify([remote, await main.execution(execution!.id)]);
  for (const text of ['trung bình', 'average', 'npm test', project]) assert.ok(!kept.includes(text), text);

  await author.refused(404, 'NOT_FOUND', 'GET', `/automation/workflows/${id}/code-runs`);
  await author.refused(404, 'NOT_FOUND', 'GET', `/automation/checks/${job.checks[0].id}`);
  await author.refused(404, 'NOT_FOUND', 'POST', `/automation/code-runs/${job.id}/cancel`);
  assert.equal((await order(id, 'pause')).status, 'done');
  await manager.refused(422, 'NOT_RUNNING', 'POST', `/automation/workflows/${id}/code-runs`, { ...body, requestKey: randomUUID() });
});

test('with automatic acceptance a passed test is enough, a failed one still waits', { timeout: 300_000 }, async () => {
  const { id, project } = await live('Tự duyệt', { setup: null, test: 'cat dat.txt', maxFixes: 0 });
  await manager.ok('PATCH', `/studio/projects/${project}`, { autoAccept: true });
  const files = async () => (await manager.get(`/studio/projects/${project}`)).files.map((file: any) => file.path);
  say(write('khac.txt', 'x\n'), { text: 'Xong.' });
  const failed = await ended(id, await give(id, 'Ghi sai tên.'));
  assert.deepEqual([failed.status, failed.checksOk, (await files()).includes('khac.txt')], ['review', false, false]);
  const [change] = (await manager.get(`/studio/projects/${project}`)).runs.at(-1).changes;
  await manager.post(`/studio/changes/${change.id}/decision`, { accept: false });
  say(write('dat.txt', 'dat\n'), { text: 'Xong.' });
  const passed = await ended(id, await give(id, 'Ghi đúng tên.'));
  assert.deepEqual([passed.status, passed.error, passed.agent.model, passed.agent.changedFiles, (await files()).includes('dat.txt')], ['passed', null, 'claude-opus-5-6', 1, true]);
});

test('the agent gets no more tries than approved, and a broken setup stops the job', { timeout: 300_000 }, async () => {
  const [stubborn, broken] = await Promise.all([live('Không sửa nổi', { setup: null, test: 'cat dem.txt; exit 1', maxFixes: 1 }), live('Chuẩn bị hỏng', { setup: 'echo thieu-goi; exit 7', test: 'true' })]);
  say(write('dem.txt', 'lan-1\n'), { text: 'Xong.' }, write('dem.txt', 'lan-2\n'), { text: 'Xong.' });
  const first = await ended(stubborn.id, await give(stubborn.id, 'Ghi số đếm.'));
  assert.deepEqual([first.status, first.error, first.checksOk, first.fixes, first.checks.length], ['review', null, false, 1, 2]);
  assert.deepEqual([await output(first, 0), await output(first, 1)], ['lan-1', 'lan-2']);
  assert.equal(model.requests.length, 4);
  say(write('a.txt', 'a\n'), { text: 'Xong.' });
  const second = await ended(broken.id, await give(broken.id, 'Ghi a.'));
  assert.deepEqual([second.status, second.checks[0].status, await output(second, 0)], ['failed', 'error', 'thieu-goi']);
  assert.match(second.error, /Lệnh chuẩn bị/);
  await until('n8n to stop', async () => (await manager.get(`/automation/workflows/${broken.id}/executions`)).items.some((item: any) => item.status === 'error'));
});

test('a Git hook reports commits: a good one costs no model, a bad one ends with a proposal', { timeout: 300_000 }, async () => {
  const { id, project } = await live('Theo commit', { setup: null, test: 'node --test sum.test.js' }, { 'cu.txt': 'cũ\n' });
  const { key, url } = await manager.post(`/automation/workflows/${id}/hook-key`);
  const repo = await mkdtemp(join(tmpdir(), 'tic-repo-'));
  const git = (...args: string[]) => execute('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd: repo });
  try {
    await git('init', '-q');
    const page = `( git archive --format=zip HEAD | curl -s -m 120 -X POST --data-binary @- -H "Content-Type: application/x-tic-commit" -H "X-TIC-Key: ${key}" "${url}/commit?commit=$(git rev-parse HEAD)" ) >/dev/null 2>&1 &\n`;
    await mkdir(join(repo, '.git', 'hooks'), { recursive: true });
    await writeFile(join(repo, '.git', 'hooks', 'post-commit'), `#!/bin/sh\n${page}`, { mode: 0o755 });
    const files = { 'sum.js': SUM, 'sum.test.js': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { sum } from './sum.js';\ntest('cong', () => assert.equal(sum([1, 2]), 3));\n", '.env': 'KHOA=bi-mat\n', 'package.json': '{"type":"module"}\n' };
    for (const [path, content] of Object.entries(files)) await writeFile(join(repo, path), content);
    await writeFile(join(repo, 'anh.png'), Buffer.from([0x89, 0x50, 0, 0xff]));
    say();
    await git('add', '-A');
    await git('commit', '-qm', 'tot');
    const good = await ended(id);
    assert.deepEqual([good.trigger, good.status, good.error, good.checksOk, good.fixes], ['commit', 'passed', null, true, 0]);
    assert.equal(good.commit, (await git('rev-parse', 'HEAD')).stdout.trim());
    assert.equal(model.requests.length, 0);
    assert.deepEqual((await manager.get(`/studio/projects/${project}`)).files.map((file: any) => file.path), ['package.json', 'sum.js', 'sum.test.js']);

    say(write('sum.js', SUM), { text: 'Đã khôi phục phép cộng.' });
    await writeFile(join(repo, 'sum.js'), SUM.replace('a + b', 'a - b'));
    await git('commit', '-qam', 'hong');
    const bad = await until('the second job', async () => { const [job] = await jobs(id); return job.id !== good.id && job.status !== 'running' && job; }, 120);
    assert.deepEqual([bad.status, bad.checksOk, bad.fixes, bad.checks.map((check: any) => check.status)], ['review', true, 1, ['failed', 'passed']]);

    // While a proposal waits, the next commit is put on record with the reason.
    await git('commit', '-q', '--allow-empty', '-m', 'nua');
    const waiting = await until('the third job', async () => { const [job] = await jobs(id); return job.id !== bad.id && job; });
    assert.equal(waiting.status, 'failed');
    assert.match(waiting.error, /chờ bạn duyệt/);
  } finally { await rm(repo, { recursive: true, force: true }); }

  const send = (headers: object, path = '') => fetch(`${url}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ request: 'Từ webhook' }) });
  assert.equal((await send({})).status, 404);
  assert.equal((await send({ 'X-TIC-Key': 'sai' })).status, 404);
  assert.equal((await send({ 'X-TIC-Key': key })).status, 409);
  const { runs } = await manager.get(`/studio/projects/${project}`);
  for (const change of runs.flatMap((run: any) => run.changes)) await manager.post(`/studio/changes/${change.id}/decision`, { accept: false });
  say({ text: 'Không cần đổi gì.' });
  const started = await send({ 'X-TIC-Key': key });
  assert.equal(started.status, 202);
  const called = await ended(id, ((await started.json()) as any).id);
  assert.deepEqual([called.trigger, called.request], ['webhook', 'Từ webhook']);
  await manager.post(`/automation/workflows/${id}/hook-key`);
  assert.equal((await send({ 'X-TIC-Key': key })).status, 404, 'the old key is void');
});

test('n8n cannot do more than was approved', async () => {
  const { id, project } = await live('Đúng thứ tự', { setup: null, test: 'true', maxFixes: 1 });
  const workflow = await db.automationWorkflow.findUniqueOrThrow({ where: { id }, include: { liveRevision: true } });
  const plan = planHash(workflow.liveRevision!.plan as any);
  const token = 'khoa-cua-mot-viec';
  const row = (more: object) => db.automationCodeRun.create({ data: { workflowId: id, revisionId: workflow.liveRevisionId!, projectId: project, startedById: manager.id, trigger: 'button', request: 'x', tokenHash: createHash('sha256').update(token).digest('hex'), ...more } });
  const ask = async (jobId: string, step: string, hash = plan, key = token) => { const { status, body } = await client().call('POST', `/automation/code-runs/${jobId}/steps`, { step, plan: hash }, { 'X-TIC-Run': key }); return [status, body.code ?? body.status]; };
  const fresh = await row({});
  assert.deepEqual(await ask(fresh.id, 'agent', plan, 'sai'), [404, 'NOT_FOUND']);
  assert.deepEqual(await ask(fresh.id, 'agent', 'khac'), [409, 'PLAN_CHANGED']);
  for (const step of ['checks', 'finish']) assert.deepEqual(await ask(fresh.id, step), [409, 'STEP_REFUSED']);
  const spent = await row({ step: 'checks', stepStatus: 'done', checksOk: false, fixes: 1 });
  assert.deepEqual(await ask(spent.id, 'agent'), [409, 'STEP_REFUSED']);
  const passing = await row({ step: 'checks', stepStatus: 'done', checksOk: true });
  assert.deepEqual(await ask(passing.id, 'agent'), [409, 'STEP_REFUSED']);
  const commit = await row({ trigger: 'commit' });
  assert.deepEqual(await ask(commit.id, 'agent'), [409, 'STEP_REFUSED']);
  const over = await row({ status: 'cancelled' });
  assert.deepEqual(await ask(over.id, 'agent'), [409, 'STEP_REFUSED']);
  await db.automationCodeRun.deleteMany({ where: { workflowId: id } });
});

test('a job can be stopped, and does not survive a restart of the API', { timeout: 200_000 }, async () => {
  const { id, project } = await live('Dừng', { setup: null, test: 'sleep 300' });
  const checking = (jobId: string) => until('the test command', async () => (await jobs(id)).find((job) => job.id === jobId)?.checks[0]?.status === 'running' && containers(jobId), 60);
  const drop = async () => { for (const change of (await manager.get(`/studio/projects/${project}`)).runs.flatMap((run: any) => run.changes)) if (change.decision === 'proposed') await manager.post(`/studio/changes/${change.id}/decision`, { accept: false }); };
  say(write('a.txt', 'a\n'), { text: 'Xong.' });
  const first = await give(id, 'Một.');
  await checking(first);
  await manager.call('POST', `/automation/code-runs/${first}/cancel`);
  assert.equal((await ended(id, first)).status, 'cancelled');
  await until('the container to go', async () => (await containers(first)) === '');
  await drop();

  say(write('b.txt', 'b\n'), { text: 'Xong.' });
  const second = await give(id, 'Hai.');
  await checking(second);
  await restart();
  const job = await ended(id, second);
  assert.equal(job.status, 'failed');
  await until('the container to go', async () => (await containers(second)) === '');
  await drop();
  assert.ok(base.includes(String(PORT)));
});
