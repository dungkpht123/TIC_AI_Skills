// ZIP archives built byte by byte, the choice of files from a git tree, and real imports from github.com.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TreeEntry } from '../src/modules/imports/github.adapter.ts';
import { createTeam, evaluationOk, licenseOk, securityOk, skillMd, startServer } from './server.ts';
import { type Item, zip } from './zip-file.ts';

const server = await startServer('imports');
// Loaded after the server, because it reads the configuration.
const { blobId, parseRepository, selectFiles } = (await import('../dist-test/modules/imports/github.adapter.js' as string)) as typeof import('../src/modules/imports/github.adapter.ts');
const { db } = server;
const { admin, license, security, evaluator, domain, publisher, consumer } = await createTeam(server);
const sources = (await admin.get('/sources?pageSize=100')).data as any[];
const anthropic = sources.find((source) => source.canonicalUrl === 'https://github.com/anthropics/skills');
// Everything that waits comes before the first test: the server closes when the tests so far are done.
const { commitSha, skills } = await admin.get(`/imports/discover?adapter=github&sourceId=${anthropic.id}&ref=main`);
const community = sources.find((source) => source.sourceType === 'community');
const reason = { rationale: 'Đã xem xét đầy đủ.' };

// ZIP ------------------------------------------------------------------------
async function upload(archive: Buffer, who = admin, type = 'application/zip') {
  const response = await fetch(`${server.base}/imports/zip?sourceId=${community.id}&domain=development&fileName=goi.zip`, { method: 'POST', body: new Uint8Array(archive), headers: { 'Content-Type': type, Cookie: who.cookie! } });
  return { status: response.status, body: (await response.json()) as any };
}
const main = (slug: string): Item => ({ name: 'SKILL.md', data: skillMd(slug) });

test('a ZIP enters quarantine with every file hashed, wherever the skill folder starts', async () => {
  const { body } = await upload(zip([{ name: 'zip-skill/', data: '' }, { name: 'zip-skill/SKILL.md', data: skillMd('zip-skill') }, { name: 'zip-skill/reference/a.md', data: 'á' }, { name: '__MACOSX/._x', data: Buffer.from([0, 1]) }]));
  assert.deepEqual([body.status, body.adapter, body.resolvedCommitSha, body.fileCount, body.notices.length], ['completed', 'zip', null, 2, 1]);
  const files = await db.skillFile.findMany({ where: { skillVersionId: body.skillVersion.id } });
  assert.deepEqual(files.map((file) => file.relativePath).sort(), ['SKILL.md', 'reference/a.md']);
  assert.ok(files.every((file) => /^[0-9a-f]{64}$/.test(file.contentDigest)));
});

test('unsafe archives are refused and leave no candidate', async () => {
  const before = await db.skillVersion.count();
  const bad: Record<string, Buffer> = {
    'path escape': zip([main('bad'), { name: '../../x', data: 'x' }]), 'absolute path': zip([main('bad'), { name: '/etc/x', data: 'x' }]), 'drive letter': zip([main('bad'), { name: 'C:/x', data: 'x' }]),
    backslash: zip([main('bad'), { name: '..\\x', data: 'x' }]), symlink: zip([main('bad'), { name: 'references/x', data: '/etc/passwd', mode: 0o120777 }]),
    'too large': zip([main('bad'), { name: 'references/x', data: 'a'.repeat(600_000) }]), 'bomb that lies about its size': zip([main('bad'), { name: 'references/x', data: Buffer.alloc(50_000_000), claimedSize: 100 }]),
    'too many files': zip([main('bad'), ...Array.from({ length: 151 }, (_, i) => ({ name: `references/${i}`, data: 'x' }))]), binary: zip([main('bad'), { name: 'assets/x.ttf', data: Buffer.from([0, 255, 254]) }]),
    encrypted: zip([{ ...main('bad'), encrypted: true }]), 'same name twice': zip([main('bad'), { name: 'references/A', data: '1' }, { name: 'references/a', data: '2' }]),
    'no SKILL.md': zip([{ name: 'README.md', data: 'x' }]), 'two skills': zip([{ name: 'a/SKILL.md', data: 'x' }, { name: 'b/SKILL.md', data: 'x' }]), 'not a ZIP': Buffer.from('hello'),
  };
  for (const [name, archive] of Object.entries(bad)) {
    const { status, body } = await upload(archive);
    assert.deepEqual([status, body.status, body.skillVersion], [201, 'rejected', null], `${name}: ${JSON.stringify(body)}`);
    assert.ok(body.errorReport.length > 0, name);
  }
  assert.equal(await db.skillVersion.count(), before);
});

test('an upload that is too big, empty, or from somebody else', async () => {
  assert.equal((await upload(Buffer.alloc(5_300_000))).status, 413);
  assert.equal((await upload(Buffer.from('x'), admin, 'text/plain')).status, 400);
  assert.equal((await upload(zip([main('x')]), consumer)).status, 403);
});

// Git tree -------------------------------------------------------------------
const blob = (path: string, more: Partial<TreeEntry> = {}): TreeEntry => ({ path, mode: '100644', type: 'blob', sha: 'x', size: 10, ...more });

