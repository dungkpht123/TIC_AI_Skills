// Makes the first account and an API key of a throw-away n8n, as a person does in the browser. Only tests do this.
const SCOPES = ['workflow:create', 'workflow:read', 'workflow:list', 'workflow:update', 'workflow:delete', 'workflow:activate', 'workflow:deactivate', 'execution:read', 'execution:list', 'credential:create', 'credential:list', 'credential:delete'];

export async function createApiKey(base: string): Promise<string> {
  // Healthy does not mean ready: for a while every page only says that n8n is starting.
  while (!(await (await fetch(`${base}/rest/settings`)).text()).startsWith('{')) await new Promise((resolve) => setTimeout(resolve, 300));
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'browser-id': 'tic-test' };
  const call = async (path: string, body: object) => {
    const response = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`${path} answered ${response.status}: ${(await response.text()).slice(0, 500)}`);
    const cookie = response.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');
    if (cookie) headers.Cookie = cookie;
    return ((await response.json()) as { data: any }).data;
  };
  const account = { email: 'kiem-thu@example.com', password: 'Kiem-Dinh-2026' };
  await call('/rest/owner/setup', { ...account, firstName: 'Kiểm', lastName: 'Thử' }).catch(() => call('/rest/login', { emailOrLdapLoginId: account.email, password: account.password }));
  const key = await call('/rest/api-keys', { label: `tic-${Date.now()}`, expiresAt: null, scopes: SCOPES });
  return key.rawApiKey;
}
