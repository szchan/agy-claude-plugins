<div align="center">

<img src="../../assets/logo.svg" width="84" alt="Claude Plugins for Antigravity" />

<h1>Claude Plugins for Antigravity</h1>

<p>Explora, inspecciona e instala plugins de Claude Code directamente en Google Antigravity — en escritorio, chat y terminal.</p>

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
  <strong>Español</strong> ·
  <a href="./README.fr.md">Français</a> ·
  <a href="./README.de.md">Deutsch</a>
</p>

<p>
  <a href="#inicio-rápido">Inicio rápido</a> ·
  <a href="#puntos-clave">Características</a> ·
  <a href="#cómo-usarlo">Cómo usarlo</a> ·
  <a href="#cómo-funciona-la-compatibilidad-automática">Compatibilidad</a> ·
  <a href="#actualizaciones-automáticas-y-seguridad">Actualizaciones y seguridad</a> ·
  <a href="#cli-de-terminal-agy-cpm-e-integración-de-shell">CLI de terminal</a> ·
  <a href="#preguntas-frecuentes">FAQ</a>
</p>

<br />
<img src="../images/marketplace.png" alt="Barra lateral Claude Plugins en Antigravity Desktop" width="100%" />

</div>

---

## Tres formas sincronizadas de usarlo

Todo se mantiene sincronizado: los marketplaces que añadas o los plugins que instales en un lugar aparecen al instante en los demás:

| Interfaz | Ideal para | Qué obtienes |
| :--- | :--- | :--- |
| **Barra lateral de Antigravity Desktop (`Claude Plugins`)** *(Recomendado)* | Exploración visual y gestión con un clic | Marketplaces Oficial y Comunitario precargados, `+ Add Plugin` (búsqueda global o instalación directa desde Git/carpeta local), vista previa de compatibilidad, activar/desactivar/desinstalar en un clic, **Settings** con autoactualización e interfaz en 8 idiomas |
| **Comandos en el chat (`/claude-plugin`, `/claude-marketplace`)** | Gestionar plugins sin salir de la conversación | Pide a Antigravity en lenguaje natural que busque marketplaces, compruebe compatibilidad, añada fuentes personalizadas o instale plugins en el chat o en `agy` TUI |
| **CLI de terminal (`agy-cpm`) + acceso directo opcional `agy`** | Automatización, terminal y diagnóstico | CLI multiplataforma (`macOS`, `Windows`, `Linux`) más un envoltorio opcional de shell para usar `agy plugin marketplace ...` y `agy plugin install <plugin>@<marketplace>` directamente |

---

## Puntos clave

