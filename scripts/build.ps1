#requires -Version 7.0
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$web = Join-Path $root 'web'

Push-Location $web
try {
    Write-Host 'Instalando dependências da UI...'
    npm ci --no-audit --no-fund
    Write-Host 'Compilando a UI...'
    npm run build
}
finally {
    Pop-Location
}

$bin = Join-Path $root 'bin'
New-Item -ItemType Directory -Force $bin | Out-Null

Push-Location $root
try {
    Write-Host 'Compilando o binário Go...'
    go build -trimpath -ldflags '-s -w' -o (Join-Path $bin 'movtorrent.exe') ./cmd/movtorrent
}
finally {
    Pop-Location
}

Write-Host ''
Write-Host "Pronto: $bin\movtorrent.exe" -ForegroundColor Green
