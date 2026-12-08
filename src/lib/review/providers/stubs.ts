import type { ReviewProvider, ProviderGenerateRequest, ProviderGenerateResponse } from './types';
import type { ProviderName } from '../schemas';

class UnconfiguredProviderStub implements ReviewProvider {
  readonly name: ProviderName;
  readonly model: string;
  private readonly envVarHint: string;

  constructor(name: ProviderName, model: string, envVarHint: string) {
    this.name = name;
    this.model = model;
    this.envVarHint = envVarHint;
  }

  async generateStructuredJson(
    request: ProviderGenerateRequest
  ): Promise<ProviderGenerateResponse> {
    void request;
    throw new Error(
      `Provider "${this.name}" is currently a stub. Configure ${this.envVarHint} and implement its adapter in src/lib/review/providers/stubs.ts to enable it.`
    );
  }
}

export class OpenAIProviderStub extends UnconfiguredProviderStub {
  constructor() {
    super('openai', process.env.OPENAI_MODEL || 'gpt-4o-mini', 'OPENAI_API_KEY');
  }
}

export class ClaudeProviderStub extends UnconfiguredProviderStub {
  constructor() {
    super('claude', process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514', 'ANTHROPIC_API_KEY');
  }
}

export class OllamaProviderStub extends UnconfiguredProviderStub {
  constructor() {
    super('ollama', process.env.OLLAMA_MODEL || 'qwen2.5-coder:14b', 'OLLAMA_BASE_URL');
  }
}
