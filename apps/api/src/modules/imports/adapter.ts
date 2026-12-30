import type { PackageFile } from '../skills/content.ts';

export interface SourceRef { canonicalUrl: string; ref: string }
export interface FetchRequest extends SourceRef { path: string }
export interface Discovery { commitSha: string | null; skills: { path: string; label: string }[] }
export interface FetchedPackage {
  /** The exact commit the files came from, or null when the adapter could not establish it. Never a guess. */
  commitSha: string | null;
  files: PackageFile[];
  notices: string[];
}
/** Everything an adapter returns is untrusted. Adapters read; they never run or install anything. */
export interface SourceAdapter {
  /** Lists the skills of a source without downloading them. */
  discover(source: SourceRef): Promise<Discovery>;
  /** Throws ImportRejected when the package must not enter quarantine. */
  fetch(request: FetchRequest): Promise<FetchedPackage>;
}

/** The package was refused for what it is. The import job keeps the reasons. */
export class ImportRejected extends Error {
  readonly reasons: string[];
  readonly commitSha: string | null;
  constructor(reasons: string[], commitSha: string | null = null) {
    super(reasons[0]);
    this.reasons = reasons;
    this.commitSha = commitSha;
  }
}

/** Null when the bytes are not plain text. The text encodes back to exactly the same bytes. */
export function decodeText(bytes: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}
