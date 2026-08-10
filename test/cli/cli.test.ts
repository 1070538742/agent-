import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cmdStatus, cmdApprove } from '../../src/cli/run.js';
import { SecureStore } from '../../src/core/credentials/secure-store.js';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import type { Action } from '../../src/core/types.js';

describe('CLI commands', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-cli-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('status 未配置时不回显明文', () => {
    const store = new SecureStore(join(dir, 'credentials.enc'));
    const out = cmdStatus(store);
    expect(out).toMatch(/未配置/);
  });
  it('status 已配置时只回显指纹', () => {
    const store = new SecureStore(join(dir, 'credentials.enc'));
    store.init('m', 'sk-secret');
    store.unlock('m');
    const out = cmdStatus(store);
    expect(out).not.toContain('sk-secret');
    expect(out).toMatch(/[0-9a-f]{8}/);
  });
  it('cmdApprove 应用到审批队列', () => {
    const store = new ApprovalStore();
    const action: Action = { id: 'a', type: 'exec_shell', params: { command: 'git push' } };
    store.add({ id: 'p1', action, context: '', status: 'PENDING', createdAt: 0, expiresAt: 99999 });
    cmdApprove(store, 'p1', 'approve');
    expect(store.get('p1')?.status).toBe('APPROVED');
  });
  it('cmdApprove 诚实：id 缺失 → undefined（不虚报已批准）', () => {
    const store = new ApprovalStore();
    expect(cmdApprove(store, 'ghost', 'approve')).toBeUndefined();
  });
  it('cmdApprove 诚实：已终态的请求不可再批准 → undefined', () => {
    const store = new ApprovalStore();
    const action: Action = { id: 'a', type: 'exec_shell', params: { command: 'git push' } };
    store.add({ id: 'p1', action, context: '', status: 'REJECTED', createdAt: 0, expiresAt: 99999 });
    expect(cmdApprove(store, 'p1', 'approve')).toBeUndefined();
    expect(store.get('p1')?.status).toBe('REJECTED'); // 状态未被覆盖
  });
});
