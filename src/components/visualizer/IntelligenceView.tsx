'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { RepoAnalysis } from '@/types';
import type { PersistedReviewResult } from '@/lib/review/engine';
import {
  assessRepositoryRisks,
  getCandidatePathsForInspection,
  type RiskItem,
  type RiskLevel,
} from '@/lib/riskAssessment';
import {
  ShieldAlert,
  ShieldCheck,
  Zap,
  Info,
  Check,
  Copy,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Loader2,
  Wrench,
  FileSearch,
} from 'lucide-react';

interface IntelligenceViewProps {
  data: RepoAnalysis;
  aiReview?: PersistedReviewResult | null;
  onRunAiReview?: () => void;
  isRunningAiReview?: boolean;
}

export function IntelligenceView({
  data,
  aiReview = null,
  onRunAiReview,
  isRunningAiReview = false,
}: IntelligenceViewProps) {
  const [inspectedContents, setInspectedContents] = useState<Map<string, string>>(new Map());
  const [isScanningContent, setIsScanningContent] = useState(false);
  const [riskFilter, setRiskFilter] = useState<'All' | RiskLevel>('All');
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [showHeaderInfo, setShowHeaderInfo] = useState(false);
  const [showHealthInfo, setShowHealthInfo] = useState(false);
  const [showReadinessInfo, setShowReadinessInfo] = useState(false);
  const [showAllItems, setShowAllItems] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const candidatePaths = useMemo(
    () => getCandidatePathsForInspection(data.fileTree, 8),
    [data.fileTree]
  );

  useEffect(() => {
    let cancelled = false;
    if (candidatePaths.length === 0) return;

    setIsScanningContent(true);
    Promise.allSettled(
      candidatePaths.map(async (filePath) => {
        const res = await fetch(
          `/api/github/content?owner=${encodeURIComponent(data.repo.owner)}&repo=${encodeURIComponent(data.repo.name)}&path=${encodeURIComponent(filePath)}`
        );
        if (!res.ok) return { path: filePath, content: '' };
        const text = await res.text();
        return { path: filePath, content: text };
      })
    )
      .then((results) => {
        if (cancelled) return;
        const nextMap = new Map<string, string>();
        for (const result of results) {
          if (result.status === 'fulfilled' && result.value.content) {
            nextMap.set(result.value.path, result.value.content);
          }
        }
        setInspectedContents(nextMap);
      })
      .finally(() => {
        if (!cancelled) setIsScanningContent(false);
      });

    return () => {
      cancelled = true;
    };
  }, [data.repo.owner, data.repo.name, candidatePaths]);

  const riskReport = useMemo(
    () =>
      assessRepositoryRisks(data.fileTree, {
        aiReview,
        inspectedContents,
        hasReadme: Boolean(data.readme),
      }),
    [data.fileTree, aiReview, inspectedContents, data.readme]
  );

  const filteredItems = useMemo(() => {
    const list =
      riskFilter === 'All'
        ? riskReport.items
        : riskReport.items.filter((item) => item.riskLevel === riskFilter);
    return showAllItems ? list : list.slice(0, 8);
  }, [riskReport.items, riskFilter, showAllItems]);

  const totalMatching =
    riskFilter === 'All'
      ? riskReport.items.length
      : riskReport.items.filter((i) => i.riskLevel === riskFilter).length;

  const healthScore = riskReport.healthScore;

  const getScoreColor = (score: number) => {
    if (score >= 85)
      return {
        text: 'text-emerald-500 dark:text-emerald-400',
        stroke: 'stroke-emerald-500',
        label: 'Optimal',
      };
    if (score >= 65)
      return {
        text: 'text-amber-500 dark:text-amber-400',
        stroke: 'stroke-amber-500',
        label: 'Good',
      };
    return {
      text: 'text-rose-500',
      stroke: 'stroke-rose-500',
      label: 'Needs Review',
    };
  };

  const scoreStyle = getScoreColor(healthScore);
  const circumference = 2 * Math.PI * 42;

  const toggleExpand = (path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const copySnippet = async (path: string, snippet: string) => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedPath(path);
      setTimeout(() => setCopiedPath(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const getBadgeStyle = (level: RiskLevel) => {
    if (level === 'High') {
      return {
        dot: 'bg-rose-500',
        pill: 'text-rose-600 dark:text-rose-400 border-rose-500/25 bg-rose-500/10',
        border: 'border-rose-500/20',
      };
    }
    if (level === 'Medium') {
      return {
        dot: 'bg-amber-500',
        pill: 'text-amber-600 dark:text-amber-400 border-amber-500/25 bg-amber-500/10',
        border: 'border-amber-500/20',
      };
    }
    return {
      dot: 'bg-emerald-500',
      pill: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/25 bg-emerald-500/10',
      border: 'border-emerald-500/20',
    };
  };

  return (
    <div
      className="w-full h-full p-8 overflow-y-auto bg-[#fafafa] dark:bg-[#050505] text-gray-900 dark:text-white selection:bg-primary/30 transition-colors duration-500"
      data-lenis-prevent
    >
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header Section */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h2 className="text-3xl font-display font-bold tracking-tighter text-gray-900 dark:text-white">
              STRUCTURAL INTELLIGENCE
            </h2>
            <p className="text-gray-500 dark:text-zinc-500 text-sm mt-2 font-light tracking-wide uppercase">
              Calibrated architectural auditing &amp; live security inspection
            </p>
          </motion.div>

          <div className="flex items-center gap-3 flex-wrap">
            {onRunAiReview && !aiReview && (
              <button
                type="button"
                onClick={onRunAiReview}
                disabled={isRunningAiReview}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-purple-600/10 text-purple-600 dark:text-purple-400 border border-purple-500/25 hover:bg-purple-600/20 transition-colors disabled:opacity-50"
              >
                {isRunningAiReview ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Sparkles size={13} />
                )}
                {isRunningAiReview ? 'Running Deep AI Audit...' : 'Run Deep AI Audit'}
              </button>
            )}

            <div className="px-4 py-2 rounded-full border border-black/[0.06] dark:border-white/5 bg-black/[0.03] dark:bg-white/5 backdrop-blur-xl flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  isScanningContent ? 'bg-amber-500 animate-ping' : 'bg-emerald-500 animate-pulse'
                }`}
              />
              <span className="text-[10px] font-mono font-bold tracking-widest text-gray-500 dark:text-zinc-400">
                {isScanningContent
                  ? 'SCANNING_SOURCE_FILES'
                  : aiReview
                    ? 'AI_VERIFIED_AUDIT'
                    : `ENGINE_OPERATIONAL (${inspectedContents.size} SCANNED)`}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Health Score Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative rounded-3xl h-full"
          >
            <div className="glass-card relative p-8 rounded-3xl h-full transition-all duration-[250ms] ease-out flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <h3 className="text-xl font-display font-bold text-gray-900 dark:text-white/90">
                      Health Score
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowHealthInfo((prev) => !prev)}
                      aria-expanded={showHealthInfo}
                      title="Click to see how Health Score is computed"
                      className="p-1 rounded-full text-gray-400 dark:text-zinc-500 hover:text-blue-600 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                    >
                      <Info size={14} />
                    </button>
                  </div>
                  <p className="text-gray-500 dark:text-zinc-500 text-sm leading-relaxed max-w-[220px] font-light">
                    {aiReview
                      ? 'Derived from multi-pass AI review findings and confidence weights.'
                      : 'Calibrated from test presence, documentation, and live file security checks.'}
                  </p>
                </div>

                <div className="relative w-36 h-36 flex items-center justify-center shrink-0">
                  <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      className="stroke-black/[0.06] dark:stroke-white/5 fill-none"
                      strokeWidth="6"
                    />
                    <motion.circle
                      cx="50"
                      cy="50"
                      r="42"
                      className={`fill-none ${scoreStyle.stroke}`}
                      strokeWidth="6"
                      strokeDasharray={circumference}
                      initial={{ strokeDashoffset: circumference }}
                      animate={{
                        strokeDashoffset: circumference - (healthScore / 100) * circumference,
                      }}
                      transition={{ duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center">
                    <span className={`text-4xl font-display font-bold ${scoreStyle.text}`}>
                      {healthScore}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500 font-bold uppercase tracking-widest">
                      {scoreStyle.label}
                    </span>
                  </div>
                </div>
              </div>

              <AnimatePresence>
                {showHealthInfo && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="pt-3 border-t border-black/[0.08] dark:border-white/10 text-xs text-gray-600 dark:text-zinc-400 space-y-1.5">
                      <p className="font-semibold text-gray-800 dark:text-zinc-200">
                        How to improve this score:
                      </p>
                      <ul className="list-disc pl-4 space-y-1">
                        <li>Resolve High-risk findings ({riskReport.counts.high} currently detected).</li>
                        <li>Ensure automated unit/integration tests and a clear README exist.</li>
                        <li>Run a full multi-pass AI Review for line-by-line bug and security verification.</li>
                      </ul>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>

          {/* Readiness Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="relative h-full"
          >
            <div className="glass-card relative p-8 rounded-3xl h-full transition-all duration-[250ms] ease-out">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-display font-bold flex items-center gap-3 text-gray-900 dark:text-white/90">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center border border-blue-500/20">
                    <Zap size={20} className="text-blue-400" />
                  </div>
                  Deployment Readiness
                </h3>
                <button
                  type="button"
                  onClick={() => setShowReadinessInfo((prev) => !prev)}
                  aria-expanded={showReadinessInfo}
                  title="Click to understand deployment readiness metrics"
                  className="p-1 rounded-full text-gray-400 dark:text-zinc-500 hover:text-blue-600 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                >
                  <Info size={14} />
                </button>
              </div>
              <div className="space-y-6">
                <ReadinessItem
                  label="Architecture Integrity"
                  value={riskReport.readiness.architecture.label}
                  score={riskReport.readiness.architecture.score}
                  color="blue"
                />
                <ReadinessItem
                  label="Security Hygiene"
                  value={riskReport.readiness.security.label}
                  score={riskReport.readiness.security.score}
                  color="emerald"
                />
                <ReadinessItem
                  label="Documentation Coverage"
                  value={riskReport.readiness.documentation.label}
                  score={riskReport.readiness.documentation.score}
                  color="purple"
                />
              </div>

              <AnimatePresence>
                {showReadinessInfo && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-4 pt-3 border-t border-black/[0.08] dark:border-white/10 text-xs text-gray-600 dark:text-zinc-400">
                      Readiness combines test/CI coverage, live credential &amp; injection scanning across key routes, and README documentation availability.
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>

        {/* Risk Map Section */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="relative rounded-3xl"
        >
          <div className="glass-card relative p-8 sm:p-10 rounded-3xl transition-all duration-[250ms] ease-out">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center border border-rose-500/20">
                  <ShieldAlert size={24} className="text-rose-500" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-2xl font-display font-bold text-gray-900 dark:text-white">
                      Critical Risk Mapping
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowHeaderInfo((prev) => !prev)}
                      aria-expanded={showHeaderInfo}
                      title="Click to see how risks are classified and how to fix them"
                      className="p-1.5 rounded-full text-gray-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                    >
                      <Info size={15} />
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">
                    Click any <span className="font-mono font-semibold">(i)</span> icon to view the full issue breakdown and step-by-step fix.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                  {riskReport.counts.high} HIGH
                </span>
                <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  {riskReport.counts.medium} MEDIUM
                </span>
                <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  {riskReport.counts.low} LOW
                </span>
              </div>
            </div>

            <AnimatePresence>
              {showHeaderInfo && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden mb-6"
                >
                  <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/20 text-xs text-gray-700 dark:text-zinc-300 space-y-2">
                    <div className="font-semibold text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                      <FileSearch size={14} /> How Genuine Risk Classification Works
                    </div>
                    <p>
                      Standard tooling configs (such as <code>eslint.config.mjs</code>, <code>postcss.config.js</code>, or <code>next.config.ts</code>) are classified as <strong>Low Risk</strong> unless actual secrets or unsafe flags are detected in their contents.
                    </p>
                    <ul className="list-disc pl-5 space-y-1">
                      <li><strong className="text-rose-500">High Risk:</strong> Exposed credentials/private keys, injection vulnerabilities, hardcoded secret fallbacks, or critical AI review findings.</li>
                      <li><strong className="text-amber-500">Medium Risk:</strong> Authentication/payment routes, CI/CD workflows, database schemas, or warning-level code findings requiring hardening.</li>
                      <li><strong className="text-emerald-500">Low Risk:</strong> Standard build/lint configurations and minor maintainability notices.</li>
                    </ul>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div className="inline-flex bg-black/[0.04] dark:bg-white/[0.04] p-1 rounded-xl border border-black/[0.06] dark:border-white/[0.06]">
                {(['All', 'High', 'Medium', 'Low'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setRiskFilter(lvl)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-all ${
                      riskFilter === lvl
                        ? 'bg-white dark:bg-[#27272a] text-gray-900 dark:text-white shadow-sm'
                        : 'text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    {lvl} (
                    {lvl === 'All'
                      ? riskReport.items.length
                      : lvl === 'High'
                        ? riskReport.counts.high
                        : lvl === 'Medium'
                          ? riskReport.counts.medium
                          : riskReport.counts.low}
                    )
                  </button>
                ))}
              </div>

              <span className="text-[10px] font-mono font-bold text-gray-400 dark:text-zinc-500 tracking-[0.25em] uppercase">
                Security Perimeter
              </span>
            </div>

            <div className="space-y-4">
              {filteredItems.length > 0 ? (
                filteredItems.map((file: RiskItem, i: number) => {
                  const style = getBadgeStyle(file.riskLevel);
                  const isExpanded = expandedPaths.has(file.path);
                  const inspectedCode = inspectedContents.get(file.path);

                  return (
                    <motion.div
                      key={file.path}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: Math.min(0.4, i * 0.05), ease: [0.16, 1, 0.3, 1] }}
                      className={`rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border ${
                        isExpanded
                          ? style.border
                          : 'border-black/[0.06] dark:border-white/[0.04]'
                      } hover:bg-black/[0.035] dark:hover:bg-white/[0.035] transition-all duration-200 overflow-hidden`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
                        <div className="flex items-center gap-4 sm:gap-6 min-w-0 flex-1">
                          <div className={`relative w-3 h-3 rounded-full shrink-0 ${style.dot}`}>
                            {file.riskLevel === 'High' && (
                              <div className="absolute inset-0 rounded-full animate-ping bg-rose-500 opacity-40" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-mono text-sm text-gray-800 dark:text-zinc-100 tracking-tight break-all">
                                {file.path}
                              </p>
                              <button
                                type="button"
                                onClick={() => toggleExpand(file.path)}
                                aria-expanded={isExpanded}
                                aria-label={`Show issue explanation and fix for ${file.path}`}
                                title="Click for expanded issue details & how to fix"
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                                  isExpanded
                                    ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30'
                                    : 'bg-black/[0.03] dark:bg-white/[0.05] text-gray-500 dark:text-zinc-400 border-black/[0.08] dark:border-white/10 hover:text-blue-600 dark:hover:text-blue-400'
                                }`}
                              >
                                <Info size={12} />
                                <span>{isExpanded ? 'Hide Fix' : 'How to Fix'}</span>
                                {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                              <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 dark:text-zinc-400">
                                {file.reason}
                              </span>
                              <span className="text-[10px] text-gray-400 dark:text-zinc-600">•</span>
                              <span className="text-[10px] font-mono text-gray-500 dark:text-zinc-500">
                                {file.source === 'ai-review'
                                  ? 'AI Review'
                                  : file.source === 'content-scan'
                                    ? 'Live Content Scan'
                                    : 'Structural Audit'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`text-xs font-mono font-bold px-3 py-1 rounded-md border inline-block ${style.pill}`}
                          >
                            {file.riskLevel}_RISK ({file.riskScore}/100)
                          </div>
                          <p className="text-[9px] text-gray-400 dark:text-zinc-600 font-mono mt-1.5 tracking-widest">
                            {file.size.toLocaleString()} BYTES
                          </p>
                        </div>
                      </div>

                      <AnimatePresence>
                        {isExpanded && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden"
                          >
                            <div className="px-6 pb-6 pt-4 border-t border-black/[0.06] dark:border-white/[0.06] bg-white/60 dark:bg-black/30 space-y-4">
                              <div>
                                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400 mb-1">
                                  Expanded Issue Analysis · {file.category}
                                </div>
                                <p className="text-sm text-gray-800 dark:text-zinc-200 leading-relaxed">
                                  {file.expandedDetails}
                                </p>
                              </div>

                              {file.evidence && (
                                <div>
                                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400 mb-1.5">
                                    Observed Code Evidence
                                  </div>
                                  <pre className="p-3 rounded-xl bg-gray-950 text-zinc-200 font-mono text-xs overflow-x-auto border border-white/10">
                                    {file.evidence}
                                  </pre>
                                </div>
                              )}

                              <div>
                                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2">
                                  How to Fix It
                                </div>
                                <ol className="list-decimal list-inside space-y-1.5 text-xs text-gray-700 dark:text-zinc-300 leading-relaxed">
                                  {file.howToFix.map((step, idx) => (
                                    <li key={idx}>{step}</li>
                                  ))}
                                </ol>
                              </div>

                              {file.fixSnippet && (
                                <div>
                                  <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                      Recommended Fix Pattern
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => copySnippet(file.path, file.fixSnippet!)}
                                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                                    >
                                      {copiedPath === file.path ? <Check size={12} /> : <Copy size={12} />}
                                      {copiedPath === file.path ? 'Copied' : 'Copy Fix'}
                                    </button>
                                  </div>
                                  <pre className="p-3 rounded-xl bg-gray-950 text-emerald-300 font-mono text-xs overflow-x-auto border border-emerald-500/20">
                                    {file.fixSnippet}
                                  </pre>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-3 pt-1">
                                <Link
                                  href={`/review?repo=${encodeURIComponent(`https://github.com/${data.repo.owner}/${data.repo.name}`)}`}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 hover:bg-blue-500/20"
                                >
                                  <Sparkles size={12} /> Full AI Code Review
                                </Link>
                                {inspectedCode && (
                                  <Link
                                    href="/code-fixer"
                                    onClick={() => {
                                      try {
                                        sessionStorage.setItem('getmygit-fixer-prefill', inspectedCode);
                                      } catch {
                                        // ignore storage failure
                                      }
                                    }}
                                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 hover:bg-purple-500/20"
                                  >
                                    <Wrench size={12} /> Clean &amp; Fix in Code Fixer
                                  </Link>
                                )}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  );
                })
              ) : (
                <div className="text-center py-16 bg-black/[0.01] dark:bg-white/[0.01] rounded-3xl border border-black/[0.06] dark:border-white/[0.02]">
                  <ShieldCheck size={56} className="mx-auto text-emerald-500/40 mb-4" />
                  <h4 className="text-lg font-display font-bold text-gray-700 dark:text-zinc-300">
                    No {riskFilter === 'All' ? '' : `${riskFilter}-Risk `}Issues Found
                  </h4>
                  <p className="text-gray-500 dark:text-zinc-500 text-sm mt-2 max-w-sm mx-auto">
                    {riskFilter === 'High'
                      ? 'No exposed secrets, injection sinks, or critical vulnerabilities were detected in this scan.'
                      : 'No matching findings in this risk tier.'}
                  </p>
                </div>
              )}

              {totalMatching > 8 && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllItems((prev) => !prev)}
                    className="px-4 py-2 rounded-xl text-xs font-mono font-semibold bg-black/[0.04] dark:bg-white/[0.05] text-gray-700 dark:text-zinc-300 hover:bg-black/[0.08] dark:hover:bg-white/[0.1] transition-colors"
                  >
                    {showAllItems
                      ? 'Show Top 8 Items'
                      : `Show All ${totalMatching} Audited Files`}
                  </button>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

function ReadinessItem({
  label,
  value,
  score,
  color,
}: {
  label: string;
  value: string;
  score: number;
  color: 'blue' | 'emerald' | 'purple';
}) {
  const colorMap = {
    blue: 'from-blue-600 to-indigo-600 shadow-[0_0_10px_rgba(37,99,235,0.3)]',
    emerald: 'from-emerald-600 to-teal-600 shadow-[0_0_10px_rgba(16,185,129,0.3)]',
    purple: 'from-purple-600 to-fuchsia-600 shadow-[0_0_10px_rgba(147,51,234,0.3)]',
  };

  return (
    <div className="space-y-2.5">
      <div className="flex justify-between items-end">
        <span className="text-gray-500 dark:text-zinc-400 text-xs font-mono font-bold tracking-widest uppercase">
          {label}
        </span>
        <span className="text-gray-900 dark:text-white text-xs font-bold">{value}</span>
      </div>
      <div className="h-1.5 w-full bg-black/[0.05] dark:bg-white/5 rounded-full overflow-hidden border border-black/[0.06] dark:border-white/[0.02]">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${score}%` }}
          transition={{ duration: 1.2, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className={`h-full bg-gradient-to-r ${colorMap[color]}`}
        />
      </div>
    </div>
  );
}
