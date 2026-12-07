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
SKIP_ATTESTATION=0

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
    --skip-attestation)
      SKIP_ATTESTATION=1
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
  --skip-attestation   Skip SLSA build provenance verification (not recommended)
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

NODE_VERSION_RAW="$(node -v 2>/dev/null || true)"
NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
case "$NODE_MAJOR" in
  ''|*[!0-9]*) NODE_MAJOR=0 ;;
esac
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "Error: Node.js >= 22 is required (found ${NODE_VERSION_RAW:-unknown})." >&2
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
    const attUrl = m.attestation && typeof m.attestation.url === 'string' ? m.attestation.url : '';
    process.stdout.write([m.version, m.asset.name, m.asset.url, m.asset.sha256, attUrl].join('\n'));
  " "$MANIFEST_PATH")"

  REL_VERSION="$(printf '%s\n' "$PARSED_INFO" | sed -n '1p')"
  ASSET_NAME="$(printf '%s\n' "$PARSED_INFO" | sed -n '2p')"
  ASSET_URL="$(printf '%s\n' "$PARSED_INFO" | sed -n '3p')"
  EXPECTED_SHA256="$(printf '%s\n' "$PARSED_INFO" | sed -n '4p' | tr '[:upper:]' '[:lower:]')"
  ATTESTATION_URL="$(printf '%s\n' "$PARSED_INFO" | sed -n '5p')"

  EXPECTED_PREFIX="https://github.com/${REPO}/releases/download/v${REL_VERSION}/"
  case "$ASSET_URL" in
    "${EXPECTED_PREFIX}"*) ;;
    *)
      echo "Error: Untrusted release asset URL: $ASSET_URL (expected prefix $EXPECTED_PREFIX)" >&2
      exit 1
      ;;
  esac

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

  if [ "$SKIP_ATTESTATION" -eq 1 ]; then
    echo "WARNING: Skipping SLSA build provenance verification (--skip-attestation)." >&2
  else
    echo "Verifying SLSA build provenance attestation..."
    BUNDLE_PATH="$TMP_DIR/attestation.sigstore.json"
    DEFAULT_BUNDLE_URL="${EXPECTED_PREFIX}claude-plugins-v${REL_VERSION}.sigstore.json"
    if [ -n "$ATTESTATION_URL" ]; then
      case "$ATTESTATION_URL" in
        "${EXPECTED_PREFIX}"*) TARGET_BUNDLE_URL="$ATTESTATION_URL" ;;
        *)
          echo "Error: Untrusted attestation URL: $ATTESTATION_URL (expected prefix $EXPECTED_PREFIX)" >&2
          exit 1
          ;;
      esac
    else
      TARGET_BUNDLE_URL="$DEFAULT_BUNDLE_URL"
    fi

    if ! curl -fsSL "$TARGET_BUNDLE_URL" -o "$BUNDLE_PATH" 2>/dev/null || [ ! -s "$BUNDLE_PATH" ]; then
      rm -f "$BUNDLE_PATH"
      API_URL="https://api.github.com/repos/${REPO}/attestations/sha256:${EXPECTED_SHA256}"
      API_JSON="$TMP_DIR/attestations-api.json"
      CURL_AUTH_ARGS=()
      if [ -n "${GITHUB_TOKEN:-}" ]; then
        CURL_AUTH_ARGS=(-H "Authorization: Bearer ${GITHUB_TOKEN}")
      elif [ -n "${GH_TOKEN:-}" ]; then
        CURL_AUTH_ARGS=(-H "Authorization: Bearer ${GH_TOKEN}")
      fi
      if curl -fsSL -H "Accept: application/vnd.github+json" ${CURL_AUTH_ARGS[@]+"${CURL_AUTH_ARGS[@]}"} "$API_URL" -o "$API_JSON" 2>/dev/null; then
        node -e "
          const fs = require('node:fs');
          const data = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
          const bundles = Array.isArray(data.attestations)
            ? data.attestations.map((a) => a && a.bundle).filter(Boolean)
            : [];
          if (bundles.length > 0) {
            fs.writeFileSync(process.argv[2], bundles.map((b) => JSON.stringify(b)).join('\n') + '\n');
          }
        " "$API_JSON" "$BUNDLE_PATH"
      fi
    fi

    SIGNER_WORKFLOW="${REPO}/.github/workflows/release.yml"
    SOURCE_REF="refs/tags/v${REL_VERSION}"
    PREDICATE_TYPE="https://slsa.dev/provenance/v1"
    VERIFIED=0

    if command -v gh >/dev/null 2>&1 && gh attestation --help >/dev/null 2>&1; then
      if [ -s "$BUNDLE_PATH" ]; then
        gh attestation verify "$ZIP_PATH" \
          --repo "$REPO" \
          --bundle "$BUNDLE_PATH" \
          --signer-workflow "$SIGNER_WORKFLOW" \
          --source-ref "$SOURCE_REF" \
          --predicate-type "$PREDICATE_TYPE"
      else
        gh attestation verify "$ZIP_PATH" \
          --repo "$REPO" \
          --signer-workflow "$SIGNER_WORKFLOW" \
          --source-ref "$SOURCE_REF" \
          --predicate-type "$PREDICATE_TYPE"
      fi
      VERIFIED=1
    elif command -v cosign >/dev/null 2>&1 && [ -s "$BUNDLE_PATH" ]; then
      FIRST_BUNDLE="$TMP_DIR/first-bundle.json"
      node -e "
        const fs = require('node:fs');
        const path = require('node:path');
        const raw = fs.readFileSync(process.argv[1], 'utf8').trim();
        const expectedSha = String(process.argv[3] || '').toLowerCase();
        const artifactName = String(process.argv[4] || '');
        let bundles;
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            bundles = parsed;
          } else if (parsed && Array.isArray(parsed.attestations)) {
            bundles = parsed.attestations.map((a) => a && a.bundle).filter(Boolean);
          } else {
            bundles = [parsed];
          }
        } catch {
          bundles = raw.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
        }
        const matched = bundles.find((b) => {
          try {
            const env = b && b.dsseEnvelope;
            if (!env || env.payloadType !== 'application/vnd.in-toto+json') return false;
            const stmt = JSON.parse(Buffer.from(env.payload, 'base64').toString('utf8'));
            if (stmt._type !== 'https://in-toto.io/Statement/v1') return false;
            if (stmt.predicateType !== 'https://slsa.dev/provenance/v1') return false;
            return Array.isArray(stmt.subject) && stmt.subject.some((s) =>
              s && s.digest && String(s.digest.sha256 || '').toLowerCase() === expectedSha &&
              (!s.name || !artifactName || path.posix.basename(String(s.name).replace(/\\\\/g, '/')) === artifactName)
            );
          } catch {
            return false;
          }
        });
        if (!matched) {
          console.error('No matching SLSA provenance attestation bundle found for ' + artifactName + ' (' + expectedSha + ').');
          process.exit(1);
        }
        fs.writeFileSync(process.argv[2], JSON.stringify(matched));
      " "$BUNDLE_PATH" "$FIRST_BUNDLE" "$EXPECTED_SHA256" "$ASSET_NAME"
      cosign verify-blob-attestation \
        --bundle "$FIRST_BUNDLE" \
        --new-bundle-format \
        --type "$PREDICATE_TYPE" \
        --certificate-oidc-issuer "https://token.actions.githubusercontent.com" \
        --certificate-identity "https://github.com/${SIGNER_WORKFLOW}@${SOURCE_REF}" \
        "$ZIP_PATH"
      VERIFIED=1
    else
      if [ ! -s "$BUNDLE_PATH" ]; then
        echo "Error: Could not download SLSA attestation bundle for ${REPO} v${REL_VERSION}." >&2
        echo "Install GitHub CLI (gh) or ensure the release includes claude-plugins-v${REL_VERSION}.sigstore.json." >&2
        exit 1
      fi
      if ! command -v npm >/dev/null 2>&1; then
        echo "Error: SLSA attestation verification requires gh, cosign, or npm (for sigstore fallback)." >&2
        exit 1
      fi
      SLSA_DIR="$TMP_DIR/slsa-verify"
      mkdir -p "$SLSA_DIR"
      npm --prefix "$SLSA_DIR" install --no-save --no-audit --no-fund --silent sigstore@5
      NODE_PATH="$SLSA_DIR/node_modules" node - "$BUNDLE_PATH" "$EXPECTED_SHA256" "$REPO" "$SOURCE_REF" "$ASSET_NAME" "$TMP_DIR/tuf-cache" <<'NODE_EOF'
        const fs = require('node:fs');
        const path = require('node:path');
        const { verify } = require('sigstore');
        (async () => {
          const raw = fs.readFileSync(process.argv[2], 'utf8').trim();
          const expectedSha = process.argv[3].toLowerCase();
          const repo = process.argv[4];
          const sourceRef = process.argv[5];
          const artifactName = process.argv[6];
          const tufCachePath = process.argv[7];
          const workflowPath = '.github/workflows/release.yml';
          const identityUri = 'https://github.com/' + repo + '/' + workflowPath + '@' + sourceRef;
          const escaped = identityUri.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

          let bundles;
          try {
            const parsed = JSON.parse(raw);
            bundles = Array.isArray(parsed) ? parsed : [parsed];
          } catch {
            bundles = raw.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
          }

          const errs = [];
          for (const bundle of bundles) {
            try {
              await verify(bundle, {
                certificateIssuer: 'https://token.actions.githubusercontent.com',
                certificateIdentityURI: '^' + escaped + '$',
                tufCachePath,
              });
              const env = bundle && bundle.dsseEnvelope;
              if (!env || env.payloadType !== 'application/vnd.in-toto+json') {
                throw new Error('Missing in-toto DSSE envelope');
              }
              const stmt = JSON.parse(Buffer.from(env.payload, 'base64').toString('utf8'));
              if (stmt._type !== 'https://in-toto.io/Statement/v1') throw new Error('Invalid statement _type');
              if (stmt.predicateType !== 'https://slsa.dev/provenance/v1') throw new Error('Invalid predicateType');
              const subjOk = Array.isArray(stmt.subject) && stmt.subject.some((s) =>
                s && s.digest && String(s.digest.sha256 || '').toLowerCase() === expectedSha &&
                (!s.name || path.posix.basename(String(s.name).replace(/\\/g, '/')) === artifactName)
              );
              if (!subjOk) throw new Error('Subject digest mismatch');
              const wf = stmt.predicate && stmt.predicate.buildDefinition && stmt.predicate.buildDefinition.externalParameters && stmt.predicate.buildDefinition.externalParameters.workflow;
              if (!wf || typeof wf !== 'object' || Array.isArray(wf)) {
                throw new Error('Missing workflow metadata in SLSA provenance predicate');
              }
              if (String(wf.repository || '').toLowerCase() !== ('https://github.com/' + repo).toLowerCase()) throw new Error('Workflow repository mismatch');
              if (wf.path !== workflowPath) throw new Error('Workflow path mismatch');
              if (wf.ref !== sourceRef) throw new Error('Workflow ref mismatch');
              process.exit(0);
            } catch (e) {
              errs.push(e && e.message ? e.message : String(e));
            }
          }
          console.error('SLSA attestation verification failed: ' + errs.join(' | '));
          process.exit(1);
        })().catch((e) => {
          console.error(e && e.message ? e.message : String(e));
          process.exit(1);
        });
NODE_EOF
      VERIFIED=1
    fi

    if [ "$VERIFIED" -ne 1 ]; then
      echo "Error: SLSA build provenance verification did not complete." >&2
      exit 1
    fi
    echo "SLSA build provenance verified."
  fi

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
