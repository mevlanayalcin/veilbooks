#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE_HOST="${VEILBOOKS_REMOTE_HOST:-}"
REMOTE_DIR="${VEILBOOKS_REMOTE_DIR:-/tmp/veilbooks-build}"

# Bind every build log to the exact synced source tree (all repo inputs, excluding build/env/secret artifacts).
TREE_EXCLUDES=(
  -not -path './.git/*'
  -not -path './node_modules/*'
  -not -path './dependencies/*'
  -not -path './out/*'
  -not -path './cache/*'
  -not -path './broadcast/*'
  -not -path './frontend/node_modules/*'
  -not -path './frontend/dist/*'
  -not -path './runs/*'
  -not -name '.env'
  -not -name '.env.*'
  -not -name '*.key'
  -not -name 'deployer.json'
)

compute_tree_digest() {
  local root="$1"
  (
    cd "${root}"
    find . -type f "${TREE_EXCLUDES[@]}" \
      | cut -c3- \
      | LC_ALL=C sort \
      | while IFS= read -r file; do
          sha256sum "${file}"
        done \
      | sha256sum | cut -d' ' -f1
  )
}

print_tree_checksum() {
  local label="$1"
  local root="$2"
  local digest
  local commit
  digest="$(compute_tree_digest "${root}")"
  if commit="$(git -C "${root}" rev-parse HEAD 2>/dev/null)"; then
    echo "[verify_remote] ${label} tree sha256=${digest} git_head=${commit}"
  else
    echo "[verify_remote] ${label} tree sha256=${digest} git_head=uncommitted"
  fi
}

if [ -n "${REMOTE_HOST}" ]; then
  LOCAL_DIGEST="$(compute_tree_digest "${ROOT}")"
  print_tree_checksum "Local" "${ROOT}"
  echo "[verify_remote] Syncing source tree to ${REMOTE_HOST}:${REMOTE_DIR} ..."
  rsync -az --delete \
    --exclude '.git' \
    --exclude 'node_modules' \
    --exclude 'dependencies' \
    --exclude 'out' \
    --exclude 'cache' \
    --exclude 'broadcast' \
    --exclude 'frontend/node_modules' \
    --exclude 'frontend/dist' \
    --exclude 'runs' \
    --exclude '.env' \
    --exclude '.env.*' \
    --exclude '*.key' \
    --exclude 'deployer.json' \
    "${ROOT}/" "${REMOTE_HOST}:${REMOTE_DIR}/"

  echo "[verify_remote] Running Foundry build + FHEVM tests and Vite build on ${REMOTE_HOST}..."
  ssh -o ConnectTimeout=10 "${REMOTE_HOST}" "bash -lc '
    set -euo pipefail
    NVM_BIN=\$(ls -d \"\$HOME\"/.nvm/versions/node/*/bin 2>/dev/null | tail -n 1 || true)
    export PATH=\"\$HOME/.foundry/bin:\${NVM_BIN:+\$NVM_BIN:}\$HOME/.local/node/bin:\$PATH\"
    cd \"${REMOTE_DIR}\"
    REMOTE_DIGEST=\$(find . -type f -not -path \"./.git/*\" -not -path \"./node_modules/*\" -not -path \"./dependencies/*\" -not -path \"./out/*\" -not -path \"./cache/*\" -not -path \"./broadcast/*\" -not -path \"./frontend/node_modules/*\" -not -path \"./frontend/dist/*\" -not -path \"./runs/*\" -not -name \".env\" -not -name \".env.*\" -not -name \"*.key\" -not -name \"deployer.json\" | cut -c3- | LC_ALL=C sort | while IFS= read -r f; do sha256sum \"\$f\"; done | sha256sum | cut -d\" \" -f1)
    echo \"[verify_remote] Remote tree sha256=\${REMOTE_DIGEST}\"
    test \"\${REMOTE_DIGEST}\" = \"${LOCAL_DIGEST}\"
    echo \"[verify_remote] Synced tree checksum verified match\"
    nice -n 19 forge soldeer install
    nice -n 19 forge build --force
    nice -n 19 forge test -vv
    if [ -f frontend/tsconfig.json ]; then
      cd frontend
      nice -n 19 npm ci --legacy-peer-deps
      nice -n 19 ./node_modules/.bin/tsc -b
      echo \"[verify_remote] tsc -b OK\"
      nice -n 19 ./node_modules/.bin/vite build
      nice -n 19 node scripts/smoke.mjs
    fi
  '"
else
  echo "[verify_remote] Running local Foundry build + FHEVM tests and Vite build..."
  cd "${ROOT}"
  print_tree_checksum "Local" "${ROOT}"
  forge soldeer install
  forge build --force
  forge test -vv
  if [ -f frontend/tsconfig.json ]; then
    cd frontend
    npm ci --legacy-peer-deps
    ./node_modules/.bin/tsc -b
    echo '[verify_remote] tsc -b OK'
    ./node_modules/.bin/vite build
    node scripts/smoke.mjs
  fi
fi
