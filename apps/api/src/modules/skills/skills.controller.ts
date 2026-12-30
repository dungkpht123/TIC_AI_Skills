import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsIn, IsString, IsOptional, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Allow, can } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { Id, OneOf, OptionalOneOf, OptionalRefId, OptionalText, PageQuery, slice, Text } from '../../common/dto.ts';
import { fail, found, rule } from '../../common/errors.ts';
import { searchable } from '../../common/search.ts';
import { audit } from '../../db/audit.ts';
import { PrismaService } from '../../db/prisma.service.ts';
import { LicenseStatus, LifecycleState, type Prisma, Risk, SecurityStatus, type Skill, SourceType, Visibility } from '../../generated/prisma/client.ts';
import { checkDomain } from '../catalog.controller.ts';
import { type PackageFile, SLUG, unsafePackage, validateSkill } from './content.ts';
import { gatesOf } from './gates.ts';
import { addVersion, type FullVersion, needHigherVersion, visibleSkills, visibleVersions, withReviews, kindOf } from './versions.ts';

const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

class SkillQuery extends PageQuery {
  @OptionalText(100) search?: string;
  @OptionalText(100) domain?: string;
  @OptionalText(50) tag?: string;
  @OptionalOneOf(SourceType) sourceType?: SourceType;
  @OptionalRefId() sourceId?: string;
  @OptionalRefId() teamId?: string;
  @OptionalOneOf(Risk) risk?: Risk;
  @OptionalOneOf(LifecycleState) lifecycleState?: LifecycleState;
  @OptionalOneOf(LicenseStatus) licenseStatus?: LicenseStatus;
  @OptionalOneOf(SecurityStatus) securityStatus?: SecurityStatus;
}
class FileDto implements PackageFile {
  @IsString() @MinLength(1) @MaxLength(300) path: string;
  // Not trimmed or normalized: the digest covers exactly what the author sent.
  @IsString() content: string;
}
export class ContentDto {
  @OptionalText(5000) changelog?: string | null;
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => FileDto) files: FileDto[];
}
class NewVersionDto extends ContentDto {
  @Matches(VERSION, { message: 'Vui lòng nhập version dạng MAJOR.MINOR.PATCH, ví dụ 1.0.0.' }) version: string;
}
const TagList = () => (target: object, key: string) => {
  for (const decorate of [IsArray(), ArrayMaxSize(20), ArrayUnique(), Matches(/^[\p{L}\p{N}][\p{L}\p{N} ._+-]{0,39}$/u, { each: true, message: 'Vui lòng nhập nhãn chỉ gồm chữ, số, dấu cách và . _ + -' })]) decorate(target, key);
};
class CreateSkillDto extends NewVersionDto {
  @Matches(SLUG, { message: 'Vui lòng nhập mã skill dạng kebab-case chữ thường, ví dụ api-design-review.' }) @MaxLength(64) slug: string;
  @Text('tên hiển thị', 200) @MinLength(2) displayName: string;
  @Text('mô tả', 1024) @MinLength(10, { message: 'Vui lòng nhập mô tả ít nhất 10 ký tự.' }) description: string;
  @Text('lĩnh vực', 100) domain: string;
  @TagList() tags: string[];
  @OneOf(Risk, 'mức rủi ro') risk: Risk;
  @OneOf(Visibility, 'phạm vi hiển thị') visibility: Visibility;
}
class UpdateSkillDto {
  @IsOptional() @Text('tên hiển thị', 200) @MinLength(2) displayName?: string;
  @IsOptional() @Text('mô tả', 1024) @MinLength(10, { message: 'Vui lòng nhập mô tả ít nhất 10 ký tự.' }) description?: string;
  @IsOptional() @OneOf(Risk, 'mức rủi ro') risk?: Risk;
  @IsOptional() @Text('lĩnh vực', 100) domain?: string;
  @IsOptional() @TagList() tags?: string[];
  @IsOptional() @IsIn(Object.values(Visibility)) visibility?: Visibility;
  @OptionalRefId() ownerTeamId?: string | null;
}

