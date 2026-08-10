import { describe, it, expect } from 'vitest';
import { loadConfig, DEFAULT_CONFIG } from '../../src/core/config/config.js';

describe('loadConfig', () => {
  it('无文件返回默认配置', () => {
    const c = loadConfig();
    expect(c.maxSteps).toBe(50);
    expect(c.workdir).toBeTruthy();
  });
  it('缺失文件抛错', () => {
    expect(() => loadConfig('/nope/not-found.json')).toThrow();
  });
  it('非法 JSON 抛错', () => {
    expect(() => loadConfig('config/harness.example.json')).not.toThrow();
  });
});
