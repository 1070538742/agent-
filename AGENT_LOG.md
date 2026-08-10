# AGENT_LOG

按时间顺序记录关键节点：时间戳 + task 编号 / 触发的技能 / 关键 prompt / subagent 输出或 commit hash / 人工干预 / 教训。

## 阶段一：规约与计划（2026-08-10）

- **brainstorming → SPEC.md**（commits `f14507d` / `4dbafcc`）：产品定位经与用户逐块质询确定——**本地 TDD 代驾**（治理优先的 coding agent harness）；真实 LLM 用 **DeepSeek**（OpenAI 兼容）；WebUI 用原生轻量控制台（豁免 Open Design，理由：功能性治理控制台）；凭据用**主密码加密文件**（AES-256-GCM + scrypt）；护栏用**分层处置**（BLOCK/HITL/DENY/ALLOW）。
  - 教训：brainstorming 阶段把"机制必须是代码、可 mock 确定性单测"钉死成 SPEC 硬标准，是后面评审能有效把关的根基。
- **writing-plans → PLAN.md**（commits `9441254` / `c38d66c`）：17 个 TDD task，每个含"失败测试→跑红→最小实现→跑绿→commit"。自审修正：`step` 改 async（同步调异步 LLM 不可能）、补 exec_shell/run_tests 工具、DeepSeekProvider 打桩测试、修 CLI 占位符。
  - 教训：plan 初稿把 `step` 写成同步函数 + `syncChat` 折中——这是不可能成立的架构，自审阶段发现并彻底改为 async，避免带病执行。

## 阶段二：subagent 驱动实现（T1-T16，每 task 一个新鲜 subagent + 两阶段评审）

| Task | 实现/修复 commit | 评审发现 & 处理 |
|------|-----------------|------------------|
| T1 脚手架 | `287caa8` | 无 Critical；tsconfig rootDir:src 在 src 落地前 build 会失败（deferred） |
| T2 契约 | `e24ec44` | 无 |
| T3 工具分发 | `2cd8375` | 无 Critical；`..` 逃逸留给护栏层（设计使然） |
| T4 沙箱 | `ba11152`→`470b024` | **Important：Windows 下去盘符导致跨盘逃逸误判** → 修复为保留盘符身份（case-fold） |
| T5 护栏 | `0d60104`→`57f5326` | **Important（plan-mandated）：DEFAULT_RULES 是 config/rules.json 子集，生产规则无测试** → 用户批准修 plan：镜像完整 6 条 + 补 sudo/npm/kill 用例 |
| T6 HITL | `15fec62` | 无 |
| T7 反馈 | `6ea7e13` | brief 内部矛盾：classifier 兜底与测试冲突 → 保持测试 verbatim，改实现 |
| T8 LLM | `7147a6c` | brief 测试缺 id 而 isAction 要求 id → parse 合成 id（保持完整 isAction 校验） |
| T9 记忆 | `8e01c4f`→`6a68fa7` | **spec 冲突：buildContext 是"最早优先"而 SPEC §3.5 要求"最近优先"** → 修 plan 对齐，裁最早保最新 |
| T10 配置 | `ea02222` | 测试名"非法 JSON 抛错"却断言 not.toThrow（brief 限定） |
| T11 主循环 | `fd578ca`→`1e04c30` | **Important：ensureTool 违反依赖注入纪律**（loop 硬编码工具类型 + 改 registry）→ 移除，makeDeps 注册全部工具 |
| T12 凭据 | `b0d8c45`→`80b1582` | 计划 `setKey` 用空主密码重加密会破坏加密 → 改为复用绑定 salt；`promptHidden` 不隐藏输入违反 SPEC §3.1 → raw mode 真正隐藏 |
| T13 CLI | `30610a1` | CLI approve 作用于空内存 store（WebUI 为 HITL 主路径，交付前已知增强点） |
| T14 WebUI | `24d4920`→`7b00a6a` | **Important：静态服务目录穿越**（WebUI 将公网部署）→ resolve+startsWith 守卫 + decodeURIComponent 覆盖编码穿越 |
| T15 分发/CI | `74d6ac9`→`32e1070` | **Important：CI junit.xml 缺失会硬失败** → `--reporter=junit --outputFile=junit.xml`；本机无 Docker，镜像构建未本地验证 |
| T16 机制演示 | `b8818b5` | demo ② setup 补全 registry（测试文件合规） |

## 阶段三：最终全分支评审与修复波

- **最终评审（opus, `36de7dd` 前）**：APPROVED WITH FINDINGS，4 项 Important：
  1. HITL 死锁 + WebUI 未校验 decision
  2. symlink 逃逸击败路径围栏（SPEC §3.3/§9 明示要求）
  3. HITL 未端到端贯通（US-2 仅单测成立）
  4. LLM 错误崩溃循环（违反 SPEC §3.1 fail-soft）
