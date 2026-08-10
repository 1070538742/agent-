import { resolve, normalize, sep } from 'node:path';

// 统一比较用的 POSIX 风格路径：\ 归一为 /，盘符大小写折叠为小写而非删除
// （保留盘符身份，避免 C: 与 D: 被混同导致跨盘逃逸误判）。
// POSIX 平台上 split/join 是恒等操作，行为与直接比较一致。
function toComparable(p: string): string {
  return p.split(sep).join('/').replace(/^([A-Za-z]):/, (_m, d: string) => d.toLowerCase() + ':');
}

export function resolvePath(input: string, workdir: string): { path: string; escaped: boolean } {
  const abs = resolve(workdir, input);
  const norm = normalize(abs);
  // workdir 也经 resolve 规范化，使两侧共享同一盘符前缀，避免 drive-less 与 drive-ful 前缀失配。
  const wdKey = toComparable(resolve(workdir));
  const key = toComparable(norm);
  const rel = key.startsWith(wdKey + '/') || key === wdKey;
  return { path: norm, escaped: !rel };
}

export function isSensitivePath(p: string): boolean {
  const lower = p.toLowerCase();
  const norm = toComparable(lower);
  return norm.endsWith('.env') || norm.endsWith('credentials.enc') || norm.includes('/.git/');
}
