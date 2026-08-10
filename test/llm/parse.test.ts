import { describe, it, expect } from 'vitest';
import { parseAction } from '../../src/core/llm/parse.js';

describe('parseAction', () => {
  it('解析合法 JSON 动作', () => {
    const r = parseAction('{"type":"exec_shell","params":{"command":"npm test"}}');
    expect('error' in r ? false : r.type).toBe('exec_shell');
  });
  it('忽略前后噪声提取 JSON 块', () => {
    const r = parseAction('我来执行：```json\n{"type":"run_tests","params":{}}\n```');
    expect('error' in r ? false : r.type).toBe('run_tests');
  });
  it('非法输入返回 error', () => {
    expect('error' in parseAction('hello world')).toBe(true);
    expect('error' in parseAction('{"type":"bogus","params":{}}')).toBe(true);
  });
});
