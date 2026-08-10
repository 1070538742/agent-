import type { ChatMessage } from '../types.js';

export function buildContext(messages: ChatMessage[], budgetBytes: number): ChatMessage[] {
  const system = messages.filter((m) => m.role === 'system');
  const rest = messages.filter((m) => m.role !== 'system');
  let total = system.reduce((n, m) => n + m.content.length, 0);
  const keep: ChatMessage[] = [];
  for (let i = rest.length - 1; i >= 0; i--) {
    if (total + rest[i].content.length <= budgetBytes) { keep.unshift(rest[i]); total += rest[i].content.length; }
    else break;
  }
  return [...system, ...keep];
}
