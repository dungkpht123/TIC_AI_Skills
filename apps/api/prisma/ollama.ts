// Explicit local setup only. Normal seed and restart never enable a provider or change an assignment.
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../src/config.ts';
import { PrismaClient } from '../src/generated/prisma/client.ts';

const identifier = 'qwen2.5:1.5b';
const url = new URL(config.databaseUrl);
if (process.env.NODE_ENV !== 'development' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
  throw new Error('Chỉ thiết lập Ollama tự động cho cơ sở dữ liệu phát triển trên máy này.');
}
const response = await fetch(config.ollamaUrl + '/api/tags', { redirect: 'error', signal: AbortSignal.timeout(10_000) });
if (!response.ok) throw new Error('Không đọc được danh sách model của Ollama.');
const { models } = await response.json() as { models: { name: string; remote_host?: string; remote_model?: string }[] };
const local = models.find((item) => item.name === identifier);
if (!local || local.remote_host || local.remote_model) throw new Error('Không tìm thấy ' + identifier + ' chạy cục bộ. Kiểm tra OLLAMA_URL.');

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: config.databaseUrl }) });
try {
  const assigned = await db.$transaction(async (tx) => {
    const provider = await tx.aiProvider.findUnique({ where: { slug: 'ollama' }, include: { models: true } });
    if (provider?.hosting !== 'local') throw new Error('Chưa có nguồn Ollama nội bộ. Chạy pnpm dev để khởi tạo dữ liệu.');
    const correlationId = randomUUID();
    const record = (action: string, resourceType: string, resourceId: string, metadataRedacted: Record<string, string | boolean>) =>
      tx.auditLog.create({ data: { actorType: 'system', actorRoles: [], action, resourceType, resourceId, metadataRedacted, correlationId } });
    let model = provider.models.find((item) => item.modelIdentifier === identifier);
    if (!model) {
      const available = provider.models.find((item) => item.name === 'Qwen 2.5' && !item.modelIdentifier && item.enabled);
      if (available) {
        model = await tx.aiModel.update({ where: { id: available.id, modelIdentifier: null }, data: { modelIdentifier: identifier } });
        await record('ai_model.updated', 'ai_model', model.id, { modelIdentifier: identifier });
      } else {
        model = await tx.aiModel.create({ data: { providerId: provider.id, name: 'Qwen 2.5 (1.5B)', modelIdentifier: identifier } });
        await record('ai_model.created', 'ai_model', model.id, { providerId: provider.id, name: model.name });
      }
    }
    if (!model.enabled) throw new Error('Model đã bị tắt. Kiểm tra cấu hình trong AI Sources.');
    if (!provider.enabled) {
      await tx.aiProvider.update({ where: { id: provider.id }, data: { enabled: true } });
      await record('ai_provider.updated', 'ai_provider', provider.id, { slug: provider.slug, enabled: true });
    }
    const agents = await tx.aiAgent.updateManyAndReturn({
      where: { slug: { in: ['architect', 'code'] }, primaryModelId: null, fallbackModelId: null },
      data: { primaryModelId: model.id },
    });
    for (const agent of agents) await record('ai_agent.assigned', 'ai_agent', agent.id, { slug: agent.slug, primaryModelId: model.id });
    return agents.map((agent) => agent.name);
  });
  console.log('Ollama đã sẵn sàng với ' + identifier + '. ' + (assigned.length ? 'Đã gán cho ' + assigned.join(', ') + '.' : 'Giữ nguyên phân công Agent.'));
} finally {
  await db.$disconnect();
}
