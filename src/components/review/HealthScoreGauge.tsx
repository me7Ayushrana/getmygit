'use client';

import { motion } from 'framer-motion';
import { Clock, Cpu, DatabaseZap, Zap } from 'lucide-react';
import type { ReviewRunSummary } from '@/lib/review/engine';

interface HealthScoreGaugeProps {
  score: number;
  latestRun: ReviewRunSummary | null;
  cacheHit: boolean;
}

export function HealthScoreGauge({ score, latestRun, cacheHit }: HealthScoreGaugeProps) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const colorClasses =
    clamped >= 80
      ? {
          text: 'text-emerald-600 dark:text-emerald-400',
          stroke: 'stroke-emerald-500',
          label: 'Healthy',
          badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
        }
      : clamped >= 50
        ? {
            text: 'text-amber-600 dark:text-amber-400',
            stroke: 'stroke-amber-500',
            label: 'Needs Attention',
            badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
          }
        : {
            text: 'text-rose-600 dark:text-rose-500',
            stroke: 'stroke-rose-500',
            label: 'High Risk',
            badge: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
          };

  return (
    <div className="bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-sm">
      <div className="flex items-center gap-6">
        <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100" aria-label={`Health score ${clamped} out of 100`}>
            <circle
              cx="50"
              cy="50"
              r={radius}
              className="stroke-black/[0.06] dark:stroke-white/10 fill-none"
              strokeWidth="7"
            />
            <motion.circle
              cx="50"
              cy="50"
              r={radius}
              className={`fill-none ${colorClasses.stroke}`}
              strokeWidth="7"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute flex flex-col items-center">
            <span className={`text-3xl font-display font-bold ${colorClasses.text}`}>{clamped}</span>
            <span className="text-[10px] font-mono uppercase tracking-widest text-gray-500 dark:text-zinc-500">
              / 100
            </span>
          </div>
        </div>

        <div>
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border mb-2 ${colorClasses.badge}`}>
            {colorClasses.label}
          </span>
          <h3 className="text-lg font-display font-bold text-gray-900 dark:text-white">
            Code Health Score
          </h3>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1 max-w-xs">
            Weighted by issue severity and detection confidence across security, bug/performance, and maintainability passes.
          </p>
        </div>
      </div>

      {latestRun && (
        <div className="grid grid-cols-2 gap-2.5 w-full sm:w-auto text-xs">
          <div className="px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#18181b] border border-black/[0.05] dark:border-[#27272a]">
            <div className="flex items-center gap-1.5 text-gray-400 dark:text-zinc-500 mb-0.5">
              <Cpu size={12} /> Model
            </div>
            <div className="font-mono font-medium text-gray-900 dark:text-zinc-200 truncate max-w-[130px]" title={latestRun.model}>
              {latestRun.model}
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#18181b] border border-black/[0.05] dark:border-[#27272a]">
            <div className="flex items-center gap-1.5 text-gray-400 dark:text-zinc-500 mb-0.5">
              <Clock size={12} /> Duration
            </div>
            <div className="font-mono font-medium text-gray-900 dark:text-zinc-200">
              {latestRun.durationMs} ms
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#18181b] border border-black/[0.05] dark:border-[#27272a]">
            <div className="flex items-center gap-1.5 text-gray-400 dark:text-zinc-500 mb-0.5">
              <Zap size={12} /> Tokens
            </div>
            <div className="font-mono font-medium text-gray-900 dark:text-zinc-200">
              {latestRun.totalTokens.toLocaleString()}
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-gray-50 dark:bg-[#18181b] border border-black/[0.05] dark:border-[#27272a]">
            <div className="flex items-center gap-1.5 text-gray-400 dark:text-zinc-500 mb-0.5">
              <DatabaseZap size={12} /> Cache
            </div>
            <div className="font-mono font-medium text-gray-900 dark:text-zinc-200">
              {cacheHit ? 'DB Hit' : 'Fresh Run'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
