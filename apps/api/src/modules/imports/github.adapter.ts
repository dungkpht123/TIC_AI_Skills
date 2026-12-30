import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { fail } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { isLicenseFile, LIMITS, type PackageFile } from '../skills/content.ts';
import { decodeText, type Discovery, type FetchedPackage, type FetchRequest, ImportRejected, type SourceAdapter, type SourceRef } from './adapter.ts';

export interface TreeEntry { path: string; mode: string; type: string; sha: string; size?: number }
interface Repository { owner: string; name: string }

const SYMLINK = '120000';
const PARALLEL = 8;
const kilobytes = (bytes: number) => `${Math.ceil(bytes / 1000)} KB`;

export function parseRepository(url: string): Repository | null {
  const match = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([\w.-]{1,100})$/.exec(url);
  return match && !/^\.+$/.test(match[2]!) ? { owner: match[1]!, name: match[2]! } : null;
}

/** Chooses the files of one skill and refuses it, before any download, for what the tree already shows. */
export function selectFiles(tree: TreeEntry[], path: string): { files: { entry: TreeEntry; path: string }[]; notices: string[] } {
  const prefix = path === '.' ? '' : `${path}/`;
  const inside = tree.filter((entry) => entry.type !== 'tree' && entry.path.startsWith(prefix)).map((entry) => ({ entry, path: entry.path.slice(prefix.length) }));
  if (!inside.some((file) => file.path === 'SKILL.md')) throw new ImportRejected(['Đường dẫn này không chứa file SKILL.md.']);

  const reasons = inside.filter(({ entry }) => entry.mode === SYMLINK || entry.type !== 'blob')
    .map((file) => `${file.entry.mode === SYMLINK ? 'Symlink' : 'Submodule'} không được chấp nhận: ${file.path}.`);
  const { files: maxFiles, fileBytes, totalBytes } = LIMITS.imported;
  if (inside.length > maxFiles) reasons.push(`Gói có ${inside.length} file, tối đa ${maxFiles}.`);
  for (const { entry, path: name } of inside) if ((entry.size ?? 0) > fileBytes) reasons.push(`File ${name} nặng ${kilobytes(entry.size!)}, tối đa ${kilobytes(fileBytes)}.`);
  const total = inside.reduce((sum, { entry }) => sum + (entry.size ?? 0), 0);
  if (total > totalBytes) reasons.push(`Gói nặng ${kilobytes(total)}, tối đa ${kilobytes(totalBytes)}.`);
  if (reasons.length) throw new ImportRejected(reasons);

  const notices: string[] = [];
  if (!inside.some((file) => isLicenseFile(file.path))) {
    const license = tree.find((entry) => entry.type === 'blob' && entry.mode !== SYMLINK && !entry.path.includes('/') && /^(?:LICEN[SC]E|COPYING)(?:\.\w+)?$/i.test(entry.path) && (entry.size ?? 0) <= fileBytes);
    if (license) {
      inside.push({ entry: license, path: 'LICENSE' });
      notices.push(`Skill không có license riêng. File LICENSE được lấy từ ${license.path} ở gốc repository; cần xác nhận nó áp dụng cho skill này.`);
    } else notices.push('Không tìm thấy license trong thư mục skill hay ở gốc repository.');
  }
  return { files: inside, notices };
}

/** The id git gives to a file. Comparing it proves the download is the file of that commit. */
export const blobId = (bytes: Uint8Array) => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

/** Reads public repositories over the official API. It only ever talks to the two hosts below and follows no redirect. */
@Injectable()
export class GithubSourceAdapter implements SourceAdapter {
  /** Trees never change for a commit, and looking first and importing next needs the same one. */
  private readonly trees = new Map<string, TreeEntry[]>();

  async discover({ canonicalUrl, ref }: SourceRef): Promise<Discovery> {
    const repository = this.repository(canonicalUrl);
    const commitSha = await this.resolve(repository, ref);
    const tree = await this.tree(repository, commitSha);
    const skills = tree.filter((entry) => entry.type === 'blob' && /(?:^|\/)SKILL\.md$/.test(entry.path)).map((entry) => entry.path.slice(0, -'/SKILL.md'.length) || '.');
    return { commitSha, skills: skills.sort().map((path) => ({ path, label: path === '.' ? '(gốc repository)' : path })) };
  }

