<div align="center">

<img src="../../assets/logo.svg" width="84" alt="Claude Plugins for Antigravity" />

<h1>Claude Plugins for Antigravity</h1>

<p>Google Antigravity のデスクトップ・チャット・ターミナルから、Claude Code プラグインを直接検索・互換性チェック・インストール。</p>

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
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <strong>日本語</strong> ·
  <a href="./README.ko.md">한국어</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.fr.md">Français</a> ·
  <a href="./README.de.md">Deutsch</a>
</p>

<p>
  <a href="#クイックスタート">クイックスタート</a> ·
  <a href="#主な特長">主な特長</a> ·
  <a href="#使い方">使い方</a> ·
  <a href="#自動変換の仕組み">互換性と自動変換</a> ·
  <a href="#自動アップデートとセキュリティ">アップデートと安全性</a> ·
  <a href="#ターミナル-cliagy-cpmとシェル連携">ターミナル CLI</a> ·
  <a href="#よくある質問faq">FAQ</a>
</p>

<br />
<img src="../images/marketplace.png" alt="Antigravity Desktop 内の Claude Plugins サイドバー画面" width="100%" />

</div>

---

## 同期された 3 つの使い方

どの画面から追加したマーケットプレイスやインストール済みプラグインも、3 つすべてで即座に同期されます：

| インターフェース | おすすめの用途 | できること |
| :--- | :--- | :--- |
| **Antigravity Desktop サイドバー（`Claude Plugins`）** *（推奨）* | 画面を見ながらの閲覧とワンクリック管理 | 公式・コミュニティマーケットプレイスの閲覧、`+ Add Plugin`（横断検索や Git / ローカル直接インストール）、互換性プレビュー、有効化・無効化・アンインストール、**Settings** での自動更新、8 言語 UI |
| **チャット内コマンド（`/claude-plugin`、`/claude-marketplace`）** | 会話を中断せず AI に操作を任せる | デスクトップチャットや `agy` TUI から自然な言葉で検索、互換性確認、カスタムマーケットプレイス追加、プラグイン導入を実行 |
| **ターミナル CLI（`agy-cpm`）+ 任意の `agy` シェル連携** | スクリプト化・CLI 作業・環境診断 | クロスプラットフォーム CLI（`macOS` / `Windows` / `Linux`）。任意のシェルラッパーを有効にすると `agy plugin marketplace ...` や `agy plugin install <plugin>@<marketplace>` がそのまま使えます |

---

## 主な特長

