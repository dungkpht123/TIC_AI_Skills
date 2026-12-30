import Anthropic from '@anthropic-ai/sdk';
import { Injectable } from '@nestjs/common';
import { type AgentTask, AiError, type ModelAdapter } from './model-adapter.ts';

const STOPPED: Record<string, string> = {
  max_tokens: 'Câu trả lời vượt giới hạn độ dài. Hãy chia nhỏ yêu cầu.',
  model_context_window_exceeded: 'Yêu cầu cần đọc quá nhiều file. Hãy chia nhỏ yêu cầu.',
  refusal: 'Claude từ chối yêu cầu này vì lý do an toàn.',
};

/** Credentials come from ANTHROPIC_API_KEY or an `ant auth login` profile. They are never stored or shown. */
@Injectable()
export class ClaudeAdapter implements ModelAdapter {
  private readonly client = new Anthropic();

  async check(model: string) {
    try { await this.client.models.retrieve(model); } catch (error) { throw explain(error); }
  }

  async run({ model, system, prompt, tools, call, onTurn, signal }: AgentTask): Promise<string> {
    // The history only grows: Claude's thinking blocks are valid only in the conversation that produced them.
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: prompt }];
    let retries = 0;
    for (;;) {
      let message: Anthropic.Beta.BetaMessage;
      try {
        message = await this.client.beta.messages.stream({
          model, system, messages, max_tokens: 64_000, output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral' },
          tools: tools.map(({ name, description, schema }) => ({ name, description, input_schema: schema, eager_input_streaming: true })),
          // When a safety check declines a harmless request, the API retries it on another Claude model.
          betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        }, { signal }).finalMessage();
        retries = 0;
      } catch (error) {
        // Neither a dropped stream nor unreadable tool input is an APIError; asking again is safe, as nothing ran.
        if (signal.aborted || error instanceof Anthropic.APIError || error instanceof Anthropic.CredentialsError || retries++ >= 2) throw explain(error);
        continue;
      }
      const { usage } = message;
      await onTurn({ inputTokens: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0), outputTokens: usage.output_tokens });
      messages.push({ role: 'assistant', content: message.content });
      if (message.stop_reason === 'pause_turn') continue;
      if (message.stop_reason === 'end_turn') return message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n').trim();
      // Any other stop can leave a tool call cut off in the middle, which must not run.
      if (message.stop_reason !== 'tool_use') throw new AiError('AI_STOPPED', STOPPED[message.stop_reason ?? ''] ?? 'Claude dừng giữa chừng. Vui lòng thử lại.');

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const block of message.content) {
        if (block.type !== 'tool_use') continue;
        const { text, isError } = await call(block.name, block.input);
        results.push({ type: 'tool_result', tool_use_id: block.id, content: text, is_error: isError });
      }
      messages.push({ role: 'user', content: results });
    }
  }
}

function explain(error: unknown): unknown {
  if (error instanceof Anthropic.APIUserAbortError) return error;
  if (error instanceof Anthropic.CredentialsError) return new AiError('AI_NOT_CONFIGURED', 'Chưa có khoá Claude. Đặt ANTHROPIC_API_KEY trong apps/api/.env rồi khởi động lại API.');
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return new AiError('AI_NOT_CONFIGURED', 'Claude không chấp nhận khoá đang dùng. Hãy kiểm tra ANTHROPIC_API_KEY.');
  if (error instanceof Anthropic.NotFoundError) return new AiError('AI_MODEL_MISSING', 'Claude không có model này. Hãy kiểm tra model ID ở trang AI Sources.');
  if (error instanceof Anthropic.RateLimitError) return new AiError('AI_BUSY', 'Tài khoản Claude đã chạm giới hạn lượt gọi. Vui lòng thử lại sau.');
  if (error instanceof Anthropic.PaymentRequiredError) return new AiError('AI_NO_CREDIT', 'Tài khoản Claude không đủ số dư.');
  if (error instanceof Anthropic.APIConnectionError) return new AiError('AI_OFFLINE', 'Không kết nối được Claude. Hãy kiểm tra mạng.');
  if (error instanceof Anthropic.BadRequestError) return new AiError('AI_REJECTED', 'Claude không nhận yêu cầu này. Hãy kiểm tra số dư tài khoản và model ID.');
  if (error instanceof Anthropic.APIError) return new AiError('AI_FAILED', 'Dịch vụ Claude đang gặp lỗi. Vui lòng thử lại sau.');
  return error;
}
