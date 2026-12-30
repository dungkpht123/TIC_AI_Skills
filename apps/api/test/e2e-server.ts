// The real API on a fresh database of its own, for the browser tests in apps/web/e2e.
import { execFileSync } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.ts';
import { templates } from '../src/modules/automation/plan.ts';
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
// With automatic approval: a question, then the work. The last answer takes a while, so the page can be seen at work.
model.turns.push(
  { tools: [{ name: 'ask_owner', input: { question: 'Trang giới thiệu dùng màu chủ đạo nào?' } }] }, {},
  { tools: [{ name: 'read_skill', input: { slug: 'api-design-review' } }, { name: 'read_file', input: { path: 'index.html' } }] },
  { tools: [{ name: 'write_file', input: { path: 'index.html', content: '<h1>Giới thiệu</h1>\n<link rel="stylesheet" href="mau.css">\n' } }, { name: 'write_file', input: { path: 'mau.css', content: 'h1 { color: green; }\n' } }] },
  { text: 'Đã làm trang giới thiệu màu xanh.', get after() { return new Promise((resolve) => setTimeout(resolve, 3000)); } },
);
// The two requests of the Automation test.
const daily = templates['daily-sales'];
const plans = [
  { tools: [{ name: 'propose_plan', input: daily }] }, { text: 'Đã lập kế hoạch báo cáo hằng ngày. Bạn cần chọn nguồn đơn hàng và nhóm Telegram.' },
  { tools: [{ name: 'propose_plan', input: { ...daily, trigger: { kind: 'daily', time: '08:30' } } }] }, { text: 'Đã đổi giờ chạy thành 08:30.' },
];
// With a real n8n: a code job whose first attempt fails its test.
const job = [
  { tools: [{ name: 'write_file', input: { path: 'gia.js', content: 'export const giamGia = (gia, phanTram) => gia * phanTram;\n' } }] }, { text: 'Đã viết hàm giảm giá.' },
  { tools: [{ name: 'write_file', input: { path: 'gia.js', content: 'export const giamGia = (gia, phanTram) => gia * (1 - phanTram / 100);\n' } }] }, { text: 'Đã sửa công thức theo kết quả test.' },
];
if (process.env.TEST_N8N_KEY) model.turns.splice(0, Infinity, ...job); else model.turns.push(...plans);

const server = '127.0.0.1:5440';
const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://tic_skills:tic_skills@${server}/tic_skills` }) });
await owner.$executeRawUnsafe('DROP DATABASE IF EXISTS tic_skills_e2e WITH (FORCE)');
await owner.$executeRawUnsafe('CREATE DATABASE tic_skills_e2e');
await owner.$disconnect();
// Fixed on purpose, so apps/api/.env can never point these tests at another database.
Object.assign(process.env, {
  ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'khoa-cho-test', OLLAMA_URL: model.url,
  SOLO_ADMIN: 'false', AUTOMATION_ENABLED: 'false', N8N_BASE_URL: 'http://127.0.0.1:9', N8N_API_KEY: '', N8N_PREVIEW_BASE_URL: 'http://127.0.0.1:10', N8N_PREVIEW_API_KEY: '', AUTOMATION_TIMEZONE: 'Asia/Ho_Chi_Minh',
  NODE_ENV: 'development', PORT: '3210', OWNER_USERNAME: 'owner', OWNER_PASSWORD: 'Tam-Thoi-2026!', DEMO_PASSWORD: 'Kiem-Dinh-2026!',
  DATABASE_URL: `postgresql://tic_skills_app:tic_skills_app@${server}/tic_skills_e2e`, MIGRATE_DATABASE_URL: `postgresql://tic_skills:tic_skills@${server}/tic_skills_e2e`,
});
// Set by test/automation/run.ts only: the browser goes the whole way on the n8n of the tests.
const { TEST_N8N_KEY, TEST_N8N_PREVIEW_KEY } = process.env;
if (TEST_N8N_KEY) Object.assign(process.env, { AUTOMATION_ENABLED: 'true', AUTOMATION_SYNC_SECONDS: '2', N8N_BASE_URL: 'http://127.0.0.1:5688', N8N_API_KEY: TEST_N8N_KEY, N8N_PREVIEW_BASE_URL: 'http://127.0.0.1:5689', N8N_PREVIEW_API_KEY: TEST_N8N_PREVIEW_KEY });
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATE_DATABASE_URL }) });
await db.$executeRawUnsafe('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tic_skills_app');
await db.$disconnect();
for (const args of [['node_modules/prisma/build/index.js', 'migrate', 'deploy'], ['prisma/seed.ts'], ['prisma/demo.ts']]) execFileSync(process.execPath, args, { stdio: 'inherit' });
await import('../dist-test/main.js' as string);
