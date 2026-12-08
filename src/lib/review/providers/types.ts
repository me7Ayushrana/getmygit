import type { ProviderName } from '../schemas';

export interface ProviderGenerateRequest {
  systemInstruction: string;
  userPrompt: string;
  jsonSchema: Record<string, unknown>;
  temperature?: number;
}

export interface ProviderUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface ProviderGenerateResponse {
  text: string;
  usage: ProviderUsage;
}

export interface ReviewProvider {
  readonly name: ProviderName;
  readonly model: string;
  generateStructuredJson(request: ProviderGenerateRequest): Promise<ProviderGenerateResponse>;
}
