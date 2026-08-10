import type { ApprovalRequest } from '../types.js';
import { transition } from './hitl.js';

export class ApprovalStore {
  private map = new Map<string, ApprovalRequest>();

  add(req: ApprovalRequest): void { this.map.set(req.id, req); }
  get(id: string): ApprovalRequest | undefined { return this.map.get(id); }
  list(): ApprovalRequest[] { return [...this.map.values()]; }

  apply(id: string, event: 'approve' | 'reject' | 'timeout' | 'revoke'): ApprovalRequest | undefined {
    const cur = this.map.get(id);
    if (!cur) return undefined;
    const next = transition(cur, event);
    this.map.set(id, next);
    return next;
  }

  expireOverdue(now: number): number {
    let n = 0;
    for (const r of this.map.values()) {
      if (r.status === 'PENDING' && now > r.expiresAt) { this.map.set(r.id, transition(r, 'timeout')); n++; }
    }
    return n;
  }
}
