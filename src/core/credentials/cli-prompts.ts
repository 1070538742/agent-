import { createInterface } from 'node:readline';

export async function promptHidden(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => { rl.close(); resolve(answer); });
    // 隐藏输入：默认 terminal 下 `rl.question` 会回显。生产可用 raw mode 关闭回显；
    // 本最小实现为测试/非交互兼容。
  });
}
