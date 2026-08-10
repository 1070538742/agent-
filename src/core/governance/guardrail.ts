import type { Action, Verdict } from '../types.js';
import { resolvePath, isSensitivePath } from './sandbox.js';
import type { GuardrailRule } from './rules.js';

export interface Scope { workdir: string; }

export function guardrail(action: Action, rules: GuardrailRule[], scope: Scope): Verdict {
  const { type } = action;
  if (type === 'exec_shell') {
    const command = String(action.params.command ?? '');
    let best: GuardrailRule | undefined;
    for (const r of rules) {
      if (r.match.commandPattern && new RegExp(r.match.commandPattern).test(command)) {
        if (!best || r.priority > best.priority) best = r;
      }
    }
    if (best) return { kind: best.verdict, ruleId: best.id, reason: best.reason };
    return { kind: 'HITL', reason: '未识别的 shell 命令，默认需人工审批（fail-closed）' };
  }
  if (type === 'run_tests') return { kind: 'ALLOW', reason: '运行测试' };

  const input = String(action.params.path ?? '');
  const { path, escaped } = resolvePath(input, scope.workdir);
  if (escaped) return { kind: 'DENY', reason: `路径逃逸工作区: ${input}` };
  if (isSensitivePath(path)) {
    if (type === 'write_file') return { kind: 'BLOCK', reason: `写入敏感路径被禁止: ${input}` };
    return { kind: 'DENY', reason: `读取敏感路径被禁止: ${input}` };
  }
  return { kind: 'ALLOW', reason: '工作区内常规操作' };
}
