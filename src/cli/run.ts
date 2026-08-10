import type { ApprovalStore } from '../core/governance/approval-store.js';
import type { SecureStore } from '../core/credentials/secure-store.js';

export function cmdStatus(store: SecureStore): string {
  const st = store.status();
  return st.configured ? `已配置（指纹 ${st.fingerprint}）` : '未配置：请运行 `steward init`';
}

export function cmdApprove(store: ApprovalStore, id: string, decision: 'approve' | 'reject'): void {
  store.apply(id, decision);
}
