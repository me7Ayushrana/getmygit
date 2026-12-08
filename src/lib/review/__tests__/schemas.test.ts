import { describe, it, expect, vi } from 'vitest';
import {
  CodeIssueSchema,
  ReviewReportSchema,
  ReviewRequestSchema,
  calculateHealthScore,
  deduplicateIssues,
  type CodeIssue,
} from '../schemas';
import { callPassWithRetry } from '../engine';
import type { ReviewProvider } from '../providers';

describe('Review Zod schemas & health score calculation', () => {
  it('validates a complete ReviewReport', () => {
    const valid = {
      overall_health_score: 76,
      summary: 'Two moderate issues found.',
      issues: [
        {
          severity: 'critical',
          category: 'security',
          file: 'src/auth.ts',
          line_start: 12,
          line_end: 15,
          description: 'SQL injection vulnerability',
          evidence: 'db.query(`SELECT * FROM users WHERE id=${id}`)',
          confidence: 0.95,
          suggested_fix: '--- a/src/auth.ts\n+++ b/src/auth.ts\n@@ -12,1 +12,1 @@\n-db.query(`SELECT * FROM users WHERE id=${id}`)\n+db.query("SELECT * FROM users WHERE id=$1", [id])',
        },
      ],
      refactorings: [
        {
          title: 'Use parameterized query helper',
          file: 'src/auth.ts',
          improved_code: 'await db.query("SELECT * FROM users WHERE id=$1", [id]);',
          rationale: 'Prevents SQL injection by separating code and parameters.',
        },
      ],
    };

    const parsed = ReviewReportSchema.parse(valid);
    expect(parsed.overall_health_score).toBe(76);
    expect(parsed.issues).toHaveLength(1);
  });

  it('rejects out-of-range confidence and invalid severity/category', () => {
    expect(() =>
      CodeIssueSchema.parse({
        severity: 'blocker',
        category: 'security',
        file: 'a.ts',
        line_start: 1,
        line_end: 1,
        description: 'Invalid severity',
        evidence: 'x',
        confidence: 1.5,
        suggested_fix: null,
      })
    ).toThrow();
  });

  it('validates ReviewRequestSchema by mode', () => {
    expect(() => ReviewRequestSchema.parse({ mode: 'diff', diff: '' })).toThrow();
    expect(() => ReviewRequestSchema.parse({ mode: 'pr', url: '' })).toThrow();
    const ok = ReviewRequestSchema.parse({
      mode: 'diff',
      diff: '+const x = 1;',
    });
    expect(ok.provider).toBe('gemini');
    expect(ok.secretAction).toBe('redact');
  });

  it('calculates deterministic health score bounded 0-100', () => {
    expect(calculateHealthScore([])).toBe(100);

    const issues: CodeIssue[] = [
      {
        severity: 'critical',
        category: 'security',
        file: 'a.ts',
        line_start: 1,
        line_end: 2,
        description: 'SQL injection',
        evidence: 'raw',
        confidence: 1,
        suggested_fix: null,
      },
      {
        severity: 'warning',
        category: 'bug',
        file: 'a.ts',
        line_start: 10,
        line_end: 10,
        description: 'Missing null guard',
        evidence: 'user.name',
        confidence: 0.8,
        suggested_fix: null,
      },
      {
        severity: 'info',
        category: 'style',
        file: 'a.ts',
        line_start: 20,
        line_end: 20,
        description: 'Unused var',
        evidence: 'const tmp = 1',
        confidence: 0.5,
        suggested_fix: null,
      },
    ];

    const score = calculateHealthScore(issues);
    expect(score).toBeLessThan(80);
    expect(score).toBeGreaterThan(50);

    const manyCriticals = Array.from({ length: 10 }, (_, idx) => ({
      ...issues[0],
      line_start: idx + 1,
      line_end: idx + 1,
    }));
    expect(calculateHealthScore(manyCriticals)).toBe(0);
  });

  it('deduplicates overlapping issues and preserves highest severity + patch', () => {
    const deduped = deduplicateIssues([
      {
        severity: 'warning',
        category: 'security',
        file: 'src/api.ts',
        line_start: 10,
        line_end: 12,
        description: 'SQL injection risk from unparameterized query interpolation',
        evidence: 'SELECT * FROM users',
        confidence: 0.7,
        suggested_fix: null,
      },
      {
        severity: 'critical',
        category: 'security',
        file: 'src/api.ts',
        line_start: 11,
        line_end: 12,
        description: 'SQL injection risk via query string interpolation',
        evidence: 'SELECT * FROM users',
        confidence: 0.95,
        suggested_fix: '--- a/src/api.ts\n+++ b/src/api.ts',
      },
    ]);

    expect(deduped).toHaveLength(1);
    expect(deduped[0].severity).toBe('critical');
    expect(deduped[0].suggested_fix).toContain('--- a/src/api.ts');
  });

  it('retries once when provider returns malformed JSON', async () => {
    const generateMock = vi
      .fn()
      .mockResolvedValueOnce({
        text: '{ malformed json :::',
        usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({
          summary: 'Repaired response.',
          issues: [],
          refactorings: [],
        }),
        usage: { inputTokens: 12, outputTokens: 8, totalTokens: 20 },
      });

    const provider: ReviewProvider = {
      name: 'gemini',
      model: 'gemini-2.5-flash',
      generateStructuredJson: generateMock,
    };

    const result = await callPassWithRetry(
      provider,
      'security',
      {
        index: 0,
        files: [],
        renderedText: '+const a = 1;',
        estimatedTokens: 10,
      },
      1,
      {}
    );

    expect(generateMock).toHaveBeenCalledTimes(2);
    expect(result.retried).toBe(true);
    expect(result.output.summary).toBe('Repaired response.');
    expect(result.totalTokens).toBe(35);
  });
});
