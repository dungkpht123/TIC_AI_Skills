import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, Headers, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn } from 'class-validator';
import type { Request } from 'express';
import { Allow } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { Id, PageQuery, RefId, slice, Text } from '../../common/dto.ts';
import { fail, found, rule } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { audit } from '../../db/audit.ts';
import { type Db, PrismaService } from '../../db/prisma.service.ts';
import type { Prisma, SkillSource } from '../../generated/prisma/client.ts';
import { checkDomain } from '../catalog.controller.ts';
import { describeFiles, packageDigest, readFrontmatter, SLUG, unsafePackage } from '../skills/content.ts';
import { skillSearchText } from '../skills/skills.controller.ts';
import { addVersion, buildMetadata, highestVersion, syncCurrentVersion } from '../skills/versions.ts';
import { type FetchedPackage, ImportRejected, type SourceAdapter } from './adapter.ts';
import { GithubSourceAdapter } from './github.adapter.ts';
import { MockSourceAdapter } from './mock.adapter.ts';
import { readZip } from './zip.ts';

type AdapterName = 'github' | 'mock';
/** Synthetic packages have no place next to real ones in production. */
const adapterNames: AdapterName[] = config.isProduction ? ['github'] : ['github', 'mock'];

class DiscoverQuery {
  @IsIn(adapterNames) adapter: AdapterName;
  @RefId('nguồn') sourceId: string;
  @Text('nhánh, tag hoặc commit', 200) ref: string;
}
class ImportDto extends DiscoverQuery {
  @Text('đường dẫn trong nguồn', 300) path: string;
  @Text('lĩnh vực', 100) domain: string;
}
class ZipQuery {
  @RefId('nguồn') sourceId: string;
  @Text('lĩnh vực', 100) domain: string;
  @Text('tên file', 200) fileName: string;
}
interface Quarantined { errors: string[]; versionId?: string; digest?: string }
interface Origin { adapter: AdapterName | 'zip'; ref: string; path: string; domain: string }
const shown = {
  source: { select: { id: true, name: true, canonicalUrl: true } }, submittedBy: { select: { id: true, fullName: true } },
  skillVersion: { select: { id: true, version: true, lifecycleState: true, skill: { select: { id: true, slug: true } } } },
} satisfies Prisma.ImportJobInclude;

@Controller('imports')
export class ImportsController {
  private readonly adapters: Record<AdapterName, SourceAdapter>;
  constructor(private readonly db: PrismaService, github: GithubSourceAdapter, mock: MockSourceAdapter) {
    this.adapters = { github, mock };
  }

  @Get('options') @Allow('import.read')
  options() {
    return { adapters: adapterNames };
  }

  /** Lists what a source offers. Nothing is stored. */
  @Get('discover') @Allow('import.create') @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async discover(@Query() { adapter, sourceId, ref }: DiscoverQuery) {
    const { canonicalUrl } = await this.usableSource(sourceId);
    try {
      return await this.adapters[adapter].discover({ canonicalUrl, ref });
    } catch (error) {
      if (error instanceof ImportRejected) rule(error.reasons[0]!, 'SOURCE_REFUSED');
      throw error;
    }
  }

  @Get() @Allow('import.read')
  async list(@Query() query: PageQuery) {
    const [total, data] = await Promise.all([this.db.importJob.count(), this.db.importJob.findMany({ ...slice(query), orderBy: { id: 'desc' }, include: shown })]);
    return { total, data };
  }

  @Get(':id') @Allow('import.read')
  async get(@Id() id: string) {
    return found(await this.db.importJob.findUnique({ where: { id }, include: shown }));
  }

  private async usableSource(id: string): Promise<SkillSource> {
    const source = found(await this.db.skillSource.findUnique({ where: { id } }));
    if (!source.enabled || source.verificationStatus === 'blocked') rule('Nguồn này đang bị tắt hoặc bị chặn.', 'SOURCE_BLOCKED');
    if (source.sourceType === 'internal') rule('Skill nội bộ được gửi qua biểu mẫu soạn skill, không qua import.');
    return source;
  }

  @Post() @Allow('import.create') @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(@Body() { sourceId, ...origin }: ImportDto, @Headers('idempotency-key') key?: string) {
    return this.run(sourceId, origin, key, ({ canonicalUrl }) => this.adapters[origin.adapter].fetch({ canonicalUrl, ref: origin.ref, path: origin.path }));
  }

  /** The archive is the request body. It cannot prove which commit it came from, so it stays unpublishable. */
  @Post('zip') @Allow('import.create') @Throttle({ default: { limit: 20, ttl: 60_000 } })
  createFromZip(@Query() { sourceId, domain, fileName }: ZipQuery, @Req() request: Request, @Headers('idempotency-key') key?: string) {
    const archive: unknown = request.body;
    if (!Buffer.isBuffer(archive) || archive.length === 0) return fail(400, 'INVALID_INPUT', 'Vui lòng chọn một file ZIP.');
    return this.run(sourceId, { adapter: 'zip', ref: 'zip', path: fileName, domain }, key, async () => ({ commitSha: null, ...(await readZip(archive)) }));
  }

