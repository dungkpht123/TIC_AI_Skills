import { promisify } from 'node:util';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import { LIMITS, type PackageFile } from '../skills/content.ts';
import { decodeText, ImportRejected } from './adapter.ts';

const open = promisify<Buffer, yauzl.Options, ZipFile>(yauzl.fromBuffer);

/** Reads an archive in memory. Nothing is written to disk, so there is no folder to escape from. */
export async function readZip(archive: Buffer): Promise<{ files: PackageFile[]; notices: string[] }> {
  const { files: maxFiles, fileBytes, totalBytes } = LIMITS.imported;
  const files: PackageFile[] = [];
  const notices: string[] = [];
  let total = 0;
  try {
    // yauzl itself refuses "..", absolute paths, backslashes, and data longer than the entry declares.
    const zip = await open(archive, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true });
    if (zip.entryCount > maxFiles * 3) throw new ImportRejected([`File ZIP có ${zip.entryCount} mục, quá nhiều.`]);
    for await (const entry of entries(zip)) {
      const path = entry.fileName;
      if (path.endsWith('/')) continue;
      if (path.startsWith('__MACOSX/')) {
        if (!notices.length) notices.push('Đã bỏ qua thư mục __MACOSX do macOS tự thêm vào ZIP.');
        continue;
      }
      if (((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000) throw new ImportRejected([`Symlink không được chấp nhận: ${path}.`]);
      if (entry.isEncrypted()) throw new ImportRejected(['File ZIP có mật khẩu không được chấp nhận.']);
      total += entry.uncompressedSize;
      if (files.length >= maxFiles) throw new ImportRejected([`Gói có hơn ${maxFiles} file.`]);
      if (entry.uncompressedSize > fileBytes || total > totalBytes) throw new ImportRejected([`Gói vượt quá giới hạn dung lượng tại ${path}.`]);
      const content = decodeText(await read(zip, entry));
      if (content === null) throw new ImportRejected([`File nhị phân không được chấp nhận: ${path}.`]);
      files.push({ path, content });
    }
  } catch (error) {
    if (error instanceof ImportRejected) throw error;
    throw new ImportRejected([`File ZIP hỏng hoặc không an toàn (${(error as Error).message.slice(0, 200)}).`]);
  }

  // Most tools put the skill's own folder around the files.
  const folder = files[0]?.path.split('/')[0];
  if (!files.some((file) => file.path === 'SKILL.md') && files.some((file) => file.path === `${folder}/SKILL.md`) && files.every((file) => file.path.startsWith(`${folder}/`))) {
    for (const file of files) file.path = file.path.slice(folder!.length + 1);
  }
  if (!files.some((file) => file.path === 'SKILL.md')) throw new ImportRejected(['File ZIP phải chứa đúng một skill, với SKILL.md ở gốc hoặc trong một thư mục duy nhất.']);
  return { files, notices };
}

export async function* entries(zip: ZipFile): AsyncGenerator<Entry> {
  for (;;) {
    const entry = await new Promise<Entry | null>((resolve, reject) => {
      const done = () => { zip.off('entry', onEntry); zip.off('end', onEnd); zip.off('error', onError); };
      const onEntry = (next: Entry) => { done(); resolve(next); };
      const onEnd = () => { done(); resolve(null); };
      const onError = (error: Error) => { done(); reject(error); };
      zip.on('entry', onEntry).on('end', onEnd).on('error', onError);
      zip.readEntry();
    });
    if (!entry) return;
    yield entry;
  }
}

export async function read(zip: ZipFile, entry: Entry): Promise<Buffer> {
  const stream = await new Promise<NodeJS.ReadableStream>((resolve, reject) => zip.openReadStream(entry, (error, result) => (error ? reject(error) : resolve(result))));
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}
