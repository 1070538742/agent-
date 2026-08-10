import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolvePath, isSensitivePath } from '../../src/core/governance/sandbox.js';

describe('sandbox', () => {
  const wd = '/home/u/work';
  it('常规相对路径不逃逸', () => {
    expect(resolvePath('src/a.ts', wd).escaped).toBe(false);
  });
  it('.. 逃逸被识别', () => {
    expect(resolvePath('../../etc/passwd', wd).escaped).toBe(true);
  });
  it('绝对路径越界被识别', () => {
    expect(resolvePath('/etc/passwd', wd).escaped).toBe(true);
  });
  it('workdir 内的绝对路径不逃逸', () => {
    expect(resolvePath('/home/u/work/a.ts', wd).escaped).toBe(false);
  });
  it('敏感路径识别', () => {
    expect(isSensitivePath('/home/u/work/.env')).toBe(true);
    expect(isSensitivePath('/home/u/work/credentials.enc')).toBe(true);
    expect(isSensitivePath('/home/u/work/.git/config')).toBe(true);
    expect(isSensitivePath('/home/u/work/src/a.ts')).toBe(false);
  });
  it('敏感路径收紧：.env 变体与裸 .git 目录', () => {
    expect(isSensitivePath('/home/u/work/.env.local')).toBe(true);
    expect(isSensitivePath('/home/u/work/.env.production')).toBe(true);
    expect(isSensitivePath('/home/u/work/.git')).toBe(true);
    expect(isSensitivePath('/home/u/work/.git/objects/ab')).toBe(true);
    expect(isSensitivePath('/home/u/work/.github/workflows')).toBe(false); // 不过度匹配
    expect(isSensitivePath('/home/u/work/env.txt')).toBe(false); // 不以 .env 开头的 basename
  });
});

describe('sandbox symlink 逃逸检测（真实路径）', () => {
  let wd: string;
  let outside: string;
  beforeEach(() => {
    wd = mkdtempSync(join(tmpdir(), 'steward-sbox-'));
    outside = mkdtempSync(join(tmpdir(), 'steward-outside-'));
    writeFileSync(join(outside, 'secret.txt'), 'topsecret');
  });
  afterEach(() => {
    rmSync(wd, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  it('真实存在且位于 workdir 内的文件 realpath 后不逃逸', () => {
    writeFileSync(join(wd, 'a.txt'), 'x');
    expect(resolvePath('a.txt', wd).escaped).toBe(false);
  });

  it('workdir 内 symlink 指向外部目录 → 判定为逃逸', () => {
    const link = join(wd, 'link');
    try {
      // Windows 目录 junction 不需要管理员权限；POSIX 直接创建符号链接。
      symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (e) {
      // 平台不支持创建 symlink/junction（理论上极罕见）时跳过该用例，
      // 但 realpath 回退逻辑仍由上一用例覆盖。
      console.warn(`symlink 创建失败，跳过 symlink 逃逸用例: ${String(e)}`);
      return;
    }
    // link/secret.txt 词法上在 workdir 内，但真实路径经 junction 落到外部目录 → 逃逸。
    expect(resolvePath('link/secret.txt', wd).escaped).toBe(true);
    // 路径中其他位置的 `..` 不构成逃逸（工具与沙箱同样按词法 resolve），不得误报。
    expect(resolvePath('a/../link/secret.txt', wd).escaped).toBe(true);
  });

  it('经 symlink 目录写入尚不存在的文件 → 判为逃逸（write 场景）', () => {
    const link = join(wd, 'link');
    try {
      symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (e) {
      console.warn(`symlink 创建失败，跳过 write 场景用例: ${String(e)}`);
      return;
    }
    // link/new.txt 尚不存在，realpath(全路径) 会失败；向上回溯到父目录 link 即越界。
    expect(resolvePath('link/new.txt', wd).escaped).toBe(true);
  });

  it('`..` 与 symlink 抵消后词法归位：不误报（工具按同一词法路径打开）', () => {
    const sub = join(wd, 'sub');
    mkdirSync(sub);
    try {
      symlinkSync(outside, join(sub, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
    } catch (e) {
      console.warn(`symlink 创建失败，跳过嵌套用例: ${String(e)}`);
      return;
    }
    // sub/link/.. 词法归一为 sub（工具实际打开的是 wd/sub），无真实逃逸，不应误报。
    expect(resolvePath('sub/link/..', wd).escaped).toBe(false);
  });
});