test('files are chosen by folder, and the license of the repository fills in with a notice', () => {
  const tree = [blob('LICENSE.txt'), blob('skills/a/SKILL.md'), blob('skills/a/x.py'), blob('skills/ab/SKILL.md'), blob('skills/ab/LICENSE')];
  const a = selectFiles(tree, 'skills/a');
  assert.deepEqual([a.files.map((file) => file.path), a.notices.length], [['SKILL.md', 'x.py', 'LICENSE'], 1]);
  assert.deepEqual(selectFiles(tree, 'skills/ab').notices, []);
  const without = selectFiles([blob('a/SKILL.md')], 'a');
  assert.deepEqual([without.files.length, without.notices.length], [1, 1]);
});

test('symlinks, submodules and oversized files are refused before any download', () => {
  for (const extra of [blob('a/x', { mode: '120000' }), blob('a/x', { type: 'commit', mode: '160000' }), blob('a/x', { size: 600_000 })]) assert.throws(() => selectFiles([blob('a/SKILL.md'), extra], 'a'));
  assert.throws(() => selectFiles([blob('a/SKILL.md'), ...Array.from({ length: 150 }, (_, i) => blob(`a/${i}`))], 'a'));
  assert.throws(() => selectFiles([blob('a/README.md')], 'a'));
  // A license that is a symlink is not followed.
  assert.equal(selectFiles([blob('a/SKILL.md'), blob('LICENSE', { mode: '120000' })], 'a').files.length, 1);
});

test('only plain addresses of GitHub repositories are used', () => {
  assert.deepEqual(parseRepository('https://github.com/anthropics/skills'), { owner: 'anthropics', name: 'skills' });
  for (const url of ['https://github.com/a', 'https://github.com/a/..', 'https://github.com/a/b/c', 'https://github.com.evil.invalid/a/b', 'https://github.com/a/b?x=1', 'https://gitlab.com/a/b']) assert.equal(parseRepository(url), null, url);
  // The id that `git hash-object` gives to the text "hello\n".
  assert.equal(blobId(Buffer.from('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

// github.com -----------------------------------------------------------------
const github = (path: string, ref: string) => ({ adapter: 'github', sourceId: anthropic.id, ref, path, domain: 'design-ux' });

test('a real skill: discovered, pinned to its commit, reviewed and published', async () => {
  assert.match(commitSha, /^[0-9a-f]{40}$/);
  assert.ok(skills.some((skill: any) => skill.path === 'skills/brand-guidelines'));
  const job = await admin.post('/imports', github('skills/brand-guidelines', commitSha));
  assert.deepEqual([job.status, job.resolvedCommitSha, job.skillVersion.lifecycleState], ['completed', commitSha, 'quarantined'], JSON.stringify(job.errorReport));
  const v = `/skill-versions/${job.skillVersion.id}`;
  await admin.post(`${v}/submit`);
  await license.post(`${v}/license-review`, { ...licenseOk, evidencePath: 'LICENSE.txt' });
  const { review } = await security.get(`/skills/${job.skillVersion.skill.id}/versions/0.1.0`);
  const findingNotes = review.inspection.findings.map((finding: any) => ({ id: finding.id, note: 'Đã đọc trong ngữ cảnh.' }));
  await security.post(`${v}/security-review`, { ...securityOk, findingNotes });
  await publisher.refused(422, 'GATES_NOT_PASSED', 'POST', `${v}/publish`, reason);
  await evaluator.post(`${v}/evaluations`, evaluationOk);
  await domain.post(`${v}/approve`, reason);
  await publisher.post(`${v}/publish`, reason);
  const seen = await consumer.get(`/skills/${job.skillVersion.skill.id}/versions/0.1.0`);
  assert.deepEqual([seen.sourceCommitSha, seen.metadataJson.source.commitSha], [commitSha, commitSha]);
  const again = await admin.post('/imports', github('skills/brand-guidelines', 'main'));
  assert.deepEqual([again.status, again.skillVersion], ['rejected', null]);
});

test('real packages that must stay out: binary files, a missing path, a missing branch', async () => {
  const fonts = await admin.post('/imports', github('skills/web-artifacts-builder', commitSha));
  assert.deepEqual([fonts.status, fonts.resolvedCommitSha], ['rejected', commitSha]);
  assert.match(fonts.errorReport[0], /nhị phân.*tar\.gz/);
  assert.match((await admin.post('/imports', github('skills/khong-co', commitSha))).errorReport[0], /SKILL\.md/);
  await admin.refused(422, 'SOURCE_REFUSED', 'GET', `/imports/discover?adapter=github&sourceId=${anthropic.id}&ref=nhanh-khong-ton-tai`);
});

test('a commit that only a fork has is refused, although GitHub serves it under the same address', async () => {
  const pulls = (await (await fetch('https://api.github.com/repos/anthropics/skills/pulls?state=open&per_page=20', { headers: { 'User-Agent': 'tic-skills-library' } })).json()) as any[];
  const fork = pulls.find((pull) => pull.head.repo && pull.head.repo.full_name !== 'anthropics/skills');
  assert.ok(fork, 'an open pull request from a fork');
  assert.match((await admin.refused(422, 'SOURCE_REFUSED', 'GET', `/imports/discover?adapter=github&sourceId=${anthropic.id}&ref=${fork.head.sha}`)).message, /fork/);
});
