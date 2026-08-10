import type { ApprovalStore } from '../core/governance/approval-store.js';
import type { SecureStore } from '../core/credentials/secure-store.js';
import type { ApprovalRequest } from '../core/types.js';

export function cmdStatus(store: SecureStore): string {
  const st = store.status();
  return st.configured ? `已配置（指纹 ${st.fingerprint}）` : '未配置：请运行 `steward init`';
}

// 诚实版 approve：仅当请求存在且处于 PENDING 时迁移；缺失或已终态返回 undefined。
export function cmdApprove(store: ApprovalStore, id: string, decision: 'approve' | 'reject'): ApprovalRequest | undefined {
  const cur = store.get(id);
  if (!cur || cur.status !== 'PENDING') return undefined;
  return store.apply(id, decision);
}
