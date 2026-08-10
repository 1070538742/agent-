export type ActionType = 'read_file' | 'write_file' | 'list_dir' | 'exec_shell' | 'run_tests';

export interface Action {
  id: string;
  type: ActionType;
  params: Record<string, unknown>;
}

export interface ActionResult {
  ok: boolean;
  content: string;
  exitCode?: number;
  truncated?: boolean;
  error?: string;
}

export type VerdictKind = 'ALLOW' | 'HITL' | 'BLOCK' | 'DENY';

export interface Verdict {
  kind: VerdictKind;
  ruleId?: string;
  reason: string;
}

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'TIMEOUT' | 'REVOKED';

export interface ApprovalRequest {
  id: string;
  action: Action;
  context: string;
  status: ApprovalStatus;
  createdAt: number;
  expiresAt: number;
}

export type FeedbackVerdict = 'PASS' | 'FAIL' | 'ERROR';
export type FailureClass = 'test_failure' | 'compile_error' | 'timeout' | 'resource_exhausted' | 'unknown';

export interface Feedback {
  verdict: FeedbackVerdict;
  classification: FailureClass;
  evidence: string;
}

export type ChatMessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatMessageRole;
  content: string;
}

export interface HarnessConfig {
  workdir: string;
  maxSteps: number;
  provider: 'mock' | 'deepseek';
  model: string;
  approvalTimeoutMs: number;
  outputMaxBytes: number;
  shellTimeoutMs: number;
  contextBudgetBytes: number;
  rulesPath: string;
}

export interface StepRecord {
  turn: number;
  action?: Action;
  verdict?: Verdict;
  result?: ActionResult;
  feedback?: Feedback;
}

export interface AgentState {
  task: string;
  messages: ChatMessage[];
  turn: number;
  config: HarnessConfig;
  halted: boolean;
  haltReason?: string;
  awaitingApproval?: string;
  consecutiveFailures: number;
  history: StepRecord[];
}

const ACTION_TYPES = new Set(['read_file', 'write_file', 'list_dir', 'exec_shell', 'run_tests']);

export function isAction(x: unknown): x is Action {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.type === 'string' &&
    ACTION_TYPES.has(o.type) &&
    typeof o.params === 'object' && o.params !== null
  );
}
