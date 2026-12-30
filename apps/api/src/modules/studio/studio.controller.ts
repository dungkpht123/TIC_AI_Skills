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
import { acceptsAlone, decide } from './decisions.ts';
import { digest, IGNORED_FOLDERS, LIMITS, PRIVATE_FILE } from './files.ts';
import { RunsService } from './runs.service.ts';
import { lockProject, syncFiles } from './sync.ts';

class ProjectDto {
  @Text('tên dự án', 200) name: string;
}
class SettingsDto {
  @IsOptional() @IsBoolean() cloudAllowed?: boolean;
  @IsOptional() @IsBoolean() autoAccept?: boolean;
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
class SearchQuery {
  @Text('nội dung cần tìm', 200) q: string;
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
  id: true, agentSlug: true, modelIdentifier: true, request: true, status: true, steps: true, answer: true, question: true, error: true, inputTokens: true, outputTokens: true, createdAt: true, finishedAt: true,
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
  async list() {
    const projects = await this.db.studioProject.findMany({ where: { ownerId: currentUser().id }, orderBy: { id: 'desc' }, include: { _count: { select: { files: true } } } });
    return Promise.all(projects.map(async (project) => ({ ...project, autoAccept: await acceptsAlone(this.db, project) })));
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
    return { ...project, autoAccept: await acceptsAlone(this.db, project), files, runs: await this.withChanges(runs.reverse()) };
  }

  @Patch('projects/:id') @Allow('studio.use')
  async settings(@Id() id: string, @Body() { cloudAllowed, autoAccept }: SettingsDto) {
    await this.own(id);
    return this.db.$transaction(async (tx) => {
      const project = await tx.studioProject.update({ where: { id }, data: { cloudAllowed, autoAccept } });
      if (cloudAllowed !== undefined) await audit(tx, 'studio_project.consent_changed', 'studio_project', id, { cloudAllowed });
      if (autoAccept !== undefined) await audit(tx, 'studio_project.auto_accept_changed', 'studio_project', id, { autoAccept });
      return project;
    });
  }

  @Delete('projects/:id') @Allow('studio.use') @HttpCode(204)
  async remove(@Id() id: string) {
    await this.own(id);
    await this.db.$transaction(async (tx) => {
      await this.idle(tx, id);
      if (await tx.studioRun.count({ where: { projectId: id, status: 'running' } })) fail(409, 'RUN_ACTIVE', 'Hãy dừng Agent trước khi xoá dự án.');
      await tx.studioProject.delete({ where: { id } });
      await audit(tx, 'studio_project.deleted', 'studio_project', id);
    });
  }

  @Post('projects/:id/files') @Allow('studio.use') @HttpCode(200)
  async upload(@Id() id: string, @Body() { files, allPaths }: UploadDto) {
    await this.own(id);
    return this.db.$transaction(async (tx) => {
      await this.idle(tx, id);
      return syncFiles(tx, id, files, allPaths);
    }, { timeout: 60_000 });
  }

  @Get('projects/:id/file') @Allow('studio.use')
  async file(@Id() id: string, @Query() { path }: PathQuery) {
    await this.own(id);
    const { content, diskContent } = found(await this.db.studioFile.findUnique({ where: { projectId_path: { projectId: id, path } } }));
    return { path, content, diskContent };
  }

  /** The first lines that contain the text, in any letter case. */
  @Get('projects/:id/search') @Allow('studio.use')
  async search(@Id() id: string, @Query() { q }: SearchQuery) {
    await this.own(id);
    return this.db.$queryRaw<{ path: string; line: number; text: string }[]>`
      SELECT path, number::int AS line, left(btrim(line, E' \\t\\r'), 200) AS text
      FROM studio_files, regexp_split_to_table(content, E'\\n') WITH ORDINALITY AS lines(line, number)
      WHERE project_id = ${id}::uuid AND strpos(lower(content), lower(${q})) > 0 AND strpos(lower(line), lower(${q})) > 0
      ORDER BY path, number LIMIT 200`;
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
      await lockProject(tx, id);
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
    const { id: runId } = await this.runs.start(await this.own(id), agentId, request);
    return { id: runId };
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

  @Post('changes/:id/decision') @Allow('studio.use')
  @HttpCode(200)
  async decision(@Id() id: string, @Body() { accept }: DecisionDto) {
    const { runId, run: { projectId } } = found(await this.db.studioChange.findFirst({ where: { id, run: { project: { ownerId: currentUser().id } } }, include: { run: true } }));
    return this.db.$transaction(async (tx) => {
      await this.idle(tx, projectId);
      if (await tx.studioRun.count({ where: { id: runId, status: 'running' } })) fail(409, 'RUN_ACTIVE', 'Agent còn đang làm. Hãy đợi xong hoặc bấm dừng trước.');
      const change = await tx.studioChange.findUniqueOrThrow({ where: { id } });
      if (!(await decide(tx, projectId, change, accept))) fail(409, 'FILE_CHANGED', `${change.path} đã thay đổi sau khi Agent đọc. Hãy giao lại việc này.`);
      return { id, path: change.path, decision: accept ? 'accepted' : 'rejected' };
    });
  }

  /** Someone else's project looks like one that does not exist. */
  private async own(id: string) {
    return found(await this.db.studioProject.findFirst({ where: { id, ownerId: currentUser().id } }));
  }
  /** Locks the project. While an automatic job works on it, its files and decisions stay as the job found them. */
  private async idle(tx: Db, id: string) {
    await lockProject(tx, id);
    if (await tx.automationCodeRun.count({ where: { projectId: id, status: 'running' } })) fail(409, 'RUN_ACTIVE', 'Một quy trình tự động đang làm việc trong dự án này. Hãy đợi xong hoặc dừng ở Automation Studio.');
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
