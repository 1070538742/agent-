import type { ChatMessage } from '../types.js';
import type { LLMProvider } from './provider.js';

export class DeepSeekProvider implements LLMProvider {
  constructor(private apiKey: string, private model = 'deepseek-chat') {}

  async chat(messages: ChatMessage[]): Promise<string> {
    const res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({ model: this.model, messages }),
    });
    if (!res.ok) throw new Error(`DeepSeek API ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { choices: Array<{ message: { content: string } }> };
    return data.choices[0].message.content;
  }
}
