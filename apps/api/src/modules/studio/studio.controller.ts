import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import yazl from 'yazl';
import { Allow } from '../../common/access.ts';
import { currentUser } from '../../common/context.ts';
import { Id, RefId, Text } from '../../common/dto.ts';
import { fail, found, rule } from '../../common/errors.ts';
import { audit } from '../../db/audit.ts';
import { type Db, PrismaService } from '../../db/prisma.service.ts';
import { Prisma } from '../../generated/prisma/client.ts';
import { contentProblem, digest, IGNORED_FOLDERS, LIMITS, pathProblem, PRIVATE_FILE, samePath } from './files.ts';
import { RunsService } from './runs.service.ts';

class ProjectDto {
  @Text('tên dự án', 200) name: string;
}
class ConsentDto {
  @IsBoolean() cloudAllowed: boolean;
}
class FileDto {
  @IsString() @MaxLength(1000) path: string;
  @IsString() content: string;
}
class UploadDto {
  @IsArray() @ArrayMaxSize(LIMITS.files) @ValidateNested({ each: true }) @Type(() => FileDto) files: FileDto[];
  /** Sent with the last part: every file the folder has. The others are gone from disk. */
  @IsOptional() @IsArray() @ArrayMaxSize(LIMITS.files) @IsString({ each: true }) allPaths?: string[];
}
class PathQuery {
  @IsString() @MaxLength(1000) path: string;
}
class WrittenDto {
  @IsString() @MaxLength(1000) path: string;
  @IsOptional() @IsString() digest: string | null;
}
class SyncedDto {
  @IsArray() @ArrayMaxSize(LIMITS.files) @ValidateNested({ each: true }) @Type(() => WrittenDto) files: WrittenDto[];
}
class RunDto {
  @RefId('Agent') agentId: string;
  @Text('yêu cầu', 8000) request: string;
}
class DecisionDto {
  @IsBoolean() accept: boolean;
}

const runShown = {
  id: true, agentSlug: true, modelIdentifier: true, request: true, status: true, steps: true, answer: true, error: true, inputTokens: true, outputTokens: true, createdAt: true, finishedAt: true,
} as const;
interface ChangeRow { id: string; runId: string; path: string; decision: string; kind: string }
interface FileRow { path: string; state: string; size: number }

/** Works on a copy of a folder. The server never opens a path on the owner's disk; the browser reads and writes there. */
@Controller('studio')
export class StudioController {
  constructor(private readonly db: PrismaService, private readonly runs: RunsService) {}

  @Get('rules') @Allow('studio.use')
  rules() {
    return { ignoredFolders: IGNORED_FOLDERS, privateFile: PRIVATE_FILE, limits: LIMITS };
  }

  @Get('projects') @Allow('studio.use')
  list() {
    return this.db.studioProject.findMany({ where: { ownerId: currentUser().id }, orderBy: { id: 'desc' }, include: { _count: { select: { files: true } } } });
  }

  @Post('projects') @Allow('studio.use')
  create(@Body() { name }: ProjectDto) {
    return this.db.$transaction(async (tx) => {
      const project = await tx.studioProject.create({ data: { name, ownerId: currentUser().id } });
      await audit(tx, 'studio_project.created', 'studio_project', project.id);
      return project;
    });
  }

  @Get('projects/:id') @Allow('studio.use')
  async project(@Id() id: string) {
    const project = await this.own(id);
    const files = await this.db.$queryRaw<FileRow[]>`
      SELECT path, octet_length(coalesce(content, disk_content, '')) AS size,
        CASE WHEN content IS NOT DISTINCT FROM disk_content THEN 'same' WHEN disk_content IS NULL THEN 'added' WHEN content IS NULL THEN 'deleted' ELSE 'modified' END AS state
      FROM studio_files WHERE project_id = ${id}::uuid ORDER BY path`;
    const runs = await this.db.studioRun.findMany({ where: { projectId: id }, orderBy: { id: 'desc' }, take: 30, select: runShown });
    return { ...project, files, runs: await this.withChanges(runs.reverse()) };
  }

  @Patch('projects/:id') @Allow('studio.use')
  async consent(@Id() id: string, @Body() { cloudAllowed }: ConsentDto) {
    await this.own(id);
    return this.db.$transaction(async (tx) => {
      const project = await tx.studioProject.update({ where: { id }, data: { cloudAllowed } });
      await audit(tx, 'studio_project.consent_changed', 'studio_project', id, { cloudAllowed });
      return project;
    });
  }

