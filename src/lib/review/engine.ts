import crypto from 'crypto';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import {
  PassOutputSchema,
  ReviewReportSchema,
  calculateHealthScore,
  deduplicateIssues,
  deduplicateRefactorings,
  type CodeIssue,
  type PassOutput,
  type ProviderName,
  type RefactorSuggestion,
  type ReviewPass,
  type ReviewReport,
} from './schemas';
import { scanForSecrets, type SecretFinding } from './secretScanner';
import {
  attachSurroundingContext,
  chunkDiffFiles,
  parseUnifiedDiff,
  type DiffChunk,
} from './diffParser';
import { buildPassPrompt, buildRepairPrompt } from './prompts';
import { getReviewProvider, type ReviewProvider } from './providers';

export class SecretBlockedError extends Error {
  readonly findings: SecretFinding[];

  constructor(findings: SecretFinding[]) {
    super(
      `Review blocked: ${findings.length} potential secret(s) detected. Remove or switch to redact mode before sending code to the AI provider.`
    );
    this.name = 'SecretBlockedError';
    this.findings = findings;
  }
}

export interface ReviewProgressEvent {
  stage: 'scanning' | 'caching' | 'chunking' | 'pass' | 'persisting' | 'done';
  message: string;
  pass?: ReviewPass;
  chunkIndex?: number;
  totalChunks?: number;
  percent: number;
}

export interface RunReviewOptions {
  sourceType: 'diff' | 'pr' | 'repo';
  sourceLabel: string;
  sourceUrl?: string | null;
  owner?: string | null;
  repo?: string | null;
  pullNumber?: number | null;
  diffContent: string;
  sourceByPath?: ReadonlyMap<string, string>;
  provider?: ProviderName;
  apiKey?: string;
  providerOverride?: ReviewProvider;
  secretAction?: 'redact' | 'block';
  forceRefresh?: boolean;
  maxTokensPerChunk?: number;
  onProgress?: (event: ReviewProgressEvent) => void;
}

export interface ReviewRunSummary {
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
  createdAt: string;
}

export interface PersistedIssue extends CodeIssue {
  id: string;
  passName: string | null;
}

export interface PersistedReviewResult {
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
  issues: PersistedIssue[];
  refactorings: RefactorSuggestion[];
  secretsFound: SecretFinding[];
  cacheHit: boolean;
  latestRun: ReviewRunSummary | null;
  createdAt: string;
}

const REVIEW_PASSES: readonly ReviewPass[] = [
  'security',
  'performance_bugs',
  'maintainability_tests',
];

function getPassJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(PassOutputSchema) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}

export function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function parseAndValidatePassJson(raw: string): PassOutput {
  const cleaned = stripJsonFences(raw);
  const parsed: unknown = JSON.parse(cleaned);
  return PassOutputSchema.parse(parsed);
}

