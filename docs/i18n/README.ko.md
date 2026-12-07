<div align="center">

<img src="../../assets/logo.svg" width="84" alt="Claude Plugins for Antigravity" />

<h1>Claude Plugins for Antigravity</h1>

<p>Google Antigravity의 데스크톱, 채팅, 터미널에서 Claude Code 플러그인 생태계를 바로 탐색하고 설치하세요.</p>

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
  <a href="./README.ja.md">日本語</a> ·
  <strong>한국어</strong> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.fr.md">Français</a> ·
  <a href="./README.de.md">Deutsch</a>
</p>

<p>
  <a href="#빠른-시작">빠른 시작</a> ·
  <a href="#주요-기능">주요 기능</a> ·
  <a href="#사용-방법">사용 방법</a> ·
  <a href="#자동-호환성-변환-안내">호환성</a> ·
  <a href="#자동-업데이트-및-보안">업데이트 및 보안</a> ·
  <a href="#터미널-cli-agy-cpm-및-셸-연동">터미널 CLI</a> ·
  <a href="#자주-묻는-질문faq">FAQ</a>
</p>

<br />
<img src="../images/marketplace.png" alt="Antigravity Desktop 내 Claude Plugins 사이드바 화면" width="100%" />

</div>

---

## 동기화된 3가지 사용 방식

어디에서 마켓플레이스를 추가하거나 플러그인을 설치하든 세 가지 환경 모두 즉시 동기화됩니다:

| 사용 환경 | 추천 대상 | 제공 기능 |
| :--- | :--- | :--- |
| **Antigravity Desktop 왼쪽 사이드바 (`Claude Plugins`)** *(추천)* | 시각적 탐색 및 원클릭 관리 | 기본 탑재된 공식/커뮤니티 마켓플레이스, `+ Add Plugin`(통합 검색 또는 Git/로컬 직접 설치), 설치 전 호환성 미리보기, 원클릭 활성화/비활성화/제거, **Settings** 자동 업데이트, 8개 언어 UI |
| **채팅 명령어 (`/claude-plugin`, `/claude-marketplace`)** | 대화를 벗어나지 않고 빠르게 관리 | 데스크톱 채팅이나 `agy` TUI에서 자연어로 마켓플레이스 검색, 호환성 검사, 커스텀 소스 추가 및 플러그인 설치 |
| **터미널 CLI (`agy-cpm`) + 선택형 `agy` 셸 연동** | 스크립트 자동화, 터미널 작업 및 환경 진단 | 크로스 플랫폼 CLI(`macOS`, `Windows`, `Linux`)와 선택형 셸 래퍼를 통해 `agy plugin marketplace ...` 및 `agy plugin install <plugin>@<marketplace>` 명령 지원 |

---

## 주요 기능

