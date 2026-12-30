import { setTimeout as sleep } from 'node:timers/promises';
import type { N8nWorkflow } from './compiler.ts';

/** `unknown` means that a request was sent and its result is not known, so it must not simply be sent again. */
type Problem = 'offline' | 'unknown' | 'unauthorized' | 'missing' | 'busy' | 'rejected';
export class N8nError extends Error {
  readonly problem: Problem;
  constructor(problem: Problem, message: string) { super(message); this.problem = problem; }
}

export interface RemoteWorkflow extends N8nWorkflow { id: string; versionId: string; activeVersionId: string | null; isArchived: boolean; triggerCount: number; createdAt: string; activeVersion: Pick<N8nWorkflow, 'nodes' | 'connections'> | null }
export interface RemoteExecution { id: string; status: string; startedAt: string | null; stoppedAt: string | null; data?: { resultData?: { lastNodeExecuted?: string } } }
interface Page<T> { data: T[]; nextCursor: string | null }

/** The public API of one n8n 2.49.9. The address and the key come from the configuration only. */
export class N8nClient {
  private readonly url: string;
  private readonly apiKey: string;
  private readonly label: string;
  constructor({ url, apiKey }: { url: string; apiKey: string }, label: string) { this.url = url; this.apiKey = apiKey; this.label = label; }

