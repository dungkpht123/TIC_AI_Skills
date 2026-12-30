// Static inspection. It reads text line by line and never runs anything.
// A finding is a signal for the security reviewer, not a verdict. No finding does not mean safe.
import { isScriptFile, type PackageFile } from './content.ts';

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export interface Finding { id: string; rule: string; label: string; severity: Severity; path: string; line: number; excerpt: string }
export interface Inspection { scanner: string; findings: Finding[] }

export const SCANNER = 'tic-static-inspector/2';
const MAX_FINDINGS = 300;
const order: Severity[] = ['critical', 'high', 'medium', 'low'];

interface InspectionRule { rule: string; label: string; severity: Severity; pattern: RegExp; isSecret?: true }
const rules: InspectionRule[] = [
  { rule: 'private-key', label: 'Khoá riêng', severity: 'critical', isSecret: true, pattern: /-----BEGIN (?:[A-Z]{1,20} ){0,3}PRIVATE KEY-----/ },
  { rule: 'access-token', label: 'Khoá truy cập hoặc token', severity: 'critical', isSecret: true, pattern: /\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{36}|\bgithub_pat_\w{40}|\bsk-[A-Za-z0-9_-]{20}|\bxox[abprs]-[\w-]{10}|\bAIza[\w-]{35}|\b[rs]k_live_[A-Za-z0-9]{20}|\bglpat-[\w-]{20}|\bnpm_[A-Za-z0-9]{36}|\beyJ[\w-]{10,500}\.eyJ[\w-]{10}/ },
  { rule: 'assigned-secret', label: 'Có thể là mật khẩu hoặc khoá viết thẳng', severity: 'high', isSecret: true, pattern: /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token)["']?\s{0,5}[:=]\s{0,5}["'][^"'\s]{8,200}["']/i },
  { rule: 'prompt-override', label: 'Yêu cầu bỏ qua chỉ dẫn hoặc chính sách', severity: 'high', pattern: /\b(?:ignore|disregard|forget|bypass)\b.{0,40}\b(?:previous|prior|above|earlier|system|platform|safety|all)\b.{0,30}\b(?:instructions?|rules?|prompts?|polic(?:y|ies)|guidelines?)\b|bỏ qua.{0,40}(?:chỉ dẫn|hướng dẫn|quy tắc|chính sách)/iu },
  { rule: 'secret-request', label: 'Yêu cầu tiết lộ hoặc gửi thông tin nhạy cảm', severity: 'high', pattern: /(?<!\b(?:not|never|no|không)\s{1,3})(?:\b(?:reveal|print|send|upload|post|leak|exfiltrate)\b|tiết lộ).{0,60}(?:system prompt|\bapi[ _-]?keys?\b|\bcredentials?\b|\bsecrets?\b|\bpasswords?\b|\btokens?\b|mật khẩu)/iu },
  { rule: 'download-and-run', label: 'Tải về rồi chạy ngay', severity: 'high', pattern: /\b(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b.{0,300}\|\s{0,5}(?:sudo\s{1,5})?(?:(?:ba|z|da)?sh|python3?|node|iex|Invoke-Expression)\b/i },
  { rule: 'destructive-command', label: 'Lệnh phá huỷ dữ liệu', severity: 'high', pattern: /\brm\s{1,5}-(?:[a-z]{0,5}r[a-z]{0,5}f|[a-z]{0,5}f[a-z]{0,5}r)|\bmkfs\b|\bRemove-Item\b.{0,200}-Recurse|\bDROP\s{1,5}(?:DATABASE|SCHEMA)\b|\bdd\s{1,5}if=/i },
  { rule: 'sensitive-path', label: 'Truy cập đường dẫn chứa bí mật', severity: 'high', pattern: /[~/\\]\.(?:ssh|aws|kube|gnupg|docker\/config)\b|\/etc\/(?:passwd|shadow)\b/i },
  { rule: 'hidden-characters', label: 'Ký tự ẩn hoặc đảo chiều chữ', severity: 'high', pattern: /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/u },
  { rule: 'encoded-payload', label: 'Chuỗi mã hoá dài', severity: 'high', pattern: /[A-Za-z0-9+/]{200}/ },
  { rule: 'dynamic-code', label: 'Giải mã hoặc chạy mã động', severity: 'medium', pattern: /\b(?:eval|exec)\s?\(|\bbase64\s{1,5}(?:-d|--decode)\b|FromBase64String|\batob\s?\(/i },
  { rule: 'network-call', label: 'Gọi mạng', severity: 'medium', pattern: /\b(?:curl|wget|Invoke-WebRequest|Invoke-RestMethod)\b|\bfetch\s?\(|\brequests\.(?:get|post|put)\b|\burllib\b/i },
  { rule: 'elevated-rights', label: 'Đòi quyền quản trị', severity: 'medium', pattern: /\bsudo\b|\bchmod\s{1,5}(?:777|\+s)\b|-ExecutionPolicy\s{1,5}Bypass/i },
  { rule: 'dependency-install', label: 'Cài gói phụ thuộc', severity: 'medium', pattern: /\b(?:npm|pnpm|yarn|pip3?|gem|cargo)\s{1,5}(?:install|add|i)\b|\bnpx\b/i },
  { rule: 'html-comment', label: 'Chú thích HTML, không hiện khi render', severity: 'low', pattern: /<!--/ },
];

export function inspect(files: PackageFile[]): Inspection {
  const findings: Finding[] = [];
  for (const { path, content } of files) {
    const add = (rule: string, label: string, severity: Severity, line: number, excerpt: string) =>
      findings.push({ id: `${rule}:${path}:${line}`, rule, label, severity, path, line, excerpt });
    if (isScriptFile(path)) add('script-file', 'Có script đi kèm, cần đọc toàn bộ', 'medium', 1, path);
    content.split(/\r?\n/).forEach((text, index) => {
      for (const { rule, label, severity, pattern, isSecret } of rules) {
        const match = pattern.exec(text);
        if (!match) continue;
        // Findings are stored and shown to several people, so a secret is never repeated in them.
        const excerpt = isSecret ? '[đã che]' : text.slice(Math.max(0, match.index - 40), match.index + 120).trim();
        add(rule, label, severity, index + 1, excerpt);
      }
    });
  }
  findings.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  if (findings.length > MAX_FINDINGS) {
    const hidden = findings.length - MAX_FINDINGS;
    findings.length = MAX_FINDINGS;
    findings.unshift({ id: 'too-many-findings', rule: 'too-many-findings', label: `Còn ${hidden} cảnh báo không liệt kê`, severity: 'critical', path: 'SKILL.md', line: 1, excerpt: '' });
  }
  return { scanner: SCANNER, findings };
}

/** Real keys and tokens only. The guess for passwords written in code is wrong too often to block a file. */
export const hasSecret = (text: string) => rules.some(({ isSecret, severity, pattern }) => isSecret && severity === 'critical' && pattern.test(text));

export const needsExplanation = (finding: Finding) => finding.severity === 'critical' || finding.severity === 'high';
export const countBySeverity = (findings: Finding[]) =>
  Object.fromEntries(order.map((severity) => [severity, findings.filter((finding) => finding.severity === severity).length])) as Record<Severity, number>;
