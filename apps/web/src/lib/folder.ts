// Reads and writes a folder on this computer. Only the browser touches the disk, and only a folder the person picked.
import { api } from './api';

// Chrome and Edge have these; TypeScript does not know them yet.
type Mode = { mode: 'read' | 'readwrite' };
declare global {
  interface Window { showDirectoryPicker?: (options?: Mode & { id?: string }) => Promise<FileSystemDirectoryHandle> }
  interface FileSystemHandle { queryPermission(mode: Mode): Promise<PermissionState>; requestPermission(mode: Mode): Promise<PermissionState> }
}
export const canConnect = () => !!window.showDirectoryPicker;

interface Rules { ignoredFolders: string[]; privateFile: string; limits: { files: number; fileBytes: number } }
export interface Skipped { path: string; reason: string }
interface Scan { files: { path: string; content: string }[]; skipped: Skipped[] }
export interface Unwritten { path: string; content: string | null; diskContent: string | null }

/** The person closed the picker or refused. That is not an error. */
export const isRefusal = (error: unknown) => error instanceof DOMException && (error.name === 'AbortError' || error.name === 'NotAllowedError');
export const pickFolder = () => window.showDirectoryPicker!({ mode: 'read', id: 'studio' });
export async function allow(folder: FileSystemDirectoryHandle, mode: Mode['mode']): Promise<boolean> {
  return (await folder.queryPermission({ mode })) === 'granted' || (await folder.requestPermission({ mode })) === 'granted';
}

class Scanner {
  readonly result: Scan = { files: [], skipped: [] };
  private readonly rules: Rules;
  private readonly privateFile: RegExp;
  constructor(rules: Rules) { this.rules = rules; this.privateFile = new RegExp(rules.privateFile, 'i'); }

  skip(path: string, reason: string) { this.result.skipped.push({ path, reason }); }
  /** Private files are recognised by name, so they are never opened. */
  wants(path: string, isFolder: boolean): boolean {
    const name = path.split('/').at(-1)!;
    if (this.rules.ignoredFolders.includes(name.toLowerCase())) { if (isFolder) this.skip(`${path}/`, 'Thư mục được bỏ qua.'); return false; }
    if (!isFolder && this.privateFile.test(name)) { this.skip(path, 'File có thể chứa mật khẩu hoặc khoá.'); return false; }
    return true;
  }
  async take(path: string, file: File) {
    const { limits } = this.rules;
    if (file.size > limits.fileBytes) return this.skip(path, `File lớn hơn ${limits.fileBytes / 1000} KB.`);
    if (this.result.files.length >= limits.files) throw new Error(`Thư mục có hơn ${limits.files} file. Hãy chọn thư mục con.`);
    try {
      const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
      if (content.includes('\0')) this.skip(path, 'File nhị phân.'); else this.result.files.push({ path, content });
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      this.skip(path, 'Không phải văn bản UTF-8.');
    }
  }
}

export async function readFolder(folder: FileSystemDirectoryHandle): Promise<Scan> {
  const scanner = new Scanner(await api<Rules>('GET', '/studio/rules'));
  const walk = async (directory: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
    const folders: [FileSystemDirectoryHandle, string][] = [];
    const files: Promise<void>[] = [];
    for await (const entry of directory.values() as AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>) {
      const path = prefix + entry.name;
      if (!scanner.wants(path, entry.kind === 'directory')) continue;
      if (entry.kind === 'directory') folders.push([entry, `${path}/`]);
      else files.push(entry.getFile().then((file) => scanner.take(path, file)));
    }
    await Promise.all(files);
    for (const [next, path] of folders) await walk(next, path);
  };
  await walk(folder, '');
  return scanner.result;
}
/** For browsers that can read a folder but not write to it. */
export async function readFileList(list: FileList): Promise<Scan> {
  const scanner = new Scanner(await api<Rules>('GET', '/studio/rules'));
  const left = new Set<string>();
  for (const file of list) {
    const parts = file.webkitRelativePath.split('/').slice(1);
    const folder = parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/')).find((path) => left.has(path) || !scanner.wants(path, true));
    if (folder) { left.add(folder); continue; }
    if (scanner.wants(parts.join('/'), false)) await scanner.take(parts.join('/'), file);
  }
  return scanner.result;
}

