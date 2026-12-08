'use client';

import { useMemo, useState } from 'react';
import { Check, Copy, FileCode2, RotateCcw, ShieldAlert, AlertTriangle, Info, Wrench } from 'lucide-react';
import { applyUnifiedPatchToDiff, buildSideBySideFiles } from '@/lib/review/clientDiff';
import type { PersistedIssue } from '@/lib/review/engine';

interface SideBySideDiffViewerProps {
  diffContent: string;
  issues: PersistedIssue[];
  activeFile?: string | null;
}

export function SideBySideDiffViewer({
  diffContent,
  issues,
  activeFile,
}: SideBySideDiffViewerProps) {
  const files = useMemo(() => buildSideBySideFiles(diffContent), [diffContent]);
  const [selectedPath, setSelectedPath] = useState<string>(
    activeFile || files[0]?.path || ''
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [appliedPatches, setAppliedPatches] = useState<Record<string, string>>({});
  const [patchedIds, setPatchedIds] = useState<Set<string>>(new Set());

  const currentFile =
    files.find((f) => f.path === selectedPath) ?? files[0] ?? null;

  const fileIssues = useMemo(() => {
    if (!currentFile) return [];
    return issues.filter(
      (issue) =>
        issue.file === currentFile.path ||
        currentFile.path.endsWith(issue.file) ||
        issue.file.endsWith(currentFile.path)
    );
  }, [issues, currentFile]);

  const handleCopyFix = async (issueId: string, fix: string) => {
    try {
      await navigator.clipboard.writeText(fix);
      setCopiedId(issueId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleApplyPatch = (issue: PersistedIssue) => {
    if (!currentFile || !issue.suggested_fix) return;
    const patched = applyUnifiedPatchToDiff(
      diffContent,
      currentFile.path,
      issue.suggested_fix
    );
    if (patched) {
      setAppliedPatches((prev) => ({ ...prev, [currentFile.path]: patched }));
      setPatchedIds((prev) => new Set(prev).add(issue.id));
    }
  };

  const handleRevertFile = (path: string) => {
    setAppliedPatches((prev) => {
      const next = { ...prev };
      delete next[path];
      return next;
    });
    setPatchedIds((prev) => {
      const next = new Set(prev);
      for (const issue of fileIssues) {
        next.delete(issue.id);
      }
      return next;
    });
  };

  if (files.length === 0) {
    return (
      <div className="bg-white/80 dark:bg-[#09090b]/80 border border-black/[0.06] dark:border-[#27272a] rounded-2xl p-8 text-center text-sm text-gray-500 dark:text-zinc-500">
        No diff lines available to render.
      </div>
    );
  }

  const patchedPreview = currentFile ? appliedPatches[currentFile.path] : undefined;

  const severityBadge = (severity: PersistedIssue['severity']) => {
    if (severity === 'critical') {
      return {
        wrapper: 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300',
        icon: <ShieldAlert size={14} className="text-rose-500 shrink-0" />,
      };
    }
    if (severity === 'warning') {
      return {
        wrapper: 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300',
        icon: <AlertTriangle size={14} className="text-amber-500 shrink-0" />,
      };
    }
    return {
      wrapper: 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300',
      icon: <Info size={14} className="text-blue-500 shrink-0" />,
    };
  };

  return (
    <div className="bg-white/80 dark:bg-[#09090b]/80 backdrop-blur-2xl border border-black/[0.06] dark:border-[#27272a] rounded-2xl overflow-hidden shadow-sm">
      {/* File Tabs */}
      <div className="px-4 py-3 border-b border-black/[0.06] dark:border-[#27272a] flex flex-wrap items-center justify-between gap-2 bg-gray-50/70 dark:bg-[#111115]">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          {files.map((file) => {
            const count = issues.filter((i) => i.file === file.path).length;
            const isActive = currentFile?.path === file.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono transition-all whitespace-nowrap border ${
                  isActive
                    ? 'bg-white dark:bg-[#1e1e24] text-blue-600 dark:text-blue-400 border-blue-500/30 shadow-sm'
                    : 'text-gray-600 dark:text-zinc-400 border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                }`}
              >
                <FileCode2 size={13} />
                <span>{file.path}</span>
                {count > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {currentFile && patchedPreview && (
          <button
            type="button"
            onClick={() => handleRevertFile(currentFile.path)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 hover:bg-amber-500/20 transition-colors"
          >
            <RotateCcw size={12} /> Revert Patch Preview
          </button>
        )}
      </div>

      {/* Patched Preview Banner */}
      {patchedPreview && (
        <div className="p-4 border-b border-black/[0.06] dark:border-[#27272a] bg-emerald-500/[0.04]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Wrench size={13} /> Patched Preview ({currentFile?.path})
            </span>
            <button
              type="button"
              onClick={() => handleCopyFix('patched-full', patchedPreview)}
              className="text-xs flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
            >
              {copiedId === 'patched-full' ? <Check size={12} /> : <Copy size={12} />}
              {copiedId === 'patched-full' ? 'Copied Patched File' : 'Copy Patched File'}
            </button>
          </div>
          <pre className="text-xs font-mono p-3 rounded-xl bg-gray-950 text-emerald-300 overflow-x-auto max-h-64">
            {patchedPreview}
          </pre>
        </div>
      )}

      {/* Side-by-Side Diff Table */}
      {currentFile && (
        <div className="overflow-x-auto max-h-[620px] overflow-y-auto" data-lenis-prevent>
          <table className="w-full border-collapse font-mono text-xs">
            <thead className="sticky top-0 z-10 bg-gray-100 dark:bg-[#141418] text-gray-500 dark:text-zinc-400 border-b border-black/[0.06] dark:border-[#27272a]">
              <tr>
                <th className="w-12 px-2 py-2 text-right select-none">Old</th>
                <th className="w-1/2 px-3 py-2 text-left border-r border-black/[0.06] dark:border-[#27272a]">
                  Before
                </th>
                <th className="w-12 px-2 py-2 text-right select-none">New</th>
                <th className="w-1/2 px-3 py-2 text-left">After</th>
              </tr>
            </thead>
            <tbody>
              {currentFile.rows.map((row) => {
                if (row.type === 'hunk') {
                  return (
                    <tr key={row.key} className="bg-blue-500/[0.06] text-blue-700 dark:text-blue-300">
                      <td colSpan={4} className="px-3 py-1.5 text-[11px] font-semibold">
                        {row.hunkHeader}
                      </td>
                    </tr>
                  );
                }

                const matchingIssues = fileIssues.filter((issue) => {
                  const targetLine = issue.line_end ?? issue.line_start;
                  if (targetLine === null) return false;
                  return row.newLineNumber === targetLine || row.oldLineNumber === targetLine;
                });

                const oldCellBg =
                  row.type === 'removed' || row.type === 'change'
                    ? 'bg-rose-500/10 text-rose-900 dark:text-rose-200'
                    : '';
                const newCellBg =
                  row.type === 'added' || row.type === 'change'
                    ? 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                    : '';

                return (
                  <FragmentRow
                    key={row.key}
                    row={row}
                    oldCellBg={oldCellBg}
                    newCellBg={newCellBg}
                    matchingIssues={matchingIssues}
                    severityBadge={severityBadge}
                    copiedId={copiedId}
                    patchedIds={patchedIds}
                    onCopyFix={handleCopyFix}
                    onApplyPatch={handleApplyPatch}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

interface FragmentRowProps {
  row: ReturnType<typeof buildSideBySideFiles>[number]['rows'][number];
  oldCellBg: string;
  newCellBg: string;
  matchingIssues: PersistedIssue[];
  severityBadge: (s: PersistedIssue['severity']) => { wrapper: string; icon: React.ReactNode };
  copiedId: string | null;
  patchedIds: Set<string>;
  onCopyFix: (id: string, fix: string) => void;
  onApplyPatch: (issue: PersistedIssue) => void;
}

function FragmentRow({
  row,
  oldCellBg,
  newCellBg,
  matchingIssues,
  severityBadge,
  copiedId,
  patchedIds,
  onCopyFix,
  onApplyPatch,
}: FragmentRowProps) {
  return (
    <>
      <tr className="border-b border-black/[0.03] dark:border-white/[0.03] hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
        <td className={`px-2 py-1 text-right text-gray-400 dark:text-zinc-600 select-none ${oldCellBg}`}>
          {row.oldLineNumber ?? ''}
        </td>
        <td className={`px-3 py-1 whitespace-pre-wrap break-all border-r border-black/[0.06] dark:border-[#27272a] ${oldCellBg}`}>
          {row.oldText}
        </td>
        <td className={`px-2 py-1 text-right text-gray-400 dark:text-zinc-600 select-none ${newCellBg}`}>
          {row.newLineNumber ?? ''}
        </td>
        <td className={`px-3 py-1 whitespace-pre-wrap break-all ${newCellBg}`}>
          {row.newText}
        </td>
      </tr>

      {matchingIssues.map((issue) => {
        const badge = severityBadge(issue.severity);
        const isPatched = patchedIds.has(issue.id);
        return (
          <tr key={`${row.key}-issue-${issue.id}`}>
            <td colSpan={4} className="px-4 py-2 bg-gray-50/70 dark:bg-[#0d0d12]">
              <div className={`rounded-xl border p-3 font-sans ${badge.wrapper}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {badge.icon}
                    <span className="text-xs font-bold uppercase tracking-wider">
                      {issue.severity} · {issue.category}
                    </span>
                    <span className="text-[11px] opacity-75">
                      ({Math.round(issue.confidence * 100)}% confidence)
                    </span>
                  </div>

                  {issue.suggested_fix && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onCopyFix(issue.id, issue.suggested_fix!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/70 dark:bg-black/40 border border-black/10 dark:border-white/10 hover:opacity-90"
                      >
                        {copiedId === issue.id ? <Check size={12} /> : <Copy size={12} />}
                        {copiedId === issue.id ? 'Copied' : 'Copy Fix'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyPatch(issue)}
                        disabled={isPatched}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-60"
                      >
                        <Wrench size={12} />
                        {isPatched ? 'Patch Applied' : 'Apply Patch'}
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-xs mt-1.5 leading-relaxed">{issue.description}</p>

                {issue.suggested_fix && (
                  <pre className="mt-2 p-2 rounded-lg bg-black/80 text-zinc-100 font-mono text-[11px] overflow-x-auto">
                    {issue.suggested_fix}
                  </pre>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </>
  );
}
