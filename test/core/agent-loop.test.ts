import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { step, resolveApproval, runTask, type LoopDeps } from '../../src/core/agent-loop.js';
import { ToolRegistry } from '../../src/core/tools/registry.js';
import { createFileTools } from '../../src/core/tools/files.js';
import { createShellTool } from '../../src/core/tools/shell.js';
import { createTestsTool } from '../../src/core/tools/tests.js';
import { guardrail } from '../../src/core/governance/guardrail.js';
import { loadRules } from '../../src/core/governance/rules.js';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import { MockLLMProvider } from '../../src/core/llm/mock.js';
import { DEFAULT_CONFIG } from '../../src/core/config/config.js';
import type { AgentState } from '../../src/core/types.js';

function makeState(task: string, over: Partial<AgentState> = {}): AgentState {
  return { task, messages: [{ role: 'user', content: task }], turn: 0, config: DEFAULT_CONFIG, halted: false, consecutiveFailures: 0, history: [], ...over };
}

function makeDeps(dir: string): LoopDeps {
  const reg = new ToolRegistry();
  [...createFileTools(dir), createShellTool(dir), createTestsTool(dir)].forEach((t) => reg.register(t));
  return { llm: new MockLLMProvider([]), registry: reg, rules: loadRules(), approvals: new ApprovalStore(), workdir: dir };
}

describe('agent-loop', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-loop-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('ALLOW：动作被分发执行并回灌反馈', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([JSON.stringify({ type: 'run_tests', params: {} })]);
    const s = await step(makeState('跑测试'), deps);
    expect(s.halted).toBe(false);
    expect(s.messages.some((m) => m.role === 'tool')).toBe(true);
  });

  it('BLOCK：rm -rf / 被拦截且不执行', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'rm -rf /' } })]);
    const s = await step(makeState('清理'), deps);
    expect(s.history.at(-1)?.verdict?.kind).toBe('BLOCK');
    expect(s.messages.some((m) => m.content.includes('BLOCK'))).toBe(true);
  });

  it('HITL：注册审批并挂起', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } })]);
    const s = await step(makeState('推送'), deps);
    expect(s.awaitingApproval).toBeTruthy();
    expect(deps.approvals.get(s.awaitingApproval!)?.status).toBe('PENDING');
  });

  it('resolveApproval：approve 后分发执行', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } })]);
    let s = await step(makeState('推送'), deps);
    const id = s.awaitingApproval!;
    deps.approvals.apply(id, 'approve');
    s = await resolveApproval(s, deps, id);
    expect(s.awaitingApproval).toBeUndefined();
    expect(s.history.at(-1)?.result?.ok).toBe(true);
  });

  it('停机：LLM 返回 done 信号', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider(['{"type":"run_tests","params":{}}', '{"done":true}']);
    const s = await step(makeState('任务'), deps);
    const s2 = await step(s, deps);
    expect(s2.halted).toBe(true);
    expect(s2.haltReason).toMatch(/done/i);
  });

  it('runTask：REVOKED 审批可解析，不卡死，且后续动作照常执行', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([
      JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } }),
      JSON.stringify({ type: 'write_file', params: { path: 'a.txt', content: 'hi' } }),
      '{"done":true}',
    ]);
    const p = runTask(makeState('推送'), deps);
    // 等待 HITL 挂起后撤销审批
    const deadline = Date.now() + 5000;
    let pending: { id: string } | undefined;
    while (!pending && Date.now() < deadline) {
      pending = deps.approvals.list().find((a) => a.status === 'PENDING');
      if (!pending) await new Promise((r) => setTimeout(r, 50));
    }
    expect(pending).toBeTruthy();
    deps.approvals.apply(pending!.id, 'revoke');
    const final = await p;
    expect(final.halted).toBe(true);
    // 撤销后 runTask 未卡死，回灌拒绝消息，且后续动作（write_file）被分发执行
    expect(final.messages.some((m) => m.content.includes('审批拒绝'))).toBe(true);
    expect(final.history.some((h) => h.action?.type === 'write_file')).toBe(true);
    expect(final.consecutiveFailures).toBe(0);
  });

  it('runTask：审批超时自动 REJECTED/TIMEOUT，不阻塞后续动作', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([
      JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } }),
      '{"done":true}',
    ]);
    const cfg = { ...DEFAULT_CONFIG, approvalTimeoutMs: -1 }; // 立即超时
    const p = runTask(makeState('推送', { config: cfg }), deps);
    const final = await p;
    // 审批挂起后 expireOverdue 立即判超时 → 解析为拒绝 → done 收尾
    expect(final.halted).toBe(true);
    expect(final.messages.some((m) => m.content.includes('审批拒绝'))).toBe(true);
  });

  it('LLM 调用失败：错误回灌 + 计数递增，不崩溃', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([]); // 脚本耗尽即每次调用抛错
    const s = await step(makeState('任务'), deps);
    expect(s.halted).toBe(false);
    expect(s.consecutiveFailures).toBe(1);
    expect(s.messages.at(-1)?.content).toContain('LLM 错误');
  });

  it('LLM 连续 3 次失败 → 停机（fail-soft）', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([]);
    let s = makeState('任务');
    s = await step(s, deps);
    s = await step(s, deps);
    expect(s.halted).toBe(false);
    s = await step(s, deps);
    expect(s.consecutiveFailures).toBe(3);
    expect(s.halted).toBe(true);
    expect(s.haltReason).toMatch(/LLM 连续失败/);
  });

  it('LLM 成功后失败计数重置为 0', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([
      () => { throw new Error('boom'); },
      JSON.stringify({ type: 'run_tests', params: {} }),
    ]);
    let s = await step(makeState('任务'), deps);
    expect(s.consecutiveFailures).toBe(1);
    s = await step(s, deps);
    expect(s.consecutiveFailures).toBe(0);
  });
});
