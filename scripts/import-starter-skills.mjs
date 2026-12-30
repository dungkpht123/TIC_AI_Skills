// Imports a small set of skills into quarantine through the API, like the import page does. It never runs or approves one.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

const API = process.env.TIC_API ?? 'http://127.0.0.1:3200/api/v1';
const ANTHROPIC = 'https://github.com/anthropics/skills';
const OPENAI = 'https://github.com/openai/skills';
const OWASP = 'https://github.com/OWASP/secure-agent-playbook';
/** Each one has a license that allows reuse, holds text only, and passed the checks for format when it was chosen (30/12/2026). */
const skills = [
  [ANTHROPIC, 'skills/frontend-design', 'design-ux'],
  [ANTHROPIC, 'skills/xlsx', 'data-analytics'],
  [ANTHROPIC, 'skills/webapp-testing', 'testing-qa'],
  [ANTHROPIC, 'skills/mcp-builder', 'ai-agent'],
  [ANTHROPIC, 'skills/skill-creator', 'ai-agent'],
  [ANTHROPIC, 'skills/internal-comms', 'business'],
  [OPENAI, 'skills/.curated/cli-creator', 'development'],
  [OPENAI, 'skills/.curated/define-goal', 'business'],
  [OPENAI, 'skills/.curated/security-threat-model', 'security'],
  [OPENAI, 'skills/.curated/security-best-practices', 'security'],
  [OWASP, 'plugins/code-security-skills/skills/api-security-review', 'security'],
  [OWASP, 'plugins/code-security-skills/skills/iac-security-review', 'devops'],
];

let cookie = '';
async function call(method, path, body, headers = {}) {
  const response = await fetch(API + path, { method, headers: { ...(body && { 'Content-Type': 'application/json' }), Cookie: cookie, ...headers }, body: body && JSON.stringify(body) });
  cookie = response.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new Error(answer?.message ?? `HTTP ${response.status}`);
  return answer;
}
function ask(question, isHidden = false) {
  const output = new Writable({ write: (chunk, _, done) => { if (!isHidden) process.stdout.write(chunk); done(); } });
  const line = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
  if (isHidden) process.stdout.write(question);
  return new Promise((resolve) => line.question(isHidden ? '' : question, (answer) => { line.close(); if (isHidden) process.stdout.write('\n'); resolve(answer); }));
}

const username = process.env.TIC_USER ?? ((await ask('Tài khoản (cần vai trò Library Admin) [admin]: ')) || 'admin');
const password = process.env.TIC_PASSWORD ?? (await ask('Mật khẩu: ', true));
let failed = 0;
try {
  const { roles } = await call('POST', '/auth/login', { username, password });
  if (!roles.includes('library_admin')) throw new Error(`Tài khoản ${username} không có vai trò Library Admin nên không import được. Hãy dùng tài khoản admin.`);
  const { data } = await call('GET', '/sources?pageSize=100');
  for (const [url, path, domain] of skills) {
    const name = path.split('/').at(-1);
    try {
      const source = data.find((item) => item.canonicalUrl === url);
      if (!source) throw new Error(`Chưa có nguồn ${url}`);
      // The same key every time: running this again shows the first result and imports nothing twice.
      const job = await call('POST', '/imports', { adapter: 'github', sourceId: source.id, ref: 'main', path, domain }, { 'Idempotency-Key': `starter-1-${name}` });
      if (job.status !== 'completed') throw new Error(job.errorReport.join(' '));
      console.log(`OK    ${name}  ${job.fileCount} file, commit ${job.resolvedCommitSha.slice(0, 7)}, ${job.skillVersion.lifecycleState}${job.notices.length ? `\n      ${job.notices.join(' ')}` : ''}`);
    } catch (error) {
      failed += 1;
      console.log(`LỖI   ${name}  ${error.message}`);
    }
  }
  console.log(`\n${skills.length - failed}/${skills.length} skill đã được import. Script không duyệt hay phát hành skill nào.`);
} catch (error) {
  failed += 1;
  console.error(error.message);
} finally {
  await call('POST', '/auth/logout').catch(() => {});
}
process.exitCode = failed ? 1 : 0;
