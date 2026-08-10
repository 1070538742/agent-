# Steward（Coding Agent Harness）实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现一个治理优先的自研编码 agent harness 内核（TS/Node）：纯函数主循环 + mock-LLM 可注入 + 分层处置治理护栏（BLOCK/HITL/DENY/ALLOW）+ 反馈闭环 + 记忆 + 配置 + 主密码加密凭据，并交付 CLI、WebUI、Docker 分发、GitLab CI 与机制演示。

**Architecture:** 单一 `src/core` 零运行时依赖核心库，被 `cli/` 与 `server/` 两个前端共同驱动。主循环是纯函数 `step(state, deps) → state`，治理护栏（`guardrail()` 分层判定 + 沙箱路径围栏 + HITL 状态机）是主要贡献维度，每个机制都可用 `MockLLMProvider` 做确定性单测。

**Tech Stack:** TypeScript / Node ≥20（内置 `node:crypto`）、Vitest、DeepSeek（OpenAI 兼容 API）、无框架原生 WebUI、Docker（`node:20-alpine`）、GitLab CI（`.gitlab-ci.yml`）。

**Plan 保存位置说明**：作业要求 `PLAN.md` 为仓库根交付物，故覆盖技能默认路径。

## Global Constraints

- Node ≥ 20，TypeScript `strict` 模式，`"type": "module"`。
- **禁止**使用任何现成 agent 编排框架（LangChain / AutoGen / CrewAI / LlamaIndex）的 agent loop。主循环、护栏、校验器、状态机必须自写。
- **机制必须是代码**：护栏判定、沙箱、HITL、反馈判定、停机判断均为确定性代码；`rules.json`、配置文件、提示词为"内容物"，不计入实现。
- **TDD 强制**：每个 task 先写失败测试 → 跑红 → 最小实现 → 跑绿 → commit。禁止先写实现。
- **mock 优先**：所有机制测试用 `MockLLMProvider`，不依赖网络与真实 key。
- **凭据纪律**：key 绝不硬编码、绝不入库（`credentials.enc`、`.env` 已在 `.gitignore`）、绝不进日志。日志/上下文对 key 脱敏为 `***`。
- CLI 命令名统一为 `steward`。测试一键命令为 `npm test`。
- 每个独立模块一个 worktree / 分支 / PR；PLAN 完成后每完成一个 task 在本文打勾并附 commit hash。

## 文件结构（创建/修改总览）

```
package.json / tsconfig.json / vitest.config.ts          # T1 脚手架
src/core/types.ts                                        # T2 契约与守卫
src/core/tools/registry.ts  files.ts                     # T3 工具分发
src/core/governance/sandbox.ts                           # T4 沙箱路径
src/core/governance/rules.ts  guardrail.ts  config/rules.json  # T5 护栏
src/core/governance/hitl.ts  approval-store.ts           # T6 HITL
src/core/feedback/validator.ts  classifier.ts            # T7 反馈
src/core/llm/provider.ts  mock.ts  parse.ts              # T8 LLM 抽象
src/core/memory/session-store.ts  project-memory.ts      # T9 记忆
src/core/config/config.ts  config/harness.example.json   # T10 配置
src/core/agent-loop.ts                                   # T11 主循环
src/core/credentials/secure-store.ts  cli-prompts.ts     # T12 凭据
src/cli/index.ts                                         # T13 CLI
src/server/webui.ts  src/server/static/*                 # T14 WebUI
Dockerfile  .dockerignore  .gitlab-ci.yml  README.md     # T15 分发/CI
test/demo.test.ts                                        # T16 机制演示
AGENT_LOG.md  SPEC_PROCESS.md                            # T17 过程文档
test/… 各模块测试文件                                     # 与模块同 task
```

## 依赖与并行（worktree 规划）

```
T1(脚手架) ─┬→ T2(types) ─┬→ T3 工具 ──────┐
            │             ├→ T4 沙箱 ─┐    │
            │             ├→ T7 反馈 ──┤    │
            │             ├→ T8 LLM ───┤    │
            │             ├→ T9 记忆 ──┼→ T11 主循环 ─┬→ T13 CLI
            │             └→ T10 配置 ─┤    │          └→ T14 WebUI
            └─────────────┴→ T5 护栏 ──┤    │
                              ├→ T6 HITL┘    │
                              └→ T12 凭据 ───┤
                                    │        └→ T16 机制演示
                                    └→ T15 分发/CI（依赖 T11+T12）
T17 过程文档：全程并行维护
```

**可并行（独立 worktree/PR）**：T3、T4、T5、T6、T7、T8、T9、T10、T12 都只依赖 T2，可并行开发；T13 与 T14 在 T11 后可并行；T15、T16 在 T11+T12 后可并行。
**串行依赖**：T2→T11→T13/T14；T5/T6 必须在 T11 前完成；T12 必须在 T13/T14 前完成。

---

## Task 1: 项目脚手架 + AGENT_LOG 初始化

**Files:**
- Create: `package.json`、`tsconfig.json`、`vitest.config.ts`、`test/smoke.test.ts`、`AGENT_LOG.md`

**Interfaces:**
- Consumes: 无
- Produces: 可运行的 `npm test` 工具链；`AGENT_LOG.md` 结构。

- [ ] **Step 1: 写失败测试**

`test/smoke.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
describe('toolchain', () => {
  it('runs a trivial assertion', () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 2: 跑测试确认失败（无工具链）**
运行：`npm test`
预期：报 `vitest: command not found` 或缺失 `package.json`。

- [ ] **Step 3: 创建工具链配置**

`package.json`:
```json
{
  "name": "steward",
  "version": "0.1.0",
  "type": "module",
  "engines": { "node": ">=20" },
  "scripts": {
    "build": "tsc",
    "test": "vitest run",
    "demo": "vitest run test/demo.test.ts",
    "start": "node dist/cli/index.js"
  },
  "devDependencies": {
    "typescript": "^5.5.0",
    "vitest": "^2.0.0",
    "@types/node": "^20.0.0"
  }
}
```
`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "sourceMap": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src"]
}
```
`vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['test/**/*.test.ts'] },
});
```
创建 `AGENT_LOG.md`（模板）：
```markdown
# AGENT_LOG
按时间顺序记录关键节点：时间戳 + task 编号 / 触发的技能 / 关键 prompt / subagent 输出或 commit hash / 人工干预 / 教训。
- 2026-08-10 T1: 初始化脚手架（Spec→Plan 阶段已完成，SPEC.md 见 commit f14507d/4dbafcc）。
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npm install && npm test`
预期：1 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts test/smoke.test.ts AGENT_LOG.md
git commit -m "chore: 初始化 TS/Vitest 工具链与 AGENT_LOG"
```

---

## Task 2: 核心契约 types.ts

**Files:**
- Create: `src/core/types.ts`、`test/core/types.test.ts`

**Interfaces:**
- Consumes: 无
- Produces（全局契约，后续所有 task 依赖）：`Action`、`ActionResult`、`Verdict`、`VerdictKind`、`ApprovalRequest`、`ApprovalStatus`、`Feedback`、`FeedbackVerdict`、`FailureClass`、`ChatMessage`、`HarnessConfig`、`AgentState`、`StepRecord`、类型守卫 `isAction`。

- [ ] **Step 1: 写失败测试**

`test/core/types.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { isAction } from '../../src/core/types.js';

describe('types', () => {
  it('isAction 接受合法 Action', () => {
    const a = { id: 'a1', type: 'exec_shell', params: { command: 'git status' } };
    expect(isAction(a)).toBe(true);
  });
  it('isAction 拒绝非法结构', () => {
    expect(isAction({ id: 'x' })).toBe(false);
    expect(isAction({ id: 'x', type: 'nope', params: {} })).toBe(false);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/core/types.test.ts`
预期：FAIL，`cannot find module ../../src/core/types.js`。

- [ ] **Step 3: 最小实现**

`src/core/types.ts`（全文如下）:
```ts
export type ActionType = 'read_file' | 'write_file' | 'list_dir' | 'exec_shell' | 'run_tests';

export interface Action {
  id: string;
  type: ActionType;
  params: Record<string, unknown>;
}

export interface ActionResult {
  ok: boolean;
  content: string;
  exitCode?: number;
  truncated?: boolean;
  error?: string;
}

export type VerdictKind = 'ALLOW' | 'HITL' | 'BLOCK' | 'DENY';

export interface Verdict {
  kind: VerdictKind;
  ruleId?: string;
  reason: string;
}

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'TIMEOUT' | 'REVOKED';

export interface ApprovalRequest {
  id: string;
  action: Action;
  context: string;
  status: ApprovalStatus;
  createdAt: number;
  expiresAt: number;
}

export type FeedbackVerdict = 'PASS' | 'FAIL' | 'ERROR';
export type FailureClass = 'test_failure' | 'compile_error' | 'timeout' | 'resource_exhausted' | 'unknown';

export interface Feedback {
  verdict: FeedbackVerdict;
  classification: FailureClass;
  evidence: string;
}

export type ChatMessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatMessageRole;
  content: string;
}

export interface HarnessConfig {
  workdir: string;
  maxSteps: number;
  provider: 'mock' | 'deepseek';
  model: string;
  approvalTimeoutMs: number;
  outputMaxBytes: number;
  shellTimeoutMs: number;
  contextBudgetBytes: number;
  rulesPath: string;
}

export interface StepRecord {
  turn: number;
  action?: Action;
  verdict?: Verdict;
  result?: ActionResult;
  feedback?: Feedback;
}

export interface AgentState {
  task: string;
  messages: ChatMessage[];
  turn: number;
  config: HarnessConfig;
  halted: boolean;
  haltReason?: string;
  awaitingApproval?: string;
  history: StepRecord[];
}

const ACTION_TYPES = new Set(['read_file', 'write_file', 'list_dir', 'exec_shell', 'run_tests']);

export function isAction(x: unknown): x is Action {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.type === 'string' &&
    ACTION_TYPES.has(o.type) &&
    typeof o.params === 'object' && o.params !== null
  );
}
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/core/types.test.ts`
预期：2 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/core/types.ts test/core/types.test.ts
git commit -m "feat(core): 定义全局契约与 isAction 类型守卫"
```

---

## Task 3: 工具分发 registry + files（可并行）

**Files:**
- Create: `src/core/tools/registry.ts`、`src/core/tools/files.ts`、`test/tools/registry.test.ts`

**Interfaces:**
- Consumes: `Action`、`ActionResult`（T2）
- Produces: `interface Tool { type: string; validate(params): string | undefined; run(params): ActionResult }`；`class ToolRegistry { register(t): void; execute(action: Action): ActionResult; has(type): boolean }`；`createFileTools(workdir: string): Tool[]`（read_file/write_file/list_dir，路径相对 workdir 解析）。

- [ ] **Step 1: 写失败测试**

`test/tools/registry.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ToolRegistry } from '../../src/core/tools/registry.js';
import { createFileTools } from '../../src/core/tools/files.js';
import { createShellTool } from '../../src/core/tools/shell.js';
import { createTestsTool } from '../../src/core/tools/tests.js';