export async function callPassWithRetry(
  provider: ReviewProvider,
  pass: ReviewPass,
  chunk: DiffChunk,
  totalChunks: number,
  jsonSchema: Record<string, unknown>
): Promise<{
  output: PassOutput;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  retried: boolean;
}> {
  const { systemInstruction, userPrompt } = buildPassPrompt(
    pass,
    chunk.renderedText,
    chunk.index,
    totalChunks
  );

  let totalInput = 0;
  let totalOutput = 0;
  let totalTokens = 0;

  const first = await provider.generateStructuredJson({
    systemInstruction,
    userPrompt,
    jsonSchema,
    temperature: 0.1,
  });

  totalInput += first.usage.inputTokens;
  totalOutput += first.usage.outputTokens;
  totalTokens += first.usage.totalTokens;

  try {
    const validated = parseAndValidatePassJson(first.text);
    return {
      output: validated,
      inputTokens: totalInput,
      outputTokens: totalOutput,
      totalTokens,
      retried: false,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Invalid JSON output';
    const repairPrompt = buildRepairPrompt(first.text, errorMessage);
    const second = await provider.generateStructuredJson({
      systemInstruction,
      userPrompt: repairPrompt,
      jsonSchema,
      temperature: 0.0,
    });

    totalInput += second.usage.inputTokens;
    totalOutput += second.usage.outputTokens;
    totalTokens += second.usage.totalTokens;

    const validated = parseAndValidatePassJson(second.text);
    return {
      output: validated,
      inputTokens: totalInput,
      outputTokens: totalOutput,
      totalTokens,
      retried: true,
    };
  }
}

export function computeContentHash(
  sourceType: string,
  sanitizedContent: string,
  provider: string,
  model: string
): string {
  return crypto
    .createHash('sha256')
    .update(`${sourceType}::${provider}::${model}::${sanitizedContent}`)
    .digest('hex');
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function buildExecutiveSummary(
  passSummaries: readonly string[],
  issues: readonly CodeIssue[],
  healthScore: number,
  filesReviewedCount?: number
): string {
  const uniqueSummaries = Array.from(new Set(passSummaries.map((s) => s.trim()).filter(Boolean)));
  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;
  const scopeNote = filesReviewedCount ? ` across ${filesReviewedCount} file(s)` : '';

  const headline = `Health Score ${healthScore}/100${scopeNote} (${criticalCount} critical, ${warningCount} warning, ${infoCount} info).`;
  if (uniqueSummaries.length === 0) return headline;
  return `${headline} ${uniqueSummaries.slice(0, 6).join(' ')}`;
}

export async function runReviewEngine(
  options: RunReviewOptions
): Promise<PersistedReviewResult> {
  const startedAt = Date.now();
  const emit = options.onProgress;

  emit?.({
    stage: 'scanning',
    message: 'Scanning code for exposed secrets and credentials...',
    percent: 10,
  });

  const scan = scanForSecrets(options.diffContent, options.secretAction ?? 'redact');
  if (scan.blocked) {
    throw new SecretBlockedError(scan.findings);
  }

  const provider =
    options.providerOverride ?? getReviewProvider(options.provider ?? 'gemini', options.apiKey);
  const contentHash = computeContentHash(
    options.sourceType,
    scan.sanitizedContent,
    provider.name,
    provider.model
  );

  emit?.({
    stage: 'caching',
    message: 'Checking review cache...',
    percent: 18,
  });

  if (!options.forceRefresh) {
    const cached = await prisma.review.findUnique({
      where: { contentHash },
      include: {
        issues: true,
        runs: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    if (cached) {
      const durationMs = Math.max(1, Date.now() - startedAt);
      const cacheRun = await prisma.reviewRun.create({
        data: {
          reviewId: cached.id,
          provider: provider.name,
          model: provider.model,
          score: cached.healthScore,
          durationMs,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          cacheHit: true,
          status: 'COMPLETED',
        },
      });

      emit?.({
        stage: 'done',
        message: 'Loaded cached review from database.',
        percent: 100,
      });

      return {
        id: cached.id,
        sourceType: cached.sourceType,
        sourceLabel: cached.sourceLabel,
        sourceUrl: cached.sourceUrl,
        owner: cached.owner,
        repo: cached.repo,
        pullNumber: cached.pullNumber,
        contentHash: cached.contentHash,
        diffContent: cached.diffContent,
        healthScore: cached.healthScore,
        summary: cached.summary,
        issues: cached.issues.map((issue) => ({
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
          how_to_fix: safeJsonParse<string[]>(issue.howToFix, []),
          passName: issue.passName,
        })),
        refactorings: safeJsonParse<RefactorSuggestion[]>(cached.refactorings, []),
        secretsFound:
          scan.findings.length > 0
            ? scan.findings
            : safeJsonParse<SecretFinding[]>(cached.secretsFound, []),
        cacheHit: true,
        latestRun: {
          id: cacheRun.id,
          provider: cacheRun.provider,
          model: cacheRun.model,
          score: cacheRun.score,
          durationMs: cacheRun.durationMs,
          inputTokens: cacheRun.inputTokens,
          outputTokens: cacheRun.outputTokens,
          totalTokens: cacheRun.totalTokens,
          cacheHit: cacheRun.cacheHit,
          status: cacheRun.status,
          createdAt: cacheRun.createdAt.toISOString(),
        },
        createdAt: cached.createdAt.toISOString(),
      };
    }
  }

  emit?.({
    stage: 'chunking',
    message: 'Parsing diff hunks and enriching surrounding context...',
    percent: 25,
  });

  let parsedFiles = parseUnifiedDiff(scan.sanitizedContent);
  if (parsedFiles.length === 0) {
    throw new Error('No reviewable diff hunks or code lines were found.');
  }

  if (options.sourceByPath && options.sourceByPath.size > 0) {
    parsedFiles = attachSurroundingContext(parsedFiles, options.sourceByPath);
  }

  const chunks = chunkDiffFiles(parsedFiles, options.maxTokensPerChunk ?? 8000);
  const jsonSchema = getPassJsonSchema();

  const rawIssuesWithPass: Array<{ issue: CodeIssue; passName: ReviewPass }> = [];
  const allRefactorings: RefactorSuggestion[] = [];
  const passSummaries: string[] = [];

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalTokens = 0;

  const totalSteps = chunks.length * REVIEW_PASSES.length;
  let completedSteps = 0;

  for (const chunk of chunks) {
    for (const pass of REVIEW_PASSES) {
      emit?.({
        stage: 'pass',
        pass,
        chunkIndex: chunk.index,
        totalChunks: chunks.length,
        message: `Running ${pass.replace('_', ' & ')} pass on chunk ${chunk.index + 1}/${chunks.length}...`,
        percent: Math.min(88, 30 + Math.round((completedSteps / Math.max(1, totalSteps)) * 55)),
      });

      const passResult = await callPassWithRetry(
        provider,
        pass,
        chunk,
        chunks.length,
        jsonSchema
      );

      totalInputTokens += passResult.inputTokens;
      totalOutputTokens += passResult.outputTokens;
      totalTokens += passResult.totalTokens;

      passSummaries.push(passResult.output.summary);
      for (const issue of passResult.output.issues) {
        rawIssuesWithPass.push({ issue, passName: pass });
      }
      allRefactorings.push(...passResult.output.refactorings);

      completedSteps++;
    }
  }

  const dedupedIssues = deduplicateIssues(rawIssuesWithPass.map((entry) => entry.issue));
  const passByIssueKey = new Map<string, ReviewPass>();
  for (const entry of rawIssuesWithPass) {
    const key = `${entry.issue.file}::${entry.issue.line_start ?? ''}::${entry.issue.category}::${entry.issue.description}`;
    if (!passByIssueKey.has(key)) {
      passByIssueKey.set(key, entry.passName);
    }
  }

  const dedupedRefactorings = deduplicateRefactorings(allRefactorings);
  const healthScore = calculateHealthScore(dedupedIssues);
  const summary = buildExecutiveSummary(
    passSummaries,
    dedupedIssues,
    healthScore,
    parsedFiles.length
  );

  const report: ReviewReport = ReviewReportSchema.parse({
    overall_health_score: healthScore,
    summary,
    issues: dedupedIssues,
    refactorings: dedupedRefactorings,
  });

  emit?.({
    stage: 'persisting',
    message: 'Saving review report and run telemetry...',
    percent: 92,
  });

  const durationMs = Math.max(1, Date.now() - startedAt);

  const saved = await prisma.$transaction(async (tx) => {
    const existing = await tx.review.findUnique({ where: { contentHash } });
    if (existing) {
      await tx.issue.deleteMany({ where: { reviewId: existing.id } });
    }

    const reviewRecord = await tx.review.upsert({
      where: { contentHash },
      update: {
        sourceType: options.sourceType,
        sourceLabel: options.sourceLabel,
        sourceUrl: options.sourceUrl ?? null,
        owner: options.owner ?? null,
        repo: options.repo ?? null,
        pullNumber: options.pullNumber ?? null,
        diffContent: scan.sanitizedContent,
        healthScore: report.overall_health_score,
        summary: report.summary,
        refactorings: JSON.stringify(report.refactorings),
        secretsFound: JSON.stringify(scan.findings),
      },
      create: {
        sourceType: options.sourceType,
        sourceLabel: options.sourceLabel,
        sourceUrl: options.sourceUrl ?? null,
        owner: options.owner ?? null,
        repo: options.repo ?? null,
        pullNumber: options.pullNumber ?? null,
        contentHash,
        diffContent: scan.sanitizedContent,
        healthScore: report.overall_health_score,
        summary: report.summary,
        refactorings: JSON.stringify(report.refactorings),
        secretsFound: JSON.stringify(scan.findings),
      },
    });

    if (report.issues.length > 0) {
      await tx.issue.createMany({
        data: report.issues.map((issue) => {
          const key = `${issue.file}::${issue.line_start ?? ''}::${issue.category}::${issue.description}`;
          return {
            reviewId: reviewRecord.id,
            severity: issue.severity,
            category: issue.category,
            file: issue.file,
            lineStart: issue.line_start,
            lineEnd: issue.line_end,
            description: issue.description,
            evidence: issue.evidence,
            confidence: issue.confidence,
            suggestedFix: issue.suggested_fix,
            detailedExplanation: issue.detailed_explanation ?? null,
            impact: issue.impact ?? null,
            howToFix: issue.how_to_fix?.length ? JSON.stringify(issue.how_to_fix) : null,
            passName: passByIssueKey.get(key) ?? null,
          };
        }),
      });
    }

    const runRecord = await tx.reviewRun.create({
      data: {
        reviewId: reviewRecord.id,
        provider: provider.name,
        model: provider.model,
        score: report.overall_health_score,
        durationMs,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        totalTokens,
        cacheHit: false,
        status: 'COMPLETED',
      },
    });

    const issues = await tx.issue.findMany({
      where: { reviewId: reviewRecord.id },
    });

    return { reviewRecord, runRecord, issues };
  });

  emit?.({
    stage: 'done',
    message: 'Review complete.',
    percent: 100,
  });

  return {
    id: saved.reviewRecord.id,
    sourceType: saved.reviewRecord.sourceType,
    sourceLabel: saved.reviewRecord.sourceLabel,
    sourceUrl: saved.reviewRecord.sourceUrl,
    owner: saved.reviewRecord.owner,
    repo: saved.reviewRecord.repo,
    pullNumber: saved.reviewRecord.pullNumber,
    contentHash: saved.reviewRecord.contentHash,
    diffContent: saved.reviewRecord.diffContent,
    healthScore: saved.reviewRecord.healthScore,
    summary: saved.reviewRecord.summary,
    issues: saved.issues.map((issue) => ({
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
      how_to_fix: safeJsonParse<string[]>(issue.howToFix, []),
      passName: issue.passName,
    })),
    refactorings: report.refactorings,
    secretsFound: scan.findings,
    cacheHit: false,
    latestRun: {
      id: saved.runRecord.id,
      provider: saved.runRecord.provider,
      model: saved.runRecord.model,
      score: saved.runRecord.score,
      durationMs: saved.runRecord.durationMs,
      inputTokens: saved.runRecord.inputTokens,
      outputTokens: saved.runRecord.outputTokens,
      totalTokens: saved.runRecord.totalTokens,
      cacheHit: saved.runRecord.cacheHit,
      status: saved.runRecord.status,
      createdAt: saved.runRecord.createdAt.toISOString(),
    },
    createdAt: saved.reviewRecord.createdAt.toISOString(),
  };
}
