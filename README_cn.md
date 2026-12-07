# Claude Plugins for Antigravity (`agy-claude-plugins`)

[English](./README.md) | 简体中文

将 **Claude Code Plugin Marketplace** 生态完整引入 **Google Antigravity**（Desktop 桌面端与 CLI），原生支持 **macOS、Windows、Linux**，通过同一个插件提供三端同步的统一体验：

1. **Antigravity Desktop 左侧边栏（“Claude Plugins”）** — 全屏 MCP App，默认预置 **Claude Official**（`anthropics/claude-plugins-official`）与 **Claude Community**（`anthropics/claude-plugins-community`），支持添加自定义 Marketplace、搜索与分类筛选、安装前兼容性预览，以及一键安装 / 启用 / 停用 / 卸载。
2. **对话内 Skills** — 在 Antigravity Desktop 对话与 `agy` TUI 中直接使用 `/claude-marketplace` 和 `/claude-plugin`。
3. **终端 CLI（`agy-cpm`）+ 可选 `agy` Shell Shim** — 提供跨平台独立 CLI（`agy-cpm`，Windows 下附带 `agy-cpm.cmd` / `agy-cpm.ps1`），并支持按需开启 Shell 包装函数（`zsh` / `bash` / `fish` / `powershell`），在终端中直接使用 `agy plugin marketplace add ...` 和 `agy plugin install <plugin>@<marketplace>`。

---

## 环境要求

- **Node.js >= 22**
- **Git**（用于拉取 `git-subdir` 与 Git 仓库形式的 Claude 插件）
- **Antigravity Desktop / CLI（`agy`）**

---

## 安装方式

### 方式一：一键安装脚本（macOS / Linux）

安装脚本默认会通过 `latest.json` 下载最新正式 GitHub Release `.zip`，校验其 SHA-256 哈希，并强制执行 **SLSA Build Provenance** 来源证明校验（优先 `gh attestation verify`、`cosign` 或 Node `sigstore` 回退校验）：

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

- 如需安装指定版本，可传入 `--version <x.y.z>`。
- 如需直接从 GitHub 指定分支或源码安装（非 Release），可传入 `--ref <branch|tag>`（如 `--ref develop`）。
- 仅在明确需要跳过 SLSA 构建来源校验时传入 `--skip-attestation`（不推荐）。
- 如果只需要 Desktop 侧边栏、对话内 Skills 和独立的 `agy-cpm` CLI，去掉 `--with-shim`。
- 如果只需要 Antigravity Desktop 插件和 Skills，去掉 `--with-cli`。

### 方式二：一键安装脚本（Windows PowerShell）

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

- 支持 `-Version <x.y.z>` 安装指定 Release，或 `-Ref <branch|tag>` 从源码分支安装（也可传入 `-SkipAttestation` 跳过 SLSA 来源校验）。

### 方式三：通过 GitHub Release `.zip` 或 `git clone` 安装

**从 Release 压缩包安装（`claude-plugins-vX.Y.Z.zip`）：**
```bash
# 可选：使用 GitHub CLI 校验 SLSA 构建来源证明
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

**从源码安装（`git clone`）：**
```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

安装完成后：
- 在 Antigravity Desktop 左侧边栏点击 **Claude Plugins** 打开管理界面；
- 或在任意对话中使用 `/claude-plugin` / `/claude-marketplace`。

---

## 终端 CLI（`agy-cpm`）与 Shell Shim 配置

你可以在 Desktop 侧边栏 **Claude Plugins** 页面右上角点击 **CLI Setup** 一键复制当前系统对应的配置命令，也可以按下方手动配置：

### macOS / Linux（`zsh` / `bash` / `fish`）

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# 可选：启用 `agy plugin marketplace add` 与 `agy plugin install <plugin>@<claude-mp>`
eval "$(agy-cpm shell-init zsh)"   # 或 bash
# Fish: agy-cpm shell-init fish | source
```

### Windows（PowerShell）

```powershell
# 添加到用户级 PATH（持久生效）
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# 可选：写入 $PROFILE 以启用 `agy plugin marketplace` 与 `agy plugin install <p>@<mp>`
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

### 常用 CLI 命令

```bash
agy-cpm doctor                         # 诊断 OS、Node、agy CLI、git、配置文件与共享状态目录
agy-cpm self-update [--check]          # 检查或安装经 SLSA 校验的插件自更新
agy-cpm config [list|get|set|reset]    # 查看或修改 settings.json（autoCheckUpdates、autoUpdate、interval）
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm disable code-review
agy-cpm enable code-review
agy-cpm uninstall code-review
```

### 共享状态目录

Desktop 侧边栏、对话 Skills 与终端 CLI 共享同一份状态与缓存数据：
- **macOS / Linux**：`~/.config/agy-claude-plugins/`（或 `$XDG_CONFIG_HOME/agy-claude-plugins/`）
- **Windows**：`%APPDATA%\agy-claude-plugins\`
- 可通过环境变量 `AGY_CPM_DATA_DIR` 覆盖默认路径。

---

## Claude → Antigravity 自动适配说明

安装 Claude 插件时，适配器会自动完成以下转换与检查：
- 生成符合 Antigravity 规范的 `plugin.json`，并在检测到与现有非 CPM 插件重名时自动加 `cc-` 前缀避免冲突。
- 规范化 `skills/*/SKILL.md` 的 YAML frontmatter，并将 `commands/*.md` 斜杠命令转换为 Antigravity Skills。
- 将 Claude Subagent 工具权限（`Read` / `Edit` / `Write` / `Bash` / `WebSearch`）映射为 Antigravity 原生工具（`read_file` / `edit_file` / `write_file` / `run_command` / `search_web`）。
- 将 `.mcp.json` / 内联 `mcpServers` 转换为 `mcp_config.json`，把 `${CLAUDE_PLUGIN_ROOT}` 重写为 `${PLUGIN_ROOT}`，提取 `${VAR}` 为显式 `variables`，并使用 `mcp-remote` 桥接旧版 SSE 服务器。
- 将 `hooks/hooks.json` 迁移到根目录 `hooks.json`，并对 Claude 专用 hook 匹配器或暂不支持的 LSP 配置输出兼容性提示。

---

## 参与贡献

欢迎提交 Issue 与 PR！本地开发、UI 热调试、跨平台规范及发版流程请参阅 [CONTRIBUTE.md](./CONTRIBUTE.md)。

## 项目文档

- [docs/spec.md](./docs/spec.md) — 产品功能规格、工具/CLI 契约与 Claude → Antigravity 适配规则
- [docs/design.md](./docs/design.md) — 架构设计、MCP App 集成方式与跨平台工程实现细节
- [AGENTS.md](./AGENTS.md) — 面向 AI Coding Agent 的维护规范与核心约束

## 许可证

[MIT](./LICENSE)
