import { readFileSync } from 'node:fs';
import type { HarnessConfig } from '../types.js';

export const DEFAULT_CONFIG: HarnessConfig = {
  workdir: '.',
  maxSteps: 50,
  provider: 'mock',
  model: 'deepseek-chat',
  approvalTimeoutMs: 5 * 60 * 1000,
  outputMaxBytes: 8192,
  shellTimeoutMs: 30000,
  contextBudgetBytes: 65536,
  rulesPath: 'config/rules.json',
};

export function loadConfig(file?: string): HarnessConfig {
  if (!file) return DEFAULT_CONFIG;
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<HarnessConfig>;
  const c = { ...DEFAULT_CONFIG, ...raw };
  if (typeof c.maxSteps !== 'number' || c.maxSteps < 1) throw new Error(`非法 maxSteps: ${c.maxSteps}`);
  return c;
}
