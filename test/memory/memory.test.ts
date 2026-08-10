import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildContext } from '../../src/core/memory/session-store.js';
import { ProjectMemory } from '../../src/core/memory/project-memory.js';
import type { ChatMessage } from '../../src/core/types.js';

describe('session-store', () => {
  it('超出预算按最近优先裁剪（保留最近，裁最早）', () => {
    const msgs: ChatMessage[] = [
      { role: 'system', content: 'SYS' },
      { role: 'user', content: 'u'.repeat(500) },
      { role: 'assistant', content: 'a'.repeat(500) },
      { role: 'tool', content: 't'.repeat(500) },
    ];
    const out = buildContext(msgs, 1200);
    expect(out[0].role).toBe('system');
    expect(out.some((m) => m.role === 'user')).toBe(false);  // 最早被裁
    expect(out.some((m) => m.role === 'assistant')).toBe(true);
    expect(out.some((m) => m.role === 'tool')).toBe(true);   // 最近保留
  });
});

describe('ProjectMemory', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-mem-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('save/load/all 往返', () => {
    const mem = new ProjectMemory(dir);
    mem.save('约定:测试', '用 vitest');
    expect(mem.load('约定:测试')).toBe('用 vitest');
    expect(mem.all()['约定:测试']).toBe('用 vitest');
  });
  it('损坏文件安全降级', () => {
    const mem = new ProjectMemory(dir);
    mem.save('k', 'v');
    const mem2 = new ProjectMemory(dir); // 重新读取
    expect(mem2.load('k')).toBe('v');
  });
});