- **공식 및 커뮤니티 마켓플레이스 기본 내장**: **Claude Official**(`anthropics/claude-plugins-official`)과 **Claude Community**(`anthropics/claude-plugins-community`)가 기본 제공되며, GitHub, JSON URL 또는 로컬 폴더를 커스텀 마켓플레이스로 추가할 수 있습니다.
- **모든 소스에서 직접 설치 (`+ Add Plugin`)**: 마켓플레이스에 등록되지 않은 플러그인도 GitHub 저장소(`owner/repo`), Git URL, 브랜치/태그/커밋 SHA, 하위 디렉터리, 로컬 폴더를 입력해 바로 설치할 수 있습니다.
- **설치 전 호환성 검사 및 이름 충돌 방지**: 포함된 Skills, 명령어, 서브에이전트, MCP 서버, Hooks 및 필요한 환경 변수를 미리 확인하며, Antigravity의 기존 플러그인과 이름이 겹치면 자동으로 `cc-` 접두사를 붙입니다.
- **Antigravity와 연동되는 8개 언어 UI**: Antigravity 언어 설정(미지정 시 OS/브라우저 언어 및 영어 폴백)에 맞춰 한국어, English, 简体中文, 繁體中文, 日本語, Español, Français, Deutsch를 자동 지원합니다.
- **Antigravity와 일관된 네이티브 UI 경험**: Antigravity의 라이트/다크 테마와 시각 스타일을 자동으로 따라가 자연스럽고 일관된 화면을 제공합니다.
- **공급망 공격에 대비한 안전한 설치 및 자동 업데이트**: 모든 설치와 백그라운드 업데이트에 [SLSA Build Provenance](https://slsa.dev/) 검증을 적용합니다. 기본적으로 6시간마다 GitHub Releases를 확인하고 상단 배너로 재시작을 안내하며, **Settings**에서 언제든 제어할 수 있습니다.

---

## 빠른 시작

**요구 사항**: **Antigravity Desktop / CLI(`agy`)**, **Node.js 22+**, **Git**.

### 방법 1: Antigravity 에이전트에게 설치 맡기기 *(가장 쉬움)*

아래 문장을 복사해서 Antigravity에게 보내세요:

```text
이 Antigravity 플러그인을 설치해 주세요: https://github.com/szchan/agy-claude-plugins
```

### 방법 2: 원라인 터미널 설치 스크립트

**macOS / Linux (`bash` / `zsh`):**

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

**Windows (`PowerShell`):**

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

> `--with-cli`는 터미널 `PATH`에 `agy-cpm`을 추가하며, `--with-shim`은 `agy plugin marketplace ...` 및 `agy plugin install <plugin>@<marketplace>` 단축 연동을 활성화합니다. 데스크톱 사이드바와 채팅 명령어만 사용하려면 두 옵션을 생략해도 됩니다.

<details>
<summary>고급 설치 옵션, Release <code>.zip</code> 수동 설치 또는 소스에서 빌드</summary>

#### 설치 스크립트 옵션

- **특정 릴리스 버전 설치**: `--version <x.y.z>`(macOS/Linux) 또는 `-Version <x.y.z>`(Windows)
- **특정 GitHub 브랜치/태그에서 설치**: `--ref <branch|tag>`(예: `--ref develop`) 또는 `-Ref <branch|tag>`
- **SLSA 출처 검증 건너뛰기** *(권장하지 않음)*: `--skip-attestation` 또는 `-SkipAttestation`

#### GitHub Release `.zip` 파일로 직접 설치

```bash
# 선택 사항: GitHub CLI로 SLSA 빌드 출처 증명 검증
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

#### 소스 코드에서 빌드 및 설치

```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

</details>

### 설치 후 첫 3단계

1. Antigravity Desktop 왼쪽 사이드바에서 **Claude Plugins**를 엽니다.
2. **Claude Official** / **Claude Community**를 탐색하고 검색이나 카테고리 필터를 사용하거나, **+ Add Plugin**으로 Git 저장소나 로컬 폴더에서 직접 설치합니다.
3. 설치 전 호환성 미리보기를 확인한 뒤 **Install**을 클릭합니다.

---

## 사용 방법

### 데스크톱 사이드바 (`Claude Plugins`)

- **탐색 및 필터링**: **Claude Official**, **Claude Community**, 추가한 커스텀 탭, **Installed** 탭 사이를 전환하며 실시간 검색과 카테고리 필터를 사용할 수 있습니다.
- **커스텀 마켓플레이스 추가 (`+ Add Marketplace`)**: GitHub `owner/repo`, GitHub URL, `marketplace.json` 원본 URL 또는 로컬 폴더 경로를 등록합니다.
- **원하는 플러그인 설치 (`+ Add Plugin`)**:
  - **From Marketplace**: **Search All**로 등록된 모든 마켓플레이스를 한 번에 검색하거나 `<plugin>@<marketplace>`를 입력합니다.
  - **Direct Source (Git / Local)**: GitHub `owner/repo`, Git/SSH URL 또는 로컬 디렉터리를 입력하고 필요 시 브랜치/태그/SHA, 하위 경로, 사용자 지정 이름을 설정해 호환성을 확인한 뒤 설치합니다.
- **설치된 플러그인 관리**: **Installed** 탭에서 원클릭으로 활성화/비활성화하거나 제거할 수 있습니다.

| 마켓플레이스 또는 Git / 로컬에서 직접 추가 | 설치 전 호환성 미리보기 |
| :---: | :---: |
| <img src="../images/add-plugin.png" alt="마켓플레이스 검색 및 Git / 로컬 직접 설치를 지원하는 Add Claude Plugin 창" width="100%" /> | <img src="../images/compat-preview.png" alt="설치 전 호환성 리포트 미리보기 창" width="100%" /> |

### 채팅에서 사용하기 (`/claude-plugin` & `/claude-marketplace`)

데스크톱 채팅이나 `agy` TUI에서 자연스럽게 요청하세요:

```text
/claude-plugin claude-plugins-official에서 code review 플러그인 검색해 줘
```

```text
/claude-plugin owner/my-claude-plugin의 main 브랜치를 검사하고 설치해 줘
```

```text
/claude-marketplace anthropics/skills 추가해 줘
```

---

## 자동 호환성 변환 안내

Claude Code 플러그인을 검사하거나 설치할 때 내장 어댑터가 Antigravity 규격에 맞게 자동 변환하고 주의 사항을 사전에 알려줍니다:

| Claude 플러그인 구성 요소 | Antigravity에서의 처리 방식 |
| :--- | :--- |
| **매니페스트 및 이름 충돌** | Antigravity `plugin.json`을 생성합니다. 동일한 이름의 플러그인이 이미 있으면 자동으로 `cc-` 접두사를 추가합니다(직접 이름 변경 가능). |
| **Skills 및 슬래시 명령어** | `skills/*/SKILL.md` 메타데이터를 정규화하고 `commands/*.md` 슬래시 명령어를 Antigravity Skills로 변환합니다. |
| **서브에이전트 (`agents/*.md`)** | Claude 도구 권한(`Read`, `Edit`, `Write`, `Bash`, `WebSearch` 등)을 Antigravity 기본 도구로 매핑하며, 내장 에이전트와 이름이 겹치면 `cc-`를 붙입니다. |
| **규칙 및 `CLAUDE.md`** | `rules/` 디렉터리를 복사하고 `CLAUDE.md`를 `trigger: always_on`이 포함된 `rules/claude.md`로 변환합니다. |
| **MCP 서버 (`.mcp.json`)** | `mcp_config.json`으로 변환하고 `${CLAUDE_PLUGIN_ROOT}`를 `${PLUGIN_ROOT}`로 바꾸며, `${VAR}` 환경 변수를 선언하고 구형 SSE 서버는 `mcp-remote`로 브리지합니다. |
| **Hooks (`hooks/hooks.json`)** | 플러그인 루트의 `hooks.json`으로 배치하고 경로 변수를 수정하며, Claude 전용 도구 매처가 있으면 경고를 표시합니다. |
| **LSP 설정 (`.lsp.json`)** | Antigravity는 Claude Code 전용 LSP 설정을 로드하지 않으므로 안내 메시지와 함께 안전하게 건너뜁니다. |

**설치 전 미리보기에 표시되는 4가지 호환성 상태:**
- **`native`** — 별도 변환 없이 바로 호환됩니다.
- **`adapted`** — 슬래시 명령어나 도구 매핑 등이 깔끔하게 자동 변환되었습니다.
- **`partial`** — 사용 가능하지만 경미한 안내 사항이 있습니다(`cc-` 접두사 추가, SSE 브리지, Claude 전용 훅, LSP 제외 등).
- **`unsupported`** — 사용 가능한 구성 요소가 없거나 설정 오류로 설치할 수 없습니다.

---

## 자동 업데이트 및 보안

- **백그라운드 자동 업데이트**: 기본적으로 **6시간**마다 GitHub Releases를 확인하고 검증된 업데이트를 자동으로 다운로드·적용합니다. 적용 준비가 되면 상단에 재시작 안내 배너가 표시됩니다.
- **언제든 맞춤 설정**: **Claude Plugins** 상단의 **Settings**(또는 `agy-cpm config`)에서 수동 업데이트 확인, 자동 확인/설치 켜기·끄기, 확인 주기(`1시간`~`3일`)를 변경할 수 있습니다.

<details>
<summary>다운로드 및 자가 업데이트 검증 방식 (SHA-256 + SLSA Build Provenance)</summary>

모든 공식 Release `.zip` 파일은 GitHub Actions에서 빌드되며 `SHA256SUMS.txt`, 릴리스 매니페스트 `latest.json`, 그리고 Sigstore **SLSA Build Provenance** 증명 번들(`*.sigstore.json`)과 함께 배포됩니다.

설치 스크립트(`install.sh` / `install.ps1`)와 내장 업데이터는 모두 fail-closed 방식으로 **SHA-256**과 **SLSA Build Provenance**(`gh attestation verify`, `cosign` 또는 내장 Node `sigstore` 검증기)를 엄격히 검증하며, 이 저장소의 릴리스 워크플로와 태그에 바인딩되어 있는지 확인합니다.

GitHub CLI로 직접 검증할 수도 있습니다:

```bash
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins
```

</details>

---

## 터미널 CLI (`agy-cpm`) 및 셸 연동

> **가장 빠른 설정 방법**: Antigravity Desktop의 **Claude Plugins** 화면에서 **CLI Setup**을 클릭하면 사용 중인 OS(**macOS / Linux**, **Windows PowerShell**, **Fish**)에 맞는 설정 명령어를 한 번에 복사할 수 있습니다.

<details>
<summary>수동 PATH 설정, 셸 연동 및 공유 상태 디렉터리</summary>

#### macOS / Linux (`zsh` / `bash` / `fish`)

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# 선택 사항: `agy plugin marketplace ...` 및 `agy plugin install <p>@<mp>` 활성화
eval "$(agy-cpm shell-init zsh)"   # 또는 bash
# Fish: agy-cpm shell-init fish | source
```

#### Windows (`PowerShell`)

```powershell
# 사용자 PATH에 agy-cpm 추가
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# 선택 사항: $PROFILE에 추가해 `agy plugin marketplace ...` 연동 활성화
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

#### 공유 상태 디렉터리

데스크톱 사이드바, 채팅 명령어, `agy-cpm`은 동일한 설정 및 캐시 디렉터리를 공유합니다:
- **macOS / Linux**: `~/.config/agy-claude-plugins/` (또는 `$XDG_CONFIG_HOME/agy-claude-plugins/`)
- **Windows**: `%APPDATA%\agy-claude-plugins\`
- `AGY_CPM_DATA_DIR` 환경 변수로 경로를 변경할 수 있습니다.

</details>

### 자주 쓰는 CLI 명령어

```bash
# 마켓플레이스 관리
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm marketplace remove <id>

# 검색, 검사 및 설치 (마켓플레이스 및 Git/로컬 직접 지정)
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm install owner/claude-plugin --ref main --subpath plugins/demo
agy-cpm install ./my-local-plugin --name custom-plugin --dry-run

# 설치된 플러그인 관리
agy-cpm list
agy-cpm enable code-review
agy-cpm disable code-review
agy-cpm uninstall code-review

# 업데이트, 설정 및 진단
agy-cpm self-update [--check]
agy-cpm config [list | get <key> | set <key> <value> | reset]
agy-cpm doctor
```

---

## 자주 묻는 질문(FAQ)

<details>
<summary><strong>설치한 MCP 플러그인에 필요한 API 키나 환경 변수는 어디에 입력하나요?</strong></summary>

설치 전 미리보기 창에서 필요한 MCP 환경 변수가 표시됩니다. 설치 후 Antigravity에서 해당 플러그인의 **Customizations** 페이지로 이동해 값을 입력하면 됩니다.

</details>

<details>
<summary><strong>설치된 플러그인 이름 앞에 왜 <code>cc-</code>가 붙었나요?</strong></summary>

Antigravity에 같은 이름의 플러그인(또는 내장 서브에이전트)이 이미 있는 경우, 기존 구성을 덮어쓰지 않도록 자동으로 `cc-` 접두사가 추가됩니다. 설치 전 모달에서 이름을 수정하거나 CLI에서 `--name <사용자 지정 이름>` / `--no-prefix`를 사용할 수 있습니다.

</details>

<details>
<summary><strong>UI 언어를 바꾸거나 자동 업데이트를 끄려면 어떻게 하나요?</strong></summary>

데스크톱 UI는 8개 지원 언어 범위에서 Antigravity 언어를 자동으로 따릅니다(그 외 언어는 영어 사용). 자동 업데이트 설정은 **Claude Plugins** 상단 **Settings** 또는 `agy-cpm config set autoUpdate false`로 변경할 수 있습니다.

</details>

<details>
<summary><strong>문제가 발생했을 때 환경을 어떻게 점검하나요?</strong></summary>

터미널에서 `agy-cpm doctor`를 실행하면 OS, Node.js 버전, `agy` CLI 경로, `git`, `settings.json`, 공유 상태 디렉터리 상태를 바로 확인할 수 있습니다.

</details>

---

## 기여, 문서 및 라이선스

- **기여 가이드**: [CONTRIBUTE.md](../../CONTRIBUTE.md) — 로컬 개발, 빠른 UI 반복 테스트, 크로스 플랫폼 규칙, 릴리스 절차
- **변경 기록**: [CHANGELOG.md](../../CHANGELOG.md) — 버전별 릴리스 노트
- **사양 및 아키텍처**: [docs/spec.md](../spec.md) · [docs/design.md](../design.md) · [AGENTS.md](../../AGENTS.md)
- **라이선스**: [MIT](../../LICENSE)