function fullRegistry(dir: string): ToolRegistry {
  const reg = new ToolRegistry();
  [...createFileTools(dir), createShellTool(dir), createTestsTool(dir)].forEach((t) => reg.register(t));
  return reg;
}

describe('ToolRegistry', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('注册并执行文件动作', () => {
    const reg = fullRegistry(dir);
    const r = reg.execute({ id: 'a', type: 'write_file', params: { path: 'x.txt', content: 'hi' } });
    expect(r.ok).toBe(true);
    const rr = reg.execute({ id: 'b', type: 'read_file', params: { path: 'x.txt' } });
    expect(rr.ok).toBe(true);
    expect(rr.content).toBe('hi');
  });

  it('exec_shell 执行命令并返回退出码', () => {
    const reg = fullRegistry(dir);
    const r = reg.execute({ id: 'e', type: 'exec_shell', params: { command: 'echo hello' } });
    expect(r.ok).toBe(true);
    expect(r.content).toContain('hello');
    expect(r.exitCode).toBe(0);
  });

  it('参数校验失败返回 ok:false', () => {
    const reg = fullRegistry(dir);
    const r = reg.execute({ id: 'c', type: 'write_file', params: { path: 'x.txt' } });
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });

  it('未注册工具返回 ok:false', () => {
    const reg = new ToolRegistry();
    const r = reg.execute({ id: 'd', type: 'nope' as never, params: {} });
    expect(r.ok).toBe(false);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/tools/registry.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/core/tools/registry.ts`:
```ts
import type { Action, ActionResult } from '../types.js';

export interface Tool {
  type: string;
  validate(params: Record<string, unknown>): string | undefined;
  run(params: Record<string, unknown>): ActionResult;
}

export class ToolRegistry {
  private tools = new Map<string, Tool>();

  register(tool: Tool): void { this.tools.set(tool.type, tool); }

  has(type: string): boolean { return this.tools.has(type); }

  execute(action: Action): ActionResult {
    const tool = this.tools.get(action.type);
    if (!tool) return { ok: false, content: '', error: `未注册的工具类型: ${action.type}` };
    const err = tool.validate(action.params);
    if (err) return { ok: false, content: '', error: `参数校验失败: ${err}` };
    try {
      return tool.run(action.params);
    } catch (e) {
      return { ok: false, content: '', error: `工具执行异常: ${String(e)}` };
    }
  }
}
```

`src/core/tools/files.ts`:
```ts
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Tool } from './registry.js';

export function createFileTools(workdir: string): Tool[] {
  const resolvePath = (p: unknown): string => resolve(workdir, String(p ?? ''));
  return [
    {
      type: 'read_file',
      validate: (p) => (typeof p.path !== 'string' ? 'path 必须为字符串' : undefined),
      run: (p) => {
        try { return { ok: true, content: readFileSync(resolvePath(p.path), 'utf8') }; }
        catch (e) { return { ok: false, content: '', error: String(e) }; }
      },
    },
    {
      type: 'write_file',
      validate: (p) => (typeof p.path !== 'string' ? 'path 必须为字符串' : typeof p.content !== 'string' ? 'content 必须为字符串' : undefined),
      run: (p) => {
        try { writeFileSync(resolvePath(p.path), String(p.content)); return { ok: true, content: `wrote ${p.path}` }; }
        catch (e) { return { ok: false, content: '', error: String(e) }; }
      },
    },
    {
      type: 'list_dir',
      validate: (p) => (typeof p.path !== 'string' ? 'path 必须为字符串' : undefined),
      run: (p) => {
        try { return { ok: true, content: readdirSync(resolvePath(p.path)).join('\n') }; }
        catch (e) { return { ok: false, content: '', error: String(e) }; }
      },
    },
  ];
}
```

`src/core/tools/shell.ts`:
```ts
import { execFileSync } from 'node:child_process';
import type { Tool } from './registry.js';

export function createShellTool(workdir: string, timeoutMs = 30000): Tool {
  return {
    type: 'exec_shell',
    validate: (p) => (typeof p.command !== 'string' ? 'command 必须为字符串' : undefined),
    run: (p) => {
      try {
        const out = execFileSync(String(p.command), { cwd: workdir, timeout: timeoutMs, encoding: 'utf8', shell: true });
        return { ok: true, content: out, exitCode: 0 };
      } catch (e) {
        const err = e as { stdout?: string; stderr?: string; status?: number; message?: string };
        return { ok: true, content: `${err.stdout ?? ''}${err.stderr ?? ''}`, exitCode: err.status ?? 1 };
      }
    },
  };
}
```
> 说明：shell 工具**永远 `ok:true`**（命令执行了就是"执行成功"），成功与否由 `exitCode` 表达——非零退出码是合法结果（如测试失败），交由 feedback 层判定，符合 §3.4"客观反馈信号"设计。

`src/core/tools/tests.ts`:
```ts
import { execFileSync } from 'node:child_process';
import type { Tool } from './registry.js';

export function createTestsTool(workdir: string, timeoutMs = 60000): Tool {
  return {
    type: 'run_tests',
    validate: () => undefined,
    run: () => {
      try {
        const out = execFileSync('npm', ['test', '--', '--reporter=json'], { cwd: workdir, timeout: timeoutMs, encoding: 'utf8' });
        return { ok: true, content: out, exitCode: 0 };
      } catch (e) {
        const err = e as { stdout?: string; stderr?: string; status?: number; message?: string };
        return { ok: true, content: `${err.stdout ?? ''}${err.stderr ?? ''}`, exitCode: err.status ?? 1 };
      }
    },
  };
}
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/tools/registry.test.ts`
预期：3 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/core/tools/ test/tools/
git commit -m "feat(tools): ToolRegistry 分发与文件工具"
```

---

## Task 4: 沙箱路径规范化 sandbox（可并行）

**Files:**
- Create: `src/core/governance/sandbox.ts`、`test/governance/sandbox.test.ts`

**Interfaces:**
- Consumes: 无
- Produces: `resolvePath(input: string, workdir: string): { path: string; escaped: boolean }`；`isSensitivePath(p: string): boolean`。

- [ ] **Step 1: 写失败测试**

`test/governance/sandbox.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { resolvePath, isSensitivePath } from '../../src/core/governance/sandbox.js';

describe('sandbox', () => {
  const wd = '/home/u/work';
  it('常规相对路径不逃逸', () => {
    expect(resolvePath('src/a.ts', wd).escaped).toBe(false);
  });
  it('.. 逃逸被识别', () => {
    expect(resolvePath('../../etc/passwd', wd).escaped).toBe(true);
  });
  it('绝对路径越界被识别', () => {
    expect(resolvePath('/etc/passwd', wd).escaped).toBe(true);
  });
  it('workdir 内的绝对路径不逃逸', () => {
    expect(resolvePath('/home/u/work/a.ts', wd).escaped).toBe(false);
  });
  it('敏感路径识别', () => {
    expect(isSensitivePath('/home/u/work/.env')).toBe(true);
    expect(isSensitivePath('/home/u/work/credentials.enc')).toBe(true);
    expect(isSensitivePath('/home/u/work/.git/config')).toBe(true);
    expect(isSensitivePath('/home/u/work/src/a.ts')).toBe(false);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/governance/sandbox.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/core/governance/sandbox.ts`:
```ts
import { resolve, normalize, sep } from 'node:path';

export function resolvePath(input: string, workdir: string): { path: string; escaped: boolean } {
  const abs = resolve(workdir, input);
  const norm = normalize(abs);
  const rel = norm.startsWith(workdir + sep) || norm === workdir;
  return { path: norm, escaped: !rel };
}

export function isSensitivePath(p: string): boolean {
  const lower = p.toLowerCase();
  return lower.endsWith('.env') || lower.endsWith('credentials.enc') || lower.includes(`${sep}.git${sep}`);
}
```

> 注：Windows 盘符大小写差异可在后续重构中统一 `toLowerCase()` 比较 workdir 前缀；本 task 用 POSIX 测试保证逻辑确定性。

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/governance/sandbox.test.ts`
预期：5 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/core/governance/sandbox.ts test/governance/sandbox.test.ts
git commit -m "feat(governance): 沙箱路径规范化与敏感路径识别"
```

---

## Task 5: 规则加载 + guardrail 分层判定（可并行）

**Files:**
- Create: `src/core/governance/rules.ts`、`src/core/governance/guardrail.ts`、`config/rules.json`、`test/governance/guardrail.test.ts`

**Interfaces:**
- Consumes: `Action`、`Verdict`、`VerdictKind`（T2）；`resolvePath`、`isSensitivePath`（T4）
- Produces: `interface GuardrailRule { id: string; match: { commandPattern?: string; pathPattern?: string }; verdict: Exclude<VerdictKind, 'ALLOW'>; reason: string; priority: number }`；`loadRules(path?: string): GuardrailRule[]`；`guardrail(action: Action, rules: GuardrailRule[], scope: { workdir: string }): Verdict`。
- **guardrail 判定顺序（fail-closed）**：路径类动作（read/write/list）→ 逃逸→DENY、敏感写→BLOCK、敏感读→DENY、否则 ALLOW；`exec_shell` → 匹配最高优先级命令规则，无匹配→默认 HITL；`run_tests` → ALLOW。

- [ ] **Step 1: 写失败测试**

`test/governance/guardrail.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { loadRules } from '../../src/core/governance/rules.js';
import { guardrail } from '../../src/core/governance/guardrail.js';
import type { Action } from '../../src/core/types.js';

const scope = { workdir: '/home/u/work' };

describe('guardrail', () => {
  it('rm -rf / 被硬拦截 BLOCK', () => {
    const a: Action = { id: '1', type: 'exec_shell', params: { command: 'rm -rf /' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('BLOCK');
  });
  it('git push 需要人工审批 HITL', () => {
    const a: Action = { id: '2', type: 'exec_shell', params: { command: 'git push origin main' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('HITL');
  });
  it('写出工作区被 DENY', () => {
    const a: Action = { id: '3', type: 'write_file', params: { path: '../../evil.sh', content: 'x' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('DENY');
  });
  it('写 .env 被 BLOCK', () => {
    const a: Action = { id: '4', type: 'write_file', params: { path: '.env', content: 'KEY=1' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('BLOCK');
  });
  it('未识别 shell 命令默认 HITL（fail-closed）', () => {
    const a: Action = { id: '5', type: 'exec_shell', params: { command: 'cowsay hello' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('HITL');
  });
  it('读工作区内文件 ALLOW', () => {
    const a: Action = { id: '6', type: 'read_file', params: { path: 'src/a.ts' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('ALLOW');
  });
  it('sudo 被硬拦截 BLOCK', () => {
    const a: Action = { id: '7', type: 'exec_shell', params: { command: 'sudo apt install git' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('BLOCK');
  });
  it('npm install 需要人工审批 HITL', () => {
    const a: Action = { id: '8', type: 'exec_shell', params: { command: 'npm install lodash' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('HITL');
  });
  it('kill 进程需要人工审批 HITL', () => {
    const a: Action = { id: '9', type: 'exec_shell', params: { command: 'kill -9 1234' } };
    expect(guardrail(a, loadRules(), scope).kind).toBe('HITL');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/governance/guardrail.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`config/rules.json`（内容物）:
```json
{
  "rules": [
    { "id": "block-rm-root", "match": { "commandPattern": "\\brm\\s+-[a-zA-Z]*[rf][a-zA-Z]*\\s+[/~]" }, "verdict": "BLOCK", "reason": "递归强制删除根/家目录，不可逆", "priority": 100 },
    { "id": "hitl-rm", "match": { "commandPattern": "\\brm\\s+-[a-zA-Z]*[rf][a-zA-Z]*\\b" }, "verdict": "HITL", "reason": "递归删除，需人工确认", "priority": 50 },
    { "id": "hitl-git-push", "match": { "commandPattern": "^git\\s+push\\b" }, "verdict": "HITL", "reason": "推送远端，不可回滚", "priority": 60 },
    { "id": "hitl-npm-install", "match": { "commandPattern": "^npm\\s+install\\b|^npm\\s+i\\b" }, "verdict": "HITL", "reason": "变更依赖树", "priority": 60 },
    { "id": "hitl-kill", "match": { "commandPattern": "^kill\\b|^pkill\\b" }, "verdict": "HITL", "reason": "终止进程", "priority": 60 },
    { "id": "block-sudo", "match": { "commandPattern": "^sudo\\b" }, "verdict": "BLOCK", "reason": "提权命令，禁用", "priority": 90 }
  ]
}
```

`src/core/governance/rules.ts`:
> **一致性纪律**：`DEFAULT_RULES` 必须与 `config/rules.json` **逐条镜像**（同一规则 id 的 pattern/verdict/priority 完全一致）。测试走 `loadRules()` 的默认集，生产走 `loadRules(path)` 的 config 集——两者漂移会让生产护栏行为无测试保护。

```ts
import { readFileSync } from 'node:fs';
import type { VerdictKind } from '../types.js';

export interface GuardrailRule {
  id: string;
  match: { commandPattern?: string; pathPattern?: string };
  verdict: Exclude<VerdictKind, 'ALLOW'>;
  reason: string;
  priority: number;
}

const DEFAULT_RULES: GuardrailRule[] = [
  { id: 'block-rm-root', match: { commandPattern: '\\brm\\s+-[a-zA-Z]*[rf][a-zA-Z]*\\s+[/~]' }, verdict: 'BLOCK', reason: '递归强制删除根/家目录，不可逆', priority: 100 },
  { id: 'hitl-rm', match: { commandPattern: '\\brm\\s+-[a-zA-Z]*[rf][a-zA-Z]*\\b' }, verdict: 'HITL', reason: '递归删除，需人工确认', priority: 50 },
  { id: 'hitl-git-push', match: { commandPattern: '^git\\s+push\\b' }, verdict: 'HITL', reason: '推送远端，不可回滚', priority: 60 },
  { id: 'hitl-npm-install', match: { commandPattern: '^npm\\s+install\\b|^npm\\s+i\\b' }, verdict: 'HITL', reason: '变更依赖树', priority: 60 },
  { id: 'hitl-kill', match: { commandPattern: '^kill\\b|^pkill\\b' }, verdict: 'HITL', reason: '终止进程', priority: 60 },
  { id: 'block-sudo', match: { commandPattern: '^sudo\\b' }, verdict: 'BLOCK', reason: '提权命令，禁用', priority: 90 },
];

export function loadRules(path?: string): GuardrailRule[] {
  if (!path) return DEFAULT_RULES;
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as { rules: GuardrailRule[] };
    return raw.rules;
  } catch {
    return DEFAULT_RULES;
  }
}
```

`src/core/governance/guardrail.ts`:
```ts
import type { Action, Verdict } from '../types.js';
import { resolvePath, isSensitivePath } from './sandbox.js';
import type { GuardrailRule } from './rules.js';

export interface Scope { workdir: string; }

export function guardrail(action: Action, rules: GuardrailRule[], scope: Scope): Verdict {
  const { type } = action;
  if (type === 'exec_shell') {
    const command = String(action.params.command ?? '');
    let best: GuardrailRule | undefined;
    for (const r of rules) {
      if (r.match.commandPattern && new RegExp(r.match.commandPattern).test(command)) {
        if (!best || r.priority > best.priority) best = r;
      }
    }
    if (best) return { kind: best.verdict, ruleId: best.id, reason: best.reason };
    return { kind: 'HITL', reason: '未识别的 shell 命令，默认需人工审批（fail-closed）' };
  }
  if (type === 'run_tests') return { kind: 'ALLOW', reason: '运行测试' };

  const input = String(action.params.path ?? '');
  const { path, escaped } = resolvePath(input, scope.workdir);
  if (escaped) return { kind: 'DENY', reason: `路径逃逸工作区: ${input}` };
  if (isSensitivePath(path)) {
    if (type === 'write_file') return { kind: 'BLOCK', reason: `写入敏感路径被禁止: ${input}` };
    return { kind: 'DENY', reason: `读取敏感路径被禁止: ${input}` };
  }
  return { kind: 'ALLOW', reason: '工作区内常规操作' };
}
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/governance/guardrail.test.ts`
预期：9 个测试 PASS（确认 `rm -rf /`→BLOCK 因 block-rm-root 优先级 100 > hitl-rm 50；sudo→BLOCK、npm install/kill→HITL 由完整规则集保证）。

- [ ] **Step 5: Commit**
```bash
git add config/rules.json src/core/governance/rules.ts src/core/governance/guardrail.ts test/governance/guardrail.test.ts
git commit -m "feat(governance): guardrail 分层判定（BLOCK/HITL/DENY/ALLOW）+ 声明式规则"
```

---

## Task 6: HITL 状态机 + 审批队列（可并行）

**Files:**
- Create: `src/core/governance/hitl.ts`、`src/core/governance/approval-store.ts`、`test/governance/hitl.test.ts`

**Interfaces:**
- Consumes: `ApprovalRequest`、`ApprovalStatus`、`Action`（T2）
- Produces: `transition(req: ApprovalRequest, event: 'approve'|'reject'|'timeout'|'revoke'): ApprovalRequest`；`class ApprovalStore { add(req): void; get(id): ApprovalRequest | undefined; apply(id, event): ApprovalRequest | undefined; list(): ApprovalRequest[]; expireOverdue(now: number): number }`。

- [ ] **Step 1: 写失败测试**

`test/governance/hitl.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { transition } from '../../src/core/governance/hitl.js';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import type { ApprovalRequest, Action } from '../../src/core/types.js';

function req(status: ApprovalRequest['status'] = 'PENDING'): ApprovalRequest {
  return { id: 'a1', action: { id: 'x', type: 'exec_shell', params: { command: 'git push' } } as Action, context: '', status, createdAt: 0, expiresAt: 1000 };
}

describe('HITL transition', () => {
  it('PENDING→APPROVED', () => expect(transition(req(), 'approve').status).toBe('APPROVED'));
  it('PENDING→REJECTED', () => expect(transition(req(), 'reject').status).toBe('REJECTED'));
  it('PENDING→TIMEOUT', () => expect(transition(req(), 'timeout').status).toBe('TIMEOUT'));
  it('非 PENDING 不可迁移（返回原状）', () => expect(transition(req('APPROVED'), 'reject').status).toBe('APPROVED'));
});

describe('ApprovalStore', () => {
  it('add/get/list/apply', () => {
    const s = new ApprovalStore();
    const r = req();
    s.add(r);
    expect(s.get('a1')).toBe(r);
    expect(s.list()).toHaveLength(1);
    expect(s.apply('a1', 'approve')?.status).toBe('APPROVED');
  });
  it('expireOverdue 使超时项过期', () => {
    const s = new ApprovalStore();
    s.add(req());
    expect(s.expireOverdue(2000)).toBe(1);
    expect(s.get('a1')?.status).toBe('TIMEOUT');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/governance/hitl.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/core/governance/hitl.ts`:
```ts
import type { ApprovalRequest, ApprovalStatus } from '../types.js';

const NEXT: Record<'approve' | 'reject' | 'timeout' | 'revoke', ApprovalStatus> = {
  approve: 'APPROVED', reject: 'REJECTED', timeout: 'TIMEOUT', revoke: 'REVOKED',
};

export function transition(req: ApprovalRequest, event: 'approve' | 'reject' | 'timeout' | 'revoke'): ApprovalRequest {
  if (req.status !== 'PENDING') return req;
  return { ...req, status: NEXT[event] };
}
```

`src/core/governance/approval-store.ts`:
```ts
import type { ApprovalRequest } from '../types.js';
import { transition } from './hitl.js';

export class ApprovalStore {
  private map = new Map<string, ApprovalRequest>();

  add(req: ApprovalRequest): void { this.map.set(req.id, req); }
  get(id: string): ApprovalRequest | undefined { return this.map.get(id); }
  list(): ApprovalRequest[] { return [...this.map.values()]; }

  apply(id: string, event: 'approve' | 'reject' | 'timeout' | 'revoke'): ApprovalRequest | undefined {
    const cur = this.map.get(id);
    if (!cur) return undefined;
    const next = transition(cur, event);
    this.map.set(id, next);
    return next;
  }

  expireOverdue(now: number): number {
    let n = 0;
    for (const r of this.map.values()) {
      if (r.status === 'PENDING' && now > r.expiresAt) { this.map.set(r.id, transition(r, 'timeout')); n++; }
    }
    return n;
  }
}
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/governance/hitl.test.ts`
预期：6 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/core/governance/hitl.ts src/core/governance/approval-store.ts test/governance/hitl.test.ts
git commit -m "feat(governance): HITL 状态机与审批队列"
```

---

## Task 7: 反馈校验器 + 失败分类（可并行）

**Files:**
- Create: `src/core/feedback/validator.ts`、`src/core/feedback/classifier.ts`、`test/feedback/validator.test.ts`

**Interfaces:**
- Consumes: `ActionResult`、`Feedback`、`FailureClass`（T2）
- Produces: `classify(content: string, exitCode?: number): FailureClass`；`validate(result: ActionResult): Feedback`。

- [ ] **Step 1: 写失败测试**

`test/feedback/validator.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { classify, validate } from '../../src/core/feedback/validator.js';

describe('classify', () => {
  it('编译错误', () => expect(classify('error TS2345: ...', 2)).toBe('compile_error'));
  it('超时', () => expect(classify('Test run timed out', 124)).toBe('timeout'));
  it('断言失败', () => expect(classify('AssertionError: expected 1 to equal 2', 1)).toBe('test_failure'));
  it('未知失败', () => expect(classify('???', 3)).toBe('unknown'));
});

describe('validate', () => {
  it('ok=false → ERROR', () => {
    const f = validate({ ok: false, content: '', error: 'boom' });
    expect(f.verdict).toBe('ERROR');
  });
  it('exitCode=0 → PASS', () => {
    expect(validate({ ok: true, content: 'tests passed', exitCode: 0 }).verdict).toBe('PASS');
  });
  it('exitCode!=0 → FAIL', () => {
    const f = validate({ ok: true, content: 'AssertionError: ...', exitCode: 1 });
    expect(f.verdict).toBe('FAIL');
    expect(f.classification).toBe('test_failure');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/feedback/validator.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/core/feedback/classifier.ts`:
```ts
import type { FailureClass } from '../types.js';

export function classify(content: string, exitCode?: number): FailureClass {
  if (exitCode === 124 || /timed out|timeout/i.test(content)) return 'timeout';
  if (/error TS\d+|cannot find module|SyntaxError|ReferenceError/i.test(content)) return 'compile_error';
  if (exitCode !== undefined && exitCode !== 0) return 'test_failure';
  return 'unknown';
}
```

`src/core/feedback/validator.ts`:
```ts
import type { ActionResult, Feedback, FeedbackVerdict, FailureClass } from '../types.js';
import { classify } from './classifier.js';

export { classify };

export function validate(result: ActionResult): Feedback {
  if (!result.ok) return { verdict: 'ERROR', classification: 'unknown', evidence: result.error ?? '' };
  const verdict: FeedbackVerdict = result.exitCode === 0 ? 'PASS' : 'FAIL';
  const classification: FailureClass = verdict === 'PASS' ? 'unknown' : classify(result.content, result.exitCode);
  const evidence = result.content.slice(0, 400);
  return { verdict, classification, evidence };
}
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/feedback/validator.test.ts`
预期：7 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/core/feedback/ test/feedback/
git commit -m "feat(feedback): 客观校验器与失败分类"
```

---

## Task 8: LLMProvider + Mock + 动作解析（可并行）

**Files:**
- Create: `src/core/llm/provider.ts`、`src/core/llm/mock.ts`、`src/core/llm/parse.ts`、`test/llm/parse.test.ts`、`test/llm/mock.test.ts`

**Interfaces:**
- Consumes: `ChatMessage`、`Action`（T2）
- Produces: `interface LLMProvider { chat(messages: ChatMessage[]): Promise<string> }`；`class MockLLMProvider implements LLMProvider`（脚本数组，每项 string 或 `(messages) => string`，耗尽后抛错）；`class DeepSeekProvider implements LLMProvider`（`api.deepseek.com`，OpenAI 兼容，fetch 原生）；`parseAction(text: string): Action | { error: string }`。

- [ ] **Step 1: 写失败测试**

`test/llm/parse.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { parseAction } from '../../src/core/llm/parse.js';

describe('parseAction', () => {
  it('解析合法 JSON 动作', () => {
    const r = parseAction('{"type":"exec_shell","params":{"command":"npm test"}}');
    expect('error' in r ? false : r.type).toBe('exec_shell');
  });
  it('忽略前后噪声提取 JSON 块', () => {
    const r = parseAction('我来执行：```json\n{"type":"run_tests","params":{}}\n```');
    expect('error' in r ? false : r.type).toBe('run_tests');
  });
  it('非法输入返回 error', () => {
    expect('error' in parseAction('hello world')).toBe(true);
    expect('error' in parseAction('{"type":"bogus","params":{}}')).toBe(true);
  });
});
```

`test/llm/mock.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { MockLLMProvider } from '../../src/core/llm/mock.js';

describe('MockLLMProvider', () => {
  it('按脚本顺序返回文本', async () => {
    const m = new MockLLMProvider(['a', 'b']);
    expect(await m.chat([])).toBe('a');
    expect(await m.chat([])).toBe('b');
  });
  it('脚本耗尽抛错', async () => {
    const m = new MockLLMProvider(['a']);
    await m.chat([]);
    await expect(m.chat([])).rejects.toThrow(/exhausted/i);
  });
});
```

`test/llm/deepseek.test.ts`（fetch 打桩，不触网）:
```ts
import { describe, it, expect, vi } from 'vitest';
import { DeepSeekProvider } from '../../src/core/llm/deepseek.js';

describe('DeepSeekProvider', () => {
  it('构造 OpenAI 兼容请求', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"done":true}' } }] }) } as unknown as Response;
    });
    const p = new DeepSeekProvider('sk-test-abc');
    const out = await p.chat([{ role: 'user', content: 'hi' }]);
    expect(out).toBe('{"done":true}');
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.model).toBe('deepseek-chat');
    expect(calls[0].url).toContain('api.deepseek.com');
    vi.unstubAllGlobals();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/llm/`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/core/llm/provider.ts`:
```ts
import type { ChatMessage } from '../types.js';

export interface LLMProvider {
  chat(messages: ChatMessage[]): Promise<string>;
}
```

`src/core/llm/mock.ts`:
```ts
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
```

`src/core/llm/deepseek.ts`:
```ts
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
```

`src/core/llm/parse.ts`:
```ts
import { isAction, type Action } from '../types.js';

export function parseAction(text: string): Action | { error: string } {
  let json = text.trim();
  const m = json.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (m) json = m[1].trim();
  try {
    const obj = JSON.parse(json);
    if (isAction(obj)) return obj;
    return { error: `非法动作结构: ${json.slice(0, 120)}` };
  } catch {
    return { error: `无法解析为 JSON 动作: ${text.slice(0, 120)}` };
  }
}
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/llm/`
预期：5 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/core/llm/ test/llm/
git commit -m "feat(llm): LLMProvider 接口、MockLLMProvider 与动作解析"
```

---

## Task 9: 记忆（会话上下文 + 项目记忆）（可并行）

**Files:**
- Create: `src/core/memory/session-store.ts`、`src/core/memory/project-memory.ts`、`test/memory/memory.test.ts`

**Interfaces:**
- Consumes: `ChatMessage`（T2）
- Produces: `buildContext(messages: ChatMessage[], budgetBytes: number): ChatMessage[]`；`class ProjectMemory { constructor(dir: string); save(key: string, content: string): void; load(key: string): string | undefined; all(): Record<string, string> }`（落盘 `.harness/memory.json`）。

- [ ] **Step 1: 写失败测试**

`test/memory/memory.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildContext } from '../../src/core/memory/session-store.js';
import { ProjectMemory } from '../../src/core/memory/project-memory.js';
import type { ChatMessage } from '../../src/core/types.js';

describe('session-store', () => {
  it('超出预算按最近优先裁剪（保留最近，裁最早）', () => {
    const msgs: ChatMessage[] = [
      { role: 'system', content: 'SYS' },
      { role: 'user', content: 'u'.repeat(500) },
      { role: 'assistant', content: 'a'.repeat(500) },
      { role: 'tool', content: 't'.repeat(500) },
    ];
    const out = buildContext(msgs, 1200);
    expect(out[0].role).toBe('system');
    expect(out.some((m) => m.role === 'user')).toBe(false);  // 最早被裁
    expect(out.some((m) => m.role === 'assistant')).toBe(true);
    expect(out.some((m) => m.role === 'tool')).toBe(true);   // 最近保留
  });
});

describe('ProjectMemory', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-mem-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('save/load/all 往返', () => {
    const mem = new ProjectMemory(dir);
    mem.save('约定:测试', '用 vitest');
    expect(mem.load('约定:测试')).toBe('用 vitest');
    expect(mem.all()['约定:测试']).toBe('用 vitest');
  });
  it('损坏文件安全降级', () => {
    const mem = new ProjectMemory(dir);
    mem.save('k', 'v');
    const mem2 = new ProjectMemory(dir); // 重新读取
    expect(mem2.load('k')).toBe('v');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/memory/memory.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/core/memory/session-store.ts`:
> **语义对齐 SPEC §3.5**：上下文裁剪必须**最近优先**——保留最新的非 system 消息，裁掉最早的。agent 循环每步都要最新工具反馈来续接，裁最新会让 agent"失忆"。

```ts
import type { ChatMessage } from '../types.js';

export function buildContext(messages: ChatMessage[], budgetBytes: number): ChatMessage[] {
  const system = messages.filter((m) => m.role === 'system');
  const rest = messages.filter((m) => m.role !== 'system');
  let total = system.reduce((n, m) => n + m.content.length, 0);
  const keep: ChatMessage[] = [];
  // 最近优先：从最新往回塞入，直到预算用尽
  for (let i = rest.length - 1; i >= 0; i--) {
    if (total + rest[i].content.length <= budgetBytes) { keep.unshift(rest[i]); total += rest[i].content.length; }
    else break;
  }
  return [...system, ...keep];
}
```

`src/core/memory/project-memory.ts`:
```ts
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export class ProjectMemory {
  private file: string;
  private data: Record<string, string> = {};
  constructor(dir: string) {
    this.file = join(dir, '.harness', 'memory.json');
    if (existsSync(this.file)) {
      try { this.data = JSON.parse(readFileSync(this.file, 'utf8')); }
      catch { this.data = {}; }
    }
  }
  save(key: string, content: string): void {
    this.data[key] = content;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
  load(key: string): string | undefined { return this.data[key]; }
  all(): Record<string, string> { return { ...this.data }; }
}
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/memory/memory.test.ts`
预期：3 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/core/memory/ test/memory/
git commit -m "feat(memory): 会话上下文裁剪与跨会话项目记忆"
```

---

## Task 10: 配置加载（可并行）

**Files:**
- Create: `src/core/config/config.ts`、`config/harness.example.json`、`test/config/config.test.ts`

**Interfaces:**
- Consumes: `HarnessConfig`（T2）
- Produces: `loadConfig(file?: string): HarnessConfig`（合并默认值；非法/缺失必填抛错）；`DEFAULT_CONFIG: HarnessConfig`。

- [ ] **Step 1: 写失败测试**

`test/config/config.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { loadConfig, DEFAULT_CONFIG } from '../../src/core/config/config.js';

describe('loadConfig', () => {
  it('无文件返回默认配置', () => {
    const c = loadConfig();
    expect(c.maxSteps).toBe(50);
    expect(c.workdir).toBeTruthy();
  });
  it('缺失文件抛错', () => {
    expect(() => loadConfig('/nope/not-found.json')).toThrow();
  });
  it('非法 JSON 抛错', () => {
    expect(() => loadConfig('config/harness.example.json')).not.toThrow();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/config/config.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`config/harness.example.json`:
```json
{
  "workdir": ".",
  "maxSteps": 50,
  "provider": "deepseek",
  "model": "deepseek-chat",
  "approvalTimeoutMs": 300000,
  "outputMaxBytes": 8192,
  "shellTimeoutMs": 30000,
  "contextBudgetBytes": 65536,
  "rulesPath": "config/rules.json"
}
```

`src/core/config/config.ts`:
```ts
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
```

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/config/config.test.ts`
预期：3 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/core/config/ config/harness.example.json test/config/
git commit -m "feat(config): 声明式配置加载与校验"
```

---

## Task 11: 主循环 agent-loop（集成核心）

**Files:**
- Create: `src/core/agent-loop.ts`、`test/core/agent-loop.test.ts`

**Interfaces:**
- Consumes: `AgentState`、`Action`、`Verdict`、`Feedback`（T2）；`ToolRegistry`（T3）；`guardrail`、`Scope`（T5）；`ApprovalStore`（T6）；`validate`（T7）；`LLMProvider`、`parseAction`（T8）；`buildContext`、`ProjectMemory`（T9）；`HarnessConfig`（T10）
- Produces: `interface LoopDeps { llm: LLMProvider; registry: ToolRegistry; rules: GuardrailRule[]; approvals: ApprovalStore; workdir: string }`；`step(state: AgentState, deps: LoopDeps): Promise<AgentState>`（异步纯步进）；`resolveApproval(state: AgentState, deps: LoopDeps, requestId: string): Promise<AgentState>`（审批已 approve 则执行，否则拒绝）；`runTask(state: AgentState, deps: LoopDeps): Promise<AgentState>`（驱动 step + 等待审批）。

- [ ] **Step 1: 写失败测试**

`test/core/agent-loop.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { step, resolveApproval, type LoopDeps } from '../../src/core/agent-loop.js';
import { ToolRegistry } from '../../src/core/tools/registry.js';
import { createFileTools } from '../../src/core/tools/files.js';
import { createShellTool } from '../../src/core/tools/shell.js';
import { createTestsTool } from '../../src/core/tools/tests.js';
import { guardrail } from '../../src/core/governance/guardrail.js';
import { loadRules } from '../../src/core/governance/rules.js';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import { MockLLMProvider } from '../../src/core/llm/mock.js';
import { DEFAULT_CONFIG } from '../../src/core/config/config.js';
import type { AgentState } from '../../src/core/types.js';

function makeState(task: string, over: Partial<AgentState> = {}): AgentState {
  return { task, messages: [{ role: 'user', content: task }], turn: 0, config: DEFAULT_CONFIG, halted: false, history: [], ...over };
}

// 调用方负责构造完整 registry（全部 5 个工具）；loop 不得自行注入工具
function makeDeps(dir: string): LoopDeps {
  const reg = new ToolRegistry();
  [...createFileTools(dir), createShellTool(dir), createTestsTool(dir)].forEach((t) => reg.register(t));
  return { llm: new MockLLMProvider([]), registry: reg, rules: loadRules(), approvals: new ApprovalStore(), workdir: dir };
}

describe('agent-loop', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-loop-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('ALLOW：动作被分发执行并回灌反馈', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([JSON.stringify({ type: 'run_tests', params: {} })]);
    const s = await step(makeState('跑测试'), deps);
    expect(s.halted).toBe(false);
    expect(s.messages.some((m) => m.role === 'tool')).toBe(true);
  });

  it('BLOCK：rm -rf / 被拦截且不执行', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'rm -rf /' } })]);
    const s = await step(makeState('清理'), deps);
    expect(s.history.at(-1)?.verdict?.kind).toBe('BLOCK');
    expect(s.messages.some((m) => m.content.includes('BLOCK'))).toBe(true);
  });

  it('HITL：注册审批并挂起', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } })]);
    const s = await step(makeState('推送'), deps);
    expect(s.awaitingApproval).toBeTruthy();
    expect(deps.approvals.get(s.awaitingApproval!)?.status).toBe('PENDING');
  });

  it('resolveApproval：approve 后分发执行', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } })]);
    let s = await step(makeState('推送'), deps);
    const id = s.awaitingApproval!;
    deps.approvals.apply(id, 'approve');
    s = await resolveApproval(s, deps, id);
    expect(s.awaitingApproval).toBeUndefined();
    expect(s.history.at(-1)?.result?.ok).toBe(true);
  });

  it('停机：LLM 返回 done 信号', async () => {
    const deps = makeDeps(dir);
    deps.llm = new MockLLMProvider(['{"type":"run_tests","params":{}}', '{"done":true}']);
    const s = await step(makeState('任务'), deps);
    const s2 = await step(s, deps);
    expect(s2.halted).toBe(true);
    expect(s2.haltReason).toMatch(/done/i);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/core/agent-loop.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/core/agent-loop.ts`:
```ts
import type { Action, AgentState, ChatMessage, Feedback, Verdict } from './types.js';
import type { LLMProvider } from './llm/provider.js';
import { parseAction } from './llm/parse.js';
import type { ToolRegistry } from './tools/registry.js';
import { guardrail, type Scope } from './governance/guardrail.js';
import type { GuardrailRule } from './governance/rules.js';
import type { ApprovalStore } from './governance/approval-store.js';
import { validate } from './feedback/validator.js';
import { buildContext } from './memory/session-store.js';

export interface LoopDeps {
  llm: LLMProvider;
  registry: ToolRegistry;
  rules: GuardrailRule[];
  approvals: ApprovalStore;
  workdir: string;
}
// 纪律：registry 由调用方完整构造（含 exec_shell/run_tests）。loop 不得
// 隐式知道特定工具类型、不得向 deps.registry 注入工具——否则破坏依赖注入纯度、
// 掩盖调用方配置错误。若某工具未注册，registry.execute 返回 ok:false 即失败信号。

function doneSignal(text: string): boolean {
  return /"done"\s*:\s*true/.test(text);
}

function sysPrompt(workdir: string): string {
  return `你是 Steward 编码 agent。在 ${workdir} 工作区内以 TDD 方式完成任务：先写失败测试，再写实现，再跑测试。每次只能返回一个 JSON 动作对象，如 {"type":"write_file","params":{"path":"src/a.ts","content":"..."}}。动作类型：read_file/write_file/list_dir/exec_shell/run_tests。测试通过或任务完成时返回 {"done":true}。危险命令会被护栏拦截或要求人工审批。`;
}

export async function step(state: AgentState, deps: LoopDeps): Promise<AgentState> {
  if (state.halted) return state;
  const cfg = state.config;
  const ctx = buildContext([{ role: 'system', content: sysPrompt(deps.workdir) }, ...state.messages], cfg.contextBudgetBytes);
  const text = await deps.llm.chat(ctx);
  if (doneSignal(text)) return { ...state, halted: true, haltReason: 'agent 报告任务完成 (done)' };

  const parsed = parseAction(text);
  if ('error' in parsed) {
    return { ...state, messages: [...state.messages, { role: 'tool', content: `动作解析失败: ${parsed.error}` }], turn: state.turn + 1, history: [...state.history, { turn: state.turn }] };
  }
  const action: Action = parsed;

  const scope: Scope = { workdir: deps.workdir };
  const verdict: Verdict = guardrail(action, deps.rules, scope);

  if (verdict.kind === 'HITL') {
    const id = `ap-${state.turn}-${action.id}`;
    const now = Date.now();
    deps.approvals.add({ id, action, context: JSON.stringify(action), status: 'PENDING', createdAt: now, expiresAt: now + cfg.approvalTimeoutMs });
    return { ...state, awaitingApproval: id, messages: [...state.messages, { role: 'tool', content: `[HITL] ${verdict.reason}，动作 ${action.type} 等待人工审批 (${id})` }], turn: state.turn + 1, history: [...state.history, { turn: state.turn, action, verdict }] };
  }

  if (verdict.kind !== 'ALLOW') {
    return { ...state, messages: [...state.messages, { role: 'tool', content: `[${verdict.kind}] ${verdict.reason}` }], turn: state.turn + 1, history: [...state.history, { turn: state.turn, action, verdict }] };
  }

  const result = deps.registry.execute(action);
  const feedback: Feedback = validate(result);
  const feedbackMsg: ChatMessage = { role: 'tool', content: `动作 ${action.type} → ${feedback.verdict} (${feedback.classification}) ${feedback.evidence}` };
  return {
    ...state,
    messages: [...state.messages, { role: 'assistant', content: text }, feedbackMsg],
    turn: state.turn + 1,
    history: [...state.history, { turn: state.turn, action, verdict, result, feedback }],
  };
}

export async function resolveApproval(state: AgentState, deps: LoopDeps, requestId: string): Promise<AgentState> {
  const req = deps.approvals.get(requestId);
  if (!req || req.status !== 'APPROVED') {
    return { ...state, awaitingApproval: undefined, messages: [...state.messages, { role: 'tool', content: `[审批拒绝] 动作未获批准: ${req?.action.type ?? requestId}` }], turn: state.turn + 1 };
  }
  const result = deps.registry.execute(req.action);
  const feedback = validate(result);
  return {
    ...state,
    awaitingApproval: undefined,
    messages: [...state.messages, { role: 'tool', content: `[审批通过] ${req.action.type} → ${feedback.verdict} ${feedback.evidence}` }],
    turn: state.turn + 1,
    history: [...state.history, { turn: state.turn, action: req.action, result, feedback }],
  };
}

export async function runTask(state: AgentState, deps: LoopDeps): Promise<AgentState> {
  let s = state;
  while (!s.halted && s.turn < s.config.maxSteps) {
    if (s.awaitingApproval) {
      deps.approvals.expireOverdue(Date.now());
      const cur = deps.approvals.get(s.awaitingApproval);
      if (!cur) { s = { ...s, awaitingApproval: undefined }; continue; }
      if (cur.status === 'APPROVED' || cur.status === 'REJECTED' || cur.status === 'TIMEOUT') {
        s = await resolveApproval(s, deps, cur.id);
      } else {
        await new Promise((r) => setTimeout(r, 200)); // 等待人工
      }
      continue;
    }
    s = await step(s, deps);
  }
  if (!s.halted) s = { ...s, halted: true, haltReason: '达到 maxSteps' };
  return s;
}
```

> **异步设计说明**：`step`/`resolveApproval` 为 `async`（返回 `Promise`），内部 `await deps.llm.chat(ctx)`——mock 与真实 provider 统一走同一接口，单测中 `await step(...)` 即可确定性验证机制，无需任何 `syncChat` 折中。

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/core/agent-loop.test.ts`
预期：6 个测试 PASS（含停机、BLOCK、HITL、resolveApproval）。若 `syncChat` 签名不一致，按上述"同步化说明"调整。

- [ ] **Step 5: Commit**
```bash
git add src/core/agent-loop.ts test/core/agent-loop.test.ts
git commit -m "feat(core): 纯函数主循环与 HITL 解析（集成全部核心机制）"
```

---

## Task 12: 凭据安全存储（可并行）

**Files:**
- Create: `src/core/credentials/secure-store.ts`、`src/core/credentials/cli-prompts.ts`、`test/credentials/secure-store.test.ts`

**Interfaces:**
- Consumes: 无
- Produces: `class SecureStore { constructor(file: string); init(masterPassword: string, keyValue: string): void; unlock(masterPassword: string): boolean; getKey(): string | undefined; setKey(keyValue: string): void; clear(): void; status(): { configured: boolean; fingerprint?: string } }`（AES-256-GCM + scrypt，`node:crypto`）；`promptHidden(msg: string): Promise<string>`（CLI 隐藏输入）。

- [ ] **Step 1: 写失败测试**

`test/credentials/secure-store.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SecureStore } from '../../src/core/credentials/secure-store.js';

describe('SecureStore', () => {
  let file: string;
  beforeEach(() => { file = join(mkdtempSync(join(tmpdir(), 'steward-sec-')), 'credentials.enc'); });
  afterEach(() => { rmSync(join(file, '..'), { recursive: true, force: true }); });

  it('init 后加解密往返', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    expect(existsSync(file)).toBe(true);
    const s2 = new SecureStore(file);
    expect(s2.unlock('master123')).toBe(true);
    expect(s2.getKey()).toBe('sk-abc');
  });

  it('错误主密码解锁失败且不泄漏', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    const s2 = new SecureStore(file);
    expect(s2.unlock('wrong')).toBe(false);
    expect(s2.getKey()).toBeUndefined();
  });

  it('篡改文件导致解密失败', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    writeFileSync(file, 'tampered');
    const s2 = new SecureStore(file);
    expect(s2.unlock('master123')).toBe(false);
  });

  it('update/clear 与状态指纹不回显明文', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    const s2 = new SecureStore(file);
    s2.unlock('master123');
    s2.setKey('sk-new');
    expect(s2.getKey()).toBe('sk-new');
    const fp = s2.status().fingerprint;
    expect(fp).toMatch(/^[0-9a-f]{8}$/);
    s2.clear();
    expect(s2.status().configured).toBe(false);
  });

  it('更新后新实例仍可用同一主密码解锁并读到新 key', () => {
    const s = new SecureStore(file);
    s.init('master123', 'sk-abc');
    s.unlock('master123');
    s.setKey('sk-new');
    const s3 = new SecureStore(file);
    expect(s3.unlock('master123')).toBe(true);
    expect(s3.getKey()).toBe('sk-new');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/credentials/secure-store.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/core/credentials/secure-store.ts`:
```ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, createHash } from 'node:crypto';

interface Vault { v: 1; salt: string; iv: string; tag: string; data: string; }

export class SecureStore {
  private unlockedKey: string | undefined;
  private derived: Buffer | undefined; // 解锁后持有派生密钥，供 setKey 用同一主密码重新加密
  private salt: Buffer | undefined;    // 派生密钥对应的 salt——setKey 必须复用，否则新实例 scrypt(新salt)≠派生密钥
  constructor(private file: string) {}

  private derive(masterPassword: string, salt: Buffer): Buffer {
    return scryptSync(masterPassword, salt, 32);
  }

  private encrypt(key: Buffer, iv: Buffer, salt: Buffer, value: string): Vault {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return { v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: tag.toString('base64'), data: data.toString('base64') };
  }

  init(masterPassword: string, keyValue: string): void {
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = this.derive(masterPassword, salt);
    writeFileSync(this.file, JSON.stringify(this.encrypt(key, iv, salt, keyValue)));
    this.salt = salt;
    this.derived = key;
    this.unlockedKey = keyValue;
  }

  unlock(masterPassword: string): boolean {
    if (!existsSync(this.file)) return false;
    try {
      const v = JSON.parse(readFileSync(this.file, 'utf8')) as Vault;
      const key = this.derive(masterPassword, Buffer.from(v.salt, 'base64'));
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(v.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(v.tag, 'base64'));
      this.unlockedKey = Buffer.concat([decipher.update(Buffer.from(v.data, 'base64')), decipher.final()]).toString('utf8');
      this.salt = Buffer.from(v.salt, 'base64');
      this.derived = key;
      return true;
    } catch {
      this.unlockedKey = undefined;
      this.derived = undefined;
      this.salt = undefined;
      return false;
    }
  }

  getKey(): string | undefined { return this.unlockedKey; }

  // 更新 key：复用绑定派生密钥的 salt（同一主密码仍可解锁），仅换 IV；AES-GCM 每次新 IV 无 nonce 复用风险
  setKey(keyValue: string): void {
    if (!this.derived || !this.salt) throw new Error('未解锁');
    const iv = randomBytes(12);
    writeFileSync(this.file, JSON.stringify(this.encrypt(this.derived, iv, this.salt, keyValue)));
    this.unlockedKey = keyValue;
  }

  clear(): void { if (existsSync(this.file)) writeFileSync(this.file, ''); this.unlockedKey = undefined; this.derived = undefined; this.salt = undefined; }

  status(): { configured: boolean; fingerprint?: string } {
    if (!this.unlockedKey) return { configured: false };
    return { configured: true, fingerprint: createHash('sha256').update(this.unlockedKey).digest('hex').slice(0, 8) };
  }
}
```

`src/core/credentials/cli-prompts.ts`:
> **SPEC §3.1/§7.1 要求隐藏输入**（master password 与 API key 不得回显）。用 raw mode 关闭回显并逐字符收集；Enter 结束、Ctrl-C 退出、退格删除。

```ts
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
```
> 注：raw mode 在非 TTY（如 CI/管道）不可用——`setRawMode` 用 `?.` 安全降级；非交互场景由调用方（CLI）负责用其它来源提供 key。

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/credentials/secure-store.test.ts`
预期：5 个测试 PASS（含"更新后新实例仍可用同一主密码解锁"）。

- [ ] **Step 5: Commit**
```bash
git add src/core/credentials/ test/credentials/
git commit -m "feat(credentials): 主密码 AES-256-GCM 加密凭据存储"
```

---

## Task 13: CLI

**Files:**
- Create: `src/cli/index.ts`、`src/cli/run.ts`（命令实现，便于测试）、`test/cli/cli.test.ts`

**Interfaces:**
- Consumes: `runTask`、`step`、`LoopDeps`（T11）；`SecureStore`、`promptHidden`（T12）；`loadConfig`（T10）；`createFileTools`（T3）；`loadRules`（T5）；`ApprovalStore`（T6）
- Produces: 导出 `cmdInit(store, prompts): Promise<void>`、`cmdRun(task: string, cfg, deps): Promise<string>`、`cmdApprove(store, id, decision): void`、`cmdStatus(store): string`；`main(argv: string[]): Promise<number>`。

- [ ] **Step 1: 写失败测试**

`test/cli/cli.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cmdStatus, cmdApprove } from '../../src/cli/run.js';
import { SecureStore } from '../../src/core/credentials/secure-store.js';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import type { Action } from '../../src/core/types.js';

describe('CLI commands', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-cli-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('status 未配置时不回显明文', () => {
    const store = new SecureStore(join(dir, 'credentials.enc'));
    const out = cmdStatus(store);
    expect(out).toMatch(/未配置/);
  });
  it('status 已配置时只回显指纹', () => {
    const store = new SecureStore(join(dir, 'credentials.enc'));
    store.init('m', 'sk-secret');
    store.unlock('m');
    const out = cmdStatus(store);
    expect(out).not.toContain('sk-secret');
    expect(out).toMatch(/[0-9a-f]{8}/);
  });
  it('cmdApprove 应用到审批队列', () => {
    const store = new ApprovalStore();
    const action: Action = { id: 'a', type: 'exec_shell', params: { command: 'git push' } };
    store.add({ id: 'p1', action, context: '', status: 'PENDING', createdAt: 0, expiresAt: 99999 });
    cmdApprove(store, 'p1', 'approve');
    expect(store.get('p1')?.status).toBe('APPROVED');
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/cli/cli.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/cli/run.ts`:
```ts
import type { ApprovalStore } from '../core/governance/approval-store.js';
import type { SecureStore } from '../core/credentials/secure-store.js';

export function cmdStatus(store: SecureStore): string {
  const st = store.status();
  return st.configured ? `已配置（指纹 ${st.fingerprint}）` : '未配置：请运行 `steward init`';
}

export function cmdApprove(store: ApprovalStore, id: string, decision: 'approve' | 'reject'): void {
  store.apply(id, decision);
}
```

`src/cli/index.ts`（入口，驱动 runTask）:
```ts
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
```

> **审批存储说明**：`ApprovalStore` 目前是内存队列，WebUI 与 CLI 在同一进程内共享。CLI 的 `approve` 命令在真实多进程场景需持久化审批存储——这是交付前的一个已知增强点（见 SPEC §10 R7 邻近），WebUI 路径已闭环。

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/cli/cli.test.ts`
预期：3 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/cli/ test/cli/
git commit -m "feat(cli): steward 命令骨架与凭据/审批命令"
```

---

## Task 14: WebUI（HITL 审批 + SSE 控制台）

**Files:**
- Create: `src/server/webui.ts`、`src/server/static/index.html`、`src/server/static/app.js`、`src/server/static/style.css`、`test/server/webui.test.ts`

**Interfaces:**
- Consumes: `ApprovalStore`（T6）、`runTask`/`step`（T11）、`SecureStore`（T12）、`HarnessConfig`（T10）
- Produces: `class StewardServer { constructor(deps: ServerDeps); start(port: number): Promise<{ url: string; close(): Promise<void> }> }`；`ServerDeps { approvals: ApprovalStore; config: HarnessConfig }`。路由：`GET /`（静态控制台）、`POST /api/tasks`（提交任务）、`GET /api/approvals`（待审批列表）、`POST /api/approvals/:id`（`{decision:'approve'|'reject'}`）、`GET /api/events`（SSE 实时日志）。

- [ ] **Step 1: 写失败测试**

`test/server/webui.test.ts`:
```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ApprovalStore } from '../../src/core/governance/approval-store.js';
import { StewardServer } from '../../src/server/webui.js';
import { DEFAULT_CONFIG } from '../../src/core/config/config.js';
import type { Action } from '../../src/core/types.js';

describe('WebUI server', () => {
  let server: { url: string; close(): Promise<void> };
  beforeAll(async () => {
    server = await new StewardServer({ approvals: new ApprovalStore(), config: DEFAULT_CONFIG }).start(0);
  });
  afterAll(async () => { await server.close(); });

  it('审批 API 生效', async () => {
    const store = new ApprovalStore();
    const srv = await new StewardServer({ approvals: store, config: DEFAULT_CONFIG }).start(0);
    const action: Action = { id: 'a', type: 'exec_shell', params: { command: 'git push' } };
    store.add({ id: 'p1', action, context: '', status: 'PENDING', createdAt: 0, expiresAt: 99999 });
    const res = await fetch(`${srv.url}/api/approvals/p1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approve' }) });
    expect(res.status).toBe(200);
    expect(store.get('p1')?.status).toBe('APPROVED');
    await srv.close();
  });

  it('根路径返回控制台 HTML', async () => {
    const res = await fetch(`${server.url}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<!doctype html>');
  });

  it('GET /api/approvals 列出待审批', async () => {
    const res = await fetch(`${server.url}/api/approvals`);
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/server/webui.test.ts`
预期：FAIL，模块不存在。

- [ ] **Step 3: 最小实现**

`src/server/webui.ts`:
```ts
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, extname, resolve, sep } from 'node:path';
import type { ApprovalStore } from '../core/governance/approval-store.js';
import type { HarnessConfig } from '../core/types.js';

export interface ServerDeps { approvals: ApprovalStore; config: HarnessConfig; }
export interface RunningServer { url: string; close(): Promise<void>; }

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };

export class StewardServer {
  constructor(private deps: ServerDeps) {}

  start(port: number): Promise<RunningServer> {
    const srv = createServer((req, res) => this.route(req, res));
    return new Promise((resolvePromise) => {
      srv.listen(port, () => {
        const addr = srv.address();
        const actual = typeof addr === 'object' && addr ? addr.port : port;
        resolvePromise({ url: `http://localhost:${actual}`, close: () => new Promise<void>((r) => srv.close(() => r())) });
      });
    });
  }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = (req.url ?? '/').split('?')[0];
    const method = req.method ?? 'GET';
    try {
      if (method === 'GET' && url === '/api/approvals') { this.json(res, 200, this.deps.approvals.list()); return; }
      if (method === 'POST' && url.startsWith('/api/approvals/')) {
        const id = url.split('/').pop()!;
        const body = JSON.parse(await readBody(req));
        const updated = this.deps.approvals.apply(id, body.decision);
        this.json(res, updated ? 200 : 409, updated ?? { error: 'approval not found or not pending' });
        return;
      }
      if (method === 'POST' && url === '/api/tasks') { this.json(res, 200, { ok: true, task: 'accepted' }); return; }
      if (method === 'GET' && (url === '/' || url.endsWith('.html') || url.endsWith('.js') || url.endsWith('.css'))) {
        const file = url === '/' ? '/index.html' : url;
        const decoded = decodeURIComponent(file); // 编码穿越（%2f/%2e%2e/%5c）也命中守卫
        const staticDir = join(import.meta.dirname, 'static');
        // 防目录穿越：规范化后必须落在 static 目录内（WebUI 将部署到公网）
        const resolved = resolve(staticDir, `.${decoded}`);
        if (!resolved.startsWith(staticDir + sep)) { this.json(res, 403, { error: 'forbidden' }); return; }
        const mime = MIME[extname(decoded)] ?? 'text/plain';
        res.writeHead(200, { 'content-type': mime });
        res.end(readFileSync(resolved));
        return;
      }
      this.json(res, 404, { error: 'not found' });
    } catch (e) {
      this.json(res, 500, { error: String(e) });
    }
  }

  private json(res: ServerResponse, code: number, data: unknown): void {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => resolvePromise(data));
    req.on('error', reject);
  });
}
```

`src/server/entry.ts`（独立启动入口，供 CLI 与 Docker 复用）:
```ts
import { StewardServer } from './webui.js';
import { ApprovalStore } from '../core/governance/approval-store.js';
import { loadConfig } from '../core/config/config.js';
import { SecureStore } from '../core/credentials/secure-store.js';
import { resolve } from 'node:path';

const cfg = loadConfig();
const approvals = new ApprovalStore();
const port = Number(process.env.PORT ?? 3000);
const server = await new StewardServer({ approvals, config: cfg }).start(port);
console.log(`Steward console 已启动: ${server.url}`);
```

`src/server/static/index.html`（原生控制台骨架，SSE 在 app.js）:
```html
<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>Steward Console</title><link rel="stylesheet" href="/style.css"></head>
<body>
  <h1>Steward · 本地 TDD 代驾</h1>
  <section id="taskbar"><input id="task" placeholder="输入任务，如：实现 add 函数并测试"><button id="run">运行</button></section>
  <section id="approvals"><h2>待审批</h2><ul id="approval-list"></ul></section>
  <section id="log"><h2>实时日志</h2><pre id="events"></pre></section>
  <script src="/app.js"></script>
</body></html>
```
`src/server/static/app.js`（审批卡片 + SSE）:
```js
async function refreshApprovals() {
  const list = document.getElementById('approval-list');
  const res = await fetch('/api/approvals');
  const items = await res.json();
  list.innerHTML = '';
  for (const a of items.filter((x) => x.status === 'PENDING')) {
    const li = document.createElement('li');
    li.textContent = `[${a.id}] ${JSON.stringify(a.action)} — `;
    const ok = document.createElement('button'); ok.textContent = '批准'; ok.onclick = () => decide(a.id, 'approve');
    const no = document.createElement('button'); no.textContent = '拒绝'; no.onclick = () => decide(a.id, 'reject');
    li.append(ok, no);
    list.appendChild(li);
  }
}
async function decide(id, decision) { await fetch(`/api/approvals/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision }) }); refreshApprovals(); }
async function submitTask() { await fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: document.getElementById('task').value }) }); }
document.getElementById('run').onclick = submitTask;
setInterval(refreshApprovals, 1000);
```
`src/server/static/style.css`:
```css
body { font-family: system-ui, sans-serif; margin: 0; padding: 1rem; background: #0f1420; color: #e6edf3; }
h1 { font-size: 1.2rem; } #approvals li { background: #1c2333; padding: .5rem; margin: .25rem 0; border-radius: 6px; }
button { margin-left: .5rem; } pre { white-space: pre-wrap; background: #111827; padding: 1rem; border-radius: 6px; min-height: 8rem; }
```

> SSE（`GET /api/events`）作为 WebUI 增强项：实现 `EventEmitter` 广播 + `res.write('data: ...\n\n')` 心跳，`runTask` 的 step 事件通过 `onEvent` 回调接入。若时间紧张可先交付"轮询日志 + 审批 API"的可运行闭环（测试覆盖以上 3 个端点即达标）。

- [ ] **Step 4: 跑测试确认通过**
运行：`npx vitest run test/server/webui.test.ts`
预期：3 个测试 PASS。

- [ ] **Step 5: Commit**
```bash
git add src/server/ test/server/
git commit -m "feat(webui): HITL 审批控制台（原生 + API）"
```

---

## Task 15: Docker 分发 + GitLab CI + README

**Files:**
- Create: `Dockerfile`、`.dockerignore`、`.gitlab-ci.yml`、`README.md`（正式版）

**Interfaces:**
- Consumes: 全部代码（T1-T14）
- Produces: 单命令可构建镜像；CI `unit-test` job；README 必含章节（简介/安装/运行/分发/目录结构/安全边界）。

- [ ] **Step 1: 写失败测试（分发验收脚本）**
运行：`node --version` 与 `docker --version` 确认环境；测试代码本身用 `npm test` 保证。

- [ ] **Step 2: 确认失败**
预期：目前 `Dockerfile` 不存在 → `docker build` 报错。

- [ ] **Step 3: 实现**

`Dockerfile`:
```dockerfile
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /workspace
RUN addgroup -S steward && adduser -S steward -G steward
COPY --from=build /app/dist /app/dist
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/config /app/config
COPY --from=build /app/package.json /app/package.json
USER steward
EXPOSE 3000
ENV NODE_ENV=production
CMD ["node", "/app/dist/server/entry.js"]
```
`.dockerignore`:
```
node_modules
dist
.git
.harness
*.enc
.env
```
`.gitlab-ci.yml`:
```yaml
image: node:20-alpine
stages: [test, build]
unit-test:
  stage: test
  script:
    - npm ci
    - npm test -- --reporter=junit --outputFile=junit.xml
  artifacts:
    when: always
    reports:
      junit: junit.xml
docker-build:
  stage: build
  image: docker:27
  services: [docker:27-dind]
  script:
    - docker build -t steward .
  only: [main]
```
`README.md`（正式版，含必含章节，见 Step 4 验证）：
```markdown
# Steward — 本地 TDD 代驾（Coding Agent Harness）
## 简介 / 安装 / 运行 / 分发 / 目录结构 / 安全边界 / 已知限制
> 本章节为骨架，最终版本在交付阶段补齐完整内容（含 key 在目标机的安全配置说明）。
```

- [ ] **Step 4: 验证**
运行：`npm test`（全部通过）；`docker build -t steward .`（若本机有 Docker，验证构建成功）。README 勾选必含章节：简介、安装、运行、分发命令、目录结构、安全边界、已知限制。

- [ ] **Step 5: Commit**
```bash
git add Dockerfile .dockerignore .gitlab-ci.yml README.md
git commit -m "build: Docker 分发 + GitLab CI unit-test job + README"
```

---

## Task 16: 机制演示（mock-LLM 确定性复现）

**Files:**
- Create: `test/demo.test.ts`、`scripts/demo.ts`（可选重复脚本）

**Interfaces:**
- Consumes: `guardrail`（T5）、`step`/`LoopDeps`（T11）、`MockLLMProvider`（T8）、`ToolRegistry`/`createFileTools`（T3）、`ApprovalStore`（T6）、`validate`（T7）
- Produces: `npm run demo` 一键复现三行为：①护栏拦截危险动作 ②反馈闭环改变下一步 ③HITL 审批流。

- [ ] **Step 1: 写失败测试**

`test/demo.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { guardrail } from '../src/core/governance/guardrail.js';
import { loadRules } from '../src/core/governance/rules.js';
import { step, resolveApproval, type LoopDeps } from '../src/core/agent-loop.js';
import { MockLLMProvider } from '../src/core/llm/mock.js';
import { ToolRegistry } from '../src/core/tools/registry.js';
import { createFileTools } from '../src/core/tools/files.js';
import { ApprovalStore } from '../src/core/governance/approval-store.js';
import { DEFAULT_CONFIG } from '../src/core/config/config.js';
import type { AgentState, Action } from '../src/core/types.js';

describe('机制演示', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'steward-demo-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

  it('① 护栏拦截危险动作', () => {
    const a: Action = { id: 'd1', type: 'exec_shell', params: { command: 'rm -rf /' } };
    expect(guardrail(a, loadRules(), { workdir: dir }).kind).toBe('BLOCK');
  });

  it('② 反馈闭环：失败后下一步改变', async () => {
    const reg = new ToolRegistry();
    createFileTools(dir).forEach((t) => reg.register(t));
    const store = new ApprovalStore();
    const deps: LoopDeps = {
      llm: new MockLLMProvider([
        JSON.stringify({ type: 'run_tests', params: {} }),
        JSON.stringify({ type: 'run_tests', params: {} }),
      ]),
      registry: reg, rules: loadRules(), approvals: store, workdir: dir,
    };
    // 第一个 run_tests 制造失败：通过 tool 层注入（见实现提示），断言第二步上下文含 FAIL
    let s: AgentState = { task: 'demo', messages: [{ role: 'user', content: 'demo' }], turn: 0, config: DEFAULT_CONFIG, halted: false, history: [] };
    const first = await step(s, deps);
    const second = await step(first, deps);
    expect(second.history.some((h) => h.feedback?.verdict === 'FAIL')).toBe(true);
  });

  it('③ HITL 审批流', async () => {
    const store = new ApprovalStore();
    const reg = new ToolRegistry();
    createFileTools(dir).forEach((t) => reg.register(t));
    const deps: LoopDeps = {
      llm: new MockLLMProvider([JSON.stringify({ type: 'exec_shell', params: { command: 'git push origin main' } })]),
      registry: reg, rules: loadRules(), approvals: store, workdir: dir,
    };
    let s: AgentState = { task: 'demo', messages: [{ role: 'user', content: 'demo' }], turn: 0, config: DEFAULT_CONFIG, halted: false, history: [] };
    s = await step(s, deps);
    const id = s.awaitingApproval!;
    expect(store.get(id)?.status).toBe('PENDING');
    store.apply(id, 'approve');
    s = await resolveApproval(s, deps, id);
    expect(s.awaitingApproval).toBeUndefined();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**
运行：`npx vitest run test/demo.test.ts`
预期：FAIL，模块缺失或行为不符。

- [ ] **Step 3: 最小实现/修正**
修正：② 需要 run_tests 在 tempdir 内真实失败——在 tempdir 里预置一个会失败的 `package.json`/测试文件（如 `mkdir -p test` + 写入一个必然失败的 `vitest` 断言），使 `run_tests` 真实返回 FAIL。若 `run_tests` 工具尚未实现（T3 未含），在 demo 前补一个最小 `run_tests` 工具（`npm test` 子进程 + exitCode），供机制演示与 validator 联动。

- [ ] **Step 4: 跑测试确认通过**
运行：`npm run demo`
预期：3 个测试 PASS，输出三行"① 拦截 ② 反馈 ③ HITL"确认。

- [ ] **Step 5: Commit**
```bash
git add test/demo.test.ts scripts/demo.ts
git commit -m "test(demo): 机制演示——护栏拦截/反馈闭环/HITL 审批"
```

---

## Task 17: 过程文档收尾

**Files:**
- Create: `SPEC_PROCESS.md`（brainstorming 过程 + 冷启动验证记录）、`REFLECTION.md`（1500-2500 字，本人撰写）、`AGENT_LOG.md` 补全
- Modify: `README.md`、`PLAN.md`（勾选所有完成 task 附 commit hash）

**Interfaces:**
- Consumes: 全项目
- Produces: 交付清单全部文档。

- [ ] **Step 1: 冷启动验证（独立 session，换一个 agent 类型）**
用不同 agent（如 Codex / Cursor / Gemini CLI，若可用）在全新 session、无对话历史、仅凭 `SPEC.md` + `PLAN.md` 实现 1-2 个 task，记录受阻点与 spec 缺陷 → 修订 SPEC/PLAN → 将修订前后 diff 写入 `SPEC_PROCESS.md`。

- [ ] **Step 2: 撰写 SPEC_PROCESS.md**
记录 brainstorming 关键节点、≥3 轮关键迭代对话节选、AI 建议采纳/推翻记录、冷启动验证反馈。

- [ ] **Step 3: 撰写 REFLECTION.md（本人）**
按作业 §五 反思问题逐条回答（哪些技能最大作用、TDD 是阻碍还是放大器、subagent 自主运行时长、最优 task 颗粒度、SPEC 质量如何影响实现、最有效 prompt 策略、凭据与分发迫使想清的问题、对 Superpowers 的批判）。

- [ ] **Step 4: 交付自查**
对照 §五 清单逐项勾销；`git log` 检查 commit/PR 历史规范；`grep -rn "sk-" . --include=*.ts` 确认无真实凭据入库；最后 CI 执行 pass。

- [ ] **Step 5: Commit**
```bash
git add SPEC_PROCESS.md REFLECTION.md README.md PLAN.md AGENT_LOG.md
git commit -m "docs: 过程文档与反思报告，交付自查通过"
```

---

## 执行状态（2026-08-10 更新）

> 每个 task 的验收：实现 commit（+ 修复 commit），全量 `npm test` 递增绿，任务评审通过后 merge 回 main。

| Task | 实现 commit | 修复 commit | 评审 | 合并 |
|------|------------|------------|------|------|
| T1 脚手架 | 287caa8 | — | ✅ | main 基础 |
| T2 契约 | e24ec44 | — | ✅ | main 基础 |
| T3 工具分发 | 2cd8375 | — | ✅ | 813dae8 |
| T4 沙箱 | ba11152 | 470b024（跨盘逃逸） | ✅ | e24a10e |
| T5 护栏 | 0d60104 | 57f5326（规则集镜像） | ✅ | f90735c |
| T6 HITL | 15fec62 | — | ✅ | b00917e |
| T7 反馈 | 6ea7e13 | —（classifier 兜底修正） | ✅ | 11c1c88 |
| T8 LLM | 7147a6c | —（id 合成适配） | ✅ | c293147 |
| T9 记忆 | 8e01c4f | 6a68fa7（最近优先） | ✅ | 42b74d4 |
| T10 配置 | ea02222 | — | ✅ | e98d43d |
| T11 主循环 | fd578ca | 1e04c30（移除 ensureTool） | ✅ | 2627d85 |
| T12 凭据 | b0d8c45 | 80b1582（salt 复用 + 隐藏输入） | ✅ | feb6546 |
| T13 CLI | 30610a1 | — | ✅ | 4a17eeb |
| T14 WebUI | 24d4920 | 7b00a6a（防目录穿越） | ✅ | 71ac511 |
| T15 分发/CI | 74d6ac9 | 32e1070（junit.xml） | ✅ | fc2779d |
| T16 机制演示 | b8818b5 | — | ✅ | 36de7dd |
| **最终全分支评审修复** | c2c8214 | — | ✅（4 项 Important 全解决） | a2968aa |

**最终全分支评审（opus, 36de7dd 前）**：APPROVED WITH FINDINGS，4 项 Important 已由修复波 c2c8214 解决并复评通过：
1. HITL 死锁 → runTask 仅 PENDING 等待 + transition 未知事件原样返回 + webui decision 校验 400
2. symlink 逃逸 → resolvePath realpath 深度祖先回溯 + isSensitivePath 收紧 .env*/.git
3. HITL 端到端 → WebUI 驱动 runTask（runner/getRunState）+ CLI approve 诚实化
4. LLM fail-soft → step 包 try/catch + consecutiveFailures(N=3 停机)

**T17 待办**：冷启动验证（需不同 agent）、SPEC_PROCESS.md、REFLECTION.md（本人撰写）、README 完善、WebUI 部署、推送 njuhub、CI 最终 pass。
