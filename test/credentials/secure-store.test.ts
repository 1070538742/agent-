import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SecureStore } from '../../src/core/credentials/secure-store.js';

describe('SecureStore', () => {
  let file: string;
  beforeEach(() => { file = join(mkdtempSync(join(tmpdir(), 'steward-sec-')), 'credentials.enc'); });
  afterEach(() => { rmSync(join(file, '..'), { recursive: true, force: true }); });

  it('init 后加解密往返', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    expect(existsSync(file)).toBe(true);
    const s2 = new SecureStore(file);
    expect(s2.unlock('master123')).toBe(true);
    expect(s2.getKey()).toBe('sk-abc');
  });

  it('错误主密码解锁失败且不泄漏', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    const s2 = new SecureStore(file);
    expect(s2.unlock('wrong')).toBe(false);
    expect(s2.getKey()).toBeUndefined();
  });

  it('篡改文件导致解密失败', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    writeFileSync(file, 'tampered');
    const s2 = new SecureStore(file);
    expect(s2.unlock('master123')).toBe(false);
  });

  it('update/clear 与状态指纹不回显明文', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    const s2 = new SecureStore(file);
    s2.unlock('master123');
    s2.setKey('sk-new');
    expect(s2.getKey()).toBe('sk-new');
    const fp = s2.status().fingerprint;
    expect(fp).toMatch(/^[0-9a-f]{8}$/);
    s2.clear();
    expect(s2.status().configured).toBe(false);
  });

  it('更新后新实例仍可用同一主密码解锁并读到新 key', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    s.unlock('master123');
    s.setKey('sk-new');
    const s3 = new SecureStore(file);
    expect(s3.unlock('master123')).toBe(true);
    expect(s3.getKey()).toBe('sk-new');
  });
});