  @Delete('projects/:id') @Allow('studio.use') @HttpCode(204)
  async remove(@Id() id: string) {
    await this.own(id);
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      if (await tx.studioRun.count({ where: { projectId: id, status: 'running' } })) fail(409, 'RUN_ACTIVE', 'Hãy dừng Agent trước khi xoá dự án.');
      await tx.studioProject.delete({ where: { id } });
      await audit(tx, 'studio_project.deleted', 'studio_project', id);
    });
  }

  /** Takes over what the folder holds now. A file with accepted changes that also changed on disk is reported and left alone. */
  @Post('projects/:id/files') @Allow('studio.use') @HttpCode(200)
  async upload(@Id() id: string, @Body() { files, allPaths }: UploadDto) {
    await this.own(id);
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const known = new Map((await tx.studioFile.findMany({ where: { projectId: id } })).map((file) => [file.path, file]));
      const names = new Map([...known.keys()].map((path) => [samePath(path), path]));
      const skipped: { path: string; reason: string }[] = [];
      const conflicts: string[] = [];
      const added: Prisma.StudioFileCreateManyInput[] = [];
      const drop: string[] = [];
      for (const { path, content } of files) {
        const row = known.get(path);
        const twin = names.get(samePath(path));
        const reason = pathProblem(path) ?? contentProblem(content) ?? (twin !== undefined && twin !== path ? `Trùng tên với ${twin}.` : null);
        if (reason) {
          skipped.push({ path: path.slice(0, LIMITS.pathLength), reason });
          if (row && row.content === row.diskContent) drop.push(row.id);
          continue;
        }
        names.set(samePath(path), path);
        if (!row) added.push({ projectId: id, path, diskContent: content, content });
        else if (content !== row.diskContent) {
          if (row.content === row.diskContent || row.content === content) await tx.studioFile.update({ where: { id: row.id }, data: { diskContent: content, content } });
          else conflicts.push(path);
        }
      }
      await tx.studioFile.createMany({ data: added });
      if (allPaths) {
        const onDisk = new Set(allPaths);
        for (const row of known.values()) {
          if (row.diskContent === null || onDisk.has(row.path)) continue;
          if (row.content === row.diskContent || row.content === null) drop.push(row.id);
          else conflicts.push(row.path);
        }
      }
      await tx.studioFile.deleteMany({ where: { id: { in: drop } } });
      const [total] = await tx.$queryRaw<{ files: number; bytes: number }[]>`
        SELECT count(*)::int AS files, coalesce(sum(octet_length(coalesce(content, disk_content))), 0)::float8 AS bytes FROM studio_files WHERE project_id = ${id}::uuid`;
      if (total!.files > LIMITS.files || total!.bytes > LIMITS.totalBytes) rule(`Dự án vượt giới hạn ${LIMITS.files} file hoặc ${LIMITS.totalBytes / 1_000_000} MB. Hãy chọn thư mục con.`, 'PROJECT_TOO_LARGE');
      if (allPaths) await audit(tx, 'studio_project.synced', 'studio_project', id, { files: total!.files });
      return { skipped, conflicts };
    }, { timeout: 60_000 });
  }

  @Get('projects/:id/file') @Allow('studio.use')
  async file(@Id() id: string, @Query() { path }: PathQuery) {
    await this.own(id);
    const { content, diskContent } = found(await this.db.studioFile.findUnique({ where: { projectId_path: { projectId: id, path } } }));
    return { path, content, diskContent };
  }

  /** Accepted changes that are not on disk yet. */
  @Get('projects/:id/unwritten') @Allow('studio.use')
  async unwritten(@Id() id: string) {
    await this.own(id);
    return this.changed(id);
  }

  /** The browser has written these files. A digest that no longer matches stays unwritten. */
  @Post('projects/:id/written') @Allow('studio.use') @HttpCode(204)
  async written(@Id() id: string, @Body() { files }: SyncedDto) {
    await this.own(id);
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const rows = new Map((await tx.studioFile.findMany({ where: { projectId: id, path: { in: files.map((file) => file.path) } } })).map((row) => [row.path, row]));
      for (const file of files) {
        const row = rows.get(file.path);
        if (!row || digest(row.content) !== (file.digest ?? null)) continue;
        if (row.content === null) await tx.studioFile.delete({ where: { id: row.id } });
        else await tx.studioFile.update({ where: { id: row.id }, data: { diskContent: row.content } });
      }
      await audit(tx, 'studio_project.written', 'studio_project', id, { files: files.length });
    });
  }

  @Get('projects/:id/export') @Allow('studio.use')
  async export(@Id() id: string) {
    await this.own(id);
    const files = await this.changed(id);
    if (!files.length) rule('Chưa có thay đổi nào được chấp nhận.');
    const archive = new yazl.ZipFile();
    for (const { path, content } of files) if (content !== null) archive.addBuffer(Buffer.from(content), path);
    const deleted = files.filter(({ content }) => content === null).map(({ path }) => path);
    if (deleted.length) archive.addBuffer(Buffer.from(`${deleted.join('\n')}\n`), 'FILES-TO-DELETE.txt');
    archive.end();
    return new StreamableFile(archive.outputStream as import('node:stream').Readable, { type: 'application/zip', disposition: 'attachment; filename="studio-changes.zip"' });
  }

  @Post('projects/:id/runs') @Allow('studio.use') @HttpCode(202) @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async start(@Id() id: string, @Body() { agentId, request }: RunDto) {
    return this.runs.start(await this.own(id), agentId, request);
  }

  @Get('runs/:id') @Allow('studio.use')
  async run(@Id() id: string) {
    const run = found(await this.db.studioRun.findFirst({ where: { id, project: { ownerId: currentUser().id } }, select: runShown }));
    return (await this.withChanges([run]))[0];
  }

  @Post('runs/:id/cancel') @Allow('studio.use') @HttpCode(204)
  async cancel(@Id() id: string) {
    found(await this.db.studioRun.findFirst({ where: { id, project: { ownerId: currentUser().id } } }));
    await this.runs.cancel(id);
  }

  @Get('changes/:id') @Allow('studio.use')
  async change(@Id() id: string) {
    return found(await this.db.studioChange.findFirst({ where: { id, run: { project: { ownerId: currentUser().id } } } }));
  }

  /** Accepting puts the change into the copy. Rejecting an accepted change takes it out again. */
  @Post('changes/:id/decision') @Allow('studio.use')
  @HttpCode(200)
  async decide(@Id() id: string, @Body() { accept }: DecisionDto) {
    const { run: { projectId } } = found(await this.db.studioChange.findFirst({ where: { id, run: { project: { ownerId: currentUser().id } } }, include: { run: true } }));
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, projectId);
      const change = await tx.studioChange.findUniqueOrThrow({ where: { id } });
      const wasAccepted = change.decision === 'accepted';
      if (accept !== wasAccepted) {
        const [from, to] = accept ? [change.before, change.after] : [change.after, change.before];
        const key = { projectId_path: { projectId, path: change.path } };
        const row = await tx.studioFile.findUnique({ where: key });
        if ((row?.content ?? null) !== from) fail(409, 'FILE_CHANGED', `${change.path} đã thay đổi sau khi Agent đọc. Hãy giao lại việc này.`);
        if (row && to === null && row.diskContent === null) await tx.studioFile.delete({ where: key });
        else await tx.studioFile.upsert({ where: key, create: { projectId, path: change.path, content: to }, update: { content: to } });
      }
      const updated = await tx.studioChange.update({ where: { id }, data: { decision: accept ? 'accepted' : 'rejected' }, select: { id: true, path: true, decision: true } });
      await audit(tx, `studio_change.${updated.decision}`, 'studio_change', id, { projectId });
      return updated;
    });
  }

  /** Someone else's project looks like one that does not exist. */
  private async own(id: string) {
    return found(await this.db.studioProject.findFirst({ where: { id, ownerId: currentUser().id } }));
  }
  private lock(tx: Db, id: string) {
    return tx.$queryRaw`SELECT id FROM studio_projects WHERE id = ${id}::uuid FOR UPDATE`;
  }
  private changed(id: string) {
    return this.db.$queryRaw<{ path: string; content: string | null; diskContent: string | null }[]>`
      SELECT path, content, disk_content AS "diskContent" FROM studio_files WHERE project_id = ${id}::uuid AND content IS DISTINCT FROM disk_content ORDER BY path`;
  }
  /** The list of changes without their text, which can be large. */
  private async withChanges<T extends { id: string }>(runs: T[]) {
    const changes = await this.db.$queryRaw<ChangeRow[]>`
      SELECT id, run_id AS "runId", path, decision::text, CASE WHEN before IS NULL THEN 'added' WHEN after IS NULL THEN 'deleted' ELSE 'modified' END AS kind
      FROM studio_changes WHERE run_id = ANY(${runs.map((run) => run.id)}::uuid[]) ORDER BY path`;
    return runs.map((run) => ({ ...run, changes: changes.filter((change) => change.runId === run.id) }));
  }
}
