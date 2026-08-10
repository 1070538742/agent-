import type { ApprovalRequest, ApprovalStatus } from '../types.js';

const NEXT: Record<'approve' | 'reject' | 'timeout' | 'revoke', ApprovalStatus> = {
  approve: 'APPROVED', reject: 'REJECTED', timeout: 'TIMEOUT', revoke: 'REVOKED',
};

export function transition(req: ApprovalRequest, event: 'approve' | 'reject' | 'timeout' | 'revoke'): ApprovalRequest {
  if (req.status !== 'PENDING') return req;
  const next = NEXT[event];
  if (!next) return req; // 未知事件：保持原状，绝不写入 undefined 状态
  return { ...req, status: next };
}
