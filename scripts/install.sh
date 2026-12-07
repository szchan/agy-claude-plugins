#!/usr/bin/env bash
set -euo pipefail

# Installer for agy-claude-plugins (macOS & Linux)
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash
#   curl -fsSL ... | bash -s -- --with-cli --with-shim

REPO="${REPO:-szchan/agy-claude-plugins}"
REF="${REF:-main}"
WITH_CLI=0
WITH_SHIM=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --repo)
      REPO="$2"
      shift 2
      ;;
    --ref)
      REF="$2"
      shift 2
      ;;
    --with-cli)
      WITH_CLI=1
      shift
      ;;
    --with-shim)
      WITH_CLI=1
      WITH_SHIM=1
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Install claude-plugins into Antigravity (macOS & Linux)

Options:
  --repo <owner/repo>  GitHub repository (default: $REPO)
  --ref <branch|tag>   Git ref to download (default: main)
  --with-cli           Add plugin bin/ directory to shell PATH rc file
  --with-shim          Also enable `agy plugin marketplace` / `agy plugin install <p>@<mp>` shell shim
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 20) is required." >&2
  exit 1
fi

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)"
LOCAL_ROOT=""
if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/../plugin.json" ] && [ -d "$SCRIPT_DIR/../dist" ]; then
  LOCAL_ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)"
fi

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

PLUGIN_SRC=""
if [ -n "$LOCAL_ROOT" ]; then
  echo "Installing from local checkout: $LOCAL_ROOT"
  PLUGIN_SRC="$LOCAL_ROOT"
else
  TARBALL_URL="https://github.com/${REPO}/archive/refs/heads/${REF}.tar.gz"
  if echo "$REF" | grep -qE '^v[0-9]'; then
    TARBALL_URL="https://github.com/${REPO}/archive/refs/tags/${REF}.tar.gz"
  fi
  echo "Downloading ${REPO}@${REF}..."
  curl -fsSL "$TARBALL_URL" -o "$TMP_DIR/repo.tar.gz"
  tar -xzf "$TMP_DIR/repo.tar.gz" -C "$TMP_DIR"
  EXTRACTED_DIR="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
  if [ -z "$EXTRACTED_DIR" ] || [ ! -f "$EXTRACTED_DIR/plugin.json" ]; then
    echo "Error: Could not locate plugin.json in downloaded archive." >&2
    exit 1
  fi
  if [ ! -d "$EXTRACTED_DIR/dist" ]; then
    echo "Building plugin from source..."
    (cd "$EXTRACTED_DIR" && npm ci && npm run build)
  fi
  PLUGIN_SRC="$EXTRACTED_DIR"
fi

# Stage lean runtime bundle
STAGED_DIR="$TMP_DIR/claude-plugins"
mkdir -p "$STAGED_DIR"
for item in plugin.json mcp_config.json README.md assets skills bin dist; do
  if [ -e "$PLUGIN_SRC/$item" ]; then
    cp -R "$PLUGIN_SRC/$item" "$STAGED_DIR/$item"
  fi
done
if [ -f "$PLUGIN_SRC/LICENSE" ]; then
  cp "$PLUGIN_SRC/LICENSE" "$STAGED_DIR/LICENSE"
fi
chmod +x "$STAGED_DIR/bin/agy-cpm"

INSTALLED_PLUGIN_DIR="${HOME}/.gemini/config/plugins/claude-plugins"
if command -v agy >/dev/null 2>&1; then
  echo "Validating and installing via agy CLI..."
  agy plugin validate --strict "$STAGED_DIR"
  agy plugin install "$STAGED_DIR"
else
  echo "agy CLI not found in PATH; copying directly to $INSTALLED_PLUGIN_DIR..."
  rm -rf "$INSTALLED_PLUGIN_DIR"
  mkdir -p "$(dirname "$INSTALLED_PLUGIN_DIR")"
  cp -R "$STAGED_DIR" "$INSTALLED_PLUGIN_DIR"
fi

BIN_DIR="$INSTALLED_PLUGIN_DIR/bin"
echo "Installed claude-plugins to $INSTALLED_PLUGIN_DIR"

if [ "$WITH_CLI" -eq 1 ]; then
  SHELL_NAME="$(basename "${SHELL:-zsh}")"
  case "$SHELL_NAME" in
    bash)
      RC_FILE="$HOME/.bashrc"
      PATH_LINE="export PATH=\"${BIN_DIR}:\$PATH\""
      SHIM_LINE='eval "$(agy-cpm shell-init bash)"'
      ;;
    fish)
      RC_FILE="$HOME/.config/fish/config.fish"
      mkdir -p "$(dirname "$RC_FILE")"
      PATH_LINE="fish_add_path \"${BIN_DIR}\""
      SHIM_LINE='agy-cpm shell-init fish | source'
      ;;
    *)
      RC_FILE="$HOME/.zshrc"
      PATH_LINE="export PATH=\"${BIN_DIR}:\$PATH\""
      SHIM_LINE='eval "$(agy-cpm shell-init zsh)"'
      ;;
  esac

  touch "$RC_FILE"
  if ! grep -Fq "$BIN_DIR" "$RC_FILE"; then
    {
      echo ""
      echo "# agy-claude-plugins CLI"
      echo "$PATH_LINE"
    } >> "$RC_FILE"
    echo "Added PATH entry to $RC_FILE"
  fi

  if [ "$WITH_SHIM" -eq 1 ] && ! grep -Fq "agy-cpm shell-init" "$RC_FILE"; then
    echo "$SHIM_LINE" >> "$RC_FILE"
    echo "Added shell shim to $RC_FILE"
  fi
  echo "Restart your shell or run: source \"$RC_FILE\""
fi

echo "Done! Open Antigravity Desktop and click \"Claude Plugins\" in the left sidebar."
