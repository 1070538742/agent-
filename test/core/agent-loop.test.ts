import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { step, resolveApproval, type LoopDeps } from '../../src/core/agent-loop.js';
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
  return { task, messages: [{ role: 'user', content: task }], turn: 0, config: DEFAULT_CONFIG, halted: false, history: [], ...over };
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
});
