import type { CodeIssue, RefactorSuggestion } from './schemas';

export interface ExportableReview {
  id: string;
  sourceType: string;
  sourceLabel: string;
  sourceUrl?: string | null;
  healthScore: number;
  summary: string;
  createdAt: Date | string;
  issues: CodeIssue[];
  refactorings: RefactorSuggestion[];
}

function escapeMd(text: string): string {
  return text.replace(/\|/g, '\\|');
}

export function exportToMarkdown(review: ExportableReview): string {
  const created =
    typeof review.createdAt === 'string'
      ? review.createdAt
      : review.createdAt.toISOString();

  const counts = {
    critical: review.issues.filter((i) => i.severity === 'critical').length,
    warning: review.issues.filter((i) => i.severity === 'warning').length,
    info: review.issues.filter((i) => i.severity === 'info').length,
  };

  const lines: string[] = [
    `# AI Code Review Report: ${review.sourceLabel}`,
    '',
    `- **Review ID:** \`${review.id}\``,
    `- **Source Type:** ${review.sourceType}`,
    ...(review.sourceUrl ? [`- **Source URL:** ${review.sourceUrl}`] : []),
    `- **Generated At:** ${created}`,
    `- **Health Score:** **${review.healthScore}/100**`,
    `- **Findings:** ${counts.critical} Critical, ${counts.warning} Warning, ${counts.info} Info`,
    '',
    '## Executive Summary',
    '',
    review.summary,
    '',
    '## Detected Issues',
    '',
  ];

  if (review.issues.length === 0) {
    lines.push('No issues were detected.');
  } else {
    lines.push('| Severity | Category | File | Lines | Confidence | Description |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const issue of review.issues) {
      const lineRange =
        issue.line_start !== null
          ? issue.line_end && issue.line_end !== issue.line_start
            ? `${issue.line_start}-${issue.line_end}`
            : `${issue.line_start}`
          : '-';
      lines.push(
        `| ${issue.severity.toUpperCase()} | ${issue.category} | \`${escapeMd(issue.file)}\` | ${lineRange} | ${Math.round(issue.confidence * 100)}% | ${escapeMd(issue.description)} |`
      );
    }

    lines.push('');
    review.issues.forEach((issue, index) => {
      const loc =
        issue.line_start !== null
          ? `${issue.file}:${issue.line_start}${issue.line_end ? `-${issue.line_end}` : ''}`
          : issue.file;
      lines.push(`### ${index + 1}. [${issue.severity.toUpperCase()}] ${issue.category} — \`${loc}\``);
      lines.push('');
      lines.push(issue.description);
      if (issue.detailed_explanation) {
        lines.push('');
        lines.push(`**Detailed Explanation:** ${issue.detailed_explanation}`);
      }
      if (issue.impact) {
        lines.push('');
        lines.push(`**Impact:** ${issue.impact}`);
      }
      if (issue.how_to_fix && issue.how_to_fix.length > 0) {
        lines.push('');
        lines.push('**How to Fix:**');
        issue.how_to_fix.forEach((step, idx) => {
          lines.push(`${idx + 1}. ${step}`);
        });
      }
      lines.push('');
      lines.push('**Evidence:**');
      lines.push('```');
      lines.push(issue.evidence);
      lines.push('```');
      if (issue.suggested_fix) {
        lines.push('');
        lines.push('**Suggested Fix (Unified Diff):**');
        lines.push('```diff');
        lines.push(issue.suggested_fix);
        lines.push('```');
      }
      lines.push('');
    });
  }

  if (review.refactorings.length > 0) {
    lines.push('## Refactoring Suggestions');
    lines.push('');
    review.refactorings.forEach((ref, idx) => {
      lines.push(`### ${idx + 1}. ${ref.title}${ref.file ? ` (\`${ref.file}\`)` : ''}`);
      lines.push('');
      lines.push(ref.rationale);
      lines.push('');
      lines.push('```');
      lines.push(ref.improved_code);
      lines.push('```');
      lines.push('');
    });
  }

  return lines.join('\n');
}

function mapSeverityToSarifLevel(severity: CodeIssue['severity']): 'error' | 'warning' | 'note' {
  switch (severity) {
    case 'critical':
      return 'error';
    case 'warning':
      return 'warning';
    case 'info':
      return 'note';
  }
}

/**
 * Generates a SARIF v2.1.0 document suitable for GitHub Code Scanning / CI ingestion.
 */
export function exportToSarif(review: ExportableReview): Record<string, unknown> {
  const ruleMap = new Map<string, { id: string; name: string; shortDescription: { text: string } }>();

  const results = review.issues.map((issue) => {
    const ruleId = `getmygit/${issue.category}/${issue.severity}`;
    if (!ruleMap.has(ruleId)) {
      ruleMap.set(ruleId, {
        id: ruleId,
        name: `${issue.category}-${issue.severity}`,
        shortDescription: {
          text: `AI Review (${issue.category}, ${issue.severity})`,
        },
      });
    }

    const region: Record<string, number> = {
      startLine: Math.max(1, issue.line_start ?? 1),
    };
    if (issue.line_end && issue.line_end >= region.startLine) {
      region.endLine = issue.line_end;
    }

    return {
      ruleId,
      level: mapSeverityToSarifLevel(issue.severity),
      message: {
        text: `${issue.description}\n\nEvidence:\n${issue.evidence}`,
      },
      locations: [
        {
          physicalLocation: {
            artifactLocation: {
              uri: issue.file.replace(/^\/+/, ''),
            },
            region,
          },
        },
      ],
      properties: {
        category: issue.category,
        confidence: issue.confidence,
        suggestedFix: issue.suggested_fix,
      },
    };
  });

  return {
    $schema: 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'getmygit-ai-reviewer',
            informationUri: 'https://github.com/me7Ayushrana/getmygit',
            version: '1.0.0',
            rules: Array.from(ruleMap.values()),
          },
        },
        invocations: [
          {
            executionSuccessful: true,
          },
        ],
        properties: {
          reviewId: review.id,
          healthScore: review.healthScore,
          sourceLabel: review.sourceLabel,
        },
        results,
      },
    ],
  };
}
