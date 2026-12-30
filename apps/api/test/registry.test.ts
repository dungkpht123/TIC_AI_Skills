// Sources, mock imports and the audit log.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createTeam, evaluationOk, licenseOk, newSkill, securityOk, startServer } from './server.ts';

const server = await startServer('registry');
const { owner, db } = server;
const { admin, license, security, evaluator, domain, publisher, consumer, auditor, author } = await createTeam(server);
const seeds = JSON.parse(readFileSync(new URL('../../../catalog/seed-sources.json', import.meta.url), 'utf8')) as { canonicalUrl: string }[];
const sources = (await consumer.get('/sources?pageSize=100')).data as any[];
const community = sources.find((source) => source.sourceType === 'community');
const mockImport = (path: string, more: object = {}) => ({ adapter: 'mock', sourceId: community.id, ref: 'main', path: `skills/${path}`, domain: 'development', ...more });

test('the seed holds source metadata only, all of it unverified', async () => {
  assert.deepEqual(sources.map((source) => source.canonicalUrl).sort(), seeds.map((seed) => seed.canonicalUrl).sort());
  assert.ok(sources.every((source) => source.verificationStatus === 'unverified' && source.lastVerifiedAt === null));
  assert.equal(await db.importJob.count(), 0);
});

test('running the seed again adds nothing and keeps edits', async () => {
  await admin.ok('PATCH', `/sources/${community.id}`, { notes: 'Ghi chú của TIC' });
  const before = await db.skillSource.count();
  execFileSync(process.execPath, ['prisma/seed.ts'], { stdio: 'pipe' });
  assert.equal(await db.skillSource.count(), before);
  assert.equal((await consumer.get(`/sources/${community.id}`)).notes, 'Ghi chú của TIC');
});

test('sources: add, edit, find, and refuse unsafe or repeated addresses', async () => {
  const body = { sourceType: 'github', name: 'Kho kiểm thử', canonicalUrl: 'https://github.com/tic-example/kho.git/', owner: 'tic-example', repository: 'kho', trustClass: 'community' };
  const source = await admin.post('/sources', body);
  assert.equal(source.canonicalUrl, 'https://github.com/tic-example/kho');
  assert.equal((await consumer.get('/sources?search=kho%20kiem%20thu')).total, 1);
  assert.equal((await consumer.get('/sources?search=kho%20kiem%20thu&sourceType=official')).total, 0);
  await admin.refused(409, 'DUPLICATE', 'POST', '/sources', { ...body, canonicalUrl: 'https://github.com/TIC-Example/Kho' });
  for (const canonicalUrl of ['http://github.com/a/b', 'https://user:pass@github.com/a/b', 'javascript:alert(1)', 'https://localhost/x', 'file:///etc/passwd', 'abc']) await admin.refused(422, 'INVALID_URL', 'POST', '/sources', { ...body, canonicalUrl });
});

test('a partial edit keeps the rest, and the audit log names only the fields that were sent', async () => {
  const { id, name } = sources[4];
  await admin.ok('PATCH', `/sources/${id}`, { notes: 'Ghi chú tìm được' });
  assert.equal((await consumer.get('/sources?search=ghi chu tim duoc')).total, 1);
  assert.equal((await consumer.get(`/sources?search=${name}`)).total, 1);
  const [log] = (await auditor.get(`/audit-logs?resourceId=${id}`)).data;
  assert.deepEqual(log.metadataRedacted.fields, ['notes']);

  const skill = await author.post('/skills', newSkill('partial-edit'));
  const edited = await author.ok('PATCH', `/skills/${skill.id}`, { displayName: 'Tên mới' });
  assert.deepEqual([edited.displayName, edited.description, edited.visibility], ['Tên mới', newSkill('x').description, 'organization']);
  assert.equal((await author.get('/skills?search=ten moi partial-edit')).total + (await author.get('/skills?search=partial-edit ten moi')).total, 1);
});

test('a verification is dated, and an old one shows as stale', async () => {
  const { id } = sources[0];
  const verified = await admin.post(`/sources/${id}/verify`, { status: 'verified' });
  assert.deepEqual([verified.verificationStatus, typeof verified.lastVerifiedAt], ['verified', 'string']);
  await db.skillSource.update({ where: { id }, data: { lastVerifiedAt: new Date(Date.now() - 91 * 86_400_000) } });
  assert.equal((await consumer.get(`/sources/${id}`)).verificationStatus, 'stale');
  await admin.refused(400, 'INVALID_INPUT', 'POST', `/sources/${id}/verify`, { status: 'unverified' });
});

test('a mock import lands in quarantine, claims no commit, and can never be approved or published', async () => {
  // Even a ref that looks like a commit is not recorded as one.
  const job = await admin.post('/imports', mockImport('mock-clean-skill', { ref: 'a'.repeat(40) }));
  assert.deepEqual([job.status, job.adapter, job.resolvedCommitSha, job.skillVersion.lifecycleState], ['completed', 'mock', null, 'quarantined']);
  assert.match(job.packageDigest, /^[0-9a-f]{64}$/);
  const v = `/skill-versions/${job.skillVersion.id}`;
  await license.refused(409, 'STATE_CHANGED', 'POST', `${v}/license-review`, licenseOk);
  await author.refused(403, 'FORBIDDEN', 'POST', `${v}/submit`);
  await admin.post(`${v}/submit`);
  await license.refused(422, 'LICENSE_EVIDENCE_REQUIRED', 'POST', `${v}/license-review`, licenseOk);
  await license.post(`${v}/license-review`, { ...licenseOk, evidencePath: 'LICENSE' });
  await security.post(`${v}/security-review`, securityOk);
  await evaluator.post(`${v}/evaluations`, evaluationOk);
  const refusal = await domain.refused(422, 'GATES_NOT_PASSED', 'POST', `${v}/approve`, { rationale: 'Thử' });
  assert.deepEqual(refusal.details.gates.map((gate: any) => gate.key), ['provenance']);
  await publisher.refused(422, 'GATES_NOT_PASSED', 'POST', `${v}/publish`, { rationale: 'Thử' });
  const [review] = (await license.get(`/skills/${job.skillVersion.skill.id}/versions/0.1.0`)).review.licenseReviews;
  assert.match(review.evidenceJson.sha256, /^[0-9a-f]{64}$/);
});

