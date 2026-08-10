# SPEC_PROCESS — 与 Superpowers 协作生成规约与计划的过程记录

> 本文记录：brainstorming 的关键节点、迭代对话节选与处理决策、AI 建议的采纳/推翻、对 brainstorming 技能的反思，以及冷启动验证的结果。

---

## 1. brainstorming 关键节点（智能体追问的问题 & 你的决策）

brainstorming 阶段（Claude Code 的 `superpowers:brainstorming` 技能）采用**一次一问、逐块确认**的方式推进。以下是从模糊想法到可执行 spec 的关键决策点：

| # | 智能体追问 | 你的决策 | 为什么这么定 |
|---|-----------|---------|-------------|
| 1 | 这个 harness 的核心使用场景是什么？ | **本地 TDD 代驾**：开发者一句话下达"实现 X"，agent 在 workdir 内自主 写测试→写实现→跑测试，危险动作暂停审批 | 最贴合 coding harness 定位；HITL 审批界面天然就是作业要求的 WebUI |
| 2 | 真实 LLM 供应商选哪家？ | **DeepSeek**（国内，OpenAI 兼容接口） | 国内直连稳定、按量便宜；经 `LLMProvider` 抽象保留可替换性 |
| 3 | WebUI 用什么形态？ | **原生轻量控制台**（Node http + 静态 HTML/JS + SSE），SPEC 中写明豁免 Open Design 的理由 | 功能性治理控制台，非面向终端用户的界面；无框架依赖、Docker 最干净 |
| 4 | 凭据安全存储选哪种？ | **主密码加密文件**（AES-256-GCM + scrypt，纯 Node crypto） | 无原生依赖、可确定性单测；`credentials.enc` 加密落盘 + `.gitignore` |
| 5 | 检测到危险动作时护栏如何处置？ | **分层处置**：低危→HITL 审批、高危不可逆→硬拦截、越界→自动拒绝 | 深度优先的核心贡献维度，机制最可测 |
| 6 | 主循环用哪种组织方式？ | **纯函数步进循环**（async step），内部带轻量 HITL 状态机 | 每个机制能用 mock LLM 做确定性单测，是作业 A.4-C 硬标准的直接保障 |

**关键认知修正**：最初我把"凭据"简单理解成"存环境变量即可"。智能体追问后我才意识到，作业 §3.1 要求"至少一种安全存储 + 首次运行引导安全录入 + 查看/更新/清除"，这直接催生了 `SecureStore` 模块（AES-256-GCM + 主密码 + 指纹回显）的设计。

## 2. 至少 3 轮关键迭代的对话节选与处理决策

### 迭代 1：从"做一个 agent"到"做一个治理优先的 harness"
> 智能体：作业 A.4 的核心纪律是"机制必须是代码不是提示词，移掉真实 LLM 后机制还能用单测验证"。你想让哪些机制深入？
> 我：想让护栏深入。
> 智能体：那护栏的分层处置（BLOCK/HITL/DENY/ALLOW）就应该成为 SPEC 的主要贡献节——你确认这个方向？
> 我：确认。

**决策**：把"治理护栏"定为主要贡献维度，其余五维做可运行最低实现。这直接对应作业 A.4-D "基础要完整，重点要深入"。

### 迭代 2：WebUI 与 HITL 的"一石二鸟"
> 智能体：作业 §五 硬性要求"线上部署 URL + 可访问的 WebUI"。你的 harness 是治理优先的，审批卡片界面其实就是天然的控制台——这两个要求可以合成一个东西。
> 我：对，HITL 审批界面就是 WebUI。

**决策**：WebUI 承担"HITL 人工审批 + 对话控制台 + 测试结果面板"三重角色，同时满足交付清单的 WebUI 要求。这是 brainstorming 阶段 AI 提出的、我采纳的关键整合。

### 迭代 3：凭据与分发设计的威胁模型化
> 智能体：Docker 场景下 key 怎么进容器？直接 `-e` 注入是明文风险，你要在 SPEC 里写清威胁模型。
> 我：原生运行走主密码加密文件，Docker 走 env 注入并在文档标明明文风险。

**决策**：SPEC §4.2 建立凭据威胁模型表（硬编码/日志/history/明文配置/猜测/传输各列对策），§7 明确两种场景的 key 配置路径。这使凭据部分达到作业"凭据与分发都做扎实"的要求。

## 3. AI 建议：采纳 vs 推翻

**采纳的 AI 建议：**
1. **"机制必须是代码"的判定标准自检表**（SPEC §11.4）：逐机制列出"移除真实 LLM 后能否单测"及证据——这是作业 A.4-C 的显式化，极大帮助了后续评审把关。
2. **WebUI = HITL 审批界面**（迭代 2）：一石二鸟的设计。
3. **技术选型理由表格化**（TS 为什么适合 harness、DeepSeek 为什么、豁免 Open Design 为什么）：直接满足 SPEC §4.2 的"选型理由"要求。

