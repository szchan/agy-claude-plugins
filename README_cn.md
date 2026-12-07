<div align="center">

<img src="./assets/logo.svg" width="84" alt="Claude Plugins for Antigravity" />

<h1>Claude Plugins for Antigravity</h1>

<p>在 Google Antigravity 中直接浏览、检测并安装 Claude Code 插件生态 — 覆盖桌面端、对话与终端。</p>

<p>
  <a href="https://github.com/szchan/agy-claude-plugins/releases"><img src="https://img.shields.io/github/v/release/szchan/agy-claude-plugins?label=Release&color=D97757" alt="Release" /></a>
  <a href="https://github.com/szchan/agy-claude-plugins/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/szchan/agy-claude-plugins/ci.yml?branch=main&label=CI" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node.js >= 22" />
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-555" alt="macOS | Windows | Linux" />
  <a href="https://slsa.dev/"><img src="https://img.shields.io/badge/SLSA-Build%20Provenance-4A90E2" alt="SLSA Build Provenance" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue" alt="License: MIT" /></a>
</p>

<p>
  <a href="./README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="./docs/i18n/README.zh-TW.md">繁體中文</a> ·
  <a href="./docs/i18n/README.ja.md">日本語</a> ·
  <a href="./docs/i18n/README.ko.md">한국어</a> ·
  <a href="./docs/i18n/README.es.md">Español</a> ·
  <a href="./docs/i18n/README.fr.md">Français</a> ·
  <a href="./docs/i18n/README.de.md">Deutsch</a>
</p>

<p>
  <a href="#快速开始">快速开始</a> ·
  <a href="#核心亮点">核心亮点</a> ·
  <a href="#日常使用">日常使用</a> ·
  <a href="#自动适配说明">自动适配</a> ·
  <a href="#自动更新与安全校验">更新与安全</a> ·
  <a href="#终端-cliagy-cpm与-shell-集成">终端 CLI</a> ·
  <a href="#常见问题">常见问题</a>
</p>

<br />
<img src="./docs/images/marketplace.png" alt="Antigravity Desktop 中的 Claude Plugins 侧边栏界面" width="100%" />

</div>

---

## 三种同步使用方式

无论你习惯图形界面、对话交互还是命令行，市场列表与已安装插件状态都在三端实时同步：

| 使用入口 | 适合场景 | 你可以做什么 |
| :--- | :--- | :--- |
| **Antigravity 桌面左侧边栏（`Claude Plugins`）** *（推荐）* | 可视化浏览与一键管理 | 预置官方与社区市场、**+ Add Plugin**（跨市场搜索或直装 Git/本地目录）、安装前兼容性预览、一键启用/停用/卸载、**Settings** 自动更新与 8 国语言界面 |
| **对话内斜杠命令（`/claude-plugin`、`/claude-marketplace`）** | 不离开当前对话直接管理插件 | 在桌面端对话或 `agy` TUI 中用自然语言让 AI 搜索市场、检测兼容性、添加自定义源或直接安装插件 |
| **终端 CLI（`agy-cpm`）+ 可选 `agy` 快捷集成** | 脚本自动化、命令行工作流与环境诊断 | 跨平台 CLI（`macOS` / `Windows` / `Linux`），可选开启 Shell 包装后直接使用 `agy plugin marketplace ...` 与 `agy plugin install <plugin>@<marketplace>` |

---

## 核心亮点