export const refuseUnsafe = (files: PackageFile[]) => {
  const errors = unsafePackage(files);
  if (errors.length) rule(errors[0]!, 'UNSAFE_PACKAGE', { errors });
};
export const skillSearchText = (skill: Pick<Skill, 'slug' | 'displayName' | 'description' | 'tags'>) => searchable(skill.slug, skill.displayName, skill.description, ...skill.tags);

const listed = {
  id: true, slug: true, displayName: true, description: true, domain: true, tags: true, risk: true, sourceType: true, visibility: true, updatedAt: true,
  source: { select: { id: true, name: true, canonicalUrl: true } }, ownerTeam: { select: { id: true, name: true } },
  currentVersion: { select: { id: true, version: true, lifecycleState: true, licenseStatus: true, securityStatus: true, sourceCommitSha: true } },
} satisfies Prisma.SkillSelect;

/** Findings and reviewers' reasons are for the people who take part in the review. */
function presentVersion(version: FullVersion) {
  const user = currentUser();
  const { skill, files, licenseReviews, securityReviews, evaluations, approvals, inspectionJson, ...rest } = version;
  const isInvolved = can(user, 'review.read') || version.createdById === user.id;
  return {
    ...rest, files, gates: gatesOf(version),
    review: isInvolved ? {
      inspection: inspectionJson, licenseReviews, securityReviews, evaluations, approvals,
      validation: validateSkill(skill.slug, files.map((file) => ({ path: file.relativePath, content: file.content })), kindOf(skill)),
    } : null,
  };
}

@Controller('skills')
export class SkillsController {
  constructor(private readonly db: PrismaService) {}

  @Get() @Allow('skill.read')
  async list(@Query() query: SkillQuery) {
    const where: Prisma.SkillWhereInput = {
      AND: [visibleSkills(), {
        searchText: query.search ? { contains: searchable(query.search) } : undefined,
        domain: query.domain ?? undefined, tags: query.tag ? { has: query.tag } : undefined, risk: query.risk ?? undefined,
        sourceType: query.sourceType ?? undefined, sourceId: query.sourceId ?? undefined, ownerTeamId: query.teamId ?? undefined,
        currentVersion: { lifecycleState: query.lifecycleState ?? undefined, licenseStatus: query.licenseStatus ?? undefined, securityStatus: query.securityStatus ?? undefined },
      }],
    };
    const [total, data] = await Promise.all([this.db.skill.count({ where }), this.db.skill.findMany({ where, ...slice(query), orderBy: [{ displayName: 'asc' }, { id: 'asc' }], select: listed })]);
    return { total, data };
  }

  @Get(':id') @Allow('skill.read')
  async get(@Id() id: string) {
    return found(await this.db.skill.findFirst({ where: { AND: [{ id }, visibleSkills()] }, select: listed }));
  }

  @Get(':id/versions') @Allow('skill.read')
  async versions(@Id() id: string) {
    await this.get(id);
    const versions = await this.db.skillVersion.findMany({
      where: { AND: [{ skillId: id }, visibleVersions()] }, orderBy: { id: 'desc' },
      select: { id: true, version: true, lifecycleState: true, changelog: true, canonicalDigest: true, createdAt: true, publishedAt: true, createdBy: { select: { id: true, fullName: true } } },
    });
    return versions;
  }

  @Get(':id/versions/:version') @Allow('skill.read')
  async version(@Id() id: string, @Param('version') version: string) {
    await this.get(id);
    return presentVersion(found(await this.db.skillVersion.findFirst({ where: { AND: [{ skillId: id, version }, visibleVersions()] }, include: withReviews })));
  }

