<div align="center">

<img src="../../assets/logo.svg" width="84" alt="Claude Plugins for Antigravity" />

<h1>Claude Plugins for Antigravity</h1>

<p>Parcourez, vérifiez et installez des plugins Claude Code directement dans Google Antigravity — sur Desktop, dans le chat et en terminal.</p>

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
  <strong>Français</strong> ·
  <a href="./README.de.md">Deutsch</a>
</p>

<p>
  <a href="#démarrage-rapide">Démarrage rapide</a> ·
  <a href="#points-forts">Points forts</a> ·
  <a href="#comment-lutiliser">Utilisation</a> ·
  <a href="#fonctionnement-de-la-compatibilité-automatique">Compatibilité</a> ·
  <a href="#mises-à-jour-automatiques-et-sécurité">Mises à jour &amp; sécurité</a> ·
  <a href="#cli-du-terminal-agy-cpm-et-intégration-shell">CLI Terminal</a> ·
  <a href="#questions-fréquentes">FAQ</a>
</p>

<br />
<img src="../images/marketplace.png" alt="Barre latérale Claude Plugins dans Antigravity Desktop" width="100%" />

</div>

---

## Trois façons synchronisées de l'utiliser

Tout reste synchronisé : les marketplaces ajoutés ou les plugins installés à un endroit apparaissent immédiatement partout ailleurs :

| Interface | Idéal pour | Ce que vous obtenez |
| :--- | :--- | :--- |
| **Barre latérale d'Antigravity Desktop (`Claude Plugins`)** *(Recommandé)* | Navigation visuelle et gestion en un clic | Marketplaces Officiel et Communautaire préchargés, `+ Add Plugin` (recherche multi-marketplaces ou ajout direct Git/local), aperçu de compatibilité, activation/désactivation/désinstallation en un clic, **Settings** avec mises à jour auto et interface en 8 langues |
| **Commandes dans le chat (`/claude-plugin`, `/claude-marketplace`)** | Gérer vos plugins sans quitter la discussion | Demandez en langage naturel à Antigravity de chercher des plugins, vérifier leur compatibilité, ajouter une source ou installer un plugin dans le chat Desktop ou `agy` TUI |
| **CLI du terminal (`agy-cpm`) + raccourci optionnel `agy`** | Scripts, workflows terminal et diagnostic | CLI multiplateforme (`macOS`, `Windows`, `Linux`) avec wrapper shell optionnel pour exécuter directement `agy plugin marketplace ...` et `agy plugin install <plugin>@<marketplace>` |

---

## Points forts

