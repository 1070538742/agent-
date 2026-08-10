import type { ChatMessage } from '../types.js';
import type { LLMProvider } from './provider.js';

type ScriptItem = string | ((messages: ChatMessage[]) => string);

export class MockLLMProvider implements LLMProvider {
  private idx = 0;
  constructor(private script: ScriptItem[]) {}
  async chat(messages: ChatMessage[]): Promise<string> {
    const item = this.script[this.idx++];
    if (item === undefined) throw new Error(`MockLLM script exhausted at step ${this.idx}`);
    return typeof item === 'function' ? item(messages) : item;
  }
}
