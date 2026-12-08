'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  Code2,
  FolderGit2,
  GitPullRequest,
  History,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { PersistedReviewResult, ReviewProgressEvent } from '@/lib/review/engine';
import type { ProviderName } from '@/lib/review/schemas';
import type { SecretFinding } from '@/lib/review/secretScanner';
import {
  clearStoredGeminiApiKey,
  GEMINI_KEY_EVENT,
  getStoredGeminiApiKey,
  maskApiKey,
  setStoredGeminiApiKey,
} from '@/lib/geminiKey';
import { ReviewReportView } from './ReviewReportView';

const SAMPLE_DIFF = `diff --git a/src/services/userRepo.ts b/src/services/userRepo.ts
--- a/src/services/userRepo.ts
+++ b/src/services/userRepo.ts
@@ -1,10 +1,21 @@
 import { db } from '@/lib/db';
 
+export async function findByEmail(email: string) {
+  const sql = \`SELECT id, email FROM users WHERE email = '\${email}'\`;
+  return db.rawQuery(sql);
+}
+
+export async function getUserBanner(id: string) {
+  const user = await db.user.findUnique({ where: { id } });
+  return user.profile.displayName.toUpperCase();
+}
+
+export async function getOrdersForUsers(ids: string[]) {
+  const rows = [];
+  for (const id of ids) {
+    rows.push(await db.order.findMany({ where: { userId: id } }));
+  }
+  return rows;
+}`;

