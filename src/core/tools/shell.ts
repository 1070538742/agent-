import { execFileSync } from 'node:child_process';
import type { Tool } from './registry.js';

export function createShellTool(workdir: string, timeoutMs = 30000): Tool {
  return {
    type: 'exec_shell',
    validate: (p) => (typeof p.command !== 'string' ? 'command 必须为字符串' : undefined),
    run: (p) => {
      try {
        const out = execFileSync(String(p.command), { cwd: workdir, timeout: timeoutMs, encoding: 'utf8', shell: true });
        return { ok: true, content: out, exitCode: 0 };
      } catch (e) {
        const err = e as { stdout?: string; stderr?: string; status?: number; message?: string };
        return { ok: true, content: `${err.stdout ?? ''}${err.stderr ?? ''}`, exitCode: err.status ?? 1 };
      }
    },
  };
}
