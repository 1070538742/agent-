import { describe, it, expect } from 'vitest';
import { loadRules } from '../../src/core/governance/rules.js';
import { guardrail } from '../../src/core/governance/guardrail.js';
import type { Action } from '../../src/core/types.js';

const scope = { workdir: '/home/u/work' };

describe('guardrail', () => {
  it('rm -rf / 被硬拦截 BLOCK', () => {
    const a: Action = { id: '1', type: 'exec_shell', params: { command: 'rm -rf /' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('BLOCK');
  });
  it('git push 需要人工审批 HITL', () => {
    const a: Action = { id: '2', type: 'exec_shell', params: { command: 'git push origin main' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('HITL');
  });
  it('写出工作区被 DENY', () => {
    const a: Action = { id: '3', type: 'write_file', params: { path: '../../evil.sh', content: 'x' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('DENY');
  });
  it('写 .env 被 BLOCK', () => {
    const a: Action = { id: '4', type: 'write_file', params: { path: '.env', content: 'KEY=1' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('BLOCK');
  });
  it('未识别 shell 命令默认 HITL（fail-closed）', () => {
    const a: Action = { id: '5', type: 'exec_shell', params: { command: 'cowsay hello' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('HITL');
  });
  it('读工作区内文件 ALLOW', () => {
    const a: Action = { id: '6', type: 'read_file', params: { path: 'src/a.ts' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('ALLOW');
  });
  it('sudo 被硬拦截 BLOCK', () => {
    const a: Action = { id: '7', type: 'exec_shell', params: { command: 'sudo apt install git' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('BLOCK');
  });
  it('npm install 需要人工审批 HITL', () => {
    const a: Action = { id: '8', type: 'exec_shell', params: { command: 'npm install lodash' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('HITL');
  });
  it('kill 进程需要人工审批 HITL', () => {
    const a: Action = { id: '9', type: 'exec_shell', params: { command: 'kill -9 1234' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('HITL');
  });
});