const PART_BYTES = 2_000_000;
/** Sends the scan in parts, because the API limits the size of one request. */
export async function upload(projectId: string, { files, skipped }: Scan): Promise<{ skipped: Skipped[]; conflicts: string[] }> {
  const total = { skipped: [...skipped], conflicts: [] as string[] };
  const send = async (body: object) => {
    const answer = await api<typeof total>('POST', `/studio/projects/${projectId}/files`, body);
    total.skipped.push(...answer.skipped);
    total.conflicts.push(...answer.conflicts);
  };
  const encoder = new TextEncoder();
  let part: Scan['files'] = [];
  let bytes = 0;
  for (const file of files) {
    const size = encoder.encode(JSON.stringify(file)).length;
    if (part.length && bytes + size > PART_BYTES) { await send({ files: part }); part = []; bytes = 0; }
    part.push(file);
    bytes += size;
  }
  if (part.length) await send({ files: part });
  await send({ files: [], allPaths: files.map((file) => file.path) });
  return total;
}

const isMissing = (error: unknown) => error instanceof DOMException && error.name === 'NotFoundError';
async function parentOf(root: FileSystemDirectoryHandle, path: string, create: boolean): Promise<[FileSystemDirectoryHandle, string]> {
  const parts = path.split('/');
  let folder = root;
  for (const part of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(part, { create });
  return [folder, parts.at(-1)!];
}
async function readText(root: FileSystemDirectoryHandle, path: string): Promise<string | null> {
  try {
    const [folder, name] = await parentOf(root, path, false);
    return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await (await (await folder.getFileHandle(name)).getFile()).arrayBuffer());
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}
const sha256 = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** What this page wrote last. The agent can change a file again before the server knows that the earlier text is on disk. */
const ours = new Map<string, string | null>();
/** Writes the accepted files. One that changed on disk since it was read is left alone and reported. */
export async function writeBack(projectId: string, folder: FileSystemDirectoryHandle): Promise<{ written: string[]; conflicts: string[]; failed: string[] }> {
  const files = await api<Unwritten[]>('GET', `/studio/projects/${projectId}/unwritten`);
  const result = { written: [] as string[], conflicts: [] as string[], failed: [] as string[] };
  const report: { path: string; digest: string | null }[] = [];
  for (const { path, content, diskContent } of files) {
    try {
      const now = await readText(folder, path);
      if (now !== content) {
        const key = `${projectId}/${path}`;
        if (now !== diskContent && !(ours.has(key) && ours.get(key) === now)) { result.conflicts.push(path); continue; }
        const [parent, name] = await parentOf(folder, path, content !== null);
        if (content === null) await parent.removeEntry(name);
        else {
          // The browser writes to a temporary file and swaps it in, so a failure leaves the old file whole.
          const stream = await (await parent.getFileHandle(name, { create: true })).createWritable();
          await stream.write(content);
          await stream.close();
        }
        ours.set(key, content);
      }
      result.written.push(path);
      report.push({ path, digest: content === null ? null : await sha256(content) });
    } catch { result.failed.push(path); }
  }
  // Reported even when some files failed, so the copy knows what the disk holds.
  if (report.length) await api('POST', `/studio/projects/${projectId}/written`, { files: report });
  return result;
}

// A handle cannot leave the browser, so it is remembered here and not on the server.
function store<T>(mode: IDBTransactionMode, run: (handles: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('tic-studio', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('folders');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const request = run(opening.result.transaction('folders', mode).objectStore('folders'));
      request.onsuccess = () => { opening.result.close(); resolve(request.result); };
      request.onerror = () => { opening.result.close(); reject(request.error); };
    };
  });
}
export const rememberFolder = (projectId: string, folder: FileSystemDirectoryHandle) => store('readwrite', (handles) => handles.put(folder, projectId));
export const forgetFolder = (projectId: string) => store('readwrite', (handles) => handles.delete(projectId));
export const rememberedFolder = (projectId: string) => store<FileSystemDirectoryHandle | undefined>('readonly', (handles) => handles.get(projectId));
