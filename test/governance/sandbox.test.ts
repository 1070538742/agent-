import { describe, it, expect } from 'vitest';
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
});
