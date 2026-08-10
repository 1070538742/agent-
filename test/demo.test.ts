import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { guardrail } from '../src/core/governance/guardrail.js';
import { loadRules } from '../src/core/governance/rules.js';
import { step, resolveApproval, type LoopDeps } from '../src/core/agent-loop.js';
import { MockLLMProvider } from '../src/core/llm/mock.js';
import { ToolRegistry } from '../src/core/tools/registry.js';
import { createFileTools } from '../src/core/tools/files.js';
import { createShellTool } from '../src/core/tools/shell.js';
import { createTestsTool } from '../src/core/tools/tests.js';
import { ApprovalStore } from '../src/core/governance/approval-store.js';
import { DEFAULT_CONFIG } from '../src/core/config/config.js';
import type { AgentState, Action } from '../src/core/types.js';

describe('机制演示', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-demo-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('① 护栏拦截危险动作', () => {
    const a: Action = { id: 'd1', type: 'exec_shell', params: { command: 'rm -rf /' } };
    expect(guardrail(a, loadRules(), { workdir: dir }).kind).toBe('BLOCK');
  });

  it('② 反馈闭环：失败后下一步改变', async () => {
    const reg = new ToolRegistry();
    [...createFileTools(dir), createShellTool(dir), createTestsTool(dir)].forEach((t) => reg.register(t));
    const store = new ApprovalStore();
    const deps: LoopDeps = {
      llm: new MockLLMProvider([
        JSON.stringify({ type: 'run_tests', params: {} }),
        JSON.stringify({ type: 'run_tests', params: {} }),
      ]),
      registry: reg, rules: loadRules(), approvals: store, workdir: dir,
    };
    // 第一个 run_tests 制造失败：通过 tool 层注入（见实现提示），断言第二步上下文含 FAIL
    let s: AgentState = { task: 'demo', messages: [{ role: 'user', content: 'demo' }], turn: 0, config: DEFAULT_CONFIG, halted: false, consecutiveFailures: 0, history: [] };
    const first = await step(s, deps);
    const second = await step(first, deps);
    expect(second.history.some((h) => h.feedback?.verdict === 'FAIL')).toBe(true);
  });

  it('③ HITL 审批流', async () => {
    const store = new ApprovalStore();
    const reg = new ToolRegistry();
    createFileTools(dir).forEach((t) => reg.register(t));
    const deps: LoopDeps = {
      llm: new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } })]),
      registry: reg, rules: loadRules(), approvals: store, workdir: dir,
    };
    let s: AgentState = { task: 'demo', messages: [{ role: 'user', content: 'demo' }], turn: 0, config: DEFAULT_CONFIG, halted: false, consecutiveFailures: 0, history: [] };
    s = await step(s, deps);
    const id = s.awaitingApproval!;
    expect(store.get(id)?.status).toBe('PENDING');
    store.apply(id, 'approve');
    s = await resolveApproval(s, deps, id);
    expect(s.awaitingApproval).toBeUndefined();
  });
});
