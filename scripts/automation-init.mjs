// Writes the encryption keys of n8n into .env once. Existing values are never replaced.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const file = new URL('../.env', import.meta.url);
const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
const known = parseEnv(text);
const lines = [];
for (const name of ['N8N_ENCRYPTION_KEY', 'N8N_PREVIEW_ENCRYPTION_KEY']) if (!known[name]) lines.push(`${name}=${randomBytes(32).toString('hex')}`);
if (!known.AUTOMATION_TIMEZONE) lines.push('AUTOMATION_TIMEZONE=Asia/Ho_Chi_Minh');
if (lines.length) writeFileSync(file, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${lines.join('\n')}\n`);
console.log(lines.length ? 'Đã tạo khoá mã hoá cho n8n trong .env. Hãy sao lưu file này cùng volume của n8n.' : '.env đã có đủ khoá, không thay đổi gì.');
