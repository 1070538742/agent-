# Steward — 本地 TDD 代驾（Coding Agent Harness）

> **AI4SE 期末项目 · A · Coding Agent Harness**
> `Agent = LLM + Harness`：LLM 只负责"下一步做什么"，其余（上下文组织、工具分发、治理护栏、反馈闭环、记忆、配置、凭据）全部由确定性代码实现。**治理是一等公民**——危险动作被 `guardrail()` 代码拦截，可逆的高危动作显式暂停等待人工审批（HITL）。

## 简介

Steward 是一个**治理优先的编码 agent harness**。开发者用一句自然语言下达"实现 X 功能"，agent 在指定的工作目录（`workdir`）内自主完成 **写测试 → 写实现 → 跑测试 → 依据测试结果自我修正** 的闭环。与把"安全"写进提示词的玩具不同，Steward 的护栏、沙箱、HITL 审批、反馈校验全部是**可确定性单测的代码机制**：

- **分层处置护栏**：`rm -rf /`、`sudo` → **BLOCK**（硬拦截，不可批准）；`git push`、`npm install`、`kill` → **HITL**（暂停等人工 approve/reject）；写出工作区/读敏感文件 → **DENY**；常规读写/测试 → **ALLOW**。未识别 shell 命令默认 HITL（fail-closed）。
- **沙箱路径围栏**：所有路径经词法 + `realpath` 双重规范化，`..`、绝对路径、symlink 逃逸全部拦截。
- **HITL 状态机**：`PENDING → APPROVED/REJECTED/TIMEOUT/REVOKED`，审批超时自动拒绝、不阻塞后续动作。
- **反馈闭环**：`run_tests` 退出码 + 断言摘要 → 客观 `PASS/FAIL/ERROR` + 失败分类 → 回灌驱动自我修正。
- **凭据安全**：API key 经主密码 AES-256-GCM 加密落盘，隐藏输入录入，状态只回显指纹。

## 安装

前置：**Node.js ≥ 20.11**（npm 11 附带）。

```bash
git clone <你的仓库地址> steward
cd steward
npm install
```

## 运行

### CLI

```bash
# 首次运行：隐藏输入 DeepSeek API key + 设置主密码（两次校验），加密落盘 credentials.enc
npm start -- init

# 查看凭据状态（只回显指纹，绝不回显明文）
npm start -- status

# 用一句话下达任务：agent 在 workdir 内自主 写测试→写实现→跑测试
npm start -- run "实现一个 add 函数并写单测"
```

### WebUI（HITL 审批控制台）

```bash
# 构建后启动控制台（默认 http://localhost:3000），含任务输入、实时日志、审批卡片
npm run build && PORT=3000 npm run server
```

WebUI 内置一个**脚本化演示驱动**（mock LLM）：提交任务后，agent 依次执行 写文件 → `git push`（触发 HITL 审批卡片）→ 完成。你在卡片上点"批准/拒绝"即可看到 HITL 审批流的实时效果。真实 LLM 任务经 CLI `run` 运行。

### 机制演示（确定性复现，无需真实 key / 网络）

```bash
npm run demo
```
复现：① 护栏拦截危险动作 ② 注入失败后反馈闭环改变 agent 下一步 ③ HITL 审批流。

## 测试

```bash
npm test        # 全量单元测试（mock-LLM 确定性，不依赖网络与真实 key）
npm run build   # TypeScript 编译（tsc strict）
```

## 分发（Docker）

单条命令构建 + 启动：

```bash
docker build -t steward .
docker run -p 3000:3000 -e DEEPSEEK_API_KEY=<你的key> steward
```

