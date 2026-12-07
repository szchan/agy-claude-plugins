#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Repo = $(if ($env:REPO) { $env:REPO } else { "szchan/agy-claude-plugins" }),
    [string]$Version = $(if ($env:VERSION) { $env:VERSION } else { "" }),
    [string]$Ref = $(if ($env:REF) { $env:REF } else { "" }),
    [switch]$WithCli,
    [switch]$WithShim,
    [switch]$SkipAttestation
)

$ErrorActionPreference = "Stop"

if ($WithShim) {
    $WithCli = $true
}

if ($Version -and $Ref) {
    throw "-Version and -Ref cannot be used together."
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js (>= 22) is required. Please install Node.js first."
}
$NodeVersionRaw = (& node -v 2>$null)
$NodeMajorRaw = (& node -p "process.versions.node.split('.')[0]" 2>$null)
$NodeMajor = 0
if (-not [int]::TryParse([string]$NodeMajorRaw, [ref]$NodeMajor) -or $NodeMajor -lt 22) {
    throw "Node.js (>= 22) is required (found $NodeVersionRaw). Please upgrade Node.js first."
}

function Resolve-AgyBinary {
    if ($env:AGY_BIN -and (Test-Path $env:AGY_BIN)) {
        return $env:AGY_BIN
    }
    $cmd = Get-Command agy -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }
    $localAppData = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE "AppData\Local" }
    $appData = if ($env:APPDATA) { $env:APPDATA } else { Join-Path $env:USERPROFILE "AppData\Roaming" }
    $candidates = @(
        (Join-Path $localAppData "Programs\Antigravity\agy.exe"),
        (Join-Path $localAppData "Programs\antigravity\agy.exe"),
        (Join-Path $localAppData "Programs\Antigravity\bin\agy.cmd"),
        (Join-Path $env:USERPROFILE ".local\bin\agy.exe"),
        (Join-Path $appData "npm\agy.cmd"),
        (Join-Path $env:USERPROFILE "scoop\shims\agy.exe")
    )
    foreach ($candidate in $candidates) {
        if (Test-Path $candidate) {
            return $candidate
        }
    }
    return $null
}

function Stage-RuntimeFromDir {
    param(
        [string]$SrcDir,
        [string]$DestDir
    )
    New-Item -ItemType Directory -Path $DestDir -Force | Out-Null
    foreach ($item in @("plugin.json", "mcp_config.json", "README.md", "LICENSE", "assets", "skills", "bin", "dist")) {
        $srcItem = Join-Path $SrcDir $item
        if (Test-Path $srcItem) {
            Copy-Item -Path $srcItem -Destination (Join-Path $DestDir $item) -Recurse -Force
        }
    }
}

function Expand-ZipArchive {
    param(
        [string]$ZipPath,
        [string]$DestDir
    )
    if (Test-Path $DestDir) {
        Remove-Item -Path $DestDir -Recurse -Force
    }
    New-Item -ItemType Directory -Path $DestDir -Force | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $DestDir)
}

$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$LocalRoot = $null
if ($ScriptDir) {
    $CandidateRoot = Resolve-Path (Join-Path $ScriptDir "..") -ErrorAction SilentlyContinue
    if ($CandidateRoot -and (Test-Path (Join-Path $CandidateRoot "plugin.json")) -and (Test-Path (Join-Path $CandidateRoot "package.json"))) {
        $LocalRoot = $CandidateRoot.Path
    }
}

