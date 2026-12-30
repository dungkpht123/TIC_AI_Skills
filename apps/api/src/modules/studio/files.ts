// Which files of a folder take part in the Studio. Everything here treats files as text and never runs them.
import { createHash } from 'node:crypto';
import { hasSecret } from '../skills/inspector.ts';

export const LIMITS = { files: 3000, fileBytes: 300_000, totalBytes: 20_000_000, pathLength: 300 };
/** Folders that hold tools, packages or build output. They are neither read nor written. */
export const IGNORED_FOLDERS = ['.git', '.hg', '.svn', 'node_modules', 'bower_components', 'vendor', 'dist', 'build', 'out', 'target', 'bin', 'obj', 'coverage', '.next', '.nuxt', '.output', '.cache', '.turbo', '.venv', 'venv', '__pycache__', '.idea', '.vs', '.gradle', 'test-results', 'playwright-report', '.ssh', '.aws'];
/** Files that usually hold passwords or keys. The source is shared with the browser, so they never leave the disk. */
export const PRIVATE_FILE = String.raw`^(?:\.env(?!\.(?:example|sample|template)$)(?:\..*)?|\.npmrc|\.pypirc|\.netrc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519).*|credentials(?:\.json)?|secrets?\.(?:json|ya?ml|toml)|.*\.(?:pem|key|pfx|p12|jks|keystore|kdbx))$`;

const ignored = new Set(IGNORED_FOLDERS);
const privateFile = new RegExp(PRIVATE_FILE, 'i');
const windowsDevice = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?$/i;

/** Why this path may not be read or written, or null when it may. */
export function pathProblem(path: string): string | null {
  const parts = path.split('/');
  // eslint-disable-next-line no-control-regex
  if (!path || path.length > LIMITS.pathLength || /[\u0000-\u001f<>:"\\|?*\u007f]/.test(path)) return 'Đường dẫn không hợp lệ.';
  if (parts.some((part) => !part || /^\.+$/.test(part) || /^\s|[\s.]$/.test(part) || windowsDevice.test(part))) return 'Đường dẫn không an toàn.';
  if (parts.slice(0, -1).some((part) => ignored.has(part.toLowerCase())) || ignored.has(parts.at(-1)!.toLowerCase())) return 'Thư mục này được bỏ qua.';
  if (privateFile.test(parts.at(-1)!)) return 'File có thể chứa mật khẩu hoặc khoá.';
  return null;
}
export function contentProblem(content: string): string | null {
  if (content.includes('\0')) return 'File nhị phân.';
  if (Buffer.byteLength(content) > LIMITS.fileBytes) return `File lớn hơn ${LIMITS.fileBytes / 1000} KB.`;
  if (hasSecret(content)) return 'Nội dung có khoá hoặc token.';
  return null;
}

/** Windows and macOS treat names that differ only in case as one file. */
export const samePath = (path: string) => path.normalize('NFC').toLowerCase();
export const digest = (content: string | null) => (content === null ? null : createHash('sha256').update(content, 'utf8').digest('hex'));
