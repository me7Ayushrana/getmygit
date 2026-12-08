import { detectLanguage, FIXER_LANGUAGES } from '../codeFixer';

export interface DiffHunk {
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
  contextSnippet?: string;
}

export interface ParsedDiffFile {
  path: string;
  oldPath: string;
  status: 'added' | 'deleted' | 'modified' | 'renamed';
  hunks: DiffHunk[];
  importsContext?: string;
}

export interface DiffChunk {
  index: number;
  files: ParsedDiffFile[];
  renderedText: string;
  estimatedTokens: number;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Parses a unified diff string (git diff, GitHub PR patch bundle, or raw code fallback)
 * into structured files and hunks for chunking, context enrichment, and UI rendering.
 */
export function parseUnifiedDiff(rawInput: string): ParsedDiffFile[] {
  const normalized = rawInput.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const hasDiffHeaders =
    /^diff --git /m.test(normalized) ||
    (/^--- /m.test(normalized) && /^\+\+\+ /m.test(normalized)) ||
    /^@@ -\d+/m.test(normalized);

  if (!hasDiffHeaders) {
    // Treat plain pasted code as a synthetic added file so the whole pipeline handles it uniformly
    const rawLines = normalized.split('\n');
    const detected = detectLanguage(normalized);
    const ext = FIXER_LANGUAGES.find((l) => l.value === detected)?.ext ?? 'ts';
    const syntheticPath = `snippet.${ext}`;
    return [
      {
        path: syntheticPath,
        oldPath: syntheticPath,
        status: 'added',
        hunks: [
          {
            header: `@@ -0,0 +1,${rawLines.length} @@`,
            oldStart: 0,
            oldLines: 0,
            newStart: 1,
            newLines: rawLines.length,
            lines: rawLines.map((line) => `+${line}`),
          },
        ],
      },
    ];
  }

  const lines = normalized.split('\n');
  const files: ParsedDiffFile[] = [];
  let currentFile: ParsedDiffFile | null = null;
  let currentHunk: DiffHunk | null = null;

  const pushCurrentHunk = () => {
    if (currentFile && currentHunk) {
      currentFile.hunks.push(currentHunk);
      currentHunk = null;
    }
  };

  const pushCurrentFile = () => {
    pushCurrentHunk();
    if (currentFile) {
      files.push(currentFile);
      currentFile = null;
    }
  };

  for (const line of lines) {
    const gitHeader = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (gitHeader) {
      pushCurrentFile();
      currentFile = {
        oldPath: gitHeader[1],
        path: gitHeader[2],
        status: 'modified',
        hunks: [],
      };
      continue;
    }

    if (line.startsWith('new file mode ')) {
      if (currentFile) currentFile.status = 'added';
      continue;
    }
    if (line.startsWith('deleted file mode ')) {
      if (currentFile) currentFile.status = 'deleted';
      continue;
    }
    if (line.startsWith('rename to ')) {
      if (currentFile) {
        currentFile.status = 'renamed';
        currentFile.path = line.slice('rename to '.length).trim();
      }
      continue;
    }

    if (line.startsWith('--- ')) {
      const rawOld = line.slice(4).trim().replace(/^a\//, '');
      if (!currentFile) {
        currentFile = {
          oldPath: rawOld === '/dev/null' ? '' : rawOld,
          path: rawOld === '/dev/null' ? 'unknown' : rawOld,
          status: rawOld === '/dev/null' ? 'added' : 'modified',
          hunks: [],
        };
      } else if (rawOld === '/dev/null') {
        currentFile.status = 'added';
      }
      continue;
    }

    if (line.startsWith('+++ ')) {
      const rawNew = line.slice(4).trim().replace(/^b\//, '');
      if (!currentFile) {
        currentFile = {
          oldPath: rawNew,
          path: rawNew,
          status: 'modified',
          hunks: [],
        };
      } else if (rawNew === '/dev/null') {
        currentFile.status = 'deleted';
      } else {
        currentFile.path = rawNew;
      }
      continue;
    }

    const hunkMatch = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/);
    if (hunkMatch) {
      if (!currentFile) {
        currentFile = {
          oldPath: 'patch.diff',
          path: 'patch.diff',
          status: 'modified',
          hunks: [],
        };
      }
      pushCurrentHunk();
      currentHunk = {
        header: line,
        oldStart: parseInt(hunkMatch[1], 10),
        oldLines: hunkMatch[2] !== undefined ? parseInt(hunkMatch[2], 10) : 1,
        newStart: parseInt(hunkMatch[3], 10),
        newLines: hunkMatch[4] !== undefined ? parseInt(hunkMatch[4], 10) : 1,
        lines: [],
      };
      continue;
    }

    if (currentHunk && (line.startsWith('+') || line.startsWith('-') || line.startsWith(' ') || line === '\\ No newline at end of file')) {
      currentHunk.lines.push(line);
    }
  }

  pushCurrentFile();
  return files;
}

/**
 * Converts a list of repository files (path + content) into unified diff format
 * so repository reviews reuse the same chunking, context, and diff-viewer pipeline.
 */
export function buildSyntheticDiffFromFiles(
  files: ReadonlyArray<{ path: string; content: string }>
): string {
  return files
    .map(({ path, content }) => {
      const normalized = content.replace(/\r\n/g, '\n');
      const lines = normalized.split('\n');
      const addedLines = lines.map((l) => `+${l}`).join('\n');
      return [
        `diff --git a/${path} b/${path}`,
        'new file mode 100644',
        '--- /dev/null',
        `+++ b/${path}`,
        `@@ -0,0 +1,${lines.length} @@`,
        addedLines,
      ].join('\n');
    })
    .join('\n');
}

/**
 * Extracts top imports and surrounding function/block lines for each hunk from full file source.
 */
export function attachSurroundingContext(
  files: ParsedDiffFile[],
  sourceByPath: ReadonlyMap<string, string>,
  contextRadius = 22
): ParsedDiffFile[] {
  return files.map((file) => {
    const source = sourceByPath.get(file.path);
    if (!source) return file;

    const sourceLines = source.replace(/\r\n/g, '\n').split('\n');
    const importLines = sourceLines
      .slice(0, 60)
      .filter((line) =>
        /^\s*(?:import\s|from\s+\S+\s+import|const\s+.*=\s*require\(|use\s+|package\s+|#include)/.test(
          line
        )
      )
      .slice(0, 25);

    const enrichedHunks = file.hunks.map((hunk) => {
      const startIdx = Math.max(0, hunk.newStart - 1 - contextRadius);
      const endIdx = Math.min(
        sourceLines.length,
        hunk.newStart - 1 + Math.max(1, hunk.newLines) + contextRadius
      );
      const surrounding = sourceLines
        .slice(startIdx, endIdx)
        .map((text, offset) => `${startIdx + offset + 1}: ${text}`)
        .join('\n');

      return {
        ...hunk,
        contextSnippet: surrounding || undefined,
      };
    });

    return {
      ...file,
      importsContext: importLines.length > 0 ? importLines.join('\n') : undefined,
      hunks: enrichedHunks,
    };
  });
}

export function renderParsedFileForPrompt(file: ParsedDiffFile): string {
  const parts: string[] = [`FILE: ${file.path} (${file.status})`];
  if (file.importsContext) {
    parts.push('IMPORTS / TOP CONTEXT:', file.importsContext);
  }
  for (const hunk of file.hunks) {
    parts.push(`HUNK ${hunk.header}`);
    if (hunk.contextSnippet) {
      parts.push('SURROUNDING FILE CONTEXT:', hunk.contextSnippet);
    }
    parts.push('DIFF LINES:', hunk.lines.join('\n'));
  }
  return parts.join('\n');
}

/**
 * Splits parsed files into chunks that stay within `maxTokensPerChunk`.
 * Splits by file first, and splits large individual files by hunk when needed.
 */
export function chunkDiffFiles(
  files: readonly ParsedDiffFile[],
  maxTokensPerChunk = 6000
): DiffChunk[] {
  const chunks: DiffChunk[] = [];
  let currentFiles: ParsedDiffFile[] = [];
  let currentText = '';
  let currentTokens = 0;

  const flush = () => {
    if (currentFiles.length > 0) {
      chunks.push({
        index: chunks.length,
        files: currentFiles,
        renderedText: currentText.trim(),
        estimatedTokens: currentTokens,
      });
      currentFiles = [];
      currentText = '';
      currentTokens = 0;
    }
  };

  for (const file of files) {
    const renderedFile = renderParsedFileForPrompt(file);
    const fileTokens = estimateTokens(renderedFile);

    if (fileTokens <= maxTokensPerChunk) {
      if (currentTokens + fileTokens > maxTokensPerChunk && currentFiles.length > 0) {
        flush();
      }
      currentFiles.push(file);
      currentText += (currentText ? '\n\n' : '') + renderedFile;
      currentTokens += fileTokens;
      continue;
    }

    // Large file: flush accumulator, then split by hunk (and slice overly huge hunks by lines)
    flush();
    let hunkBatch: DiffHunk[] = [];
    let batchTokens = estimateTokens(`FILE: ${file.path}\n${file.importsContext ?? ''}`);

    const flushHunkBatch = () => {
      if (hunkBatch.length === 0) return;
      const partialFile: ParsedDiffFile = {
        ...file,
        hunks: hunkBatch,
      };
      const text = renderParsedFileForPrompt(partialFile);
      chunks.push({
        index: chunks.length,
        files: [partialFile],
        renderedText: text,
        estimatedTokens: estimateTokens(text),
      });
      hunkBatch = [];
      batchTokens = estimateTokens(`FILE: ${file.path}\n${file.importsContext ?? ''}`);
    };

    for (const hunk of file.hunks) {
      const hunkText = `${hunk.header}\n${hunk.contextSnippet ?? ''}\n${hunk.lines.join('\n')}`;
      const hunkTokens = estimateTokens(hunkText);

      if (hunkTokens > maxTokensPerChunk) {
        flushHunkBatch();
        const maxLinesPerSlice = Math.max(40, Math.floor((maxTokensPerChunk * 3) / 80));
        for (let i = 0; i < hunk.lines.length; i += maxLinesPerSlice) {
          const sliceHunk: DiffHunk = {
            ...hunk,
            header: `${hunk.header} [part ${Math.floor(i / maxLinesPerSlice) + 1}]`,
            lines: hunk.lines.slice(i, i + maxLinesPerSlice),
            contextSnippet: i === 0 ? hunk.contextSnippet : undefined,
          };
          const partialFile: ParsedDiffFile = { ...file, hunks: [sliceHunk] };
          const text = renderParsedFileForPrompt(partialFile);
          chunks.push({
            index: chunks.length,
            files: [partialFile],
            renderedText: text,
            estimatedTokens: estimateTokens(text),
          });
        }
        continue;
      }

      if (batchTokens + hunkTokens > maxTokensPerChunk && hunkBatch.length > 0) {
        flushHunkBatch();
      }
      hunkBatch.push(hunk);
      batchTokens += hunkTokens;
    }

    flushHunkBatch();
  }

  flush();
  return chunks;
}