- **Marketplaces Officiel et Communautaire prêts à l'emploi** : Préchargé avec **Claude Official** (`anthropics/claude-plugins-official`) et **Claude Community** (`anthropics/claude-plugins-community`), plus n'importe quel marketplace personnalisé via GitHub, URL JSON ou dossier local.
- **Installation directe depuis n'importe quelle source (`+ Add Plugin`)** : Installez un plugin autonome directement depuis un dépôt GitHub (`owner/repo`), une URL Git, une branche/tag/commit SHA, un sous-dossier ou un répertoire local — sans passer par un marketplace.
- **Aperçu de compatibilité et protection contre les conflits** : Vérifiez avant l'installation les skills, commandes, sous-agents, serveurs MCP, hooks et variables d'environnement requises, avec préfixe automatique `cc-` si un plugin du même nom existe déjà dans Antigravity.
- **Interface multilingue en 8 langues** : S'adapte automatiquement à la langue d'Antigravity (avec repli sur la langue système/navigateur puis l'anglais) : Français, English, 简体中文, 繁體中文, 日本語, 한국어, Español et Deutsch.
- **Expérience visuelle native d'Antigravity** : Suit automatiquement les thèmes clair et sombre ainsi que le style d'Antigravity pour une intégration parfaitement homogène.
- **Installations et mises à jour protégées contre les attaques de la chaîne d'approvisionnement** : Utilise [SLSA Build Provenance](https://slsa.dev/) pour vérifier chaque installation et mise à jour en arrière-plan — vérifie GitHub Releases toutes les 6 heures par défaut, affiche une bannière discrète et reste entièrement réglable dans **Settings**.

---

## Démarrage rapide

**Prérequis** : **Antigravity Desktop / CLI (`agy`)**, **Node.js 22+** et **Git**.

### Option 1 : Laisser votre agent Antigravity l'installer *(le plus simple)*

Copiez et envoyez ce message à votre agent Antigravity :

```text
Aide-moi à installer ce plugin Antigravity : https://github.com/szchan/agy-claude-plugins
```

### Option 2 : Installateur en une ligne dans le terminal

**macOS / Linux (`bash` / `zsh`) :**

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

**Windows (`PowerShell`) :**

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

> `--with-cli` ajoute `agy-cpm` au `PATH` de votre terminal ; `--with-shim` active également les commandes `agy plugin marketplace ...` et `agy plugin install <plugin>@<marketplace>`. Omettez ces options si vous souhaitez uniquement la barre latérale Desktop et les commandes en chat.

<details>
<summary>Options avancées, installation manuelle via Release <code>.zip</code> ou compilation depuis les sources</summary>

#### Options de l'installateur

- **Version précise** : `--version <x.y.z>` (macOS/Linux) ou `-Version <x.y.z>` (Windows)
- **Depuis une branche ou un tag GitHub** : `--ref <branch|tag>` (ex. `--ref develop`) ou `-Ref <branch|tag>`
- **Ignorer la vérification SLSA** *(déconseillé)* : `--skip-attestation` ou `-SkipAttestation`

#### Installer depuis une archive `.zip` GitHub Release

```bash
# Optionnel : vérifier la provenance SLSA avec GitHub CLI
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

#### Compiler et installer depuis les sources

```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

</details>

### Premiers pas après l'installation

1. Ouvrez **Claude Plugins** dans la barre latérale gauche d'Antigravity Desktop.
2. Parcourez **Claude Official** / **Claude Community**, utilisez la recherche ou les catégories, ou cliquez sur **+ Add Plugin** pour installer depuis Git ou un dossier local.
3. Consultez le rapport de compatibilité puis cliquez sur **Install**.

---

## Comment l'utiliser

### Barre latérale Desktop (`Claude Plugins`)

- **Parcourir et filtrer** : Naviguez entre **Claude Official**, **Claude Community**, vos marketplaces personnalisés et l'onglet **Installed**, avec recherche en direct et filtres par catégorie.
- **Ajouter un marketplace (`+ Add Marketplace`)** : Saisissez un dépôt GitHub `owner/repo`, une URL GitHub, une URL `marketplace.json` ou un chemin local.
- **Installer n'importe quel plugin (`+ Add Plugin`)** :
  - **From Marketplace** : Utilisez **Search All** pour chercher dans tous vos marketplaces en une fois ou entrez `<plugin>@<marketplace>`.
  - **Direct Source (Git / Local)** : Indiquez un dépôt `owner/repo`, une URL Git/SSH ou un dossier local, avec choix optionnel de branche/tag/SHA, sous-dossier et nom personnalisé.
- **Gérer les plugins installés** : Activez, désactivez ou désinstallez un plugin en un clic depuis **Installed**.

| Ajouter depuis un Marketplace ou Git / Local | Aperçu de compatibilité avant installation |
| :---: | :---: |
| <img src="../images/add-plugin.png" alt="Fenêtre Add Claude Plugin prenant en charge la recherche sur les marketplaces et les sources Git ou locales" width="100%" /> | <img src="../images/compat-preview.png" alt="Fenêtre d'aperçu du rapport de compatibilité avant installation" width="100%" /> |

### Dans le chat (`/claude-plugin` & `/claude-marketplace`)

Discutez naturellement avec Antigravity dans le chat Desktop ou `agy` TUI :

```text
/claude-plugin cherche des plugins de code review dans claude-plugins-official
```

```text
/claude-plugin inspecte et installe owner/my-claude-plugin sur la branche main
```

```text
/claude-marketplace ajoute anthropics/skills
```

---

## Fonctionnement de la compatibilité automatique

Lorsque vous inspectez ou installez un plugin Claude Code, l'adaptateur intégré le traduit automatiquement au format Antigravity et vous signale toute particularité à l'avance :

| Composant Claude | Traitement dans Antigravity |
| :--- | :--- |
| **Manifeste & collisions de noms** | Génère un `plugin.json` valide. Si un plugin portant le même nom existe déjà, ajoute automatiquement le préfixe `cc-` (ou vous laisse personnaliser le nom). |
| **Skills & commandes slash** | Normalise `skills/*/SKILL.md` et convertit les commandes `commands/*.md` en skills Antigravity. |
| **Sous-agents (`agents/*.md`)** | Mappe les permissions d'outils (`Read`, `Edit`, `Write`, `Bash`, `WebSearch`, etc.) vers les outils natifs Antigravity et préfixe en `cc-` en cas de conflit avec un agent intégré. |
| **Règles & `CLAUDE.md`** | Copie `rules/` et transforme `CLAUDE.md` en `rules/claude.md` avec `trigger: always_on`. |
| **Serveurs MCP (`.mcp.json`)** | Convertit en `mcp_config.json`, réécrit `${CLAUDE_PLUGIN_ROOT}` en `${PLUGIN_ROOT}`, déclare les variables `${VAR}` et relie les anciens serveurs SSE via `mcp-remote`. |
| **Hooks (`hooks/hooks.json`)** | Déplace les hooks vers `hooks.json`, met à jour les chemins et signale les matchers propres à Claude. |
| **Configurations LSP (`.lsp.json`)** | Ignorées proprement avec un avertissement, Antigravity ne chargeant pas les définitions LSP de Claude Code. |

**Badges de compatibilité affichés avant l'installation :**
- **`native`** — Prêt à l'emploi sans aucune modification.
- **`adapted`** — Converti automatiquement sans perte fonctionnelle.
- **`partial`** — Utilisable avec de légers avertissements (préfixe `cc-`, passerelle SSE, matchers Claude ou LSP ignoré).
- **`unsupported`** — Aucun composant utilisable ou bloqué par une erreur de configuration.

---

## Mises à jour automatiques et sécurité

- **Mises à jour en arrière-plan** : Par défaut, Claude Plugins vérifie les GitHub Releases toutes les **6 heures** et télécharge automatiquement les mises à jour vérifiées. Une bannière discrète s'affiche en haut lorsqu'un redémarrage est nécessaire.
- **Personnalisable à tout moment** : Ouvrez **Settings** en haut de **Claude Plugins** (ou exécutez `agy-cpm config`) pour lancer une vérification manuelle, activer/désactiver les mises à jour automatiques ou régler la fréquence (`1h` à `72h`).

<details>
<summary>Vérification des téléchargements et mises à jour (SHA-256 + SLSA Build Provenance)</summary>

Chaque archive `.zip` officielle est compilée sur GitHub Actions et publiée avec sa somme `SHA256SUMS.txt`, son manifeste `latest.json` et son bundle d'attestation Sigstore **SLSA Build Provenance** (`*.sigstore.json`).

Les installateurs (`install.sh` / `install.ps1`) ainsi que le module de mise à jour intégré vérifient le **SHA-256** et appliquent une vérification stricte (fail-closed) de la **provenance SLSA** (via `gh attestation verify`, `cosign` ou le vérificateur Node `sigstore` embarqué), liée au workflow de release et au tag de ce dépôt.

Vous pouvez également vérifier manuellement toute archive téléchargée avec GitHub CLI :

```bash
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins
```

</details>

---

## CLI du terminal (`agy-cpm`) et intégration shell

> **Configuration la plus rapide** : Ouvrez **Claude Plugins** dans Antigravity Desktop et cliquez sur **CLI Setup** pour copier les commandes exactes adaptées à votre système (**macOS / Linux**, **Windows PowerShell** ou **Fish**).

<details>
<summary>Configuration manuelle du PATH, wrapper shell et dossier d'état partagé</summary>

#### macOS / Linux (`zsh` / `bash` / `fish`)

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# Optionnel : activer `agy plugin marketplace ...` et `agy plugin install <p>@<mp>`
eval "$(agy-cpm shell-init zsh)"   # ou bash
# Fish : agy-cpm shell-init fish | source
```

#### Windows (`PowerShell`)

```powershell
# Ajouter agy-cpm au PATH utilisateur
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# Optionnel : ajouter à $PROFILE pour activer `agy plugin marketplace ...`
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

#### Dossier d'état partagé

La barre latérale Desktop, les commandes en chat et `agy-cpm` partagent la même configuration et le même cache :
- **macOS / Linux** : `~/.config/agy-claude-plugins/` (ou `$XDG_CONFIG_HOME/agy-claude-plugins/`)
- **Windows** : `%APPDATA%\agy-claude-plugins\`
- Modifiable partout via la variable d'environnement `AGY_CPM_DATA_DIR`.

</details>

### Commandes CLI courantes

```bash
# Marketplaces
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm marketplace remove <id>

# Rechercher, inspecter et installer (Marketplace ou Git/Local direct)
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm install owner/claude-plugin --ref main --subpath plugins/demo
agy-cpm install ./my-local-plugin --name custom-plugin --dry-run

# Gérer les plugins installés
agy-cpm list
agy-cpm enable code-review
agy-cpm disable code-review
agy-cpm uninstall code-review

# Mises à jour, réglages et diagnostic
agy-cpm self-update [--check]
agy-cpm config [list | get <key> | set <key> <value> | reset]
agy-cpm doctor
```

---

## Questions fréquentes

<details>
<summary><strong>Où saisir les clés API ou variables d'environnement requises par un plugin MCP ?</strong></summary>

L'aperçu avant installation liste les variables d'environnement nécessaires. Une fois le plugin installé, ouvrez sa page **Customizations** dans Antigravity pour renseigner ces valeurs.

</details>

<details>
<summary><strong>Pourquoi <code>cc-</code> a-t-il été ajouté devant le nom de mon plugin installé ?</strong></summary>

Si Antigravity possède déjà un autre plugin (ou sous-agent intégré) portant le même nom, Claude Plugins ajoute automatiquement le préfixe `cc-` afin d'éviter tout écrasement. Vous pouvez modifier le nom dans la fenêtre d'aperçu ou passer `--name <nom>` / `--no-prefix` en CLI.

</details>

<details>
<summary><strong>Comment changer la langue ou désactiver les mises à jour automatiques ?</strong></summary>

L'interface Desktop suit automatiquement la langue d'Antigravity parmi les 8 langues prises en charge (avec l'anglais par défaut). Pour régler ou couper les mises à jour automatiques, ouvrez **Settings** depuis **Claude Plugins** ou exécutez `agy-cpm config set autoUpdate false`.

</details>

<details>
<summary><strong>Quelque chose ne fonctionne pas — comment diagnostiquer mon installation ?</strong></summary>

Exécutez `agy-cpm doctor` dans votre terminal pour vérifier votre OS, votre version de Node.js, le chemin de `agy`, `git`, `settings.json` et le dossier d'état partagé.

</details>

---

## Contribuer, documentation et licence

- **Contribuer** : [CONTRIBUTE.md](../../CONTRIBUTE.md) — configuration locale, itération UI rapide, conventions multiplateformes et processus de release
- **Historique des versions** : [CHANGELOG.md](../../CHANGELOG.md) — notes de version
- **Spécifications et architecture** : [docs/spec.md](../spec.md) · [docs/design.md](../design.md) · [AGENTS.md](../../AGENTS.md)
- **Licence** : [MIT](../../LICENSE)
