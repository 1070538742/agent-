import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, createHash } from 'node:crypto';

interface Vault { v: 1; salt: string; iv: string; tag: string; data: string; }

export class SecureStore {
  private unlockedKey: string | undefined;
  private derived: Buffer | undefined; // 解锁后持有派生密钥，供 setKey 用同一主密码重新加密
  private derivedSalt: Buffer | undefined; // 派生密钥对应的 salt；setKey 必须复用同一 salt，否则同一主密码无法再解锁
  constructor(private file: string) {}

  private derive(masterPassword: string, salt: Buffer): Buffer {
    return scryptSync(masterPassword, salt, 32);
  }

  private encrypt(key: Buffer, iv: Buffer, salt: Buffer, value: string): Vault {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return { v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: tag.toString('base64'), data: data.toString('base64') };
  }

  init(masterPassword: string, keyValue: string): void {
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = this.derive(masterPassword, salt);
    writeFileSync(this.file, JSON.stringify(this.encrypt(key, iv, salt, keyValue)));
    this.derived = key;
    this.derivedSalt = salt;
    this.unlockedKey = keyValue;
  }

  unlock(masterPassword: string): boolean {
    if (!existsSync(this.file)) return false;
    try {
      const v = JSON.parse(readFileSync(this.file, 'utf8')) as Vault;
      const key = this.derive(masterPassword, Buffer.from(v.salt, 'base64'));
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(v.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(v.tag, 'base64'));
      this.unlockedKey = Buffer.concat([decipher.update(Buffer.from(v.data, 'base64')), decipher.final()]).toString('utf8');
      this.derived = key;
      this.derivedSalt = Buffer.from(v.salt, 'base64');
      return true;
    } catch {
      this.unlockedKey = undefined;
      this.derived = undefined;
      this.derivedSalt = undefined;
      return false;
    }
  }

  getKey(): string | undefined { return this.unlockedKey; }

  // 更新 key：用解锁时持有的派生密钥重新加密。派生密钥由 scrypt(主密码, 原salt) 得到，
  // 故复用同一 salt（salt 非机密，复用安全）、仅更换 iv，保证同一主密码仍可解锁该新密文。
  setKey(keyValue: string): void {
    if (!this.derived || !this.derivedSalt) throw new Error('未解锁');
    const iv = randomBytes(12);
    writeFileSync(this.file, JSON.stringify(this.encrypt(this.derived, iv, this.derivedSalt, keyValue)));
    this.unlockedKey = keyValue;
  }

  clear(): void { if (existsSync(this.file)) writeFileSync(this.file, ''); this.unlockedKey = undefined; this.derived = undefined; this.derivedSalt = undefined; }

  status(): { configured: boolean; fingerprint?: string } {
    if (!this.unlockedKey) return { configured: false };
    return { configured: true, fingerprint: createHash('sha256').update(this.unlockedKey).digest('hex').slice(0, 8) };
  }
}