- **修复波（opus, `c2c8214`，merged `a2968aa`）**：4 项全部修复 + 复评通过；测试 66→82。
  - runTask 仅 PENDING 等待；transition 未知事件原样返回；webui decision 校验 400
  - sandbox realpath 深度祖先回溯（保留既有词法测试绿）
  - WebUI 驱动 runTask（runner/getRunState）+ 脚本化 demo runner + CLI approve 诚实化
  - step 包 try/catch + consecutiveFailures（N=3 停机）
- **教训**：最终全分支评审补上了单任务评审看不到的"整体连贯性"问题——最典型的 #3（每模块都能跑、合起来 HITL 却不端到端），这类问题只能靠全分支评审发现。

## 偏离记录（作业 §3.6 要求如实记录）

- **`using-git-worktrees` 偏离 → 改用 feature 分支**：作业 §4.6.1 要求"每个独立功能/大模块开一个 **worktree**，对应一个 PR"。本项目改为**每模块一个 feature 分支 + `--no-ff` 合并回 main**（14 个 `feat/*` 分支 + `fix/final-review`）。
  - **理由**：① 目标平台为 Windows + 中文路径，git worktree 的工作树切换易受路径/权限问题干扰；② 单用户顺序执行下，feature 分支已能完整呈现"每模块隔离开发→评审→合并"的 PR 工作流（每个模块的提交在 main 历史中经 `--no-ff` merge commit 清晰可辨）；③ SDD 技能本身不强制 worktree，分支是其等价替代。
  - **代价**：未使用 worktree 的并行隔离体验；分支已全部推送到 njuhub，可在 GitLab 上按 MR 工作流查看。
- **`test-driven-development` 技能未单独调用**：TDD 纪律内嵌于 PLAN 每个 task 的"失败测试→跑红→最小实现→跑绿→commit"步骤并由评审核查（82 个测试全部先写测试后实现）。属形式偏离，实质严格遵循。
- **`finishing-a-development-branch` 尚未调用**：待推送/部署/REFLECTION 完成收尾。

## 人工干预记录

- 用户在三个 plan-mandated 缺陷上做了决策：T5 规则集镜像（批准修 plan 补齐）、分支策略（T1-T2 上 main）、Git 平台（选 njuhub）。其余修复均在 SDD 流程内由 controller 裁决。
- 凭据纪律自查（`53aba52` 前）：`grep sk-` 无真实凭据；仓库无 `credentials.enc`/`.env`。
- 冒烟测试发现构建产物缺陷（tsc 不拷静态资源 + 静态服务 headers 崩进程），controller 直接修复（`5f3fa18`）。

## 推送记录

- 2026-08-10：main + 全部 feat 分支推送到 njuhub（`https://git.nju.edu.cn/251250205djl/agent`），main 与本地 `d1468b6` 一致；GitLab 已给出各分支创建 MR 的链接。
- 2026-08-10：镜像推送到 GitHub（`https://github.com/1070538742/agent-`，注意仓库名带尾部连字符）。

## 部署记录

- **WebUI 部署成功：https://steward-webui-7gi2.onrender.com/**（Render 免费额度，含 HITL 审批卡片演示闭环）。
- 部署踩坑记录（供 REFLECTION 引用）：
  1. Node 版本需 ≥ 20.11（`import.meta.dirname`）→ render.yaml 钉 `NODE_VERSION: 20.18.0` + `.node-version` + engines。
  2. `NODE_ENV=production` 下 `npm ci` 默认跳过 devDependencies（typescript/vitest/@types/node 全在 dev）→ 构建命令加 `--include=dev`（Dockerfile / .gitlab-ci.yml 同步加固）。
  3. lockfile 的 npmmirror URL 在 Render 海外基础设施不可达 → 改为官方 npmjs.org + `.npmrc`。
  4. 国内网络访问 onrender.com 的 https 可能被 TLS 干扰（HTTP 可达、https 偶发失败）——判分环境若在国内需留意。

## 冷启动验证（作业 §4.5，2026-08-10 完成）

- 用**全新 subagent（Claude，同类型——偏离已如实标注）**在隔离目录 `%TEMP%/steward-coldstart` 中，仅凭 SPEC+PLAN+脚手架实现 T4+T5。
- 结果：9/14 测试通过；暴露 3 处真实 spec/plan 缺陷并已修订：
  - B1/B3 Windows 路径语义（测试 POSIX 假路径 vs 平台 path；SPEC R2 与 PLAN 代码矛盾）→ SPEC §10 R2 对策更新为 toComparable + realpath 方案
  - B2 命名不一致（`sandbox.resolve` vs `resolvePath`）→ SPEC §11.3/§3.3 统一为 `resolvePath`
  - B6 `match.pathPattern` 声明未启用 + 规则镜像无自动化检查 → SPEC §3.3 已知限制
- 完整记录见 `SPEC_PROCESS.md` §5。

## 待办（T17）

REFLECTION.md（本人撰写）、CI 最终 pass 确认。
