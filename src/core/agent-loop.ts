import type { Action, AgentState, ChatMessage, Feedback, Verdict } from './types.js';
import type { LLMProvider } from './llm/provider.js';
import { parseAction } from './llm/parse.js';
import type { ToolRegistry } from './tools/registry.js';
import { guardrail, type Scope } from './governance/guardrail.js';
import type { GuardrailRule } from './governance/rules.js';
import type { ApprovalStore } from './governance/approval-store.js';
import { validate } from './feedback/validator.js';
import { buildContext } from './memory/session-store.js';
import { createShellTool } from './tools/shell.js';
import { createTestsTool } from './tools/tests.js';

export interface LoopDeps {
  llm: LLMProvider;
  registry: ToolRegistry;
  rules: GuardrailRule[];
  approvals: ApprovalStore;
  workdir: string;
}

function doneSignal(text: string): boolean {
  return /"done"\s*:\s*true/.test(text);
}

// 护栏放行后执行前，若注册表缺少该动作的标准工具，则按 workdir 懒注册
function ensureTool(deps: LoopDeps, type: string): void {
  if (deps.registry.has(type)) return;
  if (type === 'exec_shell') deps.registry.register(createShellTool(deps.workdir));
  else if (type === 'run_tests') deps.registry.register(createTestsTool(deps.workdir));
}

function sysPrompt(workdir: string): string {
  return `你是 Steward 编码 agent。在 ${workdir} 工作区内以 TDD 方式完成任务：先写失败测试，再写实现，再跑测试。每次只能返回一个 JSON 动作对象，如 {"type":"write_file","params":{"path":"src/a.ts","content":"..."}}。动作类型：read_file/write_file/list_dir/exec_shell/run_tests。测试通过或任务完成时返回 {"done":true}。危险命令会被护栏拦截或要求人工审批。`;
}

export async function step(state: AgentState, deps: LoopDeps): Promise<AgentState> {
  if (state.halted) return state;
  const cfg = state.config;
  const ctx = buildContext([{ role: 'system', content: sysPrompt(deps.workdir) }, ...state.messages], cfg.contextBudgetBytes);
  const text = await deps.llm.chat(ctx);
  if (doneSignal(text)) return { ...state, halted: true, haltReason: 'agent 报告任务完成 (done)' };

  const parsed = parseAction(text);
  if ('error' in parsed) {
    return { ...state, messages: [...state.messages, { role: 'tool', content: `动作解析失败: ${parsed.error}` }], turn: state.turn + 1, history: [...state.history, { turn: state.turn }] };
  }
  const action: Action = parsed;

  const scope: Scope = { workdir: deps.workdir };
  const verdict: Verdict = guardrail(action, deps.rules, scope);

  if (verdict.kind === 'HITL') {
    const id = `ap-${state.turn}-${action.id}`;
    const now = Date.now();
    deps.approvals.add({ id, action, context: JSON.stringify(action), status: 'PENDING', createdAt: now, expiresAt: now + cfg.approvalTimeoutMs });
    return { ...state, awaitingApproval: id, messages: [...state.messages, { role: 'tool', content: `[HITL] ${verdict.reason}，动作 ${action.type} 等待人工审批 (${id})` }], turn: state.turn + 1, history: [...state.history, { turn: state.turn, action, verdict }] };
  }

  if (verdict.kind !== 'ALLOW') {
    return { ...state, messages: [...state.messages, { role: 'tool', content: `[${verdict.kind}] ${verdict.reason}` }], turn: state.turn + 1, history: [...state.history, { turn: state.turn, action, verdict }] };
  }

  ensureTool(deps, action.type);
  const result = deps.registry.execute(action);
  const feedback: Feedback = validate(result);
  const feedbackMsg: ChatMessage = { role: 'tool', content: `动作 ${action.type} → ${feedback.verdict} (${feedback.classification}) ${feedback.evidence}` };
  return {
    ...state,
    messages: [...state.messages, { role: 'assistant', content: text }, feedbackMsg],
    turn: state.turn + 1,
    history: [...state.history, { turn: state.turn, action, verdict, result, feedback }],
  };
}

export async function resolveApproval(state: AgentState, deps: LoopDeps, requestId: string): Promise<AgentState> {
  const req = deps.approvals.get(requestId);
  if (!req || req.status !== 'APPROVED') {
    return { ...state, awaitingApproval: undefined, messages: [...state.messages, { role: 'tool', content: `[审批拒绝] 动作未获批准: ${req?.action.type ?? requestId}` }], turn: state.turn + 1 };
  }
  ensureTool(deps, req.action.type);
  const result = deps.registry.execute(req.action);
  const feedback = validate(result);
  return {
    ...state,
    awaitingApproval: undefined,
    messages: [...state.messages, { role: 'tool', content: `[审批通过] ${req.action.type} → ${feedback.verdict} ${feedback.evidence}` }],
    turn: state.turn + 1,
    history: [...state.history, { turn: state.turn, action: req.action, result, feedback }],
  };
}

export async function runTask(state: AgentState, deps: LoopDeps): Promise<AgentState> {
  let s = state;
  while (!s.halted && s.turn < s.config.maxSteps) {
    if (s.awaitingApproval) {
      deps.approvals.expireOverdue(Date.now());
      const cur = deps.approvals.get(s.awaitingApproval);
      if (!cur) { s = { ...s, awaitingApproval: undefined }; continue; }
      if (cur.status === 'APPROVED' || cur.status === 'REJECTED' || cur.status === 'TIMEOUT') {
        s = await resolveApproval(s, deps, cur.id);
      } else {
        await new Promise((r) => setTimeout(r, 200)); // 等待人工
      }
      continue;
    }
    s = await step(s, deps);
  }
  if (!s.halted) s = { ...s, halted: true, haltReason: '达到 maxSteps' };
  return s;
}
