// What a skill package may look like. Everything here treats files as inert text.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';
import { repositoryRoot } from '../../config.ts';
import type { FileRole } from '../../generated/prisma/client.ts';

export interface PackageFile { path: string; content: string }
export interface Validation { errors: string[]; warnings: string[] }

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Packages written here follow the canonical layout. Imported ones are kept as their author made them, which needs more room. */
export type PackageKind = 'internal' | 'imported';
export const LIMITS = {
  internal: { files: 50, fileBytes: 100_000, totalBytes: 1_000_000 },
  imported: { files: 150, fileBytes: 500_000, totalBytes: 4_000_000 },
};
const PATH_LENGTH = 200;
export const isLicenseFile = (path: string) => /^(?:LICEN[SC]E|COPYING|NOTICE)(?:[.-][\w.-]*)?$/i.test(path.split('/').at(-1)!);
export const isScriptFile = (path: string) => path.startsWith('scripts/') || /\.(?:sh|bash|zsh|ps1|psm1|bat|cmd|py|js|mjs|cjs|ts|rb|pl|php|lua|go|rs)$/i.test(path);
const ROOT_FILES = ['SKILL.md', 'LICENSE', 'NOTICE', 'CHANGELOG.md'];
const FOLDERS: Record<string, FileRole> = { references: 'reference', scripts: 'script', assets: 'asset', tests: 'test' };
const SECTIONS = ['Purpose', 'When to use', 'When not to use', 'Inputs and prerequisites', 'Procedure', 'Output contract', 'Quality checklist', 'Safety and permissions', 'References', 'Examples'];

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const isOutsideLayout = (path: string) => (path.includes('/') ? !Object.hasOwn(FOLDERS, path.split('/')[0]!) : !ROOT_FILES.includes(path));

/** Reasons to refuse a package before anything is stored. */
export function unsafePackage(files: PackageFile[], kind: PackageKind = 'internal'): string[] {
  const errors: string[] = [];
  const limits = LIMITS[kind];
  if (files.length > limits.files) errors.push(`Gói có ${files.length} file, tối đa ${limits.files}.`);
  const seen = new Set<string>();
  let total = 0;
  for (const { path, content } of files) {
    const name = JSON.stringify(path.slice(0, PATH_LENGTH));
    const parts = path.split('/');
    if (path.length > PATH_LENGTH || !/^[\w.\-+@() ]+(?:\/[\w.\-+@() ]+)*$/.test(path) || parts.some((part) => /^\.+$/.test(part) || /^\s|[\s.]$/.test(part))) {
      errors.push(`Đường dẫn không an toàn: ${name}.`);
    } else if (kind === 'internal' && isOutsideLayout(path)) {
      errors.push(`File ${name} nằm ngoài cấu trúc cho phép (${ROOT_FILES.join(', ')}, ${Object.keys(FOLDERS).map((f) => `${f}/`).join(', ')}).`);
    }
    // Two names that differ only in case overwrite each other on Windows and macOS.
    if (seen.has(path.toLowerCase())) errors.push(`Trùng đường dẫn: ${name}.`);
    seen.add(path.toLowerCase());
    const bytes = Buffer.byteLength(content);
    total += bytes;
    if (bytes > limits.fileBytes) errors.push(`File ${name} vượt quá ${limits.fileBytes / 1000} KB.`);
    if (content.includes('\0')) errors.push(`File ${name} là file nhị phân, không được chấp nhận.`);
  }
  if (total > limits.totalBytes) errors.push(`Tổng dung lượng vượt quá ${limits.totalBytes / 1_000_000} MB.`);
  return errors;
}

export function describeFiles(files: PackageFile[]) {
  return files.map(({ path, content }) => {
    const folder = path.split('/')[0]!;
    const fileRole: FileRole = path === 'SKILL.md' ? 'instructions' : isLicenseFile(path) ? 'license' : isScriptFile(path) ? 'script' : (FOLDERS[folder] ?? 'other');
    return {
      relativePath: path, content, contentDigest: sha256(content), fileSize: Buffer.byteLength(content), fileRole,
      mediaType: path.endsWith('.md') ? 'text/markdown' : path.endsWith('.json') ? 'application/json' : 'text/plain',
    };
  });
}

