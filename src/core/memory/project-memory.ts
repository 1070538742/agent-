import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export class ProjectMemory {
  private file: string;
  private data: Record<string, string> = {};
  constructor(dir: string) {
    this.file = join(dir, '.harness', 'memory.json');
    if (existsSync(this.file)) {
      try { this.data = JSON.parse(readFileSync(this.file, 'utf8')); }
      catch { this.data = {}; }
    }
  }
  save(key: string, content: string): void {
    this.data[key] = content;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
  load(key: string): string | undefined { return this.data[key]; }
  all(): Record<string, string> { return { ...this.data }; }
}