test('a skill without a license file cannot get its license approved', async () => {
  const job = await admin.post('/imports', mockImport('mock-no-license'));
  await admin.post(`/skill-versions/${job.skillVersion.id}/submit`);
  await license.refused(422, 'LICENSE_EVIDENCE_REQUIRED', 'POST', `/skill-versions/${job.skillVersion.id}/license-review`, licenseOk);
});

test('dangerous content is flagged and stays inert text', async () => {
  const job = await admin.post('/imports', mockImport('mock-suspicious'));
  const { review, files } = await security.get(`/skills/${job.skillVersion.skill.id}/versions/0.1.0`);
  const rules = new Set(review.inspection.findings.map((finding: any) => finding.rule));
  for (const rule of ['prompt-override', 'secret-request', 'download-and-run', 'destructive-command', 'sensitive-path']) assert.ok(rules.has(rule), rule);
  assert.equal(files.find((file: any) => file.relativePath === 'scripts/setup.sh').fileRole, 'script');
});

test('bad packages: an unsafe path creates no candidate, a bad format cannot leave quarantine', async () => {
  const escaped = await admin.post('/imports', mockImport('mock-path-escape'));
  assert.deepEqual([escaped.status, escaped.skillVersion, escaped.errorReport.length], ['rejected', null, 1]);
  assert.equal(await db.skill.count({ where: { slug: 'mock-path-escape' } }), 0);
  assert.equal((await admin.post('/imports', mockImport('khong-co'))).status, 'rejected');
  const invalid = await admin.post('/imports', mockImport('mock-invalid-format'));
  await admin.refused(422, 'INVALID_FORMAT', 'POST', `/skill-versions/${invalid.skillVersion.id}/submit`);
  await security.post(`/skill-versions/${invalid.skillVersion.id}/reject`, { rationale: 'Sai định dạng' });
});

test('repeating an import: same key returns the same job, same content is refused, another origin cannot take the name', async () => {
  const count = () => db.importJob.count();
  const key = { 'Idempotency-Key': 'lan-import-0001' };
  const first = await admin.ok('POST', '/imports', mockImport('mock-clean-skill'), key);
  const before = await count();
  assert.equal((await admin.ok('POST', '/imports', mockImport('mock-clean-skill'), key)).id, first.id);
  assert.equal(await count(), before);
  assert.deepEqual([first.status, first.skillVersion], ['rejected', null], 'imported by an earlier test');
  const other = sources.find((source) => source.sourceType === 'official');
  const taken = await admin.post('/imports', mockImport('mock-clean-skill', { sourceId: other.id }));
  assert.match(taken.errorReport[0], /nguồn khác/);
});

test('blocked and disabled sources cannot be imported from', async () => {
  const [, one, two] = sources.filter((source) => source.sourceType === 'official');
  await admin.post(`/sources/${one.id}/verify`, { status: 'blocked' });
  await admin.ok('PATCH', `/sources/${two.id}`, { enabled: false });
  for (const { id } of [one, two]) await admin.refused(422, 'SOURCE_BLOCKED', 'POST', '/imports', mockImport('mock-clean-skill', { sourceId: id }));
});

test('the audit log tells who did what, and holds no contents or secrets', async () => {
  const marker = 'noi-dung-mat-cua-skill';
  const { versionId } = await author.post('/skills', newSkill('audited', { files: [{ path: 'SKILL.md', content: marker }] }));
  await consumer.refused(403, 'FORBIDDEN', 'GET', '/users');
  await server.client().refused(401, 'WRONG_CREDENTIALS', 'POST', '/auth/login', { username: 'Mat-Khau-Go-Nham', password: 'Mat-Khau-Sai-9' });
  const { data } = await auditor.get('/audit-logs?pageSize=100');
  const actions = new Set(data.map((row: any) => row.action));
  for (const action of ['skill.created', 'access.denied', 'auth.login_failed', 'import.quarantined', 'import.rejected', 'skill_version.submitted', 'review.license', 'review.security', 'review.evaluation', 'source.verified', 'source.updated', 'source.created']) assert.ok(actions.has(action), action);
  const denied = data.find((row: any) => row.action === 'access.denied' && row.actor.username === 'consumer');
  assert.deepEqual([denied.metadataRedacted.permission, denied.actorRoles], ['user.manage', ['consumer']]);
  assert.ok(data.every((row: any) => /^[0-9a-f-]{36}$/.test(row.correlationId)));
  const everything = JSON.stringify(await db.auditLog.findMany());
  for (const secret of [marker, 'Mat-Khau-Go-Nham', 'Mat-Khau-Sai-9', 'Mat-Khau-Tam-1', 'argon2']) assert.ok(!everything.includes(secret), secret);
  assert.equal((await auditor.get(`/audit-logs?resourceId=${versionId}`)).total, 0);
  assert.ok((await owner.get('/audit-logs?action=import.&actor=admin')).data.every((row: any) => row.action.startsWith('import.') && row.actor.username === 'admin'));
});