  async fetch({ canonicalUrl, ref, path }: FetchRequest): Promise<FetchedPackage> {
    const repository = this.repository(canonicalUrl);
    const commitSha = await this.resolve(repository, ref);
    try {
      const { files, notices } = selectFiles(await this.tree(repository, commitSha), path);
      return { commitSha, notices, files: await this.download(repository, commitSha, files) };
    } catch (error) {
      if (error instanceof ImportRejected) throw new ImportRejected(error.reasons, commitSha);
      throw error;
    }
  }

  private repository(url: string): Repository {
    return parseRepository(url) ?? fail(422, 'NOT_GITHUB', 'Nguồn này không phải địa chỉ của một repository GitHub.');
  }

  private async request(url: string, accept: string): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'manual', signal: AbortSignal.timeout(20_000),
        headers: { Accept: accept, 'User-Agent': 'tic-skills-library', ...(config.githubToken && url.startsWith('https://api.github.com/') && { Authorization: `Bearer ${config.githubToken}` }) },
      });
    } catch {
      return fail(502, 'SOURCE_UNREACHABLE', 'Không kết nối được GitHub. Vui lòng thử lại.');
    }
    if (response.ok) return response;
    await response.body?.cancel();
    if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
      return fail(503, 'SOURCE_RATE_LIMITED', 'GitHub đã hết lượt gọi trong giờ này. Hãy đợi, hoặc cấu hình GITHUB_TOKEN.');
    }
    if (response.status >= 300 && response.status < 400) throw new ImportRejected(['Repository đã đổi tên hoặc đổi chủ. Hãy kiểm tra và đăng ký lại nguồn với địa chỉ mới.']);
    if (response.status === 404 || response.status === 422) throw new ImportRejected(['Không tìm thấy repository, nhánh, tag hoặc commit này.']);
    return fail(502, 'SOURCE_UNREACHABLE', `GitHub trả lời lỗi ${response.status}. Vui lòng thử lại.`);
  }

  private async resolve({ owner, name }: Repository, ref: string): Promise<string> {
    const api = `https://api.github.com/repos/${owner}/${name}`;
    const sha = (await (await this.request(`${api}/commits/${encodeURIComponent(ref)}`, 'application/vnd.github.sha')).text()).trim();
    if (!/^[0-9a-f]{40}$/.test(sha)) return fail(502, 'SOURCE_UNREACHABLE', 'GitHub trả lời không đúng định dạng.');
    // GitHub also serves commits of forks under the parent's address, so anybody could offer their own commit as an official one.
    if (sha.startsWith(ref.toLowerCase())) {
      const { status } = (await (await this.request(`${api}/compare/HEAD...${sha}?per_page=1`, 'application/vnd.github+json')).json()) as { status?: string };
      if (status !== 'behind' && status !== 'identical') throw new ImportRejected(['Commit này không thuộc nhánh mặc định của repository. Nó có thể đến từ một fork.'], sha);
    }
    return sha;
  }

  private async tree({ owner, name }: Repository, sha: string): Promise<TreeEntry[]> {
    const key = `${owner}/${name}/${sha}`;
    const known = this.trees.get(key);
    if (known) return known;
    const response = await this.request(`https://api.github.com/repos/${owner}/${name}/git/trees/${sha}?recursive=1`, 'application/vnd.github+json');
    const { tree, truncated } = (await response.json()) as { tree: TreeEntry[]; truncated: boolean };
    // Part of a tree could hide a symlink or a license.
    if (truncated) throw new ImportRejected(['Repository quá lớn nên GitHub không trả về đủ danh sách file.'], sha);
    if (this.trees.size >= 10) this.trees.delete(this.trees.keys().next().value!);
    this.trees.set(key, tree);
    return tree;
  }

  private async download({ owner, name }: Repository, sha: string, files: { entry: TreeEntry; path: string }[]): Promise<PackageFile[]> {
    const result: PackageFile[] = [];
    const reasons: string[] = [];
    const waiting = [...files];
    const work = async () => {
      for (let file = waiting.shift(); file; file = waiting.shift()) {
        const address = file.entry.path.split('/').map(encodeURIComponent).join('/');
        const response = await this.request(`https://raw.githubusercontent.com/${owner}/${name}/${sha}/${address}`, '*/*');
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (blobId(bytes) !== file.entry.sha) reasons.push(`File ${file.path} tải về không khớp với commit.`);
        const content = decodeText(bytes);
        if (content === null) reasons.push(`File nhị phân không được chấp nhận: ${file.path}.`);
        else result.push({ path: file.path, content });
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
    if (reasons.length) throw new ImportRejected(reasons.sort());
    return result.sort((a, b) => (a.path < b.path ? -1 : 1));
  }
}