- **key 在目标机的安全配置**：容器场景经环境变量注入。**明文风险说明**：环境变量对容器内进程可见、`docker inspect` 可查看、写入 `docker run` 历史——**仅用于一次性注入的演示/CI 场景**；生产环境建议使用 secret 注入（如 Docker Secrets / 云平台 secret manager）。宿主机原生运行则走主密码加密文件（`steward init`），不推荐用环境变量存长期 key。
- **已知限制**：容器内 agent 的 workdir 默认 `/workspace`；运行真实 LLM 需要有效的 DeepSeek key；离线 mock 模式无需 key（用于演示与测试）。Docker 运行时以非 root 用户（`steward`）运行。

### 公网部署（交付 §五 #9）

**线上部署地址：https://steward-webui-7gi2.onrender.com/**

把 WebUI 控制台部署到公网供访问（Render / Railway，免费额度），逐步指导见 **[DEPLOY.md](DEPLOY.md)**。

## 目录结构

```
src/core/                 # 零运行时依赖核心库
  agent-loop.ts           # 纯函数 async 主循环 step() + resolveApproval + runTask
  types.ts                # 全局契约（Action/Verdict/AgentState/...）+ isAction 守卫
  llm/                    # LLMProvider 抽象 + Mock(测试) + DeepSeek(真实,OpenAI兼容) + 动作解析
  tools/                  # ToolRegistry 分发 + read/write/list + exec_shell + run_tests
  governance/             # 【主要贡献】guardrail 分层判定 + 规则集 + 沙箱 + HITL 状态机 + 审批队列
  feedback/               # validator 客观校验 + classifier 失败分类
  memory/                 # session 上下文(最近优先裁剪) + 跨会话项目记忆
  config/                 # 声明式 harness.json 加载与校验
  credentials/            # AES-256-GCM + scrypt 主密码加密存储 + raw-mode 隐藏输入
src/cli/                  # steward 命令（init/run/status/approve）
src/server/               # WebUI 审批控制台（原生 Node http + 静态控制台）
config/rules.json         # 护栏声明式规则集（内容物）
config/harness.example.json
test/                     # 各模块 mock-LLM 确定性单测 + demo
Dockerfile  .gitlab-ci.yml
SPEC.md  PLAN.md  SPEC_PROCESS.md  AGENT_LOG.md  REFLECTION.md
```

## 安全边界

- **凭据**：key 绝不硬编码、绝不进 Git（含历史）、绝不进日志。`credentials.enc`、`.env` 在 `.gitignore` 中。`steward status` 只回显指纹。
- **护栏**：fail-closed——未识别的 shell 命令默认 HITL，任何未识别规则不默许执行。`rm -rf` 根/家目录、`sudo` 被硬拦截，不可批准。
- **沙箱**：路径经词法 + `realpath` 双重检查，`..`/绝对路径/symlink 逃逸全部 DENY；敏感路径（`.env*`、`credentials.enc`、`.git`）读写被拒。
- **WebUI**：静态服务带防目录穿越守卫；审批决策字段白名单校验。
- **信任边界**：`run_tests` 在 workdir 内执行 `npm test`，agent 理论上可写一个 `package.json` 让 test 脚本是任意命令——这是编码 agent 的固有张力，Docker 场景由非 root 用户（`steward`）作为实际缓解。

## 已知限制

- 真实 LLM（DeepSeek）任务需有效 key；无 key 时仅 mock 模式可用。
- Docker 镜像构建建议在 CI/有 Docker 的环境验证（本机未安装 Docker）。
- CLI `approve` 命令与运行中的 `steward run` 不在同一进程——HITL 审批主入口是 WebUI（同一进程内共享审批队列）；CLI `approve` 作为脚本/API 用法的诚实化入口（找不到审批项会报错）。
- WebUI 演示驱动为脚本化 mock；接入真实 LLM 的任务经 CLI。

## 项目背景

本项目为 AI4SE 课程期末项目（A 类 · Coding Agent Harness），使用 **Superpowers** 方法论完成：brainstorming → writing-plans → subagent-driven development（每 task 一个新鲜 subagent + 两阶段评审）→ TDD 强制 → 最终全分支评审。全过程见 `SPEC_PROCESS.md`、`AGENT_LOG.md`、`REFLECTION.md`。
