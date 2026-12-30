// The real API on a fresh database of its own, for the browser tests in apps/web/e2e.
import { execFileSync } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { startModelServer } from './model-server.ts';

// The one request of the Studio test. No test reaches a paid model.
const model = await startModelServer();
model.turns.push(
  { tools: [{ name: 'read_file', input: { path: 'src/trang-chu.html' } }] },
  { tools: [
    { name: 'edit_file', input: { path: 'src/trang-chu.html', old_text: '<h1>Kho</h1>', new_text: '<h1>Kho hàng</h1>\n<input type="search">' } },
    { name: 'write_file', input: { path: 'src/kieu/tim-kiem.css', content: 'input { width: 100%; }\n' } },
    { name: 'write_file', input: { path: 'thua.txt', content: 'thừa\n' } },
    { name: 'edit_file', input: { path: 'ghi-chu.md', old_text: 'cũ', new_text: 'mới' } },
  ] },
  { text: 'Đã thêm ô tìm kiếm vào trang chủ.' },
);

const server = '127.0.0.1:5440';
const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://tic_skills:tic_skills@${server}/tic_skills` }) });
await owner.$executeRawUnsafe('DROP DATABASE IF EXISTS tic_skills_e2e WITH (FORCE)');
await owner.$executeRawUnsafe('CREATE DATABASE tic_skills_e2e');
await owner.$disconnect();
// Fixed on purpose, so apps/api/.env can never point these tests at another database.
Object.assign(process.env, {
  ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'khoa-cho-test', OLLAMA_URL: model.url,
  NODE_ENV: 'development', PORT: '3210', OWNER_USERNAME: 'owner', OWNER_PASSWORD: 'Tam-Thoi-2026!', DEMO_PASSWORD: 'Kiem-Dinh-2026!',
  DATABASE_URL: `postgresql://tic_skills_app:tic_skills_app@${server}/tic_skills_e2e`, MIGRATE_DATABASE_URL: `postgresql://tic_skills:tic_skills@${server}/tic_skills_e2e`,
});
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATE_DATABASE_URL }) });
await db.$executeRawUnsafe('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tic_skills_app');
await db.$disconnect();
for (const args of [['node_modules/prisma/build/index.js', 'migrate', 'deploy'], ['prisma/seed.ts'], ['prisma/demo.ts']]) execFileSync(process.execPath, args, { stdio: 'inherit' });
await import('../dist/main.js' as string);
