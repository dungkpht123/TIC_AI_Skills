import type { Tool } from '../studio/workspace.ts';

export interface Usage { inputTokens: number; outputTokens: number }
export interface AgentTask {
  model: string;
  system: string;
  prompt: string;
  tools: Tool[];
  /** Runs one tool. It never throws for a mistake of the model; it reports it instead. */
  call(name: string, input: unknown): Promise<{ text: string; isError: boolean }>;
  /** After every answer of the model. It throws when the run has used up its budget. */
  onTurn(usage: Usage): Promise<void>;
  signal: AbortSignal;
}
/** Talks to one kind of model. It works until the model is done and returns its closing words. */
export interface ModelAdapter {
  /** Throws an AiError when the model cannot be used now. Costs nothing. */
  check(model: string): Promise<void>;
  run(task: AgentTask): Promise<string>;
}

/** A failure explained to the user. It never quotes what the vendor answered. */
export class AiError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
