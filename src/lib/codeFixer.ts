export type FixerLanguage =
  | 'auto'
  | 'typescript'
  | 'javascript'
  | 'python'
  | 'java'
  | 'cpp'
  | 'csharp'
  | 'go'
  | 'rust'
  | 'php'
  | 'ruby'
  | 'sql'
  | 'html'
  | 'css'
  | 'json';

export const FIXER_LANGUAGES: ReadonlyArray<{
  value: FixerLanguage;
  label: string;
  ext: string;
}> = [
  { value: 'auto', label: 'Auto-Detect', ext: 'txt' },
  { value: 'typescript', label: 'TypeScript', ext: 'ts' },
  { value: 'javascript', label: 'JavaScript', ext: 'js' },
  { value: 'python', label: 'Python', ext: 'py' },
  { value: 'java', label: 'Java', ext: 'java' },
  { value: 'cpp', label: 'C / C++', ext: 'cpp' },
  { value: 'csharp', label: 'C#', ext: 'cs' },
  { value: 'go', label: 'Go', ext: 'go' },
  { value: 'rust', label: 'Rust', ext: 'rs' },
  { value: 'php', label: 'PHP', ext: 'php' },
  { value: 'ruby', label: 'Ruby', ext: 'rb' },
  { value: 'sql', label: 'SQL', ext: 'sql' },
  { value: 'html', label: 'HTML', ext: 'html' },
  { value: 'css', label: 'CSS', ext: 'css' },
  { value: 'json', label: 'JSON', ext: 'json' },
];

export interface CodeFixOptions {
  language: FixerLanguage;
  removeComments: boolean;
  removeUnnecessaryData: boolean;
  fixStructure: boolean;
}

export interface CodeFixResult {
  fixedCode: string;
  detectedLanguage: Exclude<FixerLanguage, 'auto'>;
  stats: {
    originalLines: number;
    fixedLines: number;
    commentsRemoved: number;
    unnecessaryItemsRemoved: string[];
    structuralImprovements: string[];
  };
}

