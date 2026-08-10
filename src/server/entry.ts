import { StewardServer } from './webui.js';
import { ApprovalStore } from '../core/governance/approval-store.js';
import { loadConfig } from '../core/config/config.js';
import { loadRules } from '../core/governance/rules.js';
import { ToolRegistry } from '../core/tools/registry.js';
import { createFileTools } from '../core/tools/files.js';
import { createShellTool } from '../core/tools/shell.js';
import { createTestsTool } from '../core/tools/tests.js';
import { runTask, type LoopDeps } from '../core/agent-loop.js';
import { MockLLMProvider } from '../core/llm/mock.js';
import type { AgentState } from '../core/types.js';

function buildRegistry(workdir: string): ToolRegistry {
  const reg = new ToolRegistry();
  [...createFileTools(workdir), createShellTool(workdir), createTestsTool(workdir)].forEach((t) => reg.register(t));
  return reg;
}

const cfg = loadConfig();
const approvals = new ApprovalStore();
// runId → { 最新 AgentState 快照, done }：后台 loop 每步更新，供 GET /api/tasks/:runId 轮询。
const runs = new Map<string, { state: AgentState | undefined; done: boolean }>();

function makeRunState(task: string): AgentState {
  return { task, messages: [{ role: 'user', content: task }], turn: 0, config: cfg, halted: false, consecutiveFailures: 0, history: [] };
}

// 脚本化演示：write_file（放行）→ git push（HITL，等人工审批）→ done。
function demoLLM(): MockLLMProvider {
  return new MockLLMProvider([
    JSON.stringify({ type: 'write_file', params: { path: 'a.txt', content: 'hi' } }),
    JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } }),
    '{"done":true}',
  ]);
}

function runner(task: string): string {
  const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  runs.set(runId, { state: undefined, done: false });
  const deps: LoopDeps = {
    llm: demoLLM(),
    registry: buildRegistry(cfg.workdir),
    rules: loadRules(cfg.rulesPath),
    approvals,
    workdir: cfg.workdir,
  };
  const state = makeRunState(task);
  void runTask(state, deps, (s) => { const e = runs.get(runId); if (e) e.state = s; })
    .then((final) => { const e = runs.get(runId); if (e) { e.state = final; e.done = true; } });
  return runId;
}

function getRunState(runId: string): AgentState | undefined {
  return runs.get(runId)?.state;
}

const port = Number(process.env.PORT ?? 3000);
const server = await new StewardServer({ approvals, config: cfg, runner, getRunState }).start(port);
console.log(`Steward console 已启动: ${server.url}`);
