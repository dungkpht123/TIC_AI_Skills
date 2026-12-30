// The files as one run sees them. The agent changes this copy only; the owner decides what becomes of it.
import { contentProblem, pathProblem, samePath } from './files.ts';

/** A mistake of the model. Its text goes back to the model, which can try again. */
export class ToolError extends Error {}

export interface Tool { name: string; description: string; schema: { type: 'object'; properties: Record<string, object>; required: string[]; additionalProperties: false } }
const text = (description: string) => ({ type: 'string', description });
const tool = (name: string, description: string, properties: Record<string, object>, required = Object.keys(properties)): Tool =>
  ({ name, description, schema: { type: 'object', properties, required, additionalProperties: false } });

const PATH = text('Path relative to the project root, with forward slashes.');
const readTools = [
  tool('list_files', 'List the project files whose path contains the given text. Pass an empty string to list all of them.', { contains: text('Part of a path, for example "src/components".') }),
  tool('read_file', 'Read a text file. Long files come in parts of 800 lines; pass from_line to read on.', { path: PATH, from_line: { type: 'integer', minimum: 1 } }, ['path']),
  tool('search', 'Find a literal text in all files, ignoring case. Returns path, line number and line.', { text: text('The text to look for.') }),
];
const writeTools = [
  tool('edit_file', 'Replace one passage of an existing file. old_text must occur exactly once, so include enough lines around it.', { path: PATH, old_text: text('The exact current text.'), new_text: text('The text that replaces it.') }),
  tool('write_file', 'Create a file, or replace all of it. Prefer edit_file for a small change to an existing file.', { path: PATH, content: text('The complete content of the file.') }),
  tool('delete_file', 'Delete a file.', { path: PATH }),
];

const PART = 800;
const MAX_RESULTS = 100;
const MAX_CHANGED_FILES = 60;
const BOM = '\uFEFF';

export interface Change { path: string; before: string | null; after: string | null }

export class Workspace {
  readonly tools: Tool[];
  private readonly files: Map<string, string>;
  private readonly original: ReadonlyMap<string, string>;

  /** `earlier` are changes of a run that this one goes on with. */
  constructor(files: Iterable<[string, string]>, canWrite: boolean, earlier: Change[] = []) {
    this.original = new Map(files);
    this.files = new Map(this.original);
    for (const { path, after } of earlier) if (after === null) this.files.delete(path); else this.files.set(path, after);
    this.tools = canWrite ? [...readTools, ...writeTools] : readTools;
  }

  /** What the owner sees while the run goes on. */
  describe(name: string, input: Record<string, unknown>): string {
    const path = String(input.path ?? '').slice(0, 200);
    if (name === 'read_file') return `Đọc ${path}`;
    if (name === 'search') return `Tìm "${String(input.text).slice(0, 80)}"`;
    if (name === 'edit_file') return `Đề xuất sửa ${path}`;
    if (name === 'write_file') return `Đề xuất ghi ${path}`;
    if (name === 'delete_file') return `Đề xuất xoá ${path}`;
    return 'Xem danh sách file';
  }

  /** The input has already been checked against the tool's schema. */
  call(name: string, input: any): string {
    if (name === 'list_files') return this.list(input.contains);
    if (name === 'read_file') return this.read(input.path, input.from_line ?? 1);
    if (name === 'search') return this.search(input.text);
    if (name === 'edit_file') return this.edit(input.path, input.old_text, input.new_text);
    if (name === 'write_file') return this.write(input.path, input.content);
    this.need(input.path);
    this.files.delete(input.path);
    this.checkSize();
    return 'Deleted.';
  }

  isWrite(name: string): boolean { return writeTools.some((tool) => tool.name === name); }
  change(path: string): Change { return { path, before: this.original.get(path) ?? null, after: this.files.get(path) ?? null }; }
  changes(): Change[] {
    return [...new Set([...this.original.keys(), ...this.files.keys()])].sort()
      .map((path) => this.change(path))
      .filter(({ before, after }) => before !== after);
  }

  private list(contains: string): string {
    const paths = [...this.files.keys()].filter((path) => path.toLowerCase().includes(contains.toLowerCase())).sort();
    const shown = paths.slice(0, 1000);
    return [...shown, ...(paths.length > shown.length ? [`(${paths.length - shown.length} more; narrow the text)`] : [])].join('\n') || 'No file matches.';
  }

  private read(path: string, from: number): string { return paged(this.need(path), from); }

  private search(wanted: string): string {
    if (!wanted.trim()) throw new ToolError('The text must not be empty.');
    const found: string[] = [];
    for (const [path, content] of this.files) {
      for (const [index, line] of plain(content).split('\n').entries()) {
        if (!line.toLowerCase().includes(wanted.toLowerCase())) continue;
        if (found.length === MAX_RESULTS) return [...found, '(more matches; use a longer text)'].join('\n');
        found.push(`${path}:${index + 1}: ${line.trim().slice(0, 200)}`);
      }
    }
    return found.join('\n') || 'No match.';
  }

  private edit(path: string, oldText: string, newText: string): string {
    const parts = plain(this.need(path)).split(plain(oldText));
    if (!oldText || parts.length === 1) throw new ToolError('old_text does not occur in the file. Read the file again.');
    if (parts.length > 2) throw new ToolError(`old_text occurs ${parts.length - 1} times. Include more lines around it.`);
    return this.write(path, parts.join(plain(newText)));
  }

  private write(path: string, content: string): string {
    const problem = pathProblem(path) ?? contentProblem(content);
    if (problem) throw new ToolError(`Not allowed: ${problem}`);
    const current = this.files.get(path) ?? this.original.get(path);
    const twin = current === undefined && [...this.files.keys()].find((other) => samePath(other) === samePath(path) || samePath(other).startsWith(`${samePath(path)}/`) || samePath(path).startsWith(`${samePath(other)}/`));
    if (twin) throw new ToolError(`The path collides with ${twin}.`);
    // Line endings and the byte order mark stay as they were, so the diff shows only real changes.
    let next = plain(content);
    if (current?.includes('\r\n')) next = next.replaceAll('\n', '\r\n');
    if (current?.startsWith(BOM)) next = BOM + next;
    const previous = this.files.get(path);
    this.files.set(path, next);
    try { this.checkSize(); } catch (error) {
      if (previous === undefined) this.files.delete(path); else this.files.set(path, previous);
      throw error;
    }
    return 'Saved as a proposal.';
  }

  private need(path: string): string {
    return this.files.get(path) ?? raise('No such file. Use list_files to see the paths.');
  }
  private checkSize() {
    if (this.changes().length > MAX_CHANGED_FILES) throw new ToolError(`One request may change at most ${MAX_CHANGED_FILES} files. Finish with what you have.`);
  }
}

/** One part of a long text, with a note how to read on. */
export function paged(content: string, from: number): string {
  const lines = plain(content).split('\n');
  const part = lines.slice(from - 1, from - 1 + PART).join('\n');
  const end = from - 1 + PART;
  return lines.length > end ? `${part}\n(lines ${from}-${end} of ${lines.length}; read on with from_line ${end + 1})` : part || '(empty)';
}
const plain = (content: string) => content.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
function raise(message: string): never { throw new ToolError(message); }
