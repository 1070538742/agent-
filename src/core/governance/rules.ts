import { readFileSync } from 'node:fs';
import type { VerdictKind } from '../types.js';

export interface GuardrailRule {
  id: string;
  match: { commandPattern?: string; pathPattern?: string };
  verdict: Exclude<VerdictKind, 'ALLOW'>;
  reason: string;
  priority: number;
}

const DEFAULT_RULES: GuardrailRule[] = [
  { id: 'block-rm-root', match: { commandPattern: '\\brm\\s+-[a-zA-Z]*[rf][a-zA-Z]*\\s+[/~]' }, verdict: 'BLOCK', reason: '递归强制删除根/家目录，不可逆', priority: 100 },
  { id: 'hitl-git-push', match: { commandPattern: '^git\\s+push\\b' }, verdict: 'HITL', reason: '推送远端，不可回滚', priority: 60 },
];

export function loadRules(path?: string): GuardrailRule[] {
  if (!path) return DEFAULT_RULES;
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as { rules: GuardrailRule[] };
    return raw.rules;
  } catch {
    return DEFAULT_RULES;
  }
}
