import { GoogleGenAI } from '@google/genai';
import type { ReviewProvider, ProviderGenerateRequest, ProviderGenerateResponse } from './types';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-2.5-flash',
] as const;

export function isModelNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('no longer available') ||
    msg.includes('is not found')
  );
}

export class GeminiProvider implements ReviewProvider {
  readonly name = 'gemini' as const;
  model: string;
  private readonly apiKey: string;
  private readonly client: GoogleGenAI;

  constructor(model?: string, apiKey?: string) {
    const resolvedKey = (apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
    if (!resolvedKey) {
      throw new Error(
        'GEMINI_API_KEY is not configured. Add your Google Gemini API key in the UI or server environment variables.'
      );
    }
    this.apiKey = resolvedKey;
    this.model =
      (model ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
    this.client = new GoogleGenAI({ apiKey: this.apiKey });
  }

  async generateStructuredJson(
    request: ProviderGenerateRequest
  ): Promise<ProviderGenerateResponse> {
    const candidates = Array.from(new Set([this.model, ...GEMINI_FALLBACK_MODELS]));
    let lastError: unknown;

    for (let i = 0; i < candidates.length; i++) {
      const candidateModel = candidates[i];
      try {
        const response = await this.client.models.generateContent({
          model: candidateModel,
          contents: request.userPrompt,
          config: {
            systemInstruction: request.systemInstruction,
            responseMimeType: 'application/json',
            responseJsonSchema: request.jsonSchema,
            temperature: request.temperature ?? 0.1,
          },
        });

        this.model = candidateModel;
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
      } catch (err) {
        lastError = err;
        if (i < candidates.length - 1 && isModelNotFoundError(err)) {
          continue;
        }
        throw err;
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Gemini request failed.');
  }
}
