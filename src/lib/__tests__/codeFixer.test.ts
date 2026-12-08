import { describe, it, expect } from 'vitest';
import { runLocalCodeFixer } from '../codeFixer';

describe('Code Fixer deterministic cleaner & structurer', () => {
  it('strips TypeScript comments and debug logs while preserving URLs and string contents', () => {
    const messy = `// remove me
import UnusedMod from './unused';
/* block comment */
export function greet(name:string){
console.log("debug");
debugger;
  const url = "https://example.com/api"; // inline note
  const note = "// keep inside string";
if(name){return url + note;;}
}`;

    const res = runLocalCodeFixer(messy, {
      language: 'typescript',
      removeComments: true,
      removeUnnecessaryData: true,
      fixStructure: true,
    });

    expect(res.fixedCode).not.toContain('remove me');
    expect(res.fixedCode).not.toContain('block comment');
    expect(res.fixedCode).not.toContain('inline note');
    expect(res.fixedCode).not.toContain('console.log');
    expect(res.fixedCode).not.toContain('debugger');
    expect(res.fixedCode).not.toContain('UnusedMod');
    expect(res.fixedCode).toContain('https://example.com/api');
    expect(res.fixedCode).toContain('"// keep inside string"');
    expect(res.fixedCode).toContain('  const url = "https://example.com/api";');
    expect(res.stats.commentsRemoved).toBeGreaterThanOrEqual(3);
  });

  it('cleans Python comments and normalizes indentation', () => {
    const py = `# top comment
"""
Docblock to strip
"""
def add(a, b):
    # inner comment
    val = "# keep literal"
    return a + b`;

    const res = runLocalCodeFixer(py, {
      language: 'python',
      removeComments: true,
      removeUnnecessaryData: true,
      fixStructure: true,
    });

    expect(res.fixedCode).not.toContain('top comment');
    expect(res.fixedCode).not.toContain('Docblock to strip');
    expect(res.fixedCode).not.toContain('inner comment');
    expect(res.fixedCode).toContain('"# keep literal"');
    expect(res.fixedCode).toContain('def add(a, b):');
  });

  it('auto-detects and pretty-prints JSON while stripping JSONC comments', () => {
    const jsonc = `{
  // comment
  "name": "getmygit",
  "active": true
}`;

    const res = runLocalCodeFixer(jsonc, {
      language: 'auto',
      removeComments: true,
      removeUnnecessaryData: true,
      fixStructure: true,
    });

    expect(res.detectedLanguage).toBe('json');
    expect(res.fixedCode).toBe('{\n  "name": "getmygit",\n  "active": true\n}');
  });

  it('repairs partial unclosed JSON with blank lines when auto-detecting', () => {
    const partialJson = `{



  "name": "getmygit",
  "version": "0.1.0",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
  }`;

    const res = runLocalCodeFixer(partialJson, {
      language: 'auto',
      removeComments: true,
      removeUnnecessaryData: true,
      fixStructure: true,
    });

    expect(res.detectedLanguage).toBe('json');
    expect(res.fixedCode).toBe(`{
  "name": "getmygit",
  "version": "0.1.0",
  "scripts": {
    "dev": "next dev",
    "build": "next build"
  }
}`);
    expect(res.stats.structuralImprovements.some((s) => s.includes('Auto-closed'))).toBe(true);
  });
});
