import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import { StewardServer } from '../../src/server/webui.js';
import { DEFAULT_CONFIG } from '../../src/core/config/config.js';
import { loadRules } from '../../src/core/governance/rules.js';
import { ToolRegistry } from '../../src/core/tools/registry.js';
import { createFileTools } from '../../src/core/tools/files.js';
import { createShellTool } from '../../src/core/tools/shell.js';
import { createTestsTool } from '../../src/core/tools/tests.js';
import { runTask } from '../../src/core/agent-loop.js';
import { MockLLMProvider } from '../../src/core/llm/mock.js';
import type { Action, AgentState } from '../../src/core/types.js';

function buildRegistry(workdir: string): ToolRegistry {
  const reg = new ToolRegistry();
  [...createFileTools(workdir), createShellTool(workdir), createTestsTool(workdir)].forEach((t) => reg.register(t));
  return reg;
}

// 轮询辅助：predicate 返回非 undefined 即成功，超时抛错。
async function poll<T>(pred: () => T | undefined, timeoutMs = 5000, intervalMs = 50): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const v = pred();
    if (v !== undefined) return v;
    if (Date.now() > deadline) throw new Error(`poll timeout after ${timeoutMs}ms`);
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

function makeDeps(over: {
  approvals?: ApprovalStore;
  runner?: (task: string) => string;
  getRunState?: (runId: string) => AgentState | undefined;
} = {}) {
  return {
    approvals: over.approvals ?? new ApprovalStore(),
    runner: over.runner ?? (() => 'run-stub'),
    getRunState: over.getRunState ?? (() => undefined),
  };
}

describe('WebUI server', () => {
  let server: { url: string; close(): Promise<void> };
  beforeAll(async () => {
    const d = makeDeps();
    server = await new StewardServer({ config: DEFAULT_CONFIG, ...d }).start(0);
  });
  afterAll(async () => { await server.close(); });

  it('审批 API 生效', async () => {
    const store = new ApprovalStore();
    const d = makeDeps({ approvals: store });
    const srv = await new StewardServer({ config: DEFAULT_CONFIG, ...d }).start(0);
    const action: Action = { id: 'a', type: 'exec_shell', params: { command: 'git push' } };
    store.add({ id: 'p1', action, context: '', status: 'PENDING', createdAt: 0, expiresAt: 99999 });
    const res = await fetch(`${srv.url}/api/approvals/p1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approve' }) });
    expect(res.status).toBe(200);
    expect(store.get('p1')?.status).toBe('APPROVED');
    await srv.close();
  });

  it('审批 API 拒绝非法 decision：bogus → 400，revoke → 400，缺失 → 409', async () => {
    const store = new ApprovalStore();
    const d = makeDeps({ approvals: store });
    const srv = await new StewardServer({ config: DEFAULT_CONFIG, ...d }).start(0);
    const action: Action = { id: 'a', type: 'exec_shell', params: { command: 'git push' } };
    store.add({ id: 'p1', action, context: '', status: 'PENDING', createdAt: 0, expiresAt: 99999 });
    const bogus = await fetch(`${srv.url}/api/approvals/p1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'bogus' }) });
    expect(bogus.status).toBe(400);
    expect((await bogus.json()).error).toBe('invalid decision');
    expect(store.get('p1')?.status).toBe('PENDING'); // 状态未被污染
    const revoke = await fetch(`${srv.url}/api/approvals/p1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'revoke' }) });
    expect(revoke.status).toBe(400);
    expect(store.get('p1')?.status).toBe('PENDING');
    const noId = await fetch(`${srv.url}/api/approvals/nope`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'reject' }) });
    expect(noId.status).toBe(409);
    await srv.close();
  });

  it('根路径返回控制台 HTML', async () => {
    const res = await fetch(`${server.url}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<!doctype html>');
  });

  it('GET /api/approvals 列出待审批', async () => {
    const res = await fetch(`${server.url}/api/approvals`);
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  it('静态服务防目录穿越：编码路径被拒绝而非读文件', async () => {
    const res = await fetch(`${server.url}/..%2f..%2fetc%2fpasswd.css`);
    expect(res.status).toBe(403);
  });

  it('GET /api/tasks/:runId：未知 runId → 404，已知 → 返回 AgentState', async () => {
    const state: AgentState = { task: 't', messages: [], turn: 0, config: DEFAULT_CONFIG, halted: true, consecutiveFailures: 0, history: [] };
    const d = makeDeps({ getRunState: (id) => (id === 'run-1' ? state : undefined) });
    const srv = await new StewardServer({ config: DEFAULT_CONFIG, ...d }).start(0);
    const found = await fetch(`${srv.url}/api/tasks/run-1`);
    expect(found.status).toBe(200);
    expect((await found.json()).halted).toBe(true);
    const missing = await fetch(`${srv.url}/api/tasks/run-x`);
    expect(missing.status).toBe(404);
    await srv.close();
  });

  it('HITL 端到端：WebUI 驱动真实 loop，approve 后 run 完成且 write_file 已执行', async () => {
    const workdir = mkdtempSync(join(tmpdir(), 'steward-e2e-'));
    const store = new ApprovalStore();
    const runs = new Map<string, AgentState>();
    const deps = {
      llm: new MockLLMProvider([
        JSON.stringify({ type: 'write_file', params: { path: 'a.txt', content: 'hi' } }),
        JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } }),
        '{"done":true}',
      ]),
      registry: buildRegistry(workdir),
      rules: loadRules(),
      approvals: store,
      workdir,
    };
    const srv = await new StewardServer({
      config: DEFAULT_CONFIG,
      approvals: store,
      runner: (task) => {
        const rid = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const state: AgentState = { task, messages: [{ role: 'user', content: task }], turn: 0, config: DEFAULT_CONFIG, halted: false, consecutiveFailures: 0, history: [] };
        void runTask(state, deps, (s) => { runs.set(rid, s); }).then((final) => { runs.set(rid, final); });
        return rid;
      },
      getRunState: (id) => runs.get(id),
    }).start(0);

    try {
      const post = await fetch(`${srv.url}/api/tasks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: '写文件并推送' }) });
      expect(post.status).toBe(200);
      const { ok, runId } = await post.json() as { ok: boolean; runId: string };
      expect(ok).toBe(true);
      expect(runId).toBeTruthy();

      // 等待真实 loop 走到 HITL，审批卡片出现 PENDING 项
      const pending = await poll(() => store.list().find((a) => a.status === 'PENDING'));
      expect(pending!.action.type).toBe('exec_shell');

      // 审批通过
      const appr = await fetch(`${srv.url}/api/approvals/${pending!.id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approve' }) });
      expect(appr.status).toBe(200);

      // 等待 run 结束
      const final = await poll(() => { const st = runs.get(runId); return st && st.halted ? st : undefined; });
      expect(final.halted).toBe(true);
      // write_file 已真实执行
      expect(readFileSync(join(workdir, 'a.txt'), 'utf8')).toBe('hi');
      expect(final.history.some((h) => h.action?.type === 'write_file')).toBe(true);
      expect(final.history.some((h) => h.action?.type === 'exec_shell')).toBe(true);
    } finally {
      await srv.close();
      rmSync(workdir, { recursive: true, force: true });
    }
  });
});
