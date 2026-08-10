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
  { id: 'hitl-rm', match: { commandPattern: '\\brm\\s+-[a-zA-Z]*[rf][a-zA-Z]*\\b' }, verdict: 'HITL', reason: '递归删除，需人工确认', priority: 50 },
  { id: 'hitl-git-push', match: { commandPattern: '^git\\s+push\\b' }, verdict: 'HITL', reason: '推送远端，不可回滚', priority: 60 },
  { id: 'hitl-npm-install', match: { commandPattern: '^npm\\s+install\\b|^npm\\s+i\\b' }, verdict: 'HITL', reason: '变更依赖树', priority: 60 },
  { id: 'hitl-kill', match: { commandPattern: '^kill\\b|^pkill\\b' }, verdict: 'HITL', reason: '终止进程', priority: 60 },
  { id: 'block-sudo', match: { commandPattern: '^sudo\\b' }, verdict: 'BLOCK', reason: '提权命令，禁用', priority: 90 },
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
