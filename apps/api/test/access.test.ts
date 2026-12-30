// Sign-in, sessions and who may call which route.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTeam, newSkill, PASSWORD, startServer } from './server.ts';

const server = await startServer('access');
const { owner, client, db, person } = server;
const team = await createTeam(server);
const agentAdmin = await person('agentadmin', ['agent_admin']);

const { paths } = (await (await fetch(server.base.replace('/v1', '/docs-json'))).json()) as { paths: Record<string, Record<string, unknown>> };
const anyId = '00000000-0000-7000-8000-000000000000';
const routes = Object.entries(paths).flatMap(([path, methods]) => Object.keys(methods).map((method) => {
  const name = `${method.toUpperCase()} ${path.replace('/api/v1', '')}`;
  return { name, method: method.toUpperCase(), url: path.replace('/api/v1', '').replace('{version}', '1.0.0').replace('{id}', anyId) };
}));

test('every route but these needs a sign-in', async () => {
  assert.ok(routes.length >= 35, `${routes.length} routes`);
  const open = [];
  for (const { name, method, url } of routes) if ((await client().call(method, url, method === 'GET' ? undefined : {})).body?.code !== 'SIGN_IN_REQUIRED') open.push(name);
  assert.deepEqual(open.sort(), ['GET /automation/code-runs/{id}/steps', 'GET /health', 'POST /auth/login', 'POST /automation/code-runs/{id}/steps', 'POST /automation/hooks/{id}', 'POST /automation/hooks/{id}/commit']);
  // The four of Automation need a key of their own. Without it they know nothing.
  for (const [method, url, body] of [['GET', `/automation/code-runs/${anyId}/steps`], ['POST', `/automation/code-runs/${anyId}/steps`, { step: 'agent' }], ['POST', `/automation/hooks/${anyId}`, { request: 'x' }], ['POST', `/automation/hooks/${anyId}/commit?commit=${'a'.repeat(40)}`, {}]] as const) await client().refused(404, 'NOT_FOUND', method, url, body);
});

test('each role reaches exactly its own routes', async () => {
  const everyone = ['GET /health', 'GET /automation/code-runs/{id}/steps', 'POST /automation/code-runs/{id}/steps', 'POST /automation/hooks/{id}', 'POST /automation/hooks/{id}/commit', 'GET /catalog/domains', 'GET /catalog/template', 'GET /teams', 'GET /ai/providers', 'GET /ai/agents', 'GET /sources', 'GET /sources/{id}', 'GET /skills', 'GET /skills/{id}', 'GET /skills/{id}/versions', 'GET /skills/{id}/versions/{version}',
    // These two decide inside, by authorship and state.
    'PATCH /skills/{id}', 'POST /skill-versions/{id}/submit'];
  const oversight = ['GET /imports', 'GET /imports/options', 'GET /imports/{id}', 'GET /review-queue'];
  const sources = ['POST /sources', 'PATCH /sources/{id}', 'POST /sources/{id}/verify'];
  const ai = ['POST /ai/providers', 'PATCH /ai/providers/{id}', 'POST /ai/providers/{id}/models', 'PATCH /ai/models/{id}', 'PATCH /ai/agents/{id}', 'POST /ai/models/{id}/check'];
  const studio = ['GET /studio/rules', 'GET /studio/projects', 'POST /studio/projects', 'GET /studio/projects/{id}', 'PATCH /studio/projects/{id}', 'DELETE /studio/projects/{id}', 'POST /studio/projects/{id}/files', 'GET /studio/projects/{id}/file',
    'GET /studio/projects/{id}/search', 'GET /studio/projects/{id}/unwritten', 'POST /studio/projects/{id}/written', 'GET /studio/projects/{id}/export', 'POST /studio/projects/{id}/runs', 'GET /studio/runs/{id}', 'POST /studio/runs/{id}/cancel', 'GET /studio/changes/{id}', 'POST /studio/changes/{id}/decision'];
  const automation = ['GET /automation/status', 'GET /automation/people', 'GET /automation/connections', 'GET /automation/catalog', 'GET /automation/workflows', 'POST /automation/workflows', 'GET /automation/workflows/{id}', 'PATCH /automation/workflows/{id}',
    'POST /automation/workflows/{id}/revisions', 'POST /automation/workflows/{id}/review-request', 'POST /automation/revisions/{id}/tests', 'GET /automation/tests/{id}', 'GET /automation/revisions/{id}/export', 'POST /automation/workflows/{id}/pause',
    'GET /automation/workflows/{id}/executions', 'GET /automation/operations/{id}',
    'GET /automation/workflows/{id}/code-runs', 'POST /automation/workflows/{id}/code-runs', 'POST /automation/workflows/{id}/hook-key', 'POST /automation/code-runs/{id}/cancel', 'GET /automation/checks/{id}'];
  const publishing = ['POST /automation/status/check', 'GET /automation/credentials', 'POST /automation/connections', 'PATCH /automation/connections/{id}', 'POST /automation/revisions/{id}/approve-and-enable', 'POST /automation/workflows/{id}/resume'];
  const reject = 'POST /skill-versions/{id}/reject';
  const revoke = 'POST /skill-versions/{id}/revoke';
  const expected = {
    owner: [owner, [...oversight, ...sources, ...ai, ...studio, ...automation, ...publishing, revoke, 'GET /audit-logs', 'GET /users', 'POST /users', 'PATCH /users/{id}', 'POST /teams']],
    admin: [team.admin, [...oversight, ...sources, 'POST /imports', 'POST /imports/zip', 'GET /imports/discover']],
    author: [team.author, ['POST /skills', 'POST /skills/{id}/versions', 'PUT /skill-versions/{id}/draft', ...studio, ...automation]],
    license: [team.license, [...oversight, reject, revoke, 'POST /skill-versions/{id}/license-review']],
    security: [team.security, [...oversight, reject, revoke, 'POST /skill-versions/{id}/security-review']],
    evaluator: [team.evaluator, [...oversight, reject, 'POST /skill-versions/{id}/evaluations']],
    domain: [team.domain, [...oversight, reject, 'POST /skill-versions/{id}/approve']],
    publisher: [team.publisher, [...oversight, 'POST /skill-versions/{id}/publish']],
    auditor: [team.auditor, [...oversight, 'GET /audit-logs']],
    agentAdmin: [agentAdmin, [...ai, ...studio, ...automation, ...publishing]],
    consumer: [team.consumer, []],
  } as const;
  await Promise.all(Object.entries(expected).map(async ([role, [someone, own]]) => {
    const reached = [];
    for (const { name, method, url } of routes) {
      if (url.startsWith('/auth/')) continue;
      const { status } = await someone.call(method, url, method === 'GET' ? undefined : {});
      assert.notEqual(status, 500, `${role} ${name}`);
      if (status !== 403) reached.push(name);
    }
    assert.deepEqual(reached.sort(), [...everyone, ...own].sort(), role);
  }));
});

