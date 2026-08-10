import type { Action, AgentState, ChatMessage, Feedback, Verdict } from './types.js';
import type { LLMProvider } from './llm/provider.js';
import { parseAction } from './llm/parse.js';
import type { ToolRegistry } from './tools/registry.js';
import { guardrail, type Scope } from './governance/guardrail.js';
import type { GuardrailRule } from './governance/rules.js';
import type { ApprovalStore } from './governance/approval-store.js';
import { validate } from './feedback/validator.js';
import { buildContext } from './memory/session-store.js';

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

function sysPrompt(workdir: string): string {
  return `你是 Steward 编码 agent。在 ${workdir} 工作区内以 TDD 方式完成任务：先写失败测试，再写实现，再跑测试。每次只能返回一个 JSON 动作对象，如 {"type":"write_file","params":{"path":"src/a.ts","content":"..."}}。动作类型：read_file/write_file/list_dir/exec_shell/run_tests。测试通过或任务完成时返回 {"done":true}。危险命令会被护栏拦截或要求人工审批。`;
}

// LLM 连续失败停机阈值（SPEC §3.1：连续 N 次失败触发停机，fail-soft 不崩溃）
const MAX_CONSECUTIVE_LLM_FAILURES = 3;

export async function step(state: AgentState, deps: LoopDeps): Promise<AgentState> {
  if (state.halted) return state;
  const cfg = state.config;
  const ctx = buildContext([{ role: 'system', content: sysPrompt(deps.workdir) }, ...state.messages], cfg.contextBudgetBytes);
  let text: string;
  try {
    text = await deps.llm.chat(ctx);
  } catch (e) {
    // LLM 调用失败/超时 → 记为失败反馈回灌，不崩溃；连续失败达阈值 → 停机。
    const consecutiveFailures = (state.consecutiveFailures ?? 0) + 1;
    const msg: ChatMessage = { role: 'tool', content: `[LLM 错误] ${String(e)}` };
    const failState = { ...state, consecutiveFailures, messages: [...state.messages, msg], turn: state.turn + 1, history: [...state.history, { turn: state.turn }] };
    if (consecutiveFailures >= MAX_CONSECUTIVE_LLM_FAILURES) {
      return { ...failState, halted: true, haltReason: 'LLM 连续失败' };
    }
    return failState;
  }
  // LLM 成功 → 重置连续失败计数
  const base = { ...state, consecutiveFailures: 0 };
  if (doneSignal(text)) return { ...base, halted: true, haltReason: 'agent 报告任务完成 (done)' };

  const parsed = parseAction(text);
  if ('error' in parsed) {
    return { ...base, messages: [...base.messages, { role: 'tool', content: `动作解析失败: ${parsed.error}` }], turn: base.turn + 1, history: [...base.history, { turn: base.turn }] };
  }
  const action: Action = parsed;

  const scope: Scope = { workdir: deps.workdir };
  const verdict: Verdict = guardrail(action, deps.rules, scope);

  if (verdict.kind === 'HITL') {
    const id = `ap-${base.turn}-${action.id}`;
    const now = Date.now();
    deps.approvals.add({ id, action, context: JSON.stringify(action), status: 'PENDING', createdAt: now, expiresAt: now + cfg.approvalTimeoutMs });
    return { ...base, awaitingApproval: id, messages: [...base.messages, { role: 'tool', content: `[HITL] ${verdict.reason}，动作 ${action.type} 等待人工审批 (${id})` }], turn: base.turn + 1, history: [...base.history, { turn: base.turn, action, verdict }] };
  }

  if (verdict.kind !== 'ALLOW') {
    return { ...base, messages: [...base.messages, { role: 'tool', content: `[${verdict.kind}] ${verdict.reason}` }], turn: base.turn + 1, history: [...base.history, { turn: base.turn, action, verdict }] };
  }

  const result = deps.registry.execute(action);
  const feedback: Feedback = validate(result);
  const feedbackMsg: ChatMessage = { role: 'tool', content: `动作 ${action.type} → ${feedback.verdict} (${feedback.classification}) ${feedback.evidence}` };
  return {
    ...base,
    messages: [...base.messages, { role: 'assistant', content: text }, feedbackMsg],
    turn: base.turn + 1,
    history: [...base.history, { turn: base.turn, action, verdict, result, feedback }],
  };
}

export async function resolveApproval(state: AgentState, deps: LoopDeps, requestId: string): Promise<AgentState> {
  const req = deps.approvals.get(requestId);
  if (!req || req.status !== 'APPROVED') {
    return { ...state, awaitingApproval: undefined, messages: [...state.messages, { role: 'tool', content: `[审批拒绝] 动作未获批准: ${req?.action.type ?? requestId}` }], turn: state.turn + 1 };
  }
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

export async function runTask(state: AgentState, deps: LoopDeps, onStep?: (s: AgentState) => void): Promise<AgentState> {
  let s = state;
  const emit = (x: AgentState): void => { onStep?.(x); };
  emit(s);
  while (!s.halted && s.turn < s.config.maxSteps) {
    if (s.awaitingApproval) {
      deps.approvals.expireOverdue(Date.now());
      const cur = deps.approvals.get(s.awaitingApproval);
      if (!cur) { s = { ...s, awaitingApproval: undefined }; emit(s); continue; }
      if (cur.status === 'PENDING') {
        // 仅 PENDING 等待人工；REVOKED / 损坏状态等一切非 PENDING 状态都可解析（拒绝），绝不卡死。
        await new Promise((r) => setTimeout(r, 200));
      } else {
        s = await resolveApproval(s, deps, cur.id);
        emit(s);
      }
      continue;
    }
    s = await step(s, deps);
    emit(s);
  }
  if (!s.halted) { s = { ...s, halted: true, haltReason: '达到 maxSteps' }; emit(s); }
  return s;
}
