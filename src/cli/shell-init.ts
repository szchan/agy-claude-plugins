export type SupportedShell = 'zsh' | 'bash' | 'fish' | 'powershell';

export function detectDefaultShell(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): SupportedShell {
  if (platform === 'win32') return 'powershell';
  const shellPath = (env.SHELL || '').toLowerCase();
  if (shellPath.includes('fish')) return 'fish';
  if (shellPath.includes('bash')) return 'bash';
  return 'zsh';
}

export function normalizeShellName(input?: string): SupportedShell | null {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  if (s === 'zsh' || s === 'bash' || s === 'fish') return s;
  if (s === 'powershell' || s === 'pwsh' || s === 'ps1') return 'powershell';
  return null;
}

export function generateShellInit(shell: SupportedShell = 'zsh', agyCpmBin = 'agy-cpm'): string {
  const escapedBin = agyCpmBin.replace(/"/g, '\\"');

  if (shell === 'powershell') {
    const psBin = agyCpmBin.replace(/'/g, "''");
    return `# agy-claude-plugins shell integration (PowerShell)
# Add to your PowerShell $PROFILE:
#   Invoke-Expression (& '${psBin}' shell-init powershell | Out-String)

function agy {
    $realAgy = (Get-Command -CommandType Application agy -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    if (-not $realAgy) {
        $realAgy = (Get-Command -CommandType ExternalScript agy -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    }
    if ($args.Count -ge 2 -and ($args[0] -eq 'plugin' -or $args[0] -eq 'plugins')) {
        if ($args[1] -eq 'marketplace') {
            $rest = if ($args.Count -gt 2) { $args[2..($args.Count - 1)] } else { @() }
            & '${psBin}' marketplace @rest
            return
        }
        if ($args[1] -eq 'install' -and $args.Count -ge 3) {
            $target = [string]$args[2]
            if ($target -match '@([^@]+)$') {
                $mp = $Matches[1]
                & '${psBin}' --is-claude-marketplace $mp 2>$null | Out-Null
                if ($LASTEXITCODE -eq 0) {
                    $rest = $args[2..($args.Count - 1)]
                    & '${psBin}' install @rest
                    return
                }
            }
        }
    }
    if ($realAgy) {
        & $realAgy @args
    } else {
        Write-Error "agy executable not found in PATH."
    }
}
`;
  }

  if (shell === 'fish') {
    return `# agy-claude-plugins shell integration (fish)
# Add to ~/.config/fish/config.fish:
#   agy-cpm shell-init fish | source

function agy --wraps=agy --description "Antigravity CLI with Claude plugin marketplace support"
    if test (count $argv) -ge 2
        if test "$argv[1]" = "plugin" -o "$argv[1]" = "plugins"
            if test "$argv[2]" = "marketplace"
                "${escapedBin}" marketplace $argv[3..-1]
                return $status
            end
            if test "$argv[2]" = "install" -a (count $argv) -ge 3
                set -l target "$argv[3]"
                if string match -q '*@*' -- "$target"
                    set -l mp (string split -r -m1 '@' -- "$target")[2]
                    if "${escapedBin}" --is-claude-marketplace "$mp" 2>/dev/null
                        "${escapedBin}" install $argv[3..-1]
                        return $status
                    end
                end
            end
        end
    end
    command agy $argv
end
`;
  }

  // zsh & bash share POSIX-compatible syntax
  return `# agy-claude-plugins shell integration (${shell})
# Add to ~/.${shell}rc:
#   eval "$(agy-cpm shell-init ${shell})"

agy() {
  if [ "$1" = "plugin" ] || [ "$1" = "plugins" ]; then
    if [ "$2" = "marketplace" ]; then
      shift 2
      "${escapedBin}" marketplace "$@"
      return $?
    fi
    if [ "$2" = "install" ] && [ -n "$3" ]; then
      case "$3" in
        *@*)
          _agy_cpm_mp="\${3##*@}"
          if "${escapedBin}" --is-claude-marketplace "$_agy_cpm_mp" 2>/dev/null; then
            shift 2
            "${escapedBin}" install "$@"
            return $?
          fi
          ;;
      esac
    fi
  fi
  command agy "$@"
}
`;
}
