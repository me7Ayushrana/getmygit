import { describe, it, expect } from 'vitest';
import { assessRepositoryRisks, inspectFileContent } from '../riskAssessment';
import type { FileTreeNode } from '@/types';

describe('Genuine repository risk assessment', () => {
  it('does not flag standard lint/build/css configs as High risk', () => {
    const fileTree: FileTreeNode[] = [
      { path: 'eslint.config.mjs', type: 'blob', sha: '1', size: 465 },
      { path: 'next.config.ts', type: 'blob', sha: '2', size: 133 },
      { path: 'postcss.config.js', type: 'blob', sha: '3', size: 94 },
      { path: 'src/app/api/auth/login/route.ts', type: 'blob', sha: '4', size: 448 },
      { path: '.env.example', type: 'blob', sha: '5', size: 220 },
    ];

    const report = assessRepositoryRisks(fileTree, { hasReadme: true });

    const eslintItem = report.items.find((i) => i.path === 'eslint.config.mjs');
    const nextItem = report.items.find((i) => i.path === 'next.config.ts');
    const postcssItem = report.items.find((i) => i.path === 'postcss.config.js');
    const authItem = report.items.find((i) => i.path === 'src/app/api/auth/login/route.ts');
    const envExample = report.items.find((i) => i.path === '.env.example');

    expect(eslintItem?.riskLevel).toBe('Low');
    expect(nextItem?.riskLevel).toBe('Low');
    expect(postcssItem?.riskLevel).toBe('Low');
    expect(authItem?.riskLevel).toBe('Medium');
    expect(envExample).toBeUndefined();
    expect(report.counts.high).toBe(0);
    expect(report.counts.medium).toBe(1);
    expect(report.counts.low).toBe(3);
  });

  it('elevates files to High risk with remediation steps when content contains actual vulnerabilities', () => {
    const vulnerableRoute = `
export async function POST(req: Request) {
  const { email } = await req.json();
  const secret = process.env.JWT_SECRET || 'hardcoded-fallback-secret-123';
  const sql = \`SELECT * FROM users WHERE email = '\${email}'\`;
  return { secret, sql };
}`;
    const findings = inspectFileContent('src/app/api/auth/login/route.ts', vulnerableRoute);
    expect(findings.some((f) => f.riskLevel === 'High')).toBe(true);
    expect(findings[0].howToFix.length).toBeGreaterThan(0);
    expect(findings[0].expandedDetails.length).toBeGreaterThan(20);

    const report = assessRepositoryRisks(
      [{ path: 'src/app/api/auth/login/route.ts', type: 'blob', sha: '4', size: 448 }],
      {
        inspectedContents: new Map([['src/app/api/auth/login/route.ts', vulnerableRoute]]),
      }
    );
    expect(report.counts.high).toBe(1);
    expect(report.items[0].riskLevel).toBe('High');
    expect(report.items[0].source).toBe('content-scan');
  });

  it('flags tracked .env files as High risk with git rm fix guidance', () => {
    const report = assessRepositoryRisks([
      { path: '.env', type: 'blob', sha: '1', size: 120 },
    ]);
    expect(report.counts.high).toBe(1);
    expect(report.items[0].howToFix.some((step) => step.includes('git rm --cached'))).toBe(true);
  });
});