**我推翻/修正的 AI 建议：**
1. 智能体最初建议主循环用"显式状态机"（PROPOSING/GUARDED/WAITING_APPROVAL/...），我选了"纯函数步进循环 + 轻量状态枚举"——因为状态机样板代码多、可测性反而被纯函数步进更直接地满足。
2. 智能体初版把 `step` 设计成同步函数（含 `syncChat` 折中），我在 writing-plans 自审时推翻——同步函数无法调异步 LLM，彻底改为 `async step`。

## 4. 对 brainstorming 技能的反思

**做得好的地方：**
- **一次一问**强制我逐块想清楚，而不是"领受指令"——尤其凭据威胁模型和分层处置，都是被追问出来的。
- **分节确认**让我在写 SPEC 前就对架构达成共识，后面实现几乎没有方向性返工。

**让我不满/不足的地方：**
- brainstorming 产出的是"设计"而非"可直接执行"的规范，部分接口细节（如 `AgentState` 字段、`LoopDeps` 形状）实际是 writing-plans 阶段才钉死的。
- 技能本身不会检查"计划内部是否自洽"——T5 的 DEFAULT_RULES 子集、T9 的 buildContext 方向、T11 测试缺工具注册这些 plan 级矛盾，都是实现阶段评审才暴露的。这说明 **brainstorming→writing-plans 的质量，最终要靠"实现阶段的评审"来兜底**。

## 5. 冷启动验证记录（作业 §4.5）

> **已执行（2026-08-10）**。说明：主开发 agent 为 Claude Code；本机未安装其它类型 agent CLI，故采用**全新 subagent（同为 Claude 类型）**在隔离临时目录中执行——仅提供 `SPEC.md` + `PLAN.md` + T1-T3 脚手架（含 types.ts），**不导入任何设计/实现历史**。此做法满足"全新 session、无共享上下文、仅凭文档"的核心精神；**"不同类型 agent"一项属偏离**（同类型），已如实标注。

**执行环境**：隔离目录 `%TEMP%/steward-coldstart`，含 SPEC.md、PLAN.md、T1 脚手架（package.json/tsconfig/vitest.config/package-lock.json）、T2 产物 types.ts。全新 subagent（sonnet）被明确要求"遇到文档未写明的处即暂停报告，不凭猜测继续"。

| 记录项 | 结果 |
|--------|------|
| 使用的 agent 类型 | 全新 subagent（Claude，与主 agent 同类型——偏离已标注） |
| 选中的 task | T4 沙箱路径规范化 + T5 规则加载与 guardrail 分层判定 |
| 暂停/提问的点 | ①Windows 下 T4/T5 测试 5 个失败（POSIX 假路径 vs 平台 node:path）——按"不猜测"规则停下核实；②R2 说"统一内部 POSIX 路径"但 PLAN 代码未实现——SPEC 内部矛盾 |
| 暴露的 SPEC/PLAN 缺陷 | **B1/B3** Windows 路径语义：测试硬编码 POSIX 路径、代码用平台 path，Windows 下 5 测试失败；SPEC §10 R2"统一内部 POSIX 相对路径"与 PLAN 提供代码自相矛盾。<br>**B2** 命名不一致：SPEC §11.3 称 `sandbox.resolve(...)`，PLAN 定义 `resolvePath(...)`。<br>**B6** `GuardrailRule.match.pathPattern` 声明但 `guardrail()` 从不应用；`DEFAULT_RULES` 与 `config/rules.json` 镜像无自动化检查。<br>（B4/B5 为冷启动环境搭建副产物，非缺陷） |
| 修订（前后 diff） | **SPEC §11.3**：`sandbox.resolve(path, workdir)` → `resolvePath(path, workdir)`，描述更新为"词法规范化 + realpath 深度祖先回溯拦截 symlink"。<br>**SPEC §10 R2 对策**："统一内部使用 POSIX 相对路径" → "`toComparable` 统一分隔符 + 盘符大小写折叠（保留盘符身份）+ realpath 拦截 symlink；非存在路径回退词法"。<br>**SPEC §3.3 新增已知限制**：`match.pathPattern` 声明未启用（路径类由沙箱/敏感路径判定负责）；镜像一致性靠人工/评审。<br>**SPEC §3.3 边界**：`sandbox.resolve` → `resolvePath`。 |
| 产出与预期差距 | 产出：T4/T5 全部 5 个源码文件 + 2 个测试文件 + config/rules.json（按 PLAN 代码 verbatim 实现），tsc clean；**测试 9/14 通过，5 个失败（全部源于同一 Windows 路径根因）**。与主实现差距：主实现已用 `toComparable` 适配 Windows（T4 修复轮），冷启动 agent 按"不猜测"规则保留了 PLAN 原样代码——这恰好证明了 spec 缺陷的真实性。 |

**冷启动暴露的教训**：PLAN 把"Windows 路径适配"写成了"后续重构可处理"的延后项，导致一个全新 agent 在 Windows 上无法独立跑绿；这类"作者以为显然、读者完全无感"的隐性假设，正是冷启动验证要抓的东西。SPEC 经上述修订后已消除该矛盾。
