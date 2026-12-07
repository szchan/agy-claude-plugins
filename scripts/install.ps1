#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Repo = $(if ($env:REPO) { $env:REPO } else { "szchan/agy-claude-plugins" }),
    [string]$Version = $(if ($env:VERSION) { $env:VERSION } else { "" }),
    [string]$Ref = $(if ($env:REF) { $env:REF } else { "" }),
    [switch]$WithCli,
    [switch]$WithShim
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

        $ZipPath = Join-Path $TempDir $Manifest.asset.name
        Write-Host "Downloading claude-plugins v$($Manifest.version) ($($Manifest.asset.name))..."
        Invoke-WebRequest -Uri $Manifest.asset.url -OutFile $ZipPath -UseBasicParsing

        Write-Host "Verifying SHA-256 checksum..."
        $ActualSha = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
        $ExpectedSha = ([string]$Manifest.asset.sha256).ToLowerInvariant()
        if ($ActualSha -ne $ExpectedSha) {
            throw "SHA-256 mismatch: expected $ExpectedSha, got $ActualSha"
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