test('a temporary password opens nothing but the password change', async () => {
  await owner.post('/users', { username: 'moi', fullName: 'Người mới', temporaryPassword: 'Mat-Khau-Tam-1', roles: ['consumer'] });
  const fresh = await client().login('moi', 'Mat-Khau-Tam-1');
  await fresh.refused(403, 'PASSWORD_CHANGE_REQUIRED', 'GET', '/skills');
  await fresh.refused(422, 'WRONG_CREDENTIALS', 'POST', '/auth/change-password', { currentPassword: 'sai', newPassword: PASSWORD });
  await fresh.refused(400, 'INVALID_INPUT', 'POST', '/auth/change-password', { currentPassword: 'Mat-Khau-Tam-1', newPassword: 'ngan' });
  await fresh.post('/auth/change-password', { currentPassword: 'Mat-Khau-Tam-1', newPassword: PASSWORD });
  await fresh.get('/skills');
});

test('a role change and a lock take effect at once', async () => {
  const someone = await person('doivai', ['consumer']);
  await someone.refused(403, 'FORBIDDEN', 'GET', '/audit-logs');
  await owner.ok('PATCH', `/users/${someone.id}`, { roles: ['auditor'] });
  await someone.get('/audit-logs');
  await owner.ok('PATCH', `/users/${someone.id}`, { isActive: false });
  await someone.refused(401, 'SIGN_IN_REQUIRED', 'GET', '/skills');
  await client().refused(401, 'WRONG_CREDENTIALS', 'POST', '/auth/login', { username: 'doivai', password: PASSWORD });
});

test('an owner cannot give themselves reviewer roles', async () => {
  await owner.refused(422, 'RULE_VIOLATED', 'PATCH', `/users/${owner.id}`, { roles: ['platform_owner', 'security_reviewer'] });
});

test('sessions: strict cookie, only a hash in the database, gone after sign-out and expiry', async () => {
  const response = await fetch(`${server.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'consumer', password: PASSWORD }) });
  const cookie = response.headers.getSetCookie()[0]!;
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const token = /tic_session=([^;]+)/.exec(cookie)![1]!;
  assert.equal(await db.session.count({ where: { tokenHash: token } }), 0);

  const one = await client().login('consumer', PASSWORD);
  await one.post('/auth/logout');
  const replay = client();
  replay.cookie = cookie.split(';')[0]!;
  await replay.get('/auth/me');
  await db.session.updateMany({ where: { userId: team.consumer.id }, data: { expiresAt: new Date(0) } });
  await replay.refused(401, 'SIGN_IN_REQUIRED', 'GET', '/auth/me');
  await team.consumer.login('consumer', PASSWORD);
});

test('a request from another site is refused, even with a valid cookie', async () => {
  const answer = await owner.call('POST', '/teams', { name: 'Từ trang khác' }, { 'Sec-Fetch-Site': 'cross-site' });
  assert.deepEqual([answer.status, answer.body.code], [403, 'CROSS_SITE']);
});

test('fields that a form does not have are refused', async () => {
  await team.author.refused(400, 'INVALID_INPUT', 'POST', '/skills', newSkill('mass-assign', { sourceType: 'official', lifecycleState: 'published' }));
  await team.admin.refused(400, 'INVALID_INPUT', 'POST', '/sources', { sourceType: 'github', name: 'x', canonicalUrl: 'https://github.com/a/b', trustClass: 'community', verificationStatus: 'verified' });
});

test('guessing passwords is slowed down', async () => {
  let last = 0;
  for (let i = 0; i < 31 && last !== 429; i++) last = (await client().call('POST', '/auth/login', { username: 'owner', password: 'sai' })).status;
  assert.equal(last, 429);
});
