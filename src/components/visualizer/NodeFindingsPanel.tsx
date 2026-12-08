'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { PersistedIssue } from '@/lib/review/engine';

interface NodeFindingsPanelProps {
  nodePath: string;
  issues: PersistedIssue[];
  reviewId: string | null;
  healthScore: number | null;
}

export function NodeFindingsPanel({
  nodePath,
  issues,
  reviewId,
  healthScore,
}: NodeFindingsPanelProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4 custom-scrollbar" data-lenis-prevent>
      <div className="rounded-xl bg-gray-50 dark:bg-[#141418] border border-black/[0.06] dark:border-[#27272a] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-mono text-gray-600 dark:text-zinc-300 truncate" title={nodePath}>
            {nodePath || 'Repository Root'}
          </span>
          {healthScore !== null && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400">
              Score {healthScore}/100
            </span>
          )}
        </div>
        {reviewId && (
          <Link
            href={`/review?id=${reviewId}`}
            className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline mt-2"
          >
            Open Full AI Review Report <ExternalLink size={11} />
          </Link>
        )}
      </div>

      {issues.length === 0 ? (
        <div className="text-center py-12 px-4">
          <ShieldCheck size={36} className="mx-auto text-emerald-500/50 mb-3" />
          <p className="text-sm font-medium text-gray-700 dark:text-zinc-300">
            No AI Findings for this Node
          </p>
          <p className="text-xs text-gray-500 dark:text-zinc-500 mt-1">
            No issues were mapped to files under <code>{nodePath || 'root'}</code>.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {issues.map((issue) => {
            const isCrit = issue.severity === 'critical';
            const isWarn = issue.severity === 'warning';
            const isExpanded = expandedIds.has(issue.id);
            const fixSteps =
              issue.how_to_fix && issue.how_to_fix.length > 0
                ? issue.how_to_fix
                : [
                    `Inspect ${issue.file}${issue.line_start ? ` at line ${issue.line_start}` : ''}.`,
                    issue.suggested_fix
                      ? 'Apply the suggested patch below and verify types/tests.'
                      : `Refactor the ${issue.category} logic to resolve the issue safely.`,
                  ];

            return (
              <div
                key={issue.id}
                className={`rounded-xl border border-black/[0.06] dark:border-[#27272a] border-l-4 ${
                  isCrit
                    ? 'border-l-rose-500 bg-rose-500/[0.04]'
                    : isWarn
                      ? 'border-l-amber-500 bg-amber-500/[0.04]'
                      : 'border-l-blue-500 bg-blue-500/[0.04]'
                } p-3.5 space-y-2`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase">
                    {isCrit ? (
                      <ShieldAlert size={13} className="text-rose-500" />
                    ) : isWarn ? (
                      <AlertTriangle size={13} className="text-amber-500" />
                    ) : (
                      <Info size={13} className="text-blue-500" />
                    )}
                    {issue.severity} · {issue.category}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-gray-500 dark:text-zinc-400">
                      {issue.line_start ? `L${issue.line_start}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleExpand(issue.id)}
                      aria-expanded={isExpanded}
                      title="Click to see issue explanation & how to fix"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-black/[0.04] dark:bg-white/[0.06] text-gray-600 dark:text-zinc-300 hover:text-blue-500"
                    >
                      <Info size={11} />
                      <span>{isExpanded ? 'Hide' : 'Fix'}</span>
                      {isExpanded ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
                    </button>
                  </div>
                </div>

                <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400 truncate">
                  {issue.file}
                </div>

                <p className="text-xs text-gray-700 dark:text-zinc-300 leading-relaxed">
                  {issue.description}
                </p>

                <pre className="p-2 rounded-lg bg-gray-950 text-zinc-200 font-mono text-[10px] overflow-x-auto">
                  {issue.evidence}
                </pre>

                {isExpanded && (
                  <div className="pt-2.5 border-t border-black/[0.06] dark:border-[#27272a] space-y-2 text-[11px]">
                    {issue.detailed_explanation && (
                      <p className="text-gray-700 dark:text-zinc-300 leading-relaxed">
                        <strong className="text-gray-900 dark:text-white">Details:</strong>{' '}
                        {issue.detailed_explanation}
                      </p>
                    )}
                    {issue.impact && (
                      <p className="text-amber-700 dark:text-amber-300 leading-relaxed">
                        <strong>Impact:</strong> {issue.impact}
                      </p>
                    )}
                    <div>
                      <div className="font-semibold text-emerald-600 dark:text-emerald-400 mb-1">
                        How to Fix:
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-gray-700 dark:text-zinc-300">
                        {fixSteps.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ol>
                    </div>
                    {issue.suggested_fix && (
                      <pre className="p-2 rounded-lg bg-gray-950 text-emerald-300 font-mono text-[10px] overflow-x-auto">
                        {issue.suggested_fix}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
