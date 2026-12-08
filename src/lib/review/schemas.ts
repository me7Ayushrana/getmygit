import { z } from 'zod';

export const IssueSeveritySchema = z.enum(['critical', 'warning', 'info']);
export type IssueSeverity = z.infer<typeof IssueSeveritySchema>;

export const IssueCategorySchema = z.enum([
  'security',
  'performance',
  'bug',
  'style',
  'maintainability',
  'testing',
]);
export type IssueCategory = z.infer<typeof IssueCategorySchema>;

export const ReviewPassSchema = z.enum([
  'security',
  'performance_bugs',
  'maintainability_tests',
]);
export type ReviewPass = z.infer<typeof ReviewPassSchema>;

export const ProviderNameSchema = z.enum(['gemini', 'openai', 'claude', 'ollama']);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

export const CodeIssueSchema = z.object({
  severity: IssueSeveritySchema,
  category: IssueCategorySchema,
  file: z.string().min(1, 'File path is required'),
  line_start: z.number().int().min(1).nullable(),
  line_end: z.number().int().min(1).nullable(),
  description: z.string().min(1, 'Description is required'),
  detailed_explanation: z.string().optional(),
  impact: z.string().optional(),
  how_to_fix: z.array(z.string()).optional(),
  evidence: z.string().min(1, 'Evidence snippet is required'),
  confidence: z.number().min(0).max(1),
  suggested_fix: z.string().nullable(),
});
export type CodeIssue = z.infer<typeof CodeIssueSchema>;

export const RefactorSuggestionSchema = z.object({
  title: z.string().min(1),
  file: z.string().min(1).optional(),
  improved_code: z.string().min(1),
  rationale: z.string().min(1),
});
export type RefactorSuggestion = z.infer<typeof RefactorSuggestionSchema>;

export const ReviewReportSchema = z.object({
  overall_health_score: z.number().int().min(0).max(100),
  summary: z.string().min(1),
  issues: z.array(CodeIssueSchema),
  refactorings: z.array(RefactorSuggestionSchema),
});
export type ReviewReport = z.infer<typeof ReviewReportSchema>;

export const PassOutputSchema = z.object({
  summary: z.string().min(1),
  issues: z.array(CodeIssueSchema),
  refactorings: z.array(RefactorSuggestionSchema).default([]),
});
export type PassOutput = z.infer<typeof PassOutputSchema>;

export const ReviewRequestSchema = z
  .object({
    mode: z.enum(['diff', 'pr', 'repo']),
    diff: z.string().optional(),
    url: z.string().optional(),
    provider: ProviderNameSchema.default('gemini'),
    secretAction: z.enum(['redact', 'block']).default('redact'),
    forceRefresh: z.boolean().default(false),
    stream: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'diff') {
      if (!data.diff || data.diff.trim().length < 5) {
        ctx.addIssue({
          code: 'custom',
          path: ['diff'],
          message: 'Please provide a valid diff or code snippet (at least 5 characters).',
        });
      }
    } else if (!data.url || data.url.trim().length < 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['url'],
        message: `Please provide a valid GitHub ${data.mode === 'pr' ? 'Pull Request' : 'repository'} URL.`,
      });
    }
  });
export type ReviewRequestInput = z.infer<typeof ReviewRequestSchema>;

const SEVERITY_PENALTY: Record<IssueSeverity, number> = {
  critical: 18,
  warning: 7,
  info: 2,
};

/**
 * Computes a deterministic 0-100 health score from deduplicated issues,
 * weighting each issue by its severity and confidence.
 */
export function calculateHealthScore(issues: readonly CodeIssue[]): number {
  let penalty = 0;
  for (const issue of issues) {
    const base = SEVERITY_PENALTY[issue.severity];
    const weight = 0.5 + 0.5 * Math.max(0, Math.min(1, issue.confidence));
    penalty += base * weight;
  }
  return Math.max(0, Math.min(100, Math.round(100 - penalty)));
}

function linesOverlap(
  aStart: number | null,
  aEnd: number | null,
  bStart: number | null,
  bEnd: number | null
): boolean {
  if (aStart === null || bStart === null) return true;
  const effectiveAEnd = aEnd ?? aStart;
  const effectiveBEnd = bEnd ?? bStart;
  return Math.abs(aStart - bStart) <= 3 || (aStart <= effectiveBEnd && bStart <= effectiveAEnd);
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokenJaccard(a: string, b: string): number {
  const setA = new Set(normalizeText(a).split(' ').filter((w) => w.length > 2));
  const setB = new Set(normalizeText(b).split(' ').filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  return intersection / (setA.size + setB.size - intersection);
}

const SEVERITY_RANK: Record<IssueSeverity, number> = {
  critical: 3,
  warning: 2,
  info: 1,
};

/**
 * Merges and deduplicates issues across multiple passes/chunks, keeping the
 * higher-severity / higher-confidence entry when two findings describe the same problem.
 */
export function deduplicateIssues(issues: readonly CodeIssue[]): CodeIssue[] {
  const result: CodeIssue[] = [];

  for (const candidate of issues) {
    const existingIdx = result.findIndex((item) => {
      if (item.file !== candidate.file) return false;
      if (!linesOverlap(item.line_start, item.line_end, candidate.line_start, candidate.line_end)) {
        return false;
      }
      if (item.category === candidate.category) {
        return tokenJaccard(item.description, candidate.description) >= 0.35;
      }
      return tokenJaccard(item.description, candidate.description) >= 0.65;
    });

    if (existingIdx === -1) {
      result.push(candidate);
    } else {
      const existing = result[existingIdx];
      const existingRank = SEVERITY_RANK[existing.severity] * 2 + existing.confidence;
      const candidateRank = SEVERITY_RANK[candidate.severity] * 2 + candidate.confidence;
      if (candidateRank > existingRank) {
        result[existingIdx] = {
          ...candidate,
          suggested_fix: candidate.suggested_fix ?? existing.suggested_fix,
          detailed_explanation: candidate.detailed_explanation ?? existing.detailed_explanation,
          impact: candidate.impact ?? existing.impact,
          how_to_fix: candidate.how_to_fix?.length ? candidate.how_to_fix : existing.how_to_fix,
        };
      } else if (!existing.suggested_fix && candidate.suggested_fix) {
        result[existingIdx] = {
          ...existing,
          suggested_fix: candidate.suggested_fix,
          detailed_explanation: existing.detailed_explanation ?? candidate.detailed_explanation,
          impact: existing.impact ?? candidate.impact,
          how_to_fix: existing.how_to_fix?.length ? existing.how_to_fix : candidate.how_to_fix,
        };
      }
    }
  }

  return result.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.confidence - a.confidence;
  });
}

export function deduplicateRefactorings(
  refactorings: readonly RefactorSuggestion[]
): RefactorSuggestion[] {
  const seen = new Set<string>();
  const deduped: RefactorSuggestion[] = [];
  for (const item of refactorings) {
    const key = `${item.file ?? ''}::${normalizeText(item.title)}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(item);
    }
  }
  return deduped;
}
