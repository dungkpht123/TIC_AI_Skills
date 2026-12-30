import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { IsBoolean, IsOptional, Matches } from 'class-validator';
import { Allow } from '../../common/access.ts';
import { Id, OneOf, OptionalRefId, OptionalText, Text } from '../../common/dto.ts';
import { found, rule } from '../../common/errors.ts';
import { audit } from '../../db/audit.ts';
import { type Db, PrismaService } from '../../db/prisma.service.ts';
import { AiHosting } from '../../generated/prisma/client.ts';
import { AiError } from './model-adapter.ts';
import { ModelsService } from './models.service.ts';

class ProviderDto {
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'Vui lòng nhập mã nguồn AI dạng kebab-case chữ thường.' }) slug: string;
  @Text('tên nguồn AI', 100) name: string;
  @Text('nhà cung cấp', 100) vendor: string;
  @Text('mô tả', 500) description: string;
  @OneOf(AiHosting, 'nơi vận hành') hosting: AiHosting;
}
class ToggleDto {
  @IsBoolean() enabled: boolean;
}
class ModelDto {
  @Text('tên model', 100) name: string;
  @OptionalText(200) modelIdentifier?: string | null;
}
class UpdateModelDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @OptionalText(200) modelIdentifier?: string | null;
}
class AssignDto {
  @OptionalRefId() primaryModelId?: string | null;
  @OptionalRefId() fallbackModelId?: string | null;
}

const model = { select: { id: true, name: true, modelIdentifier: true, enabled: true, provider: { select: { slug: true, name: true, enabled: true, hosting: true } } } } as const;
const providerShown = { models: { orderBy: { id: 'asc' }, select: { id: true, name: true, modelIdentifier: true, enabled: true } } } as const;

/** A register of allowed models. It stores no keys. */
@Controller('ai')
export class AiController {
  constructor(private readonly db: PrismaService, private readonly models: ModelsService) {}

  @Get('providers') @Allow('ai.read')
  providers() {
    return this.db.aiProvider.findMany({ orderBy: { id: 'asc' }, include: providerShown });
  }

  @Get('agents') @Allow('ai.read')
  agents() {
    return this.db.aiAgent.findMany({ orderBy: { slug: 'asc' }, include: { primaryModel: model, fallbackModel: model } });
  }

  @Post('providers') @Allow('ai.manage')
  create(@Body() dto: ProviderDto) {
    return this.db.$transaction(async (tx) => {
      const provider = await tx.aiProvider.create({ data: dto, include: providerShown });
      await audit(tx, 'ai_provider.created', 'ai_provider', provider.id, { slug: dto.slug });
      return provider;
    });
  }

  @Patch('providers/:id') @Allow('ai.manage')
  toggle(@Id() id: string, @Body() { enabled }: ToggleDto) {
    return this.db.$transaction(async (tx) => {
      found(await tx.aiProvider.findUnique({ where: { id } }));
      const provider = await tx.aiProvider.update({ where: { id }, data: { enabled }, include: providerShown });
      await audit(tx, 'ai_provider.updated', 'ai_provider', id, { slug: provider.slug, enabled });
      return provider;
    });
  }

  @Post('providers/:id/models') @Allow('ai.manage')
  addModel(@Id() id: string, @Body() dto: ModelDto) {
    return this.db.$transaction(async (tx) => {
      found(await tx.aiProvider.findUnique({ where: { id } }));
      const created = await tx.aiModel.create({ data: { ...dto, providerId: id } });
      await audit(tx, 'ai_model.created', 'ai_model', created.id, { providerId: id, name: dto.name });
      return created;
    });
  }

  @Patch('models/:id') @Allow('ai.manage')
  updateModel(@Id() id: string, @Body() dto: UpdateModelDto) {
    return this.db.$transaction(async (tx) => {
      found(await tx.aiModel.findUnique({ where: { id } }));
      const updated = await tx.aiModel.update({ where: { id }, data: dto });
      await audit(tx, 'ai_model.updated', 'ai_model', id, { fields: Object.keys(dto), enabled: updated.enabled });
      return updated;
    });
  }

  /** Asks the vendor whether the model can be used. Sends no content and costs nothing. */
  @Post('models/:id/check') @Allow('ai.manage') @HttpCode(200)
  async check(@Id() id: string) {
    const { adapter, identifier } = this.models.adapterFor(found(await this.db.aiModel.findUnique({ where: { id }, include: { provider: true } })));
    try { await adapter.check(identifier); } catch (error) {
      if (error instanceof AiError) rule(error.message, error.code);
      throw error;
    }
    return { ok: true };
  }

  @Patch('agents/:id') @Allow('ai.manage')
  assign(@Id() id: string, @Body() dto: AssignDto) {
    return this.db.$transaction(async (tx) => {
      const before = found(await tx.aiAgent.findUnique({ where: { id } }));
      const next = { ...before, ...dto };
      if (next.fallbackModelId && !next.primaryModelId) rule('Vui lòng chọn model chính trước khi chọn model dự phòng.');
      if (next.fallbackModelId && next.fallbackModelId === next.primaryModelId) rule('Model dự phòng phải khác model chính.');
      for (const modelId of [dto.primaryModelId, dto.fallbackModelId]) if (modelId) await this.needUsable(tx, modelId);
      const agent = await tx.aiAgent.update({ where: { id }, data: dto, include: { primaryModel: model, fallbackModel: model } });
      await audit(tx, 'ai_agent.assigned', 'ai_agent', id, { slug: agent.slug, primaryModelId: agent.primaryModelId, fallbackModelId: agent.fallbackModelId });
      return agent;
    });
  }

  private async needUsable(tx: Db, modelId: string) {
    const row = await tx.aiModel.findUnique({ where: { id: modelId }, include: { provider: true } });
    if (!row?.enabled || !row.provider.enabled) rule('Model này đang tắt. Hãy bật nguồn AI và model trước khi phân công.', 'MODEL_DISABLED');
  }
}
