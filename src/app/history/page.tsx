'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  DatabaseZap,
  Download,
  History as HistoryIcon,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useTheme } from 'next-themes';

interface ReviewHistoryItem {
  id: string;
  sourceType: string;
  sourceLabel: string;
  sourceUrl: string | null;
  owner: string | null;
  repo: string | null;
  pullNumber: number | null;
  healthScore: number;
  summary: string;
  createdAt: string;
  counts: {
    total: number;
    critical: number;
    warning: number;
    info: number;
  };
  latestRun: {
    provider: string;
    model: string;
    durationMs: number;
    totalTokens: number;
    cacheHit: boolean;
  } | null;
}

export default function HistoryPage() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [reviews, setReviews] = useState<ReviewHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<'all' | 'diff' | 'pr' | 'repo'>('all');

  useEffect(() => {
    setMounted(true);
    fetchHistory();
  }, []);

  const fetchHistory = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/review');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load review history');
      setReviews(data.reviews ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load history');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/review/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setReviews((prev) => prev.filter((r) => r.id !== id));
      }
    } catch {
      // Ignore delete error
    }
  };

  const filtered = useMemo(() => {
    if (filterType === 'all') return reviews;
    return reviews.filter((r) => r.sourceType === filterType);
  }, [reviews, filterType]);

  const stats = useMemo(() => {
    if (reviews.length === 0) {
      return { total: 0, avgScore: 0, criticals: 0, cacheRate: 0 };
    }
    const avgScore = Math.round(
      reviews.reduce((sum, r) => sum + r.healthScore, 0) / reviews.length
    );
    const criticals = reviews.reduce((sum, r) => sum + r.counts.critical, 0);
    const cacheHits = reviews.filter((r) => r.latestRun?.cacheHit).length;
    return {
      total: reviews.length,
      avgScore,
      criticals,
      cacheRate: Math.round((cacheHits / reviews.length) * 100),
    };
  }, [reviews]);

  const chartData = useMemo(() => {
    return [...filtered]
      .reverse()
      .map((item, idx) => ({
        index: `#${idx + 1}`,
        label: item.sourceLabel.slice(0, 22),
        score: item.healthScore,
        issues: item.counts.total,
        date: new Date(item.createdAt).toLocaleDateString(),
      }));
  }, [filtered]);

  const isDark = mounted && resolvedTheme === 'dark';

  return (
    <div className="max-w-6xl mx-auto pt-28 pb-16 px-4 sm:px-6 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 text-xs font-mono mb-3">
            <HistoryIcon size={13} /> REVIEW TELEMETRY &amp; TRENDS
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-gray-900 dark:text-white">
            Code Review History
          </h1>
          <p className="text-sm text-gray-600 dark:text-zinc-400 mt-1.5">
            Track health score trends, token usage, and past security &amp; quality findings across diffs, PRs, and repositories.
          </p>
        </div>

        <Link
          href="/review"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white text-xs font-semibold shadow-lg shadow-blue-600/20 hover:opacity-95 transition-opacity"
        >
          <Sparkles size={14} /> New AI Review
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard icon={<Activity size={16} className="text-blue-500" />} label="Total Reviews" value={String(stats.total)} />
        <KpiCard icon={<Sparkles size={16} className="text-emerald-500" />} label="Avg Health Score" value={`${stats.avgScore}/100`} />
        <KpiCard icon={<ShieldAlert size={16} className="text-rose-500" />} label="Critical Issues" value={String(stats.criticals)} />
        <KpiCard icon={<DatabaseZap size={16} className="text-amber-500" />} label="Cache Hit Rate" value={`${stats.cacheRate}%`} />
      </div>

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="space-y-4 animate-pulse">
          <div className="h-72 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
          <div className="h-44 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
        </div>
      )}

      {/* Error State */}
      {error && !isLoading && (
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-rose-700 dark:text-rose-300 flex items-center gap-2 text-sm">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && reviews.length === 0 && (
        <div className="bg-white/80 dark:bg-[#09090b]/80 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-14 text-center space-y-3">
          <HistoryIcon size={40} className="mx-auto text-gray-400 dark:text-zinc-600" />
          <h2 className="text-lg font-display font-bold text-gray-900 dark:text-white">
            No Reviews Recorded Yet
          </h2>
          <p className="text-xs text-gray-500 dark:text-zinc-400 max-w-md mx-auto">
            Run your first diff, pull request, or repository review to start tracking health scores over time.
          </p>
          <div className="pt-2">
            <Link
              href="/review"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500"
            >
              Launch AI Reviewer
            </Link>
          </div>
        </div>
      )}

      {/* Score Trend Chart */}
      {!isLoading && !error && chartData.length > 0 && (
        <div className="bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-display font-bold text-gray-900 dark:text-white">
                Health Score Trend
              </h2>
              <p className="text-xs text-gray-500 dark:text-zinc-400">
                Chronological progression of repository and diff health scores (0–100)
              </p>
            </div>

            <div className="inline-flex bg-gray-100 dark:bg-[#141418] p-1 rounded-xl border border-black/[0.05] dark:border-[#27272a]">
              {(['all', 'diff', 'pr', 'repo'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium uppercase transition-all ${
                    filterType === t
                      ? 'bg-white dark:bg-[#27272a] text-gray-900 dark:text-white shadow-sm'
                      : 'text-gray-500 dark:text-zinc-400'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="healthScoreGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={isDark ? '#27272a' : '#e5e7eb'}
                />
                <XAxis
                  dataKey="index"
                  tick={{ fill: isDark ? '#a1a1aa' : '#6b7280', fontSize: 11 }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: isDark ? '#a1a1aa' : '#6b7280', fontSize: 11 }}
                />
                <RechartsTooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#09090b' : '#ffffff',
                    borderColor: isDark ? '#27272a' : '#e5e7eb',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="score"
                  name="Health Score"
                  stroke="#3b82f6"
                  strokeWidth={2.5}
                  fill="url(#healthScoreGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* History List */}
      {!isLoading && !error && filtered.length > 0 && (
        <div className="space-y-3">
          {filtered.map((item) => {
            const scoreBadge =
              item.healthScore >= 80
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                : item.healthScore >= 50
                  ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20';

            return (
              <div
                key={item.id}
                className="bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase bg-gray-100 dark:bg-[#18181b] text-gray-600 dark:text-zinc-300">
                      {item.sourceType}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${scoreBadge}`}>
                      {item.healthScore}/100
                    </span>
                    <span className="text-xs text-gray-400 dark:text-zinc-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                    {item.sourceLabel}
                  </h3>

                  <p className="text-xs text-gray-600 dark:text-zinc-400 line-clamp-2">
                    {item.summary}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-gray-500 dark:text-zinc-500 pt-1">
                    <span className="text-rose-500">{item.counts.critical} critical</span>
                    <span className="text-amber-500">{item.counts.warning} warning</span>
                    <span className="text-blue-500">{item.counts.info} info</span>
                    {item.latestRun && (
                      <span>
                        {item.latestRun.model} · {item.latestRun.durationMs}ms ·{' '}
                        {item.latestRun.totalTokens} tokens
                        {item.latestRun.cacheHit ? ' (cached)' : ''}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    href={`/review?id=${item.id}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 transition-colors"
                  >
                    Open Report <ArrowUpRight size={13} />
                  </Link>
                  <a
                    href={`/api/review/${item.id}/export?format=md`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-gray-100 dark:bg-[#18181b] text-gray-700 dark:text-zinc-300 hover:bg-gray-200 dark:hover:bg-[#27272a]"
                    title="Export Markdown"
                  >
                    <Download size={12} /> MD
                  </a>
                  <a
                    href={`/api/review/${item.id}/export?format=sarif`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-gray-100 dark:bg-[#18181b] text-gray-700 dark:text-zinc-300 hover:bg-gray-200 dark:hover:bg-[#27272a]"
                    title="Export SARIF"
                  >
                    <Download size={12} /> SARIF
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label={`Delete review ${item.sourceLabel}`}
                    className="p-1.5 rounded-xl text-gray-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-5 shadow-sm">
      <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-zinc-400 mb-1.5">
        {icon}
        <span>{label}</span>
      </div>
      <div className="text-2xl font-display font-bold text-gray-900 dark:text-white">
        {value}
      </div>
    </div>
  );
}
