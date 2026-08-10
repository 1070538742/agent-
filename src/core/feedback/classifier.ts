import type { FailureClass } from '../types.js';

export function classify(content: string, exitCode?: number): FailureClass {
  if (exitCode === 124 || /timed out|timeout/i.test(content)) return 'timeout';
  if (/error TS\d+|cannot find module|SyntaxError|ReferenceError/i.test(content)) return 'compile_error';
  if (/AssertionError|failed|expected .+ to (?:equal|be) .+/i.test(content)) return 'test_failure';
  return 'unknown';
}
