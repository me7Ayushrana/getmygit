'use client';

const STORAGE_KEY = 'getmygit-gemini-api-key';
export const GEMINI_KEY_EVENT = 'getmygit:gemini-key-changed';

export function getStoredGeminiApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(apiKey: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = apiKey.trim();
  try {
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent(GEMINI_KEY_EVENT, { detail: { hasKey: Boolean(trimmed) } }));
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredGeminiApiKey(): void {
  setStoredGeminiApiKey('');
}

export function maskApiKey(apiKey: string): string {
  if (!apiKey) return '';
  if (apiKey.length <= 10) return '••••••••';
  return `${apiKey.slice(0, 6)}••••••${apiKey.slice(-4)}`;
}
