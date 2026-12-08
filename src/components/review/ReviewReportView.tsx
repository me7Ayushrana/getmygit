'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode,
  GitBranch,
  Info,
  Layers,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { PersistedIssue, PersistedReviewResult } from '@/lib/review/engine';
import type { IssueCategory, IssueSeverity } from '@/lib/review/schemas';
import { HealthScoreGauge } from './HealthScoreGauge';
import { SideBySideDiffViewer } from './SideBySideDiffViewer';

interface ReviewReportViewProps {
  review: PersistedReviewResult;
}

const DEFAULT_IMPACT_BY_CATEGORY: Record<IssueCategory, string> = {
  security:
    'Creates an exploitable trust-boundary weakness that could allow unauthorized access, data leakage, or injection.',
  bug: 'Can trigger runtime exceptions, incorrect application state, or silent failures under edge-case inputs.',
  performance:
    'Introduces unnecessary latency, memory pressure, or redundant I/O that degrades scalability under load.',
  maintainability:
    'Increases coupling and cognitive load, making future changes slower and more error-prone.',
  style:
    'Reduces code readability and consistency across the codebase, complicating reviews and onboarding.',
  testing:
    'Leaves critical branches or failure paths unverified, increasing the chance of regressions in production.',
};

function getIssueRemediation(issue: PersistedIssue): {
  explanation: string;
  impact: string;
  steps: string[];
} {
  const location =
    issue.line_start !== null
      ? `${issue.file}:${issue.line_start}${issue.line_end && issue.line_end !== issue.line_start ? `-${issue.line_end}` : ''}`
      : issue.file;

  const explanation =
    issue.detailed_explanation?.trim() ||
    `In ${location}, this ${issue.severity}-severity ${issue.category} issue occurs because: ${issue.description} Review the highlighted evidence snippet to see how data flows through this block.`;

  const impact = issue.impact?.trim() || DEFAULT_IMPACT_BY_CATEGORY[issue.category];

  const steps =
    issue.how_to_fix && issue.how_to_fix.length > 0
      ? issue.how_to_fix
      : [
          `Open ${location} and locate the code matching the evidence snippet.`,
          issue.suggested_fix
            ? 'Apply the suggested patch below (or adapt the replacement pattern to match surrounding types).'
            : `Refactor the ${issue.category} pattern to guard inputs, handle errors explicitly, and remove unsafe assumptions.`,
          'Run your test suite and linter to confirm the fix introduces no regressions.',
        ];

  return { explanation, impact, steps };
}

