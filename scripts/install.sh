#!/usr/bin/env bash
set -euo pipefail

# Installer for agy-claude-plugins (macOS & Linux)
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash
#   curl -fsSL ... | bash -s -- --with-cli --with-shim
#   curl -fsSL ... | bash -s -- --version 0.2.0
#   curl -fsSL ... | bash -s -- --ref develop

REPO="${REPO:-szchan/agy-claude-plugins}"
VERSION="${VERSION:-}"
REF="${REF:-}"
WITH_CLI=0
WITH_SHIM=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --repo)
      REPO="$2"
      shift 2
      ;;
    --version)
      VERSION="$2"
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
  --version <x.y.z>    Install a specific GitHub Release version (default: latest release)
  --ref <branch|tag>   Install from a GitHub branch/tag source archive instead of a Release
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

if [ -n "$VERSION" ] && [ -n "$REF" ]; then
  echo "Error: --version and --ref cannot be used together." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 22) is required." >&2
  exit 1
fi

resolve_agy_bin() {
  if [ -n "${AGY_BIN:-}" ] && [ -x "$AGY_BIN" ]; then
    printf '%s\n' "$AGY_BIN"
    return 0
  fi
  if command -v agy >/dev/null 2>&1; then
    command -v agy
    return 0
  fi
  for candidate in \
    /opt/homebrew/bin/agy \
    /usr/local/bin/agy \
    "${HOME}/.local/bin/agy" \
    "${HOME}/.cargo/bin/agy"; do
    if [ -x "$candidate" ]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

stage_runtime_from_dir() {
  local src_dir="$1"
  local dest_dir="$2"
  mkdir -p "$dest_dir"
  for item in plugin.json mcp_config.json README.md assets skills bin dist; do
    if [ -e "$src_dir/$item" ]; then
      cp -R "$src_dir/$item" "$dest_dir/$item"
    fi
  done
  if [ -f "$src_dir/LICENSE" ]; then
    cp "$src_dir/LICENSE" "$dest_dir/LICENSE"
  fi
}

extract_zip_to_dir() {
  local zip_file="$1"
  local dest_dir="$2"
  mkdir -p "$dest_dir"
  if command -v unzip >/dev/null 2>&1; then
    unzip -q "$zip_file" -d "$dest_dir"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m zipfile -e "$zip_file" "$dest_dir"
  elif command -v bsdtar >/dev/null 2>&1; then
    bsdtar -xf "$zip_file" -C "$dest_dir"
  else
    echo "Error: unzip, python3, or bsdtar is required to extract the release archive." >&2
    exit 1
  fi
}

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)"
LOCAL_ROOT=""
if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/../plugin.json" ] && [ -f "$SCRIPT_DIR/../package.json" ]; then
  LOCAL_ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)"
fi

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

STAGED_DIR="$TMP_DIR/claude-plugins"

if [ -n "$LOCAL_ROOT" ] && [ -z "$VERSION" ] && [ -z "$REF" ]; then
  echo "Installing from local checkout: $LOCAL_ROOT"
  if [ ! -d "$LOCAL_ROOT/dist" ]; then
    if [ -d "$LOCAL_ROOT/node_modules" ]; then
      echo "Building plugin from local checkout..."
      (cd "$LOCAL_ROOT" && npm run build)
    else
      echo "Error: dist/ not found in local checkout. Run \"npm ci && npm run build\" first." >&2
      exit 1
    fi
  fi
  stage_runtime_from_dir "$LOCAL_ROOT" "$STAGED_DIR"
elif [ -n "$REF" ]; then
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
  stage_runtime_from_dir "$EXTRACTED_DIR" "$STAGED_DIR"
else
  if [ -n "$VERSION" ]; then
    VER="${VERSION#v}"
    MANIFEST_URL="https://github.com/${REPO}/releases/download/v${VER}/latest.json"
    echo "Fetching release manifest for ${REPO} v${VER}..."
  else
    MANIFEST_URL="https://github.com/${REPO}/releases/latest/download/latest.json"
    echo "Fetching latest release manifest for ${REPO}..."
  fi

  MANIFEST_PATH="$TMP_DIR/latest.json"
  if ! curl -fsSL "$MANIFEST_URL" -o "$MANIFEST_PATH"; then
    echo "Error: Failed to fetch release manifest from $MANIFEST_URL." >&2
    echo "Hint: If no GitHub Release has been published yet, install from source using --ref develop (or --ref main)." >&2
    exit 1
  fi

  PARSED_INFO="$(node -e "
    const fs = require('node:fs');
    const m = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
    if (!m || !m.asset || !m.asset.url || !m.asset.sha256 || !m.asset.name) {
      throw new Error('Invalid latest.json manifest');
    }
    process.stdout.write([m.version, m.asset.name, m.asset.url, m.asset.sha256].join('\n'));
  " "$MANIFEST_PATH")"

  REL_VERSION="$(printf '%s\n' "$PARSED_INFO" | sed -n '1p')"
  ASSET_NAME="$(printf '%s\n' "$PARSED_INFO" | sed -n '2p')"
  ASSET_URL="$(printf '%s\n' "$PARSED_INFO" | sed -n '3p')"
  EXPECTED_SHA256="$(printf '%s\n' "$PARSED_INFO" | sed -n '4p')"

  ZIP_PATH="$TMP_DIR/$ASSET_NAME"
  echo "Downloading claude-plugins v${REL_VERSION} (${ASSET_NAME})..."
  curl -fsSL "$ASSET_URL" -o "$ZIP_PATH"

  echo "Verifying SHA-256 checksum..."
  node -e "
    const crypto = require('node:crypto');
    const fs = require('node:fs');
    const actual = crypto.createHash('sha256').update(fs.readFileSync(process.argv[1])).digest('hex');
    const expected = String(process.argv[2]).toLowerCase();
    if (actual !== expected) {
      console.error('SHA-256 mismatch: expected ' + expected + ', got ' + actual);
      process.exit(1);
    }
  " "$ZIP_PATH" "$EXPECTED_SHA256"

  extract_zip_to_dir "$ZIP_PATH" "$STAGED_DIR"
  if [ ! -f "$STAGED_DIR/plugin.json" ]; then
    echo "Error: Extracted release zip is missing plugin.json." >&2
    exit 1
  fi
fi

chmod +x "$STAGED_DIR/bin/agy-cpm"

INSTALLED_PLUGIN_DIR="${HOME}/.gemini/config/plugins/claude-plugins"
if AGY_RESOLVED="$(resolve_agy_bin)"; then
  echo "Validating and installing via agy CLI ($AGY_RESOLVED)..."
  "$AGY_RESOLVED" plugin validate --strict "$STAGED_DIR"
  "$AGY_RESOLVED" plugin install "$STAGED_DIR"
else
  echo "agy CLI not found; copying directly to $INSTALLED_PLUGIN_DIR..."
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
