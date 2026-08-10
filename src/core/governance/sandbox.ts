import { resolve, normalize, sep, dirname } from 'node:path';
import { realpathSync } from 'node:fs';

// 统一比较用的 POSIX 风格路径：\ 归一为 /，盘符大小写折叠为小写而非删除
// （保留盘符身份，避免 C: 与 D: 被混同导致跨盘逃逸误判）。
// POSIX 平台上 split/join 是恒等操作，行为与直接比较一致。
function toComparable(p: string): string {
  return p.split(sep).join('/').replace(/^([A-Za-z]):/, (_m, d: string) => d.toLowerCase() + ':');
}

// 真实路径解析：失败（路径不存在/权限）返回 undefined，由调用方回退词法判定。
function safeRealpath(p: string): string | undefined {
  try { return realpathSync(p); } catch { return undefined; }
}

export function resolvePath(input: string, workdir: string): { path: string; escaped: boolean } {
  const abs = resolve(workdir, input);
  const norm = normalize(abs);
  // workdir 也经 resolve 规范化，使两侧共享同一盘符前缀，避免 drive-less 与 drive-ful 前缀失配。
  const wdKey = toComparable(resolve(workdir));
  const key = toComparable(norm);
  const rel = key.startsWith(wdKey + '/') || key === wdKey;
  let escaped = !rel;

  // symlink 逃逸检测：词法上在边界内，但真实路径（realpath 解析 symlink）越界 → 逃逸。
  // 只对「最深的已存在祖先」做 realpath（向上回溯到存在的层），可同时覆盖：
  //   ① 目标存在且穿过 symlink（link/secret.txt）→ realpath(全路径) 越界；
  //   ② 目标尚不存在但父目录是 symlink（write link/new.txt）→ realpath(父目录) 越界。
  // workdir 本身不存在（测试用假 workdir）时无法 realpath → 回退纯词法判定（与既有行为一致）。
  const wdReal = safeRealpath(resolve(workdir));
  if (wdReal === undefined) return { path: norm, escaped };
  const wdRealKey = toComparable(wdReal);
  let probe = norm;
  for (;;) {
    const real = safeRealpath(probe);
    if (real !== undefined) {
      const realKey = toComparable(real);
      if (!(realKey.startsWith(wdRealKey + '/') || realKey === wdRealKey)) escaped = true;
      break;
    }
    const parent = dirname(probe);
    if (parent === probe) break; // 已回溯到根
    probe = parent;
  }
  return { path: norm, escaped };
}

export function isSensitivePath(p: string): boolean {
  const lower = p.toLowerCase();
  const norm = toComparable(lower).replace(/\/+$/, ''); // 去尾部斜杠，使 `x/.git/` 命中
  const parts = norm.split('/');
  const basename = parts[parts.length - 1] ?? '';
  // 任何以 `.env` 开头的 basename（.env / .env.local / .env.production …）皆敏感
  if (basename.startsWith('.env')) return true;
  if (basename === 'credentials.enc') return true;
  // `.git` 目录本身或其下任意路径（.git/config、.git/objects/…）皆敏感
  if (parts.includes('.git')) return true;
  return false;
}
