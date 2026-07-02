# claude-statusline installer (Windows)
# Usage: irm https://raw.githubusercontent.com/imtelloper/claude-statusline/main/install.ps1 | iex
$ErrorActionPreference = 'Stop'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js is required (node not found in PATH). Install from https://nodejs.org"
  return
}

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) 'cc-statusline-install.js'
Invoke-RestMethod 'https://raw.githubusercontent.com/imtelloper/claude-statusline/main/install.js' -OutFile $tmp
node $tmp
Remove-Item $tmp -Force -ErrorAction SilentlyContinue