- **开箱即用的官方与社区市场**：预置 **Claude Official**（`anthropics/claude-plugins-official`）和 **Claude Community**（`anthropics/claude-plugins-community`），并支持添加任意 GitHub、JSON URL 或本地目录作为自定义市场。
- **任意来源直装（`+ Add Plugin`）**：无需市场收录，直接输入 GitHub 仓库（`owner/repo`）、Git URL、指定分支/Tag/Commit SHA、子目录路径或本地文件夹即可预览并安装。
- **安装前兼容性检测与冲突保护**：安装前展示包含的 Skills、命令、子智能体、MCP 服务器、Hooks 及所需环境变量；若检测到与现有 Antigravity 插件重名，自动添加 `cc-` 前缀避免覆盖。
- **8 国语言自动跟随**：桌面端界面自动同步 Antigravity 语言设置（缺失时回退系统语言与英文），支持简体中文、繁體中文、English、日本語、한국어、Español、Français、Deutsch。
- **原生一致的 Antigravity 视觉体验**：自动跟随 Antigravity 的亮色 / 暗色主题与配色风格切换，与宿主界面浑然一体。
- **抗供应链攻击的安全安装与自动更新**：采用 [SLSA Build Provenance](https://slsa.dev/) 抗供应链攻击技术保护每次安装与更新；默认每 6 小时后台检查 GitHub Releases，通过顶部轻提示条通知重启生效，并可随时在 **Settings** 中自定义。

---

## 快速开始

**环境要求**：**Antigravity Desktop / CLI（`agy`）**、**Node.js 22+**、**Git**。

### 方式一：让你的 Antigravity 智能体直接帮你安装 *（最简单）*

复制下面这句话发送给你的 Antigravity：

```text
帮我安装这个 Antigravity 插件：https://github.com/szchan/agy-claude-plugins
```

### 方式二：终端一键安装脚本

**macOS / Linux（`bash` / `zsh`）：**

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

**Windows（`PowerShell`）：**

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

> `--with-cli` 会把 `agy-cpm` 加入终端 `PATH`；`--with-shim` 会同时启用 `agy plugin marketplace ...` 与 `agy plugin install <plugin>@<marketplace>` 快捷集成。如果只需要桌面侧边栏和对话内命令，可去掉这两个参数。

<details>
<summary>进阶安装参数、手动安装 Release <code>.zip</code> 或从源码构建</summary>

#### 安装脚本可选参数

- **安装指定版本**：`--version <x.y.z>`（macOS/Linux）或 `-Version <x.y.z>`（Windows）
- **从指定 GitHub 分支或标签源码安装**：`--ref <branch|tag>`（如 `--ref develop`）或 `-Ref <branch|tag>`
- **跳过 SLSA 来源校验** *（不推荐）*：`--skip-attestation` 或 `-SkipAttestation`

#### 从 GitHub Release `.zip` 手动安装

```bash
# 可选：使用 GitHub CLI 校验 SLSA 构建来源证明
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

#### 从源码构建安装

```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

</details>

### 安装后 3 步上手

1. 在 Antigravity Desktop 左侧边栏点击 **Claude Plugins** 打开界面。
2. 浏览 **Claude Official** / **Claude Community**，通过搜索或分类筛选找到插件，或点击右上角 **+ Add Plugin** 从 Git 仓库/本地目录直接安装。
3. 查看安装前兼容性预览，确认无误后点击 **Install**。

---

## 日常使用

### 桌面端侧边栏（`Claude Plugins`）

- **浏览与筛选**：在 **Claude Official**、**Claude Community**、自定义市场标签页与 **Installed**（已安装）之间切换，支持关键词实时搜索与分类标签筛选。
- **添加自定义市场（`+ Add Marketplace`）**：输入 GitHub `owner/repo`、GitHub 仓库链接、原始 `marketplace.json` 链接或本地文件夹路径即可接入。
- **安装任意插件（`+ Add Plugin`）**：
  - **From Marketplace**：点击 **Search All** 跨所有已添加市场一键搜索，或直接输入 `<plugin>@<marketplace>`。
  - **Direct Source (Git / Local)**：输入 GitHub `owner/repo`、Git/SSH 仓库地址或本地目录，支持指定分支/Tag/Commit SHA、子目录路径与自定义安装名称，先预览兼容性再安装。
- **管理已安装插件**：在 **Installed** 标签页一键启用/停用或卸载。

| 从市场或 Git / 本地直装插件 | 安装前兼容性预览 |
| :---: | :---: |
| <img src="./docs/images/add-plugin.png" alt="Add Claude Plugin 弹窗：支持跨市场搜索与 Git / 本地直装" width="100%" /> | <img src="./docs/images/compat-preview.png" alt="安装前兼容性预览弹窗" width="100%" /> |

### 对话中使用（`/claude-plugin` 与 `/claude-marketplace`）

在 Antigravity 桌面对话或 `agy` TUI 中直接发送指令：

```text
/claude-plugin 在 claude-plugins-official 里搜索 code review 相关插件
```

```text
/claude-plugin 检查并安装 owner/my-claude-plugin 的 main 分支
```

```text
/claude-marketplace 添加 anthropics/skills
```

---

## 自动适配说明

在预览或安装 Claude Code 插件时，适配器会自动将其转换为符合 Antigravity 规范的插件，并提前提示所有兼容性细节：

| Claude 插件组件 | 在 Antigravity 中的处理方式 |
| :--- | :--- |
| **清单与名称冲突** | 自动生成 Antigravity `plugin.json`；若发现与已有插件同名，默认自动添加 `cc-` 前缀（也可在预览时自定义名称）。 |
| **Skills 与斜杠命令** | 规范化 `skills/*/SKILL.md` 元数据，并将 `commands/*.md` 斜杠命令自动转换为 Antigravity Skills。 |
| **子智能体（`agents/*.md`）** | 将 Claude 工具权限（`Read`、`Edit`、`Write`、`Bash`、`WebSearch` 等）映射为 Antigravity 原生工具，并对内置智能体同名冲突自动加 `cc-` 前缀。 |
| **规则与 `CLAUDE.md`** | 迁移 `rules/` 目录，并将 `CLAUDE.md` 转换为带 `trigger: always_on` 的 `rules/claude.md`。 |
| **MCP 服务器（`.mcp.json`）** | 转换为 `mcp_config.json`，将 `${CLAUDE_PLUGIN_ROOT}` 重写为 `${PLUGIN_ROOT}`，提取 `${VAR}` 为可配置变量，并通过 `mcp-remote` 桥接旧版 SSE 服务器。 |
| **Hooks（`hooks/hooks.json`）** | 迁移到插件根目录 `hooks.json` 并重写路径变量，若包含 Claude 专用工具匹配器会给出提示。 |
| **LSP 配置（`.lsp.json`）** | 自动跳过并输出提示（Antigravity 不加载 Claude Code 专用的 LSP 定义）。 |

**安装前预览中的 4 种兼容性状态：**
- **`native`** — 无需调整，原生兼容。
- **`adapted`** — 已自动完成格式或工具映射转换。
- **`partial`** — 核心功能可用，但存在轻微提示（如自动加 `cc-` 前缀、SSE 桥接、Claude 专用 hook 匹配器或忽略 LSP 配置）。
- **`unsupported`** — 缺少可用组件或存在阻止安装的配置错误。

---

## 自动更新与安全校验

- **后台自动更新**：插件默认每 **6 小时**自动检查 GitHub Releases；发现新版时自动下载校验并完成更新，并在桌面端顶部显示轻提示条提醒你重启 Antigravity 生效。
- **随时自定义**：点击 **Claude Plugins** 顶部 **Settings**（或使用 `agy-cpm config`）即可手动检查更新、开启/关闭自动检查或自动更新，以及调整检查间隔（`1 小时` 至 `3 天`）。

<details>
<summary>下载与自更新的安全校验机制（SHA-256 + SLSA Build Provenance）</summary>

每个官方 Release `.zip` 均由 GitHub Actions 自动构建，并附带 `SHA256SUMS.txt`、版本清单 `latest.json` 以及 Sigstore **SLSA Build Provenance** 来源证明文件（`*.sigstore.json`）。

一键安装脚本（`install.sh` / `install.ps1`）与内置自更新器均采用严格失败关闭（fail-closed）策略，强制校验 **SHA-256** 与 **SLSA 构建来源证明**（优先使用 `gh attestation verify`、`cosign` 或内置 Node `sigstore` 校验器），并严格绑定本仓库的发布工作流与版本标签。

你也可以随时使用 GitHub CLI 手动校验下载的 Release 压缩包：

```bash
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins
```

</details>

---

## 终端 CLI（`agy-cpm`）与 Shell 集成

> **最省心的配置方式**：直接在 Antigravity Desktop 的 **Claude Plugins** 页面点击右上角 **CLI Setup**，即可一键复制对应系统的完整配置命令（支持 **macOS / Linux**、**Windows PowerShell** 与 **Fish**）。

<details>
<summary>手动配置 PATH、Shell 包装函数与共享状态目录</summary>

#### macOS / Linux（`zsh` / `bash` / `fish`）

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# 可选：启用 `agy plugin marketplace ...` 与 `agy plugin install <p>@<mp>`
eval "$(agy-cpm shell-init zsh)"   # 或 bash
# Fish: agy-cpm shell-init fish | source
```

#### Windows（`PowerShell`）

```powershell
# 将 agy-cpm 添加到用户级 PATH
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# 可选：写入 $PROFILE 以启用 `agy plugin marketplace ...` 与 `agy plugin install <p>@<mp>`
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

#### 共享状态目录

桌面端侧边栏、对话内命令与 `agy-cpm` 共享同一份配置和缓存目录：
- **macOS / Linux**：`~/.config/agy-claude-plugins/`（或 `$XDG_CONFIG_HOME/agy-claude-plugins/`）
- **Windows**：`%APPDATA%\agy-claude-plugins\`
- 可通过环境变量 `AGY_CPM_DATA_DIR` 覆盖默认路径。

</details>

### 常用 CLI 命令速查

```bash
# 市场管理
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm marketplace remove <id>

# 搜索、预览与安装（支持市场插件及 Git/本地直装）
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm install owner/claude-plugin --ref main --subpath plugins/demo
agy-cpm install ./my-local-plugin --name custom-plugin --dry-run

# 管理已安装插件
agy-cpm list
agy-cpm enable code-review
agy-cpm disable code-review
agy-cpm uninstall code-review

# 更新、配置与诊断
agy-cpm self-update [--check]
agy-cpm config [list | get <key> | set <key> <value> | reset]
agy-cpm doctor
```

---

## 常见问题

<details>
<summary><strong>安装后的 MCP 插件需要 API Key 或环境变量，应该在哪里填写？</strong></summary>

安装前预览窗口会列出该插件所需的 MCP 环境变量。安装完成后，前往 Antigravity 中对应插件的 **Customizations** 页面即可填写这些变量。

</details>

<details>
<summary><strong>为什么安装后的插件名称前面多了一个 <code>cc-</code>？</strong></summary>

当 Antigravity 中已存在同名插件（或内置子智能体）时，Claude Plugins 会自动添加 `cc-` 前缀以防止覆盖现有配置。你可以在安装前预览弹窗中修改目标名称，或在 CLI 中使用 `--name <自定义名称>` / `--no-prefix`。

</details>

<details>
<summary><strong>如何切换界面语言或关闭自动更新？</strong></summary>

桌面端界面会自动跟随 Antigravity 语言（支持 8 种语言，其他语言自动回退为英文）。如需调整或关闭自动更新，请点击 **Claude Plugins** 顶部 **Settings**，或在终端执行 `agy-cpm config set autoUpdate false`。

</details>

<details>
<summary><strong>遇到异常时如何快速排查环境问题？</strong></summary>

在终端运行 `agy-cpm doctor`，即可检查操作系统、Node.js 版本、`agy` CLI 路径、`git`、`settings.json` 与共享状态目录状态。

</details>

---

## 参与贡献、项目文档与许可证

- **贡献指南**：[CONTRIBUTE.md](./CONTRIBUTE.md) — 本地开发、UI 热调试、跨平台规范与发版流程
- **更新日志**：[CHANGELOG.md](./CHANGELOG.md) — 版本变更记录
- **产品规格与架构文档**：[docs/spec.md](./docs/spec.md) · [docs/design.md](./docs/design.md) · [AGENTS.md](./AGENTS.md)
- **开源协议**：[MIT](./LICENSE)
