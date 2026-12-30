import { Controller, Get, Query } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDate, IsOptional } from 'class-validator';
import { Allow } from '../common/access.ts';
import { OptionalText, PageQuery, slice } from '../common/dto.ts';
import { PrismaService } from '../db/prisma.service.ts';

const toDate = ({ value }: { value: unknown }) => (typeof value === 'string' && value ? new Date(value) : undefined);
class AuditQuery extends PageQuery {
  @OptionalText(100) action?: string;
  @OptionalText(100) actor?: string;
  @OptionalText(100) resourceId?: string;
  @Transform(toDate) @IsOptional() @IsDate() from?: Date;
  @Transform(toDate) @IsOptional() @IsDate() to?: Date;
}

@Controller('audit-logs')
export class AuditController {
  constructor(private readonly db: PrismaService) {}

  @Get() @Allow('audit.read')
  async list(@Query() query: AuditQuery) {
    const where = {
      action: query.action ? { startsWith: query.action } : undefined,
      actor: query.actor ? { username: { contains: query.actor.toLowerCase() } } : undefined,
      resourceId: query.resourceId ?? undefined,
      createdAt: { gte: query.from, lt: query.to },
    };
    const [total, data] = await Promise.all([
      this.db.auditLog.count({ where }),
      this.db.auditLog.findMany({ where, ...slice(query), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { actor: { select: { username: true, fullName: true } } } }),
    ]);
    return { total, data };
  }
}
