#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")/.."

echo "Instalando dependências da UI..."
(cd web && npm ci --no-audit --no-fund)
echo "Compilando a UI..."
(cd web && npm run build)

mkdir -p bin
echo "Compilando o binário Go..."
go build -trimpath -ldflags "-s -w" -o bin/movtorrent ./cmd/movtorrent

echo
echo "Pronto: bin/movtorrent"
