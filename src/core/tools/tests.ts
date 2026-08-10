import { execFileSync } from 'node:child_process';
import type { Tool } from './registry.js';

export function createTestsTool(workdir: string, timeoutMs = 60000): Tool {
  return {
    type: 'run_tests',
    validate: () => undefined,
    run: () => {
      try {
        const out = execFileSync('npm', ['test', '--', '--reporter=json'], { cwd: workdir, timeout: timeoutMs, encoding: 'utf8' });
        return { ok: true, content: out, exitCode: 0 };
      } catch (e) {
        const err = e as { stdout?: string; stderr?: string; status?: number; message?: string };
        return { ok: true, content: `${err.stdout ?? ''}${err.stderr ?? ''}`, exitCode: err.status ?? 1 };
      }
    },
  };
}