- **Marketplaces Oficial y Comunitario listos para usar**: Precargado con **Claude Official** (`anthropics/claude-plugins-official`) y **Claude Community** (`anthropics/claude-plugins-community`), además de cualquier marketplace personalizado desde GitHub, una URL JSON o una carpeta local.
- **Instalación directa desde cualquier fuente (`+ Add Plugin`)**: Instala plugins independientes directamente desde cualquier repositorio de GitHub (`owner/repo`), URL de Git, rama/etiqueta/commit SHA, subdirectorio o carpeta local sin necesidad de estar en un marketplace.
- **Vista previa de compatibilidad y protección contra conflictos**: Inspecciona skills, comandos, subagentes, servidores MCP, hooks y variables de entorno necesarias antes de instalar, con prefijo automático `cc-` si ya existe un plugin con ese nombre en Antigravity.
- **Interfaz en 8 idiomas sincronizada con Antigravity**: Se adapta automáticamente al idioma de Antigravity (con respaldo del idioma del sistema/navegador e inglés) en Español, English, 简体中文, 繁體中文, 日本語, 한국어, Français y Deutsch.
- **Apariencia nativa de Antigravity**: Se adapta automáticamente a los temas claro y oscuro y al estilo visual de Antigravity para ofrecer una experiencia totalmente coherente.
- **Instalaciones y actualizaciones protegidas contra ataques a la cadena de suministro**: Utiliza [SLSA Build Provenance](https://slsa.dev/) para verificar cada instalación y actualización en segundo plano — comprueba GitHub Releases cada 6 horas por defecto, muestra un discreto aviso superior y se controla por completo desde **Settings**.

---

## Inicio rápido

**Requisitos**: **Antigravity Desktop / CLI (`agy`)**, **Node.js 22+** y **Git**.

### Opción 1: Deja que tu agente de Antigravity lo instale *(la más fácil)*

Copia y envía este mensaje a tu agente de Antigravity:

```text
Ayúdame a instalar este plugin de Antigravity: https://github.com/szchan/agy-claude-plugins
```

### Opción 2: Instalador de una línea en terminal

**macOS / Linux (`bash` / `zsh`):**

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

**Windows (`PowerShell`):**

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

> `--with-cli` añade `agy-cpm` al `PATH` de tu terminal; `--with-shim` también habilita los comandos `agy plugin marketplace ...` y `agy plugin install <plugin>@<marketplace>`. Omite cualquiera de las dos opciones si solo quieres la barra lateral de Desktop y los comandos en chat.

<details>
<summary>Opciones avanzadas, instalación manual desde Release <code>.zip</code> o compilación desde el código fuente</summary>

#### Opciones del instalador

- **Versión específica**: `--version <x.y.z>` (macOS/Linux) o `-Version <x.y.z>` (Windows)
- **Desde una rama o etiqueta de GitHub**: `--ref <branch|tag>` (p. ej. `--ref develop`) o `-Ref <branch|tag>`
- **Omitir verificación SLSA** *(no recomendado)*: `--skip-attestation` o `-SkipAttestation`

#### Instalar desde un `.zip` de GitHub Release

```bash
# Opcional: verificar la procedencia SLSA con GitHub CLI
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

#### Compilar e instalar desde el código fuente

```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

</details>

### Primeros pasos tras instalar

1. Abre **Claude Plugins** desde la barra lateral izquierda de Antigravity Desktop.
2. Explora **Claude Official** / **Claude Community**, busca por palabra clave o categoría, o haz clic en **+ Add Plugin** para instalar desde Git o una carpeta local.
3. Revisa el informe de compatibilidad previo y haz clic en **Install**.

---

## Cómo usarlo

### Barra lateral de escritorio (`Claude Plugins`)

- **Explorar y filtrar**: Cambia entre **Claude Official**, **Claude Community**, los marketplaces personalizados que hayas añadido y tu pestaña **Installed**, con búsqueda instantánea y filtros por categoría.
- **Añadir marketplaces personalizados (`+ Add Marketplace`)**: Introduce `owner/repo` de GitHub, una URL de GitHub, la URL directa de `marketplace.json` o una ruta local.
- **Instalar cualquier plugin (`+ Add Plugin`)**:
  - **From Marketplace**: Usa **Search All** para buscar en todos los marketplaces a la vez o escribe `<plugin>@<marketplace>`.
  - **Direct Source (Git / Local)**: Introduce un repo `owner/repo`, URL Git/SSH o carpeta local, con opción de elegir rama/etiqueta/SHA, subdirectorio y nombre personalizado antes de instalar.
- **Gestionar plugins instalados**: Activa, desactiva o desinstala plugins con un clic desde **Installed**.

| Añadir desde Marketplace o Git / Local | Vista previa de compatibilidad |
| :---: | :---: |
| <img src="../images/add-plugin.png" alt="Ventana Add Claude Plugin compatible con búsqueda en marketplaces y fuentes Git o locales" width="100%" /> | <img src="../images/compat-preview.png" alt="Ventana de vista previa del informe de compatibilidad antes de instalar" width="100%" /> |

### En el chat (`/claude-plugin` y `/claude-marketplace`)

Pídeselo a Antigravity de forma natural en el chat de Desktop o en `agy` TUI:

```text
/claude-plugin busca plugins de code review en claude-plugins-official
```

```text
/claude-plugin inspecciona e instala owner/my-claude-plugin en la rama main
```

```text
/claude-marketplace añade anthropics/skills
```

---

## Cómo funciona la compatibilidad automática

Al inspeccionar o instalar un plugin de Claude Code, el adaptador integrado lo convierte automáticamente en un plugin válido para Antigravity y te muestra cualquier advertencia antes de continuar:

| Componente de Claude | Qué ocurre en Antigravity |
| :--- | :--- |
| **Manifiesto y nombre** | Genera un `plugin.json` válido. Si ya existe un plugin con ese nombre en Antigravity, añade automáticamente el prefijo `cc-` (o te deja elegir otro nombre). |
| **Skills y comandos** | Normaliza `skills/*/SKILL.md` y convierte los comandos slash `commands/*.md` en skills de Antigravity. |
| **Subagentes (`agents/*.md`)** | Mapea permisos de herramientas (`Read`, `Edit`, `Write`, `Bash`, `WebSearch`, etc.) a herramientas nativas de Antigravity y añade `cc-` si hay conflicto con agentes integrados. |
| **Reglas y `CLAUDE.md`** | Copia `rules/` y convierte `CLAUDE.md` en `rules/claude.md` con `trigger: always_on`. |
| **Servidores MCP (`.mcp.json`)** | Convierte la configuración a `mcp_config.json`, reescribe `${CLAUDE_PLUGIN_ROOT}` a `${PLUGIN_ROOT}`, declara variables `${VAR}` y adapta servidores SSE heredados con `mcp-remote`. |
| **Hooks (`hooks/hooks.json`)** | Mueve los hooks a `hooks.json`, actualiza las rutas raíz y avisa si hay selectores específicos de Claude. |
| **Configuración LSP (`.lsp.json`)** | Se omite de forma segura con un aviso, ya que Antigravity no carga definiciones LSP de Claude Code. |

**Niveles de compatibilidad mostrados antes de instalar:**
- **`native`** — Listo tal cual, sin ajustes necesarios.
- **`adapted`** — Convertido automáticamente sin problemas (comandos slash, herramientas de subagentes, etc.).
- **`partial`** — Funcional con avisos menores (prefijo `cc-`, puente SSE, hooks propios de Claude o LSP omitido).
- **`unsupported`** — Sin componentes utilizables o bloqueado por un error de configuración.

---

## Actualizaciones automáticas y seguridad

- **Actualizaciones en segundo plano**: Por defecto, comprueba GitHub Releases cada **6 horas** y descarga actualizaciones verificadas automáticamente. Cuando hay una lista, aparece un discreto banner superior para reiniciar y aplicarla.
- **Personalízalo cuando quieras**: Abre **Settings** en la barra superior de **Claude Plugins** (o usa `agy-cpm config`) para comprobar manualmente, activar/desactivar las actualizaciones automáticas o ajustar la frecuencia (`1h` a `72h`).

<details>
<summary>Cómo se verifican las descargas y actualizaciones (SHA-256 + SLSA Build Provenance)</summary>

Cada archivo `.zip` oficial se compila en GitHub Actions y se publica junto con su suma `SHA256SUMS.txt`, el manifiesto `latest.json` y el paquete de atestación Sigstore **SLSA Build Provenance** (`*.sigstore.json`).

Tanto los instaladores (`install.sh` / `install.ps1`) como el actualizador integrado comprueban el **SHA-256** y aplican verificación estricta (fail-closed) de **SLSA Build Provenance** (mediante `gh attestation verify`, `cosign` o el verificador `sigstore` en Node incluido), vinculada al flujo de publicación y etiqueta de este repositorio.

También puedes verificar manualmente cualquier archivo descargado con GitHub CLI:

```bash
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins
```

</details>

---

## CLI de terminal (`agy-cpm`) e integración de shell

> **La forma más rápida de configurarlo**: Abre **Claude Plugins** en Antigravity Desktop y haz clic en **CLI Setup** para copiar los comandos exactos para tu sistema (**macOS / Linux**, **Windows PowerShell** o **Fish**).

<details>
<summary>Configuración manual de PATH, shell shim y directorio de estado compartido</summary>

#### macOS / Linux (`zsh` / `bash` / `fish`)

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# Opcional: habilita `agy plugin marketplace ...` y `agy plugin install <p>@<mp>`
eval "$(agy-cpm shell-init zsh)"   # o bash
# Fish: agy-cpm shell-init fish | source
```

#### Windows (`PowerShell`)

```powershell
# Añadir agy-cpm al PATH del usuario
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# Opcional: añadir a $PROFILE para habilitar `agy plugin marketplace ...`
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

#### Directorio de estado compartido

La barra lateral, los comandos en chat y `agy-cpm` comparten la misma configuración y caché:
- **macOS / Linux**: `~/.config/agy-claude-plugins/` (o `$XDG_CONFIG_HOME/agy-claude-plugins/`)
- **Windows**: `%APPDATA%\agy-claude-plugins\`
- Puedes cambiarlo en cualquier lugar mediante la variable `AGY_CPM_DATA_DIR`.

</details>

### Comandos CLI habituales

```bash
# Marketplaces
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm marketplace remove <id>

# Buscar, inspeccionar e instalar (Marketplace o Git/Local directo)
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm install owner/claude-plugin --ref main --subpath plugins/demo
agy-cpm install ./my-local-plugin --name custom-plugin --dry-run

# Gestionar plugins instalados
agy-cpm list
agy-cpm enable code-review
agy-cpm disable code-review
agy-cpm uninstall code-review

# Actualizaciones, ajustes y diagnóstico
agy-cpm self-update [--check]
agy-cpm config [list | get <key> | set <key> <value> | reset]
agy-cpm doctor
```

---

## Preguntas frecuentes

<details>
<summary><strong>¿Dónde introduzco las claves API o variables de entorno que pide un plugin MCP?</strong></summary>

La vista previa previa a la instalación muestra todas las variables de entorno requeridas. Después de instalarlo, abre la página **Customizations** de ese plugin en Antigravity para rellenarlas.

</details>

<details>
<summary><strong>¿Por qué se añadió <code>cc-</code> delante del nombre de mi plugin instalado?</strong></summary>

Si Antigravity ya tiene otro plugin (o subagente integrado) con el mismo nombre, Claude Plugins añade automáticamente `cc-` para no sobrescribir tu configuración actual. Puedes cambiar el nombre en la vista previa o usar `--name <nombre>` / `--no-prefix` en la CLI.

</details>

<details>
<summary><strong>¿Cómo cambio el idioma o desactivo las actualizaciones automáticas?</strong></summary>

La interfaz sigue automáticamente el idioma de Antigravity entre los 8 idiomas compatibles (con inglés como respaldo). Para ajustar o desactivar las actualizaciones automáticas, entra en **Settings** desde **Claude Plugins** o ejecuta `agy-cpm config set autoUpdate false`.

</details>

<details>
<summary><strong>Algo no funciona — ¿cómo diagnostico mi entorno?</strong></summary>

Ejecuta `agy-cpm doctor` en tu terminal para comprobar tu sistema operativo, versión de Node.js, ruta de `agy`, `git`, `settings.json` y el directorio de estado compartido.

</details>

---

## Contribuir, documentación y licencia

- **Cómo contribuir**: [CONTRIBUTE.md](../../CONTRIBUTE.md) — desarrollo local, iteración rápida de UI, normas multiplataforma y flujo de publicación
- **Registro de cambios**: [CHANGELOG.md](../../CHANGELOG.md) — historial de versiones
- **Especificaciones y arquitectura**: [docs/spec.md](../spec.md) · [docs/design.md](../design.md) · [AGENTS.md](../../AGENTS.md)
- **Licencia**: [MIT](../../LICENSE)
