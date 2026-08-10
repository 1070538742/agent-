import { createInterface } from 'node:readline';

export async function promptHidden(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    process.stdout.write(question);
    let input = '';
    const stdin = process.stdin;
    const cleanup = () => { stdin.setRawMode?.(false); stdin.off('data', onData); rl.close(); };
    const onData = (chunk: Buffer): void => {
      for (const ch of chunk.toString('utf8')) {
        if (ch === '\r' || ch === '\n') { process.stdout.write('\n'); cleanup(); resolve(input); return; }
        if (ch === '') { cleanup(); process.exit(130); }
        if (ch === '') { input = input.slice(0, -1); continue; }
        input += ch;
      }
    };
    stdin.setRawMode?.(true);
    stdin.on('data', onData);
  });
}
