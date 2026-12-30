import { Injectable } from '@nestjs/common';
import { config } from '../../config.ts';
import { type AgentTask, AiError, type ModelAdapter } from './model-adapter.ts';

interface ToolCall { function: { name: string; arguments: unknown } }
interface Message { role: string; content: string; tool_calls?: ToolCall[]; tool_name?: string }
interface Chunk { message?: Partial<Message>; error?: string; done?: boolean; done_reason?: string; prompt_eval_count?: number; eval_count?: number }

/** Ollama on this machine. Models that Ollama would run in its cloud are refused. */
@Injectable()
export class OllamaAdapter implements ModelAdapter {
  async check(model: string) {
    const { models } = (await (await this.request('/api/tags')).json()) as { models: { name: string; remote_host?: string; remote_model?: string }[] };
    const found = models.find(({ name }) => name === model || name === `${model}:latest`);
    if (!found) throw new AiError('AI_MODEL_MISSING', `Ollama chưa có model ${model}. Với Docker, chạy docker compose exec ollama ollama pull ${model}. Nếu cài trực tiếp, chạy ollama pull ${model}.`);
    if (found.remote_host || found.remote_model) throw new AiError('AI_NOT_LOCAL', 'Model này chạy trên máy chủ của Ollama, không phải trên máy bạn.');
  }

  async run({ model, system, prompt, tools, call, onTurn, signal }: AgentTask): Promise<string> {
    const messages: Message[] = [{ role: 'system', content: system }, { role: 'user', content: prompt }];
    for (;;) {
      const answer = await this.chat({
        model, messages, options: { num_ctx: config.ollamaContext },
        tools: tools.map(({ name, description, schema }) => ({ type: 'function', function: { name, description, parameters: schema } })),
      }, signal);
      await onTurn({ inputTokens: answer.input, outputTokens: answer.output });
      // Ollama drops the oldest messages without a word when the context is full, so a full context ends the run.
      if (answer.reason === 'length' || answer.input + answer.output >= config.ollamaContext) throw new AiError('AI_STOPPED', 'Yêu cầu vượt ngữ cảnh của model cục bộ. Hãy chia nhỏ yêu cầu hoặc tăng OLLAMA_CONTEXT.');
      if (!answer.calls.length) return answer.content.trim();
      messages.push({ role: 'assistant', content: answer.content, tool_calls: answer.calls });
      for (const { function: { name, arguments: input } } of answer.calls) messages.push({ role: 'tool', tool_name: name, content: (await call(name, input)).text });
    }
  }

  /** Streams, because a slow machine can need many minutes for one answer. */
  private async chat(body: object, signal: AbortSignal) {
    const response = await this.request('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, stream: true }), signal });
    const answer = { content: '', calls: [] as ToolCall[], input: 0, output: 0, reason: '' };
    let isDone = false;
    const take = (line: string) => {
      if (!line.trim()) return;
      const chunk = JSON.parse(line) as Chunk;
      if (chunk.error) throw new AiError('AI_FAILED', 'Ollama gặp lỗi khi chạy model. Model có thể không hỗ trợ gọi công cụ hoặc máy thiếu bộ nhớ.');
      answer.content += chunk.message?.content ?? '';
      answer.calls.push(...(chunk.message?.tool_calls ?? []));
      if (chunk.done) {
        isDone = true;
        Object.assign(answer, { input: chunk.prompt_eval_count ?? 0, output: chunk.eval_count ?? 0, reason: chunk.done_reason ?? '' });
      }
    };
    let rest = '';
    const decoder = new TextDecoder();
    for await (const bytes of response.body!) {
      const lines = (rest + decoder.decode(bytes, { stream: true })).split('\n');
      rest = lines.pop()!;
      lines.forEach(take);
    }
    take(rest);
    if (!isDone) throw new AiError('AI_FAILED', 'Ollama ngắt kết nối giữa chừng. Vui lòng thử lại.');
    return answer;
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(config.ollamaUrl + path, { redirect: 'error', ...init });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      throw new AiError('AI_OFFLINE', 'Không kết nối được Ollama. Chạy pnpm ollama:up hoặc mở Ollama đã cài trên máy này.');
    }
    if (response.status === 404) throw new AiError('AI_MODEL_MISSING', 'Ollama không tìm thấy model này.');
    if (response.status === 503) throw new AiError('AI_BUSY', 'Ollama đang bận. Hãy đợi lượt chạy hiện tại hoàn thành rồi thử lại.');
    if (!response.ok) throw new AiError('AI_FAILED', 'Ollama không chạy được model này. Model có thể không hỗ trợ gọi công cụ.');
    return response;
  }
}
