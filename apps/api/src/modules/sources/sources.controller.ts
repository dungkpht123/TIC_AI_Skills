import { Body, Controller, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { Allow } from '../../common/access.ts';
import { Id, OneOf, OptionalOneOf, OptionalText, PageQuery, slice, Text } from '../../common/dto.ts';
import { found, rule } from '../../common/errors.ts';
import { searchable } from '../../common/search.ts';
import { audit } from '../../db/audit.ts';
import { PrismaService } from '../../db/prisma.service.ts';
import { type SkillSource, SourceType, TrustClass, VerificationStatus } from '../../generated/prisma/client.ts';

/** A verification older than this is shown as stale, so nothing old looks "currently verified". */
const VERIFICATION_DAYS = 90;

class SourceQuery extends PageQuery {
  @OptionalText(100) search?: string;
  @OptionalOneOf(SourceType) sourceType?: SourceType;
  @OptionalOneOf(TrustClass) trustClass?: TrustClass;
}
class CreateSourceDto {
  @OneOf(SourceType, 'loại nguồn') sourceType: SourceType;
  @Text('tên nguồn', 200) name: string;
  @Text('địa chỉ URL', 500) canonicalUrl: string;
  @OptionalText(100) owner?: string | null;
  @OptionalText(100) repository?: string | null;
  @OptionalText(100) defaultRef?: string | null;
  @OneOf(TrustClass, 'nhóm tin cậy') trustClass: TrustClass;
  @OptionalText(2000) notes?: string | null;
}
class UpdateSourceDto {
  @IsOptional() @OneOf(SourceType, 'loại nguồn') sourceType?: SourceType;
  @IsOptional() @Text('tên nguồn', 200) name?: string;
  @OptionalText(100) defaultRef?: string | null;
  @IsOptional() @OneOf(TrustClass, 'nhóm tin cậy') trustClass?: TrustClass;
  @OptionalText(2000) notes?: string | null;
  @IsOptional() @IsBoolean() enabled?: boolean;
}
class VerifyDto {
  @IsIn(['verified', 'stale', 'blocked'], { message: 'Vui lòng chọn kết quả xác minh.' }) status: VerificationStatus;
}

/** One spelling for one repository, so it cannot be registered twice. */
function canonicalize(value: string): string {
  const url = URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.')) {
    return rule('URL phải là địa chỉ https công khai, không chứa tài khoản hay cổng.', 'INVALID_URL');
  }
  url.hash = '';
  if (url.hostname === 'github.com') url.pathname = url.pathname.replace(/\/+$/, '').replace(/\.git$/, '');
  return url.href.replace(/\/+$/, '');
}

function present({ searchText: _, ...source }: SkillSource) {
  const isOld = source.lastVerifiedAt && Date.now() - source.lastVerifiedAt.getTime() > VERIFICATION_DAYS * 86_400_000;
  return { ...source, verificationStatus: source.verificationStatus === 'verified' && isOld ? VerificationStatus.stale : source.verificationStatus };
}
const searchText = (source: Pick<SkillSource, 'name' | 'canonicalUrl' | 'notes'>) => searchable(source.name, source.canonicalUrl, source.notes);

@Controller('sources')
export class SourcesController {
  constructor(private readonly db: PrismaService) {}

  @Get() @Allow('source.read')
  async list(@Query() query: SourceQuery) {
    const where = {
      sourceType: query.sourceType ?? undefined, trustClass: query.trustClass ?? undefined,
      searchText: query.search ? { contains: searchable(query.search) } : undefined,
    };
    const [total, rows] = await Promise.all([this.db.skillSource.count({ where }), this.db.skillSource.findMany({ where, ...slice(query), orderBy: { name: 'asc' } })]);
    return { total, data: rows.map(present) };
  }

  @Get(':id') @Allow('source.read')
  async get(@Id() id: string) {
    return present(found(await this.db.skillSource.findUnique({ where: { id } })));
  }

  @Post() @Allow('source.manage')
  create(@Body() dto: CreateSourceDto) {
    const data = { ...dto, notes: dto.notes ?? null, canonicalUrl: canonicalize(dto.canonicalUrl) };
    return this.db.$transaction(async (tx) => {
      const source = await tx.skillSource.create({ data: { ...data, searchText: searchText(data) } });
      await audit(tx, 'source.created', 'source', source.id, { canonicalUrl: source.canonicalUrl, trustClass: source.trustClass });
      return present(source);
    });
  }

  @Patch(':id') @Allow('source.manage')
  update(@Id() id: string, @Body() dto: UpdateSourceDto) {
    return this.db.$transaction(async (tx) => {
      const before = found(await tx.skillSource.findUnique({ where: { id } }));
      const source = await tx.skillSource.update({ where: { id }, data: { ...dto, searchText: searchText({ ...before, ...dto } as SkillSource) } });
      await audit(tx, 'source.updated', 'source', id, { fields: Object.keys(dto), trustClassBefore: before.trustClass, trustClassAfter: source.trustClass, enabled: source.enabled });
      return present(source);
    });
  }

  /** Records what a person checked. The system does not contact the source in phase 1. */
  @Post(':id/verify') @Allow('source.manage') @HttpCode(200)
  verify(@Id() id: string, @Body() { status }: VerifyDto) {
    return this.db.$transaction(async (tx) => {
      const before = found(await tx.skillSource.findUnique({ where: { id } }));
      const source = await tx.skillSource.update({ where: { id }, data: { verificationStatus: status, ...(status === 'verified' && { lastVerifiedAt: new Date() }) } });
      await audit(tx, 'source.verified', 'source', id, { before: before.verificationStatus, after: status, method: 'manual' });
      return present(source);
    });
  }
}
