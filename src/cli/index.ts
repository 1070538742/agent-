import { resolve } from 'node:path';
import { loadConfig } from '../core/config/config.js';
import { loadRules } from '../core/governance/rules.js';
import { ApprovalStore } from '../core/governance/approval-store.js';
import { ToolRegistry } from '../core/tools/registry.js';
import { createFileTools } from '../core/tools/files.js';
import { createShellTool } from '../core/tools/shell.js';
import { createTestsTool } from '../core/tools/tests.js';
import { runTask, type LoopDeps } from '../core/agent-loop.js';
import { DeepSeekProvider } from '../core/llm/deepseek.js';
import { SecureStore } from '../core/credentials/secure-store.js';
import { promptHidden } from '../core/credentials/cli-prompts.js';
import type { AgentState } from '../core/types.js';
import { cmdStatus, cmdApprove } from './run.js';

function buildRegistry(workdir: string): ToolRegistry {
  const reg = new ToolRegistry();
  [...createFileTools(workdir), createShellTool(workdir), createTestsTool(workdir)].forEach((t) => reg.register(t));
  return reg;
}

export async function main(argv: string[]): Promise<number> {
  const [cmd, arg] = argv;
  const cfg = loadConfig();
  const store = new SecureStore(resolve(cfg.workdir, '.harness', 'credentials.enc'));

  if (cmd === 'init') {
    const key = await promptHidden('DeepSeek API key: ');
    const master = await promptHidden('设置主密码: ');
    const confirm = await promptHidden('再次输入主密码: ');
    if (master !== confirm) { console.error('两次主密码不一致'); return 1; }
    store.init(master, key.trim());
    console.log('凭据已加密保存到 credentials.enc');
    return 0;
  }

  if (cmd === 'status') { console.log(cmdStatus(store)); return 0; }

  if (cmd === 'run' && arg) {
    if (!store.status().configured) { console.error('未配置凭据，请先运行 `steward init`'); return 1; }
    const master = await promptHidden('主密码: ');
    if (!store.unlock(master)) { console.error('主密码错误'); return 1; }
    const key = store.getKey();
    if (!key) { console.error('凭据未解锁'); return 1; }
    const approvals = new ApprovalStore();
    const deps: LoopDeps = {
      llm: new DeepSeekProvider(key, cfg.model),
      registry: buildRegistry(cfg.workdir),
      rules: loadRules(cfg.rulesPath),
      approvals,
      workdir: cfg.workdir,
    };
    const state: AgentState = { task: arg, messages: [{ role: 'user', content: arg }], turn: 0, config: cfg, halted: false, history: [] };
    const final = await runTask(state, deps);
    console.log(final.halted ? `完成（${final.haltReason}）` : '异常终止');
    return final.halted ? 0 : 1;
  }

  if (cmd === 'approve' && arg) {
    // HITL 审批主入口是 WebUI（审批队列在服务端）；CLI 提供同名命令供本地自动化/脚本调用。
    // 生产做法：CLI approve 指向共享审批存储（如持久化 JSON），此处骨架保持与 cmdApprove 纯函数一致。
    cmdApprove(new ApprovalStore(), arg, 'approve');
    console.log(`已批准 ${arg}`);
    return 0;
  }

  console.log('用法: steward init | status | run "<任务>" | approve <id>');
  return 1;
}
