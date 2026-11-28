#!/usr/bin/env bash
set -e

echo "[post-merge] Installing dependencies..."
pnpm install --frozen-lockfile

echo "[post-merge] Building API server..."
pnpm --filter @workspace/api-server run build

echo "[post-merge] Building frontend..."
pnpm --filter @workspace/gowin run build

echo "[post-merge] Done."
