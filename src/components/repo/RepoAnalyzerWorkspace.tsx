'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  FolderGit2,
  GitBranch,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { parseRepoUrl } from '@/lib/review/githubSource';

const EXAMPLE_REPOS = [
  'https://github.com/me7Ayushrana/getmygit',
  'vercel/next.js',
  'facebook/react',
];

export function RepoAnalyzerWorkspace() {
  const router = useRouter();
  const [repoInput, setRepoInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = parseRepoUrl(repoInput);
    if (!parsed) {
      setError('Enter a valid GitHub repository URL (e.g. https://github.com/owner/repo) or owner/repo.');
      return;
    }

    setIsNavigating(true);
    router.push(`/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`);
  };

  return (
    <div className="max-w-4xl mx-auto pt-32 pb-20 px-4 sm:px-6 space-y-8">
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 text-xs font-mono">
          <FolderGit2 size={13} /> VISUAL ARCHITECTURE &amp; RISK ANALYSER
        </div>
        <h1 className="text-3xl sm:text-5xl font-display font-bold tracking-tight text-gray-900 dark:text-white">
          Repository Analyser
        </h1>
        <p className="text-sm sm:text-base text-gray-600 dark:text-zinc-400 max-w-2xl mx-auto">
          Paste any public or token-authorized GitHub repository link to explore its interactive architecture graph, structural intelligence, and security risk mapping.
        </p>
      </div>

      <form
        onSubmit={handleAnalyze}
        className="bg-white/85 dark:bg-[#09090b]/85 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-3xl p-6 sm:p-8 shadow-sm space-y-5"
      >
        <div>
          <label
            htmlFor="repo-analyzer-url"
            className="block text-xs font-mono uppercase tracking-wider text-gray-500 dark:text-zinc-400 mb-2.5"
          >
            GitHub Repository URL or owner/repo
          </label>
          <div className="relative flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 dark:text-zinc-500"
              />
              <input
                id="repo-analyzer-url"
                type="text"
                value={repoInput}
                onChange={(e) => {
                  setRepoInput(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="https://github.com/me7Ayushrana/getmygit"
                disabled={isNavigating}
                className="w-full rounded-2xl bg-gray-50 dark:bg-[#141418] border border-black/[0.08] dark:border-[#27272a] pl-11 pr-4 py-3.5 text-sm font-mono text-gray-900 dark:text-zinc-100 placeholder:text-gray-400 dark:placeholder:text-zinc-600 outline-none focus:border-blue-500/60 transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={isNavigating}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white text-sm font-semibold shadow-lg shadow-blue-600/20 disabled:opacity-60 transition-all shrink-0 cursor-pointer"
            >
              {isNavigating ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <span>Analyze Repo</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="text-xs font-mono text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-2.5"
          >
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <span className="font-mono text-gray-400 dark:text-zinc-500 uppercase text-[11px]">
            Quick Examples:
          </span>
          {EXAMPLE_REPOS.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setRepoInput(example);
                setError(null);
              }}
              className="px-3 py-1 rounded-lg font-mono text-[11px] bg-black/[0.04] dark:bg-white/[0.05] text-gray-700 dark:text-zinc-300 hover:bg-blue-500/10 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white/75 dark:bg-[#09090b]/75 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5 space-y-2">
          <GitBranch size={18} className="text-blue-500" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
            Architecture Blueprint
          </h2>
          <p className="text-xs text-gray-500 dark:text-zinc-400 leading-relaxed">
            Interactive folder-to-module dependency tree with code inspection and PNG export.
          </p>
        </div>

        <div className="bg-white/75 dark:bg-[#09090b]/75 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5 space-y-2">
          <Activity size={18} className="text-emerald-500" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
            Genuine Risk Mapping
          </h2>
          <p className="text-xs text-gray-500 dark:text-zinc-400 leading-relaxed">
            Calibrated High/Medium/Low perimeter checks with clickable step-by-step fix guides.
          </p>
        </div>

        <div className="bg-white/75 dark:bg-[#09090b]/75 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5 space-y-2">
          <ShieldAlert size={18} className="text-violet-500" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
            AI Risk Overlay
          </h2>
          <p className="text-xs text-gray-500 dark:text-zinc-400 leading-relaxed">
            Run a multi-pass Gemini audit directly over the architecture graph or open{' '}
            <Link href="/review" className="text-violet-500 hover:underline inline-flex items-center gap-0.5">
              <Sparkles size={11} /> AI Review
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
