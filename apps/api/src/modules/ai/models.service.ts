import { Injectable } from '@nestjs/common';
import { rule } from '../../common/errors.ts';
import type { AiModel, AiProvider } from '../../generated/prisma/client.ts';
import { ClaudeAdapter } from './claude.adapter.ts';
import type { ModelAdapter } from './model-adapter.ts';
import { OllamaAdapter } from './ollama.adapter.ts';

/** Finds who can talk to a registered model. There is no silent switch to another model. */
@Injectable()
export class ModelsService {
  constructor(private readonly claude: ClaudeAdapter, private readonly ollama: OllamaAdapter) {}

  adapterFor(model: (AiModel & { provider: AiProvider }) | null): { adapter: ModelAdapter; identifier: string; isLocal: boolean } {
    if (!model) return rule('Agent này chưa được phân công model. Hãy phân công ở trang AI Sources.', 'MODEL_MISSING');
    if (!model.enabled || !model.provider.enabled) return rule('Model của Agent này đang tắt. Hãy bật lại ở trang AI Sources.', 'MODEL_DISABLED');
    if (!model.modelIdentifier) return rule('Model này chưa có model ID. Hãy bổ sung ở trang AI Sources.', 'MODEL_MISSING');
    const isLocal = model.provider.slug === 'ollama';
    const adapter = isLocal ? this.ollama : model.provider.slug === 'anthropic' ? this.claude : null;
    if (!adapter) return rule(`Studio chưa kết nối được ${model.provider.name}. Hiện dùng được Claude và Ollama.`, 'PROVIDER_UNSUPPORTED');
    return { adapter, identifier: model.modelIdentifier, isLocal };
  }
}
