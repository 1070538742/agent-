import type { ChatMessage } from '../types.js';

export interface LLMProvider {
  chat(messages: ChatMessage[]): Promise<string>;
}
