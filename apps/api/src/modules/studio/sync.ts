// Takes over what a folder holds now, sent by the browser or by a Git hook.
import { promisify } from 'node:util';
import yauzl, { type ZipFile } from 'yauzl';
import { rule } from '../../common/errors.ts';
import { audit } from '../../db/audit.ts';
import type { Db } from '../../db/prisma.service.ts';
import type { Prisma } from '../../generated/prisma/client.ts';
import { decodeText } from '../imports/adapter.ts';
import { entries, read } from '../imports/zip.ts';
import { contentProblem, LIMITS, pathProblem, samePath } from './files.ts';

export const lockProject = (tx: Db, id: string) => tx.$queryRaw`SELECT id FROM studio_projects WHERE id = ${id}::uuid FOR UPDATE`;

/** A file with accepted changes that also changed on disk is reported and left alone. The project must be locked. */
export async function syncFiles(tx: Db, id: string, files: { path: string; content: string }[], allPaths?: string[]) {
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
}

const open = promisify<Buffer, yauzl.Options, ZipFile>(yauzl.fromBuffer);
/** The text files of a `git archive`. What the Studio does not take is left out, as it is when the browser reads a folder. */
export async function readArchive(archive: Buffer): Promise<{ path: string; content: string }[]> {
  const files: { path: string; content: string }[] = [];
  let total = 0;
  try {
    const zip = await open(archive, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true });
    for await (const entry of entries(zip)) {
      const path = entry.fileName;
      const isPlain = [0, 0o100000].includes((entry.externalFileAttributes >>> 16) & 0o170000);
      if (path.endsWith('/') || !isPlain || entry.isEncrypted() || entry.uncompressedSize > LIMITS.fileBytes || pathProblem(path)) continue;
      total += entry.uncompressedSize;
      if (files.length >= LIMITS.files || total > LIMITS.totalBytes) break;
      const content = decodeText(await read(zip, entry));
      if (content !== null) files.push({ path, content });
    }
  } catch { rule('Không đọc được nội dung commit.', 'ARCHIVE_INVALID'); }
  if (files.length >= LIMITS.files || total > LIMITS.totalBytes) rule(`Commit vượt giới hạn ${LIMITS.files} file hoặc ${LIMITS.totalBytes / 1_000_000} MB.`, 'PROJECT_TOO_LARGE');
  if (!files.length) rule('Commit không có file văn bản nào dùng được.', 'ARCHIVE_INVALID');
  return files;
}
