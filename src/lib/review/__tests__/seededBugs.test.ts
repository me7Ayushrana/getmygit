import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { scanForSecrets } from '../secretScanner';
import { parseUnifiedDiff, chunkDiffFiles } from '../diffParser';
import { callPassWithRetry } from '../engine';
import { calculateHealthScore, deduplicateIssues, type CodeIssue } from '../schemas';
import { UNTRUSTED_START, UNTRUSTED_END } from '../prompts';
import { exportToMarkdown, exportToSarif } from '../exporters';
import type { ReviewProvider } from '../providers';

const FIXTURE_PATH = path.join(__dirname, 'fixtures', 'sample-bugs.diff');
const SYNTHETIC_STRIPE_KEY = ['sk', 'live', '99887766554433221100aabbcc'].join('_');
const SYNTHETIC_GOOGLE_KEY = ['AIza', 'SyD9xK2mP7qR4tV8wZ1nB5cF0hJ3kL6mN9p'].join('');

describe('Seeded bugs fixture verification', () => {
  it('detects SQL injection, hardcoded secret, N+1 query, and missing null check in sample-bugs.diff', async () => {
    const rawDiff = fs
      .readFileSync(FIXTURE_PATH, 'utf-8')
      .replace('__SYNTHETIC_STRIPE_TEST_KEY__', SYNTHETIC_STRIPE_KEY)
      .replace('__SYNTHETIC_GOOGLE_TEST_KEY__', SYNTHETIC_GOOGLE_KEY);

    // 1. Secret scanner must catch the hardcoded Stripe & Google keys before LLM invocation
    const scan = scanForSecrets(rawDiff, 'redact');
    expect(scan.hasSecrets).toBe(true);
    expect(scan.findings.some((f) => f.type === 'OPENAI_OR_STRIPE_KEY')).toBe(true);
    expect(scan.findings.some((f) => f.type === 'GOOGLE_API_KEY')).toBe(true);
    expect(scan.sanitizedContent).not.toContain(SYNTHETIC_STRIPE_KEY);

    // 2. Parse & chunk sanitized diff
    const parsedFiles = parseUnifiedDiff(scan.sanitizedContent);
    expect(parsedFiles.map((f) => f.path)).toEqual([
      'src/services/orderService.ts',
      'src/config/payments.ts',
    ]);
    const chunks = chunkDiffFiles(parsedFiles, 6000);
    expect(chunks.length).toBeGreaterThanOrEqual(1);

    // 3. Deterministic provider inspecting prompt delimiters and returning seeded findings
    const seenPrompts: string[] = [];
    const mockProvider: ReviewProvider = {
      name: 'gemini',
      model: 'gemini-2.5-flash',
      async generateStructuredJson(req) {
        seenPrompts.push(req.userPrompt);
        expect(req.systemInstruction).toContain('UNTRUSTED DATA');
        expect(req.userPrompt).toContain(UNTRUSTED_START);
        expect(req.userPrompt).toContain(UNTRUSTED_END);
        // Secret values must already be redacted before reaching the provider
        expect(req.userPrompt).not.toContain(SYNTHETIC_STRIPE_KEY);

        if (req.userPrompt.includes('Security Audit Pass')) {
          return {
            text: JSON.stringify({
              summary: 'Detected SQL injection and hardcoded secret placeholder.',
              issues: [
                {
                  severity: 'critical',
                  category: 'security',
                  file: 'src/services/orderService.ts',
                  line_start: 7,
                  line_end: 8,
                  description: 'SQL injection via template literal interpolation in rawQuery.',
                  evidence: 'const query = `SELECT id, email, role FROM users WHERE email = \'${email}\'`;',
                  confidence: 0.98,
                  suggested_fix:
                    '--- a/src/services/orderService.ts\n+++ b/src/services/orderService.ts\n@@ -7,2 +7,2 @@\n-  const query = `SELECT id, email, role FROM users WHERE email = \'${email}\'`;\n-  return db.rawQuery(query);\n+  return db.rawQuery("SELECT id, email, role FROM users WHERE email = $1", [email]);',
                },
                {
                  severity: 'critical',
                  category: 'security',
                  file: 'src/config/payments.ts',
                  line_start: 3,
                  line_end: 3,
                  description: 'Hardcoded secret / API key committed in source configuration.',
                  evidence: 'gatewayKey: "[REDACTED:GOOGLE_API_KEY]"',
                  confidence: 0.96,
                  suggested_fix: null,
                },
              ],
              refactorings: [],
            }),
            usage: { inputTokens: 100, outputTokens: 80, totalTokens: 180 },
          };
        }

        if (req.userPrompt.includes('Correctness & Performance Pass')) {
          return {
            text: JSON.stringify({
              summary: 'Detected missing null check and N+1 query inside loop.',
              issues: [
                {
                  severity: 'warning',
                  category: 'bug',
                  file: 'src/services/orderService.ts',
                  line_start: 14,
                  line_end: 14,
                  description: 'Missing null check on user and user.profile before dereferencing.',
                  evidence: 'return user.profile.displayName.trim().toUpperCase();',
                  confidence: 0.92,
                  suggested_fix: null,
                },
                {
                  severity: 'warning',
                  category: 'performance',
                  file: 'src/services/orderService.ts',
                  line_start: 20,
                  line_end: 23,
                  description: 'N+1 query pattern executing db.order.findMany inside a loop.',
                  evidence: 'for (const customerId of customerIds) { const orders = await db.order.findMany',
                  confidence: 0.9,
                  suggested_fix: null,
                },
              ],
              refactorings: [],
            }),
            usage: { inputTokens: 100, outputTokens: 70, totalTokens: 170 },
          };
        }

        return {
          text: JSON.stringify({
            summary: 'Add unit tests covering null user and batched order queries.',
            issues: [],
            refactorings: [],
          }),
          usage: { inputTokens: 90, outputTokens: 40, totalTokens: 130 },
        };
      },
    };

    const collected: CodeIssue[] = [];
    for (const pass of ['security', 'performance_bugs', 'maintainability_tests'] as const) {
      const res = await callPassWithRetry(mockProvider, pass, chunks[0], chunks.length, {});
      collected.push(...res.output.issues);
    }

    const deduped = deduplicateIssues(collected);
    const descriptions = deduped.map((i) => i.description.toLowerCase()).join(' | ');
    expect(descriptions).toContain('sql injection');
    expect(descriptions).toContain('hardcoded secret');
    expect(descriptions).toContain('missing null check');
    expect(descriptions).toContain('n+1 query');
    expect(seenPrompts).toHaveLength(3);

    const score = calculateHealthScore(deduped);
    expect(score).toBeLessThan(60);

    // 4. Verify Markdown and SARIF export formats
    const exportInput = {
      id: 'rev_fixture',
      sourceType: 'diff',
      sourceLabel: 'sample-bugs.diff',
      healthScore: score,
      summary: 'Seeded bug verification report.',
      createdAt: new Date('2026-12-01T00:00:00Z'),
      issues: deduped,
      refactorings: [],
    };
    const md = exportToMarkdown(exportInput);
    expect(md).toContain('# AI Code Review Report: sample-bugs.diff');
    expect(md).toContain('SQL injection');

    const sarif = exportToSarif(exportInput) as { version: string; runs: Array<{ results: unknown[] }> };
    expect(sarif.version).toBe('2.1.0');
    expect(sarif.runs[0].results).toHaveLength(4);
  });
});
