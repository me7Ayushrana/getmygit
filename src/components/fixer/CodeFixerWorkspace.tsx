'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTheme } from 'next-themes';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus, vs } from 'react-syntax-highlighter/dist/esm/styles/prism';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
  Wand2,
  Wrench,
} from 'lucide-react';
import {
  FIXER_LANGUAGES,
  runLocalCodeFixer,
  type CodeFixResult,
  type FixerLanguage,
} from '@/lib/codeFixer';
import {
  clearStoredGeminiApiKey,
  GEMINI_KEY_EVENT,
  getStoredGeminiApiKey,
  maskApiKey,
  setStoredGeminiApiKey,
} from '@/lib/geminiKey';

const SAMPLE_BY_LANGUAGE: Partial<Record<FixerLanguage, string>> = {
  typescript: `// TODO: clean this up before prod
import React from 'react';
import UnusedHelper from './unused';

/* multi-line legacy comment
   that explains nothing useful */
export async function fetchUserProfile(userId:string){
console.log("debugging userId:", userId);
debugger;
  if(userId){
if(userId.trim()!==''){
    const res = await fetch('/api/users/' + userId); // inline comment
    const data = await res.json();;
return data;
}
  }


  return null;
}`,
  python: `# Legacy script with messy indentation and comments
import os

"""
Old docstring block that should be stripped
when cleaning comments.
"""
def   calculate_total(items):
    total = 0   # running sum
    for item in items:
        if item > 0:
                total += item
    # return final value
    return total`,
  javascript: `// old helper
import lodash from 'lodash';

function processOrders(orders){
console.log('orders', orders);
if(orders.length===0){return [];}
/* filter active orders */
const result=[];
for(let i=0;i<orders.length;i++){
if(orders[i].active){result.push(orders[i]);}
}
return result;
}`,
  sql: `-- messy query
select id, email, created_at from users where active = 1 and role = 'admin' order by created_at desc limit 25;`,
};

function mapHighlighterLang(lang: Exclude<FixerLanguage, 'auto'>): string {
  if (lang === 'cpp') return 'cpp';
  if (lang === 'csharp') return 'csharp';
  if (lang === 'html') return 'markup';
  return lang;
}