/** One digest for the whole package. The order of the files does not matter. */
export function packageDigest(files: { relativePath: string; contentDigest: string; fileSize: number }[]): string {
  const manifest = files.map((file) => [file.relativePath, file.fileSize, file.contentDigest] as const).sort(([a], [b]) => (a < b ? -1 : 1));
  return sha256(JSON.stringify(manifest));
}

export function readFrontmatter(files: PackageFile[]): { data: Record<string, unknown> | null; body: string } {
  const text = files.find((file) => file.path === 'SKILL.md')?.content ?? '';
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return { data: null, body: text };
  try {
    // Aliases stay off, so a small file cannot expand into a huge one.
    const data: unknown = parse(match[1]!, { maxAliasCount: 0 });
    return { data: data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null, body: text.slice(match[0].length) };
  } catch {
    return { data: null, body: text };
  }
}

/** Errors keep a version from entering review. Warnings are for the author and the reviewers. */
export function validateSkill(slug: string, files: PackageFile[], kind: PackageKind = 'internal'): Validation {
  const errors = unsafePackage(files, kind);
  const warnings: string[] = [];
  const outside = kind === 'imported' ? files.filter((file) => isOutsideLayout(file.path)) : [];
  if (outside.length) warnings.push(`${outside.length} file nằm ngoài bố cục chuẩn, giữ nguyên như bản gốc.`);
  if (!files.some((file) => file.path === 'SKILL.md')) return { errors: [...errors, 'Thiếu file SKILL.md.'], warnings };
  const { data, body } = readFrontmatter(files);
  if (!data) return { errors: [...errors, 'SKILL.md phải bắt đầu bằng YAML frontmatter hợp lệ, nằm giữa hai dòng "---".'], warnings };

  if (typeof data.name !== 'string' || !SLUG.test(data.name) || data.name.length > 64) errors.push('Frontmatter "name" phải là kebab-case chữ thường, tối đa 64 ký tự.');
  else if (data.name !== slug) errors.push(`Frontmatter "name" là "${data.name}", phải trùng với mã skill "${slug}".`);
  if (typeof data.description !== 'string' || data.description.trim().length < 10 || data.description.length > 1024) errors.push('Frontmatter "description" phải dài từ 10 đến 1024 ký tự.');
  if (body.trim().length === 0) errors.push('SKILL.md chưa có nội dung hướng dẫn.');

  const unsupported = Object.keys(data).filter((key) => key !== 'name' && key !== 'description');
  if (unsupported.length) warnings.push(`Frontmatter có trường ngoài chuẩn: ${unsupported.join(', ')}.`);
  const headings = new Set([...body.matchAll(/^#{1,3} +(.+?)\s*$/gm)].map((match) => match[1]!.toLowerCase()));
  const missing = SECTIONS.filter((section) => !headings.has(section.toLowerCase()));
  if (missing.length) warnings.push(`Thiếu mục khuyến nghị: ${missing.join(', ')}.`);
  return { errors, warnings };
}

const ajv = new Ajv2020({ allErrors: true });
addFormats.default(ajv);
const matchesSchema = ajv.compile(JSON.parse(readFileSync(new URL('schemas/skill-metadata.schema.json', repositoryRoot), 'utf8')) as object);
/** Checks a metadata.json document against schemas/skill-metadata.schema.json. */
export const metadataErrors = (metadata: object): string[] =>
  matchesSchema(metadata) ? [] : (matchesSchema.errors ?? []).map((error) => `metadata.json ${error.instancePath || '/'}: ${error.message}`);

export const compareVersions = (a: string, b: string) => {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number));
  return left![0]! - right![0]! || left![1]! - right![1]! || left![2]! - right![2]!;
};
