<div align="center">

<img src="../../assets/logo.svg" width="84" alt="Claude Plugins for Antigravity" />

<h1>Claude Plugins for Antigravity</h1>

<p>Durchsuche, prüfe und installiere Claude Code Plugins direkt in Google Antigravity — auf dem Desktop, im Chat und im Terminal.</p>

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
  <a href="./README.ko.md">한국어</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.fr.md">Français</a> ·
  <strong>Deutsch</strong>
</p>

<p>
  <a href="#schnellstart">Schnellstart</a> ·
  <a href="#highlights-im-überblick">Highlights</a> ·
  <a href="#verwendung">Verwendung</a> ·
  <a href="#so-funktioniert-die-automatische-kompatibilität">Kompatibilität</a> ·
  <a href="#automatische-updates--sicherheit">Updates &amp; Sicherheit</a> ·
  <a href="#terminal-cli-agy-cpm--shell-integration">Terminal-CLI</a> ·
  <a href="#häufige-fragen-faq">FAQ</a>
</p>

<br />
<img src="../images/marketplace.png" alt="Seitenleiste Claude Plugins in Antigravity Desktop" width="100%" />

</div>

---

## Drei synchronisierte Nutzungswege

Alles bleibt synchron: Marketplaces oder installierte Plugins erscheinen sofort auf allen drei Wegen:

| Oberfläche | Ideal für | Funktionsumfang |
| :--- | :--- | :--- |
| **Antigravity Desktop-Seitenleiste (`Claude Plugins`)** *(Empfohlen)* | Visuelles Stöbern & 1-Klick-Verwaltung | Vorinstallierte Official- & Community-Marketplaces, `+ Add Plugin` (Suche oder direkte Git-/Lokal-Installation), Kompatibilitätsvorschau, Aktivieren/Deaktivieren/Deinstallieren, **Settings** & Auto-Updates, Oberfläche in 8 Sprachen |
| **Befehle im Chat (`/claude-plugin`, `/claude-marketplace`)** | Verwaltung direkt aus der Unterhaltung | Bitte Antigravity in natürlicher Sprache im Desktop-Chat oder in `agy` TUI, Marketplaces zu durchsuchen, Plugins zu prüfen, Quellen hinzuzufügen oder zu installieren |
| **Terminal-CLI (`agy-cpm`) + optionale `agy`-Integration** | Skripte, Terminal-Workflows & Diagnose | Plattformübergreifende CLI (`macOS`, `Windows`, `Linux`) plus optionaler Shell-Wrapper für direktes `agy plugin marketplace ...` und `agy plugin install <plugin>@<marketplace>` |

---

## Highlights im Überblick

