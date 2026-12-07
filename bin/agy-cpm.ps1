#!/usr/bin/env pwsh
& node (Join-Path $PSScriptRoot "agy-cpm") @args
exit $LASTEXITCODE