- **公式 & コミュニティマーケットプレイスを標準搭載**：**Claude Official**（`anthropics/claude-plugins-official`）と **Claude Community**（`anthropics/claude-plugins-community`）を最初から利用でき、GitHub・JSON URL・ローカルフォルダのカスタムマーケットプレイスも追加できます。
- **任意のソースから直接インストール（`+ Add Plugin`）**：マーケットプレイス未登録のプラグインでも、GitHub リポジトリ（`owner/repo`）、Git URL、ブランチ／タグ／コミット SHA、サブディレクトリ、ローカルフォルダを指定してそのまま導入できます。
- **インストール前の互換性診断 & 名前衝突の保護**：含まれるスキル、コマンド、サブエージェント、MCP サーバー、Hooks、必要な環境変数を事前に確認でき、Antigravity 既存プラグインと名前が重複する場合は自動で `cc-` プレフィックスを付与します。
- **Antigravity と連動する 8 言語 UI**：ホストの言語設定（未設定時は OS/ブラウザ言語や英語にフォールバック）に合わせ、日本語・English・简体中文・繁體中文・한국어・Español・Français・Deutsch に自動対応します。
- **Antigravity と一体化したネイティブな見た目**：Antigravity のライト／ダークテーマやデザインスタイルに自動追従し、違和感のない一貫した操作体験を提供します。
- **サプライチェーン攻撃に強いインストール＆自動アップデート**：インストールとバックグラウンド更新に [SLSA Build Provenance](https://slsa.dev/) 検証を採用。デフォルトで 6 時間ごとに GitHub Releases を確認し、上部バナーで再起動を案内します（**Settings** からいつでも変更可能）。

---

## クイックスタート

**必要な環境**：**Antigravity Desktop / CLI（`agy`）**、**Node.js 22 以上**、**Git**。

### 方法 1：Antigravity エージェントにインストールを任せる *（いちばん簡単）*

次のメッセージをコピーして Antigravity に送信するだけです：

```text
この Antigravity プラグインをインストールしてください: https://github.com/szchan/agy-claude-plugins
```

### 方法 2：ワンラインインストーラー

**macOS / Linux（`bash` / `zsh`）：**

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

**Windows（`PowerShell`）：**

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

> `--with-cli` は `agy-cpm` を `PATH` に追加し、`--with-shim` は `agy plugin marketplace ...` などのコマンド連携を有効にします。デスクトップのサイドバーとチャット内コマンドだけを使う場合は、これらのフラグを省略できます。

<details>
<summary>詳細オプション、Release <code>.zip</code> からの手動導入、ソースからのビルド</summary>

#### インストーラーのオプション

- **特定バージョンの指定**：`--version <x.y.z>`（macOS/Linux）または `-Version <x.y.z>`（Windows）
- **特定ブランチ／タグから導入**：`--ref <branch|tag>`（例：`--ref develop`）または `-Ref <branch|tag>`
- **SLSA 来歴検証のスキップ** *（非推奨）*：`--skip-attestation` または `-SkipAttestation`

#### GitHub Release `.zip` から手動インストール

```bash
# 任意：GitHub CLI で SLSA ビルド来歴を検証
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

#### ソースコードからビルドしてインストール

```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

</details>

### インストール後の 3 ステップ

1. Antigravity Desktop 左サイドバーの **Claude Plugins** を開きます。
2. **Claude Official** / **Claude Community** を検索・カテゴリ絞り込みで探すか、**+ Add Plugin** から Git リポジトリやローカルフォルダを指定します。
3. 互換性プレビューを確認して **Install** をクリックします。

---

## 使い方

### デスクトップサイドバー（`Claude Plugins`）

- **閲覧と絞り込み**：**Claude Official**、**Claude Community**、追加したカスタムタブ、**Installed** タブを切り替えながら、検索やカテゴリチップで素早く目的のプラグインを見つけられます。
- **カスタムマーケットプレイスの追加（`+ Add Marketplace`）**：GitHub `owner/repo`、GitHub URL、`marketplace.json` の直接 URL、またはローカルフォルダパスを追加できます。
- **あらゆるプラグインを導入（`+ Add Plugin`）**：
  - **From Marketplace**：**Search All** で登録済みすべてのマーケットプレイスを横断検索するか、`<plugin>@<marketplace>` を入力します。
  - **Direct Source (Git / Local)**：GitHub `owner/repo`、Git/SSH URL、またはローカルディレクトリを指定し、必要に応じてブランチ／タグ／SHA、サブディレクトリ、カスタム名を設定してインストールできます。
- **インストール済み管理**：**Installed** タブからワンクリックで有効化／無効化・アンインストールできます。

| マーケットプレイスまたは Git / ローカルから追加 | インストール前の互換性プレビュー |
| :---: | :---: |
| <img src="../images/add-plugin.png" alt="マーケットプレイス検索と Git / ローカル直接追加に対応した Add Claude Plugin モーダル" width="100%" /> | <img src="../images/compat-preview.png" alt="インストール前の互換性レポートプレビューモーダル" width="100%" /> |

### チャット内コマンド（`/claude-plugin` & `/claude-marketplace`）

デスクトップチャットや `agy` TUI で次のように入力できます：

```text
/claude-plugin claude-plugins-official で code review プラグインを検索して
```

```text
/claude-plugin owner/my-claude-plugin の main ブランチを検査してインストールして
```

```text
/claude-marketplace anthropics/skills を追加して
```

---

## 自動変換の仕組み

Claude Code プラグインの検査・インストール時、内蔵アダプターが自動的に Antigravity 形式へ変換し、注意点があれば事前に表示します：

| Claude プラグイン要素 | Antigravity での変換内容 |
| :--- | :--- |
| **マニフェスト & 名前衝突** | Antigravity 用 `plugin.json` を自動生成します。同名のプラグインが既にある場合は自動で `cc-` プレフィックスを付与します（任意の名前への変更も可能）。 |
| **Skills & スラッシュコマンド** | `skills/*/SKILL.md` のフロントマターを正規化し、`commands/*.md` を Antigravity スキルに変換します。 |
| **サブエージェント（`agents/*.md`）** | Claude のツール権限（`Read`、`Edit`、`Write`、`Bash`、`WebSearch` など）を Antigravity ネイティブツールへマップし、組み込みエージェントとの名前衝突には `cc-` を付与します。 |
| **ルール & `CLAUDE.md`** | `rules/` を引き継ぎ、`CLAUDE.md` を `trigger: always_on` 付きの `rules/claude.md` として配置します。 |
| **MCP サーバー（`.mcp.json`）** | `mcp_config.json` へ変換し、`${CLAUDE_PLUGIN_ROOT}` を `${PLUGIN_ROOT}` に書き換え、`${VAR}` 環境変数を宣言、レガシー SSE サーバーは `mcp-remote` でブリッジします。 |
| **Hooks（`hooks/hooks.json`）** | プラグイン直下の `hooks.json` に配置してパス変数を更新し、Claude 固有ツールマッチャーが含まれる場合は警告を表示します。 |
| **LSP 設定（`.lsp.json`）** | Antigravity では Claude Code 専用 LSP 設定を読み込まないため、警告付きで安全にスキップします。 |

**インストール前に表示される互換性レベル：**
- **`native`** — 変換不要でそのまま利用可能。
- **`adapted`** — スラッシュコマンドやツール権限などが自動で適切に変換済み。
- **`partial`** — 動作可能ですが軽微な注意点あり（`cc-` プレフィックス付与、SSE ブリッジ、Claude 固有フック、LSP スキップなど）。
- **`unsupported`** — 利用可能なコンポーネントがないか、設定エラーにより導入不可。

---

## 自動アップデートとセキュリティ

- **バックグラウンド自動更新**：デフォルトで **6 時間ごと**に GitHub Releases を確認し、検証済みの新バージョンを自動ダウンロード・更新します。準備が整うと画面上部に控えめな再起動案内バナーが表示されます。
- **柔軟な設定**：**Claude Plugins** 右上の **Settings**（または `agy-cpm config`）から、手動更新チェック、自動チェック／自動インストールのオン・オフ、チェック間隔（`1 時間`〜`3 日`）をいつでも変更できます。

<details>
<summary>ダウンロードと自動アップデートの検証方式（SHA-256 + SLSA Build Provenance）</summary>

すべての公式 Release `.zip` は GitHub Actions でビルドされ、`SHA256SUMS.txt`、リリースマニフェスト `latest.json`、および Sigstore **SLSA Build Provenance** 構成証明バンドル（`*.sigstore.json`）とともに公開されます。

インストーラー（`install.sh` / `install.ps1`）および内蔵セルフアップデーターは、フェイルクローズ方式で **SHA-256** と **SLSA Build Provenance**（`gh attestation verify`、`cosign`、または同梱の Node `sigstore` 検証器）を強制検証し、このリポジトリのリリースワークフローとタグに紐づいていることを確認します。

GitHub CLI で手動検証することもできます：

```bash
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins
```

</details>

---

## ターミナル CLI（`agy-cpm`）とシェル連携

> **いちばん簡単な設定方法**：Antigravity Desktop の **Claude Plugins** 画面右上にある **CLI Setup** をクリックすると、お使いの OS（**macOS / Linux**、**Windows PowerShell**、**Fish**）向けの設定コマンドをワンクリックでコピーできます。

<details>
<summary>手動での PATH 設定、シェル連携、共有データディレクトリ</summary>

#### macOS / Linux（`zsh` / `bash` / `fish`）

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# 任意：`agy plugin marketplace ...` と `agy plugin install <p>@<mp>` を有効化
eval "$(agy-cpm shell-init zsh)"   # または bash
# Fish: agy-cpm shell-init fish | source
```

#### Windows（`PowerShell`）

```powershell
# ユーザー PATH に agy-cpm を追加
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# 任意：$PROFILE に追加して `agy plugin marketplace ...` 連携を有効化
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

#### 共有ステートディレクトリ

デスクトップサイドバー、チャット内コマンド、`agy-cpm` は以下の設定・キャッシュディレクトリを共有します：
- **macOS / Linux**：`~/.config/agy-claude-plugins/`（または `$XDG_CONFIG_HOME/agy-claude-plugins/`）
- **Windows**：`%APPDATA%\agy-claude-plugins\`
- 環境変数 `AGY_CPM_DATA_DIR` で任意の場所に変更できます。

</details>

### よく使う CLI コマンド

```bash
# マーケットプレイス管理
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm marketplace remove <id>

# 検索・互換性確認・インストール（マーケットプレイスおよび Git / ローカル直指定）
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm install owner/claude-plugin --ref main --subpath plugins/demo
agy-cpm install ./my-local-plugin --name custom-plugin --dry-run

# インストール済み管理
agy-cpm list
agy-cpm enable code-review
agy-cpm disable code-review
agy-cpm uninstall code-review

# アップデート・設定・診断
agy-cpm self-update [--check]
agy-cpm config [list | get <key> | set <key> <value> | reset]
agy-cpm doctor
```

---

## よくある質問（FAQ）

<details>
<summary><strong>MCP プラグインに必要な API キーや環境変数はどこで入力しますか？</strong></summary>

インストール前の互換性プレビュー画面で必要な環境変数が一覧表示されます。インストール後、Antigravity 内の該当プラグインの **Customizations** ページから値を設定できます。

</details>

<details>
<summary><strong>インストールしたプラグイン名の前に <code>cc-</code> が付いたのはなぜですか？</strong></summary>

Antigravity に同名のプラグイン（または組み込みサブエージェント）が既に存在する場合、既存設定を上書きしないよう自動で `cc-` プレフィックスが付与されます。インストール前モーダルで名前を編集するか、CLI で `--name <任意の名前>` / `--no-prefix` を指定できます。

</details>

<details>
<summary><strong>表示言語の切り替えや自動アップデートの無効化はどうすればよいですか？</strong></summary>

UI 言語は Antigravity の言語設定に自動で追従します（8 言語対応、未対応言語は英語）。自動アップデートを調整・無効化したい場合は、**Claude Plugins** 画面上部の **Settings** から変更するか、`agy-cpm config set autoUpdate false` を実行してください。

</details>

<details>
<summary><strong>動作に問題がある場合、どうやって環境を確認できますか？</strong></summary>

ターミナルで `agy-cpm doctor` を実行すると、OS、Node.js バージョン、`agy` CLI パス、`git`、`settings.json`、共有データディレクトリの状態を一括診断できます。

</details>

---

## コントリビュート・ドキュメント・ライセンス

- **コントリビュートガイド**：[CONTRIBUTE.md](../../CONTRIBUTE.md) — ローカル開発、UI 高速反復、クロスプラットフォーム規約、リリース手順
- **変更履歴**：[CHANGELOG.md](../../CHANGELOG.md) — バージョンごとの更新内容
- **仕様・設計ドキュメント**：[docs/spec.md](../spec.md) · [docs/design.md](../design.md) · [AGENTS.md](../../AGENTS.md)
- **ライセンス**：[MIT](../../LICENSE)
