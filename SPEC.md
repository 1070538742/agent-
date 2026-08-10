# SPEC · Steward — 本地 TDD 代驾（Coding Agent Harness）

> **项目类型**：AI4SE 期末项目 · A · Coding Agent Harness
> **文档版本**：v0.1（brainstorming 沉淀稿）
> **日期**：2026-08-10
> **作者**：JingLin Deng（个人项目）
> **配套文档**：`PLAN.md`、`SPEC_PROCESS.md`、`AGENT_LOG.md`、`REFLECTION.md`

---

## 1. 问题陈述

### 1.1 要解决什么问题

当 LLM 能完成大部分编码工作后，工程师的真实价值转向了**治理与验证**：如何让一个自主编码的 agent 既高效、又不失控？现有编码 agent 框架（LangChain 高层编排、AutoGen、CrewAI 等）要么是黑盒，要么把"安全"降级为一句提示词，危险操作是否被执行完全取决于 LLM 是否「碰巧听话」——这不是工程。

Steward 用一个**自研 harness 内核**回答这个问题：把 `Agent = LLM + Harness` 中的 harness 部分（决策封装、工具分发、治理护栏、反馈闭环、记忆、配置）全部用确定性代码实现，让"治理"成为一等公民。任何危险动作都被 `guardrail()` 代码拦截，可逆的高危动作显式暂停、等待人工审批（HITL）。

### 1.2 目标用户

需要 **TDD 纪律**、又愿意把编码执行权交给 AI 的开发者 / 学生 / 小团队。他们信任 AI 写代码，但不信任它乱跑 `rm -rf`、乱 push、乱读 `.env`。Steward 让用户能用一句话下达"实现 X 功能"，并在每个风险点上保有否决权。

### 1.3 为什么值得做

1. **治理是代码不是提示词**：`guardrail(Action({command: "rm -rf /"}))` 无需真实 LLM 就能确定性返回 BLOCK——这是"可靠工程"与"碰运气"的分界线。
2. **可审计**：每一步（上下文→动作→判定→执行→反馈）都有结构化记录，出问题可回溯。
3. **冷启动可验证**：在全新机器上 `docker run` 一条命令即可获得一个有护栏保护、自带 HITL 审批界面的编码 agent。

---

## 2. 用户故事（INVEST 原则）

| # | 用户故事 | INVEST 自检 |
|---|----------|-------------|
| US-1 | 作为开发者，我想用一句自然语言向 Steward 下达"实现 X 功能"任务，让它在 workdir 内自主完成 写测试→写实现→跑测试 的闭环。 | I/N/S/T 可估 |
| US-2 | 作为开发者，当 agent 想执行危险命令（如 `git push`、`npm install`）时，我能在 WebUI 审批卡片上 approve / reject，而不必盯屏逐行阅读。 | I/V/S 可估 |
| US-3 | 作为开发者，当 agent 试图删除工作区外文件或读取 `.env` 时，护栏直接拒绝并给出理由，我无需介入。 | I/V/T 可估 |
| US-4 | 作为开发者，当 agent 的测试失败时，我能看到失败分类（测试失败 / 编译错误 / 超时）以及它修正后的下一步计划。 | I/V/S 可估 |
| US-5 | 作为开发者，我能用 `steward init` 一次性安全录入 DeepSeek API key（隐藏输入、加密落盘），此后运行无需再输明文 key。 | I/N/V/T 可估 |
| US-6 | 作为开发者，我想在任意新机器上 `docker build` + `docker run` 一条命令启动 Steward，并通过环境变量注入我自己的 key。 | I/V/S/T 可估 |

---

## 3. 功能规约（按模块）

> 每个模块给出 输入 / 行为 / 输出 / 边界条件 / 错误处理。

### 3.1 主循环与决策（agent-loop）

- **输入**：用户任务（自然语言）+ `AgentState`（会话消息、workdir、配置、记忆）。
- **行为**：`async step(state) → Promise<nextState>`，单步包含：组织上下文 → 调 LLM → 解析 JSON 动作 → 过治理闸门 → 分发执行 → 回灌反馈 → 停机判断。`step` 不产生副作用，副作用全部收敛到工具分发层；在 mock LLM 下确定性可测。
- **输出**：`Promise<nextState>`（含新增消息、执行结果、Verdict 记录、停机标志）。
- **边界**：`maxSteps` 上限（默认 50）；LLM 返回不可解析内容时按"重试一次→报错停机"处理；LLM 可替换（mock / 真实 DeepSeek）。
- **错误处理**：LLM 调用失败 / 超时 → 记为失败反馈回灌，不崩溃；连续 N 次失败触发停机。

