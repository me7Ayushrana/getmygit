import { describe, it, expect } from 'vitest';
import {
  parseUnifiedDiff,
  attachSurroundingContext,
  chunkDiffFiles,
  buildSyntheticDiffFromFiles,
} from '../diffParser';

describe('diffParser & chunking', () => {
  it('parses multi-file unified diff with hunks and statuses', () => {
    const diff = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,3 +1,4 @@',
      ' import { x } from "./x";',
      '+const y = 2;',
      ' export { x };',
      'diff --git a/src/b.ts b/src/b.ts',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/src/b.ts',
      '@@ -0,0 +1,2 @@',
      '+export const hello = "world";',
    ].join('\n');

    const files = parseUnifiedDiff(diff);
    expect(files).toHaveLength(2);
    expect(files[0].path).toBe('src/a.ts');
    expect(files[0].status).toBe('modified');
    expect(files[0].hunks[0].newStart).toBe(1);
    expect(files[1].path).toBe('src/b.ts');
    expect(files[1].status).toBe('added');
  });

  it('attaches imports and surrounding lines to hunks', () => {
    const diff = [
      'diff --git a/src/handler.ts b/src/handler.ts',
      '--- a/src/handler.ts',
      '+++ b/src/handler.ts',
      '@@ -5,2 +5,3 @@',
      ' export function run(input: string) {',
      '+  return input.trim();',
      ' }',
    ].join('\n');

    const fullFile = [
      "import { logger } from './logger';",
      "import { db } from './db';",
      '',
      'export function helper() { return true; }',
      'export function run(input: string) {',
      '  return input.trim();',
      '}',
    ].join('\n');

    const parsed = parseUnifiedDiff(diff);
    const enriched = attachSurroundingContext(parsed, new Map([['src/handler.ts', fullFile]]));

    expect(enriched[0].importsContext).toContain("import { db } from './db';");
    expect(enriched[0].hunks[0].contextSnippet).toContain('export function helper()');
  });

  it('splits large files and multi-file batches within token budget', () => {
    const files = Array.from({ length: 6 }, (_, i) => ({
      path: `src/file${i}.ts`,
      content: Array.from({ length: 40 }, (__, line) => `export const v${line} = ${line};`).join('\n'),
    }));

    const syntheticDiff = buildSyntheticDiffFromFiles(files);
    const parsed = parseUnifiedDiff(syntheticDiff);
    const chunks = chunkDiffFiles(parsed, 500);

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.renderedText.length).toBeGreaterThan(0);
    }
  });
});
