import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import { StewardServer } from '../../src/server/webui.js';
import { DEFAULT_CONFIG } from '../../src/core/config/config.js';
import type { Action } from '../../src/core/types.js';

describe('WebUI server', () => {
  let server: { url: string; close(): Promise<void> };
  beforeAll(async () => {
    server = await new StewardServer({ approvals: new ApprovalStore(), config: DEFAULT_CONFIG }).start(0);
  });
  afterAll(async () => { await server.close(); });

  it('审批 API 生效', async () => {
    const store = new ApprovalStore();
    const srv = await new StewardServer({ approvals: store, config: DEFAULT_CONFIG }).start(0);
    const action: Action = { id: 'a', type: 'exec_shell', params: { command: 'git push' } };
    store.add({ id: 'p1', action, context: '', status: 'PENDING', createdAt: 0, expiresAt: 99999 });
    const res = await fetch(`${srv.url}/api/approvals/p1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approve' }) });
    expect(res.status).toBe(200);
    expect(store.get('p1')?.status).toBe('APPROVED');
    await srv.close();
  });

  it('根路径返回控制台 HTML', async () => {
    const res = await fetch(`${server.url}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<!doctype html>');
  });

  it('GET /api/approvals 列出待审批', async () => {
    const res = await fetch(`${server.url}/api/approvals`);
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  it('静态服务防目录穿越：编码路径被拒绝而非读文件', async () => {
    const res = await fetch(`${server.url}/..%2f..%2fetc%2fpasswd.css`);
    expect(res.status).toBe(403);
  });
});
