export interface SecretFinding {
  type: string;
  file: string;
  line: number;
  preview: string;
  severity: 'critical' | 'warning';
}

export interface SecretScanResult {
  hasSecrets: boolean;
  blocked: boolean;
  findings: SecretFinding[];
  sanitizedContent: string;
}

interface SecretRule {
  type: string;
  pattern: RegExp;
  severity: 'critical' | 'warning';
  captureGroup?: number;
}

const SECRET_RULES: SecretRule[] = [
  {
    type: 'PRIVATE_KEY',
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g,
    severity: 'critical',
  },
  {
    type: 'AWS_ACCESS_KEY',
    pattern: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/g,
    severity: 'critical',
    captureGroup: 1,
  },
  {
    type: 'GITHUB_TOKEN',
    pattern: /\b(gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
    severity: 'critical',
    captureGroup: 1,
  },
  {
    type: 'GOOGLE_API_KEY',
    pattern: /\b(AIza[0-9A-Za-z\-_]{35})\b/g,
    severity: 'critical',
    captureGroup: 1,
  },
  {
    type: 'OPENAI_OR_STRIPE_KEY',
    pattern: /\b((?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}|sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,})\b/g,
    severity: 'critical',
    captureGroup: 1,
  },
  {
    type: 'SLACK_TOKEN',
    pattern: /\b(xox[baprs]-[0-9A-Za-z-]{10,})\b/g,
    severity: 'critical',
    captureGroup: 1,
  },
  {
    type: 'JWT_TOKEN',
    pattern: /\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
    severity: 'warning',
    captureGroup: 1,
  },
  {
    type: 'CONNECTION_STRING_PASSWORD',
    pattern: /\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s]+:([^@\s]{6,})@/gi,
    severity: 'critical',
    captureGroup: 1,
  },
  {
    type: 'HARDCODED_CREDENTIAL',
    pattern:
      /(?:password|passwd|pwd|api_?key|secret_?key|auth_?token|access_?token|client_?secret|private_?key|jwt_?secret)\s*[:=]\s*(['"`])([^'"`\n]{8,})\1/gi,
    severity: 'critical',
    captureGroup: 2,
  },
];

const PLACEHOLDER_REGEX =
  /^(?:your[_-]|example|changeme|placeholder|replace[_-]|dummy|test[_-]?secret|process\.env|import\.meta|redacted|<[^>]+>|\*+)/i;

function maskValue(value: string): string {
  if (value.length <= 8) return '***';
  return `${value.slice(0, 4)}...${value.slice(-3)}`;
}

/**
 * Scans code or unified diff content for secrets before it leaves the server.
 * When `mode === 'block'`, sets `blocked = true` if any secrets are detected.
 * Always produces `sanitizedContent` with secrets replaced by `[REDACTED:<TYPE>]`.
 */
export function scanForSecrets(
  content: string,
  mode: 'redact' | 'block' = 'redact'
): SecretScanResult {
  const lines = content.split('\n');
  const findings: SecretFinding[] = [];
  let currentFile = 'input';

  const sanitizedLines = lines.map((line, index) => {
    const fileHeader = line.match(/^(?:\+\+\+ b\/|=== FILE:\s*)(.+?)(?:\s*===)?$/);
    if (fileHeader) {
      currentFile = fileHeader[1].trim();
    }

    // Only skip explicitly deleted diff lines when scanning for introduced secrets
    if (line.startsWith('-') && !line.startsWith('---')) {
      return line;
    }

    let updatedLine = line;
    for (const rule of SECRET_RULES) {
      rule.pattern.lastIndex = 0;
      updatedLine = updatedLine.replace(rule.pattern, (fullMatch, ...args) => {
        const captured =
          rule.captureGroup !== undefined ? String(args[rule.captureGroup - 1] ?? fullMatch) : fullMatch;

        if (PLACEHOLDER_REGEX.test(captured.trim()) || captured.includes('[REDACTED:')) {
          return fullMatch;
        }

        findings.push({
          type: rule.type,
          file: currentFile,
          line: index + 1,
          preview: maskValue(captured),
          severity: rule.severity,
        });

        if (rule.captureGroup !== undefined && captured !== fullMatch) {
          return fullMatch.replace(captured, `[REDACTED:${rule.type}]`);
        }
        return `[REDACTED:${rule.type}]`;
      });
    }

    return updatedLine;
  });

  return {
    hasSecrets: findings.length > 0,
    blocked: mode === 'block' && findings.length > 0,
    findings,
    sanitizedContent: sanitizedLines.join('\n'),
  };
}
