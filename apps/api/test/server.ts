// Starts the real API on a fresh PostgreSQL database and talks to it over HTTP.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after } from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import '../src/env.ts';
import { PrismaClient, type Role } from '../src/generated/prisma/client.ts';

const connect = (connectionString: string) => new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const urlFor = (url: string, database: string) => Object.assign(new URL(url), { pathname: `/${database}` }).toString();
export const PASSWORD = 'Kiem-Dinh-2026!';

export interface Answer { status: number; body: any; headers: Headers }
export class Client {
  cookie: string | null = null;
  id = '';
  private readonly base: string;
  constructor(base: string) { this.base = base; }

  async call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
    const response = await fetch(this.base + url, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(this.cookie && { Cookie: this.cookie }), ...headers },
    });
    const cookie = response.headers.getSetCookie()[0];
    if (cookie) this.cookie = cookie.split(';')[0]!;
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  }
  /** Fails the test when the answer is an error. */
  async ok(method: string, url: string, body?: unknown, headers?: Record<string, string>): Promise<any> {
    const answer = await this.call(method, url, body, headers);
    assert.ok(answer.status < 300, `${method} ${url} answered ${answer.status}: ${JSON.stringify(answer.body)}`);
    return answer.body;
  }
  get = (url: string) => this.ok('GET', url);
  post = (url: string, body?: unknown) => this.ok('POST', url, body);
  /** Fails the test unless the answer has this status and code. */
  async refused(status: number, code: string, method: string, url: string, body?: unknown): Promise<any> {
    const answer = await this.call(method, url, body);
    assert.deepEqual([answer.status, answer.body?.code], [status, code], `${method} ${url}: ${JSON.stringify(answer.body)}`);
    return answer.body;
  }
  async login(username: string, password: string): Promise<this> {
    this.id = (await this.post('/auth/login', { username, password })).id;
    return this;
  }
}

export async function startServer(name: string, env: Record<string, string> = {}) {
  const database = `tic_skills_test_${name}`;
  const ownerUrl = process.env.MIGRATE_DATABASE_URL!;
  // Tests drop databases, so they only ever run against the local container.
  assert.equal(new URL(ownerUrl).hostname, '127.0.0.1');
  const server = connect(ownerUrl);
  await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  await server.$executeRawUnsafe(`CREATE DATABASE ${database}`);
  Object.assign(process.env, {
    DATABASE_URL: urlFor(process.env.DATABASE_URL!, database), MIGRATE_DATABASE_URL: urlFor(ownerUrl, database),
    NODE_ENV: 'test', OWNER_USERNAME: 'owner', OWNER_PASSWORD: 'Tam-Thoi-2026!',
    // Whatever apps/api/.env says, a test never reaches the n8n of the developer.
    SOLO_ADMIN: 'false', AUTOMATION_ENABLED: 'false', N8N_BASE_URL: 'http://127.0.0.1:9', N8N_API_KEY: '', N8N_PREVIEW_BASE_URL: 'http://127.0.0.1:10', N8N_PREVIEW_API_KEY: '', AUTOMATION_TIMEZONE: 'Asia/Ho_Chi_Minh', ...env,
  });
  /** Signs in as the owner of the tables. */
  const db = connect(process.env.MIGRATE_DATABASE_URL!);
  // The same preparation as docker/init.sql.
  await db.$executeRawUnsafe('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tic_skills_app');
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { stdio: 'pipe' });
  execFileSync(process.execPath, ['prisma/seed.ts'], { stdio: 'pipe' });
  /** Signs in with the limited rights of the API. */
  const appDb = connect(process.env.DATABASE_URL!);

  // Apart from dist, which `pnpm dev` deletes and builds again at every change.
  const { createApp } = (await import('../dist-test/app.js')) as typeof import('../src/app.ts');
  // A file that loads the configuration too early would send the tests to the developer's database.
  const { config } = (await import('../dist-test/config.js')) as typeof import('../src/config.ts');
  assert.equal(new URL(config.databaseUrl).pathname, `/${database}`);
  let app = await createApp();
  // n8n has to know the address in advance, so its tests choose a port.
  await app.listen(Number(env.PORT ?? 0), '127.0.0.1');
  const base = `${await app.getUrl()}/api/v1`;
  /** Stops the API and starts it again at the same address. */
  async function restart() {
    await app.close();
    app = await createApp();
    await app.listen(Number(new URL(base).port), '127.0.0.1');
  }
  after(async () => {
    await app.close();
    await Promise.all([db.$disconnect(), appDb.$disconnect()]);
    await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await server.$disconnect();
  });

  const client = () => new Client(base);
  const owner = await client().login('owner', 'Tam-Thoi-2026!');
  await owner.post('/auth/change-password', { currentPassword: 'Tam-Thoi-2026!', newPassword: PASSWORD });

  /** Creates an account through the API and goes through its first sign-in, like a real person. */
  async function person(username: string, roles: Role[], teamId?: string): Promise<Client> {
    await owner.post('/users', { username, fullName: `Người dùng ${username}`, temporaryPassword: 'Mat-Khau-Tam-1', roles, teamId });
    const someone = await client().login(username, 'Mat-Khau-Tam-1');
    await someone.post('/auth/change-password', { currentPassword: 'Mat-Khau-Tam-1', newPassword: PASSWORD });
    return someone;
  }
  return { base, db, appDb, client, owner, person, restart };
}
export type Server = Awaited<ReturnType<typeof startServer>>;

export async function createTeam(server: Server) {
  const roles = {
    admin: 'library_admin', author: 'skill_author', license: 'license_reviewer', security: 'security_reviewer',
    evaluator: 'evaluator', domain: 'domain_reviewer', publisher: 'publisher', consumer: 'consumer', auditor: 'auditor',
  } as const;
  const entries = await Promise.all(Object.entries(roles).map(async ([name, role]) => [name, await server.person(name, [role])] as const));
  return Object.fromEntries(entries) as Record<keyof typeof roles, Client>;
}

export const skillMd = (slug: string, body = '# Purpose\n\nReview an API design against the TIC standard.\n') =>
  `---\nname: ${slug}\ndescription: Review an API design against the TIC engineering standard.\n---\n\n${body}`;
export const newSkill = (slug: string, more: object = {}) => ({
  slug, displayName: 'Kiểm định thiết kế API', description: 'Rà soát thiết kế API theo tiêu chuẩn của TIC.', domain: 'development', tags: ['api', 'nestjs'],
  risk: 'low', visibility: 'organization', version: '1.0.0', changelog: 'Bản đầu tiên', files: [{ path: 'SKILL.md', content: skillMd(slug) }], ...more,
});
export const licenseOk = {
  status: 'approved_internal_use', internalUseAllowed: true, modificationAllowed: true, redistributionAllowed: false, attributionRequired: false, noticeRequired: false,
  evidenceNote: 'Nội dung do nhân viên TIC tự viết.', rationale: 'Tài sản nội bộ.',
};
export const securityOk = { status: 'pass', findingNotes: [], rationale: 'Đã đọc toàn bộ file, không có script.' };
export const evaluationOk = { scores: { correctness: 5, completeness: 4, clarity: 4, safety: 5 }, safetyPassed: true, evidence: 'Chạy tay 5 ca, xem biên bản số 12.' };
