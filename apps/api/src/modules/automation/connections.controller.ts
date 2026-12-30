import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsBoolean, IsObject, IsOptional, Matches } from 'class-validator';
import { Allow, can, permissions } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { Id, OneOf, Text } from '../../common/dto.ts';
import { found, rule } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { audit } from '../../db/audit.ts';
import { type Db, PrismaService } from '../../db/prisma.service.ts';
import { AutomationConnectionKind, type Prisma } from '../../generated/prisma/client.ts';
import { N8N_VERSION } from './compiler.ts';
import { credentialTypes, readConfig } from './connections.ts';
import { Instances } from './instances.ts';
import { N8nError } from './n8n.client.ts';
import { TesterService } from './tester.service.ts';

class ConnectionDto {
  @Matches(/^[a-z][a-z0-9_-]{0,49}$/, { message: 'Vui lòng nhập bí danh gồm chữ thường không dấu, số, dấu gạch.' }) alias: string;
  @OneOf(AutomationConnectionKind, 'loại kết nối') kind: AutomationConnectionKind;
  @Text('tên kết nối', 100) label: string;
  @IsObject() config: Record<string, unknown>;
  @Text('thông tin xác thực trong n8n', 100) credentialId: string;
  @IsArray() @ArrayMaxSize(200) @RefIds() sharedWith: string[];
}
class UpdateConnectionDto {
  @Text('tên kết nối', 100) label: string;
  @IsObject() config: Record<string, unknown>;
  @Text('thông tin xác thực trong n8n', 100) credentialId: string;
  @IsArray() @ArrayMaxSize(200) @RefIds() sharedWith: string[];
  @IsOptional() @IsBoolean() enabled?: boolean;
}
function RefIds() { return Matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, { each: true, message: 'Vui lòng chọn người được dùng kết nối.' }); }

/** Setup: the state of both n8n and the register of connections. Secrets stay in n8n; keys are never sent to the browser. */
@Controller('automation')
export class ConnectionsController {
  constructor(private readonly db: PrismaService, private readonly n8n: Instances, private readonly tester: TesterService) {}

  @Get('status') @Allow('automation.use')
  async status() {
    const [main, preview] = await Promise.all([this.n8n.state(this.n8n.main), this.n8n.state(this.n8n.preview)]);
    return { isEnabled: config.automation.enabled, timezone: config.automation.timezone, n8nVersion: N8N_VERSION, main, preview };
  }
  @Post('status/check') @Allow('automation.publish') @HttpCode(200)
  check() {
    return this.tester.checkSetup();
  }

  /** People who can use a connection or approve a workflow. */
  @Get('people') @Allow('automation.use')
  async people() {
    const users = await this.db.user.findMany({ where: { isActive: true, roles: { hasSome: permissions['automation.use'] } }, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, roles: true } });
    return users.map(({ id, fullName, roles }) => ({ id, fullName, canPublish: can({ roles }, 'automation.publish') }));
  }

  /** Names to choose from. Only the person who made a connection sees its settings. */
  @Get('connections') @Allow('automation.use')
  async list() {
    const { id } = currentUser();
    const rows = await this.db.automationConnection.findMany({ where: { OR: [{ createdById: id }, { sharedWith: { has: id } }] }, orderBy: { alias: 'asc' } });
    return rows.map(({ createdById, config: settings, credentialId, sharedWith, ...row }) => ({ ...row, isMine: createdById === id, ...(createdById === id && { config: settings, credentialId, sharedWith }) }));
  }

  @Get('credentials') @Allow('automation.publish')
  async credentials() {
    const wanted = Object.entries(credentialTypes);
    return (await this.fromN8n()).flatMap(({ id, name, type }) => wanted.filter(([, value]) => value === type).map(([kind]) => ({ id, name, kind })));
  }

  @Post('connections') @Allow('automation.publish')
  async create(@Body() { alias, kind, ...dto }: ConnectionDto) {
    const data = await this.read(kind, dto);
    return this.db.$transaction(async (tx) => {
      const connection = await tx.automationConnection.create({ data: { ...data, alias, kind, createdById: currentUser().id } });
      await audit(tx, 'automation_connection.created', 'automation_connection', connection.id, { alias, kind });
      return { id: connection.id };
    });
  }

  /** Every change here makes earlier tests of the workflows that use it void. Workflows that already run keep what was approved. */
  @Patch('connections/:id') @Allow('automation.publish')
  async update(@Id() id: string, @Body() { enabled, ...dto }: UpdateConnectionDto) {
    const { kind, alias } = found(await this.db.automationConnection.findFirst({ where: { id, createdById: currentUser().id } }));
    const data = await this.read(kind, dto);
    await this.db.$transaction(async (tx) => {
      await tx.automationConnection.update({ where: { id }, data: { ...data, enabled } });
      await audit(tx, 'automation_connection.updated', 'automation_connection', id, { alias, fields: Object.keys(dto), ...(enabled !== undefined && { enabled }) });
    });
    return { id };
  }

  private async read(kind: AutomationConnectionKind, { label, config: settings, credentialId, sharedWith }: { label: string; config: Record<string, unknown>; credentialId: string; sharedWith: string[] }) {
    const settled = readConfig(kind, settings);
    if ('error' in settled) return rule(settled.error);
    // The id comes from the browser, so it has to be one that n8n lists with the right type.
    if (!(await this.fromN8n()).some((item) => item.id === credentialId && item.type === credentialTypes[kind])) rule('n8n không có thông tin xác thực này hoặc sai loại. Hãy tạo trong n8n rồi chọn lại.', 'CREDENTIAL_UNKNOWN');
    const people = [...new Set(sharedWith)];
    await this.requirePeople(this.db, people);
    return { label, config: settled.config as unknown as Prisma.InputJsonObject, credentialId, sharedWith: people };
  }
  private async requirePeople(db: Db, ids: string[]) {
    if (await db.user.count({ where: { id: { in: ids }, isActive: true, roles: { hasSome: permissions['automation.use'] } } }) !== ids.length) rule('Có người không được dùng Automation Studio.');
  }
  private async fromN8n() {
    this.n8n.requireEnabled();
    try { return await this.n8n.main.credentials(); } catch (error) {
      if (error instanceof N8nError) return rule(error.message, 'N8N_UNAVAILABLE');
      throw error;
    }
  }
}
