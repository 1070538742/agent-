import { describe, it, expect } from 'vitest';
import { isAction } from '../../src/core/types.js';

describe('types', () => {
  it('isAction 接受合法 Action', () => {
    const a = { id: 'a1', type: 'exec_shell', params: { command: 'git status' } };
    expect(isAction(a)).toBe(true);
  });
  it('isAction 拒绝非法结构', () => {
    expect(isAction({ id: 'x' })).toBe(false);
    expect(isAction({ id: 'x', type: 'nope', params: {} })).toBe(false);
  });
});
