# 部署指南 — 把 Steward WebUI 发布到公网

> 目的：作业 §五 #9 要求提供**公网可访问的 WebUI 接口**。把 `src/server/entry.ts` 这个 HITL 审批控制台挂到公网，让助教打开网址即可看到并操作。
>
> 部署的是**你自己写的 WebUI**，不是大模型 API。大模型（DeepSeek）是外部服务，只在需要真实任务时通过 `DEEPSEEK_API_KEY` 注入。

## 前置条件

- 一个 **GitHub 账号**（Render/Railway 都是"连你的代码仓库"模式；仓库当前在 njuhub，建议把 njuhub 仓库**镜像/推送到 GitHub**，或直接把 GitHub 仓库设为 origin）。
  - 镜像推送：在 GitHub 建空仓库后，本地执行：
    ```bash
    git remote add github https://github.com/<你的账号>/steward.git
    git push github main --all
    ```
- （可选）一个 **DeepSeek API key**。不填也能部署——WebUI 默认用内置脚本化演示驱动（mock LLM），无需 key 即可演示"提交任务 → agent 写文件 → `git push` 弹审批卡 → 批准 → 完成"的完整闭环。

---

## 方案 A：Render（推荐，有 `render.yaml` 一键蓝图，免费额度）

### A1. 打开 Render 注册/登录
浏览器打开 **https://render.com** → 右上角 **Sign up / Get Started** → 用 GitHub 账号登录（免费 plan，无需信用卡）。

### A2. 创建 Blueprint（一键部署）
1. Render 顶部菜单 **New +** → 选 **Blueprint**。
2. "Connect a repository" 界面 → **选你的 GitHub 仓库**（把 Steward 推上去的那个）。Render 会自动读取仓库根目录的 `render.yaml` 并识别出 `steward-webui` 服务。
3. 点 **Apply Blueprint**。
4. 首次构建会自动开始（进度在 Blueprint → 你的服务页里看）。

### A3. 等构建完成
- 构建过程：`npm ci`（装依赖）→ `npm run build`（tsc 编译 + 拷贝静态资源）→ 启动 `node dist/server/entry.js`。
- 首次构建约 2-5 分钟。构建/部署日志在服务页 **Events / Logs** 标签里可看。
- 构建成功后，服务页顶部会显示你的**公网 URL**，形如 `https://steward-webui.onrender.com`。

### A4.（可选）注入真实 DeepSeek key
1. 服务页 → **Environment** 标签 → **Add Environment Variable**。
2. 键 `DEEPSEEK_API_KEY`，值填你的真实 key。
3. 保存后 **Manual Deploy → Deploy latest commit** 重启生效。

### A5. 验证
1. 浏览器打开你的 URL（如 `https://steward-webui.onrender.com`）→ 应看到 Steward 控制台页面（任务输入框 + 待审批区 + 实时日志区）。
2. 在任务框输入任意内容（如"演示"）→ 点 **运行**。
3. 几秒后**待审批区出现 `git push` 的审批卡片** → 点 **批准** → 日志区显示流程继续到完成。
4. 把这个 URL 写进 README 的部署章节，作为交付的 WebUI 地址。

### 注意事项（Render 免费额度）
- 免费 web 服务 **15 分钟无访问会自动休眠**，下次访问会冷启动（约 30-60 秒），属正常。
- 免费服务每月 750 小时，够用；账单页无需绑卡。

---

## 方案 B：Railway（备选，免费额度、同样连 GitHub 仓库）

1. 打开 **https://railway.app** → 用 GitHub 登录。
2. **New Project** → **Deploy from GitHub repo** → 选 Steward 仓库。
3. Railway 自动检测 → 创建服务后进入服务设置：
   - **Settings → Build & Deploy**：Build Command 填 `npm ci && npm run build`，Start Command 填 `node dist/server/entry.js`。
4. Railway 会自动注入 `PORT` 环境变量（`entry.ts` 已读取 `PORT`，默认 3000）。
5. 服务启动后，点服务页顶部的 **Generate Domain** 生成公网 URL（形如 `https://steward-production.up.railway.app`）。
6. （可选）**Variables** 里加 `DEEPSEEK_API_KEY` 启用真实大模型。
7. 同 A5 验证步骤。

---

## 部署后自检清单

- [ ] 公网 URL 在浏览器可直接打开（显示 Steward 控制台页面）
- [ ] 提交任务后出现 `git push` 审批卡片，点批准后流程走通
- [ ] URL 已写进 README（交付清单 §五 #9）
- [ ] 若注入真实 key：任务能经 DeepSeek 完成（需真实 key，会产生少量费用）
