import { describe, it, expect } from 'vitest';
import { classify, validate } from '../../src/core/feedback/validator.js';

describe('classify', () => {
  it('编译错误', () => expect(classify('error TS2345: ...', 2)).toBe('compile_error'));
  it('超时', () => expect(classify('Test run timed out', 124)).toBe('timeout'));
  it('断言失败', () => expect(classify('AssertionError: expected 1 to equal 2', 1)).toBe('test_failure'));
  it('未知失败', () => expect(classify('???', 3)).toBe('unknown'));
});

describe('validate', () => {
  it('ok=false → ERROR', () => {
    const f = validate({ ok: false, content: '', error: 'boom' });
    expect(f.verdict).toBe('ERROR');
  });
  it('exitCode=0 → PASS', () => {
    expect(validate({ ok: true, content: 'tests passed', exitCode: 0 }).verdict).toBe('PASS');
  });
  it('exitCode!=0 → FAIL', () => {
    const f = validate({ ok: true, content: 'AssertionError: ...', exitCode: 1 });
    expect(f.verdict).toBe('FAIL');
    expect(f.classification).toBe('test_failure');
  });
});
