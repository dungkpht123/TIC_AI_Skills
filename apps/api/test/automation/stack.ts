// The API against the real n8n of the tests, with a proxy in between that can lose an answer.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { N8nClient } from '../../src/modules/automation/n8n.client.ts';
import { type Client, startServer } from '../server.ts';

export const MAIN = 'http://127.0.0.1:5688';
export const PREVIEW = 'http://127.0.0.1:5689';
export const RECEIVER = 'http://127.0.0.1:5690';
const { TEST_N8N_KEY: mainKey, TEST_N8N_PREVIEW_KEY: previewKey } = process.env as Record<string, string>;

export async function startProxy(target: string) {
  /** `lose` passes the next matching request on and throws the answer away. `isDown` passes nothing on. */
  const proxy = { url: '', lose: null as RegExp | null, isDown: false, writes: [] as string[] };
  const server = createServer(async (request, response) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    if (proxy.isDown) return void request.socket.destroy();
    const name = `${request.method} ${request.url}`;
    if (request.method !== 'GET' && request.url!.startsWith('/api/')) proxy.writes.push(name);
    const { host: _, connection: __, 'content-length': ___, 'transfer-encoding': ____, ...headers } = request.headers as Record<string, string>;
    let answer: Response;
    let body: Buffer;
    try {
      answer = await fetch(target + request.url, { method: request.method, headers, body: parts.length ? Buffer.concat(parts) : undefined });
      body = Buffer.from(await answer.arrayBuffer());
    } catch { return void request.socket.destroy(); }
    if (proxy.lose?.test(name)) { proxy.lose = null; return void request.socket.destroy(); }
    response.writeHead(answer.status, { 'Content-Type': answer.headers.get('content-type') ?? 'text/plain' });
    response.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  proxy.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  after(() => { server.closeAllConnections(); server.close(); });
  return proxy;
}

export async function startStack(name: string, env: Record<string, string> = {}) {
  const proxy = await startProxy(MAIN);
  const server = await startServer(`n8n_${name}`, { AUTOMATION_ENABLED: 'true', AUTOMATION_SYNC_SECONDS: '2', N8N_BASE_URL: proxy.url, N8N_API_KEY: mainKey!, N8N_PREVIEW_BASE_URL: PREVIEW, N8N_PREVIEW_API_KEY: previewKey!, ...env });
  const [author, manager] = await Promise.all([server.person('tacgia', ['skill_author']), server.person('quantri', ['agent_admin'])]);
  const main = new N8nClient({ url: MAIN, apiKey: mainKey! }, 'n8n');
  const preview = new N8nClient({ url: PREVIEW, apiKey: previewKey! }, 'n8n-preview');

  const until = async <T>(what: string, look: () => Promise<T | null | undefined | false>, seconds = 30): Promise<T> => {
    // A long wait asks less often: the API allows 600 requests a minute.
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(seconds > 60 ? 1_000 : 150)) {
      const value = await look();
      if (value) return value;
    }
    throw new Error(`Waited too long: ${what}`);
  };
  const detail = (id: string, who: Client = manager) => who.get(`/automation/workflows/${id}`);
  const create = async (template: string, who: Client = manager) => (await who.post('/automation/workflows', { requestKey: crypto.randomUUID(), template })).id as string;
  const edit = async (id: string, change: (plan: any) => void, who: Client = manager) => {
    const [latest] = (await detail(id, who)).revisions;
    const plan = structuredClone(latest.plan);
    change(plan);
    return (await who.post(`/automation/workflows/${id}/revisions`, { baseRevisionId: latest.id, plan })).revisionId as string;
  };
  const tryOut = async (id: string, who: Client = manager) => {
    const [latest] = (await detail(id, who)).revisions;
    const { id: testId } = await who.post(`/automation/revisions/${latest.id}/tests`);
    const result = await until('the test', async () => { const test = await who.get(`/automation/tests/${testId}`); return test.status !== 'running' && test; });
    return { ...result, revisionId: latest.id as string };
  };
  const settled = (operationId: string, who: Client = manager) => until('the operation', async () => { const operation = await who.get(`/automation/operations/${operationId}`); return ['done', 'failed'].includes(operation.status) && operation; }, 60);
  const approve = async (test: { id: string; revisionId: string }, who: Client = manager) => settled((await who.post(`/automation/revisions/${test.revisionId}/approve-and-enable`, { testId: test.id })).operationId, who);
  const order = async (id: string, kind: 'pause' | 'resume', who: Client = manager) => settled((await who.post(`/automation/workflows/${id}/${kind}`)).operationId, who);
  const call = async (url: string, body: object) => {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  };
  return { ...server, proxy, author, manager, main, preview, until, detail, create, edit, tryOut, approve, order, settled, call };
}
export type Stack = Awaited<ReturnType<typeof startStack>>;

/** The case of the specification: 2 paid orders on 14/06, a cancelled one, and one paid at the first moment of 15/06. */
export const sampleOrders = [
  { id: 1, status: 'paid', amountVnd: 120_000, paidAt: '2026-06-14T09:00:00+07:00' }, { id: 2, status: 'paid', amountVnd: 230_000, paidAt: '2026-06-14T18:30:00+07:00' },
  { id: 3, status: 'cancelled', amountVnd: 500_000, paidAt: null }, { id: 4, status: 'paid', amountVnd: 99_000, paidAt: '2026-06-15T00:00:00+07:00' },
];
export const report = { date: '2026-06-14', count: 2, totalVnd: 350_000, currency: 'VND' };
