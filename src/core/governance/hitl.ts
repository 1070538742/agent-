import type { ApprovalRequest, ApprovalStatus } from '../types.js';

const NEXT: Record<'approve' | 'reject' | 'timeout' | 'revoke', ApprovalStatus> = {
  approve: 'APPROVED', reject: 'REJECTED', timeout: 'TIMEOUT', revoke: 'REVOKED',
};

export function transition(req: ApprovalRequest, event: 'approve' | 'reject' | 'timeout' | 'revoke'): ApprovalRequest {
  if (req.status !== 'PENDING') return req;
  return { ...req, status: NEXT[event] };
}