export function CodeFixerWorkspace() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  const [language, setLanguage] = useState<FixerLanguage>('auto');
  const [sourceCode, setSourceCode] = useState('');
  const [removeComments, setRemoveComments] = useState(true);
  const [removeUnnecessaryData, setRemoveUnnecessaryData] = useState(true);
  const [fixStructure, setFixStructure] = useState(true);

  const [result, setResult] = useState<(CodeFixResult & { usedAi?: boolean; model?: string }) | null>(null);
  const [isProcessingAi, setIsProcessingAi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Google Gemini API Key state
  const [geminiKey, setGeminiKey] = useState('');
  const [keyDraft, setKeyDraft] = useState('');
  const [showKeyDraft, setShowKeyDraft] = useState(false);
  const [keySavedFlash, setKeySavedFlash] = useState(false);

  useEffect(() => {
    setMounted(true);
    const syncKey = () => setGeminiKey(getStoredGeminiApiKey());
    syncKey();
    window.addEventListener(GEMINI_KEY_EVENT, syncKey);

    try {
      const prefill = sessionStorage.getItem('getmygit-fixer-prefill');
      if (prefill) {
        setSourceCode(prefill);
        sessionStorage.removeItem('getmygit-fixer-prefill');
      }
    } catch {
      // ignore storage errors
    }

    return () => window.removeEventListener(GEMINI_KEY_EVENT, syncKey);
  }, []);

  useEffect(() => {
    if (!result || result.usedAi || !sourceCode.trim()) return;
    const updated = runLocalCodeFixer(sourceCode, {
      language,
      removeComments,
      removeUnnecessaryData,
      fixStructure,
    });
    setResult({ ...updated, usedAi: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, removeComments, removeUnnecessaryData, fixStructure]);

  const lineCount = useMemo(
    () => (sourceCode ? sourceCode.replace(/\r\n/g, '\n').split('\n').length : 0),
    [sourceCode]
  );

  const handleLoadSample = () => {
    const sample =
      SAMPLE_BY_LANGUAGE[language] ?? SAMPLE_BY_LANGUAGE.typescript ?? '';
    setSourceCode(sample);
    setError(null);
  };

  const handleLocalFix = () => {
    setError(null);
    if (!sourceCode.trim()) {
      setError('Paste some source code on the left before fixing.');
      return;
    }
    const output = runLocalCodeFixer(sourceCode, {
      language,
      removeComments,
      removeUnnecessaryData,
      fixStructure,
    });
    setResult({ ...output, usedAi: false });
  };

  const handleAiFix = async () => {
    setError(null);
    if (!sourceCode.trim()) {
      setError('Paste some source code on the left before running AI refactor.');
      return;
    }

    setIsProcessingAi(true);
    try {
      const activeKey = getStoredGeminiApiKey() || keyDraft.trim();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (activeKey) headers['x-gemini-api-key'] = activeKey;

      const res = await fetch('/api/code-fixer', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          code: sourceCode,
          language,
          mode: 'ai',
          removeComments,
          removeUnnecessaryData,
          fixStructure,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || 'Failed to run Gemini Code Fixer.');
      }
      setResult(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Code Fixer failed.');
    } finally {
      setIsProcessingAi(false);
    }
  };

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyDraft.trim()) return;
    setStoredGeminiApiKey(keyDraft);
    setKeyDraft('');
    setKeySavedFlash(true);
    setTimeout(() => setKeySavedFlash(false), 1800);
  };

  const handleCopy = async () => {
    if (!result?.fixedCode) return;
    try {
      await navigator.clipboard.writeText(result.fixedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    if (!result?.fixedCode) return;
    const ext =
      FIXER_LANGUAGES.find((l) => l.value === result.detectedLanguage)?.ext ?? 'txt';
    const blob = new Blob([result.fixedCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cleaned-code.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isDark = mounted && resolvedTheme === 'dark';

  return (
    <div className="max-w-7xl mx-auto pt-28 pb-16 px-4 sm:px-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 text-xs font-mono mb-3">
            <Wrench size={13} /> AUTOMATED CODE CLEANER &amp; STRUCTURER
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-gray-900 dark:text-white">
            Professional Code Fixer
          </h1>
          <p className="text-sm text-gray-600 dark:text-zinc-400 mt-1.5 max-w-2xl">
            Paste code in any language to strip all comments, remove unnecessary debug statements and dead clutter, and normalize structure cleanly — locally or powered by your Google Gemini API key.
          </p>
        </div>
      </div>

      {/* Google Gemini API Key Card */}
      <div className="bg-white/85 dark:bg-[#09090b]/85 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-500 shrink-0">
              <KeyRound size={18} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                  Google Gemini API Key
                </h2>
                {geminiKey ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    ACTIVE ({maskApiKey(geminiKey)})
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-zinc-500/10 text-gray-600 dark:text-zinc-400 border border-black/[0.06] dark:border-white/10">
                    LOCAL MODE READY · ADD KEY FOR AI
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">
                Stored locally in your browser and automatically enabled for Code Fixer AI, AI Code Review, and Repository Audits.{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="text-violet-600 dark:text-violet-400 hover:underline font-medium"
                >
                  Get a Gemini API Key ↗
                </a>
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveKey} className="flex items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-72">
              <input
                type={showKeyDraft ? 'text' : 'password'}
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                placeholder={geminiKey ? 'Replace Gemini API key...' : 'Enter Gemini API key (AIza...)'}
                className="w-full rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.08] dark:border-[#27272a] pl-3 pr-9 py-2 text-xs font-mono text-gray-900 dark:text-zinc-100 outline-none focus:border-violet-500/50"
              />
              <button
                type="button"
                onClick={() => setShowKeyDraft((v) => !v)}
                aria-label="Toggle API key visibility"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-zinc-200"
              >
                {showKeyDraft ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors shrink-0"
            >
              {keySavedFlash ? <Check size={14} /> : null}
              {keySavedFlash ? 'Saved' : 'Save Key'}
            </button>
            {geminiKey && (
              <button
                type="button"
                onClick={() => clearStoredGeminiApiKey()}
                title="Remove saved Gemini API Key"
                className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/20 transition-colors"
              >
                <Trash2 size={14} />
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-white/85 dark:bg-[#09090b]/85 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-700 dark:text-zinc-300">
            <Code2 size={14} className="text-blue-500" />
            <span>Language:</span>
            <select
              aria-label="Select programming language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as FixerLanguage)}
              className="rounded-xl bg-gray-50 dark:bg-[#18181b] border border-black/[0.08] dark:border-[#27272a] px-3 py-1.5 text-xs font-medium text-gray-900 dark:text-zinc-100 outline-none focus:border-blue-500/50"
            >
              {FIXER_LANGUAGES.map((lang) => (
                <option key={lang.value} value={lang.value}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={removeComments}
              onChange={(e) => setRemoveComments(e.target.checked)}
              className="rounded border-gray-300 dark:border-zinc-700"
            />
            <span>Remove All Comments</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={removeUnnecessaryData}
              onChange={(e) => setRemoveUnnecessaryData(e.target.checked)}
              className="rounded border-gray-300 dark:border-zinc-700"
            />
            <span>Remove Unnecessary Data</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-gray-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={fixStructure}
              onChange={(e) => setFixStructure(e.target.checked)}
              className="rounded border-gray-300 dark:border-zinc-700"
            />
            <span>Fix Code Structure</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleLoadSample}
            className="px-3 py-2 rounded-xl text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 transition-colors"
          >
            Load Messy Sample
          </button>

          <button
            type="button"
            onClick={handleLocalFix}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            <Wand2 size={14} /> Clean &amp; Fix Code
          </button>

          <button
            type="button"
            onClick={handleAiFix}
            disabled={isProcessingAi}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white text-xs font-semibold shadow-lg shadow-violet-600/20 disabled:opacity-50 transition-all"
          >
            {isProcessingAi ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            {isProcessingAi ? 'Refactoring with Gemini...' : 'AI Deep Fix (Gemini)'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-5 py-3.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2.5"
        >
          <AlertTriangle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Dual Pane Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Input Code */}
        <div className="bg-white/85 dark:bg-[#09090b]/85 border border-black/[0.06] dark:border-[#27272a] rounded-2xl overflow-hidden flex flex-col shadow-sm min-h-[460px]">
          <div className="px-4 py-3 border-b border-black/[0.06] dark:border-[#27272a] flex items-center justify-between bg-gray-50/70 dark:bg-[#121216]">
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-zinc-200">
              <span>Original Code Input</span>
              <span className="font-mono text-[11px] text-gray-500 dark:text-zinc-500">
                ({lineCount} lines · {sourceCode.length.toLocaleString()} chars)
              </span>
            </div>
            {sourceCode && (
              <button
                type="button"
                onClick={() => {
                  setSourceCode('');
                  setResult(null);
                  setError(null);
                }}
                className="text-xs text-gray-500 hover:text-rose-500 transition-colors"
              >
                Clear
              </button>
            )}
          </div>

          <textarea
            aria-label="Paste source code to fix"
            value={sourceCode}
            onChange={(e) => setSourceCode(e.target.value)}
            placeholder="Paste your messy code here (any language — TypeScript, Python, Java, C++, Go, SQL, HTML, CSS, JSON...)..."
            spellCheck={false}
            className="flex-1 w-full p-4 bg-transparent font-mono text-xs leading-relaxed text-gray-900 dark:text-zinc-100 placeholder:text-gray-400 dark:placeholder:text-zinc-600 outline-none resize-none min-h-[400px]"
          />
        </div>

        {/* Right: Fixed Code Output */}
        <div className="bg-white/85 dark:bg-[#09090b]/85 border border-black/[0.06] dark:border-[#27272a] rounded-2xl overflow-hidden flex flex-col shadow-sm min-h-[460px]">
          <div className="px-4 py-3 border-b border-black/[0.06] dark:border-[#27272a] flex flex-wrap items-center justify-between gap-2 bg-gray-50/70 dark:bg-[#121216]">
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-zinc-200">
              <span>Professional Cleaned Output</span>
              {result && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  {result.detectedLanguage}
                  {result.usedAi ? ' · Gemini AI' : ' · Local'}
                </span>
              )}
            </div>

            {result?.fixedCode && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
                >
                  <Download size={12} /> Export
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-auto bg-white dark:bg-[#09090b]" data-lenis-prevent>
            {result ? (
              <SyntaxHighlighter
                language={mapHighlighterLang(result.detectedLanguage)}
                style={isDark ? vscDarkPlus : vs}
                customStyle={{
                  margin: 0,
                  padding: '1rem',
                  fontSize: '12px',
                  lineHeight: '1.6',
                  background: 'transparent',
                  minHeight: '400px',
                }}
                showLineNumbers
              >
                {result.fixedCode}
              </SyntaxHighlighter>
            ) : (
              <div className="h-full min-h-[400px] flex flex-col items-center justify-center p-8 text-center text-gray-400 dark:text-zinc-600">
                <Wand2 size={36} className="mb-3 opacity-40" />
                <p className="text-sm font-medium text-gray-600 dark:text-zinc-400">
                  Your cleaned, comment-free, structured code will appear here
                </p>
                <p className="text-xs mt-1 max-w-xs">
                  Select a language and click <strong>Clean &amp; Fix Code</strong> for instant cleanup, or <strong>AI Deep Fix (Gemini)</strong> for full structural refactoring.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Transformation Stats Summary */}
      {result && (
        <div className="bg-white/85 dark:bg-[#09090b]/85 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5 shadow-sm space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.05] dark:border-[#27272a] p-3">
              <div className="text-[10px] font-mono uppercase text-gray-500 dark:text-zinc-500">
                Original Lines
              </div>
              <div className="text-lg font-bold font-mono text-gray-900 dark:text-white">
                {result.stats.originalLines}
              </div>
            </div>
            <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.05] dark:border-[#27272a] p-3">
              <div className="text-[10px] font-mono uppercase text-gray-500 dark:text-zinc-500">
                Cleaned Lines
              </div>
              <div className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {result.stats.fixedLines}
              </div>
            </div>
            <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.05] dark:border-[#27272a] p-3">
              <div className="text-[10px] font-mono uppercase text-gray-500 dark:text-zinc-500">
                Comments Stripped
              </div>
              <div className="text-lg font-bold font-mono text-blue-600 dark:text-blue-400">
                {result.stats.commentsRemoved}
              </div>
            </div>
            <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.05] dark:border-[#27272a] p-3">
              <div className="text-[10px] font-mono uppercase text-gray-500 dark:text-zinc-500">
                Engine Used
              </div>
              <div className="text-sm font-bold font-mono text-purple-600 dark:text-purple-400 mt-0.5">
                {result.usedAi ? result.model || 'Gemini AI' : 'Local Structurer'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl bg-gray-50/70 dark:bg-[#121216] border border-black/[0.05] dark:border-[#27272a] p-4">
              <h3 className="font-mono font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400 mb-2">
                Unnecessary Data Removed
              </h3>
              {result.stats.unnecessaryItemsRemoved.length > 0 ? (
                <ul className="list-disc list-inside space-y-1 text-gray-700 dark:text-zinc-300">
                  {result.stats.unnecessaryItemsRemoved.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-gray-500 dark:text-zinc-500">No redundant debug code or unused imports detected.</p>
              )}
            </div>

            <div className="rounded-xl bg-gray-50/70 dark:bg-[#121216] border border-black/[0.05] dark:border-[#27272a] p-4">
              <h3 className="font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2">
                Structural Improvements
              </h3>
              {result.stats.structuralImprovements.length > 0 ? (
                <ul className="list-disc list-inside space-y-1 text-gray-700 dark:text-zinc-300">
                  {result.stats.structuralImprovements.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-gray-500 dark:text-zinc-500">Structure already clean.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