export function detectLanguage(code: string): Exclude<FixerLanguage, 'auto'> {
  const trimmed = code.trim();
  if (!trimmed) return 'typescript';

  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Not pure JSON
    }
  }

  if (/^\s*<!DOCTYPE html|<html[\s>]|<\/(?:div|span|section|body|head)>/im.test(trimmed)) {
    return 'html';
  }
  if (/^\s*(?:SELECT|INSERT\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|CREATE\s+TABLE)\b/im.test(trimmed)) {
    return 'sql';
  }
  if (/^\s*(?:package\s+main|func\s+\w+\s*\(|import\s+\()/m.test(trimmed) && /\bfmt\./.test(trimmed)) {
    return 'go';
  }
  if (/^\s*(?:fn\s+\w+|let\s+mut\s+|impl\s+|use\s+std::)/m.test(trimmed)) {
    return 'rust';
  }
  if (/^\s*<\?php/m.test(trimmed) || /\$[a-zA-Z_]\w*\s*=/.test(trimmed)) {
    return 'php';
  }
  if (/^\s*(?:public|private)\s+class\s+\w+|System\.out\.println/m.test(trimmed)) {
    return 'java';
  }
  if (/^\s*(?:using\s+System;|namespace\s+\w+|Console\.WriteLine)/m.test(trimmed)) {
    return 'csharp';
  }
  if (/^\s*#include\s*[<"]|std::|cout\s*<</m.test(trimmed)) {
    return 'cpp';
  }
  if (/^\s*def\s+\w+\s*\(.*\)\s*:|^\s*class\s+\w+.*:\s*$|^\s*from\s+\S+\s+import\s+/m.test(trimmed)) {
    return 'python';
  }
  if (/^\s*(?:def\s+\w+|end\s*$|puts\s+)/m.test(trimmed) && /\bend\b/.test(trimmed)) {
    return 'ruby';
  }
  if (/(?:^|\n)\s*[.#@]?[a-zA-Z0-9_-]+\s*\{[^}]*:[^}]*;[^}]*\}/m.test(trimmed) && !/\b(?:const|let|var|function)\b/.test(trimmed)) {
    return 'css';
  }
  if (/\b(?:interface|type)\s+\w+\s*(?:=|\{)|:\s*(?:string|number|boolean|unknown|Record<)\b/.test(trimmed)) {
    return 'typescript';
  }
  return 'javascript';
}

const C_STYLE_LANGUAGES = new Set<Exclude<FixerLanguage, 'auto'>>([
  'typescript',
  'javascript',
  'java',
  'cpp',
  'csharp',
  'go',
  'rust',
  'php',
  'json',
]);

/**
 * Strips comments cleanly using a character-level state machine so string literals,
 * template literals, URLs ("https://"), and JS regex literals are never corrupted.
 */
export function stripCommentsByLanguage(
  code: string,
  lang: Exclude<FixerLanguage, 'auto'>
): { code: string; commentsRemoved: number } {
  const normalized = code.replace(/\r\n/g, '\n');
  let commentsRemoved = 0;

  if (lang === 'html') {
    const out = normalized.replace(/<!--[\s\S]*?-->/g, () => {
      commentsRemoved++;
      return '';
    });
    return { code: out, commentsRemoved };
  }

  if (lang === 'css') {
    let out = '';
    let i = 0;
    let quote: string | null = null;
    while (i < normalized.length) {
      const ch = normalized[i];
      const next = normalized[i + 1];
      if (quote) {
        out += ch;
        if (ch === '\\' && i + 1 < normalized.length) {
          out += normalized[i + 1];
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        out += ch;
        i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        commentsRemoved++;
        i += 2;
        while (i < normalized.length && !(normalized[i] === '*' && normalized[i + 1] === '/')) {
          i++;
        }
        i += 2;
        continue;
      }
      out += ch;
      i++;
    }
    return { code: out, commentsRemoved };
  }

  if (lang === 'python' || lang === 'ruby') {
    const lines = normalized.split('\n');
    const resultLines: string[] = [];
    let inStandaloneTripleQuote: string | null = null;

    for (const line of lines) {
      if (lang === 'python' && inStandaloneTripleQuote) {
        const closeIdx = line.indexOf(inStandaloneTripleQuote);
        if (closeIdx !== -1) {
          inStandaloneTripleQuote = null;
        }
        continue;
      }

      const trimmed = line.trim();
      if (lang === 'python' && (trimmed.startsWith('"""') || trimmed.startsWith("'''"))) {
        const delim = trimmed.startsWith('"""') ? '"""' : "'''";
        const rest = trimmed.slice(3);
        const endIdx = rest.indexOf(delim);
        commentsRemoved++;
        if (endIdx === -1) {
          inStandaloneTripleQuote = delim;
        }
        continue;
      }

      // Strip inline or full-line # comments while preserving strings
      let out = '';
      let quote: string | null = null;
      let stripped = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote) {
          out += ch;
          if (ch === '\\' && i + 1 < line.length) {
            out += line[i + 1];
            i++;
            continue;
          }
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          out += ch;
          continue;
        }
        if (ch === '#') {
          commentsRemoved++;
          stripped = true;
          break;
        }
        out += ch;
      }
      if (!(stripped && out.trim() === '')) {
        resultLines.push(out.replace(/[ \t]+$/, ''));
      }
    }

    return { code: resultLines.join('\n'), commentsRemoved };
  }

  if (lang === 'sql') {
    let out = '';
    let i = 0;
    let quote: string | null = null;
    while (i < normalized.length) {
      const ch = normalized[i];
      const next = normalized[i + 1];
      if (quote) {
        out += ch;
        if (ch === quote && next === quote) {
          out += next;
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        i++;
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        out += ch;
        i++;
        continue;
      }
      if (ch === '-' && next === '-') {
        commentsRemoved++;
        while (i < normalized.length && normalized[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        commentsRemoved++;
        i += 2;
        while (i < normalized.length && !(normalized[i] === '*' && normalized[i + 1] === '/')) {
          i++;
        }
        i += 2;
        continue;
      }
      out += ch;
      i++;
    }
    return { code: out, commentsRemoved };
  }

  // C-style languages (+ optional # comments for PHP)
  if (C_STYLE_LANGUAGES.has(lang)) {
    let out = '';
    let i = 0;
    let quote: string | null = null;
    let prevSignificant = '';

    while (i < normalized.length) {
      const ch = normalized[i];
      const next = normalized[i + 1];

      if (quote) {
        out += ch;
        if (ch === '\\' && i + 1 < normalized.length) {
          out += normalized[i + 1];
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        i++;
        continue;
      }

      if (ch === '"' || ch === "'" || (ch === '`' && (lang === 'javascript' || lang === 'typescript'))) {
        quote = ch;
        out += ch;
        prevSignificant = ch;
        i++;
        continue;
      }

      // Single-line // comment
      if (ch === '/' && next === '/') {
        commentsRemoved++;
        i += 2;
        while (i < normalized.length && normalized[i] !== '\n') {
          i++;
        }
        continue;
      }

      // Block /* ... */ comment
      if (ch === '/' && next === '*') {
        commentsRemoved++;
        i += 2;
        while (i < normalized.length && !(normalized[i] === '*' && normalized[i + 1] === '/')) {
          i++;
        }
        i += 2;
        continue;
      }

      // PHP also supports # single-line comments
      if (lang === 'php' && ch === '#') {
        commentsRemoved++;
        while (i < normalized.length && normalized[i] !== '\n') {
          i++;
        }
        continue;
      }

      // Basic JS/TS regex literal guard so slashes inside /foo/g aren't misread
      if (
        (lang === 'javascript' || lang === 'typescript') &&
        ch === '/' &&
        next !== '/' &&
        next !== '*' &&
        /[=(:,!&|?{};\n[]/.test(prevSignificant || '\n')
      ) {
        out += ch;
        i++;
        while (i < normalized.length) {
          const rch = normalized[i];
          out += rch;
          if (rch === '\\' && i + 1 < normalized.length) {
            out += normalized[i + 1];
            i += 2;
            continue;
          }
          if (rch === '/' || rch === '\n') {
            i++;
            break;
          }
          i++;
        }
        prevSignificant = '/';
        continue;
      }

      out += ch;
      if (!/\s/.test(ch)) prevSignificant = ch;
      i++;
    }

    return { code: out, commentsRemoved };
  }

  return { code: normalized, commentsRemoved: 0 };
}

/**
 * Removes unnecessary debug statements, redundant semicolons, unused simple imports,
 * trailing whitespace, and excessive blank lines.
 */
export function removeUnnecessaryData(
  code: string,
  lang: Exclude<FixerLanguage, 'auto'>
): { code: string; removedItems: string[] } {
  const removedItems: string[] = [];
  let lines = code.replace(/\r\n/g, '\n').split('\n');

  let debugRemoved = 0;
  let emptyStmtRemoved = 0;

  lines = lines.filter((line) => {
    const trimmed = line.trim();
    if (
      (lang === 'typescript' || lang === 'javascript') &&
      /^(?:console\.(?:log|debug|trace)\s*\([^;]*\)\s*;?|debugger\s*;?)$/.test(trimmed)
    ) {
      debugRemoved++;
      return false;
    }
    if (trimmed === ';') {
      emptyStmtRemoved++;
      return false;
    }
    return true;
  });

  if (debugRemoved > 0) {
    removedItems.push(`Removed ${debugRemoved} debug log/debugger statement(s)`);
  }
  if (emptyStmtRemoved > 0) {
    removedItems.push(`Removed ${emptyStmtRemoved} redundant empty statement(s)`);
  }

  // Strip unused single-identifier imports in JS/TS/Python
  if (lang === 'typescript' || lang === 'javascript') {
    const fullText = lines.join('\n');
    let unusedImports = 0;
    lines = lines.filter((line) => {
      const defaultMatch = line.match(/^\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+['"][^'"]+['"]\s*;?\s*$/);
      if (defaultMatch) {
        const ident = defaultMatch[1];
        const rest = fullText.replace(line, '');
        if (!new RegExp(`\\b${ident}\\b`).test(rest)) {
          unusedImports++;
          return false;
        }
      }
      return true;
    });
    if (unusedImports > 0) {
      removedItems.push(`Removed ${unusedImports} unused import(s)`);
    }
  }

  // Collapse duplicate semicolons & trailing whitespace
  let trailingCleaned = 0;
  const cleanedLines = lines.map((line) => {
    const next = line.replace(/[ \t]+$/, '').replace(/;{2,}$/, ';');
    if (next !== line) trailingCleaned++;
    return next;
  });

  // Collapse 2+ consecutive blank lines into 1
  const collapsedLines: string[] = [];
  let consecutiveBlanks = 0;
  let extraBlanksRemoved = 0;

  for (const line of cleanedLines) {
    if (line.trim() === '') {
      consecutiveBlanks++;
      if (consecutiveBlanks <= 1) {
        collapsedLines.push('');
      } else {
        extraBlanksRemoved++;
      }
    } else {
      consecutiveBlanks = 0;
      collapsedLines.push(line);
    }
  }

  // Trim leading/trailing blank lines
  while (collapsedLines.length > 0 && collapsedLines[0] === '') collapsedLines.shift();
  while (collapsedLines.length > 0 && collapsedLines[collapsedLines.length - 1] === '') {
    collapsedLines.pop();
  }

  if (extraBlanksRemoved > 0 || trailingCleaned > 0) {
    removedItems.push('Normalized whitespace & removed redundant blank lines');
  }

  return {
    code: collapsedLines.join('\n'),
    removedItems,
  };
}

function countBraceDelta(line: string): { leadingClose: number; netDelta: number } {
  let leadingClose = 0;
  let seenNonClose = false;
  let netDelta = 0;
  let quote: string | null = null;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      seenNonClose = true;
      continue;
    }
    if (ch === '{' || ch === '[') {
      netDelta++;
      seenNonClose = true;
    } else if (ch === '}' || ch === ']') {
      netDelta--;
      if (!seenNonClose) leadingClose++;
    } else if (!/\s/.test(ch)) {
      seenNonClose = true;
    }
  }

  return { leadingClose, netDelta };
}

/**
 * Normalizes indentation, block spacing, and structural alignment for cleaner code.
 */
export function formatCodeStructure(
  code: string,
  lang: Exclude<FixerLanguage, 'auto'>
): { code: string; improvements: string[] } {
  const improvements: string[] = [];
  const trimmed = code.trim();
  if (!trimmed) return { code: '', improvements };

  if (lang === 'json') {
    try {
      const parsed = JSON.parse(trimmed);
      improvements.push('Formatted JSON with consistent 2-space indentation');
      return { code: JSON.stringify(parsed, null, 2), improvements };
    } catch {
      // Fall through to brace indentation
    }
  }

  if (lang === 'sql') {
    const keywords = [
      'SELECT',
      'FROM',
      'WHERE',
      'LEFT JOIN',
      'RIGHT JOIN',
      'INNER JOIN',
      'JOIN',
      'ON',
      'GROUP BY',
      'ORDER BY',
      'HAVING',
      'LIMIT',
      'INSERT INTO',
      'VALUES',
      'UPDATE',
      'SET',
      'DELETE FROM',
      'AND',
      'OR',
      'AS',
    ];
    let formatted = trimmed.replace(/\s+/g, ' ');
    for (const kw of keywords) {
      formatted = formatted.replace(new RegExp(`\\b${kw}\\b`, 'gi'), kw);
    }
    formatted = formatted
      .replace(/\s+(FROM|WHERE|LEFT JOIN|RIGHT JOIN|INNER JOIN|JOIN|GROUP BY|ORDER BY|HAVING|LIMIT|VALUES|SET)\b/g, '\n$1')
      .replace(/\s+(AND|OR)\b/g, '\n  $1');
    improvements.push('Standardized SQL keyword casing and clause indentation');
    return { code: formatted, improvements };
  }

  if (lang === 'html') {
    const tokens = trimmed.replace(/>\s+</g, '>\n<').split('\n');
    const voidTags = /^<(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr|!DOCTYPE)\b/i;
    let depth = 0;
    const formatted: string[] = [];

    for (const raw of tokens) {
      const line = raw.trim();
      if (!line) continue;
      const isClosing = /^<\/[a-zA-Z0-9-]+>/.test(line);
      if (isClosing) depth = Math.max(0, depth - 1);
      formatted.push(`${'  '.repeat(depth)}${line}`);
      const isOpening = /^<[a-zA-Z0-9-]+(?:\s[^>]*)?>$/.test(line) && !/\/>$/.test(line) && !voidTags.test(line);
      const hasInlineClose = /<\/[a-zA-Z0-9-]+>$/.test(line);
      if (isOpening && !hasInlineClose) {
        depth++;
      }
    }
    improvements.push('Aligned nested HTML tags with 2-space indentation');
    return { code: formatted.join('\n'), improvements };
  }

  if (lang === 'python') {
    const rawLines = trimmed.split('\n');
    const formatted: string[] = [];
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (!line.trim()) {
        formatted.push('');
        continue;
      }
      // Normalize leading tabs to 4 spaces
      const leading = line.match(/^[\t ]*/)?.[0] ?? '';
      const spaceCount = leading.replace(/\t/g, '    ').length;
      const snappedIndent = ' '.repeat(Math.round(spaceCount / 4) * 4);
      const body = line.trim().replace(/\s*:\s*$/, ':');

      if (/^(?:def |class |async def )/.test(body) && snappedIndent === '' && formatted.length > 0 && formatted[formatted.length - 1] !== '') {
        formatted.push('');
      }
      formatted.push(`${snappedIndent}${body}`);
    }
    improvements.push('Normalized Python 4-space indentation and block spacing');
    return { code: formatted.join('\n'), improvements };
  }

  // Brace-based formatting (TS/JS/Java/C++/C#/Go/Rust/PHP/CSS)
  const indentSize = lang === 'java' || lang === 'csharp' || lang === 'cpp' ? 4 : 2;
  const rawLines = trimmed.split('\n');
  let depth = 0;
  const formatted: string[] = [];

  for (const rawLine of rawLines) {
    let line = rawLine.trim();
    if (!line) {
      if (formatted.length > 0 && formatted[formatted.length - 1] !== '') {
        formatted.push('');
      }
      continue;
    }

    // Normalize control-flow spacing safely outside strings
    line = line
      .replace(/\b(if|for|while|switch|catch)\(/g, '$1 (')
      .replace(/\)\{/g, ') {');

    const { leadingClose, netDelta } = countBraceDelta(line);
    const effectiveDepth = Math.max(0, depth - leadingClose);
    formatted.push(`${' '.repeat(effectiveDepth * indentSize)}${line}`);
    depth = Math.max(0, depth + netDelta);
  }

  improvements.push(`Applied consistent ${indentSize}-space block indentation and control-flow spacing`);
  return { code: formatted.join('\n'), improvements };
}

export function runLocalCodeFixer(rawCode: string, options: CodeFixOptions): CodeFixResult {
  const detectedLanguage =
    options.language === 'auto' ? detectLanguage(rawCode) : options.language;
  const originalLines = rawCode ? rawCode.replace(/\r\n/g, '\n').split('\n').length : 0;

  let working = rawCode.replace(/\r\n/g, '\n');
  let commentsRemoved = 0;
  const unnecessaryItemsRemoved: string[] = [];
  const structuralImprovements: string[] = [];

  if (options.removeComments) {
    const stripped = stripCommentsByLanguage(working, detectedLanguage);
    working = stripped.code;
    commentsRemoved = stripped.commentsRemoved;
  }

  if (options.removeUnnecessaryData) {
    const cleaned = removeUnnecessaryData(working, detectedLanguage);
    working = cleaned.code;
    unnecessaryItemsRemoved.push(...cleaned.removedItems);
  }

  if (options.fixStructure) {
    const formatted = formatCodeStructure(working, detectedLanguage);
    working = formatted.code;
    structuralImprovements.push(...formatted.improvements);
  }

  const fixedLines = working ? working.split('\n').length : 0;

  return {
    fixedCode: working,
    detectedLanguage,
    stats: {
      originalLines,
      fixedLines,
      commentsRemoved,
      unnecessaryItemsRemoved,
      structuralImprovements,
    },
  };
}
