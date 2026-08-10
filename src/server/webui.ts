import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, extname, resolve, sep } from 'node:path';
import type { ApprovalStore } from '../core/governance/approval-store.js';
import type { HarnessConfig, AgentState } from '../core/types.js';

export interface ServerDeps {
  approvals: ApprovalStore;
  config: HarnessConfig;
  /** 后台启动一次任务运行并返回 runId */
  runner(task: string): string;
  /** 取回某次运行的 AgentState 快照（UI 日志面板用） */
  getRunState(runId: string): AgentState | undefined;
}
export interface RunningServer { url: string; close(): Promise<void>; }

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };

export class StewardServer {
  constructor(private deps: ServerDeps) {}

  start(port: number): Promise<RunningServer> {
    const srv = createServer((req, res) => this.route(req, res));
    return new Promise((resolvePromise) => {
      srv.listen(port, () => {
        const addr = srv.address();
        const actual = typeof addr === 'object' && addr ? addr.port : port;
        resolvePromise({ url: `http://localhost:${actual}`, close: () => new Promise<void>((r) => srv.close(() => r())) });
      });
    });
  }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = (req.url ?? '/').split('?')[0];
    const method = req.method ?? 'GET';
    try {
      if (method === 'GET' && url === '/api/approvals') { this.json(res, 200, this.deps.approvals.list()); return; }
      if (method === 'POST' && url.startsWith('/api/approvals/')) {
        const id = url.split('/').pop()!;
        const body = JSON.parse(await readBody(req)) as { decision?: unknown } | null;
        const decision = body?.decision;
        // WebUI 只暴露 approve/reject；其余（bogus / revoke / 非字符串）一律 400，避免污染审批状态。
        if (decision !== 'approve' && decision !== 'reject') { this.json(res, 400, { error: 'invalid decision' }); return; }
        const updated = this.deps.approvals.apply(id, decision);
        this.json(res, updated ? 200 : 409, updated ?? { error: 'approval not found or not pending' });
        return;
      }
      if (method === 'POST' && url === '/api/tasks') {
        const body = JSON.parse(await readBody(req)) as { task?: unknown } | null;
        const runId = this.deps.runner(String(body?.task ?? ''));
        this.json(res, 200, { ok: true, runId });
        return;
      }
      if (method === 'GET' && url.startsWith('/api/tasks/')) {
        const runId = url.split('/').pop()!;
        const state = this.deps.getRunState(runId);
        this.json(res, state ? 200 : 404, state ?? { error: 'run not found' });
        return;
      }
      if (method === 'GET' && (url === '/' || url.endsWith('.html') || url.endsWith('.js') || url.endsWith('.css'))) {
        const file = url === '/' ? '/index.html' : url;
        const decoded = decodeURIComponent(file);
        const staticDir = join(import.meta.dirname, 'static');
        const resolved = resolve(staticDir, `.${decoded}`);
        if (!resolved.startsWith(staticDir + sep)) { this.json(res, 403, { error: 'forbidden' }); return; }
        const mime = MIME[extname(decoded)] ?? 'text/plain';
        // 先读后写：避免文件缺失时 writeHead(200) 已发送再抛 500 → ERR_HTTP_HEADERS_SENT 崩进程
        let body: Buffer;
        try { body = readFileSync(resolved); } catch { this.json(res, 404, { error: 'not found' }); return; }
        res.writeHead(200, { 'content-type': mime });
        res.end(body);
        return;
      }
      this.json(res, 404, { error: 'not found' });
    } catch (e) {
      this.json(res, 500, { error: String(e) });
    }
  }

  private json(res: ServerResponse, code: number, data: unknown): void {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => resolvePromise(data));
    req.on('error', reject);
  });
}