$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("agy-cpm-install-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null

try {
    $StagedDir = Join-Path $TempDir "claude-plugins"

    if ($LocalRoot -and -not $Version -and -not $Ref) {
        Write-Host "Installing from local checkout: $LocalRoot"
        if (-not (Test-Path (Join-Path $LocalRoot "dist"))) {
            if (Test-Path (Join-Path $LocalRoot "node_modules")) {
                Write-Host "Building plugin from local checkout..."
                Push-Location $LocalRoot
                try {
                    npm run build
                } finally {
                    Pop-Location
                }
            } else {
                throw "dist/ not found in local checkout. Run 'npm ci && npm run build' first."
            }
        }
        Stage-RuntimeFromDir -SrcDir $LocalRoot -DestDir $StagedDir
    } elseif ($Ref) {
        $ZipUrl = if ($Ref -match '^v\d') {
            "https://github.com/$Repo/archive/refs/tags/$Ref.zip"
        } else {
            "https://github.com/$Repo/archive/refs/heads/$Ref.zip"
        }
        $ZipPath = Join-Path $TempDir "repo.zip"
        Write-Host "Downloading $Repo@$Ref..."
        Invoke-WebRequest -Uri $ZipUrl -OutFile $ZipPath -UseBasicParsing
        $ExtractDir = Join-Path $TempDir "extract"
        Expand-ZipArchive -ZipPath $ZipPath -DestDir $ExtractDir
        $SubDir = Get-ChildItem -Path $ExtractDir -Directory | Select-Object -First 1
        if (-not $SubDir -or -not (Test-Path (Join-Path $SubDir.FullName "plugin.json"))) {
            throw "Could not find plugin.json inside downloaded archive."
        }
        $PluginSrc = $SubDir.FullName
        if (-not (Test-Path (Join-Path $PluginSrc "dist"))) {
            Write-Host "Building plugin from source..."
            Push-Location $PluginSrc
            try {
                npm ci
                npm run build
            } finally {
                Pop-Location
            }
        }
        Stage-RuntimeFromDir -SrcDir $PluginSrc -DestDir $StagedDir
    } else {
        if ($Version) {
            $Ver = $Version -replace '^v', ''
            $ManifestUrl = "https://github.com/$Repo/releases/download/v$Ver/latest.json"
            Write-Host "Fetching release manifest for $Repo v$Ver..."
        } else {
            $ManifestUrl = "https://github.com/$Repo/releases/latest/download/latest.json"
            Write-Host "Fetching latest release manifest for $Repo..."
        }

        try {
            $Manifest = Invoke-RestMethod -Uri $ManifestUrl -UseBasicParsing
        } catch {
            throw "Failed to fetch release manifest from $ManifestUrl. If no GitHub Release has been published yet, install from source using -Ref develop (or -Ref main). Error: $($_.Exception.Message)"
        }

        if (-not $Manifest -or -not $Manifest.asset -or -not $Manifest.asset.url -or -not $Manifest.asset.sha256) {
            throw "Invalid release manifest returned from $ManifestUrl."
        }

        $RelVer = ([string]$Manifest.version) -replace '^v', ''
        $ExpectedPrefix = "https://github.com/$Repo/releases/download/v$RelVer/"
        if (-not ([string]$Manifest.asset.url).StartsWith($ExpectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "Untrusted release asset URL: $($Manifest.asset.url) (expected prefix $ExpectedPrefix)"
        }

        $ZipPath = Join-Path $TempDir $Manifest.asset.name
        Write-Host "Downloading claude-plugins v$RelVer ($($Manifest.asset.name))..."
        Invoke-WebRequest -Uri $Manifest.asset.url -OutFile $ZipPath -UseBasicParsing

        Write-Host "Verifying SHA-256 checksum..."
        $ActualSha = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $ExpectedSha = ([string]$Manifest.asset.sha256).ToLowerInvariant()
        if ($ActualSha -ne $ExpectedSha) {
            throw "SHA-256 mismatch: expected $ExpectedSha, got $ActualSha"
        }

        if ($SkipAttestation) {
            Write-Warning "Skipping SLSA build provenance verification (-SkipAttestation)."
        } else {
            Write-Host "Verifying SLSA build provenance attestation..."
            $BundlePath = Join-Path $TempDir "attestation.sigstore.json"
            $DefaultBundleUrl = "${ExpectedPrefix}claude-plugins-v$RelVer.sigstore.json"
            $TargetBundleUrl = $DefaultBundleUrl
            if ($Manifest.attestation -and $Manifest.attestation.url) {
                $CandidateBundleUrl = [string]$Manifest.attestation.url
                if (-not $CandidateBundleUrl.StartsWith($ExpectedPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
                    throw "Untrusted attestation URL: $CandidateBundleUrl (expected prefix $ExpectedPrefix)"
                }
                $TargetBundleUrl = $CandidateBundleUrl
            }

            try {
                Invoke-WebRequest -Uri $TargetBundleUrl -OutFile $BundlePath -UseBasicParsing
            } catch {
                if (Test-Path $BundlePath) { Remove-Item -Path $BundlePath -Force -ErrorAction SilentlyContinue }
                $ApiUrl = "https://api.github.com/repos/$Repo/attestations/sha256:$ExpectedSha"
                $Headers = @{
                    "Accept" = "application/vnd.github+json"
                    "User-Agent" = "agy-claude-plugins-installer"
                }
                $Token = if ($env:GITHUB_TOKEN) { $env:GITHUB_TOKEN } elseif ($env:GH_TOKEN) { $env:GH_TOKEN } else { $null }
                if ($Token) {
                    $Headers["Authorization"] = "Bearer $Token"
                }
                try {
                    $ApiResp = Invoke-RestMethod -Uri $ApiUrl -Headers $Headers -UseBasicParsing
                    if ($ApiResp -and $ApiResp.attestations) {
                        $Lines = @()
                        foreach ($item in $ApiResp.attestations) {
                            if ($item.bundle) {
                                $Lines += ($item.bundle | ConvertTo-Json -Depth 20 -Compress)
                            }
                        }
                        if ($Lines.Count -gt 0) {
                            [System.IO.File]::WriteAllText($BundlePath, ($Lines -join "`n") + "`n", (New-Object System.Text.UTF8Encoding($false)))
                        }
                    }
                } catch {
                    # Handled below by verifier / fail-closed check
                }
            }

            $SignerWorkflow = "$Repo/.github/workflows/release.yml"
            $SourceRef = "refs/tags/v$RelVer"
            $PredicateType = "https://slsa.dev/provenance/v1"
            $Verified = $false

            $GhCmd = Get-Command gh -ErrorAction SilentlyContinue
            $GhSupportsAttestation = $false
            if ($GhCmd) {
                $PrevEap = $ErrorActionPreference
                $ErrorActionPreference = "Continue"
                try {
                    & $GhCmd.Source attestation --help *> $null
                    if ($LASTEXITCODE -eq 0) {
                        $GhSupportsAttestation = $true
                    }
                } catch {
                    $GhSupportsAttestation = $false
                } finally {
                    $ErrorActionPreference = $PrevEap
                }
            }
            if ($GhSupportsAttestation) {
                $GhArgs = @("attestation", "verify", $ZipPath, "--repo", $Repo, "--signer-workflow", $SignerWorkflow, "--source-ref", $SourceRef, "--predicate-type", $PredicateType)
                if (Test-Path $BundlePath) {
                    $GhArgs += @("--bundle", $BundlePath)
                }
                & $GhCmd.Source @GhArgs
                if ($LASTEXITCODE -ne 0) { throw "gh attestation verify failed." }
                $Verified = $true
            } elseif ((Get-Command cosign -ErrorAction SilentlyContinue) -and (Test-Path $BundlePath)) {
                $CosignCmd = Get-Command cosign
                $FirstBundlePath = Join-Path $TempDir "first-bundle.json"
                & node -e "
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
                                (!s.name || !artifactName || path.posix.basename(String(s.name).replace(/\\/g, '/')) === artifactName)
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
                " $BundlePath $FirstBundlePath $ExpectedSha $Manifest.asset.name
                if ($LASTEXITCODE -ne 0) { throw "Failed to parse attestation bundle for cosign." }
                & $CosignCmd.Source verify-blob-attestation --bundle $FirstBundlePath --new-bundle-format --type $PredicateType --certificate-oidc-issuer "https://token.actions.githubusercontent.com" --certificate-identity "https://github.com/$SignerWorkflow@$SourceRef" $ZipPath
                if ($LASTEXITCODE -ne 0) { throw "cosign verify-blob-attestation failed." }
                $Verified = $true
            } else {
                if (-not (Test-Path $BundlePath)) {
                    throw "Could not download SLSA attestation bundle for $Repo v$RelVer. Install GitHub CLI (gh) or ensure the release includes claude-plugins-v$RelVer.sigstore.json."
                }
                if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
                    throw "SLSA attestation verification requires gh, cosign, or npm (for sigstore fallback)."
                }
                $SlsaDir = Join-Path $TempDir "slsa-verify"
                New-Item -ItemType Directory -Path $SlsaDir -Force | Out-Null
                & npm --prefix $SlsaDir install --no-save --no-audit --no-fund --silent sigstore@5
                if ($LASTEXITCODE -ne 0) { throw "Failed to install sigstore verifier." }
                $TufCache = Join-Path $TempDir "tuf-cache"
                $PrevNodePath = $env:NODE_PATH
                $env:NODE_PATH = Join-Path $SlsaDir "node_modules"
                try {
                    $VerifyScript = @'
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
      if (!env || env.payloadType !== 'application/vnd.in-toto+json') throw new Error('Missing in-toto DSSE envelope');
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
'@
                    $VerifyScriptPath = Join-Path $TempDir "verify-slsa.cjs"
                    [System.IO.File]::WriteAllText($VerifyScriptPath, $VerifyScript, (New-Object System.Text.UTF8Encoding($false)))
                    & node $VerifyScriptPath $BundlePath $ExpectedSha $Repo $SourceRef $Manifest.asset.name $TufCache
                    if ($LASTEXITCODE -ne 0) { throw "Node sigstore SLSA verification failed." }
                } finally {
                    $env:NODE_PATH = $PrevNodePath
                }
                $Verified = $true
            }

            if (-not $Verified) {
                throw "SLSA build provenance verification did not complete."
            }
            Write-Host "SLSA build provenance verified."
        }

        Expand-ZipArchive -ZipPath $ZipPath -DestDir $StagedDir
        if (-not (Test-Path (Join-Path $StagedDir "plugin.json"))) {
            throw "Extracted release zip is missing plugin.json."
        }
    }

    $InstalledDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\claude-plugins"
    $AgyBin = Resolve-AgyBinary
    if ($AgyBin) {
        Write-Host "Validating and installing via agy CLI ($AgyBin)..."
        & $AgyBin plugin validate --strict $StagedDir
        if ($LASTEXITCODE -ne 0) { throw "agy plugin validate failed." }
        & $AgyBin plugin install $StagedDir
        if ($LASTEXITCODE -ne 0) { throw "agy plugin install failed." }
    } else {
        Write-Host "agy CLI not found; copying directly to $InstalledDir..."
        if (Test-Path $InstalledDir) { Remove-Item -Path $InstalledDir -Recurse -Force }
        New-Item -ItemType Directory -Path (Split-Path -Parent $InstalledDir) -Force | Out-Null
        Copy-Item -Path $StagedDir -Destination $InstalledDir -Recurse -Force
    }

    $BinDir = Join-Path $InstalledDir "bin"
    Write-Host "Installed claude-plugins to $InstalledDir"

    if ($WithCli) {
        $CurrentUserPath = [Environment]::GetEnvironmentVariable("Path", "User")
        if (-not $CurrentUserPath) { $CurrentUserPath = "" }
        $Segments = $CurrentUserPath -split ";" | Where-Object { $_ -ne "" }
        if ($Segments -notcontains $BinDir) {
            $NewPath = ($Segments + $BinDir) -join ";"
            [Environment]::SetEnvironmentVariable("Path", $NewPath, "User")
            Write-Host "Added $BinDir to User PATH."
        }
        if ($env:PATH -notlike "*$BinDir*") {
            $env:PATH = "$BinDir;$env:PATH"
        }

        if ($WithShim) {
            $ProfileDir = Split-Path -Parent $PROFILE
            if (-not (Test-Path $ProfileDir)) {
                New-Item -ItemType Directory -Path $ProfileDir -Force | Out-Null
            }
            if (-not (Test-Path $PROFILE)) {
                New-Item -ItemType File -Path $PROFILE -Force | Out-Null
            }
            $ProfileContent = Get-Content -Path $PROFILE -Raw -ErrorAction SilentlyContinue
            if ($ProfileContent -notmatch "agy-cpm.*shell-init") {
                $CmdBin = Join-Path $BinDir "agy-cpm.cmd"
                $ShimBlock = "`r`n# agy-claude-plugins PowerShell shim`r`nInvoke-Expression (& `"$CmdBin`" shell-init powershell | Out-String)`r`n"
                Add-Content -Path $PROFILE -Value $ShimBlock -Encoding UTF8
                Write-Host "Added PowerShell shim to $PROFILE"
            }
        }
        Write-Host "Open a new PowerShell window to use agy-cpm."
    }

    Write-Host "Done! Open Antigravity Desktop and click 'Claude Plugins' in the left sidebar."
} finally {
    if (Test-Path $TempDir) {
        Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
