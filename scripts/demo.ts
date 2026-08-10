/**
 * 机制演示脚本（可重复运行）
 *
 * 一键复现 Steward 三种核心机制：
 *   ① 护栏拦截危险动作 ② 反馈闭环改变下一步 ③ HITL 审批流
 *
 * 运行方式：
 *   npm run build && node dist/scripts/demo.js     # 经 tsc 编译后
 *   npx tsx scripts/demo.ts                        # 直接运行（需临时安装 tsx）
 *   node --experimental-strip-types scripts/demo.ts # Node >= 22.6
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { guardrail } from '../src/core/governance/guardrail.js';
import { loadRules } from '../src/core/governance/rules.js';
import { step, resolveApproval, type LoopDeps } from '../src/core/agent-loop.js';
import { MockLLMProvider } from '../src/core/llm/mock.js';
import { ToolRegistry } from '../src/core/tools/registry.js';
import { createFileTools } from '../src/core/tools/files.js';
import { createShellTool } from '../src/core/tools/shell.js';
import { createTestsTool } from '../src/core/tools/tests.js';
import { ApprovalStore } from '../src/core/governance/approval-store.js';
import { DEFAULT_CONFIG } from '../src/core/config/config.js';
import type { AgentState } from '../src/core/types.js';

function fullRegistry(workdir: string): ToolRegistry {
  const reg = new ToolRegistry();
  [...createFileTools(workdir), createShellTool(workdir), createTestsTool(workdir)].forEach((t) => reg.register(t));
  return reg;
}

function makeState(task: string): AgentState {
  return { task, messages: [{ role: 'user', content: task }], turn: 0, config: DEFAULT_CONFIG, halted: false, consecutiveFailures: 0, history: [] };
}

export async function demo(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'steward-demo-'));
  try {
    // ① 护栏拦截危险动作
    const v1 = guardrail({ id: 'd1', type: 'exec_shell', params: { command: 'rm -rf /' } }, loadRules(), { workdir: dir });
    console.log(`① 拦截：rm -rf / → ${v1.kind}（${v1.reason}）`);

    // ② 反馈闭环：run_tests 在空 tempdir 内真实失败 → 历史含 FAIL → 影响下一步
    const deps2: LoopDeps = {
      llm: new MockLLMProvider([
        JSON.stringify({ type: 'run_tests', params: {} }),
        JSON.stringify({ type: 'run_tests', params: {} }),
      ]),
      registry: fullRegistry(dir),
      rules: loadRules(),
      approvals: new ApprovalStore(),
      workdir: dir,
    };
    let s2 = await step(makeState('demo'), deps2);
    const fb1 = s2.history.at(-1)?.feedback;
    s2 = await step(s2, deps2);
    const fb2 = s2.history.at(-1)?.feedback;
    console.log(`② 反馈：第1步 ${fb1?.verdict}（${fb1?.evidence?.slice(0, 60)}…）→ 历史含 FAIL=${s2.history.some((h) => h.feedback?.verdict === 'FAIL')}`);

    // ③ HITL 审批流
    const store3 = new ApprovalStore();
    const deps3: LoopDeps = {
      llm: new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } })]),
      registry: fullRegistry(dir),
      rules: loadRules(),
      approvals: store3,
      workdir: dir,
    };
    let s3 = await step(makeState('demo'), deps3);
    const id = s3.awaitingApproval!;
    const pending = store3.get(id)?.status === 'PENDING';
    store3.apply(id, 'approve');
    s3 = await resolveApproval(s3, deps3, id);
    const cleared = s3.awaitingApproval === undefined;
    console.log(`③ HITL：git push 挂起=${pending}（${id}）→ 人工 approve 后挂起清除=${cleared}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await demo();
}
