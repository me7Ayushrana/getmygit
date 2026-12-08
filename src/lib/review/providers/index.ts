import type { ProviderName } from '../schemas';
import type { ReviewProvider } from './types';
import { GeminiProvider } from './gemini';
import { OpenAIProviderStub, ClaudeProviderStub, OllamaProviderStub } from './stubs';

export type { ReviewProvider, ProviderGenerateRequest, ProviderGenerateResponse, ProviderUsage } from './types';

export function getReviewProvider(
  providerName: ProviderName = 'gemini',
  apiKey?: string
): ReviewProvider {
  switch (providerName) {
    case 'gemini':
      return new GeminiProvider(undefined, apiKey);
    case 'openai':
      return new OpenAIProviderStub();
    case 'claude':
      return new ClaudeProviderStub();
    case 'ollama':
      return new OllamaProviderStub();
    default: {
      const exhaustiveCheck: never = providerName;
      throw new Error(`Unsupported review provider: ${String(exhaustiveCheck)}`);
    }
  }
}