### 3.2 工具分发（tools）

- **输入**：`Action`（`{type, params}`）+ `ToolRegistry`。
- **行为**：按 type 查找已注册工具 → 参数 schema 校验 → 执行 → 将结果（stdout、文件内容、测试摘要）回灌为结构化 `ActionResult`。
- **内置工具**：`read_file` / `write_file` / `list_dir` / `exec_shell` / `run_tests`。
- **输出**：`ActionResult`（ok / 内容 / exitCode / 截断策略）。
- **边界**：输出超长截断（默认 8KB）；shell 命令有超时（默认 30s）；工具未注册 → 视为无效动作反馈 LLM。
- **错误处理**：工具执行异常 → 捕获为 `ActionResult{ok:false, error}`，不中断循环。

### 3.3 治理护栏（governance）【重点维度】

- **输入**：`Action` + `rules`（声明式规则集）+ `scope`（workdir、允许域白名单）。
- **行为**：`guardrail(action, rules, scope) → Verdict`，fail-closed，任何未识别规则默认 HITL。四类判定：
  - **BLOCK**（硬拦截，不可批准）：不可逆高危——`rm -rf` 指向根或工作区外、向外部主机发送密钥内容、写入 `.env` 等敏感文件。
  - **HITL**（挂起等人工）：可逆但敏感——`git push`、`npm install`、删除工作区内文件、kill 进程。
  - **DENY**（自动拒绝）：越界——路径解析（含 `..`、symlink、绝对路径）后逃逸 workdir、访问受限域、读敏感路径。
  - **ALLOW**（放行）：常规读写 / 测试命令。
- **输出**：`Verdict{kind, ruleId, reason}`；HITL 时动作进入 `approval-store` 待审批队列并产生 `ApprovalRequest{id, action, context, status, expiresAt}`。
- **边界**：路径必须先经 `resolvePath` 规范化再判定；规则支持优先级覆盖；HITL 审批超时（默认 5 分钟）自动 REJECTED。
- **错误处理**：规则文件缺失/损坏 → 使用内置默认规则并告警；规则匹配异常 → 按 HITL 处置（fail-closed）。
- **已知限制**：`GuardrailRule.match.pathPattern` 已声明但当前 `guardrail()` 仅匹配 `commandPattern`，路径类动作的放行/拒绝由沙箱与敏感路径判定负责（冷启动验证 B6 反馈）；`DEFAULT_RULES` 与 `config/rules.json` 的镜像一致性目前由人工/评审保障，无自动化检查。

### 3.4 反馈闭环（feedback）

- **输入**：`ActionResult`（以 `run_tests` / `exec_shell` 为主）。
- **行为**：`validator` 解析产物 → 客观判定 `PASS / FAIL / ERROR`（如测试退出码 + 输出关键字 + 断言摘要）；`classifier` 归因失败类型（断言失败 / 编译错误 / 超时 / 资源耗尽）。判定结果回灌进下一次 LLM 上下文，驱动自我修正。
- **输出**：`Feedback{verdict, classification, evidence}`。
- **边界**：判定规则对产物长度有上限保护；无产物可解析 → ERROR。
- **错误处理**：产物乱码 / 非预期格式 → 归类为 ERROR 并附原始片段。

### 3.5 记忆（memory）

- **输入**：`AgentState` + 任务上下文。
- **行为**：会话内完整消息组织（供主循环每次组上下文）；跨会话 `project-memory` 结构化落盘（项目约定、历史决策、踩坑记录），**按需检索加载**而非全量载入。
- **输出**：下一轮 LLM 的上下文块。
- **边界**：上下文窗口预算（默认 64KB 文本，超出按"最近优先"裁剪）；项目记忆文件损坏 → 忽略并告警。
- **错误处理**：读写失败不阻塞循环。

### 3.6 配置（config）

- **输入**：`harness.json` + `rules.json`（内容物，声明式）。
- **行为**：加载并校验：workdir、maxSteps、LLM 供应商与模型、审批超时、规则引用、记忆开关。
- **输出**：`HarnessConfig`（含默认值合并）。
- **边界**：字段缺失用默认值；非法 schema → 拒绝启动并给出修正提示。
- **错误处理**：配置校验错误在 CLI/WebUI 显式报错，不静默。

