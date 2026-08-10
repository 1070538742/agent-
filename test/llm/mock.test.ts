import { describe, it, expect } from 'vitest';
import { MockLLMProvider } from '../../src/core/llm/mock.js';

describe('MockLLMProvider', () => {
  it('按脚本顺序返回文本', async () => {
    const m = new MockLLMProvider(['a', 'b']);
    expect(await m.chat([])).toBe('a');
    expect(await m.chat([])).toBe('b');
  });
  it('脚本耗尽抛错', async () => {
    const m = new MockLLMProvider(['a']);
    await m.chat([]);
    await expect(m.chat([])).rejects.toThrow(/exhausted/i);
  });
});
