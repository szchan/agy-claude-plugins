<div align="center">

<img src="../../assets/logo.svg" width="84" alt="Claude Plugins for Antigravity" />

<h1>Claude Plugins for Antigravity</h1>

<p>在 Google Antigravity 中直接瀏覽、檢測並安裝 Claude Code 外掛生態 — 涵蓋桌面端、對話與終端機。</p>

<p>
  <a href="https://github.com/szchan/agy-claude-plugins/releases"><img src="https://img.shields.io/github/v/release/szchan/agy-claude-plugins?label=Release&color=D97757" alt="Release" /></a>
  <a href="https://github.com/szchan/agy-claude-plugins/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/szchan/agy-claude-plugins/ci.yml?branch=main&label=CI" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node.js >= 22" />
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-555" alt="macOS | Windows | Linux" />
  <a href="https://slsa.dev/"><img src="https://img.shields.io/badge/SLSA-Build%20Provenance-4A90E2" alt="SLSA Build Provenance" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue" alt="License: MIT" /></a>
</p>

<p>
  <a href="../../README.md">English</a> ·
  <a href="../../README_cn.md">简体中文</a> ·
  <strong>繁體中文</strong> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.ko.md">한국어</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.fr.md">Français</a> ·
  <a href="./README.de.md">Deutsch</a>
</p>

<p>
  <a href="#快速開始">快速開始</a> ·
  <a href="#核心亮點">核心亮點</a> ·
  <a href="#日常使用">日常使用</a> ·
  <a href="#自動適配說明">自動適配</a> ·
  <a href="#自動更新與安全驗證">更新與安全</a> ·
  <a href="#終端機-cliagy-cpm與-shell-整合">終端機 CLI</a> ·
  <a href="#常見問題">常見問題</a>
</p>

<br />
<img src="../images/marketplace.png" alt="Antigravity Desktop 中的 Claude Plugins 側邊欄介面" width="100%" />

</div>

---

## 三種同步使用方式

無論你習慣圖形介面、對話互動還是指令列，市場清單與已安裝外掛狀態都在三端即時同步：

| 使用入口 | 適合場景 | 你可以做什麼 |
| :--- | :--- | :--- |
| **Antigravity 桌面左側邊欄（`Claude Plugins`）** *（推薦）* | 視覺化瀏覽與一鍵管理 | 預載官方與社群市場、**+ Add Plugin**（跨市場搜尋或直裝 Git／本機目錄）、安裝前相容性預覽、一鍵啟用／停用／解除安裝、**Settings** 自動更新與 8 國語言介面 |
| **對話內斜線指令（`/claude-plugin`、`/claude-marketplace`）** | 不離開目前對話直接管理外掛 | 在桌面端對話或 `agy` TUI 中用自然語言請 AI 搜尋市場、檢查相容性、新增自訂來源或直接安裝外掛 |
| **終端機 CLI（`agy-cpm`）+ 選用 `agy` 捷徑整合** | 腳本自動化、指令列工作流與環境診斷 | 跨平台 CLI（`macOS` / `Windows` / `Linux`），啟用選用 Shell 包裝後可直接使用 `agy plugin marketplace ...` 與 `agy plugin install <plugin>@<marketplace>` |

---

## 核心亮點

