#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$Repo = $(if ($env:REPO) { $env:REPO } else { "szchan/agy-claude-plugins" }),
    [string]$Ref = $(if ($env:REF) { $env:REF } else { "main" }),
    [switch]$WithCli,
    [switch]$WithShim
)

$ErrorActionPreference = "Stop"

if ($WithShim) {
    $WithCli = $true
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js (>= 20) is required. Please install Node.js first."
}

$ScriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$LocalRoot = $null
if ($ScriptDir) {
    $CandidateRoot = Resolve-Path (Join-Path $ScriptDir "..") -ErrorAction SilentlyContinue
    if ($CandidateRoot -and (Test-Path (Join-Path $CandidateRoot "plugin.json")) -and (Test-Path (Join-Path $CandidateRoot "dist"))) {
        $LocalRoot = $CandidateRoot.Path
    }
}

$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("agy-cpm-install-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null

try {
    $PluginSrc = $null
    if ($LocalRoot) {
        Write-Host "Installing from local checkout: $LocalRoot"
        $PluginSrc = $LocalRoot
    } else {
        $ZipUrl = if ($Ref -match '^v\d') {
            "https://github.com/$Repo/archive/refs/tags/$Ref.zip"
        } else {
            "https://github.com/$Repo/archive/refs/heads/$Ref.zip"
        }
        $ZipPath = Join-Path $TempDir "repo.zip"
        Write-Host "Downloading $Repo@$Ref..."
        Invoke-WebRequest -Uri $ZipUrl -OutFile $ZipPath -UseBasicParsing
        $ExtractDir = Join-Path $TempDir "extract"
        Expand-Archive -Path $ZipPath -DestinationPath $ExtractDir -Force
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
    }

    $StagedDir = Join-Path $TempDir "claude-plugins"
    New-Item -ItemType Directory -Path $StagedDir -Force | Out-Null
    foreach ($item in @("plugin.json", "mcp_config.json", "README.md", "LICENSE", "assets", "skills", "bin", "dist")) {
        $srcItem = Join-Path $PluginSrc $item
        if (Test-Path $srcItem) {
            Copy-Item -Path $srcItem -Destination (Join-Path $StagedDir $item) -Recurse -Force
        }
    }

    $InstalledDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\claude-plugins"
    $AgyCmd = Get-Command agy -ErrorAction SilentlyContinue
    if ($AgyCmd) {
        Write-Host "Validating and installing via agy CLI..."
        & $AgyCmd.Source plugin validate --strict $StagedDir
        if ($LASTEXITCODE -ne 0) { throw "agy plugin validate failed." }
        & $AgyCmd.Source plugin install $StagedDir
        if ($LASTEXITCODE -ne 0) { throw "agy plugin install failed." }
    } else {
        Write-Host "agy CLI not found in PATH; copying directly to $InstalledDir..."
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