  /** Repeating a request with the same Idempotency-Key returns the first job instead of importing twice. */
  private async run(sourceId: string, origin: Origin, key: string = randomUUID(), read: (source: SkillSource) => Promise<FetchedPackage>) {
    if (!/^[\w-]{8,100}$/.test(key)) fail(400, 'INVALID_INPUT', 'Idempotency-Key không hợp lệ.');
    const { id: userId } = currentUser();
    const previous = await this.db.importJob.findUnique({ where: { submittedById_idempotencyKey: { submittedById: userId, idempotencyKey: key } }, include: shown });
    if (previous) return previous;
    checkDomain(origin.domain);
    const source = await this.usableSource(sourceId);

    let fetched: FetchedPackage = { commitSha: null, files: [], notices: [] };
    let refusal: string[] = [];
    try {
      fetched = await read(source);
    } catch (error) {
      if (!(error instanceof ImportRejected)) throw error;
      refusal = error.reasons;
      fetched.commitSha = error.commitSha;
    }

    return this.db.$transaction(async (tx) => {
      const { adapter, ref, path } = origin;
      const { commitSha, files, notices } = fetched;
      const job = await tx.importJob.create({
        data: { sourceId, submittedById: userId, idempotencyKey: key, adapter, requestedRef: ref, sourcePath: path, status: 'rejected', resolvedCommitSha: commitSha, notices },
      });
      const outcome: Quarantined = refusal.length ? { errors: refusal } : await this.quarantine(tx, source, origin, fetched);
      const { errors, versionId = null, digest = null } = outcome;
      await audit(tx, versionId ? 'import.quarantined' : 'import.rejected', 'import_job', job.id, { sourceId, adapter, path, commitSha, digest, versionId });
      return tx.importJob.update({
        where: { id: job.id }, include: shown,
        data: { status: versionId ? 'completed' : 'rejected', errorReport: errors, skillVersionId: versionId, packageDigest: digest, fileCount: files.length, completedAt: new Date() },
      });
    }, { timeout: 20_000 });
  }

  private async quarantine(tx: Db, source: SkillSource, origin: Origin, { files, commitSha }: FetchedPackage): Promise<Quarantined> {
    const errors = unsafePackage(files, 'imported');
    if (errors.length) return { errors };
    const digest = packageDigest(describeFiles(files));

    const { data } = readFrontmatter(files);
    const folder = (origin.path === '.' ? source.repository ?? '' : origin.path.split('/').at(-1)!).toLowerCase().replace(/\.zip$/, '');
    const slug = typeof data?.name === 'string' && SLUG.test(data.name) && data.name.length <= 64 ? data.name : folder;
    if (!SLUG.test(slug) || slug.length > 64) return { errors: ['Không xác định được mã skill từ gói này.'], digest };
    const description = typeof data?.description === 'string' ? data.description.slice(0, 1024) : '';

    let skill = await tx.skill.findUnique({ where: { slug }, include: { source: true } });
    // Another origin must not slip a new version into a skill people already trust.
    if (skill && skill.sourceId !== source.id) return { errors: [`Mã skill "${slug}" đã thuộc về một nguồn khác.`], digest };
    // The same content counts as new once when it arrives with a commit for the first time: only then can it be published.
    if (skill && (await tx.skillVersion.findFirst({ where: { skillId: skill.id, canonicalDigest: digest, ...(commitSha && { sourceCommitSha: { not: null } }) } }))) return { errors: ['Nội dung này đã được import trước đó.'], digest };
    if (!skill) {
      const values = { slug, displayName: slug, description, domain: origin.domain, tags: [], risk: 'high' as const };
      skill = await tx.skill.create({ data: { ...values, sourceType: source.sourceType, sourceId: source.id, searchText: skillSearchText(values) }, include: { source: true } });
    }
    const highest = await highestVersion(tx, skill.id);
    const [major, minor, patch] = (highest ?? '0.1.0').split('.').map(Number);
    const version = highest ? `${major}.${minor}.${patch! + 1}` : '0.1.0';
    const created = await addVersion(tx, skill, { version, changelog: `Import từ ${source.canonicalUrl}`, sourceCommitSha: commitSha, sourcePath: origin.path }, files);
    await tx.skillVersion.update({ where: { id: created.id }, data: { lifecycleState: 'quarantined', metadataJson: buildMetadata({ ...created, skill }) } });
    await syncCurrentVersion(tx, skill.id);
    return { errors: [], versionId: created.id, digest };
  }
}
