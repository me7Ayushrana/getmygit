import { GoogleGenAI } from '@google/genai';
import type { ReviewProvider, ProviderGenerateRequest, ProviderGenerateResponse } from './types';

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export class GeminiProvider implements ReviewProvider {
  readonly name = 'gemini' as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly client: GoogleGenAI;

  constructor(model?: string, apiKey?: string) {
    const resolvedKey = (apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
    if (!resolvedKey) {
      throw new Error(
        'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY to your server environment variables.'
      );
    }
    this.apiKey = resolvedKey;
    this.model = (model ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    this.client = new GoogleGenAI({ apiKey: this.apiKey });
  }

  async generateStructuredJson(
    request: ProviderGenerateRequest
  ): Promise<ProviderGenerateResponse> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: request.userPrompt,
      config: {
        systemInstruction: request.systemInstruction,
        responseMimeType: 'application/json',
        responseJsonSchema: request.jsonSchema,
        temperature: request.temperature ?? 0.1,
      },
    });

    const text = response.text ?? '';
    const usageMeta = response.usageMetadata;

    return {
      text,
      usage: {
        inputTokens: usageMeta?.promptTokenCount ?? 0,
        outputTokens: usageMeta?.candidatesTokenCount ?? 0,
        totalTokens: usageMeta?.totalTokenCount ?? 0,
      },
    };
  }
}
