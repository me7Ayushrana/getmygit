import type { FileTreeNode } from '@/types';
import type { PersistedIssue, PersistedReviewResult } from '@/lib/review/engine';
import { scanForSecrets } from '@/lib/review/secretScanner';

export type RiskLevel = 'High' | 'Medium' | 'Low';

export interface RiskItem {
  path: string;
  size: number;
  riskLevel: RiskLevel;
  riskScore: number;
  category: string;
  reason: string;
  summary: string;
  expandedDetails: string;
  evidence?: string;
  howToFix: string[];
  fixSnippet?: string;
  source: 'content-scan' | 'ai-review' | 'structural-audit';
}

export interface RepoRiskReport {
  items: RiskItem[];
  counts: {
    high: number;
    medium: number;
    low: number;
  };
  healthScore: number;
  readiness: {
    architecture: { label: string; score: number };
    security: { label: string; score: number };
    documentation: { label: string; score: number };
  };
}

interface ContentFinding {
  riskLevel: RiskLevel;
  riskScore: number;
  category: string;
  reason: string;
  summary: string;
  expandedDetails: string;
  evidence: string;
  howToFix: string[];
  fixSnippet?: string;
}

const TOOLING_CONFIG_REGEX =
  /(?:^|\/)(?:eslint\.config\.(?:js|mjs|cjs|ts)|postcss\.config\.(?:js|mjs|cjs|ts)|tailwind\.config\.(?:js|mjs|cjs|ts)|tsconfig(?:\.[^.]+)?\.json|vitest\.config\.(?:js|mjs|ts|mts)|jest\.config\.(?:js|mjs|ts)|prettier(?:\.config)?\.(?:js|mjs|cjs|json)|\.eslintrc(?:\.[^/]+)?|\.prettierrc(?:\.[^/]+)?|babel\.config\.(?:js|json)|components\.json|package\.json)$/i;

const ENV_EXAMPLE_REGEX = /(?:^|\/)\.env\.(?:example|sample|template|dist|local\.example)$/i;
const COMMITTED_ENV_REGEX = /(?:^|\/)\.env(?:\.(?:local|development|production|staging|test))?$/i;
const PRIVATE_KEY_REGEX =
  /(?:^|\/)(?:id_rsa|id_ed25519|id_dsa|credentials\.json|service[-_]?account.*\.json)|\.(?:pem|key|p12|pfx|keystore|jks)$/i;
const AUTH_SECURITY_REGEX =
  /(?:^|\/)(?:auth|login|register|signup|session|jwt|oauth|token|password|security|permission|rbac|middleware)(?:\/|\.|$)/i;
const INFRA_DEPLOY_REGEX =
  /(?:^|\/)(?:dockerfile|docker-compose\.ya?ml|\.github\/workflows\/[^/]+\.ya?ml|terraform\/|helm\/|k8s\/)/i;
const DATA_PAYMENT_REGEX =
  /(?:^|\/)(?:prisma\/schema\.prisma|payment|billing|stripe|webhook|checkout|database|db\/)/i;
const NEXT_OR_FRAMEWORK_CONFIG_REGEX =
  /(?:^|\/)(?:next\.config\.(?:js|mjs|ts)|vite\.config\.(?:js|ts|mjs)|nuxt\.config\.(?:js|ts)|remix\.config\.(?:js|ts))$/i;

function extractLineSnippet(content: string, lineNumber: number): string {
  const lines = content.split('\n');
  const start = Math.max(0, lineNumber - 2);
  const end = Math.min(lines.length, lineNumber + 1);
  return lines
    .slice(start, end)
    .map((text, idx) => `${start + idx + 1}: ${text}`)
    .join('\n');
}

function findLineNumber(content: string, index: number): number {
  return content.slice(0, index).split('\n').length;
}

/**
 * Performs genuine static inspection on fetched file content so risk levels reflect
 * actual vulnerabilities or hardening gaps rather than naive filename guesses.
 */
