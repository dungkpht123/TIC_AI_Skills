// Runs the tests that need a real n8n on containers of their own, with fresh volumes. The n8n of the developer is never touched.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApiKey } from './n8n-account.ts';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const compose = ['compose', '-p', 'tic-n8n-test', '-f', 'docker-compose.yml', '-f', 'apps/api/test/automation/compose.yml', '--profile', 'automation'];
const env = {
  ...process.env, N8N_PORT: '5688', N8N_PREVIEW_PORT: '5689', AUTOMATION_TIMEZONE: 'Asia/Ho_Chi_Minh',
  N8N_ENCRYPTION_KEY: randomBytes(32).toString('hex'), N8N_PREVIEW_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
};
const docker = (...args: string[]) => execFileSync('docker', [...compose, ...args], { cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'] });
const services = ['n8n', 'n8n-preview', 'receiver'];
// `--keep` leaves the containers there, to look at them after a test has failed.
const keep = process.argv.includes('--keep');
const only = process.argv.slice(2).filter((item) => !item.startsWith('--'));
let failed = false;
try {
  docker('down', '-v', '--remove-orphans');
  docker('up', '-d', '--wait', ...services);
  const [main, preview] = await Promise.all([createApiKey('http://127.0.0.1:5688'), createApiKey('http://127.0.0.1:5689')]);
  const run = (file: string) => new Promise<void>((resolve) => {
    const isBrowser = file === 'browser';
    const child = spawn(process.execPath, isBrowser ? ['node_modules/@playwright/test/cli.js', 'test'] : ['--test', `test/automation/${file}.test.ts`], { cwd: isBrowser ? '../web' : '.', env: { ...process.env, TEST_N8N_KEY: main, TEST_N8N_PREVIEW_KEY: preview }, stdio: ['ignore', 'pipe', 'inherit'] });
    let output = '';
    child.stdout.on('data', (part: Buffer) => { output += part.toString(); });
    child.on('close', (code) => { console.log(output); failed ||= code !== 0; resolve(); });
  });
  const wanted = (files: string[]) => files.filter((file) => !only.length || only.includes(file));
  await Promise.all(wanted(['webhook', 'faults', 'schedule', 'code', 'browser']).map(run));
  // Restarts the containers, so it cannot share them.
  for (const file of wanted(['restart'])) await run(file);
} finally {
  if (!keep) docker('down', '-v', '--remove-orphans');
}
process.exitCode = failed ? 1 : 0;