- **開箱即用的官方與社群市場**：預載 **Claude Official**（`anthropics/claude-plugins-official`）與 **Claude Community**（`anthropics/claude-plugins-community`），並支援新增任意 GitHub、JSON URL 或本機目錄作為自訂市場。
- **任意來源直接安裝（`+ Add Plugin`）**：無須市場收錄，直接輸入 GitHub 儲存庫（`owner/repo`）、Git URL、指定分支／Tag／Commit SHA、子目錄路徑或本機資料夾即可預覽並安裝。
- **安裝前相容性檢測與衝突防護**：安裝前顯示內含的 Skills、指令、子代理、MCP 伺服器、Hooks 與所需環境變數；若偵測到與現有 Antigravity 外掛同名，自動加上 `cc-` 前綴避免覆蓋。
- **8 國語言自動跟隨**：桌面端介面自動同步 Antigravity 語言設定（未設定時回退系統語言與英文），支援繁體中文、简体中文、English、日本語、한국어、Español、Français、Deutsch。
- **原生一致的 Antigravity 視覺體驗**：自動跟隨 Antigravity 的淺色 / 深色主題與配色風格切換，與宿主介面渾然一體。
- **抗供應鏈攻擊的安全安裝與自動更新**：採用 [SLSA Build Provenance](https://slsa.dev/) 抗供應鏈攻擊技術保護每次安裝與更新；預設每 6 小時背景檢查 GitHub Releases，透過頂部輕提示條通知重啟套用，並可隨時在 **Settings** 中自訂。

---

## 快速開始

**環境需求**：**Antigravity Desktop / CLI（`agy`）**、**Node.js 22+**、**Git**。

### 方式一：讓你的 Antigravity 代理直接幫你安裝 *（最簡單）*

複製下面這句話並傳送給你的 Antigravity：

```text
幫我安裝這個 Antigravity 外掛：https://github.com/szchan/agy-claude-plugins
```

### 方式二：終端機一鍵安裝腳本

**macOS / Linux（`bash` / `zsh`）：**

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

**Windows（`PowerShell`）：**

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

> `--with-cli` 會將 `agy-cpm` 加入終端機 `PATH`；`--with-shim` 會同時啟用 `agy plugin marketplace ...` 與 `agy plugin install <plugin>@<marketplace>` 捷徑整合。如果只需要桌面側邊欄與對話內指令，可省略這兩個參數。

<details>
<summary>進階安裝參數、手動安裝 Release <code>.zip</code> 或從原始碼建置</summary>

#### 安裝腳本可選參數

- **安裝指定版本**：`--version <x.y.z>`（macOS/Linux）或 `-Version <x.y.z>`（Windows）
- **從指定 GitHub 分支或標籤原始碼安裝**：`--ref <branch|tag>`（例如 `--ref develop`）或 `-Ref <branch|tag>`
- **略過 SLSA 來源驗證** *（不建議）*：`--skip-attestation` 或 `-SkipAttestation`

#### 從 GitHub Release `.zip` 手動安裝

```bash
# 選用：使用 GitHub CLI 驗證 SLSA 建置來源證明
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

#### 從原始碼建置安裝

```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

</details>

### 安裝後 3 步上手

1. 在 Antigravity Desktop 左側邊欄點擊 **Claude Plugins** 開啟介面。
2. 瀏覽 **Claude Official** / **Claude Community**，透過搜尋或分類篩選找到外掛，或點擊右上角 **+ Add Plugin** 從 Git 儲存庫／本機目錄直接安裝。
3. 檢視安裝前相容性預覽，確認無誤後點擊 **Install**。

---

## 日常使用

### 桌面端側邊欄（`Claude Plugins`）

- **瀏覽與篩選**：在 **Claude Official**、**Claude Community**、自訂市場分頁與 **Installed**（已安裝）之間切換，支援關鍵字即時搜尋與分類標籤篩選。
- **新增自訂市場（`+ Add Marketplace`）**：輸入 GitHub `owner/repo`、GitHub 儲存庫連結、原始 `marketplace.json` 連結或本機資料夾路徑即可加入。
- **安裝任意外掛（`+ Add Plugin`）**：
  - **From Marketplace**：點擊 **Search All** 跨所有已加入市場一鍵搜尋，或直接輸入 `<plugin>@<marketplace>`。
  - **Direct Source (Git / Local)**：輸入 GitHub `owner/repo`、Git/SSH 儲存庫位址或本機目錄，支援指定分支／Tag／Commit SHA、子目錄路徑與自訂安裝名稱，先預覽相容性再安裝。
- **管理已安裝外掛**：在 **Installed** 分頁一鍵啟用／停用或解除安裝。

| 從市場或 Git / 本機直裝外掛 | 安裝前相容性預覽 |
| :---: | :---: |
| <img src="../images/add-plugin.png" alt="Add Claude Plugin 視窗：支援跨市場搜尋與 Git / 本機直裝" width="100%" /> | <img src="../images/compat-preview.png" alt="安裝前相容性預覽視窗" width="100%" /> |

### 對話中使用（`/claude-plugin` 與 `/claude-marketplace`）

在 Antigravity 桌面對話或 `agy` TUI 中直接傳送指令：

```text
/claude-plugin 在 claude-plugins-official 搜尋 code review 相關外掛
```

```text
/claude-plugin 檢查並安裝 owner/my-claude-plugin 的 main 分支
```

```text
/claude-marketplace 新增 anthropics/skills
```

---

## 自動適配說明

預覽或安裝 Claude Code 外掛時，適配器會自動將其轉換為符合 Antigravity 規範的外掛，並提前提示所有相容性細節：

| Claude 外掛元件 | 在 Antigravity 中的處理方式 |
| :--- | :--- |
| **清單與名稱衝突** | 自動產生 Antigravity `plugin.json`；若發現與既有外掛同名，預設自動加上 `cc-` 前綴（也可在預覽時自訂名稱）。 |
| **Skills 與斜線指令** | 規範化 `skills/*/SKILL.md` 中繼資料，並將 `commands/*.md` 斜線指令自動轉換為 Antigravity Skills。 |
| **子代理（`agents/*.md`）** | 將 Claude 工具權限（`Read`、`Edit`、`Write`、`Bash`、`WebSearch` 等）對應為 Antigravity 原生工具，並對內建代理同名衝突自動加 `cc-` 前綴。 |
| **規則與 `CLAUDE.md`** | 遷移 `rules/` 目錄，並將 `CLAUDE.md` 轉換為帶有 `trigger: always_on` 的 `rules/claude.md`。 |
| **MCP 伺服器（`.mcp.json`）** | 轉換為 `mcp_config.json`，將 `${CLAUDE_PLUGIN_ROOT}` 改寫為 `${PLUGIN_ROOT}`，擷取 `${VAR}` 為可設定變數，並透過 `mcp-remote` 橋接舊版 SSE 伺服器。 |
| **Hooks（`hooks/hooks.json`）** | 遷移至外掛根目錄 `hooks.json` 並改寫路徑變數，若包含 Claude 專用工具比對器會顯示提醒。 |
| **LSP 設定（`.lsp.json`）** | 自動略過並輸出提醒（Antigravity 不載入 Claude Code 專用的 LSP 定義）。 |

**安裝前預覽中的 4 種相容性狀態：**
- **`native`** — 無需調整，原生相容。
- **`adapted`** — 已自動完成格式或工具對應轉換。
- **`partial`** — 核心功能可用，但有輕微提醒（如自動加 `cc-` 前綴、SSE 橋接、Claude 專用 hook 比對器或略過 LSP 設定）。
- **`unsupported`** — 缺少可用元件或存在阻擋安裝的設定錯誤。

---

## 自動更新與安全驗證

- **背景自動更新**：外掛預設每 **6 小時**自動檢查 GitHub Releases；發現新版時自動下載驗證並完成更新，並在桌面端頂部顯示輕提示條提醒你重啟 Antigravity 套用。
- **隨時自訂**：點擊 **Claude Plugins** 頂部 **Settings**（或執行 `agy-cpm config`）即可手動檢查更新、開啟／關閉自動檢查或自動更新，以及調整檢查間隔（`1 小時` 至 `3 天`）。

<details>
<summary>下載與自更新的安全驗證機制（SHA-256 + SLSA Build Provenance）</summary>

每個官方 Release `.zip` 皆由 GitHub Actions 自動建置，並附帶 `SHA256SUMS.txt`、版本清單 `latest.json` 以及 Sigstore **SLSA Build Provenance** 來源證明檔案（`*.sigstore.json`）。

一鍵安裝腳本（`install.sh` / `install.ps1`）與內建自更新器均採用嚴格失敗關閉（fail-closed）策略，強制驗證 **SHA-256** 與 **SLSA 建置來源證明**（優先使用 `gh attestation verify`、`cosign` 或內建 Node `sigstore` 驗證器），並嚴格綁定本儲存庫的發布工作流與版本標籤。

你也可以隨時使用 GitHub CLI 手動驗證下載的 Release 壓縮檔：

```bash
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins
```

</details>

---

## 終端機 CLI（`agy-cpm`）與 Shell 整合

> **最省心的設定方式**：直接在 Antigravity Desktop 的 **Claude Plugins** 頁面點擊右上角 **CLI Setup**，即可一鍵複製對應系統的完整設定指令（支援 **macOS / Linux**、**Windows PowerShell** 與 **Fish**）。

<details>
<summary>手動設定 PATH、Shell 包裝函式與共用狀態目錄</summary>

#### macOS / Linux（`zsh` / `bash` / `fish`）

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# 選用：啟用 `agy plugin marketplace ...` 與 `agy plugin install <p>@<mp>`
eval "$(agy-cpm shell-init zsh)"   # 或 bash
# Fish: agy-cpm shell-init fish | source
```

#### Windows（`PowerShell`）

```powershell
# 將 agy-cpm 加入使用者層級 PATH
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# 選用：寫入 $PROFILE 以啟用 `agy plugin marketplace ...` 與 `agy plugin install <p>@<mp>`
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

#### 共用狀態目錄

桌面端側邊欄、對話內指令與 `agy-cpm` 共用同一份設定與快取目錄：
- **macOS / Linux**：`~/.config/agy-claude-plugins/`（或 `$XDG_CONFIG_HOME/agy-claude-plugins/`）
- **Windows**：`%APPDATA%\agy-claude-plugins\`
- 可透過環境變數 `AGY_CPM_DATA_DIR` 覆寫預設路徑。

</details>

### 常用 CLI 指令速查

```bash
# 市場管理
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm marketplace remove <id>

# 搜尋、預覽與安裝（支援市場外掛及 Git／本機直裝）
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm install owner/claude-plugin --ref main --subpath plugins/demo
agy-cpm install ./my-local-plugin --name custom-plugin --dry-run

# 管理已安裝外掛
agy-cpm list
agy-cpm enable code-review
agy-cpm disable code-review
agy-cpm uninstall code-review

# 更新、設定與診斷
agy-cpm self-update [--check]
agy-cpm config [list | get <key> | set <key> <value> | reset]
agy-cpm doctor
```

---

## 常見問題

<details>
<summary><strong>安裝後的 MCP 外掛需要 API Key 或環境變數，應該在哪裡填寫？</strong></summary>

安裝前預覽視窗會列出該外掛所需的 MCP 環境變數。安裝完成後，前往 Antigravity 中對應外掛的 **Customizations** 頁面即可填寫這些變數。

</details>

<details>
<summary><strong>為什麼安裝後的外掛名稱前面多了一個 <code>cc-</code>？</strong></summary>

當 Antigravity 中已存在同名外掛（或內建子代理）時，Claude Plugins 會自動加上 `cc-` 前綴以防止覆蓋既有設定。你可以在安裝前預覽視窗中修改目標名稱，或在 CLI 中使用 `--name <自訂名稱>` / `--no-prefix`。

</details>

<details>
<summary><strong>如何切換介面語言或關閉自動更新？</strong></summary>

桌面端介面會自動跟隨 Antigravity 語言（支援 8 種語言，其他語言自動回退為英文）。如需調整或關閉自動更新，請點擊 **Claude Plugins** 頂部 **Settings**，或在終端機執行 `agy-cpm config set autoUpdate false`。

</details>

<details>
<summary><strong>遇到異常時如何快速排查環境問題？</strong></summary>

在終端機執行 `agy-cpm doctor`，即可檢查作業系統、Node.js 版本、`agy` CLI 路徑、`git`、`settings.json` 與共用狀態目錄狀態。

</details>

---

## 參與貢獻、專案文件與授權條款

- **貢獻指南**：[CONTRIBUTE.md](../../CONTRIBUTE.md) — 本機開發、UI 熱除錯、跨平台規範與發布流程
- **更新日誌**：[CHANGELOG.md](../../CHANGELOG.md) — 版本變更紀錄
- **產品規格與架構文件**：[docs/spec.md](../spec.md) · [docs/design.md](../design.md) · [AGENTS.md](../../AGENTS.md)
- **開源授權**：[MIT](../../LICENSE)