export function ReviewReportView({ review }: ReviewReportViewProps) {
  const [severityFilter, setSeverityFilter] = useState<'all' | IssueSeverity>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'issues' | 'diff' | 'refactorings'>('issues');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedIssueIds, setExpandedIssueIds] = useState<Set<string>>(() => new Set());

  const counts = useMemo(() => {
    return {
      all: review.issues.length,
      critical: review.issues.filter((i) => i.severity === 'critical').length,
      warning: review.issues.filter((i) => i.severity === 'warning').length,
      info: review.issues.filter((i) => i.severity === 'info').length,
    };
  }, [review.issues]);

  const categories = useMemo(() => {
    return Array.from(new Set(review.issues.map((i) => i.category)));
  }, [review.issues]);

  const uniqueFilesCount = useMemo(() => {
    return new Set(review.issues.map((i) => i.file)).size;
  }, [review.issues]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const issue of review.issues) {
      map.set(issue.category, (map.get(issue.category) ?? 0) + 1);
    }
    return Array.from(map.entries());
  }, [review.issues]);

  const filteredIssues = useMemo(() => {
    return review.issues.filter((issue) => {
      if (severityFilter !== 'all' && issue.severity !== severityFilter) return false;
      if (categoryFilter !== 'all' && issue.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          issue.file.toLowerCase().includes(q) ||
          issue.description.toLowerCase().includes(q) ||
          issue.evidence.toLowerCase().includes(q) ||
          (issue.detailed_explanation?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [review.issues, severityFilter, categoryFilter, searchQuery]);

  const toggleIssueExpanded = (id: string) => {
    setExpandedIssueIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAllFiltered = () => {
    setExpandedIssueIds(new Set(filteredIssues.map((i) => i.id)));
  };

  const collapseAll = () => {
    setExpandedIssueIds(new Set());
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      {/* Secret Warning Banner */}
      {review.secretsFound.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-800 dark:text-amber-300"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-500" />
            <div>
              <h4 className="text-sm font-semibold">
                {review.secretsFound.length} Secret(s) Redacted Before AI Analysis
              </h4>
              <p className="text-xs mt-1 opacity-90">
                Sensitive credentials were automatically masked with <code>[REDACTED:&lt;TYPE&gt;]</code> before sending code to the provider:
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {review.secretsFound.map((secret, idx) => (
                  <li
                    key={`${secret.type}-${secret.line}-${idx}`}
                    className="px-2 py-0.5 rounded bg-amber-500/20 text-[11px] font-mono"
                  >
                    {secret.type} ({secret.file}:{secret.line} → {secret.preview})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Health Score & Actions Bar */}
      <HealthScoreGauge
        score={review.healthScore}
        latestRun={review.latestRun}
        cacheHit={review.cacheHit}
      />

      {/* Executive Summary + Expanded Coverage + Export Actions */}
      <div className="bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-gray-500 dark:text-zinc-400">
              <span>{review.sourceType}</span>
              <span>•</span>
              <span>{review.sourceLabel}</span>
            </div>
            <h2 className="text-lg font-display font-bold text-gray-900 dark:text-white mt-1">
              Executive Summary &amp; Coverage Breakdown
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {review.owner && review.repo && (
              <Link
                href={`/${review.owner}/${review.repo}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-purple-600/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 hover:bg-purple-600/20 transition-colors"
              >
                <GitBranch size={14} /> Architecture Risk Overlay
              </Link>
            )}
            <a
              href={`/api/review/${review.id}/export?format=md`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 hover:bg-blue-600/20 transition-colors"
            >
              <Download size={14} /> Markdown
            </a>
            <a
              href={`/api/review/${review.id}/export?format=sarif`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-600/20 transition-colors"
            >
              <Download size={14} /> SARIF 2.1
            </a>
          </div>
        </div>

        <p className="text-sm text-gray-700 dark:text-zinc-300 leading-relaxed">
          {review.summary}
        </p>

        {/* Expanded Review Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.05] dark:border-[#27272a] p-3">
            <div className="text-[10px] font-mono uppercase text-gray-500 dark:text-zinc-500">
              Total Findings
            </div>
            <div className="text-lg font-bold font-mono text-gray-900 dark:text-white mt-0.5">
              {review.issues.length}
            </div>
          </div>
          <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.05] dark:border-[#27272a] p-3">
            <div className="text-[10px] font-mono uppercase text-gray-500 dark:text-zinc-500">
              Files Impacted
            </div>
            <div className="text-lg font-bold font-mono text-gray-900 dark:text-white mt-0.5">
              {uniqueFilesCount}
            </div>
          </div>
          <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.05] dark:border-[#27272a] p-3">
            <div className="text-[10px] font-mono uppercase text-gray-500 dark:text-zinc-500">
              Refactorings
            </div>
            <div className="text-lg font-bold font-mono text-gray-900 dark:text-white mt-0.5">
              {review.refactorings.length}
            </div>
          </div>
          <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.05] dark:border-[#27272a] p-3">
            <div className="text-[10px] font-mono uppercase text-gray-500 dark:text-zinc-500">
              Diff Size
            </div>
            <div className="text-lg font-bold font-mono text-gray-900 dark:text-white mt-0.5">
              {review.diffContent.split('\n').length.toLocaleString()} lines
            </div>
          </div>
        </div>

        {categoryBreakdown.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-mono text-gray-500 dark:text-zinc-500">
              Categories:
            </span>
            {categoryBreakdown.map(([cat, count]) => (
              <span
                key={cat}
                className="px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-black/[0.04] dark:bg-white/[0.06] text-gray-700 dark:text-zinc-300"
              >
                {cat}: {count}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* View Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-gray-100 dark:bg-[#141418] p-1 rounded-xl border border-black/[0.06] dark:border-[#27272a]">
          <button
            type="button"
            onClick={() => setActiveTab('issues')}
            className={`px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-all ${
              activeTab === 'issues'
                ? 'bg-white dark:bg-[#27272a] text-gray-900 dark:text-white shadow-sm'
                : 'text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            <Layers size={14} /> Issues ({review.issues.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('diff')}
            className={`px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-all ${
              activeTab === 'diff'
                ? 'bg-white dark:bg-[#27272a] text-gray-900 dark:text-white shadow-sm'
                : 'text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            <FileCode size={14} /> Side-by-Side Diff
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('refactorings')}
            className={`px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-all ${
              activeTab === 'refactorings'
                ? 'bg-white dark:bg-[#27272a] text-gray-900 dark:text-white shadow-sm'
                : 'text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            <Sparkles size={14} /> Refactorings ({review.refactorings.length})
          </button>
        </div>

        {activeTab === 'issues' && filteredIssues.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={expandAllFiltered}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-black/[0.04] dark:bg-white/[0.05] text-gray-700 dark:text-zinc-300 hover:bg-black/[0.08] dark:hover:bg-white/[0.1]"
            >
              Expand All Fixes
            </button>
            {expandedIssueIds.size > 0 && (
              <button
                type="button"
                onClick={collapseAll}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white"
              >
                Collapse All
              </button>
            )}
          </div>
        )}
      </div>

      {activeTab === 'issues' && (
        <div className="space-y-4">
          {/* Severity & Category Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white/70 dark:bg-[#09090b]/70 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'critical', 'warning', 'info'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-all border ${
                    severityFilter === sev
                      ? 'bg-gray-900 text-white dark:bg-white dark:text-black border-transparent'
                      : 'bg-gray-50 dark:bg-[#18181b] text-gray-600 dark:text-zinc-400 border-black/[0.05] dark:border-[#27272a]'
                  }`}
                >
                  {sev} ({counts[sev]})
                </button>
              ))}

              {categories.length > 0 && (
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-gray-50 dark:bg-[#18181b] text-gray-700 dark:text-zinc-300 border border-black/[0.06] dark:border-[#27272a] outline-none"
                >
                  <option value="all">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="relative w-full sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter issues or files..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-gray-50 dark:bg-[#18181b] border border-black/[0.06] dark:border-[#27272a] text-gray-900 dark:text-zinc-200 outline-none focus:border-blue-500/50"
              />
            </div>
          </div>

          {filteredIssues.length === 0 ? (
            <div className="bg-white/80 dark:bg-[#09090b]/80 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-12 text-center">
              <ShieldCheck size={40} className="mx-auto text-emerald-500/60 mb-3" />
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                {review.issues.length === 0 ? 'No Issues Detected' : 'No Issues Match Current Filters'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1">
                {review.issues.length === 0
                  ? 'All security, bug/performance, and maintainability passes completed cleanly.'
                  : 'Try clearing your severity, category, or search filters.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredIssues.map((issue) => {
                const isCrit = issue.severity === 'critical';
                const isWarn = issue.severity === 'warning';
                const borderColor = isCrit
                  ? 'border-l-rose-500'
                  : isWarn
                    ? 'border-l-amber-500'
                    : 'border-l-blue-500';
                const pillClass = isCrit
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                  : isWarn
                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
                    : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';

                const isExpanded = expandedIssueIds.has(issue.id);
                const remediation = getIssueRemediation(issue);

                return (
                  <div
                    key={issue.id}
                    className={`bg-white/85 dark:bg-[#09090b]/85 border border-black/[0.06] dark:border-[#27272a] border-l-4 ${borderColor} rounded-2xl p-5 shadow-sm`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase border ${pillClass}`}>
                          {isCrit ? <ShieldAlert size={12} /> : isWarn ? <AlertTriangle size={12} /> : <Info size={12} />}
                          {issue.severity}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-gray-100 dark:bg-[#18181b] text-gray-700 dark:text-zinc-300">
                          {issue.category}
                        </span>
                        <span className="text-xs font-mono text-blue-600 dark:text-blue-400">
                          {issue.file}
                          {issue.line_start !== null
                            ? `:${issue.line_start}${issue.line_end && issue.line_end !== issue.line_start ? `-${issue.line_end}` : ''}`
                            : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono text-gray-500 dark:text-zinc-500">
                          Confidence {Math.round(issue.confidence * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleIssueExpanded(issue.id)}
                          aria-expanded={isExpanded}
                          aria-label={`Explain and show how to fix ${issue.file}`}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                            isExpanded
                              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30'
                              : 'bg-gray-100 dark:bg-[#18181b] text-gray-600 dark:text-zinc-300 border-black/[0.06] dark:border-[#27272a] hover:border-blue-500/40'
                          }`}
                        >
                          <Info size={13} />
                          <span>{isExpanded ? 'Hide Guide' : 'Explain & Fix'}</span>
                          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-gray-800 dark:text-zinc-200 leading-relaxed mb-3">
                      {issue.description}
                    </p>

                    <div className="rounded-xl bg-gray-950 text-zinc-200 p-3 font-mono text-xs overflow-x-auto">
                      {issue.evidence}
                    </div>

                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="mt-4 pt-4 border-t border-black/[0.06] dark:border-[#27272a] space-y-3 bg-gray-50/70 dark:bg-[#111115] rounded-xl p-4">
                            <div>
                              <h4 className="text-[11px] font-mono font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400 mb-1">
                                Expanded Issue Explanation
                              </h4>
                              <p className="text-xs text-gray-700 dark:text-zinc-300 leading-relaxed">
                                {remediation.explanation}
                              </p>
                            </div>

                            <div>
                              <h4 className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1">
                                Why It Matters (Impact)
                              </h4>
                              <p className="text-xs text-gray-700 dark:text-zinc-300 leading-relaxed">
                                {remediation.impact}
                              </p>
                            </div>

                            <div>
                              <h4 className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-1.5">
                                How to Fix It (Step-by-Step)
                              </h4>
                              <ol className="list-decimal list-inside space-y-1 text-xs text-gray-700 dark:text-zinc-300">
                                {remediation.steps.map((step, idx) => (
                                  <li key={idx}>{step}</li>
                                ))}
                              </ol>
                            </div>

                            <div className="pt-1">
                              <Link
                                href="/code-fixer"
                                onClick={() => {
                                  try {
                                    sessionStorage.setItem('getmygit-fixer-prefill', issue.evidence);
                                  } catch {
                                    // ignore
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 hover:bg-purple-500/20"
                              >
                                <Wrench size={12} /> Refactor Snippet in Code Fixer
                              </Link>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {issue.suggested_fix && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Suggested Fix (Unified Diff)
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(issue.id, issue.suggested_fix!)}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                          >
                            {copiedKey === issue.id ? <Check size={12} /> : <Copy size={12} />}
                            {copiedKey === issue.id ? 'Copied Fix' : 'Copy Fix'}
                          </button>
                        </div>
                        <pre className="rounded-xl bg-gray-950 text-emerald-300 p-3 font-mono text-xs overflow-x-auto">
                          {issue.suggested_fix}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'diff' && (
        <SideBySideDiffViewer diffContent={review.diffContent} issues={review.issues} />
      )}

      {activeTab === 'refactorings' && (
        <div className="space-y-4">
          {review.refactorings.length === 0 ? (
            <div className="bg-white/80 dark:bg-[#09090b]/80 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-10 text-center text-sm text-gray-500 dark:text-zinc-400">
              No additional refactoring snippets suggested for this review.
            </div>
          ) : (
            review.refactorings.map((ref, idx) => (
              <div
                key={`${ref.title}-${idx}`}
                className="bg-white/85 dark:bg-[#09090b]/85 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5 shadow-sm"
              >
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div>
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
                      {ref.title}
                    </h4>
                    {ref.file && (
                      <span className="text-xs font-mono text-blue-600 dark:text-blue-400">
                        {ref.file}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(`ref-${idx}`, ref.improved_code)}
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-[#18181b] text-gray-700 dark:text-zinc-300 hover:bg-gray-200 dark:hover:bg-[#27272a]"
                  >
                    {copiedKey === `ref-${idx}` ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === `ref-${idx}` ? 'Copied' : 'Copy Code'}
                  </button>
                </div>
                <p className="text-xs text-gray-600 dark:text-zinc-400 mb-3">{ref.rationale}</p>
                <pre className="rounded-xl bg-gray-950 text-zinc-100 p-3 font-mono text-xs overflow-x-auto">
                  {ref.improved_code}
                </pre>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