  @Post() @Allow('skill.author')
  create(@Body() { version, changelog, files, ...dto }: CreateSkillDto) {
    const user = currentUser();
    checkDomain(dto.domain);
    refuseUnsafe(files);
    if (dto.visibility === 'team' && !user.teamId) rule('Bạn chưa thuộc nhóm nào nên không thể giới hạn skill trong nhóm.');
    return this.db.$transaction(async (tx) => {
      const skill = await tx.skill.create({ data: { ...dto, sourceType: 'internal', ownerTeamId: user.teamId, searchText: skillSearchText(dto) } });
      const created = await addVersion(tx, skill, { version, changelog: changelog ?? '' }, files);
      await audit(tx, 'skill.created', 'skill', skill.id, { slug: skill.slug, version, digest: created.canonicalDigest });
      return { id: skill.id, versionId: created.id, version };
    });
  }

  @Patch(':id') @Allow('skill.read')
  update(@Id() id: string, @Body() dto: UpdateSkillDto) {
    const user = currentUser();
    if (dto.domain) checkDomain(dto.domain);
    return this.db.$transaction(async (tx) => {
      const skill = found(await tx.skill.findFirst({ where: { AND: [{ id }, visibleSkills()] }, include: { versions: { select: { createdById: true, lifecycleState: true } } } }));
      const isManager = can(user, 'skill.manage');
      const isAuthor = can(user, 'skill.author') && skill.versions.some((version) => version.createdById === user.id);
      if (!isManager && !isAuthor) fail(403, 'FORBIDDEN', 'Chỉ tác giả hoặc Library Admin được sửa thông tin skill.');
      // Reviewers judged this text, so it stays as it was while any version is in review or in use.
      const isFrozen = skill.versions.some((version) => version.lifecycleState !== 'draft' && version.lifecycleState !== 'rejected' && version.lifecycleState !== 'revoked');
      if (isFrozen && (dto.displayName ?? dto.description ?? dto.risk) !== undefined) fail(409, 'CONTENT_FROZEN', 'Tên, mô tả và mức rủi ro đã được gửi duyệt nên không sửa được.');
      if (isFrozen && !isManager) fail(403, 'FORBIDDEN', 'Skill đã gửi duyệt. Chỉ Library Admin được sửa phân loại.');
      if (dto.ownerTeamId !== undefined && !isManager) fail(403, 'FORBIDDEN', 'Chỉ Library Admin được đổi nhóm sở hữu.');
      const next = { ...skill, ...dto };
      if (next.visibility === 'team' && !next.ownerTeamId) rule('Skill chưa có nhóm sở hữu nên không thể giới hạn trong nhóm.');
      await tx.skill.update({ where: { id }, data: { ...dto, searchText: skillSearchText(next) } });
      await audit(tx, 'skill.updated', 'skill', id, { fields: Object.keys(dto) });
      return tx.skill.findUnique({ where: { id }, select: listed });
    });
  }

  @Post(':id/versions') @Allow('skill.author')
  addVersion(@Id() id: string, @Body() { version, changelog, files }: NewVersionDto) {
    const user = currentUser();
    refuseUnsafe(files);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM skills WHERE id = ${id}::uuid FOR UPDATE`;
      const skill = found(await tx.skill.findFirst({ where: { AND: [{ id }, visibleSkills()] }, include: { versions: { select: { createdById: true } } } }));
      if (skill.sourceType !== 'internal') rule('Skill từ bên ngoài chỉ có version mới qua Import Center.');
      if (!skill.versions.some((row) => row.createdById === user.id) && (!skill.ownerTeamId || skill.ownerTeamId !== user.teamId)) fail(403, 'FORBIDDEN', 'Chỉ tác giả hoặc thành viên nhóm sở hữu được tạo version mới.');
      await needHigherVersion(tx, id, version);
      const created = await addVersion(tx, skill, { version, changelog: changelog ?? '' }, files);
      await audit(tx, 'skill_version.created', 'skill_version', created.id, { skillId: id, version, digest: created.canonicalDigest });
      return { id, versionId: created.id, version };
    });
  }
}