  async isHealthy(): Promise<boolean> {
    try { return (await fetch(`${this.url}/healthz`, { redirect: 'error', signal: AbortSignal.timeout(5000) })).ok; } catch { return false; }
  }
  get(id: string) { return this.call<RemoteWorkflow>('GET', `/workflows/${id}`); }
  create(workflow: N8nWorkflow) { return this.call<RemoteWorkflow>('POST', '/workflows', workflow); }
  /** On a published workflow this also publishes: n8n 2.49.9 does both in one step. */
  update(id: string, workflow: N8nWorkflow) { return this.call<RemoteWorkflow>('PUT', `/workflows/${id}`, workflow); }
  publish(id: string, versionId: string) { return this.call<RemoteWorkflow>('POST', `/workflows/${id}/publish`, { versionId }); }
  unpublish(id: string) { return this.call<RemoteWorkflow>('POST', `/workflows/${id}/unpublish`); }
  async remove(id: string) {
    try { await this.unpublish(id); } catch (error) { if (!(error instanceof N8nError) || !['missing', 'busy', 'rejected'].includes(error.problem)) throw error; }
    // n8n answers before the triggers are gone, and refuses to delete until they are.
    for (let tries = 0; ; tries++) {
      try { return void await this.call('DELETE', `/workflows/${id}`).catch(ignoreMissing); } catch (error) {
        if (!(error instanceof N8nError) || error.problem !== 'busy' || tries >= 40) throw error;
        await sleep(250);
      }
    }
  }
  /** Every workflow whose name contains the text. The filter of n8n is not relied on. */
  async find(text: string): Promise<RemoteWorkflow[]> {
    const found: RemoteWorkflow[] = [];
    for (let cursor: string | null = ''; cursor !== null;) {
      const page: Page<RemoteWorkflow> = await this.call('GET', `/workflows?limit=100&excludePinnedData=true${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
      found.push(...page.data.filter((workflow) => workflow.name.includes(text) && !workflow.isArchived));
      cursor = page.nextCursor;
    }
    return found.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  }
  executions(workflowId: string, cursor: string | null = null, limit = 50) {
    return this.call<Page<RemoteExecution>>('GET', `/executions?workflowId=${encodeURIComponent(workflowId)}&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
  }
  execution(id: string) { return this.call<RemoteExecution>('GET', `/executions/${id}?includeData=true`); }
  async credentials(): Promise<{ id: string; name: string; type: string }[]> {
    return (await this.call<Page<{ id: string; name: string; type: string }>>('GET', '/credentials?limit=250')).data.map(({ id, name, type }) => ({ id, name, type }));
  }
  createHeaderCredential(name: string, header: string, value: string) { return this.call<{ id: string }>('POST', '/credentials', { name, type: 'httpHeaderAuth', data: { name: header, value } }); }
  async removeCredential(id: string) { await this.call('DELETE', `/credentials/${id}`).catch(ignoreMissing); }

  /** Asks with the wrong method: n8n says whether it knows the address, and nothing runs. */
  async isRegistered(path: string): Promise<boolean> {
    try {
      const response = await fetch(`${this.url}/webhook/${path}`, { redirect: 'error', signal: AbortSignal.timeout(5000) });
      const text = await response.text();
      // A wrong "gone" while n8n starts would look like a finished pause.
      if (!text.includes('registered')) throw new Error('No answer about webhooks');
      return text.includes('not registered for GET requests');
    } catch { throw new N8nError('offline', `Không kết nối được ${this.label}.`); }
  }
  async waitForWebhook(path: string, wanted: boolean): Promise<boolean> {
    for (let tries = 0; tries < 60; tries++) {
      if (await this.isRegistered(path) === wanted) return true;
      await sleep(200);
    }
    return false;
  }
  webhookUrl(path: string) { return `${this.url}/webhook/${path}`; }
  async callWebhook(path: string, headers: Record<string, string>, body: object): Promise<{ status: number; body: unknown }> {
    let response: Response;
    let text: string;
    try {
      response = await fetch(this.webhookUrl(path), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(35_000), headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      text = await response.text();
    } catch { throw new N8nError('offline', `${this.label} không trả lời kịp.`); }
    try { return { status: response.status, body: JSON.parse(text) }; } catch { return { status: response.status, body: null }; }
  }

  private async call<T>(method: string, path: string, body?: object): Promise<T> {
    if (!this.apiKey) throw new N8nError('unauthorized', `Chưa có API key của ${this.label}.`);
    let response: Response;
    let text: string;
    try {
      response = await fetch(`${this.url}/api/v1${path}`, {
        method, redirect: 'error', signal: AbortSignal.timeout(15_000), headers: { 'X-N8N-API-KEY': this.apiKey, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body),
      });
      text = await response.text();
    } catch (error) {
      const isRefused = (error as { cause?: { code?: string } }).cause?.code === 'ECONNREFUSED';
      throw new N8nError(isRefused || method === 'GET' ? 'offline' : 'unknown', `Không kết nối được ${this.label}.`);
    }
    // While it starts, n8n first answers everything with status 200 and this sentence, then with a 404 page. Neither says anything about a workflow.
    if (text.startsWith('n8n is starting up') || (response.status === 404 && !text.startsWith('{'))) throw new N8nError('offline', `${this.label} đang khởi động. Vui lòng đợi một chút.`);
    if (response.ok) {
      try { return (text ? JSON.parse(text) : null) as T; } catch { throw new N8nError(method === 'GET' ? 'offline' : 'unknown', `${this.label} trả lời không đọc được.`); }
    }
    // The answer can quote parameters, so it is not repeated.
    if (response.status === 401 || response.status === 403) throw new N8nError('unauthorized', `API key của ${this.label} sai, hết hạn hoặc thiếu quyền.`);
    if (response.status === 404) throw new N8nError('missing', `${this.label} không có mục này.`);
    if (response.status === 409) throw new N8nError('busy', `${this.label} đang bận với quy trình này.`);
    if (response.status >= 500 && method !== 'GET') throw new N8nError('unknown', `${this.label} gặp lỗi (${response.status}).`);
    if (response.status >= 500) throw new N8nError('offline', `${this.label} gặp lỗi (${response.status}).`);
    throw new N8nError('rejected', `${this.label} từ chối yêu cầu (${response.status}).`);
  }
}
function ignoreMissing(error: unknown) { if (!(error instanceof N8nError) || error.problem !== 'missing') throw error; }
