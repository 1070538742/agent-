import type { ChatMessage } from '../types.js';

export function buildContext(messages: ChatMessage[], budgetBytes: number): ChatMessage[] {
  const system = messages.filter((m) => m.role === 'system');
  let rest = messages.filter((m) => m.role !== 'system');
  let total = system.reduce((n, m) => n + m.content.length, 0);
  const keep: ChatMessage[] = [];
  for (const m of rest) {
    if (total + m.content.length <= budgetBytes) { keep.push(m); total += m.content.length; }
    else break;
  }
  return [...system, ...keep];
}
