import { resolve, normalize, sep } from 'node:path';

// 统一比较用的 POSIX 风格路径：去掉 Windows 盘符前缀（如 C:），并把 \ 归一为 /。
// POSIX 平台上 split/join 是恒等操作，行为与直接比较一致。
function toComparable(p: string): string {
  return p.split(sep).join('/').replace(/^[A-Za-z]:/, '');
}

export function resolvePath(input: string, workdir: string): { path: string; escaped: boolean } {
  const abs = resolve(workdir, input);
  const norm = normalize(abs);
  const rel = toComparable(norm).startsWith(toComparable(workdir) + '/') || toComparable(norm) === toComparable(workdir);
  return { path: norm, escaped: !rel };
}

export function isSensitivePath(p: string): boolean {
  const lower = p.toLowerCase();
  const norm = toComparable(lower);
  return norm.endsWith('.env') || norm.endsWith('credentials.enc') || norm.includes('/.git/');
}