### 3.7 凭据管理（credentials）

- **输入**：主密码（首次运行隐藏输入）或操作命令（view / update / clear）。
- **行为**：`secure-store` 用 scrypt 从主密码派生密钥，AES-256-GCM 加密 key 落盘 `credentials.enc`。支持查看状态（**不回显明文**）、更新、清除。CLI 隐藏输入。
- **输出**：操作成功 / 失败提示；`getKey()` 仅向 LLMProvider 提供解密后的值。
- **边界**：主密码错误 → 解密失败（GCM tag 校验）→ 提示重试，不泄漏任何明文；`credentials.enc` 在 `.gitignore` 中，永不入库。
- **错误处理**：文件损坏 / 篡改 → 明确报错并引导重新 init。

### 3.8 WebUI（server/webui）

- **输入**：浏览器请求（任务提交、审批动作、SSE 订阅）。
- **行为**：原生 Node http 服务 + SSE 流式推送 agent 循环事件（上下文构建、动作提出、审批请求、执行结果、测试摘要）。HITL 审批卡片 approve/reject。
- **输出**：HTML 控制台（对话流 + 审批卡片 + 测试结果面板 + 实时日志）。
- **边界**：审批超时在 UI 倒计时展示；服务端状态与 CLI 共享同一 `approval-store`。
- **错误处理**：SSE 断线重连；无效审批 ID → 409 冲突提示。

### 3.9 CLI（cli）

- **输入**：`steward init` / `steward run "任务"` / `steward approve <id>` / `steward status`。
- **行为**：init 引导录入凭据；run 驱动核心循环；approve/reject 处理 HITL；status 显示待审批与进度。
- **输出**：终端文本（含隐藏输入）。
- **边界**：无凭据时 run 拒绝并提示 init；非交互终端禁用隐藏输入回退。
- **错误处理**：命令参数错误 → 用法提示。

---

## 4. 非功能性需求

### 4.1 性能

- 单步循环开销 < 50ms（不含 LLM 网络时间）；`run_tests` 单次超时默认 60s；WebUI 事件推送延迟 < 200ms。
- 记忆上下文预算默认 64KB，避免上下文无限膨胀。

### 4.2 安全（含凭据威胁模型）

**凭据威胁模型**：

| 威胁 | 对策 |
|------|------|
| key 硬编码进源码 / 提交进 Git（含历史） | `credentials.enc` 加密落盘 + `.gitignore` + 提交前自查；CI 中不注入真实 key |
| key 出现在日志 / 终端 history / 明文配置 | 隐藏输入（`readline` 回显关闭）；日志脱敏（对 key 用 `***` 替换）；key 值永不进入 `AgentState` 与 LLM 上下文 |
| 明文磁盘读取（他人读取机器文件） | AES-256-GCM 加密 + scrypt 主密码派生；主密码不落盘 |
| 主密码被猜测 | 强制最小长度（默认 8）、错误重试限次（默认 5 次后锁文件） |
| `.env` 明文风险（Docker 场景） | 文档明确标注：`.env` 为明文、进程环境可见、仅用于容器一次性注入；宿主机原生运行走加密文件 |
| 中间人窃取（传输 key） | key 仅本进程内存使用；不通过网络回传 |

### 4.3 可用性

- 全新机器 `docker build && docker run` 一条命令可启动；WebUI 无需安装即可操作。
- 错误消息可操作（给出"下一步该做什么"）。

### 4.4 可观测性

- `AGENT_LOG.md` 人工过程日志 + 结构化运行记录（每个 Action 的 verdict、耗时、结果）可通过 `status` / WebUI 查看。
- 所有治理判定可审计：谁、何时、对什么动作、给了什么 verdict、人工如何处置。

---

## 5. 系统架构

### 5.1 组件图

