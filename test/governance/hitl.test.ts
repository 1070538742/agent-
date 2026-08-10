import { describe, it, expect } from 'vitest';
import { transition } from '../../src/core/governance/hitl.js';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import type { ApprovalRequest, Action } from '../../src/core/types.js';

function req(status: ApprovalRequest['status'] = 'PENDING'): ApprovalRequest {
  return { id: 'a1', action: { id: 'x', type: 'exec_shell', params: { command: 'git push' } } as Action, context: '', status, createdAt: 0, expiresAt: 1000 };
}

describe('HITL transition', () => {
  it('PENDING→APPROVED', () => expect(transition(req(), 'approve').status).toBe('APPROVED'));
  it('PENDING→REJECTED', () => expect(transition(req(), 'reject').status).toBe('REJECTED'));
  it('PENDING→TIMEOUT', () => expect(transition(req(), 'timeout').status).toBe('TIMEOUT'));
  it('非 PENDING 不可迁移（返回原状）', () => expect(transition(req('APPROVED'), 'reject').status).toBe('APPROVED'));
  it('未知事件返回原状，status 保持 PENDING（绝不写入 undefined）', () => {
    expect(transition(req(), 'bogus' as 'approve').status).toBe('PENDING');
  });
});

describe('ApprovalStore', () => {
  it('add/get/list/apply', () => {
    const s = new ApprovalStore();
    const r = req();
    s.add(r);
    expect(s.get('a1')).toBe(r);
    expect(s.list()).toHaveLength(1);
    expect(s.apply('a1', 'approve')?.status).toBe('APPROVED');
  });
  it('expireOverdue 使超时项过期', () => {
    const s = new ApprovalStore();
    s.add(req());
    expect(s.expireOverdue(2000)).toBe(1);
    expect(s.get('a1')?.status).toBe('TIMEOUT');
  });
});
