import { GitHubService } from '@/services/github';
import { PrAnalyzerService } from '@/services/prAnalyzer';
import { buildSyntheticDiffFromFiles } from './diffParser';

export interface ResolvedGitHubInput {
  sourceType: 'pr' | 'repo';
  sourceLabel: string;
  sourceUrl: string;
  owner: string;
  repo: string;
  pullNumber: number | null;
  diffContent: string;
  sourceByPath: Map<string, string>;
}

const SOURCE_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'py',
  'go',
  'rs',
  'java',
  'kt',
  'rb',
  'php',
  'cs',
  'sql',
  'prisma',
  'yml',
  'yaml',
  'json',
  'sh',
  'graphql',
  'vue',
  'svelte',
  'c',
  'cpp',
  'h',
]);

const IGNORED_PATH_REGEX =
  /(?:^|\/)(?:node_modules|\.git|\.next|dist|build|out|coverage|\.vercel|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)(?:\/|$)/i;

export function parseRepoUrl(url: string): { owner: string; repo: string } | null {
  const trimmed = url.trim().replace(/\.git$/, '');
  const githubMatch = trimmed.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (githubMatch) {
    return { owner: githubMatch[1], repo: githubMatch[2] };
  }
  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }
  return null;
}

function scoreRepoFilePriority(path: string): number {
  const lower = path.toLowerCase();
  let score = 0;
  if (lower.startsWith('src/')) score += 30;
  if (lower.includes('/api/') || lower.includes('route.') || lower.includes('controller')) score += 25;
  if (lower.includes('auth') || lower.includes('security') || lower.includes('db') || lower.includes('prisma')) {
    score += 20;
  }
  if (lower.includes('service') || lower.includes('lib/')) score += 15;
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.py') || lower.endsWith('.go')) {
    score += 10;
  }
  if (lower.includes('.test.') || lower.includes('.spec.')) score -= 10;
  if (lower.endsWith('.json') || lower.endsWith('.yml') || lower.endsWith('.yaml')) score -= 15;
  return score;
}

export async function fetchGitHubPrInput(
  url: string,
  customToken?: string
): Promise<ResolvedGitHubInput> {
  const parsed = PrAnalyzerService.parseUrl(url);
  if (!parsed) {
    throw new Error('Invalid GitHub Pull Request URL. Expected format: https://github.com/owner/repo/pull/123');
  }

  const { owner, repo, number } = parsed;
  const [details, files] = await Promise.all([
    PrAnalyzerService.getPrDetails(owner, repo, number),
    PrAnalyzerService.getPrFiles(owner, repo, number),
  ]);

  const patchFiles = files.filter((f) => Boolean(f.patch));
  if (patchFiles.length === 0) {
    throw new Error('This pull request has no reviewable text diff patches.');
  }

  const diffContent = patchFiles
    .map((file) => {
      const oldHeader = file.status === 'added' ? '--- /dev/null' : `--- a/${file.filename}`;
      const newHeader = file.status === 'removed' ? '+++ /dev/null' : `+++ b/${file.filename}`;
      return [
        `diff --git a/${file.filename} b/${file.filename}`,
        oldHeader,
        newHeader,
        file.patch ?? '',
      ].join('\n');
    })
    .join('\n');

  // Enrich top changed files with full source context for imports/surrounding functions
  const sourceByPath = new Map<string, string>();
  const contextTargets = patchFiles.filter((f) => f.status !== 'removed').slice(0, 24);
  await Promise.allSettled(
    contextTargets.map(async (f) => {
      const content = await GitHubService.getFileContent(owner, repo, f.filename, customToken);
      if (content) {
        sourceByPath.set(f.filename, content);
      }
    })
  );

  return {
    sourceType: 'pr',
    sourceLabel: `${owner}/${repo}#${number}: ${details.title}`,
    sourceUrl: details.url,
    owner,
    repo,
    pullNumber: number,
    diffContent,
    sourceByPath,
  };
}

export async function fetchGitHubRepoInput(
  url: string,
  customToken?: string
): Promise<ResolvedGitHubInput> {
  const parsed = parseRepoUrl(url);
  if (!parsed) {
    throw new Error('Invalid GitHub repository URL. Expected format: https://github.com/owner/repo or owner/repo');
  }

  const { owner, repo } = parsed;
  const repoMeta = await GitHubService.getRepo(owner, repo, customToken);
  const tree = await GitHubService.getFileTree(owner, repo, repoMeta.default_branch, customToken);

  const candidates = tree
    .filter((node) => {
      if (node.type !== 'blob') return false;
      if (IGNORED_PATH_REGEX.test(node.path)) return false;
      if (node.size !== undefined && node.size > 120_000) return false;
      const ext = node.path.split('.').pop()?.toLowerCase() ?? '';
      return SOURCE_EXTENSIONS.has(ext);
    })
    .sort((a, b) => scoreRepoFilePriority(b.path) - scoreRepoFilePriority(a.path))
    .slice(0, 40);

  if (candidates.length === 0) {
    throw new Error('No reviewable source files found in this repository.');
  }

  const loadedFiles: Array<{ path: string; content: string }> = [];
  const sourceByPath = new Map<string, string>();
  let totalChars = 0;
  const MAX_TOTAL_CHARS = 160_000;

  const contents = await Promise.allSettled(
    candidates.map(async (node) => ({
      path: node.path,
      content: await GitHubService.getFileContent(owner, repo, node.path, customToken),
    }))
  );

  for (const res of contents) {
    if (res.status !== 'fulfilled' || !res.value.content) continue;
    const { path, content } = res.value;
    if (totalChars + content.length > MAX_TOTAL_CHARS && loadedFiles.length > 0) break;
    loadedFiles.push({ path, content });
    sourceByPath.set(path, content);
    totalChars += content.length;
  }

  if (loadedFiles.length === 0) {
    throw new Error('Could not fetch source file contents from GitHub.');
  }

  return {
    sourceType: 'repo',
    sourceLabel: `${owner}/${repo}`,
    sourceUrl: `https://github.com/${owner}/${repo}`,
    owner,
    repo,
    pullNumber: null,
    diffContent: buildSyntheticDiffFromFiles(loadedFiles),
    sourceByPath,
  };
}