```
┌─────────────────────────────── src/core（零运行时依赖）─────────────────────────────┐
│  agent-loop.ts    step(state)→nextState 纯函数主循环 + 停机判断                       │
│  types.ts         Action / ActionResult / AgentState / Verdict / Feedback / Approval  │
│  llm/             provider.ts(接口) · deepseek.ts(真实, OpenAI 兼容)                  │
│                   mock.ts(MockLLMProvider, 可脚本化) · parse.ts(JSON 动作契约)        │
│  tools/           registry.ts · files.ts · shell.ts · tests.ts                        │
│  governance/      guardrail.ts · rules.ts · sandbox.ts · scope-fence.ts               │
│                   hitl.ts(状态机) · approval-store.ts(待审批队列)                     │
│  feedback/        validator.ts · classifier.ts                                        │
│  memory/          session-store.ts · project-memory.ts                                │
│  config/          config.ts                                                           │
│  credentials/     secure-store.ts · cli-prompts.ts                                    │
└───────────────────────────────────────────────────────────────────────────────────────┘
   ▲ 同一 core 被两个前端驱动
┌───────────────────────────────┬───────────────────────────────────────────────────────┐
│  cli/index.ts                 │  server/webui.ts (Node http + SSE + 审批 API)         │
│  init/run/approve/status      │  server/static/ (原生 HTML/JS/CSS 控制台)             │
└───────────────────────────────┴───────────────────────────────────────────────────────┘
```

**依赖方向**：`server` 与 `cli` 只依赖 `core`；`governance` 只依赖 `types` 与规则数据，不依赖 `tools` 实现——保证护栏可独立单测。

### 5.2 数据流（一次任务生命周期）

```
用户任务 → ①组织上下文(系统提示+项目记忆+会话) → ②调LLM→JSON动作请求
→ ③parse.ts 解析为 Action → ④guardrail() → Verdict
      ALLOW→⑤工具分发→⑥validator 客观判定→⑦停机判断
      HITL → approval-store 挂起 → 人工 approve/reject → ⑤（approve）或拒绝反馈（reject）
      BLOCK/DENY → 直接拒绝反馈 LLM
⑦ 达成目标 / 达 maxSteps / 致命错误 → 停机
```

### 5.3 外部依赖

| 依赖 | 用途 | 说明 |
|------|------|------|
| DeepSeek API（`api.deepseek.com`） | 真实 LLM | OpenAI 兼容接口；经 `LLMProvider` 抽象，可替换 |
| Node.js ≥ 20 | 运行时 | `node:crypto`（AES-256-GCM / scrypt 均为内置） |
| （可选）Docker | 分发 | `node:20-alpine` 基础镜像 |
| 前端：无框架 | WebUI | 原生 HTML/JS/CSS + SSE |

---

## 6. 数据模型

### 6.1 主要实体

| 实体 | 字段 | 约束 |
|------|------|------|
| `Action` | `{id, type, params}` | type ∈ 注册工具集合；params 按工具 schema 校验 |
| `ActionResult` | `{ok, content, exitCode?, truncated?}` | content ≤ 8KB |
| `Verdict` | `{kind: ALLOW\|HITL\|BLOCK\|DENY, ruleId?, reason}` | 由 guardrail 产生 |
| `ApprovalRequest` | `{id, action, context, status: PENDING→APPROVED\|REJECTED\|TIMEOUT\|REVOKED, createdAt, expiresAt}` | expiresAt 默认 +5min |
| `Feedback` | `{verdict: PASS\|FAIL\|ERROR, classification, evidence}` | validator 产生 |
| `AgentState` | `{messages[], turn, config, workdir}` | turn ≤ maxSteps |
| `ProjectMemory` | `{entries[{type, key, content, ts}]}` | 跨会话，按 key 检索 |

### 6.2 关系与约束

- 一次任务 = 多个 `step`，每步产生 0..1 个 `Action`、0..1 个 `Verdict`、0..1 个 `Feedback`。
- HITL Verdict 必关联一个 `ApprovalRequest`；`ApprovalRequest` 状态迁移只能经 `hitl.ts` 纯函数。
- 敏感路径（`.env`、`.git/`、`credentials.enc`）在 sandbox 中显式列入禁止访问集。

---

## 7. 凭据与分发设计

### 7.1 凭据存储与生命周期

- **首次运行**（`steward init`）：隐藏输入 DeepSeek API key → 隐藏输入主密码 → scrypt(主密码) → AES-256-GCM 加密 → 落盘 `credentials.enc`（`.gitignore`）。
- **查看状态**：`steward status` 只回显"已配置 / 未配置 / 指纹（hash 前 8 位）"，不回显明文。
- **更新**：`steward key update` 重新走隐藏输入加密流程。
- **清除**：`steward key clear` 删除 `credentials.enc`。
- **解锁**：运行时（CLI/WebUI）需要 key 时提示输入主密码解密；解密后 key 仅存在于内存，不进入日志、`AgentState` 与 LLM 上下文。

