import type { PersistedReviewResult } from './engine';
import type { CodeIssue, RefactorSuggestion } from './schemas';
import type { SecretFinding } from './secretScanner';

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface PrismaReviewWithRelations {
  id: string;
  sourceType: string;
  sourceLabel: string;
  sourceUrl: string | null;
  owner: string | null;
  repo: string | null;
  pullNumber: number | null;
  contentHash: string;
  diffContent: string;
  healthScore: number;
  summary: string;
  refactorings: string;
  secretsFound: string | null;
  createdAt: Date;
  issues: Array<{
    id: string;
    severity: string;
    category: string;
    file: string;
    lineStart: number | null;
    lineEnd: number | null;
    description: string;
    evidence: string;
    confidence: number;
    suggestedFix: string | null;
    detailedExplanation?: string | null;
    impact?: string | null;
    howToFix?: string | null;
    passName: string | null;
  }>;
  runs: Array<{
    id: string;
    provider: string;
    model: string;
    score: number;
    durationMs: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    cacheHit: boolean;
    status: string;
    createdAt: Date;
  }>;
}

export function serializeReviewRecord(record: PrismaReviewWithRelations): PersistedReviewResult {
  const latestRun = record.runs[0] ?? null;

  return {
    id: record.id,
    sourceType: record.sourceType,
    sourceLabel: record.sourceLabel,
    sourceUrl: record.sourceUrl,
    owner: record.owner,
    repo: record.repo,
    pullNumber: record.pullNumber,
    contentHash: record.contentHash,
    diffContent: record.diffContent,
    healthScore: record.healthScore,
    summary: record.summary,
    issues: record.issues.map((issue) => ({
      id: issue.id,
      severity: issue.severity as CodeIssue['severity'],
      category: issue.category as CodeIssue['category'],
      file: issue.file,
      line_start: issue.lineStart,
      line_end: issue.lineEnd,
      description: issue.description,
      evidence: issue.evidence,
      confidence: issue.confidence,
      suggested_fix: issue.suggestedFix,
      detailed_explanation: issue.detailedExplanation ?? undefined,
      impact: issue.impact ?? undefined,
      how_to_fix: safeParseJson<string[]>(issue.howToFix, []),
      passName: issue.passName,
    })),
    refactorings: safeParseJson<RefactorSuggestion[]>(record.refactorings, []),
    secretsFound: safeParseJson<SecretFinding[]>(record.secretsFound, []),
    cacheHit: latestRun?.cacheHit ?? false,
    latestRun: latestRun
      ? {
          id: latestRun.id,
          provider: latestRun.provider,
          model: latestRun.model,
          score: latestRun.score,
          durationMs: latestRun.durationMs,
          inputTokens: latestRun.inputTokens,
          outputTokens: latestRun.outputTokens,
          totalTokens: latestRun.totalTokens,
          cacheHit: latestRun.cacheHit,
          status: latestRun.status,
          createdAt: latestRun.createdAt.toISOString(),
        }
      : null,
    createdAt: record.createdAt.toISOString(),
  };
}
