import { describe, it, expect, vi } from 'vitest';
import { DeepSeekProvider } from '../../src/core/llm/deepseek.js';

describe('DeepSeekProvider', () => {
  it('构造 OpenAI 兼容请求', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"done":true}' } }] }) } as unknown as Response;
    });
    const p = new DeepSeekProvider('sk-test-abc');
    const out = await p.chat([{ role: 'user', content: 'hi' }]);
    expect(out).toBe('{"done":true}');
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.model).toBe('deepseek-chat');
    expect(calls[0].url).toContain('api.deepseek.com');
    vi.unstubAllGlobals();
  });
});
