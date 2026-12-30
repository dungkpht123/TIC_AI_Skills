// Runs the owner's commands on code that a model has changed. That code is not trusted, so it only ever runs in a container of its own.
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { config } from '../../config.ts';
import type { Change } from '../studio/workspace.ts';
import type { CodePlan } from './plan.ts';

const images = { node: 'node:24-slim', python: 'python:3.13-slim', dotnet: 'mcr.microsoft.com/dotnet/sdk:9.0' };
const MAX_MINUTES = 10;
/** Longer than any job may take. Then the container ends by itself, whatever happened to this process. */
const CONTAINER_SECONDS = 14_400;
const KEPT_OUTPUT = 20_000;

/** The checks could not run at all. This says nothing about the code. */
export class CheckError extends Error {
  readonly output: string;
  constructor(message: string, output = '') { super(message); this.output = output; }
}
interface Open { /** What the container holds on top of the owner's files. */ changes: Map<string, string | null> }

@Injectable()
export class ChecksService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Checks');
  private readonly open = new Map<string, Open>();
  /** Tells the containers of one API from those of another on the same machine. */
  private readonly label = `tic-check=${new URL(config.databaseUrl).pathname.slice(1)}`;

  async onModuleInit() {
    if (!config.automation.enabled) return;
    const left = await run(['ps', '-aq', '--filter', `label=${this.label}`]).catch(() => null);
    const ids = left?.output.split(/\s+/).filter(Boolean) ?? [];
    if (left?.code === 0 && ids.length) await run(['rm', '-f', ...ids]).catch(() => {});
  }
  async onModuleDestroy() { await Promise.all([...this.open.keys()].map((id) => this.close(id))); }

  /**
   * The owner's files are installed with a network. Before a changed file goes in, the network is taken away for good,
   * so nothing that a model wrote can send anything or fetch anything.
   */
  async check(id: string, step: CodePlan['steps'][1], files: [string, string][], changes: Change[], signal: AbortSignal): Promise<{ ok: boolean; output: string }> {
    const name = nameOf(id);
    let state = this.open.get(id);
    if (!state) {
      state = { changes: new Map() };
      this.open.set(id, state);
      const started = await run(['run', '-d', '--rm', '--init', '--name', name, '--label', this.label, '--network', step.setup ? 'bridge' : 'none', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
        '--memory', '2g', '--memory-swap', '2g', '--cpus', '2', '--pids-limit', '512', '-w', '/work', '-e', 'CI=1', images[step.environment], 'sleep', String(CONTAINER_SECONDS)], signal);
      if (started.code !== 0) throw new CheckError('Không tạo được container để chạy test. Hãy mở Docker Desktop và kiểm tra kết nối mạng khi tải image lần đầu.');
      await this.copy(name, files, signal);
      if (step.setup) {
        const { code, output } = await run(['exec', name, 'sh', '-c', step.setup], signal);
        if (code !== 0) throw new CheckError('Lệnh chuẩn bị không chạy được với code hiện có của bạn.', output);
        await must(['network', 'disconnect', 'bridge', name], signal);
      }
    }
    const wanted = new Map(changes.map(({ path, after }) => [path, after]));
    // A file that an earlier attempt changed and this one does not goes back to what the owner has.
    const original = new Map(files);
    for (const path of state.changes.keys()) if (!wanted.has(path)) wanted.set(path, original.get(path) ?? null);
    const gone = [...wanted].filter(([, content]) => content === null).map(([path]) => `./${path}`);
    if (gone.length) await must(['exec', name, 'rm', '-f', '--', ...gone], signal);
    await this.copy(name, [...wanted].filter((entry): entry is [string, string] => entry[1] !== null), signal);
    state.changes = new Map(changes.map(({ path, after }) => [path, after]));
    const { code, output } = await run(['exec', name, 'sh', '-c', step.test!], signal);
    return { ok: code === 0, output };
  }

  async close(id: string) {
    if (!this.open.delete(id)) return;
    await run(['rm', '-f', nameOf(id)]).catch(() => this.logger.warn(`Container of job ${id} may be left; it ends by itself`));
  }

  /** The paths were checked when they entered the project, so none of them leaves the folder. */
  private async copy(name: string, files: [string, string][], signal: AbortSignal) {
    if (!files.length) return;
    const folder = await mkdtemp(join(tmpdir(), 'tic-check-'));
    try {
      for (const [path, content] of files) {
        const target = join(folder, path);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, content);
      }
      await must(['cp', '-q', `${folder}/.`, `${name}:/work`], signal);
    } finally { await rm(folder, { recursive: true, force: true }); }
  }
}
const nameOf = (id: string) => `tic-check-${id}`;

async function must(args: string[], signal: AbortSignal) {
  if ((await run(args, signal)).code !== 0) throw new CheckError('Container chạy test đã dừng giữa chừng. Vui lòng chạy lại.');
}
/** Keeps the end of the output, where a failure is explained. */
function run(args: string[], signal?: AbortSignal): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let text = '';
    const take = (part: string) => { text = (text + part).slice(-KEPT_OUTPUT * 2); };
    child.stdout.setEncoding('utf8').on('data', take);
    child.stderr.setEncoding('utf8').on('data', take);
    const stop = (error: Error) => { child.kill(); reject(error); };
    const timer = setTimeout(() => stop(new CheckError(`Lệnh chạy quá ${MAX_MINUTES} phút nên đã bị dừng.`, tidy(text))), MAX_MINUTES * 60_000);
    const cancel = () => stop(new CheckError('Đã dừng.'));
    if (signal?.aborted) cancel(); else signal?.addEventListener('abort', cancel, { once: true });
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', cancel); };
    child.on('error', () => { done(); reject(new CheckError('Không chạy được Docker. Hãy cài và mở Docker Desktop.')); });
    child.on('close', (code) => { done(); resolve({ code: code ?? 1, output: tidy(text) }); });
  });
}
/** Without colours, and without characters that a database or a page cannot show. */
// eslint-disable-next-line no-control-regex
const tidy = (text: string) => text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(-KEPT_OUTPUT);
