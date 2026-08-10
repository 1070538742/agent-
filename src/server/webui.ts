import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, extname, resolve, sep } from 'node:path';
import type { ApprovalStore } from '../core/governance/approval-store.js';
import type { HarnessConfig } from '../core/types.js';

export interface ServerDeps { approvals: ApprovalStore; config: HarnessConfig; }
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
        const body = JSON.parse(await readBody(req));
        const updated = this.deps.approvals.apply(id, body.decision);
        this.json(res, updated ? 200 : 409, updated ?? { error: 'approval not found or not pending' });
        return;
      }
      if (method === 'POST' && url === '/api/tasks') { this.json(res, 200, { ok: true, task: 'accepted' }); return; }
      if (method === 'GET' && (url === '/' || url.endsWith('.html') || url.endsWith('.js') || url.endsWith('.css'))) {
        const file = url === '/' ? '/index.html' : url;
        const decoded = decodeURIComponent(file);
        const staticDir = join(import.meta.dirname, 'static');
        const resolved = resolve(staticDir, `.${decoded}`);
        if (!resolved.startsWith(staticDir + sep)) { this.json(res, 403, { error: 'forbidden' }); return; }
        const mime = MIME[extname(decoded)] ?? 'text/plain';
        res.writeHead(200, { 'content-type': mime });
        res.end(readFileSync(resolved));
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