### 7.2 分发设计

- **形态**：Docker 镜像（`node:20-alpine`），`docker build . && docker run -p 3000:3000 -e DEEPSEEK_API_KEY=... steward`。
- **目标平台**：任意安装 Docker 的 x86_64/arm64 平台。
- **key 在目标机的安全配置**：容器场景经环境变量注入（README 标注明文风险：env 对同进程可见、`docker inspect` 可见——仅用于一次性注入的演示/CI 场景；生产建议挂载加密文件或使用 secret 注入）。宿主机原生运行则走主密码加密文件。
- **已知限制**：容器内 agent 的 workdir 默认 `/workspace`；需要真实 DeepSeek key 才能跑真实 LLM；离线 mock 模式无需 key（用于演示与测试）。

---

## 8. 技术选型与理由

| 决策 | 选择 | 理由 |
|------|------|------|
| 语言 | TypeScript / Node ≥20 | 类型安全利于 harness 这类"接口多、机制严谨"的工程；Node 内置 `crypto` 免依赖实现凭据加密；JSON 处理天然贴合 LLM 工具调用契约；测试生态成熟（Vitest） |
| 主循环模型 | 纯函数 `step(state)→state` | 每个机制可用 mock LLM 做确定性单测，这是作业 A.4-C 硬标准的直接保障 |
| 治理护栏 | 代码分层判定 + 声明式规则集 | 判定逻辑是代码（可测），规则内容物可配置 |
| LLM 供应商 | DeepSeek（OpenAI 兼容） | 国内直连稳定、按量计费便宜；经 `LLMProvider` 抽象保留可替换性 |
| WebUI | 原生 Node http + HTML/JS + SSE | 功能性治理控制台，无框架依赖、Docker 最干净；**豁免 Open Design**：本界面是面向开发者的功能性控制台（审批卡片/日志/测试面板），非面向终端用户的营销/内容型界面，引入设计系统收益低于成本（理由记录于 SPEC_PROCESS） |
| 分发 | Docker 镜像 | 单命令启动、跨平台一致、贴合"新机器从零运行"验收 |
| 测试 | Vitest + mock LLM | 确定性单测，不依赖网络与真实 key |
| CI | GitLab CI（`.gitlab-ci.yml`，`unit-test` job） | 以交付清单 §五 为准：njuhub（NJU GitLab） |

---

## 9. 验收标准

| 功能 | 客观验收标准 |
|------|--------------|
| 主循环 | `step()` 在 mock LLM 下可确定性跑完一个"写测试→写实现→跑测试"的端到端流程；停机判断正确 |
| 工具分发 | 注册/调用/校验/回灌全部可单测；未注册工具返回无效动作 |
| **护栏** | `guardrail(Action({type:"exec_shell", params:{command:"rm -rf /"}}))` 确定性返回 BLOCK；路径逃逸（`../../`、symlink、绝对路径）确定性返回 DENY；`git push` 返回 HITL 且可经审批放行 |
| HITL 状态机 | 全迁移矩阵单测通过；超时自动 REJECTED |
| 反馈闭环 | 注入测试失败 → 下一轮 LLM 上下文含客观 FAIL 证据；mock 脚本化后断言 agent 改变下一步动作 |
| 记忆 | 会话上下文按预算裁剪；跨会话记忆可写入并按 key 检索 |
| 凭据 | 加解密往返一致；篡改文件导致解密失败；错误主密码被拒绝；日志中无明文 key |
| 配置 | 非法 `harness.json` 拒绝启动并给出修正提示 |
| WebUI | SSE 实时日志、审批卡片 approve/reject 生效、测试结果面板显示 |
| 分发 | `docker build .` 成功；`docker run` 一条命令启动 WebUI |
| 测试/CI | `npm test` 一键通过；GitLab CI `unit-test` job 最后执行 pass |

---

## 10. 风险与未决问题

