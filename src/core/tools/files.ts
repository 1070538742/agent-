import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Tool } from './registry.js';

export function createFileTools(workdir: string): Tool[] {
  const resolvePath = (p: unknown): string => resolve(workdir, String(p ?? ''));
  return [
    {
      type: 'read_file',
      validate: (p) => (typeof p.path !== 'string' ? 'path 必须为字符串' : undefined),
      run: (p) => {
        try { return { ok: true, content: readFileSync(resolvePath(p.path), 'utf8') }; }
        catch (e) { return { ok: false, content: '', error: String(e) }; }
      },
    },
    {
      type: 'write_file',
      validate: (p) => (typeof p.path !== 'string' ? 'path 必须为字符串' : typeof p.content !== 'string' ? 'content 必须为字符串' : undefined),
      run: (p) => {
        try { writeFileSync(resolvePath(p.path), String(p.content)); return { ok: true, content: `wrote ${p.path}` }; }
        catch (e) { return { ok: false, content: '', error: String(e) }; }
      },
    },
    {
      type: 'list_dir',
      validate: (p) => (typeof p.path !== 'string' ? 'path 必须为字符串' : undefined),
      run: (p) => {
        try { return { ok: true, content: readdirSync(resolvePath(p.path)).join('\n') }; }
        catch (e) { return { ok: false, content: '', error: String(e) }; }
      },
    },
  ];
}
