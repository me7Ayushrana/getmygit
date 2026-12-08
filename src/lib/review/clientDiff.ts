import { parseUnifiedDiff, type ParsedDiffFile } from './diffParser';

export interface SideBySideRow {
  key: string;
  type: 'context' | 'change' | 'added' | 'removed' | 'hunk';
  oldLineNumber: number | null;
  newLineNumber: number | null;
  oldText: string;
  newText: string;
  hunkHeader?: string;
}

export interface ParsedSideBySideFile {
  path: string;
  status: ParsedDiffFile['status'];
  rows: SideBySideRow[];
}

/**
 * Converts a unified diff into aligned side-by-side rows for visual inspection
 * and inline issue annotations.
 */
export function buildSideBySideFiles(diffContent: string): ParsedSideBySideFile[] {
  const parsed = parseUnifiedDiff(diffContent);

  return parsed.map((file) => {
    const rows: SideBySideRow[] = [];

    file.hunks.forEach((hunk, hunkIdx) => {
      rows.push({
        key: `${file.path}-hunk-${hunkIdx}`,
        type: 'hunk',
        oldLineNumber: null,
        newLineNumber: null,
        oldText: hunk.header,
        newText: hunk.header,
        hunkHeader: hunk.header,
      });

      let oldLine = hunk.oldStart;
      let newLine = hunk.newStart;
      let idx = 0;

      while (idx < hunk.lines.length) {
        const line = hunk.lines[idx];

        if (line.startsWith(' ')) {
          rows.push({
            key: `${file.path}-${hunkIdx}-${idx}`,
            type: 'context',
            oldLineNumber: oldLine,
            newLineNumber: newLine,
            oldText: line.slice(1),
            newText: line.slice(1),
          });
          oldLine++;
          newLine++;
          idx++;
          continue;
        }

        if (line.startsWith('-')) {
          const removedBatch: Array<{ num: number; text: string }> = [];
          while (idx < hunk.lines.length && hunk.lines[idx].startsWith('-')) {
            removedBatch.push({ num: oldLine, text: hunk.lines[idx].slice(1) });
            oldLine++;
            idx++;
          }
          const addedBatch: Array<{ num: number; text: string }> = [];
          while (idx < hunk.lines.length && hunk.lines[idx].startsWith('+')) {
            addedBatch.push({ num: newLine, text: hunk.lines[idx].slice(1) });
            newLine++;
            idx++;
          }

          const maxLen = Math.max(removedBatch.length, addedBatch.length);
          for (let j = 0; j < maxLen; j++) {
            const rem = removedBatch[j];
            const add = addedBatch[j];
            rows.push({
              key: `${file.path}-${hunkIdx}-${idx}-${j}`,
              type: rem && add ? 'change' : rem ? 'removed' : 'added',
              oldLineNumber: rem ? rem.num : null,
              newLineNumber: add ? add.num : null,
              oldText: rem ? rem.text : '',
              newText: add ? add.text : '',
            });
          }
          continue;
        }

        if (line.startsWith('+')) {
          rows.push({
            key: `${file.path}-${hunkIdx}-${idx}`,
            type: 'added',
            oldLineNumber: null,
            newLineNumber: newLine,
            oldText: '',
            newText: line.slice(1),
          });
          newLine++;
          idx++;
          continue;
        }

        idx++;
      }
    });

    return {
      path: file.path,
      status: file.status,
      rows,
    };
  });
}

/**
 * Applies a suggested unified diff patch onto the reconstructed "after" file lines
 * so the user can preview the patched file directly in the side-by-side viewer.
 */
export function applyUnifiedPatchToDiff(
  diffContent: string,
  targetFile: string,
  suggestedPatch: string
): string | null {
  const parsedMain = parseUnifiedDiff(diffContent);
  const target = parsedMain.find((f) => f.path === targetFile);
  if (!target) return null;

  const patchFiles = parseUnifiedDiff(suggestedPatch);
  const patchHunks = patchFiles[0]?.hunks;
  if (!patchHunks || patchHunks.length === 0) return null;

  const reconstructedLines: string[] = [];
  for (const hunk of target.hunks) {
    for (const line of hunk.lines) {
      if (line.startsWith('+') || line.startsWith(' ')) {
        reconstructedLines.push(line.slice(1));
      }
    }
  }

  let updatedLines = [...reconstructedLines];
  for (const pHunk of patchHunks) {
    const expectedOld = pHunk.lines
      .filter((l) => l.startsWith(' ') || l.startsWith('-'))
      .map((l) => l.slice(1));
    const replacementNew = pHunk.lines
      .filter((l) => l.startsWith(' ') || l.startsWith('+'))
      .map((l) => l.slice(1));

    if (expectedOld.length === 0) continue;

    // Locate matching sequence near pHunk.oldStart or anywhere in reconstructedLines
    let matchIndex = -1;
    for (let i = 0; i <= updatedLines.length - expectedOld.length; i++) {
      let matches = true;
      for (let j = 0; j < expectedOld.length; j++) {
        if (updatedLines[i + j].trim() !== expectedOld[j].trim()) {
          matches = false;
          break;
        }
      }
      if (matches) {
        matchIndex = i;
        break;
      }
    }

    if (matchIndex === -1) return null;
    updatedLines = [
      ...updatedLines.slice(0, matchIndex),
      ...replacementNew,
      ...updatedLines.slice(matchIndex + expectedOld.length),
    ];
  }

  return updatedLines.join('\n');
}