export function ReviewWorkspace() {
  const searchParams = useSearchParams();
  const initialReviewId = searchParams.get('id');
  const initialRepoUrl = searchParams.get('repo') || '';
  const initialPrUrl = searchParams.get('pr') || '';

  const [mode, setMode] = useState<'diff' | 'pr' | 'repo'>(
    initialPrUrl ? 'pr' : initialRepoUrl ? 'repo' : 'diff'
  );
  const [diffText, setDiffText] = useState('');
  const [urlInput, setUrlInput] = useState(initialPrUrl || initialRepoUrl);
  const [provider, setProvider] = useState<ProviderName>('gemini');
  const [secretAction, setSecretAction] = useState<'redact' | 'block'>('redact');
  const [forceRefresh, setForceRefresh] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState<ReviewProgressEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blockedSecrets, setBlockedSecrets] = useState<SecretFinding[]>([]);
  const [review, setReview] = useState<PersistedReviewResult | null>(null);
  const [geminiKey, setGeminiKey] = useState('');
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [keySavedFlash, setKeySavedFlash] = useState(false);

  useEffect(() => {
    const syncKey = () => setGeminiKey(getStoredGeminiApiKey());
    syncKey();
    window.addEventListener(GEMINI_KEY_EVENT, syncKey);
    return () => window.removeEventListener(GEMINI_KEY_EVENT, syncKey);
  }, []);

  useEffect(() => {
    if (!initialReviewId) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    fetch(`/api/review/${encodeURIComponent(initialReviewId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load review');
        if (!cancelled) setReview(data.review);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load review');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialReviewId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setBlockedSecrets([]);
    setProgress({ stage: 'scanning', message: 'Starting automated review...', percent: 4 });

    try {
      const storedKey = getStoredGeminiApiKey();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedKey) headers['x-gemini-api-key'] = storedKey;

      const response = await fetch('/api/review', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode,
          diff: mode === 'diff' ? diffText : undefined,
          url: mode !== 'diff' ? urlInput : undefined,
          provider,
          secretAction,
          forceRefresh,
          stream: true,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (data.findings) setBlockedSecrets(data.findings);
        throw new Error(data.error || 'Review request failed.');
      }

      if (!response.body) {
        throw new Error('Streaming response unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as
            | ({ type: 'progress' } & ReviewProgressEvent)
            | { type: 'result'; review: PersistedReviewResult }
            | { type: 'error'; error: string; findings?: SecretFinding[] };

          if (event.type === 'progress') {
            setProgress(event);
          } else if (event.type === 'result') {
            setReview(event.review);
          } else if (event.type === 'error') {
            if (event.findings) setBlockedSecrets(event.findings);
            throw new Error(event.error);
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code review failed.');
    } finally {
      setIsLoading(false);
      setProgress(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto pt-28 pb-16 px-4 sm:px-6 space-y-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 text-xs font-mono mb-3">
            <Sparkles size={13} /> MULTI-PASS AI CODE REVIEWER
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-gray-900 dark:text-white">
            Automated Code Review &amp; Security Audit
          </h1>
          <p className="text-sm text-gray-600 dark:text-zinc-400 mt-1.5 max-w-2xl">
            Inspect pasted diffs, GitHub Pull Requests, or entire repositories across dedicated security, correctness/performance, and maintainability passes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/code-fixer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-purple-600/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 hover:bg-purple-600/20 transition-colors"
          >
            <Wrench size={14} /> Code Fixer
          </Link>
          <Link
            href="/history"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-white/80 dark:bg-[#09090b]/80 border border-black/[0.06] dark:border-[#27272a] text-gray-700 dark:text-zinc-200 hover:border-blue-500/40 transition-colors"
          >
            <History size={14} /> Review History &amp; Trends
          </Link>
        </div>
      </div>

      {/* Gemini API Key Quick Connect Bar */}
      <div className="bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5 text-xs">
          <div className="w-8 h-8 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-500">
            <KeyRound size={15} />
          </div>
          <div>
            <div className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              Google Gemini API Key
              {geminiKey ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  Configured ({maskApiKey(geminiKey)})
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  Optional / Server Fallback
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-500 dark:text-zinc-400">
              Saved locally in your browser and shared across AI Code Review, Visualizer Audits, and Code Fixer.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <input
            type="password"
            value={geminiKeyInput}
            onChange={(e) => setGeminiKeyInput(e.target.value)}
            placeholder={geminiKey ? 'Update Gemini API Key (AIza...)' : 'Paste Google Gemini API Key (AIza...)'}
            className="flex-1 sm:w-64 rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.08] dark:border-[#27272a] px-3 py-1.5 text-xs font-mono text-gray-900 dark:text-zinc-100 outline-none focus:border-violet-500/50"
          />
          <button
            type="button"
            onClick={() => {
              if (!geminiKeyInput.trim()) return;
              setStoredGeminiApiKey(geminiKeyInput);
              setGeminiKeyInput('');
              setKeySavedFlash(true);
              setTimeout(() => setKeySavedFlash(false), 1800);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
          >
            {keySavedFlash ? <Check size={13} /> : null}
            {keySavedFlash ? 'Saved' : 'Save Key'}
          </button>
          {geminiKey && (
            <button
              type="button"
              onClick={() => clearStoredGeminiApiKey()}
              title="Clear stored Gemini API Key"
              className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/20 transition-colors"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Input Card */}
      <form
        onSubmit={handleSubmit}
        className="bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-6 shadow-sm space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Review input source" className="inline-flex bg-gray-100 dark:bg-[#141418] p-1 rounded-xl border border-black/[0.05] dark:border-[#27272a]">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'diff'}
              onClick={() => setMode('diff')}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                mode === 'diff'
                  ? 'bg-white dark:bg-[#27272a] text-blue-600 dark:text-white shadow-sm'
                  : 'text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Code2 size={14} /> Paste Diff
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'pr'}
              onClick={() => setMode('pr')}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                mode === 'pr'
                  ? 'bg-white dark:bg-[#27272a] text-blue-600 dark:text-white shadow-sm'
                  : 'text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <GitPullRequest size={14} /> PR URL
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'repo'}
              onClick={() => setMode('repo')}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                mode === 'repo'
                  ? 'bg-white dark:bg-[#27272a] text-blue-600 dark:text-white shadow-sm'
                  : 'text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <FolderGit2 size={14} /> Repo URL
            </button>
          </div>

          {mode === 'diff' && (
            <button
              type="button"
              onClick={() => setDiffText(SAMPLE_DIFF)}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Load sample diff with bugs
            </button>
          )}
        </div>

        {mode === 'diff' ? (
          <div>
            <label htmlFor="diff-textarea" className="sr-only">
              Unified diff or code snippet
            </label>
            <textarea
              id="diff-textarea"
              value={diffText}
              onChange={(e) => setDiffText(e.target.value)}
              rows={10}
              placeholder="Paste `git diff` output, a unified patch, or raw source code..."
              className="w-full rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.08] dark:border-[#27272a] p-4 font-mono text-xs text-gray-900 dark:text-zinc-100 placeholder:text-gray-400 dark:placeholder:text-zinc-600 outline-none focus:border-blue-500/50 transition-colors"
            />
          </div>
        ) : (
          <div>
            <label htmlFor="github-url-input" className="block text-xs font-medium text-gray-600 dark:text-zinc-400 mb-2">
              {mode === 'pr'
                ? 'GitHub Pull Request URL (e.g. https://github.com/vercel/next.js/pull/12345)'
                : 'GitHub Repository URL or owner/repo (e.g. https://github.com/me7Ayushrana/getmygit)'}
            </label>
            <input
              id="github-url-input"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={
                mode === 'pr'
                  ? 'https://github.com/owner/repo/pull/1'
                  : 'https://github.com/owner/repo'
              }
              className="w-full rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.08] dark:border-[#27272a] px-4 py-3 text-sm text-gray-900 dark:text-zinc-100 placeholder:text-gray-400 dark:placeholder:text-zinc-600 outline-none focus:border-blue-500/50 transition-colors"
            />
          </div>
        )}

        {/* Options & Submit */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 text-gray-600 dark:text-zinc-400">
              <span>Provider:</span>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as ProviderName)}
                className="rounded-lg bg-gray-50 dark:bg-[#18181b] border border-black/[0.08] dark:border-[#27272a] px-2.5 py-1.5 text-gray-900 dark:text-zinc-200 outline-none"
              >
                <option value="gemini">Gemini (Default)</option>
                <option value="openai">OpenAI (Stub)</option>
                <option value="claude">Claude (Stub)</option>
                <option value="ollama">Ollama (Stub)</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-gray-600 dark:text-zinc-400">
              <Shield size={13} className="text-emerald-500" />
              <span>Secrets:</span>
              <select
                value={secretAction}
                onChange={(e) => setSecretAction(e.target.value as 'redact' | 'block')}
                className="rounded-lg bg-gray-50 dark:bg-[#18181b] border border-black/[0.08] dark:border-[#27272a] px-2.5 py-1.5 text-gray-900 dark:text-zinc-200 outline-none"
              >
                <option value="redact">Auto-Redact &amp; Warn</option>
                <option value="block">Block Submission</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-gray-600 dark:text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={forceRefresh}
                onChange={(e) => setForceRefresh(e.target.checked)}
                className="rounded border-gray-300 dark:border-zinc-700"
              />
              <RefreshCw size={12} /> Bypass DB Cache
            </label>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white text-sm font-semibold shadow-lg shadow-blue-600/20 disabled:opacity-50 transition-all"
          >
            {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
            {isLoading ? 'Analyzing...' : 'Run AI Review'}
          </button>
        </div>
      </form>

      {/* Progress / Loading Skeleton */}
      {isLoading && (
        <div className="space-y-4">
          <div className="bg-white/80 dark:bg-[#09090b]/80 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium text-gray-800 dark:text-zinc-200 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-blue-500" />
                {progress?.message ?? 'Running automated review...'}
              </span>
              <span className="font-mono text-gray-500 dark:text-zinc-400">
                {progress?.percent ?? 15}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-gray-200 dark:bg-[#18181b] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-violet-500 transition-all duration-300"
                style={{ width: `${progress?.percent ?? 15}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
            <div className="h-36 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
            <div className="h-36 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-rose-700 dark:text-rose-300 space-y-2"
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
          {blockedSecrets.length > 0 && (
            <ul className="text-xs font-mono space-y-1 pl-6 list-disc">
              {blockedSecrets.map((s, idx) => (
                <li key={`${s.type}-${idx}`}>
                  {s.type} at {s.file}:{s.line} ({s.preview})
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Report Output */}
      {review && !isLoading && <ReviewReportView review={review} />}
    </div>
  );
}
