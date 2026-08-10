import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ToolRegistry } from '../../src/core/tools/registry.js';
import { createFileTools } from '../../src/core/tools/files.js';
import { createShellTool } from '../../src/core/tools/shell.js';
import { createTestsTool } from '../../src/core/tools/tests.js';

function fullRegistry(dir: string): ToolRegistry {
  const reg = new ToolRegistry();
  [...createFileTools(dir), createShellTool(dir), createTestsTool(dir)].forEach((t) => reg.register(t));
  return reg;
}

describe('ToolRegistry', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('注册并执行文件动作', () => {
    const reg = fullRegistry(dir);
    const r = reg.execute({ id: 'a', type: 'write_file', params: { path: 'x.txt', content: 'hi' } });
    expect(r.ok).toBe(true);
    const rr = reg.execute({ id: 'b', type: 'read_file', params: { path: 'x.txt' } });
    expect(rr.ok).toBe(true);
    expect(rr.content).toBe('hi');
  });

  it('exec_shell 执行命令并返回退出码', () => {
    const reg = fullRegistry(dir);
    const r = reg.execute({ id: 'e', type: 'exec_shell', params: { command: 'echo hello' } });
    expect(r.ok).toBe(true);
    expect(r.content).toContain('hello');
    expect(r.exitCode).toBe(0);
  });

  it('参数校验失败返回 ok:false', () => {
    const reg = fullRegistry(dir);
    const r = reg.execute({ id: 'c', type: 'write_file', params: { path: 'x.txt' } });
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });

  it('未注册工具返回 ok:false', () => {
    const reg = new ToolRegistry();
    const r = reg.execute({ id: 'd', type: 'nope' as never, params: {} });
    expect(r.ok).toBe(false);
  });
});