export function inspectFileContent(path: string, content: string): ContentFinding[] {
  const findings: ContentFinding[] = [];
  if (!content || !content.trim()) return findings;

  // 1. Secret / credential scan
  const secretScan = scanForSecrets(content, 'redact');
  if (secretScan.hasSecrets) {
    const first = secretScan.findings[0];
    findings.push({
      riskLevel: 'High',
      riskScore: 95,
      category: 'Exposed Secret',
      reason: `Hardcoded ${first.type} detected`,
      summary: `${secretScan.findings.length} credential pattern(s) detected in ${path} (line ${first.line}).`,
      expandedDetails: `A potential secret (${first.type}, preview: ${first.preview}) was found directly in source control at line ${first.line}. Anyone with read access to the repository or build artifacts can extract and abuse this credential.`,
      evidence: extractLineSnippet(secretScan.sanitizedContent, first.line),
      howToFix: [
        'Immediately revoke or rotate the exposed credential in the provider dashboard.',
        'Move the value to an untracked .env file or secrets manager and reference process.env.<NAME>.',
        'Scrub the secret from git history (e.g., git filter-repo) if the repository is shared or public.',
      ],
      fixSnippet: `const secret = process.env.APP_SECRET;\nif (!secret) {\n  throw new Error('Missing APP_SECRET environment variable');\n}`,
    });
  }

  // 2. Weak hardcoded secret fallback (e.g., process.env.JWT_SECRET || 'dev-secret')
  const fallbackSecretMatch = content.match(
    /(?:process\.env\.[A-Z0-9_]*(?:SECRET|KEY|TOKEN|PASSWORD)[A-Z0-9_]*)\s*(?:\|\||\?\?)\s*(['"`])([^'"`\n]{4,})\1/
  );
  if (fallbackSecretMatch && fallbackSecretMatch.index !== undefined) {
    const line = findLineNumber(content, fallbackSecretMatch.index);
    findings.push({
      riskLevel: 'High',
      riskScore: 84,
      category: 'Authentication Security',
      reason: 'Hardcoded secret fallback',
      summary: `Hardcoded fallback credential used when environment variable is unset (line ${line}).`,
      expandedDetails: `If the environment variable is omitted in production, the application silently falls back to a predictable literal string (${fallbackSecretMatch[1]}...${fallbackSecretMatch[1]}). Attackers can forge signed tokens or bypass authentication.`,
      evidence: extractLineSnippet(content, line),
      howToFix: [
        'Remove the hardcoded fallback string completely in production paths.',
        'Fail fast on startup or throw an explicit configuration error if the required environment variable is missing.',
        'Keep development-only defaults strictly gated behind NODE_ENV === "development".',
      ],
      fixSnippet: `const jwtSecret = process.env.JWT_SECRET;\nif (!jwtSecret) {\n  throw new Error('JWT_SECRET must be set');\n}`,
    });
  }

  // 3. SQL / Shell string interpolation
  const injectionMatch = content.match(
    /(?:\b(?:SELECT|INSERT|UPDATE|DELETE)\b[\s\S]{0,120}\$\{|\b(?:exec|execSync|spawnSync)\s*\(\s*`[^`]*\$\{)/i
  );
  if (injectionMatch && injectionMatch.index !== undefined) {
    const line = findLineNumber(content, injectionMatch.index);
    findings.push({
      riskLevel: 'High',
      riskScore: 90,
      category: 'Injection Risk',
      reason: 'Dynamic query or command interpolation',
      summary: `Template interpolation detected inside a SQL query or shell command (line ${line}).`,
      expandedDetails: `Interpolating user-controlled variables directly into SQL queries or shell commands allows attackers to alter query logic or execute arbitrary OS commands.`,
      evidence: extractLineSnippet(content, line),
      howToFix: [
        'Replace template string SQL with parameterized placeholders ($1, ?) or ORM query builders.',
        'For child processes, use execFile / spawn with an explicit argument array and shell: false.',
        'Validate and sanitize all untrusted inputs with a strict schema (e.g., Zod) before use.',
      ],
      fixSnippet: `// Parameterized query example\nawait prisma.user.findUnique({ where: { email: parsedEmail } });`,
    });
  }

  // 4. Dangerous dynamic code / HTML execution
  const xssOrEvalMatch = content.match(
    /(?:\beval\s*\(|new\s+Function\s*\(|dangerouslySetInnerHTML\s*=|rejectUnauthorized\s*:\s*false)/
  );
  if (xssOrEvalMatch && xssOrEvalMatch.index !== undefined) {
    const line = findLineNumber(content, xssOrEvalMatch.index);
    findings.push({
      riskLevel: 'High',
      riskScore: 82,
      category: 'Code Execution / XSS',
      reason: `Unsafe sink (${xssOrEvalMatch[0].replace(/\s+/g, ' ').trim()})`,
      summary: `Potentially unsafe execution or TLS bypass pattern found at line ${line}.`,
      expandedDetails: `Patterns such as eval(), new Function(), unescaped dangerouslySetInnerHTML, or rejectUnauthorized: false weaken XSS boundaries, allow arbitrary code evaluation, or disable TLS certificate verification.`,
      evidence: extractLineSnippet(content, line),
      howToFix: [
        'Avoid eval() and new Function(); use safe parsers (JSON.parse) or explicit dispatch maps.',
        'Sanitize HTML with DOMPurify before rendering, or render safe React/Markdown components.',
        'Keep TLS certificate validation enabled in production.',
      ],
    });
  }

  // 5. Auth route without visible rate-limiting check
  if (AUTH_SECURITY_REGEX.test(path) && /export\s+async\s+function\s+POST\b/.test(content)) {
    const hasRateLimit = /rateLimit|checkRateLimit|limiter|upstash|ratelimit/i.test(content);
    if (!hasRateLimit) {
      findings.push({
        riskLevel: 'Medium',
        riskScore: 62,
        category: 'Auth Hardening',
        reason: 'Auth endpoint missing rate limiting',
        summary: `POST handler in ${path} does not appear to enforce request rate limiting.`,
        expandedDetails: `Authentication endpoints (login, registration, password reset) without per-IP or per-account throttling are vulnerable to brute-force password guessing and credential stuffing attacks.`,
        evidence: content.split('\n').slice(0, 12).join('\n'),
        howToFix: [
          'Apply a sliding-window or token-bucket rate limiter on the authentication POST handler.',
          'Return HTTP 429 with a Retry-After header when attempts exceed the threshold.',
          'Ensure passwords are verified with constant-time bcrypt/argon2 comparison and generic error messages.',
        ],
        fixSnippet: `const rate = checkRateLimit(\`auth:\${clientIp}\`, 10, 15 * 60 * 1000);\nif (!rate.allowed) {\n  return NextResponse.json({ error: 'Too many attempts' }, { status: 429 });\n}`,
      });
    }
  }

  // 6. Next.js / framework config inspection
  if (NEXT_OR_FRAMEWORK_CONFIG_REGEX.test(path)) {
    if (/ignoreBuildErrors\s*:\s*true|ignoreDuringBuilds\s*:\s*true/.test(content)) {
      findings.push({
        riskLevel: 'Medium',
        riskScore: 52,
        category: 'Build Safety',
        reason: 'Type/Lint checks bypassed on build',
        summary: `${path} suppresses TypeScript or ESLint build errors.`,
        expandedDetails: `Bypassing type or lint checks during production builds can allow runtime bugs and broken contracts to ship unnoticed.`,
        evidence: content.trim(),
        howToFix: [
          'Remove ignoreBuildErrors: true / ignoreDuringBuilds: true from your framework config.',
          'Fix reported TypeScript or lint errors in CI before deployment.',
        ],
      });
    }
  }

  // 7. Error swallowing (`catch (...) {}`)
  const emptyCatchMatch = content.match(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/);
  if (emptyCatchMatch && emptyCatchMatch.index !== undefined) {
    const line = findLineNumber(content, emptyCatchMatch.index);
    findings.push({
      riskLevel: 'Low',
      riskScore: 28,
      category: 'Error Handling',
      reason: 'Silent empty catch block',
      summary: `Empty catch block swallows errors silently at line ${line}.`,
      expandedDetails: `Silently ignoring exceptions hides failures during debugging and can leave application state inconsistent.`,
      evidence: extractLineSnippet(content, line),
      howToFix: [
        'Log the error with context or return a structured fallback response instead of an empty catch.',
        'Re-throw unexpected errors when the caller needs to handle failure.',
      ],
    });
  }

  return findings;
}

function classifyStructuralFile(file: FileTreeNode): RiskItem | null {
  const path = file.path;
  const lower = path.toLowerCase();
  const size = file.size || 0;

  // Ignore example env templates — they are safe documentation files
  if (ENV_EXAMPLE_REGEX.test(lower)) {
    return null;
  }

  // Committed .env or private keys are genuinely High Risk
  if (COMMITTED_ENV_REGEX.test(lower) || PRIVATE_KEY_REGEX.test(lower)) {
    return {
      path,
      size,
      riskLevel: 'High',
      riskScore: 92,
      category: 'Secret Exposure',
      reason: 'Tracked environment or key file',
      summary: `${path} appears to be a committed environment or cryptographic key file.`,
      expandedDetails: `Tracking .env files or private key files (*.pem, *.key, id_rsa, credentials.json) in Git exposes secrets to anyone who clones or forks the repository.`,
      howToFix: [
        'Add the file pattern to .gitignore immediately.',
        'Remove it from Git tracking with `git rm --cached ' + path + '` without deleting your local copy.',
        'Rotate every API key, database password, or token previously stored in this file.',
      ],
      fixSnippet: `# .gitignore\n.env\n.env.local\n.env.*.local\n*.pem\n*.key`,
      source: 'structural-audit',
    };
  }

  // Standard build/lint configs are LOW risk (not High Risk!)
  if (TOOLING_CONFIG_REGEX.test(lower) || NEXT_OR_FRAMEWORK_CONFIG_REGEX.test(lower)) {
    return {
      path,
      size,
      riskLevel: 'Low',
      riskScore: 18,
      category: 'Tooling Configuration',
      reason: 'Standard build or lint config',
      summary: `${path} is a standard build/lint configuration file with no detected secrets.`,
      expandedDetails: `Build, linter, and compiler configs (${path}) define project conventions and bundling settings. They carry low security risk unless they expose private environment variables to the client bundle or disable security headers.`,
      howToFix: [
        'Ensure no secret values are hardcoded or passed into client-exposed env keys (NEXT_PUBLIC_*).',
        'Keep framework and plugin dependencies updated to patched versions.',
        'Configure strict security headers (CSP, X-Frame-Options) in Next.js config if serving public traffic.',
      ],
      source: 'structural-audit',
    };
  }

  // Auth / Security routes & services -> Medium Risk (verify auth/rate-limit/JWT)
  if (AUTH_SECURITY_REGEX.test(lower)) {
    return {
      path,
      size,
      riskLevel: 'Medium',
      riskScore: 58,
      category: 'Security Perimeter',
      reason: 'Authentication / access control module',
      summary: `${path} handles authentication, sessions, or authorization logic.`,
      expandedDetails: `Files on the authentication perimeter control user trust boundaries. Any flaw in password hashing, token verification, session cookies, or rate limiting can allow unauthorized access.`,
      howToFix: [
        'Verify strong password hashing (bcrypt/argon2) and constant-time comparisons.',
        'Enforce rate limiting and input validation (e.g., Zod) on all auth endpoints.',
        'Ensure JWT secrets come strictly from environment variables with HttpOnly, SameSite cookies.',
      ],
      source: 'structural-audit',
    };
  }

  // Payment / DB / Schema
  if (DATA_PAYMENT_REGEX.test(lower)) {
    return {
      path,
      size,
      riskLevel: 'Medium',
      riskScore: 54,
      category: 'Data & Persistence',
      reason: 'Database schema or payment boundary',
      summary: `${path} defines data models, database access, or payment workflows.`,
      expandedDetails: `Changes in database schemas, query layers, or billing handlers impact data integrity and sensitive user records. Always validate inputs, avoid raw string SQL, and verify webhook signatures.`,
      howToFix: [
        'Use parameterized queries or typed ORM methods for every database operation.',
        'Validate webhook signatures before processing payment or subscription state changes.',
        'Restrict sensitive fields (password hashes, tokens) from API serialization.',
      ],
      source: 'structural-audit',
    };
  }

  // CI/CD and containers
  if (INFRA_DEPLOY_REGEX.test(lower)) {
    return {
      path,
      size,
      riskLevel: 'Medium',
      riskScore: 48,
      category: 'Infrastructure & CI/CD',
      reason: 'Deployment or workflow pipeline',
      summary: `${path} controls container builds or CI/CD automation.`,
      expandedDetails: `Workflows and Dockerfiles run with repository or deployment permissions. Unpinned third-party actions, root container users, or overly broad GITHUB_TOKEN permissions can widen supply-chain risk.`,
      howToFix: [
        'Pin GitHub Actions to full commit SHAs or trusted major releases.',
        'Set minimal `permissions:` blocks in workflow YAML files and use non-root users in Dockerfiles.',
        'Store deployment credentials strictly in encrypted repository secrets.',
      ],
      source: 'structural-audit',
    };
  }

  // Very large source files (> 50 KB), excluding lockfiles & binary media/db assets
  const nonCodeAssetRegex =
    /\.(?:png|jpe?g|gif|webp|svg|ico|mp4|webm|mov|mp3|wav|woff2?|ttf|eot|pdf|zip|db|sqlite)$/i;
  if (
    size > 50_000 &&
    !lower.endsWith('package-lock.json') &&
    !lower.endsWith('yarn.lock') &&
    !nonCodeAssetRegex.test(lower)
  ) {
    return {
      path,
      size,
      riskLevel: 'Medium',
      riskScore: 42,
      category: 'Maintainability',
      reason: 'Oversized module (> 50 KB)',
      summary: `${path} is ${(size / 1024).toFixed(1)} KB, indicating high complexity or bundled data.`,
      expandedDetails: `Large monolithic files are harder to review, test, and maintain safely, and often accumulate tight coupling or hidden side effects.`,
      howToFix: [
        'Split the module into smaller, single-responsibility functions or components.',
        'Extract static datasets or fixtures into dedicated JSON/data modules.',
      ],
      source: 'structural-audit',
    };
  }

  return null;
}

function mapAiIssueToRiskItem(issue: PersistedIssue, fileSizeMap: Map<string, number>): RiskItem {
  const riskLevel: RiskLevel =
    issue.severity === 'critical' ? 'High' : issue.severity === 'warning' ? 'Medium' : 'Low';
  const riskScore =
    issue.severity === 'critical'
      ? Math.round(78 + issue.confidence * 20)
      : issue.severity === 'warning'
        ? Math.round(45 + issue.confidence * 22)
        : Math.round(18 + issue.confidence * 15);

  const lineInfo = issue.line_start
    ? ` (L${issue.line_start}${issue.line_end && issue.line_end !== issue.line_start ? `-${issue.line_end}` : ''})`
    : '';

  const fallbackSteps =
    issue.how_to_fix && issue.how_to_fix.length > 0
      ? issue.how_to_fix
      : [
          `Inspect ${issue.file}${lineInfo} around the highlighted evidence snippet.`,
          issue.suggested_fix
            ? 'Apply the suggested unified diff fix below and verify edge cases.'
            : `Refactor the affected ${issue.category} logic to eliminate the flaw.`,
          'Add or update automated unit tests covering this failure mode.',
        ];

  return {
    path: issue.file,
    size: fileSizeMap.get(issue.file) ?? 0,
    riskLevel,
    riskScore,
    category: `AI ${issue.category.toUpperCase()}`,
    reason: `${issue.category} finding${lineInfo}`,
    summary: issue.description,
    expandedDetails:
      issue.detailed_explanation ||
      issue.impact ||
      `${issue.description} (Confidence: ${Math.round(issue.confidence * 100)}%).`,
    evidence: issue.evidence,
    howToFix: fallbackSteps,
    fixSnippet: issue.suggested_fix ?? undefined,
    source: 'ai-review',
  };
}

/**
 * Selects the highest-value files from the repository tree for live content inspection.
 */
export function getCandidatePathsForInspection(
  fileTree: readonly FileTreeNode[],
  limit = 8
): string[] {
  const scored: Array<{ path: string; priority: number }> = [];

  for (const node of fileTree) {
    if (node.type === 'tree') continue;
    const lower = node.path.toLowerCase();
    if (
      lower.includes('node_modules/') ||
      lower.includes('.next/') ||
      lower.endsWith('package-lock.json') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.svg') ||
      lower.endsWith('.mp4')
    ) {
      continue;
    }
    if ((node.size ?? 0) > 65_000) continue;

    let priority = 0;
    if (COMMITTED_ENV_REGEX.test(lower) || PRIVATE_KEY_REGEX.test(lower)) priority += 100;
    if (AUTH_SECURITY_REGEX.test(lower)) priority += 80;
    if (lower.includes('/api/') || lower.includes('route.')) priority += 65;
    if (DATA_PAYMENT_REGEX.test(lower)) priority += 55;
    if (INFRA_DEPLOY_REGEX.test(lower)) priority += 40;
    if (NEXT_OR_FRAMEWORK_CONFIG_REGEX.test(lower)) priority += 25;
    if (lower.startsWith('src/lib/') || lower.startsWith('src/services/')) priority += 30;

    if (priority > 0) {
      scored.push({ path: node.path, priority });
    }
  }

  return scored
    .sort((a, b) => b.priority - a.priority)
    .slice(0, limit)
    .map((entry) => entry.path);
}

/**
 * Computes a calibrated, genuine repository risk report by combining:
 * 1. Persisted AI review issues (if available)
 * 2. Live content scan findings from inspected files
 * 3. Calibrated structural auditing (without flagging standard lint/CSS configs as High Risk)
 */
export function assessRepositoryRisks(
  fileTree: readonly FileTreeNode[],
  options?: {
    aiReview?: PersistedReviewResult | null;
    inspectedContents?: ReadonlyMap<string, string>;
    hasReadme?: boolean;
  }
): RepoRiskReport {
  const blobs = fileTree.filter((f) => f.type !== 'tree');
  const fileSizeMap = new Map<string, number>(blobs.map((f) => [f.path, f.size ?? 0]));
  const itemsByPath = new Map<string, RiskItem>();

  const upsertHigher = (item: RiskItem) => {
    const existing = itemsByPath.get(item.path);
    if (!existing || item.riskScore > existing.riskScore) {
      itemsByPath.set(item.path, item);
    }
  };

  // 1. Persisted AI Review findings (highest fidelity)
  if (options?.aiReview) {
    for (const issue of options.aiReview.issues) {
      upsertHigher(mapAiIssueToRiskItem(issue, fileSizeMap));
    }
  }

  // 2. Live static content scan on inspected files
  if (options?.inspectedContents) {
    for (const [path, content] of options.inspectedContents.entries()) {
      const contentFindings = inspectFileContent(path, content);
      if (contentFindings.length > 0) {
        const top = contentFindings.sort((a, b) => b.riskScore - a.riskScore)[0];
        upsertHigher({
          path,
          size: fileSizeMap.get(path) ?? content.length,
          ...top,
          source: 'content-scan',
        });
      }
    }
  }

  // 3. Structural baseline for files not yet covered by AI or content findings
  for (const file of blobs) {
    if (itemsByPath.has(file.path)) continue;
    const structural = classifyStructuralFile(file);
    if (structural) {
      itemsByPath.set(file.path, structural);
    }
  }

  const allItems = Array.from(itemsByPath.values()).sort((a, b) => b.riskScore - a.riskScore);
  const counts = {
    high: allItems.filter((i) => i.riskLevel === 'High').length,
    medium: allItems.filter((i) => i.riskLevel === 'Medium').length,
    low: allItems.filter((i) => i.riskLevel === 'Low').length,
  };

  // Genuine Health Score calculation
  const hasTests = blobs.some((f) => /\.(?:test|spec)\.|__tests__/i.test(f.path));
  const hasCi = blobs.some((f) => f.path.toLowerCase().includes('.github/workflows'));
  const hasReadme = options?.hasReadme ?? blobs.some((f) => /^readme\.md$/i.test(f.path));

  let healthScore: number;
  if (options?.aiReview) {
    healthScore = options.aiReview.healthScore;
  } else {
    let score = 92;
    score -= Math.min(45, counts.high * 15);
    score -= Math.min(20, counts.medium * 4);
    if (!hasTests) score -= 8;
    if (!hasReadme) score -= 6;
    if (hasCi) score += 3;
    healthScore = Math.max(15, Math.min(100, Math.round(score)));
  }

  const securityScore = Math.max(10, Math.min(100, 100 - counts.high * 22 - counts.medium * 5));
  const archScore = Math.max(
    30,
    Math.min(100, (hasTests ? 88 : 74) + (hasCi ? 6 : 0) - Math.min(20, counts.high * 6))
  );
  const docScore = hasReadme ? 88 : 20;

  return {
    items: allItems,
    counts,
    healthScore,
    readiness: {
      architecture: {
        label: archScore >= 85 ? 'Strong' : archScore >= 65 ? 'Stable' : 'Needs Refactor',
        score: archScore,
      },
      security: {
        label: counts.high > 0 ? `${counts.high} High Risk` : counts.medium > 0 ? 'Hardening Advised' : 'Verified',
        score: securityScore,
      },
      documentation: {
        label: hasReadme ? 'Present' : 'Missing README',
        score: docScore,
      },
    },
  };
}