- **Official & Community Marketplaces direkt einsatzbereit**: Standardmäßig mit **Claude Official** (`anthropics/claude-plugins-official`) und **Claude Community** (`anthropics/claude-plugins-community`) vorkonfiguriert — plus beliebige eigene Marketplaces via GitHub, JSON-URL oder lokalem Ordner.
- **Direktinstallation aus jeder Quelle (`+ Add Plugin`)**: Installiere eigenständige Plugins direkt aus einem GitHub-Repository (`owner/repo`), einer Git-URL, einem bestimmten Branch/Tag/Commit-SHA, Unterverzeichnis oder lokalen Ordner — ganz ohne Marketplace-Eintrag.
- **Kompatibilitätsprüfung & Namensschutz vorab**: Prüfe vor der Installation enthaltene Skills, Befehle, Subagents, MCP-Server, Hooks und benötigte Umgebungsvariablen; bei Namenskollisionen in Antigravity wird automatisch ein `cc-`-Präfix gesetzt.
- **8-sprachige Oberfläche synchron mit Antigravity**: Passt sich automatisch an die Sprache von Antigravity an (mit System-/Browser- und Englisch-Fallback) für Deutsch, English, 简体中文, 繁體中文, 日本語, 한국어, Español und Français.
- **Natives Antigravity-Erscheinungsbild**: Passt sich automatisch an das helle und dunkle Design sowie den visuellen Stil von Antigravity an — für ein durchgängig konsistentes Erlebnis.
- **Lieferketten-geschützte Installation & Auto-Updates**: Nutzt [SLSA Build Provenance](https://slsa.dev/) zum Schutz vor Supply-Chain-Angriffen bei jeder Installation und Aktualisierung — prüft standardmäßig alle 6 Stunden auf GitHub Releases, informiert per dezentem Banner und lässt sich in **Settings** frei steuern.

---

## Schnellstart

**Voraussetzungen**: **Antigravity Desktop / CLI (`agy`)**, **Node.js 22+** und **Git**.

### Option 1: Von deinem Antigravity-Agenten installieren lassen *(am einfachsten)*

Kopiere diese Nachricht und sende sie an deinen Antigravity-Agenten:

```text
Hilf mir, dieses Antigravity-Plugin zu installieren: https://github.com/szchan/agy-claude-plugins
```

### Option 2: Einzeiliges Terminal-Installationsskript

**macOS / Linux (`bash` / `zsh`):**

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

**Windows (`PowerShell`):**

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

> `--with-cli` fügt `agy-cpm` zu deinem Terminal-`PATH` hinzu; `--with-shim` aktiviert zusätzlich direkte Befehle wie `agy plugin marketplace ...` und `agy plugin install <plugin>@<marketplace>`. Lass beide Flags weg, wenn du nur die Desktop-Seitenleiste und Chat-Befehle möchtest.

<details>
<summary>Erweiterte Optionen, manuelles Release-<code>.zip</code> oder Installation aus dem Quellcode</summary>

#### Installer-Optionen

- **Bestimmte Release-Version**: `--version <x.y.z>` (macOS/Linux) oder `-Version <x.y.z>` (Windows)
- **Aus einem GitHub-Branch oder -Tag**: `--ref <branch|tag>` (z. B. `--ref develop`) oder `-Ref <branch|tag>`
- **SLSA-Prüfung überspringen** *(nicht empfohlen)*: `--skip-attestation` oder `-SkipAttestation`

#### Manuell aus einem GitHub Release `.zip` installieren

```bash
# Optional: SLSA-Build-Herkunft mit GitHub CLI prüfen
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

#### Aus dem Quellcode bauen und installieren

```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

</details>

### Erste Schritte nach der Installation

1. Öffne **Claude Plugins** in der linken Seitenleiste von Antigravity Desktop.
2. Durchsuche **Claude Official** / **Claude Community**, nutze Suche und Kategorien oder klicke auf **+ Add Plugin** für Git- oder lokale Quellen.
3. Prüfe den Kompatibilitätsbericht und klicke auf **Install**.

---

## Verwendung

### Desktop-Seitenleiste (`Claude Plugins`)

- **Stöbern & Filtern**: Wechsle zwischen **Claude Official**, **Claude Community**, deinen eigenen Marketplaces und dem Tab **Installed** — mit Live-Suche und Kategorie-Filtern.
- **Eigene Marketplaces hinzufügen (`+ Add Marketplace`)**: Füge ein GitHub-Repo (`owner/repo`), eine GitHub-URL, eine direkte `marketplace.json`-URL oder einen lokalen Ordner hinzu.
- **Beliebige Plugins installieren (`+ Add Plugin`)**:
  - **From Marketplace**: Suche mit **Search All** über alle registrierten Marketplaces gleichzeitig oder gib `<plugin>@<marketplace>` ein.
  - **Direct Source (Git / Local)**: Gib ein `owner/repo`, eine Git/SSH-URL oder ein lokales Verzeichnis an — optional mit Branch/Tag/SHA, Unterverzeichnis und Wunschname.
- **Installierte Plugins verwalten**: Aktiviere, deaktiviere oder deinstalliere Plugins mit einem Klick im Tab **Installed**.

| Aus Marketplace oder Git / Lokal hinzufügen | Kompatibilitätsvorschau vor Installation |
| :---: | :---: |
| <img src="../images/add-plugin.png" alt="Dialogfeld Add Claude Plugin für Marketplace-Suche sowie direkte Git- und lokale Quellen" width="100%" /> | <img src="../images/compat-preview.png" alt="Vorschau des Kompatibilitätsberichts vor der Installation" width="100%" /> |

### Im Chat (`/claude-plugin` & `/claude-marketplace`)

Schreibe ganz natürlich im Desktop-Chat oder in `agy` TUI:

```text
/claude-plugin suche in claude-plugins-official nach Code-Review-Plugins
```

```text
/claude-plugin prüfe und installiere owner/my-claude-plugin vom Branch main
```

```text
/claude-marketplace füge anthropics/skills hinzu
```

---

## So funktioniert die automatische Kompatibilität

Beim Prüfen oder Installieren eines Claude Code Plugins übersetzt der integrierte Adapter es automatisch in ein gültiges Antigravity-Plugin und weist vorab auf Besonderheiten hin:

| Claude-Komponente | Verhalten in Antigravity |
| :--- | :--- |
| **Manifest & Namenskonflikte** | Erstellt eine saubere `plugin.json`. Existiert bereits ein gleichnamiges Plugin, wird automatisch das Präfix `cc-` vorangestellt (oder du wählst einen eigenen Namen). |
| **Skills & Slash-Befehle** | Normalisiert `skills/*/SKILL.md` und wandelt `commands/*.md` in Antigravity-Skills um. |
| **Subagents (`agents/*.md`)** | Ordnet Claude-Toolrechte (`Read`, `Edit`, `Write`, `Bash`, `WebSearch` usw.) nativen Antigravity-Tools zu und schützt vor Konflikten mit eingebauten Agents via `cc-`. |
| **Regeln & `CLAUDE.md`** | Übernimmt `rules/` und konvertiert `CLAUDE.md` in `rules/claude.md` mit `trigger: always_on`. |
| **MCP-Server (`.mcp.json`)** | Konvertiert nach `mcp_config.json`, ersetzt `${CLAUDE_PLUGIN_ROOT}` durch `${PLUGIN_ROOT}`, deklariert `${VAR}`-Variablen und bindet ältere SSE-Server über `mcp-remote` an. |
| **Hooks (`hooks/hooks.json`)** | Verschiebt Hooks nach `hooks.json`, passt Pfadvariablen an und warnt bei Claude-spezifischen Tool-Matchern. |
| **LSP-Konfigurationen (`.lsp.json`)** | Werden sauber mit einem Hinweis übersprungen, da Antigravity keine Claude-Code-LSP-Definitionen lädt. |

**Kompatibilitäts-Badges vor der Installation:**
- **`native`** — Ohne Anpassungen direkt einsatzbereit.
- **`adapted`** — Automatisch und verlustfrei konvertiert.
- **`partial`** — Nutzbar mit kleinen Hinweisen (z. B. `cc-`-Präfix, SSE-Bridge, Claude-Hooks oder übersprungenes LSP).
- **`unsupported`** — Keine nutzbaren Komponenten oder ein blockierender Konfigurationsfehler.

---

## Automatische Updates & Sicherheit

- **Hintergrund-Updates**: Standardmäßig prüft Claude Plugins alle **6 Stunden** auf neue GitHub Releases und lädt verifizierte Updates automatisch herunter. Sobald ein Update bereitliegt, erscheint oben ein dezentes Banner zum Neustarten.
- **Jederzeit anpassbar**: Über **Settings** in **Claude Plugins** (oder `agy-cpm config`) kannst du manuell prüfen, automatische Prüfungen/Updates ein- oder ausschalten sowie das Intervall (`1h` bis `72h`) festlegen.

<details>
<summary>So werden Downloads und Selbst-Updates verifiziert (SHA-256 + SLSA Build Provenance)</summary>

Jedes offizielle Release-`.zip` wird in GitHub Actions gebaut und zusammen mit einer `SHA256SUMS.txt`, dem Manifest `latest.json` und einem Sigstore-**SLSA Build Provenance**-Attestierungsbundle (`*.sigstore.json`) veröffentlicht.

Sowohl die Installer (`install.sh` / `install.ps1`) als auch der integrierte Self-Updater prüfen **SHA-256** und erzwingen eine strikte (fail-closed) **SLSA Build Provenance**-Verifikation (über `gh attestation verify`, `cosign` oder den mitgelieferten Node-`sigstore`-Prüfer), fest gebunden an Release-Workflow und Tag dieses Repositories.

Mit der GitHub CLI kannst du jedes heruntergeladene Archiv auch manuell prüfen:

```bash
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins
```

</details>

---

## Terminal-CLI (`agy-cpm`) & Shell-Integration

> **Der schnellste Weg**: Öffne **Claude Plugins** in Antigravity Desktop und klicke auf **CLI Setup**, um die passenden Befehle für dein System (**macOS / Linux**, **Windows PowerShell** oder **Fish**) direkt zu kopieren.

<details>
<summary>Manuelles PATH-Setup, Shell-Shim und gemeinsames Datenverzeichnis</summary>

#### macOS / Linux (`zsh` / `bash` / `fish`)

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# Optional: `agy plugin marketplace ...` & `agy plugin install <p>@<mp>` aktivieren
eval "$(agy-cpm shell-init zsh)"   # oder bash
# Fish: agy-cpm shell-init fish | source
```

#### Windows (`PowerShell`)

```powershell
# agy-cpm zum Benutzer-PATH hinzufügen
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# Optional: in $PROFILE eintragen für `agy plugin marketplace ...`
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

#### Gemeinsames Zustandsverzeichnis

Desktop-Seitenleiste, Chat-Befehle und `agy-cpm` teilen sich Konfiguration und Cache:
- **macOS / Linux**: `~/.config/agy-claude-plugins/` (oder `$XDG_CONFIG_HOME/agy-claude-plugins/`)
- **Windows**: `%APPDATA%\agy-claude-plugins\`
- Überall überschreibbar per Umgebungsvariable `AGY_CPM_DATA_DIR`.

</details>

### Häufige CLI-Befehle

```bash
# Marketplaces
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm marketplace remove <id>

# Suchen, Prüfen & Installieren (Marketplace oder direkt Git/Lokal)
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm install owner/claude-plugin --ref main --subpath plugins/demo
agy-cpm install ./my-local-plugin --name custom-plugin --dry-run

# Installierte Plugins verwalten
agy-cpm list
agy-cpm enable code-review
agy-cpm disable code-review
agy-cpm uninstall code-review

# Updates, Einstellungen & Diagnose
agy-cpm self-update [--check]
agy-cpm config [list | get <key> | set <key> <value> | reset]
agy-cpm doctor
```

---

## Häufige Fragen (FAQ)

<details>
<summary><strong>Wo gebe ich API-Schlüssel oder Umgebungsvariablen für ein MCP-Plugin ein?</strong></summary>

Die Vorschau vor der Installation listet alle benötigten MCP-Umgebungsvariablen auf. Nach der Installation kannst du diese Werte in Antigravity auf der Seite **Customizations** des jeweiligen Plugins eintragen.

</details>

<details>
<summary><strong>Warum wurde meinem installierten Plugin ein <code>cc-</code> vorangestellt?</strong></summary>

Wenn Antigravity bereits ein anderes Plugin (oder einen eingebauten Subagent) mit demselben Namen besitzt, ergänzt Claude Plugins automatisch `cc-`, um deine bestehende Einrichtung nicht zu überschreiben. Du kannst den Namen in der Vorschau ändern oder in der CLI `--name <wunschname>` / `--no-prefix` nutzen.

</details>

<details>
<summary><strong>Wie ändere ich die Sprache oder deaktiviere automatische Updates?</strong></summary>

Die Desktop-Oberfläche folgt automatisch der Sprache von Antigravity über alle 8 unterstützten Sprachen (mit Englisch als Fallback). Automatische Updates lassen sich jederzeit in **Settings** oder per `agy-cpm config set autoUpdate false` anpassen.

</details>

<details>
<summary><strong>Etwas funktioniert nicht — wie prüfe ich meine Einrichtung?</strong></summary>

Führe `agy-cpm doctor` im Terminal aus, um Betriebssystem, Node.js-Version, `agy`-CLI-Pfad, `git`, `settings.json` und das Datenverzeichnis zu überprüfen.

</details>

---

## Mitwirken, Dokumentation & Lizenz

- **Mitwirken**: [CONTRIBUTE.md](../../CONTRIBUTE.md) — lokales Setup, schnelle UI-Iteration, Plattform-Konventionen und Release-Prozess
- **Changelog**: [CHANGELOG.md](../../CHANGELOG.md) — Versionsverlauf und Release Notes
- **Spezifikation & Architektur**: [docs/spec.md](../spec.md) · [docs/design.md](../design.md) · [AGENTS.md](../../AGENTS.md)
- **Lizenz**: [MIT](../../LICENSE)