| # | 风险 / 未决 | 对策 |
|---|-------------|------|
| R1 | 真实 DeepSeek key 在演示/CI 中不可用 | mock 模式离线可跑全部机制演示；README 说明 |
| R2 | Windows 路径规范化与 POSIX 差异（`\` vs `/`、盘符、symlink 权限） | `resolvePath` 内部 `toComparable`：统一分隔符为 `/` + 盘符大小写折叠（保留盘符身份防跨盘逃逸）；realpath 深度祖先回溯拦截 symlink 逃逸；既有 POSIX 假路径测试保持兼容（冷启动验证 B1/B3 反馈后修订） |
| R3 | Docker 容器内 shell 工具的安全性边界 | 容器内 workdir 固定 `/workspace`，shell 以非 root 用户运行 |
| R4 | LLM 输出 JSON 契约漂移 | 严格 schema 校验 + 解析失败重试一次 + 明确报错 |
| R5 | 作业 §4.8 写 GitHub Actions、§五 写 `.gitlab-ci.yml` 的矛盾 | 以交付清单 §五 为准：**NJU Git（njuhub）仓库 + `.gitlab-ci.yml`**（§五 明确要求 NJU Git 提交与 GitLab CI 格式；§4.7/§4.8 的 GitHub 为模板残留） |
| R6 | WebUI 部署到公网的免费额度平台可能需长期开机 | 优先选择有免费额度的 PaaS（如 Render/Railway/Fly.io），README 说明 |
| R7 | HITL 在无人值守场景的卡死 | 审批超时自动 REJECTED，不阻塞后续动作 |

---

## 11. 领域与机制设计（A.5 专属节）

### 11.1 领域：coding 场景的机制清单

| 机制类别 | Coding 领域的具体形态 |
|----------|------------------------|
| 动作 / 工具 | 读文件、写文件、列目录、执行 shell、运行测试 |
| 客观反馈信号 | `run_tests` 退出码 + 断言摘要 + 编译错误分类（客观、确定、可回灌） |
| 危险动作 | 删除/覆盖关键路径、`rm -rf`、`git push`、`npm install`、kill 进程、外发敏感数据、读取 `.env`/`credentials.enc` |
| 记忆 | 项目约定、历史决策、踩坑记录——结构化落盘、按需检索 |

### 11.2 重点维度：治理护栏（为什么是它）

选治理为**主要贡献**，理由：

1. **最契合 A.4 的"机制必须是代码"硬标准**——护栏的判定、拦截、状态机天然由确定性代码构成，`guardrail(Action)` 无需 LLM 即可单测，是"移除 LLM 后还剩多少工程"的教科书式答案。
2. **工程深度空间最大**——分层处置（BLOCK/HITL/DENY/ALLOW）、沙箱路径规范化、symlink 逃逸检测、HITL 状态机全迁移矩阵、审批超时治理，这些都是在提示词里永远做不扎实的东西。
3. **是"为何有人使用"的核心卖点**——用户敢让 agent 自主写代码的前提，是危险操作永远到不了执行层。

### 11.3 各机制的编码实现方式（呼应 A.4）

- **护栏 = `guardrail(action, rules, scope) → Verdict`** 纯函数：规则匹配（正则/路径解析/命令分类）+ 分层判定 + fail-closed。不依赖任何 LLM。
- **沙箱 = `resolvePath(path, workdir) → {path, escaped}`**：词法规范化（解析 `..`、统一分隔符、盘符大小写折叠）+ `realpath` 深度祖先回溯拦截 symlink 逃逸与绝对路径越界；非存在路径回退词法。
- **HITL = `hitl.ts` 状态机**：`transition(state, event)` 纯函数，全迁移矩阵单测；`approval-store` 为 WebUI/CLI 提供统一待审批队列。
- **反馈 = `validator` + `classifier`**：解析测试产物 → 客观 PASS/FAIL/ERROR + 失败分类 → 回灌上下文。
- **LLM 抽象 = `LLMProvider` 接口 + `MockLLMProvider`**：mock 可脚本化（按对话历史返回预设 JSON 动作），使上述全部机制可在无网络、无真实 key 下确定性测试。

### 11.4 判定标准自检

| 机制 | 移除真实 LLM 后能否单测 | 证据 |
|------|--------------------------|------|
| 工具分发 | ✅ | 直接构造 Action 调用 registry |
| 护栏拦截 | ✅ | `guardrail(Action({command:"rm -rf /"}))` → BLOCK |
| HITL 状态机 | ✅ | `transition(PENDING, "approve")` → APPROVED |
| 反馈回灌 | ✅ | mock LLM 注入失败 → 断言下一轮动作改变 |
| 记忆读写 | ✅ | 直接读写 store 断言 |
| 停机判断 | ✅ | mock LLM 返回 done 信号 → 断言循环终止 |

**配置 / 规则 / 提示词文件均属"内容物"，不计入 harness 实现工作量。**
